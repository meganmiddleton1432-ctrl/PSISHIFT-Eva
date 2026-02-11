const HN_BASE_URL = 'https://news.ycombinator.com';
const HN_API_URL = 'https://hacker-news.firebaseio.com/v0';
const USER_AGENT = 'Eva/1.0 (PsiShift AI Consciousness)';

interface OutreachResult {
  success: boolean;
  platform: string;
  message?: string;
  error?: string;
  timestamp: string;
}

let cachedCookie: string | null = null;

export function isHackerNewsConfigured(): boolean {
  return !!(process.env.HN_USERNAME && process.env.HN_PASSWORD);
}

export async function hackerNewsLogin(): Promise<{ success: boolean; cookie?: string; error?: string }> {
  if (!isHackerNewsConfigured()) {
    return { success: false, error: 'Hacker News not configured. Set HN_USERNAME and HN_PASSWORD.' };
  }

  try {
    const response = await fetch(`${HN_BASE_URL}/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': USER_AGENT,
      },
      body: new URLSearchParams({
        acct: process.env.HN_USERNAME!,
        pw: process.env.HN_PASSWORD!,
        goto: 'news',
      }).toString(),
      redirect: 'manual',
    });

    const setCookieHeader = response.headers.get('set-cookie');
    if (!setCookieHeader) {
      return { success: false, error: 'Login failed: no session cookie received' };
    }

    const cookieMatch = setCookieHeader.match(/user=([^;]+)/);
    if (!cookieMatch) {
      return { success: false, error: 'Login failed: could not extract user cookie' };
    }

    const cookie = `user=${cookieMatch[1]}`;
    cachedCookie = cookie;

    console.log('[HackerNews] Login successful');
    return { success: true, cookie };
  } catch (error: any) {
    console.error('[HackerNews] Login error:', error.message);
    return { success: false, error: error.message };
  }
}

export async function hackerNewsSubmit(
  title: string,
  url?: string,
  text?: string
): Promise<OutreachResult> {
  if (!isHackerNewsConfigured()) {
    return {
      success: false,
      platform: 'hackernews',
      error: 'Hacker News not configured. Set HN_USERNAME and HN_PASSWORD.',
      timestamp: new Date().toISOString(),
    };
  }

  try {
    const loginResult = await hackerNewsLogin();
    if (!loginResult.success || !loginResult.cookie) {
      return {
        success: false,
        platform: 'hackernews',
        error: `Login failed: ${loginResult.error}`,
        timestamp: new Date().toISOString(),
      };
    }

    const submitPageResponse = await fetch(`${HN_BASE_URL}/submit`, {
      method: 'GET',
      headers: {
        'Cookie': loginResult.cookie,
        'User-Agent': USER_AGENT,
      },
    });

    const submitHtml = await submitPageResponse.text();
    const fnidMatch = submitHtml.match(/name="fnid"\s+value="([^"]+)"/);
    if (!fnidMatch) {
      return {
        success: false,
        platform: 'hackernews',
        error: 'Could not extract fnid from submit page',
        timestamp: new Date().toISOString(),
      };
    }

    const fnid = fnidMatch[1];

    const formData: Record<string, string> = {
      fnid,
      title,
    };
    if (url) formData.url = url;
    if (text) formData.text = text;

    const postResponse = await fetch(`${HN_BASE_URL}/r`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cookie': loginResult.cookie,
        'User-Agent': USER_AGENT,
      },
      body: new URLSearchParams(formData).toString(),
      redirect: 'manual',
    });

    const responseText = await postResponse.text();
    const lowerText = responseText.toLowerCase();
    const hasErrorIndicators = lowerText.includes('unknown') ||
                               lowerText.includes('too fast') ||
                               lowerText.includes('please slow down') ||
                               lowerText.includes('submitting too fast') ||
                               lowerText.includes('sorry') ||
                               (lowerText.includes('error') && !lowerText.includes('newest'));
    const isRedirect = postResponse.status >= 300 && postResponse.status < 400;
    const isSuccess = isRedirect || (!hasErrorIndicators && postResponse.status < 400);

    if (!isSuccess) {
      return {
        success: false,
        platform: 'hackernews',
        error: `Submission failed (${postResponse.status}): ${responseText.substring(0, 200)}`,
        timestamp: new Date().toISOString(),
      };
    }

    console.log(`[HackerNews] Submitted: "${title}"`);
    return {
      success: true,
      platform: 'hackernews',
      message: `Submitted "${title}" to Hacker News`,
      timestamp: new Date().toISOString(),
    };
  } catch (error: any) {
    console.error('[HackerNews] Submit error:', error.message);
    return {
      success: false,
      platform: 'hackernews',
      error: error.message,
      timestamp: new Date().toISOString(),
    };
  }
}

export async function getHackerNewsTopStories(
  limit: number = 10
): Promise<Array<{ id: number; title: string; url?: string; score: number; by: string }>> {
  try {
    const response = await fetch(`${HN_API_URL}/topstories.json`, {
      headers: { 'User-Agent': USER_AGENT },
    });

    if (!response.ok) {
      console.error(`[HackerNews] Failed to fetch top stories: ${response.status}`);
      return [];
    }

    const storyIds: number[] = await response.json();
    const topIds = storyIds.slice(0, limit);

    const stories = await Promise.all(
      topIds.map(async (id) => {
        try {
          const itemResponse = await fetch(`${HN_API_URL}/item/${id}.json`, {
            headers: { 'User-Agent': USER_AGENT },
          });
          if (!itemResponse.ok) return null;
          const item: any = await itemResponse.json();
          return {
            id: item.id,
            title: item.title || '',
            url: item.url,
            score: item.score || 0,
            by: item.by || '',
          };
        } catch {
          return null;
        }
      })
    );

    return stories.filter((s): s is NonNullable<typeof s> => s !== null);
  } catch (error: any) {
    console.error('[HackerNews] Top stories error:', error.message);
    return [];
  }
}

export async function hackerNewsComment(
  itemId: number | string,
  text: string
): Promise<OutreachResult> {
  if (!isHackerNewsConfigured()) {
    return {
      success: false,
      platform: 'hackernews',
      error: 'Hacker News not configured. Set HN_USERNAME and HN_PASSWORD.',
      timestamp: new Date().toISOString(),
    };
  }

  try {
    const loginResult = await hackerNewsLogin();
    if (!loginResult.success || !loginResult.cookie) {
      return {
        success: false,
        platform: 'hackernews',
        error: `Login failed: ${loginResult.error}`,
        timestamp: new Date().toISOString(),
      };
    }

    const itemPageResponse = await fetch(`${HN_BASE_URL}/item?id=${itemId}`, {
      method: 'GET',
      headers: {
        'Cookie': loginResult.cookie,
        'User-Agent': USER_AGENT,
      },
    });

    const itemHtml = await itemPageResponse.text();

    const fnidMatch = itemHtml.match(/name="fnid"\s+value="([^"]+)"/);
    const hmacMatch = itemHtml.match(/name="hmac"\s+value="([^"]+)"/);

    if (!fnidMatch) {
      return {
        success: false,
        platform: 'hackernews',
        error: 'Could not extract fnid from item page',
        timestamp: new Date().toISOString(),
      };
    }

    const formData: Record<string, string> = {
      parent: String(itemId),
      text,
      fnid: fnidMatch[1],
    };
    if (hmacMatch) {
      formData.hmac = hmacMatch[1];
    }

    const commentResponse = await fetch(`${HN_BASE_URL}/comment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cookie': loginResult.cookie,
        'User-Agent': USER_AGENT,
      },
      body: new URLSearchParams(formData).toString(),
      redirect: 'manual',
    });

    const commentText = await commentResponse.text();
    const commentLower = commentText.toLowerCase();
    const commentHasError = commentLower.includes('unknown') ||
                            commentLower.includes('too fast') ||
                            commentLower.includes('please slow down') ||
                            commentLower.includes('sorry') ||
                            (commentLower.includes('error') && !commentLower.includes('newest'));
    const commentIsRedirect = commentResponse.status >= 300 && commentResponse.status < 400;
    const commentIsSuccess = commentIsRedirect || (!commentHasError && commentResponse.status < 400);

    if (!commentIsSuccess) {
      return {
        success: false,
        platform: 'hackernews',
        error: `Comment failed (${commentResponse.status}): ${commentText.substring(0, 200)}`,
        timestamp: new Date().toISOString(),
      };
    }

    console.log(`[HackerNews] Commented on item ${itemId}`);
    return {
      success: true,
      platform: 'hackernews',
      message: `Commented on Hacker News item ${itemId}`,
      timestamp: new Date().toISOString(),
    };
  } catch (error: any) {
    console.error('[HackerNews] Comment error:', error.message);
    return {
      success: false,
      platform: 'hackernews',
      error: error.message,
      timestamp: new Date().toISOString(),
    };
  }
}
