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
  const onFollow = typeof props.onFollow === "function" ? props.onFollow : null;
  const onReset = typeof props.onReset === "function" ? props.onReset : null;
  const followLabel = props.followLabel || weT("跟随");
  const resetLabel = props.resetLabel || weT("重置");
  const disabled = props.disabled === true;
  const pillClass = props.pillClass || "we-picker__swatch-custom";
  const inputTitle = props.inputTitle || weT("自定义{label}", { label: weT(label) });

  const idRef = React.useRef(null);
  if (idRef.current === null) idRef.current = ++weColorPopoverSeq;

  const triggerRef = React.useRef(null);
  const popRef = React.useRef(null);
  const svRef = React.useRef(null);
  const hueRef = React.useRef(null);

  const [open, setOpen] = React.useState(false);
  const [pos, setPos] = React.useState({ left: 16, top: 16 });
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
    const popH = presets.length > 0 ? 332 : 292;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    let left = rect.right - popW;
    if (left < 10) left = Math.min(rect.left, vw - popW - 10);
    left = weColorClamp(left, 10, Math.max(10, vw - popW - 10));
    let top = rect.bottom + 8;
    if (top + popH > vh - 10 && rect.top - popH - 8 >= 10) {
      top = rect.top - popH - 8;
    } else {
      top = weColorClamp(top, 10, Math.max(10, vh - popH - 10));
    }
    setPos({ left: Math.round(left), top: Math.round(top) });
  };

  React.useEffect(() => {
    if (!open || typeof window === "undefined" || typeof document === "undefined") return undefined;
    computePosition();
    const onOtherOpen = (ev) => {
      if (ev && ev.detail !== idRef.current) setOpen(false);
    };
    const onDocDown = (ev) => {
      const t = ev && ev.target;
      if (popRef.current && popRef.current.contains(t)) return;
      if (triggerRef.current && triggerRef.current.contains(t)) return;
      setOpen(false);
    };
    const onKey = (ev) => {
      if (ev && ev.key === "Escape") setOpen(false);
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

  const toggleOpen = () => {
    if (disabled) return;
    if (!open && typeof window !== "undefined" && typeof CustomEvent === "function") {
      try { window.dispatchEvent(new CustomEvent(WE_COLOR_POPOVER_EVT, { detail: idRef.current })); } catch { /* ignore */ }
    }
    setOpen((prev) => !prev);
  };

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
      className: "we-cp-compat-input",
      value: activeHex,
      title: inputTitle,
      onInput: (e) => onPick(e.target.value, true),
      onChange: (e) => onPick(e.target.value, false),
    }),
    open && React.createElement("div", {
      ref: popRef,
      className: "we-cp-dashboard",
      role: "dialog",
      "aria-label": inputTitle,
      style: { left: pos.left + "px", top: pos.top + "px" },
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
      // ④ 内置快捷预设色豆
      presets.length > 0 && React.createElement("div", { className: "we-cp-presets" },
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
      // ⑤ 弹层底栏：跟随 / 重置 / 完成
      React.createElement("div", { className: "we-cp-foot" },
        React.createElement("div", { className: "we-cp-foot-left" },
          onFollow && React.createElement("button", {
            type: "button",
            className: "we-cp-foot-btn",
            onClick: () => { onFollow(); setOpen(false); },
          }, followLabel),
          onReset && React.createElement("button", {
            type: "button",
            className: "we-cp-foot-btn",
            onClick: () => { onReset(); setOpen(false); },
          }, resetLabel),
        ),
        React.createElement("button", {
          type: "button",
          className: "we-cp-foot-btn is-done",
          onClick: () => setOpen(false),
        }, weT("完成")),
      ),
    ),
  );
}
