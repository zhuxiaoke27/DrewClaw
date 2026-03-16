/**
 * Integration example for token optimization features
 * This file demonstrates how to integrate the optimization modules
 * into the existing codebase without modifying system prompt files
 */

import { getOptimizationFlags, isFeatureEnabled } from "../config/optimization-flags.js";
import { detectComplexity, selectPromptMode } from "../auto-reply/complexity-detection.js";
import { determineMemoryStrategy, resolveMemoryFiles } from "../agents/memory-strategy.js";
import {
  addCacheControlToSystemPrompt,
  addCacheControlToTools,
  supportsPromptCaching,
  estimateCacheHitRate,
} from "../agents/prompt-caching.js";
import { trackTokenUsage } from "../agents/usage-metrics.js";

/**
 * Example: Integrate optimizations into message handling
 */
export async function handleMessageWithOptimizations(params: {
  message: string;
  conversationHistory: Array<{ role: string; content: string; toolCalls?: unknown[] }>;
  sessionId: string;
  provider: string;
  workspaceDir: string;
  buildSystemPrompt: (mode: string) => string;
  loadMemoryFiles: (files: string[]) => Promise<string>;
  makeAPICall: (request: unknown) => Promise<unknown>;
}) {
  const flags = getOptimizationFlags();
  const startTime = Date.now();

  // Step 1: Detect conversation complexity (if enabled)
  let complexity: "simple" | "moderate" | "complex" = "complex"; // Default to full
  let promptMode: "minimal" | "standard" | "full" = "full";

  if (flags.smartPromptLoading.enabled) {
    const detectionResult = detectComplexity(params.message, params.conversationHistory);
    complexity = detectionResult.complexity;

    const promptConfig = selectPromptMode(complexity, flags.smartPromptLoading.fallbackToFull);
    promptMode = promptConfig.mode;

    console.log(`[Optimization] Detected complexity: ${complexity}, using ${promptMode} prompt`);
  }

  // Step 2: Determine memory loading strategy (if enabled)
  let memoryContent = "";
  let memoryFilesLoaded: string[] = [];

  if (flags.memoryOptimization.enabled) {
    const memoryStrategy = determineMemoryStrategy(
      params.message,
      params.conversationHistory,
      complexity
    );

    const memoryFiles = resolveMemoryFiles(memoryStrategy, params.workspaceDir);
    memoryFilesLoaded = memoryFiles;

    console.log(`[Optimization] Memory strategy: ${memoryStrategy.mode}, files: ${memoryFiles.length}`);

    // Load selected memory files
    memoryContent = await params.loadMemoryFiles(memoryFiles);
  } else {
    // Original behavior: load all memory files
    memoryContent = await params.loadMemoryFiles([
      "MEMORY.md",
      "memory/today.md",
      "memory/yesterday.md",
    ]);
    memoryFilesLoaded = ["MEMORY.md", "memory/today.md", "memory/yesterday.md"];
  }

  // Step 3: Build system prompt (using the selected mode)
  let systemPrompt = params.buildSystemPrompt(promptMode);

  // Step 4: Add prompt caching (if enabled and supported)
  let systemPromptContent: string | unknown = systemPrompt;
  const shouldCache =
    flags.promptCaching.enabled &&
    supportsPromptCaching(params.provider) &&
    isFeatureEnabled("promptCaching", params.sessionId);

  if (shouldCache) {
    systemPromptContent = addCacheControlToSystemPrompt(systemPrompt, true);
    console.log(`[Optimization] Prompt caching enabled for session ${params.sessionId}`);
  }

  // Step 5: Prepare API request
  const tools = getToolsForPromptMode(promptMode);
  const toolsWithCache = shouldCache ? addCacheControlToTools(tools, true) : tools;

  const apiRequest = {
    model: "claude-sonnet-4-6",
    system: systemPromptContent,
    messages: [
      ...params.conversationHistory,
      { role: "user", content: params.message },
    ],
    tools: toolsWithCache,
    max_tokens: 4096,
  };

  // Step 6: Make API call
  const response = await params.makeAPICall(apiRequest);

  // Step 7: Track metrics
  const timeSinceLastMessage = params.conversationHistory.length > 0 ? 60000 : 0; // Estimate
  const cacheHitRate = shouldCache
    ? estimateCacheHitRate(params.conversationHistory.length, timeSinceLastMessage)
    : 0;

  trackTokenUsage({
    timestamp: new Date().toISOString(),
    sessionId: params.sessionId,
    promptTokens: {
      systemPrompt: estimateTokens(systemPrompt),
      memory: estimateTokens(memoryContent),
      history: estimateHistoryTokens(params.conversationHistory),
      tools: estimateTokens(JSON.stringify(tools)),
      userMessage: estimateTokens(params.message),
      other: 0,
    },
    completionTokens: (response as any).usage?.output_tokens || 0,
    cacheReadTokens: (response as any).usage?.cache_read_input_tokens,
    cacheHitRate,
    conversationLength: params.conversationHistory.length,
    messageComplexity: complexity,
    promptMode,
    memoryFilesLoaded,
    optimizationsEnabled: {
      promptCaching: shouldCache,
      smartPromptLoading: flags.smartPromptLoading.enabled,
      memoryOptimization: flags.memoryOptimization.enabled,
    },
    estimatedCost: calculateCost((response as any).usage),
  });

  const duration = Date.now() - startTime;
  console.log(`[Optimization] Request completed in ${duration}ms`);

  return response;
}

/**
 * Get tools based on prompt mode
 */
function getToolsForPromptMode(mode: "minimal" | "standard" | "full"): Array<{ name: string; description: string }> {
  const basicTools = [
    { name: "read", description: "Read files" },
    { name: "write", description: "Write files" },
  ];

  const standardTools = [
    ...basicTools,
    { name: "bash", description: "Execute bash commands" },
    { name: "memory_search", description: "Search memory" },
  ];

  const fullTools = [
    ...standardTools,
    { name: "edit", description: "Edit files" },
    { name: "glob", description: "Find files" },
    { name: "grep", description: "Search content" },
    { name: "web_fetch", description: "Fetch web content" },
    { name: "agent", description: "Spawn sub-agents" },
  ];

  switch (mode) {
    case "minimal":
      return basicTools;
    case "standard":
      return standardTools;
    case "full":
      return fullTools;
  }
}

/**
 * Estimate tokens for text (rough approximation)
 */
function estimateTokens(text: string): number {
  // Rough estimate: 1 token ≈ 4 characters
  return Math.ceil(text.length / 4);
}

/**
 * Estimate tokens for conversation history
 */
function estimateHistoryTokens(history: Array<{ role: string; content: string }>): number {
  return history.reduce((sum, msg) => sum + estimateTokens(msg.content), 0);
}

/**
 * Calculate cost based on usage
 */
function calculateCost(usage: {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
}): number {
  if (!usage) return 0;

  // Claude Sonnet 4.6 pricing (example)
  const INPUT_COST_PER_1M = 3.0; // $3 per 1M input tokens
  const OUTPUT_COST_PER_1M = 15.0; // $15 per 1M output tokens
  const CACHE_READ_COST_PER_1M = 0.3; // $0.30 per 1M cache read tokens
  const CACHE_WRITE_COST_PER_1M = 3.75; // $3.75 per 1M cache write tokens

  const inputCost = ((usage.input_tokens || 0) / 1_000_000) * INPUT_COST_PER_1M;
  const outputCost = ((usage.output_tokens || 0) / 1_000_000) * OUTPUT_COST_PER_1M;
  const cacheReadCost = ((usage.cache_read_input_tokens || 0) / 1_000_000) * CACHE_READ_COST_PER_1M;
  const cacheWriteCost = ((usage.cache_creation_input_tokens || 0) / 1_000_000) * CACHE_WRITE_COST_PER_1M;

  return inputCost + outputCost + cacheReadCost + cacheWriteCost;
}

/**
 * Example: Initialize optimizations on startup
 */
export function initializeOptimizations() {
  const { updateOptimizationFlags } = require("../config/optimization-flags.js");

  // Start with conservative settings
  updateOptimizationFlags({
    promptCaching: {
      enabled: true,
      rolloutPercentage: 10, // Start with 10% rollout
    },
    smartPromptLoading: {
      enabled: false, // Enable after testing
      fallbackToFull: true,
      complexityDetectionMode: "simple",
    },
    memoryOptimization: {
      enabled: false, // Enable after testing
      mode: "balanced",
      allowDynamicLoad: true,
    },
  });

  console.log("[Optimization] Initialized with conservative settings");
}

/**
 * Example: Gradually increase rollout
 */
export function increaseRollout(percentage: number) {
  const { updateOptimizationFlags } = require("../config/optimization-flags.js");

  updateOptimizationFlags({
    promptCaching: {
      enabled: true,
      rolloutPercentage: percentage,
    },
  });

  console.log(`[Optimization] Increased prompt caching rollout to ${percentage}%`);
}

/**
 * Example: Enable all optimizations
 */
export function enableAllOptimizations() {
  const { updateOptimizationFlags } = require("../config/optimization-flags.js");

  updateOptimizationFlags({
    promptCaching: {
      enabled: true,
      rolloutPercentage: 100,
    },
    smartPromptLoading: {
      enabled: true,
      fallbackToFull: true,
      complexityDetectionMode: "enhanced",
    },
    memoryOptimization: {
      enabled: true,
      mode: "balanced",
      allowDynamicLoad: true,
    },
  });

  console.log("[Optimization] All optimizations enabled");
}
