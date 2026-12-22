/**
 * styles-settings.js —— 样式域模块 **SETTINGS**。
 *
 * 内容：设置行与导航 —— 预设方案圆角表格 · 原生下拉弹层 · 视觉分组 divider · 可折叠节头 · 侧栏窄栏兜底 · 页签栏分段式 · 统一设置行 32px。
 *
 * 拼装契约（样式族 7 个域模块共享，组装点见 src/styles.js）：
 *   · 构建期按 INLINE_MODULES 顺序把族内文件**原样内联进同一工厂作用域**，模块之间不 import，靠扁平符号协作
 *     （见 docs/CODE-STRUCTURE.md §3）；
 *   · 本段模板的开引号紧跟本段首行（不另起一行）；段间那一个换行由上一段的收尾换行提供；
 *     本段自身以换行收尾（下一段接着写）；
 *   · 主包样式 = 7 个域模块按 BASE → SHELL → CHROME → SETTINGS → PANEL → QUICK → EXT 相加，
 *     组装点 = src/styles.js；玻璃 CSS 不在这条链上 —— 它住 packages/glass/src/glass-css.js
 *     （CSS_GLASS），由玻璃包自注入；两份样式表是**双工件**（守卫按「主包产物 + 玻璃产物」拼接读取）。
 *
 * ⚠️ 本文件（注释与正文）不得出现裸反引号，也不得复述任何样式表声明语句的字面量：守卫按行首的域模板
 *    声明从**产物**里抽取模板，散文里出现同样的字面量或反引号会把锚点带偏。
 *
 * 契约：需要的外界**无**；对外提供本域的样式表常量。不变量：浏览器安全（无 import / require / Node API）、
 * 不得有顶层可执行语句去读宿主状态（内联位置早于 client.js 正文）、整体是**纯数据**。
 */
const CSS_SETTINGS = `  /* ── 预设方案：两行四列的圆角表格──────────────────────────────
     容器 = 圆角描边"表格"；每格 = 预设名（点击应用，占满）+ 右侧固定删除键。
     空位画成虚框占位 —— 上限 8（2×4）直接看得见。纯布局规则，不碰玻璃令牌。 */
  .we-picker__preset-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 4px;
    margin-top: 4px;
    padding: 6px;
    border: 1px solid var(--we-host-dsw-alias-label-tertiary, rgba(128, 128, 128, 0.28));
    border-radius: 10px;
  }
  .we-picker__preset-cell {
    display: flex;
    align-items: stretch;
    gap: 2px;
    min-width: 0;
  }
  .we-picker__preset-cell--armed {
    outline: 1px solid var(--we-host-dsw-alias-label-tertiary, rgba(128, 128, 128, 0.45));
    outline-offset: 1px;
    border-radius: 6px;
  }
  /* ⚠️ 故意用元素选择器而不是按钮类复合选择器：verify-fontset 的按钮盒完整性
     判据按"第一处按钮类规则"锚定，复合覆盖规则会抢到锚点（它只带布局增量、
     没有盒子全家桶）⇒ 判据当场假红。 */
  .we-picker__preset-cell > button {
    flex: 1;
    min-width: 0;
    justify-content: flex-start;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .we-picker__preset-cell > .we-picker__preset-del {
    flex: 0 0 auto;
  }
  .we-picker__preset-cell--empty {
    align-items: center;
    justify-content: center;
    border: 1px dashed var(--we-host-dsw-alias-label-tertiary, rgba(128, 128, 128, 0.30));
    border-radius: 6px;
    min-height: 26px;
  }
  .we-picker__preset-cell--empty .we-picker__hint {
    font-size: 11px;
  }
  /* 数字框按内容收纳：面板基础样式给 input 的左右内边距在这里制造了明显的空占位。 */
  .we-picker__font-table input[type="number"] {
    padding-left: 3px;
    padding-right: 3px;
  }
  /* 第 2 列起（字号/字重/字体）**按内容收缩**（width:1% + nowrap 是经典写法），
     余量全部归首列。否则 table{width:100%} 会把三列均匀拉宽，控件之间空出一大片。 */
  .we-picker__font-table th:nth-child(n + 2),
  .we-picker__font-table td:nth-child(n + 2) {
    width: 1%;
    white-space: nowrap;
  }
  /* 主开关说明已收进行内一句话 + tooltip（见 we-picker__ctl-hint）。 */

  /* Pagination bar under each paged grid (normal / hidden / group editor).
     Horizontally centered; as a direct child of the flex modal body it sinks
     to the bottom when the grid leaves free space (margin-top: auto). */
  .we-picker__pager {
    display: flex; gap: 10px; align-items: center; justify-content: center;
    margin-top: auto; padding-top: 8px; flex-wrap: wrap;
  }
  .we-picker__playlist-select { flex: 1; min-width: 0; }
  .we-picker__filter-row { flex-wrap: wrap; flex-shrink: 0; }
  .we-picker__filter-row .we-picker__playlist-select { flex: 1 1 130px; }
  /* 内容分级：下拉 + 多档勾选（contentRatingFilter 是数组）。summary 去掉原生三角；勾选行复用「弹层行」
     的两枚令牌（--we-popup-row-bg / -ink，深色档由 effects.js 按主题挑）。 */
  .we-picker__rating-menu, .we-picker__type-menu, .we-picker__folder-menu { position: relative; flex: 0 1 auto; min-width: 0; }
  .we-picker__rating-btn, .we-picker__type-btn, .we-picker__folder-btn {
    list-style: none; cursor: pointer; display: inline-flex; align-items: center;
    justify-content: space-between; gap: 6px;
    height: var(--we-ui-h, 30px); padding: 0 10px; border-radius: 8px;
    box-sizing: border-box; width: 124px; white-space: nowrap; overflow: hidden;
    font-size: 12px;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    background-color: var(--we-popup-row-bg, #ffffff);
    color: var(--we-popup-row-ink, #1f2328);
  }
  .we-picker__rating-btn::-webkit-details-marker,
  .we-picker__type-btn::-webkit-details-marker,
  .we-picker__folder-btn::-webkit-details-marker { display: none; }
  /* 类型下拉比内容分级窄一档（摘要只有两字）。 */
  .we-picker__type-btn { width: 96px; }
  /* 文件夹：摘要显示夹子名，比档名长 ⇒ 宽一档。 */
  .we-picker__folder-btn { width: 150px; }
  /* 摘要文字是 flex 项：必须给 min-width:0 + 省略号，否则长档名会把按钮撑宽
     （候选框限宽 + 文字省略）。 */
  .we-picker__rating-text, .we-picker__folder-text {
    flex: 1 1 auto; min-width: 0; overflow: hidden;
    text-overflow: ellipsis; white-space: nowrap;
  }
  .we-picker__rating-menu[open] > .we-picker__rating-btn,
  .we-picker__type-menu[open] > .we-picker__type-btn,
  .we-picker__folder-menu[open] > .we-picker__folder-btn { border-color: var(--we-accent-src, #4f8cff); }
  .we-picker__rating-caret, .we-picker__folder-caret { font-size: 10px; opacity: 0.7; flex: none; }
  .we-picker__rating-list, .we-picker__folder-list {
    position: absolute; z-index: 6; top: calc(100% + 4px); left: 0;
    min-width: 208px; max-width: min(268px, 70vw);
    padding: 6px; border-radius: 10px; box-sizing: border-box;
    display: flex; flex-direction: column; gap: 2px;
    background-color: var(--we-popup-row-bg, #ffffff);
    color: var(--we-popup-row-ink, #1f2328);
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.28);
  }
  .we-picker__rating-toggle {
    position: relative; display: flex; align-items: center; gap: 6px;
    padding: 5px 8px; border-radius: 6px; box-sizing: border-box;
    cursor: pointer; user-select: none; font-size: 12px; min-width: 0;
  }
  /* 每行文字同样限宽省略（档名 + 张数可能超出候选框）。 */
  .we-picker__rating-toggle > span {
    flex: 1 1 auto; min-width: 0; overflow: hidden;
    text-overflow: ellipsis; white-space: nowrap;
  }
  .we-picker__rating-toggle:hover { background-color: var(--we-popup-row-hover-bg, rgba(128, 128, 128, 0.14)); }
  .we-picker__rating-toggle--on { font-weight: 600; }
  .we-picker__rating-check { margin: 0; accent-color: var(--we-accent-src, #4f8cff); }
  .we-picker__rotation-interval { margin-left: auto; }
  /* Flat, uniform-height controls. Native <select> renders as a raised "3D"
     OS widget whose height can shift a pixel on hover; inside tightly packed
     rows that squeezes the neighbours and, with the cursor near a row edge,
     oscillates (hover → grow → shift → unhover → shrink → …). Strip the
     native chrome and PIN the height so no control's intrinsic size can move
     a row. */
  .we-picker__btn {
    /* 这枚类同时挂在 <button> 与 <a> 上（导出是普通链接，D2）。两种元素的 UA 默认不同，
       只写 height/padding 会让它们长得不一样 —— 四处差异逐条钉住：
         · display：<a> 默认 inline，而**行内盒忽略 height** ⇒ 那句 30px 对它无效；
           <button> 默认 inline-block。⇒ 两者都显式 inline-flex，居中也不再靠 line-height 猜。
         · box-sizing：<button> 默认 border-box、<a> 默认 content-box（同高差 2px 边框）。
         · font：<button> **不继承**字体（用 UA 自己那套），<a> 继承 ⇒ 同字号不同字体、宽度也不同。
         · text-decoration：<a> 默认带下划线。 */
    display: inline-flex; align-items: center; justify-content: center; vertical-align: middle;
    box-sizing: border-box; height: var(--we-ui-h, 30px); padding: 0 12px;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    border-radius: var(--we-ui-radius, 8px); background: transparent;
    color: var(--we-ink, inherit); font: inherit; font-size: var(--we-fs-body, 12px); font-weight: 500; line-height: 1;
    text-decoration: none; white-space: nowrap; cursor: pointer;
  }
  .we-picker__btn:hover { background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.12)); }
  .we-picker__btn:disabled { opacity: 0.45; cursor: default; }
  /* 开关/切换按钮处于「开」时用主墨色保证 WCAG AA 对比度，accent 仅作用于描边与柔底。 */
  .we-picker__btn.is-on {
    border-color: var(--we-accent, var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35)));
    background: color-mix(in srgb, var(--we-accent, #4f8cff) 14%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--we-accent, #4f8cff) 24%, transparent);
    color: var(--we-ink, inherit);
    font-weight: 600;
  }
  .we-picker select {
    appearance: none; -webkit-appearance: none;
    height: var(--we-ui-h, 30px); padding: 0 8px;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    border-radius: var(--we-ui-radius, 8px); background: transparent;
    color: var(--we-ink, inherit); font-size: var(--we-fs-body, 12px);
    cursor: pointer;
  }
  .we-picker select:hover { background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.12)); }
  .we-picker select:disabled { opacity: 0.45; cursor: default; }
  /* 原生下拉的弹层选项行必须显式上「不透明底 + 与底成对比的墨」──Chromium 的弹层是一份独立文档：
     画布只在 select 自身
     背景**不透明**时才取它的底色，而我们的 select 是透明玻璃底 ⇒ 弹层落到默认**浅色**
     画布；选项文字却继承 select 的墨色 ⇒ 深色主题（浅字）落浅底、用户把"正文"角色设成
     浅色时同样白字白底。Chromium 弹层按 option 的**已解析**计算样式逐行绘制（var 在
     页面内已解析，弹层文档照抄结果），所以修法就是在 option 上钉死这一对。
     ⚠️ 这一条是**全局**的（不止我们的 picker）：宿主其他原生下拉的弹层是同一个洞，
     行色统一成「主题默认配对」——未自定义墨色时应无视觉差异。刻意用元素选择器而不挂
     宿主 CSS-module 哈希类名（本仓红线），宿主升级后自动续效。 */
  select option {
    background-color: var(--we-popup-row-bg, #ffffff);
    color: var(--we-popup-row-ink, #1f2328);
  }
  /* 分组下拉（optgroup）的分组标签走的是同一个机制：只钉 option 会把它漏在「select 墨色
     × 默认画布」那一档里 ⇒ 同一个洞。这条与上面那条同对令牌、同作用域深度。 */
  select optgroup {
    background-color: var(--we-popup-row-bg, #ffffff);
    color: var(--we-popup-row-ink, #1f2328);
  }
  /* 选中行单钉：UA 用 Highlight 蓝画 option:checked，不吃上面那对行令牌。填充读
     --we-accent-src 而**不是** --we-accent —— 设置窗那个作用域块末尾把 --we-accent 主动
     掐成 initial、块内既有消费一律走 -src，而复现入口恰在窗内：读 --we-accent
     会恒落到兜底色，既与用户配色脱钩、又与**跟随用户的**墨色错配。墨读
     --we-popup-row-checked-ink，由 effects.js 的 weCheckedRowInk 按**实算对比度取大**
     在纯黑 / 纯白之间下发（刻意不沿用按钮那条 0.45 阈值：中亮度 accent 上白字只有
     2.1–4.58:1，同区间黑字恒更优；两支取大的全局下界 = 等点 L≈0.1791 处的 4.58:1）。
     这里的兜底 #000000 **必须等于 JS 对缺省填充的判决**：兜底只在 accent 解析不出来、
     JS 没写值时才可达，而那一档填充同时落回缺省 #4f8cff —— 对 #4f8cff（L≈0.29 > 等点
     0.1791）择优给出的正是纯黑。**别手抄一个固定墨色**（例如 #0f1115 配 #4f8cff 恰好
     5.87:1）：那是**手抄的巧合**，不是同一套择优逻辑，暗臂一漂就再也对不上。
     F10c 把"兜底墨 === weCheckedRowInk(兜底填充)"钉成判据，防止再手抄。选中态仍是
     「另一种底色」，可辨识。 */
  select option:checked {
    background-color: var(--we-accent-src, #4f8cff);
    color: var(--we-popup-row-checked-ink, #000000);
  }
  /* 自家 picker 子树上再钉一遍（同一对令牌）：这条特异性更高，宿主若有以类名压 option
     的规则也盖得过去。作用域同时钉类名（.we-picker__select —— 侧栏/抽屉的 select 不在
     .we-picker 子树内，靠类名够到）与后代选择器（设置窗内一切 select，含属性面板）。 */
  .we-picker select option, .we-picker__select option {
    background-color: var(--we-popup-row-bg, #ffffff);
    color: var(--we-popup-row-ink, #1f2328);
  }
  .we-picker__hint {
    font-size: var(--we-fs-caption, 11px); line-height: var(--we-lh-normal, 1.45);
    color: var(--we-ink-3, rgba(128, 128, 128, 0.72));
  }
  /* 「当前壁纸实时帧」微缩预览：就是切换途中 / live 首帧前显示的那张静帧。
     固定 16:9 小图 + 细边框，居中放在控件行里（行已 --wrap，窄面板会自动折行）。 */
  .we-picker__frame-shot {
    display: block; width: 168px; height: 94.5px; object-fit: cover;
    border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.28));
    background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.1));
  }
  /* 数字读数等宽：页码 / 计数 / fps / 百分比切换时不再跳动。 */
  .we-picker__pager .we-picker__hint, .we-picker__card-badge, .we-picker__value {
    font-variant-numeric: tabular-nums;
  }
  /* 统一焦点环：accent 色、2px、外偏移（a11y + 跟随配色）。 */
  .we-picker button:focus-visible, .we-picker select:focus-visible,
  .we-picker input:focus-visible, .we-picker [role="button"]:focus-visible,
  .we-picker__modal button:focus-visible, .we-picker__modal select:focus-visible,
  .we-picker__modal input:focus-visible, .we-picker__modal [role="button"]:focus-visible {
    outline: 2px solid var(--we-accent, #4f8cff);
    outline-offset: 2px;
  }
  /* Text inputs (搜索 / 路径 / 列表名称): match the flat control style. */
  .we-picker__text {
    height: var(--we-ui-h, 30px); padding: 0 10px;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    border-radius: var(--we-ui-radius, 8px); background: transparent;
    color: var(--we-ink, inherit); font-size: var(--we-fs-body, 12px);
  }
  .we-picker__search { flex: 1 1 150px; min-width: 0; }
  .we-picker__error { font-size: var(--we-fs-body, 12px); line-height: var(--we-lh-normal, 1.45); opacity: 0.92; color: #e5534b; }
  .we-picker__note { font-size: var(--we-fs-caption, 11px); line-height: var(--we-lh-normal, 1.45); opacity: 0.9; color: var(--we-accent, var(--dsw-alias-brand-primary, #4f8cff)); }

  /* ── 设置页顶部标题卡（名称 + 可播放计数 + 说明）──────────────────────────
     #333：标题排版住主包，不随玻璃子包启停。玻璃子包被禁用时玻璃 CSS 不再注入，
     标题若只住在玻璃包里就会塌成裸文本（行内挤作一团、无分隔线）。
     类名与 DOM 结构是契约（守卫按结构断言），这里只负责壳与卡头的排版；
     玻璃包只负责玻璃外观，不再重复这份几何。 ── */
  .we-picker__card-shell { display: block; }
  .we-picker__card-head {
    display: flex; align-items: center; gap: 10px;
    padding: 10px 12px;
    /* 设置页右侧「壁纸引擎」标题条 = 透明底 + 12px 圆角描边。
       原来只有一条 1px 底边线（v1.5.0–1.5.2 一直是这个形状），压在玻璃上时
       读成一条悬空的分隔线；改成整圈描边后它自己是一块"条"，与下面的卡片
       分组（同样 12px 圆角）对齐。 */
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
    border-radius: var(--we-radius-card, 12px);
    background: transparent;
  }
  .we-picker__card-name {
    font-size: var(--we-fs-title, 15px); font-weight: 700; letter-spacing: -0.01em;
    line-height: var(--we-lh-tight, 1.25);
    color: var(--we-ink, var(--dsw-alias-label-primary, inherit));
  }
  .we-picker__card-badge {
    font-size: var(--we-fs-caption, 11px); font-weight: 600; line-height: 1.2;
    color: var(--we-ink, inherit);
  }
  /* 计数微胶囊收窄到卡头子项，避免污染缩略图卡片的同名角标；文字走主墨色保浅/深色 ≥7:1 对比度。 */
  .we-picker__card-head > .we-picker__card-badge {
    display: inline-flex; align-items: center; justify-content: center;
    padding: 2px 8px; border-radius: 999px;
    background: color-mix(in srgb, var(--we-accent, #4f8cff) 14%, transparent);
    border: 1px solid color-mix(in srgb, var(--we-accent, #4f8cff) 32%, transparent);
  }
  .we-picker__card-desc {
    margin-left: auto;
    font-size: var(--we-fs-caption, 11px); line-height: var(--we-lh-tight, 1.25);
    color: var(--we-ink-3, var(--dsw-alias-label-tertiary, #6b7280));
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }

  /* ── Visual grouping: sections as light rounded cards (32% tint keeps wallpaper glass translucent). ── */
  .we-picker__section {
    display: flex; flex-direction: column; gap: 10px; flex: 0 0 auto;
    padding: 12px 14px;
    border-radius: var(--we-radius-card, 12px);
    border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.24)) 85%, transparent);
    background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.08)) 32%, transparent);
  }
  .we-picker__section + .we-picker__section {
    margin-top: 0;
  }
  .we-picker__section-head { display: flex; align-items: center; gap: 8px; min-height: 24px; }
  .we-picker__section-label {
    /* 一级分组标题：主墨色 + 600 字重 + 左侧 accent 指示条，明确高于二级控件标签，
       避免早先用次级灰墨色导致的一二级主次倒挂。 */
    position: relative; display: inline-flex; align-items: center; gap: 7px;
    font-size: var(--we-fs-h1, 13px); font-weight: 600; letter-spacing: 0.01em;
    line-height: var(--we-lh-tight, 1.25);
    color: var(--we-ink, inherit);
  }
  .we-picker__section-label::before {
    content: ""; width: 3px; height: 12px; border-radius: 999px; flex: 0 0 auto;
    background: var(--we-accent, #4f8cff); opacity: 0.85;
  }
  /* ── 可折叠节头（侧栏「外观」页默认收起的整节，如「全局字体」）：
     整行可点（role=button + aria-expanded 挂在头上），箭头随开合旋转；
     旋转走 transform（合成器属性），150ms 只动这一枚小箭头。
     ⚠️ 不用负 margin 扩底色（侧栏 tabbody 是 overflow 容器，负 margin 会把
     scrollWidth 撑出横向滚动条 —— 实测 320 → 332）；左右 padding 收紧即可。 ── */
  .we-picker__section-head--toggle {
    cursor: pointer; user-select: none;
    border-radius: 8px; padding: 4px 6px;
    transition: background-color 0.15s ease;
  }
  .we-picker__section-head--toggle:hover {
    background: var(--we-hover-bg, rgba(128, 128, 128, 0.1));
  }
  .we-picker__section-head--toggle:focus-visible {
    outline: 2px solid var(--we-accent, #4f8cff); outline-offset: 1px;
  }
  .we-picker__section-caret {
    margin-left: auto; font-size: 11px; line-height: 1;
    color: var(--we-ink-3, rgba(128, 128, 128, 0.78));
    transition: transform 0.15s ease, color 0.15s ease;
  }
  .we-picker__section-head--toggle:hover .we-picker__section-caret { color: var(--we-ink, inherit); }
  .we-picker__section-caret.is-open { transform: rotate(180deg); color: var(--we-ink-2, inherit); }
  /* ── 节内子分组：长分组（如「画面」「玻璃 UI」）按逻辑切分为清晰子块，
     三级子标题克制弱化，与一级节标题、二级控件标签拉开明确主次。 ── */
  .we-picker__subgroup {
    display: flex; flex-direction: column; gap: 8px;
    padding-top: 10px;
    border-top: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22)) 68%, transparent);
  }
  .we-picker__section-head + .we-picker__subgroup,
  .we-picker__subgroup--first {
    padding-top: 2px; border-top: 0;
  }
  .we-picker__subgroup-title {
    font-size: var(--we-fs-caption, 11px); font-weight: 600;
    letter-spacing: 0.04em; line-height: 1.25;
    color: var(--we-ink-3, rgba(128, 128, 128, 0.78));
  }
  .we-picker__subdivider {
    height: 1px; flex: 0 0 auto;
    background: color-mix(in srgb, var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22)) 68%, transparent);
  }
  /* 玻璃兼容 / 区域折射等原生折叠块统一为圆角轻容器，消除浏览器裸 details 观感。 */
  .we-picker__surface-policy {
    display: flex; flex-direction: column; gap: 8px;
    padding: 8px 10px; border-radius: 10px;
    border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.24)) 80%, transparent);
    background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.06)) 36%, transparent);
  }
  .we-picker__surface-policy > summary {
    cursor: pointer; user-select: none;
    font-size: var(--we-fs-body, 12px); font-weight: 600; line-height: 1.3;
    color: var(--we-ink-2, inherit);
  }
  .we-picker__surface-policy > p {
    margin: 6px 0 2px; font-size: var(--we-fs-caption, 11px); line-height: 1.45;
    color: var(--we-ink-3, rgba(128, 128, 128, 0.78));
  }
  .we-picker__surface-policy > ul {
    margin: 4px 0 0; padding-left: 16px;
    font-size: var(--we-fs-caption, 11px); line-height: 1.5;
    color: var(--we-ink-3, rgba(128, 128, 128, 0.78));
  }
  /* ── Prismux 风格低频高级折叠抽屉（对标 AdvancedSettings）：卡片底一行干净入口，
     默认收起消除首屏噪音，展开后以细顶线平滑衔接子项。 ── */
  .we-picker__adv-fold {
    margin-top: 2px;
    border-top: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22)) 68%, transparent);
    padding-top: 6px;
  }
  .we-picker__adv-fold > summary {
    list-style: none; cursor: pointer; user-select: none;
    display: flex; align-items: center; gap: 6px;
    min-height: 28px; padding: 2px 6px; border-radius: 7px;
    font-size: var(--we-fs-body, 12px); font-weight: 500; line-height: 1.3;
    color: var(--we-ink-2, inherit);
    transition: background-color 0.15s ease, color 0.15s ease;
  }
  .we-picker__adv-fold > summary::-webkit-details-marker { display: none; }
  .we-picker__adv-fold > summary::before {
    content: "▸"; font-size: 11px; line-height: 1;
    color: var(--we-ink-3, rgba(128, 128, 128, 0.78));
    transition: transform 0.15s ease, color 0.15s ease;
  }
  .we-picker__adv-fold[open] > summary::before {
    transform: rotate(90deg); color: var(--we-accent, #4f8cff);
  }
  .we-picker__adv-fold > summary:hover {
    background: var(--we-hover-bg, rgba(128, 128, 128, 0.1));
    color: var(--we-ink, inherit);
  }
  .we-picker__adv-fold-body {
    display: flex; flex-direction: column; gap: 10px;
    padding: 8px 2px 2px;
  }
  /* ── Prismux 风格玻璃分区胶囊选择器（对标 GlassZoneConfigurator）：
     侧边栏默认单区聚焦，横向紧凑胶囊 + 已独立圆点指示 + 单区柔和卡片。 ── */
  .we-gz {
    display: flex; flex-direction: column; gap: 8px;
    margin-top: 2px;
  }
  .we-gz__head {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
  }
  .we-gz__badge {
    display: inline-flex; align-items: center;
    padding: 2px 8px; border-radius: 999px;
    font-size: var(--we-fs-caption, 11px); font-weight: 600; line-height: 1.25;
    color: var(--we-ink-2, inherit);
    background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.12)) 55%, transparent);
    border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.25)) 75%, transparent);
  }
  .we-gz__toggle {
    appearance: none; border: 0; background: transparent; padding: 2px 6px; border-radius: 6px;
    cursor: pointer; font: inherit; font-size: var(--we-fs-caption, 11px); font-weight: 500;
    color: var(--we-ink-2, inherit);
    transition: background-color 0.15s ease, color 0.15s ease;
  }
  .we-gz__toggle:hover {
    background: var(--we-hover-bg, rgba(128, 128, 128, 0.1));
    color: var(--we-ink, inherit);
  }
  .we-gz__bar {
    display: flex; flex-wrap: wrap; gap: 5px;
  }
  .we-gz__pill {
    appearance: none; cursor: pointer; font: inherit;
    display: inline-flex; align-items: center; gap: 5px;
    height: 26px; padding: 0 9px; border-radius: 999px;
    font-size: var(--we-fs-caption, 11px); font-weight: 500; line-height: 1;
    color: var(--we-ink-2, inherit);
    background: transparent;
    border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.3)) 85%, transparent);
    transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  }
  .we-gz__pill:hover {
    background: var(--we-hover-bg, rgba(128, 128, 128, 0.1));
    color: var(--we-ink, inherit);
  }
  .we-gz__pill.is-active {
    color: var(--we-ink, inherit); font-weight: 600;
    border-color: var(--we-accent, #4f8cff);
    background: color-mix(in srgb, var(--we-accent, #4f8cff) 14%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--we-accent, #4f8cff) 28%, transparent);
  }
  .we-gz__dot {
    width: 6px; height: 6px; border-radius: 50%; flex: 0 0 auto;
    background: color-mix(in srgb, var(--we-ink-3, rgba(128, 128, 128, 0.5)) 60%, transparent);
  }
  .we-gz__pill.is-custom .we-gz__dot {
    background: var(--we-accent, #4f8cff);
  }
  .we-gz__card {
    display: flex; flex-direction: column; gap: 8px;
    padding: 9px 10px; border-radius: 10px;
    border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.25)) 85%, transparent);
    background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.08)) 26%, transparent);
  }
  .we-gz__card.is-custom {
    border-color: color-mix(in srgb, var(--we-accent, #4f8cff) 42%, var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.25)));
  }
  /* ── 侧栏窄栏兜底：展开「全局字体」后的排版角色表比栏宽，横向滚动而不是撑破面板。 ── */
  .we-qp__tabbody .we-picker__font-table { max-width: 100%; overflow-x: auto; }

  /* ── 页签栏（分段式）：玻璃轨道 + 滑动指示胶囊。窄抽屉里六枚等宽页签
     恰好放下两至三字标签；指示胶囊平移走 transform（合成器属性）。 ── */
  .we-tabs {
    position: relative; display: flex; flex: 0 0 auto;
    padding: 3px; border-radius: 10px;
    background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.12));
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
    overflow: hidden;
  }
  .we-tabs__pill {
    position: absolute; top: 3px; left: 3px; bottom: 3px;
    /* 底色 / 描边 / 阴影都搬到子元素 .we-tabs__pill-fill 上：父元素只管**平移**
       （合成器属性，不引发布局），子元素管**形变**（移动中拉伸、到位收拢）。
       两件事分开，才能在不碰平移节奏的前提下加上"液态"形变。 */
    transition: transform 280ms var(--we-ease-out, cubic-bezier(0.32, 0.72, 0, 1));
    will-change: transform;
  }
  .we-tabs__pill-fill {
    position: absolute; inset: 0;
    border-radius: 7px;
    background: var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.18));
    box-shadow:
      0 1px 4px rgba(0, 0, 0, 0.16),
      inset 0 1px 0 rgba(255, 255, 255, 0.18),
      0 0 0 1px color-mix(in srgb, var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.25)) 60%, transparent);
    /* 形变随页签切换重播（React key 换页签 ⇒ 节点重建 ⇒ 动画从头跑）。
       起点与终点都是 scale(1,1) ⇒ 首帧与末帧重合，切换前后静止时胶囊形状不变。
       原点居中（对称形变）：不依赖 JS 知道移动方向 —— 指示器往哪边走都是
       "整体鼓一下再收拢"，这是液态指示器的标准形态，且不必为此在渲染函数里
       引入组件级 ref（QuickPanel 的子渲染器必须是纯派生 + 装配，见 verify-client）。 */
    transform-origin: center center;
    animation: we-pill-morph 280ms var(--we-ease-out, cubic-bezier(0.32, 0.72, 0, 1)) both;
  }
  @keyframes we-pill-morph {
    0%   { transform: scale(1, 1); }
    42%  { transform: scale(1.14, 0.86); }
    100% { transform: scale(1, 1); }
  }
  /* 减弱动态效果：指示器直接到位（去掉平移与形变），只保留状态切换本身。 */
  @media (prefers-reduced-motion: reduce) {
    .we-tabs__pill { transition: none; }
    .we-tabs__pill-fill { animation: none; }
  }
  .we-tabs__tab {
    position: relative; z-index: 1; flex: 1 1 0; min-width: 0;
    height: 28px; padding: 0 4px; border: 0; background: transparent;
    border-radius: 7px; cursor: pointer; white-space: nowrap;
    font-size: 12px; font-weight: 500; line-height: 1;
    color: var(--we-ink-2, rgba(128, 128, 128, 0.88));
    transition: color var(--we-dur-fast, 120ms) var(--we-ease, ease);
  }
  .we-tabs__tab:hover { color: var(--we-ink, inherit); }
  .we-tabs__tab--active { color: var(--we-ink, inherit); font-weight: 600; }
  /* 页签面板：淡入 + 轻微上移落定（reduced-motion 由全局媒体查询静止）。 */
  .we-tabpanel {
    display: flex; flex-direction: column; gap: 12px;
    animation: we-tab-in 180ms var(--we-ease, cubic-bezier(0.16, 1, 0.3, 1));
  }
  @keyframes we-tab-in {
    from { opacity: 0; transform: translateY(4px); }
  }

  /* ── 统一设置行：左「标签(+一句话说明)」、右控件；34px 舒适触达高度。 ── */
  .we-picker__ctl {
    display: flex; align-items: center; justify-content: space-between;
    gap: 12px; min-height: 34px;
  }
  .we-picker__ctl--wrap { flex-wrap: wrap; row-gap: 8px; }
  /* ── 分段控件在「左说明 / 右控件」行里的取宽口径────────────────────────
     说明可以是长句（max-content 会吃满整行），若控件仍用 flex:1（basis 0）就只能分到
     「剩余宽度」⇒ 三元组被压成几像素宽的窄格、文字互相截断。两条口径：
       · 普通段（2~5 键：播放速度 / 帧率档 / 圆角）：按内容等分，整组靠右，不被说明挤扁；
       · chips 段（11 键的「吉祥物 · 指向」）：换行 + 每键取内容宽（见 glass-panel.js 的类名）。
     ⚠️ 限定在 .we-picker__ctl--wrap 直接子级：非 wrap 的行（开关行等）布局不变。 */
  .we-picker__ctl--wrap > .we-picker__seg {
    display: inline-grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px;
    flex: 0 1 auto; max-width: 100%; margin-left: auto;
  }
  .we-picker__ctl--wrap > .we-picker__seg.we-picker__seg--chips {
    display: flex; flex-wrap: wrap; justify-content: flex-start; gap: 6px;
  }
  .we-picker__ctl--wrap > .we-picker__seg.we-picker__seg--chips > .we-picker__rate {
    flex: 0 0 auto; max-width: 176px;
  }
  /* 「侧边栏圆角」示意图：三栏与真实 AppFrame 同构（左栏 / 对话列 / 右栏），设置窗与
     侧栏面板**同一套**。两侧矩形的 border-radius 由 appearance.js 按状态写进 style，
     这里只给形状与命中区样式；角热点贴在矩形角内（top/left: 0），不外溢、不被裁。 */
  .we-corner-scene {
    box-sizing: border-box;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 44px minmax(0, 1fr);
    gap: 12px;
    padding: 16px 14px;
    margin: 6px 0 2px;
  }
  .we-corner-scene__side {
    position: relative;
    min-height: 132px;
    border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.24)) 85%, transparent);
    background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.08)) 32%, transparent);
    transition: border-radius 0.18s var(--we-ease-out, ease-out);
  }
  .we-corner-scene__center {
    align-self: stretch;
    border: 1px dashed color-mix(in srgb, var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.24)) 70%, transparent);
    border-radius: 10px;
    opacity: 0.55;
  }
  /* 角热点就是**这段角弧本身**：只留该角的两条外边框 + 单角圆角，点击时 0 → 曲率真的弯过去。
     热点贴在矩形角内（top/left: 0），弧与矩形自身的 border-radius 重叠成同一条线。
     ⚠️ --we-corner-r 必须用 @property 注册成 <length> 才能参与过渡；不注册只是没有动画，
     形状仍然正确（老引擎降级）。 */
  @property --we-corner-r {
    syntax: "<length>";
    /* 必须 inherits: true —— ::before 要继承按钮上的这个长度才能把弧画出来；
       不继承的话伪元素只会拿到 initial-value（0px），四个角永远是直角。 */
    inherits: true;
    initial-value: 0px;
  }
  .we-corner-scene__hit {
    position: absolute;
    width: 34px;
    height: 34px;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
    transition: --we-corner-r 0.18s var(--we-ease-out, ease-out);
  }
  .we-corner-scene__hit::before {
    content: "";
    position: absolute;
    inset: 0;
    border: 0 solid transparent;
    border-color: var(--we-accent, #4f8cff);
    opacity: 0.85;
  }
  .we-corner-scene__hit.is-square::before {
    border-color: var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.55));
    opacity: 0.6;
  }
  .we-corner-scene__hit:hover::before { opacity: 1; }
  .we-corner-scene__hit:focus-visible { outline: 2px solid var(--we-accent, #4f8cff); outline-offset: 2px; }
  .we-corner-scene__hit[disabled] { cursor: default; }
  .we-corner-scene__hit[disabled]::before { opacity: 0.3; }
  .we-corner-scene__hit--tl { top: 0; left: 0; }
  .we-corner-scene__hit--tl::before {
    border-top-width: 2px;
    border-left-width: 2px;
    border-top-left-radius: var(--we-corner-r);
  }
  .we-corner-scene__hit--tr { top: 0; right: 0; }
  .we-corner-scene__hit--tr::before {
    border-top-width: 2px;
    border-right-width: 2px;
    border-top-right-radius: var(--we-corner-r);
  }
  .we-corner-scene__hit--br { bottom: 0; right: 0; }
  .we-corner-scene__hit--br::before {
    border-bottom-width: 2px;
    border-right-width: 2px;
    border-bottom-right-radius: var(--we-corner-r);
  }
  .we-corner-scene__hit--bl { bottom: 0; left: 0; }
  .we-corner-scene__hit--bl::before {
    border-bottom-width: 2px;
    border-left-width: 2px;
    border-bottom-left-radius: var(--we-corner-r);
  }
  .we-corner-scene__radius {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    pointer-events: none;
  }
  .we-corner-scene__radius-label {
    font-size: var(--we-fs-caption, 11px);
    opacity: 0.75;
  }
  .we-corner-scene__menu { position: relative; pointer-events: auto; max-width: min(112px, 100%); }
  /* 曲率下拉的摘要：文本可省略、箭头 flex:none —— 窄宽度下箭头不会被中文标签盖住。 */
  .we-corner-scene__select {
    list-style: none;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    max-width: 100%;
    padding: 3px 8px;
    box-sizing: border-box;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    border-radius: 8px;
    background-color: var(--we-popup-row-bg, #ffffff);
    color: var(--we-popup-row-ink, #1f2328);
    font-size: 11px;
  }
  .we-corner-scene__select::-webkit-details-marker { display: none; }
  .we-corner-scene__select-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* 收起时指右（三角形），展开时转 90° 指下；过渡跟随开合。 */
  .we-corner-scene__caret {
    flex: none;
    width: 0;
    height: 0;
    border-left: 5px solid currentColor;
    border-top: 4px solid transparent;
    border-bottom: 4px solid transparent;
    transition: transform 0.16s var(--we-ease-out, ease-out);
    transform-origin: 25% 50%;
  }
  .we-corner-scene__menu[open] > .we-corner-scene__select .we-corner-scene__caret {
    transform: rotate(90deg);
  }
  .we-corner-scene__options {
    position: absolute;
    z-index: 6;
    top: calc(100% + 4px);
    left: 0;
    min-width: 100%;
    padding: 3px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 1px;
    border-radius: 10px;
    background-color: var(--we-popup-row-bg, #ffffff);
    color: var(--we-popup-row-ink, #1f2328);
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.28);
  }
  .we-corner-scene__option {
    text-align: left;
    padding: 3px 7px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    line-height: 1.15;
    white-space: nowrap;
  }
  .we-corner-scene__option:hover {
    background-color: var(--we-popup-row-hover-bg, rgba(128, 128, 128, 0.14));
  }
  .we-corner-scene__option.is-active {
    color: var(--we-accent, #4f8cff);
    font-weight: 600;
  }
  .we-corner-scene__hint {
    margin: 0;
    font-size: var(--we-fs-caption, 11px);
    line-height: 1.45;
    opacity: 0.7;
  }
  /* 色板行独占整行、行内左对齐：与说明同排时短说明会把色板推到右端、长说明又把它
     挤到下一行；右侧「自定义」在 564px 内容宽下会顶出面板。 */
  .we-picker__ctl--wrap > .we-picker__swatches { flex: 1 0 100%; }
  /* 禁用态的一整行（「全局 UI 配色」的「全局配色」行：开了「UI 配色自定义」后不由它说了算）。
     ⚠️ 只做「看得出失效 + 点不动」，**不隐藏**。
     pointer-events:none 同时挡掉色板与取色器；渲染器那边也给了空
     处理器 —— 两道都有，样式万一挂了也不至于写脏配置。 */
  .we-picker__ctl--disabled { opacity: 0.45; pointer-events: none; }
  .we-picker__ctl-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .we-picker__ctl-label {
    font-size: var(--we-fs-h2, 12.5px); font-weight: 500;
    line-height: var(--we-lh-tight, 1.25);
    color: var(--we-ink, inherit);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .we-picker__ctl-hint {
    /* 说明**允许换行**：564px 内容宽下 nowrap 会把长句截成省略号，用户看不到
       后半句；字号固定在三级 caption 档（11px）并给足 1.45 行高，玻璃底上清晰可读。 */
    font-size: var(--we-fs-caption, 11px); line-height: var(--we-lh-normal, 1.45);
    color: var(--we-ink-3, rgba(128, 128, 128, 0.72));
    overflow-wrap: anywhere; max-width: 100%;
  }
  .we-picker__ctl-side { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; }
  .we-picker__swatches { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }


  /* ── 创意工坊视图（picker 内的 we-workshop__* 子树）──────────────────────────── */
  .we-workshop__body { display: flex; flex-direction: column; gap: 8px; position: relative; }
  /* 账号 / 下载工具状态条（搜索框上方常驻） */
  .we-workshop__acct {
    display: flex; flex-direction: column; gap: 4px; flex: none;
    padding: 8px 10px; border-radius: 8px; font-size: var(--we-fs-body, 12px);
    background: var(--we-field-bg, rgba(128,128,128,.08));
    border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.18));
  }
  .we-workshop__acct-row {
    display: flex; align-items: center; flex-wrap: wrap; gap: 6px;
  }
  .we-workshop__acct-hint { opacity: .78; }
  .we-workshop__acct-ok { color: #2e7d32; }
  .we-workshop__acct-warn { color: #b26a00; }
  .we-workshop__acct-pending { color: #b26a00; }
  /* 按钮统一靠右（左侧文字 / 右侧按钮，两端分开）；margin-left:auto 把它推到行尾，
     多按钮（直连/国内加速）时一起靠右排列。错误提示紧贴文字侧，不抢位。 */
  .we-workshop__acct-btn { padding: 3px 12px; font-size: var(--we-fs-body, 12px); line-height: 1.5; margin-left: auto; }
  .we-workshop__acct-btn + .we-workshop__acct-btn { margin-left: 6px; }

  .we-workshop__toolbar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .we-workshop__search {
    flex: 1 1 160px; min-width: 120px; padding: 5px 9px; border-radius: 8px;
    border: 1px solid var(--we-line, rgba(128,128,128,.28));
    background: var(--we-field-bg, rgba(255,255,255,.06)); color: var(--we-ink, inherit);
    font: inherit; font-size: var(--we-fs-body, 12px);
  }
  .we-workshop__select { flex: 0 0 auto; }
  .we-workshop__filter-btn--on { border-color: var(--we-accent-src, #4f8cff); }
  /* ── 左侧滑出筛选抽屉（参照 WallpaperEM FilterDrawer）：遮罩 + 面板从左侧滑入覆盖 ── */
  .we-workshop__drawer-mask {
    position: absolute; inset: 0; z-index: 20; background: rgba(0,0,0,0.25);
    animation: we-ws-mask-in 200ms ease;
  }
  @keyframes we-ws-mask-in { from { opacity: 0; } to { opacity: 1; } }
  .we-workshop__drawer {
    position: absolute; top: 0; bottom: 0; left: 0; z-index: 21;
    width: 260px; max-width: 85%; display: flex; flex-direction: column;
    background: var(--we-drawer-bg, var(--dsw-alias-bg-layer-1, #f4f4f5));
    border-right: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.3));
    box-shadow: 4px 0 20px rgba(0,0,0,0.18);
    animation: we-ws-drawer-in 220ms ease-out;
  }
  @keyframes we-ws-drawer-in { from { transform: translateX(-100%); } to { transform: translateX(0); } }
  .we-workshop__drawer-head {
    display: flex; align-items: center; gap: 8px; flex: none;
    padding: 10px 12px; border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.22));
  }
  .we-workshop__drawer-title { font-size: var(--we-fs-h1, 13px); font-weight: 600; }
  .we-workshop__drawer-actions { margin-left: auto; display: flex; gap: 6px; }
  .we-workshop__drawer-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 8px 12px; }
  .we-workshop__fsec { padding: 6px 0; border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.12)); }
  .we-workshop__fsec:last-child { border-bottom: 0; }
  .we-workshop__fsec-head { display: flex; align-items: center; gap: 6px; cursor: pointer; list-style: none; }
  .we-workshop__fsec-head::-webkit-details-marker { display: none; }
  .we-workshop__fsec[open] > .we-workshop__fsec-head { margin-bottom: 6px; }
  .we-workshop__fsec-title { font-size: var(--we-fs-body, 12px); font-weight: 600; opacity: 0.9; }
  .we-workshop__fsec-count {
    padding: 0 6px; font-size: 10px; border-radius: 8px;
    background: var(--we-accent-src, #4f8cff); color: var(--we-accent-ink, #fff);
  }
  .we-workshop__filter-group { display: flex; flex-direction: column; gap: 4px; }
  .we-workshop__filter-title { font-size: var(--we-fs-caption, 11px); opacity: .85; font-weight: 600; }
  .we-workshop__chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .we-workshop__chip {
    padding: 2px 9px; border-radius: 999px; font-size: var(--we-fs-caption, 11px); cursor: pointer;
    border: 1px solid var(--we-line, rgba(128,128,128,.28));
    background: transparent; color: inherit;
  }
  .we-workshop__chip--on { background: var(--we-accent-src, #4f8cff); color: var(--we-accent-ink, #fff); border-color: transparent; }
  .we-workshop__results { display: flex; flex-direction: column; gap: 6px; }
  /* 下载按钮：卡片是固定高 92px 的 overflow:hidden 容器，图片/类型/标题都是绝对定位。
     按钮也必须绝对定位（压在标题栏右侧），否则会落到卡片外被裁掉 —— 用户实测"看不到下载按钮"。 */
  /* 「已下载」标：卡片左上/右上角小徽标（picker 卡与侧栏卡共用）。绿色小圆角。 */
  .we-workshop__downloaded {
    position: absolute; left: 4px; bottom: 4px; z-index: 3;
    padding: 1px 7px; font-size: 10px; line-height: 1.5; border-radius: 5px;
    background: rgba(67, 160, 71, 0.92); color: #fff; pointer-events: none;
  }
  /* 右上角统一小标签：下载按钮 / 下载中状态 / 已下载 徽标（picker 卡与侧栏卡共用）。
     统一放右上角，卡片底部只留标题，不再被按钮遮挡。 */
  .we-workshop__action {
    position: absolute; top: 4px; right: 4px; z-index: 3;
    padding: 2px 8px; font-size: 10px; line-height: 1.45; border-radius: 5px;
    border: 0; cursor: pointer; white-space: nowrap;
  }
  .we-workshop__action--dl { background: rgba(79, 140, 255, 0.95); color: #fff; }
  .we-workshop__action--dl:hover { background: rgba(79, 140, 255, 1); }
  .we-workshop__action--pending { background: rgba(0,0,0,0.55); color: #fff; pointer-events: none; }
  .we-workshop__action--done { background: rgba(67, 160, 71, 0.95); color: #fff; pointer-events: none; }
  .we-workshop__dl-btn.we-workshop__dl-btn--done { background: rgba(120,120,120,0.85); }
  /* 已下载卡片：整卡可点启用（比仅徽标更明显的可交互暗示）。 */
  .we-workshop__card--downloaded { cursor: pointer; }
  .we-workshop__card--downloaded:hover { transform: scale(1.02); transition: transform 160ms ease; }

  .we-workshop__dl-btn {
    position: absolute; right: 4px; bottom: 4px; z-index: 3;
    padding: 2px 9px; font-size: 10px; line-height: 1.45;
    border: 0; border-radius: 5px; cursor: pointer;
    background: rgba(79, 140, 255, 0.92); color: #fff;
  }
  .we-workshop__dl-btn:hover { background: rgba(79, 140, 255, 1); }
  .we-workshop__dl-btn:disabled { background: rgba(120,120,120,0.85); cursor: default; }
  .we-workshop__more { align-self: center; margin: 6px 0; }
  .we-workshop__notice {
    padding: 6px 10px; border-radius: 8px; font-size: var(--we-fs-body, 12px);
    background: rgba(255,170,0,.12); border: 1px solid rgba(255,170,0,.35);
  }
  .we-workshop__error { color: #e5484d; font-size: var(--we-fs-caption, 11px); }
  .we-workshop__install {
    display: flex; flex-direction: column; gap: 8px; padding: 14px;
    border: 1px dashed var(--we-line, rgba(128,128,128,.35)); border-radius: 10px;
  }
  .we-workshop__install-title { font-weight: 600; font-size: var(--we-fs-h1, 13px); }
  .we-workshop__install-desc { font-size: var(--we-fs-body, 12px); line-height: 1.5; opacity: .9; }
  .we-workshop__install-license { font-size: var(--we-fs-caption, 11px); opacity: .7; }
  .we-workshop__install-btn { align-self: flex-start; }
  .we-workshop__install-progress { display: flex; flex-direction: column; gap: 5px; }
  .we-workshop__bar { height: 6px; border-radius: 3px; overflow: hidden; background: rgba(128,128,128,.25); }
  .we-workshop__bar--inline { flex: 1 1 80px; height: 4px; }
  .we-workshop__bar-fill { height: 100%; background: var(--we-accent-src, #4f8cff); transition: width .2s ease; }
  .we-workshop__cred { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .we-workshop__cred-form { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .we-workshop__cred-actions { display: flex; gap: 6px; }
  .we-workshop__tasks { display: flex; flex-direction: column; gap: 6px; border-top: 1px solid var(--we-line, rgba(128,128,128,.2)); padding-top: 8px; }
  .we-workshop__tasks--guard-only { border-top: 0; padding-top: 0; }
  .we-workshop__tasks-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .we-workshop__tasks-meta { font-weight: 400; font-variant-numeric: tabular-nums; }
  .we-workshop__tasks-clear { padding: 2px 8px; font-size: var(--we-fs-caption, 11px); line-height: 1.4; flex: 0 0 auto; }
  .we-workshop__tasks-list { display: flex; flex-direction: column; gap: 6px; max-height: 220px; overflow-y: auto; overscroll-behavior: contain; padding-right: 2px; }
  .we-workshop__task { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: var(--we-fs-body, 12px); }
  .we-workshop__task-title { font-weight: 600; flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .we-workshop__task-meta { flex-basis: 100%; font-variant-numeric: tabular-nums; }
  .we-workshop__task-stall { flex-basis: 100%; font-size: var(--we-fs-caption, 11px); color: #b26a00; }
  .we-workshop__task > .we-workshop__error { flex-basis: 100%; }
  .we-workshop__task-remove { padding: 1px 7px; font-size: var(--we-fs-body, 12px); line-height: 1.3; flex: 0 0 auto; }
  .we-workshop__adv { margin-top: 2px; border-top: 1px dashed var(--we-line, rgba(128,128,128,.22)); padding-top: 4px; }
  .we-workshop__adv-sum { cursor: pointer; font-size: var(--we-fs-caption, 11px); opacity: .82; user-select: none; }
  .we-workshop__adv-grid { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 6px; }
  .we-workshop__adv-field { display: flex; align-items: center; gap: 4px; }
  .we-workshop__adv-cell { width: 72px; height: 24px; padding: 0 6px; flex: 0 0 auto; }
  .we-workshop__adv-note { margin-top: 4px; opacity: .78; }
  .we-workshop__guard { display: flex; align-items: center; gap: 6px; flex-basis: 100%; }
  .we-workshop__guard--mobile { opacity: .88; }
  /* 登录面板（扫码为主 / 密码备用） */
  .we-workshop__login { display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; flex: 1 1 100%; min-width: 0; }
  /* 面板内的输入框/操作行必须是**定高**的横排项，不能沿列方向 flex-grow —— 否则它们会
     被拉伸成整列高的巨大方块（账号密码页签下的「Steam 用户名 / 密码」曾撑满整屏）。 */
  .we-workshop__login > .we-workshop__search { flex: 0 0 auto; align-self: stretch; max-width: 320px; height: 32px; }
  .we-workshop__login > .we-workshop__cred-actions { flex: 0 0 auto; }
  /* 页签仍从左侧起排（靠左更符合「选项卡」习惯），上方两行与二维码、状态行整体居中。 */
  .we-workshop__login-tabs { display: flex; gap: 6px; align-self: flex-start; }
  .we-picker__btn--on { outline: 2px solid var(--we-accent-src, #4f8cff); outline-offset: -2px; }
  .we-workshop__qr-tip { font-size: var(--we-fs-body, 12px); opacity: .82; text-align: center; }
  /* 二维码：DD 打印的 Unicode 方块图。等宽 + 行高 1 + 字之间不留缝，方块才会拼成实心方阵。
     方块字符在多数等宽字体里宽高约 1:2，故用 line-height:1 让竖向不留空、横向靠 font-size 撑开。 */
  .we-workshop__qr {
    margin: 0; padding: 10px; align-self: center;
    font-family: "SFMono-Regular", "Menlo", "Consolas", "Courier New", monospace;
    font-size: 5px; line-height: 1; letter-spacing: 0; white-space: pre;
    background: #fff; color: #000; border-radius: 8px; overflow: auto; max-width: 100%;
    user-select: none;
  }
  /* 二维码由 canvas 逐模块绘制，模块一定是正方形（<pre> 会受字体宽高比影响被拉长）。 */
  .we-workshop__qr-canvas { display: block; margin: 0 auto; width: min(260px, 100%); height: auto; image-rendering: pixelated; background: #fff; border-radius: 8px; }
  .we-workshop__qr-status { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; font-size: var(--we-fs-body, 12px); }

  /* 设置页滚动容器显式展示可见滚动条 + 底部「还有更多设置」提示条 */
  [data-we-settings-scroller="1"] {
    scrollbar-width: thin;
    scrollbar-gutter: stable;
    scrollbar-color: var(--dsw-alias-scrollbar-bg-l2, rgba(128, 128, 128, 0.5)) transparent;
  }
  [data-we-settings-scroller="1"]::-webkit-scrollbar {
    width: 8px;
    height: 8px;
  }
  [data-we-settings-scroller="1"]::-webkit-scrollbar-track {
    background: transparent;
  }
  [data-we-settings-scroller="1"]::-webkit-scrollbar-thumb {
    background-color: var(--dsw-alias-scrollbar-bg-l2, rgba(128, 128, 128, 0.5));
    border-radius: 999px;
    border: 2px solid transparent;
    background-clip: padding-box;
  }
  [data-we-settings-scroller="1"]::-webkit-scrollbar-thumb:hover {
    background-color: var(--dsw-alias-scrollbar-hover-l2, rgba(128, 128, 128, 0.72));
  }
  .we-picker__scroll-cue {
    position: sticky;
    bottom: 0;
    z-index: 4;
    display: flex;
    justify-content: center;
    padding: 14px 0 4px;
    margin-top: -8px;
    pointer-events: none;
    background: linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--we-pmx-surface-2, rgba(20, 24, 34, 0.85)) 72%, transparent) 100%);
  }
  .we-picker__scroll-cue-btn {
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 12px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--we-accent, #4f8cff) 52%, var(--we-pmx-border, rgba(128, 128, 128, 0.35)));
    background: var(--we-pmx-surface-2, rgba(30, 36, 50, 0.92));
    color: var(--we-pmx-ink, inherit);
    font: inherit;
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.24);
  }
  .we-picker__scroll-cue-btn:hover {
    border-color: var(--we-accent, #4f8cff);
    background: color-mix(in srgb, var(--we-accent, #4f8cff) 18%, var(--we-pmx-surface-2, rgba(30, 36, 50, 0.96)));
  }

`;

export { CSS_SETTINGS };
