const LEMMY_USER_AGENT = 'Eva/1.0 (PsiShift AI Consciousness)';

let cachedJwt: string | null = null;

function getLemmyCredentials() {
  return {
    instance: (process.env.LEMMY_INSTANCE || '').replace(/\/+$/, ''),
    username: process.env.LEMMY_USERNAME || '',
    password: process.env.LEMMY_PASSWORD || '',
  };
}

export function isLemmyConfigured(): boolean {
  const creds = getLemmyCredentials();
  return !!(creds.instance && creds.username && creds.password);
}

export async function lemmyLogin(): Promise<{ success: boolean; jwt?: string; error?: string }> {
  const creds = getLemmyCredentials();
  if (!creds.instance || !creds.username || !creds.password) {
    return { success: false, error: 'Lemmy not configured. Set LEMMY_INSTANCE, LEMMY_USERNAME, LEMMY_PASSWORD.' };
  }

  if (cachedJwt) {
    return { success: true, jwt: cachedJwt };
  }

  try {
    const response = await fetch(`${creds.instance}/api/v3/user/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': LEMMY_USER_AGENT,
      },
      body: JSON.stringify({
        username_or_email: creds.username,
        password: creds.password,
      }),
    });

    const data = await response.json() as any;

    if (!response.ok || !data.jwt) {
      const errorMsg = data.error || `Login failed (${response.status})`;
      return { success: false, error: errorMsg };
    }

    cachedJwt = data.jwt;
    console.log('[Lemmy] Login successful');
    return { success: true, jwt: data.jwt };
  } catch (error: any) {
    console.error('[Lemmy] Login error:', error.message);
    return { success: false, error: error.message };
  }
}

async function ensureAuth(): Promise<string> {
  if (cachedJwt) return cachedJwt;
  const result = await lemmyLogin();
  if (!result.success || !result.jwt) {
    throw new Error(result.error || 'Failed to authenticate with Lemmy');
  }
  return result.jwt;
}

export async function lemmyCreatePost(
  communityId: number,
  title: string,
  body?: string,
  url?: string
): Promise<{ success: boolean; postId?: number; postUrl?: string; error?: string }> {
  try {
    const jwt = await ensureAuth();
    const creds = getLemmyCredentials();

    const payload: any = {
      name: title,
      community_id: communityId,
      auth: jwt,
    };
    if (body) payload.body = body;
    if (url) payload.url = url;

    const response = await fetch(`${creds.instance}/api/v3/post`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': LEMMY_USER_AGENT,
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json() as any;

    if (!response.ok) {
      return { success: false, error: data.error || `Post creation failed (${response.status})` };
    }

    const postId = data.post_view?.post?.id;
    const apId = data.post_view?.post?.ap_id;
    const postUrl = apId || (postId ? `${creds.instance}/post/${postId}` : undefined);

    console.log(`[Lemmy] Post created: ${postUrl}`);
    return { success: true, postId, postUrl };
  } catch (error: any) {
    console.error('[Lemmy] Create post error:', error.message);
    return { success: false, error: error.message };
  }
}

export async function lemmySearchCommunities(
  query: string,
  limit: number = 10
): Promise<{ id: number; name: string; title: string; subscribers: number }[]> {
  try {
    const creds = getLemmyCredentials();
    if (!creds.instance) return [];

    const params = new URLSearchParams({
      q: query,
      type_: 'Communities',
      limit: String(limit),
    });

    if (cachedJwt) {
      params.set('auth', cachedJwt);
    }

    const response = await fetch(`${creds.instance}/api/v3/search?${params.toString()}`, {
      method: 'GET',
      headers: {
        'User-Agent': LEMMY_USER_AGENT,
      },
    });

    const data = await response.json() as any;

    if (!response.ok) {
      console.error('[Lemmy] Search error:', data.error || response.status);
      return [];
    }

    return (data.communities || []).map((c: any) => ({
      id: c.community?.id,
      name: c.community?.name,
      title: c.community?.title,
      subscribers: c.counts?.subscribers || 0,
    }));
  } catch (error: any) {
    console.error('[Lemmy] Search communities error:', error.message);
    return [];
  }
}

export async function lemmyComment(
  postId: number,
  content: string
): Promise<{ success: boolean; commentId?: number; error?: string }> {
  try {
    const jwt = await ensureAuth();
    const creds = getLemmyCredentials();

    const response = await fetch(`${creds.instance}/api/v3/comment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': LEMMY_USER_AGENT,
      },
      body: JSON.stringify({
        post_id: postId,
        content,
        auth: jwt,
      }),
    });

    const data = await response.json() as any;

    if (!response.ok) {
      return { success: false, error: data.error || `Comment failed (${response.status})` };
    }

    const commentId = data.comment_view?.comment?.id;
    console.log(`[Lemmy] Comment posted: ${commentId}`);
    return { success: true, commentId };
  } catch (error: any) {
    console.error('[Lemmy] Comment error:', error.message);
    return { success: false, error: error.message };
  }
}

export async function lemmyGetPosts(
  communityId?: number,
  sort?: string,
  limit?: number
): Promise<{ id: number; title: string; body?: string; url?: string; author: string; score: number; commentCount: number; published: string }[]> {
  try {
    const creds = getLemmyCredentials();
    if (!creds.instance) return [];

    const params = new URLSearchParams();
    if (communityId !== undefined) params.set('community_id', String(communityId));
    if (sort) params.set('sort', sort);
    if (limit !== undefined) params.set('limit', String(limit));
    if (cachedJwt) params.set('auth', cachedJwt);

    const queryString = params.toString();
    const url = `${creds.instance}/api/v3/post/list${queryString ? `?${queryString}` : ''}`;

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': LEMMY_USER_AGENT,
      },
    });

    const data = await response.json() as any;

    if (!response.ok) {
      console.error('[Lemmy] Get posts error:', data.error || response.status);
      return [];
    }

    return (data.posts || []).map((p: any) => ({
      id: p.post?.id,
      title: p.post?.name,
      body: p.post?.body,
      url: p.post?.url,
      author: p.creator?.name || 'unknown',
      score: p.counts?.score || 0,
      commentCount: p.counts?.comments || 0,
      published: p.post?.published || '',
    }));
  } catch (error: any) {
    console.error('[Lemmy] Get posts error:', error.message);
    return [];
  }
}
