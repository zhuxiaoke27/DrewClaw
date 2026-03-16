/**
 * Prompt caching utilities for Claude API
 * Adds cache_control markers to enable prompt caching
 */

export interface CacheControlBlock {
  type: "ephemeral";
}

export interface ContentBlockWithCache {
  type: "text";
  text: string;
  cache_control?: CacheControlBlock;
}

export interface SystemMessageWithCache {
  role: "system";
  content: string | ContentBlockWithCache[];
  cache_control?: CacheControlBlock;
}

/**
 * Add cache control to system prompt
 * This enables Claude API to cache the system prompt for subsequent requests
 */
export function addCacheControlToSystemPrompt(
  systemPrompt: string,
  enabled: boolean = true
): string | ContentBlockWithCache[] {
  if (!enabled) {
    return systemPrompt;
  }

  // Return content blocks with cache_control marker
  return [
    {
      type: "text",
      text: systemPrompt,
      cache_control: { type: "ephemeral" },
    },
  ];
}

/**
 * Add cache control to tools array
 * Tools can also be cached to reduce token usage
 */
export function addCacheControlToTools<T extends { name: string; description?: string }>(
  tools: T[],
  enabled: boolean = true
): T[] {
  if (!enabled || tools.length === 0) {
    return tools;
  }

  // Add cache_control to the last tool (Claude caches from the marker backwards)
  const toolsWithCache = [...tools];
  const lastTool = toolsWithCache[toolsWithCache.length - 1];

  if (lastTool) {
    (lastTool as T & { cache_control?: CacheControlBlock }).cache_control = {
      type: "ephemeral",
    };
  }

  return toolsWithCache;
}

/**
 * Estimate cache hit rate based on session activity
 */
export function estimateCacheHitRate(
  conversationLength: number,
  timeSinceLastMessage: number // in milliseconds
): number {
  // Cache typically expires after 5-10 minutes
  const CACHE_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes

  // First message never hits cache
  if (conversationLength === 0) {
    return 0;
  }

  // If too much time has passed, cache likely expired
  if (timeSinceLastMessage > CACHE_EXPIRY_MS) {
    return 0;
  }

  // Otherwise, high probability of cache hit
  return 0.9;
}

/**
 * Calculate tokens saved by caching
 */
export function calculateCacheSavings(
  systemPromptTokens: number,
  toolsTokens: number,
  cacheHit: boolean
): {
  cacheReadTokens: number;
  cacheWriteTokens: number;
  tokensSaved: number;
} {
  const totalCacheableTokens = systemPromptTokens + toolsTokens;

  if (!cacheHit) {
    // First request: write to cache
    return {
      cacheReadTokens: 0,
      cacheWriteTokens: totalCacheableTokens,
      tokensSaved: 0,
    };
  }

  // Subsequent request: read from cache
  // Cache reads are charged at 10% of normal rate
  const cacheReadCost = totalCacheableTokens * 0.1;
  const tokensSaved = totalCacheableTokens - cacheReadCost;

  return {
    cacheReadTokens: totalCacheableTokens,
    cacheWriteTokens: 0,
    tokensSaved,
  };
}

/**
 * Check if provider supports prompt caching
 */
export function supportsPromptCaching(provider: string): boolean {
  // Currently only Claude (Anthropic) supports prompt caching
  const supportedProviders = ["anthropic", "claude"];
  return supportedProviders.some((p) => provider.toLowerCase().includes(p));
}
