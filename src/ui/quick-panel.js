/**
 * quick-panel.js — 快捷播放面板（侧边栏的**唯一**内容）：当前壁纸 + 轮播 + 三档页签
 * （壁纸 / 外观 / 播放）+ 设置入口。
 *
 * 为什么单独一个文件：它是两个宿主位置的**同一份**内容 —— ① 官方右侧栏的 tab
 * （harness ≥0.1.5，`sidebar.right.pane.tab` 座位）；② 低版本宿主的右滑抽屉
 * （RopeDock 的 `.we-repo-panel`）。UI 重构后侧栏不再是"设置页的副本"，只放日常
 * 高频操作；「外观」「播放」两页是**用户点名**要的例外 —— 它们与设置页同名页签
 * **共用同一批渲染器**（`renderAppearanceTab` / `renderEffectsTab` / `renderAudioTab`，
 * 侧栏档由 `ctx.surface === "sidebar"` 少画设置页专属的分组），于是两处永远是同一份
 * 控件、同一份状态（改哪边另一边都跟着变，不会有第二份值）。同一份面板画在两个壳里，
 * 壳的差异只有根类修饰（`dock`）。
 *
 * 契约（构建期由 scripts/build-client.mjs 内联进 bundle 的工厂作用域，"外部作用域" =
 * 同一 prelude / src/client.js 的顶层）：
 *   · 这是一个**组件**（同 WallpaperPicker / RopeDock 一类），不是纯渲染器：直接
 *     `useStore()` 读 store，直呼模块级处理器（播放控制那几个，以及 `onAccent` /
 *     `onScrim` / `onGlassAlpha` / `onWallpaperOpacity` … 这批与设置页共用的
 *     「外观 / 画面处理器」）与模块级工具（applySelection / setSetting / setTransient /
 *     emit / SliderRow / switchRow / cardKeyDown / playableInventory / groupWallpapers /
 *     playbackIsVideoLike / CARD_TYPE_LABELS / openSettingsSection / userPropsPanelOpen /
 *     openUserPropsPanel / closeUserPropsPanel / renderUserPropsPanel）。
 *   · 三档页签是**视图状态**（localStorage，仅 UI，不进 config.json）；两页里的控件
 *     一律受控：值从 `sel` 读、写走上面那批处理器 —— **不得**出现 `selection.X =`
 *     字面直写（守卫 ①e 的棘轮只盯直写，本文件必须保持 0），也不许在组件里另存一份值
 *     （否则侧栏与设置页会分叉，而且不会报错）。壁纸属性那条同理：开关与面板**都是
 *     设置页那一份**（`userPropsPanelOpen()` / `renderUserPropsPanel()`），侧栏只决定
 *     "什么时候把它画出来"（**页内下钻**：打开时内容区整区换成面板、列表让位，
 *     与设置页库视图那套下钻同一形态；不是内联在列表下方）。
 *   · 本文件必须保持浏览器安全（无 import / require / Node API），且**不得有顶层可执行语句**
 *     读 client.js 的 const（会被内联到 bundle 顶部，撞 TDZ）；React 只在渲染期读。
 */

  // ── 列表虚拟滚动（**全量加载、不隐藏**）──────────────────────────
  // 库可以上千张 ⇒ 用"占位 spacer + 只画可视窗口"兜住性能 —— scrollHeight 由 spacer
  // 撑出全集的高度，滚动/搜索/筛选的语义与全量 DOM 完全一致。窗口按**网格行**计（列表
  // 一行 1 张；卡片一行 = cols 张、列数自适应必须实测），再换算成条目下标 —— 按条目直算的话，
  // 卡片档滚一行窗口只挪一张，画出来的卡永远盖不满视口（实测踩过）。行距常量与 styles.js
  // 一一对应（**改样式必须同步改这里**，否则窗口算错位）：
  const QP_ROW_H = 34;   // 列表行高：.we-qp__item 的 min-height（内容恒为单行，min 即实高）
  const QP_ROW_GAP = 2;  // .we-qp__list 的 gap
  const QP_CARD_H = 92;  // 卡片高：.we-qp__card 的固定 height（网格轨道不认内容高，见那边注释）
  const QP_CARD_GAP = 8; // .we-qp__list--cards 的 gap
  const QP_CARD_MIN = 130; // .we-qp__list--cards 的 minmax 下限（还没画出卡片时的列数兜底）
  const QP_VP_OVERSCAN = 6; // 视口外上下各多渲染几**行**（快速滚动不露白）
  const QP_VP_FIRST = 30;   // 首帧还没量到滚动容器 / 列数时先画的**条目数**（量完立刻收窄）
  /** 找实际滚动容器：官方档是列表自己（`.we-qp--official .we-qp__list` overflow-y:auto），
      抽屉档是祖先 `.we-repo-panel__body`（整个面板滚、列表不叠第二层滚）。列表自身
      已经能滚的节点优先。首窗可能还没撑出滚动条，先借可测的宿主视口计算占位，
      避免先挂载整库、等滚动条出现再撤掉。只有列表自己可测时才借自身高度。 */
  function qpFindScroller(el) {
    let viewport = null;
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      let oy = "";
      try { oy = getComputedStyle(node).overflowY; } catch { /* ignore */ }
      if (oy !== "auto" && oy !== "scroll" && oy !== "overlay") continue;
      const height = node.clientHeight;
      if (height <= 0) continue;
      if (node.scrollHeight > height + 1) return node;
      if (!viewport || viewport === el) viewport = node;
    }
    return viewport;
  }
  /** 可视窗口 {start, end, cols, cards, tag}：start/end 是条目下标 [start, end)，
      cols = 卡片档的实测列数（列表档恒 1），cards = 测量时的视图档（渲染侧用它识别
      "换视图瞬间的旧窗口"），tag = 调用方自定义的形态戳（同样用于识别旧窗口；不给
      即 undefined）。两种壳同一个测量式：官方档（列表自己滚）取 scrollTop /
      clientHeight；抽屉档（祖先滚）取「列表顶被滚出滚动容器顶多少」+ 容器可视高。
      窗口先把 hidden→可视底这段折成网格行（行距 = 卡高 + gap），再乘 cols 摊回条目。
      滚动事件 rAF 合并；窗口没变不触发重渲染；官方档在 deps 变化（换视图 / 条数变化）
      时 scrollTop 归零 —— 旧行距下的位置在新几何里指向别处，还会先被临时高度钳一把，
      不如回顶重测，语义可预期（抽屉档是祖先在滚，不动它）。meta 走 ref 进闭包，
      滚动重测不因一次输入而重挂监听。滚动容器是每次 measure 现解析的：隐藏子树里预挂的
      会话 tab 身体挂载时还量不到 sc，等它显示出来再补挂监听 / 观察器（见下方 bindScroller）。
      量不到尺寸（隐藏子树 / 未布局）时退回首窗 QP_VP_FIRST（cols 0 即"未测量"标记），
      不再全量 —— 隐藏的列表照样装着全部条目，把全库挂进 DOM 首帧/收起时就白费了；
      start/end 含视口上下 QP_VP_OVERSCAN 行缓冲；coreStart/coreEnd 是**不含缓冲**的
      视口内核区间，渲染侧只给内核内的行挂图片 src，缓冲行只画同布局骨架（滚动重测
      把它们算进内核后才发请求/解码），避免 3000 张一次把缩略图都解进显存。 */
  function qpVirtWindow(ref, count, itemH, gap, cards, tag, node) {
    const [win, setWin] = React.useState(() => ({ start: 0, end: QP_VP_FIRST, coreStart: 0, coreEnd: QP_VP_FIRST, cols: 0, cards: false, tag }));
    const metaRef = React.useRef(null);
    metaRef.current = { count, itemH, gap, cards };
    React.useEffect(() => {
      const el = ref.current;
      if (!el) return undefined;
      let raf = 0;
      // 滚动容器可能**挂载时还解析不到**（官方档 tab 身体在非活动会话的 hidden 子树里预挂，
      // 那时 display:none ⇒ scrollHeight/clientHeight 都是 0，qpFindScroller 返回 null），
      // 之后会话显示才出现。监听不能只在 effect 顶部挂一次，否则 sc 迟到就永远没人挂
      // （滚动不重测、窗口停在首次测量值，看起来"壁纸只显示一部分"）。这里改成：
      // 每次 measure 重新解析 sc，发现新容器就补挂 scroll / RO / MO，换容器时先摘旧的。
      let boundSc = null;
      const schedule = () => { if (!raf) raf = requestAnimationFrame(measure); };
      const ro = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
      const mo = typeof MutationObserver === "function" ? new MutationObserver(schedule) : null;
      const bindScroller = (sc) => {
        if (!sc || sc === boundSc) return;
        const prev = boundSc;
        if (prev) {
          prev.removeEventListener("scroll", schedule);
          // 列表自身始终需要尺寸观察。属性观察器只跟当前滚动容器，换绑前先断开。
          if (ro && prev !== el) ro.unobserve(prev);
          if (mo) mo.disconnect();
        }
        sc.addEventListener("scroll", schedule, { passive: true });
        boundSc = sc;
        if (ro && sc !== el) ro.observe(sc);
        if (mo) mo.observe(sc, { attributes: true, attributeFilter: ["class", "style"] });
      };
      const measure = () => {
        raf = 0;
        const meta = metaRef.current || { count: 0, itemH: QP_ROW_H, gap: QP_ROW_GAP, cards: false };
        const pitch = meta.itemH + meta.gap;
        // 列数：卡片档取首张已渲染卡片的实际轨宽反推（1fr 等宽 ⇒ (W+gap)/(轨宽+gap) 恰为
        // 列数，天然吃进滚动条 / gutter 的宽度差）；一张都没画时退回 CSS 的 minmax 公式。
        // picker 的网格用的也是 1fr 列轨、卡是 `.we-picker__card` —— 一并实测（它的 minmax
        // 下限是 120 而非 QP_CARD_MIN=130，拿 QP_CARD_MIN 兜底算出的列数会偏少）。
        let cols = 1;
        if (meta.cards) {
          const W = el.clientWidth;
          const card = el.querySelector(".we-qp__card, .we-picker__card");
          const cw = card ? card.offsetWidth : 0;
          cols = cw > 0
            ? Math.max(1, Math.round((W + meta.gap) / (cw + meta.gap)))
            : Math.max(1, Math.floor((W + meta.gap) / (QP_CARD_MIN + meta.gap)));
        }
        const sc = qpFindScroller(el);
        bindScroller(sc);
        // 量不到尺寸（隐藏子树 / 还没布局）：退回首窗 QP_VP_FIRST（cols 0 = 未测量标记），
        // 别把"没有滚动容器"当成"全量渲染"——隐藏的列表照样装着全部条目。显示后 RO /
        // 迟到的 sc 会触发重测并按实测收窄；无尺寸时也拿不到滚动位置，硬算只会算出垃圾。
        const rect = el.getBoundingClientRect();
        if (el.clientWidth <= 0 || rect.height <= 0) {
          const firstEnd = Math.min(meta.count, QP_VP_FIRST);
          setWin((w) => (w.start === 0 && w.end === firstEnd && w.coreStart === 0 && w.coreEnd === firstEnd
            && w.cols === 0 && w.cards === meta.cards && w.tag === tag
            ? w : { start: 0, end: firstEnd, coreStart: 0, coreEnd: firstEnd, cols: 0, cards: meta.cards, tag }));
          return;
        }
        let hidden = 0; let view = Infinity;
        if (sc === el) { hidden = el.scrollTop; view = el.clientHeight; }
        else if (sc) {
          const a = sc.getBoundingClientRect();
          hidden = Math.max(0, a.top - rect.top);
          view = a.height;
        }
        const rowsTotal = Math.max(1, Math.ceil(meta.count / cols));
        const firstRow = Math.max(0, Math.floor(hidden / pitch));
        const coreRow0 = Math.min(rowsTotal, firstRow);
        const coreRow1 = view === Infinity
          ? rowsTotal
          : Math.max(coreRow0, Math.min(rowsTotal, Math.ceil((hidden + view) / pitch)));
        const coreStart = Math.min(meta.count, coreRow0 * cols);
        const coreEnd = Math.max(coreStart, Math.min(meta.count, coreRow1 * cols));
        const r0 = Math.max(0, coreRow0 - QP_VP_OVERSCAN);
        const r1 = Math.min(rowsTotal, coreRow1 + QP_VP_OVERSCAN);
        const start = Math.min(meta.count, r0 * cols);
        const end = Math.max(start, Math.min(meta.count, r1 * cols));
        setWin((w) => (w.start === start && w.end === end && w.coreStart === coreStart && w.coreEnd === coreEnd
          && w.cols === cols && w.cards === meta.cards && w.tag === tag
          ? w : { start, end, coreStart, coreEnd, cols, cards: meta.cards, tag }));
      };
      el.scrollTop = 0;
      measure();
      // 尺寸变化（窗口缩放 / 页签换档 / 列表换视图 / 列数增减）都从 el 的尺寸兜一道；
      // 再补 window resize 覆盖"滚动容器变高但列表没变"的形态。
      // 设置页库视图里 sc 是**祖先**滚动容器，网格随内容生长（max-height:none）
      // ⇒ 容器变高不会改 el 的尺寸、el 的 RO 不响；sc 的观察由 bindScroller 补上。
      if (ro) ro.observe(el);
      window.addEventListener("resize", schedule);
      return () => {
        if (raf) cancelAnimationFrame(raf);
        if (boundSc) boundSc.removeEventListener("scroll", schedule);
        if (ro) ro.disconnect();
        if (mo) mo.disconnect();
        window.removeEventListener("resize", schedule);
      };
    }, [ref, count, itemH, gap, cards, tag, node]);
    return win;
  }
  // 面板的类型筛选档（全部 / 场景 / 网页 / 视频 / 图片）：**与设置页同一个键**
  // `typeFilter`（类型变动两处同步，不做单独的档；持久化 ⇒ 同时管设置页列表与轮播候选）。
  function qpTypes() {
    // v8 起类型是**勾选集合**（与设置页共用同一个键 `typeFilter`）：面板这里不再有
    // 独立的「全部」档 —— 「不限类型」就是勾满这四个。
    return [
      { id: "scene", label: weT("场景") },
      { id: "web", label: weT("网页") },
      { id: "video", label: weT("视频") },
      { id: "image", label: weT("图片") },
    ];
  }
  /** 类型档的规范顺序（消毒与落盘都用它；与 settings-schema 的 TYPE_TIER_VALUES 同序）。 */
  const QP_TYPE_TIERS = ["scene", "web", "video", "image"];
  // 面板的内容分级勾选档（**紧凑纯文字**，与类型档同一风格；值域与设置页
  // contentRatingFilter 是同一套 id）。**与设置页同一个键** —— 分级闸门本就长在
  // playableInventory 上（两级过滤的第一级），所以这里必须有控件：否则设置页改了勾选，
  // 面板列表会跟着缩、却没有任何地方能解释或改回来。多档勾选、自由组合（v7 起是数组）。
  function qpRatings() {
    return [
      { id: "everyone", label: weT("全年龄") },
      // PG13 是纯 ASCII：i18n 的调用点扫描器只认含 CJK 的字符串字面量，包 weT 会让
      // 词表键变成"看不见调用点"的孤儿 —— 本就无需翻译，裸字面量是正解。
      { id: "pg13", label: "PG13" },
      { id: "mature", label: weT("成人") },
      { id: "unrated", label: weT("未分级") },
    ];
  }
  // ── 三档页签（1:1 对标 Prismux WallpaperQuickPanel：壁纸 / 播放 / 外观与玻璃）────────
  const QP_TABS = [
    { id: "wallpaper", get label() { return weT("壁纸"); } },
    { id: "playback", get label() { return weT("播放"); } },
    { id: "appearance", get label() { return weT("外观与玻璃"); } },
  ];
  // 页签记忆（同 picker-tab / qp-view 口径：仅 UI 状态，localStorage，不进 config.json）。
  const QP_TAB_KEY = "dsh-wallpaper-engine:qp-tab";
  /** 读页签偏好；缺失 / 非法回落「壁纸」。 */
  function readQpTab() {
    try {
      const v = localStorage.getItem(QP_TAB_KEY);
      if (v && QP_TABS.some((t) => t.id === v)) return v;
    } catch { /* ignore */ }
    return "wallpaper";
  }

  // ── 壁纸页的二级档 ──────────────────────────────────────────────────
  // 侧栏「外观与玻璃」页有一排二级分段 bar（主题配色 / 玻璃圆角 / 字体排版 / Beta），壁纸页以前**没有**：
  // 「创意工坊」与「壁纸属性」是两枚页内下钻按钮（点开把内容区整块换掉、再点同一枚退出）——
  // 没有导航位置感，而且 Steam 与创意工坊的设置（下载工具 / 扫码登录 / 凭据）藏在工坊按钮后面。
  // 三档 = 三件不同性质的事，各占一档；只有「壁纸库」是常驻浏览面。
  const QP_WALLPAPER_SUBS = [
    { id: "library", get label() { return weT("壁纸库"); } },
    { id: "workshop", get label() { return weT("创意工坊"); } },
    { id: "props", get label() { return weT("壁纸属性"); } },
  ];
  const QP_WALLPAPER_SUB_KEY = "dsh-wallpaper-engine:qp-wallpaper-subtab";
  /**
   * 读壁纸页二级档。缺失 / 非法回落「壁纸库」；**属性面板开着**时落「壁纸属性」——
   * 迁移口径：升级前唯一可见的"第二层状态"就是属性面板开着（工坊开关本来就不落盘），
   * 别让正开着面板的用户回来发现面板不见了。
   */
  function readQpWallpaperSub() {
    try {
      const v = localStorage.getItem(QP_WALLPAPER_SUB_KEY);
      if (v && QP_WALLPAPER_SUBS.some((s) => s.id === v)) return v;
    } catch { /* ignore */ }
    return userPropsPanelOpen() ? "props" : "library";
  }

  // ── 侧栏档的渲染 ctx（与设置页共用同一批渲染器）────────────────────────────
  // 侧栏「外观」画**简化配置**（全局材质旋钮与各面的**总开关**）+ 两块**默认收起的折叠块**
  // （全局字体节、「详细玻璃调节」门后的高级行）。分档见 ADR-0008 **D4**（三次修订）。
  // 折叠态住 localStorage（本档 `qp-font-open` / `qp-glass-detail`；设置页那份字体节用它自己的
  // `picker-font-open`），经 `qpRenderAppearancePane` 作为 `fontOpen` / `glassDetailOpen`
  // 两个布尔传进渲染器。
  //
  // 仍指向占位器的只有两类（取用即抛错，与门互为负对照）：预设方案（跨面批量快照覆盖、
  // 无撤销 ⇒ 只在设置页画）与播放/画面页专属（出图来源 / 实时帧 / 自定义画面 / 帧率上限）。
  // ⚠️ 字体节与玻璃高级行的处理器**已随那次迁移移出本名单**（改传真值）——
  //     三次修订后**字体节两档都画**，它的处理器在两档都是真值；玻璃高级行仍
  //    只在侧栏（含「详细玻璃调节」折叠门）。若有人再把某一行挪成"设置页专属"，记得同时
  //    改回占位器，否则渲染器解构到 undefined 会静默画出死旋钮。
  function sidebarCtxStub(name) {
    const boom = () => { throw new Error("[we-sidebar] ctx." + name + " 属于设置页，侧栏档不提供"); };
    return new Proxy(function () {}, { get: boom, apply: boom });
  }
  const QP_CTX_SETTINGS_ONLY = [
    // ──  玻璃颜色的「分套设置」（门在 packages/glass/src/glass-panel.js 的 `!sidebarSurface`）──
    //    「深色单独设置」开关与「玻璃颜色 · 深色」那一行都只在设置页画；侧栏档只画
    //    "写当前配色那一侧"的一个色板（`onGlassColor` 走真值，不在这里）。列这个处理器
    //    进来是给那道门上牙：哪天它在侧栏档被取用 = 渲染时当场抛错，而不是静默冒出深色行。
    "onGlassDarkSeparate",
    // ── 预设方案（ADR-0008 D4：跨面批量覆盖 + 无撤销，只在设置页画）──
    //    门在 packages/glass/src/glass-panel.js（`!sidebarSurface`）。列它进来是给"预设块只在设置页"这件事上牙：
    //    补上这个字段 = 渲染时**当场抛错**（替身取用即炸），而不是静默让预设块冒到侧栏 ——
    //    那些"整块快照覆盖且不可撤销"的动作不该随手可达。
    "glassPresets",
    // ── 播放/画面页专属（renderEffectsTab 的侧栏档门）──
    "onClearCustomFrame", "onClearGpuFrame", "onCustomFrameFile",
    "onRecaptureGpuFrame", "onRefreshFrame",
    // 帧率上限（抽帧转码）那行带 `!sidebarSurface` 门 ⇒ 侧栏档不画它，处理器进占位器。
    "onFpsCap",
    // 单文件上限同样只在设置页（播放 → 实时渲染 → 渲染高级参数）；侧栏档不画，处理器占位。
    "onUploadMaxBytes",
  ];
  // 占位器只建一次（每帧重建 25 个 Proxy 纯属浪费；它们是常量、可跨渲染共用）。
  let qpSettingsOnlyCtx = null;
  function sidebarRenderCtx(provided) {
    if (!qpSettingsOnlyCtx) {
      qpSettingsOnlyCtx = {};
      for (const k of QP_CTX_SETTINGS_ONLY) qpSettingsOnlyCtx[k] = sidebarCtxStub(k);
    }
    return Object.assign({ surface: "sidebar" }, qpSettingsOnlyCtx, provided);
  }
  // 列表/卡片视图的记忆键（同 picker-tab 口径：仅 UI 状态，localStorage，不进 config.json）。
  const QP_VIEW_KEY = "dsh-wallpaper-engine:qp-view";
  /** 读取面板视图偏好；缺失/非法回落**卡片**（默认形态），显式选过列表的仍读列表。 */
  function readQpView() {
    try {
      return localStorage.getItem(QP_VIEW_KEY) === "list" ? "list" : "cards";
    } catch { return "cards"; }
  }

  // ── 外观页各节的折叠态（同 qp-view 口径：仅 UI 状态，localStorage，不进 config.json）。
  //    **后面三节默认隐藏**、前面两节默认展开；
  //    每节各自独立、各自记忆（显式操作过的用户永远以他自己的选择为准）。
  //    「之后三节」= 侧边栏圆角 / 全局 UI 配色 / 全局字体 —— 与设置页同序的最后三节。
  const QP_FONT_OPEN_KEY = "dsh-wallpaper-engine:qp-font-open";
  const QP_GLASS_DETAIL_KEY = "dsh-wallpaper-engine:qp-glass-detail";
  const QP_UI_COLOR_OPEN_KEY = "dsh-wallpaper-engine:qp-ui-color-open";
  const QP_DETAIL_OPEN_KEY = "dsh-wallpaper-engine:qp-detail-open";
  const QP_GLASS_UI_OPEN_KEY = "dsh-wallpaper-engine:qp-glass-ui-open";
  const QP_GLASS_ZONES_OPEN_KEY = "dsh-wallpaper-engine:qp-glass-zones-open";
  const QP_GLASS_ZONES_EXPAND_KEY = "dsh-wallpaper-engine:qp-glass-zones-expand";
  const QP_CORNERS_OPEN_KEY = "dsh-wallpaper-engine:qp-corners-open";
  // ⚠️ 「详细玻璃调节」是**子门**（管玻璃节内部的高级行），与整节门不是一回事，默认仍收起。
  /**
   * 读展开态。`defaultOpen` = **该节在本档的默认开合**（用户没表过态时用它）。
   * ⚠️ 存储语义：只在**用户真的点过**时才写 `"1"`/`"0"` ⇒ 读到 `"0"` 一定是"他主动收起过"，
   *    必须尊重；读到 `null`（从没点过）才用默认值。这样改默认值不会覆盖用户的选择，
   *    也不会把"以前默认收起时没点过"的人永久锁在收起态。
   */
  function readQpOpen(key, defaultOpen) {
    try {
      const v = localStorage.getItem(key);
      if (v === null) return defaultOpen === true;
      return v === "1";
    } catch { return defaultOpen === true; }
  }
  /** 写展开态（localStorage 独享；与 view / tab 同一条"不进 config.json"的纪律）。 */
  function writeQpOpen(key, open) {
    try { localStorage.setItem(key, open ? "1" : "0"); } catch { /* ignore */ }
  }

  /** 类型 + live 形态的一句话徽标（与设置页当前壁纸卡同口径，去掉播放态）。 */
  function qpTypeLabel(w, sel) {
    if (!w) return "";
    const live = (w.type === "scene" || w.type === "web") && liveRenderEnabled(sel);
    if (w.type === "scene") return weT(live ? "场景 · 实时渲染" : "场景 · 静态帧");
    if (w.type === "web") return weT(live ? "网页 · 实时渲染" : "网页 · 兼容模式");
    return CARD_TYPE_LABELS[w.type] || weT("壁纸");
  }

  // ── 面板的子渲染器 ──────────────────────────────────────────────────────
  // 判据：这些子树的输入只来自 props / 局部现算值（sel / view / rows / …）与模块级处理器
  // ⇒ 不需要 QuickPanel 的 hook 作用域。父组件只留 hooks + 派生 + 装配。
  // ⚠️ 建在**工厂作用域**（构建期与 client.js 同一 prelude）⇒ 名字必须全局唯一，故一律 `qp` 前缀；
  //    它们仍是"组件的一部分"，直呼模块级处理器，不是纯渲染器。

  function qpRenderRow(w, sel, near) {
    // ── 行：一张可快切的壁纸 ──
    // near = 该行在视口内核区间内（不含 overscan 缓冲）：缓冲行只画同布局的缩略图底块
    // （.we-qp__item-thumb 自带底色），不挂 img src / 不触发解码；滚进内核后重测才挂图。
    // 不给 near（其它调用点）按内核内处理。
    const paint = near !== false;
    return React.createElement("div", {
      key: w.id,
      // 卡片自报身份：视频壁纸的提交前预热靠它（见 src/wallpaper/video-layer.js 的 warmVideoForPointer）。
      "data-we-id": String(w.id),
      className: "we-qp__item" + (w.id === sel.id ? " we-qp__item--current" : ""),
      role: "option",
      tabIndex: 0,
      "aria-selected": w.id === sel.id ? "true" : "false",
      title: w.title,
      onClick: () => applySelection(w.id, { fromManual: true }),
      onKeyDown: cardKeyDown,
    },
      React.createElement("span", { className: "we-qp__item-thumb" + (paint ? "" : " we-qp__item-thumb--skeleton") },
        paint && w.preview
          ? React.createElement("img", {
              src: w.preview, alt: "", loading: "lazy", decoding: "async",
              onError: (e) => { e.target.style.display = "none"; },
              onLoad: (e) => { e.target.style.opacity = "1"; },
            })
          : null),
      React.createElement("span", { className: "we-qp__item-title" }, w.title),
      w.id === sel.id
        ? React.createElement("span", { className: "we-qp__item-badge" }, weT("当前"))
        : React.createElement("span", { className: "we-qp__item-type" }, CARD_TYPE_LABELS[w.type] || weT("壁纸")),
      // 来源（右侧、类型之后）：窄栏里不做角标，改成一行更淡的小字，hover 时与类型一起让位。
      React.createElement("span", {
        className: "we-qp__item-source we-qp__item-source--" + wallpaperSourceOf(w),
      }, wallpaperSourceLabel(w)),
      // 删除（hover 浮现）：与设置页壁纸库同一套两段式 —— 只给插件自己的条目；
      // WE 库 / Steam 订阅不是我们的文件，不给删除入口。
      w.own === true && React.createElement("button", {
        className: "we-qp__item-del", type: "button",
        title: weT("删除这个壁纸（会再问一次，且删除本地文件）"),
        onClick: (e) => { e.stopPropagation(); requestDeleteWallpaper(w); },
      }, weT("删除")),
    );
  }

  function qpRenderCard(w, sel, near) {
    // ── 卡：缩略图网格形态（视图切换的「卡片」档；点击语义与列表行一致）──
    // near = 视口内核内才挂图；窗口外的 overscan 卡只画同尺寸骨架（.we-qp__card-skeleton），
    // 不挂 img src / 不触发解码与显存驻留；滚进内核后重测再挂图。不给 near 按内核内处理。
    const paint = near !== false;
    return React.createElement("div", {
      key: w.id,
      // 同 renderRow：预热身份标记。
      "data-we-id": String(w.id),
      className: "we-qp__card" + (w.id === sel.id ? " we-qp__card--current" : ""),
      role: "option",
      tabIndex: 0,
      "aria-selected": w.id === sel.id ? "true" : "false",
      title: w.title,
      onClick: () => applySelection(w.id, { fromManual: true }),
      onKeyDown: cardKeyDown,
    },
      w.preview
        ? (paint
            ? React.createElement("img", {
                src: w.preview, alt: "", loading: "lazy", decoding: "async",
                onError: (e) => { e.target.style.display = "none"; },
                onLoad: (e) => { e.target.style.opacity = "1"; },
              })
            : React.createElement("span", { className: "we-qp__card-skeleton", "aria-hidden": "true" }))
        : React.createElement("span", { className: "we-qp__card-empty" }, weT("无预览")),
      React.createElement("span", { className: "we-qp__card-tags" },
        React.createElement("span", { className: "we-qp__card-type" }, CARD_TYPE_LABELS[w.type] || weT("壁纸")),
        React.createElement("span", {
          className: "we-qp__card-source we-qp__card-source--" + wallpaperSourceOf(w),
        }, wallpaperSourceLabel(w)),
        w.id === sel.id && React.createElement("span", { className: "we-qp__card-badge" }, weT("当前")),
      ),
      React.createElement("span", { className: "we-qp__card-title" }, w.title),
      w.own === true && React.createElement("button", {
        className: "we-qp__card-del", type: "button",
        title: weT("删除这个壁纸（会再问一次，且删除本地文件）"),
        onClick: (e) => { e.stopPropagation(); requestDeleteWallpaper(w); },
      }, weT("删除")),
    );
  }

  function qpRenderSpacer(key, h) {
    // 虚拟滚动的占位行：撑出未渲染部分的高度（上 / 下各一枚，都可能缺席）。高度 =
    // **网格行数** × 行距 − 一个 gap（spacer 自己与相邻行之间还各隔一个 gap；卡片档
    // 一行 cols 张，行数由调用侧折好）。卡片档必须横跨整行，否则会占一个卡位把可见
    // 卡片挤错行。
    return React.createElement("div", {
      key,
      className: "we-qp__vspacer",
      style: { height: Math.max(0, h) + "px" },
      "aria-hidden": "true",
    });
  }

  function qpRenderCurrent(sel, current, playbackLive) {
    // ── ① 当前壁纸（常驻：三档页签都显示）──
    // 缩略图是一枚旋转圆盘（styles.js 的 .we-qp__thumb）：--playing 跟播放态文字
    // （"· 播放中 / · 已暂停"）同源同值 —— 播放时匀速自转，暂停停在原角度。
    const statusSuffix = typeof playbackStatusText === "function"
      ? playbackStatusText(sel, playbackLive)
      : weT(playbackLive ? " · 播放中" : " · 已暂停");
    return React.createElement("div", {
      className: "we-qp__current" + (playbackLive ? " we-qp__current--playing" : ""),
    },
      React.createElement("span", { className: "we-qp__thumb" },
        current && current.preview
          ? React.createElement("img", {
              src: current.preview, alt: "", loading: "lazy",
              onError: (e) => { e.target.style.display = "none"; },
              onLoad: (e) => { e.target.style.opacity = "1"; },
            })
          : null),
      React.createElement("div", { className: "we-qp__current-info" },
        React.createElement("div", { className: "we-qp__title", title: current ? current.title : "" },
          sel.id && current ? current.title : weT("未选择壁纸")),
        React.createElement("div", { className: "we-qp__meta" },
          current
          ? qpTypeLabel(current, sel) + statusSuffix
            : weT("从下面列表挑一张")),
        sel.videoError && React.createElement("div", { className: "we-picker__current-error" }, sel.videoError),
      ),
      React.createElement("div", { className: "we-qp__current-actions" },
        // ⚠️ **不变量：这一行只放日常操作**（暂停 / 播放 · 刷新 · 清除；场景与网页壁纸再加
        // 「壁纸属性」）。求星之类不是日常动作，不放这里 —— 求星入口在「关于」页常驻
        //（Star 按钮 + 重看公告按钮）与更新公告配图下那行，都不占这一行。
        React.createElement("button", {
          className: "we-picker__btn we-qp__btn-play", type: "button",
          onClick: onTogglePlay, disabled: !sel.url,
        }, playbackLive ? weT("暂停") : weT("播放", null, "play")),
        // 「刷新」总有人找不到设置页里的刷新键 ⇒ 在顶栏
        // 「暂停」旁边给一份同款（与设置页同一动作 loadInventory、同一在途态
        // 「刷新中…」）。列表的「重试」只在不扫描失败时出现，这里是常态入口。
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: () => loadInventory(), disabled: sel.loading,
          title: weT("重新扫描 Wallpaper Engine 壁纸库（新装 / 已删除的壁纸立即出现）"),
        }, sel.loading ? weT("刷新中…") : weT("刷新")),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: onClear, disabled: !sel.id,
          title: weT("清除当前壁纸（停止播放，回到无壁纸状态）"),
        }, weT("清除")),
      ),
    );
  }

  function qpRenderRotation(sel, groups, playable) {
    // ── 轮播卡片（移至「播放」页顶部，对标 Prismux 释放「壁纸」页视口）──
    return React.createElement("div", { className: "we-picker__section" },
      React.createElement("div", { className: "we-picker__section-head" },
        React.createElement("span", { className: "we-picker__section-label" }, weT("自动轮播")),
      ),
      React.createElement("div", { className: "we-qp__row" },
        React.createElement("select", {
          className: "we-picker__select we-qp__group",
          value: sel.rotationGroupId,
          onChange: onGroupChange,
          disabled: groups.length === 0,
          "aria-label": weT("轮播列表"),
        },
          React.createElement("option", { value: "" }, weT(groups.length ? "— 选择轮播列表 —" : "— 暂无轮播列表 —")),
          ...groups.map((g) => React.createElement("option", {
            key: g.id, value: g.id,
          }, weT("{name}（{count} 可播放 · {interval} 分钟）", {
            name: g.name, count: groupWallpapers(g).length, interval: g.interval,
          }))),
        ),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: onNextWallpaper,
          disabled: (sel.rotationEnabled ? rotationCandidates() : playable).length < 2,
          title: weT("切到下一张（轮播开着按活动列表、关着按可播放网格）"),
        }, weT("下一张")),
      ),
      switchRow(weT("自动轮播"), sel.rotationEnabled === true, () => onToggleRotation(), {
        hint: weT(groups.length ? "按所选列表定时切换" : "先到设置页新建一个轮播列表"),
      }),
    );
  }

  function qpRenderTabs(qpTab, switchQpTab) {
    // ── ③ 页签栏（在「轮播」之下；当前壁纸与轮播三档都显示）──
    const tabIdx = Math.max(0, QP_TABS.findIndex((t) => t.id === qpTab));
    return React.createElement("div", {
      className: "we-tabs we-qp__tabs", role: "tablist", "aria-label": weT("壁纸面板分区"),
    },
      React.createElement("span", {
        className: "we-tabs__pill",
        "aria-hidden": "true",
        style: {
          width: "calc((100% - 6px) / " + QP_TABS.length + ")",
          transform: "translateX(" + tabIdx * 100 + "%)",
        },
      },
        React.createElement("span", {
          // key 随页签索引变 ⇒ 换页签时节点重建，形变动画重播（移动中拉伸、到位收拢）。
          key: tabIdx,
          className: "we-tabs__pill-fill",
        }),
      ),
      QP_TABS.map((t) => React.createElement("button", {
        key: t.id,
        type: "button",
        role: "tab",
        "aria-selected": qpTab === t.id ? "true" : "false",
        className: "we-tabs__tab" + (qpTab === t.id ? " we-tabs__tab--active" : ""),
        onClick: () => switchQpTab(t.id),
      }, t.label)),
    );
  }

  // ── 壁纸档：二级 bar + 三档内容 ──────────────────────────────────────
  // 三档与「装什么」写在 QP_WALLPAPER_SUBS / 装配处；这里只按档画内容。
  // 不变量：**内容区永远有东西**（空档会被当成"功能没了"）——
  //   · 库档：搜索栏 + 视图切换 + 列表/卡片；
  //   · 工坊档：账号与下载工具状态条（= Steam 与创意工坊设置）+ 搜索 + 结果；
  //   · 属性档：面板本体（与设置页共用）／"这张没有可调属性"的说明／"正在读取…"。
  function qpRenderWallpaperPane(sel, ui) {
    const sub = QP_WALLPAPER_SUBS.some((s) => s.id === ui.sub) ? ui.sub : "library";
    let body;
    if (sub === "workshop") {
      body = qpRenderWorkshopPane(sel, true);
    } else if (sub === "props") {
      if (!ui.propsAvailable) {
        // 图片 / 视频壁纸没有作者属性。这一档照常存在、**说清为什么空** —— 档直接消失会让人
        // 以为"属性功能没了"，而真相是这张壁纸本来就没有可调的。
        body = React.createElement("div", { className: "we-qp__section we-qp__propsempty", key: "props-empty" },
          React.createElement("div", { className: "we-picker__section-head" },
            React.createElement("span", { className: "we-picker__section-label" }, weT("当前壁纸属性")),
          ),
          React.createElement("div", { className: "we-picker__hint" },
            weT("这张壁纸没有可调属性：只有场景 / 网页壁纸带作者属性。")),
        );
      } else {
        const panel = typeof renderUserPropsPanel === "function" ? renderUserPropsPanel() : null;
        body = panel
          ? React.createElement("div", { className: "we-qp__propsview we-qp__propsview--drill", key: "props-drill" }, panel)
          : React.createElement("div", { className: "we-qp__section we-qp__propsempty", key: "props-loading" },
            React.createElement("div", { className: "we-picker__hint" }, weT("正在读取这张壁纸的属性…")));
      }
    } else {
      body = qpRenderLibrarySection(sel, ui.view, ui.typeAllow, ui.ratingAllow, ui.listRef,
        ui.rows, ui.cardsView, ui.vTopH, ui.vBtmH, ui.q, ui.switchView, ui.attachListRef,
        ui.nearFrom, ui.nearTo);
    }
    return React.createElement(React.Fragment, null,
      // 二级 bar 与「外观与玻璃」页**同一个构件**（wePmxSubBar）：三档等分、紧凑形态。
      React.createElement("div", { className: "we-qp__subbar", key: "wallpaper-subbar" },
        wePmxSubBar({
          ariaLabel: weT("壁纸分区"),
          tabs: QP_WALLPAPER_SUBS.map((s) => ({ id: s.id, label: s.label })),
          active: sub,
          isSidebar: true,
          onSelect: (id) => ui.onSub(id),
        }),
      ),
      body,
    );
  }

  function qpRenderAppearancePane(sel, ui) {
    // `ui` = QuickPanel 传下来的折叠态与分段子页签状态（localStorage 记忆）。
    // 渲染器保持纯读：状态在组件里、写在 handler 里，这里只装配进 ctx。
    return React.createElement(React.Fragment, null,
      renderAppearanceTab(sidebarRenderCtx({
      setSetting, setTransient, sel,
      // 模块级重置：本档也画外观那六个节头 ⇒ ↺ 也要能用
      //（同一个模块级处理器，与设置页那份同源）。
      onResetModule,
      onAccent, onScrim, onChatVeil, onChatBottomClip, onBlur, onBorder, onChatGlassFidelity, onExtraGlassSelectors, onGlassAlpha, onGlassMaskStrength, onSettingsMaskBlur, onGlassSettingsCardsClear, onGlassSettingsWindowClear, onSkinThemeCoexist, onGlassColor, onGlassDarkSeparate, onGlassFidelity, onGlassOptics, onGlassGlareShape, onGlassGlareScale, onGlassGlareBrightness, onGlassSheenStrength, onLeftSidebarGlass, onTitlebarGlass, onComposerNative, onCodeBannerNative, onCodeBannerUnstick, onGlassBootHold, onGlassScheme, onSidebarGlass, onSidebarFullClear, onFloaterSolidBase, onMarketStickyClip, onMarketStickyFade,
      // 侧边栏圆角（外观 → 侧边栏圆角）：侧栏档也画这一节 ⇒ 处理器走真值（不是占位器）
      onSidebarCornerRadius, onSidebarCornerSquare,
      onCaretColor, onSidebarFollowGlobal, onThinkingMode, onTableReadability, onTextShadow,
      // ── 全局 UI 配色节（本档默认收起；处理器与设置页同一批模块级函数）──
      uiColorOpen: ui.uiColorOpen, onToggleUiColorSection: ui.onToggleUiColorSection,
      onToggleUiColorCustom, onUiColorElement,
      // ── 整节折叠（「细节 / 玻璃 UI / 侧边栏圆角」三节默认收起）──
      //    ⚠️ 只有本档传这三对 —— 设置页那三节恒展开，渲染器那边 `collapsible`
      //    为假时**短路**、根本不读它们（所以设置页不传也不会 ReferenceError）。
      detailOpen: ui.detailOpen, onToggleDetailSection: ui.onToggleDetailSection,
      glassUiOpen: ui.glassUiOpen, onToggleGlassUiSection: ui.onToggleGlassUiSection,
      glassZonesOpen: ui.glassZonesOpen, onToggleGlassZonesSection: ui.onToggleGlassZonesSection,
      activeGlassZone: ui.activeGlassZone, onSelectGlassZone: ui.onSelectGlassZone,
      glassZonesExpandAll: ui.glassZonesExpandAll, onToggleGlassZonesExpandAll: ui.onToggleGlassZonesExpandAll,
      cornersOpen: ui.cornersOpen, onToggleCornersSection: ui.onToggleCornersSection,
      // ── 吉祥物 3D 环的等比缩放基准（见 QuickPanel 里 paneW 那段）──
      paneWidth: ui.paneWidth,
      // ── 全局字体节（**本档**默认收起；三次修订后该节两档都画，设置页那份
      //    用它自己的 `picker-font-open` 键。原 setting-only 占位器早已摘掉）──
      fontOpen: ui.fontOpen, onToggleFontSection: ui.onToggleFontSection,
      fontSet: fontSetCtx(), officialColorOf,
      onComponentFamily, onComponentFont, onFontAdvanced, onFontResetAll, onGlobalFamily,
      onRefreshSystemFonts, onToggleFontCustom, onThemeColor, onThemeColorClear,
      onThemeDarkSeparate, onThemeFamily, onThemeSize, onThemeTypeOnly, onThemeWeight,
      // ── 玻璃高级行（「详细玻璃调节」折叠块，同批迁出占位器）──
      glassDetailOpen: ui.glassDetailOpen, onToggleGlassDetail: ui.onToggleGlassDetail,
      onToggleChildIndependent, onGlassChildParam, childIndependentOn,
      onGlassZoneMode, onGlassZonesFollowAll,
      onSidebarAlpha, onSidebarBlur, onSidebarColor,
      onSidebarContentAlpha, onSidebarContentColor, onCapsuleBlur, onCapsuleColor,
      // ── Prismux 对标：三态主题 / 六大主题基底 / 思考态动图 / Beta 内圆角态 / 4 分段子页签 ──
      onThemeMode, onThemeFollowSystem, onGlassThemeBase, onGlassInnerCornersBeta, onGlassBetaStatusDock,
      onToggleThinkingIndicator, onThinkingIndicatorMode, onThinkingIndicatorSize, onThinkingIndicatorPixelCrisp,
      onUploadThinkingGif, onResetThinkingGif,
      tabbedAppearance: true,
      appearanceSubTab: ui.appearanceSubTab, onAppearanceSubTab: ui.onAppearanceSubTab,
      typoPolarity: ui.typoPolarity, onTypoPolarity: ui.onTypoPolarity,
      codeWrap: ui.codeWrap, onCodeWrap: ui.onCodeWrap,
    })),
    );
  }

  function qpRenderPlaybackPane(sel, groups, playable, switchQpTab) {
    return React.createElement(React.Fragment, null,
        renderEffectsTab(sidebarRenderCtx({
          setSetting, sel,
          onScrim, onChatVeil, onWallpaperBlur, onWallpaperOpacity,
          onBackgroundBrightness, onBackgroundContrast, onBackgroundSaturate,
          onLayerPositionX, onLayerPositionY, onLayerScale, onLayerReset,
          onToggleSceneLive, onLiveBootDelay, onPlaybackMode, onSceneLiveFps, onSceneMouseParallax, onSceneAntiAliasing, onSceneScriptTrust, onSceneAutoQuality, onSceneSoftRenderPause, onSceneRenderQuality, onSceneRenderDpr, onPlaybackRate, onObjectFit, onFlip,
          onPauseOnHidden: typeof onPauseOnHidden === "function" ? onPauseOnHidden : undefined,
          onPauseOnBlur: typeof onPauseOnBlur === "function" ? onPauseOnBlur : undefined,
          onAutoPauseEnabled: typeof onAutoPauseEnabled === "function" ? onAutoPauseEnabled : undefined,
          onPauseOnIdle: typeof onPauseOnIdle === "function" ? onPauseOnIdle : undefined,
          onIdleProbeEnabled: typeof onIdleProbeEnabled === "function" ? onIdleProbeEnabled : undefined,
          onPauseOnSettings: typeof onPauseOnSettings === "function" ? onPauseOnSettings : undefined,
          onPauseOnCovered: typeof onPauseOnCovered === "function" ? onPauseOnCovered : undefined,
          onPageOcclusionEnabled: typeof onPageOcclusionEnabled === "function" ? onPageOcclusionEnabled : undefined,
          onLiveGlassBlurYield: typeof onLiveGlassBlurYield === "function" ? onLiveGlassBlurYield : undefined,
          onLiveShellBlurYield: typeof onLiveShellBlurYield === "function" ? onLiveShellBlurYield : undefined,
          onPauseOnBattery: typeof onPauseOnBattery === "function" ? onPauseOnBattery : undefined,
          onStartPaused: typeof onStartPaused === "function" ? onStartPaused : undefined,
          onOpenPicker, setPickerOpener,
          onPickWallpaper: () => switchQpTab("wallpaper"),
        })),
        renderAudioTab(sidebarRenderCtx({ sel, onToggleAudio, onVideoVolume })),
        qpRenderRotation(sel, groups, playable),
      );
  }

  function qpRenderViewBar(sel, view, typeAllow, ratingAllow, switchView) {
    const ratingOn = new Set(Array.isArray(ratingAllow) ? ratingAllow : []);
    return React.createElement("div", { className: "we-qp__viewbar" },
      React.createElement("input", {
        className: "we-picker__text we-qp__search", type: "text",
        value: sel.qpSearch || "",
        placeholder: weT("搜索壁纸标题…"),
        "aria-label": weT("搜索壁纸标题"),
        onInput: (e) => { setTransient("qpSearch", e.target.value); emit(); },
      }),
      // 内容分级：下拉 + 多档勾选（与壁纸选择器同款设计：
      // 四枚胶囊在快捷面板里同样观感差）。键仍是 contentRatingFilter（typeFilter
      // 同款治理）—— 这里改，设置页列表与轮播候选同步生效；设置页改，这边同步显示。
      // 分级是**内容闸门**（拦播放，不只筛列表），勾选集合立刻决定哪些壁纸能点。
      React.createElement("details", { className: "we-qp__rating-menu we-picker__rating-menu" },
      React.createElement("summary", {
        className: "we-qp__rating-btn we-picker__rating-btn",
        "aria-label": weT("内容分级"),
        title: weT("对应 Wallpaper Engine 的内容分级（project.json contentrating）；多档勾选、自由组合：勾上的档才允许出现在列表、轮播与播放里"),
      },
      React.createElement("span", { className: "we-picker__rating-text" }, weT("内容分级")),
      React.createElement("span", { className: "we-picker__rating-caret", "aria-hidden": "true" }, "▾"),
      ),
      React.createElement("div", { className: "we-picker__rating-list" },
      qpRatings().map((r) => React.createElement("label", {
        key: r.id,
        className: "we-picker__rating-toggle" + (ratingOn.has(r.id) ? " we-picker__rating-toggle--on" : ""),
      },
      React.createElement("input", {
        type: "checkbox", className: "we-picker__rating-check",
        value: r.id,
        checked: ratingOn.has(r.id),
        onChange: () => onRatingFilterToggle(r.id, !ratingOn.has(r.id)),
        "aria-label": weT("内容分级（{name}）", { name: r.label }),
      }),
      React.createElement("span", null, r.label),
      )),
      ),
      ),
      // 类型筛选：与设置页「类型」**同一个键**（typeFilter；v8 起是勾选集合）——
      // 这里改，设置页列表同步生效；两处都只筛「列表」，不拦正在应用的壁纸。
      // 形态与内容分级同款：下拉 + 多档勾选。
      React.createElement("details", { className: "we-qp__type-menu we-picker__type-menu" },
      React.createElement("summary", {
        className: "we-qp__type-btn we-picker__type-btn",
        "aria-label": weT("类型"),
        title: weT("按类型筛选壁纸列表（勾选集合，与设置页同一份；只筛列表与「下一张」候选）"),
      },
      React.createElement("span", { className: "we-picker__rating-text" }, weT("类型")),
      React.createElement("span", { className: "we-picker__rating-caret", "aria-hidden": "true" }, "▾"),
      ),
      React.createElement("div", { className: "we-picker__rating-list" },
      qpTypes().map((t) => React.createElement("label", {
        key: t.id,
        className: "we-picker__rating-toggle" + (typeAllow.indexOf(t.id) !== -1 ? " we-picker__rating-toggle--on" : ""),
      },
      React.createElement("input", {
        type: "checkbox", className: "we-picker__rating-check",
        value: t.id,
        checked: typeAllow.indexOf(t.id) !== -1,
        onChange: () => {
          const on = typeAllow.indexOf(t.id) === -1;
          const next = QP_TYPE_TIERS.filter((id) => (id === t.id ? on : typeAllow.indexOf(id) !== -1));
          if (!next.length) return;
          setSetting("typeFilter", next);
          emit();
        },
        "aria-label": weT("类型（{name}）", { name: t.label }),
      }),
      React.createElement("span", null, t.label),
      )),
      ),
      ),
      // 方向筛选：单档枚举（全部 / 横屏 / 竖屏），与设置页同一个键。
      React.createElement("details", { className: "we-qp__orientation-menu we-qp__type-menu we-picker__type-menu" },
      React.createElement("summary", {
        className: "we-qp__type-btn we-picker__type-btn",
        "aria-label": weT("壁纸方向"),
        title: weT("按壁纸宽高过滤列表（横屏 / 竖屏）；正方形或无法确定方向的壁纸只在「全部方向」里出现。只筛列表，不影响当前播放与轮播"),
      },
      React.createElement("span", { className: "we-picker__rating-text" }, weT("壁纸方向")),
      React.createElement("span", { className: "we-picker__rating-caret", "aria-hidden": "true" }, "▾"),
      ),
      React.createElement("div", { className: "we-picker__rating-list" },
      [
        { id: "all", label: () => weT("全部方向") },
        { id: "landscape", label: () => weT("横屏") },
        { id: "portrait", label: () => weT("竖屏") },
      ].map((option) => React.createElement("label", {
        key: option.id,
        className: "we-picker__rating-toggle" + ((sel.orientationFilter || "all") === option.id ? " we-picker__rating-toggle--on" : ""),
      },
      React.createElement("input", {
        type: "radio", className: "we-picker__rating-check",
        name: "we-qp-orientation-filter",
        value: option.id,
        checked: (sel.orientationFilter || "all") === option.id,
        onChange: () => { setSetting("orientationFilter", option.id); emit(); },
        "aria-label": weT("壁纸方向（{name}）", { name: option.label() }),
      }),
      React.createElement("span", null, option.label()),
      )),
      ),
      ),
      // 列表 / 卡片：标签式切换（滑动胶囊做激活指示、无分段底 —— 样式见
      // .we-qp__viewtabs），偏好记 localStorage（QP_VIEW_KEY），两个壳共用一份。
      // 语义仍是开关（role=group + aria-pressed），只是外观走标签形态。
      React.createElement("div", { className: "we-tabs we-qp__viewtabs", role: "group", "aria-label": weT("视图") },
        React.createElement("span", {
          className: "we-tabs__pill",
          "aria-hidden": "true",
          style: {
            width: "calc((100% - 6px) / 2)",
            transform: "translateX(" + (view === "cards" ? 100 : 0) + "%)",
          },
        },
          React.createElement("span", {
            // key 随视图变 ⇒ 切换时节点重建，形变动画重播（移动中拉伸、到位收拢）。
            key: view === "cards" ? 1 : 0,
            className: "we-tabs__pill-fill",
          }),
        ),
        React.createElement("button", {
          type: "button",
          // 自带挂钩类 we-qp__viewtab：把这两枚从 verify-scene-live 的
          // 「三档页签栏」页签计数里摘出去（那条判据按 we-tabs__tab 的
          // 精确类名数 3 枚，视图切换不是页签栏的一员）。
          className: "we-tabs__tab we-qp__viewtab" + (view !== "cards" ? " we-tabs__tab--active" : ""),
          "aria-pressed": view !== "cards" ? "true" : "false",
          onClick: () => switchView("list"),
        }, weT("列表")),
        React.createElement("button", {
          type: "button",
          className: "we-tabs__tab we-qp__viewtab" + (view === "cards" ? " we-tabs__tab--active" : ""),
          "aria-pressed": view === "cards" ? "true" : "false",
          onClick: () => switchView("cards"),
        }, weT("卡片")),
      ),
    );
  }

  function qpRenderList(listRef, rows, view, cardsView, vTopH, vBtmH, q, ratingAllow, typeAllow, sel, attachRef,
    nearFrom = 0, nearTo = rows.length) {
    return React.createElement("div", {
      ref: attachRef || listRef,
      className: "we-qp__list" + (view === "cards" ? " we-qp__list--cards" : ""),
      role: "listbox", "aria-label": weT("壁纸列表"),
    },
      rows.length
        ? React.createElement(React.Fragment, null,
            vTopH > 0 ? qpRenderSpacer("we-qp-vtop", vTopH) : null,
            // nearFrom/nearTo = rows 切片里的视口内核下标 [nearFrom, nearTo)（不含 overscan）：
            // 只有内核内的行/卡挂图片 src，窗口外的缓冲行只画同布局骨架。第二参必须传
            // 当前选中的 sel（不能沿用 Array.map 的历史 index）；第三参才是 near。
            rows.map((w, i) => {
              const near = i >= nearFrom && i < nearTo;
              return cardsView ? qpRenderCard(w, sel, near) : qpRenderRow(w, sel, near);
            }),
            vBtmH > 0 ? qpRenderSpacer("we-qp-vbtm", vBtmH) : null,
          )
        : React.createElement(React.Fragment, null,
            React.createElement("span", { className: "we-picker__hint" },
              q ? weT("没有匹配「{query}」的壁纸", { query: sel.qpSearch })
                  : weT(Array.isArray(ratingAllow) && ratingAllow.length < 4 ? "勾选的分级下没有可播放的壁纸"
                      : typeAllow.length < qpTypes().length ? "勾选的类型下没有可播放的壁纸"
                      : "没有可播放的壁纸")),
          ),
    );
  }

  // ── 创意工坊（侧栏页内下钻：搜索 / 筛选 / 下载，复用列表行 + 卡片样式）──────────────
  // 与设置页创意工坊共用同一组处理器（onWorkshop*）与同一份状态（selection.ws*），两处永远同步。
  // 列表/卡片样式复用 `.we-qp__item` / `.we-qp__card`（不另造一套皮肤）。结果卡点「下载」入队
  // （不切换当前壁纸）；已入队/进行中的卡片置灰。工具未装 / 未登录时顶部给引导。
  function qpRenderWorkshopItemRow(it, sel, cardsView, downloadedSet) {
    const mine = workshopFindCardTask(it, sel.wsTasks);
    const pending = Boolean(mine && mine.status !== "done" && mine.status !== "failed");
    // 已下载（库存 up-dir-<itemId>）：打「已下载」标 + 禁用下载，防重复下载。
    // 库存索引由调用方每轮建一次（见 qpRenderWorkshopPane）：逐条目重建会变成
    // O(结果数 × 库存) 的 Set + 正则分配，大库时每拍 emit 都被放大。
    const downloaded = workshopIsDownloaded(it, downloadedSet);
    const statusOf = mine
      ? ({ queued: weT("排队中"), authenticating: weT("登录中"), downloading: weT("下载中"),
        installing: weT("安装中"), done: weT("已完成"), failed: weT("失败") }[mine.status] || "")
      : "";
    const thumb = it.previewUrl
      ? React.createElement("img", {
          // 封面经宿主同源代理（CSP 只放行同源 img）。
          src: apiUrl("/workshop/preview?u=" + encodeURIComponent(it.previewUrl)),
          alt: "", loading: "lazy", decoding: "async",
          // 默认 opacity:0，靠 onLoad 置 1 淡入（漏了会永远空白）。
          onLoad: (e) => { e.target.style.opacity = "1"; },
          onError: (e) => { e.target.style.display = "none"; },
        })
      : null;
    const dlBtn = React.createElement("button", {
      className: "we-picker__btn we-qp__ws-dl" + (downloaded ? " we-qp__ws-dl--done" : ""), type: "button",
      disabled: pending || downloaded,
      title: downloaded ? weT("已在本地壁纸库中") : undefined,
      onClick: (e) => { e.stopPropagation(); if (!downloaded) onWorkshopDownload(it); },
    }, downloaded ? weT("已下载") : (pending ? (statusOf || weT("队列中…")) : weT("下载")));
    const dlBadge = downloaded
      ? React.createElement("span", { className: "we-workshop__downloaded" }, weT("已下载"))
      : null;
    // 已下载：整卡/整行可点 → 直接应用该本地壁纸（up-dir-<itemId>）；未下载则走下载按钮。
    const applyCls = downloaded ? " we-workshop__card--downloaded" : "";
    const cardClick = downloaded ? () => applySelection(workshopLocalId(it), { fromManual: true }) : undefined;
    const cardKey = downloaded
      ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); applySelection(workshopLocalId(it), { fromManual: true }); } }
      : undefined;
    if (cardsView) {
      // 右上角统一小标签：下载 / 下载中 / 已下载（底部不遮挡标题）。
      const action = downloaded
        ? React.createElement("span", { className: "we-workshop__action we-workshop__action--done" }, weT("已下载"))
        : pending
          ? React.createElement("span", { className: "we-workshop__action we-workshop__action--pending" }, statusOf || weT("下载中"))
          : React.createElement("button", {
              className: "we-workshop__action we-workshop__action--dl", type: "button",
              onClick: (e) => { e.stopPropagation(); onWorkshopDownload(it); },
            }, weT("下载"));
      return React.createElement("div", {
        key: String(it.id), className: "we-qp__card" + applyCls,
        title: downloaded ? weT("点击启用此壁纸") : it.title,
        role: downloaded ? "button" : undefined, tabIndex: downloaded ? 0 : undefined,
        onClick: cardClick, onKeyDown: cardKey,
      },
        thumb || React.createElement("span", { className: "we-qp__card-empty" }, weT("无预览")),
        React.createElement("span", { className: "we-qp__card-type" }, workshopTypeLabel(it.type, weIsZhWorkshop())),
        action,
        // 中央圆角实时下载条：进行中（排队/登录/下载/安装）才叠加，随任务进度填充。
        (() => {
          const pr = workshopCardProgress(it, sel.wsTasks);
          if (!pr.active) return null;
          return React.createElement("div", { className: "we-qp__card-prog" + (pr.pct > 0 ? "" : " we-qp__card-prog--indet") },
            React.createElement("div", { className: "we-qp__card-prog-bar" },
              React.createElement("div", { className: "we-qp__card-prog-fill", style: { width: pr.pct + "%" } }),
            ),
            React.createElement("span", { className: "we-qp__card-prog-label" },
              pr.pct > 0 ? (statusOf || weT("下载中")) + " " + pr.pct + "%" : (statusOf || weT("下载中"))),
          );
        })(),
        React.createElement("span", { className: "we-qp__card-title" }, it.title),
          // 订阅数副行（与设置页工坊卡共用 workshopSubscribeCount，只画图标 + 数字）。
        (() => {
          const sub = workshopSubscribeCount(it.subscriptions);
          if (!sub) return null;
          const label = weT("订阅数：{n}", { n: sub });
          return React.createElement("span", { className: "we-qp__card-sub", title: label, "aria-label": label }, "⬇ ", sub);
        })(),
        // 已下载的工坊条目：就地删除本地副本（up-dir-<itemId>）。这张卡是「插件自己的」，
        // 删完这句「已下载」会随库存刷新自动变回「下载」。
        downloaded && React.createElement("button", {
          className: "we-qp__card-del", type: "button",
          title: weT("删除这个壁纸（会再问一次，且删除本地文件）"),
          onClick: (e) => {
            e.stopPropagation();
            requestDeleteWallpaper({ id: workshopLocalId(it), title: it.title, own: true });
          },
        }, weT("删除")),
      );
    }
    return React.createElement("div", {
      key: String(it.id), className: "we-qp__item" + applyCls,
      title: downloaded ? weT("点击启用此壁纸") : it.title,
      role: downloaded ? "button" : undefined, tabIndex: downloaded ? 0 : undefined,
      onClick: cardClick, onKeyDown: cardKey,
    },
      React.createElement("span", { className: "we-qp__item-thumb" }, thumb),
      React.createElement("span", { className: "we-qp__item-title" }, it.title),
      dlBadge || dlBtn,
      downloaded && React.createElement("button", {
        className: "we-picker__btn we-qp__ws-del", type: "button",
        title: weT("删除这个壁纸（会再问一次，且删除本地文件）"),
        onClick: (e) => {
          e.stopPropagation();
          requestDeleteWallpaper({ id: workshopLocalId(it), title: it.title, own: true });
        },
      }, weT("删除")),
    );
  }

  function qpRenderWorkshopPane(sel, cardsView) {
    const zh = weIsZhWorkshop();
    const items = Array.isArray(sel.wsResults) ? sel.wsResults : [];
    // 库存 → 已下载 id 集合只建一次：下面每个结果卡都要查它（2600 张库存 × 30+ 结果）。
    const downloadedSet = workshopDownloadedSet(sel.inventory && sel.inventory.wallpapers);
    const filterCount = Object.keys(sel.wsTagSel || {}).length;
    // 账号 / 下载工具状态条（搜索框上方常驻，未装工具 / 未登录也能就地操作）。复用设置页同一渲染器。
    const accountBar = renderWorkshopAccountBar({
      sel,
      onInstallTool: onWorkshopInstallTool,
      onRepairTool: onWorkshopRepairTool,
      onOpenCredentials: onWorkshopOpenCredentials,
      onSaveCredentials: onWorkshopSaveCredentials,
      onCloseCredentials: onWorkshopCloseCredentials,
      onClearCredentials: onWorkshopClearCredentials,
      onQrStart: onWorkshopQrStart,
      onQrRefresh: onWorkshopQrRefresh,
      onQrCancel: onWorkshopQrCancel,
      onQrConsole: onWorkshopQrConsole,
      onPasswordLoginStart: onWorkshopPasswordStart,
      onPasswordLoginSubmitGuard: onWorkshopPasswordSubmitGuard,
      onSwitchLoginTab: onWorkshopSwitchLoginTab,
      onSetWorkshopOption: onWorkshopSettingChange,
    });
    // 结构与「壁纸库」节同款（scroll 链复用 .we-qp--official .we-qp__library / .we-qp__list）：
    //   · 外层 .we-qp__section.we-qp__library.we-qp__workshop（flex:1 1 auto，成为弹性滚动节）；
    //   · 头部（搜索 / 控件 / 引导）flex:none 不参与滚动；
    //   · 结果 = .we-qp__list.we-qp__list--cards（卡片网格 + overflow-y:auto 滚动）。
    // 卡片本身复用 .we-qp__card（与本地壁纸同皮肤：封面铺满 / 类型徽标 / 标题 / 下载按钮）。
    return React.createElement("div", { className: "we-qp__section we-qp__library we-qp__workshop" },
      React.createElement("div", { className: "we-qp__ws-head" },
        accountBar,
        React.createElement(WorkshopSearchBox, {
          value: sel.workshopQuery || "",
          placeholder: weT("搜索创意工坊壁纸…"),
          onCommit: onWorkshopSearchCommit,
        }),
        React.createElement("div", { className: "we-qp__ws-controls" },
          React.createElement("select", {
            className: "we-picker__btn we-workshop__select", value: sel.workshopSort || "trend",
            onChange: (e) => onWorkshopSortChange(e),
          },
          WORKSHOP_SORTS.map((s) => React.createElement("option", { key: s.value, value: s.value }, workshopSortLabel(s.value, zh)))),
          React.createElement("select", {
            className: "we-picker__btn we-workshop__select", value: sel.wsType || "",
            onChange: (e) => onWorkshopTypeChange(e.target.value),
          },
          React.createElement("option", { value: "" }, weT("全部类型")),
          WORKSHOP_TAG_GROUPS[0].tags.map((t) => React.createElement("option", { key: t.name, value: t.name.toLowerCase() }, workshopTagLabel(t.name, zh)))),
          React.createElement("button", {
            className: "we-picker__btn we-qp__ws-filter" + (filterCount ? " we-workshop__filter-btn--on" : ""), type: "button",
            onClick: () => onWorkshopToggleFilter(),
          }, filterCount ? weT("筛选（{n}）", { n: filterCount }) : weT("筛选")),
        ),
        sel.wsError ? React.createElement("div", { className: "we-workshop__notice" }, sel.wsError) : null,
        renderWorkshopDownloads({ sel, onTaskAction: onWorkshopTaskAction, onSubmitGuard: onWorkshopSubmitGuard, onClearFinished: onWorkshopClearFinished }, zh),
        React.createElement("div", { className: "we-picker__hint" },
          sel.wsTotal ? weT("共约 {n} 个结果", { n: sel.wsTotal }) : ""),
      ),
      React.createElement("div", { className: "we-qp__list we-qp__list--cards" },
        items.length
          ? items.map((it) => qpRenderWorkshopItemRow(it, sel, cardsView, downloadedSet))
          : React.createElement("span", { className: "we-picker__hint" }, sel.wsLoading ? weT("搜索中…") : weT("没有结果")),
        sel.wsHasMore
          ? React.createElement("button", { className: "we-picker__btn we-workshop__more", type: "button", onClick: () => onWorkshopLoadMore() }, weT("加载更多"))
          : null,
      ),
      // 左侧滑出的完整筛选抽屉（与设置页共用同一份渲染器与状态）。
      renderWorkshopFilterDrawer({
        sel,
        onToggleFilter: onWorkshopToggleFilter,
        onResetFilters: onWorkshopResetFilters,
        onTagToggle: onWorkshopTagToggle,
        onSortChange: (e) => onWorkshopSortChange(e),
        onDaysChange: onWorkshopDaysChange,
      }),
    );
  }

  function qpRenderFoot(foot) {    // ── ⑤ 底栏：自定义导入壁纸 + 设置入口 ──
    const sel = foot && foot.sel;
    const importInputRef = foot && foot.importInputRef;
    const uploading = Boolean(sel && sel.uploading);
    return React.createElement("div", { className: "we-qp__foot" },
      React.createElement("div", { className: "we-qp__foot-actions" },
        React.createElement("button", {
          className: "we-picker__btn we-qp__importbtn", type: "button",
          disabled: uploading,
          title: weT("导入本地图片或 MP4 视频作为自定义壁纸（支持多选批量导入）"),
          onClick: () => importInputRef && importInputRef.current && importInputRef.current.click(),
        }, uploading ? weT("导入中…") : weT("导入壁纸")),
        React.createElement("input", {
          ref: importInputRef,
          type: "file",
          multiple: true,
          accept: "image/jpeg,image/png,image/webp,video/mp4,.jpg,.jpeg,.png,.webp,.mp4",
          style: { display: "none" },
          onChange: (e) => {
            const files = e.target.files ? Array.from(e.target.files) : [];
            try { e.target.value = ""; } catch { /* ignore */ }
            if (files.length === 1) void uploadWallpaperFile(files[0]);
            else if (files.length > 1) void uploadWallpaperFile(files);
          },
        }),
        React.createElement("button", {
          className: "we-picker__btn we-qp__settings we-qp__settingsbtn", type: "button",
          "data-we-qp-entry": "1",
          onClick: () => openSettingsSection(foot.target),
          title: foot.title,
        }, foot.label),
      ),
      sel && sel.uploadError && React.createElement("div", { className: "we-picker__hint", role: "alert", style: { color: "#ef4444", marginTop: "4px" } }, sel.uploadError),
      sel && sel.uploadNote && React.createElement("div", { className: "we-picker__hint", role: "status", style: { marginTop: "4px" } }, sel.uploadNote),
    );
  }

  function qpRenderLibrarySection(sel, view, typeAllow, ratingAllow, listRef, rows, cardsView, vTopH, vBtmH, q, switchView, attachRef,
    nearFrom, nearTo) {
    return React.createElement("div", { className: "we-qp__section we-qp__library" },
      !sel.loaded
        ? React.createElement("span", { className: "we-picker__hint" }, weT("扫描 Wallpaper Engine…"))
        : sel.inventory.error
          ? React.createElement(React.Fragment, null,
              React.createElement("div", { className: "we-picker__error" },
                weT("未检测到 Wallpaper Engine：{error}", { error: weT(sel.inventory.error) })),
              React.createElement("button", {
                className: "we-picker__btn", type: "button",
                onClick: () => loadInventory(), disabled: sel.loading,
              }, weT(sel.loading ? "刷新中…" : "重试")),
            )
          : React.createElement(React.Fragment, null,
      qpRenderViewBar(sel, view, typeAllow, ratingAllow, switchView),
      qpRenderList(listRef, rows, view, cardsView, vTopH, vBtmH, q, ratingAllow, typeAllow, sel, attachRef, nearFrom, nearTo),
    ),
  );
  }

  /**
   * 根据面板可见性与字体页签状态增删字体探测租约；三个 ref 由 QuickPanel 注入。
   */
  function syncQpFontProbeLeaseFor(qpVisibleRef, qpFontTabActiveRef, qpFontLeaseRef) {
    const shouldRun = qpVisibleRef.current && qpFontTabActiveRef.current;
    if (shouldRun) {
      if (!qpFontLeaseRef.current && typeof acquireFontProbeLease === "function") {
        qpFontLeaseRef.current = acquireFontProbeLease();
      }
    } else if (qpFontLeaseRef.current) {
      try { qpFontLeaseRef.current(); } catch { /* ignore */ }
      qpFontLeaseRef.current = null;
    }
  }
  
  /**
   * 面板可见性 effect 主体：几何 + CSS 可见性判定、IO/属性/动画触发、
   * 120/320/640ms 尾部复量，以及卸下时的复位与监听清理。root 已由调用方取出。
   */
  function observeQpVisibility(root, qpVisibleRef, setQpOnScreen, syncQpFontProbeLease) {
    const onScreen = () => {
      try {
        const r = root.getBoundingClientRect();
        const vw = window.innerWidth || 0;
        const vh = window.innerHeight || 0;
        const w = Math.min(r.right, vw) - Math.max(r.left, 0);
        const h = Math.min(r.bottom, vh) - Math.max(r.top, 0);
        return w > 0 && h > 0;
      } catch { return false; }
    };
    const shown = () => {
      try {
        if (typeof root.checkVisibility === "function") return root.checkVisibility({ visibilityProperty: true });
        const cs = window.getComputedStyle(root);
        return cs.visibility !== "hidden" && cs.display !== "none" && root.getClientRects().length > 0;
      } catch { return false; }
    };
    const apply = () => {
      const visible = onScreen() && shown();
      weSetEcoDraw(visible);
      qpVisibleRef.current = visible;
      // 收起/打开只翻转这个布尔；同值 setState 由 React 自行跳过。
      setQpOnScreen(visible);
      syncQpFontProbeLease();
    };
    // 在途复量定时器：新触发先清掉上一轮（一次收起/打开会连续发 IO / 属性 / 动画多个触发，
    // 不去抖就是十几拍强制布局叠在一起），回调自己从表里摘掉。
    const timers = new Set();
    const schedule = () => {
      for (const t of timers) { try { window.clearTimeout(t); } catch { /* ignore */ } }
      timers.clear();
      apply();
      // 收起/打开是过渡动画：动画开始那一下 rect 还在屏内，播完又没有回调可依赖
      //（IO 贴边翻转缺回调、合成器 transform 不产生 DOM 变更），延时复量兜住尾巴。
      for (const ms of [120, 320, 640]) {
        const id = window.setTimeout(() => { timers.delete(id); apply(); }, ms);
        timers.add(id);
      }
    };
    const obs = typeof IntersectionObserver === "function" ? new IntersectionObserver(schedule, { threshold: [0] }) : null;
    if (obs) obs.observe(root);
    const mo = typeof MutationObserver === "function" ? new MutationObserver(schedule) : null;
    if (mo) {
      let node = root;
      for (let depth = 0; node && node !== document.body && depth < 16; depth += 1, node = node.parentElement) {
        mo.observe(node, { attributes: true, attributeFilter: ["style", "class", "hidden", "aria-hidden"] });
      }
    }
    // window 捕获会收到**整页**每个过渡/动画的结束事件（本组件在官方侧栏是 keepMounted、
    // 常驻挂载的）；不筛来源就成了"任何 UI 悬停都触发一次强制布局"。
    // 与面板有包含关系的 target 才算（祖先收起动画 target=祖先，contains(root) 成立）。
    const related = (target) => target === root
      || (typeof target?.contains === "function" && (root.contains(target) || target.contains(root)));
    const onAnim = (e) => { try { if (related(e && e.target)) schedule(); } catch { /* ignore */ } };
    try {
      window.addEventListener("transitionend", onAnim, true);
      window.addEventListener("animationend", onAnim, true);
    } catch { /* ignore */ }
    schedule();
    return () => {
      try { if (obs) obs.disconnect(); } catch { /* ignore */ }
      try { if (mo) mo.disconnect(); } catch { /* ignore */ }
      try {
        window.removeEventListener("transitionend", onAnim, true);
        window.removeEventListener("animationend", onAnim, true);
      } catch { /* ignore */ }
      for (const t of timers) { try { window.clearTimeout(t); } catch { /* ignore */ } }
      timers.clear();
      qpVisibleRef.current = false;
      syncQpFontProbeLease();
      weSetEcoDraw(false);
    };
  }
  
  
  function QuickPanel(props) {
    // 语言切换：面板自己订阅（它挂在两个宿主壳里，都不保证会因语言而重渲染）。
    useWeLocale();
    const sel = useStore();
    const dock = (props && props.dock) || "drawer";
    // 「壁纸属性」面板渲染器与开关读数/动作都是**模块级**的（见 client.js 顶部）——
    // 本文件当自由变量用。⚠️ 它绝不能是 `apply()` 里的闭包：`src/ui/sidebar-right.js` 是
    // **prelude**（在 `apply()` 之前求值），它注册的那个渲染回调引用不到 apply 的作用域，
    // 一旦那样写，真机上是 `ReferenceError: renderUserPropsPanel is not defined`
    // ⇒ React 卸载整棵树 ⇒ **整个页面空白**（实测复现，不是"这里不画"）。
    // 视图偏好（列表 / 卡片）与页签：useState 必须在早退分支之前（Rules of Hooks）。
    const [view, setView] = React.useState(readQpView);
    const [qpTab, setQpTab] = React.useState(readQpTab);
    // 外观页两块折叠块的展开态（默认收起，localStorage 记忆；两块各自独立）。
    // 同 view / qpTab 一条纪律：useState 在早退分支之前，写状态即写 localStorage（不 emit、
    // 不进 config.json）—— 面板重渲染由 React 状态驱动。
    // ── 各节折叠态的**默认值**（二次修订：侧边栏「后面三节默认隐藏」）────────
    //    顺序与设置页同序：主题 / 细节 / 玻璃 UI / 侧边栏圆角 / 全局 UI 配色 / 全局字体。
    //    侧边栏：**细节、玻璃 UI 默认展开**；**侧边栏圆角、全局 UI 配色、全局字体默认收起**。
    //    （主题没有门，恒展开。）
    const [fontOpen, setFontOpen] = React.useState(() => readQpOpen(QP_FONT_OPEN_KEY, false));
    const [glassDetailOpen, setGlassDetailOpen] = React.useState(() => readQpOpen(QP_GLASS_DETAIL_KEY, false));
    const [uiColorOpen, setUiColorOpen] = React.useState(() => readQpOpen(QP_UI_COLOR_OPEN_KEY, false));
    const [detailOpen, setDetailOpen] = React.useState(() => readQpOpen(QP_DETAIL_OPEN_KEY, false));
    const [glassUiOpen, setGlassUiOpen] = React.useState(() => readQpOpen(QP_GLASS_UI_OPEN_KEY, true));
    const [glassZonesOpen, setGlassZonesOpen] = React.useState(() => readQpOpen(QP_GLASS_ZONES_OPEN_KEY, true));
    const [activeGlassZone, setActiveGlassZone] = React.useState("");
    const [glassZonesExpandAll, setGlassZonesExpandAll] = React.useState(() => readQpOpen(QP_GLASS_ZONES_EXPAND_KEY, false));
    const [cornersOpen, setCornersOpen] = React.useState(() => readQpOpen(QP_CORNERS_OPEN_KEY, false));
    // 外观 4 分段子页签（主题配色 / 字体排版 / 玻璃圆角 / 新 Beta）+ 字体排版局部 UI 态
    const [qpAppearanceSubTab, setQpAppearanceSubTab] = React.useState(() => {
      try {
        const raw = localStorage.getItem("dsh-wallpaper-engine:qp-appearance-subtab");
        const saved = raw === "betaExt" ? "beta" : raw;
        if (saved === "theme" || saved === "glass" || saved === "typography" || saved === "beta") return saved;
      } catch { /* ignore */ }
      return "theme";
    });
    const switchQpAppearanceSubTab = (id) => {
      if (id !== "theme" && id !== "glass" && id !== "typography" && id !== "beta") return;
      setQpAppearanceSubTab(id);
      try { localStorage.setItem("dsh-wallpaper-engine:qp-appearance-subtab", id); } catch { /* ignore */ }
    };
    React.useEffect(() => {
      if (typeof window === "undefined" || typeof window.addEventListener !== "function") return undefined;
      const onQpNavigate = (ev) => {
        const detail = ev && ev.detail;
        if (!detail || typeof detail !== "object") return;
        if (typeof detail.tab === "string" && QP_TABS.some((t) => t.id === detail.tab)) {
          setQpTab(detail.tab);
          try { localStorage.setItem(QP_TAB_KEY, detail.tab); } catch { /* ignore */ }
        }
        if (typeof detail.appearanceSubTab === "string") {
          const sub = detail.appearanceSubTab;
          const mapped = sub === "betaExt" ? "beta" : sub;
          if (mapped === "theme" || mapped === "glass" || mapped === "typography" || mapped === "beta") {
            setQpAppearanceSubTab(mapped);
            try { localStorage.setItem("dsh-wallpaper-engine:qp-appearance-subtab", mapped); } catch { /* ignore */ }
          }
        }
      };
      window.addEventListener("we-qp-navigate", onQpNavigate);
      return () => window.removeEventListener("we-qp-navigate", onQpNavigate);
    }, []);
    const [qpTypoPolarity, setQpTypoPolarity] = React.useState(() => {
      try { return document.body && document.body.hasAttribute("data-ds-dark-theme") ? "dark" : "light"; } catch { return "dark"; }
    });
    const [qpCodeWrap, setQpCodeWrap] = React.useState(() => {
      try { return localStorage.getItem("dsh-wallpaper-engine:code-wrap") !== "0"; } catch { return true; }
    });
    const toggleQpCodeWrap = (on) => {
      const next = on === true;
      setQpCodeWrap(next);
      try { localStorage.setItem("dsh-wallpaper-engine:code-wrap", next ? "1" : "0"); } catch { /* ignore */ }
      try {
        if (document.body) {
          if (next) document.body.setAttribute("data-we-code-wrap", "on");
          else document.body.removeAttribute("data-we-code-wrap");
        }
      } catch { /* ignore */ }
    };
    // ── 壁纸页的二级档（把「外观与玻璃」那套分段 bar 推广到壁纸页）──────────
    // 三档 = 三件不同性质的事，以前是两枚"点开把内容区整块替换掉"的按钮：
    //   library  壁纸库（浏览 / 搜索 / 筛选 / 视图切换 / 快切）
    //   workshop 创意工坊（**Steam 与创意工坊设置**在顶部：下载工具 / 登录 / 凭据；下面是搜索与结果）
    //   props    当前壁纸属性（作者提供的可调属性；面板本体与设置页共用同一个开关与渲染器）
    // 记忆口径与 qp-tab / qp-view 一致：只记 UI 状态、进 localStorage、不进 config.json。
    const [qpWallpaperSub, setQpWallpaperSub] = React.useState(readQpWallpaperSub);
    const toggleFontSection = () => {
      setFontOpen((prev) => { const next = !prev; writeQpOpen(QP_FONT_OPEN_KEY, next); return next; });
    };
    const toggleUiColorSection = () => {
      setUiColorOpen((prev) => { const next = !prev; writeQpOpen(QP_UI_COLOR_OPEN_KEY, next); return next; });
    };
    const toggleDetailSection = () => {
      setDetailOpen((prev) => { const next = !prev; writeQpOpen(QP_DETAIL_OPEN_KEY, next); return next; });
    };
    const toggleGlassUiSection = () => {
      setGlassUiOpen((prev) => { const next = !prev; writeQpOpen(QP_GLASS_UI_OPEN_KEY, next); return next; });
    };
    const toggleGlassZonesSection = () => {
      setGlassZonesOpen((prev) => { const next = !prev; writeQpOpen(QP_GLASS_ZONES_OPEN_KEY, next); return next; });
    };
    const toggleGlassZonesExpandAll = () => {
      setGlassZonesExpandAll((prev) => { const next = !prev; writeQpOpen(QP_GLASS_ZONES_EXPAND_KEY, next); return next; });
    };
    const toggleCornersSection = () => {
      setCornersOpen((prev) => { const next = !prev; writeQpOpen(QP_CORNERS_OPEN_KEY, next); return next; });
    };
    const toggleGlassDetail = (open) => {
      const next = open === true;
      setGlassDetailOpen(next);
      writeQpOpen(QP_GLASS_DETAIL_KEY, next);
    };
    // ── 吉祥物 3D 环的「面板宽度」（「左右拉宽、顶格」）──────────────────────
    // 与设置页那侧同形（见 client.js 的 paneW effect）：环要随可用宽度等比放大才填得满，
    // 而渲染器是纯函数、拿不到宽度 ⇒ 在本档量一次、经 ctx 传下去。
    // 量的是 `.we-picker__mascot-carousel`（width:100% 的 flex 行）—— 它的宽度不随窗口
    // 的 max-width 变，所以拿它当"可用宽度"不会自我指涉。侧栏通常 s≈1（设计档就是按它标定的），
    // 但面板可被用户拉宽 ⇒ 仍然值得量。
    const qpPaneRef = React.useRef(null);
    const [paneW, setPaneW] = React.useState(0);
    React.useEffect(() => {
      const root = qpPaneRef.current;
      if (!root) return undefined;
      const measure = () => {
        const el = root.querySelector(".we-picker__mascot-carousel");
        const w = el && el.clientWidth ? el.clientWidth : 0;
        setPaneW((prev) => (Math.abs(prev - w) < 2 ? prev : w));
      };
      measure();
      const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
      if (ro) ro.observe(root);
      window.addEventListener("resize", measure);
      return () => {
        if (ro) ro.disconnect();
        window.removeEventListener("resize", measure);
      };
    }, [qpTab]);
    // ── 面板可见时的节能绘制档 ────────────────────────────────────────
    // 视频壁纸的画布绘制仍按 30fps 全速吃 GPU（4K60 源 3D 已 85%+），面板自己的
    // 玻璃模糊 + 缩略图解码再叠上来，rAF 从 44 掉到 32。
    // 这里把画布绘制闸降到 15fps（media-frame 的 weSetEcoDraw —— 同一 bundle 扁平作用域
    // 直呼，与播放控制处理器同一调用风格），面板收起/卸载立即恢复。
    //
    // 三条**不能只看 intersectionRatio**、也不能把 IO 当唯一判据的理由：
    //   ① 抽屉档（RopeDock）没有 `.we-qp--official` 的 height:100%，面板根的高度 =
    //      内容高度；而列表用「撑满全集高度的 spacer」虚拟化（见本文件 QP_VP_* 与列表
    //      spacer 那段）⇒ 面板根比视口高几十倍，ratio 永远远小于 0.5。
    //   ② 官方档 tab body 是 keepMounted（src/ui/sidebar-right.js），宿主可用
    //      visibility:hidden 藏它 —— IO 不算 visibility，几何不变仍报 intersecting。
    //   ③ 本壳实测：面板收起（贴右缘 → 完全移出）后 IO 回调会缺最后一次（isIntersecting
    //      停在 true）；而收起是**动画**，MutationObserver 只在动画开始那次属性变更触发
    //      —— 那一刻面板还大半在屏，播完合成器不再产生 DOM 变更。两条叠加 ⇒ 只看回调会
    //      卡死在 15fps（收起态壁纸仍是 15fps）。
    // 所以判定一律**量几何真相**：root 的 rect ∩ 视口面积 > 0，且 CSS 可见（checkVisibility）；
    // IO / 属性 MutationObserver / transitionend·animationend 只当"什么时候重新量一次"的
    // 触发器（不参与判定本身），每次触发后延时复量几拍，把动画尾巴兜住（去抖：新触发先清掉
    // 上一轮在途的复量，一次收起/打开只保留最后一轮）。
    //
    // ⚠️ 两个前提，换收起形态时要回来改这里：
    //   ① rect 不看**祖先裁剪**（overflow:hidden / clip-path）。本壳两种收起是「平移出视口」
    //      与「visibility:hidden」，都量得出；若改成「宽度收 0 + 裁切」式收起，需要把
    //      IntersectionObserver 的 isIntersecting 也纳入判定（当前它只作触发器）。
    //   ② 复量按 [120,320,640] 三拍覆盖动画尾巴（本壳收起实测 ~200ms 级）；若将来动画 >640ms
    //      且不产生 transitionend/animationend（如 WAAPI element.animate），要延长最后一拍。
    const ecoRootRef = React.useRef(null);
    const qpFontTabActive = qpTab === "appearance" && (qpAppearanceSubTab === "typography" || (fontOpen && sel.fontCustom));
    const qpVisibleRef = React.useRef(false);
    // 面板是否真的在屏上（可见性 effect 量完几何后回写）。工坊轮询要用它做「收起即停」，
    // 不能只看页签/二级档 —— keepMounted 的侧栏收起后组件仍然挂载。
    const [qpOnScreen, setQpOnScreen] = React.useState(false);
    const qpFontTabActiveRef = React.useRef(false);
    qpFontTabActiveRef.current = qpFontTabActive;
    const qpFontLeaseRef = React.useRef(null);
        function syncQpFontProbeLease() {
      syncQpFontProbeLeaseFor(qpVisibleRef, qpFontTabActiveRef, qpFontLeaseRef);
    }
    React.useEffect(() => {
      const root = ecoRootRef.current;
      if (!root) return undefined;
      return observeQpVisibility(root, qpVisibleRef, setQpOnScreen, syncQpFontProbeLease);
    }, []);
    // 创意工坊任务轮询只在「面板真的在屏上 + 停在工坊档」时运行。侧栏是 keepMounted，
    // 收起后组件仍挂载：不按可见性停表的话，用户点过一次工坊之后，此后永久每 0.7–2s
    // 一次 `/downloads` + 一次全量 `emit()`（整棵面板重渲染 + `applyEffects`）。
    // owner = "quick"：设置页那一档也在用同一条轮询，谁的视图收起只停谁那一路。
    // 变成 active 时必须走 onEnterWorkshopView 完整水合（工具/凭据状态 + 首屏搜索 + 轮询）：
    // 子档持久化在 localStorage，侧栏重新打开（或从别的页签切回壁纸页）不会经过
    // switchQpWallpaperSub 的点击路径 —— 只 wsEnsurePolling 会永远停在「正在检查下载工具…」。
    const qpWorkshopPollingRef = React.useRef(false);
    // 点击「创意工坊」档时 switchQpWallpaperSub 已同步调过 onEnterWorkshopView，记一笔让紧随的
    // 档位 effect 不重复进入一次（否则工具/凭据刷新与首屏搜索会各发两遍）。
    const qpWorkshopClickEnterRef = React.useRef(false);
    React.useEffect(() => {
      const active = qpOnScreen && qpTab === "wallpaper" && qpWallpaperSub === "workshop";
      if (active) {
        if (!qpWorkshopPollingRef.current) {
          qpWorkshopPollingRef.current = true;
          if (qpWorkshopClickEnterRef.current) {
            qpWorkshopClickEnterRef.current = false;
            if (typeof wsEnsurePolling === "function") wsEnsurePolling("quick");
          } else if (typeof onEnterWorkshopView === "function") {
            onEnterWorkshopView("quick");
            // 侧栏档进入不该把「设置页壁纸库」也钉到创意工坊子视图（与 switchQpWallpaperSub 同口径）。
            setTransient("modalView", "normal");
            emit();
          } else if (typeof wsEnsurePolling === "function") {
            wsEnsurePolling("quick");
          }
        }
      } else if (qpWorkshopPollingRef.current) {
        qpWorkshopPollingRef.current = false;
        if (typeof onLeaveWorkshopView === "function") onLeaveWorkshopView("quick");
        else if (typeof wsStopPolling === "function") wsStopPolling("quick");
      }
      return () => {
        if (!qpWorkshopPollingRef.current) return;
        qpWorkshopPollingRef.current = false;
        if (typeof onLeaveWorkshopView === "function") onLeaveWorkshopView("quick");
        else if (typeof wsStopPolling === "function") wsStopPolling("quick");
      };
    }, [qpOnScreen, qpTab, qpWallpaperSub]);
    // ── 本机字体清单（本档的触发点；三次修订后字体节两档都画 ⇒ 设置页那侧
    //    也有一条同形 effect，见 src/client.js 的 pickerFontOpen 那段）──
    // 停在外观页 + 字体节**展开** + 「字体自定义」开着 ⇒ 才去要一次（宿主那次扫描
    // macOS 实测 ~10s，收起态下拉根本不可见，不付）。TTL 内是空操作。
    React.useEffect(() => {
      if (qpFontTabActive) {
        ensureSystemFonts(false);
      }
      syncQpFontProbeLease();
    }, [qpFontTabActive]);
    const switchView = (v) => {
      if (v === view) return;
      setView(v);
      try { localStorage.setItem(QP_VIEW_KEY, v); } catch { /* ignore */ }
    };
    // 壁纸页二级档的切换：档就是导航，不再有"两枚按钮争一个内容区"。
    // 与属性面板开关的同步走下面那条 effect（渲染期不写状态）；这里只做三件事：
    // 收起删除问句、进工坊档拉第一页、落 localStorage。
    const switchQpWallpaperSub = (id) => {
      if (!QP_WALLPAPER_SUBS.some((s) => s.id === id) || id === qpWallpaperSub) return;
      // 换档 ⇒ 收起删除问句：内容区整块换掉，留着它只会指向上一次那张。
      clearDeleteTarget();
      // 离开工坊档：停掉任务轮询与扫码轮询（与设置页的 onShowNormalView 同一条收口）。
      if (qpWallpaperSub === "workshop" && id !== "workshop") onLeaveWorkshopView("quick");
      if (id === "workshop") {
        // 首次进工坊拉第一页（工具 / 凭据状态也一并刷新，由 onEnterWorkshopView 负责）。
        // 这里已同步水合，紧随的档位 effect 不要重复进入（见 qpWorkshopClickEnterRef）。
        qpWorkshopClickEnterRef.current = true;
        onEnterWorkshopView("quick");
        // 侧栏下钻不该把「设置页壁纸库」也钉到创意工坊子视图 —— 复位回普通列表。
        setTransient("modalView", "normal");
      }
      setQpWallpaperSub(id);
      try { localStorage.setItem(QP_WALLPAPER_SUB_KEY, id); } catch { /* ignore */ }
      emit(); // 写 store（modalView/…）后必须通知；React state 也一并触发重渲染
    };
    const switchQpTab = (id) => {
      if (!QP_TABS.some((t) => t.id === id) || id === qpTab) return;
      // 切页签 ⇒ 收起上一处的删除问句（与 picker 的「不变量 3」同口径）。
      clearDeleteTarget();
      // 壁纸页的二级档跟着页签走：切到别的页签时**只是不画**，切回来还是原来那一档。
      setQpTab(id);
      try { localStorage.setItem(QP_TAB_KEY, id); } catch { /* ignore */ }
    };
    // 虚拟滚动的测量锚点：挂在下面列表容器上（qpVirtWindow 的 effect 只在浏览器跑，
    // 渲染期只借 useRef 的壳）。hook 顺序必须稳定 —— 排在 view / qpTab 两个 useState 之后。
    const listRef = React.useRef(null);
    // 回调 ref：el 迟到（列表在 !sel.loaded 分支之后才挂）时也要重测窗口 ——
    // 只靠 count 变化的话，首帧 el 为 null 的这次机会丢掉后就再无第二次。
    const [listNode, setListNode] = React.useState(null);
    // 稳定引用用 ref 懒初始化（守卫里的 React stub 只有 useState/useRef/useEffect，不提供 useCallback）。
    const attachRefHolder = React.useRef(null);
    if (!attachRefHolder.current) {
      attachRefHolder.current = (node) => { listRef.current = node; setListNode(node); };
    }
    const attachListRef = attachRefHolder.current;
    const importInputRef = React.useRef(null);

    const list = sel.inventory.wallpapers;
    const current = list.find((w) => w.id === sel.id) || null;
    const playbackLive = playbackIsVideoLike(sel) ? sel.videoPlaying : sel.playing;
    // ── 壁纸属性（现在是**二级档**里的第三档）──────────────────────────────
    // 开关与设置页共用**同一份**（client.js 的 `propsPanelOpen`，经 `userPropsPanelOpen()`
    // 读；侧栏不另存一份，否则两个壳会分叉）。面板渲染器也是设置页那一份 ——
    // 这里只决定"什么时候画它"（属性档画，其余两档让位给库 / 工坊）。
    // 本档有没有属性可调：与设置页入口同一条判据（仅场景/网页 + 有 propsUrl）。
    const propsAvailable = Boolean(current && (current.type === "scene" || current.type === "web") && sel.propsUrl);
    // 二级档 ↔ 属性面板开关同步：**档就是开关** —— 停在「壁纸属性」档 ⇒ 面板开着；
    // 离开 ⇒ 收起。放 effect 里（不在渲染期写状态）才盖得住"上次退出时停在属性档"的恢复路径。
    // `propsAvailable` 为假时不打这个开关（没可调的就不必去要一次定义）。
    React.useEffect(() => {
      if (qpTab !== "wallpaper") return;
      if (qpWallpaperSub === "props") {
        if (propsAvailable && !userPropsPanelOpen()) openUserPropsPanel();
        // 当前壁纸**没有可调属性**（图片 / 视频，或自动轮播切走了）⇒ 面板开关也要一起收：
        // 否则侧栏说「这张壁纸没有可调属性」、设置页那边开关还是开着的，两个壳读到两个事实。
        else if (!propsAvailable && userPropsPanelOpen()) closeUserPropsPanel();
      } else if (userPropsPanelOpen()) {
        closeUserPropsPanel();
      }
    }, [qpTab, qpWallpaperSub, propsAvailable]);
    // 快切列表：与库视图同一过滤口径（分级 / 类型 / 隐藏），再叠面板自己的搜索词。
    // 类型档（全部 / 场景 / 网页 / 视频 / 图片）**与设置页是同一个键** `typeFilter`
    //（类型变动两处同步、不做单独的档）。持久化 ⇒ 同时管设置页列表与轮播候选；
    // 两处同值，设置页切档这边立刻跟着变，反之亦然。
    const q = String(sel.qpSearch || "").trim().toLowerCase();
    // 类型勾选集合：旧档 / 坏值一律按「勾满四档」读（v8 起值是数组；只喂列表过滤与勾选框
    // 受控态，不影响播放闸门 —— 类型档只筛显示）。
    const typeFilter = Array.isArray(sel.typeFilter)
      ? sel.typeFilter.filter((t) => qpTypes().some((r) => r.id === t))
      : (sel.typeFilter === "all" ? qpTypes().map((r) => r.id)
        : [sel.typeFilter].filter((t) => qpTypes().some((r) => r.id === t)));
    const typeAllow = typeFilter.length ? typeFilter : qpTypes().map((r) => r.id);
    // 分级档与 typeFilter 同一套钳制（旧档/坏值回落「全部」）；闸门在 playableInventory
    // 里已经生效，这里钳出来的值只喂空态文案与下拉的受控 value。
    // 分级勾选集合：旧档 / 坏值一律按「勾满四档」读（闸门在 playableInventory 里已经
    // 生效，这里钳出来的值只喂勾选框的受控态与空态文案）；v7 起值是数组。
    const ratingAllow = Array.isArray(sel.contentRatingFilter)
      ? sel.contentRatingFilter.filter((t) => qpRatings().some((r) => r.id === t))
      : qpRatings().map((r) => r.id);
    // 方向筛选：与设置页同一个键 `orientationFilter`（单档枚举）。只筛可见列表 ——
    // 不改变轮播成员 / 「下一张」候选，也不拦正在应用的壁纸。
    const orientationFilter = sel.orientationFilter || "all";
    const playable = playableInventory();
    const filtered = playable.filter((w) => {
      if (typeAllow.indexOf(w.type) === -1) return false;
      if (!matchesOrientationFilter(w, orientationFilter)) return false;
      if (q && String(w.title || "").toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    // 虚拟滚动：列表一行一张、卡片一行 cols 张（列数由测量 effect 实测回填）。搜索 /
    // 筛选把列表收窄后旧窗口可能越界 —— 渲染期先钳一道（测量 effect 随 count 变化跟上）；
    // 换视图瞬间旧窗口是另一档的几何（cards 标记对不上）⇒ 按未测量处理：先画首窗
    // QP_VP_FIRST 条 + 下占位（量完下一帧按实测列数收窄）。未测量也不能全量渲染 ——
    // 1000 张库首帧全挂进 DOM 就是本 issue 的起点；占位让滚动条先出现、尾部一直可达。
    const cardsView = view === "cards";
    const vGap = cardsView ? QP_CARD_GAP : QP_ROW_GAP;
    const vItemH = cardsView ? QP_CARD_H : QP_ROW_H;
    const vwin = qpVirtWindow(listRef, filtered.length, vItemH, vGap, cardsView, undefined, listNode);
    const vMeasured = vwin.cards === cardsView && vwin.cols > 0;
    const vStart = vMeasured ? Math.min(vwin.start, filtered.length) : 0;
    const vEnd = vMeasured
      ? Math.max(vStart, Math.min(vwin.end, filtered.length))
      : Math.min(QP_VP_FIRST, filtered.length);
    const rows = filtered.slice(vStart, vEnd);
    const rowsAfter = filtered.length - vStart - rows.length;
    // 占位行高按**网格行**折算：行数 × 行距 − 一个 gap（spacer 自己与相邻行之间还各隔
    // 一个 gap）。上占位向下取整、下占位向上取整（末行不满也占一行）—— 测量回来的窗口
    // 本就按 cols 对齐，这里只是防御。未测量时没有实测列数：列表档 1 列；卡片档按
    // minmax 下限 QP_CARD_MIN 反推（量不到宽度就按 1 列 —— 占位偏高、滚动条偏长，但不会
    // 把尾部藏起来），量完下一帧立刻换成实测列数。
    const vCols = vMeasured
      ? vwin.cols
      : cardsView
        ? Math.max(1, Math.floor(((listRef.current ? listRef.current.clientWidth : 0) + vGap) / (QP_CARD_MIN + vGap)))
        : 1;
    const vTopH = vMeasured && vStart > 0
      ? Math.floor(vStart / vCols) * (vItemH + vGap) - vGap : 0;
    const vBtmH = rowsAfter > 0
      ? Math.ceil(rowsAfter / vCols) * (vItemH + vGap) - vGap : 0;
    // 视口内核区间（不含 overscan）折成 rows 切片里的下标 [vNearFrom, vNearTo)：只有内核内的
    // 行/卡挂图片 src，缓冲行只画同布局骨架。未测量首窗 ≤ QP_VP_FIRST 条，整窗按内核内处理。
    const vCoreStart = vMeasured ? Math.min(vwin.coreStart, filtered.length) : 0;
    const vCoreEnd = vMeasured
      ? Math.max(vCoreStart, Math.min(vwin.coreEnd, filtered.length))
      : vEnd;
    const vNearFrom = Math.max(vCoreStart - vStart, 0);
    const vNearTo = Math.min(Math.max(vCoreEnd - vStart, 0), rows.length);
    const groups = sel.rotationGroups;

    // 页签内容区（此区独立滚动；官方档下宿主 tab 身体是固定高 + overflow:hidden，
    // 滚动必须自管）。壁纸页另挂 --library：列表自己滚，viewbar / 声音组常驻。
    const tabBodyClass = "we-qp__tabbody" + (qpTab === "wallpaper" ? " we-qp__tabbody--library" : "");
    // 底栏入口随页签：壁纸页=打开设置（落在它自己记住的那页）；外观 / 播放页=深链到
    // 设置页同名页签 —— 玻璃详细调节仍只在侧栏（本页，折叠块），设置页那边留玻璃预设、
    // 全量配置与**字体节**（三次修订后字体节两档都画）；播放页的出图来源 /
    // 实时帧仍住设置页。
    const foot = Object.assign({ sel, importInputRef }, qpTab === "appearance"
      ? {
        label: weT("更多外观设置 ›"),
        target: "appearance",
        title: weT("在设置页打开「外观」页签 —— 玻璃预设与全部外观配置在那里"),
      }
      : qpTab === "playback"
        ? {
          label: weT("更多播放设置 ›"),
          target: "playback",
          title: weT("在设置页打开「播放」页签 —— 出图来源 / 实时帧 / 帧率上限在那里"),
        }
        : {
          label: weT("壁纸引擎设置 ›"),
          target: "",
          title: weT("打开设置对话框的「壁纸引擎」分区（外观 / 播放 / 系统与全部配置）"),
        });

    return React.createElement("div", {
      className: "we-qp we-qp--" + dock + (qpTab === "appearance" ? " we-qp--appearance" : ""),
      "data-we-qp-view": qpTab,
      ref: ecoRootRef,
    },
      qpRenderCurrent(sel, current, playbackLive),
      qpRenderTabs(qpTab, switchQpTab),
      renderDeleteRow(sel),
      React.createElement("div", { className: tabBodyClass, ref: qpPaneRef },
        qpTab === "appearance"
          ? qpRenderAppearancePane(sel, {
            fontOpen, onToggleFontSection: toggleFontSection,
            uiColorOpen, onToggleUiColorSection: toggleUiColorSection,
            glassDetailOpen, onToggleGlassDetail: toggleGlassDetail,
            detailOpen, onToggleDetailSection: toggleDetailSection,
            glassUiOpen, onToggleGlassUiSection: toggleGlassUiSection,
            glassZonesOpen, onToggleGlassZonesSection: toggleGlassZonesSection,
            activeGlassZone, onSelectGlassZone: setActiveGlassZone,
            glassZonesExpandAll, onToggleGlassZonesExpandAll: toggleGlassZonesExpandAll,
            cornersOpen, onToggleCornersSection: toggleCornersSection,
            appearanceSubTab: qpAppearanceSubTab, onAppearanceSubTab: switchQpAppearanceSubTab,
            typoPolarity: qpTypoPolarity, onTypoPolarity: setQpTypoPolarity,
            codeWrap: qpCodeWrap, onCodeWrap: toggleQpCodeWrap,
            paneWidth: paneW,
          })
          : qpTab === "playback"
            ? qpRenderPlaybackPane(sel, groups, playable, switchQpTab)
            : qpRenderWallpaperPane(sel, {
              sub: qpWallpaperSub, onSub: switchQpWallpaperSub,
              propsAvailable,
              view, typeAllow, ratingAllow, listRef, rows, cardsView, vTopH, vBtmH, q, switchView, attachListRef,
              nearFrom: vNearFrom, nearTo: vNearTo,
            }),
      ),
      qpRenderFoot(foot),
    );
  }

  // `qpTypes` / `QP_TAB_KEY` / `qpTypeLabel` 是文件内自用（的底座落后于本地线
  // 的导出面清理，顺手把它们留在了导出里）⇒ 按本仓口径收回，声明本体不动。
  export {
    QP_TABS,
    QP_CTX_SETTINGS_ONLY,
    sidebarRenderCtx,
    QuickPanel,
  };
