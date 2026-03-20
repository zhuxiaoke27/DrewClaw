/**
 * Tests for optimization feature flags
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  getOptimizationFlags,
  updateOptimizationFlags,
  resetOptimizationFlags,
  isFeatureEnabled,
} from "./optimization-flags.js";

describe("optimization-flags", () => {
  beforeEach(() => {
    resetOptimizationFlags();
  });

  describe("updateOptimizationFlags - deep merge", () => {
    it("preserves sibling fields when updating a nested property", () => {
      updateOptimizationFlags({
        promptCaching: { enabled: true },
      });

      const flags = getOptimizationFlags();
      expect(flags.promptCaching.enabled).toBe(true);
      // rolloutPercentage should be preserved from defaults (0)
      expect(flags.promptCaching.rolloutPercentage).toBe(0);
    });

    it("preserves other feature groups when updating one", () => {
      updateOptimizationFlags({
        smartPromptLoading: { enabled: true },
      });

      const flags = getOptimizationFlags();
      expect(flags.smartPromptLoading.enabled).toBe(true);
      expect(flags.promptCaching.enabled).toBe(false);
      expect(flags.memoryOptimization.enabled).toBe(false);
      expect(flags.smartPromptLoading.fallbackToFull).toBe(true);
      expect(flags.smartPromptLoading.complexityDetectionMode).toBe("simple");
    });

    it("handles multiple sequential updates without data loss", () => {
      updateOptimizationFlags({
        promptCaching: { rolloutPercentage: 50 },
      });
      updateOptimizationFlags({
        promptCaching: { enabled: true },
      });

      const flags = getOptimizationFlags();
      expect(flags.promptCaching.enabled).toBe(true);
      expect(flags.promptCaching.rolloutPercentage).toBe(50);
    });
  });

  describe("isFeatureEnabled", () => {
    it("returns false when feature is disabled", () => {
      expect(isFeatureEnabled("promptCaching", "session-1")).toBe(false);
    });

    it("returns true when enabled with 100% rollout", () => {
      updateOptimizationFlags({
        promptCaching: { enabled: true, rolloutPercentage: 100 },
      });
      expect(isFeatureEnabled("promptCaching", "session-1")).toBe(true);
    });

    it("returns false when enabled with 0% rollout", () => {
      updateOptimizationFlags({
        promptCaching: { enabled: true, rolloutPercentage: 0 },
      });
      expect(isFeatureEnabled("promptCaching", "session-1")).toBe(false);
    });

    it("returns consistent results for the same sessionId", () => {
      updateOptimizationFlags({
        promptCaching: { enabled: true, rolloutPercentage: 50 },
      });
      const first = isFeatureEnabled("promptCaching", "test-session-abc");
      const second = isFeatureEnabled("promptCaching", "test-session-abc");
      expect(first).toBe(second);
    });

    it("returns true for non-promptCaching features when enabled", () => {
      updateOptimizationFlags({
        smartPromptLoading: { enabled: true },
      });
      expect(isFeatureEnabled("smartPromptLoading")).toBe(true);
    });
  });

  describe("resetOptimizationFlags", () => {
    it("restores all flags to defaults", () => {
      updateOptimizationFlags({
        promptCaching: { enabled: true, rolloutPercentage: 100 },
        smartPromptLoading: { enabled: true },
        memoryOptimization: { enabled: true },
      });

      resetOptimizationFlags();
      const flags = getOptimizationFlags();
      expect(flags.promptCaching.enabled).toBe(false);
      expect(flags.smartPromptLoading.enabled).toBe(false);
      expect(flags.memoryOptimization.enabled).toBe(false);
    });
  });

  // --- Phase 2 regression tests ---

  describe("rolloutPercentage boundary validation", () => {
    it("clamps rolloutPercentage > 100 to 100", () => {
      updateOptimizationFlags({
        promptCaching: { rolloutPercentage: 150 },
      });
      expect(getOptimizationFlags().promptCaching.rolloutPercentage).toBe(100);
    });

    it("clamps negative rolloutPercentage to 0", () => {
      updateOptimizationFlags({
        promptCaching: { rolloutPercentage: -10 },
      });
      expect(getOptimizationFlags().promptCaching.rolloutPercentage).toBe(0);
    });

    it("allows valid rolloutPercentage values unchanged", () => {
      updateOptimizationFlags({
        promptCaching: { rolloutPercentage: 42 },
      });
      expect(getOptimizationFlags().promptCaching.rolloutPercentage).toBe(42);
    });
  });

  describe("isFeatureEnabled - no sessionId consistency", () => {
    it("returns consistent results without sessionId across multiple calls", () => {
      updateOptimizationFlags({
        promptCaching: { enabled: true, rolloutPercentage: 50 },
      });
      const first = isFeatureEnabled("promptCaching");
      const second = isFeatureEnabled("promptCaching");
      const third = isFeatureEnabled("promptCaching");
      expect(first).toBe(second);
      expect(second).toBe(third);
    });
  });
});
