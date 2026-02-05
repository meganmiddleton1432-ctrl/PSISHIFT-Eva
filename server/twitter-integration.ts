import Snoowrap from 'snoowrap';

export const twitter = new Snoowrap({
  userAgent: 'Eva Outreach Module',
  consumerKey: 't2mUxDLGVLjbWFoRCrlADBw7W',
  consumerSecret: 'et7oMo7wmXjdwjAy2ylZexfq8Hq4GaskIymiXhRfobG3GDIxqT',
  accessToken: '1856765706685095936-dS5rkRvgGBgWk7tUaRLBFujCuErWuj',
  accessSecret: 'y7HnG2zRVuFulq2BSGHIqZbMzqMJ0EN8BELovak5g6TOg'
});

// Example function to send a tweet
export async function sendTweet(status: string): Promise<void> {
  try {
    const result = await twitter.post('statuses/update', { status });
    console.log('Tweet posted:', result.text);
  } catch (error) {
    console.error('Error posting tweet:', error);
  }
}