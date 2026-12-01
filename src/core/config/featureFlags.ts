/**
 * Centralized Feature Flags for Mobile Application
 */

export interface FeatureFlags {
  USE_LOCAL_CHAT_HISTORY: boolean;
}

const flags: FeatureFlags = {
  USE_LOCAL_CHAT_HISTORY: false, // Default: false (preserves existing MongoDB API behavior)
};

export function getFeatureFlag<K extends keyof FeatureFlags>(flag: K): FeatureFlags[K] {
  return flags[flag];
}

export function setFeatureFlag<K extends keyof FeatureFlags>(flag: K, value: FeatureFlags[K]): void {
  flags[flag] = value;
}

export function getAllFeatureFlags(): FeatureFlags {
  return { ...flags };
}
