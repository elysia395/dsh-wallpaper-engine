/** 客户端主页面吉祥物组件（RopeDock，从 `src/client.js` 按族搬出，函数体逐字未改）。
 *
 * 契约：
 *   1) 本文件不 import —— 构建期由 scripts/build-client.mjs 内联在正文之前，与正文同处一个扁平作用域；
 *      函数体引用的 ROPE_FORMS / ropeArtOf / readRopePos / ropeClamp / Sidebar 桥（ropeDrawerControl 等）
 *      / QuickPanel / UpdateNotice / weT / useWeLocale 等自由名由正文与其它内联模块提供。
 *   2) 搬移只改了"声明住哪"：本文件里每段文本与拆前 src/client.js 逐字节相同。
 *   3) 顶层只有组件声明，无模块级可变量；抽屉桥的注册与撤销仍在组件内 effect 里成对完成。
 */
function RopeDock() {
  useWeLocale(); // 语言切换 → 吉祥物/抽屉里的文案跟着换（见 src/i18n/i18n.js）
  const sel = useStore();
  // 组件行（mascot-avatar 子包）被关掉 ⇒ 整只吉祥物与抽屉都不挂：立绘与自定义图都走该子包的
  // /mascot 路由，行关掉后路由整族消失，留着只会得到一张破图 + 一个无内容的点击热区。
  const componentOn = weComponentVisible(sel.inventory && sel.inventory.components, 'mascot-avatar');
  const hidden = !sel.ropeShown || !componentOn;
  // 立绘：自定义优先（用户导入的那张），否则当前形态的内置图（同一条解析见 ropeArtOf）。
  const art = ropeArtOf(sel);
  const scale = clampNum(sel.ropeScale, ROPE_SCALE_MIN, ROPE_SCALE_MAX, 1);
  // The artwork's base box scaled by the user's size setting (rounded to px);
  // written inline so the .we-rope CSS box follows it and ropeSize() reads it.
  const box = { w: Math.round(art.w * scale), h: Math.round(art.h * scale) };
  const [open, setOpen] = React.useState(false);
  const [pos, setPos] = React.useState(() => readRopePos(box));
  const ropeRef = React.useRef(null);
  const panelRef = React.useRef(null);
  const dragRef = React.useRef(null);

  const ropeSize = () => {
    const el = ropeRef.current;
    if (el && el.offsetWidth > 0) return { w: el.offsetWidth, h: el.offsetHeight };
    return box;
  };
  const clampX = (x) => {
    const w = (typeof window !== "undefined" && window.innerWidth) || 1280;
    return ropeClamp(x, ROPE_VIEW_MARGIN, Math.max(ROPE_VIEW_MARGIN, w - ropeSize().w - ROPE_VIEW_MARGIN));
  };
  const clampY = (y) => {
    const h = (typeof window !== "undefined" && window.innerHeight) || 800;
    return ropeClamp(y, ROPE_EDGE_INSET, Math.max(ROPE_EDGE_INSET, h - ropeSize().h - ROPE_VIEW_MARGIN));
  };
  // Live drag preview on the panel: p ∈ [0,1], 1 = fully open. The panel is a
  // right-edge drawer — it slides in from the RIGHT (translateX) as it opens.
  // Written as inline styles (compositor-only props) straight to the DOM —
  // bypassing React state keeps QuickPanel out of the per-pointermove render path.
  const applyPreview = (p) => {
    const el = panelRef.current;
    if (!el) return;
    const q = ropeClamp(p, 0, 1);
    // Follow the pull with a gentle, regulated glide (a set "speed") rather
    // than a 1:1 snap: the drawer eases after the hand (weighty, not twitchy).
    // On commit the inline transition is cleared so the slow open/close run
    // takes over from wherever the hand left the panel.
    el.style.transition = "transform 440ms cubic-bezier(0.25, 0.8, 0.25, 1), opacity 320ms ease";
    el.style.visibility = "visible";
    el.style.opacity = String(q);
    el.style.transform = "translateX(" + ((1 - q) * 102).toFixed(2) + "%)";
  };
  const clearPreview = () => {
    const el = panelRef.current;
    if (!el) return;
    el.style.transition = "";
    el.style.visibility = "";
    el.style.opacity = "";
    el.style.transform = "";
  };

  const onRopePointerDown = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const el = ropeRef.current;
    if (!el || dragRef.current) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    dragRef.current = {
      id: e.pointerId,
      startX: e.clientX, startY: e.clientY,
      baseX: pos.x, baseY: pos.y,
      lastX: pos.x, lastY: pos.y,
      moved: false,
    };
    el.classList.add("we-rope--dragging");   // kill the settle transition while following the finger
    el.classList.remove("we-rope--settle");
    e.preventDefault();
  };
  const onRopePointerMove = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && dx * dx + dy * dy < 9) return; // dead zone: treat jitter as a click
    if (!d.moved) { d.moved = true; }
    d.lastX = clampX(d.baseX + dx);
    d.lastY = clampY(d.baseY + dy);
    const el = ropeRef.current;
    if (el) { el.style.left = d.lastX + "px"; el.style.top = d.lastY + "px"; }
    // Follow-hand preview: pull down opens (when closed), push up closes (when open).
    // 官方态没有抽屉可预览（面板在右侧栏里）—— 只跟手移动吉祥物，不出抽屉影子。
    if (sidebarRightMode() === "official") { clearPreview(); return; }
    if (!open && dy > ROPE_PREVIEW_START) {
      applyPreview((dy - ROPE_PREVIEW_START) / (ROPE_OPEN_THRESHOLD - ROPE_PREVIEW_START));
    } else if (open && dy < -ROPE_PREVIEW_START) {
      applyPreview(1 - (-dy - ROPE_PREVIEW_START) / (ROPE_OPEN_THRESHOLD - ROPE_PREVIEW_START));
    } else {
      clearPreview();
    }
  };
  // 吉祥物触发的统一入口（click / 手势 / 快捷键共用一组模块级开关，见
  // src/ui/sidebar-right.js 的 wallSidebarToggle/Open/Close）：官方态 → 控制器切换
  // 右侧栏（展开且正显示「壁纸」⇒ 收起；否则展开并聚焦本 tab）；抽屉态 → 开关抽屉。
  const finishDrag = (clientX, clientY, canceled) => {
    const d = dragRef.current;
    const el = ropeRef.current;
    dragRef.current = null;
    if (!el) return;
    if (d) { try { el.releasePointerCapture(d.id); } catch { /* 捕获可能已归还。 */ } }
    el.classList.remove("we-rope--dragging");
    el.classList.add("we-rope--settle");
    if (d) {
      const dy = clientY - d.startY;
      // 点击 = 开/关切换；下拉 ≥ 阈值 = 开；上推 ≥ 阈值 = 关（官方态与抽屉态统一）。
      if (!canceled && !d.moved) wallSidebarToggle();
      if (!canceled && d.moved && dy >= ROPE_OPEN_THRESHOLD) wallSidebarOpen();
      else if (!canceled && d.moved && dy <= -ROPE_OPEN_THRESHOLD) wallSidebarClose();
    }
    clearPreview(); // committed class transitions continue smoothly from the inline value
    // Snap to the TOP edge; Y resets to the top inset while X stays wherever
    // the user dragged it (clamped so the rope is never lost off-screen). The
    // rope is a pull-cord that hangs from the top, so it always returns there.
    const x = d ? d.lastX : pos.x;
    const next = { x: clampX(x), y: ROPE_EDGE_INSET };
    // Write the snapped coords imperatively TOO: if they happen to equal the
    // previous React-managed values, React would skip the style diff and the
    // rope would stay wherever the finger left it instead of settling.
    if (el) { el.style.left = next.x + "px"; el.style.top = next.y + "px"; }
    setPos(next);
    try { localStorage.setItem(ROPE_POS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };
  const onRopeKeyDown = (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); wallSidebarToggle(); }
  };

  // ESC anywhere closes the panel — unless the picker modal is open. The
  // modal's handler sits on WINDOW capture and calls stopPropagation, which
  // halts the event BEFORE it reaches this DOCUMENT-level capture listener,
  // so ESC closes the modal first and the panel survives. When no modal is
  // open the event arrives here and closes the panel.
  React.useEffect(() => {
    if (typeof document === "undefined" || !document.addEventListener) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape" || selection.pickerOpen) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);

  // Keep the rope inside the viewport when the window shrinks/grows.
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.addEventListener) return undefined;
    const onResize = () => setPos((p) => ({ x: clampX(p.x), y: clampY(p.y) }));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // When the mascot FORM or SIZE actually changes (bigger box), re-clamp the
  // position so a larger form (e.g. whale) never ends up half off-screen. The
  // ref skips the FIRST run (the box is pristine on mount), so the default
  // path adds no extra setPos/render/paint in the kiosk window — keeping the
  // markup identical to the build that shipped the lazy-mounted panel.
  const lastBoxRef = React.useRef(null);
  React.useEffect(() => {
    const last = lastBoxRef.current;
    lastBoxRef.current = box;
    if (last && (last.w !== box.w || last.h !== box.h)) {
      setPos((p) => ({ x: clampX(p.x), y: clampY(p.y) }));
    }
    // 依赖数组刻意收窄成 box.w / box.h：只有形态尺寸真的变了才需要重新钳位
    // （上面那段"首次运行不做事"的纪律靠它成立）。clampX / clampY / setPos 是稳定引用，
    // 补进依赖数组只会让这个 effect 每次渲染都白跑一遍 setPos。
  }, [box.w, box.h]);

  // 仅当组件行整体被停用时彻底关停抽屉；用户关闭旧拉绳（ropeShown=false）而新版 Pet 开启时，
  // 仍保留抽屉状态管理以支持非官方侧栏回退模式下通过新 Pet 点击打开壁纸库。
  React.useEffect(() => {
    if (!componentOn) setOpen(false);
  }, [componentOn]);

  // 模块桥（src/ui/sidebar-right.js 的 ropeDrawerControl）：抽屉的三个动作注册给
  // 快捷键与点击开关（新版 Pet / 拉绳共用）。组件行卸载或被关时撤销注册。
  React.useEffect(() => {
    if (!componentOn) { ropeDrawerControl = null; return undefined; }
    ropeDrawerControl = {
      toggle: () => setOpen((o) => !o),
      open: () => setOpen(true),
      close: () => setOpen(false),
    };
    return () => { ropeDrawerControl = null; };
  }, [componentOn]);

  // 旧拉绳隐藏时：不渲染 `.we-rope` 拉绳图标；但当 `!componentOn` 时整只退场（只留 UpdateNotice）；
  // 当 `componentOn && !sel.ropeShown` 且 `open` 或非官方回退需要抽屉时，仍渲染空壳抽屉 `.we-repo-panel`。
  if (!componentOn) {
    return React.createElement(React.Fragment, null,
      React.createElement(UpdateNotice, null),
    );
  }

  // Rope style: only emit an explicit box size when it differs from the
  // stylesheet's default (52×57 at 1× — the box the retired chibi maid used). At the default the rope is
  // exactly CSS-sized, so we leave width/height out — making the default markup
  // byte-identical to the build that shipped the lazy-mounted panel (no extra
  // layout/compositing the kiosk window could trip on).
  const ropeStyle = { top: pos.y + "px", left: pos.x + "px" };
  if (box.w !== 52 || box.h !== 57) {
    ropeStyle.width = box.w + "px";
    ropeStyle.height = box.h + "px";
  }

  return React.createElement(React.Fragment, null,
    !hidden ? React.createElement("div", {
      ref: ropeRef,
      className: "we-rope we-rope--settle",
      style: ropeStyle,
      role: "button",
      tabIndex: 0,
      "aria-label": weT("壁纸库拉绳：沿顶部拖动移动位置，向下拉打开壁纸库面板"),
      title: weT("壁纸库 · 沿顶部拖动 / 向下拉打开"),
      onPointerDown: onRopePointerDown,
      onPointerMove: onRopePointerMove,
      onPointerUp: (e) => finishDrag(e.clientX, e.clientY, false),
      onPointerCancel: (e) => finishDrag(e.clientX, e.clientY, true),
      onKeyDown: onRopeKeyDown,
    },
      React.createElement("div", { className: "we-rope__art", "aria-hidden": "true" },
        React.createElement("img", { className: "we-rope__img", src: art.img, alt: "", draggable: false }),
      ),
    ) : null,
    React.createElement("aside", {
      ref: panelRef,
      className: "we-repo-panel" + (open ? " we-repo-panel--open" : ""),
      "aria-hidden": String(!open),
      "aria-label": weT("壁纸库面板"),
      // Closed panel must not expose focusable descendants to Tab / AT.
      inert: open ? undefined : "",
    },
      React.createElement("header", { className: "we-repo-panel__head" },
        React.createElement("span", { className: "we-repo-panel__title" }, weT("壁纸库")),
        React.createElement("button", {
          type: "button",
          tabIndex: open ? 0 : -1,
          className: "we-picker__btn",
          onClick: () => setOpen(false),
        }, weT("收起")),
      ),
      React.createElement("div", { className: "we-repo-panel__body" },
        // Lazy-mount the panel only while the drawer is open: keeping it mounted
        // behind a hidden full-viewport fixed panel was the biggest compositing
        // footprint of the rope dock — a driver of the kiosk-window white flash.
        // 内容与官方侧栏 tab 同一份（QuickPanel），壳只有这一个抽屉。
        open ? React.createElement(QuickPanel, { dock: "drawer" }) : null,
      ),
    ),
    React.createElement(UpdateNotice, null),
  );
}
