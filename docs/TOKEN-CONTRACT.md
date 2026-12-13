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
| `--dsw-specific-bubble` | packages/glass/src/glass-css.js:1135 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block` | packages/glass/src/glass-css.js:1136 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block-banner` | packages/glass/src/glass-css.js:1137 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-inline-code` | packages/glass/src/glass-css.js:1138 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-tag` | packages/glass/src/glass-css.js:1139 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-unselected` | packages/glass/src/glass-css.js:1140 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-selected` | packages/glass/src/glass-css.js:1141 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-citation` | packages/glass/src/glass-css.js:1142 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-placeholder` | packages/glass/src/glass-css.js:1143 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-specific-bubble` | packages/glass/src/glass-css.js:1149 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block` | packages/glass/src/glass-css.js:1150 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block-banner` | packages/glass/src/glass-css.js:1151 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-inline-code` | packages/glass/src/glass-css.js:1152 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-tag` | packages/glass/src/glass-css.js:1153 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-unselected` | packages/glass/src/glass-css.js:1154 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-selected` | packages/glass/src/glass-css.js:1155 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-citation` | packages/glass/src/glass-css.js:1156 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-placeholder` | packages/glass/src/glass-css.js:1157 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |

## 全量令牌表

| 令牌 | 条数 | 门控 | 行号 | 消费者注记 |
|---|---|---|---|---|
| `--dsw-alias-bg-base` | 3 | 玻璃(1) + 壁纸(2) | src/styles/base.js:211, src/styles/base.js:214, src/styles/prismux.js:1042 | 页面基底 —— 壁纸可见性的关键前提（transparent） |
| `--dsw-alias-bg-layer-1` | 21 | 玻璃(20) + 无门控(1) | src/styles/base.js:61, src/styles/panel.js:390, src/styles/panel.js:403, src/styles/prismux.js:1043, packages/glass/src/glass-css.js:147, packages/glass/src/glass-css.js:250, packages/glass/src/glass-css.js:348, packages/glass/src/glass-css.js:1678, packages/glass/src/glass-css.js:1749, packages/glass/src/glass-css.js:1760, packages/glass/src/glass-css.js:1793, packages/glass/src/glass-css.js:1809, packages/glass/src/glass-css.js:1814, packages/glass/src/glass-css.js:1823, packages/glass/src/glass-css.js:1914, packages/glass/src/glass-css.js:1919, packages/glass/src/glass-css.js:1989, packages/glass/src/glass-css.js:1998, packages/glass/src/glass-css.js:2009, packages/glass/src/glass-css.js:2205, packages/glass/src/glass-css.js:2210 | 面板层次 1（宿主对话框/侧栏底）；better-sidebar 亦按它上色 |
| `--dsw-alias-bg-layer-2` | 18 | 玻璃(18) | src/styles/panel.js:393, src/styles/panel.js:406, packages/glass/src/glass-css.js:150, packages/glass/src/glass-css.js:253, packages/glass/src/glass-css.js:349, packages/glass/src/glass-css.js:924, packages/glass/src/glass-css.js:1681, packages/glass/src/glass-css.js:1750, packages/glass/src/glass-css.js:1763, packages/glass/src/glass-css.js:1794, packages/glass/src/glass-css.js:1810, packages/glass/src/glass-css.js:1815, packages/glass/src/glass-css.js:1824, packages/glass/src/glass-css.js:1990, packages/glass/src/glass-css.js:1999, packages/glass/src/glass-css.js:2010, packages/glass/src/glass-css.js:2206, packages/glass/src/glass-css.js:2211 | 面板层次 2 |
| `--dsw-alias-bg-layer-3` | 17 | 玻璃(17) | src/styles/panel.js:396, src/styles/panel.js:409, packages/glass/src/glass-css.js:153, packages/glass/src/glass-css.js:256, packages/glass/src/glass-css.js:350, packages/glass/src/glass-css.js:1684, packages/glass/src/glass-css.js:1751, packages/glass/src/glass-css.js:1766, packages/glass/src/glass-css.js:1795, packages/glass/src/glass-css.js:1811, packages/glass/src/glass-css.js:1816, packages/glass/src/glass-css.js:1825, packages/glass/src/glass-css.js:1991, packages/glass/src/glass-css.js:2000, packages/glass/src/glass-css.js:2011, packages/glass/src/glass-css.js:2207, packages/glass/src/glass-css.js:2212 | 面板层次 3 |
| `--dsw-alias-bg-mask-1` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:249, packages/glass/src/glass-css.js:510, packages/glass/src/glass-css.js:1790 |  |
| `--dsw-alias-bg-module-platform` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:168, packages/glass/src/glass-css.js:266 |  |
| `--dsw-alias-bg-multi-select` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:171, packages/glass/src/glass-css.js:269 |  |
| `--dsw-alias-bg-overlay` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:165, packages/glass/src/glass-css.js:263 | 弹层/浮出层底（全表面玻璃） |
| `--dsw-alias-border-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:229, packages/glass/src/glass-css.js:315 | 边框强调 L1（「边框」滑条） |
| `--dsw-alias-border-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:230, packages/glass/src/glass-css.js:316 | 边框强调 L2 |
| `--dsw-alias-border-l2-darkmode-thin` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:231, packages/glass/src/glass-css.js:317 | 深色细边框 |
| `--dsw-alias-border-l3` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:233, packages/glass/src/glass-css.js:319, packages/glass/src/glass-css.js:1220 |  |
| `--dsw-alias-border-l4` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:234, packages/glass/src/glass-css.js:320 |  |
| `--dsw-alias-brand-primary` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1228, packages/glass/src/glass-css.js:1419, packages/glass/src/glass-css.js:1697 |  |
| `--dsw-alias-brand-text` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1229, packages/glass/src/glass-css.js:1420, packages/glass/src/glass-css.js:1698 |  |
| `--dsw-alias-button-elevated-fill` | 5 | 玻璃(5) | packages/glass/src/glass-css.js:156, packages/glass/src/glass-css.js:259, packages/glass/src/glass-css.js:1752, packages/glass/src/glass-css.js:1826, packages/glass/src/glass-css.js:2012 | 抬高按钮实色（侧栏「新建会话」等） |
| `--dsw-alias-button-floating-fill` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:174, packages/glass/src/glass-css.js:272, packages/glass/src/glass-css.js:926 |  |
| `--dsw-alias-button-floating-hover` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:927 |  |
| `--dsw-alias-button-ghost-active-fill` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:177, packages/glass/src/glass-css.js:275 |  |
| `--dsw-alias-button-info-fill` | 1 | UI 配色(1) | src/styles/base.js:477 |  |
| `--dsw-alias-button-info-hover` | 1 | UI 配色(1) | src/styles/base.js:478 |  |
| `--dsw-alias-button-primary-dimmed` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1701 |  |
| `--dsw-alias-button-primary-fill` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1699 |  |
| `--dsw-alias-button-primary-hover` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1700 |  |
| `--dsw-alias-button-tool-bar-fill` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:180, packages/glass/src/glass-css.js:278 |  |
| `--dsw-alias-interactive-bg-active` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:183, packages/glass/src/glass-css.js:281 |  |
| `--dsw-alias-interactive-bg-hover` | 6 | 玻璃(6) | packages/glass/src/glass-css.js:925, packages/glass/src/glass-css.js:1225, packages/glass/src/glass-css.js:1263, packages/glass/src/glass-css.js:1416, packages/glass/src/glass-css.js:1454, packages/glass/src/glass-css.js:1690 |  |
| `--dsw-alias-interactive-bg-hover-accent` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1226, packages/glass/src/glass-css.js:1417, packages/glass/src/glass-css.js:1691 |  |
| `--dsw-alias-interactive-bg-hover-solid` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:186, packages/glass/src/glass-css.js:284 |  |
| `--dsw-alias-label-caption` | 2 | 玻璃(2) | src/styles/base.js:379, src/styles/base.js:400 |  |
| `--dsw-alias-label-deep-diving` | 2 | UI 配色(2) | src/styles/base.js:446, src/styles/base.js:464 |  |
| `--dsw-alias-label-deep-diving-shimmer` | 2 | UI 配色(2) | src/styles/base.js:448, src/styles/base.js:465 |  |
| `--dsw-alias-label-dimmed` | 2 | 玻璃(2) | src/styles/base.js:380, src/styles/base.js:401 |  |
| `--dsw-alias-label-primary` | 2 | 玻璃(2) | src/styles/base.js:375, src/styles/base.js:396 | 正文灰阶（壁纸激活时压暗提对比） |
| `--dsw-alias-label-primary-dimmed` | 2 | 玻璃(2) | src/styles/base.js:376, src/styles/base.js:397 |  |
| `--dsw-alias-label-primary-foreground` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1708 |  |
| `--dsw-alias-label-secondary` | 2 | 玻璃(2) | src/styles/base.js:377, src/styles/base.js:398 | 次要文字灰阶 |
| `--dsw-alias-label-tertiary` | 2 | 玻璃(2) | src/styles/base.js:378, src/styles/base.js:399 |  |
| `--dsw-alias-link` | 3 | UI 配色(3) | src/styles/base.js:445, src/styles/base.js:463, src/styles/base.js:483 |  |
| `--dsw-alias-markdown-citation` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:189, packages/glass/src/glass-css.js:287, packages/glass/src/glass-css.js:1142, packages/glass/src/glass-css.js:1156 |  |
| `--dsw-alias-markdown-code-block` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:207, packages/glass/src/glass-css.js:297, packages/glass/src/glass-css.js:963, packages/glass/src/glass-css.js:1136, packages/glass/src/glass-css.js:1150, packages/glass/src/glass-css.js:1829 | markdown 代码块底 |
| `--dsw-alias-markdown-code-block-banner` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:210, packages/glass/src/glass-css.js:300, packages/glass/src/glass-css.js:964, packages/glass/src/glass-css.js:1137, packages/glass/src/glass-css.js:1151, packages/glass/src/glass-css.js:1830 | markdown 代码条幅底 |
| `--dsw-alias-markdown-code-segment-selected` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:224, packages/glass/src/glass-css.js:312, packages/glass/src/glass-css.js:1141, packages/glass/src/glass-css.js:1155, packages/glass/src/glass-css.js:1834 | 代码卡分段（选中） |
| `--dsw-alias-markdown-code-segment-unselected` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:219, packages/glass/src/glass-css.js:309, packages/glass/src/glass-css.js:1140, packages/glass/src/glass-css.js:1154, packages/glass/src/glass-css.js:1833 | 代码卡分段（未选中） |
| `--dsw-alias-markdown-inline-code` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:213, packages/glass/src/glass-css.js:303, packages/glass/src/glass-css.js:813, packages/glass/src/glass-css.js:1138, packages/glass/src/glass-css.js:1152, packages/glass/src/glass-css.js:1831 | 行内代码底 |
| `--dsw-alias-markdown-placeholder` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:192, packages/glass/src/glass-css.js:290, packages/glass/src/glass-css.js:1143, packages/glass/src/glass-css.js:1157 |  |
| `--dsw-alias-markdown-tag` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:216, packages/glass/src/glass-css.js:306, packages/glass/src/glass-css.js:1139, packages/glass/src/glass-css.js:1153, packages/glass/src/glass-css.js:1832 | markdown 标签底 |
| `--dsw-alias-scrollbar-bg-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:524, packages/glass/src/glass-css.js:542 |  |
| `--dsw-alias-scrollbar-bg-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:525, packages/glass/src/glass-css.js:543 |  |
| `--dsw-alias-scrollbar-hover-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:526, packages/glass/src/glass-css.js:544 |  |
| `--dsw-alias-scrollbar-hover-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:527, packages/glass/src/glass-css.js:545 |  |
| `--dsw-alias-state-business-primary` | 5 | 玻璃(3) + UI 配色(2) | src/styles/base.js:449, src/styles/base.js:466, packages/glass/src/glass-css.js:1227, packages/glass/src/glass-css.js:1418, packages/glass/src/glass-css.js:1702 |  |
| `--dsw-alias-turn-trigger-bg` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:695, packages/glass/src/glass-css.js:705, packages/glass/src/glass-css.js:2023 |  |
| `--dsw-alias-turn-trigger-bg-hover` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:698, packages/glass/src/glass-css.js:708, packages/glass/src/glass-css.js:2024 |  |
| `--dsw-mask-blur` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:511, packages/glass/src/glass-css.js:534 |  |
| `--dsw-specific-bubble` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:479, packages/glass/src/glass-css.js:489, packages/glass/src/glass-css.js:1135, packages/glass/src/glass-css.js:1149 |  |
| `--dsw-specific-input-major` | 4 | 玻璃(4) | packages/glass/src/glass-css.js:476, packages/glass/src/glass-css.js:486, packages/glass/src/glass-css.js:1168, packages/glass/src/glass-css.js:1171 |  |
| `--dsw-specific-selector` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:2013 |  |
| `--dsw-specific-sidebar-fill` | 7 | 玻璃(5) + 壁纸(2) | src/styles/base.js:217, src/styles/base.js:220, src/styles/shell.js:40, src/styles/prismux.js:497, src/styles/prismux.js:502, src/styles/prismux.js:1044, packages/glass/src/glass-css.js:444 | 侧栏填充（宿主 Mica/深色主题各有一份） |
| `--dsw-specific-sidebar-nav-item-active` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:1688, packages/glass/src/glass-css.js:1769 |  |
| `--dsw-specific-sidebar-nav-item-hover` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:1689, packages/glass/src/glass-css.js:1770 |  |
