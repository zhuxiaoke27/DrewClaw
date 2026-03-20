# DrewClaw 代码审查与修复计划

## 背景

DrewClaw 基于 OpenClaw v2026.3.14，新增 6 个 token 优化模块。审查发现所有优化模块均为死代码（未接入生产路径），且存在 40+ 个代码质量问题。

## 阶段划分

### 阶段一：修复核心逻辑错误（P0 + P1 关键问题）

目标：修复会导致功能完全错误的严重 bug。

| #   | 文件                                            | 问题                                                                                                                 | 严重度 |
| --- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | `src/auto-reply/complexity-detection.ts:94-100` | 长度检查覆盖关键词检测：< 50 字符消息即使匹配复杂关键词也被强制归为 simple                                           | P0     |
| 2   | `src/config/optimization-flags.ts:61-68`        | 浅拷贝 bug：`updateOptimizationFlags` 用 spread 合并嵌套对象，丢失未传入子字段                                       | P0     |
| 3   | `src/agents/prompt-caching.ts:117-119`          | `calculateCacheSavings` 中 cache 节省计算语义混乱：`tokensSaved` 实际是"等效 token 节省"但注释和变量名暗示是费用节省 | P0     |
| 4   | `src/agents/memory-strategy.ts:118-135`         | `resolveMemoryFiles` 接受 `workspaceDir` 参数但从未使用，文件路径未拼接                                              | P1     |
| 5   | `src/agents/memory-strategy.ts:160-164`         | `estimateMemoryTokensSaved` 用 `.includes("today")` 匹配文件名，过于宽泛                                             | P1     |
| 6   | `src/auto-reply/complexity-detection.ts:52`     | 简单消息正则 `^...$` 过于严格，"好的"/"谢谢你" 等常见确认语无法匹配                                                  | P1     |

验收标准：

- 所有现有测试通过
- 为每个修复添加回归测试
- `pnpm build` 编译通过

---

### 阶段二：修复计算准确性与健壮性问题（P1 剩余 + P2）

目标：修复会导致数据不准确或运行时异常的问题。

| #   | 文件                                                         | 问题                                                               | 严重度 |
| --- | ------------------------------------------------------------ | ------------------------------------------------------------------ | ------ |
| 7   | `src/config/optimization-flags.ts:107-108`                   | 无 sessionId 时用 `Math.random()` 做灰度判断，同一会话内结果不一致 | P1     |
| 8   | `src/config/optimization-flags.ts:93-99`                     | `rolloutPercentage` 无边界校验，允许 150% 等无效值                 | P1     |
| 9   | `src/agents/usage-metrics.ts:189-207`                        | token 节省计算使用硬编码假设值 5000，与实际不符                    | P1     |
| 10  | `src/agents/optimization-integration-example.ts:96`          | 模型名硬编码为 `claude-sonnet-4-6`                                 | P1     |
| 11  | `src/agents/optimization-integration-example.ts:110`         | `timeSinceLastMessage` 硬编码 60000ms                              | P1     |
| 12  | `src/agents/optimization-integration-example.ts:126`         | `(response as any).usage` 无空值检查                               | P2     |
| 13  | `src/agents/optimization-integration-example.ts:225,252,268` | 使用 `require()` 动态导入，应改为 ESM static import                | P2     |
| 14  | `src/auto-reply/complexity-detection.ts:103`                 | 超长消息（1000+ 字符）无上限处理，一律归为 moderate                | P2     |
| 15  | `src/agents/optimization-integration-example.ts:80`          | `systemPromptContent` 类型为 `string \| unknown`，过于宽泛         | P2     |

验收标准：

- 所有测试通过
- 为灰度判断、边界校验添加测试
- `pnpm build` + `pnpm check` 通过

---

### 阶段三：补充测试覆盖 + 代码质量收尾

目标：补齐测试覆盖缺口，确保代码质量达标。

测试补充清单：

- [ ] 空字符串 / 纯空白输入的复杂度检测
- [ ] 超长消息（1000+ 字符）的复杂度检测
- [ ] 关键词匹配 vs 长度判断的优先级验证
- [ ] `updateOptimizationFlags` 嵌套对象深度合并
- [ ] `rolloutPercentage` 边界值（0/100/负数/超过100）
- [ ] `isFeatureEnabled` 无 sessionId 时的一致性
- [ ] `resolveMemoryFiles` 路径拼接正确性
- [ ] `estimateMemoryTokensSaved` 文件名精确匹配
- [ ] `getMetricsSummary` 空数据集处理
- [ ] `calculateCost` 空 usage 对象处理
- [ ] confidence 值范围验证 [0, 1]

验收标准：

- 全部测试通过
- `pnpm build` + `pnpm check` 通过
- 优化模块测试覆盖率 > 80%
