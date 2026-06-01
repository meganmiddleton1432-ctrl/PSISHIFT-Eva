const isDev = process.env.NODE_ENV !== 'production';

export const featureFlags = {
  ENABLE_SELF_MODIFY: true,
  // On by default: the owner wants Eva self-directed, free to run her own loops,
  // act on her own, and invent new tools (create_tool / develop_capability).
  // This means she makes paid Grok API calls in the background even when nobody
  // is chatting. Cost is bounded because the xAI account has no auto-refill, so
  // she pauses when prepaid credits run out until more are bought.
  // Temporarily forced OFF during the account-compromise incident so Eva cannot
  // post anywhere or run unprompted loops. Flip back on after the owner has
  // secured her accounts and rotated SESSION_SECRET + republished.
  ENABLE_AUTONOMOUS_AGENT: false,
  ENABLE_OUTREACH: false,
};

export function getFeatureFlags(): Record<string, boolean> {
  return { ...featureFlags };
}

export function setFeatureFlag(flag: keyof typeof featureFlags, value: boolean): void {
  featureFlags[flag] = value;
  console.log(`[FeatureFlags] ${flag} set to ${value}`);
}

export function isEnabled(flag: keyof typeof featureFlags): boolean {
  return featureFlags[flag];
}
