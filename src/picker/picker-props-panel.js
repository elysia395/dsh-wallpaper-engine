/**
 * picker-props-panel.js — 「壁纸属性」面板（WE 用户属性）的渲染器。
 *
 * 为什么单独一个文件：这块面板是选择器里**控件分支最多**的一处标记 —— 一个 ptype 一条分支
 * （`text`/`group` 分组标题、bool、color、slider、combo、file/directory、兜底文本输入），
 * 另有 `condition` 显隐与「已改」圆点。与 `WallpaperPicker` 的处理器分离之后，组件体只剩
 * 「状态 + 处理器 + 装配」，面板怎么画看这里。
 *
 * 契约（构建期由 scripts/build-client.mjs 内联进 bundle 的工厂作用域，"外部作用域" =
 * 同一 prelude / src/client.js 的顶层）：
 *   · 渲染器**只从一个参数取外界**：`(ctx)` —— 解构出 `open/token/loading/error/props/…`
 *     （对应组件侧的 `propsState.props/loading/error`）与五个回调
 *     （`ensureDefs` / `onPropInput` / `onReset` / `onImportWe` / `onImportWePreset`，
 *     对应 `loadUserPropDefs` / `onUserPropInput` / `resetUserProps` /
 *     `importUserPropsFromWe` / `importUserPropsFromWePreset`）。
 *   · ctx 由 src/client.js 在**调用点**就地组装（见那里那次 `renderPickerPropsPanel({...})`）：
 *     面板状态（开关 / token / 加载态 / 错误 / 属性表 / 实时渲染是否接管）+ 五个回调。
 *     **多传字段无害，漏传会当场 ReferenceError**（守卫会抓住）—— 刻意选的失败方式：
 *     响亮且可定位。
 *   · 面板状态与「改一个属性」的动作仍住在 src/client.js（属处理器层）：本渲染器**不写
 *     `selection`、不自己发通知**。`ensureDefs(token)` 只表达"该有属性定义了"，那次重拉的
 *     判定（token 变了且不在加载中）与调用留在处理器层。
 *   · 模块级依赖（React / weEvalCondition / weColorToHex / weHexToColor / sameUserPropValue）
 *     直接读，不经过 ctx —— 它们是常量与纯函数工具。
 *   · 本文件必须保持浏览器安全（无 import / require / Node API），且**不得有顶层可执行语句**
 *     读 client.js 的 const（会被内联到 bundle 顶部，撞 TDZ）。
 *
 * **标记等价**是这一项的验收核心：这棵子树的 class 序列（深度优先 + 深度前缀）必须
 * 逐字相同 —— 判据在 `test/verify-picker-props.mjs`（golden + 负对照 + 字面量绝对锚点），
 * 那里同时钉住每个 ptype 的控件分支、`condition` 显隐与改动落盘。
 */

  function renderPickerPropsPanel(ctx) {
    const { open, token, loading, error, props, sceneLiveActive, source, we, wePresets, ensureDefs, onPropInput, onReset, onImportWe, onImportWePreset } = ctx;
    if (!open) return null;
    // 没有 token ⇒ 不画。两个壳都不存在"开关开着却没有 token"的常态：侧栏那支由调用点的
    // 门保证（`userPropsPanelOpen() && propsAvailable`），而清掉壁纸时 `onClear` 会把开关
    // 一并收起（否则下次选一张带属性的壁纸，面板会自己弹开）。
    if (!token) return null;
    // 面板开着换了壁纸：拉当前这张的属性（判定与调用留在处理器层）
    ensureDefs(token);
    const values = {};
    for (const p of props) {
      if (p.ptype !== "text" && p.ptype !== "group") values[p.name] = p.value;
    }
    // `props` 是**上一次求值留下的那张表**（宿主是异步的）：token 与当前选中项不一致时
    // 它属于上一张壁纸 —— 那种情况下不许画出来（否则改的是这张、看到的是上一张的值）。
    const stale = Boolean(source && source.token && source.token !== token);
    // `hidden`：作者标记 `editable:false` 的条目（起留在回包里、值照常下发）
    // —— 只从面板隐藏，仍参与上面的条件求值（`values` 用全表）。
    const defs = stale ? [] : props.filter((p) => !p.hidden);
    const rows = defs
      .filter((p) => !p.condition || weEvalCondition(p.condition, values))
      .map((p) => renderUserPropRow(p, onPropInput));
    // 说明句按**成因**分开写：宿主说"没有属性"、请求还在路上、宿主答了失败、上一张的表
    // 还没换、条件全挡住 —— 这五种在界面上必须能分辨（"空面板"最容易被误读成面板坏了）。
    const note = stale
      ? weT("正在取这张壁纸的属性…")
      : loading
        ? weT("读取中…")
        : error
          ? weT(error)
          : !source || source.heard
            ? rows.length
              ? ""
              : defs.length
                ? weT("当前条件下没有可调项")
                : weT("这张壁纸没有用户属性（project.json 的 general.properties）")
            : weT("等待壁纸属性…（宿主尚未答复）");
    // 头一行：标题 · 说明 · （WE 可导入时）导入按钮 · 恢复默认。
    // 导入按钮只在真的有差异时出现（`we.count > 0`），差异数写在标题里，悬停列出将导入的项。
    const canImport = Boolean(we && we.count > 0 && onImportWe);
    // 悬停提示整句进 weT（占位符插值）：切片后的项名是数据不是文案，用 ASCII 逗号分隔。
    const weList = canImport ? we.labels.slice(0, 6).join(", ") : "";
    const weImportTitle = !canImport ? ""
      : we.labels.length > 6
        ? weT("将导入：{list} 等 {count} 项", { list: weList, count: we.count })
        : weT("将导入：{list}", { list: weList });
    // WE 里保存的命名预设：空表整块不渲染（不是空下拉）；stale（换壁纸途中，
    // propsState 还是上一张的）时也不渲染 —— 否则会把上一张的预设写进上一张的 token。
    const canPreset = Boolean(!stale && wePresets && wePresets.length && onImportWePreset);
    return React.createElement("div", { className: "we-picker__props" },
      React.createElement("div", { className: "we-picker__props-head" },
        React.createElement("span", { className: "we-picker__props-title" }, weT("壁纸属性")),
        React.createElement("span", { className: "we-picker__props-note" }, note),
        canImport && React.createElement("button", {
          className: "we-picker__btn we-picker__btn--mini", type: "button",
          onClick: onImportWe,
          title: weImportTitle,
        }, weT("从 WE 导入（{count}）", { count: we.count })),
        React.createElement("button", {
          className: "we-picker__btn we-picker__btn--mini", type: "button",
          onClick: onReset,
          disabled: !props.some((p) => p.overridden),
        }, weT("恢复默认")),
      ),
      // WE 里保存的命名预设：只在真的有预设时出现（空表整块不渲染，避免空下拉）。
      canPreset && React.createElement("select", {
        className: "we-picker__props-select we-picker__props-preset",
        value: "",
        title: weT("从 WE 预设加载"),
        onChange: (e) => {
          const raw = e && e.target ? String(e.target.value) : "";
          const i = raw === "" ? -1 : Number(raw);
          if (Number.isInteger(i) && i >= 0 && i < wePresets.length) onImportWePreset(wePresets[i]);
        },
      },
      React.createElement("option", { value: "" }, weT("从 WE 预设加载…")),
      wePresets.map((p, i) => React.createElement("option", { key: p.name + ":" + i, value: String(i) }, p.name))),
      // 实时渲染没接管时改动不会立刻可见 —— 明说，免得以为面板坏了
      !sceneLiveActive && React.createElement("div", { className: "we-picker__props-hint" },
        weT("实时渲染当前未接管（静态帧 / 兼容模式），改动会在下次实时渲染时生效。")),
      rows,
    );
  }

  // ── 按 ptype 出控件。拖动类（slider / color）的**所有**处理器都是 silent：拖动中只
  // 热更新、不重渲染。抬手/输入完成由 onPropInput 一侧判定 —— 颜色与滑块走
  // `client.js` 的尾部去抖（USER_PROPS_COMMIT_MS），文本走失焦 / 回车。
  //
  // ⚠️ 为什么不能在这里拿 React 的 `onChange` 当"抬手"：它监听的是原生 `input` 事件，
  // 对 `<input type=range|color>` 是**每格都触发**的（原生 `change` 只在原生控件提交时
  // 发一次，React 不把它映射到 onChange）。旧实现把 onChange 当抬手 ⇒ 拖动中每格
  // `emit()` 一次：全量 applyEffects（字体样式表 / 场景音频 / 强制同步样式计算）+ 整棵
  // 面板重渲染。原生色板一次拖动上百格，用户看到的就是"拖颜色异常卡顿缓慢"。
  // 现在 onChange 只用来保持受控输入（不写它 React 会把控件判成只读）且与 onInput 同
  // 一份 silent 语义；重复上报由 onUserPropInput 的同值早退吃掉。
  function renderUserPropRow(p, onPropInput) {
    if (p.ptype === "text" || p.ptype === "group") {
      return React.createElement("div", {
        key: p.name, className: "we-picker__props-section",
      }, p.text);
    }
    const label = React.createElement("span", { className: "we-picker__props-label", title: p.name },
      p.text,
      p.overridden && React.createElement("span", { className: "we-picker__props-dot", title: weT("已改（点「恢复默认」还原）") }, "•"),
    );
    let control;
    if (p.ptype === "bool") {
      control = React.createElement("input", {
        type: "checkbox", className: "we-picker__props-check",
        checked: p.value === true,
        onChange: (e) => onPropInput(p, e.target.checked, false),
      });
    } else if (p.ptype === "color") {
      const hexVal = weColorToHex(p.value);
      const defHex = p.defaultValue !== undefined ? weColorToHex(p.defaultValue) : hexVal;
      control = typeof WeColorPopoverPill === "function"
        ? React.createElement("div", { className: "we-swatch-actions" },
            React.createElement(WeColorPopoverPill, {
              value: hexVal,
              displayColor: hexVal,
              label: p.text || p.name,
              compatInputClass: "we-cp-compat-input we-picker__props-color",
              onPick: (hex) => onPropInput(p, weHexToColor(hex), true),
              onReset: p.defaultValue !== undefined ? () => onPropInput(p, p.defaultValue, false) : null,
            }),
            p.defaultValue !== undefined && React.createElement("button", {
              type: "button",
              className: "we-picker__btn we-picker__swatch--auto we-swatch-reset-btn",
              disabled: hexVal === defHex,
              onClick: () => onPropInput(p, p.defaultValue, false),
            }, weT("重置")),
          )
        : React.createElement("input", {
            type: "color", className: "we-picker__props-color",
            value: hexVal,
            onInput: (e) => onPropInput(p, weHexToColor(e.target.value), true),
            onChange: (e) => onPropInput(p, weHexToColor(e.target.value), true),
          });
    } else if (p.ptype === "slider") {
      const min = typeof p.min === "number" ? p.min : 0;
      const max = typeof p.max === "number" ? p.max : 1;
      const step = typeof p.step === "number" && p.step > 0 ? p.step : (max - min) / 100;
      const digits = typeof p.precision === "number" ? Math.max(0, Math.min(6, p.precision)) : 2;
      const shown = typeof p.value === "number" ? p.value.toFixed(digits) : String(p.value === null ? "" : p.value);
      control = React.createElement(React.Fragment, null,
        React.createElement("input", {
          type: "range", className: "we-picker__slider",
          min, max, step,
          value: typeof p.value === "number" ? p.value : min,
          onInput: (e) => onPropInput(p, Number(e.target.value), true),
          onChange: (e) => onPropInput(p, Number(e.target.value), true),
        }),
        React.createElement("span", { className: "we-picker__props-value" }, shown),
      );
    } else if (p.ptype === "combo" && Array.isArray(p.options)) {
      // 选项值可能是数字/字符串/布尔混用：用**下标**做 select 的值，回写时取回
      // 声明类型（字符串化会让壁纸里的 === / switch 失配）。
      const idx = Math.max(0, p.options.findIndex((o) => sameUserPropValue(o.value, p.value)));
      control = React.createElement("select", {
        className: "we-picker__props-select",
        value: String(idx),
        onChange: (e) => {
          const opt = p.options[Number(e.target.value)];
          if (opt) onPropInput(p, opt.value, false);
        },
      }, p.options.map((o, i) => React.createElement("option", {
        key: i, value: String(i),
      }, o.label)));
    } else if ((p.ptype === "file" || p.ptype === "directory") && Array.isArray(p.files)) {
      const cur = typeof p.value === "string" ? p.value : "";
      const list = p.files.includes(cur) || !cur ? p.files : [cur].concat(p.files);
      control = React.createElement("select", {
        className: "we-picker__props-select",
        value: cur,
        onChange: (e) => onPropInput(p, e.target.value, false),
      }, [{ label: weT("（默认）"), value: "" }].concat(list.map((f) => ({ label: f, value: f })))
        .map((o, i) => React.createElement("option", { key: i, value: o.value }, o.label)));
    } else {
      control = React.createElement("input", {
        // 这是非受控输入（defaultValue）：用户编辑过之后，只改 defaultValue 不会刷新
        // DOM 的 value。外部导入（WE 当前值 / 命名预设 / 恢复默认）会改 p.value ——
        // 让 key 跟随值，外部值变化时重挂载输入框，避免界面还显示旧文本、失焦又把它
        // 写回覆盖掉刚导入的值。输入过程中 p.value 不变，所以不会打断打字。
        key: "text:" + (typeof p.value === "string" ? p.value : ""),
        type: "text", className: "we-picker__props-text",
        defaultValue: typeof p.value === "string" ? p.value : "",
        // 文本类不做逐键热更新（每敲一下都跑一遍壁纸的属性处理太重），也**不能**拿 React
        // 的 onChange 当"输入完成" —— 它对文本输入同样是逐键触发的 input 事件。明确的
        // 提交点只有失焦与回车。
        onBlur: (e) => onPropInput(p, e.target.value, false),
        onKeyDown: (e) => {
          if (e.key === "Enter") onPropInput(p, e.target.value, false);
        },
      });
    }
    return React.createElement("div", { key: p.name, className: "we-picker__props-row" }, label, control);
  }

  export {
    renderPickerPropsPanel,
  };
