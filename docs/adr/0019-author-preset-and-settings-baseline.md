# ADR-0019: 新装作者预设、设置基线与重置口径（Author preset, settings baseline, and reset semantics）

- **Date**: 2026-12-25
- **Status**: Accepted
- **Deciders**: 用户（产品口径）+ 实现（本仓）
- **Related**: ADR-0002 D2（默认值与校验规则分工；本文 D3 / D5 是收紧）、ADR-0011 D1 / D2 / D4（整机预设快照；本文 D1 / D2 说明 settings 段如何参与新装）

## Context

首次安装的观感由作者预设决定：`src/settings/persistence.js` 的 `loadPersisted()` 在宿主和本机都没有存档时调用 `firstRunAdopt()`，最终由 `applyPreset("factory-author")` 写入完整快照。与此同时，`lib/settings-schema.js` 的 `DEFAULTS` 仍承担旧档 / 旧预设缺键、非法值回退与全局重置的基线。

这个“作者预设决定新装”的范围是**预设 settings 段**（`PROFILE_PRESET_KEYS`）。`PRESET_EXCLUDED_KEYS` 被 `applyPreset` 刻意不碰，它们的新装值仍来自 `DEFAULTS`；`DEFAULTS_ONLY` 只服务不持久化的面板状态。`DEFAULTS` 同时是所有 `KINDS` 键的缺键 / 非法回退、各 `RESET_MODULES` / `RESET_TABS` 键集的基线；全局重置只遍历 `PROFILE_PRESET_KEYS`，不覆盖不在其中的预设排除键。

两套东西都容易被叫作“默认值”，但它们的生效对象不同：对进入预设 settings 段的键，只改 `DEFAULTS` 不会改变真正新装的作者观感；对预设排除键，`DEFAULTS` 仍决定新装值。只改作者预设也不会改变旧用户缺键或重置结果。此前 `boolTrue` / `boolFalse` 又在 `KINDS` 里保存了一份布尔默认，消费端还广泛写 `!== false`，让这个区别更难从代码中看出来。

## Decision

- **D1 —— 新装结果是作者预设，不是 `DEFAULTS`（仅对进入预设 settings 段的键）。** 首次安装走 `firstRunAdopt()` → `applyPreset("factory-author")`；想改这些键的新装观感，改作者预设。被 `PRESET_EXCLUDED_KEYS` 排除的键不进预设，其新装值仍由 `DEFAULTS` 提供。
- **D2 —— `DEFAULTS` 是缺键 / 非法回退与重置基线；对预设未覆盖的键，它仍是新装值。** 缺键 / 非法的消毒、旧预设缺键、以及 `resetKeysToDefault()` 都用它；它不是进入预设 settings 段的键的新装完整结果。
- **D3 —— 布尔缺键值只由 `DEFAULTS` 定义。** `KINDS` 只保留一种 `bool`，`readOne()` 对非布尔值回退到 `def`，不再用 `boolTrue` / `boolFalse` 暗存第二份默认。
- **D4 —— 全局重置保留为基线重置，不自动套用作者预设；其现有键集是 `PROFILE_PRESET_KEYS`，预设排除键不随它变化。** 文案明确它只重置随预设导入导出的设置，结果是通用默认值，且不承诺改动预设之外的项；若产品要让重置等于新装观感或覆盖排除键，必须改这条决策并同步实现与文案。
- **D5 —— 消费端只读规范化后的显式布尔值。** 缺键补值发生在 `sanitizeFromSchema()`，面板和运行时不再用 `!== false` 等写法重复实现“缺键默认开”。
- **D6 —— 出厂预设是独立完整快照（对进入预设的键）。** 新增键或调整某个出厂预设时，必须按预定口径同步对应预设文件；只有“新装默认”随 `factory-author` 走，其他出厂预设是否跟改是各自的产品选择。预设排除键不进快照，其新装值仍看 `DEFAULTS`（D1 / D2），没有作者预设可改。

## Consequences

- 新装与全局重置故意不是同一个结果：前者（对预设覆盖的键）是作者在用的那套，后者是通用基线。解释成本被集中到这一份 ADR 与设置真源注释。
- 改一个默认开关前必须**先确认键在不在 `PROFILE_PRESET_KEYS`**：在 → 只影响回退 / 重置就改 `DEFAULTS`，只影响新装就改 `factory-author`，两者都要就分别改；被 `PRESET_EXCLUDED_KEYS` 排除 → 没有作者预设可改，改 `DEFAULTS` 仍会改变新装值。换来的是不再在 UI、运行时、测试里维护多份缺省语义。
- 布尔键的缺键 / 非法值回退现在只有一条路径；旧档与旧预设仍沿用既有语义，不需要版本迁移。
- 新增设置键时仍要同步全部出厂预设的完整快照（进入 settings 段的键），这是 ADR-0011 的既定代价，不因本次收敛消失；被排除的键不进预设，但其 `DEFAULTS` 值就是新装值。

## 重新考虑的触发线

- 产品希望全局重置回到新装的作者观感，或新增“恢复作者预设”入口：重新定义重置基线并同步 UI 文案与实现。
- 新装不再整份套用作者预设，或改由用户选择预设：重写 D1，并重新评估 D2 / D4 的边界。
