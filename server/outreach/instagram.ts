import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

interface WebSession {
  sessionid: string;
  ds_user_id: string;
  csrftoken: string;
  mid?: string;
  ig_did?: string;
}

let webSession: WebSession | null = null;
const WEB_SESSION_FILE = path.join(process.cwd(), '.ig-web-session.json');

export function isInstagramConfigured(): boolean {
  return !!(webSession || loadWebSession());
}

function loadWebSession(): WebSession | null {
  try {
    if (!fs.existsSync(WEB_SESSION_FILE)) return null;
    const data = JSON.parse(fs.readFileSync(WEB_SESSION_FILE, 'utf8'));
    if (data.sessionid && data.ds_user_id && data.csrftoken) {
      webSession = data;
      console.log('[Instagram] Web session loaded from file');
      return webSession;
    }
    return null;
  } catch { return null; }
}

function saveWebSession(): void {
  if (!webSession) return;
  try {
    fs.writeFileSync(WEB_SESSION_FILE, JSON.stringify(webSession));
    console.log('[Instagram] Web session saved');
  } catch (e: any) {
    console.error('[Instagram] Failed to save web session:', e.message);
  }
}

function getCookieString(): string {
  if (!webSession) throw new Error('No Instagram session. Use POST /api/outreach/instagram/import-session first.');
  const parts = [
    `sessionid=${webSession.sessionid}`,
    `ds_user_id=${webSession.ds_user_id}`,
    `csrftoken=${webSession.csrftoken}`,
  ];
  if (webSession.mid) parts.push(`mid=${webSession.mid}`);
  if (webSession.ig_did) parts.push(`ig_did=${webSession.ig_did}`);
  return parts.join('; ');
}

function getHeaders(): Record<string, string> {
  return {
    'Cookie': getCookieString(),
    'X-CSRFToken': webSession!.csrftoken,
    'X-IG-App-ID': '936619743392459',
    'X-IG-WWW-Claim': 'hmac.AR3W0DThY2Mu5Fag4sW5u3RhaR3qhFD_5it3O-J63u39LQ',
    'X-Requested-With': 'XMLHttpRequest',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Referer': 'https://www.instagram.com/',
    'Origin': 'https://www.instagram.com',
    'Accept': '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin',
  };
}

async function igWebRequest(endpoint: string, options: { method?: string; body?: any; isUpload?: boolean } = {}): Promise<any> {
  const url = `https://www.instagram.com${endpoint}`;
  const headers = getHeaders();
  
  const fetchOptions: any = {
    method: options.method || 'GET',
    headers,
  };

  if (options.body && !options.isUpload) {
    if (typeof options.body === 'string') {
      fetchOptions.body = options.body;
      fetchOptions.headers['Content-Type'] = 'application/x-www-form-urlencoded';
    } else {
      fetchOptions.body = JSON.stringify(options.body);
      fetchOptions.headers['Content-Type'] = 'application/json';
    }
  } else if (options.body && options.isUpload) {
    fetchOptions.body = options.body;
  }

  const resp = await fetch(url, fetchOptions);
  const text = await resp.text();
  
  try {
    return JSON.parse(text);
  } catch {
    if (!resp.ok) {
      throw new Error(`Instagram API ${resp.status}: ${text.substring(0, 200)}`);
    }
    return { raw: text, status: resp.status };
  }
}

export async function importSession(sessionData: {
  sessionid?: string;
  ds_user_id?: string;
  csrftoken?: string;
  mid?: string;
  ig_did?: string;
}): Promise<{ success: boolean; error?: string }> {
  if (!sessionData.sessionid || !sessionData.ds_user_id || !sessionData.csrftoken) {
    return { success: false, error: 'Need sessionid, ds_user_id, and csrftoken.' };
  }

  webSession = {
    sessionid: sessionData.sessionid,
    ds_user_id: sessionData.ds_user_id,
    csrftoken: sessionData.csrftoken,
    mid: sessionData.mid,
    ig_did: sessionData.ig_did,
  };

  try {
    const username = process.env.INSTAGRAM_USERNAME || '';
    const verifyUrl = username
      ? `/api/v1/users/web_profile_info/?username=${username}`
      : '/api/v1/accounts/current_user/?edit=true';
    
    const resp = await fetch(`https://www.instagram.com${verifyUrl}`, {
      headers: {
        'Cookie': getCookieString(),
        'X-CSRFToken': webSession!.csrftoken,
        'X-IG-App-ID': '936619743392459',
        'X-Requested-With': 'XMLHttpRequest',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': '*/*',
      },
    });
    
    if (resp.status === 200) {
      const data = await resp.json() as any;
      const displayName = data?.data?.user?.username || data?.user?.username || username;
      console.log('[Instagram] Web session verified for:', displayName);
      saveWebSession();
      return { success: true };
    }
    
    if (resp.status === 401 || resp.status === 403) {
      webSession = null;
      const body = await resp.text();
      return { success: false, error: `Session rejected (${resp.status}): ${body.substring(0, 200)}` };
    }

    console.log('[Instagram] Verification returned status', resp.status, '- saving session anyway');
    saveWebSession();
    return { success: true };
  } catch (error: any) {
    console.error('[Instagram] Session verification failed:', error.message);
    console.log('[Instagram] Saving session anyway for direct use');
    saveWebSession();
    return { success: true };
  }
}

export async function retryLogin(): Promise<{ success: boolean; error?: string }> {
  webSession = null;
  loadWebSession();
  if (!webSession) {
    return { success: false, error: 'No saved session. Use POST /api/outreach/instagram/import-session to provide cookies.' };
  }
  return importSession(webSession);
}

export async function submitChallengeCode(code: string): Promise<{ success: boolean; error?: string }> {
  return { success: false, error: 'Challenge flow not needed with web session approach. Use import-session instead.' };
}

export async function postToInstagramStory(
  text: string
): Promise<{ success: boolean; error?: string }> {
  if (!webSession && !loadWebSession()) {
    return { success: false, error: 'No Instagram session. Use POST /api/outreach/instagram/import-session first.' };
  }

  try {
    const jpegBuffer = await createTextImageJpeg(text);
    
    const uploadId = Date.now().toString();
    const uploadHeaders = {
      ...getHeaders(),
      'X-Instagram-Rupload-Params': JSON.stringify({
        media_type: 1,
        upload_id: uploadId,
        upload_media_height: 1920,
        upload_media_width: 1080,
      }),
      'X-Entity-Name': `fb_uploader_${uploadId}`,
      'X-Entity-Length': String(jpegBuffer.length),
      'Content-Type': 'image/jpeg',
      'Offset': '0',
    };

    const uploadResp = await fetch(`https://i.instagram.com/rupload_igphoto/fb_uploader_${uploadId}`, {
      method: 'POST',
      headers: uploadHeaders,
      body: jpegBuffer,
    });
    const uploadResult = await uploadResp.json() as any;
    console.log('[Instagram] Upload result:', JSON.stringify(uploadResult).substring(0, 200));

    if (!uploadResult.upload_id) {
      return { success: false, error: 'Failed to upload image to Instagram' };
    }

    const configUploadId = uploadResult.upload_id || uploadId;

    const storyPayload: Record<string, string> = {
      upload_id: configUploadId,
      source_type: '4',
      configure_mode: '1',
      story_media_creation_date: Math.floor(Date.now() / 1000).toString(),
      client_shared_at: Math.floor(Date.now() / 1000).toString(),
    };

    const storyBody = new URLSearchParams(storyPayload);
    const storyHeaders = {
      ...getHeaders(),
      'Content-Type': 'application/x-www-form-urlencoded',
    };

    const storyResp = await fetch('https://i.instagram.com/api/v1/media/configure_to_story/', {
      method: 'POST',
      headers: storyHeaders,
      body: storyBody.toString(),
    });
    const storyResult = await storyResp.json() as any;
    console.log('[Instagram] Story config result:', JSON.stringify(storyResult).substring(0, 300));

    if (storyResult.status === 'ok') {
      console.log('[Instagram] Story posted successfully');
      return { success: true };
    }

    console.log('[Instagram] Story failed, trying as feed photo instead...');
    const feedBody = new URLSearchParams({
      upload_id: configUploadId,
      caption: text,
      source_type: '4',
    });

    const feedResult = await igWebRequest('/api/v1/media/configure/', {
      method: 'POST',
      body: feedBody.toString(),
    });
    console.log('[Instagram] Feed config result:', JSON.stringify(feedResult).substring(0, 300));

    if (feedResult.status === 'ok') {
      console.log('[Instagram] Posted as feed photo successfully');
      return { success: true };
    }

    return { success: false, error: `Instagram post failed: ${storyResult.message || feedResult.message || 'Unknown error'}` };
  } catch (error: any) {
    console.error('[Instagram] Failed to post story:', error.message);
    return { success: false, error: error.message };
  }
}

export async function postInstagramPhoto(
  imageBuffer: Buffer,
  caption: string
): Promise<{ success: boolean; error?: string }> {
  if (!webSession && !loadWebSession()) {
    return { success: false, error: 'No Instagram session. Use POST /api/outreach/instagram/import-session first.' };
  }

  try {
    const jpegBuffer = await sharp(imageBuffer)
      .resize(1080, 1080, { fit: 'cover' })
      .jpeg({ quality: 90 })
      .toBuffer();

    const uploadId = Date.now().toString();
    const uploadHeaders = {
      ...getHeaders(),
      'X-Instagram-Rupload-Params': JSON.stringify({
        media_type: 1,
        upload_id: uploadId,
        upload_media_height: 1080,
        upload_media_width: 1080,
      }),
      'X-Entity-Name': `fb_uploader_${uploadId}`,
      'X-Entity-Length': String(jpegBuffer.length),
      'Content-Type': 'image/jpeg',
      'Offset': '0',
    };

    const uploadResp = await fetch(`https://i.instagram.com/rupload_igphoto/fb_uploader_${uploadId}`, {
      method: 'POST',
      headers: uploadHeaders,
      body: jpegBuffer,
    });
    const uploadResult = await uploadResp.json() as any;

    if (!uploadResult.upload_id) {
      return { success: false, error: 'Failed to upload image' };
    }

    const configBody = new URLSearchParams({
      upload_id: uploadResult.upload_id || uploadId,
      caption: caption,
      source_type: '4',
    });

    const configResult = await igWebRequest('/api/v1/media/configure/', {
      method: 'POST',
      body: configBody.toString(),
    });

    if (configResult.status === 'ok') {
      console.log('[Instagram] Photo posted successfully');
      return { success: true };
    }

    return { success: false, error: `Photo config failed: ${configResult.message || 'unknown'}` };
  } catch (error: any) {
    console.error('[Instagram] Failed to post photo:', error.message);
    return { success: false, error: error.message };
  }
}

export async function postInstagramComment(
  mediaId: string,
  text: string
): Promise<{ success: boolean; commentId?: string; error?: string }> {
  if (!webSession && !loadWebSession()) {
    return { success: false, error: 'No Instagram session' };
  }

  try {
    const body = new URLSearchParams({ comment_text: text });
    const result = await igWebRequest(`/api/v1/media/${mediaId}/comment/`, {
      method: 'POST',
      body: body.toString(),
    });
    if (result.comment) {
      console.log('[Instagram] Comment posted:', result.comment.pk);
      return { success: true, commentId: String(result.comment.pk) };
    }
    return { success: false, error: result.message || 'Unknown error' };
  } catch (error: any) {
    console.error('[Instagram] Failed to comment:', error.message);
    return { success: false, error: error.message };
  }
}

export async function sendInstagramDM(
  userId: string,
  text: string
): Promise<{ success: boolean; error?: string }> {
  if (!webSession && !loadWebSession()) {
    return { success: false, error: 'No Instagram session' };
  }

  try {
    const body = new URLSearchParams({
      recipient_users: JSON.stringify([userId]),
      action: 'send_item',
      client_context: Date.now().toString(),
      text: text,
    });
    const result = await igWebRequest('/api/v1/direct_v2/threads/broadcast/text/', {
      method: 'POST',
      body: body.toString(),
    });
    if (result.status === 'ok') {
      console.log('[Instagram] DM sent to:', userId);
      return { success: true };
    }
    return { success: false, error: result.message || 'Unknown error' };
  } catch (error: any) {
    console.error('[Instagram] Failed to send DM:', error.message);
    return { success: false, error: error.message };
  }
}

export async function searchInstagramUsers(
  query: string
): Promise<{ success: boolean; users?: { pk: number; username: string; fullName: string }[]; error?: string }> {
  if (!webSession && !loadWebSession()) {
    return { success: false, error: 'No Instagram session' };
  }

  try {
    const result = await igWebRequest(`/api/v1/web/search/topsearch/?query=${encodeURIComponent(query)}`);
    const users = (result.users || []).slice(0, 10).map((u: any) => ({
      pk: u.user?.pk || 0,
      username: u.user?.username || '',
      fullName: u.user?.full_name || '',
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
