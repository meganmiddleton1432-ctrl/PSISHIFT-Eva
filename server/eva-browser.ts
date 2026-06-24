// Eva's self-driven web browser.
//
// A single, long-lived headless Chromium that Eva (and the owner, from the live
// view page) can drive: navigate, click, type, scroll, read, go back. The owner
// watches what she does through /api/eva-browser/screenshot + /state.
//
// HARD SAFETY BOUNDARY: anything to do with money, payments, billing, or banking
// is blocked here, no matter who asks. This is layered:
//   1. Navigation to known payment/billing/banking URLs is refused.
//   2. Clicking buttons whose label looks like pay / checkout / place order is refused.
//   3. Typing into payment-looking fields (card, cvv, iban, routing, ssn...) is refused.
//   4. Typing a value that looks like a card / account number is refused.
// These are best-effort guards, but together they keep Eva out of any spend flow.

import puppeteer from 'puppeteer-core';
import { execSync } from 'child_process';
import fs from 'fs';

function isExecutableFile(p: string): boolean {
  try { return !!p && fs.existsSync(p) && fs.statSync(p).isFile(); } catch { return false; }
}

// First line of a shell command's output, but only if it points at a real file.
function firstExistingFromShell(cmd: string): string {
  try {
    const out = execSync(cmd, { encoding: 'utf-8', timeout: 8000 }).split('\n')[0]?.trim() || '';
    return isExecutableFile(out) ? out : '';
  } catch {
    return '';
  }
}

let chromiumPath: string | null = null;
function findChromium(): string {
  // Re-validate the cached path: nix-store paths disappear across rebuilds and
  // redeploys, so a path that worked last boot can be gone this boot.
  if (chromiumPath && isExecutableFile(chromiumPath)) return chromiumPath;
  chromiumPath = null;

  // 1. The path Replit captured for this environment, BUT only if it still
  //    exists. The deployed image often has a different nix-store hash than the
  //    one baked into this env var, which is what makes the live browser fail
  //    with "Browser was not found at the configured executablePath".
  const fromEnv = (
    process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
    process.env.PUPPETEER_EXECUTABLE_PATH ||
    ''
  ).trim();
  if (isExecutableFile(fromEnv)) { chromiumPath = fromEnv; return fromEnv; }

  // 2. Whatever chromium/chrome is on PATH (the `chromium` nix package is
  //    declared in .replit, so this resolves in both dev and the deployment).
  for (const bin of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'chrome']) {
    const p = firstExistingFromShell(`which ${bin}`);
    if (p) { chromiumPath = p; return p; }
  }

  // 3. Bounded nix-store / Playwright-cache lookups. Single-level globs (not a
  //    recursive `find`) so they stay fast even on a huge /nix/store.
  const home = process.env.HOME || '/home/runner';
  const globs = [
    'ls -d /nix/store/*chromium*/bin/chromium 2>/dev/null | head -1',
    'ls -d /nix/store/*playwright*/chrome-linux*/chrome 2>/dev/null | head -1',
    `ls -d ${home}/.cache/ms-playwright/chromium*/chrome-linux*/chrome 2>/dev/null | head -1`,
  ];
  for (const g of globs) {
    const p = firstExistingFromShell(g);
    if (p) { chromiumPath = p; return p; }
  }

  throw new Error('Chromium not found in system');
}

export interface EvaBrowserAction {
  at: number;
  action: string;
  detail: string;
  ok: boolean;
}

export interface EvaBrowserState {
  running: boolean;
  status: 'idle' | 'busy' | 'closed';
  url: string;
  title: string;
  actions: EvaBrowserAction[];
  updatedAt: number;
  lastError: string;
  hasScreenshot: boolean;
}

export interface EvaBrowseResult {
  success: boolean;
  output: any;
  message: string;
}

let browser: any = null;
let page: any = null;
let status: 'idle' | 'busy' | 'closed' = 'closed';
let currentUrl = '';
let currentTitle = '';
let lastError = '';
let latestScreenshot: Buffer | null = null;
let actions: EvaBrowserAction[] = [];
let idleTimer: NodeJS.Timeout | null = null;
// Serialize every action so two callers never drive the one page at once.
let opChain: Promise<any> = Promise.resolve();

const MAX_ACTIONS = 60;
const IDLE_CLOSE_MS = 5 * 60 * 1000;

function delay(ms: number) {
  return new Promise((res) => setTimeout(res, ms));
}

// Race a promise against a hard deadline. Used to keep best-effort page calls
// (screenshot, title, evaluate) from hanging forever and wedging the whole
// action queue on a slow/overloaded box.
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | null = null;
  const t = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([p, t]).finally(() => {
    if (timer) clearTimeout(timer);
  }) as Promise<T>;
}

function logAction(action: string, detail: string, ok: boolean) {
  actions.push({ at: Date.now(), action, detail, ok });
  if (actions.length > MAX_ACTIONS) actions = actions.slice(-MAX_ACTIONS);
}

// ---- Payment / billing / banking guard ----
const BLOCKED_URL_PATTERNS = [
  'paypal.com', 'stripe.com', 'checkout.stripe', 'venmo.com', 'cash.app', 'cashapp',
  'coinbase.com', 'binance.', 'kraken.com', 'wise.com', 'revolut.com', 'squareup.com',
  'chase.com', 'bankofamerica.com', 'wellsfargo.com', 'citibank', 'capitalone',
  'americanexpress', 'discover.com/credit', 'klarna.com', 'afterpay.com', 'affirm.com',
  '/checkout', '/payment', '/payments', '/billing', '/pay/', '/pay?', '/wallet',
  'add-funds', 'add-credit', 'buy-credits', '/purchase', '/donate',
];

function paymentBlock(url: string): string | null {
  const u = (url || '').toLowerCase();
  for (const p of BLOCKED_URL_PATTERNS) {
    if (u.includes(p)) return p;
  }
  return null;
}

// ---- Search bot-wall avoidance ----
// Google and similar engines serve an "unusual traffic" / reCAPTCHA interstitial
// to automated browsers running from datacenter IPs (which is what Replit is), so
// a normal Google search leaves Eva stuck on a CAPTCHA page she can't get past.
// DuckDuckGo's HTML endpoint renders real results in a headless browser without
// that challenge, so we route search queries there and recover if we still hit a
// wall.
function googleSearchQuery(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    // Match real Google domains only (google.com, www.google.com, google.co.uk,
    // google.de, ...) so we never rewrite look-alikes like evilgoogle.com.
    if (!/(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/i.test(u.hostname)) return null;
    if (u.pathname.startsWith('/sorry')) {
      const cont = u.searchParams.get('continue');
      if (cont) {
        // `continue` may be absolute or relative to google.com.
        try { return new URL(cont, 'https://www.google.com').searchParams.get('q'); } catch { return null; }
      }
      return null;
    }
    if (u.pathname.startsWith('/search')) return u.searchParams.get('q');
    return null;
  } catch {
    return null;
  }
}

function botFriendlySearchUrl(rawUrl: string): string {
  const q = googleSearchQuery(rawUrl);
  return q ? `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}` : rawUrl;
}

async function looksLikeBotWall(): Promise<boolean> {
  if (!page) return false;
  try {
    if ((page.url() || '').toLowerCase().includes('/sorry/')) return true;
    const sample: string = await withTimeout(
      page.evaluate(
        () => (document.body && document.body.innerText ? document.body.innerText.slice(0, 1500) : '').toLowerCase(),
      ),
      5000,
      'bot-wall check',
    );
    return (
      sample.includes('unusual traffic') ||
      sample.includes('our systems have detected') ||
      sample.includes('before you continue to google') ||
      (sample.includes('not a robot') && sample.includes('captcha'))
    );
  } catch {
    return false;
  }
}

const PAYMENT_BUTTON_PHRASES = [
  'pay now', 'pay $', 'place order', 'place your order', 'complete purchase',
  'complete order', 'confirm payment', 'confirm and pay', 'proceed to payment',
  'proceed to checkout', 'checkout', 'check out', 'buy now', 'subscribe and pay',
  'donate', 'make payment', 'submit payment',
];

function looksLikePaymentClick(text: string): boolean {
  const t = (text || '').toLowerCase();
  return PAYMENT_BUTTON_PHRASES.some((k) => t.includes(k));
}

const PAYMENT_FIELD_KEYWORDS = [
  'card', 'cardnumber', 'cc-number', 'cc-num', 'creditcard', 'cvv', 'cvc',
  'securitycode', 'security-code', 'iban', 'routing', 'accountnumber',
  'account-number', 'sortcode', 'sort-code', 'ssn', 'expiry', 'exp-date', 'exp-month',
];

function looksLikePaymentText(text: string): boolean {
  const digits = (text || '').replace(/[\s-]/g, '');
  // 13-19 consecutive digits looks like a card / long account number.
  return /^\d{13,19}$/.test(digits);
}

async function ensureBrowser() {
  if (browser && page && status !== 'closed') return;
  const executablePath = findChromium();
  // In the deployment the single VM also force-loads a multi-GB local model and
  // runs hot background loops, so Chromium has very little memory/CPU headroom.
  const constrained = process.env.NODE_ENV === 'production';
  const args = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--no-first-run',
    '--disable-extensions',
    '--window-size=1280,800',
    // Trim everything not needed for a watch-only browser to lower the memory
    // footprint so it can actually launch on a tight box.
    '--disable-software-rasterizer',
    '--disable-background-networking',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-default-apps',
    '--disable-sync',
    '--mute-audio',
    '--hide-scrollbars',
    '--disable-features=Translate,BackForwardCache,site-per-process',
    // On the constrained deployment, collapse Chromium into a single process so
    // it uses far less RAM (no zygote / per-tab renderer processes). That is the
    // difference between launching and being OOM-killed on a memory-tight VM. We
    // keep normal multi-process mode in dev where memory is plentiful.
    ...(constrained ? ['--single-process', '--no-zygote'] : []),
  ];
  // Some sandboxed Chromium builds never print the "DevTools listening on ws://"
  // line that the default WebSocket transport waits for, so launch hangs until it
  // times out. Pipe transport talks over file descriptors instead, so try it
  // first and fall back to the WebSocket transport only if pipe mode fails.
  try {
    try {
      browser = await puppeteer.launch({ headless: true, executablePath, timeout: 20000, pipe: true, args });
    } catch (pipeErr) {
      browser = await puppeteer.launch({ headless: true, executablePath, timeout: 20000, args });
    }
  } catch (launchErr) {
    // The discovered binary did not actually launch; drop it so the next
    // attempt re-discovers instead of reusing a bad path.
    chromiumPath = null;
    throw launchErr;
  }
  page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.setUserAgent(
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  );
  status = 'idle';
  currentUrl = '';
  currentTitle = '';
  lastError = '';
  logAction('launch', 'Browser started', true);
}

// Hard cap on launch so a slow or stuck start can never freeze the action chain.
// On timeout we tear down any half-open browser so the next try starts clean.
async function ensureBrowserWithTimeout(ms = 45000) {
  let timer: NodeJS.Timeout | null = null;
  const timeout = new Promise<never>((_, rej) => {
    timer = setTimeout(
      () => rej(new Error('The browser took too long to start (it may be low on memory). Please try again.')),
      ms,
    );
  });
  try {
    await Promise.race([ensureBrowser(), timeout]);
  } catch (e) {
    await closeBrowser('launch-failed').catch(() => {});
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function captureState() {
  if (!page) return;
  try {
    currentUrl = page.url();
    currentTitle = await withTimeout(page.title(), 5000, 'title').catch(() => currentTitle);
    const shot = await withTimeout(page.screenshot({ type: 'png', fullPage: false }), 12000, 'screenshot');
    latestScreenshot = Buffer.from(shot);
  } catch {
    // capture is best-effort; keep the previous frame on failure
  }
}

function bumpIdle() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    closeBrowser('idle-timeout').catch(() => {});
  }, IDLE_CLOSE_MS);
}

function ok(message: string, output: any = {}): EvaBrowseResult {
  // A successful action means the browser recovered, so clear any prior error
  // banner the UI is showing.
  lastError = '';
  return { success: true, output: { url: currentUrl, title: currentTitle, ...output }, message };
}

function fail(action: string, message: string): EvaBrowseResult {
  lastError = message;
  logAction(action, message, false);
  return { success: false, output: { url: currentUrl }, message };
}

function blockResult(action: string, what: string, reason: string): EvaBrowseResult {
  const msg = `Blocked for safety: this looks like money, payments, or billing, which Eva is never allowed to do (${reason}).`;
  lastError = msg;
  logAction(action, `BLOCKED ${what} (${reason})`, false);
  return { success: false, output: { blocked: true, reason }, message: msg };
}

async function doBrowse(action: string, params: Record<string, any>): Promise<EvaBrowseResult> {
  // Request-only safety guards run BEFORE the browser launches, so a blocked
  // request never even starts Chromium and the block holds even if the browser
  // cannot start.
  if (action === 'navigate') {
    let url0 = String(params.url || '').trim();
    if (url0 && !/^https?:\/\//i.test(url0)) url0 = 'https://' + url0;
    const pre = paymentBlock(url0);
    if (pre) return blockResult('navigate', url0, pre);
  }
  if (action === 'type') {
    if (looksLikePaymentText(String(params.text ?? ''))) {
      return blockResult('type', 'sensitive-number', 'payment-data');
    }
  }
  status = 'busy';
  try {
    await ensureBrowserWithTimeout();
    bumpIdle();

    switch (action) {
      case 'navigate': {
        let url = String(params.url || '').trim();
        if (!url) return fail('navigate', 'No URL was provided');
        if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
        const blocked = paymentBlock(url);
        if (blocked) return blockResult('navigate', url, blocked);
        // Reroute Google searches to a bot-friendly engine before navigating, so
        // she never lands on the "unusual traffic" CAPTCHA wall in the first place.
        url = botFriendlySearchUrl(url);
        try {
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        } catch (e: any) {
          await captureState();
          return fail('navigate', `Could not fully load ${url}: ${e.message}`);
        }
        await delay(800);
        await captureState();
        // Backstop: if we still landed on a bot wall (e.g. a Google /sorry/
        // redirect from a link), retry the same query through DuckDuckGo so she
        // is never left stranded on a CAPTCHA page.
        if (await looksLikeBotWall()) {
          const q = googleSearchQuery(page.url());
          if (q) {
            try {
              await page.goto(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
              await delay(800);
              await captureState();
            } catch {
              // best-effort recovery; keep whatever we already captured
            }
          }
        }
        logAction('navigate', `Opened ${currentUrl}`, true);
        return ok(`Opened ${currentTitle || currentUrl}`);
      }

      case 'click': {
        const blockedNow = paymentBlock(page.url());
        if (blockedNow) return blockResult('click', page.url(), blockedNow);
        const selector = params.selector ? String(params.selector) : '';
        const text = params.text ? String(params.text) : '';
        let clicked = false;
        let label = selector || text;
        if (selector) {
          const el = await page.$(selector);
          if (el) {
            const elText = (await page.evaluate(
              (e: any) => (e.innerText || e.value || '').slice(0, 80), el,
            )) || '';
            if (looksLikePaymentClick(elText)) return blockResult('click', elText, 'payment-button');
            await el.click();
            clicked = true;
            label = elText || selector;
          }
        } else if (text) {
          if (looksLikePaymentClick(text)) return blockResult('click', text, 'payment-button');
          clicked = await page.evaluate((t: string) => {
            const els = Array.from(
              document.querySelectorAll(
                'a,button,[role="button"],input[type="submit"],input[type="button"],span,div,li',
              ),
            );
            const target = els.find((el) =>
              (el.textContent || '').trim().toLowerCase().includes(t.toLowerCase()),
            );
            if (target) {
              (target as HTMLElement).click();
              return true;
            }
            return false;
          }, text);
        }
        if (!clicked) return fail('click', `Could not find anything to click for "${label}"`);
        await delay(1000);
        await captureState();
        logAction('click', `Clicked ${label}`.slice(0, 120), true);
        return ok(`Clicked ${label}`.slice(0, 120));
      }

      case 'type': {
        const blockedNow = paymentBlock(page.url());
        if (blockedNow) return blockResult('type', page.url(), blockedNow);
        const text = String(params.text ?? '');
        if (looksLikePaymentText(text)) return blockResult('type', 'sensitive-number', 'payment-data');
        const selector = params.selector ? String(params.selector) : '';
        if (selector) {
          const fieldInfo = await page.evaluate((sel: string) => {
            const el = document.querySelector(sel) as any;
            if (!el) return null;
            return (
              (el.name || '') + ' ' + (el.id || '') + ' ' + (el.placeholder || '') + ' ' +
              (el.getAttribute && el.getAttribute('autocomplete')) + ' ' + (el.type || '')
            ).toLowerCase();
          }, selector);
          if (fieldInfo === null) return fail('type', `No field matches ${selector}`);
          if (PAYMENT_FIELD_KEYWORDS.some((k) => fieldInfo.includes(k))) {
            return blockResult('type', selector, 'payment-field');
          }
          await page.click(selector, { clickCount: 3 }).catch(() => {});
          await page.type(selector, text, { delay: 30 });
        } else {
          await page.keyboard.type(text, { delay: 30 });
        }
        if (params.enter) await page.keyboard.press('Enter');
        await delay(800);
        await captureState();
        logAction('type', `Typed ${text.length} chars${selector ? ` into ${selector}` : ''}`, true);
        return ok(`Typed text${params.enter ? ' and pressed Enter' : ''}`);
      }

      case 'scroll': {
        const dir = String(params.direction || 'down').toLowerCase();
        const amount = Number(params.amount) || 600;
        await page.evaluate(
          (d: string, a: number) => window.scrollBy(0, d === 'up' ? -a : a),
          dir, amount,
        );
        await delay(400);
        await captureState();
        logAction('scroll', `Scrolled ${dir}`, true);
        return ok(`Scrolled ${dir}`);
      }

      case 'back': {
        await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {});
        await delay(600);
        await captureState();
        logAction('back', `Went back to ${currentUrl}`, true);
        return ok('Went back');
      }

      case 'read': {
        const content = await page.evaluate(
          () => (document.body && document.body.innerText ? document.body.innerText.slice(0, 6000) : ''),
        );
        await captureState();
        logAction('read', `Read page (${content.length} chars)`, true);
        return ok('Read the page', { text: content });
      }

      case 'screenshot':
      case 'status': {
        await captureState();
        return ok(`Current page: ${currentTitle || currentUrl || 'blank'}`);
      }

      default:
        return fail(action || 'unknown', `Unknown browser action: ${action}`);
    }
  } catch (e: any) {
    return fail(action, e?.message || 'Browser action failed');
  } finally {
    if (status !== 'closed') status = 'idle';
  }
}

export async function evaBrowse(action: string, params: Record<string, any> = {}): Promise<EvaBrowseResult> {
  // Final backstop: if a single action somehow wedges (a hung page call on an
  // overloaded box), the whole opChain would otherwise be blocked forever and
  // every later action would silently queue behind it. Cap each action; on a
  // blown budget, tear the browser down so the next action starts clean.
  const OP_BUDGET_MS = 120000;
  const run = opChain.then(() =>
    withTimeout(doBrowse(action, params), OP_BUDGET_MS, `browser ${action}`).catch(
      async (e: any): Promise<EvaBrowseResult> => {
        lastError = e?.message || `Browser ${action} timed out`;
        logAction(action, lastError, false);
        await closeBrowser('watchdog-timeout').catch(() => {});
        return { success: false, output: {}, message: lastError };
      },
    ),
  );
  // Keep the chain alive even if one action rejects.
  opChain = run.catch(() => {});
  return run;
}

export function getBrowserState(): EvaBrowserState {
  return {
    running: !!browser,
    status,
    url: currentUrl,
    title: currentTitle,
    actions: actions.slice(-40),
    updatedAt: actions.length ? actions[actions.length - 1].at : 0,
    lastError,
    hasScreenshot: !!latestScreenshot,
  };
}

export function getLatestScreenshot(): Buffer | null {
  return latestScreenshot;
}

export async function closeBrowser(reason = 'manual') {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  try {
    if (browser) await browser.close();
  } catch {
    // ignore close errors
  }
  browser = null;
  page = null;
  status = 'closed';
  // Clear the error banner only on a clean close. Failure-driven closes
  // (watchdog-timeout, launch-failed) set lastError on purpose, so leave it.
  if (reason === 'manual' || reason === 'idle-timeout') lastError = '';
  logAction('close', `Browser closed (${reason})`, true);
}
