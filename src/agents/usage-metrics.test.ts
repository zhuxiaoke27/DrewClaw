/**
 * Tests for token usage metrics
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  trackTokenUsage,
  getSessionMetrics,
  getMetricsSummary,
  clearMetrics,
  exportMetrics,
  type TokenUsageMetrics,
} from "./usage-metrics.js";

function createTestMetric(overrides: Partial<TokenUsageMetrics> = {}): TokenUsageMetrics {
  return {
    timestamp: new Date().toISOString(),
    sessionId: "test-session",
    promptTokens: {
      systemPrompt: 100,
      memory: 50,
      history: 30,
      tools: 20,
      userMessage: 10,
      other: 0,
    },
    completionTokens: 50,
    conversationLength: 1,
    optimizationsEnabled: {
      promptCaching: false,
      smartPromptLoading: false,
      memoryOptimization: false,
    },
    estimatedCost: 0.001,
    ...overrides,
  };
}

describe("usage-metrics", () => {
  beforeEach(() => {
    clearMetrics();
  });

  describe("trackTokenUsage", () => {
    it("stores metrics in memory", () => {
      trackTokenUsage(createTestMetric());
      const metrics = getSessionMetrics("test-session");
      expect(metrics).toHaveLength(1);
    });

    it("adds timestamp if not provided", () => {
      const metric = createTestMetric({ timestamp: "" });
      trackTokenUsage(metric);
      const metrics = getSessionMetrics("test-session");
      expect(metrics[0].timestamp).toBeTruthy();
    });
  });

  describe("getSessionMetrics", () => {
    it("returns only metrics for the specified session", () => {
      trackTokenUsage(createTestMetric({ sessionId: "session-a" }));
      trackTokenUsage(createTestMetric({ sessionId: "session-b" }));
      trackTokenUsage(createTestMetric({ sessionId: "session-a" }));

      expect(getSessionMetrics("session-a")).toHaveLength(2);
      expect(getSessionMetrics("session-b")).toHaveLength(1);
      expect(getSessionMetrics("session-c")).toHaveLength(0);
    });
  });

  describe("getMetricsSummary", () => {
    it("returns empty summary when no data exists", () => {
      const start = new Date("2026-01-01");
      const end = new Date("2026-12-31");
      const summary = getMetricsSummary(start, end);

      expect(summary.totalConversations).toBe(0);
      expect(summary.totalTokens).toBe(0);
      expect(summary.cacheHitRate).toBe(0);
      expect(summary.averageTokensPerConversation).toBe(0);
      expect(summary.tokensSavedByOptimizations).toBe(0);
      expect(summary.totalCost).toBe(0);
      expect(summary.costPerConversation).toBe(0);
      expect(summary.estimatedSavings).toBe(0);
      expect(summary.conversationDistribution.simple).toBe(0);
      expect(summary.conversationDistribution.moderate).toBe(0);
      expect(summary.conversationDistribution.complex).toBe(0);
    });

    it("calculates totals correctly for a single metric", () => {
      const metric = createTestMetric({
        timestamp: "2026-06-15T12:00:00Z",
        messageComplexity: "moderate",
      });
      trackTokenUsage(metric);

      const summary = getMetricsSummary(new Date("2026-01-01"), new Date("2026-12-31"));
      // promptTokens: 100+50+30+20+10+0 = 210, completionTokens: 50, total: 260
      expect(summary.totalConversations).toBe(1);
      expect(summary.totalTokens).toBe(260);
      expect(summary.averageTokensPerConversation).toBe(260);
      expect(summary.conversationDistribution.moderate).toBe(1);
    });

    it("filters metrics by date range", () => {
      trackTokenUsage(createTestMetric({ timestamp: "2026-01-15T12:00:00Z" }));
      trackTokenUsage(createTestMetric({ timestamp: "2026-06-15T12:00:00Z" }));
      trackTokenUsage(createTestMetric({ timestamp: "2026-12-15T12:00:00Z" }));

      const summary = getMetricsSummary(new Date("2026-06-01"), new Date("2026-06-30"));
      expect(summary.totalConversations).toBe(1);
    });

    it("calculates cache hit rate from metrics with cache data", () => {
      trackTokenUsage(
        createTestMetric({
          timestamp: "2026-06-15T12:00:00Z",
          cacheHitRate: 0.8,
        }),
      );
      trackTokenUsage(
        createTestMetric({
          timestamp: "2026-06-15T13:00:00Z",
          cacheHitRate: 0.6,
        }),
      );

      const summary = getMetricsSummary(new Date("2026-01-01"), new Date("2026-12-31"));
      expect(summary.cacheHitRate).toBeCloseTo(0.7);
    });

    it("calculates token savings from cache reads", () => {
      trackTokenUsage(
        createTestMetric({
          timestamp: "2026-06-15T12:00:00Z",
          cacheReadTokens: 1000,
        }),
      );

      const summary = getMetricsSummary(new Date("2026-01-01"), new Date("2026-12-31"));
      // 1000 * 0.9 = 900 tokens saved
      expect(summary.tokensSavedByOptimizations).toBe(900);
    });

    it("calculates prompt loading savings from baseline comparison", () => {
      // Add a "full" mode metric to establish baseline
      trackTokenUsage(
        createTestMetric({
          timestamp: "2026-06-15T10:00:00Z",
          promptMode: "full",
          promptTokens: {
            systemPrompt: 500,
            memory: 200,
            history: 100,
            tools: 100,
            userMessage: 50,
            other: 50,
          },
        }),
      );
      // Add a "minimal" mode metric that should show savings vs baseline
      trackTokenUsage(
        createTestMetric({
          timestamp: "2026-06-15T11:00:00Z",
          promptMode: "minimal",
          promptTokens: {
            systemPrompt: 100,
            memory: 0,
            history: 50,
            tools: 20,
            userMessage: 30,
            other: 0,
          },
        }),
      );

      const summary = getMetricsSummary(new Date("2026-01-01"), new Date("2026-12-31"));
      // Baseline = 1000, minimal actual = 200, saved = 800
      expect(summary.tokensSavedByOptimizations).toBe(800);
    });

    it("calculates conversation complexity distribution", () => {
      trackTokenUsage(
        createTestMetric({ timestamp: "2026-06-15T10:00:00Z", messageComplexity: "simple" }),
      );
      trackTokenUsage(
        createTestMetric({ timestamp: "2026-06-15T11:00:00Z", messageComplexity: "simple" }),
      );
      trackTokenUsage(
        createTestMetric({ timestamp: "2026-06-15T12:00:00Z", messageComplexity: "complex" }),
      );
      trackTokenUsage(
        createTestMetric({ timestamp: "2026-06-15T13:00:00Z", messageComplexity: "moderate" }),
      );

      const summary = getMetricsSummary(new Date("2026-01-01"), new Date("2026-12-31"));
      expect(summary.conversationDistribution.simple).toBeCloseTo(0.5);
      expect(summary.conversationDistribution.moderate).toBeCloseTo(0.25);
      expect(summary.conversationDistribution.complex).toBeCloseTo(0.25);
    });
  });

  describe("clearMetrics", () => {
    it("removes all stored metrics", () => {
      trackTokenUsage(createTestMetric());
      trackTokenUsage(createTestMetric());
      clearMetrics();
      expect(getSessionMetrics("test-session")).toHaveLength(0);
    });
  });

  describe("exportMetrics", () => {
    it("returns valid JSON string", () => {
      trackTokenUsage(createTestMetric());
      const exported = exportMetrics();
      const parsed = JSON.parse(exported);
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed).toHaveLength(1);
    });

    it("returns empty array JSON when no metrics", () => {
      const exported = exportMetrics();
      expect(JSON.parse(exported)).toEqual([]);
    });
  });
});
