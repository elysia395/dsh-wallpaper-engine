/**
 * color-popover.js — 全站统一圆角调色板 Dashboard（替代 Chromium 原生直角灰色 <input type="color">）。
 *
 * 覆盖范围：
 *   1) 全局 UI 配色（全局配色 / 光标颜色 / 五项交互元素自定义）；
 *   2) 液态玻璃与分区调色（玻璃颜色 浅/深 / 内容面底色 / 胶囊颜色 / 侧栏玻璃色 / 各分区独立玻璃色）；
 *   3) 字体排版（5 级文字颜色角色，经 host-bridge 共享同一组件）；
 *   4) 壁纸工程属性面板（color 类型属性）。
 *
 * 契约：浏览器安全（无 import / require / Node API），仅使用 React.useState / useEffect / useRef / createElement。
 */

const WE_COLOR_POPOVER_EVT = "we-color-popover-open";
let weColorPopoverSeq = 0;
/**
 * 退场时长（ms）：与 src/styles/prismux.js 里 `.we-cp-dashboard` 的 transition 同值。
 * 兜底定时器按它 + 60ms 收口 —— 少 60ms 会让定时器抢在 transitionend 之前卸载面板，
 * 退场就白播了；多太多则面板在 DOM 上多留一拍（挡住下面的元素）。
 */
const WE_CP_EXIT_MS = 230;

function weColorClamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function weNormalizeHex(raw) {
  const s = String(raw || "").trim();
  const m6 = /^#?([0-9a-f]{6})$/i.exec(s);
  if (m6) return "#" + m6[1].toLowerCase();
  const m3 = /^#?([0-9a-f]{3})$/i.exec(s);
  if (m3) {
    const a = m3[1];
    return ("#" + a[0] + a[0] + a[1] + a[1] + a[2] + a[2]).toLowerCase();
  }
  return "";
}

function weHexToRgbObj(hex) {
  const norm = weNormalizeHex(hex) || "#ffffff";
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16),
  };
}

function weRgbToHexStr(r, g, b) {
  const c = (v) => weColorClamp(Math.round(Number(v) || 0), 0, 255).toString(16).padStart(2, "0");
  return "#" + c(r) + c(g) + c(b);
}

function weHexToHsv(hex) {
  const rgb = weHexToRgbObj(hex);
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  const s = max === 0 ? 0 : d / max;
  return { h: Math.round(h) % 360, s, v: max };
}

function weHsvToHex(h, s, v) {
  const hh = ((Number(h) % 360) + 360) % 360;
  const ss = weColorClamp(Number(s) || 0, 0, 1);
  const vv = weColorClamp(Number(v) || 0, 0, 1);
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;
  let r = 0; let g = 0; let b = 0;
  if (hh < 60) { r = c; g = x; }
  else if (hh < 120) { r = x; g = c; }
  else if (hh < 180) { g = c; b = x; }
  else if (hh < 240) { g = x; b = c; }
  else if (hh < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return weRgbToHexStr((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function WeColorPopoverPill(props) {
  const value = props.value || "";
  const displayColor = weNormalizeHex(props.displayColor || value) || "#4f8cff";
  const label = props.label || "";
  const emptyText = props.emptyText || weT("默认");
  const presets = Array.isArray(props.presets) ? props.presets : [];
  const onPick = typeof props.onPick === "function" ? props.onPick : () => {};
  const disabled = props.disabled === true;
  const pillClass = props.pillClass || "we-picker__swatch-custom";
  const inputTitle = props.inputTitle || weT("自定义{label}", { label: weT(label) });

  const idRef = React.useRef(null);
  if (idRef.current === null) idRef.current = ++weColorPopoverSeq;

  const triggerRef = React.useRef(null);
  const popRef = React.useRef(null);
  const svRef = React.useRef(null);
  const hueRef = React.useRef(null);
  // 入场两段式的在途那一拍（rAF id）；关闭 / 重开时要取消，见下方的入场 effect。
  const enterRafRef = React.useRef(0);

  const [open, setOpen] = React.useState(false);
  // 关闭退场用：`open` 变 false 后面板还要在 DOM 上留一拍把缩放收回 pill，
  // 不能立刻卸载（条件渲染硬切 = 面板凭空消失，用户会以为点错了）。
  // `leaving` 只在退场那一拍为真；退场结束（transitionend / 兜底定时器）才卸载。
  const [leaving, setLeaving] = React.useState(false);
  // 入场两段式（评审 M3）：面板插入时先只有起点态（无 `is-open`），下一帧才加终态类。
  // 若插入的同一次 render 就带 `is-open`，元素「初始样式」即终态 —— CSS Transitions
  // 不会对初始样式起过渡，入场会静默不播（只剩退场能动）。`entered` 只管入场这一拍。
  const [entered, setEntered] = React.useState(false);
  const [pos, setPos] = React.useState({ left: 16, top: 16 });
  // 展开原点：面板自触发 pill 所在的那一角长出来（模式 f —— 控件打开面板）。
  // 由 computePosition 已经算好的方位推出：面板在 pill 下方 ⇒ 原点在上边；被挤到上方 ⇒ 下边。
  // 横向同理（右对齐 pill 的右沿 / 翻到左侧时贴左沿）。
  const [origin, setOrigin] = React.useState({ x: "right", y: "top" });
  const [hsv, setHsv] = React.useState(() => weHexToHsv(displayColor));
  const [hexDraft, setHexDraft] = React.useState(() => weNormalizeHex(value) || displayColor);

  const normVal = weNormalizeHex(value);
  const activeHex = normVal || displayColor;

  React.useEffect(() => {
    const nextHex = normVal || displayColor;
    setHexDraft(nextHex);
    setHsv((prev) => {
      if (weHsvToHex(prev.h, prev.s, prev.v) === nextHex) return prev;
      return weHexToHsv(nextHex);
    });
  }, [normVal, displayColor]);

  const computePosition = () => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const popW = 264;
    const popH = 276;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    let left = rect.right - popW;
    // 记下"面板是否被挤到 pill 上方 / 左侧" —— 展开原点要跟着翻面，
    // 否则面板会从离 pill 最远的那一角长出来（看起来像凭空出现）。
    let flippedX = false;
    let flippedY = false;
    if (left < 10) { flippedX = true; left = Math.min(rect.left, vw - popW - 10); }
    left = weColorClamp(left, 10, Math.max(10, vw - popW - 10));
    let top = rect.bottom + 8;
    if (top + popH > vh - 10 && rect.top - popH - 8 >= 10) {
      flippedY = true;
      top = rect.top - popH - 8;
    } else {
      top = weColorClamp(top, 10, Math.max(10, vh - popH - 10));
    }
    setPos({ left: Math.round(left), top: Math.round(top) });
    // 原点 = 面板上最靠近 pill 的那个角：默认右对齐（面板右沿贴 pill 右沿）、在 pill 下方；
    // 翻面后取反。origin 只在方位真的变了时才写，避免每次 resize 都重渲染。
    const nextOrigin = {
      x: flippedX ? "left" : "right",
      y: flippedY ? "bottom" : "top",
    };
    setOrigin((prev) => (prev.x === nextOrigin.x && prev.y === nextOrigin.y ? prev : nextOrigin));
  };

  /**
   * 关闭 = 先播退场（面板缩回 pill），播完再卸载。
   * 条件渲染硬切会让面板凭空消失，用户会以为点错了。
   * ⚠️ 必须定义在下面那个 effect **之前**：effect 回调里引用它，而 const 有 TDZ ——
   * 定义在后会抛 ReferenceError（effect 在 commit 后才跑，但闭包捕获的是同一个绑定）。
   */
  const beginClose = () => {
    setOpen(false);
    setLeaving(true);
    // 清掉入场标记：退场期间 / 下一次打开都从起点态重新两段式（否则重开时插入即终态，
    // 入场又不播 —— 与 M3 同一个病因）。
    setEntered(false);
  };

  React.useEffect(() => {
    if (!open || typeof window === "undefined" || typeof document === "undefined") return undefined;
    computePosition();
    const onOtherOpen = (ev) => {
      if (ev && ev.detail !== idRef.current) beginClose();
    };
    const onDocDown = (ev) => {
      const t = ev && ev.target;
      if (popRef.current && popRef.current.contains(t)) return;
      if (triggerRef.current && triggerRef.current.contains(t)) return;
      beginClose();
    };
    const onKey = (ev) => {
      if (ev && ev.key === "Escape") beginClose();
    };
    const onViewport = () => computePosition();
    window.addEventListener(WE_COLOR_POPOVER_EVT, onOtherOpen);
    document.addEventListener("pointerdown", onDocDown, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onViewport, { passive: true });
    window.addEventListener("scroll", onViewport, { capture: true, passive: true });
    return () => {
      window.removeEventListener(WE_COLOR_POPOVER_EVT, onOtherOpen);
      document.removeEventListener("pointerdown", onDocDown, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onViewport);
      window.removeEventListener("scroll", onViewport, true);
    };
  }, [open]);

  // 入场两段式（评审 M3）：`(open || leaving)` 条件挂载会在 open 变 true 的同一次 render
  // 里就带上 `is-open` 终态类 ⇒ 元素插入时的计算样式即终态，CSS Transitions 不对「初始样式」
  // 起过渡 ⇒ 入场是硬出现（只有退场能动，造成"只会缩回、不会长出"）。
  // 修法：插入时只带起点态，下一帧再加 `is-open`。rAF 是正路；无 rAF 的环境（老宿主 /
  // 测试夹具）退化成 setTimeout(…,0)，同样给出一帧差。reduced-motion 下 CSS 已把位移换
  // 成淡入淡出，两段式同样让那 150ms 淡入真的生效（不再是硬出现）。
  // cleanup 必须取消在途那一拍：快速关闭 / 重开时不能让它把 `is-open` 补到一个已经退场的面板上。
  React.useEffect(() => {
    if (!open) return undefined;
    const arm = () => setEntered(true);
    if (typeof requestAnimationFrame === "function") {
      enterRafRef.current = requestAnimationFrame(arm);
      return () => {
        if (enterRafRef.current && typeof cancelAnimationFrame === "function") cancelAnimationFrame(enterRafRef.current);
        enterRafRef.current = 0;
      };
    }
    const timer = setTimeout(arm, 0);
    return () => { clearTimeout(timer); };
  }, [open]);

  const toggleOpen = () => {
    if (disabled) return;
    if (!open && typeof window !== "undefined" && typeof CustomEvent === "function") {
      try { window.dispatchEvent(new CustomEvent(WE_COLOR_POPOVER_EVT, { detail: idRef.current })); } catch { /* ignore */ }
    }
    if (open) { beginClose(); return; }
    // 重开时先清掉退场 / 入场标记：上一轮退场还没收口就被再次点开，面板要直接回到"展开"态，
    // 但入场仍要从起点态重播（见上方的两段式 effect）。
    setLeaving(false);
    setEntered(false);
    setOpen(true);
  };

  // 退场收口：transitionend 是正路；定时器是兜底 —— reduced-motion 下没有位移/缩放过渡，
  // transitionend 可能不来，面板会永远留在 DOM 上（挡住下面的元素）。
  React.useEffect(() => {
    if (!leaving) return undefined;
    const done = () => setLeaving(false);
    const timer = setTimeout(done, WE_CP_EXIT_MS + 60);
    return () => { clearTimeout(timer); };
  }, [leaving]);

  const commitHsv = (nextH, nextS, nextV, live) => {
    const clean = { h: ((nextH % 360) + 360) % 360, s: weColorClamp(nextS, 0, 1), v: weColorClamp(nextV, 0, 1) };
    setHsv(clean);
    const hex = weHsvToHex(clean.h, clean.s, clean.v);
    setHexDraft(hex);
    onPick(hex, live);
  };

  const updateSvFromPointer = (ev, live) => {
    const box = svRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const s = weColorClamp((ev.clientX - rect.left) / rect.width, 0, 1);
    const v = weColorClamp(1 - (ev.clientY - rect.top) / rect.height, 0, 1);
    commitHsv(hsv.h, s, v, live);
  };

  const updateHueFromPointer = (ev, live) => {
    const bar = hueRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    if (!rect.width) return;
    const h = weColorClamp((ev.clientX - rect.left) / rect.width, 0, 1) * 359.5;
    commitHsv(h, hsv.s, hsv.v, live);
  };

  const onSvDown = (ev) => {
    ev.preventDefault();
    try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
    updateSvFromPointer(ev, true);
  };
  const onSvMove = (ev) => {
    if (ev.buttons === 0) return;
    updateSvFromPointer(ev, true);
  };
  const onSvUp = (ev) => {
    try { if (ev.currentTarget.hasPointerCapture && ev.currentTarget.hasPointerCapture(ev.pointerId)) ev.currentTarget.releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
    updateSvFromPointer(ev, false);
  };

  const onHueDown = (ev) => {
    ev.preventDefault();
    try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
    updateHueFromPointer(ev, true);
  };
  const onHueMove = (ev) => {
    if (ev.buttons === 0) return;
    updateHueFromPointer(ev, true);
  };
  const onHueUp = (ev) => {
    try { if (ev.currentTarget.hasPointerCapture && ev.currentTarget.hasPointerCapture(ev.pointerId)) ev.currentTarget.releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
    updateHueFromPointer(ev, false);
  };

  const rgb = weHexToRgbObj(activeHex);
  const pureHueHex = weHsvToHex(hsv.h, 1, 1);
  const hasEyeDropper = typeof window !== "undefined" && typeof window.EyeDropper === "function";

  const onEyeDrop = async () => {
    if (!hasEyeDropper) return;
    try {
      const res = await new window.EyeDropper().open();
      const picked = weNormalizeHex(res && res.sRGBHex);
      if (picked) {
        setHexDraft(picked);
        setHsv(weHexToHsv(picked));
        onPick(picked, false);
      }
    } catch { /* user cancelled */ }
  };

  const onRgbEdit = (chan, rawVal) => {
    const n = weColorClamp(parseInt(String(rawVal || "0"), 10) || 0, 0, 255);
    const next = Object.assign({}, rgb, { [chan]: n });
    const hex = weRgbToHexStr(next.r, next.g, next.b);
    setHexDraft(hex);
    setHsv(weHexToHsv(hex));
    onPick(hex, false);
  };

  return React.createElement(React.Fragment, null,
    React.createElement("button", {
      ref: triggerRef,
      type: "button",
      disabled,
      className: pillClass + (open ? " is-open" : ""),
      title: inputTitle,
      "aria-expanded": open ? "true" : "false",
      "aria-haspopup": "dialog",
      onClick: toggleOpen,
    },
      React.createElement("span", {
        className: "we-swatch-pill-dot",
        style: { background: activeHex },
        "aria-hidden": "true",
      }),
      React.createElement("span", { className: "we-picker__hint we-swatch-pill-hex" }, normVal || emptyText),
    ),
    // 隐藏兼容原生输入：保持自动化探针对 type="color" 的向后兼容，真实点击走上方圆角 Dashboard。
    React.createElement("input", {
      type: "color",
      tabIndex: -1,
      "aria-hidden": "true",
      className: props.compatInputClass || "we-cp-compat-input",
      value: activeHex,
      title: inputTitle,
      onInput: (e) => onPick(e.target.value, true),
      onChange: (e) => onPick(e.target.value, false),
    }),
    // `open || leaving`：关闭后还要在 DOM 上留一拍播退场（缩回 pill），不能条件渲染硬切。
    // 面板的三个状态由类与样式层决定：插入时只有起点态（无 `is-open`，见上面的两段式 effect）
    // → 下一帧 `is-open` 终态（CSS Transition 才会对这次变化起过渡）→ 退场 `is-leaving`
    // （移除 `is-open` 回起点态，播完由 transitionend / 兜底定时器卸载）。JS 不做逐帧动画。
    (open || leaving) && React.createElement("div", {
      ref: popRef,
      className: "we-cp-dashboard"
        + (open && !leaving && entered ? " is-open" : "")
        + (leaving ? " is-leaving" : ""),
      role: "dialog",
      "aria-label": inputTitle,
      style: {
        left: pos.left + "px",
        top: pos.top + "px",
        transformOrigin: origin.x + " " + origin.y,
      },
      onTransitionEnd: (e) => {
        // 只认面板自身的 **transform** 过渡：① 内部子元素（色相条光标、SV 光标）也会冒泡
        // transitionend，不过滤 target 的话退场会被提前收口；② 面板自身还有一条 160ms 的
        // opacity 过渡，它比 230ms 的缩放先到 —— 不辨属性就会把退场拦腰截断。
        // reduced-motion 下没有 transform 过渡，由 WE_CP_EXIT_MS + 60 的兜底定时器收口。
        if (e && e.target === popRef.current && e.propertyName === "transform" && leaving) setLeaving(false);
      },
    },
      // ① 2D 饱和度/明度圆角画布
      React.createElement("div", {
        ref: svRef,
        className: "we-cp-sv",
        style: { backgroundColor: pureHueHex },
        onPointerDown: onSvDown,
        onPointerMove: onSvMove,
        onPointerUp: onSvUp,
      },
        React.createElement("div", { className: "we-cp-sv-white", "aria-hidden": "true" }),
        React.createElement("div", { className: "we-cp-sv-black", "aria-hidden": "true" }),
        React.createElement("span", {
          className: "we-cp-sv-cursor",
          style: {
            left: (hsv.s * 100).toFixed(2) + "%",
            top: ((1 - hsv.v) * 100).toFixed(2) + "%",
            backgroundColor: activeHex,
          },
          "aria-hidden": "true",
        }),
      ),
      // ② 吸管 + 预览圆 + 圆角彩虹色相条
      React.createElement("div", { className: "we-cp-hue-row" },
        hasEyeDropper && React.createElement("button", {
          type: "button",
          className: "we-cp-eye-btn",
          title: weT("屏幕取色器"),
          "aria-label": weT("屏幕取色器"),
          onClick: () => void onEyeDrop(),
        }, "⌖"),
        React.createElement("span", {
          className: "we-cp-live-orb",
          style: { backgroundColor: activeHex },
          "aria-hidden": "true",
        }),
        React.createElement("div", {
          ref: hueRef,
          className: "we-cp-hue-bar",
          onPointerDown: onHueDown,
          onPointerMove: onHueMove,
          onPointerUp: onHueUp,
        },
          React.createElement("span", {
            className: "we-cp-hue-thumb",
            style: { left: (hsv.h / 360 * 100).toFixed(2) + "%", backgroundColor: pureHueHex },
            "aria-hidden": "true",
          }),
        ),
      ),
      // ③ HEX + RGB 精细圆角输入组
      React.createElement("div", { className: "we-cp-fields" },
        React.createElement("label", { className: "we-cp-field we-cp-field--hex" },
          React.createElement("input", {
            type: "text",
            className: "we-cp-input",
            value: hexDraft,
            spellCheck: false,
            maxLength: 7,
            onInput: (e) => {
              const raw = e.target.value;
              setHexDraft(raw);
              const parsed = weNormalizeHex(raw);
              if (parsed) {
                setHsv(weHexToHsv(parsed));
                onPick(parsed, true);
              }
            },
            onChange: (e) => {
              const parsed = weNormalizeHex(e.target.value);
              if (parsed) {
                setHexDraft(parsed);
                setHsv(weHexToHsv(parsed));
                onPick(parsed, false);
              }
            },
          }),
          React.createElement("span", { className: "we-cp-field-lbl" }, "HEX"),
        ),
        ["r", "g", "b"].map((ch) => React.createElement("label", { className: "we-cp-field", key: ch },
          React.createElement("input", {
            type: "number",
            className: "we-cp-input",
            min: 0, max: 255,
            value: rgb[ch],
            onChange: (e) => onRgbEdit(ch, e.target.value),
          }),
          React.createElement("span", { className: "we-cp-field-lbl" }, ch.toUpperCase()),
        )),
      ),
      // ④ 预选色与「完成」按钮紧凑并排底栏
      React.createElement("div", { className: "we-cp-presets-row" },
        React.createElement("div", { className: "we-cp-presets" },
          presets.map((hex) => React.createElement("button", {
            key: hex,
            type: "button",
            className: "we-cp-preset-dot" + (activeHex === hex.toLowerCase() ? " is-active" : ""),
            style: { backgroundColor: hex },
            title: hex,
            onClick: () => {
              setHexDraft(hex.toLowerCase());
              setHsv(weHexToHsv(hex));
              onPick(hex, false);
            },
          })),
        ),
        React.createElement("button", {
          type: "button",
          className: "we-cp-foot-btn is-done",
          // 「完成」是最常用的关闭方式，必须与点外部 / Esc / 别的面板打开同走 beginClose：
          // 旧写法直接 setOpen(false) 会立即卸载，退场动画根本不播（评审 M2）。
          onClick: beginClose,
        }, weT("完成")),
      ),
    ),
  );
}
