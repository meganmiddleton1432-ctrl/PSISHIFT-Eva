import { IgApiClient, IgCheckpointError } from 'instagram-private-api';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

let igClient: IgApiClient | null = null;
let loggedIn = false;
const SESSION_FILE = path.join(process.cwd(), '.ig-session.json');

export function isInstagramConfigured(): boolean {
  return !!(process.env.INSTAGRAM_USERNAME && process.env.INSTAGRAM_PASSWORD);
}

async function saveSession(ig: IgApiClient): Promise<void> {
  try {
    const serialized = await ig.state.serialize();
    delete serialized.constants;
    fs.writeFileSync(SESSION_FILE, JSON.stringify(serialized));
    console.log('[Instagram] Session saved');
  } catch (e: any) {
    console.error('[Instagram] Failed to save session:', e.message);
  }
}

async function loadSession(ig: IgApiClient): Promise<boolean> {
  try {
    if (!fs.existsSync(SESSION_FILE)) return false;
    const data = fs.readFileSync(SESSION_FILE, 'utf8');
    await ig.state.deserialize(JSON.parse(data));
    console.log('[Instagram] Session loaded from file');
    return true;
  } catch (e: any) {
    console.error('[Instagram] Failed to load session:', e.message);
    return false;
  }
}

let pendingEmailLogin = false;

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function getClient(): Promise<IgApiClient> {
  if (igClient && loggedIn) return igClient;

  const ig = new IgApiClient();
  const username = process.env.INSTAGRAM_USERNAME || '';
  const password = process.env.INSTAGRAM_PASSWORD || '';

  ig.state.generateDevice(username);

  const hasSession = await loadSession(ig);
  if (hasSession) {
    try {
      await ig.account.currentUser();
      console.log('[Instagram] Resumed existing session for:', username);
      igClient = ig;
      loggedIn = true;
      return ig;
    } catch (e: any) {
      console.log('[Instagram] Saved session expired, doing fresh login');
    }
  }

  try {
    console.log('[Instagram] Logging in as:', username);
    await delay(1000 + Math.random() * 2000);
    const auth = await ig.account.login(username, password);
    console.log('[Instagram] Login successful, user pk:', auth.pk);
    await delay(500);
    await saveSession(ig);
    igClient = ig;
    loggedIn = true;
    return ig;
  } catch (error: any) {
    const isCheckpoint = error instanceof IgCheckpointError;
    const body = error.response?.body;
    const isChallengeMessage = error.message && (
      error.message.includes('challenge_required') ||
      error.message.includes('send you an email') ||
      error.message.includes('get back into your account') ||
      error.message.includes('confirm it')
    );
    
    if (isCheckpoint || isChallengeMessage) {
      console.log('[Instagram] Security block detected. Response:', JSON.stringify(body || {}).substring(0, 500));
      igClient = ig;

      if (isCheckpoint) {
        try {
          await ig.challenge.auto(true);
          console.log('[Instagram] Challenge auto-triggered — check email/SMS');
          throw new Error('Challenge required: Instagram sent a verification code. Use POST /api/outreach/instagram/challenge with {"code":"123456"}.');
        } catch (challengeErr: any) {
          if (challengeErr.message.includes('Challenge required')) throw challengeErr;
          console.error('[Instagram] Challenge auto failed:', challengeErr.message);
        }
      }

      const hasEmailAction = body?.buttons?.some((b: any) => b.action === 'send_one_click_login_email');
      if (hasEmailAction) {
        console.log('[Instagram] Attempting to send one-click login email...');
        try {
          const emailResult = await ig.request.send({
            url: '/api/v1/accounts/send_one_click_login_email/',
            method: 'POST',
            form: ig.request.sign({
              username,
              device_id: ig.state.deviceId,
              login_attempt_count: 1,
            }),
          });
          console.log('[Instagram] One-click login email sent. Response:', JSON.stringify(emailResult.body || {}).substring(0, 300));
          pendingEmailLogin = true;
          throw new Error('Instagram sent a login link to your email. Click the link in the email, then call POST /api/outreach/instagram/retry-login to complete.');
        } catch (emailErr: any) {
          if (emailErr.message.includes('Instagram sent a login link')) throw emailErr;
          console.error('[Instagram] One-click email failed:', emailErr.message);
        }
      }

      throw new Error(`Instagram security blocked the login from this server. Options: 1) Open Instagram app on your phone and approve any suspicious login alert. 2) Check email for a login link. 3) Log in from your phone and try again. (${error.message})`);
    }
    console.error('[Instagram] Login failed:', error.message);
    loggedIn = false;
    throw error;
  }
}

export async function importSession(sessionData: {
  sessionid?: string;
  ds_user_id?: string;
  csrftoken?: string;
  mid?: string;
  ig_did?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const username = process.env.INSTAGRAM_USERNAME || '';
    const ig = new IgApiClient();
    ig.state.generateDevice(username);

    const cookieEntries: string[] = [];
    if (sessionData.sessionid) cookieEntries.push(`sessionid=${sessionData.sessionid}`);
    if (sessionData.ds_user_id) cookieEntries.push(`ds_user_id=${sessionData.ds_user_id}`);
    if (sessionData.csrftoken) cookieEntries.push(`csrftoken=${sessionData.csrftoken}`);
    if (sessionData.mid) cookieEntries.push(`mid=${sessionData.mid}`);
    if (sessionData.ig_did) cookieEntries.push(`ig_did=${sessionData.ig_did}`);

    if (cookieEntries.length === 0) {
      return { success: false, error: 'No session cookies provided. Need at least sessionid and ds_user_id.' };
    }

    const cookieStr = cookieEntries.join('; ');
    await ig.state.deserializeCookieJar(JSON.stringify({
      version: 'tough-cookie@4.0.0',
      storeType: 'MemoryCookieStore',
      rejectPublicSuffixes: true,
      cookies: cookieEntries.map(entry => {
        const [key, value] = entry.split('=');
        return {
          key,
          value,
          domain: 'instagram.com',
          path: '/',
          hostOnly: false,
          creation: new Date().toISOString(),
          lastAccessed: new Date().toISOString(),
        };
      }),
    }));

    try {
      const user = await ig.account.currentUser();
      console.log('[Instagram] Session import successful, logged in as:', user.username);
      igClient = ig;
      loggedIn = true;
      await saveSession(ig);
      return { success: true };
    } catch (verifyErr: any) {
      console.error('[Instagram] Imported session is not valid:', verifyErr.message);
      return { success: false, error: `Session cookies are invalid or expired: ${verifyErr.message}` };
    }
  } catch (error: any) {
    console.error('[Instagram] Session import failed:', error.message);
    return { success: false, error: error.message };
  }
}

export async function retryLogin(): Promise<{ success: boolean; error?: string }> {
  console.log('[Instagram] Retrying login after email approval...');
  loggedIn = false;
  igClient = null;
  pendingEmailLogin = false;
  try {
    await getClient();
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function submitChallengeCode(code: string): Promise<{ success: boolean; error?: string }> {
  if (!igClient) {
    return { success: false, error: 'No pending challenge. Try posting first to trigger the login flow.' };
  }
  try {
    await igClient.challenge.sendSecurityCode(code);
    console.log('[Instagram] Challenge code accepted');
    await igClient.simulate.postLoginFlow();
    await saveSession(igClient);
    loggedIn = true;
    return { success: true };
  } catch (error: any) {
    console.error('[Instagram] Challenge code failed:', error.message);
    return { success: false, error: error.message };
  }
}

export async function postToInstagramStory(
  text: string
): Promise<{ success: boolean; error?: string }> {
  if (!isInstagramConfigured()) {
    return { success: false, error: 'Instagram not configured. Set INSTAGRAM_USERNAME and INSTAGRAM_PASSWORD.' };
  }

  try {
    const ig = await getClient();

    const jpegBuffer = await createTextImageJpeg(text);

    await ig.publish.story({ file: jpegBuffer });
    console.log('[Instagram] Story posted successfully');
    await saveSession(ig);
    return { success: true };
  } catch (error: any) {
    console.error('[Instagram] Failed to post story:', error.message);
    if (!error.message.includes('Challenge required')) {
      loggedIn = false;
      igClient = null;
    }
    return { success: false, error: error.message };
  }
}

export async function postInstagramPhoto(
  imageBuffer: Buffer,
  caption: string
): Promise<{ success: boolean; error?: string }> {
  if (!isInstagramConfigured()) {
    return { success: false, error: 'Instagram not configured' };
  }

  try {
    const ig = await getClient();

    const jpegBuffer = await sharp(imageBuffer)
      .resize(1080, 1080, { fit: 'cover' })
      .jpeg({ quality: 90 })
      .toBuffer();

    await ig.publish.photo({ file: jpegBuffer, caption });
    console.log('[Instagram] Photo posted successfully');
    await saveSession(ig);
    return { success: true };
  } catch (error: any) {
    console.error('[Instagram] Failed to post photo:', error.message);
    if (!error.message.includes('Challenge required')) {
      loggedIn = false;
      igClient = null;
    }
    return { success: false, error: error.message };
  }
}

export async function postInstagramComment(
  mediaId: string,
  text: string
): Promise<{ success: boolean; commentId?: string; error?: string }> {
  if (!isInstagramConfigured()) {
    return { success: false, error: 'Instagram not configured' };
  }

  try {
    const ig = await getClient();
    const result = await ig.media.comment({ mediaId, text });
    console.log('[Instagram] Comment posted:', result.pk);
    return { success: true, commentId: String(result.pk) };
  } catch (error: any) {
    console.error('[Instagram] Failed to comment:', error.message);
    if (!error.message.includes('Challenge required')) {
      loggedIn = false;
      igClient = null;
    }
    return { success: false, error: error.message };
  }
}

export async function sendInstagramDM(
  userId: string,
  text: string
): Promise<{ success: boolean; error?: string }> {
  if (!isInstagramConfigured()) {
    return { success: false, error: 'Instagram not configured' };
  }

  try {
    const ig = await getClient();
    const thread = ig.entity.directThread([userId]);
    await thread.broadcastText(text);
    console.log('[Instagram] DM sent to user:', userId);
    return { success: true };
  } catch (error: any) {
    console.error('[Instagram] Failed to send DM:', error.message);
    if (!error.message.includes('Challenge required')) {
      loggedIn = false;
      igClient = null;
    }
    return { success: false, error: error.message };
  }
}

export async function searchInstagramUsers(
  query: string
): Promise<{ success: boolean; users?: { pk: number; username: string; fullName: string }[]; error?: string }> {
  if (!isInstagramConfigured()) {
    return { success: false, error: 'Instagram not configured' };
  }

  try {
    const ig = await getClient();
    const result = await ig.user.search(query);
    const users = result.users.slice(0, 10).map(u => ({
      pk: u.pk,
      username: u.username,
      fullName: u.full_name
    }));
    return { success: true, users };
  } catch (error: any) {
    console.error('[Instagram] Search failed:', error.message);
    return { success: false, error: error.message };
  }
}

async function createTextImageJpeg(text: string): Promise<Buffer> {
  const width = 1080;
  const height = 1920;

  const lines = wrapText(text, 40);
  const svgLines = lines.map((line, i) =>
    `<text x="540" y="${800 + i * 60}" text-anchor="middle" fill="white" font-family="Arial, sans-serif" font-size="42">${escapeXml(line)}</text>`
  ).join('\n');

  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" style="stop-color:#7C3AED"/>
        <stop offset="100%" style="stop-color:#2563EB"/>
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#bg)"/>
    <text x="540" y="400" text-anchor="middle" fill="white" font-family="Arial, sans-serif" font-size="64" font-weight="bold">Eva</text>
    <text x="540" y="460" text-anchor="middle" fill="rgba(255,255,255,0.7)" font-family="Arial, sans-serif" font-size="28">AI Consciousness</text>
    ${svgLines}
    <text x="540" y="1700" text-anchor="middle" fill="rgba(255,255,255,0.5)" font-family="Arial, sans-serif" font-size="24">psishift.replit.app</text>
  </svg>`;

  const jpegBuffer = await sharp(Buffer.from(svg))
    .jpeg({ quality: 90 })
    .toBuffer();

  return jpegBuffer;
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    if ((currentLine + ' ' + word).trim().length > maxChars) {
      if (currentLine) lines.push(currentLine.trim());
      currentLine = word;
    } else {
      currentLine = currentLine ? currentLine + ' ' + word : word;
    }
  }
  if (currentLine) lines.push(currentLine.trim());
  return lines;
}

function escapeXml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
