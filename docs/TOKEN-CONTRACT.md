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

共 **223** 条声明 / **62** 个不同令牌。门控归属：
玻璃 **189** 条 · UI 配色 **11** 条 · 壁纸 **4** 条 · 无门控 **19** 条。

## 无门控声明（白名单 —— M1 的全部暴露面）

除下列封闭白名单外，**任何新的无门控 `--dsw-*` 声明都会让 `verify-token-contract` 变红**
（白名单 = `body[data-we-thinking-native]` 思考块自带开关 + 插件自有 bare roots 封闭集
`{.we-layer, .we-picker, .we-picker__modal, .we-qp}` —— 整条选择器链必须是纯逗号列表、
每段 trim 后精确命中集合成员，不认 `.we-*` 前缀/子串，拒未知根/混组；
按宿主规范消费 token 的第三方插件无法区分「玻璃开/关」，只能拿到配方本身 —— 见 `docs/HOW-IT-WORKS.md` §共存）。

| 令牌 | 行 | 选择器链 | 归属 |
|---|---|---|---|
| `--dsw-alias-bg-layer-1` | src/styles/base.js:61 | `.we-layer` | .we-layer（插件自有元素，卸载即消失） |
| `--dsw-specific-bubble` | packages/glass/src/glass-css.js:1151 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block` | packages/glass/src/glass-css.js:1152 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block-banner` | packages/glass/src/glass-css.js:1153 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-inline-code` | packages/glass/src/glass-css.js:1154 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-tag` | packages/glass/src/glass-css.js:1155 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-unselected` | packages/glass/src/glass-css.js:1156 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-selected` | packages/glass/src/glass-css.js:1157 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-citation` | packages/glass/src/glass-css.js:1158 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-placeholder` | packages/glass/src/glass-css.js:1159 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-specific-bubble` | packages/glass/src/glass-css.js:1165 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block` | packages/glass/src/glass-css.js:1166 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block-banner` | packages/glass/src/glass-css.js:1167 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-inline-code` | packages/glass/src/glass-css.js:1168 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-tag` | packages/glass/src/glass-css.js:1169 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-unselected` | packages/glass/src/glass-css.js:1170 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-selected` | packages/glass/src/glass-css.js:1171 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-citation` | packages/glass/src/glass-css.js:1172 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-placeholder` | packages/glass/src/glass-css.js:1173 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |

## 全量令牌表

| 令牌 | 条数 | 门控 | 行号 | 消费者注记 |
|---|---|---|---|---|
| `--dsw-alias-bg-base` | 3 | 玻璃(1) + 壁纸(2) | src/styles/base.js:211, src/styles/base.js:214, src/styles/prismux.js:1149 | 页面基底 —— 壁纸可见性的关键前提（transparent） |
| `--dsw-alias-bg-layer-1` | 21 | 玻璃(20) + 无门控(1) | src/styles/base.js:61, src/styles/panel.js:400, src/styles/panel.js:413, src/styles/prismux.js:1150, packages/glass/src/glass-css.js:117, packages/glass/src/glass-css.js:213, packages/glass/src/glass-css.js:311, packages/glass/src/glass-css.js:1728, packages/glass/src/glass-css.js:1797, packages/glass/src/glass-css.js:1807, packages/glass/src/glass-css.js:1850, packages/glass/src/glass-css.js:1865, packages/glass/src/glass-css.js:1870, packages/glass/src/glass-css.js:1879, packages/glass/src/glass-css.js:1970, packages/glass/src/glass-css.js:1975, packages/glass/src/glass-css.js:2045, packages/glass/src/glass-css.js:2054, packages/glass/src/glass-css.js:2065, packages/glass/src/glass-css.js:2262, packages/glass/src/glass-css.js:2267 | 面板层次 1（宿主对话框/侧栏底）；better-sidebar 亦按它上色 |
| `--dsw-alias-bg-layer-2` | 18 | 玻璃(18) | src/styles/panel.js:403, src/styles/panel.js:416, packages/glass/src/glass-css.js:120, packages/glass/src/glass-css.js:216, packages/glass/src/glass-css.js:312, packages/glass/src/glass-css.js:944, packages/glass/src/glass-css.js:1731, packages/glass/src/glass-css.js:1798, packages/glass/src/glass-css.js:1810, packages/glass/src/glass-css.js:1851, packages/glass/src/glass-css.js:1866, packages/glass/src/glass-css.js:1871, packages/glass/src/glass-css.js:1880, packages/glass/src/glass-css.js:2046, packages/glass/src/glass-css.js:2055, packages/glass/src/glass-css.js:2066, packages/glass/src/glass-css.js:2263, packages/glass/src/glass-css.js:2268 | 面板层次 2 |
| `--dsw-alias-bg-layer-3` | 17 | 玻璃(17) | src/styles/panel.js:406, src/styles/panel.js:419, packages/glass/src/glass-css.js:123, packages/glass/src/glass-css.js:219, packages/glass/src/glass-css.js:313, packages/glass/src/glass-css.js:1734, packages/glass/src/glass-css.js:1799, packages/glass/src/glass-css.js:1813, packages/glass/src/glass-css.js:1852, packages/glass/src/glass-css.js:1867, packages/glass/src/glass-css.js:1872, packages/glass/src/glass-css.js:1881, packages/glass/src/glass-css.js:2047, packages/glass/src/glass-css.js:2056, packages/glass/src/glass-css.js:2067, packages/glass/src/glass-css.js:2264, packages/glass/src/glass-css.js:2269 | 面板层次 3 |
| `--dsw-alias-bg-mask-1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:212, packages/glass/src/glass-css.js:459 |  |
| `--dsw-alias-bg-module-platform` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:137, packages/glass/src/glass-css.js:229 |  |
| `--dsw-alias-bg-multi-select` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:140, packages/glass/src/glass-css.js:232 |  |
| `--dsw-alias-bg-overlay` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:134, packages/glass/src/glass-css.js:226 | 弹层/浮出层底（全表面玻璃） |
| `--dsw-alias-border-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:196, packages/glass/src/glass-css.js:278 | 边框强调 L1（「边框」滑条） |
| `--dsw-alias-border-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:197, packages/glass/src/glass-css.js:279 | 边框强调 L2 |
| `--dsw-alias-border-l2-darkmode-thin` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:198, packages/glass/src/glass-css.js:280 | 深色细边框 |
| `--dsw-alias-border-l3` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:200, packages/glass/src/glass-css.js:282, packages/glass/src/glass-css.js:1237 |  |
| `--dsw-alias-border-l4` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:201, packages/glass/src/glass-css.js:283 |  |
| `--dsw-alias-brand-primary` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1245, packages/glass/src/glass-css.js:1476, packages/glass/src/glass-css.js:1747 |  |
| `--dsw-alias-brand-text` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1246, packages/glass/src/glass-css.js:1477, packages/glass/src/glass-css.js:1748 |  |
| `--dsw-alias-button-elevated-fill` | 5 | 玻璃(5) | packages/glass/src/glass-css.js:126, packages/glass/src/glass-css.js:222, packages/glass/src/glass-css.js:1800, packages/glass/src/glass-css.js:1882, packages/glass/src/glass-css.js:2068 | 抬高按钮实色（侧栏「新建会话」等） |
| `--dsw-alias-button-floating-fill` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:143, packages/glass/src/glass-css.js:235, packages/glass/src/glass-css.js:946 |  |
| `--dsw-alias-button-floating-hover` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:947 |  |
| `--dsw-alias-button-ghost-active-fill` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:146, packages/glass/src/glass-css.js:238 |  |
| `--dsw-alias-button-info-fill` | 1 | UI 配色(1) | src/styles/base.js:474 |  |
| `--dsw-alias-button-info-hover` | 1 | UI 配色(1) | src/styles/base.js:475 |  |
| `--dsw-alias-button-primary-dimmed` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1751 |  |
| `--dsw-alias-button-primary-fill` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1749 |  |
| `--dsw-alias-button-primary-hover` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1750 |  |
| `--dsw-alias-button-tool-bar-fill` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:149, packages/glass/src/glass-css.js:241 |  |
| `--dsw-alias-interactive-bg-active` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:152, packages/glass/src/glass-css.js:244 |  |
| `--dsw-alias-interactive-bg-hover` | 6 | 玻璃(6) | packages/glass/src/glass-css.js:945, packages/glass/src/glass-css.js:1242, packages/glass/src/glass-css.js:1304, packages/glass/src/glass-css.js:1473, packages/glass/src/glass-css.js:1511, packages/glass/src/glass-css.js:1740 |  |
| `--dsw-alias-interactive-bg-hover-accent` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1243, packages/glass/src/glass-css.js:1474, packages/glass/src/glass-css.js:1741 |  |
| `--dsw-alias-interactive-bg-hover-solid` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:155, packages/glass/src/glass-css.js:247 |  |
| `--dsw-alias-label-caption` | 2 | 玻璃(2) | src/styles/base.js:378, src/styles/base.js:399 |  |
| `--dsw-alias-label-deep-diving` | 2 | UI 配色(2) | src/styles/base.js:443, src/styles/base.js:461 |  |
| `--dsw-alias-label-deep-diving-shimmer` | 2 | UI 配色(2) | src/styles/base.js:445, src/styles/base.js:462 |  |
| `--dsw-alias-label-dimmed` | 2 | 玻璃(2) | src/styles/base.js:379, src/styles/base.js:400 |  |
| `--dsw-alias-label-primary` | 2 | 玻璃(2) | src/styles/base.js:374, src/styles/base.js:395 | 正文灰阶（壁纸激活时压暗提对比） |
| `--dsw-alias-label-primary-dimmed` | 2 | 玻璃(2) | src/styles/base.js:375, src/styles/base.js:396 |  |
| `--dsw-alias-label-primary-foreground` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1758 |  |
| `--dsw-alias-label-secondary` | 2 | 玻璃(2) | src/styles/base.js:376, src/styles/base.js:397 | 次要文字灰阶 |
| `--dsw-alias-label-tertiary` | 2 | 玻璃(2) | src/styles/base.js:377, src/styles/base.js:398 |  |
| `--dsw-alias-link` | 3 | UI 配色(3) | src/styles/base.js:442, src/styles/base.js:460, src/styles/base.js:480 |  |
| `--dsw-alias-markdown-citation` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:158, packages/glass/src/glass-css.js:250, packages/glass/src/glass-css.js:1158, packages/glass/src/glass-css.js:1172 |  |
| `--dsw-alias-markdown-code-block` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:175, packages/glass/src/glass-css.js:260, packages/glass/src/glass-css.js:981, packages/glass/src/glass-css.js:1152, packages/glass/src/glass-css.js:1166, packages/glass/src/glass-css.js:1885 | markdown 代码块底 |
| `--dsw-alias-markdown-code-block-banner` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:178, packages/glass/src/glass-css.js:263, packages/glass/src/glass-css.js:982, packages/glass/src/glass-css.js:1153, packages/glass/src/glass-css.js:1167, packages/glass/src/glass-css.js:1886 | markdown 代码条幅底 |
| `--dsw-alias-markdown-code-segment-selected` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:192, packages/glass/src/glass-css.js:275, packages/glass/src/glass-css.js:1157, packages/glass/src/glass-css.js:1171, packages/glass/src/glass-css.js:1890 | 代码卡分段（选中） |
| `--dsw-alias-markdown-code-segment-unselected` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:187, packages/glass/src/glass-css.js:272, packages/glass/src/glass-css.js:1156, packages/glass/src/glass-css.js:1170, packages/glass/src/glass-css.js:1889 | 代码卡分段（未选中） |
| `--dsw-alias-markdown-inline-code` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:181, packages/glass/src/glass-css.js:266, packages/glass/src/glass-css.js:836, packages/glass/src/glass-css.js:1154, packages/glass/src/glass-css.js:1168, packages/glass/src/glass-css.js:1887 | 行内代码底 |
| `--dsw-alias-markdown-placeholder` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:161, packages/glass/src/glass-css.js:253, packages/glass/src/glass-css.js:1159, packages/glass/src/glass-css.js:1173 |  |
| `--dsw-alias-markdown-tag` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:184, packages/glass/src/glass-css.js:269, packages/glass/src/glass-css.js:1155, packages/glass/src/glass-css.js:1169, packages/glass/src/glass-css.js:1888 | markdown 标签底 |
| `--dsw-alias-scrollbar-bg-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:472, packages/glass/src/glass-css.js:511 |  |
| `--dsw-alias-scrollbar-bg-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:473, packages/glass/src/glass-css.js:512 |  |
| `--dsw-alias-scrollbar-hover-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:474, packages/glass/src/glass-css.js:513 |  |
| `--dsw-alias-scrollbar-hover-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:475, packages/glass/src/glass-css.js:514 |  |
| `--dsw-alias-state-business-primary` | 5 | 玻璃(3) + UI 配色(2) | src/styles/base.js:446, src/styles/base.js:463, packages/glass/src/glass-css.js:1244, packages/glass/src/glass-css.js:1475, packages/glass/src/glass-css.js:1752 |  |
| `--dsw-alias-turn-trigger-bg` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:677, packages/glass/src/glass-css.js:687, packages/glass/src/glass-css.js:2082 |  |
| `--dsw-alias-turn-trigger-bg-hover` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:680, packages/glass/src/glass-css.js:690, packages/glass/src/glass-css.js:2083 |  |
| `--dsw-mask-blur` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:460, packages/glass/src/glass-css.js:488, packages/glass/src/glass-css.js:503 |  |
| `--dsw-specific-bubble` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:431, packages/glass/src/glass-css.js:440, packages/glass/src/glass-css.js:1151, packages/glass/src/glass-css.js:1165 |  |
| `--dsw-specific-input-major` | 4 | 玻璃(4) | packages/glass/src/glass-css.js:428, packages/glass/src/glass-css.js:437, packages/glass/src/glass-css.js:1185, packages/glass/src/glass-css.js:1188 |  |
| `--dsw-specific-menu` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:761, packages/glass/src/glass-css.js:766, packages/glass/src/glass-css.js:2072 |  |
| `--dsw-specific-selector` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:775, packages/glass/src/glass-css.js:782, packages/glass/src/glass-css.js:2069 |  |
| `--dsw-specific-sidebar-fill` | 7 | 玻璃(5) + 壁纸(2) | src/styles/base.js:217, src/styles/base.js:220, src/styles/shell.js:40, src/styles/prismux.js:546, src/styles/prismux.js:551, src/styles/prismux.js:1151, packages/glass/src/glass-css.js:407 | 侧栏填充（宿主 Mica/深色主题各有一份） |
| `--dsw-specific-sidebar-nav-item-active` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:1738, packages/glass/src/glass-css.js:1816 |  |
| `--dsw-specific-sidebar-nav-item-hover` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:1739, packages/glass/src/glass-css.js:1817 |  |
