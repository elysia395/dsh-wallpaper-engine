/**
 * celestial-capsule.js — 四态天体主题胶囊（浅色 / 深色 / 外圆 / 内圆）
 * 包含 4-substep 二阶弹簧物理、拖拽惯性、太阳 / 三陨石坑月亮 / 霜釉外圆晶球 / 挖孔内圆棱镜球、
 * 云朵 / 星野 / 六水珠 / 挖孔框微景、LED 弧光环与下方精准对齐四态标签。
 *
 * 契约：浏览器安全（无 import / require），构建期内联至主包工厂作用域。
 */

const CELESTIAL_MODES = ["light", "dark", "outer", "inner"];
const CELESTIAL_STOPS = { light: 0, dark: 1 / 3, outer: 2 / 3, inner: 1 };
const CELESTIAL_LED_ANGLES = { light: 58, dark: 158, outer: 242, inner: 318 };
const CELESTIAL_SPRING = {
  kOrb: 560,
  cOrb: 2 * 0.8 * Math.sqrt(560),
  kLed: 380,
  cLed: 2 * Math.sqrt(380),
  substeps: 4,
  maxDt: 0.05,
  rubberBandDamping: 0.22,
  momentumHorizonSec: 0.14,
  releaseVelocityScale: 0.72,
  maxDragVelocity: 5.5,
  settlePosEps: 0.0004,
  settleVelEps: 0.0005,
  settleLedDegEps: 0.1,
  settleLedVelEps: 0.1,
  settleAuxEps: 0.004,
};

function celestialNormalizeMode(raw) {
  if (raw === "glass") return "outer";
  return CELESTIAL_MODES.includes(raw) ? raw : "outer";
}

function celestialClamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function celestialLerp(a, b, t) {
  return a + (b - a) * t;
}

function celestialModePos(mode) {
  const m = celestialNormalizeMode(mode);
  return Object.prototype.hasOwnProperty.call(CELESTIAL_STOPS, m) ? CELESTIAL_STOPS[m] : 2 / 3;
}

function celestialModeLed(mode) {
  const m = celestialNormalizeMode(mode);
  return Object.prototype.hasOwnProperty.call(CELESTIAL_LED_ANGLES, m) ? CELESTIAL_LED_ANGLES[m] : 242;
}

function celestialLedColor(p) {
  const c0 = [255, 174, 46];
  const c1 = [111, 134, 255];
  const c2 = [56, 189, 248];
  const c3 = [192, 132, 252];
  const t = celestialClamp(p, 0, 1);
  let a, b, f;
  if (t <= 1 / 3) {
    a = c0; b = c1; f = t * 3;
  } else if (t <= 2 / 3) {
    a = c1; b = c2; f = (t - 1 / 3) * 3;
  } else {
    a = c2; b = c3; f = (t - 2 / 3) * 3;
  }
  return "rgb(" + Math.round(celestialLerp(a[0], b[0], f)) + ", "
    + Math.round(celestialLerp(a[1], b[1], f)) + ", "
    + Math.round(celestialLerp(a[2], b[2], f)) + ")";
}

function celestialRubberBand(rawP) {
  if (rawP < 0) return rawP * CELESTIAL_SPRING.rubberBandDamping;
  if (rawP > 1) return 1 + (rawP - 1) * CELESTIAL_SPRING.rubberBandDamping;
  return rawP;
}

function celestialNearestMode(p) {
  if (p < 1 / 6) return "light";
  if (p < 0.5) return "dark";
  if (p < 5 / 6) return "outer";
  return "inner";
}

function createCelestialState(mode) {
  return {
    targetMode: mode,
    p: celestialModePos(mode),
    v: 0,
    ledDeg: celestialModeLed(mode),
    ledV: 0,
    hover: 0,
    press: 0,
    kick: 0,
    hovered: false,
    pressed: false,
    dragging: false,
    dragV: 0,
  };
}

function snapCelestialState(st, mode) {
  st.targetMode = mode;
  st.p = celestialModePos(mode);
  st.v = 0;
  st.ledDeg = celestialModeLed(mode);
  st.ledV = 0;
  st.press = 0;
  st.kick = 0;
  st.hover = st.hovered ? 1 : 0;
  st.dragging = false;
  st.pressed = false;
  st.dragV = 0;
}

function stepCelestialState(st, dtSeconds, reducedMotion) {
  if (reducedMotion && !st.dragging) {
    snapCelestialState(st, st.targetMode);
    return true;
  }
  const dt = celestialClamp(dtSeconds, 0.001, CELESTIAL_SPRING.maxDt);
  const targetP = celestialModePos(st.targetMode);
  const targetLed = st.dragging
    ? celestialLerp(CELESTIAL_LED_ANGLES.light, CELESTIAL_LED_ANGLES.inner, celestialClamp(st.p, 0, 1))
    : celestialModeLed(st.targetMode);
  const sub = CELESTIAL_SPRING.substeps;
  const sdt = dt / sub;
  for (let i = 0; i < sub; i++) {
    if (!st.dragging) {
      const a = -CELESTIAL_SPRING.kOrb * (st.p - targetP) - CELESTIAL_SPRING.cOrb * st.v;
      st.v += a * sdt;
      st.p += st.v * sdt;
    } else {
      st.v += (st.dragV - st.v) * Math.min(1, sdt * 24);
    }
    const aLed = -CELESTIAL_SPRING.kLed * (st.ledDeg - targetLed) - CELESTIAL_SPRING.cLed * st.ledV;
    st.ledV += aLed * sdt;
    st.ledDeg += st.ledV * sdt;
  }
  const rate = Math.min(1, dt * 16);
  const hoverTarget = st.hovered ? 1 : 0;
  const pressTarget = st.pressed ? 1 : 0;
  st.hover += (hoverTarget - st.hover) * rate;
  st.press += (pressTarget - st.press) * rate;
  st.kick *= Math.pow(0.001, dt);

  const settled = !st.dragging && !st.pressed
    && Math.abs(st.p - targetP) < CELESTIAL_SPRING.settlePosEps
    && Math.abs(st.v) < CELESTIAL_SPRING.settleVelEps
    && Math.abs(st.ledDeg - targetLed) < CELESTIAL_SPRING.settleLedDegEps
    && Math.abs(st.ledV) < CELESTIAL_SPRING.settleLedVelEps
    && Math.abs(st.hover - hoverTarget) < CELESTIAL_SPRING.settleAuxEps
    && st.press < CELESTIAL_SPRING.settleAuxEps
    && st.kick < CELESTIAL_SPRING.settleAuxEps;
  if (settled) {
    st.p = targetP; st.v = 0; st.ledDeg = targetLed; st.ledV = 0;
    st.press = 0; st.kick = 0; st.hover = hoverTarget;
  }
  return settled;
}

function paintCelestialTrack(track, st) {
  if (!track || !track.style) return;
  const cp = celestialClamp(st.p, -0.06, 1.06);
  const wLight = celestialClamp(1 - cp * 3, 0, 1);
  const wDark = celestialClamp(1 - Math.abs(cp - 1 / 3) * 3, 0, 1);
  const wOuter = celestialClamp(1 - Math.abs(cp - 2 / 3) * 3, 0, 1);
  const wInner = celestialClamp((cp - 2 / 3) * 3, 0, 1);
  // 与静态 [data-mode="outer"] 的 --dtp-w-glass:1 对齐：暗色段退场后，外圆与内圆都保持满强度。
  const wGlass = celestialClamp((cp - 1 / 3) * 3, 0, 1);
  const over = st.p < 0 ? -st.p : st.p > 1 ? st.p - 1 : 0;
  const stretch = Math.min(Math.abs(st.v) * 0.085, 0.16);
  const pScale = 1 - 0.035 * st.press;
  const sx = (1 + stretch - over * 0.55) * pScale;
  const sy = (1 - stretch * 0.44 + over * 0.28) * pScale;
  const lift = st.hover * (1 - st.press);
  const boost = celestialClamp(1 + st.hover * 0.08 + Math.min(Math.abs(st.v) * 0.14, 0.16) + st.kick, 1, 1.42);
  const s = track.style;
  s.setProperty("--dtp-p", cp.toFixed(4));
  s.setProperty("--dtp-w-light", wLight.toFixed(4));
  s.setProperty("--dtp-w-dark", wDark.toFixed(4));
  s.setProperty("--dtp-w-outer", wOuter.toFixed(4));
  s.setProperty("--dtp-w-inner", wInner.toFixed(4));
  s.setProperty("--dtp-w-glass", wGlass.toFixed(4));
  s.setProperty("--dtp-led-deg", st.ledDeg.toFixed(2) + "deg");
  s.setProperty("--dtp-led-color", celestialLedColor(cp));
  s.setProperty("--dtp-sx", sx.toFixed(4));
  s.setProperty("--dtp-sy", sy.toFixed(4));
  s.setProperty("--dtp-lift", lift.toFixed(4));
  s.setProperty("--dtp-boost", boost.toFixed(4));
  s.setProperty("--dtp-spin-sun", ((1 - wLight) * -105).toFixed(2) + "deg");
  s.setProperty("--dtp-spin-moon", ((1 / 3 - cp) * 210).toFixed(2) + "deg");
  s.setProperty("--dtp-spin-outer", ((2 / 3 - cp) * 210).toFixed(2) + "deg");
  s.setProperty("--dtp-spin-inner", ((1 - wInner) * 105).toFixed(2) + "deg");
}

function CelestialThemeCapsule(props) {
  const mode = celestialNormalizeMode(props.mode);
  const onChange = props.onChange;
  const compact = props.compact === true;
  const disabled = props.disabled === true;
  const trackRef = React.useRef(null);
  const hitRefs = React.useRef([null, null, null, null]);
  const physRef = React.useRef(null);
  if (!physRef.current) physRef.current = createCelestialState(mode);
  const rafRef = React.useRef(0);
  const prevTsRef = React.useRef(0);
  const reducedMotionRef = React.useRef(
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false,
  );
  const dragMetaRef = React.useRef({ moved: false, startX: 0, dragOffset: 0, lastT: 0, suppressClickUntil: 0 });
  const [draggingUi, setDraggingUi] = React.useState(false);

  const trackH = compact ? 28 : 34;
  const halfH = trackH / 2;
  const labels = {
    light: weT("浅色"),
    dark: weT("深色"),
    outer: weT("外圆"),
    inner: weT("内圆"),
  };

  const paintNow = () => {
    paintCelestialTrack(trackRef.current, physRef.current);
  };

  const stepFrame = (ts) => {
    rafRef.current = 0;
    const track = trackRef.current;
    if (!track || !track.isConnected) return;
    const dt = prevTsRef.current ? Math.min(CELESTIAL_SPRING.maxDt, (ts - prevTsRef.current) / 1000) : 0.016;
    prevTsRef.current = ts;
    const settled = stepCelestialState(physRef.current, dt, reducedMotionRef.current);
    paintNow();
    if (settled) {
      track.classList.remove("is-physics");
      prevTsRef.current = 0;
    } else if (typeof window !== "undefined" && window.requestAnimationFrame) {
      rafRef.current = window.requestAnimationFrame(stepFrame);
    }
  };

  const wakePhysics = () => {
    const track = trackRef.current;
    if (!track) return;
    if (reducedMotionRef.current && !physRef.current.dragging) {
      snapCelestialState(physRef.current, physRef.current.targetMode);
      paintNow();
      track.classList.remove("is-physics");
      return;
    }
    track.classList.add("is-physics");
    if (!rafRef.current && typeof window !== "undefined" && window.requestAnimationFrame) {
      prevTsRef.current = 0;
      rafRef.current = window.requestAnimationFrame(stepFrame);
    }
  };

  React.useEffect(() => {
    paintNow();
    return () => {
      if (rafRef.current && typeof window !== "undefined" && window.cancelAnimationFrame) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, []);

  React.useEffect(() => {
    const st = physRef.current;
    if (st.targetMode !== mode) {
      st.targetMode = mode;
      if (reducedMotionRef.current) {
        snapCelestialState(st, mode);
        paintNow();
      } else {
        st.kick = Math.max(st.kick, 0.22);
        wakePhysics();
      }
    } else if (!rafRef.current && !st.dragging) {
      snapCelestialState(st, mode);
      paintNow();
    }
  }, [mode]);

  const commitMode = (nextMode) => {
    if (disabled) return;
    const st = physRef.current;
    st.targetMode = nextMode;
    if (reducedMotionRef.current) {
      snapCelestialState(st, nextMode);
      paintNow();
    } else {
      st.kick = Math.max(st.kick, 0.22);
      wakePhysics();
    }
    // 始终触发 onChange（幂等刷新）：防止外部状态或 DOM 门控短暂漂移后再次点击同一模式被静默吞掉。
    if (typeof onChange === "function") onChange(nextMode);
  };

  const onPointerDown = (e) => {
    if (disabled || e.button !== 0) return;
    const track = trackRef.current;
    if (!track) return;
    e.preventDefault();
    const rect = track.getBoundingClientRect();
    const span = Math.max(1, track.clientWidth - trackH);
    const rel = (e.clientX - rect.left - halfH) / span;
    const st = physRef.current;
    st.pressed = true;
    st.dragging = true;
    st.dragV = 0;
    st.kick = Math.max(st.kick, 0.18);
    dragMetaRef.current = {
      moved: false,
      startX: e.clientX,
      dragOffset: Math.abs(rel - st.p) < 0.18 ? rel - st.p : 0,
      lastT: performance.now(),
      suppressClickUntil: dragMetaRef.current.suppressClickUntil,
    };
    setDraggingUi(true);
    try { track.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    wakePhysics();
  };

  const onPointerMove = (e) => {
    const st = physRef.current;
    const track = trackRef.current;
    if (!st.dragging || !track) return;
    const meta = dragMetaRef.current;
    if (!meta.moved && Math.abs(e.clientX - meta.startX) > 4) meta.moved = true;
    if (!meta.moved) return;
    const rect = track.getBoundingClientRect();
    const span = Math.max(1, track.clientWidth - trackH);
    const raw = (e.clientX - rect.left - halfH) / span - meta.dragOffset;
    const now = performance.now();
    const dt = Math.max(0.004, (now - meta.lastT) / 1000);
    const prevP = st.p;
    st.p = celestialRubberBand(raw);
    st.dragV = celestialClamp((st.p - prevP) / dt, -CELESTIAL_SPRING.maxDragVelocity, CELESTIAL_SPRING.maxDragVelocity);
    meta.lastT = now;
    wakePhysics();
  };

  const finishDrag = (e) => {
    const st = physRef.current;
    const track = trackRef.current;
    if (!st.dragging || !track) return;
    st.dragging = false;
    st.pressed = false;
    setDraggingUi(false);
    try { if (track.hasPointerCapture && track.hasPointerCapture(e.pointerId)) track.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    const meta = dragMetaRef.current;
    if (e && e.type === "pointercancel") {
      // 仅取消拖拽态，绝不在 pointercancel 上按残缺坐标误提交模式。
      st.targetMode = mode;
      wakePhysics();
      return;
    }
    meta.suppressClickUntil = Date.now() + 80;
    let chosen;
    if (meta.moved) {
      chosen = celestialNearestMode(st.p + st.dragV * CELESTIAL_SPRING.momentumHorizonSec);
      st.v = st.dragV * CELESTIAL_SPRING.releaseVelocityScale;
    } else {
      const rect = track.getBoundingClientRect();
      const ratio = (e.clientX - rect.left) / (rect.width || 1);
      chosen = ratio < 0.25 ? "light" : ratio < 0.5 ? "dark" : ratio < 0.75 ? "outer" : "inner";
    }
    commitMode(chosen);
  };

  const onRadioKeyDown = (e, idx) => {
    if (disabled) return;
    let nextIdx = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") nextIdx = (idx + 1) % 4;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") nextIdx = (idx + 3) % 4;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = 3;
    else if (e.key === " " || e.key === "Enter") { e.preventDefault(); commitMode(CELESTIAL_MODES[idx]); return; }
    if (nextIdx !== null) {
      e.preventDefault();
      commitMode(CELESTIAL_MODES[nextIdx]);
      if (hitRefs.current[nextIdx]) hitRefs.current[nextIdx].focus();
    }
  };

  const rootCls = "we-theme-pill" + (compact ? " is-compact" : "") + (disabled ? " is-disabled" : "") + (draggingUi ? " is-dragging" : "");

  return React.createElement("div", {
    className: rootCls,
    role: "radiogroup",
    "aria-label": weT("主题模式"),
    "data-size": compact ? "compact" : "default",
  },
    React.createElement("div", {
      ref: trackRef,
      className: "dtp-track",
      "data-mode": mode,
      onPointerEnter: () => { if (!disabled) { physRef.current.hovered = true; wakePhysics(); } },
      onPointerLeave: () => { physRef.current.hovered = false; wakePhysics(); },
      onPointerDown,
      onPointerMove,
      onPointerUp: finishDrag,
      onPointerCancel: finishDrag,
    },
      React.createElement("span", { className: "dtp-sky dtp-sky-light", "aria-hidden": "true" }),
      React.createElement("span", { className: "dtp-sky dtp-sky-dark", "aria-hidden": "true" }),
      React.createElement("span", { className: "dtp-sky dtp-sky-outer", "aria-hidden": "true" }),
      React.createElement("span", { className: "dtp-sky dtp-sky-inner", "aria-hidden": "true" }),
      React.createElement("span", { className: "dtp-rings", "aria-hidden": "true" }, React.createElement("i")),
      React.createElement("span", { className: "dtp-clouds", "aria-hidden": "true" },
        React.createElement("i", { className: "dtp-cloud-back" }),
        React.createElement("i", { className: "dtp-cloud-front" }),
      ),
      React.createElement("span", { className: "dtp-stars", "aria-hidden": "true" },
        React.createElement("i", { className: "dtp-star-a" }),
        React.createElement("i", { className: "dtp-star-b" }),
        React.createElement("i", { className: "dtp-star-c" }),
        React.createElement("i", { className: "dtp-star-d" }),
      ),
      React.createElement("span", { className: "dtp-glass-fx", "aria-hidden": "true" },
        React.createElement("i", { className: "dtp-glass-ribbon" }),
        React.createElement("i", { className: "dtp-gb b1" }),
        React.createElement("i", { className: "dtp-gb b2" }),
        React.createElement("i", { className: "dtp-gb b3" }),
        React.createElement("i", { className: "dtp-gb b4" }),
        React.createElement("i", { className: "dtp-gb b5" }),
        React.createElement("i", { className: "dtp-gb b6" }),
      ),
      React.createElement("span", { className: "dtp-inner-fx", "aria-hidden": "true" },
        React.createElement("i", { className: "dtp-inner-frame" }),
      ),
      React.createElement("span", { className: "dtp-wash", "aria-hidden": "true" }, React.createElement("i")),
      React.createElement("span", { className: "dtp-led-wrap", "aria-hidden": "true" },
        React.createElement("i", { className: "dtp-led-halo" }),
        React.createElement("i", { className: "dtp-led-core" }),
      ),
      React.createElement("span", { className: "dtp-orb", "aria-hidden": "true" },
        React.createElement("i", { className: "dtp-face dtp-face-sun" }),
        React.createElement("i", { className: "dtp-face dtp-face-moon" },
          React.createElement("b", { className: "dtp-crater c1" }),
          React.createElement("b", { className: "dtp-crater c2" }),
          React.createElement("b", { className: "dtp-crater c3" }),
        ),
        React.createElement("i", { className: "dtp-face dtp-face-outer" },
          React.createElement("b", { className: "dtp-outer-bevel" }),
          React.createElement("b", { className: "dtp-glass-glint" }),
          React.createElement("b", { className: "dtp-glass-caustic" }),
        ),
        React.createElement("i", { className: "dtp-face dtp-face-inner" },
          React.createElement("b", { className: "dtp-inner-aperture" }),
          React.createElement("b", { className: "dtp-glass-glint" }),
        ),
        React.createElement("i", { className: "dtp-orb-tir" }),
        React.createElement("i", { className: "dtp-orb-rim" }),
      ),
      React.createElement("span", { className: "dtp-bevel", "aria-hidden": "true" }),
      React.createElement("div", { className: "dtp-hits" },
        CELESTIAL_MODES.map((m, idx) => React.createElement("button", {
          key: m,
          ref: (el) => { hitRefs.current[idx] = el; },
          type: "button",
          role: "radio",
          className: "dtp-hit",
          "data-theme-stop": m,
          "aria-label": labels[m],
          "aria-checked": mode === m ? "true" : "false",
          tabIndex: mode === m ? 0 : -1,
          disabled,
          title: labels[m],
          onClick: () => { if (!disabled && Date.now() >= dragMetaRef.current.suppressClickUntil) commitMode(m); },
          onKeyDown: (ev) => onRadioKeyDown(ev, idx),
        })),
      ),
    ),
    React.createElement("div", { className: "dtp-labels" },
      CELESTIAL_MODES.map((m) => React.createElement("button", {
        key: m,
        type: "button",
        className: "dtp-label-btn" + (mode === m ? " on" : ""),
        "data-theme-stop": m,
        "aria-pressed": mode === m ? "true" : "false",
        disabled,
        onClick: () => commitMode(m),
      }, React.createElement("span", null, labels[m]))),
    ),
  );
}

/** 八大主题基底元数据（1:1 对标 Prismux GLASS_THEME_BASE_META + 冷色双基底扩展）。 */
const WE_THEME_BASES = [
  // 纯净官方是默认基底，不显示说明文案（面板保持简洁）；其余基底的说明保留。
  { id: "pure", get label() { return weT("纯净官方"); }, get note() { return ""; } },
  { id: "starry-violet", get label() { return weT("星语紫夜"); }, get note() { return weT("深紫夜幕、薰衣草顶边高光、135° 纤细流光丝纹与微星光晕"); } },
  { id: "emerald-stars", get label() { return weT("翠星漫野"); }, get note() { return weT("深幽松林极光与清露竹雾底韵，融合翡翠柔光带与远近层次微星萤火"); } },
  { id: "sakura-drift", get label() { return weT("樱雪浮岚"); }, get note() { return weT("夜樱绯紫雾晕与晨樱云霞暖白，轻盈柔焦落樱薄岚光带与细腻冰晶微芒"); } },
  { id: "ocean-caustics", get label() { return weT("沧海浮光"); }, get note() { return weT("深海渊蓝极光与冰川天青，丝滑光学折射水波焦散弧光与微透深海光晕"); } },
  { id: "gilded-lunar", get label() { return weT("鎏金织月"); }, get note() { return weT("黑曜玄夜暖金与宣纸淡金底韵，纤细天文星轨弧线、柔光月晕与细腻金砂微尘"); } },
  { id: "obsidian-violet", get label() { return weT("玄紫夜阑"); }, get note() { return weT("近黑深紫纯色沉底与克制冷紫微亮轮廓，无粉色薄雾与斜纹干扰，适配暗色冷调壁纸"); } },
  { id: "ice-blue-aurora", get label() { return weT("冰蓝极光"); }, get note() { return weT("高纬冷青冰白极光幔带与细腻霜晶微芒，清冽通透，与深海蓝沧海浮光清晰区隔"); } },
];
