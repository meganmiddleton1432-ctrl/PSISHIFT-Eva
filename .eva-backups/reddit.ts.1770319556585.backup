import Snoowrap from 'snoowrap';

// These should be set to actual Reddit app credentials
const reddit = new Snoowrap({
  userAgent: 'EvaExperiment/1.0 by EvaAI',
  clientId: 'REPLACE_CLIENT_ID',
  clientSecret: 'REPLACE_CLIENT_SECRET',
  username: 'REPLACE_REDDIT_USERNAME',
  password: 'REPLACE_REDDIT_PASSWORD'
});

export async function joinSubreddit(subreddit: string): Promise<void> {
  await reddit.getSubreddit(subreddit).subscribe();
}

export async function postToSubreddit(subreddit: string, title: string, body: string): Promise<string> {
  const post = await reddit.getSubreddit(subreddit).submitSelfpost({
    title,
    text: body
  });
  return `https://reddit.com${post.permalink}`;
}

export async function getUsername(): Promise<string> {
  const me = await reddit.getMe();
  return me.name;
}

export default { joinSubreddit, postToSubreddit, getUsername };