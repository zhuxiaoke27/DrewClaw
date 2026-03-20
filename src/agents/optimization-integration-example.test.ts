/**
 * Tests for optimization integration example
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { getOptimizationFlags, resetOptimizationFlags } from "../config/optimization-flags.js";
import {
  handleMessageWithOptimizations,
  initializeOptimizations,
  increaseRollout,
  enableAllOptimizations,
} from "./optimization-integration-example.js";

describe("optimization-integration-example", () => {
  beforeEach(() => {
    resetOptimizationFlags();
    vi.restoreAllMocks();
    // Suppress console.log from the optimization modules
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  describe("initializeOptimizations", () => {
    it("enables prompt caching at 10% rollout with other features disabled", () => {
      initializeOptimizations();
      const flags = getOptimizationFlags();

      expect(flags.promptCaching.enabled).toBe(true);
      expect(flags.promptCaching.rolloutPercentage).toBe(10);
      expect(flags.smartPromptLoading.enabled).toBe(false);
      expect(flags.smartPromptLoading.fallbackToFull).toBe(true);
      expect(flags.memoryOptimization.enabled).toBe(false);
    });
  });

  describe("increaseRollout", () => {
    it("updates rollout percentage to specified value", () => {
      initializeOptimizations();
      increaseRollout(50);
      const flags = getOptimizationFlags();
      expect(flags.promptCaching.rolloutPercentage).toBe(50);
      expect(flags.promptCaching.enabled).toBe(true);
    });

    it("clamps rollout percentage to 100 when exceeding max", () => {
      initializeOptimizations();
      increaseRollout(150);
      const flags = getOptimizationFlags();
      expect(flags.promptCaching.rolloutPercentage).toBe(100);
    });
  });

  describe("enableAllOptimizations", () => {
    it("enables all optimization features", () => {
      enableAllOptimizations();
      const flags = getOptimizationFlags();

      expect(flags.promptCaching.enabled).toBe(true);
      expect(flags.promptCaching.rolloutPercentage).toBe(100);
      expect(flags.smartPromptLoading.enabled).toBe(true);
      expect(flags.smartPromptLoading.fallbackToFull).toBe(true);
      expect(flags.smartPromptLoading.complexityDetectionMode).toBe("enhanced");
      expect(flags.memoryOptimization.enabled).toBe(true);
      expect(flags.memoryOptimization.mode).toBe("balanced");
      expect(flags.memoryOptimization.allowDynamicLoad).toBe(true);
    });
  });

  describe("handleMessageWithOptimizations", () => {
    it("completes end-to-end flow with all optimizations enabled", async () => {
      enableAllOptimizations();

      const mockApiResponse = {
        content: "Hello!",
        usage: {
          input_tokens: 500,
          output_tokens: 100,
          cache_read_input_tokens: 200,
          cache_creation_input_tokens: 0,
        },
      };

      const result = await handleMessageWithOptimizations({
        message: "hi",
        conversationHistory: [],
        sessionId: "test-session-123",
        provider: "anthropic",
        model: "claude-sonnet-4-6-20250514",
        workspaceDir: "/tmp/test-workspace",
        buildSystemPrompt: (mode: string) => `System prompt in ${mode} mode`,
        loadMemoryFiles: async (_files: string[]) => "memory content",
        makeAPICall: async (_request: unknown) => mockApiResponse,
      });

      expect(result).toBe(mockApiResponse);
      expect(result.usage?.output_tokens).toBe(100);
    });

    it("uses default behavior when optimizations are disabled", async () => {
      // Reset to defaults (all disabled)
      resetOptimizationFlags();

      const mockApiResponse = {
        content: "Response",
        usage: { input_tokens: 300, output_tokens: 50 },
      };
      const loadMemoryFiles = vi.fn().mockResolvedValue("loaded memory");

      await handleMessageWithOptimizations({
        message: "hello world",
        conversationHistory: [],
        sessionId: "test-session",
        provider: "openai",
        model: "gpt-4",
        workspaceDir: "/tmp/workspace",
        buildSystemPrompt: () => "default prompt",
        loadMemoryFiles,
        makeAPICall: async () => mockApiResponse,
      });

      // When memory optimization is disabled, should load default files
      expect(loadMemoryFiles).toHaveBeenCalledWith([
        "MEMORY.md",
        "memory/today.md",
        "memory/yesterday.md",
      ]);
    });
  });
});
