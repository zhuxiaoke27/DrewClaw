import type { SessionSystemPromptReport } from "../config/sessions/types.js";
import type { SessionCostSummary } from "../infra/session-cost-usage.js";

export type OptimizationEvaluationSample = {
  key: string;
  agentId?: string;
  updatedAt?: number;
  modelProvider?: string;
  model?: string;
  usage?: SessionCostSummary | null;
  contextWeight?: SessionSystemPromptReport | null;
};

export type OptimizationSessionAnalysis = {
  key: string;
  agentId?: string;
  updatedAt?: number;
  modelProvider?: string;
  model?: string;
  hasUsage: boolean;
  hasContextWeight: boolean;
  hasAnyMemory: boolean;
  hasPrimaryMemory: boolean;
  hasDatedMemory: boolean;
  hasAnyCache: boolean;
  hasCacheRead: boolean;
  hasCacheWrite: boolean;
  hasBootstrapTruncation: boolean;
  injectedFileCount: number;
  memoryFileCount: number;
  totalTokens?: number;
  inputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  totalCost?: number;
  systemPromptChars?: number;
  projectContextChars?: number;
  nonProjectContextChars?: number;
  cacheReadShare?: number;
  memoryFiles: string[];
};

export type OptimizationGroupSummary = {
  sessions: number;
  sessionsWithUsage: number;
  sessionsWithContextWeight: number;
  sessionsWithAnyMemory: number;
  sessionsWithPrimaryMemory: number;
  sessionsWithDatedMemory: number;
  sessionsWithAnyCache: number;
  sessionsWithCacheRead: number;
  sessionsWithCacheWrite: number;
  sessionsWithBootstrapTruncation: number;
  avgTotalTokens?: number;
  avgInputTokens?: number;
  avgCacheReadTokens?: number;
  avgCacheWriteTokens?: number;
  avgCacheReadShare?: number;
  avgTotalCost?: number;
  avgSystemPromptChars?: number;
  avgProjectContextChars?: number;
  avgInjectedFileCount?: number;
  avgMemoryFileCount?: number;
};

export type OptimizationEvaluationReport = {
  overall: OptimizationGroupSummary;
  cohorts: {
    memoryLoaded: OptimizationGroupSummary;
    noMemoryLoaded: OptimizationGroupSummary;
    cacheActive: OptimizationGroupSummary;
    noCacheActive: OptimizationGroupSummary;
    bootstrapTruncated: OptimizationGroupSummary;
    bootstrapClean: OptimizationGroupSummary;
  };
  topSessions: {
    byTotalTokens: OptimizationSessionAnalysis[];
    byCacheReadTokens: OptimizationSessionAnalysis[];
    bySystemPromptChars: OptimizationSessionAnalysis[];
  };
};

function isPrimaryMemoryFile(name: string): boolean {
  return name === "MEMORY.md" || name === "memory.md";
}

function isDatedMemoryFile(name: string): boolean {
  return name.startsWith("memory/");
}

function average(values: number[]): number | undefined {
  if (values.length === 0) {
    return undefined;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function topBy(
  sessions: OptimizationSessionAnalysis[],
  selector: (session: OptimizationSessionAnalysis) => number | undefined,
  limit: number,
): OptimizationSessionAnalysis[] {
  return sessions
    .filter((session) => {
      const value = selector(session);
      return typeof value === "number" && Number.isFinite(value) && value > 0;
    })
    .toSorted((a, b) => (selector(b) ?? 0) - (selector(a) ?? 0))
    .slice(0, limit);
}

export function analyzeOptimizationSample(
  sample: OptimizationEvaluationSample,
): OptimizationSessionAnalysis {
  const injectedFiles = sample.contextWeight?.injectedWorkspaceFiles ?? [];
  const memoryFiles = injectedFiles
    .map((file) => file.name)
    .filter((name) => isPrimaryMemoryFile(name) || isDatedMemoryFile(name));
  const inputTokens = sample.usage?.input;
  const cacheReadTokens = sample.usage?.cacheRead;
  const cacheWriteTokens = sample.usage?.cacheWrite;
  const totalInputTokens =
    (typeof inputTokens === "number" ? inputTokens : 0) +
    (typeof cacheReadTokens === "number" ? cacheReadTokens : 0) +
    (typeof cacheWriteTokens === "number" ? cacheWriteTokens : 0);
  const cacheReadShare =
    totalInputTokens > 0 && typeof cacheReadTokens === "number"
      ? cacheReadTokens / totalInputTokens
      : undefined;

  return {
    key: sample.key,
    agentId: sample.agentId,
    updatedAt: sample.updatedAt,
    modelProvider: sample.modelProvider,
    model: sample.model,
    hasUsage: Boolean(sample.usage),
    hasContextWeight: Boolean(sample.contextWeight),
    hasAnyMemory: memoryFiles.length > 0,
    hasPrimaryMemory: memoryFiles.some((name) => isPrimaryMemoryFile(name)),
    hasDatedMemory: memoryFiles.some((name) => isDatedMemoryFile(name)),
    hasAnyCache:
      (typeof cacheReadTokens === "number" && cacheReadTokens > 0) ||
      (typeof cacheWriteTokens === "number" && cacheWriteTokens > 0),
    hasCacheRead: typeof cacheReadTokens === "number" && cacheReadTokens > 0,
    hasCacheWrite: typeof cacheWriteTokens === "number" && cacheWriteTokens > 0,
    hasBootstrapTruncation:
      (sample.contextWeight?.bootstrapTruncation?.truncatedFiles ?? 0) > 0 ||
      sample.contextWeight?.bootstrapTruncation?.warningShown === true,
    injectedFileCount: injectedFiles.filter((file) => !file.missing).length,
    memoryFileCount: memoryFiles.length,
    totalTokens: sample.usage?.totalTokens,
    inputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    totalCost: sample.usage?.totalCost,
    systemPromptChars: sample.contextWeight?.systemPrompt.chars,
    projectContextChars: sample.contextWeight?.systemPrompt.projectContextChars,
    nonProjectContextChars: sample.contextWeight?.systemPrompt.nonProjectContextChars,
    cacheReadShare,
    memoryFiles,
  };
}

export function summarizeOptimizationSessions(
  sessions: OptimizationSessionAnalysis[],
): OptimizationGroupSummary {
  return {
    sessions: sessions.length,
    sessionsWithUsage: sessions.filter((session) => session.hasUsage).length,
    sessionsWithContextWeight: sessions.filter((session) => session.hasContextWeight).length,
    sessionsWithAnyMemory: sessions.filter((session) => session.hasAnyMemory).length,
    sessionsWithPrimaryMemory: sessions.filter((session) => session.hasPrimaryMemory).length,
    sessionsWithDatedMemory: sessions.filter((session) => session.hasDatedMemory).length,
    sessionsWithAnyCache: sessions.filter((session) => session.hasAnyCache).length,
    sessionsWithCacheRead: sessions.filter((session) => session.hasCacheRead).length,
    sessionsWithCacheWrite: sessions.filter((session) => session.hasCacheWrite).length,
    sessionsWithBootstrapTruncation: sessions.filter((session) => session.hasBootstrapTruncation)
      .length,
    avgTotalTokens: average(
      sessions
        .map((session) => session.totalTokens)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value)),
    ),
    avgInputTokens: average(
      sessions
        .map((session) => session.inputTokens)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value)),
    ),
    avgCacheReadTokens: average(
      sessions
        .map((session) => session.cacheReadTokens)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value)),
    ),
    avgCacheWriteTokens: average(
      sessions
        .map((session) => session.cacheWriteTokens)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value)),
    ),
    avgCacheReadShare: average(
      sessions
        .map((session) => session.cacheReadShare)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value)),
    ),
    avgTotalCost: average(
      sessions
        .map((session) => session.totalCost)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value)),
    ),
    avgSystemPromptChars: average(
      sessions
        .map((session) => session.systemPromptChars)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value)),
    ),
    avgProjectContextChars: average(
      sessions
        .map((session) => session.projectContextChars)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value)),
    ),
    avgInjectedFileCount: average(sessions.map((session) => session.injectedFileCount)),
    avgMemoryFileCount: average(sessions.map((session) => session.memoryFileCount)),
  };
}

export function buildOptimizationEvaluationReport(
  samples: OptimizationEvaluationSample[],
  options?: { topLimit?: number },
): OptimizationEvaluationReport {
  const sessions = samples.map((sample) => analyzeOptimizationSample(sample));
  const topLimit = Math.max(1, options?.topLimit ?? 10);

  return {
    overall: summarizeOptimizationSessions(sessions),
    cohorts: {
      memoryLoaded: summarizeOptimizationSessions(
        sessions.filter((session) => session.hasAnyMemory),
      ),
      noMemoryLoaded: summarizeOptimizationSessions(
        sessions.filter((session) => !session.hasAnyMemory),
      ),
      cacheActive: summarizeOptimizationSessions(sessions.filter((session) => session.hasAnyCache)),
      noCacheActive: summarizeOptimizationSessions(
        sessions.filter((session) => !session.hasAnyCache),
      ),
      bootstrapTruncated: summarizeOptimizationSessions(
        sessions.filter((session) => session.hasBootstrapTruncation),
      ),
      bootstrapClean: summarizeOptimizationSessions(
        sessions.filter((session) => !session.hasBootstrapTruncation),
      ),
    },
    topSessions: {
      byTotalTokens: topBy(sessions, (session) => session.totalTokens, topLimit),
      byCacheReadTokens: topBy(sessions, (session) => session.cacheReadTokens, topLimit),
      bySystemPromptChars: topBy(sessions, (session) => session.systemPromptChars, topLimit),
    },
  };
}
