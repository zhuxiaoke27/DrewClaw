# Token Optimization Features

This directory contains the token reduction optimization infrastructure for DrewClaw.

## Overview

Three main optimization strategies have been implemented:

1. **Prompt Caching** (60-70% token savings)
2. **Smart Prompt Loading** (40-60% token savings)
3. **Memory File Optimization** (20-35% token savings)

## Quick Start

### 1. Enable Optimizations

```typescript
import { updateOptimizationFlags } from "./optimization-flags.js";

// Enable prompt caching with gradual rollout
updateOptimizationFlags({
  promptCaching: {
    enabled: true,
    rolloutPercentage: 50, // Start with 50% of users
  },
});

// Enable smart prompt loading
updateOptimizationFlags({
  smartPromptLoading: {
    enabled: true,
    fallbackToFull: true, // Safety first
    complexityDetectionMode: "enhanced",
  },
});

// Enable memory optimization
updateOptimizationFlags({
  memoryOptimization: {
    enabled: true,
    mode: "balanced",
    allowDynamicLoad: true,
  },
});
```

### 2. Use Complexity Detection

```typescript
import { detectComplexity, selectPromptMode } from "../auto-reply/complexity-detection.js";

const message = "帮我写一个排序算法";
const history = []; // Previous conversation messages

const result = detectComplexity(message, history);
console.log(result);
// {
//   complexity: "complex",
//   confidence: 0.85,
//   reason: "Message contains complex task keywords"
// }

const promptConfig = selectPromptMode(result.complexity);
console.log(promptConfig);
// {
//   mode: "full",
//   fallback: false
// }
```

### 3. Use Memory Strategy

```typescript
import { determineMemoryStrategy } from "../agents/memory-strategy.js";

const strategy = determineMemoryStrategy(message, history, result.complexity);
console.log(strategy);
// {
//   mode: "full",
//   files: ["MEMORY.md", "memory/today.md", "memory/yesterday.md"],
//   allowDynamicLoad: false,
//   reason: "Complex task likely needs full context"
// }
```

### 4. Enable Prompt Caching

```typescript
import { addCacheControlToSystemPrompt, supportsPromptCaching } from "../agents/prompt-caching.js";

const provider = "anthropic";
if (supportsPromptCaching(provider)) {
  const systemPromptWithCache = addCacheControlToSystemPrompt(
    systemPrompt,
    true, // enabled
  );

  // Use systemPromptWithCache in API call
}
```

### 5. Track Metrics

```typescript
import { trackTokenUsage } from "../agents/usage-metrics.js";

trackTokenUsage({
  timestamp: new Date().toISOString(),
  sessionId: "session-123",
  messageId: "msg-456",
  promptTokens: {
    systemPrompt: 3000,
    memory: 500,
    history: 200,
    tools: 800,
    userMessage: 50,
    other: 0,
  },
  completionTokens: 150,
  cacheReadTokens: 3000,
  cacheHitRate: 0.9,
  conversationLength: 5,
  messageComplexity: "complex",
  promptMode: "full",
  optimizationsEnabled: {
    promptCaching: true,
    smartPromptLoading: true,
    memoryOptimization: true,
  },
  estimatedCost: 0.015,
});
```

## Architecture

### Feature Flags (`optimization-flags.ts`)

Controls which optimizations are enabled and supports gradual rollout.

**Key Functions:**

- `getOptimizationFlags()` - Get current flags
- `updateOptimizationFlags()` - Update flags at runtime
- `isFeatureEnabled()` - Check if feature is enabled for a session

### Complexity Detection (`complexity-detection.ts`)

Analyzes message content to determine conversation complexity.

**Complexity Levels:**

- `simple` - Greetings, confirmations (use minimal prompt)
- `moderate` - Questions, explanations (use standard prompt)
- `complex` - Coding, analysis (use full prompt)

**Key Functions:**

- `detectComplexity()` - Basic detection
- `detectComplexityEnhanced()` - Enhanced with conversation context
- `selectPromptMode()` - Choose prompt template

### Memory Strategy (`memory-strategy.ts`)

Determines which memory files to load based on context.

**Load Modes:**

- `none` - No memory files
- `minimal` - Today's notes only
- `full` - MEMORY.md + today + yesterday

**Key Functions:**

- `determineMemoryStrategy()` - Choose loading strategy
- `resolveMemoryFiles()` - Get actual file paths
- `estimateMemoryTokensSaved()` - Calculate savings

### Prompt Caching (`prompt-caching.ts`)

Adds cache control markers for Claude API.

**Key Functions:**

- `addCacheControlToSystemPrompt()` - Add cache marker to prompt
- `addCacheControlToTools()` - Add cache marker to tools
- `supportsPromptCaching()` - Check provider support
- `calculateCacheSavings()` - Calculate token savings

### Usage Metrics (`usage-metrics.ts`)

Tracks detailed token usage for optimization analysis.

**Key Functions:**

- `trackTokenUsage()` - Record metrics
- `getSessionMetrics()` - Get metrics for a session
- `getMetricsSummary()` - Get aggregated summary

## Integration Guide

### Step 1: Initialize Flags

In your application startup:

```typescript
import { updateOptimizationFlags } from "./config/optimization-flags.js";

// Start conservative
updateOptimizationFlags({
  promptCaching: {
    enabled: true,
    rolloutPercentage: 10, // Start with 10%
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
```

### Step 2: Integrate Complexity Detection

In your message handling code:

```typescript
import { detectComplexity, selectPromptMode } from "./auto-reply/complexity-detection.js";
import { getOptimizationFlags } from "./config/optimization-flags.js";

async function handleMessage(message: string, history: Message[]) {
  const flags = getOptimizationFlags();

  let promptMode = "full"; // Default

  if (flags.smartPromptLoading.enabled) {
    const complexity = detectComplexity(message, history);
    const config = selectPromptMode(complexity.complexity);
    promptMode = config.mode;
  }

  // Use promptMode to build system prompt
  const systemPrompt = buildSystemPrompt(promptMode);

  // Continue with API call...
}
```

### Step 3: Integrate Memory Strategy

```typescript
import { determineMemoryStrategy, resolveMemoryFiles } from "./agents/memory-strategy.js";

async function loadMemoryFiles(message: string, history: Message[], complexity: string) {
  const flags = getOptimizationFlags();

  if (!flags.memoryOptimization.enabled) {
    // Load all memory files (original behavior)
    return loadAllMemoryFiles();
  }

  const strategy = determineMemoryStrategy(message, history, complexity);
  const files = resolveMemoryFiles(strategy, workspaceDir);

  // Load only the selected files
  return loadSelectedMemoryFiles(files);
}
```

### Step 4: Enable Prompt Caching

```typescript
import { addCacheControlToSystemPrompt, supportsPromptCaching } from "./agents/prompt-caching.js";
import { isFeatureEnabled } from "./config/optimization-flags.js";

async function makeAPICall(systemPrompt: string, sessionId: string) {
  const shouldCache =
    supportsPromptCaching(provider) && isFeatureEnabled("promptCaching", sessionId);

  const promptContent = shouldCache
    ? addCacheControlToSystemPrompt(systemPrompt, true)
    : systemPrompt;

  // Make API call with promptContent
}
```

### Step 5: Track Metrics

```typescript
import { trackTokenUsage } from "./agents/usage-metrics.js";

async function afterAPICall(response: APIResponse) {
  trackTokenUsage({
    timestamp: new Date().toISOString(),
    sessionId: sessionId,
    promptTokens: {
      systemPrompt: estimateSystemPromptTokens(),
      memory: estimateMemoryTokens(),
      history: estimateHistoryTokens(),
      tools: estimateToolsTokens(),
      userMessage: estimateUserMessageTokens(),
      other: 0,
    },
    completionTokens: response.usage.output,
    cacheReadTokens: response.usage.cache_read_input_tokens,
    cacheHitRate: calculateCacheHitRate(response),
    conversationLength: history.length,
    messageComplexity: complexity,
    promptMode: promptMode,
    optimizationsEnabled: {
      promptCaching: flags.promptCaching.enabled,
      smartPromptLoading: flags.smartPromptLoading.enabled,
      memoryOptimization: flags.memoryOptimization.enabled,
    },
    estimatedCost: calculateCost(response.usage),
  });
}
```

## Monitoring

### View Metrics Summary

```typescript
import { getMetricsSummary } from "./agents/usage-metrics.js";

const startDate = new Date("2026-03-01");
const endDate = new Date("2026-03-16");

const summary = getMetricsSummary(startDate, endDate);
console.log(summary);
```

### Export Metrics

```typescript
import { exportMetrics } from "./agents/usage-metrics.js";

const json = exportMetrics();
// Save to file or send to analytics service
```

## Gradual Rollout Strategy

### Week 1: Prompt Caching Only

```typescript
updateOptimizationFlags({
  promptCaching: {
    enabled: true,
    rolloutPercentage: 10, // 10% of users
  },
});
```

### Week 2: Increase Rollout

```typescript
updateOptimizationFlags({
  promptCaching: {
    enabled: true,
    rolloutPercentage: 50, // 50% of users
  },
});
```

### Week 3: Add Smart Prompt Loading

```typescript
updateOptimizationFlags({
  promptCaching: {
    enabled: true,
    rolloutPercentage: 100, // All users
  },
  smartPromptLoading: {
    enabled: true,
    fallbackToFull: true,
    complexityDetectionMode: "simple",
  },
});
```

### Week 4: Add Memory Optimization

```typescript
updateOptimizationFlags({
  promptCaching: {
    enabled: true,
    rolloutPercentage: 100,
  },
  smartPromptLoading: {
    enabled: true,
    fallbackToFull: true,
    complexityDetectionMode: "enhanced", // Upgrade to enhanced
  },
  memoryOptimization: {
    enabled: true,
    mode: "balanced",
    allowDynamicLoad: true,
  },
});
```

## Testing

Run the unit tests:

```bash
pnpm test src/auto-reply/complexity-detection.test.ts
```

## Troubleshooting

### Cache Not Working

1. Check if provider supports caching: `supportsPromptCaching(provider)`
2. Verify cache_control is added to system prompt
3. Check if cache expired (5-10 minutes)

### Complexity Detection Inaccurate

1. Review detection logs
2. Adjust keyword patterns in `complexity-detection.ts`
3. Consider using enhanced mode
4. Add more training examples

### Memory Files Not Loading

1. Check file paths with `resolveMemoryFiles()`
2. Verify files exist in workspace
3. Check optimization flags are enabled

## Performance Impact

Expected token savings:

| Optimization         | Token Savings | Confidence |
| -------------------- | ------------- | ---------- |
| Prompt Caching       | 60-70%        | High       |
| Smart Prompt Loading | 40-60%        | Medium     |
| Memory Optimization  | 20-35%        | Medium     |
| **Combined**         | **70-80%**    | High       |

## Notes

- System prompt files are NOT modified by these optimizations
- All optimizations are opt-in via feature flags
- Gradual rollout is supported for safe deployment
- Metrics are tracked for continuous improvement

## Support

For issues or questions, refer to:

- `/Users/zhuhaozheng/openclaw_test/DrewClaw_Optimization_Plan.md`
- `/Users/zhuhaozheng/openclaw_test/README_OPTIMIZATION.md`
