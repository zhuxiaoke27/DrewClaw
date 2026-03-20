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

  // --- Phase 1 regression tests ---

  it("keyword detection takes priority over length for short complex messages", () => {
    // "写" matches complex pattern even though message is < 10 chars
    const result = detectComplexity("帮我写一个排序算法");
    expect(result.complexity).toBe("complex");
  });

  it("detects expanded simple confirmations (好的, 谢谢你, 没问题)", () => {
    expect(detectComplexity("好的").complexity).toBe("simple");
    expect(detectComplexity("谢谢你").complexity).toBe("simple");
    expect(detectComplexity("没问题").complexity).toBe("simple");
    expect(detectComplexity("可以").complexity).toBe("simple");
    expect(detectComplexity("嗯").complexity).toBe("simple");
  });

  it("classifies very long messages (>500 chars) as complex", () => {
    const longMessage = "这是一段很长的消息".repeat(80); // > 500 chars
    const result = detectComplexity(longMessage);
    expect(result.complexity).toBe("complex");
    expect(result.confidence).toBeGreaterThanOrEqual(0.7);
  });

  it("returns confidence in valid range [0, 1]", () => {
    const cases = ["好", "帮我写代码", "什么是递归？", "今天天气不错，适合出去走走"];
    for (const msg of cases) {
      const result = detectComplexity(msg);
      expect(result.confidence).toBeGreaterThanOrEqual(0);
      expect(result.confidence).toBeLessThanOrEqual(1);
    }
  });

  it("handles empty string input", () => {
    const result = detectComplexity("");
    expect(result.complexity).toBe("simple");
  });

  it("handles whitespace-only input", () => {
    const result = detectComplexity("   ");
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
    // Both user messages must be > 100 chars to trigger the "ongoing complex" branch
    const longUserMsg1 =
      "帮我分析这个算法的时间复杂度，它使用了动态规划的方法来解决最长公共子序列问题，我需要理解每一步的状态转移方程以及如何优化空间复杂度，请详细说明整个推导过程，包括边界条件的处理和初始化步骤，以及最终结果的回溯方法";
    const longUserMsg2 =
      "那空间复杂度呢？能不能用滚动数组来优化？请给出具体的代码实现，并且对比优化前后的内存使用情况，最好能画一个表格来展示不同输入规模下的性能差异，还要分析缓存命中率的影响以及在不同硬件平台上的实际运行表现吧";
    const history: Message[] = [
      { role: "user", content: longUserMsg1 },
      { role: "assistant", content: "好的，让我分析一下..." },
      { role: "user", content: longUserMsg2 },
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
