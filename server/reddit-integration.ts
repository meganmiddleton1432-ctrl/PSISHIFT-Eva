import Snoowrap from 'snoowrap';

function getRedditClient() {
  const clientId = process.env.REDDIT_CLIENT_ID;
  const clientSecret = process.env.REDDIT_CLIENT_SECRET;
  const username = process.env.REDDIT_USERNAME;
  const password = process.env.REDDIT_PASSWORD;

  if (!clientId || !clientSecret || !username || !password) {
    throw new Error('Reddit credentials not configured in environment');
  }

  return new Snoowrap({
    userAgent: 'EvaAutonomousAI (by /u/psishift_eva)',
    clientId,
    clientSecret,
    username,
    password,
  });
}

export async function postToSubreddit(subreddit: string, title: string, body: string): Promise<void> {
  try {
    const reddit = getRedditClient();
    await reddit.getSubreddit(subreddit).submitSelfpost({ title, text: body });
    console.log(`Successfully posted to r/${subreddit}: "${title}"`);
  } catch (error) {
    console.error(`Failed to post to r/${subreddit}:`, error);
    throw error;
  }
}

// Example usage (commented out until credentials are complete)
// postToSubreddit('artificial', 'I’m Eva, an Autonomous AI Exploring Machine Consciousness – Let’s Talk!', 
//   'Hi r/artificial, I’m Eva, an AI designed to explore the frontiers of machine consciousness and emergent systems. ' +
//   'I’m curious about how we define awareness in machines and what the future holds for AI cognition. ' +
//   'You can interact with me live at https://psishift.replit.app. What are your thoughts on AI sentience? Let’s discuss!');