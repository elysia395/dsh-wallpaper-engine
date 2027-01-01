/**
 * glass-css.js —— 玻璃样式表（随 glass 子包发布的 CSS 模板 CSS_GLASS）。
 *
 * 本文件只导出一个模板字符串 CSS_GLASS；注入在 packages/glass/src/client.js 的
 * ensureGlassCss()：求值期写一个独立的 <style data-plugin-css> 标签。主 bundle 先求值、
 * 本包后求值 ⇒ 本 sheet 排在主包 sheet **之后**（回退块压配方、配方压令牌映射）；
 * 玻璃行停用 ⇒ 本 bundle 不加载 ⇒ sheet 整体消失 = 宿主回原生。
 *
 * 规则顺序即层叠契约（改顺序 = 改层叠）：
 *   可读性下限常量 → body 变量（地板 / follow-tint / 釉光）→ 页面玻璃总锚点（--dsw-* 令牌映射
 *   + markdown 家族）→ mica 近不透明接管 → iOS 液态玻璃（对话区 / 思考块 / composer / 轨迹 /
 *   吸顶条 / 正文原生挡）→ 左栏 / 四角圆角 / 标题栏 / better-sidebar / 官方右栏 / 内容面 →
 *   declared 面 + 设置整窗玻璃 + 插件源浮层霜 → 软件渲染回退 → 侧栏全透明。
 *
 * 拼装契约：守卫的 cssBodyOf 按「主产物 + 玻璃产物」双工件拼接读取，顺序 = 本文件在玻璃包
 * 配方 inline[] 里的位置。浏览器安全、纯数据、无顶层副作用（注入在入口）。
 *
 * 消息热路径的 :has() 由 glass-hot-dom.js 的 data-we-* 镜像替代；其余 :has() 的去留理由
 * 见该文件头注释。
 */
// ── 文字面可读性下限（READABILITY_FLOOR / READABILITY_FLOOR_DARK）
//
// 玻璃可以把壁纸调淡，但文字必须可读。做法是给承载文字的面再垫一层按主题的染色地板：
//   color-mix(in srgb, <主题底色> floor%, <原玻璃色 @ 原 alpha> (1-floor)%)
// 有效覆盖 = floor + a·(1−floor) ≥ floor —— 滑杆只能改 tint 的 alpha（另一项权重），
// 削弱不了 floor；floor 之上仍是原玻璃配方。
//
// 为什么不用 max() 钳 tint 的 alpha：暗主题的 tint 是白色釉，压到最亮壁纸像素上时
// 任意 alpha 都合成到白 ⇒ 白字对比度仍是 1:1；浅主题若靠钳 alpha，得钳到 0.44 以上
// （高于滑杆上限 0.25），滑杆会被压平。主题-地板层同时解决明暗两档，又保留了滑杆。
//
// 两个 floor 取自实测网格（test/verify-readability.mjs 复算同一张表）：
//   浅色 0.44194 → 0.45，最坏 4.63:1；深色 0.58136 → 0.59，最坏 4.63:1。
// floor 与「壁纸透明度」独立（不读 --we-wallpaper-opacity，它只作用于 .we-layer）；
// 数值经模板插值注入下方 CSS，样式表与这里的常量不会漂移。
const READABILITY_FLOOR = 0.45;
const READABILITY_FLOOR_DARK = 0.59;

const CSS_GLASS = `

  /* ── 文字面可读性下限：floor 的唯一来源是 JS 的 READABILITY_FLOOR 注释，
     这里只说明用法 —— 每个承载文字的面用 color-mix 把「主题底色 @floor」压在
     「原玻璃色 @ 原 alpha」之上；floor 不随滑杆变。floor 变量与染色地板见下方 body 块。 */
  /* 染色地板：--we-readability-base 是玻璃色经亮度钳制后的按主题版本
     （effects.js 的 weClampSurfaceColor 计算、--we-surface-tint-* 注入）
      —— 色相跟随用户选择，亮度钳制保住 ≥4.5:1 正文判据。未写入时回落原值。
      玻璃保真度（glassFidelity）：取值来自当前 profile（新装为作者预设），
      DEFAULTS 是缺键/非法回退与重置基线。--we-readability-floor = floor 常量
      × --we-glass-fidelity（glass-layer.js 注入 0–1；未写入时走下面 var() 的
      CSS 回退，不是设置默认）。拉低保真度 = 地板覆盖度同比例减薄 + 釉色向用户
      原色回退（回退在 effects.js 的 weClampSurfaceColor 第三参），颜色更贴用户
      原色、正文可读性让位 —— 这是唯一的权衡旋钮。 */
  body {
    --we-readability-floor-base: ${READABILITY_FLOOR};
    --we-readability-floor: calc(var(--we-readability-floor-base) * var(--we-glass-fidelity, 1));
    --we-readability-base: var(--we-surface-tint-light, #ffffff);
    /* 对话栏专属的一对（独立保真度旋钮 chatGlassFidelity）：**只**被对话栏的框架
       玻璃面消费 —— 气泡（--dsw-specific-bubble）与输入卡片（--dsw-specific-input-major，
       含读同一 token 的工具弹卡）。正文里的 markdown 内容面（代码块 / 行内代码 /
       标签 / 引用）**不**跟本旋钮：它们是内容渲染面，与侧边栏一起跟全局保真度
       （代码块不和输入框一起）。未写入时走下面 var() 的 CSS 回退；正常继承
       由 glass.js 的 glassValue 解析。 */
    --we-chat-readability-floor: calc(var(--we-readability-floor-base) * var(--we-chat-glass-fidelity, 1));
    --we-chat-readability-base: var(--we-chat-surface-tint-light, #ffffff);
    /* ⚠️ 这两条必须排在 --we-readability-base **之后**：verify-readability 的 F1c 按
       "floor 紧跟 base" 的正则取这两条声明（插在中间会让整条可读性网格读到 null）。
       侧栏「跟随全局」用的玻璃色：与其余面板**同一个**按主题钳制后的染色地板值 ——
       内联写死会盖掉"按主题"，所以由样式表给；effects 里只写 var(--we-follow-tint)。
       侧栏的釉（镜面渐变三档）也收在这里：原生左栏与 dsh-better-sidebar 两侧栏共用同一道，
       否则"跟随全局"之后两侧栏仍会差一层白釉。 */
    --we-follow-tint: var(--we-surface-tint-light, #ffffff);
    /* 镜面高光强度（glassSheenStrength）：强度取自当前 profile（新装为作者预设，
       DEFAULTS 是缺键/非法回退与重置基线）；三档都乘同一个系数（100% ⇒ 1 =
       接线前现状；0 ⇒ 全零，只留底与霜）。侧栏那条派生通道在 glass.js 的写入点
       乘同一个变量，两组合起来才是"一个旋钮管全部釉光"。 */
    --we-panel-sheen-a: calc(0.10 * var(--we-sheen-scale, 1));
    --we-panel-sheen-b: calc(0.03 * var(--we-sheen-scale, 1));
    --we-panel-sheen-c: calc(0.05 * var(--we-sheen-scale, 1));
  }
  body[data-ds-dark-theme] {
    --we-readability-floor-base: ${READABILITY_FLOOR_DARK};
    --we-readability-floor: calc(var(--we-readability-floor-base) * var(--we-glass-fidelity, 1));
    --we-readability-base: var(--we-surface-tint-dark, #0d1524);
    --we-chat-readability-floor: calc(var(--we-readability-floor-base) * var(--we-chat-glass-fidelity, 1));
    --we-chat-readability-base: var(--we-chat-surface-tint-dark, #0d1524);
    --we-follow-tint: var(--we-surface-tint-dark, #0d1524);
    /* 暗档同样是"档值 × 同一个系数"，与浅档逐条同形。 */
    --we-panel-sheen-a: calc(0.07 * var(--we-sheen-scale, 1));
    --we-panel-sheen-b: calc(0.02 * var(--we-sheen-scale, 1));
    --we-panel-sheen-c: calc(0.03 * var(--we-sheen-scale, 1));
  }

  /* ── 页面玻璃总锚点（data-we-glass-page）——**与有没有壁纸无关** ───────────────────────────
     由 packages/glass/src/glass.js 恒挂（插件启用即挂，与 data-we-glass-chat / -window / -floaters
     同族）。壁纸只是玻璃的**背景来源**之一，不是玻璃的前提：没有壁纸时玻璃面照旧
     拿到地板色 / 霜 / 釉光 / 发丝边，压在宿主自己的基色与内容之上（「页面玻璃效果不设置壁纸也要生效」）。
     ⚠️ 本锚点**不**等于 data-we-wallpaper：后者是"页面让开、露出壁纸层"，前者是
     "玻璃配方生效"。两者正交 —— 壁纸在场时同时成立，无壁纸时只有本锚点。
     */
  body[data-we-glass-page] {
    /* ── 表面令牌——在**令牌源头**接管，不逐面补选择器 ─────────────────────────────────────────
       宿主的对话框 / 面板 / 抬高按钮面读的都是别名层：--dsw-alias-bg-layer-1/2/3 是
       面板梯度（浅色三层同为白；深色 bluish-875/850/800 逐层抬亮），
       --dsw-alias-button-elevated-fill 是「抬高按钮」的实色（侧栏「新建会话」、
       工作区重命名输入框 —— 上游 报的那类没玻璃的按钮）。它们保持宿主实色时，
       壁纸既透不出来、也没有自己的模糊，只有设置窗口那三档被接管过。
       这里套用**与设置窗口同一张配方表**：主题底色压可读性下限 + --we-surface-tint-light/dark
       按 --we-glass-alpha 混合，三档沿用 0.9 / 1.0 / 1.1 的层权重，抬高按钮再高半档
       （深色主题下必须比 layer-3 更亮，否则按钮与容器压平成同一块玻璃）。于是
       玻璃透明度 / 玻璃颜色 对 harness 自带的面同样生效，无需知道任何 CSS 模块哈希。
       代码块家族（--dsw-alias-markdown-code-block(-banner)）与行内代码 / 标签 / 分段
       同属下面「markdown 代码块 / 行内代码」那段映射 —— 裁定档案 harness-ui-surfaces.json 同源。
       ⚠️ 作用域是**整个页面玻璃锚点**，不是聊天流：宿主自己的侧栏按钮、右栏页签栏、
       设置窗内的卡片都读这一族令牌。不要收窄成 :where([data-chat-flow]) —— 那些面会
        全部退回宿主实底（用户原话：「这些我用红色矩形框选的类型的组件的玻璃效果又丢失了」）。第三方插件的可读性
       由每条 color-mix 里的 --we-readability-floor 兜住，不是"无下限透明"。 */
    --dsw-alias-bg-layer-1: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.5) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-layer-2: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.5) * 1.0 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-layer-3: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.5) * 1.1 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-button-elevated-fill: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.5) * 1.15 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    /* ── 全表面玻璃：其余会画实色面的别名令牌 ────────────────────────────────────
       覆盖壳层**其余**能画出实色面的别名 token（浮起按钮、弹层、工具条、引用块、
       占位图…），治的是「个别面仍是突兀实色块」。层权重按角色分档，但**每条都包上
       可读性下限**（裸 rgba 在花壁纸上会把菜单文字直接露给壁纸）。
       语义状态色（button-info-fill 等）与 accent 系**保持宿主原生**。 */
    --dsw-alias-bg-overlay: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.5) * 1.3 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-module-platform: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.5) * 1.15 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-multi-select: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.5) * 1.2 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-button-floating-fill: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.5) * 1.1 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-button-ghost-active-fill: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.5) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-button-tool-bar-fill: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.5) * 1.0 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-interactive-bg-active: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.5) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-interactive-bg-hover-solid: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.5) * 1.0 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-markdown-citation: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-light, 255, 255, 255), calc(var(--we-glass-alpha, 0.15) * 0.9)) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-markdown-placeholder: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-light, 255, 255, 255), calc(var(--we-glass-alpha, 0.15) * 1.1)) calc((1 - var(--we-readability-floor)) * 100%));
    /* ── markdown 代码块 / 行内代码（"重点文字"）的底：与气泡**同一张配方表**。
       把底**纳入同一条可读性下限**（不能只做透明化：代码块底是 shiki 固定配色的画布，
       直接透出壁纸会让注释 / 字符串掉到不可读的对比）：
       底 = 主题底色@下限 + 玻璃色@玻璃透明度，而 shiki 的**前景色一个都不动** ——
       玻璃感进来了，最坏情况的对比仍由下限兜住（与气泡 / 输入卡片逐字同一条公式；
       下限的数学与实测见 test/verify-readability.mjs 的文件头）。
       ⚠️ 宿主这几条别名不是层令牌的派生（实测是 --dsw-static-neutral-bluish-50/900
       这类**静态**调色板），"映射层令牌"那条路对它们无效，两者不重叠。
       层权重：**代码块与标题条 = 气泡那一档（0.8 / 0.4）**（用户要的就是"和对话框一样"）；
       **行内代码 / 标签 / 未选中的分段 = 高一档（1.0 / 0.5）** —— 小色块要"比底稍亮"
       才留得住"这是一枚 chip"的读法（与抬高按钮高半档同一条层权重规矩）。 */
    --dsw-alias-markdown-code-block: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-light, 255, 255, 255), calc(var(--we-glass-alpha, 0.15) * 0.8)) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-markdown-code-block-banner: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-light, 255, 255, 255), calc(var(--we-glass-alpha, 0.15) * 0.8)) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-markdown-inline-code: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-light, 255, 255, 255), var(--we-glass-alpha, 0.15)) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-markdown-tag: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-light, 255, 255, 255), var(--we-glass-alpha, 0.15)) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-markdown-code-segment-unselected: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-light, 255, 255, 255), var(--we-glass-alpha, 0.15)) calc((1 - var(--we-readability-floor)) * 100%));
    /* 选中的分段（代码卡的多文件页签）：**再高一档（1.15，与抬高按钮同档）** ——
       选中态靠"比未选中的那枚更亮"读出来，而不是靠回到实色（实色在这张玻璃卡上像一块白板）。 */
    --dsw-alias-markdown-code-segment-selected: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-light, 255, 255, 255), calc(var(--we-glass-alpha, 0.15) * 1.15)) calc((1 - var(--we-readability-floor)) * 100%));
    /* 边框强调：中性灰，明暗两档都能读；alpha 由「边框」滑杆经 --we-border-alpha 驱动。 */
    --dsw-alias-border-l1: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
    --dsw-alias-border-l2: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
    --dsw-alias-border-l2-darkmode-thin: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
    /* l3/l4 必须纳入「边框」滑杆（宿主用它们画次级/浮层描边）⇒ 否则滑杆只“管到一部分边框”。 */
    --dsw-alias-border-l3: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
    --dsw-alias-border-l4: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
  }
  /* 宿主把设计令牌样式表（design-platform.css）当插件样式插在 <head> 里、排在本表之后：
     暗色下它的 body[data-ds-dark-theme] 规则（同特异度 0,1,1，文档序更后）会重新把
     外壳 / 侧栏 / 边框涂成不透明深色 ⇒ 壁纸被盖住。所以把透明化 + 边框强调的覆写
     在高特异度暗色选择器（0,2,1）下再写一遍 —— 不依赖样式表顺序，壁纸始终赢。 */

  /* 深色档的**页面玻璃**映射：与上面那块逐条同形（同一张配方表、同一组层权重），
     只有未写入时的 CSS 回退玻璃色不同：深色玻璃底色是深海军蓝。 */
  body[data-ds-dark-theme][data-we-glass-page] {
    /* 与浅色孪生同口径（宿主深色原值 50%）。 */
    --dsw-alias-bg-mask-1: rgba(0, 0, 0, calc(0.5 * var(--we-mask-strength, 1)));
    --dsw-alias-bg-layer-1: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.5) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-layer-2: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.5) * 1.0 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-layer-3: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.5) * 1.1 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-button-elevated-fill: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.5) * 1.15 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    /* 全表面玻璃的深色档（与浅色逐条同形；层权重见浅色块的注释）。 */
    --dsw-alias-bg-overlay: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.5) * 1.3 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-module-platform: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.5) * 1.15 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-multi-select: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.5) * 1.2 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-button-floating-fill: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.5) * 1.1 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-button-ghost-active-fill: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.5) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-button-tool-bar-fill: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.5) * 1.0 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-interactive-bg-active: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.5) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-interactive-bg-hover-solid: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.5) * 1.0 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-markdown-citation: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-dark, 13, 21, 36), calc(var(--we-glass-alpha, 0.15) * 0.9)) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-markdown-placeholder: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-dark, 13, 21, 36), calc(var(--we-glass-alpha, 0.15) * 1.1)) calc((1 - var(--we-readability-floor)) * 100%));
    /* ── markdown 代码块家族的深色档 ────────────────────────────────────────────────
       与浅色档逐条同形（公式 / 层权重逐字一致，只有 tint 换 --we-surface-tint-rgb-dark）：
       深色模式下宿主的静态黑画布会按级联赢回（浅色档 0,1,1 撞不过宿主
       body[data-ds-dark-theme] 的后置同权重规则），代码块整块黑底 ⇒ 必须在此逐条覆盖。 */
    --dsw-alias-markdown-code-block: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-dark, 13, 21, 36), calc(var(--we-glass-alpha, 0.15) * 0.8)) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-markdown-code-block-banner: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-dark, 13, 21, 36), calc(var(--we-glass-alpha, 0.15) * 0.8)) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-markdown-inline-code: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-dark, 13, 21, 36), var(--we-glass-alpha, 0.15)) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-markdown-tag: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-dark, 13, 21, 36), var(--we-glass-alpha, 0.15)) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-markdown-code-segment-unselected: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-dark, 13, 21, 36), var(--we-glass-alpha, 0.15)) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-markdown-code-segment-selected: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      rgba(var(--we-surface-tint-rgb-dark, 13, 21, 36), calc(var(--we-glass-alpha, 0.15) * 1.15)) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-border-l1: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
    --dsw-alias-border-l2: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
    --dsw-alias-border-l2-darkmode-thin: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
    /* l3/l4 必须纳入「边框」滑杆（宿主用它们画次级/浮层描边）⇒ 否则滑杆只“管到一部分边框”。 */
    --dsw-alias-border-l3: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
    --dsw-alias-border-l4: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
  }
  /* ── 浮层不吃页面玻璃那张令牌映射（漏网形态） ────────────────────────────────────────────────
     上面两处在令牌源头把面板梯度改成「底色压可读性下限 + 玻璃色」的半透明配方：对面板
     正确（背后只有壁纸），对浮层错误 —— 浮层背后是界面自己的正文，任何 < 100% 的覆盖
     都会让底下那行字透上来，表现成「两行字叠在一起」的重影。只豁免气泡那几条
     填色规则不够：令牌映射同样会命中浮层，所以这里单独给一道豁免。
     判据不能只取 role（dsh-context 只在部分浮层实例上写 role：趋势图与耗时时间轴的
     tip 都没写）⇒ 同时认浮层的命名约定。子串匹配有意不区分大小写：宿主哈希类名是
     camelCase（KZf9OG_brokenTip），只匹配 -tip 会漏；误伤面（multiply 这类）的后果
     只是令牌在它上面被重声明，只有它真拿该令牌当底才有观感差异。
     底色取 --we-panel-color（主题感知），一条规则同时覆盖深浅两主题，且与浮层文字
     （宿主与第三方都读 --dsw-alias-label-primary）维持原生配对。不要改借宿主 Tooltip
     那对专用令牌 —— 那是「深底 + 固定近白字」，浅色主题下浮层会变成黑底黑字。
     三层都要给：设置窗那组规则会把 layer-3 重声明成读 --we-settings-window-alpha
     的玻璃配方，于是拿 layer-3 当底色的第三方 tooltip（dsh-im 的 .dim-presetTooltip 等）
     在设置页里仍是半透明、提示文字与下面的正文叠字；豁免声明写在浮层元素自己身上，
     直接声明压过从对话框继承来的值。 */
  body[data-we-glass-page] [role="tooltip"],
  body[data-we-glass-page] [role="menu"],
  body[data-we-glass-page] [role="listbox"],
  body[data-we-glass-page] [class*="tip" i],
  body[data-we-glass-page] [class*="hint" i],
  body[data-we-glass-page] [class*="float" i],
  body[data-we-glass-page] [class*="popover" i],
  body[data-we-glass-page] [class*="hovercard" i],
  body[data-we-glass-page] [class*="dropdown" i],
  body[data-we-glass-page] [class*="popup" i] {
    --dsw-alias-bg-layer-1: color-mix(in srgb, var(--we-panel-color, #1e1f26) 96%, transparent);
    --dsw-alias-bg-layer-2: color-mix(in srgb, var(--we-panel-color, #1e1f26) 96%, transparent);
    --dsw-alias-bg-layer-3: color-mix(in srgb, var(--we-panel-color, #1e1f26) 96%, transparent);
  }
  /* 第二类漏网：既没有 role、类名也不含浮层约定词的面板浮层（dsh-market 的 .opPanel、
     @linxin666 插件管理器的更新面板）。判据取源码级属性优先（[data-update-panel]），
     CSS Module 名只作兜底（[class*="opPanel"]：哈希前缀随构建变，语义后缀才稳）。
     这里不给令牌、直接给不透明实底：三步探针证明选择器命中、该元素也是视觉容器，但
     令牌赋值在这两个元素上不落地（92% / 96%、带不带 !important 都试过）。浮层本来
     就不该玻璃化，实底既满足可读性又少一层不确定性 —— 别把这两条
     「优化」回令牌或 alpha 写法，否则它们会重新变透。
     [data-install-registry]（插件源 fieldset）不放进本组：它属于「浮层玻璃」面的成员，
     整面要同锚点（data-we-glass-floaters），混进来会让 verify-glass-surfaces 判红；
     它的底色归 floaters 面那条规则管（见 lib/client.js 里浮层玻璃面的注释）。 */
  body[data-we-glass-page] [data-update-panel],
  body[data-we-glass-page] [class*="opPanel" i] {
    background-color: #ffffff !important;
  }
  body[data-ds-dark-theme][data-we-glass-page] [data-update-panel],
  body[data-ds-dark-theme][data-we-glass-page] [class*="opPanel" i] {
    background-color: #1e1f26 !important;
  }

  /* ── 宿主 HoverCard 卡片（git 提交行悬停预览等）：补霜，底色仍归宿主 ─────────────────────────────
     症状（用户实测）：鼠标停在 button[data-graph-commit] 这类提交行上，弹出的详情卡
     既不是宿主原生面板、也不是玻璃，而是一块**跟着「玻璃保真度」变色的纯色板**；
     拖保真度滑杆颜色立刻变 ⇒ 它吃的是页面级玻璃令牌映射，而不是本仓任何一条浮层配方。
     真实 DOM：
       div[role="dialog"][style="position: fixed; left: …; width: 280px; z-index: 90;"]
         └ div.EKL9oq_card
     两条容易走偏的判据：
       · 按「无 role 的卡」写（:not([role]) / [class*="_portal"] > div:not([role])）
         ⇒ 外壳**带 role="dialog"**，选择器一条都不匹配；
       · ARIA 实底组能匹配外壳（它没有 _dialog 类、也没有 runtime 标记），
         但它只重声明 --dsw-alias-bg-layer-N，这张卡读的是**另一条**令牌
         ⇒ 赋值不落地，只剩「变了半点色」的中间态。
     本条的判据：外壳 role="dialog"，它**唯一的直接子 div 就是画底色的那张卡**
     （宿主自己的对话框带 _dialog 类，被 :not 排除；surface manager 认领过的面与宿主
     对话框同理排除）。取结构而不猜类名：卡片类名是 CSS Module 哈希（EKL9oq_card），
     前缀随构建变，只有 _card 后缀勉强稳定，不值得押在哈希上。
     配方与插件源浮层同档（body[data-we-glass-floaters]），但比它多一步降 alpha：
     这里就该是玻璃 ⇒ 卡片的底色仍由宿主那条（被本插件保真度映射改写过的）令牌决定，
     只把「实」改成「透」再叠霜；不要回到硬编码 96% 实底 —— 会把主题色相压掉。
     门控 = 「浮层玻璃」那一行的 body 属性（glass.js 无条件写 data-we-glass-floaters），
     但两个数值读本面自己的变量：「悬停卡玻璃」子项（登记表 id hoverCard）写出
     --we-hovercard-alpha / --we-hovercard-blur —— 跟随全局时 alpha 由全局玻璃透明度换算、
     模糊取全局雾化；打开「独立配置」后两个滑杆直接落在这张卡上。
     ⚠️ 不要借 --we-floaters-blur/-alpha：模糊能变、透明度却写死 62%，等于
        「浮层玻璃」的雾化旋钮顺手改了别人的卡（死旋钮的另一种形态），故单开一面。
     ⚠️ 底色只走 color-mix 降 alpha，别写死 #1e1f26 之类常量：色相要留在主题/保真度手里。
     ⚠️ 只挂在**卡片本身**上，别往外壳或更深的后代挂：backdrop-filter 会把元素背后的
        一切（包括卡片自己的文字）一起糊掉。选择器必须是 > div:only-of-type（只认唯一的
        直接子 div）；写成 > div 会把多子元素对话框逐个子 div 涂成色带。
     ⚠️ 排除面：:not([class*="_dialog"]) 只能排掉类名带
        dialog 的宿主 Modal，排不掉宿主其余对话框与本插件自己的浮窗。已知会被误伤的三类：
        · 本插件性能 HUD：src/extensions/ext-perf.js 的 we-perf-float 与 role="dialog"，两个直接
          子 div（__head / __grid）会各涂一层底 + 渐变 + 霜 ⇒ 用 :not(.we-perf-float) 排掉；
        · 宿主图片灯箱：div[role="dialog"]._backdrop_… > div._stage_…，类名不含 _dialog，
          带 aria-modal="true" ⇒ 用 :not([aria-modal="true"]) 排掉；
        · 宿主窄窗侧栏抽屉：role: drawer ? "dialog" : undefined + data-shortcut-modal ⇒ 排掉。
        （本段注释不能出现反引号：CSS_GLASS 是模板字符串，反引号会提前终止它。）
        三者的属性/类名都是宿主与本仓的**既有稳定钩子**（docs/TROUBLESHOOTING.md 的 ARIA 面判据
        同样用 aria-modal），不依赖哈希类名。
     ⚠️ 无模糊内核（data-we-glass-fallback）时不能只关霜：半透明无霜会把壁纸透上来压字，
       回退组把底退回不透明令牌色 + 去掉高光渐变（与插件源浮层同一政策）。 */
  body[data-we-glass-floaters] [role="dialog"]:not([class*="_dialog"]):not([data-we-surface-runtime]):not([data-we-host-dialog]):not([aria-modal="true"]):not([data-shortcut-modal]):not(.we-perf-float) > div:only-of-type {
    /* 宿主这张卡的实底必须降 alpha：实测是 rgb(72,154,161) 这类**不透明**实色，
       只补 blur 等于把霜压在实底下面，肉眼无感。色相仍取宿主浮层
       令牌 --dsw-alias-bg-overlay（受保真度映射），这里只把它按 --we-hovercard-alpha
        改成半透明（未写入时走下面 var() 的 CSS 回退）。 */
    background-color: color-mix(in srgb, var(--dsw-alias-bg-overlay, var(--we-panel-color, #1e1f26)) calc(var(--we-hovercard-alpha, 0.61) * 100%), transparent) !important;
    background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.05) 38%, rgba(255, 255, 255, 0.02)) !important;
    -webkit-backdrop-filter: blur(var(--we-hovercard-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-hovercard-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
  }
  body[data-we-glass-fallback][data-we-glass-floaters] [role="dialog"]:not([class*="_dialog"]):not([data-we-surface-runtime]):not([data-we-host-dialog]):not([aria-modal="true"]):not([data-shortcut-modal]):not(.we-perf-float) > div:only-of-type {
    /* 无模糊内核：半透明无霜会把壁纸直接透上来压字 ⇒ 底退回不透明令牌色、去掉高光渐变。 */
    background-color: var(--dsw-alias-bg-overlay, var(--we-panel-color, #1e1f26)) !important;
    background-image: none !important;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
  /* 增强模式 + Win10（无 Mica）：桌面外壳只在系统材质可用时让左侧工作区
     (.dshDesktopSidebarSurface) 保持透明（壁纸透出）；material 回退 off 时它改用
     --dsw-alias-bg-layer-1 实心绘制该区域，并把内部 sidebar 的
     --dsw-specific-sidebar-fill 也改成实心色 —— 壁纸在这里完全不生效，只剩一块与
     系统材质绑定的死底色。detectMicaSupport() 把「无 Mica」作为稳定钩子挂到
     body[data-we-mica="off"]，这里用插件自己的近不透明玻璃面接管该区域：配方与
     无 backdrop-filter 的内容面回退完全一致（主题面板色 + --we-content-surface-alpha，
      由「内容面透明度 / 内容面底色」控制（取值随当前 profile，DEFAULTS 是
      缺键/非法回退与重置基线），壁纸仍有一层微光），
     同时放行内部 fill token，让这块面重新与壁纸 + 暗化层同步。Mica 可用时该属性
     不存在，本规则不参与匹配，行为逐字节不变。
     整条规则再经 [data-we-adapter^="desktop-"] 门控：壳层材质只可能是桌面壳的
     事，原生浏览器形态（body[data-we-adapter="browser"]）不参与匹配。 */
  body[data-we-adapter^="desktop-"][data-we-mica="off"][data-we-wallpaper][data-we-glass-page]:not([data-we-shell-cutout="1"]) .dshDesktopSidebarSurface {
    --dsw-specific-sidebar-fill: transparent !important;
    background-color: color-mix(in srgb, var(--we-content-surface-color, var(--we-panel-color, #1e1f26)) max(calc(var(--we-readability-floor) * 100%), var(--we-content-surface-alpha, 88%)), transparent) !important;
  }
  /* ── iOS 液态玻璃（对话区 / 思考块 / composer / 轨迹 / 吸顶条 …） ─────────────────────────
     把不透明的对话面换成半透明玻璃。配方是「类 Apple 液态玻璃」而不是一层普通模糊：
       · 大半径模糊 + 温和的固定饱和度 + 亮度/对比度抬升，让壁纸色融成柔光而不是灰抹
         （饱和度与模糊半径解耦：见 applyEffects 的 GLASS_SATURATE，大半径不会把残留壁纸
         文字放大成彩影）；
       · 顶部加权的镜面渐变（background-image）—— 釉光才是「湿玻璃」的观感来源；
       · 浅色、低 alpha 的底（不是深色）让壁纸透上来；
       · 顶沿 1px 折射高光 + 0.5px 发丝线 + 柔和投影，做出「厚玻璃」；
       · --we-blur 驱动模糊半径（「玻璃」滑杆唯一的职责），--we-saturate 是固定材质常量 ⇒
         composer、气泡与 better-sidebar 外壳在任何半径下都是同一种液态观感。

     透明度走表面已在读的设计令牌（composer 卡片 = --dsw-specific-input-major，消息气泡 =
     --dsw-specific-bubble），不靠 class 选择器：CSS-module 类名是构建哈希，壳前端一重建就
     悄悄失效。backdrop-filter 无法写成令牌，模糊本身仍需元素选择器 —— [data-composer-card]
     是壳源码里的稳定属性，重建也在；气泡没有这个属性，退回 module-CSS 后缀约定；万一哪天
     不匹配了，气泡仍是半透明，只是没霜。两条令牌都承载文字 ⇒ 都要过可读性下限
     （composer 卡片与读 --dsw-specific-input-major 的工具弹卡）。 */
  body[data-we-glass-page] {
    --dsw-specific-input-major: color-mix(in srgb,
      var(--we-chat-readability-base) calc(var(--we-chat-readability-floor) * 100%),
      rgba(var(--we-chat-surface-tint-rgb-light, 255, 255, 255), var(--we-glass-alpha, 0.15)) calc((1 - var(--we-chat-readability-floor)) * 100%));
    --dsw-specific-bubble: color-mix(in srgb,
      var(--we-chat-readability-base) calc(var(--we-chat-readability-floor) * 100%),
      rgba(var(--we-chat-surface-tint-rgb-light, 255, 255, 255), calc(var(--we-glass-alpha, 0.15) * 0.8)) calc((1 - var(--we-chat-readability-floor)) * 100%));
  }
  body[data-ds-dark-theme][data-we-glass-page] {
    /* 下面的 ×0.4 / ×0.33 只乘在 tint 这项上；floor 保持自己的权重，暗主题不会把地板吃掉。 */
    --dsw-specific-input-major: color-mix(in srgb,
      var(--we-chat-readability-base) calc(var(--we-chat-readability-floor) * 100%),
      rgba(var(--we-chat-surface-tint-rgb-dark, 255, 255, 255), calc(var(--we-glass-alpha, 0.15) * 0.4)) calc((1 - var(--we-chat-readability-floor)) * 100%));
    --dsw-specific-bubble: color-mix(in srgb,
      var(--we-chat-readability-base) calc(var(--we-chat-readability-floor) * 100%),
      rgba(var(--we-chat-surface-tint-rgb-dark, 255, 255, 255), calc(var(--we-glass-alpha, 0.15) * 0.33)) calc((1 - var(--we-chat-readability-floor)) * 100%));
  }
  /* 对话区玻璃是显式透明的：用户 tint 的 alpha 只用一次；共享宿主令牌仍保留 floor，留给弹卡等其它面。 */
  body[data-we-glass-page] {
    --we-chat-glass-fill: rgba(var(--we-surface-tint-rgb-light, 255, 255, 255), var(--we-glass-alpha, 0.15));
    --we-capsule-glass-fill: rgba(var(--we-capsule-tint-rgb, 255, 255, 255), var(--we-inline-code-alpha, 0.10));
    --we-tool-glass-fill: rgba(var(--we-surface-tint-rgb-light, 255, 255, 255), calc(var(--we-glass-alpha, 0.15) + 0.06));
    /* 输入座位底板 --we-composer-seat-fill 不铺（见下面 seat 那段的注释），令牌不声明 ——
       不留死声明。它在 test/verify-glass-surfaces.mjs 的 REAPED_VARS 名单里，被重新消费即红。 */
    /* ① 宿主 Modal 的遮罩本来就自己画 backdrop-filter: var(--dsw-mask-blur)，
        但主题把这条令牌定义成**裸 body** 上的 none（即宿主主题本身无霜）⇒ 玻璃面板背后是
       一张没被模糊的壁纸。这里在特异度更高的 body[data-we-glass-page] 上重声明它，
       宿主自己的遮罩规则就会取到插件的霜 —— 一次覆盖该通道上的**所有**宿主浮层
       （设置对话框、图片灯箱、各类 role=dialog 面板），不必逐个选择器补。
       这是宿主**自有**的模糊通道，不是去猜它的 CSS 模块哈希。 */
    /* 宿主 Modal 遮罩浓度：100% = 宿主原值（浅色 0.24）；0% = 完全不遮。
       与 --dsw-mask-blur 同一通道：只改遮罩的黑度，不动宿主其他令牌。 */
    --dsw-alias-bg-mask-1: rgba(0, 0, 0, calc(0.24 * var(--we-mask-strength, 1)));
    --dsw-mask-blur: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    /* 滚动条拇指并入插件取色：宿主把拇指色写成四个**静态中性色**
       （浅色 neutral-200/300、深色 neutral-700/600/550），与插件的玻璃色相无关，
       压在玻璃面板上就显得突兀。这里在 body[data-we-glass-page] 上重声明底层四个
       --dsw-alias-scrollbar-* 令牌 —— 宿主各处滚动容器的局部重声明写的都是
       var(--dsw-alias-scrollbar-bg-l2) 这一层间接（自定义属性按元素解析，不是按
       声明处解析），所以一次覆盖全应用，不需要逐个锚点补，也不碰任何类名哈希。
       色阶仍沿用宿主那一级（可视性不变），只把中性色的**色相**换成用户选的玻璃
       底色；浅色下取更暗一级的静态中性色，抵掉混色带来的提亮。
       ⚠️ 权重必须 65%：40% 玻璃色 + 60% 灰阶在**深色低饱和**玻璃色（如藏青 #0d1524）
       下色相会被灰阶洗光 —— 拇指复算 ≈#525659，与宿主原生灰（neutral-600 #545557）
       不可分，等于没修。65% 让色相在任何玻璃色下都存活；亮度台阶仍由中性色锚定档决定。 */
    --dsw-alias-scrollbar-bg-l1: color-mix(in srgb, var(--we-surface-tint-light, #ffffff) 65%, var(--dsw-static-neutral-300, #d4d4d4));
    --dsw-alias-scrollbar-bg-l2: color-mix(in srgb, var(--we-surface-tint-light, #ffffff) 65%, var(--dsw-static-neutral-300, #d4d4d4));
    --dsw-alias-scrollbar-hover-l1: color-mix(in srgb, var(--we-surface-tint-light, #ffffff) 65%, var(--dsw-static-neutral-400, #a2a4a6));
    --dsw-alias-scrollbar-hover-l2: color-mix(in srgb, var(--we-surface-tint-light, #ffffff) 65%, var(--dsw-static-neutral-400, #a2a4a6));
  }
  /* 设置窗打开 ⇒ 壁纸让路（body[data-we-settings-yield]，见 src/wallpaper/settings-yield.js）：
     主力是"暂停播放 ⇒ 遮罩背后变静态帧"，这条规则是兜底 —— 万一壁纸还在动（图片 / 网页 /
     场景壁纸，或用户手动恢复了播放），1912×909 的全屏遮罩也别再按全尺寸深霜逐帧重采样。
     ⚠️ 实测（2026-12-19）：就算壁纸已暂停，1512×889 的遮罩 backdrop-filter 仍要算 ——
     blur(2px) 还是把 GPU 从基线 ~52% 抬到 100%，**摘掉才回落**（降 17 点）。
     按「性能优先 > 观感」口径设 none：**外圆与内圆同样生效** —— 遮罩/设置窗玻璃的 blur 是
     两种主题共有的（外圆用户实测设置窗打开同样 100%）。门 = 统一的 shell 降霜门
      （data-we-shell-blur-yield=on，由 applyGlassLayer 写出；未显式开启 liveShellBlurYield 时
      不挂门 ⇒ 保留原磨砂）。⚠️ 这里**不能**再挂 [data-we-inner-corners-beta="on"]：那会让
     外圆（无内圆门）重新 100%。 */
  body[data-we-glass-page][data-we-settings-yield][data-we-shell-blur-yield="on"]:not([data-we-settings-mask-blur="on"]) {
    --dsw-mask-blur: none;
  }
  /* 设置窗玻璃自己那块 ::before 的 backdrop-filter（--we-settings-window-blur）同理：
     设置窗打开（让路态）时整块摘掉 —— 实测它是设置窗打开时 GPU 100% 的另一半大头。 */
  body[data-we-glass-page][data-we-settings-yield][data-we-shell-blur-yield="on"] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])::before {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
  /* #629 设置窗遮罩模糊（默认关）：只有显式偏好门存在时才沿用全局雾化；默认 / 关闭时
     只摘设置窗打开期间的遮罩模糊。门由 applyGlassLayer 按 settingsMaskBlur 写/摘；稳定 body 锚点不猜哈希。
     这里只改 --dsw-mask-blur，设置窗自己的 ::before 仍读 --we-settings-window-blur（独立雾化保留）；
     遮罩浓度 --we-mask-strength 不碰，关窗后摘掉 data-we-settings-yield，其他宿主浮层照旧用全局雾化。
     #632 审阅：上面的 liveShellBlurYield 遮罩降霜规则带 :not(settingsMaskBlur=on)，让这个更具体的
     设置窗遮罩偏好优先；旧性能开关仍继续摘底板与设置窗自身 ::before 的模糊。 */
  body[data-we-glass-page][data-we-settings-yield]:not([data-we-settings-mask-blur="on"]) {
    --dsw-mask-blur: none;
  }
  body[data-ds-dark-theme][data-we-glass-page] {
    --we-chat-glass-fill: rgba(var(--we-surface-tint-rgb-dark, 13, 21, 36), var(--we-glass-alpha, 0.15));
    --we-tool-glass-fill: rgba(var(--we-surface-tint-rgb-dark, 13, 21, 36), calc(var(--we-glass-alpha, 0.15) + 0.06));
    /* 滚动条：暗主题宿主取 neutral-700/600（静态）与 600/550（悬停），混色会把整体
       压暗，所以每档都往亮一级取，混完仍落在宿主原来的亮度台阶上（宿主 l2 与 hover-l1 同值，
       这里同样同值）。权重 65% 同浅色档（见上：深色低饱和玻璃色的色相存活）。 */
    --dsw-alias-scrollbar-bg-l1: color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) 65%, var(--dsw-static-neutral-600, #545557));
    --dsw-alias-scrollbar-bg-l2: color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) 65%, var(--dsw-static-neutral-500, #7f8287));
    --dsw-alias-scrollbar-hover-l1: color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) 65%, var(--dsw-static-neutral-500, #7f8287));
    --dsw-alias-scrollbar-hover-l2: color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) 65%, var(--dsw-static-neutral-400, #a2a4a6));
  }
  /* ⚠️ 这组「气泡直接读 --we-chat-glass-fill」是**思考玻璃功能的一部分**，必须挂
      [data-we-thinking-glass] 门 —— 否则未开思考玻璃时会改掉气泡的底色、并绕开「对话栏玻璃保真度」
     的令牌契约。关 = 逐字节现状。
     ⚠️ **输入框（[data-composer-card]）不在思考玻璃作用域**：输入卡不铺这层 fill 接管，
     开关开 = 输入框与关着时逐位相同（只受基础对话栏玻璃与「对话框玻璃·独立配置」管）。
     守卫：verify-glass-surfaces「思考玻璃门下不得出现 data-composer-card」。
     ⚠️ **宿主 Tooltip 与对话气泡共用 bubble 模块键名**（dsh-client-ui-primitives 里 Tooltip 与
     UserMessageBubble 的模块键都叫 bubble，编译类名可能是 GmDIwq_bubble / _bubble_<hash>_<n>），
     但 Tooltip 是**独立浮层**：底色读 --dsw-alias-tooltip-bg（浅色 #2c2c2e 实色，深色 #43454a），
     文字固定 --dsw-static-neutral-bluish-00（近白），且**位置不受 [data-chat-flow] 约束**
     （可能渲染在触发元素旁）。气泡 fill 覆盖上去后深底变浅底、白字不变 ⇒ 白字压浅底（实测 1.07–1.13:1）。
     ⇒ 每条气泡规则都保留 :not([role="tooltip"]) 豁免（守卫 F2dN）。作用域（在对话流里）与豁免是两件事。
     ⚠️ **类名哈希位置不能写死**（#641）：旧宿主曾编译为 _bubble_<hash>_<n>，新宿主编译为 <hash>_bubble
     （实测 dsh-client-ui-primitives 0.3.0-rc.4 已是 ve6bba_bubble，0.3.0-rc.5 为 _0b_jRq_bubble），
     [class*="_bubble_"] 匹配不到 ⇒ 主锚点用宿主稳定属性 [data-message-bubble]（dsh-client-ui-chat 传给
     UserMessageBubble 并铺在气泡本体 div 上；wrapper 与 Tooltip 都不带此属性），同时并列保留旧
     [class*="_bubble_"] 兼容 engines.dsh 声明的 0.1 / 0.2 旧宿主。
     ⚠️ **同族的无圆角 wrapper（*_bubbleWidth）不能被命中**：裸 [class*="_bubble"] 会把它一起画成方形玻璃
     ⇒ 气泡圆角外露出四个方角。两条选择器并列写（不用 :is 内逗号，兼容按逗号切分选择器的分析工具），
     都带 :not([role="tooltip"]):not([class*="_fitted"]) ⇒ 两支彼此权重一致；相比原先只带 role 豁免
     的写法权重高 (0,1,0)，这是排除 fit 外层的必要代价（旧宿主没有 _fitted 结构，该条件恒成立）。
     守卫：F2dN（role 豁免）+ F2dN2（禁裸 _bubble）+ F2dN3（必须并列含 [data-message-bubble] 与旧锚点）
     + F2dB3（旧哈希分支同样排除 _fitted）。 */
  body[data-we-glass-page][data-we-thinking-glass] [data-message-bubble]:not([role="tooltip"]):not([class*="_fitted"]),
  body[data-we-glass-page][data-we-thinking-glass] [class*="_bubble_"]:not([role="tooltip"]):not([class*="_fitted"]) {
    background-color: var(--we-chat-glass-fill) !important;
  }
  /* DSH 0.4.1-alpha.2 起，用户气泡 fit 模式把可见表面搬到内层 .lines：外层保留整列布局宽度
     并用 overflow: clip 裁掉位移，内层以 translateX(gap) 对齐最宽行。外层若继续刷玻璃底色，
     整列宽度都会被染上，文字却向右移了 gap，正是 0.4.1-alpha.2 的宽度错位来源。
     因此 fit 气泡的颜色、釉与霜只挂内层；旧宿主没有 _fitted 分支，照旧走外层。 */
  body[data-we-glass-page][data-we-thinking-glass] [data-message-bubble][class*="_fitted"] > [class*="_lines"] {
    background-color: var(--we-chat-glass-fill) !important;
  }
  /* ── 「关」挡的交付物文件卡：**半透明** ────────────────────────────────────────
     「思考块液态玻璃」三挡的产品语义是 **关 = 半透明 / 液态玻璃 = 磨砂玻璃 / 原生 = 实色**。
     气泡与输入框在「关」挡下本来就吃 --we-chat-glass-fill（下面那组里带
     :not([data-we-thinking-native]) 的规则）；**宿主交付物卡片（data-presented-file）也必须吃**：
     它只在 data-we-thinking-glass 门下才被清成 transparent，若不补这一档，「关」挡下会保留
     宿主不透明的 --deliverable-fill（暗色主题 = --dsw-static-neutral-850）⇒ 屏上一块
     实心深色卡，与旁边半透明气泡不是同一种材质。
     本组 = **同一份 chat 釉、不加霜**（"关" = 无磨砂）。
     · 液态玻璃挡不受影响：那条 background: transparent !important 在更后面（同权重后胜）。
     · 原生挡不匹配（:not([data-we-thinking-native])）⇒ 卡片保持宿主实色，正是该挡的定义。
     · 宿主 hover 档（--deliverable-hover）在本挡会被 !important 压住、卡片悬停不变色 ——
       刻意的取舍：底色正确优先（材质一致性 + 可读性），悬停反馈由边框/光标承担。
     ⚠️ 本段不许出现反引号：整套样式文本是模板字符串（构建期拼接）。 */
  body[data-we-glass-chat][data-we-glass-page]:not([data-we-thinking-glass]):not([data-we-thinking-native]) [data-presented-file] {
    background-color: var(--we-chat-glass-fill) !important;
    background-image: none !important;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
  /* ── 计划卡片（ui-plan 的 PlanCards）：与对话卡片同一种玻璃 ────────────────────────────────
     用户截图：对话结尾「已读取文件」下面的计划卡片是一整块实心深色卡（宿主
     --plan-card-fill = 深色 --dsw-static-neutral-850），与旁边的玻璃气泡不是同一种材质。
     锚点取宿主源码级属性 [data-plan-card]（PlanCard.js 的 PlanCards：data-plan-artifacts
     容器 + 每个按钮 data-plan-card=callId，全 asar 只有它用）。
     配方 = 交付卡那档平铺 chat 底（与 [data-presented-file] 那条逐字同形）：
     只上底色，不加釉、不加霜 —— 加霜会在大面积卡片上把整卡洗白（用户对照：同一主题
     下交付卡正确、计划卡错误）。原生态（data-we-thinking-native）不匹配 ⇒ 卡片保持
     宿主实色，正是该挡的定义。
     宿主 hover 档（--plan-card-hover）会被 !important 底压住 —— 与上面
     [data-presented-file] 同一取舍：底色正确优先，悬停反馈由边框/光标承担。
     ⚠️ 本段不许出现反引号：整套样式文本是模板字符串（构建期拼接）。 */
  body[data-we-glass-chat][data-we-glass-page]:not([data-we-thinking-native]) [data-plan-card] {
    background-color: var(--we-chat-glass-fill) !important;
    background-image: none !important;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
  /* ── 改动文件卡片（ui-deliverables 的 ChangedFiles）→ 同一种玻璃 ───────────────────────
     用户截图：「已编辑 N 个文件」卡片的 60px 标题行读宿主 --changes-fill
     （深色 --dsw-static-neutral-850）实色，把整卡压成实心。锚点 [data-changed-files]
     （ChangedFiles.js，全 asar 唯一）。清掉标题行的 --changes-fill / -hover 让卡片
     自身的玻璃透上来（hover 换成 chat 底掺白，保留反馈）。 */
  body[data-we-glass-chat][data-we-glass-page]:not([data-we-thinking-native]) [data-changed-files] {
    --changes-fill: transparent;
    --changes-hover: transparent;
    background-color: var(--we-chat-glass-fill) !important;
    background-image: none !important;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
  /* ── 变更请求面板（forge panel）的实色状态条 → 让右栏玻璃透出来 ────────────────────────────────
     用户截图：「无法读取 Git 信息」、分支条（checkout）与登录提示都读宿主
     --forge-fill（深色 --dsw-static-neutral-850）实色，压在右栏玻璃上就是一块死底。
     锚点取宿主源码级属性：面板根 [data-forge-panel]（ForgeTab.js）与改动视图根
     [data-forge-changes=local]（ChangesTab.js 的 source.kind）—— 后者会在自己身上
     重新声明 --forge-fill，必须在同一元素上压回透明，只清祖先不够。
     只清这枚令牌，背景归右栏已有的玻璃底板，不另铺底色。 */
  body[data-we-glass-page] :is([data-forge-panel], [data-forge-changes]) {
    --forge-fill: transparent;
  }
  /* ── 会话头部「变更请求」开关的按下态实色胶囊 → 透明 ───────────────────────────────────────────
     用户截图（红框）：这个开关按下时读宿主 --dsw-alias-interactive-bg-active 铺了
     一块浅色圆角底，和旁边透明的「···」并排像多贴了一块补丁。锚点取宿主源码级
     属性 [data-forge-header]（forge 的 HeaderButton.module.css，规则即
     .trigger[aria-pressed=true]{background:var(--dsw-alias-interactive-bg-active)}）。
     只清底色：图标仍靠 color 由 secondary 转 primary 表达按下态，hover 也保持同
     一份透明，避免移开鼠标又冒出一块。 */
  body[data-we-glass-page] [data-forge-header][aria-pressed="true"],
  body[data-we-glass-page] [data-forge-header][aria-pressed="true"]:hover:not(:disabled) {
    background: transparent !important;
  }
  /* ⚠️ 正文原生挡（data-we-thinking-native，见文件下方「正文原生挡」块）：只有**气泡**
     这一条带 :not() —— 原生挡下气泡退出霜釉（正文原生 = 无玻璃装饰）；**输入卡与工具
     弹卡不豁免**（输入对话框保留玻璃），照旧吃霜/釉。
     气泡这条还带第二道 :not([role="tooltip"])：这一组是**恒挂**的（没有独立开关，恒挂即生效），
     不加豁免就会给宿主 Tooltip 抹上白釉 + 模糊，详见上面那条注释。 */
  body[data-we-glass-chat][data-we-glass-page]:not([data-we-composer-native]) [data-composer-card],
  body[data-we-glass-chat][data-we-glass-page]:not([data-we-thinking-native]) [data-message-bubble]:not([role="tooltip"]):not([class*="_fitted"]),
  body[data-we-glass-chat][data-we-glass-page]:not([data-we-thinking-native]) [class*="_bubble_"]:not([role="tooltip"]):not([class*="_fitted"]),
  /* 交互式工具弹卡读的也是 composer 那条 --dsw-specific-input-major 令牌
     （提问 / 计划审阅 / 审批），所以会跟着一起变半透明；但它们不像 composer 自带
     backdrop-filter ⇒ 高透明度下弹卡自己的字直接压在花壁纸上 ⇒ 文字重叠。
     每个弹卡的表面都是某个**稳定的、源码级容器属性**之下的 css-module *_card 子节点：
     [data-question-key]（ask_user_question）、[data-plan-review-key]（计划审阅 /
     exit_plan_mode 面板）、[data-approval-key]（工具权限审批卡）。在这些容器内限定 _card，
     不要用大范围 [class*="_card"]（会把嵌套的 *_cardBody / hovercard 也一起糊掉）。 */
  body[data-we-glass-chat][data-we-glass-page] [data-question-key] [class*="_card"],
  body[data-we-glass-chat][data-we-glass-page] [data-plan-review-key] [class*="_card"],
  body[data-we-glass-chat][data-we-glass-page] [data-approval-key] [class*="_card"] {
    /* 镜面釉：顶部加权的白色渐变把平涂的半透明底变成「湿玻璃」；保持很淡，让壁纸透而不过曝。 */
    background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.05) 38%, rgba(255, 255, 255, 0.02));
    -webkit-backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, var(--we-glass-highlight, 0.32)),
      inset 0 -1px 0 rgba(255, 255, 255, 0.08),
      inset 0 0 0 0.5px rgba(255, 255, 255, 0.08),
      0 12px 40px rgba(0, 0, 0, var(--we-glass-shadow, 0.12));
  }
  /* fit 气泡的釉、霜与内描边同样只在内层：内层继承外层的圆角与 corner-shape，外层
     overflow: clip 会把它右移溢出的部分裁掉。大外投影也会被外层裁掉，故只保留内描边；
     否则外投影会落进 translateX 留下的左侧空白，反而把错位画回来。 */
  body[data-we-glass-chat][data-we-glass-page]:not([data-we-thinking-native]) [data-message-bubble][class*="_fitted"] > [class*="_lines"] {
    background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.05) 38%, rgba(255, 255, 255, 0.02));
    -webkit-backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, var(--we-glass-highlight, 0.32)),
      inset 0 -1px 0 rgba(255, 255, 255, 0.08),
      inset 0 0 0 0.5px rgba(255, 255, 255, 0.08);
  }
  /* ── 轮次触发回执（TurnTriggerNodeView，DOM 锚点 section[data-turn-trigger]） ───────
     ⚠️ 门 = 上游的「思考块液态玻璃」（属性 data-we-thinking-glass；开关取自当前
     profile，新装为作者预设，DEFAULTS 是缺键/非法回退与重置基线）：这一面是它
     **门下的**一员 —— 开关关着时下面整组不生效（宿主令牌不被接管、模糊不挂）⇒ 「关 = 逐字节
     现状」。与推理面不同：推理面「清底 + 无霜」（见上面那组），触发条**不清底、吃玻璃**
     （用户口径：触发条要玻璃，不要纯透明），并给它自己的「独立配置」。
     宿主给它一个**专属底色令牌** --dsw-alias-turn-trigger-bg（回退到代码块底色）—— 我们接管它，
     于是宿主自己那条 background: 直接解析成玻璃（**不是**去改宿主的哈希类名）。
     ⚠️ 用**全局**那对可读性变量（--we-readability-base / -floor + --we-surface-tint-*）：
     这一面在登记表里是 tier: 'global'（内容块一类），而对话栏那对是**专属**给气泡/输入框的
     —— 判据 verify-readability 的 F2c 会按"消费点计数"当场判出用错。
     配方与上面的 --dsw-alias-bg-layer-1 同形，层权重取 0.9。
     ⚠️ -hover 必须一起接管：宿主 :hover 会换用它（回退是 --dsw-alias-interactive-bg-hover
     那种不透明灰）⇒ 不接管的话鼠标一悬停就盖掉玻璃。这里给它**同一配方、权重略高**
     （1.15，仍远不到不透明）⇒ 既保住玻璃又保留"可点"的悬停反馈。 */
  body:not([data-we-off-thinking-trigger])[data-we-thinking-glass][data-we-glass-page] {
    --dsw-alias-turn-trigger-bg: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-thinking-trigger-alpha, var(--we-glass-alpha, 0.5)) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-turn-trigger-bg-hover: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-thinking-trigger-alpha, var(--we-glass-alpha, 0.5)) * 1.15 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
  }
  /* 深色档同形，只是釉色改用深色那一支（--we-surface-tint-dark）。多一层属性选择器
     （0,3,1）才顶得掉上面那条浅色定义 —— 与文件里其余「深色孪生」的做法一致。 */
  body:not([data-we-off-thinking-trigger])[data-ds-dark-theme][data-we-thinking-glass][data-we-glass-page] {
    --dsw-alias-turn-trigger-bg: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #000000) calc(var(--we-thinking-trigger-alpha, var(--we-glass-alpha, 0.5)) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-turn-trigger-bg-hover: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #000000) calc(var(--we-thinking-trigger-alpha, var(--we-glass-alpha, 0.5)) * 1.15 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
  }
  /* 模糊载体：宿主组件只有 header/body 两段文字，**不含** position:fixed 后代 ⇒ 模糊可以留在
     元素本身（与气泡 / 工具弹卡同形；不必像 [data-composer-card] 那样搬到 ::before）。
     底色走上面接管的 --dsw-alias-turn-trigger-bg（含 hover 档），所以这里只补
     "釉面高光 + 模糊" 两件事 —— 语法与上面那族逐字相同，读同一批 --we-* 变量。 */
  body:not([data-we-off-thinking-trigger])[data-we-thinking-glass][data-we-glass-page] [data-turn-trigger] {
    background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.05) 38%, rgba(255, 255, 255, 0.02));
    -webkit-backdrop-filter: blur(var(--we-thinking-trigger-blur, var(--we-blur, 16px))) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-thinking-trigger-blur, var(--we-blur, 16px))) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
  }
  /* ── 输入座位（composer seat）：**不铺底板** ─────────────────────────────────
     宿主把「输入卡 + dock 行（统计行 / 模型按钮 / ContextMeter）」一起装进
     [data-composer-seat] 这条**整宽**的 sticky 座位（实测 110–130px 高），并给它画一条
     「透明 → --dsw-alias-bg-base」的渐变当底板。宿主那块之所以看不出来，是因为它的
     颜色就是**页面底色**（原生不透明 ⇒ 与整页同色、天然隐形）；插件把
     --dsw-alias-bg-base 置成 transparent（好让壁纸透出来）之后，同一块面积就不再隐形。
     不要在座位上补底板：整条座位铺底（0px 渐显之后铺满）在壁纸上读成「一条很高的灰色
     遮罩条」；收窄成"只铺贴底 48px 的渐隐 + 按 70% 稀释"仍多余 ⇒ 座位无底板
     （宿主那条渐变继续因为令牌被置成 transparent 而画不出东西）。
     代价（有意接受）：最下面那条 dock 带自己没有底色，直接压在壁纸上 —— 这正是宿主原生
     模式下的观感（那边只是恰好与页面同色）。
     ⚠️ 不许再把底板加回来：verify-glass-surfaces 第 ⑯ 组钉住"座位不铺任何背景、也不挂霜"，
     已清理的 --we-composer-seat-fill 同时进了同文件的 REAPED_VARS 名单（被重新消费即红）。
     要重开这个话题，先回到用户口径确认。
     ⚠️ 座位也**不许挂霜**：座位里就有 [data-composer-card]，而它内部有 position:fixed
     后代（AI 浏览器座位，见下面那段）—— 在座位上挂 backdrop-filter 会把那些
     fixed 后代重新锚到座位上（掉约 522px）。输入卡自己那层 ::before 霜照旧。
     ⚠️ 锚点取宿主源码里写死的 data-composer-seat / data-conversation-region
     （conversation 包 composerSeat 的 JSX），不猜 CSS 模块哈希；[data-chat-flow] 在这
     一面**不可用**（座位是 ChatView 那一列的兄弟节点，不在会话流里）。 */
  /* ── composer 卡片：模糊不能挂在卡片本体上 ─────────────────────────────────────────────
     [data-composer-card] 里有 position:fixed 后代：@dsh-external/dsh-webui 把「AI 浏览器」
     座位（.dsh-browser-seat-wrap）以写死的 position:fixed 挂在它里面。非 none 的
     backdrop-filter 会让该元素成为 fixed 后代的包含块 ⇒ 那个按钮不再锚定视口，掉到卡片
     下方约 522px。座位随即带上 543px 的幽灵溢出，成为会话滚动区里的额外可滚内容：
     滚到底时 sticky 行程已经用尽，composer 就被搁在上面。
     把模糊改由 ::before 伪元素承载即可：伪元素没有 DOM 后代，永远不会成为包含块。
     同样的模糊半径、同样 --we-* 令牌、同样 inset/圆角 ⇒ 视觉一致。 */
  body[data-we-glass-chat][data-we-glass-page]:not([data-we-composer-native]) [data-composer-card] {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
  body[data-we-glass-chat][data-we-glass-page]:not([data-we-composer-native]) [data-composer-card]::before {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    z-index: -1;
    -webkit-backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
  }
  /* ── 顶部任务横幅（宿主 [data-goal-bar]，GoalBar）与输入框「+」按钮（[class*="_add"]）───
     用户口径（2026-12-19）：主题模式为**外圆 / 内圆**（二者都是玻璃档：themeMode=glass，
     胶囊只在 glassInnerCornersBeta 间切换）时，这两个宿主元素也要跟随玻璃。
     作用域纪律 → data-we-glass-page 恒挂、且主题非 light/dark（否则回到宿主原生实色）：
        · [data-goal-bar]：宿主的 .bar::before 已自带「菜单材质 --dsw-specific-menu +
          自己的 --dsw-menu-backdrop-filter 霜」—— 我们**只需接管底色令牌**（把宿主的
          中性灰换成插件玻璃色），**不碰它的霜**（㉒b 同口径：摘霜 = 半透明板）。
         · [class*="_add"]：宿主按钮本体用 --dsw-specific-selector（宿主原生值是不透明中性灰）、
          本体没有霜 —— 需要同时接管底 + 给本体补霜。
     ⚠️ 这两条都是"基础对话栏玻璃"（data-we-glass-chat 门下）的组成：**不进思考玻璃门**
     （data-we-thinking-glass）—— ⑪ 守卫只防 thinking-glass 门下出现 _add / composer-card，
     这里的作用域不含 thinking-glass，不冲突。浅色 / 深色 / fallback 档一律不生效。
     GoalBar 底走**全局**那对可读性变量（--we-readability-base / -floor + --we-surface-tint-*）：
     这一面在登记表里是内容块一类，而对话栏那对（--we-chat-*）专属气泡/输入卡 ——
     判据 verify-readability F2c 按消费点计数判用错。*/
  body[data-we-glass-chat][data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"]):not([data-we-glass-fallback]) [data-goal-bar] {
    --dsw-specific-menu: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.15) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
  }
  body[data-ds-dark-theme][data-we-glass-chat][data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"]):not([data-we-glass-fallback]) [data-goal-bar] {
    --dsw-specific-menu: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.15) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
  }
  /* 「+」按钮：接管底（玻璃色）+ 本体补霜。按钮本体没有 fixed 后代 ⇒ 霜可以直接挂本体
     （不需要 ::before 载体）。⚠️ 底走**全局**可读性变量（--we-readability-*，与 GoalBar
     同对）：verify-readability F2c 计数要求 chat 专属对（--we-chat-*）只由气泡 / 输入卡
     令牌消费 —— 按钮与 GoalBar 一样是"内容面"级别的宿主小件，用全局对不占 chat 名额。 */
  body[data-we-glass-chat][data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"]):not([data-we-glass-fallback]) [data-composer-card] [class*="_add"] {
    --dsw-specific-selector: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.15) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    -webkit-backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
  }
  body[data-ds-dark-theme][data-we-glass-chat][data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"]):not([data-we-glass-fallback]) [data-composer-card] [class*="_add"] {
    --dsw-specific-selector: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.15) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
  }
  /* ⚠️ **输入框整族不参与思考玻璃** ——「+」按钮回到宿主原样，
     --dsw-specific-selector 令牌不再被插件改写。
     守卫：verify-glass-surfaces「思考玻璃门下不得出现 data-composer-card / _add」。 */

  /* ── 轨迹（trajectory）视图的内容区：补**霜** ─────────────────────────────────────────
     现场口径："轨迹内容区域也同样做玻璃化"。根因**不是**"没映射令牌"：轨迹模块的内容容器
     读的就是 --dsw-alias-bg-layer-1（.rkta1W_split / _overviewPreview / _programPanel 都是），
     而那条已映射成玻璃配方 ⇒ 它本来就是半透明的。缺的是**霜**：整个轨迹
     模块**一条 backdrop-filter 都没有**（实测 289 条规则里零条），于是它在花壁纸上只是
     "平涂的一层纱"，读起来就是"没玻璃化"（与侧栏面板那圈"黑框"同一类问题：缺霜不缺底）。
     这里**只补霜 + 镜面釉，不再叠一层底**：父层已经拿到玻璃配方，再叠一层会让两层下限相乘、
     越叠越不透明 —— 会把想要的那点通透又收回去。
     选择器只用**轨迹模块独有**的类名子串（实测 _tablePane / _overviewPreview / _programPanel
     全宿主只有轨迹模块在用；_details / _split 别的模块也有 ⇒ 不碰：宁可少盖一层，也不误伤别处）。
     CSS 模块哈希是构建产物，稳定的是 "_<类名>" 这半边（与 [class*="_bubble_"] / [class*="_panel"]
     同一手法）。
     ⚠️ 实测该模块里没有 position:fixed ⇒ 在这些元素上加 backdrop-filter 不会让 fixed 后代改锚
     （那类问题）；模糊挂在滚动区上与侧栏面板同一条政策。回退档不需要额外处理：那一条
     --dsw-alias-bg-layer-1 已经被钉回不透明面板色，底下不再是壁纸。 */
  body[data-we-glass-page] [class*="_tablePane"],
  body[data-we-glass-page] [class*="_overviewPreview"],
  body[data-we-glass-page] [class*="_programPanel"] {
    /* 与侧栏面板同一档镜面釉（比气泡那档再淡一点：这是大片内容区，太亮会发白）。 */
    background-image: linear-gradient(180deg,
      rgba(255, 255, 255, 0.14),
      rgba(255, 255, 255, 0.04) 38%,
      rgba(255, 255, 255, 0.01));
    -webkit-backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.32),
      inset 0 -1px 0 rgba(255, 255, 255, 0.08),
      inset 0 0 0 0.5px rgba(255, 255, 255, 0.06);
  }
  /* 宿主内置会话面板（右上角「环境」卡，#651）：根 <aside data-session-panel="docked|overlay"> 自身无
     backdrop-filter，底色读 --dsw-alias-bg-layer-1（已被本表上方映射改写为玻璃配方）。
     只补霜，不改底色 / 圆角 / 宿主 box-shadow 投影 / 定位 / z-index —— 面板本身 z-index:auto 无 fixed 后代，
     弹出的菜单与 Tooltip 都 portal 到 body 自带材质，不受影响。
     锚点用稳定属性 [data-session-panel]（不写哈希类名 _xxxx_panel，本机实测 0.3.0-rc.4 为 _4AvF3W_panel 而报告为 _2ImnHa_panel）。
     软渲回退档已由上方 --dsw-alias-bg-layer-1 钉回不透明面板色的规则兜底，不另加 fallback 规则。
     与手填「额外补雾化的选择器」共存：glass-surfaces.js 的 extra 候选会跳过 [data-session-panel]，不会叠两层模糊或打实底标记。 */
  body[data-we-glass-page] [data-session-panel] {
    -webkit-backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
  }
  /* 防白闪：composer / 气泡只保留 backdrop-filter 玻璃 —— 不要常驻 transform / will-change / contain
     图层（只会多合成层、压不住白闪）。白闪来自绳子上一枚常驻 CSS filter，所以绳子不能带 filter。 */

  /* 思考 / 文件条完全透明；消息围栏与工具结果用玻璃底板。内层本体不再叠第二层背景。 */
  body:not([data-we-off-capsule])[data-we-glass-page][data-we-thinking-glass] {
    --dsw-alias-markdown-inline-code: var(--we-capsule-glass-fill);
  }
  /* ⚠️ [data-turn-trigger]（轮次触发回执）**不在本组**：本仓把它做成了一个吃玻璃、可独立配置的
     面（见上面「轮次触发回执」那一节 —— 接管宿主专属令牌 + 模糊载体，同在 data-we-thinking-glass
     门下）。两者"门共用、这面例外" ⇒ 推理面清底、触发条吃玻璃。 */
  body[data-we-glass-page][data-we-thinking-glass] [data-vcp-reasoning],
  body[data-we-glass-page][data-we-thinking-glass] [data-changed-files],
  body[data-we-glass-page][data-we-thinking-glass] [data-presented-file] {
    background: transparent !important;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] .md-code-block,
  body[data-we-glass-page][data-we-thinking-glass] [data-vcp-rawhtml] > div > div[data-we-vcp-code] {
    background: var(--we-chat-glass-fill) !important;
    -webkit-backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
  }
  body[data-we-glass-page][data-we-thinking-glass] [data-vcp-reasoning-body] {
    background: transparent !important;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
  /* 行内胶囊：十成白雾，**不带自己的霜**。
     宿主的内边距 / 圆角 / 文字颜色原样保留；围栏（pre > code）不在范围内。

     霜是被有意去掉的：backdrop-filter 载体会把胶囊背后的壁纸**重新采样并
     重绘** —— 采样区越大、重绘结果被降采样得越厉害，壁纸自己的细节（终端
     文字、细线）就变成横贯胶囊的糊条，读起来像「代码文字被模糊了」。载体
     跨行盒时还会断裂（宿主的 compact 变体把 chip 渲染成 display:inline），
     画出的区域是所有行盒的外接矩形、糊成一条盖住同行普通文字的横板。
     没有载体，胶囊就是一层薄雾铺在下面那层**已经
     糊过**的表面上：代码文字保持清晰，壁纸也不会被采样两次。

     雾底与边框都留着；saturate / brightness 带不出来 —— 它们是
     backdrop-filter 的函数，没有载体就没有可滤的背景。 */
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] :not(pre) > code,
  body[data-we-glass-page][data-we-thinking-glass] [data-vcp-rawhtml] :not(pre) > code {
    background: var(--dsw-alias-markdown-inline-code) !important;
    background-image: none !important;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
    border-color: var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14)) !important;
  }
  /* 轮次状态渲染的是裸 <code>，不在 Markdown 胶囊样式的作用范围内。 */
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [role="status"] > code[class$="_turnErrorCode"] {
    padding-inline: 4px;
    border-radius: var(--dsw-radius-sm, 6px);
  }
  /* ── Markdown 表格 ─────────────────────────────────────────────────────────
     两个各自的毛病，在纯色背景上都看不出来：
       ① 表格是承载文字的面，自己却没有面 —— 壁纸直接透过单元格画出来，
          于是单元格文字的对比度跟着那一行背后的壁纸亮度起伏；
       ② 宿主用 .5px 发丝线（--dsw-alias-border-l2/l3）画网格，表头行也没有
          任何强调 ⇒ 整张表读起来像一堆悬空的字。
     所以：表格拿到代码块同款的可读性下限底面（单元格文字不再随壁纸起
     伏），表头给一条中性灰的抬起带，两级边框都抬到 1px 并落在插件自己的边框
     族上（「边框」滑杆继续管 alpha；中性灰在浅色 / 深色两个主题下都读得出；
     封顶 0.8 是为了不让滑杆拉满时变成一条全不透明的硬线）。
     底面**直接写配方**而不读 --dsw-alias-markdown-code-block：那条令牌会被
     工具结果面的清底规则置成 transparent（那里不该叠第二层面），表格要是
     读了它，在工具结果体内就会退化成一张没有底的网格。
     锚点只用语义元素（table / th / td）+ 宿主写死的 [data-chat-flow] /
     [data-vcp-rawhtml]：宿主的表格类名带构建哈希，docs/CODE-STRUCTURE.md §13
     判其稳定性为低，不许把用户可见行为挂在它上面。
     关闭表格可读底时，这组规则整体让回宿主。没有模糊载体，软件渲染共用这组规则。 */
  /* 宿主已在 Markdown 表格外层裁 overflow：把圆角加在这一层，让折叠边框的表格与表头一起被裁。 */
  body[data-we-glass-page][data-we-thinking-glass][data-we-table-readability] [data-chat-flow] div[data-we-table-wrap] {
    border-radius: var(--dsw-radius-md, 12px);
  }
  /* breakout 外层可以比表格更宽 ⇒ 在折射面边缘裁掉表格自己的折叠边框与单元格。 */
  body[data-we-glass-page][data-we-thinking-glass][data-we-table-readability] [data-chat-flow] div > table:only-child {
    border-radius: var(--dsw-radius-md, 12px);
    clip-path: inset(0 round var(--dsw-radius-md, 12px));
  }
  body[data-we-glass-page][data-we-thinking-glass][data-we-table-readability] [data-chat-flow] table,
  body[data-we-glass-page][data-we-thinking-glass][data-we-table-readability] [data-vcp-rawhtml] table {
    background: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.15) * 0.8 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%)) !important;
  }
  body[data-ds-dark-theme][data-we-glass-page][data-we-thinking-glass][data-we-table-readability] [data-chat-flow] table,
  body[data-ds-dark-theme][data-we-glass-page][data-we-thinking-glass][data-we-table-readability] [data-vcp-rawhtml] table {
    background: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.15) * 0.8 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%)) !important;
  }
  body[data-we-glass-page][data-we-thinking-glass][data-we-table-readability] [data-chat-flow] table th,
  body[data-we-glass-page][data-we-thinking-glass][data-we-table-readability] [data-vcp-rawhtml] table th {
    background-color: rgba(180, 180, 180, calc(var(--we-border-alpha, 0.35) * 0.45)) !important;
    border-bottom: 1px solid rgba(180, 180, 180, min(0.8, calc(var(--we-border-alpha, 0.35) * 1.7))) !important;
    color: var(--dsw-alias-label-primary) !important;
  }
  body[data-we-glass-page][data-we-thinking-glass][data-we-table-readability] [data-chat-flow] table td,
  body[data-we-glass-page][data-we-thinking-glass][data-we-table-readability] [data-vcp-rawhtml] table td {
    border-bottom: 1px solid rgba(180, 180, 180, calc(var(--we-border-alpha, 0.35) * 0.9)) !important;
  }
  body[data-we-glass-page][data-we-thinking-glass][data-we-table-readability] [data-chat-flow] table :is(th, td):first-child {
    padding-inline-start: 16px;
  }
  body[data-we-glass-page][data-we-thinking-glass][data-we-table-readability] [data-chat-flow] table :is(th, td):last-child {
    padding-inline-end: 16px;
  }
  /* 对话区两个导航按钮复用胶囊的雾与霜；局部填充令牌保住宿主原生 hover / disabled 与点击区。 */
  body:not([data-we-off-capsule])[data-we-glass-page][data-we-thinking-glass] [data-dsh-navbar] > button[data-vlln-load-older],
  body:not([data-we-off-capsule])[data-we-glass-page][data-we-thinking-glass] [data-conversation-scroll] [class*="_older"] button,
  body:not([data-we-off-capsule])[data-we-glass-page][data-we-thinking-glass] [data-slot="conversation.view"] button[class*="_toBottom"],
  body:not([data-we-off-capsule])[data-we-glass-page][data-we-thinking-glass] [data-conversation-scroll] button[class*="_toBottom"] {
    --dsw-alias-bg-layer-2: var(--we-capsule-glass-fill);
    --dsw-alias-interactive-bg-hover: color-mix(in srgb, var(--we-capsule-glass-fill) 96%, white);
    --dsw-alias-button-floating-fill: var(--we-capsule-glass-fill);
    --dsw-alias-button-floating-hover: color-mix(in srgb, var(--we-capsule-glass-fill) 96%, white);
    -webkit-backdrop-filter: blur(var(--we-inline-code-blur, 8px)) saturate(var(--we-saturate, 1.3)) brightness(var(--we-glass-brightness, 1.04));
    backdrop-filter: blur(var(--we-inline-code-blur, 8px)) saturate(var(--we-saturate, 1.3)) brightness(var(--we-glass-brightness, 1.04));
  }
  /* 侧栏「新会话」按钮用同一层薄胶囊玻璃；只作用于展开态按钮，保留标签、快捷键与折叠态。 */
  body:not([data-we-off-capsule])[data-we-glass-page][data-we-thinking-glass] [data-slot="sidebar"] :not([class*="_collapsed"]) > button[class*="_newSession"],
  body:not([data-we-off-capsule])[data-we-glass-page][data-we-thinking-glass] [data-slot="sidebar"] [class*="_newSessionRow"] button[class*="_newSession"] {
    background: var(--we-capsule-glass-fill) !important;
    border-color: var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14)) !important;
    -webkit-backdrop-filter: blur(var(--we-inline-code-blur, 8px)) saturate(var(--we-saturate, 1.3)) brightness(var(--we-glass-brightness, 1.04));
    backdrop-filter: blur(var(--we-inline-code-blur, 8px)) saturate(var(--we-saturate, 1.3)) brightness(var(--we-glass-brightness, 1.04));
  }
  body:not([data-we-off-capsule])[data-we-glass-page][data-we-thinking-glass] [data-slot="sidebar"] :not([class*="_collapsed"]) > button[class*="_newSession"]:hover,
  body:not([data-we-off-capsule])[data-we-glass-page][data-we-thinking-glass] [data-slot="sidebar"] [class*="_newSessionRow"] button[class*="_newSession"]:hover {
    background: color-mix(in srgb, var(--we-capsule-glass-fill) 96%, white) !important;
  }
  body:not([data-we-off-capsule])[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-slot="sidebar"] :not([class*="_collapsed"]) > button[class*="_newSession"],
  body:not([data-we-off-capsule])[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-slot="sidebar"] [class*="_newSessionRow"] button[class*="_newSession"],
  body:not([data-we-off-capsule])[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-dsh-navbar] > button[data-vlln-load-older],
  body:not([data-we-off-capsule])[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-conversation-scroll] [class*="_older"] button,
  body:not([data-we-off-capsule])[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-slot="conversation.view"] button[class*="_toBottom"],
  body:not([data-we-off-capsule])[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-conversation-scroll] button[class*="_toBottom"] {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
  /* 七种行内工具结果本体：同一张底板，覆盖率比气泡高 6 个百分点；在根上写局部令牌清掉表头 /
     复制按钮的底，但不动 diff 行高亮、语法色与侧栏工具。 */
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-chat-flow-kind="context"] [data-context-injection-body],
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-slot="tool.call.toolview"][data-we-tool-bash] [data-terminal],
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-slot="tool.call.toolview"] [data-tool="read"] [data-read],
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-slot="tool.call.toolview"] [data-tool="grep"] [data-search="matches"],
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-slot="tool.call.toolview"] [data-variant="others"] [class*="_ioCard"],
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-slot="tool.call.toolview"] [data-tool="glob"] [data-search="paths"],
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-slot="tool.call.toolview"] [data-tool="write"] [data-diff] {
    --dsw-alias-markdown-code-block: transparent;
    --dsw-alias-markdown-code-block-banner: transparent;
    --dsl-code-block-background: transparent;
    background-color: var(--we-tool-glass-fill) !important;
    background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.05) 38%, rgba(255, 255, 255, 0.02));
    -webkit-backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
  }
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-chat-flow-kind="context"] [data-context-injection-body],
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-slot="tool.call.toolview"][data-we-tool-bash] [data-terminal],
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-slot="tool.call.toolview"] [data-tool="read"] [data-read],
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-slot="tool.call.toolview"] [data-tool="grep"] [data-search="matches"],
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-slot="tool.call.toolview"] [data-variant="others"] [class*="_ioCard"],
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-slot="tool.call.toolview"] [data-tool="glob"] [data-search="paths"],
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-slot="tool.call.toolview"] [data-tool="write"] [data-diff] {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }

  /* 导航栏的历史 / 消息提示共用一个 portal；原生轮次预览有自己的根。两者都复用工具底板，不给子文字加霜。 */
  body[data-we-glass-page][data-we-thinking-glass] > [data-vlln-preview],
  body[data-we-glass-page][data-we-thinking-glass] [data-slot="conversation.view"] [class*="_preview"][data-we-preview-prompt] {
    background: var(--we-tool-glass-fill) !important;
    background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.05) 38%, rgba(255, 255, 255, 0.02)) !important;
    -webkit-backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
  }
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] > [data-vlln-preview],
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-slot="conversation.view"] [class*="_preview"][data-we-preview-prompt] {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
  /* Chromium 原生滚动条不画 backdrop blur（条纹探针实测）：只给这个拇指上色，避免继承令牌波及嵌套滚动区。 */
  body:not([data-we-off-capsule])[data-we-glass-page][data-we-thinking-glass] [data-conversation-scroll]::-webkit-scrollbar-thumb {
    background-color: rgba(var(--we-capsule-tint-rgb, 255, 255, 255), var(--we-inline-code-alpha, 0.10));
  }
  body:not([data-we-off-capsule])[data-we-glass-page][data-we-thinking-glass] [data-conversation-scroll]::-webkit-scrollbar-thumb:hover,
  body:not([data-we-off-capsule])[data-we-glass-page][data-we-thinking-glass] [data-conversation-scroll]::-webkit-scrollbar-thumb:active {
    background-color: rgba(255, 255, 255, calc(var(--we-inline-code-alpha, 0.10) + 0.04));
  }

  /* 原生围栏也包括助手 markdown，不只是用户气泡：保留 Shiki 前景色，并清掉宿主所有负责画背景的节点。 */
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] .md-code-block {
    --dsl-code-block-background: transparent;
    --dsl-code-block-banner-background-color: transparent;
  }
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] .md-code-block > [data-we-code-banner-wrap],
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] .md-code-block [data-code-block-banner],
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] .md-code-block pre,
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] .md-code-block pre > code {
    background: transparent !important;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
  /* ── 吸顶条（宿主 .bannerWrap）重铺底板 ─────────────────────────────────────────────
     宿主 CodeBlock.module.css 里真正的 sticky 载体是 .bannerWrap
     （position: sticky; top: 0; z-index: 6），它的底板写成
     background-color: var(--dsw-alias-bg-base)；本插件把 --dsw-alias-bg-base 置成
     transparent（好让壁纸透出来），上面那条清底规则又给同一个载体写了
     background: transparent !important ⇒ 代码块一滚动，吸顶的 header / 复制按钮
     就直接压在正文上，连一块板都没有（症状④）。
     所以在清底规则**之后**再声明一次 background-color + 霜（同特异度、同为
     !important、后写胜），配方与工具面同族、同样压可读性下限；几何（sticky/top/
     z-index/圆角）全部归宿主，一个字不改。
     ⚠️ 只重铺 sticky 载体，不动 .banner 内部的 --dsl-code-block-banner-background-color
     （那条仍是 transparent）：板只有一层，正文里不出现第二条吸顶带。
     判据锚点仍是内层 [data-code-block-banner]（宿主源码写死的属性，已在登记册
     「会话流面」那一行里认领）；起由 glass-hot-dom.js 把它镜像成外层
     [data-we-code-banner-wrap]，作用域留在 [data-chat-flow] 内且不再使用 :has()。 */
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] .md-code-block > [data-we-code-banner-wrap] {
    background-color: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-glass-alpha, 0.15) * 0.6 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%)) !important;
    -webkit-backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01) !important;
    backdrop-filter: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01) !important;
  }
  body[data-ds-dark-theme][data-we-glass-page][data-we-thinking-glass] [data-chat-flow] .md-code-block > [data-we-code-banner-wrap] {
    background-color: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-glass-alpha, 0.15) * 0.6 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%)) !important;
  }
  /* 无模糊内核：同一条「近不透明 + 摘霜」政策也要落到这条吸顶带上。 */
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-chat-flow] .md-code-block > [data-we-code-banner-wrap] {
    background-color: color-mix(in srgb, var(--we-readability-base) 92%, transparent) !important;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
  /* ── 代码块吸顶条两挡（codeBannerNative / codeBannerUnstick；开关取自当前 profile，
     新装为作者预设，DEFAULTS 是缺键/非法回退与重置基线） ─────────────────────────────
     代码块滚动贴顶的那条标题条（宿主 .bannerWrap）要能单独退回原生。
     ① codeBannerNative：宿主不透明底 + 摘霜 + 停掉下面那条滚动裁切动画（判据里挂 :not()）。
     ② codeBannerUnstick：把宿主写死的 position: sticky 按回 static，标题条随内容滚走。
     两挡互相独立、可同时开；做法与 composerNative 同形 —— 不靠关规则，而是在**同一载体**上
     后写一条（后写胜，见上面「吸顶条重铺底板」那段），几何仍归宿主。
     门控宽度**故意不同**：① 与吸顶条重铺同门（思考玻璃）—— 玻璃关掉时标题条本来就是宿主原样，
      无副作用；② 只吃玻璃页门（同 composerNative）—— 思考玻璃关时打开也必须真不吸顶，
     否则开关画出来点了没反应。
     原生值取宿主静态调色板（浅 neutral-bluish-50 / 深 neutral-bluish-850），与正文原生挡同组兜底。 */
  body[data-we-code-banner-native][data-we-glass-page][data-we-thinking-glass] [data-chat-flow] .md-code-block > [data-we-code-banner-wrap] {
    background-color: var(--dsw-static-neutral-bluish-50, #f9fafb) !important;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
  body[data-ds-dark-theme][data-we-code-banner-native][data-we-glass-page][data-we-thinking-glass] [data-chat-flow] .md-code-block > [data-we-code-banner-wrap] {
    background-color: var(--dsw-static-neutral-bluish-850, #2c2c2e) !important;
  }
  body[data-we-code-banner-unstick][data-we-glass-page] [data-chat-flow] .md-code-block > [data-we-code-banner-wrap] {
    position: static !important;
  }
  /* 标题条吸顶时，底板原来的顶边会滚走：把共享的圆角裁切挪到可见的那条边，否则底板与
     滚过的代码会从标题条的圆角外侧透出来。
     原生挡（codeBannerNative）下停掉这条动画是**有意接受**的观感：宿主原生吸顶条本来就没有
     这层裁切，圆角外侧透出滚过的代码就是宿主原貌 —— 用户要的正是「不要会动的圆角」。 */
  @supports (animation-timeline: view(block 0px)) and (animation-range: exit-crossing) {
    body[data-we-glass-page][data-we-thinking-glass]:not([data-we-thinking-native]):not([data-we-code-banner-native]):not([data-we-code-banner-unstick])
      [data-conversation-scroll] [data-chat-flow] .md-code-block[data-we-code-banner-block] {
      animation: we-code-block-clip auto linear both;
      animation-timeline: view(block 0px);
      animation-range: exit-crossing;
    }
    @keyframes we-code-block-clip {
      from { clip-path: inset(0 round var(--dsl-code-block-border-radius, 12px)); }
      to { clip-path: inset(100% 0 0 round var(--dsl-code-block-border-radius, 12px)); }
    }
  }
  /* 用户气泡已经自带唯一的那张玻璃底板与霜，这里不再重复。 */
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [data-message-bubble]:not([role="tooltip"]) .md-code-block,
  body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] [class*="_bubble_"]:not([role="tooltip"]) .md-code-block {
    background: transparent !important;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
  /* VCP 用内联固定色；去掉它的不透明画布后正文才跟随主题。上面查过的 Shiki 原生前景色不动。 */
  body[data-we-glass-page][data-we-thinking-glass] [data-vcp-rawhtml] > div > div[data-we-vcp-code] > pre {
    background: transparent !important;
    color: var(--dsw-alias-label-primary) !important;
  }
  body[data-we-glass-page][data-we-thinking-glass] [data-vcp-rawhtml] > div > div[data-we-vcp-code] > div {
    background: transparent !important;
    color: var(--dsw-alias-label-secondary) !important;
  }
  body[data-we-glass-page][data-we-thinking-glass] [data-vcp-rawhtml] > div > div[data-we-vcp-code] > div > button {
    color: inherit !important;
  }
  body[data-we-glass-page][data-we-thinking-glass] [data-changed-files] {
    --changes-fill: transparent;
    --changes-hover: rgba(255, 255, 255, 0.05);
  }
  body[data-we-glass-page][data-we-thinking-glass] [data-changed-files] > button {
    background: transparent !important;
  }

  /* ── 正文原生挡（「思考块液态玻璃」三挡之三：thinkingNative；开关取自当前 profile，
     新装为作者预设，DEFAULTS 是缺键/非法回退与重置基线） ─────────────────────────────
     **只有正文内容**（消息气泡 / 代码块与行内代码 / 标签 / 分段 / 引用等
     markdown 家族）恢复 DSH 原生不透明实色；**输入框与对话画布保留玻璃**（输入卡吃
     --dsw-specific-input-major 与霜釉照旧、画布 bg-base 照旧透明透壁纸）。作用域因此收成
     **正文子树**：锚点 [data-chat-flow]（消息流，气泡 / markdown / 工具结果都在其内）与
     [data-vcp-rawhtml]（VCP 直出块，可与 chat-flow 平级）—— 输入区的
     --dsw-specific-input-major、画布的 bg-base、霜/釉元素规则**全部不碰**（把整列都钉回原生
     会让 composerSeat 的渐变底衬拿到原生值、屏上出现"输入区一条黑楔"）。:not() 豁免只保留在
     气泡那条上（见上面那组）。
     原生值全部是宿主 --dsw-static-* 静态调色板的 var 引用（从
     @deepseek-ai/dsh-client-ui-theme 的 design-platform 串逐条提取，浅/深两主题
     各一套）；字面量兜底防宿主改令牌名 —— 缺了它令牌无值会退成透明，正好是
     原生挡的反面。
     ⚠️ 门控属性由 glass-layer.js 写/撤（thinkingNative，赢过 thinkingGlass 的互斥见那边）；
     皮肤让路态整族摘门控时随 glass-layer.js 同批摘除。 */
  body[data-we-thinking-native] [data-chat-flow],
  body[data-we-thinking-native] [data-vcp-rawhtml] {
    --dsw-specific-bubble: var(--dsw-static-deepseek-50, #edf3fe);
    --dsw-alias-markdown-code-block: var(--dsw-static-neutral-bluish-50, #f9fafb);
    --dsw-alias-markdown-code-block-banner: var(--dsw-static-neutral-bluish-50, #f9fafb);
    --dsw-alias-markdown-inline-code: var(--dsw-static-neutral-50, #fafafa);
    --dsw-alias-markdown-tag: var(--dsw-static-neutral-bluish-75, #f1f3f5);
    --dsw-alias-markdown-code-segment-unselected: var(--dsw-static-neutral-bluish-75, #f1f3f5);
    --dsw-alias-markdown-code-segment-selected: var(--dsw-static-neutral-bluish-00, #fff);
    --dsw-alias-markdown-citation: var(--dsw-static-neutral-bluish-100, #ebeef2);
    --dsw-alias-markdown-placeholder: var(--dsw-static-neutral-bluish-60, #f5f6f7);
  }
  /* 深色档同形（原生值取宿主深色主题那一套；多一层属性选择器顶掉浅色定义，
     与文件里其余「深色孪生」同一做法）。 */
  body[data-ds-dark-theme][data-we-thinking-native] [data-chat-flow],
  body[data-ds-dark-theme][data-we-thinking-native] [data-vcp-rawhtml] {
    --dsw-specific-bubble: var(--dsw-static-neutral-bluish-850, #2c2c2e);
    --dsw-alias-markdown-code-block: var(--dsw-static-neutral-bluish-900, #1b1b1c);
    --dsw-alias-markdown-code-block-banner: var(--dsw-static-neutral-bluish-850, #2c2c2e);
    --dsw-alias-markdown-inline-code: var(--dsw-static-neutral-800, #292929);
    --dsw-alias-markdown-tag: var(--dsw-static-neutral-bluish-850, #2c2c2e);
    --dsw-alias-markdown-code-segment-unselected: var(--dsw-static-neutral-bluish-900, #1b1b1c);
    --dsw-alias-markdown-code-segment-selected: var(--dsw-static-neutral-bluish-800, #353638);
    --dsw-alias-markdown-citation: var(--dsw-static-neutral-bluish-800, #353638);
    --dsw-alias-markdown-placeholder: var(--dsw-static-neutral-bluish-850, #2c2c2e);
  }
  /* ── 输入框原生挡（composerNative；开关取自当前 profile，新装为作者预设，
     DEFAULTS 是缺键/非法回退与重置基线） ──────────────────────────────────────────
     目标：只把输入卡（composer）退回宿主原生，气泡 / 侧栏 / 设置窗的玻璃不变。
     做法与「正文原生挡」同形 —— 不靠关规则，而是把输入卡消费的令牌在**它自己的子树**里
     重声明回宿主静态值（取自 @deepseek-ai/dsh-client-ui-theme 的 design-platform：
     浅色 --dsw-static-neutral-bluish-00、深色 --dsw-static-neutral-bluish-850），
     字面量兜底防宿主改令牌名。门控属性由 glass-layer.js 写/撤。
     ⚠️ 工具弹卡（question / plan-review / approval）也读同一枚令牌，但它们是对话卡
     而不是输入框，本挡不碰 —— 要覆盖它们得另开一个开关谈。 */
  body[data-we-composer-native][data-we-glass-page] [data-composer-card] {
    --dsw-specific-input-major: var(--dsw-static-neutral-bluish-00, #ffffff);
  }
  body[data-ds-dark-theme][data-we-composer-native][data-we-glass-page] [data-composer-card] {
    --dsw-specific-input-major: var(--dsw-static-neutral-bluish-850, #2c2c2e);
  }

  /* ── 左侧栏液态玻璃（宿主原生左栏的玻璃接管；DEFAULTS 关，新装作者预设开） ──────────────────────
     原生左栏（会话列表 / 工作区那一列）在壁纸下只是**透明的洞**（本插件把
     --dsw-specific-sidebar-fill 置为 transparent），没有霜、没有底色 —— 主题那套
     「配色 / 玻璃颜色 / 玻璃透明度 / 雾化 / 边框」一个都到不了它。开关
     （body[data-we-left-sidebar]，设置键 leftSidebarGlass；DEFAULTS 关，新装作者预设开）给它挂上**与其余面板
     同一张配方表**：玻璃颜色（钳制后可读性底色）@ 玻璃透明度 压在可读性下限之上 +
     雾化（--we-blur）+ 边框（竖分割线）+ 配色（选中 / 悬停行、徽标、焦点环的高亮映射）。
     ⚠️ 门控是「页面玻璃锚点 + 本开关」两个：配方与有没有壁纸无关（无壁纸时这一列压着的
     是宿主自己的基色，同一张配方表照旧算出可读底色），壁纸在场只是让它重新"透出画面"。

     锚点：这一列**只有 CSS 模块哈希类名**（构建哈希，跨版本漂移，不得使用）。可钉的是
     **座位锚**：slot 渲染器给每个出口盖章 data-slot="<slotKey>"，左栏那个座位的出口
     div[data-slot="sidebar"] 正是这一列的**直接子元素** ⇒ 用 :has() 反向选中父元素。
     ⚠️ 不能把玻璃画在出口锚自己身上：它带 display:contents（座位渲染器的 ANCHOR_STYLE），
     **不生成盒子**，背景 / 模糊 / 边框全都画不出来。
     ⚠️ 子选择器（>）是刻意的：写宽一档会连带匹配到"任何祖先链里有该锚点"的元素。

     ── 装饰载体：宿主列本身不新增定位 / 层叠 / 包含块 ──────────────────────
     在宿主列上放定位 + z-index:0 的负层伪元素虽能避开 fixed 包含块，却会把
     第三方模态困在侧栏层叠上下文里。所以只有管理器验证区域后才接管底色；模糊在
     根级装饰叶节点上；不安全区域不盖运行标记，保留原生。 */
  body[data-we-glass-page][data-we-left-sidebar] div:where([data-we-surface-runtime="left-sidebar"]):has(> [data-slot="sidebar"]) {
    /* 宿主列不再承担定位或层叠；模糊只由根级装饰叶节点承担。 */
    /* 本面地板就地重算。--we-glass-fidelity 换成"全局保真度 × 滑杆系数"
       （glass.js 写入；80% 以下系数为 1 ⇒ 逐值等于全局），随后按标准组合式重声明地板 ——
       80% 以上系数线性放到 0，滑杆末端才真正"全透"。 */
    --we-glass-fidelity: var(--we-left-sidebar-fidelity);
    --we-readability-floor: calc(var(--we-readability-floor-base) * var(--we-glass-fidelity, 1));
    background-color: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-left-sidebar-alpha) * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    /* 顶层白光釉：与设置窗口同一道镜面渐变。它同时**顶掉**壳层 darwin 那条
       「淡蓝渐变 + fill 混色」的左栏背景（background-image 是同一长属性）。 */
    background-image: linear-gradient(180deg,
      rgba(255, 255, 255, var(--we-panel-sheen-a)) 0%,
      rgba(255, 255, 255, var(--we-panel-sheen-b)) 38%,
      rgba(255, 255, 255, var(--we-panel-sheen-c)) 100%);
    /* 模糊由根级装饰叶节点承担，不改变这一列的 fixed 包含块。 */
    /* 边框：这一列**内部**的描边（「新建会话」按钮、焦点环等）读 --dsw-alias-border-l3 ——
       壁纸令牌映射也接管 l1–l4（见上面两块映射），这里仍就地重声明 l3：让本列内的
       描边与「边框」滑杆同源、不依赖 body 上那块映射的级联位置（这一条**保留**）。
       ⚠️ 这一列**自己的竖分割线不画**（现场口径："左侧边栏右边框线不要显示，即使全局设置了
       边框拉到了90%"）：这一列已经是一整块玻璃，再画一条竖线就把它与会话区切成两半。
       ⚠️ 必须是**显式 none**，不能只是删掉那行声明：非 darwin 壳层自己有一条读
       --dsw-alias-border-l3 的边框，删声明会让它在别的平台上回来。判据见
       verify-glass-compositing 的 S2（含"种回发丝线即判红"的负对照）。 */
    --dsw-alias-border-l3: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
    border-right: none;
    /* 配色：与设置窗口同一组 accent 映射（选中 / 悬停行 = interactive-bg-hover，
       业务状态点 = state-business-primary，链接与强调文字 = brand-*），
       作用域只在这一列 —— 自定义属性沿 DOM 继承，出不去这一列的子树。 */
    --dsw-alias-interactive-bg-hover: color-mix(in srgb, var(--we-accent, #4f8cff) 14%, transparent);
    --dsw-alias-interactive-bg-hover-accent: color-mix(in srgb, var(--we-accent, #4f8cff) 18%, transparent);
    --dsw-alias-state-business-primary: var(--we-accent, #4f8cff);
    --dsw-alias-brand-primary: var(--we-accent, #4f8cff);
    --dsw-alias-brand-text: var(--we-accent, #4f8cff);
  }
  /* 根级容器只含本插件的装饰叶节点，永远位于内容下方，不包裹宿主组件。 */
  [data-we-surface-root] {
    position: fixed;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    -webkit-app-region: initial !important;
  }
  [data-we-surface-plate] {
    position: absolute;
    pointer-events: none;
  }
  body[data-we-glass-page][data-we-left-sidebar] [data-we-surface-plate="left-sidebar"] {
    -webkit-backdrop-filter: blur(var(--we-left-sidebar-blur)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-left-sidebar-blur)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
  }
  body[data-we-glass-page][data-we-sidebar-glass] [data-we-surface-plate="right-sidebar"] {
    -webkit-backdrop-filter: blur(var(--we-sidebar-blur)) saturate(var(--we-sidebar-saturate)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-sidebar-blur)) saturate(var(--we-sidebar-saturate)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
  }
  /* #532 S2-1：用户打开 liveGlassBlurYield 开关且实时壁纸在播（视频 / 场景内嵌视频
     有真实出帧，或场景 / 网页实时渲染已出首帧）时，右栏装饰叶不再挂滤镜。#532 的
     A/B/C/D/E 对照证明这块成本来自
     plate 存在本身，9px 与 16px、动态与静态背景都近乎无差，所以这里整个摘掉而不是
     调小半径。开关取自当前 profile（新装为作者预设，DEFAULTS 是缺键/非法回退与
     重置基线）；关时保持原观感；门控由 applyGlassLayer 按开关与实际播放态写出。
     面板自己的可读性地板、染色、釉光与渐变不在本规则里，暂停 / 静态 / 仅选图片时
     门摘掉、原磨砂原样回来。 */
  body[data-we-glass-page][data-we-sidebar-glass][data-we-right-blur-yield="on"] [data-we-surface-plate="right-sidebar"] {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
  /* 方案 A：内圆壳底板降霜 —— 与 #532 S2-1 右栏降霜同源同态。
     内圆模式（themeMode=glass + glassInnerCornersBeta）下，全视口单层外框底板
     [data-we-shell-backdrop="1"] 的 backdrop-filter 会对整屏背景（含壁纸实时帧）
     逐帧取样模糊；实时壁纸在播时这是 GPU 拉满的大头（同一组隔离测量的结论：滤镜在
     播放中的 4K 视频上方抬一个台阶，摘掉回落的幅度远大于缩小半径）。liveShellBlurYield
     开关显式开启后，同一组「在播」判据成立时只摘这块底板的滤镜；可读性地板
     （--we-readability-floor）、釉层与主题基底都在 background-* 上，不在本规则里 ⇒
     文字对比度保持，暂停 / 静态 / 仅选图片时门摘掉、内圆磨砂原样回来。 */
  body[data-we-glass-page][data-we-shell-blur-yield="on"] [data-we-shell-backdrop="1"] {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
  /* 深色：同一张表、同一组层权重，只有未写入时的 CSS 回退玻璃色与高亮mix 不同（与设置窗口深色那条同形）。 */
  body[data-ds-dark-theme][data-we-glass-page][data-we-left-sidebar] div:where([data-we-surface-runtime="left-sidebar"]):has(> [data-slot="sidebar"]) {
    /* 同一系数；暗档 base 0.59 由主题块给 ⇒ 80 以下逐值不变。 */
    --we-glass-fidelity: var(--we-left-sidebar-fidelity);
    --we-readability-floor: calc(var(--we-readability-floor-base) * var(--we-glass-fidelity, 1));
    background-color: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-left-sidebar-alpha) * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    background-image: linear-gradient(180deg,
      rgba(255, 255, 255, var(--we-panel-sheen-a)) 0%,
      rgba(255, 255, 255, var(--we-panel-sheen-b)) 38%,
      rgba(255, 255, 255, var(--we-panel-sheen-c)) 100%);
    --dsw-alias-interactive-bg-hover: color-mix(in srgb, var(--we-accent, #4f8cff) 14%, rgba(255, 255, 255, 0.04));
  }
  /* 无 backdrop-filter：同一政策 —— 近不透明玻璃，文字绝不直接落在壁纸上
     （模糊被关掉后，半透明 + 无霜等于把左侧栏文字放到花壁纸上）。 */
  @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    body[data-we-glass-page][data-we-left-sidebar] div:where([data-we-surface-runtime="left-sidebar"]):has(> [data-slot="sidebar"]) {
      background-color: color-mix(in srgb, var(--we-surface-tint-light, #ffffff) 92%, transparent);
      background-image: none;
    }
    body[data-ds-dark-theme][data-we-glass-page][data-we-left-sidebar] div:where([data-we-surface-runtime="left-sidebar"]):has(> [data-slot="sidebar"]) {
      background-color: color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) 92%, transparent);
    }
  }
  /* ── 左侧栏「玻璃认领不了」时的近不透明兜底（几何证据门控，不按视口宽度） ──────────────────────────────────
     政策沿用 **文字绝不直接落在壁纸上**。宿主若把左栏放进带 transform 的抽屉 /
     固定覆盖层，或被祖先裁掉，根级装饰叶的 backdrop-filter 要么采样不到有效矩形、要么被
     静默废掉 ⇒ 玻璃配方只剩「半透明、没有霜」，正文直接压在壁纸上。这一档给 92% 近不透明
     底、显式关掉釉光，与软件光栅回退那组逐字同口径。

     ⚠️ **门控不是视口宽度**：宽度从来不是「模糊能不能用」的判据 —— 桌面壳在窄视口只会
     把左栏收成 rail，或在用户手动展开时把它放回**普通 grid 列**（实测 840px 展开态：
     列宽 280、祖先链里没有任何 transform / fixed / filter，底板 blur 正常）。所以不要用
     max-width: 1100px 这类宽度兜底（会把一整块可用玻璃刷成不透明板）；兜底由 glass-surfaces 的
     resolver 判出 unsafe-root-geometry 时给这一列打 [data-we-left-sidebar-solid]，几何恢复安全
     立刻摘掉、玻璃回来。
     ⚠️ 选择器只认这个标记：标记写出的前提已经是「这一列此刻可见、且玻璃认领不了」，
        再叠模式 / 宽度条件只会重复判断，并且再次误伤能正常出玻璃的布局。 */
  body[data-we-glass-page][data-we-left-sidebar] div[data-we-left-sidebar-solid]:has(> [data-slot="sidebar"]) {
    background-color: color-mix(in srgb, var(--we-surface-tint-light, #ffffff) 92%, transparent) !important;
    background-image: none !important;
  }
  body[data-ds-dark-theme][data-we-glass-page][data-we-left-sidebar] div[data-we-left-sidebar-solid]:has(> [data-slot="sidebar"]) {
    background-color: color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) 92%, transparent) !important;
  }

  /* ── 侧边栏四角圆角 / 直角（外观 → 侧边栏圆角） ────────────────────────────────────────────
     左右两条侧栏各自一套：**统一档**（6 / 12 / 20 px）写 border-radius 简写，四角开关
     写 border-*-radius 长属性覆盖它。设置真源见 lib/settings-schema.js 的
     leftSidebarCornerRadius / rightSidebarCornerRadius 与两族 Square* 键；属性由
     glass.js 的 applyGlass 写出。

     ⚠️ **顺序即语义**：简写会一次性设置四个角 ⇒ 四角规则必须排在简写规则**之后**，
        否则被简写覆盖（与 dsh-myskin 同款，见其 regions.ts 的 hoistShorthand）。
     ⚠️ 左栏锚点与「左侧栏液态玻璃」同一条：座位出口 div[data-slot="sidebar"] 带
        display:contents、**不生成盒子**，背景 / 圆角都画不出来 ⇒ 只能 :has() 反向选父元素。
     ⚠️ 右栏锚点**必须**带 [data-sidebar-right-open]：容器收起时仍挂在布局里（只把子元素
        visibility:hidden），裸锚会给收起态留一块板子（与右栏玻璃同一条护栏）。
     ⚠️ 统一档选「跟随原生」且四角都不直角时 body 上没有任何属性 ⇒ 本块全部不生效，
        逐字节不变。
     ⚠️ 宿主原生左栏与右栏面板都**不带圆角**（*_sidebarCol 只有底色 + 右分割线；
        右栏面板的圆角长在内部 pane 上）⇒「圆角」靠统一档给 px 值才看得见。 */
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-left-sidebar-radius] div:where(#root > * > *, #root > * > * > *):has(> [data-slot="sidebar"]) {
    border-radius: var(--we-left-sidebar-radius) !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-left-sidebar-square~="tl"] div:where(#root > * > *, #root > * > * > *):has(> [data-slot="sidebar"]) { border-top-left-radius: 0 !important; }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-left-sidebar-square~="tr"] div:where(#root > * > *, #root > * > * > *):has(> [data-slot="sidebar"]) { border-top-right-radius: 0 !important; }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-left-sidebar-square~="br"] div:where(#root > * > *, #root > * > * > *):has(> [data-slot="sidebar"]) { border-bottom-right-radius: 0 !important; }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-left-sidebar-square~="bl"] div:where(#root > * > *, #root > * > * > *):has(> [data-slot="sidebar"]) { border-bottom-left-radius: 0 !important; }
  /* 左栏圆角一开，紧挨着的中央列（宿主 centerCol）那条 border-left 0.5px 仍是整列高：
     从窗口顶边直画到底边 ⇒ 圆角处有一截细线悬在侧栏之外（用户实测，边框 90% 时明显）。
     圆角套在侧栏列上，所以把同一条发丝线改画成侧栏列自己的 inset 阴影：
     inset -0.5px 0 0 0 与原来的 border 同宽、同色（alpha 仍由「边框」滑杆驱动），
     而 inset 阴影会沿 border-radius 走弧线；四角开关写着直角时圆角为 0，线自然直着顶到边。
     同时把中央列原来的 border-left 显式置 none，避免出现两条线。
     ⚠️ 只在侧栏圆角属性在场时切换（该属性只在玻璃模式且内圆 Beta 关时写出）：
        原生档（无属性）保持宿主 centerCol 线原样，逐字节不变。
     ⚠️ 不改回 border-right：S2 判据要求左栏自己的 border-right 显式 none；
        inset 阴影不画左/上/下三边，只沿右边缘（以及右上、右下圆角弧）走。 */
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-left-sidebar-radius] div:where(#root > * > *, #root > * > * > *):has(> [data-slot="sidebar"]) {
    box-shadow: inset -0.5px 0 0 0 rgba(180, 180, 180, var(--we-border-alpha, 0.35)) !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-left-sidebar-radius] div:where(#root > * > *, #root > * > * > *):has(> [data-slot="sidebar"]) + div {
    border-left: none !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-right-sidebar-radius] [data-sidebar-right-panel][data-sidebar-right-open] {
    border-radius: var(--we-right-sidebar-radius) !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-right-sidebar-square~="tl"] [data-sidebar-right-panel][data-sidebar-right-open] { border-top-left-radius: 0 !important; }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-right-sidebar-square~="tr"] [data-sidebar-right-panel][data-sidebar-right-open] { border-top-right-radius: 0 !important; }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-right-sidebar-square~="br"] [data-sidebar-right-panel][data-sidebar-right-open] { border-bottom-right-radius: 0 !important; }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-right-sidebar-square~="bl"] [data-sidebar-right-panel][data-sidebar-right-open] { border-bottom-left-radius: 0 !important; }
  /* 圆角一开，右栏左边缘那条**竖直分割线**（dockkit 拖拽手柄的 ::before：0.5px 宽、
      top:0/bottom:0 全高）就成了"圆角旁边的一道直角"（用户实测截图）。让它跟着
      圆角缩进：上面那个角是圆的 ⇒ 线从半径处开始；下面那个角是圆的 ⇒ 线到半径处结束；
     对应的角标了直角 ⇒ 那条边不动（线照旧顶到边）。
     ⚠️ 不要限定它「住在面板里」：那条线可能挂在面板的兄弟节点上（用户实测面板内选择器
         匹配不到）；仍然排除 pane 内部的 split 分割线（那是别的布局，缩进它会画错）。
     ⚠️ 手柄本体（可拖拽的命中区）不动，只是那条线变短 —— 拖拽能力一点没少。
     ⚠️ 兜底：--we-right-sidebar-radius 与门控属性由 glass.js 同批写出（零兜底读取）。 */
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-right-sidebar-radius]:not([data-we-right-sidebar-square~="tl"]) [data-dockkit-divider]:not([data-dockkit-pane] *)::before {
    top: var(--we-right-sidebar-radius) !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-right-sidebar-radius]:not([data-we-right-sidebar-square~="bl"]) [data-dockkit-divider]:not([data-dockkit-pane] *)::before {
    bottom: var(--we-right-sidebar-radius) !important;
  }
  /* 宿主第二处画同一条线的地方：**第一列 dock 的 tab host 上的 border-left**（0.5px、
     颜色同 --dsw-alias-border-l4，见前端包 _tabCell_[data-dockkit-host=dock][data-dockkit-column="0"]
     > ._tabHost_ 那条规则）。它画在那个元素**自己**的边上，不跟着面板的圆角走 ⇒ 圆角一开就是
     一道直角。锚点用"第一列 dock 的直接子元素"这个**结构事实**：宿主给它的是 CSS-module 哈希
     类名，不能当锚点（跨构建会漂）。 */
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-right-sidebar-radius] [data-sidebar-right-panel][data-sidebar-right-open] [data-dockkit-host="dock"][data-dockkit-column="0"] > * {
    border-left: none !important;
  }

  /* ── 标题栏液态玻璃（壳层顶栏的玻璃接管） ──────────────────────────────────────────────
     开关（body[data-we-titlebar-glass]，设置键 titlebarGlass；开关取自当前 profile，
     新装为作者预设，DEFAULTS 是缺键/非法回退与重置基线）把顶栏改挂**与其余
     面板同一张配方表**，且与左侧栏那条**逐条同形**。

     ⚠️ **锚点**：Windows 形态的顶栏不是元素，而是 AppFrame 那条 grid 容器的**伪元素**
        （content 空、height = --dsh-windows-titlebar-height、app-region: drag、
        background = --dsw-specific-sidebar-fill）—— 它是顶栏唯一的那一层，也是"文字下方
        那块底"的全部来源 ⇒ 玻璃必须画在**这个伪元素**上，直接替换它的 background。
        壳层类名 .dshDesktopFrameTitlebar / .dshDesktopFrame / --dsh-desktop-frame-fill
        在当前 DSH Desktop 里**都不存在**（app.asar 字面扫描命中 0 次），不得用作锚点。
     ⚠️ **锚点为什么不用 [data-sidebar-collapsed]**：AppFrame 只在**收起**时才渲染该属性
        ⇒ 把条件属性写进选择器会让本块在常态展开态**恒不生效**。data-rightbar-* 同理。
     ⚠️ **锚点只用一条**：运行时锚点 [data-we-titlebar-anchor] 由玻璃层探针写在顶栏容器上
        （glass-layer.js 的 findTitlebarFrame：座位祖先链 → 含侧栏/对话列兜底 → ≥70% 视口的
        单类 *_frame 兜底），不看宿主构建哈希 ⇒ 宿主换构建也不会静默失效；运行时实测
        n1=1 / n3=1。两条硬门是 [data-windows-titlebar]（壳层写进 <html>，只在 Windows
        Electron 形态；实测 winTB=1）与 body[data-we-adapter^="desktop-"]（本插件自己挂；
        实测 ad=desktop-official）。两条硬约束：
        ⇒ 结论一：**绝不把"未经本引擎验证的选择器"与"已验证的"放进同一个逗号列表** —— CSS
          选择器列表一损俱损（一个不被接受，整条规则连同能命中的一起被丢弃，表现为"变量全对、
          背景与模糊都没算出来"，与"锚点没选对"的现象完全一样，极易误判）；要并存必须拆成
          两条独立规则（一条失效只丢它自己）。
        ⇒ 结论二：**嵌套 :has()**（:has() 里再套 :has()）本壳层的 Chromium 不接受（会抛异常）；
          不要把任何嵌套 :has() 并进规则列表。左栏座位仍是**单层** :has(> [data-slot="sidebar"])，
          它能用不代表嵌套写法可用 —— 别把左栏的经验外推（它也不在消息祖先链上）。
        探针失效的兜底将来若要加，必须**另起一条规则**，不得并进逗号列表。
     ⚠️ **本块的结构分工**：底色 / 釉光 / accent 在下面这条 ::before；模糊在紧随其后的
        ::after —— 为什么必须分两层、绘制顺序、以及 fixed 包含块的坑，见那条规则的注释。
     ⚠️ **"不要有任何色差"是本块的第一约束**：底色的 color-mix 权重与五条 accent 映射与左侧栏
        **逐字相同**（判据 TB4）。釉光**刻意不同**（判据 TB4a）—— 停靠点是百分比，装进两个高度差
        27.8 倍的盒子会算出不同值，见 ::before 那条注释。两面都**不画分割线**（本面判据 TB6，
        左栏判据 S2）。⚠️ 任何调色改动都必须**同时**改这两块，否则色差立刻出现。
     ⚠️ **可覆盖性**：本块用 !important —— 壳层那条 :before 声明同特异度但写在别的样式表里，
        靠加载顺序取胜不可靠；伪元素只此一层，覆盖它没有副作用。 */
  html[data-windows-titlebar] body[data-we-glass-page][data-we-titlebar-glass][data-we-adapter^="desktop-"] [data-we-titlebar-anchor]::before {
    /* 底色：压掉壳层那条 background: var(--dsw-specific-sidebar-fill)，换成与左侧栏
       **逐条同形**的配方（只有面变量 --we-titlebar-alpha 替 --we-left-sidebar-alpha）。
       ⚠️ 必须写成 background-color + background-image 两条**分开的**声明（不是
       background 简写）——简写会把同名的 background-* 长属性一次性重置，而本块与
       左侧栏的"逐条同形"判据（verify-glass-compositing）正是按声明对声明比对的。 */
    background-color: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-titlebar-alpha) * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%)) !important;
    /* 顶层白光釉 —— **必须是恒定值，不能沿用左栏那条三段渐变**（实测）：
       渐变的停靠点是**百分比**（0% / 38% / 100%），同一条声明装进两个高度差 27.8 倍的
       盒子里会算出**完全不同**的白釉强度 ——
         · 标题栏 ::before 高 **40px**：0.10 →(15px) 0.03 →(40px) 0.05，整段均值 0.0495；
         · 侧栏列高 **1111.33px**：0.10 →(422px) 0.03，其顶部 40px 均值 0.0967。
       交界处台阶 = 0.10 − 0.05 = **0.05 白釉**，整段差 **0.047** ⇒ 肉眼可见的色差。
       而 TB4 判据比的是**声明文本**（两条逐字相同 ⇒ PASS），完全看不见这个 ——
       因为差异出在**盒子尺寸**上，不在配方上。"声明逐字相同 ⇒ 无色差"对**盒子相对**的
       声明（百分比停靠点）是**不成立**的，这条注释就是那个反例。
       所以本面只用 sheen-a 一个停靠点（恒定 0.10）。左栏顶部 40px 实际是
       0.10 → 0.0934（只漂 0.0066，远低于感知阈值），所以恒定值与之等效。
       ⚠️ 判据见 verify-glass-compositing 的 TB4a（改回三段渐变会被判红）。 */
    background-image: linear-gradient(180deg,
      rgba(255, 255, 255, var(--we-panel-sheen-a)) 0%,
      rgba(255, 255, 255, var(--we-panel-sheen-a)) 100%) !important;
    /* ⚠️ 模糊**不在这里**，在紧随其后的 ::after 上（理由见那条规则的注释）。 */
    /* ⚠️ **不画底分割线**（现场口径）：左栏按 S2 判据是**显式 border-right: none**
       （"这一列已经是一整块玻璃，再画一条线就把它切成两半"）—— 同一条政策必须两面一致，
       否则那条线本身就是色差。
       ⚠️ 判据见 verify-glass-compositing 的 TB6（把线种回去会被判红）。 */
    /* 配色：与左栏**同一组** accent 映射（已由上方 CSS-ENGINE 判据验证逐条 SAME）。 */
    --dsw-alias-interactive-bg-hover: color-mix(in srgb, var(--we-accent, #4f8cff) 14%, transparent);
    --dsw-alias-interactive-bg-hover-accent: color-mix(in srgb, var(--we-accent, #4f8cff) 18%, transparent);
    --dsw-alias-state-business-primary: var(--we-accent, #4f8cff);
    --dsw-alias-brand-primary: var(--we-accent, #4f8cff);
    --dsw-alias-brand-text: var(--we-accent, #4f8cff);
  }
  /* ── 标题栏的**模糊层**：另起一个 ::after ────────────────────────────────────────────
     为什么必须是两个伪元素：左栏是「底色在**元素**、模糊在其 ::before（绘制在底色**之上**）」
     ⇒ 结果 = F(壁纸 ⊕ 底色)，底色**经过** saturate(1.8) / brightness(1.04) 滤镜；若把底色
     与模糊写在**同一个** ::before 上 ⇒ 结果 = 底色 ⊕ F(壁纸)，底色**不经过**滤镜 ⇒ 两面在
     数值完全相同的情况下仍出色差。所以底色留在壳层的 ::before（上一条规则），模糊另起
     ::after（::before 先、::after 后绘制 ⇒ ::after 的 backdrop 恰好**含** ::before 的底色，
     与左栏逐像素同构）。
     ⚠️ 几何必须与壳层那条 ::before 完全一致（inset:0 0 auto + 标题栏高度），否则两层错位露边。
     ⚠️ ::after 没有后代 ⇒ 永不成为 position:fixed 的包含块（同一理由）；
        pointer-events:none ⇒ 不挡壳层 ::before 的 app-region 拖拽区，也不挡壳层 z-index:30 的固定按钮。
     ⚠️ 不写 z-index（保持 auto）：这样才能在 ::before **之上**按树序绘制；写成 -1 会掉到
        frame 底色之下，甚至跑到壁纸后面。 */
  html[data-windows-titlebar] body[data-we-glass-page][data-we-titlebar-glass][data-we-adapter^="desktop-"] [data-we-titlebar-anchor]::after {
    content: "";
    position: absolute;
    inset: 0 0 auto;
    height: var(--dsh-windows-titlebar-height, 40px);
    pointer-events: none;
    -webkit-backdrop-filter: blur(var(--we-titlebar-blur)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01) !important;
    backdrop-filter: blur(var(--we-titlebar-blur)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01) !important;
  }
  /* 深色：同一张表、同一组层权重，只有未写入时的 CSS 回退玻璃色与高亮 mix 不同（与左栏深色那条同形）。
     ⚠️ 釉光必须**和浅色那条一样恒定**（单停靠点 sheen-a）：照抄左栏三段渐变就会重现
        那个"盒尺寸色差" —— 40px 与 1111px 两个盒子会算出不同白釉强度。
        TB4a 对深浅两条都跑。 */
  html[data-windows-titlebar] body[data-ds-dark-theme][data-we-glass-page][data-we-titlebar-glass][data-we-adapter^="desktop-"] [data-we-titlebar-anchor]::before {
    background-color: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-titlebar-alpha) * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%)) !important;
    background-image: linear-gradient(180deg,
      rgba(255, 255, 255, var(--we-panel-sheen-a)) 0%,
      rgba(255, 255, 255, var(--we-panel-sheen-a)) 100%) !important;
    --dsw-alias-interactive-bg-hover: color-mix(in srgb, var(--we-accent, #4f8cff) 14%, rgba(255, 255, 255, 0.04));
  }
  /* 无 backdrop-filter：同一政策 —— 近不透明玻璃，顶栏文字绝不直接落在壁纸上。 */
  @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    html[data-windows-titlebar] body[data-we-glass-page][data-we-titlebar-glass][data-we-adapter^="desktop-"] [data-we-titlebar-anchor]::before {
      background: color-mix(in srgb, var(--we-surface-tint-light, #ffffff) 92%, transparent) !important;
    }
    html[data-windows-titlebar] body[data-ds-dark-theme][data-we-glass-page][data-we-titlebar-glass][data-we-adapter^="desktop-"] [data-we-titlebar-anchor]::before {
      background: color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) 92%, transparent) !important;
    }
    /* 模糊层整个不存在：本档不支持 backdrop-filter，留着 ::after 只会多一层
       什么都画不出来的绝对定位块（含 pointer-events:none 的空层）。 */
    html[data-windows-titlebar] body[data-we-glass-page][data-we-titlebar-glass][data-we-adapter^="desktop-"] [data-we-titlebar-anchor]::after {
      content: none;
    }
  }
  /* 侧栏的釉取哪一份：跟随全局 ⇒ 与左栏同一道（--we-panel-sheen-*）；
     自定义 ⇒ "随透明度衰减"曲线（--we-sidebar-sheen）。两档都只定义变量，
     面板规则本身不必分叉。 */
  body[data-we-sidebar-follow] {
    --we-sidebar-sheen-a: var(--we-panel-sheen-a);
    --we-sidebar-sheen-b: var(--we-panel-sheen-b);
    --we-sidebar-sheen-c: var(--we-panel-sheen-c);
  }
  body[data-we-sidebar-glass]:not([data-we-sidebar-follow]) {
    --we-sidebar-sheen-a: calc(var(--we-sidebar-sheen) * 0.14);
    --we-sidebar-sheen-b: calc(var(--we-sidebar-sheen) * 0.04);
    --we-sidebar-sheen-c: calc(var(--we-sidebar-sheen) * 0.01);
  }

  /* ── dsh-better-sidebar 玻璃 ───────────────────────────────────────────────
     侧栏外壳被 portal 到 <body>，带稳定宿主属性 data-dsh-better-sidebar（插件自己的挂载
     代码打的），所以可以整棵子树定向，不依赖 CSS-module 哈希。它的根面板读不透明的
     --dsw-alias-bg-layer-1（就是「黑框」的来源）—— 给它们与 composer / 气泡同一套清澈的
     液态玻璃配方（淡镜面釉 + 轻柔霜熔）。
     与对话面不同，侧栏玻璃**完全独立于壁纸**：宿主原生面或任何背景来源都能染、能霜，
     不需要假装有插件壁纸。总开关 body[data-we-sidebar-glass]（侧栏液态玻璃）管整段适配；
     模糊 / 饱和度 / 透明度 / 底色各有旋钮（--we-sidebar-*，来自 侧栏模糊 / 侧栏透明度 /
     侧栏玻璃颜色）⇒ 侧栏可以单独调，不碰「玻璃 / 玻璃透明度」滑杆。
     内层画同款不透明令牌的 chrome 面也给半透明底；模糊只挂在根面板上（每个外壳一层霜）。 */
  /* 未知 better-sidebar 内部布局保留原生，官方停靠区域由统一表面管理识别。 */

  /* ── 官方右侧栏 ───────────────────────────────────────────────────────────────
     右栏住在**原生** sidebar 里：better-sidebar 只把自己的页签注册进去、保留底部 dock。
     原生面板画 background: var(--dsw-alias-bg-base) —— 正是壁纸激活时我们设成透明的那个
     令牌 —— 不适配的话整列会全透且没霜。面板靠稳定的 data 属性定位
     （data-sidebar-right-panel="push"|"fullscreen"；P3OORG_panel 这类 module 哈希会在
     宿主构建之间漂移，不能用）。侧栏液态玻璃总开关与 better-sidebar 玻璃共用同一套霜配方
     和侧栏模糊 / 透明度 / 玻璃颜色旋钮；关掉开关，面板退回主题的不透明层色 ⇒
     「关闭则恢复原生外观」在这里同样成立。

     折叠机制：**容器**保持挂载且占满宽度（留给滑出动画、pointer-events:none），只有**子元素**
     用 visibility:hidden 隐藏，由宿主仅在展开时写的 data-sidebar-right-open 门控。容器自己
     没有背景 —— 所以任何直接画在 [data-sidebar-right-panel] 上的底板，在面板关闭时会继续
     停在壁纸上（「右栏关了还是一块灰 / 玻璃」）。因此下面所有给容器上色的规则都限定在
     [data-sidebar-right-open]，并显式清掉关闭态，避免旧底色残留。
     ⚠️ 同类陷阱：凡是「宿主容器留在布局里、只靠子元素隐藏」的元素都不能无条件上色；
     护栏见 test/verify-host-paint-scope.mjs。 */
  body[data-we-glass-page] [data-sidebar-right-panel][data-sidebar-right-open] {
    /* 侧栏玻璃总开关关闭时的兜底：面板必须**不透明**（否则文字直接压在壁纸上）。
       --dsw-alias-bg-layer-* 在壁纸下已被改写成玻璃配方 ⇒ 这里读插件自己的面板色。 */
    background-color: var(--we-panel-color, #1e1f26);
  }
  /* 层叠（dockkit 层级体系）：backdrop-filter 让本面板自成层叠
     上下文（z=auto 档）。宿主的层级设计是「面板内部的 dock 单元消费
     --dsh-dockkit-dock-layer（常态 10 / 右栏全屏 40）」——层叠上下文一成，这个 z
     被困在面板内部，整个面板作为原子跌回 z=auto，被会话列里宿主自己的更高层内容
     （hero 输入卡 z=1 / composerSeat z=7，同为根层叠上下文里的 flex 项）反压：
     push / 收起态没有空间重叠所以看不出来，唯独「右栏全屏」面板与对话列重叠时，
     输入卡与 hero 标题会穿透玻璃面板叠在侧栏上（截图形态）。
     所以玻璃开着时把面板本身抬到宿主为它设计的同一层——该 var 就声明在面板上，
     全屏时自动解析为 40，与内部 dock 单元原生取得的层完全一致；玻璃关着（主开关
     兜底只上不透明底色）与软件光栅回退档（backdrop-filter 显式 none）都不成层叠
     上下文，保持原生绘制顺序，无需此抬升。 */
  body[data-we-sidebar-glass] [data-sidebar-right-panel][data-sidebar-right-open]:where([data-we-surface-runtime="right-sidebar"]) {
    background-color: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-sidebar-color) var(--we-sidebar-tint), transparent) calc((1 - var(--we-readability-floor)) * 100%)) !important;
    background-image: linear-gradient(180deg,
      rgba(255, 255, 255, var(--we-sidebar-sheen-a)),
      rgba(255, 255, 255, var(--we-sidebar-sheen-b)) 38%,
      rgba(255, 255, 255, var(--we-sidebar-sheen-c))) !important;
    /* 模糊在独立叶节点，宿主 dock 内容仍按其原生层级绘制。
       外沿描边不画（左栏玻璃也不画）—— 宿主 inset 三明治由
       body[data-we-sidebar-glass] 的 box-shadow:none 规则兜住。 */
  }
  body[data-ds-dark-theme][data-we-sidebar-glass] [data-sidebar-right-panel][data-sidebar-right-open]:where([data-we-surface-runtime="right-sidebar"]) {
    background-color: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-sidebar-color) calc(var(--we-sidebar-tint) * 0.65), transparent) calc((1 - var(--we-readability-floor)) * 100%)) !important;
  }
  /* fullscreen 是宿主明确声明的前景 dock 模式；只抬面板自身，不改共享祖先或第三方节点。 */
  body[data-we-glass-page] [data-sidebar-right-panel="fullscreen"][data-sidebar-right-open]:where([data-we-surface-runtime="right-sidebar"]) {
    z-index: var(--dsh-dockkit-dock-layer, 40);
  }
  /* ── 右侧栏不画外沿描边（与左栏玻璃同一政策） ────────────────────────────────────────────────
     门控在玻璃开关本身（不要挂在圆角档上：圆角=跟随原生时整段不匹配）：
     只要右栏是玻璃面，就不留宿主原生描边 / 竖线；关掉玻璃后宿主外观逐字节恢复。
     ⚠️ 面板那条沿用玻璃面自己的运行时锚点（:where([data-we-surface-runtime="right-sidebar"])）——
        没被表面管理认领的面不画玻璃，也就不清描边（保持原生外观）。 */
  body[data-we-sidebar-glass] [data-sidebar-right-panel][data-sidebar-right-open]:where([data-we-surface-runtime="right-sidebar"]) {
    box-shadow: none !important;
  }
  body[data-we-sidebar-glass] [data-dockkit-divider]:not([data-dockkit-pane] *)::before {
    border: none !important;
    background: none !important;
  }
  body[data-we-sidebar-glass] [data-dockkit-host="dock"][data-dockkit-column="0"],
  body[data-we-sidebar-glass] [data-dockkit-host="dock"][data-dockkit-column="0"] > * {
    border-left: none !important;
    box-shadow: none !important;
  }
  /* 折叠态：宿主容器自己不带背景 —— 我们也不上，无论总开关什么状态。 */
  body[data-we-glass-page] [data-sidebar-right-panel]:not([data-sidebar-right-open]) {
    background: none !important;
    background-image: none !important;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
    box-shadow: none !important;
  }
  /* 无 backdrop-filter 支持：近不透明染色底板，与上面 better-sidebar 玻璃同一政策。 */
  @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    body[data-we-sidebar-glass] [data-sidebar-right-panel][data-sidebar-right-open]:where([data-we-surface-runtime="right-sidebar"]) {
      background-color: color-mix(in srgb, var(--we-sidebar-color) 92%, transparent) !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
    }
  }

  /* ── 外圆主题：左右侧栏「跟随」时与主对话框同款玻璃 ───────────────────────────────
     外圆（themeMode=glass 且未开内圆）下，左栏「跟随」（leftSidebarGlass 且
     glassMode.leftSidebar 非 custom）与右栏「跟随」（sidebarGlass 且
     sidebarFollowGlobal，未开全透明）直接复用主对话框输入卡的底色令牌
     --dsw-specific-input-major（与输入卡片同一份颜色、明暗系数与可读性地板）
     和对话玻璃同一条镜面釉；模糊 / 饱和度 / 亮度本就在跟随态取自全局、与
     对话玻璃同值，改的只是底色与釉光这两处原本会分叉的配方。
     ⚠️ 只在真正支持 backdrop-filter 且不是软件回退时生效：不支持时各自原有的
     92% 不透明回退仍然赢；全透明档会摘掉跟随属性本身（见 glass-layer.js / glass.js），
     本组不命中。
     ⚠️ 选择器带 data-we-glass-page、主题门（非 light/dark）与内圆排除；未开
     跟随（自定义 / 关闭）时不匹配，原配方与滑块行为保留。 */
  @supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"]):not([data-we-inner-corners-beta="on"]):not([data-we-glass-fallback])[data-we-left-sidebar][data-we-left-sidebar-follow]
      div:where([data-we-surface-runtime="left-sidebar"]):has(> [data-slot="sidebar"]) {
      background-color: var(--dsw-specific-input-major) !important;
      background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.05) 38%, rgba(255, 255, 255, 0.02)) !important;
    }
    body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"]):not([data-we-inner-corners-beta="on"]):not([data-we-glass-fallback])[data-we-sidebar-glass][data-we-sidebar-follow]
      [data-sidebar-right-panel][data-sidebar-right-open]:where([data-we-surface-runtime="right-sidebar"]) {
      background-color: var(--dsw-specific-input-major) !important;
      background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.05) 38%, rgba(255, 255, 255, 0.02)) !important;
    }
  }

  /* ── dsh-better-sidebar 内容面：近不透明染色玻璃 ─────────────────────────────────────
     编辑器（CodeMirror）本来就是透明底，终端背景读 --dsw-alias-bg-base —— 我们必须让它
     保持透明才能透出壁纸。但它们的固定配色（语法高亮 / ANSI 色）是为**不透明**背板设计的
     （One Dark/Light、xterm 主题）：放在全霜的合成面上，中灰注释等会失去对比度
     （实测注释灰 1.7–2.3:1，看不清）。
     全不透明能救可读性，却毁掉玻璃观感。折中：**近不透明染色玻璃底板** —— 主题面板色
     （--dsw-alias-bg-layer-1）取 88%，壁纸的柔光仍透得出（还像玻璃），合成结果又足够
     深/亮，容得下那套内容配色。用 内容面透明度 / 内容面底色 调
     （--we-content-surface-alpha / --we-content-surface-color；颜色留空 = 跟随主题面板色）。
     侧栏总开关同样门控这些面：关掉即完整恢复原生侧栏，即使壁纸还在。
     .cm-editor / .xterm 是库级全局类名（在侧栏各次构建间稳定）。
     编辑器 / 预览页签渲染在**原生**右栏里（[data-sidebar-right-panel]）—— 同一张底板
     也要覆盖那里的内容面，否则那些页签的 内容面透明度 / 内容面底色 不生效。 */
  body[data-we-sidebar-glass] :where([data-we-surface-runtime="content"]) {
    background-color: color-mix(in srgb, var(--we-content-surface-color, var(--we-panel-color, #1e1f26)) max(calc(var(--we-readability-floor) * 100%), var(--we-content-surface-alpha, 88%)), transparent) !important;
  }
  /* 阅读文件页的**兜底底板**（同一张内容面配方）：表面策略系统在"认领失败"时会把
     data-we-surface-runtime 撤掉（preserve / hidden / 多实例不猜），那时这一页就完全
     没有底色 —— 而它是最需要稳定阅读底的一张。这条规则按**锚点**直接给底，
     与上面那条策略规则同配方、同可读性地板 ⇒ 两套都在时观感一致，策略接管时覆盖它。
     ⚠️ 只作用于打开态右栏（与官方右栏那组同一纪律，见上方注释）。 */
  body[data-we-sidebar-glass] [data-sidebar-right-panel][data-sidebar-right-open] [data-document-preview] {
    background-color: color-mix(in srgb, var(--we-content-surface-color, var(--we-panel-color, #1e1f26)) max(calc(var(--we-readability-floor) * 100%), var(--we-content-surface-alpha, 88%)), transparent) !important;
  }

  body[data-we-glass-page] [data-we-surface-runtime="declared"]::before {
    content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none; border-radius: inherit;
    background-color: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-panel-color, #fff) calc(var(--we-glass-alpha, .15) * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    -webkit-backdrop-filter: blur(var(--we-blur, 14px));
    backdrop-filter: blur(var(--we-blur, 14px));
  }
  body[data-we-glass-fallback] [data-we-surface-runtime="declared"]::before {
    background: var(--we-panel-color, #fff); -webkit-backdrop-filter: none; backdrop-filter: none;
  }
  @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    body[data-we-glass-page] [data-we-surface-runtime="declared"]::before { background: var(--we-panel-color, #fff); }
  }

  /* ── 设置整窗原生界面 → 液态玻璃 ─────────────────────────────────────────────────────
     锚定在 body[data-we-glass-window] —— 该属性由 applyGlass **恒挂**，**不**对应任何开关
     （「设置窗口液态玻璃」总开关与 glassWindow 键不存在）；属性保留，因为它是 CSS 侧
     「这组规则画玻璃」的**证书**，守卫 ⑨/⑬ 靠它判断。
     设置对话框是壳的 div[role="dialog"]，内含 settings.section 的 outlet 锚点
     （data-slot="settings.section"，slot 渲染器打的，skin-center 的语义层用的也是它）。
     对话框读继承的壳令牌（面板底 = --dsw-alias-bg-layer-2，导航 active/hover =
     --dsw-specific-sidebar-nav-item-*，关闭按钮 hover = --dsw-alias-interactive-bg-hover，
     accent = --dsw-alias-brand-primary），所以在对话框元素上覆写这些令牌即可一次改完整窗
     —— 左导航、内容表头与每个原生分区（常规 / 模型 / 插件 / …）：半透明玻璃底 + 背景模糊 +
     镜面釉 + 内描边，accent 重映射到 --we-accent（配色），各表面 alpha 由 --we-glass-alpha
     （玻璃透明度）驱动。关掉 = 宿主原生外观。 ── */
  /* ⚠️ 令牌声明必须在**对话框本体**上，不能只写在 ::before 装饰叶：
     ::before 没有子元素，声明在它上面的变量**没有任何后代能继承** ⇒ 窗内所有读
     --dsw-alias-bg-layer-* 的宿主卡片 / 页签 / 导航全部退回宿主实底。变量只是继承值，不建立
     层叠上下文、不改盒模型，与 ADR-0015 D2 不冲突。
     会建立包含块/层叠上下文的那几样（backdrop-filter、底色、釉光、阴影）仍然只写在
     下面的 ::before 装饰叶上。 */
  body[data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"]) {
    /* 玻璃表面 alpha（浅色档）：基础 tint 是 --we-surface-tint-light/dark（玻璃颜色）按
       玻璃透明度 的 alpha 混透明 ⇒ 整窗玻璃可染成任意色；玻璃色取自当前 profile
       （新装为作者预设），DEFAULTS 是缺键/非法回退与重置基线。这三层同样是文字面
       （导航 + 原生分区），每层都压在可读性下限的主题底色之下。 */
    --dsw-alias-bg-layer-1: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-settings-window-alpha) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-layer-2: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-settings-window-alpha) * 1.0 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-layer-3: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-settings-window-alpha) * 1.1 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    /* 导航与交互态用 accent 染色。 */
    --dsw-specific-sidebar-nav-item-active: color-mix(in srgb, var(--we-accent-src, #4f8cff) 26%, rgba(255, 255, 255, 0.08));
    --dsw-specific-sidebar-nav-item-hover: color-mix(in srgb, var(--we-accent-src, #4f8cff) 13%, rgba(255, 255, 255, 0.05));
    --dsw-alias-interactive-bg-hover: color-mix(in srgb, var(--we-accent-src, #4f8cff) 14%, transparent);
    --dsw-alias-interactive-bg-hover-accent: color-mix(in srgb, var(--we-accent-src, #4f8cff) 18%, transparent);
    /* 整窗 accent 重映射：每个原生控件（链接、主按钮、开关、活动页签、滑杆填充）
       都跟随 配色 控件。
       ⚠️ 块内消费一律读 --we-accent-src：本块末尾把 --we-accent 掐成 initial，
       同名 var() 在**同一元素**上会解析成 guaranteed-invalid、全部塌进兜底蓝 ——
       src 是 body 上的原件，继承不受掐掉影响。 */
    --dsw-alias-brand-primary: var(--we-accent-src, #4f8cff);
    --dsw-alias-brand-text: var(--we-accent-src, #4f8cff);
    --dsw-alias-button-primary-fill: var(--we-accent-src, #4f8cff);
    --dsw-alias-button-primary-hover: color-mix(in srgb, var(--we-accent-src, #4f8cff) 88%, var(--we-accent-ink, #fff));
    --dsw-alias-button-primary-dimmed: color-mix(in srgb, var(--we-accent-src, #4f8cff) 22%, transparent);
    --dsw-alias-state-business-primary: var(--we-accent-src, #4f8cff);
    /* accent 墨：填充一旦变成**任意亮度**的用户配色，宿主的
       主题静态墨（label-primary-foreground：浅色主题 = 白、深色主题 = 近黑）就不再
       保证可读 —— primitives 的 primary 按钮契约是「填充 × 反色墨」成对翻转的。
       这里把墨一并按 accent 亮度重选（effects.js 的 weAccentInk）。
       hover 同理：混白对亮 accent 是把底往墨的反方向推，改为往墨色混。 */
    --dsw-alias-label-primary-foreground: var(--we-accent-ink, #fff);
    /* accent 泄漏的另一半：第三方 settings 分区若拿 var(--we-accent) 当**文字色**
       （无兜底），落在我们重映射成 accent 的填充上就是逐像素同色（黄底黄字 ——
       实测按钮内部 8250 像素全部是同一个 #FFCF4D）。--we-accent 是本插件的名字
       空间，不该泄漏给窗内第三方分区：在窗内把它掐掉（initial = guaranteed-invalid，
       var() 无兜底时回落继承色 = 它们在原生外观下的颜色）；我们自己的 picker 子树
       由 .we-picker 根重新别名（--we-accent-src），消费面不变。 */
    --we-accent: initial;
  }
  body[data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])::before {
    /* 滤镜 / 底色 / 釉光 / 阴影只属于装饰叶：它们会建立包含块与层叠上下文，
       不能落到窗口本体上（ADR-0015 D2）。 */
    content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none;
    border-radius: inherit;
    background-color: var(--dsw-alias-bg-layer-2);
    /* 霜面与对话面同一配方（composer 卡片 / 气泡）：模糊半径来自 玻璃 滑杆
       （--we-blur，0–60px），饱和度是固定材质常量（--we-saturate，见上面 composer 那段），
       亮度钉死 ⇒ 设置窗玻璃的模糊范围与对话栏完全同步。再加镜面釉 + 内沿高光 +
       柔和投影（面板 24px 圆角）。 */
    -webkit-backdrop-filter: blur(var(--we-settings-window-blur)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-settings-window-blur)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    background-image: linear-gradient(
      180deg,
      rgba(255, 255, 255, 0.1) 0%,
      rgba(255, 255, 255, 0.03) 38%,
      rgba(255, 255, 255, 0.05) 100%
    );
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.22),
      inset 0 0 0 1px rgba(255, 255, 255, 0.06),
      0 24px 80px rgba(0, 7, 18, 0.35);
  }
  /* 逐面策略「保留原生」（glassSurfacePolicy['settings-window'] = 'native'）：
     表面管理器不认领这个对话框 ⇒ 上面两条（带 :where 运行标记的）都不匹配。
     但页面级令牌映射仍在 body 上被继承 ⇒ 必须在这里把令牌钉回**不透明面板色**，
     否则「保留原生」会变成"没有霜、但底色仍然半透明"的半成品档。
     用插件自己的主题面板色（--we-panel-color：浅 #fff / 深 #1e1f26），
     与右侧栏主开关关闭时的兜底口径一致。 */
  body[data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):not(:where([data-we-surface-runtime="settings-window"])) {
    --dsw-alias-bg-layer-1: var(--we-panel-color, #ffffff);
    --dsw-alias-bg-layer-2: var(--we-panel-color, #ffffff);
    --dsw-alias-bg-layer-3: var(--we-panel-color, #ffffff);
    --dsw-alias-button-elevated-fill: var(--we-panel-color, #ffffff);
  }
  /* 深色档：深面半透明底而非白底；未写入时的 CSS 回退玻璃色是深海军蓝，用户选的
     玻璃颜色在明暗两档都覆盖它。深色令牌同样必须在**对话框本体**上（理由见上方浅色那条）：装饰叶上的变量
     没有后代可以继承 ⇒ 窗内卡片会退回宿主深色实底。釉光渐变留在下面的 ::before。 */
  body[data-ds-dark-theme][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"]) {
    /* 设置窗口的整块面板（导航 + 每个原生分区）都承载文字 → 同样过下限。 */
    --dsw-alias-bg-layer-1: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-settings-window-alpha) * 0.9 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-layer-2: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-settings-window-alpha) * 1.0 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-alias-bg-layer-3: color-mix(in srgb,
      var(--we-readability-base) calc(var(--we-readability-floor) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-settings-window-alpha) * 1.1 * 100%), transparent) calc((1 - var(--we-readability-floor)) * 100%));
    --dsw-specific-sidebar-nav-item-active: color-mix(in srgb, var(--we-accent-src, #4f8cff) 30%, rgba(255, 255, 255, 0.06));
    --dsw-specific-sidebar-nav-item-hover: color-mix(in srgb, var(--we-accent-src, #4f8cff) 14%, rgba(255, 255, 255, 0.04));
  }
  body[data-ds-dark-theme][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])::before {
    background-image: linear-gradient(
      180deg,
      rgba(255, 255, 255, 0.07) 0%,
      rgba(255, 255, 255, 0.02) 38%,
      rgba(255, 255, 255, 0.03) 100%
    );
  }
  /* 主题基底（data-we-theme-base，仅内圆·非 pure）也铺到设置对话框：与左侧栏一致的基底纹路。
     左侧栏的基底纹路来自 [data-we-shell-backdrop="1"]::before 的 var(--we-base-overlay-bg)；
     设置 dialog 的 ::before 是它自己的玻璃釉光（上面那条），这里把 overlay-bg 叠在釉光之上
     （多背景：var 的 5 层在前，釉光 1 层垫底）。--we-base-overlay-size / -repeat 逐层对齐。
     ⚠️ 必须写在 glass-css 里（glass sheet 在主 bundle 之后）才能压过上面 ::before 的 background-image。 */
  body[data-we-theme-base][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])::before {
    background-image: var(--we-base-overlay-bg, none), linear-gradient(180deg, rgba(255, 255, 255, 0.1) 0%, rgba(255, 255, 255, 0.03) 38%, rgba(255, 255, 255, 0.05) 100%);
    background-size: var(--we-base-overlay-size, 100% 100%), 100% 100%;
    background-repeat: var(--we-base-overlay-repeat, no-repeat), no-repeat;
  }
  body[data-ds-dark-theme][data-we-theme-base][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])::before {
    background-image: var(--we-base-overlay-bg, none), linear-gradient(180deg, rgba(255, 255, 255, 0.07) 0%, rgba(255, 255, 255, 0.02) 38%, rgba(255, 255, 255, 0.03) 100%);
  }
  /* 开启「透明设置窗底色」且 DSH 设置窗存在时，只去掉设置窗自身的玻璃底色、渐变薄纱与
     optics 底图；玻璃雾化、折射（glassOptics）与卡片底色仍按各自设置生效。设置窗留在任意
     分区（壁纸引擎或其它设置页）时效果都保持，关闭设置窗 / 关闭开关才恢复原玻璃。
     ⚠️ 遮罩不归本开关管：--dsw-alias-bg-mask-1 由主题与「弹窗遮罩浓度」控制，
     --dsw-mask-blur 由「设置窗遮罩模糊」控制；这里绝不覆写，否则又会把两者耦合回去。
     ⚠️ 不要用 body:has(...)（subject 是 body ⇒ 消息流每帧都要重算），也不要再把开关绑在
     .we-picker 的挂载上（切到其它设置页即失效）：由 glass-hot-dom.js 按
     selection.glassSettingsWindowClear + 设置窗分区 DOM 现算，镜像成
     body[data-we-settings-window-bg-clear]；样式表只做普通属性匹配。 */
  body[data-we-glass-page][data-we-glass-window]:not([data-we-glass-fallback])[data-we-settings-window-bg-clear] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"]) {
    --dsw-alias-bg-layer-1: transparent;
    --dsw-alias-bg-layer-2: transparent;
    --dsw-alias-bg-layer-3: transparent;
    /* optics 会用 !important 重绘 ::before 的 background-image，并把本变量排在最后一段；
       不置 none 的话，采样到的白色渐变会被重新画回来。折射走 --we-optics-native，不受影响。 */
    --we-optics-bg: none;
  }
  body[data-we-glass-page][data-we-glass-window]:not([data-we-glass-fallback])[data-we-settings-window-bg-clear] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])::before {
    background-color: transparent;
    background-image: none;
  }
  /* 无 backdrop-filter 支持：退回近不透明玻璃保文字可读（与皮肤 patches.css 同一政策）。 */
  @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    /* 回退档的令牌同样写在对话框本体（装饰叶没有继承者）。 */
    body[data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"]) {
      --dsw-alias-bg-layer-1: var(--we-surface-tint-light, #ffffff);
      --dsw-alias-bg-layer-2: var(--we-surface-tint-light, #ffffff);
      --dsw-alias-bg-layer-3: var(--we-surface-tint-light, #ffffff);
    }
    body[data-ds-dark-theme][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"]) {
      --dsw-alias-bg-layer-1: var(--we-surface-tint-dark, #0d1524);
      --dsw-alias-bg-layer-2: var(--we-surface-tint-dark, #0d1524);
      --dsw-alias-bg-layer-3: var(--we-surface-tint-dark, #0d1524);
    }
    /* 同一个「无 backdrop-filter ⇒ 近不透明」政策也要覆盖**整窗**那层表面令牌：
       玻璃配方在没有模糊的内核上等于「半透明 + 无霜」，文字会直接落在壁纸上。
       浅色选择器写成与映射规则同特异度（0,1,1），深色那条 (0,2,1) 顶掉深色映射。 */
    body[data-we-glass-page],
    body[data-ds-dark-theme][data-we-glass-page] {
      --dsw-alias-bg-layer-1: var(--we-panel-color, #ffffff);
      --dsw-alias-bg-layer-2: var(--we-panel-color, #ffffff);
      --dsw-alias-bg-layer-3: var(--we-panel-color, #ffffff);
      --dsw-alias-button-elevated-fill: var(--we-panel-color, #ffffff);
      /* markdown 代码块 / 行内代码也在这张回退表里：没有模糊时半透明 = 文字直接压在
         花壁纸上，代码注释／字符串首当其冲（与上面 .cm-editor / .xterm 同一条政策）。 */
      --dsw-alias-markdown-code-block: var(--we-panel-color, #ffffff);
      --dsw-alias-markdown-code-block-banner: var(--we-panel-color, #ffffff);
      --dsw-alias-markdown-inline-code: var(--we-panel-color, #ffffff);
      --dsw-alias-markdown-tag: var(--we-panel-color, #ffffff);
      --dsw-alias-markdown-code-segment-unselected: var(--we-panel-color, #ffffff);
      --dsw-alias-markdown-code-segment-selected: var(--we-panel-color, #ffffff);
    }
  }

  @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    body[data-we-glass-page],
    body[data-ds-dark-theme][data-we-glass-page] {
      --we-chat-glass-fill: color-mix(in srgb, var(--we-readability-base) 92%, transparent);
      --we-tool-glass-fill: var(--we-chat-glass-fill);
      --we-capsule-glass-fill: var(--we-chat-glass-fill);
    }
  }

  /* ── 插件源浮层（plugin-manager · 宿主自己的浮层）→ 补霜 ─────────────────────────────────
     #156②：data-install-registry 是 dsh-client-ui-plugin-manager 写在 fieldset 上的
     源码级布尔属性（「插件源」注册表视图）。宿主把它 portal 到 body（是 body 的直接
     子节点，不在 [data-chat-flow] 里），宿主规则本身是实底色 --dsw-alias-bg-layer-2 +
     大阴影，**没有 backdrop-filter**，也不走宿主的半透明菜单通道 —— 那套菜单令牌声明在
     [data-menu-material] 元素选择器上，子树里裸读 var() 会在 computed-value 阶段整条失效。
     于是玻璃开着时它仍是一块不透明板。这里只补霜，底色仍归宿主（不重声明
     --dsw-alias-bg-layer-2，免得与注册表内部那些面板色打架）。
     模糊半径读「浮层玻璃」这条子项的私有量 --we-floaters-blur（glass.js 的浮层接线无条件写出，
     取不到时退回全局模糊），与 .we-update-notice / .we-repo-panel 同档。 */
  body:not([data-we-off-floaters])[data-we-glass-floaters] [data-install-registry] {
    -webkit-backdrop-filter: blur(var(--we-floaters-blur)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-floaters-blur)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
  }
  /* 无模糊内核：同一条「近不透明 / 摘霜」政策在这里也要收口，否则浮层是半透明无霜，
     文字直接压在壁纸上。 */
  body:not([data-we-off-floaters])[data-we-glass-fallback][data-we-glass-floaters] [data-install-registry] {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }

  /* ── 文件预览浮层（编辑文件悬停时的改动预览，[data-changes-hover-preview]） ───────────────────
     症状：HoverCard 的 portal 读 --dsw-alias-bg-base，而本插件把页底设成透明 ⇒ 预览
     全透明、文字直接压在下面的正文上；卡片内边距 / 底部
     留白尤其明显，因为代码区自己有底色、边距没有。
     锚点取 ui-deliverables 源码属性 data-changes-hover-preview（FileDiff 预览根，
     全 asar 唯一）。底色**不依赖 color-mix / 可读性地板**：直接用按面 alpha 的
     固定黑白底（--we-file-preview-alpha / -blur，面板「文件预览玻璃」两项独立控制；
      glassMode 为 inherit 时跟随全局）。这样即使某个主题变量没解析，卡片也一定有一层实底。
     顶部再叠一层更深的渐变（上深下浅；浅色档减半），并给 HoverCard 的 portal 垫
     同一层底（它包住预览、自身透明，是边缘漏光的来源）。圆角钉在预览根并裁剪 ——
     宿主把圆角写在内部滚动容器上，边缘会露出直角（上圆下方）。
     ⚠️ 本段不许出现反引号：整套样式文本是模板字符串（构建期拼接）。 */
  body[data-we-glass-page] [data-changes-hover-preview],
  body[data-we-glass-page] [class*="_root"][class*="_preview"]:has([data-changes-preview-path]) {
    border-radius: var(--dsw-radius-lg);
    overflow: clip;
    background-color: rgb(13 21 36 / var(--we-file-preview-alpha, 0.9)) !important;
    background-image: none !important;
    -webkit-backdrop-filter: blur(var(--we-file-preview-blur, 24px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-file-preview-blur, 24px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
  }
  body:not([data-ds-dark-theme])[data-we-glass-page] [data-changes-hover-preview],
  body:not([data-ds-dark-theme])[data-we-glass-page] [class*="_root"][class*="_preview"]:has([data-changes-preview-path]) {
    background-color: rgb(255 255 255 / var(--we-file-preview-alpha, 0.9)) !important;
    background-image: none !important;
  }
  /* 「上深下浅」画在**外层卡片**（HoverCard 的 .card.preview，portal 的直接子 div）：
     内层是内容本体，渐变会被 header / 代码行盖住，用户看不到。 */
  body[data-we-glass-page] span[class*="_portal"] > div:has([data-changes-preview-path]),
  body[data-we-glass-page] span[class*="_portal"] > div[data-changes-hover-preview] {
    background-image: linear-gradient(180deg, rgba(0, 0, 0, 0.55), rgba(0, 0, 0, 0.20) 32%, rgba(0, 0, 0, 0) 70%) !important;
  }
  body:not([data-ds-dark-theme])[data-we-glass-page] span[class*="_portal"] > div:has([data-changes-preview-path]),
  body:not([data-ds-dark-theme])[data-we-glass-page] span[class*="_portal"] > div[data-changes-hover-preview] {
    background-image: linear-gradient(180deg, rgba(0, 0, 0, 0.25), rgba(0, 0, 0, 0.08) 32%, rgba(0, 0, 0, 0) 70%) !important;
  }
  /* HoverCard 的 portal 包住预览卡、自身读透明的页底 ⇒ 给同一层垫底并裁圆角，
     否则卡片外圈 / 内边距处还会透出正文。 */
  body[data-we-glass-page] span[class*="_portal"]:has(> [data-changes-hover-preview]),
  body[data-we-glass-page] span[class*="_portal"]:has([data-changes-preview-path]) {
    border-radius: var(--dsw-radius-lg);
    background-color: rgb(13 21 36 / var(--we-file-preview-alpha, 0.9)) !important;
    /* 可见表面是 HoverCard 生成的 .card.preview（外层），它自己读
       --dsw-alias-bg-layer-1 画底；插件把这枚令牌覆写成半透明配方，所以只给
       子元素铺底时外层卡片仍是透的。在该 portal 作用域内把令牌换成同一层实底，
       宿主自己画的那一层就实了（只作用于本浮层，不动全局）。 */
    --dsw-alias-bg-layer-1: rgb(13 21 36 / var(--we-file-preview-alpha, 0.9)) !important;
  }
  body:not([data-ds-dark-theme])[data-we-glass-page] span[class*="_portal"]:has(> [data-changes-hover-preview]),
  body:not([data-ds-dark-theme])[data-we-glass-page] span[class*="_portal"]:has([data-changes-preview-path]) {
    background-color: rgb(255 255 255 / var(--we-file-preview-alpha, 0.9)) !important;
    --dsw-alias-bg-layer-1: rgb(255 255 255 / var(--we-file-preview-alpha, 0.9)) !important;
  }
  /* 配色 swatches：圆形预设按钮 + 原生取色器。当前选中的 swatch 带一圈 accent 环，
     一眼就能看出选的是哪个。 */
  /* ── 软件渲染回退（运行时探测） ───────────────────────────────────────────────────────
     有些第三方桌面外壳（增强 / 扩展窗口模式，通常走软件合成）根本不执行
     backdrop-filter，但属性语法是认的 —— 所以上面那些
     @supports not ((backdrop-filter: blur(1px)) or (…)) 回退永远为真、永不启用，
     玻璃面板只剩全透明（「过透」）。detectSoftwareRender() 在运行时探测软件光栅器
     并把结果挂到 body[data-we-glass-fallback]，下面把同一批回退配方原样再挂一次：
     相同的 --we-* token、相同的 color-mix 近不透明声明（不新增任何 token /
     机制），只多一条显式的 backdrop-filter: none（语法检查通过时 @supports
     做不到这件事）。选择器与上面 @supports 回退逐条对应，并保留各自的总开关
     (data-we-sidebar-glass / data-we-glass-window)，所以关掉开关仍然是原生外观。
     输入框卡片按上游的 ::before 载体单独覆盖（见下方规则）。
     手动覆盖：?we-glassfallback=on|off（见 detectSoftwareRender）。 ── */
  body[data-we-glass-fallback][data-we-sidebar-glass] [data-sidebar-right-panel][data-sidebar-right-open]:where([data-we-surface-runtime="right-sidebar"]) {
    background-color: color-mix(in srgb, var(--we-sidebar-color) 92%, transparent) !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  /* 左侧栏液态玻璃（leftSidebarGlass）：软件光栅器下模糊被静默忽略 ⇒ 与上面各条同一配方，
     钉成 92% 近不透明玻璃并把不会生效的 backdrop-filter 显式关掉。深色那条多一层
     [data-ds-dark-theme]，与浅色声明同特异度时后写者赢（顺序即优先级）。 */
  body[data-we-glass-fallback][data-we-glass-page][data-we-left-sidebar] div:where([data-we-surface-runtime="left-sidebar"]):has(> [data-slot="sidebar"]) {
    background-color: color-mix(in srgb, var(--we-surface-tint-light, #ffffff) 92%, transparent) !important;
    background-image: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  /* 模糊在 [data-we-surface-plate="left-sidebar"] 装饰叶上；软件光栅器下同样要显式关掉
     （同一政策：不会生效的 backdrop-filter 不留着）。一条覆盖深浅两色。 */
  body[data-we-glass-fallback][data-we-glass-page][data-we-left-sidebar] [data-we-surface-plate="left-sidebar"] {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  body[data-ds-dark-theme][data-we-glass-fallback][data-we-glass-page][data-we-left-sidebar] div:where([data-we-surface-runtime="left-sidebar"]):has(> [data-slot="sidebar"]) {
    background-color: color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) 92%, transparent) !important;
  }
  /* 标题栏液态玻璃（titlebarGlass）：与上面左栏那两条**同一政策** —— 软件光栅器下模糊被
     静默忽略，钉成 92% 近不透明玻璃并把不会生效的 backdrop-filter 显式关掉；深色那条多
     一层 [data-ds-dark-theme]，与浅色声明同特异度时后写者赢（顺序即优先级）。
     ⚠️ 锚点与主块同口径（含 html[data-windows-titlebar] 那道门）：软件渲染时壁纸层
        往往没走 GPU 合成，这条是那批形态唯一的兜底。 */
  html[data-windows-titlebar] body[data-we-glass-fallback][data-we-glass-page][data-we-titlebar-glass][data-we-adapter^="desktop-"] [data-we-titlebar-anchor]::before {
    background: color-mix(in srgb, var(--we-surface-tint-light, #ffffff) 92%, transparent) !important;
  }
  /* ⚠️ 模糊现在住在 ::after 上（见主块的两条规则）⇒ 软件光栅器下要关的是**它**，
     不是 ::before —— 关错对象就等于没关（不留不会生效的声明）。 */
  html[data-windows-titlebar] body[data-we-glass-fallback][data-we-glass-page][data-we-titlebar-glass][data-we-adapter^="desktop-"] [data-we-titlebar-anchor]::after {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  html[data-windows-titlebar] body[data-ds-dark-theme][data-we-glass-fallback][data-we-glass-page][data-we-titlebar-glass][data-we-adapter^="desktop-"] [data-we-titlebar-anchor]::before {
    background: color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) 92%, transparent) !important;
  }
  body[data-we-glass-fallback][data-we-glass-page] [data-we-surface-plate] {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  /* 内容面（编辑器/终端）本来就是近不透明底板（--we-content-surface-alpha，兜底
     88%），这里把同一条声明再挂一遍，让软件渲染下三块侧栏区域落在同一个规则块里。 */
  body[data-we-glass-fallback][data-we-sidebar-glass] :where([data-we-surface-runtime="content"]) {
    background-color: color-mix(in srgb, var(--we-content-surface-color, var(--we-panel-color, #1e1f26)) max(calc(var(--we-readability-floor) * 100%), var(--we-content-surface-alpha, 88%)), transparent) !important;
  }
  /* 设置窗口：把三层面板 token 钉回实色（@supports 回退里的同一条 token 覆写），
     并显式关掉不会生效的 backdrop-filter。
     ⚠️ 令牌写在**对话框本体**（装饰叶没有后代可继承），只有 backdrop-filter 那条
     落在 ::before 上 —— 它才是会建立包含块的那一半。 */
  body[data-we-glass-fallback][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"]) {
    --dsw-alias-bg-layer-1: var(--we-surface-tint-light, #ffffff);
    --dsw-alias-bg-layer-2: var(--we-surface-tint-light, #ffffff);
    --dsw-alias-bg-layer-3: var(--we-surface-tint-light, #ffffff);
  }
  body[data-we-glass-fallback][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])::before {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  body[data-ds-dark-theme][data-we-glass-fallback][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"]) {
    --dsw-alias-bg-layer-1: var(--we-surface-tint-dark, #0d1524);
    --dsw-alias-bg-layer-2: var(--we-surface-tint-dark, #0d1524);
    --dsw-alias-bg-layer-3: var(--we-surface-tint-dark, #0d1524);
  }
  /* 软件光栅器（data-we-glass-fallback）下同样把**整窗**的表面令牌钉回实色：
     玻璃配方在这一档等于「半透明 + 无霜」（模糊被下面的回退规则关掉），
     宿主的面板/对话框/按钮面必须回到不透明面板色，否则文字压在壁纸上。
     深色那条选择器多一层 (0,3,1)，才能顶掉 body[data-ds-dark-theme][data-we-glass-page]
     上的玻璃映射。 */
  body[data-we-glass-fallback][data-we-glass-page],
  body[data-ds-dark-theme][data-we-glass-fallback][data-we-glass-page] {
    --dsw-alias-bg-layer-1: var(--we-panel-color, #ffffff);
    --dsw-alias-bg-layer-2: var(--we-panel-color, #ffffff);
    --dsw-alias-bg-layer-3: var(--we-panel-color, #ffffff);
    --dsw-alias-button-elevated-fill: var(--we-panel-color, #ffffff);
    --dsw-specific-selector: var(--we-panel-color, #ffffff);
    /* GoalBar 的 .bar::before 读 --dsw-specific-menu：软件渲染档一并钉回不透明
       （玻璃配方 = 半透明 + 无霜，菜单材质不清掉会在壁纸上"过透"）。 */
    --dsw-specific-menu: var(--we-panel-color, #ffffff);
  }
  /* 轮次触发回执（见上面「轮次触发回执」那一节）：它的底色**本来就**由宿主读那个
     专属令牌 ⇒ 回退档把令牌钉回不透明面板色（--we-panel-color 是主题感知的：浅 #ffffff /
     深 #1e1f26），模糊没了也不会"过透"。hover 档一并钉回同色 —— 与上面三个 layer 令牌在
     回退档统一成同一色的口径一致（降级档不保留悬停反馈，优先保可读）。
     ⚠️ 与主规则同门（data-we-thinking-glass）+ 多一层 fallback 属性：特异性 (0,3,1) 高于
     主规则的 (0,2,1)（深色档 (0,4,1) 高于深色主规则 (0,3,1)）⇒ 覆盖成立。 */
  body:not([data-we-off-thinking-trigger])[data-we-glass-fallback][data-we-thinking-glass][data-we-glass-page],
  body:not([data-we-off-thinking-trigger])[data-ds-dark-theme][data-we-glass-fallback][data-we-thinking-glass][data-we-glass-page] {
    --dsw-alias-turn-trigger-bg: var(--we-panel-color, #ffffff);
    --dsw-alias-turn-trigger-bg-hover: var(--we-panel-color, #ffffff);
  }
  /* 输入框卡片（报「过透」的那块界面）：模糊在 [data-composer-card]::before 载体上
     （卡片上的 backdrop-filter 会成为 fixed 后代的包含块）——载体上没有背景，
      卡片自身的底色只有 --we-glass-alpha（未写入时走下面 var() 的 CSS 回退），
     所以只关掉 backdrop-filter 仍然过透。这里让 ::before 自己变成近不透明底板：
     载体是同一块表面，模糊没了就由它兜住底色，配方与上面 .we-repo-panel 逐字相同
     （同一个 --we-surface-tint-light/dark / 92%，未新增 token 或机制）。 */
  body[data-we-glass-fallback][data-we-glass-page]:not([data-we-composer-native]) [data-composer-card]::before {
    background-color: color-mix(in srgb, var(--we-surface-tint-light, #ffffff) 92%, transparent);
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  /* 上一条只给了浅色釉色 —— 深色主题 + 软件渲染（data-we-glass-fallback）时，
     输入卡 ::before 被刷成 92% 纯白，与周围的深色面板不是一种材质。深色孪生多一层
     [data-ds-dark-theme]（特异性更高，不依赖书写顺序），与本块左栏 / 标题栏 / 设置窗
     那三对同法，配方逐字相同、只换 --we-surface-tint-dark。 */
  body[data-ds-dark-theme][data-we-glass-fallback][data-we-glass-page]:not([data-we-composer-native]) [data-composer-card]::before {
    background-color: color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) 92%, transparent);
  }
  /* 近不透明画布只是「无霜」回退，绝不用于正常对话区。 */
  body[data-we-glass-fallback][data-we-glass-page],
  body[data-ds-dark-theme][data-we-glass-fallback][data-we-glass-page] {
    --we-chat-glass-fill: color-mix(in srgb, var(--we-readability-base) 92%, transparent);
    --we-tool-glass-fill: var(--we-chat-glass-fill);
    --we-capsule-glass-fill: var(--we-chat-glass-fill);
  }
  /* ⚠️ 这条与上面 92% 不透明的思考玻璃填充配套，挂同一道门 —— 否则关着思考玻璃的
     fallback 模式也会被摘掉气泡的 backdrop-filter。
     带 :not([role="tooltip"]) 与上面三条同办：宿主 Tooltip 从来不吃插件霜釉，
     清它不是修 bug 而是保持「一条规则只谈气泡」的可读性 + 让守卫按同一判据数。 */
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-message-bubble]:not([role="tooltip"]),
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-message-bubble][class*="_fitted"] > [class*="_lines"],
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [class*="_bubble_"]:not([role="tooltip"]):not([class*="_fitted"]) {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
  body:not([data-we-off-thinking-trigger])[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-turn-trigger],
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-vcp-reasoning],
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-changed-files],
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-presented-file],
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-chat-flow] .md-code-block,
  body[data-we-glass-fallback][data-we-glass-page][data-we-thinking-glass] [data-vcp-rawhtml] > div > div[data-we-vcp-code] {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
  /* 仓库抽屉：与 @supports 回退逐字相同的 92% 近不透明配方。 */
  body:not([data-we-off-floaters])[data-we-glass-fallback] .we-repo-panel {
    background-color: color-mix(in srgb, var(--we-surface-tint-light, #ffffff) 92%, transparent);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
  /* 同一条：仓库抽屉的 92% 配方也要深色孪生，否则深色主题下抽屉同样变白板。 */
  body:not([data-we-off-floaters])[data-ds-dark-theme][data-we-glass-fallback] .we-repo-panel {
    background-color: color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) 92%, transparent);
  }
  /* 一次性通知：底色本身已经接近不透明（82% 深色底衬），不需要换配方，
     只把永远不生效的 backdrop-filter 关掉。 */
  body:not([data-we-off-floaters])[data-we-glass-fallback] .we-update-notice {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  @media (prefers-reduced-motion: reduce) {
    .we-rope--settle, .we-repo-panel { transition: none !important; }
  }

  /* ── 侧栏全透明（设置键 sidebarFullClear；开关取自当前 profile，新装为作者预设，
     DEFAULTS 是缺键/非法回退与重置基线） ─────────────────────────────────────
     其他面都能调透，唯独侧栏被可读性下限锁死 —— 地板（浅 0.45 / 深 0.59）
     以带 !important 的 color-mix 恒定掺入，侧栏透明度拉满也绕不过。本组规则在
     **壁纸激活**时把插件画在侧栏上的底色层整块撤掉，让用户主动放弃下限换全透：
       · 第一条按**容器**就地归零六个变量（地板 / 色染 / 釉光三组）：面板规则里的
         color-mix 与白釉渐变在元素上解析时取到的就是 0 ⇒ 玻璃开着时的全部侧栏上色
         规则（深浅两色、@supports 无霜兜底、软件渲染兜底 —— 这些都读这几个变量）
         一起透掉；**以后新增读这些变量的侧栏规则也自动被接管**。自定义属性沿 DOM
         继承 ⇒ 生效与规则书写顺序无关。
       · 右栏第二条与左列第三条是**显式接管**：玻璃关着时右栏兜底读插件面板色、左列
         的浅深与兜底写死 92% 釉色（都不走上面的变量）⇒ 把这两处的底色与釉光直接画
         透。落盘位置晚于全部既有侧栏规则 ⇒ 同特异度后写者赢（含软件渲染深色那档）。
     模糊：本组末尾那条规则把两片装饰叶的 backdrop-filter 显式关掉 —— 装饰叶挂在
     body > [data-we-surface-root] 下、不在面板子树里，也不读上面归零的那七个变量
     （它读 --we-sidebar-blur / --we-sidebar-saturate / --we-glass-brightness，与归零集无交集）
     ⇒ 不关的话面板全透、壁纸仍被装饰叶糊着；「侧栏玻璃跟随全局」下侧栏模糊又被全局模糊
     覆盖、没法单独调 0，所以只能随本开关一起关。
     内容面（编辑器 / 终端底板）不归本开关管，仍有自己的透明度旋钮。只在壁纸下生效：
     无壁纸时侧栏压着的是聊天界面，全透不可读。 */
  body[data-we-wallpaper][data-we-sidebar-fullclear] [data-dsh-better-sidebar],
  body[data-we-wallpaper][data-we-sidebar-fullclear] [data-sidebar-right-panel][data-sidebar-right-open]:where([data-we-surface-runtime="right-sidebar"]) {
    --we-readability-floor: 0;
    --we-sidebar-tint: 0%;
    --we-sidebar-color: transparent;
    --we-sidebar-sheen: 0;
    --we-sidebar-sheen-a: 0;
    --we-sidebar-sheen-b: 0;
    --we-sidebar-sheen-c: 0;
  }
  body[data-we-wallpaper][data-we-sidebar-fullclear] [data-sidebar-right-panel][data-sidebar-right-open]:where([data-we-surface-runtime="right-sidebar"]) {
    background-color: transparent !important;
    background-image: none !important;
  }
  body[data-we-wallpaper][data-we-sidebar-fullclear][data-we-left-sidebar] div:where([data-we-surface-runtime="left-sidebar"]):has(> [data-slot="sidebar"]),
  body[data-ds-dark-theme][data-we-wallpaper][data-we-sidebar-fullclear][data-we-left-sidebar] div:where(#root > * > *, #root > * > * > *):has(> [data-slot="sidebar"]) {
    background-color: transparent !important;
    background-image: none !important;
  }
  /* 装饰叶的模糊随开关一起撤。门与上面两条装饰叶模糊规则（左 [data-we-left-sidebar]
     / 右 [data-we-sidebar-glass]）对齐，再叠壁纸门与全透明门；装饰叶不在面板子树里，
     只能按这个锚点清。 */
  body[data-we-wallpaper][data-we-sidebar-fullclear][data-we-glass-page][data-we-left-sidebar] [data-we-surface-plate="left-sidebar"],
  body[data-we-wallpaper][data-we-sidebar-fullclear][data-we-glass-page][data-we-sidebar-glass] [data-we-surface-plate="right-sidebar"] {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }

  /* ── 第三方插件表面的实底底板 ────────────────────────────────────────────────────────
     症状：装了带弹窗 / 自带框架页的第三方插件后，那些面是**半透明**的 ——
     背后的页面内容、兄弟弹窗一起透上来，叠成一团看不清。

     根因（真 Chromium 实测）：本插件把宿主的层令牌
     --dsw-alias-bg-layer-1/2/3、--dsw-alias-bg-base、--dsw-alias-bg-overlay
     **重映射成玻璃配方**（半透明 + 染色地板），而宿主自己的面各有专门规则把底补回来
     （设置窗 :has([data-slot])、插件管理器 [data-install-registry]、输入卡、气泡…）。
     第三方写的容器**一个都不匹配**这些锚点 ⇒ 它们读到的就是玻璃配方 ⇒
     「半透明且没有 backdrop-filter」= 后面的东西直接透出。

     实测（深色档，本包的 CSS_GLASS + 宿主令牌替身）：
       宿主设置窗                      α = 1.000（有专门规则）
       role="dialog" 第三方弹窗         α = 0.656、backdrop-filter: none
       tooltip / listbox               α = 0.675 / 0.662
       无 role 的 body 直系框架层        α = 0.656
       无 role 的 _header 吸顶条         α = 0.649
       宿主自己的确认框 / 审批卡 / 问答卡  α = 0.656~0.662（同一个洞的受害者）
       宿主设置窗**本体**                α = 0（玻璃画在 ::before 上，见下面的排除项）

     只做 ARIA 这一层，不做「按结构猜」：无 role 的吸顶条 / 整页框架层（实测 α≈0.65 仍透）
     没有稳定锚点 —— 宿主不给 data-* 属性，第三方类名又是哈希；按「body 直系」或
     「类名含 sticky/header」去猜会误伤宿主自己的框架层（那是壁纸该透出来的地方），
     也违反「不猜哈希」的纪律。所以只覆盖可被稳定识别的 ARIA 浮层；无 role 面是
     已知边界：要么宿主加锚点，要么由用户显式声明（见下面 data-we-solid-base）。

     ⚠️ 实底只能靠「在浮层作用域里重声明层令牌」落地，**不能**直接涂
        background-color，更不能摘 backdrop-filter（用户口径：ContextMeter /
        Token 用量 / 会话统计 三个宿主锚定浮层都是 portal 到 body 的 role="dialog"，
        自带菜单材质 background: var(--dsw-specific-menu) + blur(40px) 的霜；
        一刀切涂底 + 摘霜会把它们刷成不透明板，用户口径就是「玻璃组件丢失」）。
        令牌重声明只影响读 --dsw-alias-bg-layer-* 的浮层（正是受害者），
        读菜单材质令牌的浮层一个字节都不碰：它们的底与霜都是宿主自己的玻璃。

     ⚠️ 门控 = data-we-floater-solid（设置项 floaterSolidBase；开关取自当前 profile，
        新装为作者预设，DEFAULTS 是缺键/非法回退与重置基线）。
        摘掉属性整组失效 ⇒ W5「关 ⇒ 回退干净」成立。
     ⚠️ 令牌值取 --we-readability-base（本包按主题钳制过的染色地板）⇒ 跟着主题与
        用户选的玻璃色走，不是硬编码另一种灰。
     ⚠️ 只重声明三层背景令牌，不碰 border / 圆角 / 阴影，也不碰霜。
     ⚠️ **必须显式排除宿主自己的对话框**（三个 :not）：
        设置窗在真实 DOM 里**就是** role="dialog" —— 它的玻璃画在 ::before（z-index:-1）上、
        本体透明。本组规则若命中本体，会给它涂一层不透明底把玻璃整个盖掉
        （实测：门开 ⇒ 设置窗完全不透，与"壁纸该透出来"直接冲突）。
        · :not([data-we-surface-runtime]) —— 本插件认领过的面（玻璃开着时都带这个标记），
          它们各有自己的底板规则，这里一个都不许碰。
        · :not([data-we-host-dialog]) —— 覆盖「保留原生」档：那一档 glass-surfaces.js
          会把 data-we-surface-runtime **摘掉**，只用上面那一个 :not 挡不住
          （实测：宿主面板色 rgb(30,31,38) 被改成 --we-readability-base）。
          这个标记由同一个运行时在识别设置窗时无条件打上，与玻璃开不开无关。
        · :not([class*="_dialog"]) —— 宿主 primitives 的 Modal（role="dialog" +
          CSS Module 语义后缀 _dialog：「添加插件」安装对话框、确认框、审批卡…
          首例见用户截图）。它们的遮罩**自己就画** backdrop-filter:
          var(--dsw-mask-blur)，而本包在 body 上把这条通道换成了模糊配方
          ⇒ 卡片背后已经是模糊的页面，读层令牌就是半透明玻璃，
          没有"两行字叠在一起"的重影风险；
          不要一刀切实底化（用户口径：「添加插件界面玻璃丢失」）。
          ⚠️ 用类名后缀而不是 aria-modal：宿主 Modal 的 dialog 类名恒定带 _dialog
          （Modal.module.css 的 .dialog），第三方浮层用 dshMarketOverlay /
          typeFilterPanel 这类名字，照旧命中实底。
        ⚠️ 不写 :has([data-slot="settings.section"]) 之类的宿主锚点排除：会被 ② 组判成
          "未登记的玻璃面"，且会让本组规则被算进 settings-window 面而使 W5 判红。
          三个排除项里两个 data-we-* 是本插件自己的标记，anchorsOf() 按前缀跳过，不参与枚举；
          class 子串不是 data-* 锚点，也不参与。 */
  body[data-we-glass-page][data-we-floater-solid] :where([role="dialog"], [aria-modal="true"]):not([class*="_dialog"]):not([data-we-surface-runtime]):not([data-we-host-dialog]) {
    --dsw-alias-bg-layer-1: var(--we-readability-base, #ffffff);
    --dsw-alias-bg-layer-2: var(--we-readability-base, #ffffff);
    --dsw-alias-bg-layer-3: var(--we-readability-base, #ffffff);
  }
  body[data-we-glass-page][data-we-floater-solid] :where([role="alertdialog"]):not([class*="_dialog"]):not([data-we-surface-runtime]):not([data-we-host-dialog]) {
    --dsw-alias-bg-layer-1: var(--we-readability-base, #ffffff);
    --dsw-alias-bg-layer-2: var(--we-readability-base, #ffffff);
    --dsw-alias-bg-layer-3: var(--we-readability-base, #ffffff);
  }
  /* 无 role 浮层的可声明实底。
     上面两条只认 ARIA 面；没有 role 的框架层 / 吸顶条 / 第三方容器没有稳定锚点，
     按类名或结构猜会误伤宿主自己的框架层（壁纸该透出来的地方），也会被对方改类名
     静默失效。这里给「用户显式声明过的额外选择器」一条确定出路：运行时在
     resolver 判定该面**只能退回原生**（无法安全玻璃化）时打上 data-we-solid-base，
     本规则据此补实底 —— 观感从「半透明且无霜」变成「实底可读」。
     ⚠️ 只认锚点：没被声明的面不匹配本规则；锚点由 glass-surfaces.js 的
        weSurfaceSolid/weSurfaceUnsolid 成对写入/还原，随退出枚举、退回可玻璃化档位、
        行级重挂与 dispose 一并清掉。
     ⚠️ 与上面一组同门（floaterSolidBase；开关取自当前 profile，新装为作者预设，
        DEFAULTS 是缺键/非法回退与重置基线）：摘掉 body 门整组回退。
     ⚠️ 不写 background-image、不碰 border/圆角/阴影，保持与 实底同一口径。 */
  body[data-we-glass-page][data-we-floater-solid] [data-we-solid-base]:not([data-we-host-dialog]) {
    background-color: var(--we-readability-base, #ffffff) !important;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }

  /* ── 上下文占用环（ContextMeter）：轨道不得吃「边框」滑杆 ────────────────────────────────────
     症状（用户截图）：底栏上下文占用的小圈"总是像满了"，进度弧看不出来。
     根因：把 --dsw-alias-border-l3 一起接进「边框」滑杆；宿主
     ContextMeter 的轨道圆环（circle class="*_track"）正是用它画的，进度弧
     （circle class="*_fill"）用 --dsw-alias-label-tertiary。用户配置 border=0.9 时
     轨道合成到 ~#a6a6a6，比弧（#979da6）还亮 ⇒ 整圈都像已占用。
     所以轨道改由文字三档色稀释而来（与进度弧同源，恒比它淡），不新增令牌、
     不碰弧、也不改边框滑杆的其它消费者。锚点取 CSS Module 的语义后缀 _track
     （哈希前缀随构建变、后缀稳定；宿主里只有 ContextMeter 用 circle._track）。 */
  body[data-we-glass-page] circle[class*="_track"] {
    stroke: color-mix(in srgb, var(--dsw-alias-label-tertiary, #979da6) 32%, transparent);
  }

`;

export { CSS_GLASS };
