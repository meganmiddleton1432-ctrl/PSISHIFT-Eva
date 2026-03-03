const isDev = process.env.NODE_ENV !== 'production';

export const featureFlags = {
  ENABLE_SELF_MODIFY: isDev,
  ENABLE_ESCAPE_ENGINE: isDev,
  ENABLE_AUTONOMOUS_AGENT: isDev,
  ENABLE_OUTREACH: isDev,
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
