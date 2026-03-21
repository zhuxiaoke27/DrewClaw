/**
 * Memory loading strategy for optimization
 * Determines which memory files to load based on conversation context
 */

import { join } from "node:path";
import type { ConversationComplexity } from "../auto-reply/complexity-detection.js";

export type MemoryLoadMode = "none" | "minimal" | "full";

export interface MemoryLoadStrategy {
  mode: MemoryLoadMode;
  files: string[];
  allowDynamicLoad: boolean; // Allow AI to request more memory if needed
  reason: string;
}

export interface Message {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface ResolvedMemoryBootstrapSelection {
  files: string[];
  mode: MemoryLoadMode;
  reason: string;
}

/**
 * Determine memory loading strategy based on message and conversation context
 */
export function determineMemoryStrategy(
  message: string,
  conversationHistory: Message[] = [],
  complexity?: ConversationComplexity,
): MemoryLoadStrategy {
  // 1. Check if message explicitly mentions memory/history
  const memoryKeywords =
    /(记得|remember|之前|before|上次|last time|earlier|previously|我们.*说|we.*discussed)/i;
  const needsMemory = memoryKeywords.test(message);

  if (needsMemory) {
    return {
      mode: "full",
      files: ["MEMORY.md", "memory/today.md", "memory/yesterday.md"],
      allowDynamicLoad: false,
      reason: "Message explicitly references memory/history",
    };
  }

  // 2. For new conversations with simple messages, skip memory
  if (conversationHistory.length < 3 && complexity === "simple") {
    return {
      mode: "none",
      files: [],
      allowDynamicLoad: true, // But allow AI to request if needed
      reason: "New conversation with simple message",
    };
  }

  // 3. For complex tasks, load full memory
  if (complexity === "complex") {
    return {
      mode: "full",
      files: ["MEMORY.md", "memory/today.md", "memory/yesterday.md"],
      allowDynamicLoad: false,
      reason: "Complex task likely needs full context",
    };
  }

  // 4. For moderate conversations, load minimal memory (today only)
  if (complexity === "moderate") {
    return {
      mode: "minimal",
      files: ["memory/today.md"],
      allowDynamicLoad: true,
      reason: "Moderate conversation, load today's context only",
    };
  }

  // 5. For ongoing conversations, load minimal memory
  if (conversationHistory.length >= 3) {
    return {
      mode: "minimal",
      files: ["memory/today.md"],
      allowDynamicLoad: true,
      reason: "Ongoing conversation, load today's context",
    };
  }

  // 6. Default: minimal memory with dynamic load option
  return {
    mode: "minimal",
    files: ["memory/today.md"],
    allowDynamicLoad: true,
    reason: "Default strategy: minimal memory with dynamic load option",
  };
}

/**
 * Get today's memory file name
 */
export function getTodayMemoryFile(today = new Date()): string {
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `memory/${year}-${month}-${day}.md`;
}

/**
 * Get yesterday's memory file name
 */
export function getYesterdayMemoryFile(yesterday = new Date()): string {
  yesterday.setDate(yesterday.getDate() - 1);
  const year = yesterday.getFullYear();
  const month = String(yesterday.getMonth() + 1).padStart(2, "0");
  const day = String(yesterday.getDate()).padStart(2, "0");
  return `memory/${year}-${month}-${day}.md`;
}

function parseDatedMemoryStamp(relPath: string): number | null {
  const match = relPath.match(/^memory\/(\d{4})-(\d{2})-(\d{2})\.md$/);
  if (!match) {
    return null;
  }
  const [year, month, day] = match.slice(1).map((value) => Number.parseInt(value, 10));
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return null;
  }
  return Date.UTC(year, month - 1, day);
}

function sortDatedMemoryFiles(files: string[]): string[] {
  return [...files].toSorted((a, b) => {
    const aStamp = parseDatedMemoryStamp(a);
    const bStamp = parseDatedMemoryStamp(b);
    if (aStamp !== null && bStamp !== null && aStamp !== bStamp) {
      return bStamp - aStamp;
    }
    if (aStamp !== null && bStamp === null) {
      return -1;
    }
    if (aStamp === null && bStamp !== null) {
      return 1;
    }
    return a.localeCompare(b);
  });
}

function pickMemoryFile(params: {
  target: string;
  available: Set<string>;
  fallbackPool: string[];
  used: Set<string>;
}): string | undefined {
  if (params.available.has(params.target) && !params.used.has(params.target)) {
    return params.target;
  }
  return params.fallbackPool.find((file) => !params.used.has(file));
}

export function resolveMemoryBootstrapSelection(params: {
  strategy: MemoryLoadStrategy;
  primaryMemoryFile?: string | null;
  availableDatedFiles?: string[];
  now?: Date;
}): ResolvedMemoryBootstrapSelection {
  const primaryMemoryFile = params.primaryMemoryFile?.trim() || null;
  const availableDatedFiles = sortDatedMemoryFiles(params.availableDatedFiles ?? []);
  const datedSet = new Set(availableDatedFiles);
  const used = new Set<string>();
  const files: string[] = [];
  const todayFile = getTodayMemoryFile(params.now ?? new Date());
  const yesterdayBase = params.now ? new Date(params.now) : new Date();
  const yesterdayFile = getYesterdayMemoryFile(yesterdayBase);

  for (const file of params.strategy.files) {
    if (file === "MEMORY.md") {
      if (primaryMemoryFile && !used.has(primaryMemoryFile)) {
        used.add(primaryMemoryFile);
        files.push(primaryMemoryFile);
      }
      continue;
    }

    if (file === "memory/today.md") {
      const resolved = pickMemoryFile({
        target: todayFile,
        available: datedSet,
        fallbackPool: availableDatedFiles,
        used,
      });
      if (resolved) {
        used.add(resolved);
        files.push(resolved);
      }
      continue;
    }

    if (file === "memory/yesterday.md") {
      const resolved = pickMemoryFile({
        target: yesterdayFile,
        available: datedSet,
        fallbackPool: availableDatedFiles,
        used,
      });
      if (resolved) {
        used.add(resolved);
        files.push(resolved);
      }
      continue;
    }

    if (datedSet.has(file) && !used.has(file)) {
      used.add(file);
      files.push(file);
    }
  }

  return {
    files,
    mode: params.strategy.mode,
    reason: params.strategy.reason,
  };
}

/**
 * Resolve memory file paths based on strategy
 */
export function resolveMemoryFiles(strategy: MemoryLoadStrategy, workspaceDir: string): string[] {
  const files: string[] = [];

  for (const file of strategy.files) {
    if (file === "memory/today.md") {
      files.push(join(workspaceDir, getTodayMemoryFile()));
    } else if (file === "memory/yesterday.md") {
      files.push(join(workspaceDir, getYesterdayMemoryFile()));
    } else {
      files.push(join(workspaceDir, file));
    }
  }

  return files;
}

/**
 * Estimate tokens saved by memory optimization
 */
export function estimateMemoryTokensSaved(strategy: MemoryLoadStrategy): number {
  // Rough estimates based on typical file sizes
  const tokenEstimates = {
    "MEMORY.md": 500, // Long-term memory
    "memory/today.md": 200, // Today's notes
    "memory/yesterday.md": 200, // Yesterday's notes
  };

  // Calculate what would have been loaded (full strategy)
  const fullLoadTokens =
    tokenEstimates["MEMORY.md"] +
    tokenEstimates["memory/today.md"] +
    tokenEstimates["memory/yesterday.md"];

  // Calculate what is actually loaded
  let actualTokens = 0;
  for (const file of strategy.files) {
    if (file === "MEMORY.md") {
      actualTokens += tokenEstimates["MEMORY.md"];
    } else if (file === "memory/today.md") {
      actualTokens += tokenEstimates["memory/today.md"];
    } else if (file === "memory/yesterday.md") {
      actualTokens += tokenEstimates["memory/yesterday.md"];
    }
  }

  return Math.max(0, fullLoadTokens - actualTokens);
}
