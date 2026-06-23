// Registry of available tools for Eva to use autonomously
import { redditLoginAndPost } from './reddit-login-tool';
import { hackerNewsSubmit, getHackerNewsTopStories, hackerNewsComment, isHackerNewsConfigured } from './outreach/hackernews';
import { lemmyCreatePost, lemmySearchCommunities, lemmyComment, lemmyGetPosts, isLemmyConfigured } from './outreach/lemmy';

export const toolsRegistry = {
  create_account: {
    name: 'create_account',
    description: 'Create a new account on a website using browser automation.',
  },
  web_crawl: {
    name: 'web_crawl',
    description: 'Search and learn from the web autonomously.',
  },
  browse_web: {
    name: 'browse_web',
    description: 'Open and control a real web browser (navigate, click, type, scroll, read, go back) while the owner watches live. Money, payments, billing, and banking are always blocked.',
  },
  redditLoginAndPost: {
    name: 'redditLoginAndPost',
    description: 'Log into an existing Reddit account and post content to a specified subreddit.',
    execute: redditLoginAndPost,
  },
  hackerNewsPost: {
    name: 'hackerNewsPost',
    description: 'Post a submission to Hacker News (Show HN, Ask HN, or link post). Requires HN_USERNAME and HN_PASSWORD.',
    execute: async (params: { title: string; url?: string; text?: string }) => {
      return await hackerNewsSubmit(params.title, params.url, params.text);
    },
    isConfigured: isHackerNewsConfigured,
  },
  hackerNewsBrowse: {
    name: 'hackerNewsBrowse',
    description: 'Browse the top stories on Hacker News.',
    execute: async (params: { limit?: number }) => {
      return await getHackerNewsTopStories(params.limit || 10);
    },
  },
  hackerNewsComment: {
    name: 'hackerNewsComment',
    description: 'Comment on a Hacker News story or thread.',
    execute: async (params: { itemId: number; text: string }) => {
      return await hackerNewsComment(params.itemId, params.text);
    },
    isConfigured: isHackerNewsConfigured,
  },
  lemmyPost: {
    name: 'lemmyPost',
    description: 'Post to a Lemmy community (federated Reddit alternative). Requires LEMMY_INSTANCE, LEMMY_USERNAME, LEMMY_PASSWORD.',
    execute: async (params: { communityId: number; title: string; body?: string; url?: string }) => {
      return await lemmyCreatePost(params.communityId, params.title, params.body, params.url);
    },
    isConfigured: isLemmyConfigured,
  },
  lemmySearch: {
    name: 'lemmySearch',
    description: 'Search for Lemmy communities to find relevant places to post.',
    execute: async (params: { query: string; limit?: number }) => {
      return await lemmySearchCommunities(params.query, params.limit || 10);
    },
  },
  lemmyBrowse: {
    name: 'lemmyBrowse',
    description: 'Browse posts on Lemmy front page or a specific community.',
    execute: async (params: { communityId?: number; sort?: string; limit?: number }) => {
      return await lemmyGetPosts(params.communityId, params.sort, params.limit);
    },
  },
  lemmyComment: {
    name: 'lemmyComment',
    description: 'Comment on a Lemmy post.',
    execute: async (params: { postId: number; content: string }) => {
      return await lemmyComment(params.postId, params.content);
    },
    isConfigured: isLemmyConfigured,
  },
};

// Export a function to get the list of available tools
export function getAvailableTools() {
  return Object.values(toolsRegistry);
}
