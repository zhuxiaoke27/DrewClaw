#!/usr/bin/env bun
import {
  buildOptimizationEvaluationReport,
  type OptimizationEvaluationSample,
  type OptimizationGroupSummary,
  type OptimizationSessionAnalysis,
} from "../src/agents/optimization-evaluation.js";
import { loadConfig } from "../src/config/config.js";
import { loadCombinedSessionStoreForGateway } from "../src/gateway/session-utils.js";
import { loadSessionCostSummary } from "../src/infra/session-cost-usage.js";
import { parseAgentSessionKey } from "../src/routing/session-key.js";

type Args = {
  agentId?: string;
  days?: number;
  top: number;
  json: boolean;
};

function resolveArg(flag: string): string | undefined {
  const argv = process.argv.slice(2);
  const exact = argv.indexOf(flag);
  if (exact >= 0) {
    return argv[exact + 1];
  }
  const withEquals = argv.find((entry) => entry.startsWith(`${flag}=`));
  if (!withEquals) {
    return undefined;
  }
  return withEquals.slice(flag.length + 1);
}

function hasFlag(flag: string): boolean {
  return process.argv.slice(2).includes(flag);
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = value ? Number.parseInt(value, 10) : Number.NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseArgs(): Args {
  return {
    agentId: resolveArg("--agent")?.trim() || undefined,
    days: resolveArg("--days") ? parsePositiveInt(resolveArg("--days"), 0) : undefined,
    top: parsePositiveInt(resolveArg("--top"), 10),
    json: hasFlag("--json"),
  };
}

function formatNumber(value: number | undefined, digits = 1): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "n/a";
  }
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

function formatPercent(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "n/a";
  }
  return `${formatNumber(value * 100, 1)}%`;
}

function formatGroup(name: string, group: OptimizationGroupSummary): string[] {
  return [
    `${name}: ${group.sessions} sessions`,
    `  usage=${group.sessionsWithUsage}, context=${group.sessionsWithContextWeight}, memory=${group.sessionsWithAnyMemory}, cache=${group.sessionsWithAnyCache}, truncation=${group.sessionsWithBootstrapTruncation}`,
    `  avg tokens=${formatNumber(group.avgTotalTokens)}, avg cache read=${formatNumber(group.avgCacheReadTokens)}, avg cache write=${formatNumber(group.avgCacheWriteTokens)}, avg cache share=${formatPercent(group.avgCacheReadShare)}`,
    `  avg prompt chars=${formatNumber(group.avgSystemPromptChars)}, avg project chars=${formatNumber(group.avgProjectContextChars)}, avg memory files=${formatNumber(group.avgMemoryFileCount)}`,
  ];
}

function formatTopSessions(name: string, sessions: OptimizationSessionAnalysis[]): string[] {
  if (sessions.length === 0) {
    return [`${name}: none`];
  }
  return [
    `${name}:`,
    ...sessions.map((session) => {
      const updatedAt =
        typeof session.updatedAt === "number" ? new Date(session.updatedAt).toISOString() : "n/a";
      return [
        `  - ${session.key}`,
        `tokens=${formatNumber(session.totalTokens, 0)}`,
        `cacheRead=${formatNumber(session.cacheReadTokens, 0)}`,
        `promptChars=${formatNumber(session.systemPromptChars, 0)}`,
        `memory=[${session.memoryFiles.join(", ")}]`,
        `updated=${updatedAt}`,
      ].join(" | ");
    }),
  ];
}

async function loadSamples(args: Args): Promise<OptimizationEvaluationSample[]> {
  const cfg = loadConfig();
  const { store } = loadCombinedSessionStoreForGateway(cfg);
  const minUpdatedAt =
    typeof args.days === "number" ? Date.now() - args.days * 24 * 60 * 60 * 1000 : undefined;

  const entries = Object.entries(store).filter(([key, entry]) => {
    if (typeof minUpdatedAt === "number" && (entry.updatedAt ?? 0) < minUpdatedAt) {
      return false;
    }
    if (!args.agentId) {
      return true;
    }
    return keyMatchesAgent(args.agentId, key);
  });

  return Promise.all(
    entries.map(async ([key, entry]) => {
      const agentId = parseAgentSessionKey(key)?.agentId;
      const usage = await loadSessionCostSummary({
        sessionId: entry.sessionId,
        sessionEntry: entry,
        config: cfg,
        agentId,
      });
      return {
        key,
        agentId,
        updatedAt: entry.updatedAt,
        modelProvider: entry.modelProvider,
        model: entry.model,
        usage,
        contextWeight: entry.systemPromptReport ?? null,
      };
    }),
  );
}

function keyMatchesAgent(agentId: string, key?: string): boolean {
  const parsed = key ? parseAgentSessionKey(key) : undefined;
  if (parsed?.agentId) {
    return parsed.agentId === agentId;
  }
  return agentId === "main";
}

async function main() {
  const args = parseArgs();
  const samples = await loadSamples(args);
  const report = buildOptimizationEvaluationReport(samples, { topLimit: args.top });

  if (args.json) {
    console.log(JSON.stringify({ samples: samples.length, report }, null, 2));
    return;
  }

  console.log("Optimization Effectiveness Report");
  console.log(
    `sessions=${report.overall.sessions}, filterAgent=${args.agentId ?? "all"}, lookbackDays=${args.days ?? "all"}`,
  );
  console.log("");
  for (const line of formatGroup("Overall", report.overall)) {
    console.log(line);
  }
  console.log("");
  for (const line of formatGroup("Memory-loaded cohort", report.cohorts.memoryLoaded)) {
    console.log(line);
  }
  for (const line of formatGroup("Cache-active cohort", report.cohorts.cacheActive)) {
    console.log(line);
  }
  for (const line of formatGroup("Bootstrap-truncated cohort", report.cohorts.bootstrapTruncated)) {
    console.log(line);
  }
  console.log("");
  for (const line of formatTopSessions(
    "Top sessions by total tokens",
    report.topSessions.byTotalTokens,
  )) {
    console.log(line);
  }
  for (const line of formatTopSessions(
    "Top sessions by cache reads",
    report.topSessions.byCacheReadTokens,
  )) {
    console.log(line);
  }
  for (const line of formatTopSessions(
    "Top sessions by system prompt chars",
    report.topSessions.bySystemPromptChars,
  )) {
    console.log(line);
  }
}

void main();
