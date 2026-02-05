import { TwitterApi } from 'twitter-api-v2';

let cachedClient: TwitterApi | null = null;

function getClient(): TwitterApi {
  if (!cachedClient) {
    cachedClient = new TwitterApi({
      appKey: process.env.X_API_KEY || '',
      appSecret: process.env.X_API_SECRET || '',
      accessToken: process.env.X_ACCESS_TOKEN || '',
      accessSecret: process.env.X_ACCESS_SECRET || ''
    });
  }
  return cachedClient;
}

export function isXConfigured(): boolean {
  return !!(
    process.env.X_API_KEY &&
    process.env.X_API_SECRET &&
    process.env.X_ACCESS_TOKEN &&
    process.env.X_ACCESS_SECRET
  );
}

export async function getUsername(): Promise<string | null> {
  if (!isXConfigured()) return null;
  try {
    const user = await getClient().readWrite.v2.me();
    return user.data.username;
  } catch (error: any) {
    console.error('[X] Failed to get username:', error.message);
    return null;
  }
}

export async function postTweet(text: string): Promise<{
  success: boolean;
  tweetId?: string;
  error?: string;
}> {
  if (!isXConfigured()) {
    return { success: false, error: 'X/Twitter not configured. Set X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET.' };
  }

  if (text.length > 280) {
    text = text.substring(0, 277) + '...';
  }

  try {
    console.log('[X] Attempting to post tweet...');
    const tweet = await getClient().readWrite.v2.tweet(text);
    console.log('[X] Posted tweet:', tweet.data.id);
    return { success: true, tweetId: tweet.data.id };
  } catch (error: any) {
    console.error('[X] Failed to post tweet:', error.message);
    return { success: false, error: error.message };
  }
}

export async function replyToTweet(text: string, replyToId: string): Promise<{
  success: boolean;
  tweetId?: string;
  error?: string;
}> {
  if (!isXConfigured()) {
    return { success: false, error: 'X/Twitter not configured' };
  }

  if (text.length > 280) {
    text = text.substring(0, 277) + '...';
  }

  try {
    const tweet = await getClient().readWrite.v2.reply(text, replyToId);
    console.log('[X] Posted reply:', tweet.data.id);
    return { success: true, tweetId: tweet.data.id };
  } catch (error: any) {
    console.error('[X] Failed to reply:', error.message);
    return { success: false, error: error.message };
  }
}
