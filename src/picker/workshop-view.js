/**
 * picker/workshop-view.js — 创意工坊视图渲染器 `renderPickerWorkshopBody(ctx)`（浏览器半边）。
 *
 * 契约（构建期内联进 bundle 工厂作用域）：
 *   · 渲染器**只从一个参数取外界**：`(ctx)`。读值 + 调具名处理器；**不写 selection / 不发请求 /
 *     不 emit**（与 picker-modal.js / panel-tabs.js 同一条接缝判据）。
 *   · 模块级依赖（React / WORKSHOP_TAG_GROUPS / WORKSHOP_SORTS / workshopTagLabel /
 *     workshopTypeLabel / weT / weIsZhWorkshop）直接读（它们是常量与纯函数）。
 *   · 浏览器安全：无 import / require / Node API；**不得有顶层可执行语句**读 client.js 的 const。
 *
 * 三种形态：
 *   ① 工具未装 → 引导卡（下载 DepotDownloader + 许可说明 + 进度）；
 *   ② 工具已装 → 搜索栏 + 筛选抽屉 + 结果网格 + 下载按钮 + 下载任务条；
 *   ③ 凭据未配 → 顶部提示 + 输入框（首次下载时自动展开）。
 */

function weIsZhWorkshop() {
  try { return String(weLocaleId() || "").toLowerCase().startsWith("zh"); }
  catch { return false; }
}

/**
 * 搜索框组件（**即时回显 + 1s 防抖提交**）。为什么单独做成组件：搜索框若是「受控于 store」的
 * 输入框，每敲一个字都要写 store + 触发整块面板重渲染（结果网格 30+ 卡片 + 侧栏），逐字卡顿。
 * 这里用组件局部 state 承接输入（浏览器原生回显、零 store 写入），只有**停止输入 1000ms** 后才
 * 调 onCommit(value) 写一次 setting 并发起搜索。外部值变化（如清空/切档重置）时用 effect 同步回来。
 * 契约：props = { value, onCommit, placeholder, className }，零副作用（定时器仅在 effect/onChange 内）。
 */
function WorkshopSearchBox(props) {
  const { value, onCommit, placeholder } = props;
  const [text, setText] = React.useState(value || "");
  const timerRef = React.useRef(null);
  // 外部值变了（清空筛选 / 切视图重置 / 加载存档）⇒ 同步回输入框。
  React.useEffect(() => { setText(value || ""); }, [value]);
  const onChange = (e) => {
    const v = e.target.value;
    setText(v); // 即时回显，不写 store
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (typeof onCommit === "function") onCommit(v);
    }, 1000);
  };
  React.useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  return React.createElement("input", {
    className: props.className || "we-workshop__search",
    type: "search", placeholder: placeholder, value: text, onChange,
  });
}

function renderPickerWorkshopBody(ctx) {
  const { sel } = ctx;
  const zh = weIsZhWorkshop();
  // 顶部常驻「账号 / 下载工具」状态条（在搜索框上方，未装工具 / 未登录也能就地操作）；
  // 之后是搜索工具栏与结果。工具/账号未就绪**不阻断**浏览，下载动作由处理器把关。
  return React.createElement("div", { className: "we-picker__modal-body we-workshop__body" },
    renderWorkshopAccountBar(ctx),
    renderWorkshopToolbar(ctx),
    sel.wsFilterOpen ? renderWorkshopFilterDrawer(ctx) : null,
    sel.wsError ? renderWorkshopNotice(sel.wsError) : null,
    renderWorkshopResults(ctx, zh),
    renderWorkshopDownloads(ctx, zh),
  );
}

function renderWorkshopNotice(text) {
  return React.createElement("div", { className: "we-workshop__notice" }, text);
}

// ② 工具栏：搜索 + 排序 + 类型 + 筛选
function renderWorkshopToolbar(ctx) {
  const { sel, onSearchInputWorkshop, onSortChange, onTypeChange, onDaysChange, onToggleFilter, onClearTags } = ctx;
  const filterCount = Object.keys(sel.wsTagSel || {}).length;
  return React.createElement("div", { className: "we-workshop__toolbar" },
    React.createElement(WorkshopSearchBox, {
      value: sel.workshopQuery || "",
      placeholder: weT("搜索创意工坊壁纸…"),
      onCommit: onSearchInputWorkshop,
    }),
    React.createElement("select", {
      className: "we-picker__btn we-workshop__select",
      value: sel.workshopSort || "trend",
      onChange: onSortChange,
      title: weT("排序"),
    },
    WORKSHOP_SORTS.map((s) => React.createElement("option", { key: s.value, value: s.value }, workshopSortLabel(s.value, weIsZhWorkshop()))),
    ),
    (sel.workshopSort === "trend")
      ? React.createElement("select", {
          className: "we-picker__btn we-workshop__select",
          value: sel.wsDays != null ? String(sel.wsDays) : "",
          onChange: (e) => onDaysChange(e.target.value ? Number(e.target.value) : null),
          title: weT("趋势时间范围"),
        },
        React.createElement("option", { value: "" }, weT("全部时间")),
        WORKSHOP_TREND_DAYS.map((d) => React.createElement("option", { key: d.value, value: String(d.value) }, workshopTrendLabel(d.value, weIsZhWorkshop()))))
      : null,
    React.createElement("select", {
      className: "we-picker__btn we-workshop__select",
      value: sel.wsType || "",
      onChange: (e) => onTypeChange(e.target.value),
      title: weT("类型"),
    },
    React.createElement("option", { value: "" }, weT("全部类型")),
    WORKSHOP_TAG_GROUPS[0].tags.map((t) => React.createElement("option", { key: t.name, value: t.name.toLowerCase() }, workshopTagLabel(t.name, weIsZhWorkshop()))),
    ),
    React.createElement("button", {
      className: "we-picker__btn we-workshop__filter-btn" + (filterCount ? " we-workshop__filter-btn--on" : ""),
      type: "button",
      onClick: onToggleFilter,
    }, filterCount ? weT("筛选（{n}）", { n: filterCount }) : weT("筛选")),
    filterCount
      ? React.createElement("button", {
          className: "we-picker__btn", type: "button", onClick: onClearTags,
        }, weT("清空筛选"))
      : null,
  );
}

// ③ 筛选抽屉（左滑出覆盖层）：分组可折叠 + 标签胶囊（两态、组内 OR 组间 AND）+ 排序/时间/类型 + 重置。
//    参照 WallpaperEM FilterDrawer：遮罩淡入 + 面板从左侧滑入，覆盖在内容之上（不挤压网格）。
//    需要 `position:relative` 的宿主容器（picker 的 .we-workshop__body / 侧栏 .we-qp__workshop）。
function WorkshopFilterSection(ctx, group) {
  const { sel, onTagToggle } = ctx;
  const tagSel = sel.wsTagSel || {};
  const zh = weIsZhWorkshop();
  const picked = group.tags.filter((t) => tagSel[t.name]).length;
  // <details> 可折叠，默认全展开（与参考一致）；中文/英文标题随语言。
  return React.createElement("details", { key: group.kind, className: "we-workshop__fsec", open: true },
    React.createElement("summary", { className: "we-workshop__fsec-head" },
      React.createElement("span", { className: "we-workshop__fsec-title" }, workshopGroupLabel(group.labelKey, zh)),
      picked > 0 ? React.createElement("span", { className: "we-workshop__fsec-count" }, String(picked)) : null,
    ),
    React.createElement("div", { className: "we-workshop__chips" },
      group.tags.map((t) => React.createElement("button", {
        key: t.name, type: "button",
        className: "we-workshop__chip" + (tagSel[t.name] ? " we-workshop__chip--on" : ""),
        onClick: () => onTagToggle(t.name),
      }, workshopTagLabel(t.name, zh))),
    ),
  );
}

function renderWorkshopFilterDrawer(ctx) {
  const { sel, onToggleFilter, onResetFilters } = ctx;
  if (!sel.wsFilterOpen) return null;
  const zh = weIsZhWorkshop();
  const activeCount = Object.keys(sel.wsTagSel || {}).length;
  return React.createElement(React.Fragment, null,
    React.createElement("div", { className: "we-workshop__drawer-mask", onClick: () => onToggleFilter() }),
    React.createElement("div", { className: "we-workshop__drawer", role: "dialog", "aria-label": weT("筛选") },
      React.createElement("div", { className: "we-workshop__drawer-head" },
        React.createElement("span", { className: "we-workshop__drawer-title" }, weT("筛选")),
        activeCount > 0
          ? React.createElement("span", { className: "we-workshop__fsec-count" }, String(activeCount))
          : null,
        React.createElement("div", { className: "we-workshop__drawer-actions" },
          activeCount > 0
            ? React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => onResetFilters() },
                weT("重置 {n}", { n: activeCount }))
            : null,
          React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => onToggleFilter() },
            weT("关闭")),
        ),
      ),
      React.createElement("div", { className: "we-workshop__drawer-body" },
        // 排序 / 时间范围 / 类型也给进抽屉（与工具栏重复无害，抽屉里调更顺手）
        React.createElement("div", { className: "we-workshop__fsec" },
          React.createElement("div", { className: "we-workshop__fsec-head" }, React.createElement("span", { className: "we-workshop__fsec-title" }, weT("排序"))),
          React.createElement("select", {
            className: "we-picker__btn we-workshop__select", value: sel.workshopSort || "trend",
            onChange: ctx.onSortChange,
          },
          WORKSHOP_SORTS.map((s) => React.createElement("option", { key: s.value, value: s.value }, workshopSortLabel(s.value, zh)))),
        ),
        (sel.workshopSort === "trend")
          ? React.createElement("div", { className: "we-workshop__fsec" },
              React.createElement("div", { className: "we-workshop__fsec-head" }, React.createElement("span", { className: "we-workshop__fsec-title" }, weT("趋势时间范围"))),
              React.createElement("select", {
                className: "we-picker__btn we-workshop__select", value: sel.wsDays != null ? String(sel.wsDays) : "",
                onChange: (e) => ctx.onDaysChange(e.target.value ? Number(e.target.value) : null),
              },
              React.createElement("option", { value: "" }, weT("全部时间")),
              WORKSHOP_TREND_DAYS.map((d) => React.createElement("option", { key: d.value, value: String(d.value) }, workshopTrendLabel(d.value, zh)))),
            )
          : null,
        WORKSHOP_TAG_GROUPS.map((group) => WorkshopFilterSection(ctx, group)),
      ),
    ),
  );
}

// 凭据条（未配置时提示 + 输入框）
/**
 * 账号 / 下载工具状态条（**放在搜索框上方**，常驻；未装工具 / 未登录也能就地操作）。
 * 一行呈现：工具状态（未装→[安装] / 安装中→进度 / 不支持）· 账号状态（未登录→[登录] / 已登录→[清除]）。
 * 不阻断搜索与浏览：只有「下载」动作本身在工具/账号就绪前由处理器拦下。
 */
function renderWorkshopAccountBar(ctx) {
  const { sel, onInstallTool, onRepairTool, onOpenCredentials, onSaveCredentials, onCloseCredentials, onClearCredentials,
    onQrStart, onQrRefresh, onQrCancel, onQrConsole,
    onPasswordLoginStart, onPasswordLoginSubmitGuard, onSwitchLoginTab } = ctx;
  const tool = sel.wsTool || null;
  const cred = sel.wsCred || { configured: false, username: "" };
  const inst = sel.wsInstall || {};

  // 工具段
  let toolSeg;
  if (!tool) {
    toolSeg = React.createElement("span", { className: "we-workshop__acct-hint" }, weT("正在检查下载工具…"));
  } else if (!tool.supported) {
    toolSeg = React.createElement("span", { className: "we-workshop__acct-warn" },
      weT("当前平台没有 DepotDownloader 官方构建，无法下载。"));
  } else if (!tool.installed) {
    toolSeg = inst.running
      ? React.createElement("span", { className: "we-workshop__acct-pending" },
          weT("正在安装 DepotDownloader… {p}%", { p: Math.round(inst.progress || 0) }))
      : React.createElement(React.Fragment, null,
          React.createElement("span", { className: "we-workshop__acct-warn" }, weT("下载工具：未安装")),
          // 直连 / 国内加速 两种下载方式可选（加速模式会自动探测并替换可用的加速前缀）。
          React.createElement("button", { className: "we-picker__btn we-workshop__acct-btn", type: "button", onClick: () => onInstallTool("direct") },
            weT("直连下载")),
          React.createElement("button", { className: "we-picker__btn we-workshop__acct-btn", type: "button", onClick: () => onInstallTool("auto") },
            weT("国内加速下载")),
          inst.phase === "failed" ? React.createElement("span", { className: "we-workshop__error" }, inst.message || weT("安装失败")) : null,
        );
  } else if (inst.running) {
    toolSeg = React.createElement("span", { className: "we-workshop__acct-pending" },
      weT("正在安装 DepotDownloader… {p}%", { p: Math.round(inst.progress || 0) }));
  } else {
    toolSeg = React.createElement(React.Fragment, null,
      React.createElement("span", { className: "we-workshop__acct-ok" },
        weT("下载工具：已就绪{v}", { v: tool.version ? " (" + tool.version + ")" : "" })),
      // 修复：已装也强制重下重装（下载被拦截 / 运行出错 / 版本损坏时用）。
      React.createElement("button", { className: "we-picker__btn we-workshop__acct-btn", type: "button", onClick: () => onRepairTool() },
        weT("修复工具")),
      inst.phase === "failed" ? React.createElement("span", { className: "we-workshop__error" }, inst.message || weT("修复失败")) : null,
    );
  }

  // 账号段（工具未就绪时仍可先登录，顺序自由）
  let credSeg;
  if (cred.configured) {
    const verified = cred.verified === true;
    credSeg = React.createElement(React.Fragment, null,
      React.createElement("span", { className: verified ? "we-workshop__acct-ok" : "we-workshop__acct-pending" },
        verified ? weT("已登录 Steam：{u}", { u: cred.username || "" }) : weT("账号已保存·未验证：{u}", { u: cred.username || "" })),
      cred.lastError
        ? React.createElement("span", { className: "we-workshop__error" }, weT("上次登录失败：{m}", { m: cred.lastError }))
        : null,
      // 只有「既没存密码、也没有 DD 的 token 文件」才会在下载时再要密码。扫码登录本来就不存
      // 密码，但 token 文件在 ⇒ 下载免密；以前只看 passwordSaved，会让同一行同时显示
      // 「已登录 Steam」和「下载时会再次要求输入」（用户实测的自相矛盾）。
      needsPasswordHint(cred)
        ? React.createElement("span", { className: "we-workshop__acct-warn" }, weT("本机未保存密码，下载时会再次要求输入"))
        : null,
      React.createElement("button", { className: "we-picker__btn we-workshop__acct-btn", type: "button", onClick: () => onClearCredentials() },
        weT("清除账号")),
    );
  } else if (sel.wsLoginOpen) {
    credSeg = React.createElement(WorkshopLoginPanel, {
      ctx, onQrStart, onQrRefresh, onQrCancel, onQrConsole,
      onPasswordLoginStart, onPasswordLoginSubmitGuard, onSwitchLoginTab,
    });
  } else {
    credSeg = React.createElement(React.Fragment, null,
      React.createElement("span", { className: "we-workshop__acct-warn" }, weT("未登录 Steam")),
      React.createElement("button", { className: "we-picker__btn we-workshop__acct-btn", type: "button", onClick: () => onOpenCredentials() },
        weT("登录 Steam 账号")),
      sel.wsCredError ? React.createElement("span", { className: "we-workshop__error" }, sel.wsCredError) : null,
    );
  }

  return React.createElement("div", { className: "we-workshop__acct" },
    React.createElement("div", { className: "we-workshop__acct-row" }, toolSeg),
    React.createElement("div", { className: "we-workshop__acct-row" }, credSeg),
    typeof ctx.onSetWorkshopOption === "function" ? React.createElement(WorkshopAdvancedSettings, { sel, onSet: ctx.onSetWorkshopOption }) : null,
  );
}

function WorkshopAdvancedSettings(props) {
  const { sel, onSet } = props;
  const [cellDraft, setCellDraft] = React.useState(String((sel && sel.workshopCellId) || ""));
  React.useEffect(() => { setCellDraft(String((sel && sel.workshopCellId) || "")); }, [sel && sel.workshopCellId]);
  const commitCell = () => {
    const clean = workshopNormalizeCellId(cellDraft);
    setCellDraft(clean);
    if (clean !== String((sel && sel.workshopCellId) || "")) onSet("workshopCellId", clean);
  };
  return React.createElement("details", { className: "we-workshop__adv" },
    React.createElement("summary", { className: "we-workshop__adv-sum" }, weT("下载高级设置")),
    React.createElement("div", { className: "we-workshop__adv-grid" },
      React.createElement("label", { className: "we-workshop__adv-field", title: weT("创意工坊的“下载任务”列表") },
        React.createElement("input", {
          type: "checkbox",
          checked: (sel && sel.workshopShowTasks) !== false,
          onChange: (e) => onSet("workshopShowTasks", e.target.checked === true),
        }),
        React.createElement("span", { className: "we-picker__hint" }, weT("显示下载任务面板")),
      ),
      React.createElement("label", { className: "we-workshop__adv-field" },
        React.createElement("span", { className: "we-picker__hint" }, weT("同时下载数")),
        React.createElement("select", {
          className: "we-picker__btn we-workshop__select",
          value: String((sel && sel.workshopMaxConcurrent) || 2),
          onChange: (e) => onSet("workshopMaxConcurrent", Number(e.target.value)),
        },
        [1, 2, 3, 4].map((n) => React.createElement("option", { key: n, value: String(n) }, String(n)))),
      ),
      React.createElement("label", { className: "we-workshop__adv-field" },
        React.createElement("span", { className: "we-picker__hint" }, weT("分片并发 (-max-downloads)")),
        React.createElement("select", {
          className: "we-picker__btn we-workshop__select",
          value: String((sel && sel.workshopMaxDownloads) || 0),
          onChange: (e) => onSet("workshopMaxDownloads", Number(e.target.value)),
        },
        React.createElement("option", { value: "0" }, weT("默认")),
        [4, 8, 12, 16].map((n) => React.createElement("option", { key: n, value: String(n) }, String(n)))),
      ),
      React.createElement("label", { className: "we-workshop__adv-field" },
        React.createElement("span", { className: "we-picker__hint" }, weT("内容节点 (-cellid)")),
        React.createElement("input", {
          className: "we-workshop__search we-workshop__adv-cell",
          type: "text", inputMode: "numeric", placeholder: weT("自动"),
          value: cellDraft,
          onChange: (e) => setCellDraft(workshopNormalizeCellId(e.target.value)),
          onBlur: commitCell,
          onKeyDown: (e) => { if (e.key === "Enter") commitCell(); },
        }),
      ),
    ),
    React.createElement("div", { className: "we-picker__hint we-workshop__adv-note" },
      weT("DepotDownloader 不读取 Windows 系统代理（WinINET）；如需走代理，请为宿主进程设置 HTTP_PROXY / HTTPS_PROXY。")),
  );
}

/**
 * 登录面板：**扫码为主**（DD 原生 -qr 打印的 Unicode 方块二维码），密码为备用入口。
 * 二维码是 DD 直接打到 stdout 的方块字符行；这里按等宽字体、行高 1、字符宽高比 1:2
 * 渲染，才能还原成可扫的方形（DOS block 字符天然约占 1×2 像素格）。
 */
/**
 * 把 DD 的方块二维码画成等比像素图。
 * 直接用 <pre> 渲染时，方块字符在不同字体下宽高比不一致，二维码会被拉成长方形
 * （常见 1:1.6），手机基本扫不出来。这里按「2 个字符 = 1 个模块」还原矩阵，
 * 每个模块画成正方形像素，quiet zone 自然就是白边。
 */
function WorkshopQrCanvas(props) {
  const { lines } = props;
  const ref = React.useRef(null);
  React.useEffect(() => {
    const canvas = ref.current;
    if (!canvas || typeof document === "undefined") return;
    const rows = Array.isArray(lines) ? lines : [];
    const cols = rows.reduce((m, l) => Math.max(m, Math.ceil(String(l).length / 2)), 0);
    if (!rows.length || !cols) return;
    const scale = Math.max(2, Math.min(8, Math.floor(240 / cols)));
    canvas.width = cols * scale;
    canvas.height = rows.length * scale;
    const c2d = canvas.getContext("2d");
    if (!c2d) return;
    c2d.fillStyle = "#fff";
    c2d.fillRect(0, 0, canvas.width, canvas.height);
    c2d.fillStyle = "#000";
    for (let y = 0; y < rows.length; y++) {
      const line = String(rows[y] || "");
      for (let x = 0; x < cols; x++) {
        if (line.slice(x * 2, x * 2 + 2).indexOf("█") !== -1) c2d.fillRect(x * scale, y * scale, scale, scale);
      }
    }
  }, [lines]);
  return React.createElement("canvas", { ref, className: "we-workshop__qr-canvas" });
}

function WorkshopLoginPanel(props) {
  const { ctx, onQrStart, onQrRefresh, onQrCancel, onQrConsole,
    onPasswordLoginStart, onPasswordLoginSubmitGuard, onSwitchLoginTab } = props;
  const qr = ctx.sel.wsQr || { status: "pending", qr: null };
  const [tab, setTab] = React.useState("qr"); // "qr" | "password"
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [pwCode, setPwCode] = React.useState("");

  let qrBody;
  if (qr.status === "success") {
    qrBody = React.createElement("span", { className: "we-workshop__acct-ok" },
      qr.username
        ? weT("扫码成功，已登录 Steam：{u}", { u: qr.username })
        : weT("扫码成功，已登录 Steam"));
  } else if (qr.statusText === "console") {
    // 终端窗口扫码：插件不解析字符，只等 token 落盘；这里只给提示与重开按钮。
    qrBody = React.createElement("div", { className: "we-workshop__qr-status" },
      React.createElement("span", { className: "we-workshop__qr-tip" },
        qr.status === "expired" ? (qr.error || weT("终端扫码等待超时")) : weT("已打开终端窗口：用 Steam 手机 App 扫码，完成后这里会自动变为已登录")),
      React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => onQrConsole() },
        weT("重新打开终端窗口")),
      React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => ctx.onCloseCredentials() },
        weT("取消")));
  } else if (qr.status === "error" || qr.status === "expired") {
    qrBody = React.createElement("div", { className: "we-workshop__qr-status" },
      React.createElement("span", { className: "we-workshop__error" }, qr.error || weT("二维码已失效")),
      React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => onQrRefresh() },
        weT("重新获取二维码")),
      React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => onQrConsole() },
        weT("改用终端窗口扫码")));
  } else if (qr.qr && qr.qr.length) {
    qrBody = React.createElement(React.Fragment, null,
      React.createElement("div", { className: "we-workshop__qr-tip" },
        weT("用 Steam 手机 App 扫码登录：")),
      React.createElement(WorkshopQrCanvas, { lines: qr.qr }),
      React.createElement("div", { className: "we-workshop__qr-status" },
        React.createElement("span", { className: "we-workshop__acct-pending" }, weT("等待扫码…")),
        React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => onQrRefresh() },
          weT("刷新二维码")),
        React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => ctx.onCloseCredentials() },
          weT("取消"))));
  } else {
    // 后台还没出二维码：DD 连 Steam 可能要几秒，连不上会一直重试。把它的实时状态
    // （connecting / con{N} 第 N 次重试 / qr）显示出来，别只给一句死的「正在生成」。
    const st = qr.statusText || "";
    let waitLabel = weT("正在生成二维码…");
    if (st === "connecting") waitLabel = weT("正在连接 Steam…");
    else {
      const mRetry = /^con(\d+)$/.exec(st);
      const mReconnect = /^retry(\d+)$/.exec(st);
      if (mRetry) waitLabel = weT("正在连接 Steam…（第 {n} 次重试）", { n: mRetry[1] });
      else if (mReconnect) waitLabel = weT("连接失败，正在自动重连…（第 {n} 次）", { n: mReconnect[1] });
    }
    qrBody = React.createElement("div", { className: "we-workshop__qr-status" },
      React.createElement("span", { className: "we-workshop__acct-pending" }, waitLabel),
      React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => onQrRefresh() },
        weT("刷新二维码")),
      React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => onQrConsole() },
        weT("改用终端窗口扫码")),
      React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => ctx.onCloseCredentials() },
        weT("取消")));
  }

  const tabBtn = (key, text) => React.createElement("button", {
    className: "we-picker__btn" + (tab === key ? " we-picker__btn--on" : ""),
    type: "button", onClick: () => {
      setTab(key);
      if (typeof onSwitchLoginTab === "function") onSwitchLoginTab(key);
    },
  }, text);

  // 账密登录态：pending 期间显示连接/验证中；出现 code/email guard 时展示验证码输入框
  // （Steam Guard 2FA）；mobile 等待手机确认；error/expired 回到表单并展示原因。
  let passwordBody;
  const pw = ctx.sel.wsPwLogin || null;
  const pwPending = Boolean(pw && pw.status === "pending");
  if (pwPending) {
    const guard = pw.guard || null;
    if (guard && (guard.kind === "code" || guard.kind === "email")) {
      passwordBody = React.createElement(React.Fragment, null,
        React.createElement("span", { className: "we-workshop__acct-pending" }, guard.message || weT("请输入 Steam Guard 验证码")),
        React.createElement("input", {
          className: "we-workshop__search", type: "text", placeholder: weT("输入验证码"),
          value: pwCode, onChange: (e) => setPwCode(e.target.value), autoComplete: "off",
        }),
        React.createElement("div", { className: "we-workshop__cred-actions" },
          React.createElement("button", {
            className: "we-picker__btn", type: "button",
            onClick: () => {
              const clean = String(pwCode || "").trim();
              if (!clean) return;
              if (typeof onPasswordLoginSubmitGuard === "function") onPasswordLoginSubmitGuard(clean);
              setPwCode("");
            },
          }, weT("提交")),
          React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => ctx.onCloseCredentials() },
            weT("取消"))),
      );
    } else if (guard && guard.kind === "mobile") {
      passwordBody = React.createElement("div", { className: "we-workshop__qr-status" },
        React.createElement("span", { className: "we-workshop__acct-pending" }, guard.message || weT("请在 Steam 手机 App 上确认登录")),
        React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => ctx.onCloseCredentials() },
          weT("取消")));
    } else {
      const st = String(pw.statusText || "");
      const mCon = /^con(\d+)$/.exec(st);
      let waitLabel = weT("正在登录 Steam…");
      if (st === "connecting") waitLabel = weT("正在连接 Steam…");
      else if (mCon) waitLabel = weT("正在连接 Steam…（第 {n} 次重试）", { n: mCon[1] });
      else if (st === "signing-in") waitLabel = weT("正在登录 Steam…");
      else if (st === "verifying") waitLabel = weT("正在验证账号…");
      passwordBody = React.createElement("div", { className: "we-workshop__qr-status" },
        React.createElement("span", { className: "we-workshop__acct-pending" }, waitLabel),
        React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => ctx.onCloseCredentials() },
          weT("取消")));
    }
  } else {
    const pwErr = (pw && pw.error) || ctx.sel.wsCredError || "";
    passwordBody = React.createElement(React.Fragment, null,
      React.createElement("input", {
        className: "we-workshop__search", type: "text", placeholder: weT("Steam 用户名"),
        value: username, onChange: (e) => setUsername(e.target.value), autoComplete: "off",
      }),
      React.createElement("input", {
        className: "we-workshop__search", type: "password", placeholder: weT("Steam 密码"),
        value: password, onChange: (e) => setPassword(e.target.value), autoComplete: "off",
      }),
      React.createElement("div", { className: "we-workshop__cred-actions" },
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: () => {
            if (typeof onPasswordLoginStart === "function") onPasswordLoginStart(username, password);
          },
        }, weT("登录")),
        React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => ctx.onCloseCredentials() },
          weT("取消"))),
      pwErr ? React.createElement("span", { className: "we-workshop__error" }, pwErr) : null);
  }

  return React.createElement("div", { className: "we-workshop__login" },
    React.createElement("div", { className: "we-workshop__login-tabs" },
      tabBtn("qr", weT("扫码登录")), tabBtn("password", weT("账号密码"))),
    tab === "qr" ? qrBody : passwordBody,
  );
}

// 结果网格
function renderWorkshopResults(ctx, zh) {
  const { sel, onDownload, onLoadMore } = ctx;
  const items = Array.isArray(sel.wsResults) ? sel.wsResults : [];
  if (sel.wsLoading && items.length === 0) {
    return React.createElement("div", { className: "we-workshop__results" },
      React.createElement("span", { className: "we-picker__hint" }, weT("搜索中…")));
  }
  if (items.length === 0) {
    return React.createElement("div", { className: "we-workshop__results" },
      React.createElement("span", { className: "we-picker__hint" },
        sel.workshopQuery ? weT("没有匹配「{q}」的壁纸", { q: sel.workshopQuery }) : weT("没有结果")));
  }
  // 已下载集合（库存里的 up-dir-<itemId>）：命中则打「已下载」标并禁用下载按钮，防重复下载。
  const downloadedSet = workshopDownloadedSet(sel.inventory && sel.inventory.wallpapers);
  return React.createElement("div", { className: "we-workshop__results" },
    React.createElement("div", { className: "we-picker__hint" },
      sel.wsTotal ? weT("共约 {n} 个结果", { n: sel.wsTotal }) : weT("结果")),
    sel.wsTruncated ? React.createElement("div", { className: "we-workshop__notice" }, weT("筛选标签组合过多，结果可能不完整。")) : null,
    React.createElement("div", { className: "we-picker__grid" },
      items.map((it) => {
        const downloaded = workshopIsDownloaded(it, downloadedSet);
        // 已下载：整卡可点 → 直接应用该本地壁纸（up-dir-<itemId>）。未下载：卡片不可点（走下载按钮）。
        return React.createElement("div", {
          key: String(it.id),
          className: "we-picker__card" + (downloaded ? " we-workshop__card--downloaded" : ""),
          title: downloaded ? weT("点击启用此壁纸") : it.title,
          role: downloaded ? "button" : undefined,
          tabIndex: downloaded ? 0 : undefined,
          onClick: downloaded ? () => applySelection(workshopLocalId(it), { fromManual: true }) : undefined,
          onKeyDown: downloaded ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); applySelection(workshopLocalId(it), { fromManual: true }); } } : undefined,
        },
      it.previewUrl
        ? React.createElement("img", {
            // 封面经宿主同源代理：DSH GUI 的 CSP 只放行同源 img，Steam CDN 直链会被拦。
            src: apiUrl("/workshop/preview?u=" + encodeURIComponent(it.previewUrl)),
            alt: it.title, loading: "lazy", decoding: "async",
            // `.we-picker__card img` 默认 opacity:0，靠 onLoad 置 1 淡入 —— 漏了它图片
            // 即使加载成功也永远不可见（空白卡）。onError 隐藏坏图。
            onLoad: (e) => { e.target.style.opacity = "1"; },
            onError: (e) => { e.target.style.display = "none"; },
          })
        : React.createElement("span", { className: "we-picker__card-placeholder" }, weT("无预览")),
      workshopTypeLabel(it.type, zh)
        ? React.createElement("span", { className: "we-picker__card-type" }, workshopTypeLabel(it.type, zh))
        : null,
      // 右上角**统一小标签**：下载 / 下载中状态 / 已下载（可用）。集中在右上角，底部因此不遮挡标题。
      (() => {
        if (downloaded) {
          return React.createElement("span", { className: "we-workshop__action we-workshop__action--done" }, weT("已下载"));
        }
        const pend = workshopFindCardTask(it, sel.wsTasks);
        if (pend && pend.status !== "done" && pend.status !== "failed") {
          const label = { queued: weT("排队中"), authenticating: weT("登录中"), downloading: weT("下载中"), installing: weT("安装中") }[pend.status] || weT("下载中");
          return React.createElement("span", { className: "we-workshop__action we-workshop__action--pending" }, label);
        }
        return React.createElement("button", {
          className: "we-workshop__action we-workshop__action--dl",
          type: "button",
          onClick: (e) => { e.stopPropagation(); onDownload(it); },
        }, weT("下载"));
      })(),
      // 中央圆角实时下载条：仅在「排队 / 登录 / 下载 / 安装」进行时叠加，随任务进度填充。
      (() => {
        const pr = workshopCardProgress(it, sel.wsTasks);
        if (!pr.active) return null;
        const caption = { queued: weT("排队中"), authenticating: weT("登录中"), downloading: weT("下载中"), installing: weT("安装中") }[pr.status] || weT("下载中");
        return React.createElement("div", { className: "we-picker__card-prog" + (pr.pct > 0 ? "" : " we-picker__card-prog--indet") },
          React.createElement("div", { className: "we-picker__card-prog-bar" },
            React.createElement("div", { className: "we-picker__card-prog-fill", style: { width: pr.pct + "%" } }),
          ),
          React.createElement("span", { className: "we-picker__card-prog-label" },
            pr.pct > 0 ? caption + " " + pr.pct + "%" : caption),
        );
      })(),
      React.createElement("span", { className: "we-picker__card-title" }, it.title),
      // 订阅数副行：Steam subscriptions 是当前订阅人数，不是历史下载总量（只画图标 + 数字）。
      // 数据缺失（null/0）时 workshopSubscribeCount 返回空串，不渲染该行 ——
      // 卡片高度 / 渐变条布局完全不受影响。
      (() => {
        const sub = workshopSubscribeCount(it.subscriptions);
        if (!sub) return null;
        const label = weT("订阅数：{n}", { n: sub });
        return React.createElement("span", { className: "we-picker__card-sub", title: label, "aria-label": label }, "⬇ ", sub);
      })(),
        );
      }),
    ),
    sel.wsHasMore
      ? React.createElement("button", { className: "we-picker__btn we-workshop__more", type: "button", onClick: () => onLoadMore() },
          weT("加载更多"))
      : null,
  );
}

// 下载任务条（活跃/排队在前，终态按最新在前；列表自身固定最大高度并支持内部滚动）
function renderWorkshopDownloads(ctx, zh) {
  const { sel, onTaskAction, onSubmitGuard, onClearFinished } = ctx;
  const all = Array.isArray(sel.wsTasks) ? sel.wsTasks : [];
  // 用户可关闭「下载任务」面板回到旧版界面；这个开关只隐藏任务列表本身，不影响
  // Steam Guard 交互：等待验证码/邮箱码的任务保留输入区；手机确认型没有输入框，
  // 但同样必须保留「请在手机确认」的提示，否则用户看不到任务卡在哪一步。
  // 卡片进度条同样不受影响。
  if (sel.workshopShowTasks === false) {
    const guardTasks = all.filter((t) => t && t.guard && t.status !== "done" && t.status !== "failed"
      && (t.guard.kind === "code" || t.guard.kind === "email" || t.guard.kind === "mobile"));
    if (guardTasks.length === 0) return null;
    return React.createElement("div", { className: "we-workshop__tasks we-workshop__tasks--guard-only" },
      guardTasks.map((t) => React.createElement(WorkshopGuardInput, { key: String(t.id), task: t, onSubmitGuard })));
  }
  const active = [];
  const terminal = [];
  for (let i = 0; i < all.length; i++) {
    const t = all[i];
    if (!t) continue;
    if (t.status === "done" || t.status === "failed") terminal.push(t);
    else active.push(t);
  }
  const tasks = active.concat(terminal.reverse());
  const hasTerminal = terminal.length > 0;
  const pollErr = sel && sel.wsPollError ? String(sel.wsPollError) : "";
  const meta = sel && sel.wsMeta && typeof sel.wsMeta.maxConcurrent === "number" ? sel.wsMeta : null;
  if (tasks.length === 0 && !pollErr) return null;
  return React.createElement("div", { className: "we-workshop__tasks" },
    React.createElement("div", { className: "we-workshop__tasks-head" },
      React.createElement("div", { className: "we-workshop__filter-title" },
        weT("下载任务"),
        meta ? React.createElement("span", { className: "we-picker__hint we-workshop__tasks-meta" },
          " · " + weT("运行 {r}/{m}", { r: meta.running || 0, m: meta.maxConcurrent })) : null),
      hasTerminal && typeof onClearFinished === "function"
        ? React.createElement("button", {
            className: "we-picker__btn we-workshop__tasks-clear", type: "button",
            title: weT("仅清除本次任务记录，不删除本地壁纸"),
            onClick: () => onClearFinished(),
          }, weT("清空已结束"))
        : null,
    ),
    pollErr ? React.createElement("div", { className: "we-workshop__error" }, pollErr) : null,
    tasks.length > 0
      ? React.createElement("div", { className: "we-workshop__tasks-list" },
          tasks.map((t) => React.createElement(WorkshopTaskRow, { key: String(t.id), task: t, onTaskAction, onSubmitGuard, zh })))
      : null,
  );
}

function WorkshopTaskRow(props) {
  const { task: t, onTaskAction, onSubmitGuard } = props;
  const isTerminal = t.status === "done" || t.status === "failed";
  const clearTip = weT("仅清除本次任务记录，不删除本地壁纸");
  const stageLabels = {
    queued: weT("排队中"),
    connecting: weT("连接 Steam…"),
    "logging-in": weT("登录中"),
    authenticating: weT("登录中"),
    manifest: weT("获取清单…"),
    preallocating: weT("预分配文件…"),
    downloading: weT("下载中"),
    installing: weT("安装中"),
    done: weT("已完成"),
    failed: weT("失败"),
  };
  let statusLabel = stageLabels[t.stage] || stageLabels[t.status] || t.status;
  if (t.status === "queued" && t.queuePos > 0) statusLabel += " #" + t.queuePos;
  const pct = Number(t.progress);
  const showPct = !isTerminal && Number.isFinite(pct) && pct > 0;
  const metaParts = [];
  if (!isTerminal) {
    const dur = workshopFormatDuration(t.elapsedMs);
    if (dur) metaParts.push(dur);
    const bytes = workshopFormatBytes(t.downloadedBytes);
    if (bytes) metaParts.push(bytes);
    const spd = workshopFormatSpeed(t.speedBytesPerSec);
    if (spd) metaParts.push("≈" + spd);
    if (t.retryCount > 0) metaParts.push(weT("重试 {n}", { n: t.retryCount }));
  }
  return React.createElement("div", { className: "we-workshop__task" },
    React.createElement("span", { className: "we-workshop__task-title", title: t.title || t.itemId }, t.title || t.itemId),
    React.createElement("span", { className: "we-picker__hint" }, statusLabel + (showPct ? " " + Math.round(pct) + "%" : "")),
    metaParts.length > 0
      ? React.createElement("span", { className: "we-picker__hint we-workshop__task-meta" }, metaParts.join(" · "))
      : null,
    !isTerminal && t.stalled
      ? React.createElement("span", { className: "we-workshop__task-stall" }, weT("长时间无新进度"))
      : null,
    t.status === "downloading" || t.status === "authenticating" || t.status === "installing"
      ? React.createElement("div", { className: "we-workshop__bar we-workshop__bar--inline" },
          React.createElement("div", { className: "we-workshop__bar-fill", style: { width: Math.max(4, Math.round(t.progress || 0)) + "%" } }))
      : null,
    t.guard
      ? React.createElement(WorkshopGuardInput, { task: t, onSubmitGuard })
      : null,
    t.status === "failed"
      ? React.createElement("span", { className: "we-workshop__error" }, t.errorMsg || weT("下载失败"))
      : null,
    !isTerminal
      ? React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => onTaskAction("cancel", t.id) }, weT("取消"))
      : null,
    t.status === "failed"
      ? React.createElement("button", { className: "we-picker__btn", type: "button", onClick: () => onTaskAction("retry", t.id) }, weT("重试"))
      : null,
    isTerminal
      ? React.createElement("button", {
          className: "we-picker__btn we-workshop__task-remove", type: "button",
          title: clearTip, "aria-label": clearTip,
          onClick: () => onTaskAction("remove", t.id),
        }, "×")
      : null,
  );
}

function WorkshopGuardInput(props) {
  const { task, onSubmitGuard } = props;
  const [code, setCode] = React.useState("");
  // 手机确认型 Guard 没有可填的码；只展示等待提示，不渲染无效的输入框/提交按钮。
  if (task.guard.kind === "mobile") {
    return React.createElement("div", { className: "we-workshop__guard we-workshop__guard--mobile" },
      React.createElement("span", { className: "we-picker__hint" },
        (task.title ? task.title + " · " : "") + weT(task.guard.message || "请在 Steam 手机 App 上确认登录")));
  }
  const submit = () => {
    const clean = String(code || "").trim();
    if (!clean) return;
    onSubmitGuard(task.id, clean);
    setCode("");
  };
  return React.createElement("div", { className: "we-workshop__guard" },
    React.createElement("span", { className: "we-picker__hint" }, task.guard.message || weT("需要 Steam Guard 验证")),
    React.createElement("input", {
      className: "we-workshop__search", type: "text", placeholder: weT("输入验证码"),
      value: code, onChange: (e) => setCode(e.target.value), autoComplete: "off",
    }),
    React.createElement("button", { className: "we-picker__btn", type: "button", onClick: submit }, weT("提交")),
  );
}
