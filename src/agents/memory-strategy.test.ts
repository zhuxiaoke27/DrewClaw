/**
 * Tests for memory loading strategy
 */

import { describe, it, expect } from "vitest";
import {
  determineMemoryStrategy,
  estimateMemoryTokensSaved,
  resolveMemoryBootstrapSelection,
  resolveMemoryFiles,
} from "./memory-strategy.js";

describe("memory-strategy", () => {
  describe("resolveMemoryFiles", () => {
    it("prepends workspaceDir to all resolved paths", () => {
      const strategy = {
        mode: "full" as const,
        files: ["MEMORY.md", "memory/today.md", "memory/yesterday.md"],
        allowDynamicLoad: false,
        reason: "test",
      };

      const result = resolveMemoryFiles(strategy, "/workspace/project");
      expect(result.every((f) => f.startsWith("/workspace/project/"))).toBe(true);
    });

    it("resolves today.md to date-based filename with workspaceDir", () => {
      const strategy = {
        mode: "minimal" as const,
        files: ["memory/today.md"],
        allowDynamicLoad: true,
        reason: "test",
      };

      const result = resolveMemoryFiles(strategy, "/workspace");
      expect(result).toHaveLength(1);
      expect(result[0]).toMatch(/^\/workspace\/memory\/\d{4}-\d{2}-\d{2}\.md$/);
    });

    it("resolves yesterday.md to date-based filename with workspaceDir", () => {
      const strategy = {
        mode: "minimal" as const,
        files: ["memory/yesterday.md"],
        allowDynamicLoad: true,
        reason: "test",
      };

      const result = resolveMemoryFiles(strategy, "/workspace");
      expect(result).toHaveLength(1);
      expect(result[0]).toMatch(/^\/workspace\/memory\/\d{4}-\d{2}-\d{2}\.md$/);
    });

    it("returns empty array for empty strategy", () => {
      const strategy = {
        mode: "none" as const,
        files: [],
        allowDynamicLoad: false,
        reason: "test",
      };

      const result = resolveMemoryFiles(strategy, "/workspace");
      expect(result).toEqual([]);
    });
  });

  describe("estimateMemoryTokensSaved", () => {
    it("returns 0 for full load strategy", () => {
      const strategy = {
        mode: "full" as const,
        files: ["MEMORY.md", "memory/today.md", "memory/yesterday.md"],
        allowDynamicLoad: false,
        reason: "test",
      };
      expect(estimateMemoryTokensSaved(strategy)).toBe(0);
    });

    it("returns positive savings for minimal strategy", () => {
      const strategy = {
        mode: "minimal" as const,
        files: ["memory/today.md"],
        allowDynamicLoad: true,
        reason: "test",
      };
      expect(estimateMemoryTokensSaved(strategy)).toBeGreaterThan(0);
    });

    it("does not match files with 'today' in arbitrary positions", () => {
      const strategy = {
        mode: "minimal" as const,
        files: ["notes/today-review.md"],
        allowDynamicLoad: true,
        reason: "test",
      };
      // "notes/today-review.md" should NOT match "memory/today.md"
      // With exact matching, actualTokens = 0, fullLoad = 900, saved = 900
      expect(estimateMemoryTokensSaved(strategy)).toBe(900);
    });

    it("returns max savings for none strategy", () => {
      const strategy = {
        mode: "none" as const,
        files: [],
        allowDynamicLoad: true,
        reason: "test",
      };
      expect(estimateMemoryTokensSaved(strategy)).toBe(900);
    });
  });

  describe("determineMemoryStrategy", () => {
    it("returns full mode when message references memory", () => {
      const result = determineMemoryStrategy("还记得我们之前讨论的吗？");
      expect(result.mode).toBe("full");
    });

    it("returns none for simple new conversations", () => {
      const result = determineMemoryStrategy("你好", [], "simple");
      expect(result.mode).toBe("none");
    });

    it("returns full for complex tasks", () => {
      const result = determineMemoryStrategy("帮我重构代码", [], "complex");
      expect(result.mode).toBe("full");
    });

    it("returns minimal for moderate conversations", () => {
      const result = determineMemoryStrategy("这个怎么用？", [], "moderate");
      expect(result.mode).toBe("minimal");
    });
  });

  describe("resolveMemoryBootstrapSelection", () => {
    it("maps placeholders to the real primary and dated memory files", () => {
      const strategy = {
        mode: "full" as const,
        files: ["MEMORY.md", "memory/today.md", "memory/yesterday.md"],
        allowDynamicLoad: false,
        reason: "test",
      };

      const result = resolveMemoryBootstrapSelection({
        strategy,
        primaryMemoryFile: "MEMORY.md",
        availableDatedFiles: ["memory/2026-03-21.md", "memory/2026-03-20.md"],
        now: new Date("2026-03-21T10:00:00Z"),
      });

      expect(result.files).toEqual(["MEMORY.md", "memory/2026-03-21.md", "memory/2026-03-20.md"]);
    });

    it("falls back to the newest dated memory files when today and yesterday are missing", () => {
      const strategy = {
        mode: "minimal" as const,
        files: ["memory/today.md"],
        allowDynamicLoad: true,
        reason: "test",
      };

      const result = resolveMemoryBootstrapSelection({
        strategy,
        availableDatedFiles: ["memory/2026-03-18.md", "memory/2026-03-17.md"],
        now: new Date("2026-03-21T10:00:00Z"),
      });

      expect(result.files).toEqual(["memory/2026-03-18.md"]);
    });

    it("skips primary memory when the workspace does not have one", () => {
      const strategy = {
        mode: "full" as const,
        files: ["MEMORY.md", "memory/today.md"],
        allowDynamicLoad: false,
        reason: "test",
      };

      const result = resolveMemoryBootstrapSelection({
        strategy,
        availableDatedFiles: ["memory/2026-03-21.md"],
        now: new Date("2026-03-21T10:00:00Z"),
      });

      expect(result.files).toEqual(["memory/2026-03-21.md"]);
    });
  });
});
