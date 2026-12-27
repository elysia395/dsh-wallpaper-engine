/**
 * styles-panel.js —— 样式域模块 **PANEL**。
 *
 * 内容：插件面板 —— 吉祥物 3D 圆环转盘 · 圆点跳转 · 效果页签空态 · Vinyl record 黑胶 · 当前壁纸卡 · 壁纸属性面板 · 壁纸库下钻视图 · 目录浏览器。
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
const CSS_PANEL = `  /* ── 吉祥物形态**3D 圆环转盘**（四次返工；形态取自用户给的 28-3d.html）─────
      三层，每层只干一件事：
        .we-picker__mascot-carousel  居中的一行（**只有舞台** —— 两侧箭头已按用户口径删掉）
        .we-picker__mascot-window    只负责**裁剪**与两端淡出遮罩
        .we-picker__mascot-stage     3D 上下文根（perspective）+ 指针 / 键盘事件
        .we-picker__mascot-ring      整环旋转 rotateY(−逻辑索引 · 步进)
      每张卡：rotateY(i · 步进) translateZ(半径) —— 真 3D 排布，前后由**真实 z** 决定，
      不靠层叠与 z-index 猜（那正是前几版"看着能点、点了却是别人"的来源）。
      ⚠️ 裁剪（overflow / mask）**必须由祖先做**，不能加在 perspective 那一层上：
        它们是"分组属性"，加在 3D 上下文根上会把它**压平**成 2D。参考实现同样靠更上层
        （body）裁剪 —— 它的 stage 就是 overflow: visible。
      ⚠️ 背面剔除靠 backface-visibility: hidden：|φ| > 90° 的卡在环的后半圈，
        不剔会透到中间来、看着很乱（参考实现同款做法）。
      ⚠️ **窗口高度由渲染器算好写进行内样式**（这里刻意不写 height）：3D 透视会把卡片
        **整体**放大（前排约 1.20×），按卡高原样写高度就会切掉立绘头顶与名字底部 ——
        用户实测的「上下有截断」正是这个。推导见 panel-tabs-mascot.js 的 FRONT_ZOOM / WINDOW_H_PX。
      ⚠️ 只动 transform / opacity；prefers-reduced-motion 的降级是**去掉过渡、保留终态**。 */
  .we-picker__mascot-carousel {
    display: flex; align-items: center; justify-content: center; width: 100%;
  }
  .we-picker__mascot-window {
    position: relative; flex: 0 1 auto; min-width: 0;
    /* 宽度：width:100% + **行内的 max-width**（=环的水平外沿，随 scale 变）。
       窗口**贴住环**：铺满整行会在环两侧留下大片空白（"中间一小坨"的成因），
       写死一个数又会在宽面板里显得窄。高度同样走行内（见渲染器 WINDOW_H_PX）。 */
    width: 100%;
    overflow: hidden;
    /* 两端淡出：把被裁掉的档位残影收干净，看起来是"淡出"而不是"被切断"。 */
    -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 10%, #000 90%, transparent 100%);
    mask-image: linear-gradient(90deg, transparent 0, #000 10%, #000 90%, transparent 100%);
  }
  .we-picker__mascot-stage {
    position: absolute; inset: 0;
    /* 透视 = 舞台上限 340 × 2.4（参考实现的公式），取整 820。 */
    perspective: 820px;
    perspective-origin: 50% 50%;
    cursor: grab;
    /* 横拖归环，纵滚仍交给面板 —— 否则手指横划会把整块面板带着滚。 */
    touch-action: pan-y;
    user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent;
  }
  .we-picker__mascot-stage:active { cursor: grabbing; }
  .we-picker__mascot-stage:focus-visible { outline: 2px solid var(--we-accent, #4f8cff); outline-offset: 2px; }
  .we-picker__mascot-ring {
    /* 一个**零尺寸的点** = 环心；每张卡靠自己的负 margin 落在圆上。 */
    position: absolute; left: 50%; top: 50%;
    width: 0; height: 0;
    transform-style: preserve-3d;
    transition: transform var(--we-dur, 220ms) cubic-bezier(0.22, 1, 0.36, 1);
    will-change: transform;
  }
  /* ⚠️ 拖动期**必须**关掉过渡：否则移动时每帧写下的 rotateY 都会被 220ms 的过渡再"追"一遍，
     手感从"跟手"变成"拖橡皮筋"（这是返工前真实存在的一个缺陷）。 */
  .we-picker__mascot-ring.is-dragging { transition: none; }
  /* 屏读专用（只给 aria-live 播报用）：视觉上不存在，但仍留在无障碍树里。
     绝不能用 display: none —— 那会把它从无障碍树里摘掉，播报就永远不会发生。 */
  .we-sr-only {
    position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
    overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
  }
  .we-picker__mascot-item {
    position: absolute; left: 0; top: 0;
    /* 宽 / 高 / 负 margin / transform 全部**行内**写（见渲染器）—— 这里只留三维机制与观感。
       box-sizing: border-box 是必须的：宽高由行内定死，padding 不能再把它们撑大
       （撑大了就等于给邻卡送了一圈透明内边距 ⇒ 抢邻卡的点击，前几版的死带就是这么来的）。 */
    box-sizing: border-box;
    display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px;
    padding: 6px 0;
    border: 1px solid transparent; border-radius: 12px;
    background: transparent; cursor: pointer;
    /* 绕自己的中心转 —— 环上所有卡共用一个水平轴，这样它们才排在一个圆周上。 */
    transform-origin: 50% 50%;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    /* 只列 transform / opacity / border-color / background-color —— 全是合成器或廉价属性 */
    transition:
      transform var(--we-dur, 220ms) cubic-bezier(0.22, 1, 0.36, 1),
      opacity var(--we-dur, 220ms) cubic-bezier(0.22, 1, 0.36, 1),
      border-color var(--we-dur-fast, 120ms) linear,
      background-color var(--we-dur-fast, 120ms) linear;
  }
  .we-picker__mascot-item:hover:not(:disabled) { border-color: var(--dsw-alias-label-dimmed, rgba(128, 128, 128, 0.5)); }
  .we-picker__mascot-item:focus-visible {
    outline: 2px solid var(--we-accent, #4f8cff); outline-offset: 2px;
  }
  /* 中心项：选中环 + 极淡的 accent 底（选中同时由 aria-pressed 与环表达，不只靠颜色深浅） */
  .we-picker__mascot-item--center {
    border-color: var(--we-accent, #4f8cff);
    background: color-mix(in srgb, var(--we-accent, #4f8cff) 10%, transparent);
    box-shadow: 0 0 0 1px var(--we-accent, #4f8cff);
  }
  /* 禁用态（只有"自定义立绘正在导入"那一瞬间会用到；内置项**永不禁用**）：要看得出来点不动。
     不淡化的禁用按钮与可点的长得一模一样，用户会当成坏了（点击无反应比灰掉更糟）。 */
  .we-picker__mascot-item:disabled { cursor: default; }
  .we-picker__mascot-item:disabled:hover { border-color: transparent; }
  .we-picker__mascot-item:disabled:not(.we-picker__mascot-item--center) { opacity: 0.45 !important; }
  /* ⚠️ **不要再加 .we-picker__mascot-nav（‹ › 两个圆形箭头钮）**：按用户口径
     「把左右两个箭头去掉」已删除组件与样式 —— 它们与圆点功能重叠，而圆点更强（直接跳
     任意一只 + 显示总数）。换形态仍有四条路（拖环 / 点圆点 / 点立绘 / 键盘 ← →），
     而箭头会把舞台挤窄、并抢走最外侧那两张卡的点击。 */
  .we-picker__mascot-art { display: flex; align-items: flex-end; justify-content: center; }
  .we-picker__mascot-art img { display: block; width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
  .we-picker__mascot-name { font-size: var(--we-fs-caption, 11px); color: var(--we-ink, inherit); white-space: nowrap; }
  /* ── 圆点（10 只内置时"按 › 十几次"太笨 ⇒ 给直接跳任意一只的路，并回答"一共几只"）── */
  .we-picker__mascot-dots {
    display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 6px;
    margin-top: 8px;
  }
  .we-picker__mascot-dot {
    position: relative;
    width: 7px; height: 7px; padding: 0;
    border: 0; border-radius: 999px;
    background: var(--dsw-alias-label-dimmed, rgba(128, 128, 128, 0.45));
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      width var(--we-dur, 220ms) cubic-bezier(0.22, 1, 0.36, 1),
      background-color var(--we-dur-fast, 120ms) linear;
  }
  /* 命中区下限：点本体只有 7px，靠**透明的** ::after 撑到 25×25（视觉不变、手指点得中）。 */
  .we-picker__mascot-dot::after { content: ""; position: absolute; inset: -9px; }
  .we-picker__mascot-dot:hover { background: var(--dsw-alias-label-primary, rgba(128, 128, 128, 0.7)); }
  .we-picker__mascot-dot:focus-visible { outline: 2px solid var(--we-accent, #4f8cff); outline-offset: 2px; }
  .we-picker__mascot-dot.is-active { width: 20px; background: var(--we-accent, #4f8cff); }
  /* reduced-motion 降级 = **一帧终态**：位置（行内 transform）照旧生效，只是不做过渡。
     绝不用 display:none / opacity:0 那类"关掉即看不见"的写法 —— 那会让内容永久消失。 */
  @media (prefers-reduced-motion: reduce) {
    .we-picker__mascot-ring, .we-picker__mascot-item, .we-picker__mascot-dot { transition: none; }
  }

  /* ── 效果页签空态：不摆一列无效滑块，引导去选壁纸。 ── */
  .we-picker__empty {
    display: flex; flex-direction: column; align-items: center; gap: 10px;
    padding: 36px 16px; text-align: center;
  }
  .we-picker__empty-title { font-size: var(--we-fs-title, 15px); font-weight: 600; color: var(--we-ink, inherit); }

  /* ── Vinyl record (黑胶唱片): rotating disc with the selected wallpaper's
     cover as the label. Spins while the wallpaper is playing; pauses
     otherwise. Shown in both settings layouts and in the modal head. ── */
  .we-vinyl {
    position: relative; width: 128px; height: 128px; flex: 0 0 auto;
    border-radius: 50%;
    background:
      repeating-radial-gradient(circle at center, #191920 0 2px, #23232c 2px 4px);
    box-shadow:
      0 6px 18px rgba(0, 0, 0, 0.55),
      inset 0 0 0 1px rgba(255, 255, 255, 0.07);
    animation: we-vinyl-spin 8s linear infinite;
    animation-play-state: paused;
  }
  .we-vinyl--playing { animation-play-state: running; }
  .we-vinyl--sm { width: 56px; height: 56px; }
  .we-vinyl__cover {
    position: absolute; inset: 24%; border-radius: 50%; overflow: hidden;
    background: rgba(128, 128, 128, 0.25);
    border: 2px solid rgba(0, 0, 0, 0.85);
    box-shadow:
      0 0 0 2px rgba(255, 255, 255, 0.1),
      inset 0 0 8px rgba(0, 0, 0, 0.6);
  }
  .we-vinyl__cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .we-vinyl__empty {
    position: absolute; inset: 0;
    display: flex; align-items: center; justify-content: center;
    color: rgba(255, 255, 255, 0.45); font-size: 18px;
  }
  .we-vinyl__hole {
    position: absolute; left: 50%; top: 50%;
    width: 12px; height: 12px; margin: -6px 0 0 -6px;
    border-radius: 50%; background: #0b0b0e;
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.9);
  }
  .we-vinyl--sm .we-vinyl__hole { width: 6px; height: 6px; margin: -3px 0 0 -3px; }
  @keyframes we-vinyl-spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
  @media (prefers-reduced-motion: reduce) {
    .we-vinyl { animation: none; }
  }
  .we-picker__modal-head-left { display: flex; align-items: center; gap: 8px; min-width: 0; }

  /* ── Current-wallpaper card: thumbnail + title + type + primary action. ── */
  .we-picker__current {
    display: flex; align-items: center; gap: 14px;
    padding: 12px 14px; border-radius: var(--we-radius-card, 12px);
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.28));
    background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.06));
  }
  .we-picker__current-thumb {
    width: 64px; height: 36px; flex: 0 0 auto;
    object-fit: cover; border-radius: 8px;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    background: rgba(128, 128, 128, 0.14);
  }
  .we-picker__current-thumb--empty {
    display: flex; align-items: center; justify-content: center;
    font-size: var(--we-fs-body, 12px); opacity: 0.4;
  }
  .we-picker__current-info { flex: 1; min-width: 0; }
  .we-picker__current-title {
    font-size: var(--we-fs-title, 15px); font-weight: 600;
    line-height: 1.3; color: var(--we-ink, inherit);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  /* 类型 + 播放态：宽卡片里是标题下的独立一行（普通块级）。 */
  .we-picker__current-meta {
    display: block; font-size: var(--we-fs-caption, 11px); font-weight: 400;
    line-height: 1.4; color: var(--we-ink-2, rgba(128, 128, 128, 0.88));
    margin-top: 4px;
  }
  /* 播放失败 / 选择被过滤排除的原因: 紧跟在 meta 行下的一句可读说明，
     这两种情况都表现为「壁纸一片空白且无从下手」，故必须可见但克制。 */
  .we-picker__current-error { font-size: var(--we-fs-caption, 11px); line-height: 1.4; opacity: 0.92; margin-top: 4px; color: #e5534b; }

  /* Primary action (选择壁纸): the ONE solid-accent control per view — accent
     is reserved for primary action + selection states, never decoration.
     墨色不写死 #fff：accent 可以是任意亮度（用户配色），亮 accent（黄）上的
     白字就是「文字与背景同色」—— 按 accent 亮度选墨。 */
  .we-picker__btn--primary {
    color: var(--we-accent-ink, #fff);
    background: var(--we-accent, #4f8cff);
    border-color: transparent;
    font-weight: 600;
  }
  .we-picker__btn--primary:hover {
    background: color-mix(in srgb, var(--we-accent, #4f8cff) 86%, var(--we-accent-ink, #000));
    color: var(--we-accent-ink, #fff);
  }

  /* 壁纸属性入口已并入播放控制行（普通 .we-picker__btn，开着时 is-on）——
     专门的 --props 绿色次级按钮样式随之退役。 */
  .we-picker__btn--mini { padding: 2px 8px; font-size: var(--we-fs-caption, 11px); }

  /* 主操作区（选择壁纸）：宽卡片里并排；抽屉里上下排列（间距 8px）。 */
  .we-picker__current-actions { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; }
  .we-picker__current-sub { min-width: 0; }

  /* ── 壁纸属性面板 ─────────────────────────────────────────────────────── */
  .we-picker__props {
    margin-top: 8px; padding: 12px 14px; border-radius: var(--we-radius-card, 12px);
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.28));
    background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.06));
    display: flex; flex-direction: column; gap: 8px;
  }
  .we-picker__props-head { display: flex; align-items: center; gap: 8px; }
  .we-picker__props-title { font-size: var(--we-fs-h1, 13px); font-weight: 600; color: var(--we-ink, inherit); }
  .we-picker__props-note { flex: 1; min-width: 0; font-size: var(--we-fs-caption, 11px); color: var(--we-ink-3, rgba(128, 128, 128, 0.72)); }
  .we-picker__props-hint { font-size: var(--we-fs-caption, 11px); opacity: 0.9; color: #d29922; }
  .we-picker__props-section { font-size: var(--we-fs-caption, 11px); font-weight: 600; color: var(--we-ink-2, rgba(128, 128, 128, 0.85)); margin-top: 6px; }
  .we-picker__props-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .we-picker__props-label {
    flex: 1; min-width: 0; font-size: var(--we-fs-h2, 12.5px); font-weight: 500;
    color: var(--we-ink, inherit);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .we-picker__props-dot { margin-left: 4px; color: #2ea043; font-weight: 700; }
  .we-picker__props-value { flex: 0 0 auto; min-width: 3.2em; text-align: right; font-size: var(--we-fs-caption, 11px); color: var(--we-ink-2, rgba(128, 128, 128, 0.85)); }
  .we-picker__props-check { flex: 0 0 auto; }
  .we-picker__props-color {
    flex: 0 0 auto; width: 46px; height: 22px; padding: 0; cursor: pointer;
    border-radius: 6px; background: transparent;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
  }
  .we-picker__props-select, .we-picker__props-text {
    flex: 0 1 52%; min-width: 0; font-size: var(--we-fs-body, 12px); padding: 3px 6px; border-radius: 8px;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    background: var(--dsw-alias-bg-layer-2, rgba(0, 0, 0, 0.18)); color: inherit;
  }
  /* WE 命名预设下拉（#402）：面板级一行，不在属性行里 —— 撑满宽度、与标题拉开一点。 */
  .we-picker__props-preset { display: block; width: 100%; margin: 6px 0 2px; }

  /* Refined range sliders: thin track + circular brand ring thumb. */
  .we-picker__slider {
    -webkit-appearance: none; appearance: none;
    flex: 1; height: 18px; background: transparent; cursor: pointer;
  }
  .we-picker__slider::-webkit-slider-runnable-track {
    height: 4px; border-radius: 2px;
    /* accent 填充段（0 → --we-fill）+ 灰色剩余段 */
    background: linear-gradient(to right,
      var(--we-accent, #4f8cff) var(--we-fill, 0%),
      var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.4)) var(--we-fill, 0%));
  }
  .we-picker__slider::-webkit-slider-thumb {
    -webkit-appearance: none; appearance: none;
    width: 16px; height: 16px; margin-top: -6px; border-radius: 50%;
    background: #fff;
    border: 2px solid var(--we-accent, #4f8cff);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
    transition: transform var(--we-dur-fast, 120ms) var(--we-ease, ease);
  }
  .we-picker__slider:hover::-webkit-slider-thumb { transform: scale(1.12); }
  .we-picker__slider:active::-webkit-slider-thumb { transform: scale(1.2); }
  .we-picker__slider::-moz-range-track {
    height: 4px; border-radius: 2px;
    background: var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.4));
  }
  /* Firefox 的填充段走专用伪元素（不认 webkit 的渐变轨道方案）。 */
  .we-picker__slider::-moz-range-progress {
    height: 4px; border-radius: 2px;
    background: var(--we-accent, #4f8cff);
  }
  .we-picker__slider::-moz-range-thumb {
    width: 16px; height: 16px; border-radius: 50%;
    background: #fff;
    border: 2px solid var(--we-accent, #4f8cff);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  }
  /* 触屏（只有粗指针）才放大滑杆命中区，并让纵向滑动优先滚动面板而不是误改数值。 */
  @media (pointer: coarse) {
    .we-picker__slider { height: 28px; touch-action: pan-y; }
    .we-picker__slider::-webkit-slider-thumb { width: 22px; height: 22px; margin-top: -9px; }
    .we-picker__slider::-moz-range-thumb { width: 22px; height: 22px; }
  }
  /* 设置行开关统一是 button[role=switch][aria-checked]；壁纸属性面板的 bool 项仍是原生 checkbox。 */

  /* Sliding toggle switch (紧凑布局). Track + thumb slide left/right with a
     snappy 120ms transition; pinned accent so light themes stay readable. */
  .we-picker__switch {
    position: relative; display: inline-flex; cursor: pointer;
    padding: 0; border: 0; background: none; font: inherit; color: inherit;
    appearance: none; -webkit-appearance: none;
  }
  .we-picker__switch-track {
    position: relative; width: 36px; height: 20px; border-radius: 999px;
    background: var(--dsw-alias-bg-layer-3, rgba(128, 128, 128, 0.4));
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.25));
    box-sizing: border-box;
    transition: background-color 180ms var(--we-ease, ease), border-color 180ms var(--we-ease, ease);
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.16);
  }
  .we-picker__switch:hover .we-picker__switch-track { border-color: var(--dsw-alias-label-dimmed, rgba(128, 128, 128, 0.5)); }
  /* 键盘焦点环落在按钮内的 track 上；视觉与无障碍状态都从 aria-checked 派生。 */
  .we-picker__switch:focus-visible .we-picker__switch-track {
    outline: 2px solid var(--we-accent, #4f8cff);
    outline-offset: 2px;
  }
  .we-picker__switch[aria-checked='true'] .we-picker__switch-track {
    background: var(--we-accent, #4f8cff); /* 跟随「配色」设置，不再硬编码 */
  }
  .we-picker__switch:disabled {
    cursor: default; opacity: 0.5;
  }
  .we-picker__switch-thumb {
    position: absolute; left: 2px; top: 2px;
    width: 14px; height: 14px; border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    transition: transform 180ms var(--we-ease, ease);
  }
  .we-picker__switch[aria-checked='true'] .we-picker__switch-track .we-picker__switch-thumb {
    transform: translateX(16px);
  }

  /* Custom chevron for the flat selects (appearance: none removed the native
     arrow; heights stay pinned at 26px so rows can never shift). */
  .we-picker select {
    background-image: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='5'%3E%3Cpath d='M1 1l3 3 3-3' fill='none' stroke='%23888' stroke-width='1.4' stroke-linecap='round'/%3E%3C/svg%3E");
    background-repeat: no-repeat; background-position: right 8px center;
    padding-right: 24px;
  }

  /* 本插件自有控件的局部表面：宿主别名只在宿主壳或已知 chat-flow 内接管，
     picker/快捷面板不能因此退回宿主默认实底。令牌仅挂在本插件根节点，第三方内容不会继承。
     别名取完整两段玻璃配方（styles-chrome 设置窗同一张配方表）：tint×alpha 段 +
     (1 - readability-floor) 地板段，随「设置窗口·透明度」滑杆变化。挂 data-we-glass-page
     门（applyGlass 恒挂 ⇒ 规则匹配时 --we-settings-window-alpha 必已写出，按面变量零兜底，
     与 ⑬ 契约同判据）；readability-base/floor 无兜底（styles-base 声明、F1c 锁定），
     tint 保留缺省形态。深色整组分叉（tint-dark/floor-deep）。
     ⚠️ 上游 99e1869 主张把这一整块删掉、让自有控件吃 body 级页面令牌 —— 那是针对
     「92% 实底」旧形态的修法。本基线已把这块换成与设置窗同源的**两段玻璃配方**
     （不是实底），并带 computed 精确判据（verify-glass-runtime-browser 的
     「own四元素=两段配方解析值」+ 两条反事实负控）⇒ 观感与宿主面一致，且比吃页面
     令牌更贴合「设置窗口·透明度」这根滑杆。所以这里保留本基线版本，不取上游的删除。 */
  body[data-we-glass-page] .we-picker,
  body[data-we-glass-page] .we-picker__modal,
  body[data-we-glass-page] .we-qp {
    --dsw-alias-bg-layer-1: color-mix(in srgb,
        var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
        color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-settings-window-alpha) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-layer-2: color-mix(in srgb,
        var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
        color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-settings-window-alpha) * 1.0 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-layer-3: color-mix(in srgb,
        var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
        color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-settings-window-alpha) * 1.1 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
  }
  body[data-ds-dark-theme][data-we-glass-page] .we-picker,
  body[data-ds-dark-theme][data-we-glass-page] .we-picker__modal,
  body[data-ds-dark-theme][data-we-glass-page] .we-qp {
    --dsw-alias-bg-layer-1: color-mix(in srgb,
        var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
        color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-settings-window-alpha) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-layer-2: color-mix(in srgb,
        var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
        color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-settings-window-alpha) * 1.0 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-layer-3: color-mix(in srgb,
        var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
        color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-settings-window-alpha) * 1.1 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
  }
  /* Motion tokens: one shared ease (expo-out) + two durations. */
  .we-picker, .we-picker__modal {
    --we-ease: cubic-bezier(0.16, 1, 0.3, 1);
    --we-dur-fast: 120ms;
    --we-dur: 200ms;
  }
  /* Motion: state-only transitions (background/color/border/transform — never
     layout), token-driven; disabled entirely under prefers-reduced-motion. */
  .we-picker__btn, .we-picker select, .we-picker__card, .we-picker__editor-card,
  .we-picker__tab, .we-picker__rate, .we-picker__card-hide, .we-picker__card-del {
    transition:
      background-color var(--we-dur-fast, 120ms) var(--we-ease, ease),
      border-color var(--we-dur-fast, 120ms) var(--we-ease, ease),
      color var(--we-dur-fast, 120ms) var(--we-ease, ease),
      box-shadow var(--we-dur-fast, 120ms) var(--we-ease, ease),
      transform var(--we-dur-fast, 120ms) var(--we-ease, ease);
  }
  /* 按压反馈：点击即缩，松手回弹（transform = 合成器属性，不引发布局）。 */
  .we-picker__btn:active, .we-picker__rate:active, .we-picker__tab:active {
    transform: scale(0.96);
  }
  @media (prefers-reduced-motion: reduce) {
    .we-picker *, .we-picker__modal, .we-picker__modal * {
      transition: none !important;
      animation: none !important;
    }
  }
  .we-picker__slider-row { display: flex; align-items: center; gap: 10px; min-height: 30px; }
  .we-picker__label {
    min-width: 28px; flex: 0 0 auto; color: var(--we-ink, inherit);
    font-size: var(--we-fs-h2, 12.5px); font-weight: 500; line-height: var(--we-lh-tight, 1.25);
  }
  /* 滑杆行左侧那个标签可能是**第三方自填的槽名**（别的插件注册进来的元素组，槽名就是 data-slot，
     见 packages/parallax/src/parallax-layer.js 的插件组）：超长时不许把滑块与右侧数值挤出卡片 —— 可收缩 + 省略号。
     只作用于滑杆行内部，其它地方的 .we-picker__label（都是宿主自己的短标签）保持原样。 */
  .we-picker__slider-row .we-picker__label {
    flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  /* 带副标题的滑杆（如「弹窗遮罩浓度」）：标签与说明独占上方一行，滑杆与数值在下方；
     只给 has-hint 用网格，其它滑杆仍走原来的单行 flex。 */
  .we-picker__slider-row.has-hint {
    display: grid; grid-template-columns: minmax(0, 1fr) auto;
    column-gap: 10px; row-gap: 5px; align-items: center;
  }
  .we-picker__slider-row.has-hint > .we-picker__slider-labelcol {
    grid-column: 1 / -1; display: flex; flex-direction: column; gap: 2px; min-width: 0;
  }
  .we-picker__slider-row.has-hint > .we-picker__slider { grid-column: 1; min-width: 0; width: 100%; }
  .we-picker__slider-row.has-hint > .we-picker__value { grid-column: 2; }
  .we-picker__slider-subtitle {
    font-size: var(--we-fs-caption, 11px); line-height: var(--we-lh-normal, 1.45);
    color: var(--we-ink-3, rgba(128, 128, 128, 0.72)); overflow-wrap: anywhere;
  }
  .we-picker__value {
    min-width: 50px; text-align: right; flex: 0 0 auto;
    padding: 3px 8px; border-radius: 999px;
    font-size: var(--we-fs-caption, 11px); font-weight: 500; line-height: 1.2;
    background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.14));
    color: var(--we-ink-2, rgba(128, 128, 128, 0.9));
  }
  /* 可取数的数值区（SliderRow 的 numberEdit 行）：数值框与单位共用一个胶囊 ——
     框本身去边框/底色、宽度按内容、去掉 spinner，数值与单位同色同字号；
     键盘可达（回车 / 失焦提交）。 */
  .we-picker__value-input {
    width: 3.6em; min-width: 0; padding: 0 2px; margin: 0;
    border: 0; background: transparent; text-align: right;
    color: inherit; font: inherit; line-height: 1.2;
  }
  .we-picker__value-input:focus { outline: none; }
  .we-picker__value-input::-webkit-inner-spin-button,
  .we-picker__value-input::-webkit-outer-spin-button { -webkit-appearance: none; appearance: none; margin: 0; }
  .we-picker__value-unit { opacity: 0.9; }
  .we-picker__text { flex: 1; min-width: 0; }
  .we-picker__editor {
    display: flex; flex-direction: column; gap: 6px;
    padding: 8px;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    border-radius: 8px;
  }
  /* Wallpaper thumbnail grid (main picker).
     Cards use a FIXED height + absolutely-positioned filling <img>, never
     aspect-ratio: some browsers (old Chromium/WebView) ignore aspect-ratio on
     cards and let percentage-height images resolve to their intrinsic size,
     which made previews bleed over the row above. inset:0 + overflow:hidden
     pins the image inside the card in every engine. */
  .we-picker__grid {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
    gap: 8px; max-height: 280px; overflow-y: auto; padding: 2px;
    /* hover 放大（CD 架 scale 1.12）不得撑出水平滚动条：clip 裁掉溢出且不
       产生滚动条（hidden 仍可被程序滚动，clip 才是纯裁剪），scrollbar-gutter
       让垂直滚动条的出现/消失也不再挤压内容 —— 两者一起消除「hover 最后一列
       → 溢出 → 滚动条 → 宽度变化 → unhover → 回缩」的震荡循环。 */
    overflow-x: hidden; /* fallback：老旧内核不认识 clip 时的平替 */
    overflow-x: clip;
    scrollbar-gutter: stable;
  }
  .we-picker__card {
    position: relative; height: 92px; padding: 0; cursor: pointer;
    display: block; overflow: hidden;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    border-radius: 8px;
    background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.15));
  }
  /* 卡片中央圆角实时下载条：绝对居中，毛玻璃底衬保证文字/进度在任意封面上可读。
     内层 -fill 宽度 = 任务进度百分比（style width）；pct=0（排队/登录）走不确定态动画。 */
  .we-picker__card-prog {
    position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
    z-index: 3; width: 78%; max-width: 160px;
    display: flex; flex-direction: column; align-items: center; gap: 4px;
    padding: 6px 10px; border-radius: 12px;
    background: rgba(20, 22, 28, 0.72);
    -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px);
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
    pointer-events: none;
  }
  .we-picker__card-prog-bar {
    position: relative; width: 100%; height: 6px; border-radius: 999px;
    background: rgba(255, 255, 255, 0.22); overflow: hidden;
  }
  .we-picker__card-prog-fill {
    position: absolute; inset: 0 auto 0 0; height: 100%; width: 0;
    border-radius: 999px; background: var(--we-accent, #4f8cff);
    transition: width 0.35s ease;
  }
  .we-picker__card-prog--indet .we-picker__card-prog-fill {
    width: 40% !important;
    animation: we-prog-slide 1.1s ease-in-out infinite;
  }
  .we-picker__card-prog-label {
    font-size: 11px; line-height: 1; color: #fff; white-space: nowrap;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
  }
  @keyframes we-prog-slide {
    0% { left: -40%; }
    100% { left: 100%; }
  }
  .we-picker__card img {
    position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: cover; display: block;
    /* 加载淡入（onLoad 置 opacity:1）+ hover 微放大（合成器属性）。 */
    opacity: 0;
    transition:
      opacity var(--we-dur, 200ms) ease,
      transform 300ms var(--we-ease, ease);
  }
  /* hover 缩略图缓放大 —— 仅非 CD 架模式（CD 架是卡片整体 scale，叠加会双重放大）。 */
  .we-picker:not([data-we-cards="classic"]) .we-picker__card:hover img,
  .we-picker__modal:not([data-we-cards="classic"]) .we-picker__card:hover img {
    transform: scale(1.06);
  }
  /* 编辑器卡片 / 黑胶封面同样加载淡入。 */
  .we-picker__editor-card img, .we-vinyl__cover img {
    opacity: 0;
    transition: opacity var(--we-dur, 200ms) ease;
  }
  /* Classic — "CD 架" (CD-rack) card style: cards stack like CD jewel cases
     on a rack. Each row strongly overlaps the row ABOVE it (the lower card's
     top covers roughly half of the upper card's bottom — vertical only, never
     horizontal), with a soft drop shadow for shelf depth. Hovering scales the
     card up and brings it to the front. Opt-in via the 卡片样式 switch. The
     modal is PORTALLED onto <body>, so the attribute is scoped on BOTH the
     settings root and the modal element. The grid gets extra bottom padding
     so the last row's overlap is not clipped. */
  .we-picker[data-we-cards="classic"] .we-picker__grid,
  .we-picker__modal[data-we-cards="classic"] .we-picker__grid {
    /* Compact CD-rack columns: ~7 cards per row at modal width. 两侧留出
       8px 让位列：最左/最右列 hover 放大 12%（≈6px/侧）时在让位区内展开，
       不触碰溢出边界、不被 clip 裁掉。 */
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
    padding: 2px 8px 42px;
  }
  .we-picker[data-we-cards="classic"] .we-picker__editor-grid,
  .we-picker__modal[data-we-cards="classic"] .we-picker__editor-grid {
    grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
  }
  .we-picker[data-we-cards="classic"] .we-picker__card,
  .we-picker__modal[data-we-cards="classic"] .we-picker__card {
    position: relative; width: 100%; padding: 0; cursor: pointer;
    height: auto; aspect-ratio: 16 / 9; display: block; overflow: hidden;
    margin-bottom: -36px;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    border-radius: 8px;
    background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.15));
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
    transition: transform 120ms ease, box-shadow 120ms ease;
  }
  .we-picker[data-we-cards="classic"] .we-picker__card:hover,
  .we-picker__modal[data-we-cards="classic"] .we-picker__card:hover {
    transform: scale(1.12);
    z-index: 10;
    box-shadow: 0 14px 28px rgba(0, 0, 0, 0.5);
  }
  .we-picker[data-we-cards="classic"] .we-picker__card img,
  .we-picker__modal[data-we-cards="classic"] .we-picker__card img {
    position: static; width: 100%; height: 100%; object-fit: cover; display: block;
  }
  .we-picker[data-we-cards="classic"] .we-picker__editor-card,
  .we-picker__modal[data-we-cards="classic"] .we-picker__editor-card {
    position: relative; width: 100%; padding: 0; cursor: pointer;
    height: auto; aspect-ratio: 16 / 10; display: block; overflow: hidden;
    margin-bottom: -30px;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    border-radius: 6px;
    background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.15));
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
    transition: transform 120ms ease, box-shadow 120ms ease;
  }
  .we-picker[data-we-cards="classic"] .we-picker__editor-card:hover,
  .we-picker__modal[data-we-cards="classic"] .we-picker__editor-card:hover {
    transform: scale(1.1);
    z-index: 10;
    box-shadow: 0 12px 24px rgba(0, 0, 0, 0.5);
  }
  .we-picker[data-we-cards="classic"] .we-picker__editor-card img,
  .we-picker__modal[data-we-cards="classic"] .we-picker__editor-card img {
    position: static; width: 100%; height: 100%; object-fit: cover; display: block;
  }
  .we-picker__card--selected {
    outline: 2px solid var(--we-accent, #4f8cff);
    outline-offset: -2px;
    /* 选中即"发光"：accent 色柔光晕，比裸描边更读得出"当前"。 */
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--we-accent, #4f8cff) 45%, transparent),
      0 4px 16px color-mix(in srgb, var(--we-accent, #4f8cff) 30%, transparent);
  }
  .we-picker__card-close {
    position: absolute; inset: 0;
    display: flex; align-items: center; justify-content: center;
    font-size: var(--we-fs-body, 12px); color: var(--dsw-alias-label-secondary, #888);
  }
  .we-picker__card-title {
    position: absolute; left: 0; right: 0; bottom: 0; padding: 3px 6px;
    font-size: var(--we-fs-caption, 11px); line-height: 1.25; color: #fff;
    background: linear-gradient(transparent, rgba(0, 0, 0, 0.75));
    text-overflow: ellipsis; white-space: nowrap; overflow: hidden;
  }
  /* 工坊卡订阅数副行：标题上方的小字（Steam 当前订阅人数，不是历史下载总量；只画图标 + 数字）。
     落在标题的底部渐变条上半区，靠阴影保证深色封面下可读；缺失数据时整行不渲染。 */
  .we-picker__card-sub {
    position: absolute; left: 6px; bottom: 16px; z-index: 2;
    max-width: calc(100% - 12px);
    font-size: 9.5px; line-height: 1.25; color: rgba(255, 255, 255, 0.95);
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    pointer-events: none;
  }
  /* Scene-wallpaper "实时帧" badge — top-right under the hide button.
     作用域钉在**缩略图卡片**里：卡头的可播放计数徽标（.we-picker__card-head 下）
     同名，不能被这条 absolute 角标规则盖掉（那一枚走 .we-picker__card-badge 的基样式，行内计数）。 */
  .we-picker__card .we-picker__card-badge {
    position: absolute; top: 5px; right: 5px; z-index: 1;
    display: inline-flex; align-items: center; box-sizing: border-box;
    height: 17px; padding: 0 5px; font-size: 9.5px; font-weight: 500; line-height: 1;
    border: 1px solid rgba(255, 255, 255, 0.22); border-radius: 4px; color: #fff;
    background: rgba(30, 90, 160, 0.88); white-space: nowrap;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  }
  .we-picker__card-placeholder {
    position: absolute; inset: 0;
    display: flex; align-items: center; justify-content: center;
    font-size: var(--we-fs-caption, 11px); opacity: 0.6;
  }
  /* 离屏骨架（虚拟滚动窗口外缓冲卡）：只画同尺寸底块、不挂 img src（不触发解码与显存），
     滚进视口内核后重测再换成图片。 */
  .we-picker__card-skeleton {
    position: absolute; inset: 0;
    background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.2));
  }
  /* 卡片顶部角标横向排列容器：类型 + 来源并排靠左、运行态靠右，窄卡自动折行不叠字；
     不再把两枚角标上下硬堆占掉半张卡，也保证黑色封面下类型徽标边框清晰可读。 */
  .we-picker__card-tags {
    position: absolute; top: 5px; left: 5px; right: 5px; z-index: 2;
    display: flex; align-items: center; flex-wrap: wrap; gap: 4px;
    pointer-events: none;
  }
  .we-picker__card-type {
    position: absolute; top: 5px; left: 5px; z-index: 2;
    display: inline-flex; align-items: center; box-sizing: border-box;
    height: 17px; padding: 0 5px; font-size: 9.5px; font-weight: 500; line-height: 1;
    border-radius: 4px; color: #fff; white-space: nowrap;
    background: rgba(18, 22, 30, 0.84);
    border: 1px solid rgba(255, 255, 255, 0.24);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
    text-shadow: 0 1px 1px rgba(0, 0, 0, 0.35);
    pointer-events: none;
  }
  .we-picker__card-source {
    position: absolute; top: 5px; left: 5px; z-index: 2;
    display: inline-flex; align-items: center; box-sizing: border-box;
    height: 17px; padding: 0 5px; font-size: 9.5px; font-weight: 500; line-height: 1;
    border-radius: 4px; color: #fff; white-space: nowrap;
    border: 1px solid rgba(255, 255, 255, 0.24);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
    text-shadow: 0 1px 1px rgba(0, 0, 0, 0.35);
    pointer-events: none;
  }
  .we-picker__card-tags > .we-picker__card-type,
  .we-picker__card-tags > .we-picker__card-source,
  .we-picker__card-tags > .we-picker__card-badge {
    position: static;
  }
  .we-picker__card-tags > .we-picker__card-badge {
    margin-left: auto;
  }
  .we-picker__card:hover .we-picker__card-tags > .we-picker__card-badge,
  .we-picker__card:focus-within .we-picker__card-tags > .we-picker__card-badge {
    visibility: hidden;
  }
  /* 四类来源各给一个实心底色（白字对比度均 ≥ 4.5:1）：
     本地文件=蓝灰、工坊·本插件=绿、工坊·Steam=蓝、WE 内置=琥珀。 */
  .we-picker__card-source--import { background: rgba(61, 74, 92, 0.95); }
  .we-picker__card-source--download { background: rgba(39, 103, 76, 0.95); }
  .we-picker__card-source--steam { background: rgba(42, 86, 143, 0.95); }
  .we-picker__card-source--we { background: rgba(125, 82, 38, 0.95); }

  /* Per-card "hide" button (soft delete) — top-right overlay. 默认隐去，
     hover / 键盘聚焦（focus-within）时浮现：网格不常驻一层噪声按钮。 */
  .we-picker__card-hide, .we-picker__card-del {
    position: absolute; top: 4px; right: 4px; z-index: 2;
    padding: 2px 7px; font-size: 10px; line-height: 1.45;
    border: 0; border-radius: 4px; cursor: pointer;
    background: rgba(0, 0, 0, 0.6); color: #fff;
    opacity: 0;
  }
  /* 删除按钮靠左一格（隐藏仍在最右）：两个都是 hover 才浮现的叠层按钮。 */
  .we-picker__card-del { right: 52px; }
  .we-picker__card:hover .we-picker__card-hide,
  .we-picker__card:focus-within .we-picker__card-hide,
  .we-picker__card:hover .we-picker__card-del,
  .we-picker__card:focus-within .we-picker__card-del { opacity: 1; }
  .we-picker__card-hide:hover, .we-picker__card-del:hover { background: rgba(190, 50, 50, 0.9); }
  /* Batch-mode selection check — top-left overlay. */
  .we-picker__card-check {
    position: absolute; top: 4px; left: 4px; z-index: 2;
    width: 18px; height: 18px; border-radius: 4px;
    background: rgba(0, 0, 0, 0.6); color: #fff;
    font-size: 12px; line-height: 18px; text-align: center;
  }
  /* 批量勾选高亮：独立的 --checked class（勾选 ≠ 当前播放的 --selected）。 */
  .we-picker__card--checked {
    outline: 2px solid var(--we-accent, #4f8cff);
    outline-offset: -2px;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--we-accent, #4f8cff) 45%, transparent),
      0 4px 16px color-mix(in srgb, var(--we-accent, #4f8cff) 30%, transparent);
  }
  .we-picker__card--checked .we-picker__card-check {
    background: var(--we-accent, #4f8cff);
  }
  /* Hidden wallpapers view: dimmed cards. */
  .we-picker__card--hidden { opacity: 0.78; }
  .we-picker__card--hidden .we-picker__card-title {
    background: linear-gradient(transparent, rgba(0, 0, 0, 0.78));
  }
  /* Batch-action bar. */
  .we-picker__batch-bar {
    padding: 4px 6px; border-radius: 6px;
    border: 1px dashed var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
  }
  /* Current-wallpaper summary (replaces the inline grid in settings). */
  .we-picker__summary {
    flex: 1; min-width: 0;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font-size: var(--we-fs-body, 12px); opacity: 0.85;
  }
  /* ── 壁纸库下钻视图 ────────────────────────────────────────────────────────
     116 个按层级/相邻关系绑定的 .we-picker__* 选择器不许漂，「modal」只剩类名。
     视觉上就是页签面板的就地内容：无自身边框/底色/阴影/滚动 —— 整页由设置对话框的
     内容列滚动。 */
  .we-picker__modal {
    display: flex; flex-direction: column; gap: 10px;
    /* 换入动画与页签一致（该节点在 pickerOpen 翻转时新挂载，动画自然会跑）。 */
    animation: we-tab-in 180ms var(--we-ease, cubic-bezier(0.16, 1, 0.3, 1));
  }
  .we-picker__modal-head {
    display: flex; align-items: center; justify-content: space-between;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
  }
  .we-picker__modal-title { font-weight: 600; font-size: var(--we-fs-title, 15px); }
  .we-picker__modal-tabs { display: flex; gap: 6px; }
  .we-picker__tab {
    flex: 1; padding: 0; text-align: center; font-size: var(--we-fs-body, 12px); cursor: pointer;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    border-radius: 6px; background: transparent;
    color: var(--dsw-alias-label-secondary, #888);
  }
  .we-picker__tab--active {
    background: var(--we-accent, #4f8cff);
    border-color: var(--we-accent, #4f8cff);
    /* 墨随 accent 亮度选（同款：亮 accent 上写死白字不可读）。 */
    color: var(--we-accent-ink, #fff);
  }
  .we-picker__modal-body {
    display: flex; flex-direction: column; gap: 8px;
    /* 卡片 hover 放大的横向溢出裁切；纵向滚动交给设置页内容列（本层只裁横轴）。 */
    overflow-x: hidden; /* fallback：老旧内核不认识 clip 时的平替 */
    overflow-x: clip;
  }
  /* 网格高度放开（沿用弹框时代的规则：不设内部 280px 滚动，随内容生长）。 */
  .we-picker__modal-body .we-picker__grid { max-height: none; }
  /* 库视图虚拟滚动的占位行（picker-modal 的 renderVSpacer）：撑出未渲染部分的高度。
     网格里必须 grid-column 全跨整行，否则会占一个卡位把可见卡片挤错行。行高常量
     PICKER_CARD_H / PICKER_CARD_GAP 在 src/picker/picker-modal.js 顶层，两边必须同步改。 */
  .we-picker__vspacer { width: 100%; pointer-events: none; }
  .we-picker__grid .we-picker__vspacer { grid-column: 1 / -1; }
  .we-picker__modal-foot { display: flex; align-items: center; justify-content: space-between; }
  /* Custom-upload section. */
  .we-picker__uploads {
    display: flex; flex-direction: column; gap: 6px;
    padding: 10px; border-radius: 10px;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.26));
    background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.05));
  }
  .we-picker__file { flex: 1; min-width: 0; max-width: 260px; font-size: var(--we-fs-body, 12px); }
  .we-picker__uploads-list {
    display: flex; flex-direction: column; gap: 4px; max-height: 150px; overflow-y: auto;
  }
  .we-picker__uploads-item {
    display: flex; align-items: center; gap: 8px;
    padding: 3px 6px; border-radius: 6px;
    background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.12));
  }
  .we-picker__uploads-name {
    flex: 1; min-width: 0;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font-size: var(--we-fs-body, 12px);
  }
  .we-picker__uploads-path {
    flex: 1; min-width: 0;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font-size: var(--we-fs-caption, 11px); opacity: 0.85;
  }
  /* ── 目录浏览器（缓存位置「更改」弹出的面板）：宿主列目录，点行进入、地址栏可手输。
     只读既有令牌（本块不声明任何 --dsw-* 变量，令牌契约白名单不动）。 ── */
  .we-dirpick {
    display: flex; flex-direction: column; gap: 6px;
    padding: 8px; border-radius: 10px;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.26));
    background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.05));
  }
  .we-dirpick__bar { display: flex; gap: 6px; }
  .we-dirpick__path { flex: 1; min-width: 0; font-size: var(--we-fs-body, 12px); }
  .we-dirpick__chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .we-dirpick__chip { height: 24px; padding: 0 10px; font-size: var(--we-fs-caption, 11px); }
  .we-dirpick__list {
    display: flex; flex-direction: column; gap: 2px;
    max-height: 180px; overflow-y: auto;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
    border-radius: 8px; padding: 3px;
  }
  .we-dirpick__item {
    /* **flex: none** 是这条规则里最重要的一句：列表是纵向 flex 容器且 max-height 180px，
       目录一多（D:\ 实测 119 项）默认的 flex-shrink 会把每行压到只剩上下 padding
       （8px 高），13px 的文字被 overflow:hidden 裁成一条细缝 —— 用户看到的正是
       「列表看着有内容、每一行却什么都读不到」。行高必须钉死为内容高。 */
    flex: none;
    display: block; width: 100%; text-align: left; cursor: pointer;
    padding: 4px 8px; border: 0; border-radius: 6px;
    /* 墨色**直接吃宿主系统令牌**（用户口径：跟随 DSH 的系统设置）—— 与同一面板里
       可见的 chips / 标签同族，条目永远跟面板其它文字同色，不单走一条会变黑的链。
       字体也用 font 简写从面板继承（button 的 UA 字体不继承，chips 同款做法）。 */
    color: var(--dsw-alias-label-primary, var(--we-ink, inherit));
    font: inherit; font-size: var(--we-fs-body, 12px);
    /* 行底淡染：任何令牌环境下「行」本身都找得到（文字若仍异常，行不会整体隐形）。 */
    background: rgba(128, 128, 128, 0.08);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .we-dirpick__item:hover { background: var(--we-hover-bg, rgba(128, 128, 128, 0.16)); }
  .we-dirpick__empty { font-size: var(--we-fs-body, 12px); opacity: 0.7; padding: 6px 8px; }
  .we-dirpick__foot { display: flex; align-items: center; gap: 6px; }
  .we-dirpick__sel {
    flex: 1; min-width: 0;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  /* Segmented-control family: the playback-rate control (video wallpapers only) and the
     frame-rate-cap tier row in the 效果 tab both wrap their buttons in .we-picker__seg. */
  .we-picker__seg { display: flex; gap: 4px; flex: 1; min-width: 0; }
  .we-picker__rate {
    /* basis 用 auto 而不是 0：flex-basis:0 的项在换行计算里按 0 宽参与，11 个键
       会全挤在同一行、各自压到几像素。auto 让换行先看见每键的内容宽，再由父级分配剩余。 */
    flex: 1 1 auto; min-width: 56px; height: var(--we-ui-h, 30px); padding: 0 8px; text-align: center;
    font-size: var(--we-fs-body, 12px); font-weight: 500;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    border-radius: var(--we-ui-radius, 8px); background: transparent; cursor: pointer;
    color: var(--we-ink-2, rgba(128, 128, 128, 0.9));
  }
  .we-picker__rate + .we-picker__rate { margin-left: 0; }
  .we-picker__rate--active {
    background: var(--we-accent, #4f8cff);
    border-color: var(--we-accent, #4f8cff);
    color: var(--we-accent-ink, #fff);
    font-weight: 600;
  }
  /* Rotation group editor thumbnail grid. */
  .we-picker__editor-grid {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    gap: 6px; max-height: 220px; overflow-y: auto; padding: 2px;
    /* 同主网格：CD 架 hover 放大不得撑出水平滚动条（防震荡）。 */
    overflow-x: hidden; /* fallback：老旧内核不认识 clip 时的平替 */
    overflow-x: clip;
    scrollbar-gutter: stable;
  }
  .we-picker__editor-card {
    position: relative; height: 80px; padding: 0; cursor: pointer;
    display: block; overflow: hidden;
    border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
    border-radius: 6px;
    background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.15));
  }
  .we-picker__editor-card img {
    position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: cover; display: block;
  }
  .we-picker__editor-card--checked {
    outline: 2px solid var(--we-accent, #4f8cff);
    outline-offset: -2px;
  }
  .we-picker__editor-check {
    position: absolute; top: 4px; left: 4px; width: 18px; height: 18px;
    border-radius: 4px; background: rgba(0, 0, 0, 0.55); color: #fff;
    font-size: 12px; line-height: 18px; text-align: center;
  }

`;

export { CSS_PANEL };
