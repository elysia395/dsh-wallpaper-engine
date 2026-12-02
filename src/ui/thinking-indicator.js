/**
 * thinking-indicator.js — 1:1 对标 Prismux 思考态动图（Thinking Indicator）定制模块：
 *   1) 内置默认蓝鲸女仆（大肥鱼娘）96px HiDPI 图标（/wallpaper-engine/thinking-gif/default），
 *      与自定义 GIF 同源渲染，纯宿主层 0 LLM Token 开销；
 *   2) 内置 DeepSeek 大肥鱼思考态热词语录轮播（每 3.6s 平滑切换），实时预览条与对话流同步生效；
 *   3) 浏览器端拖拽/点击导入 GIF/PNG/WebP（≤ 15MB），自动探测尺寸（≤ 64px 自动启用像素锐利），
 *      经 `/wallpaper-engine/thinking-gif` 原子持久化；
 *   4) 1:1 Prismux ThinkingIndicatorCard 卡片组件（支持侧栏紧凑档与设置页完整档）。
 *
 * 契约：浏览器安全（无 import / require），构建期内联至主包工厂作用域。
 */

const THINKING_GIF_ROUTE = "/wallpaper-engine/thinking-gif";
const THINKING_DEFAULT_URL = "/wallpaper-engine/thinking-gif/default";
const THINKING_GIF_MAX_BYTES = 15 * 1024 * 1024;
const THINKING_ALLOWED_TYPES = ["image/gif", "image/png", "image/webp"];
const THINKING_QUOTE_INTERVAL_MS = 3600;
const THINKING_SIZE_PRESETS = [
  { px: 28, get label() { return weT("精致 28px"); } },
  { px: 36, get label() { return weT("推荐 36px"); } },
  { px: 44, get label() { return weT("醒目 44px"); } },
];
const THINKING_TEXT_RE = /(?:正在处理|深度求索中|思考中|Deep\s*diving|Thinking)/i;

/** 大肥鱼思考态轮播语录（全部经 weT 包装，支持中英双语切换）。 */
function getThinkingWhaleQuotes() {
  return [
    weT("deep... deep... 正在深潜求索中"),
    weT("大肥鱼甩尾思考中，莫催莫催"),
    weT("大肥鱼吐泡泡中，算力全开"),
    weT("正在呼叫梁总借点显存…"),
    weT("服务器繁忙？才没有，本鱼在憋大招"),
    weT("大肥鱼翻身中，灵感正在上浮"),
    weT("R1 脑回路狂转中，正在打捞最优解"),
    weT("正在狂嚼 Token，马上吐出答案"),
    weT("深海声呐扫描中，锁定目标代码"),
    weT("鱼脑过载警告，但问题不大！"),
  ];
}

let thinkingObserver = null;
let thinkingQuoteTimer = null;
let thinkingQuoteIdx = 0;
let thinkingRaf = 0;

function thinkingAssetUrl(file) {
  if (!file || typeof file !== "string") return "";
  return THINKING_GIF_ROUTE + "?v=" + encodeURIComponent(file);
}

function resolveActiveThinkingIcon() {
  const custom = typeof selection !== "undefined" && selection
    && selection.thinkingIndicatorMode === "custom"
    && Boolean(selection.thinkingIndicatorFile);
  return {
    isCustom: custom,
    src: custom ? thinkingAssetUrl(selection.thinkingIndicatorFile) : THINKING_DEFAULT_URL,
  };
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
    const nodes = document.querySelectorAll('[data-we-thinking-live="1"], [data-we-thinking-quote="1"]');
    for (let i = 0; i < nodes.length; i++) nodes[i].remove();
  } catch { /* ignore */ }
}

function updateLiveThinkingQuotes() {
  try {
    const quotes = getThinkingWhaleQuotes();
    if (!quotes.length) return;
    const text = quotes[thinkingQuoteIdx % quotes.length];
    const nodes = document.querySelectorAll('[data-we-thinking-quote="1"]');
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].textContent !== text) nodes[i].textContent = text;
    }
  } catch { /* ignore */ }
}

function patchThinkingDomOnce() {
  thinkingRaf = 0;
  if (typeof document === "undefined" || !document.body) return;
  const { isCustom, src } = resolveActiveThinkingIcon();
  const quotes = getThinkingWhaleQuotes();
  const quoteText = quotes.length ? quotes[thinkingQuoteIdx % quotes.length] : "";
  const root = document.querySelector("[data-chat-flow]") || document.body;
  try {
    const candidates = root.querySelectorAll("span, div, p, button");
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (!el || el.closest(".we-picker, .we-qp, .we-repo-panel")) continue;
      if (el.children.length > 4) continue;
      if (el.hasAttribute("data-we-thinking-quote")) continue;
      const txt = (el.textContent || "").trim();
      if (!txt || txt.length > 64 || !THINKING_TEXT_RE.test(txt)) continue;
      let img = el.querySelector(':scope > img[data-we-thinking-live="1"]');
      if (!img) {
        img = document.createElement("img");
        img.setAttribute("data-we-thinking-live", "1");
        img.setAttribute("alt", "");
        img.draggable = false;
        el.insertBefore(img, el.firstChild);
      }
      img.className = "we-thinking-live-icon" + (isCustom ? "" : " is-default-bob");
      if (img.getAttribute("src") !== src) img.setAttribute("src", src);
      if (quoteText) {
        let qEl = el.querySelector(':scope > span[data-we-thinking-quote="1"]');
        if (!qEl) {
          qEl = document.createElement("span");
          qEl.setAttribute("data-we-thinking-quote", "1");
          qEl.className = "we-thinking-live-quote";
          el.appendChild(qEl);
        }
        if (qEl.textContent !== quoteText) qEl.textContent = quoteText;
      }
    }
  } catch { /* ignore */ }
}

function syncThinkingIndicatorRuntime() {
  if (typeof document === "undefined" || !document.body) return;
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
  if (!thinkingQuoteTimer && typeof setInterval === "function") {
    thinkingQuoteTimer = setInterval(() => {
      thinkingQuoteIdx = (thinkingQuoteIdx + 1) % 10;
      updateLiveThinkingQuotes();
    }, THINKING_QUOTE_INTERVAL_MS);
  }
}

function disposeThinkingIndicatorRuntime() {
  if (thinkingRaf && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(thinkingRaf);
    thinkingRaf = 0;
  }
  if (thinkingQuoteTimer && typeof clearInterval === "function") {
    clearInterval(thinkingQuoteTimer);
    thinkingQuoteTimer = null;
  }
  if (thinkingObserver) {
    try { thinkingObserver.disconnect(); } catch { /* ignore */ }
    thinkingObserver = null;
  }
  removeThinkingLiveNodes();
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
  const [quoteIndex, setQuoteIndex] = React.useState(0);

  const quotes = getThinkingWhaleQuotes();
  const activeQuote = quotes[quoteIndex % quotes.length] || weT("deep... deep... 正在深潜求索中");

  React.useEffect(() => {
    if (typeof setInterval !== "function") return undefined;
    const id = setInterval(() => {
      setQuoteIndex((i) => (i + 1) % quotes.length);
    }, THINKING_QUOTE_INTERVAL_MS);
    return () => { if (typeof clearInterval === "function") clearInterval(id); };
  }, []);

  const hasAsset = Boolean(sel.thinkingIndicatorFile);
  const mode = sel.thinkingIndicatorMode === "custom" && hasAsset ? "custom" : "default";
  const sizePx = Math.max(28, Math.min(48, Number(sel.thinkingIndicatorSize) || 36));
  const crisp = sel.thinkingIndicatorPixelCrisp === true;
  const previewSrc = mode === "custom" ? thinkingAssetUrl(sel.thinkingIndicatorFile) : THINKING_DEFAULT_URL;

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
      setOkMsg(weT("已恢复默认大肥鱼思考态图标"));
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
        mode === "custom" ? weT("自定义 · {px}px", { px: sizePx }) : weT("默认大肥鱼 · {px}px", { px: sizePx })),
    ),
    !compact && React.createElement("div", { className: "we-picker__hint" },
      weT("自定义对话中思考态小人/动图与轮播语录，默认使用大肥鱼娘与 DeepSeek 热词轮播，纯宿主渲染 0 Token 开销。")),
    // 实时预览条（带轮播语录 + 点击换一句）
    React.createElement("div", { className: "we-thinking-preview-wrap" },
      React.createElement("div", { className: "we-thinking-preview-row" },
        React.createElement("span", { className: "we-thinking-preview-slot", "aria-hidden": "true" },
          React.createElement("img", {
            src: previewSrc, alt: "", draggable: false,
            className: "we-thinking-preview-img"
              + (mode === "custom" && crisp ? " is-pixel-crisp" : "")
              + (mode === "default" ? " is-default-bob" : ""),
            style: { height: sizePx + "px", width: "auto", maxWidth: Math.round(sizePx * 1.65) + "px" },
          })),
        React.createElement("span", { className: "we-thinking-preview-copy" },
          React.createElement("span", { className: "we-thinking-preview-quote" }, activeQuote),
          React.createElement("span", { className: "we-thinking-preview-sec" }, weT("12秒")),
        ),
        React.createElement("button", {
          type: "button",
          className: "we-picker__btn we-thinking-next-quote",
          title: weT("切换下一条大肥鱼思考语录预览"),
          onClick: () => setQuoteIndex((i) => (i + 1) % quotes.length),
        }, weT("换一句")),
      ),
      sel.thinkingIndicatorMeta && mode === "custom" && React.createElement("div", { className: "we-thinking-stats-row" },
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
    // 展示来源
    React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap" },
      ctlText(weT("展示来源")),
      React.createElement("div", { className: "we-picker__seg" },
        React.createElement("button", {
          type: "button",
          className: "we-picker__btn we-picker__rate" + (mode === "default" ? " we-picker__rate--active" : ""),
          disabled: busy,
          onClick: () => onMode("default"),
        }, weT("默认大肥鱼")),
        React.createElement("button", {
          type: "button",
          className: "we-picker__btn we-picker__rate" + (mode === "custom" ? " we-picker__rate--active" : ""),
          disabled: !hasAsset || busy,
          onClick: () => onMode("custom"),
        }, weT("自定义动图")),
      ),
    ),
    // 展示尺寸（默认大肥鱼与自定义动图均支持调尺寸）
    React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap" },
      ctlText(weT("展示尺寸")),
      React.createElement("div", { className: "we-picker__seg" },
        THINKING_SIZE_PRESETS.map((p) => React.createElement("button", {
          key: p.px, type: "button",
          className: "we-picker__btn we-picker__rate" + (sizePx === p.px ? " we-picker__rate--active" : ""),
          disabled: busy,
          onClick: () => onSize(p.px),
        }, compact ? (p.px + "px") : p.label)),
      ),
    ),
    SliderRow(weT("尺寸微调"), 28, 48, 2, sizePx, onSize, "px", "thinking-size"),
    hasAsset && mode === "custom" && switchRow(weT("像素锐利模式"), crisp, (e) => onCrisp(e.target.checked), {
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
      }, weT("恢复默认大肥鱼")),
    ),
    okMsg && React.createElement("div", { className: "we-picker__hint", role: "status" }, okMsg),
    errMsg && React.createElement("div", { className: "we-picker__hint", role: "alert", style: { color: "#ef4444" } }, errMsg),
  );
}
