/**
 * thinking-indicator.js — 1:1 对标 Prismux 思考态动图（Thinking Indicator）定制模块：
 *   1) 纯宿主层运行时 DOM 注入（0 LLM Token 开销），实时替换「正在处理 / 深度求索中…」左侧图标；
 *   2) 浏览器端拖拽/点击导入 GIF/PNG/WebP（≤ 15MB），自动探测尺寸（≤ 64px 自动启用像素锐利），
 *      经 `/wallpaper-engine/thinking-gif` 原子持久化；
 *   3) 1:1 Prismux ThinkingIndicatorCard 卡片组件（支持侧栏紧凑档与设置页完整档）。
 *
 * 契约：浏览器安全（无 import / require），构建期内联至主包工厂作用域。
 */

const THINKING_GIF_ROUTE = "/wallpaper-engine/thinking-gif";
const THINKING_GIF_MAX_BYTES = 15 * 1024 * 1024;
const THINKING_ALLOWED_TYPES = ["image/gif", "image/png", "image/webp"];
const THINKING_SIZE_PRESETS = [
  { px: 28, get label() { return weT("精致 28px"); } },
  { px: 36, get label() { return weT("推荐 36px"); } },
  { px: 44, get label() { return weT("醒目 44px"); } },
];
const THINKING_TEXT_RE = /(?:正在处理|深度求索中|思考中|Deep\s*diving|Thinking)/i;

let thinkingObserver = null;
let thinkingRaf = 0;

function thinkingAssetUrl(file) {
  if (!file || typeof file !== "string") return "";
  return THINKING_GIF_ROUTE + "?v=" + encodeURIComponent(file);
}

function formatThinkingBytes(bytes) {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  if (bytes >= 1024) return Math.round(bytes / 1024) + " KB";
  return bytes + " B";
}

function probeThinkingImageDims(file) {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || 0;
        const h = img.naturalHeight || 0;
        try { URL.revokeObjectURL(url); } catch { /* ignore */ }
        resolve({ w, h });
      };
      img.onerror = () => {
        try { URL.revokeObjectURL(url); } catch { /* ignore */ }
        resolve({ w: 0, h: 0 });
      };
      img.src = url;
    } catch {
      resolve({ w: 0, h: 0 });
    }
  });
}

function removeThinkingLiveNodes() {
  try {
    const nodes = document.querySelectorAll('[data-we-thinking-live="1"]');
    for (let i = 0; i < nodes.length; i++) nodes[i].remove();
  } catch { /* ignore */ }
}

function patchThinkingDomOnce() {
  thinkingRaf = 0;
  if (typeof document === "undefined" || !document.body) return;
  const active = typeof selection !== "undefined" && selection
    && selection.thinkingIndicatorMode === "custom"
    && Boolean(selection.thinkingIndicatorFile);
  if (!active) {
    removeThinkingLiveNodes();
    return;
  }
  const src = thinkingAssetUrl(selection.thinkingIndicatorFile);
  const root = document.querySelector("[data-chat-flow]") || document.body;
  try {
    const candidates = root.querySelectorAll('span, div, p, button');
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (!el || el.closest(".we-picker, .we-qp, .we-repo-panel")) continue;
      if (el.children.length > 3) continue;
      const txt = (el.textContent || "").trim();
      if (!txt || txt.length > 48 || !THINKING_TEXT_RE.test(txt)) continue;
      let img = el.querySelector(':scope > img[data-we-thinking-live="1"]');
      if (!img) {
        img = document.createElement("img");
        img.setAttribute("data-we-thinking-live", "1");
        img.setAttribute("alt", "");
        img.className = "we-thinking-live-icon";
        img.draggable = false;
        el.insertBefore(img, el.firstChild);
      }
      if (img.getAttribute("src") !== src) img.setAttribute("src", src);
    }
  } catch { /* ignore */ }
}

function syncThinkingIndicatorRuntime() {
  if (typeof document === "undefined" || !document.body) return;
  const active = typeof selection !== "undefined" && selection
    && selection.thinkingIndicatorMode === "custom"
    && Boolean(selection.thinkingIndicatorFile);
  if (!active) {
    disposeThinkingIndicatorRuntime();
    return;
  }
  patchThinkingDomOnce();
  if (!thinkingObserver && typeof MutationObserver === "function") {
    try {
      thinkingObserver = new MutationObserver(() => {
        if (!thinkingRaf && typeof requestAnimationFrame === "function") {
          thinkingRaf = requestAnimationFrame(patchThinkingDomOnce);
        }
      });
      thinkingObserver.observe(document.body, { childList: true, subtree: true });
    } catch { thinkingObserver = null; }
  }
}

function disposeThinkingIndicatorRuntime() {
  if (thinkingRaf && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(thinkingRaf);
    thinkingRaf = 0;
  }
  if (thinkingObserver) {
    try { thinkingObserver.disconnect(); } catch { /* ignore */ }
    thinkingObserver = null;
  }
  removeThinkingLiveNodes();
}

function ThinkingDefaultGlyph() {
  return React.createElement("svg", {
    width: 30, height: 30, viewBox: "0 0 32 32", fill: "none", "aria-hidden": "true",
    style: { color: "var(--we-accent, #4f8cff)" },
  },
    React.createElement("rect", {
      x: 4, y: 4, width: 24, height: 24, rx: 7,
      fill: "currentColor", fillOpacity: "0.14",
      stroke: "currentColor", strokeOpacity: "0.45", strokeWidth: "1.5",
    }),
    React.createElement("circle", { cx: 16, cy: 16, r: 5, fill: "currentColor", fillOpacity: "0.88" }),
    React.createElement("circle", { cx: 16, cy: 7.5, r: 1.6, fill: "currentColor" }),
    React.createElement("circle", { cx: 24.5, cy: 16, r: 1.6, fill: "currentColor" }),
    React.createElement("circle", { cx: 16, cy: 24.5, r: 1.6, fill: "currentColor" }),
    React.createElement("circle", { cx: 7.5, cy: 16, r: 1.6, fill: "currentColor" }),
  );
}

function ThinkingIndicatorCard(props) {
  const sel = props.sel || {};
  const compact = props.compact === true;
  const onMode = props.onThinkingIndicatorMode;
  const onSize = props.onThinkingIndicatorSize;
  const onCrisp = props.onThinkingIndicatorPixelCrisp;
  const onUpload = props.onUploadThinkingGif;
  const onReset = props.onResetThinkingGif;
  const fileRef = React.useRef(null);
  const [dragOver, setDragOver] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [errMsg, setErrMsg] = React.useState("");
  const [okMsg, setOkMsg] = React.useState("");

  const hasAsset = Boolean(sel.thinkingIndicatorFile);
  const mode = sel.thinkingIndicatorMode === "custom" && hasAsset ? "custom" : "default";
  const sizePx = Math.max(28, Math.min(48, Number(sel.thinkingIndicatorSize) || 36));
  const crisp = sel.thinkingIndicatorPixelCrisp === true;
  const assetUrl = thinkingAssetUrl(sel.thinkingIndicatorFile);

  const handleFile = async (file) => {
    if (!file || busy) return;
    setErrMsg(""); setOkMsg("");
    const ctype = (file.type || "").toLowerCase();
    if (!THINKING_ALLOWED_TYPES.includes(ctype)) {
      setErrMsg(weT("仅支持 GIF / PNG / WebP 动图或图标文件"));
      return;
    }
    if (file.size > THINKING_GIF_MAX_BYTES) {
      setErrMsg(weT("动图文件过大，上限 15 MB"));
      return;
    }
    setBusy(true);
    try {
      const dims = await probeThinkingImageDims(file);
      const res = await onUpload(file, dims);
      if (res && res.ok) setOkMsg(weT("已导入并启用思考态动图"));
      else if (res && res.error) setErrMsg(res.error);
    } catch (e) {
      setErrMsg(String((e && e.message) || e || weT("导入失败")));
    }
    setBusy(false);
  };

  const handleReset = async () => {
    if (busy || (!hasAsset && mode === "default")) return;
    setErrMsg(""); setOkMsg(""); setBusy(true);
    try {
      await onReset();
      setOkMsg(weT("已恢复默认思考态图标"));
    } catch (e) {
      setErrMsg(String((e && e.message) || e || weT("重置失败")));
    }
    setBusy(false);
  };

  return React.createElement("div", { className: "we-picker__section", key: "thinking-indicator-section" },
    React.createElement("div", { className: "we-picker__section-head" },
      React.createElement("span", { className: "we-picker__section-label" },
        compact ? weT("思考态动图") : weT("思考态动图（Thinking Indicator）")),
      React.createElement("span", { className: "we-picker__hint" },
        mode === "custom" ? weT("自定义 · {px}px", { px: sizePx }) : weT("默认图标")),
    ),
    !compact && React.createElement("div", { className: "we-picker__hint" },
      weT("自定义对话中「正在处理 / 深度求索中…」左侧的思考态小人/动图，纯宿主渲染 0 Token 开销。")),
    // 实时预览条
    React.createElement("div", { className: "we-thinking-preview-wrap" },
      React.createElement("div", { className: "we-thinking-preview-row" },
        React.createElement("span", { className: "we-thinking-preview-slot", "aria-hidden": "true" },
          mode === "custom" && assetUrl
            ? React.createElement("img", {
                src: assetUrl, alt: "", draggable: false,
                className: "we-thinking-preview-img" + (crisp ? " is-pixel-crisp" : ""),
                style: { height: sizePx + "px", width: "auto", maxWidth: Math.round(sizePx * 1.65) + "px" },
              })
            : React.createElement(ThinkingDefaultGlyph, null)),
        React.createElement("span", { className: "we-thinking-preview-copy" },
          React.createElement("span", null, weT("正在处理，用时")),
          React.createElement("span", { className: "we-thinking-preview-sec" }, weT("12秒")),
          React.createElement("span", { "aria-hidden": "true" }, "···"),
        ),
      ),
      sel.thinkingIndicatorMeta && React.createElement("div", { className: "we-thinking-stats-row" },
        React.createElement("span", { className: "we-thinking-stats-badge" }, sel.thinkingIndicatorMeta),
        crisp && React.createElement("span", { className: "we-thinking-crisp-tag" }, weT("像素锐利")),
      ),
    ),
    // 拖拽上传区
    React.createElement("div", {
      className: "we-thinking-dropzone" + (dragOver ? " is-dragover" : ""),
      onDragOver: (e) => { e.preventDefault(); e.stopPropagation(); setDragOver(true); },
      onDragLeave: (e) => { e.preventDefault(); e.stopPropagation(); setDragOver(false); },
      onDrop: (e) => {
        e.preventDefault(); e.stopPropagation(); setDragOver(false);
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) void handleFile(f);
      },
    },
      React.createElement("div", { className: "we-thinking-dropzone-text" },
        React.createElement("span", { className: "we-thinking-dropzone-title" },
          busy ? weT("正在导入思考态动图…") : (hasAsset ? weT("拖拽或点击替换自定义 GIF") : weT("拖拽或点击导入自定义 GIF"))),
        React.createElement("span", { className: "we-thinking-dropzone-hint" },
          weT("支持标准 GIF / PNG / WebP（≤ 15 MB），≤ 64px 像素小人自动开启像素锐利")),
      ),
      React.createElement("button", {
        type: "button", className: "we-picker__btn we-picker__rate--active",
        disabled: busy,
        onClick: () => fileRef.current && fileRef.current.click(),
      }, busy ? weT("导入中…") : (hasAsset ? weT("更换 GIF") : weT("选择 GIF"))),
      React.createElement("input", {
        ref: fileRef, type: "file", accept: "image/gif,image/png,image/webp,.gif,.png,.webp",
        style: { display: "none" },
        onChange: (e) => {
          const f = e.target.files && e.target.files[0];
          try { e.target.value = ""; } catch { /* ignore */ }
          if (f) void handleFile(f);
        },
      }),
    ),
    !hasAsset && React.createElement("div", { className: "we-thinking-disabled-banner", role: "note" },
      weT("未导入自定义 GIF，请先上传；导入后将自动解锁动图尺寸与像素锐利选项。")),
    // 展示来源
    React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap" },
      ctlText(weT("展示来源")),
      React.createElement("div", { className: "we-picker__seg" },
        React.createElement("button", {
          type: "button",
          className: "we-picker__btn we-picker__rate" + (mode === "default" ? " we-picker__rate--active" : ""),
          disabled: busy,
          onClick: () => onMode("default"),
        }, weT("默认图标")),
        React.createElement("button", {
          type: "button",
          className: "we-picker__btn we-picker__rate" + (mode === "custom" ? " we-picker__rate--active" : ""),
          disabled: !hasAsset || busy,
          onClick: () => onMode("custom"),
        }, weT("自定义动图")),
      ),
    ),
    // 展示尺寸
    React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap" },
      ctlText(weT("展示尺寸")),
      React.createElement("div", { className: "we-picker__seg" },
        THINKING_SIZE_PRESETS.map((p) => React.createElement("button", {
          key: p.px, type: "button",
          className: "we-picker__btn we-picker__rate" + (hasAsset && sizePx === p.px ? " we-picker__rate--active" : ""),
          disabled: !hasAsset || busy,
          onClick: () => onSize(p.px),
        }, compact ? (p.px + "px") : p.label)),
      ),
    ),
    hasAsset && SliderRow(weT("尺寸微调"), 28, 48, 2, sizePx, onSize, "px", "thinking-size"),
    hasAsset && switchRow(weT("像素锐利模式"), crisp, (e) => onCrisp(e.target.checked), {
      key: "thinking-pixel-crisp",
      hint: weT("≤ 64px 像素风小人自动开启，保持清晰像素边缘不糊化"),
    }),
    React.createElement("div", { className: "we-thinking-footer" },
      !compact && React.createElement("span", { className: "we-picker__hint" },
        weT("纯宿主渲染 0 Token 开销；停用或恢复默认即彻底清除注入节点。")),
      React.createElement("button", {
        type: "button", className: "we-picker__btn",
        disabled: busy || (!hasAsset && mode === "default"),
        onClick: () => void handleReset(),
      }, weT("恢复默认图标")),
    ),
    okMsg && React.createElement("div", { className: "we-picker__hint", role: "status" }, okMsg),
    errMsg && React.createElement("div", { className: "we-picker__hint", role: "alert", style: { color: "#ef4444" } }, errMsg),
  );
}
