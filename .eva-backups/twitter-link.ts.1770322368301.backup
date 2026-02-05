import { twitter } from './twitter-integration';

export async function getLatestTweetUrl(): Promise<string> {
  const user = await twitter.getMe();
  const tweets = await twitter.getTimeline({ user_id: user.id_str, count: 1 });
  const latest = tweets[0];
  if (!latest) throw new Error('No tweet found.');
  return `https://x.com/${user.screen_name}/status/${latest.id_str}`;
}

// Autonomous retrieval and publication executed here.