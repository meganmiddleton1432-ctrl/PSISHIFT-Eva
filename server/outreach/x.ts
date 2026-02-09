import { TwitterApi } from 'twitter-api-v2';

function getClient(): TwitterApi {
  return new TwitterApi({
    appKey: process.env.X_API_KEY || '',
    appSecret: process.env.X_API_SECRET || '',
    accessToken: process.env.X_ACCESS_TOKEN || '',
    accessSecret: process.env.X_ACCESS_SECRET || ''
  });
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
    const apiKey = process.env.X_API_KEY || '';
    const accessToken = process.env.X_ACCESS_TOKEN || '';
    console.log('[X] Attempting to post tweet...');
    console.log('[X] API Key starts with:', apiKey.substring(0, 5) + '...');
    console.log('[X] Access Token starts with:', accessToken.substring(0, 10) + '...');
    const tweet = await getClient().readWrite.v2.tweet(text);
    console.log('[X] Posted tweet:', tweet.data.id);
    return { success: true, tweetId: tweet.data.id };
  } catch (error: any) {
    console.error('[X] Failed to post tweet:', error.message);
    let errorMessage = error.message;
    if (error.data) {
      console.error('[X] Error details:', JSON.stringify(error.data));
      if (error.data.title === 'CreditsDepleted' || error.code === 402) {
        errorMessage = 'X/Twitter API credits are depleted. The account needs more API credits to post tweets. Visit developer.x.com to add credits.';
      }
    }
    return { success: false, error: errorMessage };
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

export async function getMyUserId(): Promise<string | null> {
  if (!isXConfigured()) return null;
  try {
    const user = await getClient().readWrite.v2.me();
    return user.data.id;
  } catch (error: any) {
    console.error('[X] Failed to get user ID:', error.message);
    return null;
  }
}

export async function getMentions(sinceId?: string): Promise<{
  success: boolean;
  mentions?: Array<{ id: string; text: string; authorId: string; createdAt?: string }>;
  newestId?: string;
  error?: string;
}> {
  if (!isXConfigured()) {
    return { success: false, error: 'X/Twitter not configured' };
  }
  try {
    const userId = await getMyUserId();
    if (!userId) return { success: false, error: 'Could not get user ID' };
    
    const options: any = { 
      max_results: 20,
      'tweet.fields': ['created_at', 'author_id', 'in_reply_to_user_id', 'referenced_tweets']
    };
    if (sinceId) options.since_id = sinceId;
    
    const mentions = await getClient().readWrite.v2.userMentionTimeline(userId, options);
    
    const results: Array<{ id: string; text: string; authorId: string; createdAt?: string }> = [];
    let newestId: string | undefined;
    
    if (mentions.data?.data) {
      for (const tweet of mentions.data.data) {
        if (!newestId) newestId = tweet.id;
        results.push({
          id: tweet.id,
          text: tweet.text,
          authorId: tweet.author_id || 'unknown',
          createdAt: tweet.created_at
        });
      }
    }
    
    console.log(`[X] Found ${results.length} mentions${sinceId ? ` since ${sinceId}` : ''}`);
    return { success: true, mentions: results, newestId };
  } catch (error: any) {
    console.error('[X] Failed to get mentions:', error.message);
    if (error.data) console.error('[X] Error details:', JSON.stringify(error.data));
    return { success: false, error: error.message };
  }
}
