# Token Optimization Modules - Test Plan & Production Integration Guide

## Part 1: Module Test Checklist

All 6 optimization modules have unit tests. Total: ~80 test cases.

### 1. `src/auto-reply/complexity-detection.ts` (17 tests)

**`detectComplexity`**

- [x] Detects simple greetings (e.g. "你好")
- [x] Detects simple confirmations (e.g. "ok")
- [x] Detects complex coding tasks (e.g. "帮我写一个排序算法")
- [x] Detects moderate questions (e.g. "什么是递归？")
- [x] Detects complex tasks with code blocks
- [x] Considers conversation history with tool usage
- [x] Handles very short messages
- [x] Handles medium-length messages without clear indicators
- [x] Keyword detection takes priority over length for short complex messages (Phase 1 fix)
- [x] Detects expanded simple confirmations: 好的, 谢谢你, 没问题, 可以, 嗯 (Phase 1 fix)
- [x] Classifies very long messages (>500 chars) as complex (Phase 2 fix)
- [x] Returns confidence in valid range [0, 1]
- [x] Handles empty string input
- [x] Handles whitespace-only input

**`selectPromptMode`**

- [x] Selects minimal mode for simple complexity
- [x] Selects standard mode for moderate complexity
- [x] Selects full mode for complex complexity
- [x] Respects fallback disabled flag

**`detectComplexityEnhanced`**

- [x] Upgrades complexity for ongoing complex conversations
- [x] Detects continuation phrases
- [x] Falls back to basic detection for new conversations

### 2. `src/agents/prompt-caching.ts` (13 tests)

**`calculateCacheSavings`**

- [x] Returns zero savings on cache miss (first request)
- [x] Returns 90% savings on cache hit
- [x] Handles zero tokens gracefully

**`addCacheControlToSystemPrompt`**

- [x] Returns original string when disabled
- [x] Returns content blocks with cache_control when enabled

**`addCacheControlToTools`**

- [x] Returns original tools when disabled
- [x] Returns empty array for empty input
- [x] Adds cache_control to the last tool
- [x] Does not mutate the original tools array or objects (Phase 4 fix)

**`estimateCacheHitRate`**

- [x] Returns 0 for first message
- [x] Returns 0 when cache expired
- [x] Returns high rate for recent messages

**`supportsPromptCaching`**

- [x] Returns true for anthropic provider
- [x] Returns true for claude provider
- [x] Returns false for unsupported providers

### 3. `src/agents/memory-strategy.ts` (9 tests)

**`resolveMemoryFiles`**

- [x] Prepends workspaceDir to all resolved paths (Phase 1 fix)
- [x] Resolves today.md to date-based filename with workspaceDir
- [x] Resolves yesterday.md to date-based filename with workspaceDir
- [x] Returns empty array for empty strategy

**`estimateMemoryTokensSaved`**

- [x] Returns 0 for full load strategy
- [x] Returns positive savings for minimal strategy
- [x] Does not match files with 'today' in arbitrary positions (Phase 1 fix)
- [x] Returns max savings for none strategy

**`determineMemoryStrategy`**

- [x] Returns full mode when message references memory
- [x] Returns none for simple new conversations
- [x] Returns full for complex tasks
- [x] Returns minimal for moderate conversations

### 4. `src/agents/usage-metrics.ts` (12 tests)

**`trackTokenUsage`**

- [x] Stores metrics in memory
- [x] Adds timestamp if not provided

**`getSessionMetrics`**

- [x] Returns only metrics for the specified session

**`getMetricsSummary`**

- [x] Returns empty summary when no data exists
- [x] Calculates totals correctly for a single metric
- [x] Filters metrics by date range
- [x] Calculates cache hit rate from metrics with cache data
- [x] Calculates token savings from cache reads
- [x] Calculates prompt loading savings from baseline comparison (Phase 2 fix)
- [x] Calculates conversation complexity distribution

**`clearMetrics`**

- [x] Removes all stored metrics

**`exportMetrics`**

- [x] Returns valid JSON string
- [x] Returns empty array JSON when no metrics

### 5. `src/config/optimization-flags.ts` (12 tests)

**`updateOptimizationFlags` (deep merge)**

- [x] Preserves sibling fields when updating a nested property (Phase 1 fix)
- [x] Preserves other feature groups when updating one
- [x] Handles multiple sequential updates without data loss

**`isFeatureEnabled`**

- [x] Returns false when feature is disabled
- [x] Returns true when enabled with 100% rollout
- [x] Returns false when enabled with 0% rollout
- [x] Returns consistent results for the same sessionId
- [x] Returns true for non-promptCaching features when enabled

**`resetOptimizationFlags`**

- [x] Restores all flags to defaults

**Rollout boundary validation (Phase 2 fix)**

- [x] Clamps rolloutPercentage > 100 to 100
- [x] Clamps negative rolloutPercentage to 0
- [x] Allows valid rolloutPercentage values unchanged

**No-sessionId consistency (Phase 2 fix)**

- [x] Returns consistent results without sessionId across multiple calls

### 6. `src/agents/optimization-integration-example.ts` (5 tests)

**`initializeOptimizations`**

- [x] Enables prompt caching at 10% rollout with other features disabled

**`increaseRollout`**

- [x] Updates rollout percentage to specified value
- [x] Clamps rollout percentage to 100 when exceeding max

**`enableAllOptimizations`**

- [x] Enables all optimization features

**`handleMessageWithOptimizations`**

- [x] Completes end-to-end flow with all optimizations enabled
- [x] Uses default behavior when optimizations are disabled

---

## Part 2: Production Integration Plan

> **Status**: All 6 modules are currently dead code. They are not imported by any production code path.
> The `optimization-integration-example.ts` file is a reference implementation, not intended for direct production use.

### Integration Points

| Optimization Module                   | Target File                                    | Target Location                                                  | Integration Method                                                                                                                              |
| ------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `complexity-detection.ts`             | `src/agents/pi-embedded-runner/run/attempt.ts` | ~line 2305 (`effectivePrompt` assignment)                        | Call `detectComplexity` before `activeSession.prompt()`, pass result to `promptMode`                                                            |
| `prompt-caching.ts`                   | `src/agents/pi-embedded-runner/run/attempt.ts` | ~line 1703 (system prompt build) + ~line 2025 (streamFn wrapper) | Inject `cache_control` via `addCacheControlToSystemPrompt` before `applySystemPromptOverrideToSession`; wrap tools via `addCacheControlToTools` |
| `memory-strategy.ts`                  | `src/agents/pi-embedded-runner/run/attempt.ts` | ~line 1427 (`resolveBootstrapContextForRun` call)                | Call `determineMemoryStrategy` to filter the file list before loading                                                                           |
| `usage-metrics.ts`                    | `src/auto-reply/reply/agent-runner.ts`         | ~line 553 (existing diagnostics emit)                            | Call `trackTokenUsage` alongside `emitDiagnosticEvent`                                                                                          |
| `optimization-flags.ts`               | All integration entry points above             | Before each module call                                          | Gate each optimization behind `isFeatureEnabled()`, default disabled                                                                            |
| `optimization-integration-example.ts` | N/A                                            | N/A                                                              | Pure reference/example; not for production integration                                                                                          |

### Recommended Rollout Steps

1. **Gate everything behind `optimization-flags.ts`** — all features default to `enabled: false`
2. **Wire `usage-metrics.ts` first** (read-only, lowest risk) to establish token usage baselines
3. **Enable `complexity-detection.ts`** at low rollout % to validate detection accuracy against production traffic
4. **Enable `prompt-caching.ts`** next (highest savings potential, well-tested)
5. **Enable `memory-strategy.ts`** last (changes file loading behavior, needs careful validation)
6. **Increase rollout gradually** (10% -> 25% -> 50% -> 100%) using `increaseRollout()`

### Risk Mitigations

- **Fallback**: `smartPromptLoading.fallbackToFull = true` ensures full prompt is used if detection fails
- **Dynamic load**: `memoryOptimization.allowDynamicLoad = true` lets the AI request more memory if needed
- **Rollout cache**: Session-consistent rollout decisions via `rolloutCache` (no session-to-session flapping)
- **Clamp**: `rolloutPercentage` is clamped to [0, 100] to prevent misconfiguration

---

## Part 3: 2026-03-21 Real-World Validation Notes

### Environment Notes

- Validation was run against the local development gateway started with `pnpm dev gateway run --allow-unconfigured --force`
- The test reused the default local state directory `~/.openclaw`
- Because the default state/workspace was reused, existing `MEMORY.md` content from prior OpenClaw usage remained visible during DrewClaw testing

### What Was Validated

- Dashboard authentication works once the tokenized dashboard URL is used
- Production optimization wiring is active in a real browser-driven session
- `MEMORY.md` is injected in production
- Prompt caching produces real cache reads in the same session
- No bootstrap truncation was observed in the tested session

### Observed Session Summary

- Session key: `agent:main:main`
- Session date: `2026-03-21`
- Model: `cherry-4c884bb1-44bf-462a-95f6-b17dac005798/claude-sonnet-4-5-20250929-thinking`
- Message counts: `33 total / 4 user / 29 assistant`
- Tool calls: `25`
- Total usage tokens: `54,345`
- Input tokens: `1,759`
- Output tokens: `9,504`
- Cache read tokens: `487,851`
- Cache write tokens: `0`
- Latest context snapshot in session store: `5,720 total / 5,720 cacheRead / 4,090 output`
- System prompt chars: `29,419`
- Project context chars: `11,856`
- Non-project context chars: `17,563`
- Memory files loaded: `MEMORY.md`

### Interpretation

- Prompt caching is confirmed to be working in a real session, with a very high cache-read share during repeated turns in the same conversation
- Memory bootstrap is confirmed to be active in production
- The tested session stayed below bootstrap truncation thresholds
- Current conclusions are still based on a single session, so the data is useful for confirming behavior but not yet for broad performance comparisons

### Next Recommended Validation

- Run several additional sessions instead of repeatedly testing only `agent:main:main`
- Include at least one simple session, one complex session, and one memory-heavy session
- Run one isolated-profile test (`--profile` or `OPENCLAW_STATE_DIR`) to avoid contamination from existing OpenClaw memory/state
