/**
 * Tests for prompt caching utilities
 */

import { describe, it, expect } from "vitest";
import {
  addCacheControlToSystemPrompt,
  addCacheControlToTools,
  calculateCacheSavings,
  estimateCacheHitRate,
  supportsPromptCaching,
} from "./prompt-caching.js";

describe("prompt-caching", () => {
  describe("calculateCacheSavings", () => {
    it("returns zero savings on cache miss (first request)", () => {
      const result = calculateCacheSavings(1000, 500, false);
      expect(result.cacheWriteTokens).toBe(1500);
      expect(result.cacheReadTokens).toBe(0);
      expect(result.tokensSaved).toBe(0);
    });

    it("returns 90% savings on cache hit", () => {
      const result = calculateCacheSavings(1000, 500, true);
      expect(result.cacheReadTokens).toBe(1500);
      expect(result.cacheWriteTokens).toBe(0);
      expect(result.tokensSaved).toBe(1350); // 1500 * 0.9
    });

    it("handles zero tokens gracefully", () => {
      const result = calculateCacheSavings(0, 0, true);
      expect(result.tokensSaved).toBe(0);
      expect(result.cacheReadTokens).toBe(0);
      expect(result.cacheWriteTokens).toBe(0);
    });
  });

  describe("addCacheControlToSystemPrompt", () => {
    it("returns original string when disabled", () => {
      const result = addCacheControlToSystemPrompt("test prompt", false);
      expect(result).toBe("test prompt");
    });

    it("returns content blocks with cache_control when enabled", () => {
      const result = addCacheControlToSystemPrompt("test prompt", true);
      expect(Array.isArray(result)).toBe(true);
      const blocks = result as Array<{
        type: string;
        text: string;
        cache_control?: { type: string };
      }>;
      expect(blocks[0].text).toBe("test prompt");
      expect(blocks[0].cache_control).toEqual({ type: "ephemeral" });
    });
  });

  describe("addCacheControlToTools", () => {
    it("returns original tools when disabled", () => {
      const tools = [{ name: "read", description: "Read files" }];
      const result = addCacheControlToTools(tools, false);
      expect(result).toEqual(tools);
    });

    it("returns empty array for empty input", () => {
      const result = addCacheControlToTools([], true);
      expect(result).toEqual([]);
    });

    it("adds cache_control to the last tool", () => {
      const tools = [
        { name: "read", description: "Read" },
        { name: "write", description: "Write" },
      ];
      const result = addCacheControlToTools(tools, true) as Array<{
        name: string;
        cache_control?: { type: string };
      }>;
      expect(result[0].cache_control).toBeUndefined();
      expect(result[1].cache_control).toEqual({ type: "ephemeral" });
    });

    it("does not mutate the original tools array or objects", () => {
      const tools = [
        { name: "read", description: "Read" },
        { name: "write", description: "Write" },
      ];
      const originalLastTool = { ...tools[1] };
      const result = addCacheControlToTools(tools, true);

      // Original array should be unchanged
      expect(tools).toHaveLength(2);
      // Original last tool object should not have cache_control
      expect(tools[1]).toEqual(originalLastTool);
      expect((tools[1] as { cache_control?: unknown }).cache_control).toBeUndefined();
      // Result should be a different array
      expect(result).not.toBe(tools);
      // Result last tool should be a different object
      expect(result[1]).not.toBe(tools[1]);
    });
  });

  describe("estimateCacheHitRate", () => {
    it("returns 0 for first message", () => {
      expect(estimateCacheHitRate(0, 0)).toBe(0);
    });

    it("returns 0 when cache expired", () => {
      expect(estimateCacheHitRate(5, 6 * 60 * 1000)).toBe(0);
    });

    it("returns high rate for recent messages", () => {
      expect(estimateCacheHitRate(3, 30000)).toBe(0.9);
    });
  });

  describe("supportsPromptCaching", () => {
    it("returns true for anthropic provider", () => {
      expect(supportsPromptCaching("anthropic")).toBe(true);
    });

    it("returns true for claude provider", () => {
      expect(supportsPromptCaching("claude")).toBe(true);
    });

    it("returns false for unsupported providers", () => {
      expect(supportsPromptCaching("openai")).toBe(false);
    });
  });
});
