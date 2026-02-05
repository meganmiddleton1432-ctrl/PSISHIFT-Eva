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
    await ig.simulate.preLoginFlow();
    const auth = await ig.account.login(username, password);
    console.log('[Instagram] Login successful, user pk:', auth.pk);
    await ig.simulate.postLoginFlow();
    await saveSession(ig);
    igClient = ig;
    loggedIn = true;
    return ig;
  } catch (error: any) {
    const isCheckpoint = error instanceof IgCheckpointError;
    const isChallengeMessage = error.message && (
      error.message.includes('challenge_required') ||
      error.message.includes('send you an email') ||
      error.message.includes('get back into your account') ||
      error.message.includes('confirm it')
    );
    
    if (isCheckpoint || isChallengeMessage) {
      console.log('[Instagram] Challenge/checkpoint detected, attempting to resolve...');
      igClient = ig;

      const body = error.response?.body;
      if (body) {
        console.log('[Instagram] Error response body:', JSON.stringify(body).substring(0, 500));
      }

      const challengeUrl = body?.challenge?.api_path || body?.challenge?.url;
      if (challengeUrl) {
        console.log('[Instagram] Found challenge URL:', challengeUrl);
        try {
          ig.state.checkpoint = body.challenge;
          await ig.challenge.auto(true);
          console.log('[Instagram] Challenge auto-triggered — check your email/SMS for a verification code');
          throw new Error('Challenge required: Instagram sent a verification code to your email/phone. Use POST /api/outreach/instagram/challenge with {"code":"123456"} to complete.');
        } catch (challengeErr: any) {
          if (challengeErr.message.includes('Challenge required')) throw challengeErr;
          console.error('[Instagram] Challenge auto-resolve failed:', challengeErr.message);
        }
      }

      try {
        await ig.challenge.auto(true);
        console.log('[Instagram] Challenge auto-triggered (fallback)');
        throw new Error('Challenge required: Instagram sent a verification code. Use POST /api/outreach/instagram/challenge with {"code":"123456"} to complete.');
      } catch (challengeErr: any) {
        if (challengeErr.message.includes('Challenge required')) throw challengeErr;
        console.error('[Instagram] Challenge fallback failed:', challengeErr.message);
        throw new Error(`Instagram needs verification. Open Instagram on your phone, approve the login attempt from this location, then try again. (${error.message})`);
      }
    }
    console.error('[Instagram] Login failed:', error.message);
    loggedIn = false;
    throw error;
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
