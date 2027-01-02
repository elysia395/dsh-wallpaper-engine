# ADR —— 架构决策记录

> **本文回答一件事**：当初为什么这么选、代价是什么、后来有没有被推翻。
> **不回答**"现在代码怎么写" —— 那是源码注释的职责（本仓的成文纪律：能写在代码旁的规则不单写文档）。

## 什么该写成 ADR

只写**取舍**：有备选方案、有人付了代价、后来的人可能想推翻的那个决定。

| 该写 | 不该写 |
|---|---|
| 「为什么用 A 而不是 B」 | 「A 怎么实现的」（→ 文件头注释） |
| 「我们为此放弃了什么」 | 用法步骤（→ 开发指南） |
| 「什么情况下该重新考虑」 | 配置项清单（→ `lib/settings-schema.js`） |
| 被**取代/修订**的旧决定 | 任何现状数字（→ 见下「不写数值」） |

判据：**如果这段内容在实现重写后依然成立，它就是 ADR；如果会随代码一起变，它属于代码注释。**

## 不写数值

ADR 里**不写会随代码漂移的具体数值**（条数、行数、体积、耗时、默认值、阈值）。

理由：这些数字的真源在代码里（设置 → `lib/settings-schema.js`，路由 → `docs/ROUTE-INDEX.md` 由生成器复算）。
抄进 ADR 就多一个没人复算的副本 —— 本仓已有的实测教训是：**被机器守着的数字没漂，没被守的全漂了**
（见 `CHANGELOG` 与各文件头注释）。需要读者知道量级时，给**复算方式**而不是数字。

**例外**：ADR 头部的 `Date` 是决策发生的时间点，属账本性质、不描述现状，**保留**。

**历史条款的例外**：已被 `Amended` / `Superseded` 的历史 ADR 里的实测数字，视为**决策当时的证据**，原样保留；新写或新修订的 ADR 不写现状数值。

## 头部格式

```
# ADR-NNNN: 标题（中英）

- **Date**: YYYY-MM-DD          ← 决策日，不随代码漂
- **Status**: Accepted | Superseded by ADR-NNNN | Amended by ADR-NNNN | Rejected
- **Deciders**: <谁拍的>
- **Supersedes / Amends**: 相关 ADR（没有就删掉这一行）
```

`Status` 只有一条纪律：**决定被推翻时不要改写旧 ADR**，把它的 `Status` 改成 `Superseded by ADR-NNNN`，
然后新写一份说明为什么推翻。旧 ADR 的正文保持原样 —— 它是历史，改它就等于伪造决策记录。

> 推论：ADR 正文分两类内容，维护口径不同 ——
>
> - **方针 / 取舍**（`Context` 的论证、`Decision` 的 `D*`、`Consequences` 里放弃什么、重新考虑的触发线）：
>   **不改写**。要推翻就新写一份 ADR、把旧的 `Status` 改成 `Superseded by ADR-NNNN`，旧正文原样保留。
> - **结论类 / 事实引用**（文件路径、符号名、行号锚、「现状是 X」这类断言、清单）：**允许按现状校正**。
>   它们是读者找到代码的入口，不是决策本身；路径迁移后留在原处会把读者引向不存在的文件。
>   校正时优先锚**符号或文件名**（不写行号），并在同一次改动里只改引用、不改论证。
>
> 边界判据：一句话如果**换了实现仍然成立**（「选 A 不选 B」「为此放弃 C」），它属方针，不动；
> 如果它**在描述某个具体文件/符号/现状**，它属结论，可校正。**拿不准就当方针，不要动。**

## 正文骨架

```markdown
## Context      处境与约束（可测事实 + 证据锚点：符号名 / 文件路径，不写行号）
## Decision     选了什么（编号列 D1 / D2…，便于别处引用单条）
## Consequences 代价与收益；明确写出"我们放弃了什么"
## 重新考虑的触发线   什么条件下该回来推翻它
```

## 索引

| ADR | 决定 | 状态 |
|---|---|---|
| [0001](./0001-webwallgl-in-tree-live-renderer.md) | 用 WebWallGL 实时渲染场景壁纸（引擎现为 npm 依赖 `webwallgl`，`lib/webwallgl/` 只剩适配页），而不是转码或依赖 WE 在后台跑 | Accepted（D1 打包形态已修订） |
| [0002](./0002-settings-schema-single-source.md) | 设置的唯一真源收进一个共享文件，两端派生 | Accepted |
| [0003](./0003-build-time-module-inlining.md) | 浏览器半边拆分靠构建期内联，不用运行时模块 | Accepted（D6 由 ADR-0012 修订） |
| [0004](./0004-two-tier-guard-verification.md) | 守卫按"失败的含义"分硬/软两档 | Accepted（文档类软档由 ADR-0017 撤除） |
| [0005](./0005-media-loopback-origin.md) | 媒体由宿主自建的独立 loopback 源提供 | Amended by ADR-0020 |
| [0006](./0006-comment-discipline-as-written-convention.md) | 注释与文档纪律改为纯写作约定，撤掉文档类机器守卫 | Superseded by ADR-0017 |
| [0007](./0007-machine-checks-target-code-not-prose.md) | 机器判据只针对代码与磁盘，不针对散文（给出四问判定程序 + 保留/撤除清单） | Accepted（Amended by ADR-0017） |
| [0008](./0008-glass-config-two-state.md) | 玻璃配置收成"每面两态 + 一把刻度 + 门控分两类"；放弃按面变量间接层与"关即回原生纯色" | Amended by ADR-0010 / ADR-0015 |
| [0009](./0009-system-fonts-from-the-os.md) | 本机字体清单由宿主问操作系统（不自己解析字体文件、也不让浏览器枚举） | Accepted |
| [0010](./0010-glass-off-revisit-four-states.md) | 修订 ADR-0008 的"放弃关玻璃"结论（令牌层整组回退的前置条件已成立，由令牌契约守卫钉住）；目标形态定为**一个模式键四态**（full / glass-only / wallpaper-only / off），其中 wallpaper-only 已由 ADR-0016 改为行级开关 | Amended by ADR-0015 / ADR-0016 |
| [0011](./0011-preset-full-snapshot.md) | 预设从「玻璃子集快照」升为「整机配置快照」：键集由 `KINDS` 派生分四段（settings + 字体 / 吉祥物 / 头像资产段）；资产按需勾选携带；旧预设直接作废；新增导入导出 | Accepted |
| [0012](./0012-artifact-untracking.md) | 构建产物出库（`lib/client.js` 不入库，改由 build / prepack 现场构建）＋ README 展示图迁至 Release 资产外链；修订 ADR-0003 的 D6 | Accepted |
| [0013](./0013-bundle-multi-component-rows.md) | **插件拆分**：终态 = **多包**（主包 + 子包，版本一致；2026-10-14 **就地改写 D6/D8**，原为「单包多行 / 不做多包」）＋ 单包多行是**起点与已落地形态**；三件核心目标并列（降复杂度 / 锚定模块边界 / 解耦合）；行级开关 = 宿主路由 + 该组件的浏览器可见面；组件化前先库化 + 内核化 | Accepted |
| [0014](./0014-subpackage-contract.md) | **子包规范（`packages/<pkg>` 的成文契约，条款号 `S*`）** —— 术语把「独立子包行」与「组件行」分开；依赖方向定成**两张平面**（宿主平面 = 主包 `provide` 服务 → 子包 `inject` 只读；浏览器平面 = 主包冻结面 → 子包产物 `require` 真名且唯一）＋禁止边；判据**只加在代码与磁盘**、**不再新增任何 markdown 判据**；树形依赖图 = 人工维护的 Mermaid（[`docs/CODE-STRUCTURE.md`](../CODE-STRUCTURE.md) §11），放弃机器对账 | Accepted |
| [0015](./0015-glass-surface-ownership.md) | 统一背景所有权、安全装饰叶节点、未知面原生回退与外部模态让路；修订全局背景令牌泛化接管 | Accepted |
| [0016](./0016-glass-subpackage.md) | **玻璃子包**：液态玻璃抽离为独立子包行（`wallpaper-engine-glass`），设置面板 / 运行时 / CSS 逐刀出户；停用该行 ⇒ 宿主回到原生外观（ADR-0010 D2 的 wallpaper-only 态转正） | Accepted |
| [0017](./0017-code-is-truth-docs-reference-source.md) | **代码即真相**：文档只引用源码位置/复算命令，不复制源码与清单；取消文档类门禁与"文档同步"审阅约束（取代 ADR-0006） | Accepted |
| [0018](./0018-focus-fence-trusted-gesture-window.md) | **焦点围栏按「可信手势窗口」放行**：帧级一刀切；元素级只在可信来源（原生事件 / shim 注入期）打开的窗口内放行，壁纸自派事件不再能开窗口；HTML 与 SVG 两族原型都守；不经过 `focus()` 的路径由宿主半交还兜底，宿主侧「焦点被腾到 body」先只记账 | Accepted |
| [0019](./0019-author-preset-and-settings-baseline.md) | **分清新装作者预设、设置回退 / 重置基线与消费端显式布尔**：进入预设 settings 段的新装观感归 `factory-author`；`DEFAULTS` 承担缺键回退、预设排除键的新装值与重置基线；布尔 kind 收口为 `bool`，消费端不再重写“缺键默认开” | Accepted |
| [0020](./0020-web-wallpaper-media-origin.md) | **网页壁纸载荷无条件走独立媒体源**：放弃 ADR-0005 D5 的适配目标门控；DSH 0.3/0.4 的 Web 宿主跨站准入会拒绝沙箱 iframe 对插件路由的请求，适配目标只保留壳层与界面语义 | Accepted |

> **编号历史**：0013 原为 0012（与上游 `0012-artifact-untracking` 撞号顺延），0017 原为 0016
> （与 `0016-glass-subpackage` 撞号顺延）；旧版正文归档在 [`archive/adr/`](../archive/adr/)。

## 现行读法（Amended / Superseded 的链）

- **守卫分档**：0004 → 0007 → 0017（当前 = 0004 + 0007 + 0017；软档内的文档类判据已撤除）。
- **玻璃配置**：0008 → 0010 → 0015 → 0016（当前 = 0015 + 0016；0010 D2 的 `wallpaper-only` 已由行级开关表达）。
- **构建与产物**：0003 → 0012（当前 = 0003 + 0012）。
- **媒体源门控**：0005 → 0020（当前 = 0005 + 0020；网页壁纸不再按适配形态选择载荷源）。
