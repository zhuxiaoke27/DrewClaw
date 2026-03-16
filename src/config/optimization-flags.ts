/**
 * Optimization feature flags for token reduction
 * Supports runtime configuration and gradual rollout
 */

export interface OptimizationFlags {
  /** Prompt caching optimization */
  promptCaching: {
    enabled: boolean;
    rolloutPercentage: number; // 0-100
  };

  /** Smart prompt loading based on conversation complexity */
  smartPromptLoading: {
    enabled: boolean;
    fallbackToFull: boolean; // Fallback to full prompt on error
    complexityDetectionMode: "simple" | "enhanced";
  };

  /** Memory file loading optimization */
  memoryOptimization: {
    enabled: boolean;
    mode: "aggressive" | "balanced" | "conservative";
    allowDynamicLoad: boolean; // Allow AI to request memory dynamically
  };
}

/** Default optimization flags - conservative settings */
export const DEFAULT_OPTIMIZATION_FLAGS: OptimizationFlags = {
  promptCaching: {
    enabled: false, // Start disabled, enable gradually
    rolloutPercentage: 0,
  },

  smartPromptLoading: {
    enabled: false,
    fallbackToFull: true, // Safety first
    complexityDetectionMode: "simple",
  },

  memoryOptimization: {
    enabled: false,
    mode: "balanced",
    allowDynamicLoad: false,
  },
};

/** Current optimization flags (can be updated at runtime) */
let currentFlags: OptimizationFlags = { ...DEFAULT_OPTIMIZATION_FLAGS };

/**
 * Get current optimization flags
 */
export function getOptimizationFlags(): Readonly<OptimizationFlags> {
  return currentFlags;
}

/**
 * Update optimization flags at runtime
 */
export function updateOptimizationFlags(
  updates: Partial<OptimizationFlags>
): void {
  currentFlags = {
    ...currentFlags,
    ...updates,
  };
}

/**
 * Reset optimization flags to defaults
 */
export function resetOptimizationFlags(): void {
  currentFlags = { ...DEFAULT_OPTIMIZATION_FLAGS };
}

/**
 * Check if a feature should be enabled for a given user/session
 * Supports gradual rollout based on percentage
 */
export function isFeatureEnabled(
  featureName: keyof OptimizationFlags,
  sessionId?: string
): boolean {
  const feature = currentFlags[featureName];

  if (!feature.enabled) {
    return false;
  }

  // For prompt caching, check rollout percentage
  if (featureName === "promptCaching") {
    const rollout = feature.rolloutPercentage;
    if (rollout >= 100) {
      return true;
    }
    if (rollout <= 0) {
      return false;
    }

    // Use session ID hash for consistent rollout
    if (sessionId) {
      const hash = hashString(sessionId);
      return (hash % 100) < rollout;
    }

    // No session ID, use random
    return Math.random() * 100 < rollout;
  }

  return true;
}

/**
 * Simple string hash function for consistent rollout
 */
function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash);
}
