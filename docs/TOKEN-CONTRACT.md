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
| `--dsw-specific-bubble` | packages/glass/src/glass-css.js:1090 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block` | packages/glass/src/glass-css.js:1091 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block-banner` | packages/glass/src/glass-css.js:1092 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-inline-code` | packages/glass/src/glass-css.js:1093 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-tag` | packages/glass/src/glass-css.js:1094 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-unselected` | packages/glass/src/glass-css.js:1095 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-selected` | packages/glass/src/glass-css.js:1096 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-citation` | packages/glass/src/glass-css.js:1097 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-placeholder` | packages/glass/src/glass-css.js:1098 | `body[data-we-thinking-native] [data-chat-flow], body[data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-specific-bubble` | packages/glass/src/glass-css.js:1104 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block` | packages/glass/src/glass-css.js:1105 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-block-banner` | packages/glass/src/glass-css.js:1106 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-inline-code` | packages/glass/src/glass-css.js:1107 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-tag` | packages/glass/src/glass-css.js:1108 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-unselected` | packages/glass/src/glass-css.js:1109 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-code-segment-selected` | packages/glass/src/glass-css.js:1110 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-citation` | packages/glass/src/glass-css.js:1111 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |
| `--dsw-alias-markdown-placeholder` | packages/glass/src/glass-css.js:1112 | `body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow], body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml]` | thinking-native（思考块自带开关） |

## 全量令牌表

| 令牌 | 条数 | 门控 | 行号 | 消费者注记 |
|---|---|---|---|---|
| `--dsw-alias-bg-base` | 3 | 玻璃(1) + 壁纸(2) | src/styles/base.js:211, src/styles/base.js:214, src/styles/prismux.js:1091 | 页面基底 —— 壁纸可见性的关键前提（transparent） |
| `--dsw-alias-bg-layer-1` | 21 | 玻璃(20) + 无门控(1) | src/styles/base.js:61, src/styles/panel.js:392, src/styles/panel.js:405, src/styles/prismux.js:1092, packages/glass/src/glass-css.js:114, packages/glass/src/glass-css.js:210, packages/glass/src/glass-css.js:308, packages/glass/src/glass-css.js:1610, packages/glass/src/glass-css.js:1679, packages/glass/src/glass-css.js:1689, packages/glass/src/glass-css.js:1723, packages/glass/src/glass-css.js:1738, packages/glass/src/glass-css.js:1743, packages/glass/src/glass-css.js:1752, packages/glass/src/glass-css.js:1843, packages/glass/src/glass-css.js:1848, packages/glass/src/glass-css.js:1918, packages/glass/src/glass-css.js:1927, packages/glass/src/glass-css.js:1938, packages/glass/src/glass-css.js:2131, packages/glass/src/glass-css.js:2136 | 面板层次 1（宿主对话框/侧栏底）；better-sidebar 亦按它上色 |
| `--dsw-alias-bg-layer-2` | 18 | 玻璃(18) | src/styles/panel.js:395, src/styles/panel.js:408, packages/glass/src/glass-css.js:117, packages/glass/src/glass-css.js:213, packages/glass/src/glass-css.js:309, packages/glass/src/glass-css.js:886, packages/glass/src/glass-css.js:1613, packages/glass/src/glass-css.js:1680, packages/glass/src/glass-css.js:1692, packages/glass/src/glass-css.js:1724, packages/glass/src/glass-css.js:1739, packages/glass/src/glass-css.js:1744, packages/glass/src/glass-css.js:1753, packages/glass/src/glass-css.js:1919, packages/glass/src/glass-css.js:1928, packages/glass/src/glass-css.js:1939, packages/glass/src/glass-css.js:2132, packages/glass/src/glass-css.js:2137 | 面板层次 2 |
| `--dsw-alias-bg-layer-3` | 17 | 玻璃(17) | src/styles/panel.js:398, src/styles/panel.js:411, packages/glass/src/glass-css.js:120, packages/glass/src/glass-css.js:216, packages/glass/src/glass-css.js:310, packages/glass/src/glass-css.js:1616, packages/glass/src/glass-css.js:1681, packages/glass/src/glass-css.js:1695, packages/glass/src/glass-css.js:1725, packages/glass/src/glass-css.js:1740, packages/glass/src/glass-css.js:1745, packages/glass/src/glass-css.js:1754, packages/glass/src/glass-css.js:1920, packages/glass/src/glass-css.js:1929, packages/glass/src/glass-css.js:1940, packages/glass/src/glass-css.js:2133, packages/glass/src/glass-css.js:2138 | 面板层次 3 |
| `--dsw-alias-bg-mask-1` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:209, packages/glass/src/glass-css.js:455, packages/glass/src/glass-css.js:1720 |  |
| `--dsw-alias-bg-module-platform` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:134, packages/glass/src/glass-css.js:226 |  |
| `--dsw-alias-bg-multi-select` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:137, packages/glass/src/glass-css.js:229 |  |
| `--dsw-alias-bg-overlay` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:131, packages/glass/src/glass-css.js:223 | 弹层/浮出层底（全表面玻璃） |
| `--dsw-alias-border-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:193, packages/glass/src/glass-css.js:275 | 边框强调 L1（「边框」滑条） |
| `--dsw-alias-border-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:194, packages/glass/src/glass-css.js:276 | 边框强调 L2 |
| `--dsw-alias-border-l2-darkmode-thin` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:195, packages/glass/src/glass-css.js:277 | 深色细边框 |
| `--dsw-alias-border-l3` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:197, packages/glass/src/glass-css.js:279, packages/glass/src/glass-css.js:1175 |  |
| `--dsw-alias-border-l4` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:198, packages/glass/src/glass-css.js:280 |  |
| `--dsw-alias-brand-primary` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1183, packages/glass/src/glass-css.js:1384, packages/glass/src/glass-css.js:1629 |  |
| `--dsw-alias-brand-text` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1184, packages/glass/src/glass-css.js:1385, packages/glass/src/glass-css.js:1630 |  |
| `--dsw-alias-button-elevated-fill` | 5 | 玻璃(5) | packages/glass/src/glass-css.js:123, packages/glass/src/glass-css.js:219, packages/glass/src/glass-css.js:1682, packages/glass/src/glass-css.js:1755, packages/glass/src/glass-css.js:1941 | 抬高按钮实色（侧栏「新建会话」等） |
| `--dsw-alias-button-floating-fill` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:140, packages/glass/src/glass-css.js:232, packages/glass/src/glass-css.js:888 |  |
| `--dsw-alias-button-floating-hover` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:889 |  |
| `--dsw-alias-button-ghost-active-fill` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:143, packages/glass/src/glass-css.js:235 |  |
| `--dsw-alias-button-info-fill` | 1 | UI 配色(1) | src/styles/base.js:474 |  |
| `--dsw-alias-button-info-hover` | 1 | UI 配色(1) | src/styles/base.js:475 |  |
| `--dsw-alias-button-primary-dimmed` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1633 |  |
| `--dsw-alias-button-primary-fill` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1631 |  |
| `--dsw-alias-button-primary-hover` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1632 |  |
| `--dsw-alias-button-tool-bar-fill` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:146, packages/glass/src/glass-css.js:238 |  |
| `--dsw-alias-interactive-bg-active` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:149, packages/glass/src/glass-css.js:241 |  |
| `--dsw-alias-interactive-bg-hover` | 6 | 玻璃(6) | packages/glass/src/glass-css.js:887, packages/glass/src/glass-css.js:1180, packages/glass/src/glass-css.js:1229, packages/glass/src/glass-css.js:1381, packages/glass/src/glass-css.js:1419, packages/glass/src/glass-css.js:1622 |  |
| `--dsw-alias-interactive-bg-hover-accent` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:1181, packages/glass/src/glass-css.js:1382, packages/glass/src/glass-css.js:1623 |  |
| `--dsw-alias-interactive-bg-hover-solid` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:152, packages/glass/src/glass-css.js:244 |  |
| `--dsw-alias-label-caption` | 2 | 玻璃(2) | src/styles/base.js:378, src/styles/base.js:399 |  |
| `--dsw-alias-label-deep-diving` | 2 | UI 配色(2) | src/styles/base.js:443, src/styles/base.js:461 |  |
| `--dsw-alias-label-deep-diving-shimmer` | 2 | UI 配色(2) | src/styles/base.js:445, src/styles/base.js:462 |  |
| `--dsw-alias-label-dimmed` | 2 | 玻璃(2) | src/styles/base.js:379, src/styles/base.js:400 |  |
| `--dsw-alias-label-primary` | 2 | 玻璃(2) | src/styles/base.js:374, src/styles/base.js:395 | 正文灰阶（壁纸激活时压暗提对比） |
| `--dsw-alias-label-primary-dimmed` | 2 | 玻璃(2) | src/styles/base.js:375, src/styles/base.js:396 |  |
| `--dsw-alias-label-primary-foreground` | 1 | 玻璃(1) | packages/glass/src/glass-css.js:1640 |  |
| `--dsw-alias-label-secondary` | 2 | 玻璃(2) | src/styles/base.js:376, src/styles/base.js:397 | 次要文字灰阶 |
| `--dsw-alias-label-tertiary` | 2 | 玻璃(2) | src/styles/base.js:377, src/styles/base.js:398 |  |
| `--dsw-alias-link` | 3 | UI 配色(3) | src/styles/base.js:442, src/styles/base.js:460, src/styles/base.js:480 |  |
| `--dsw-alias-markdown-citation` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:155, packages/glass/src/glass-css.js:247, packages/glass/src/glass-css.js:1097, packages/glass/src/glass-css.js:1111 |  |
| `--dsw-alias-markdown-code-block` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:172, packages/glass/src/glass-css.js:257, packages/glass/src/glass-css.js:923, packages/glass/src/glass-css.js:1091, packages/glass/src/glass-css.js:1105, packages/glass/src/glass-css.js:1758 | markdown 代码块底 |
| `--dsw-alias-markdown-code-block-banner` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:175, packages/glass/src/glass-css.js:260, packages/glass/src/glass-css.js:924, packages/glass/src/glass-css.js:1092, packages/glass/src/glass-css.js:1106, packages/glass/src/glass-css.js:1759 | markdown 代码条幅底 |
| `--dsw-alias-markdown-code-segment-selected` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:189, packages/glass/src/glass-css.js:272, packages/glass/src/glass-css.js:1096, packages/glass/src/glass-css.js:1110, packages/glass/src/glass-css.js:1763 | 代码卡分段（选中） |
| `--dsw-alias-markdown-code-segment-unselected` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:184, packages/glass/src/glass-css.js:269, packages/glass/src/glass-css.js:1095, packages/glass/src/glass-css.js:1109, packages/glass/src/glass-css.js:1762 | 代码卡分段（未选中） |
| `--dsw-alias-markdown-inline-code` | 6 | 玻璃(4) + 无门控(2) | packages/glass/src/glass-css.js:178, packages/glass/src/glass-css.js:263, packages/glass/src/glass-css.js:778, packages/glass/src/glass-css.js:1093, packages/glass/src/glass-css.js:1107, packages/glass/src/glass-css.js:1760 | 行内代码底 |
| `--dsw-alias-markdown-placeholder` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:158, packages/glass/src/glass-css.js:250, packages/glass/src/glass-css.js:1098, packages/glass/src/glass-css.js:1112 |  |
| `--dsw-alias-markdown-tag` | 5 | 玻璃(3) + 无门控(2) | packages/glass/src/glass-css.js:181, packages/glass/src/glass-css.js:266, packages/glass/src/glass-css.js:1094, packages/glass/src/glass-css.js:1108, packages/glass/src/glass-css.js:1761 | markdown 标签底 |
| `--dsw-alias-scrollbar-bg-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:468, packages/glass/src/glass-css.js:486 |  |
| `--dsw-alias-scrollbar-bg-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:469, packages/glass/src/glass-css.js:487 |  |
| `--dsw-alias-scrollbar-hover-l1` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:470, packages/glass/src/glass-css.js:488 |  |
| `--dsw-alias-scrollbar-hover-l2` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:471, packages/glass/src/glass-css.js:489 |  |
| `--dsw-alias-state-business-primary` | 5 | 玻璃(3) + UI 配色(2) | src/styles/base.js:446, src/styles/base.js:463, packages/glass/src/glass-css.js:1182, packages/glass/src/glass-css.js:1383, packages/glass/src/glass-css.js:1634 |  |
| `--dsw-alias-turn-trigger-bg` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:630, packages/glass/src/glass-css.js:640, packages/glass/src/glass-css.js:1955 |  |
| `--dsw-alias-turn-trigger-bg-hover` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:633, packages/glass/src/glass-css.js:643, packages/glass/src/glass-css.js:1956 |  |
| `--dsw-mask-blur` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:456, packages/glass/src/glass-css.js:478 |  |
| `--dsw-specific-bubble` | 4 | 玻璃(2) + 无门控(2) | packages/glass/src/glass-css.js:427, packages/glass/src/glass-css.js:436, packages/glass/src/glass-css.js:1090, packages/glass/src/glass-css.js:1104 |  |
| `--dsw-specific-input-major` | 4 | 玻璃(4) | packages/glass/src/glass-css.js:424, packages/glass/src/glass-css.js:433, packages/glass/src/glass-css.js:1123, packages/glass/src/glass-css.js:1126 |  |
| `--dsw-specific-menu` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:714, packages/glass/src/glass-css.js:719, packages/glass/src/glass-css.js:1945 |  |
| `--dsw-specific-selector` | 3 | 玻璃(3) | packages/glass/src/glass-css.js:728, packages/glass/src/glass-css.js:735, packages/glass/src/glass-css.js:1942 |  |
| `--dsw-specific-sidebar-fill` | 7 | 玻璃(5) + 壁纸(2) | src/styles/base.js:217, src/styles/base.js:220, src/styles/shell.js:40, src/styles/prismux.js:546, src/styles/prismux.js:551, src/styles/prismux.js:1093, packages/glass/src/glass-css.js:403 | 侧栏填充（宿主 Mica/深色主题各有一份） |
| `--dsw-specific-sidebar-nav-item-active` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:1620, packages/glass/src/glass-css.js:1698 |  |
| `--dsw-specific-sidebar-nav-item-hover` | 2 | 玻璃(2) | packages/glass/src/glass-css.js:1621, packages/glass/src/glass-css.js:1699 |  |
