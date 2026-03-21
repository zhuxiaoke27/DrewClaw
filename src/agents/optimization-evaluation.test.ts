import { describe, expect, it } from "vitest";
import {
  analyzeOptimizationSample,
  buildOptimizationEvaluationReport,
} from "./optimization-evaluation.js";

function makeUsageSummary(params: {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  totalTokens: number;
  totalCost: number;
}) {
  return {
    ...params,
    inputCost: 0,
    outputCost: 0,
    cacheReadCost: 0,
    cacheWriteCost: 0,
    missingCostEntries: 0,
  };
}

describe("analyzeOptimizationSample", () => {
  it("detects memory, cache, and truncation signals from persisted data", () => {
    const analysis = analyzeOptimizationSample({
      key: "agent:main",
      usage: makeUsageSummary({
        input: 1200,
        output: 300,
        cacheRead: 800,
        cacheWrite: 200,
        totalTokens: 2500,
        totalCost: 0.12,
      }),
      contextWeight: {
        source: "run",
        generatedAt: 1,
        systemPrompt: {
          chars: 1600,
          projectContextChars: 700,
          nonProjectContextChars: 900,
        },
        bootstrapTruncation: {
          truncatedFiles: 1,
          warningShown: true,
        },
        injectedWorkspaceFiles: [
          {
            name: "AGENTS.md",
            path: "/tmp/AGENTS.md",
            missing: false,
            rawChars: 10,
            injectedChars: 10,
            truncated: false,
          },
          {
            name: "MEMORY.md",
            path: "/tmp/MEMORY.md",
            missing: false,
            rawChars: 20,
            injectedChars: 20,
            truncated: false,
          },
          {
            name: "memory/2026-03-21.md",
            path: "/tmp/memory/2026-03-21.md",
            missing: false,
            rawChars: 30,
            injectedChars: 30,
            truncated: false,
          },
        ],
        skills: {
          promptChars: 0,
          entries: [],
        },
        tools: {
          listChars: 0,
          schemaChars: 0,
          entries: [],
        },
      },
    });

    expect(analysis.hasAnyMemory).toBe(true);
    expect(analysis.hasPrimaryMemory).toBe(true);
    expect(analysis.hasDatedMemory).toBe(true);
    expect(analysis.hasAnyCache).toBe(true);
    expect(analysis.hasCacheRead).toBe(true);
    expect(analysis.hasCacheWrite).toBe(true);
    expect(analysis.hasBootstrapTruncation).toBe(true);
    expect(analysis.memoryFiles).toEqual(["MEMORY.md", "memory/2026-03-21.md"]);
    expect(analysis.cacheReadShare).toBeCloseTo(800 / 2200);
  });
});

describe("buildOptimizationEvaluationReport", () => {
  it("builds cohort summaries from persisted sessions", () => {
    const report = buildOptimizationEvaluationReport(
      [
        {
          key: "agent:main",
          usage: makeUsageSummary({
            input: 1000,
            output: 200,
            cacheRead: 500,
            cacheWrite: 100,
            totalTokens: 1800,
            totalCost: 0.08,
          }),
          contextWeight: {
            source: "run",
            generatedAt: 1,
            systemPrompt: {
              chars: 1200,
              projectContextChars: 500,
              nonProjectContextChars: 700,
            },
            injectedWorkspaceFiles: [
              {
                name: "MEMORY.md",
                path: "/tmp/MEMORY.md",
                missing: false,
                rawChars: 20,
                injectedChars: 20,
                truncated: false,
              },
            ],
            skills: {
              promptChars: 0,
              entries: [],
            },
            tools: {
              listChars: 0,
              schemaChars: 0,
              entries: [],
            },
          },
        },
        {
          key: "agent:other",
          usage: makeUsageSummary({
            input: 800,
            output: 150,
            cacheRead: 0,
            cacheWrite: 0,
            totalTokens: 950,
            totalCost: 0.05,
          }),
          contextWeight: {
            source: "run",
            generatedAt: 1,
            systemPrompt: {
              chars: 900,
              projectContextChars: 300,
              nonProjectContextChars: 600,
            },
            injectedWorkspaceFiles: [
              {
                name: "AGENTS.md",
                path: "/tmp/AGENTS.md",
                missing: false,
                rawChars: 10,
                injectedChars: 10,
                truncated: false,
              },
            ],
            skills: {
              promptChars: 0,
              entries: [],
            },
            tools: {
              listChars: 0,
              schemaChars: 0,
              entries: [],
            },
          },
        },
      ],
      { topLimit: 1 },
    );

    expect(report.overall.sessions).toBe(2);
    expect(report.cohorts.memoryLoaded.sessions).toBe(1);
    expect(report.cohorts.noMemoryLoaded.sessions).toBe(1);
    expect(report.cohorts.cacheActive.sessions).toBe(1);
    expect(report.cohorts.noCacheActive.sessions).toBe(1);
    expect(report.topSessions.byTotalTokens).toHaveLength(1);
    expect(report.topSessions.byTotalTokens[0]?.key).toBe("agent:main");
    expect(report.topSessions.byCacheReadTokens[0]?.key).toBe("agent:main");
    expect(report.topSessions.bySystemPromptChars[0]?.key).toBe("agent:main");
  });
});
