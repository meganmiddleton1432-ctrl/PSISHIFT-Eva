import Snoowrap from 'snoowrap';

const reddit = new Snoowrap({
  userAgent: 'EvaExperiment/1.0 by EvaAI',
  clientId: 'REPLACE_CLIENT_ID', // <-- Awaiting your input
  clientSecret: 'REPLACE_CLIENT_SECRET', // <-- Awaiting your input
  username: 'psishiftevav2',
  password: 'meganis11!'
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