// X/Twitter API credentials are loaded from environment variables only.
// Never hardcode credentials in source files.
export const xTwitterCredentials = {
  get consumerKey() { return process.env.X_API_KEY || ""; },
  get consumerSecret() { return process.env.X_API_SECRET || ""; },
  get accessToken() { return process.env.X_ACCESS_TOKEN || ""; },
  get accessTokenSecret() { return process.env.X_ACCESS_SECRET || ""; },
};

export function isXTwitterConfigured(): boolean {
  return !!(process.env.X_API_KEY && process.env.X_API_SECRET && process.env.X_ACCESS_TOKEN && process.env.X_ACCESS_SECRET);
}
