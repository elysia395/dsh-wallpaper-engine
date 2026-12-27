/**
 * ui-primitives.js — 设置页 / 侧栏共用的受控 UI 原语。
 *
 * 从 src/client.js 正文原样搬出：SliderRow（拖动 live 档 + 可输入数值区）、
 * ctlText / Toggle / switchRow / swatchRow、VinylRecord 与 vinylSpinVisible。
 * 仍由构建期内联进主包同一扁平作用域，行为与注释未改；仅换文件归属以收窄正文。
 */
// ── Settings picker ─────────────────────────────────────────────────────────
// `key` is only needed when a SliderRow sits inside a conditionally-rendered
// ARRAY (the sidebar-glass group) — React requires keys there.
function SliderRow(label, min, max, step, value, onInput, suffix, key, opts) {
  opts = opts || {};
  const unit = suffix == null ? "" : String(suffix);
  // ⚠️ 两种调用口径必须并存：
  //   · **裸单位**（"px" / "%" / "s" / "ms"…，新滑杆的口径）⇒ 回显 = 值 + 单位；
  //   · **预格式化整串**（如 `sel.glassAlpha + "%"`）⇒ 整串**原样**显示，
  //     绝不能再去拼值（否则 35 显示成 "3535%"、拖动期还会叠出陈旧单位）。
  // 判别看串里有没有数字：预格式化口径传的一定含值，裸单位一定不含。
  const preformatted = /\d/.test(unit);
  const readout = (v) => (v == null || v === ""
    ? ""
    : (preformatted ? unit : String(v) + unit));
  // `opts.numberEdit`：右侧数值区改成**可取数**的输入框（数值 + 单位同处一个胶囊）。
  // 与滑块走同一个处理器：键入即时生效，回车 / 失焦提交并夹取到本控件的 min..max；
  // 打字中途的空串**不写值**（`Number("") === 0` 会让退格那一下把画面弹到最小值）。
  // **默认可输入**（只有显式传 false 或预格式化口径才退回只读回显）——「滑杆右侧
  // 那格数字只能看不能改」是用户报障的那条；预格式化口径（整串含数字）仍保持只读，
  // 因为那种调用点传的已经是「值+单位」的完整串，拆不出裸值。
  const numberEdit = opts.numberEdit !== false && !preformatted;
  // 拖动期的轨道填充与**数值回显**：就地改这一行的 --we-fill 与右侧数值文本
  //（**局部 DOM 写，不触发 React 渲染**）。抬手那一次仍走完整 emit（含落盘），
  // 于是慢帧下也不会出现"数字跟不上滑块"的空档。
  const liveFill = (el) => {
    try {
      const lo = Number(el.min); const hi = Number(el.max); const v = Number(el.value);
      const pct = hi > lo ? Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100)) : 0;
      el.style.setProperty("--we-fill", pct + "%");
      const row = el.parentNode;
      // numberEdit 行的右侧是 <input>（.we-picker__value-input）——拖动期必须**只改
      // input.value**；写父级 .we-picker__value 的 textContent 会把 React 的输入框子树抹掉，
      // 下一次 emit 就崩（用户报障的「拖动几下输入框没了」）。
      const input = row && typeof row.querySelector === "function" ? row.querySelector(".we-picker__value-input") : null;
      if (input) { input.value = String(el.value); return; }
      const out = row && typeof row.querySelector === "function" ? row.querySelector(".we-picker__value") : null;
      // 预格式化口径不做拖动期就地改写 —— 保持原有的既有观感
      //（放手后的 emit 重渲染会给出正确文本）。缺元素 / 预格式化整串：什么都不做。
      if (out && !preformatted) out.textContent = readout(el.value);
    } catch { /* 回显是增强，失败不影响取值 */ }
  };
  // 键入提交住在 NumberValueInput 里（编辑期不受控 + 回车 / 失焦提交），这里只剩滑杆。
  const disabled = opts.disabled === true;
  const title = (disabled && opts.disabledReason) || opts.tooltip || undefined;
  const labelNode = React.createElement("span", {
    className: "we-picker__hint we-picker__label",
    title,
    // 可选手势：双击标签回默认（位置行回中心、缩放行回 100%）。只有传了它的行会挂，
    // 且挂上时禁掉文字选择 —— 双击否则会先把标签选中，"回默认"看着像没反应。
    onDoubleClick: disabled ? undefined : (opts.onLabelDoubleClick || undefined),
    style: opts.onLabelDoubleClick ? { userSelect: "none" } : undefined,
  }, label);
  // 可选副标题走独立一行；只有传了 hint 的滑杆才用网格布局，其余 SliderRow 保持原样。
  const labelColumn = opts.hint
    ? React.createElement("span", { className: "we-picker__slider-labelcol" },
      labelNode,
      React.createElement("span", { className: "we-picker__slider-subtitle", title }, opts.hint),
    )
    : labelNode;
  return React.createElement("div", {
    className: "we-picker__row we-picker__slider-row" + (disabled ? " is-locked" : "") + (opts.hint ? " has-hint" : ""),
    key: key,
    "aria-disabled": disabled ? "true" : undefined,
    title: disabled && opts.disabledReason ? opts.disabledReason : undefined,
  },
    labelColumn,
    React.createElement("input", {
      className: "we-picker__slider", type: "range",
      min: String(min), max: String(max), step: String(step),
      value: String(value),
      disabled: disabled,
      // accent 填充进度：track 左段着 accent 色（macOS/Linear 式滑块质感），
      // --we-fill 由当前值算出，emit 重渲染时同步更新（拖动中由 liveFill 就地更新）。
      style: { "--we-fill": Math.max(0, Math.min(100, ((Number(value) - min) / (max - min)) * 100)) + "%" },
      // The visible label is a <span> (not a <label>), so expose it to AT.
      "aria-label": label,
      // 拖动档（第二个实参 live=true）：处理器只写值 + 应用样式，不 emit（见 commitLiveSetting）；
      // 抬手那一次由 onChange 走完整路径。
      onInput: (e) => { liveFill(e.currentTarget); onInput(Number(e.target.value), true); },
      // onChange stays as a final commit fallback (some engines only fire it
      // on release); onInput above is what makes the knob feedback instant.
      onChange: (e) => onInput(Number(e.target.value), false),
    }),
    // 右侧数值 = 当前值 + 单位。它是**回显**，
    // 真值永远在设置里；liveFill 在拖动中就地把这行文本换成同一个格式
    //（仅裸单位口径；预格式化口径见上面 readout 的说明）。
    numberEdit
      ? React.createElement("span", { className: "we-picker__hint we-picker__value" },
        React.createElement(NumberValueInput, {
          label, min, max, step, unit,
          value,
          disabled,
          title: (disabled && opts.disabledReason) || opts.valueTooltip || undefined,
          // 完整路径（第二参 false）：与滑杆抬手同一条口径 —— 写值 + emit。
          onCommit: (n) => { if (!disabled) onInput(n, false); },
        }),
        React.createElement("span", { className: "we-picker__value-unit" }, unit),
      )
      : React.createElement("span", { className: "we-picker__hint we-picker__value" }, readout(value)),
  );
}

// ── Row builders for the tabbed picker ──────────────────────────────────────
// 设置行统一语法：左「标签(+一句话说明)」、右控件；长说明走 title tooltip，
// 不再整行铺陈强调色文字 —— 面板降噪的第一步。行内文字颜色一律走主题墨色
// token（.we-picker 上的 --we-ink*），强调色只留给选中态与控件激活态。

// 行左则：标签 + 可选一句话说明。
function ctlText(label, hint, tooltip) {
  return React.createElement("div", { className: "we-picker__ctl-text" },
    React.createElement("span", {
      className: "we-picker__ctl-label",
      title: tooltip || undefined,
    }, label),
    hint ? React.createElement("span", { className: "we-picker__ctl-hint" }, hint) : null,
  );
}

// 胶囊开关：对齐 DSH 上游覆写原语 Switch 的受控语义。
// button[role=switch][aria-checked] 是唯一状态源，onChange 直接接收下一态 boolean；
// 不再用视觉隐藏的 checkbox 或合成的 e.target.checked。
function Toggle(props) {
  const checked = props.checked === true;
  return React.createElement("button", {
    type: "button",
    role: "switch",
    "aria-checked": checked,
    "aria-label": props.label,
    title: props.title,
    disabled: props.disabled === true,
    className: "we-picker__switch",
    onClick: () => {
      if (typeof props.onChange === "function") props.onChange(!checked);
    },
  },
    React.createElement("span", { className: "we-picker__switch-track", "aria-hidden": "true" },
      React.createElement("span", { className: "we-picker__switch-thumb" }),
    ),
  );
}

// 开关行：标签(+说明)在左，胶囊开关在右。
function switchRow(label, checked, onChange, opts) {
  opts = opts || {};
  return React.createElement("div", { className: "we-picker__ctl", key: opts.key },
    ctlText(label, opts.hint, opts.tooltip),
    Toggle({
      checked: checked,
      onChange: onChange,
      label: opts.ariaLabel || label,
      title: opts.tooltip,
      disabled: opts.disabled,
    }),
  );
}

// 色板行：左侧标题+说明，右侧统一圆角调色板 Dashboard 胶囊 + 跟随（如有）+ 重置按钮。
// aria-label 保持「<标签> <hex>」格式（verify 断言依赖）；opts.auto 用于
// 「跟随主题 / 跟随 / 自动」这类跟随按钮，每一条调色行均落实独立「重置」按钮。
function swatchRow(label, presets, value, onPick, opts) {
  opts = opts || {};
  const hexVal = typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : "";
  const resetTarget = opts.resetValue !== undefined ? opts.resetValue : "";
  const fallbackVal = (typeof opts.colorValue === "string" && /^#[0-9a-f]{6}$/i.test(opts.colorValue))
    ? opts.colorValue.toLowerCase()
    : (typeof resetTarget === "string" && /^#[0-9a-f]{6}$/i.test(resetTarget) ? resetTarget.toLowerCase() : "#ffffff");
  const inputVal = hexVal || fallbackVal;
  const isAtReset = String(value || "").toLowerCase() === String(resetTarget || "").toLowerCase();
  const handleReset = () => onPick(resetTarget, false);
  const resetBtn = React.createElement("button", {
    key: "reset",
    className: "we-picker__swatch we-picker__swatch--auto we-swatch-reset-btn"
      + (isAtReset ? " is-default" : ""),
    type: "button",
    disabled: isAtReset,
    title: opts.resetTitle || weT("恢复默认颜色"),
    onClick: handleReset,
    "aria-label": (opts.resetLabel || weT("重置")) + " " + label,
  }, opts.resetLabel || weT("重置"));
  const followHandler = opts.auto && opts.auto.props && typeof opts.auto.props.onClick === "function"
    ? opts.auto.props.onClick : null;
  return React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap we-swatch-row", key: opts.key },
    ctlText(label, opts.hint, opts.tooltip),
    React.createElement("div", { className: "we-picker__swatches we-swatch-actions", role: "group", "aria-label": label },
      // 0 占位兼容预设按钮集合：真实交互通过圆角调色板 Dashboard 内的预设色豆进行，此处仅保留向后兼容探针。
      Array.isArray(presets) && presets.length > 0 && React.createElement("span", {
        className: "we-cp-compat-presets",
        "aria-hidden": "true",
      }, presets.map((hex) => React.createElement("button", {
        key: hex,
        className: "we-picker__swatch" + (value === hex ? " we-picker__swatch--active" : ""),
        type: "button",
        tabIndex: -1,
        style: { background: hex },
        title: hex,
        onClick: () => onPick(hex),
        "aria-label": label + " " + hex,
      }))),
      typeof WeColorPopoverPill === "function"
        ? React.createElement(WeColorPopoverPill, {
            value: hexVal,
            displayColor: inputVal,
            label,
            emptyText: opts.emptyLabel || weT("默认"),
            presets,
            onPick,
            onFollow: followHandler,
            onReset: handleReset,
            resetLabel: opts.resetLabel || weT("重置"),
          })
        : React.createElement("label", {
            className: "we-picker__swatch-custom",
            title: weT("自定义{label}", { label: weT(label) }),
          },
            React.createElement("input", {
              type: "color",
              value: inputVal,
              onInput: (e) => onPick(e.target.value, true),
              onChange: (e) => onPick(e.target.value, false),
              title: weT("自定义{label}", { label: weT(label) }),
            }),
            React.createElement("span", { className: "we-swatch-pill-dot", style: { background: inputVal }, "aria-hidden": "true" }),
            React.createElement("span", { className: "we-picker__hint we-swatch-pill-hex" }, hexVal || (opts.emptyLabel || weT("默认"))),
          ),
      opts.auto || null,
      resetBtn,
    ),
  );
}

// ── Vinyl record (黑胶唱片) ─────────────────────────────────────────────────
// A rotating record disc showing the SELECTED wallpaper's cover as the label —
// the "CD player" presentation the author liked. Pure presentational: cover =
// the current wallpaper's preview URL (or null), playing drives the spin.
// Shown in BOTH settings layouts and in the picker modal head.
// 旋转是挂在 backdrop-filter 玻璃面上的无限动画: 页面不可见时 (后台标签/最小化)
// 它仍会驱动合成器反复重绘 backdrop。document.hidden 期间不转 — 元素此刻本来
// 就看不见, visibilitychange (apply 的 occlusion 监听 → emit) 会立刻转回来。
function vinylSpinVisible() {
  return typeof document === "undefined" || document.hidden !== true;
}
function VinylRecord(props) {
  const cover = props.cover;
  const title = props.title || weT("未选择壁纸");
  const playing = props.playing === true;
  const sm = props.sm === true;
  return React.createElement("div", {
    className: "we-vinyl" +
      (playing ? " we-vinyl--playing" : "") +
      (sm ? " we-vinyl--sm" : ""),
    title: title,
  },
    React.createElement("div", { className: "we-vinyl__cover" },
      cover
        ? React.createElement("img", {
            src: cover, alt: "", loading: "lazy",
            onError: (e) => { e.target.style.display = "none"; },
                            onLoad: (e) => { e.target.style.opacity = "1"; },
          })
        : React.createElement("span", { className: "we-vinyl__empty" }, "▦"),
    ),
    React.createElement("span", { className: "we-vinyl__hole" }),
  );
}

export {
  SliderRow, ctlText, Toggle, switchRow, swatchRow, vinylSpinVisible, VinylRecord,
};
