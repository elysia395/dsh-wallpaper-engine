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

共 **224** 条声明 / **62** 个不同令牌。门控归属：
玻璃 **190** 条 · UI 配色 **11** 条 · 壁纸 **4** 条 · 无门控 **19** 条。

## 无门控声明（白名单 —— M1 的全部暴露面）

除下列封闭白名单外，**任何新的无门控 `--dsw-*` 声明都会让 `verify-token-contract` 变红**
（白名单 = `body[data-we-thinking-native]` 思考块自带开关 + 插件自有 bare roots 封闭集
`{.we-layer, .we-picker, .we-picker__modal, .we-qp}` —— 整条选择器链必须是纯逗号列表、
每段 trim 后精确命中集合成员，不认 `.we-*` 前缀/子串，拒未知根/混组；
按宿主规范消费 token 的第三方插件无法区分「玻璃开/关」，只能拿到配方本身 —— 见 `docs/HOW-IT-WORKS.md` §共存）。

| 令牌 | 行 | 选择器链 | 归属 |
|---|---|---|---|
| `--dsw-alias-bg-layer-1` | src/styles/base.js:61 | `.we-layer` | .we-layer（插件自有元素，卸载即消失） |
| `--dsw-specific-bubble` | packages/glass/src/glass-css.js:1118 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block` | packages/glass/src/glass-css.js:1119 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block-banner` | packages/glass/src/glass-css.js:1120 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-inline-code` | packages/glass/src/glass-css.js:1121 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-tag` | packages/glass/src/glass-css.js:1122 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-unselected` | packages/glass/src/glass-css.js:1123 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-selected` | packages/glass/src/glass-css.js:1124 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-citation` | packages/glass/src/glass-css.js:1125 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-placeholder` | packages/glass/src/glass-css.js:1126 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-specific-bubble` | packages/glass/src/glass-css.js:1132 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block` | packages/glass/src/glass-css.js:1133 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block-banner` | packages/glass/src/glass-css.js:1134 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-inline-code` | packages/glass/src/glass-css.js:1135 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-tag` | packages/glass/src/glass-css.js:1136 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-unselected` | packages/glass/src/glass-css.js:1137 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-selected` | packages/glass/src/glass-css.js:1138 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-citation` | packages/glass/src/glass-css.js:1139 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-placeholder` | packages/glass/src/glass-css.js:1140 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |

## 全量令牌表

| 令牌 | 条数 | 门控 | 行号 | 消费者注记 |
|---|---|---|---|---|
| `--dsw-alias-bg-base` | 3 | 玻璃(1) + 壁纸(2) | src/styles/base.js:211, src/styles/base.js:214, src/styles/prismux.js:1149 | 页面基底 —— 壁纸可见性的关键前提（transparent） |
| `--dsw-alias-bg-layer-1` | 21 | 玻璃(20) + 无门控(1) | src/styles/base.js:61, src/styles/panel.js:394, src/styles/panel.js:407, src/styles/prismux.js:1150, packages/glass/src/glass-css.js:117, packages/glass/src/glass-css.js:213, packages/glass/src/glass-css.js:311, packages/glass/src/glass-css.js:1695, packages/glass/src/glass-css.js:1764, packages/glass/src/glass-css.js:1774, packages/glass/src/glass-css.js:1821, packages/glass/src/glass-css.js:1836, packages/glass/src/glass-css.js:1841, packages/glass/src/glass-css.js:1850, packages/glass/src/glass-css.js:1941, packages/glass/src/glass-css.js:1946, packages/glass/src/glass-css.js:2016, packages/glass/src/glass-css.js:2025, packages/glass/src/glass-css.js:2036, packages/glass/src/glass-css.js:2231, packages/glass/src/glass-css.js:2236 | 面板层次 1（宿主对话框/侧栏底）；better-sidebar 亦按它上色 |
| `--dsw-alias-bg-layer-2` | 18 | 玻璃(18) | src/styles/panel.js:397, src/styles/panel.js:410, packages/glass/src/glass-css.js:120, packages/glass/src/glass-css.js:216, packages/glass/src/glass-css.js:312, packages/glass/src/glass-css.js:912, packages/glass/src/glass-css.js:1698, packages/glass/src/glass-css.js:1765, packages/glass/src/glass-css.js:1777, packages/glass/src/glass-css.js:1822, packages/glass/src/glass-css.js:1837, packages/glass/src/glass-css.js:1842, packages/glass/src/glass-css.js:1851, packages/glass/src/glass-css.js:2017, packages/glass/src/glass-css.js:2026, packages/glass/src/glass-css.js:2037, packages/glass/src/glass-css.js:2232, packages/glass/src/glass-css.js:2237 | 面板层次 2 |
| `--dsw-alias-bg-layer-3` | 17 | 玻璃(17) | src/styles/panel.js:400, src/styles/panel.js:413, packages/glass/src/glass-css.js:123, packages/glass/src/glass-css.js:219, packages/glass/src/glass-css.js:313, packages/glass/src/glass-css.js:1701, packages/glass/src/glass-css.js:1766, packages/glass/src/glass-css.js:1780, packages/glass/src/glass-css.js:1823, packages/glass/src/glass-css.js:1838, packages/glass/src/glass-css.js:1843, packages/glass/src/glass-css.js:1852, packages/glass/src/glass-css.js:2018, packages/glass/src/glass-css.js:2027, packages/glass/src/glass-css.js:2038, packages/glass/src/glass-css.js:2233, packages/glass/src/glass-css.js:2238 | 面板层次 3 |
| `--dsw-alias-bg-mask-1` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:212, packages/glass/src/glass-css.js:459, packages/glass/src/glass-css.js:1818 |  |
| `--dsw-alias-bg-module-platform` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:137, packages/glass/src/glass-css.js:229 |  |
| `--dsw-alias-bg-multi-select` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:140, packages/glass/src/glass-css.js:232 |  |
| `--dsw-alias-bg-overlay` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:134, packages/glass/src/glass-css.js:226 | 弹层/浮出层底（全表面玻璃） |
| `--dsw-alias-border-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:196, packages/glass/src/glass-css.js:278 | 边框强调 L1（「边框」滑条） |
| `--dsw-alias-border-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:197, packages/glass/src/glass-css.js:279 | 边框强调 L2 |
| `--dsw-alias-border-l2-darkmode-thin` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:198, packages/glass/src/glass-css.js:280 | 深色细边框 |
| `--dsw-alias-border-l3` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:200, packages/glass/src/glass-css.js:282, packages/glass/src/glass-css.js:1204 |  |
| `--dsw-alias-border-l4` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:201, packages/glass/src/glass-css.js:283 |  |
| `--dsw-alias-brand-primary` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1212, packages/glass/src/glass-css.js:1443, packages/glass/src/glass-css.js:1714 |  |
| `--dsw-alias-brand-text` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1213, packages/glass/src/glass-css.js:1444, packages/glass/src/glass-css.js:1715 |  |
| `--dsw-alias-button-elevated-fill` | 5 | 玻璃(5) | packages/glass/src/glass-css.js:126, packages/glass/src/glass-css.js:222, packages/glass/src/glass-css.js:1767, packages/glass/src/glass-css.js:1853, packages/glass/src/glass-css.js:2039 | 抬高按钮实色（侧栏「新建会话」等） |
| `--dsw-alias-button-floating-fill` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:143, packages/glass/src/glass-css.js:235, packages/glass/src/glass-css.js:914 |  |
| `--dsw-alias-button-floating-hover` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:915 |  |
| `--dsw-alias-button-ghost-active-fill` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:146, packages/glass/src/glass-css.js:238 |  |
| `--dsw-alias-button-info-fill` | 1 | UI 配色(1) | src/styles/base.js:474 |  |
| `--dsw-alias-button-info-hover` | 1 | UI 配色(1) | src/styles/base.js:475 |  |
| `--dsw-alias-button-primary-dimmed` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1718 |  |
| `--dsw-alias-button-primary-fill` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1716 |  |
| `--dsw-alias-button-primary-hover` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1717 |  |
| `--dsw-alias-button-tool-bar-fill` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:149, packages/glass/src/glass-css.js:241 |  |
| `--dsw-alias-interactive-bg-active` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:152, packages/glass/src/glass-css.js:244 |  |
| `--dsw-alias-interactive-bg-hover` | 6 | 玻璃(6) | packages/glass/src/glass-css.js:913, packages/glass/src/glass-css.js:1209, packages/glass/src/glass-css.js:1271, packages/glass/src/glass-css.js:1440, packages/glass/src/glass-css.js:1478, packages/glass/src/glass-css.js:1707 |  |
| `--dsw-alias-interactive-bg-hover-accent` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1210, packages/glass/src/glass-css.js:1441, packages/glass/src/glass-css.js:1708 |  |
| `--dsw-alias-interactive-bg-hover-solid` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:155, packages/glass/src/glass-css.js:247 |  |
| `--dsw-alias-label-caption` | 2 | 玻璃(2) | src/styles/base.js:378, src/styles/base.js:399 |  |
| `--dsw-alias-label-deep-diving` | 2 | UI 配色(2) | src/styles/base.js:443, src/styles/base.js:461 |  |
| `--dsw-alias-label-deep-diving-shimmer` | 2 | UI 配色(2) | src/styles/base.js:445, src/styles/base.js:462 |  |
| `--dsw-alias-label-dimmed` | 2 | 玻璃(2) | src/styles/base.js:379, src/styles/base.js:400 |  |
| `--dsw-alias-label-primary` | 2 | 玻璃(2) | src/styles/base.js:374, src/styles/base.js:395 | 正文灰阶（壁纸激活时压暗提对比） |
| `--dsw-alias-label-primary-dimmed` | 2 | 玻璃(2) | src/styles/base.js:375, src/styles/base.js:396 |  |
| `--dsw-alias-label-primary-foreground` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1725 |  |
| `--dsw-alias-label-secondary` | 2 | 玻璃(2) | src/styles/base.js:376, src/styles/base.js:397 | 次要文字灰阶 |
| `--dsw-alias-label-tertiary` | 2 | 玻璃(2) | src/styles/base.js:377, src/styles/base.js:398 |  |
| `--dsw-alias-link` | 3 | UI 配色(3) | src/styles/base.js:442, src/styles/base.js:460, src/styles/base.js:480 |  |
| `--dsw-alias-markdown-citation` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:158, packages/glass/src/glass-css.js:250, packages/glass/src/glass-css.js:1125, packages/glass/src/glass-css.js:1139 |  |
| `--dsw-alias-markdown-code-block` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:175, packages/glass/src/glass-css.js:260, packages/glass/src/glass-css.js:949, packages/glass/src/glass-css.js:1119, packages/glass/src/glass-css.js:1133, packages/glass/src/glass-css.js:1856 | markdown 代码块底 |
| `--dsw-alias-markdown-code-block-banner` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:178, packages/glass/src/glass-css.js:263, packages/glass/src/glass-css.js:950, packages/glass/src/glass-css.js:1120, packages/glass/src/glass-css.js:1134, packages/glass/src/glass-css.js:1857 | markdown 代码条幅底 |
| `--dsw-alias-markdown-code-segment-selected` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:192, packages/glass/src/glass-css.js:275, packages/glass/src/glass-css.js:1124, packages/glass/src/glass-css.js:1138, packages/glass/src/glass-css.js:1861 | 代码卡分段（选中） |
| `--dsw-alias-markdown-code-segment-unselected` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:187, packages/glass/src/glass-css.js:272, packages/glass/src/glass-css.js:1123, packages/glass/src/glass-css.js:1137, packages/glass/src/glass-css.js:1860 | 代码卡分段（未选中） |
| `--dsw-alias-markdown-inline-code` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:181, packages/glass/src/glass-css.js:266, packages/glass/src/glass-css.js:804, packages/glass/src/glass-css.js:1121, packages/glass/src/glass-css.js:1135, packages/glass/src/glass-css.js:1858 | 行内代码底 |
| `--dsw-alias-markdown-placeholder` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:161, packages/glass/src/glass-css.js:253, packages/glass/src/glass-css.js:1126, packages/glass/src/glass-css.js:1140 |  |
| `--dsw-alias-markdown-tag` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:184, packages/glass/src/glass-css.js:269, packages/glass/src/glass-css.js:1122, packages/glass/src/glass-css.js:1136, packages/glass/src/glass-css.js:1859 | markdown 标签底 |
| `--dsw-alias-scrollbar-bg-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:472, packages/glass/src/glass-css.js:511 |  |
| `--dsw-alias-scrollbar-bg-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:473, packages/glass/src/glass-css.js:512 |  |
| `--dsw-alias-scrollbar-hover-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:474, packages/glass/src/glass-css.js:513 |  |
| `--dsw-alias-scrollbar-hover-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:475, packages/glass/src/glass-css.js:514 |  |
| `--dsw-alias-state-business-primary` | 5 | 玻璃(3) + UI 配色(2) | src/styles/base.js:446, src/styles/base.js:463, packages/glass/src/glass-css.js:1211, packages/glass/src/glass-css.js:1442, packages/glass/src/glass-css.js:1719 |  |
| `--dsw-alias-turn-trigger-bg` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:656, packages/glass/src/glass-css.js:666, packages/glass/src/glass-css.js:2053 |  |
| `--dsw-alias-turn-trigger-bg-hover` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:659, packages/glass/src/glass-css.js:669, packages/glass/src/glass-css.js:2054 |  |
| `--dsw-mask-blur` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:460, packages/glass/src/glass-css.js:488, packages/glass/src/glass-css.js:503 |  |
| `--dsw-specific-bubble` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:431, packages/glass/src/glass-css.js:440, packages/glass/src/glass-css.js:1118, packages/glass/src/glass-css.js:1132 |  |
| `--dsw-specific-input-major` | 4 | 玻璃(4) | packages/glass/src/glass-css.js:428, packages/glass/src/glass-css.js:437, packages/glass/src/glass-css.js:1152, packages/glass/src/glass-css.js:1155 |  |
| `--dsw-specific-menu` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:740, packages/glass/src/glass-css.js:745, packages/glass/src/glass-css.js:2043 |  |
| `--dsw-specific-selector` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:754, packages/glass/src/glass-css.js:761, packages/glass/src/glass-css.js:2040 |  |
| `--dsw-specific-sidebar-fill` | 7 | 玻璃(5) + 壁纸(2) | src/styles/base.js:217, src/styles/base.js:220, src/styles/shell.js:40, src/styles/prismux.js:546, src/styles/prismux.js:551, src/styles/prismux.js:1151, packages/glass/src/glass-css.js:407 | 侧栏填充（宿主 Mica/深色主题各有一份） |
| `--dsw-specific-sidebar-nav-item-active` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:1705, packages/glass/src/glass-css.js:1783 |  |
| `--dsw-specific-sidebar-nav-item-hover` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:1706, packages/glass/src/glass-css.js:1784 |  |
