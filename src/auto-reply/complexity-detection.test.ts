/**
 * Tests for complexity detection
 */

import { describe, it, expect } from "vitest";
import {
  detectComplexity,
  selectPromptMode,
  detectComplexityEnhanced,
  type Message,
} from "./complexity-detection.js";

describe("detectComplexity", () => {
  it("detects simple greetings", () => {
    const result = detectComplexity("你好");
    expect(result.complexity).toBe("simple");
    expect(result.confidence).toBeGreaterThan(0.8);
  });

  it("detects simple confirmations", () => {
    const result = detectComplexity("ok");
    expect(result.complexity).toBe("simple");
    expect(result.confidence).toBeGreaterThan(0.8);
  });

  it("detects complex coding tasks", () => {
    const result = detectComplexity("帮我写一个排序算法");
    expect(result.complexity).toBe("complex");
    expect(result.confidence).toBeGreaterThan(0.8);
  });

  it("detects moderate questions", () => {
    const result = detectComplexity("什么是递归？");
    expect(result.complexity).toBe("moderate");
    expect(result.confidence).toBeGreaterThan(0.7);
  });

  it("detects complex tasks with code blocks", () => {
    const result = detectComplexity("这段代码有问题：```function test() {}```");
    expect(result.complexity).toBe("complex");
  });

  it("considers conversation history with tool usage", () => {
    const history: Message[] = [
      { role: "user", content: "帮我读取文件" },
      { role: "assistant", content: "好的", toolCalls: [{ name: "read" }] },
    ];

    const result = detectComplexity("继续", history);
    expect(result.complexity).toBe("complex");
    expect(result.reason).toContain("tool");
  });

  it("handles very short messages", () => {
    const result = detectComplexity("好");
    expect(result.complexity).toBe("simple");
  });

  it("handles medium-length messages without clear indicators", () => {
    const result = detectComplexity("今天天气不错，适合出去走走");
    expect(result.complexity).toBe("simple");
  });
});

describe("selectPromptMode", () => {
  it("selects minimal mode for simple complexity", () => {
    const result = selectPromptMode("simple");
    expect(result.mode).toBe("minimal");
    expect(result.fallback).toBe(true);
  });

  it("selects standard mode for moderate complexity", () => {
    const result = selectPromptMode("moderate");
    expect(result.mode).toBe("standard");
    expect(result.fallback).toBe(true);
  });

  it("selects full mode for complex complexity", () => {
    const result = selectPromptMode("complex");
    expect(result.mode).toBe("full");
    expect(result.fallback).toBe(false);
  });

  it("respects fallback disabled flag", () => {
    const result = selectPromptMode("simple", false);
    expect(result.fallback).toBe(false);
  });
});

describe("detectComplexityEnhanced", () => {
  it("upgrades complexity for ongoing complex conversations", () => {
    const history: Message[] = [
      { role: "user", content: "帮我分析这个算法的时间复杂度，它使用了动态规划的方法" },
      { role: "assistant", content: "好的，让我分析一下..." },
      { role: "user", content: "那空间复杂度呢？" },
    ];

    const result = detectComplexityEnhanced("还有其他优化方法吗？", history);
    expect(result.complexity).toBe("complex");
    expect(result.reason).toContain("complex conversation");
  });

  it("detects continuation phrases", () => {
    const result = detectComplexityEnhanced("另外，还有一个问题");
    expect(result.complexity).not.toBe("simple");
    expect(result.reason).toContain("continuation");
  });

  it("falls back to basic detection for new conversations", () => {
    const result = detectComplexityEnhanced("你好");
    expect(result.complexity).toBe("simple");
  });
});
