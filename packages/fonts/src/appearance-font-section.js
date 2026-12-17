/**
 * appearance-font-section.js — 外观页签第六节「全局字体」的渲染器（P-C 搬出）。
 *
 * 从 src/panel-tabs/appearance.js 按域拆出（ADR-0013/ADR-0014 子包出户）；渲染逻辑与主包版本同源。
 *
 * 跨包形状（契约 §2.1 / §2.2）：
 *   · 本文件**只画界面**：稳定零件（React / weT / switchRow / ctlText / sectionHead /
 *     moduleResetButton / 字族与主题数据表）由入口 src/client.js 从 host 的**显式键集**解构，
 *     落在同一个工厂作用域里 —— 所以这里照旧按裸名引用，不 import、不 require。
 *   · 每次渲染才存在的值与意图回调（sel / fontSet / onThemeFamily / onToggleFontSection …）
 *     仍走 ctx（主包在渲染处构造）。
 *   · 屏上顺序由入口登记的描述符决定：不写 order ⇒ 排在五个内置节之后（见 panel-tabs.js）。
 *
 * ⚠️ 归属（§6.1 = A / ADR-0013 D20）：本节只画界面。字体的**键与状态真源**在主包
 * `lib/settings-schema.js` 的 `FONTSET_KEYS` 与 `fontsets/<id>.json`；本文件不持键、
 * 不落盘、不注册 settings 段 —— 读值只走渲染 ctx 与入口解构的 host 显式键集。
 */
  // ── 字族下拉的**选项**（一处生成，四张表共用）────────────────────────────────
  // 两组：内置族键（FONT_FAMILY_LABELS，栈写死在 client.js）+ **本机字体**
  // （宿主枚举出来的族名，经 systemFontKeyOf 变成 `sys:` 族键，见 src/settings/system-fonts.js）。
  // ⚠️ 本机那一组先过 **`filterUsableSystemFonts`**：只留**本浏览器真的能匹配**的名字 ——
  //    系统列出的族名里有相当一部分（系统保留字体、同一字体的另一种写法）浏览器压根取不到，
  //    摆出来就是"选了没反应"（现场缺陷："控制台切换了字体，特殊文字还是显示成口"）。
  //    量不到时（替身 DOM / 无布局）它原样返回 ⇒ 这里不会因为"测不出来"而少给。
  //    ⚠️ 探测是**分批空闲**跑的：没测完时它返回**全量** + `pending:true`，这里照旧画全部 ——
  //    渲染期等测量（旧形态 2s 同步块）正是"打开外观页整窗冻死"的根因，宁可先列全也不阻塞。
  // 本机那一组可能为空（清单还在路上 / 取不到）—— 空组**不渲染** optgroup
  //（给一个拉不动的分组比没有这个分组更让人困惑），状态由 sysFontNote 那一行说。
  // `skipInherit`：全局字体那一行不要「默认」项（它在那里等于"不覆盖"，与「跟随 DSH」同义）。
  // `current`：**当前值**。它即使不在清单里（换了机器 / 之前选过一个本浏览器取不到的名字）
  //   也必须摆进去 —— 否则 `<select>` 会显示成第一项（「跟随」）而值其实还存着，界面在撒谎。
  function familyOptions(sel, opts) {
    const o = opts || {};
    const builtin = o.skipInherit
      ? FONT_FAMILY_LABELS.filter((f) => f.v !== "inherit") : FONT_FAMILY_LABELS;
    const nodes = builtin.map((f) => React.createElement("option", { key: f.v, value: f.v }, f.label));
    const sys = filterUsableSystemFonts(sel.systemFonts).fonts
      .map((name) => ({ v: systemFontKeyOf(name), label: name }))
      .filter((x) => x.v);
    // ⚠️ 局部名不叫 `current`：那是本仓 `MUTABLE_ALIASES` 里的一员（picker 的 ctx 别名），
    //    `verify-client` 的"渲染器不得改写别名"判据会把这个**声明**误认成赋值。
    const curKey = typeof o.current === "string" ? o.current : "";
    if (curKey && !builtin.some((f) => f.v === curKey) && !sys.some((x) => x.v === curKey)) {
      const name = systemFontNameOf(curKey);
      if (name) sys.unshift({ v: curKey, label: name });
    }
    if (sys.length) {
      nodes.push(React.createElement("optgroup", { key: "__sys", label: weT("本机字体") },
        sys.map((x) => React.createElement("option", { key: x.v, value: x.v }, x.label))));
    }
    return nodes;
  }

  /**
   * 本机字体那一组的**状态行**（空串 = 没什么要说的）。
   * 四种要说话的情形都是"用户会以为坏了"的：还在扫、取不到、**按文件名推测**出来的清单、
   * 以及**有名字被本浏览器过滤掉** —— 最后这种必须说：否则用户找 `Apple Color Emoji` 找不到，
   * 只会以为清单又漏了，而真相是这个名字在本浏览器里取不到。
   */
  function sysFontNote(sel) {
    if (sel.systemFontsLoading) return weT("正在读取本机字体…");
    if (sel.systemFontsError) return weT("本机字体读不到：{why}", { why: sel.systemFontsError });
    const probe = filterUsableSystemFonts(sel.systemFonts);
    // 探测是**分批空闲**跑的（渲染期同步量 257 个族 = 2s 冻死整窗）⇒ 没测完时先摆全部名字，
    // 这一行照实说"还在校验"。测完 emit 一次，这里自动换成"已略过 N 个"或空串。
    if (probe.pending) return weT("正在校验本机字体…");
    if (sel.systemFontsApproximate && (sel.systemFonts || []).length) {
      return weT("本机字体是按文件名推测的（没拿到系统字体清单）");
    }
    if (probe.skipped > 0) {
      return weT("已略过 {count} 个本浏览器取不到的字体名（选了也不会生效）", { count: probe.skipped });
    }
    return "";
  }

  /** 本机字体那一组的「重新扫描」（刚装完字体时的出路；在途时禁用）。 */
  function sysFontRefresh(sel, onRefresh) {
    return React.createElement("button", {
      key: "sys-font-refresh",
      type: "button",
      className: "we-picker__chip",
      disabled: sel.systemFontsLoading === true,
      onClick: () => onRefresh(),
      title: weT("重新读取本机已安装的字体（装了新字体之后用）"),
    }, weT("重新扫描"));
  }

  // ── 全局 / 终端字体两行 + 本机字体状态行 ──
  function renderFontGlobalFamily(sel, onGlobalFamily, onComponentFamily, onRefreshSystemFonts) {
    return React.createElement(React.Fragment, null,
    // ── 全局字体 / 终端字体：本机字体的两个入口 ──────────────────────────────
    // 两行一个形状。**全局**是"默认"不是"强制"：角色表与组件表里单独设过的仍以那里为准
    // （解析在 src/font/typography.js 的 buildTypePayload —— 角色没设才落到全局）。
    // **终端**写的就是「高级字体设置 → 终端」那一行的同一个键
    // （`componentFonts.terminal.family`）：两处是同一个值的两个入口，不会漂。
    React.createElement("div", { className: "we-picker__ctl", key: "global-family" },
      ctlText(weT("默认字体"), weT("整套界面的默认字族（全局）；角色 / 组件里单独设过的仍以那里为准")),
      React.createElement("select", {
        value: sanitizeFamilyKey(sel.globalFamily),
        style: { width: "150px" },
        onChange: (e) => onGlobalFamily(e.target.value),
        title: weT("整套界面（含角色表覆盖不到的文字）的默认字体；任意角色 / 组件单独设了字族，那里优先"),
      },
        React.createElement("option", { value: "" }, weT("跟随 DSH")),
        familyOptions(sel, { skipInherit: true, current: sanitizeFamilyKey(sel.globalFamily) }),
      ),
    ),
    React.createElement("div", { className: "we-picker__ctl", key: "terminal-family" },
      ctlText(weT("终端字体"), weT("对话里的终端块 + 侧栏终端面板（dsh-ssh）；与「高级字体设置 → 终端」同一项")),
      React.createElement("select", {
        value: fontFamilyKeyOf((sel.componentFonts.terminal || {}).family),
        style: { width: "150px" },
        onChange: (e) => onComponentFamily("terminal", e.target.value),
        title: weT("终端字体：① 对话里的终端块（走官方 --dsl-terminal-font 钩子）② 侧栏 / SSH 终端面板（走 dsh-ssh 给皮肤留的 --dsh-ssh-terminal-font 钩子）；「跟随」= 都不覆盖，各用它们自己的默认。⚠️ 若在 dsh-ssh 的设置里填过 terminalFontFamily，那个值优先级更高"),
      },
        React.createElement("option", { value: "" }, weT("跟随")),
        familyOptions(sel, { current: fontFamilyKeyOf((sel.componentFonts.terminal || {}).family) }),
      ),
    ),
    // 「本机字体」那一组的状态行 + 重新扫描：在途 / 取不到 / 按文件名推测都要说出来
    //（后两种用户会以为坏了；推测那种不说的话，用户会以为系统里真有那个族名）。
    React.createElement("div", { className: "we-picker__row", key: "sys-font-note" },
      React.createElement("span", { className: "we-picker__hint" }, sysFontNote(sel)),
      sysFontRefresh(sel, onRefreshSystemFonts),
    ),
    );
  }

  // ── 文字颜色角色：逐角色上色 + 深色单独设置 ──
  function renderFontColorRoles(sel, officialColorOf, onThemeDarkSeparate, onThemeColor, onThemeColorClear) {
    return React.createElement(React.Fragment, null,
    // 分角色上色 —— 每个角色独立放开（不把四个角色压成同一个色而压平 DSH 的四级层次），
    // 留空 = 跟随原生。经 theme 令牌层生效：body 内联、免 !important、{light,dark} 随配色自动换值。
    React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap" },
      ctlText(weT("文字颜色角色"), weT("未设置 = 用 DSH 默认色（色块显示当前值）")),
    ),
    switchRow(weT("深色单独设置"), sel.themeDarkSeparate, (e) => onThemeDarkSeparate(e.target.checked), {
      tooltip: weT("关闭时一个颜色同时用于浅色与深色两套（内部仍存两套值）；开启后浅色/深色分别设置"),
    }),
    THEME_COLOR_ROLES.map((role) => {
      const v = sel.themeColors[role.id] || { light: "", dark: "" };
      return React.createElement("div", { className: "we-picker__ctl", key: role.id },
        ctlText(role.label),
        typeof WeColorPopoverPill === "function"
          ? React.createElement(WeColorPopoverPill, {
              value: v.light,
              displayColor: v.light || officialColorOf(role.tokens) || "#ffffff",
              label: role.label,
              emptyText: officialColorOf(role.tokens) || weT("跟随"),
              inputTitle: weT("{role} · 浅色配色", { role: weT(role.label) }),
              onPick: (hex) => onThemeColor(role.id, "light", hex, sel.themeDarkSeparate),
              onFollow: () => onThemeColorClear(role.id, "light"),
              onReset: () => onThemeColorClear(role.id, "light"),
            })
          : React.createElement("label", { className: "we-picker__swatch-custom" },
              React.createElement("input", {
                type: "color",
                value: v.light || officialColorOf(role.tokens) || "#ffffff",
                onInput: (e) => onThemeColor(role.id, "light", e.target.value, sel.themeDarkSeparate),
                onChange: (e) => onThemeColor(role.id, "light", e.target.value, sel.themeDarkSeparate),
                title: weT("{role} · 浅色配色", { role: weT(role.label) }),
              }),
              React.createElement("span", { className: "we-picker__hint we-picker__value" },
                v.light ? weT("浅 {color}", { color: v.light }) : (officialColorOf(role.tokens) || weT("跟随"))),
            ),
        sel.themeDarkSeparate && (typeof WeColorPopoverPill === "function"
          ? React.createElement(WeColorPopoverPill, {
              value: v.dark,
              displayColor: v.dark || officialColorOf(role.tokens) || "#000000",
              label: role.label,
              emptyText: officialColorOf(role.tokens) || weT("跟随"),
              inputTitle: weT("{role} · 深色配色", { role: weT(role.label) }),
              onPick: (hex) => onThemeColor(role.id, "dark", hex, true),
              onFollow: () => onThemeColorClear(role.id, "dark"),
              onReset: () => onThemeColorClear(role.id, "dark"),
            })
          : React.createElement("label", { className: "we-picker__swatch-custom" },
              React.createElement("input", {
                type: "color",
                value: v.dark || officialColorOf(role.tokens) || "#000000",
                onInput: (e) => onThemeColor(role.id, "dark", e.target.value, true),
                onChange: (e) => onThemeColor(role.id, "dark", e.target.value, true),
                title: weT("{role} · 深色配色", { role: weT(role.label) }),
              }),
              React.createElement("span", { className: "we-picker__hint we-picker__value" },
                v.dark ? weT("深 {color}", { color: v.dark }) : (officialColorOf(role.tokens) || weT("跟随"))),
            )),
        (v.light || v.dark) && React.createElement("button", {
          type: "button",
          className: "we-picker__chip",
          onClick: () => onThemeColorClear(role.id),
          title: weT("清除该角色，回到原生层次"),
        }, weT("清除")),
      );
    }),
    );
  }

  // ── 排版角色（F2/G4）：字号 / 字重 / 字族表 ──
  function renderFontTypeRoles(sel, typeRoles, onThemeTypeOnly, onThemeSize, onThemeWeight, onThemeFamily) {
    return React.createElement(React.Fragment, null,
    // F2/G4：排版角色（**绝对字号**）。字号用绝对值、默认值可见 ——
    // 未填时输入框显示 DSH 官方字号（角色表的 defaultPx），清空即回它。
    // 已确认接受的副作用：设过绝对值的角色不再随 DSH「通用 → 字号」缩放（未设的照旧跟随）；
    // 行高一律沿用 DSH 的令牌，不随绝对值缩放。我们始终**不写** --dsh-content-font-size（红线 3）。
    React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap" },
      ctlText(weT("排版角色"), weT("字号 px；留空 = 不改（字号/字重显示 DSH 当前值，字族选「跟随」）")),
    ),
    switchRow(weT("只看改过的"), sel.themeTypeOnly, (e) => onThemeTypeOnly(e.target.checked), {
      tooltip: weT("只列出改过字号/字重/字族的角色，便于收尾核对"),
    }),
    // 表格化：表头放「字号 / 字重 / 字体」，一行一个角色 —— 三项在固定列上对齐，
    // 比每行重复三个无标签控件好扫读（颜色角色那张形状不同，仍用行式）。
    // 「只看改过的」**默认开** ⇒ 一行都没改过时表是空的：那种"空表"必须有话说，
    // 否则看着像坏了（这也是把默认值翻成开之后必须同时补的一件事）。
    typeRoles.length === 0
      ? React.createElement("div", { className: "we-picker__hint" },
        weT("没有改过的角色 —— 「只看改过的」正开着（共 {count} 个角色）。关掉它就能看到全部。", { count: THEME_TYPE_ROLES.length }))
      : null,
    React.createElement("table", { className: "we-picker__font-table" },
      React.createElement("thead", null,
        React.createElement("tr", null,
          React.createElement("th", null, weT("角色")),
          React.createElement("th", null, weT("字号")),
          React.createElement("th", null, weT("字重")),
          React.createElement("th", null, weT("字体")),
        ),
      ),
      React.createElement("tbody", null,
    typeRoles
      .map((role) => {
        const size = sel.themeSize[role.id];
        return React.createElement("tr", { key: role.id },
          React.createElement("td", null, ctlText(role.label)),
          React.createElement("td", null, React.createElement("input", {
            type: "number",
            value: size === undefined ? role.defaultPx : size,
            min: THEME_SIZE_MIN,
            max: THEME_SIZE_MAX,
            step: 1,
            style: { width: "46px" },
            onChange: (e) => onThemeSize(role.id, e.target.value),
            title: weT("{role}：字号 px（清空即回 DSH 默认 {px}px）", { role: weT(role.label), px: role.defaultPx }),
          })),
          React.createElement("td", null, React.createElement("input", {
            type: "number",
            value: sel.themeWeight[role.id] === undefined
              ? (role.prefix ? Number(role.prefix) : 400)
              : sel.themeWeight[role.id],
            min: 100,
            max: 900,
            step: 100,
            style: { width: "54px" },
            onChange: (e) => onThemeWeight(role.id, e.target.value),
            title: weT("{role}：字重 100–900（清空即回默认）", { role: weT(role.label) }),
          })),
          React.createElement("td", null, React.createElement("select", {
            value: sel.themeFamily[role.id] === undefined ? "" : sel.themeFamily[role.id],
            style: { width: "92px" },
            onChange: (e) => onThemeFamily(role.id, e.target.value),
            title: weT("{role}：字族（跟随 = 不覆盖，用 DSH 该角色的字族）", { role: weT(role.label) }),
          },
            React.createElement("option", { value: "" }, weT("跟随")),
            familyOptions(sel, { current: sel.themeFamily[role.id] || "" }),
          )),
        );
      }),
      ),
    ),
    );
  }

  // ── 组件字体（G3/G4，高级）：按组件细化表 ──
  function renderFontComponents(sel, onFontAdvanced, onComponentFont, onComponentFamily) {
    return React.createElement(React.Fragment, null,
    // G3/G4：组件字体 —— 属"高级"，收进本区内的「高级字体设置」子分支
    //（是"字体"的子分支，**不是**「高级」页签）。三条来自静态分析的纪律：
    //   ① 命中靠启动自探测（未命中的组件整条不生效，改名即降级、不误伤）；
    //   ② 代码块/终端的字体来自后代 `font:` 简写 ⇒ 只有官方 `--dsl-*` 钩子这条腿有效；
    //   ③ 不填 = 不生成规则（DSH 官方值）。
    switchRow(weT("高级字体设置"), sel.fontAdvanced, (e) => onFontAdvanced(e.target.checked), {
      tooltip: weT("按组件细化（模块前缀通道 + 官方 --dsl-* 钩子）：只对探测到的组件生效；不填即用 DSH 默认值"),
    }),
    sel.fontAdvanced && React.createElement(React.Fragment, null,
      React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap" },
        ctlText(weT("组件字体"), weT("未填时显示该组件当前的 DSH 默认值（— = 此刻不在页面上）；清空即回默认")),
      ),
      // 表格化：与「排版角色」表同构 —— 表头放「字号 / 字重 / 字体」，一行一个组件。
      React.createElement("table", { className: "we-picker__font-table" },
        React.createElement("thead", null,
          React.createElement("tr", null,
            React.createElement("th", null, weT("组件")),
            React.createElement("th", null, weT("字号")),
            React.createElement("th", null, weT("字重")),
            React.createElement("th", null, weT("字体")),
          ),
        ),
        React.createElement("tbody", null,
      COMPONENT_FONT_TARGETS.map((target) => {
        const c = sel.componentFonts[target.id] || {};
        // 未填时**直接显示 DSH 当前默认值**（启动自探测时顺带读回的 computed 值）。
        const d = (typeof componentFontDefaults === "function"
          ? componentFontDefaults()[target.id] : null) || {};
        const famKey = fontFamilyKeyOf(c.family);
        return React.createElement("tr", { key: target.id },
          React.createElement("td", null, ctlText(weT(target.label), weT("{group} · 走 {route}", { group: weT(target.group), route: target.route }))),
          React.createElement("td", null, React.createElement("input", {
            type: "number",
            value: c.size === undefined ? (d.size || "") : c.size,
            placeholder: d.size ? "" : "—",
            min: 6,
            max: 40,
            style: { width: "44px" },
            onChange: (e) => onComponentFont(target.id, "size", e.target.value),
            title: weT("{target}：字号 px（清空即回 DSH 默认{suffix}）", { target: weT(target.label), suffix: d.size ? " " + d.size + "px" : "" }),
          })),
          React.createElement("td", null, React.createElement("input", {
            type: "number",
            value: c.weight === undefined ? (d.weight || "") : c.weight,
            placeholder: d.weight ? "" : "—",
            min: 100,
            max: 900,
            step: 100,
            style: { width: "54px" },
            onChange: (e) => onComponentFont(target.id, "weight", e.target.value),
            title: weT("{target}：字重 100–900（清空即回 DSH 默认{suffix}）", { target: weT(target.label), suffix: d.weight ? " " + d.weight : "" }),
          })),
          React.createElement("td", null, React.createElement("select", {
            value: famKey,
            style: { width: "96px" },
            onChange: (e) => onComponentFamily(target.id, e.target.value),
            title: weT("{target}：字体族（跟随 = 不覆盖，用 DSH 默认）", { target: weT(target.label) }),
          },
            React.createElement("option", { value: "" }, weT("跟随")),
            familyOptions(sel, { current: famKey }),
          )),
        );
      }),
        ),
      ),
    ),
    );
  }

  // ── 字体集预设：总开关 + 编辑器 ──
  function renderFontSet(fontSet) {
    return React.createElement(React.Fragment, null,
    // 字重**没有全局值**（一个全局值会把 DSH 的粗细层次压成一档）：按角色（下面「排版角色」
    // 每行一个输入框）与按组件（「高级字体设置」里每组件一项）细化，都能填任意值；
    // 留空 /「恢复默认」即回 DSH 官方字重。
    // 字族同样无全局值：按角色（「排版角色」每行的字族下拉）与按组件（「高级字体设置」里每项
    // 的下拉）设置 —— 全局字族只经 body 继承，既压平 DSH 的字体栈层次，又够不到用 `font:` 简写的标题/表格/代码。
    // ── 字体集（**「字体自定义」的附属**）：总开关管"要不要自定义"，这里管"用哪一整套"。
    //    放在 `sel.fontCustom` 这一支**里面** —— 关掉自定义就整块收起（那时这一整套并不
    //    生效，摆出来只会让人以为它在起作用）。
    switchRow(weT("字体集预设"), fontSet.open, (e) => fontSet.onOpen(e.target.checked), {
      tooltip: weT("预设 = 一整套字体外观；改动只落到当前这一套，随时可以恢复原样"),
    }),
    fontSet.open && renderFontSetEditor(fontSet),
    );
  }

  // ── 字体预览栈解析（严格对齐 src/client.js 的 FONT_FAMILY_STACKS 全量内置键 + sys: 本机字体）──
  function resolvePreviewFontStack(key, kind) {
    const fallbackSans = 'var(--we-host-font-family, system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif)';
    const fallbackMono = 'ui-monospace, "Cascadia Mono", Consolas, "Courier New", Menlo, monospace';
    const k = String(key || "").trim();
    if (!k || k === "inherit") return kind === "mono" ? fallbackMono : fallbackSans;
    const builtinMap = {
      "Microsoft YaHei": '"Microsoft YaHei", sans-serif',
      KaiTi: 'KaiTi, "Kaiti SC", serif',
      SimSun: 'SimSun, "Songti SC", serif',
      SimHei: 'SimHei, "Heiti SC", sans-serif',
      STXingkai: '"STXingkai", "Xingkai SC", KaiTi, serif',
      monospace: fallbackMono,
    };
    if (builtinMap[k]) return builtinMap[k] + ", " + (kind === "mono" ? fallbackMono : fallbackSans);
    const sysName = systemFontNameOf(k);
    if (sysName) {
      const escaped = sysName.replace(/"/g, '\\"');
      return '"' + escaped + '", ' + (kind === "mono" ? fallbackMono : fallbackSans);
    }
    return kind === "mono" ? fallbackMono : fallbackSans;
  }

  function renderPrismuxTieredColorsCard(ctx) {
    const {
      sel, officialColorOf, onThemeColor, onThemeColorClear, onThemeDarkSeparate,
      onToggleFontCustom, typoPolarity, onTypoPolarity,
    } = ctx;
    const separate = sel.themeDarkSeparate === true;
    const pol = separate ? (typoPolarity === "light" ? "light" : "dark") : "dark";
    const roleMetaMap = {
      primary: { note: weT("正文与面板标题"), sample: weT("正文"), lightDef: "#0f172a", darkDef: "#f8fafc" },
      secondary: { note: weT("副标题与列表项"), sample: weT("次要"), lightDef: "#334155", darkDef: "#cbd5e1" },
      tertiary: { note: weT("辅助说明与占位符"), sample: weT("弱化"), lightDef: "#64748b", darkDef: "#94a3b8" },
      caption: { note: weT("角标与注释小字"), sample: weT("小字"), lightDef: "#64748b", darkDef: "#94a3b8" },
      dimmed: { note: weT("禁用态弱化文字"), sample: weT("禁用"), lightDef: "#94a3b8", darkDef: "#64748b" },
    };
    const rows = THEME_COLOR_ROLES.map((role) => {
      const m = roleMetaMap[role.id] || { note: "", sample: role.label, lightDef: "#334155", darkDef: "#cbd5e1" };
      return {
        id: role.id,
        label: role.label,
        tokens: role.tokens,
        note: m.note,
        sample: m.sample,
        lightDef: m.lightDef,
        darkDef: m.darkDef,
        fallback: pol === "light" ? m.lightDef : m.darkDef,
      };
    });
    const readVal = (id) => {
      const pair = sel.themeColors && sel.themeColors[id];
      if (!pair) return "";
      if (!separate) return (typeof pair.light === "string" && pair.light) ? pair.light : "";
      return (typeof pair[pol] === "string" && pair[pol]) ? pair[pol] : "";
    };
    const pickColor = (id, hex) => {
      if (!sel.fontCustom && typeof onToggleFontCustom === "function") onToggleFontCustom(true);
      onThemeColor(id, separate ? pol : "light", hex, separate);
    };
    const clearColor = (id) => {
      if (separate && typeof onThemeColor === "function") {
        // 只清当前极性时写回合法的官方色，保持 light/dark 成对；否则半个空值会让
        // 整个角色的另一极性自定义色在落盘/生效时一起被丢弃。
        const row = rows.find((r) => r.id === id);
        onThemeColor(id, pol, (row && row.fallback) || (pol === "light" ? "#334155" : "#cbd5e1"), true);
      }
      else if (typeof onThemeColorClear === "function") onThemeColorClear(id);
    };
    const resetGroup = () => {
      for (let i = 0; i < rows.length; i++) clearColor(rows[i].id);
    };
    const hasAny = rows.some((r) => {
      const pair = sel.themeColors && sel.themeColors[r.id];
      if (!pair) return false;
      return (typeof pair.light === "string" && Boolean(pair.light)) || (typeof pair.dark === "string" && Boolean(pair.dark));
    });

    return React.createElement("div", { className: "we-picker__section we-typo-card", key: "pmx-typo-colors" },
      React.createElement("div", { className: "we-picker__section-head" },
        React.createElement("span", { className: "we-picker__section-label" }, weT("文字颜色")),
        React.createElement("div", { className: "we-typo-head-right" },
          separate && React.createElement("div", { className: "we-picker__seg we-typo-pol-seg", role: "group", "aria-label": weT("切换浅色或深色文字配色组") },
            React.createElement("button", {
              type: "button",
              className: "we-picker__btn we-picker__rate" + (pol === "light" ? " we-picker__rate--active" : ""),
              "aria-pressed": pol === "light" ? "true" : "false",
              onClick: () => {
                if (typeof onTypoPolarity === "function") onTypoPolarity("light");
              },
            }, weT("浅色组")),
            React.createElement("button", {
              type: "button",
              className: "we-picker__btn we-picker__rate" + (pol === "dark" ? " we-picker__rate--active" : ""),
              "aria-pressed": pol === "dark" ? "true" : "false",
              onClick: () => {
                if (typeof onTypoPolarity === "function") onTypoPolarity("dark");
              },
            }, weT("深色组")),
          ),
          hasAny && React.createElement("button", {
            type: "button",
            className: "we-picker__btn we-typo-clear",
            onClick: resetGroup,
          }, weT("全部重置")),
        ),
      ),
      switchRow(weT("深色单独设置"), separate, (e) => onThemeDarkSeparate(e.target.checked), {
        key: "typo-dark-separate",
        hint: weT("开启后浅色与深色分别保存 5 级字色，关闭时共用同一组"),
        tooltip: weT("关闭时一个颜色同时用于浅色与深色两套（内部仍存两套值）；开启后浅色/深色分别设置"),
      }),
      // ── 紧凑单行色阶实时预览条──
      React.createElement("div", { className: "we-typo-color-strip", "data-preview-polarity": pol },
        rows.map((r) => React.createElement("span", {
          key: "sample-" + r.id,
          className: "we-typo-color-sample is-" + r.id,
          style: { color: readVal(r.id) || r.fallback },
        }, r.sample)),
      ),
      React.createElement("div", { className: "we-typo-color-list" },
        rows.map((r) => {
          const val = readVal(r.id);
          const official = typeof officialColorOf === "function" ? officialColorOf(r.tokens) : "";
          const swatchColor = val || official || r.fallback;
          return React.createElement("div", { className: "we-typo-color-row", key: r.id },
            React.createElement("div", { className: "we-typo-color-info" },
              React.createElement("span", { className: "we-typo-color-lbl" }, r.label),
              React.createElement("span", { className: "we-typo-color-sub" }, r.note),
            ),
            React.createElement("div", { className: "we-typo-color-actions" },
              typeof WeColorPopoverPill === "function"
                ? React.createElement(WeColorPopoverPill, {
                    value: val,
                    displayColor: /^#[0-9a-f]{6}$/i.test(swatchColor) ? swatchColor : r.fallback,
                    label: r.label,
                    emptyText: weT("默认"),
                    pillClass: "we-typo-pill",
                    onPick: (hex) => pickColor(r.id, hex),
                    onFollow: () => clearColor(r.id),
                    onReset: () => clearColor(r.id),
                  })
                : React.createElement("label", { className: "we-typo-pill", title: r.label },
                    React.createElement("input", {
                      type: "color",
                      className: "we-typo-color-input",
                      value: /^#[0-9a-f]{6}$/i.test(swatchColor) ? swatchColor : r.fallback,
                      onInput: (e) => pickColor(r.id, e.target.value),
                      onChange: (e) => pickColor(r.id, e.target.value),
                    }),
                    React.createElement("span", { className: "we-typo-dot", style: { background: swatchColor }, "aria-hidden": "true" }),
                    React.createElement("span", { className: "we-typo-hex" }, val || weT("默认")),
                  ),
              React.createElement("button", {
                type: "button",
                className: "we-picker__btn we-typo-clear",
                disabled: !val,
                onClick: () => clearColor(r.id),
              }, weT("重置")),
            ),
          );
        }),
      ),
    );
  }

  function renderPrismuxTypographyCoreCard(ctx) {
    const {
      sel, onGlobalFamily, onComponentFamily, onComponentFont, onThemeSize,
      onToggleFontCustom, onTextShadow, onFontResetAll, onFontAdvanced, onRefreshSystemFonts,
      codeWrap, onCodeWrap,
    } = ctx;
    const customOn = sel.fontCustom === true;
    const uiFamilyKey = sanitizeFamilyKey(sel.globalFamily);
    const uiSizeRaw = sel.themeSize && sel.themeSize["markdown-base"];
    const uiSizePx = (customOn && uiSizeRaw !== undefined) ? Number(uiSizeRaw) : 14;
    const termConf = (sel.componentFonts && sel.componentFonts.terminal) || {};
    const monoFamilyKey = fontFamilyKeyOf(termConf.family);
    const monoSizePx = (customOn && termConf.size !== undefined) ? Number(termConf.size) : 13;
    const uiFontCss = resolvePreviewFontStack(customOn ? uiFamilyKey : "", "sans");
    const monoFontCss = resolvePreviewFontStack(customOn ? monoFamilyKey : "", "mono");
    const primaryPair = customOn && sel.themeColors && sel.themeColors.primary;
    const previewColor = (primaryPair && (primaryPair.dark || primaryPair.light)) || "";
    const previewShadow = sel.textShadow === true ? "0 1px 3px rgba(0, 0, 0, 0.72), 0 0 1px rgba(0, 0, 0, 0.9)" : "none";
    const wrapOn = codeWrap !== false;
    const uiSizeChoices = [12, 13, 14, 15, 16, 17, 18, 20];
    const monoSizeChoices = [11, 12, 13, 14, 15, 16, 18];
    const noteLine = sysFontNote(sel);
    const ensureCustom = () => {
      if (!sel.fontCustom && typeof onToggleFontCustom === "function") onToggleFontCustom(true);
    };
    const handleUiFamily = (val) => {
      ensureCustom();
      onGlobalFamily(val);
    };
    const handleUiSize = (val) => {
      ensureCustom();
      onThemeSize("markdown-base", val);
    };
    const handleMonoFamily = (val) => {
      ensureCustom();
      if (!sel.fontAdvanced && typeof onFontAdvanced === "function") onFontAdvanced(true);
      onComponentFamily("terminal", val);
      onComponentFamily("codeBlock", val);
    };
    const handleMonoSize = (val) => {
      ensureCustom();
      if (!sel.fontAdvanced && typeof onFontAdvanced === "function") onFontAdvanced(true);
      onComponentFont("terminal", "size", val);
      onComponentFont("codeBlock", "size", val);
    };

    return React.createElement("div", { className: "we-picker__section we-typo-studio", key: "pmx-typo-core" },
      React.createElement("div", { className: "we-picker__section-head" },
        React.createElement("span", { className: "we-picker__section-label" }, weT("字体与可读性")),
        React.createElement("div", { className: "we-typo-head-right" },
          React.createElement("button", {
            type: "button",
            className: "we-picker__btn we-typo-rescan-btn",
            disabled: sel.systemFontsLoading === true,
            onClick: () => onRefreshSystemFonts(),
            title: weT("重新读取本机已安装的字体（装了新字体之后用）"),
          }, sel.systemFontsLoading === true ? weT("扫描中…") : weT("重新扫描")),
          sel.fontCustom && React.createElement("button", {
            type: "button",
            className: "we-picker__btn we-typo-clear",
            onClick: onFontResetAll,
            title: weT("清空所有字体自定义项（颜色角色 / 排版 / 字重 / 字族 / 组件字体），回到 DSH 默认"),
          }, weT("恢复默认")),
        ),
      ),
      switchRow(weT("字体自定义"), sel.fontCustom, (e) => onToggleFontCustom(e.target.checked), {
        key: "typo-font-custom",
        hint: weT("关闭即恢复 DSH 原生字体与字色；调整下方任意项会自动开启"),
        tooltip: weT("关闭后恢复 dsh 默认字体外观；开启后可调颜色角色、排版角色（字号/字重/字族）与组件字体"),
      }),
      switchRow(weT("文字阴影"), sel.textShadow === true, (e) => onTextShadow(e.target.checked), {
        key: "text-shadow",
        hint: weT("给壁纸上的正文加一层文字阴影，提升可读性"),
        tooltip: weT("给壁纸上的正文加一层文字阴影（类似桌面图标标签的做法），提升动态壁纸下的可读性；只作用于对话正文，代码块 / 表格 / 气泡 / 输入卡不加"),
      }),
      React.createElement("div", { className: "we-typo-core-rows" },
        React.createElement("div", { className: "we-typo-block-head" },
          React.createElement("div", { className: "we-typo-color-info" },
            React.createElement("span", { className: "we-typo-color-lbl" }, weT("默认字体")),
            React.createElement("span", { className: "we-typo-color-sub" }, weT("界面与对话正文")),
          ),
          React.createElement("div", { className: "we-typo-selects" },
            React.createElement("select", {
              className: "we-picker__select we-typo-family-sel",
              value: uiFamilyKey,
              "aria-label": weT("默认字体"),
              onChange: (e) => handleUiFamily(e.target.value),
            },
              React.createElement("option", { value: "" }, weT("跟随 DSH")),
              familyOptions(sel, { skipInherit: true, current: uiFamilyKey }),
            ),
            React.createElement("select", {
              className: "we-picker__select we-typo-size-sel",
              value: uiSizeRaw === undefined ? "" : String(uiSizeRaw),
              "aria-label": weT("界面字号"),
              onChange: (e) => handleUiSize(e.target.value),
            },
              React.createElement("option", { value: "" }, weT("默认 14 px")),
              uiSizeChoices.map((px) => React.createElement("option", { key: px, value: String(px) }, px + " px")),
            ),
          ),
        ),
        React.createElement("div", { className: "we-typo-block-head" },
          React.createElement("div", { className: "we-typo-color-info" },
            React.createElement("span", { className: "we-typo-color-lbl" }, weT("等宽与终端")),
            React.createElement("span", { className: "we-typo-color-sub" }, weT("代码块、差异与终端面板")),
          ),
          React.createElement("div", { className: "we-typo-selects" },
            React.createElement("select", {
              className: "we-picker__select we-typo-family-sel",
              value: monoFamilyKey,
              "aria-label": weT("终端字体"),
              onChange: (e) => handleMonoFamily(e.target.value),
            },
              React.createElement("option", { value: "" }, weT("跟随")),
              familyOptions(sel, { current: monoFamilyKey }),
            ),
            React.createElement("select", {
              className: "we-picker__select we-typo-size-sel",
              value: termConf.size === undefined ? "" : String(termConf.size),
              "aria-label": weT("等宽字号"),
              onChange: (e) => handleMonoSize(e.target.value),
            },
              React.createElement("option", { value: "" }, weT("默认 13 px")),
              monoSizeChoices.map((px) => React.createElement("option", { key: px, value: String(px) }, px + " px")),
            ),
          ),
        ),
      ),
      switchRow(weT("代码块自动换行"), wrapOn, (e) => typeof onCodeWrap === "function" && onCodeWrap(e.target.checked), {
        key: "typo-code-wrap",
        hint: weT("代码块与文件预览长行自动折行"),
      }),
      // ── 极简两行实时字体样本（同步响应默认字体/等宽字体/字号/文字阴影/正文色/自动换行）──
      React.createElement("div", { className: "we-typo-specimen" },
        React.createElement("div", {
          className: "we-typo-specimen-ui",
          style: {
            fontFamily: uiFontCss,
            fontSize: Math.max(12, Math.min(20, uiSizePx)) + "px",
            color: previewColor || undefined,
            textShadow: previewShadow,
          },
        }, weT("正文实时预览 · 清晰层次与高可读排版 Aa 123")),
        React.createElement("div", {
          className: "we-typo-specimen-mono" + (wrapOn ? " is-wrap" : ""),
          style: { fontFamily: monoFontCss, fontSize: Math.max(11, Math.min(18, monoSizePx)) + "px" },
        }, 'const typography = { family: "' + (customOn && monoFamilyKey ? (systemFontNameOf(monoFamilyKey) || monoFamilyKey) : "default") + '", size: "' + monoSizePx + 'px", wrap: ' + String(wrapOn) + ' }; // 0O 1lI -> =>'),
      ),
      noteLine && React.createElement("div", { className: "we-picker__hint" }, noteLine),
    );
  }

  function renderAppearanceFontSection(ctx) {
    const { officialColorOf, onComponentFamily, onComponentFont, onFontAdvanced, onFontResetAll, onGlobalFamily, onRefreshSystemFonts, onResetModule, onThemeColor, onThemeColorClear, onThemeDarkSeparate, onThemeFamily, onThemeSize, onThemeTypeOnly, onThemeWeight, onToggleFontCustom, onTextShadow, fontOpen, onToggleFontSection, fontSet, sel, tabbedAppearance } = ctx;
    const typeRoles = THEME_TYPE_ROLES.filter((role) => !sel.themeTypeOnly
      || sel.themeSize[role.id] !== undefined
      || sel.themeWeight[role.id] !== undefined
      || sel.themeFamily[role.id] !== undefined);
    const open = tabbedAppearance === true || fontOpen === true;
    if (tabbedAppearance === true) {
      return React.createElement(React.Fragment, null,
        // ── 卡 1：字体与可读性（总控 + 默认/等宽字体与字号 + 自动换行 + 极简两行实时样本）──
        renderPrismuxTypographyCoreCard(ctx),
        // ── 卡 2：文字颜色（5 级字色精简列表 + 紧凑单行色阶条，无冗余双按钮与大块预览）──
        renderPrismuxTieredColorsCard(ctx),
        // ── 卡 3：进阶排版（低频的字体集预设 / 排版角色 / 组件字体默认折叠收纳，零信息噪音）──
        sel.fontCustom && React.createElement("div", { className: "we-picker__section we-typo-card", key: "pmx-typo-advanced" },
          React.createElement("div", { className: "we-picker__section-head" },
            React.createElement("span", { className: "we-picker__section-label" }, weT("进阶排版")),
            React.createElement("span", { className: "we-section-head-meta" }, weT("按需展开")),
          ),
          React.createElement("details", {
            className: "we-picker__adv-fold",
            key: "pmx-typo-fontset-fold",
            open: fontSet.open === true,
            onToggle: (e) => {
              const next = Boolean(e && e.currentTarget && e.currentTarget.open);
              if (next !== (fontSet.open === true) && typeof fontSet.onOpen === "function") fontSet.onOpen(next);
            },
          },
            React.createElement("summary", null, weT("字体集预设")),
            React.createElement("div", { className: "we-picker__adv-fold-body" },
              fontSet.open && renderFontSetEditor(fontSet),
            ),
          ),
          React.createElement("details", { className: "we-picker__adv-fold", key: "pmx-typo-roles-fold" },
            React.createElement("summary", null, weT("排版角色与组件字体")),
            React.createElement("div", { className: "we-picker__adv-fold-body" },
              renderFontTypeRoles(sel, typeRoles, onThemeTypeOnly, onThemeSize, onThemeWeight, onThemeFamily),
              React.createElement("div", { className: "we-picker__subdivider", "aria-hidden": "true" }),
              renderFontComponents(sel, onFontAdvanced, onComponentFont, onComponentFamily),
            ),
          ),
        ),
      );
    }
    return React.createElement(React.Fragment, null,
    React.createElement("div", { className: "we-picker__section" },
      sectionHead(weT("全局字体"), open, onToggleFontSection, moduleResetButton("font", onResetModule)),
      open && switchRow(weT("字体自定义"), sel.fontCustom, (e) => onToggleFontCustom(e.target.checked), {
        tooltip: weT("关闭后恢复 dsh 默认字体外观；开启后可调颜色角色、排版角色（字号/字重/字族）与组件字体"),
      }),
      open && switchRow(weT("文字阴影"), sel.textShadow === true, (e) => onTextShadow(e.target.checked), {
        key: "text-shadow",
        tooltip: weT("给壁纸上的正文加一层文字阴影（类似桌面图标标签的做法），提升动态壁纸下的可读性；只作用于对话正文，代码块 / 表格 / 气泡 / 输入卡不加"),
      }),
      open && sel.fontCustom && React.createElement("div", { className: "we-picker__ctl" },
        React.createElement("button", {
          type: "button",
          className: "we-picker__chip",
          onClick: onFontResetAll,
          title: weT("清空所有字体自定义项（颜色角色 / 排版 / 字重 / 字族 / 组件字体），回到 DSH 默认"),
        }, weT("恢复默认")),
      ),
      open && sel.fontCustom && React.createElement(React.Fragment, null,
        renderFontGlobalFamily(sel, onGlobalFamily, onComponentFamily, onRefreshSystemFonts),
        renderFontColorRoles(sel, officialColorOf, onThemeDarkSeparate, onThemeColor, onThemeColorClear),
        renderFontTypeRoles(sel, typeRoles, onThemeTypeOnly, onThemeSize, onThemeWeight, onThemeFamily),
        renderFontComponents(sel, onFontAdvanced, onComponentFont, onComponentFamily),
        renderFontSet(fontSet),
      ),
    ),
    );
  }

// 独立文件形态下必须有导出：本文件被内联进产物时这一行会被构建器剥掉
// （scripts/build-client.mjs 的 EXPORT_BLOCK，同 fontset-editor.js 的导出块先例），
// 但渲染挂载台（test/verify-scene-live.mjs 等）是**按文件 import** 的，没有它就取不到渲染器。
export { renderAppearanceFontSection };
