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

/** Cache for rollout decisions when no sessionId is provided */
const rolloutCache = new Map<string, boolean>();

/**
 * Clamp a number to [min, max]
 */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Get current optimization flags
 */
export function getOptimizationFlags(): Readonly<OptimizationFlags> {
  return currentFlags;
}

/** Deep partial type for nested flag updates */
type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? Partial<T[P]> : T[P];
};

/**
 * Update optimization flags at runtime
 */
export function updateOptimizationFlags(updates: DeepPartial<OptimizationFlags>): void {
  currentFlags = {
    promptCaching: {
      ...currentFlags.promptCaching,
      ...updates.promptCaching,
      // Clamp rolloutPercentage to valid range
      ...(updates.promptCaching?.rolloutPercentage !== undefined && {
        rolloutPercentage: clamp(updates.promptCaching.rolloutPercentage, 0, 100),
      }),
    },
    smartPromptLoading: {
      ...currentFlags.smartPromptLoading,
      ...updates.smartPromptLoading,
    },
    memoryOptimization: {
      ...currentFlags.memoryOptimization,
      ...updates.memoryOptimization,
    },
  };
}

/**
 * Reset optimization flags to defaults
 */
export function resetOptimizationFlags(): void {
  currentFlags = { ...DEFAULT_OPTIMIZATION_FLAGS };
  rolloutCache.clear();
}

/**
 * Check if a feature should be enabled for a given user/session
 * Supports gradual rollout based on percentage
 */
export function isFeatureEnabled(
  featureName: keyof OptimizationFlags,
  sessionId?: string,
): boolean {
  const feature = currentFlags[featureName];

  if (!feature.enabled) {
    return false;
  }

  // For prompt caching, check rollout percentage
  if (featureName === "promptCaching") {
    const rollout = currentFlags.promptCaching.rolloutPercentage;
    if (rollout >= 100) {
      return true;
    }
    if (rollout <= 0) {
      return false;
    }

    // Use session ID hash for consistent rollout
    if (sessionId) {
      const hash = hashString(sessionId);
      return hash % 100 < rollout;
    }

    // No session ID: cache the random decision for consistency within the process
    const cacheKey = `${featureName}:${rollout}`;
    if (rolloutCache.has(cacheKey)) {
      return rolloutCache.get(cacheKey)!;
    }
    const decision = Math.random() * 100 < rollout;
    rolloutCache.set(cacheKey, decision);
    return decision;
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
