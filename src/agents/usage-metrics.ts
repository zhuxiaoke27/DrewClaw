/**
 * Token usage metrics for optimization tracking
 * Extends the existing usage.ts with detailed breakdown
 */

export interface TokenUsageMetrics {
  timestamp: string;
  sessionId: string;
  messageId?: string;

  /** Token breakdown by component */
  promptTokens: {
    systemPrompt: number;
    memory: number;
    history: number;
    tools: number;
    userMessage: number;
    other: number;
  };

  completionTokens: number;

  /** Cache information */
  cacheCreationTokens?: number;
  cacheReadTokens?: number;
  cacheHitRate?: number; // 0-1

  /** Context information */
  conversationLength: number;
  messageComplexity?: "simple" | "moderate" | "complex";
  promptMode?: "minimal" | "standard" | "full";

  /** Memory loading info */
  memoryFilesLoaded?: string[];
  memoryTokens?: number;

  /** Optimization flags state */
  optimizationsEnabled: {
    promptCaching: boolean;
    smartPromptLoading: boolean;
    memoryOptimization: boolean;
  };

  /** Cost estimation */
  estimatedCost: number;
}

export interface OptimizationMetricsSummary {
  period: string;
  totalConversations: number;
  totalTokens: number;

  /** Token breakdown */
  tokenBreakdown: {
    systemPrompt: number;
    memory: number;
    history: number;
    tools: number;
    userMessages: number;
    completions: number;
    other: number;
  };

  /** Optimization effectiveness */
  cacheHitRate: number;
  averageTokensPerConversation: number;
  tokensSavedByOptimizations: number;

  /** Conversation distribution */
  conversationDistribution: {
    simple: number;
    moderate: number;
    complex: number;
  };

  /** Cost */
  totalCost: number;
  costPerConversation: number;
  estimatedSavings: number;
}

/** In-memory storage for metrics (for development/testing) */
const metricsStore: TokenUsageMetrics[] = [];

/**
 * Track token usage with detailed breakdown
 */
export function trackTokenUsage(metrics: TokenUsageMetrics): void {
  // Add timestamp if not provided
  if (!metrics.timestamp) {
    metrics.timestamp = new Date().toISOString();
  }

  // Store in memory (in production, this should write to database/log file)
  metricsStore.push(metrics);

  // Log for debugging (can be disabled in production)
  if (process.env.DEBUG_TOKEN_METRICS === "1") {
    console.log("[Token Metrics]", {
      sessionId: metrics.sessionId,
      total:
        Object.values(metrics.promptTokens).reduce((a, b) => a + b, 0) + metrics.completionTokens,
      cacheHit: metrics.cacheHitRate,
      complexity: metrics.messageComplexity,
      mode: metrics.promptMode,
    });
  }
}

/**
 * Get metrics for a specific session
 */
export function getSessionMetrics(sessionId: string): TokenUsageMetrics[] {
  return metricsStore.filter((m) => m.sessionId === sessionId);
}

/**
 * Get metrics summary for a time period
 */
export function getMetricsSummary(startDate: Date, endDate: Date): OptimizationMetricsSummary {
  const periodMetrics = metricsStore.filter((m) => {
    const timestamp = new Date(m.timestamp);
    return timestamp >= startDate && timestamp <= endDate;
  });

  if (periodMetrics.length === 0) {
    return createEmptySummary(startDate, endDate);
  }

  // Calculate totals
  const totalTokens = periodMetrics.reduce((sum, m) => {
    const promptTotal = Object.values(m.promptTokens).reduce((a, b) => a + b, 0);
    return sum + promptTotal + m.completionTokens;
  }, 0);

  // Calculate breakdown
  const tokenBreakdown = {
    systemPrompt: periodMetrics.reduce((sum, m) => sum + m.promptTokens.systemPrompt, 0),
    memory: periodMetrics.reduce((sum, m) => sum + m.promptTokens.memory, 0),
    history: periodMetrics.reduce((sum, m) => sum + m.promptTokens.history, 0),
    tools: periodMetrics.reduce((sum, m) => sum + m.promptTokens.tools, 0),
    userMessages: periodMetrics.reduce((sum, m) => sum + m.promptTokens.userMessage, 0),
    completions: periodMetrics.reduce((sum, m) => sum + m.completionTokens, 0),
    other: periodMetrics.reduce((sum, m) => sum + m.promptTokens.other, 0),
  };

  // Calculate cache hit rate
  const metricsWithCache = periodMetrics.filter((m) => m.cacheHitRate !== undefined);
  const avgCacheHitRate =
    metricsWithCache.length > 0
      ? metricsWithCache.reduce((sum, m) => sum + (m.cacheHitRate || 0), 0) /
        metricsWithCache.length
      : 0;

  // Calculate conversation distribution
  const complexityCount = {
    simple: periodMetrics.filter((m) => m.messageComplexity === "simple").length,
    moderate: periodMetrics.filter((m) => m.messageComplexity === "moderate").length,
    complex: periodMetrics.filter((m) => m.messageComplexity === "complex").length,
  };

  const totalCost = periodMetrics.reduce((sum, m) => sum + m.estimatedCost, 0);

  return {
    period: `${startDate.toISOString()} to ${endDate.toISOString()}`,
    totalConversations: periodMetrics.length,
    totalTokens,
    tokenBreakdown,
    cacheHitRate: avgCacheHitRate,
    averageTokensPerConversation: totalTokens / periodMetrics.length,
    tokensSavedByOptimizations: calculateTokensSaved(periodMetrics),
    conversationDistribution: {
      simple: complexityCount.simple / periodMetrics.length,
      moderate: complexityCount.moderate / periodMetrics.length,
      complex: complexityCount.complex / periodMetrics.length,
    },
    totalCost,
    costPerConversation: totalCost / periodMetrics.length,
    estimatedSavings: calculateEstimatedSavings(periodMetrics),
  };
}

/**
 * Calculate tokens saved by optimizations.
 * Cache savings: uses actual cacheReadTokens * 0.9 (90% discount on cached reads).
 * Prompt loading savings: only counted when a baseline "full" metric exists in the same period.
 */
function calculateTokensSaved(metrics: TokenUsageMetrics[]): number {
  // Derive baseline from actual "full" mode metrics in this period (if any)
  const fullModeMetrics = metrics.filter((m) => m.promptMode === "full");
  const baselinePromptTokens =
    fullModeMetrics.length > 0
      ? fullModeMetrics.reduce(
          (sum, m) => sum + Object.values(m.promptTokens).reduce((a, b) => a + b, 0),
          0,
        ) / fullModeMetrics.length
      : 0;

  return metrics.reduce((sum, m) => {
    let saved = 0;

    // Tokens saved by cache hits (cache reads cost 10%, so 90% is saved)
    if (m.cacheReadTokens) {
      saved += m.cacheReadTokens * 0.9;
    }

    // Tokens saved by smart prompt loading (compare against measured baseline)
    if (baselinePromptTokens > 0 && (m.promptMode === "minimal" || m.promptMode === "standard")) {
      const actualPromptTokens = Object.values(m.promptTokens).reduce((a, b) => a + b, 0);
      saved += Math.max(0, baselinePromptTokens - actualPromptTokens);
    }

    return sum + saved;
  }, 0);
}

/**
 * Calculate estimated cost savings
 */
function calculateEstimatedSavings(metrics: TokenUsageMetrics[]): number {
  // Estimate what the cost would have been without optimizations
  const tokensSaved = calculateTokensSaved(metrics);

  // Assume $3 per 1M input tokens (Claude Sonnet pricing)
  const costPerToken = 3 / 1_000_000;

  return tokensSaved * costPerToken;
}

/**
 * Create empty summary for periods with no data
 */
function createEmptySummary(startDate: Date, endDate: Date): OptimizationMetricsSummary {
  return {
    period: `${startDate.toISOString()} to ${endDate.toISOString()}`,
    totalConversations: 0,
    totalTokens: 0,
    tokenBreakdown: {
      systemPrompt: 0,
      memory: 0,
      history: 0,
      tools: 0,
      userMessages: 0,
      completions: 0,
      other: 0,
    },
    cacheHitRate: 0,
    averageTokensPerConversation: 0,
    tokensSavedByOptimizations: 0,
    conversationDistribution: {
      simple: 0,
      moderate: 0,
      complex: 0,
    },
    totalCost: 0,
    costPerConversation: 0,
    estimatedSavings: 0,
  };
}

/**
 * Clear all stored metrics (for testing)
 */
export function clearMetrics(): void {
  metricsStore.length = 0;
}

/**
 * Export metrics to JSON (for analysis)
 */
export function exportMetrics(): string {
  return JSON.stringify(metricsStore, null, 2);
}
