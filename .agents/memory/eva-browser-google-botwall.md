---
name: Eva live-browser Google bot wall
description: Why Eva's self-driven headless browser gets stuck on Google search, and the DuckDuckGo HTML workaround.
---

# Eva's live browser hits Google's "unusual traffic" CAPTCHA wall

Eva drives a long-lived headless Chromium (`evaBrowse` in `server/eva-browser.ts`). When she (or the autonomy loop) navigates to a normal Google search URL (`google.com/search?q=...`), Google serves its "Our systems have detected unusual traffic" / reCAPTCHA interstitial because the request comes from a datacenter IP (Replit). The old `navigate` action just did `page.goto` with no detection, so she sat stranded on the CAPTCHA page with no way forward.

**Fix pattern:** in the live browser's navigate path, rewrite Google search URLs (and Google `/sorry/` interstitials, pulling `q` out of the `continue` param) to DuckDuckGo's HTML endpoint `https://html.duckduckgo.com/html/?q=...`, which renders real results in headless Chromium without a bot challenge. Add a post-load backstop that detects a bot wall (`unusual traffic`, `/sorry/`, "before you continue to google", not-a-robot + captcha) and retries the query through DuckDuckGo once. Non-Google hosts pass through unchanged; match Google with an anchored host regex so look-alikes (evilgoogle.com, google.com.evil.com) are NOT rewritten.

**Why:** datacenter-IP Google searches in a real headless browser are essentially always blocked; there is no point retrying Google itself. DDG HTML is the reliable headless-friendly search surface.

**Important boundary:** do NOT re-run the payment/billing `paymentBlock` guard on the rewritten DDG URL. The query text lives in the URL, so an innocent search like "buy-credits" or "donate to charity" would false-positive against the blocked-token list. Payment safety is enforced on the user-provided destination BEFORE the rewrite, and the rewrite only ever targets DuckDuckGo's fixed search host, so the safety invariant still holds.

**Note:** the Scrapfly-based `web_search` path (`server/web-learning-engine.ts`) is unaffected; it queries Google through Scrapfly with `asp=true`, which defeats the bot wall server-side. This issue is specific to the live `evaBrowse` Chromium.
