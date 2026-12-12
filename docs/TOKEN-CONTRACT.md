# `--dsw-*` 令牌契约（自动生成，勿手改）

> 生成：`node test/tools/token-contract.mjs --write`；核对：`node test/verify-token-contract.mjs`
> （守卫在契约与代码不一致时失败 —— 令牌集合因此不会烂掉）。
>
> **口径**：只计样式族（`src/styles/base.js` … `src/styles/ext.js` 的 8 个域模板）里**属性位**的
> `--dsw-*` 声明（值里的 `var(--dsw-…)` 是读不是写，不计）；门控归属按花括号栈上的**选择器链**判定。
> **玻璃** = 链上有 `[data-we-glass-*]`；**UI 配色** = 链上有 `[data-we-ui-color]`（主包自有门，ADR-0016）；
> **壁纸** = 只有 `[data-we-wallpaper]`；
> **无门控** = 两者都不挂（共存审计 M1 的全部暴露面 —— 白名单见下表，新增一条守卫即红）。
> JS 侧的令牌写入（`src/font/apply.js` 的 label 族等）不在本契约口径内，见 `test/fixtures/harness-ui-surfaces.json` 的 `interfaces.exempt`（每条豁免必须写理由）。

共 **218** 条声明 / **61** 个不同令牌。门控归属：
玻璃 **184** 条 · UI 配色 **11** 条 · 壁纸 **4** 条 · 无门控 **19** 条。

## 无门控声明（白名单 —— M1 的全部暴露面）

除下列封闭白名单外，**任何新的无门控 `--dsw-*` 声明都会让 `verify-token-contract` 变红**
（白名单 = `body[data-we-thinking-native]` 思考块自带开关 + 插件自有 bare roots 封闭集
`{.we-layer, .we-picker, .we-picker__modal, .we-qp}` —— 整条选择器链必须是纯逗号列表、
每段 trim 后精确命中集合成员，不认 `.we-*` 前缀/子串，拒未知根/混组；
按宿主规范消费 token 的第三方插件无法区分「玻璃开/关」，只能拿到配方本身 —— 见 `docs/HOW-IT-WORKS.md` §共存）。

| 令牌 | 行 | 选择器链 | 归属 |
|---|---|---|---|
| `--dsw-alias-bg-layer-1` | src/styles/base.js:61 | `.we-layer` | .we-layer（插件自有元素，卸载即消失） |
| `--dsw-specific-bubble` | packages/glass/src/glass-css.js:1131 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block` | packages/glass/src/glass-css.js:1132 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block-banner` | packages/glass/src/glass-css.js:1133 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-inline-code` | packages/glass/src/glass-css.js:1134 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-tag` | packages/glass/src/glass-css.js:1135 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-unselected` | packages/glass/src/glass-css.js:1136 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-selected` | packages/glass/src/glass-css.js:1137 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-citation` | packages/glass/src/glass-css.js:1138 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-placeholder` | packages/glass/src/glass-css.js:1139 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-specific-bubble` | packages/glass/src/glass-css.js:1145 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block` | packages/glass/src/glass-css.js:1146 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block-banner` | packages/glass/src/glass-css.js:1147 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-inline-code` | packages/glass/src/glass-css.js:1148 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-tag` | packages/glass/src/glass-css.js:1149 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-unselected` | packages/glass/src/glass-css.js:1150 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-selected` | packages/glass/src/glass-css.js:1151 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-citation` | packages/glass/src/glass-css.js:1152 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-placeholder` | packages/glass/src/glass-css.js:1153 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |

## 全量令牌表

| 令牌 | 条数 | 门控 | 行号 | 消费者注记 |
|---|---|---|---|---|
| `--dsw-alias-bg-base` | 3 | 玻璃(1) + 壁纸(2) | src/styles/base.js:211, src/styles/base.js:214, src/styles/prismux.js:1042 | 页面基底 —— 壁纸可见性的关键前提（transparent） |
| `--dsw-alias-bg-layer-1` | 21 | 玻璃(20) + 无门控(1) | src/styles/base.js:61, src/styles/panel.js:390, src/styles/panel.js:403, src/styles/prismux.js:1043, packages/glass/src/glass-css.js:144, packages/glass/src/glass-css.js:247, packages/glass/src/glass-css.js:345, packages/glass/src/glass-css.js:1673, packages/glass/src/glass-css.js:1744, packages/glass/src/glass-css.js:1755, packages/glass/src/glass-css.js:1787, packages/glass/src/glass-css.js:1803, packages/glass/src/glass-css.js:1808, packages/glass/src/glass-css.js:1817, packages/glass/src/glass-css.js:1908, packages/glass/src/glass-css.js:1913, packages/glass/src/glass-css.js:1983, packages/glass/src/glass-css.js:1992, packages/glass/src/glass-css.js:2003, packages/glass/src/glass-css.js:2199, packages/glass/src/glass-css.js:2204 | 面板层次 1（宿主对话框/侧栏底）；better-sidebar 亦按它上色 |
| `--dsw-alias-bg-layer-2` | 18 | 玻璃(18) | src/styles/panel.js:393, src/styles/panel.js:406, packages/glass/src/glass-css.js:147, packages/glass/src/glass-css.js:250, packages/glass/src/glass-css.js:346, packages/glass/src/glass-css.js:921, packages/glass/src/glass-css.js:1676, packages/glass/src/glass-css.js:1745, packages/glass/src/glass-css.js:1758, packages/glass/src/glass-css.js:1788, packages/glass/src/glass-css.js:1804, packages/glass/src/glass-css.js:1809, packages/glass/src/glass-css.js:1818, packages/glass/src/glass-css.js:1984, packages/glass/src/glass-css.js:1993, packages/glass/src/glass-css.js:2004, packages/glass/src/glass-css.js:2200, packages/glass/src/glass-css.js:2205 | 面板层次 2 |
| `--dsw-alias-bg-layer-3` | 17 | 玻璃(17) | src/styles/panel.js:396, src/styles/panel.js:409, packages/glass/src/glass-css.js:150, packages/glass/src/glass-css.js:253, packages/glass/src/glass-css.js:347, packages/glass/src/glass-css.js:1679, packages/glass/src/glass-css.js:1746, packages/glass/src/glass-css.js:1761, packages/glass/src/glass-css.js:1789, packages/glass/src/glass-css.js:1805, packages/glass/src/glass-css.js:1810, packages/glass/src/glass-css.js:1819, packages/glass/src/glass-css.js:1985, packages/glass/src/glass-css.js:1994, packages/glass/src/glass-css.js:2005, packages/glass/src/glass-css.js:2201, packages/glass/src/glass-css.js:2206 | 面板层次 3 |
| `--dsw-alias-bg-mask-1` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:246, packages/glass/src/glass-css.js:507, packages/glass/src/glass-css.js:1784 |  |
| `--dsw-alias-bg-module-platform` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:165, packages/glass/src/glass-css.js:263 |  |
| `--dsw-alias-bg-multi-select` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:168, packages/glass/src/glass-css.js:266 |  |
| `--dsw-alias-bg-overlay` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:162, packages/glass/src/glass-css.js:260 | 弹层/浮出层底（全表面玻璃） |
| `--dsw-alias-border-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:226, packages/glass/src/glass-css.js:312 | 边框强调 L1（「边框」滑条） |
| `--dsw-alias-border-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:227, packages/glass/src/glass-css.js:313 | 边框强调 L2 |
| `--dsw-alias-border-l2-darkmode-thin` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:228, packages/glass/src/glass-css.js:314 | 深色细边框 |
| `--dsw-alias-border-l3` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:230, packages/glass/src/glass-css.js:316, packages/glass/src/glass-css.js:1216 |  |
| `--dsw-alias-border-l4` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:231, packages/glass/src/glass-css.js:317 |  |
| `--dsw-alias-brand-primary` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1224, packages/glass/src/glass-css.js:1414, packages/glass/src/glass-css.js:1692 |  |
| `--dsw-alias-brand-text` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1225, packages/glass/src/glass-css.js:1415, packages/glass/src/glass-css.js:1693 |  |
| `--dsw-alias-button-elevated-fill` | 5 | 玻璃(5) | packages/glass/src/glass-css.js:153, packages/glass/src/glass-css.js:256, packages/glass/src/glass-css.js:1747, packages/glass/src/glass-css.js:1820, packages/glass/src/glass-css.js:2006 | 抬高按钮实色（侧栏「新建会话」等） |
| `--dsw-alias-button-floating-fill` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:171, packages/glass/src/glass-css.js:269, packages/glass/src/glass-css.js:923 |  |
| `--dsw-alias-button-floating-hover` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:924 |  |
| `--dsw-alias-button-ghost-active-fill` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:174, packages/glass/src/glass-css.js:272 |  |
| `--dsw-alias-button-info-fill` | 1 | UI 配色(1) | src/styles/base.js:473 |  |
| `--dsw-alias-button-info-hover` | 1 | UI 配色(1) | src/styles/base.js:474 |  |
| `--dsw-alias-button-primary-dimmed` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1696 |  |
| `--dsw-alias-button-primary-fill` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1694 |  |
| `--dsw-alias-button-primary-hover` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1695 |  |
| `--dsw-alias-button-tool-bar-fill` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:177, packages/glass/src/glass-css.js:275 |  |
| `--dsw-alias-interactive-bg-active` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:180, packages/glass/src/glass-css.js:278 |  |
| `--dsw-alias-interactive-bg-hover` | 6 | 玻璃(6) | packages/glass/src/glass-css.js:922, packages/glass/src/glass-css.js:1221, packages/glass/src/glass-css.js:1259, packages/glass/src/glass-css.js:1411, packages/glass/src/glass-css.js:1449, packages/glass/src/glass-css.js:1685 |  |
| `--dsw-alias-interactive-bg-hover-accent` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1222, packages/glass/src/glass-css.js:1412, packages/glass/src/glass-css.js:1686 |  |
| `--dsw-alias-interactive-bg-hover-solid` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:183, packages/glass/src/glass-css.js:281 |  |
| `--dsw-alias-label-caption` | 2 | 玻璃(2) | src/styles/base.js:375, src/styles/base.js:396 |  |
| `--dsw-alias-label-deep-diving` | 2 | UI 配色(2) | src/styles/base.js:442, src/styles/base.js:460 |  |
| `--dsw-alias-label-deep-diving-shimmer` | 2 | UI 配色(2) | src/styles/base.js:444, src/styles/base.js:461 |  |
| `--dsw-alias-label-dimmed` | 2 | 玻璃(2) | src/styles/base.js:376, src/styles/base.js:397 |  |
| `--dsw-alias-label-primary` | 2 | 玻璃(2) | src/styles/base.js:371, src/styles/base.js:392 | 正文灰阶（壁纸激活时压暗提对比） |
| `--dsw-alias-label-primary-dimmed` | 2 | 玻璃(2) | src/styles/base.js:372, src/styles/base.js:393 |  |
| `--dsw-alias-label-primary-foreground` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1703 |  |
| `--dsw-alias-label-secondary` | 2 | 玻璃(2) | src/styles/base.js:373, src/styles/base.js:394 | 次要文字灰阶 |
| `--dsw-alias-label-tertiary` | 2 | 玻璃(2) | src/styles/base.js:374, src/styles/base.js:395 |  |
| `--dsw-alias-link` | 3 | UI 配色(3) | src/styles/base.js:441, src/styles/base.js:459, src/styles/base.js:479 |  |
| `--dsw-alias-markdown-citation` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:186, packages/glass/src/glass-css.js:284, packages/glass/src/glass-css.js:1138, packages/glass/src/glass-css.js:1152 |  |
| `--dsw-alias-markdown-code-block` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:204, packages/glass/src/glass-css.js:294, packages/glass/src/glass-css.js:960, packages/glass/src/glass-css.js:1132, packages/glass/src/glass-css.js:1146, packages/glass/src/glass-css.js:1823 | markdown 代码块底 |
| `--dsw-alias-markdown-code-block-banner` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:207, packages/glass/src/glass-css.js:297, packages/glass/src/glass-css.js:961, packages/glass/src/glass-css.js:1133, packages/glass/src/glass-css.js:1147, packages/glass/src/glass-css.js:1824 | markdown 代码条幅底 |
| `--dsw-alias-markdown-code-segment-selected` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:221, packages/glass/src/glass-css.js:309, packages/glass/src/glass-css.js:1137, packages/glass/src/glass-css.js:1151, packages/glass/src/glass-css.js:1828 | 代码卡分段（选中） |
| `--dsw-alias-markdown-code-segment-unselected` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:216, packages/glass/src/glass-css.js:306, packages/glass/src/glass-css.js:1136, packages/glass/src/glass-css.js:1150, packages/glass/src/glass-css.js:1827 | 代码卡分段（未选中） |
| `--dsw-alias-markdown-inline-code` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:210, packages/glass/src/glass-css.js:300, packages/glass/src/glass-css.js:810, packages/glass/src/glass-css.js:1134, packages/glass/src/glass-css.js:1148, packages/glass/src/glass-css.js:1825 | 行内代码底 |
| `--dsw-alias-markdown-placeholder` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:189, packages/glass/src/glass-css.js:287, packages/glass/src/glass-css.js:1139, packages/glass/src/glass-css.js:1153 |  |
| `--dsw-alias-markdown-tag` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:213, packages/glass/src/glass-css.js:303, packages/glass/src/glass-css.js:1135, packages/glass/src/glass-css.js:1149, packages/glass/src/glass-css.js:1826 | markdown 标签底 |
| `--dsw-alias-scrollbar-bg-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:521, packages/glass/src/glass-css.js:539 |  |
| `--dsw-alias-scrollbar-bg-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:522, packages/glass/src/glass-css.js:540 |  |
| `--dsw-alias-scrollbar-hover-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:523, packages/glass/src/glass-css.js:541 |  |
| `--dsw-alias-scrollbar-hover-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:524, packages/glass/src/glass-css.js:542 |  |
| `--dsw-alias-state-business-primary` | 5 | 玻璃(3) + UI 配色(2) | src/styles/base.js:445, src/styles/base.js:462, packages/glass/src/glass-css.js:1223, packages/glass/src/glass-css.js:1413, packages/glass/src/glass-css.js:1697 |  |
| `--dsw-alias-turn-trigger-bg` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:692, packages/glass/src/glass-css.js:702, packages/glass/src/glass-css.js:2017 |  |
| `--dsw-alias-turn-trigger-bg-hover` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:695, packages/glass/src/glass-css.js:705, packages/glass/src/glass-css.js:2018 |  |
| `--dsw-mask-blur` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:508, packages/glass/src/glass-css.js:531 |  |
| `--dsw-specific-bubble` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:476, packages/glass/src/glass-css.js:486, packages/glass/src/glass-css.js:1131, packages/glass/src/glass-css.js:1145 |  |
| `--dsw-specific-input-major` | 4 | 玻璃(4) | packages/glass/src/glass-css.js:473, packages/glass/src/glass-css.js:483, packages/glass/src/glass-css.js:1164, packages/glass/src/glass-css.js:1167 |  |
| `--dsw-specific-selector` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:2007 |  |
| `--dsw-specific-sidebar-fill` | 7 | 玻璃(5) + 壁纸(2) | src/styles/base.js:217, src/styles/base.js:220, src/styles/shell.js:40, src/styles/prismux.js:497, src/styles/prismux.js:502, src/styles/prismux.js:1044, packages/glass/src/glass-css.js:441 | 侧栏填充（宿主 Mica/深色主题各有一份） |
| `--dsw-specific-sidebar-nav-item-active` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:1683, packages/glass/src/glass-css.js:1764 |  |
| `--dsw-specific-sidebar-nav-item-hover` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:1684, packages/glass/src/glass-css.js:1765 |  |
