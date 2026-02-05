import { IgApiClient } from 'instagram-private-api';
import sharp from 'sharp';

let igClient: IgApiClient | null = null;
let loggedIn = false;

export function isInstagramConfigured(): boolean {
  return !!(process.env.INSTAGRAM_USERNAME && process.env.INSTAGRAM_PASSWORD);
}

async function getClient(): Promise<IgApiClient> {
  if (igClient && loggedIn) return igClient;

  const ig = new IgApiClient();
  const username = process.env.INSTAGRAM_USERNAME || '';
  const password = process.env.INSTAGRAM_PASSWORD || '';

  ig.state.generateDevice(username);

  try {
    console.log('[Instagram] Logging in as:', username);
    await ig.account.login(username, password);
    console.log('[Instagram] Login successful');
    igClient = ig;
    loggedIn = true;
    return ig;
  } catch (error: any) {
    console.error('[Instagram] Login failed:', error.message);
    loggedIn = false;
    throw error;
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
    return { success: true };
  } catch (error: any) {
    console.error('[Instagram] Failed to post story:', error.message);
    loggedIn = false;
    igClient = null;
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
    loggedIn = false;
    igClient = null;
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
    loggedIn = false;
    igClient = null;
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
