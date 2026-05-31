const isDev = process.env.NODE_ENV !== 'production';

export const featureFlags = {
  ENABLE_SELF_MODIFY: true,
  // Default OFF so Eva does not run her background loops (which make paid Grok
  // API calls) on her own. She only uses Grok when you actually chat with her.
  // The owner can turn this back on at runtime via setFeatureFlag if wanted.
  ENABLE_AUTONOMOUS_AGENT: false,
  ENABLE_OUTREACH: true,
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
