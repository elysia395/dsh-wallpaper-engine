// Verify the emitted client bundle materializes + drives the DOM correctly
// under the DSH module-loader contract. Exercises apply(), syncLayers(), and
// confirms: wallpaper + scrim layers are `<body>` children (no shell.overlay),
// the four effect knobs (wallpaper blur/scrim/border/glass blur) push CSS
// variables, the picker renders, and automatic rotation is scoped to a
// user-defined rotation group (list) with its own interval.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
// 剥注释：共享的字符串感知实现（test/tools/js-text.mjs）。
import { stripComments, stripExportBlocks } from './tools/js-text.mjs';
// 刀3：样式族取文（8 个域模块 + 组装点，构建序拼接）——别再自己 readFileSync 单文件。
import { styleText, panelText, scopeText, clientText } from './tools/src-scope.mjs';
// P-D S3b：窄键 `rotationIntervalDefault` 必须与设置 schema 的默认值**同源**（下面有判据）。
import { DEFAULTS as SCHEMA_DEFAULTS, KINDS as SCHEMA_KINDS, FPS_CAP_VALUES as SCHEMA_FPS_CAP_VALUES } from '../lib/settings-schema.js';
// 分支级"改了 store 却没通知"的分析与审计工具**同源**（避免两份判据分叉）；
// `DEF`/`defName` 也从工具导入 —— 定义形态只有一份，形态补齐时两处一起动。
import { pathNotifications, definitionsOf, DEF, defName } from './tools/branch-notify.mjs';
// 判据工具（函数体取法）与本文件外的同类实现共用一份；**朴素**是契约的一部分（见该文件头）。
import { naiveBlockBody, naiveFuncSlice, braceBody } from './tools/assert-harness.mjs';

const React = {
  Fragment: 'Fragment',
  // Function initializers are invoked (lazy useState), matching real React.
  useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
  useEffect: () => {},
  useRef: (v) => ({ current: v }),
  // Minimal-but-real renderer: invoke function components so the picker tree
  // actually materializes (descriptors only for host elements).
  createElement: (type, props, ...children) =>
    typeof type === 'function' ? type(props || {}) : ({ type, props: props || null, children }),
};

const byId = {};
const rotationTimers = [];
const sceneFrameHeadCalls = [];
const sceneFrameDeleteCalls = [];
// 「关于」页签那行 star 数的请求计数（宿主路由 /star-count）：既判"切进去会问一次"，
// 也判"别的页签一次都不问"（TTL 内重复切回也不重问）。
const starCountCalls = [];
// CPU 动画渲染（scene-anim / APNG）的**反向**探针：本仓不提供那条路线，任何 <video>.src
// 指向 /scene-anim/<token> 都说明它被接了回来 —— 断言必须恒为空。
const animProbeSrcs = [];
// 同一个 src 赋值也记录**元素**：用于区分「探测视频」与「上屏的层内视频」
// （层内视频的 _parent 是 LAYER_ID 那个层节点）。
const animVideoEls = [];
const imgEls = [];
// 真 DOM 语义：`document.activeElement` 是**元素自己** `focus()` 的结果。焦点陷阱
// （trapModalTab）与模态框初始焦点（modalInitialFocus）都读它 ⇒ 挂载台必须真的实现，
// 否则这两条判据结构上不可达（同 pauseOnBlur 那次的修法：补语义，不把断言写弱）。
let activeEl = null;
function makeEl(tag) {
  return {
    tagName: tag.toUpperCase(),
    children: [],
    dataset: {},
    attributes: {},
    style: { _props: {}, setProperty(k, v) { this._props[k] = v; }, removeProperty(k) { delete this._props[k]; } },
    className: "",
    // 真 DOM 语义：className 与 classList 是同一份数据的两个视图（客户端两处都用 ——
    // 切层写过 className，复合成微推走 classList）。挂载台只实现 className 时，
    // classList 那一路会静默空转，断言也就无从下手。
    get classList() {
      const self = this;
      const parts = () => String(self.className || "").split(/\s+/).filter(Boolean);
      const write = (list) => { self.className = list.join(" "); };
      return {
        add(c) { const l = parts(); if (!l.includes(c)) l.push(c); write(l); },
        remove(c) { write(parts().filter((x) => x !== c)); },
        contains(c) { return parts().includes(c); },
      };
    },
    appendChild(c) { this.children.push(c); c._parent = this; if (c.id) byId[c.id] = c; return c; },
    remove() { if (this._parent) { const i = this._parent.children.indexOf(this); if (i >= 0) this._parent.children.splice(i, 1); } if (this.id) delete byId[this.id]; },
    setAttribute(k, v) { this.attributes[k] = v; },
    removeAttribute(k) { delete this.attributes[k]; },
    focus() { activeEl = this; },
    blur() { if (activeEl === this) activeEl = null; },
    querySelector() { return null; },
  };
}

const bodyEl = makeEl("body");
activeEl = bodyEl;
const document = {
  get activeElement() { return activeEl; },
  createElement: (t) => {
    const el = makeEl(t);
    if (t === 'video') {
      let _src = '';
      Object.defineProperty(el, 'src', {
        get: () => _src,
        set: (v) => {
          _src = String(v || '');
          if (_src.includes('/scene-anim/')) { animProbeSrcs.push(_src); animVideoEls.push({ el, src: _src }); }
        },
      });
    }
    if (t === 'img') {
      // 静态帧层（buildMedia 的 img 分支）的 src：用于锁定「回退静态帧必须带画面档位」。
      let _src = '';
      Object.defineProperty(el, 'src', {
        get: () => _src,
        set: (v) => { _src = String(v || ''); imgEls.push({ el, src: _src }); },
      });
    }
    return el;
  },
  getElementById: (id) => byId[id] || null,
  querySelector: () => null,
  // makeEl so injected <style id="we-font-patch"/"we-caret-patch"> elements are
  // tracked in byId and their textContent is assertable below.
  head: makeEl("head"),
  body: bodyEl,
  // 画布兜底色写在**根元素**上（见 src/live-layer.js 的 writeUnderlayColor）——
  // 挂载台没有它时那条路会静默空转，判据变成恒真。
  documentElement: makeEl("html"),
};

const localStorage = {
  // Select a wallpaper and enable rotation over a user-defined group; omit
  // effect knobs so the new DEFAULTS (scrim 0.25, border 0.35, blur 24) apply.
  _store: { 'dsh-wallpaper-engine:selection': JSON.stringify({
    id: 'a',
    rotationGroupId: 'g1',
    rotationEnabled: true,
    rotationGroups: [
      { id: 'g1', name: 'My list', interval: 5, order: 'sequence', wallpaperIds: ['a', 'b'] },
    ],
    // 场景 C 记着画面档位 3：锁定「静态帧必须按该壁纸记住的档位加载」。
    frameVariants: { c: 3 },
  }) },
  getItem(k) { return this._store[k] ?? null; },
  setItem(k, v) { this._store[k] = v; },
  removeItem(k) { delete this._store[k]; },
};
// 槽位是否已有 GPU 抓帧（场景 C）：DELETE 后翻假，模拟真宿主的磁盘状态。
let cccGpuPinned = true;
// P2-L：宿主 unlink 失败时回 200 + removed:false（文件其实还在磁盘上）。
let cccClearUnlinkFails = false;
// 库存加载失败的模拟开关（P3-11 0b：错误态 + 「重试」恢复的往返断言用）。与 `cccClearUnlinkFails`
// 同款：测试里翻它，然后走**真实**的重载路径（页签的「刷新」按钮 → onRefresh → loadInventory）。
let inventoryFails = false;
const inventoryCalls = []; // /inventory 请求次数（sceneVideo 时序补拉断言用）
// 首载期截取渲染（P3-11 尾账）：`!sel.loaded` 那条「扫描 Wallpaper Engine…」只在**库存应答
// 落定之前**可见，而本夹具的启动链是 await 过的 ⇒ 它在默认夹具里结构上不可达（当时如实记在
// 归档计划里，没有降级成打印）。这里给 `/inventory` 的**应答投递**加一个闸门：先挂住 →
// 渲染一次拿到首载态 → 放行 → 再渲染证明那个窗口真的关上了（只断言"看见了提示"可能只是
// 渲染函数恒返回同一棵树 ⇒ 三条断言一起空转）。
let releaseInventoryHold = null;
const inventoryHold = new Promise((resolve) => { releaseInventoryHold = resolve; });
const fetchNow = (url, opts) => {
  const u = String(url);
  const method = (opts && opts.method) || 'GET';
  if (u.includes('/wallpaper-engine/inventory')) {
    inventoryCalls.push(u);
    if (inventoryFails) {
      return Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({ error: '测试用宿主故障' }) });
    }
  }
  // GPU 抓帧缓存的 HEAD 探测 / DELETE 清除（面板提示与清除入口）：
  // 场景 C（/scene-frame/ccc）假装缓存里已有 _gpu.png。
  if (method === 'HEAD') {
    sceneFrameHeadCalls.push(u);
    return Promise.resolve({
      ok: true, status: 204,
      headers: { get: (k) => {
        const key = String(k).toLowerCase();
        const pinned = u.includes('/scene-frame/ccc') && cccGpuPinned;
        if (key === 'x-we-gpu') return pinned ? '1' : '0';
        // 预览窗口要显示实时帧的像素尺寸（宿主从 PNG 的 IHDR 读）。
        if (key === 'x-we-gpu-w') return pinned ? '2488' : null;
        if (key === 'x-we-gpu-h') return pinned ? '1376' : null;
        if (key === 'x-we-gpu-ar') return pinned ? '1.8081' : null;
        return null;
      } },
    });
  }
  if (method === 'DELETE') {
    sceneFrameDeleteCalls.push(u);
    if (cccClearUnlinkFails) {
      // 分桶后的宿主契约：unlink 真失败（权限/占用）= 500 + unlink-failed（不再有
      // "200 + removed:false 的假成功"——200 现在 = 清除达成，含"本桶本来就没有"）。
      return Promise.resolve({
        ok: false, status: 500,
        json: () => Promise.resolve({ ok: false, removed: false, error: 'unlink-failed', code: 'EACCES' }),
      });
    }
    // 真宿主语义：DELETE 删掉 <key>_gpu.png → 之后 HEAD 回到 X-WE-GPU=0。
    if (u.includes('/scene-frame-cache/ccc')) cccGpuPinned = false;
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, removed: true }) });
  }
  // CPU 动画渲染的进度端点：这里保留一个应答，用来**证明客户端从不请求它**
  // （真请求了就会在 animProbeSrcs 之外留下痕迹，故一并把它当作陷阱）。
  if (u.includes('/scene-anim-progress/')) {
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ percent: 100 }) });
  }
  // Route the settings GET: host reports dsh-better-sidebar as installed +
  // enabled (→ the 侧栏玻璃 control group must render), while keeping settings
  // empty so loadPersisted takes the "host has nothing yet → migrate the
  // localStorage seed" path the rest of the harness relies on.
  if (u.includes('/wallpaper-engine/settings')) {
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, betterSidebar: true }) });
  }
  // 「关于」页签的 star 数（宿主代取 GitHub 的那条路由）。**计数器是判据的一半**：
  // "别的页签一次都不发"要能被数出来（见下面关于页那段）。
  if (u.includes('/wallpaper-engine/star-count')) {
    starCountCalls.push(u);
    return Promise.resolve({
      ok: true, status: 200,
      json: () => Promise.resolve({ ok: true, count: 428, fetchedAt: 1759290000000, stale: false }),
    });
  }
  return Promise.resolve({
  ok: true, status: 200,
  json: () => Promise.resolve({
    installDir: "D:/we", total: 34, portableCount: 33,
    playlists: [
      { id: "p1", name: "Test playlist", order: "sequence", wallpaperIds: ["a", "b", "c"], total: 3, portableCount: 2 },
    ],
    wallpapers: [
      // 30 synthetic videos force pagination (33 playable cards → 2 pages at 24/page).
      // All carry contentrating "Everyone" so they stay visible under the
      // default Everyone filter.
      ...Array.from({ length: 30 }, (_, i) => ({
        id: "w" + i, title: "Wall " + i, type: "video", playable: true, own: true, media: "/wallpaper-engine/media/w" + i, preview: null,
        contentrating: "Everyone",
      })),
      // schemeColor = 作者配色（宿主 inventory 的同一字段）：a 有值 ⇒ 画布兜底色必须落到
      // 根元素；b 是 WE 新建工程的默认值 0 0 0 ⇒ 视作"没填"，兜底色必须**不设**。
      { id: "a", title: "Video A", type: "video", playable: true, own: true, media: "/wallpaper-engine/media/xyz", preview: null, contentrating: "Everyone", schemeColor: "rgb(18, 52, 86)" },
      { id: "b", title: "Video B", type: "video", playable: true, own: true, media: "/wallpaper-engine/media/def", preview: null, contentrating: "Everyone", schemeColor: "rgb(0, 0, 0)" },
      { id: "c", title: "Scene C", type: "scene", playable: false, own: true, media: null, preview: "/wallpaper-engine/preview/ccc", frameUrl: "/wallpaper-engine/scene-frame/ccc", contentrating: "Everyone" },
      { id: "d", title: "Scene D (no frame)", type: "scene", playable: false, own: true, media: null, preview: null, frameUrl: null, contentrating: "Everyone" },
      // e is PG13 and must be excluded under the default Everyone filter.
      { id: "e", title: "PG13 E", type: "web", playable: true, own: true, media: "/wallpaper-engine/media/pg", preview: null, contentrating: "PG13" },
    ],
  }),
  });
};

// 闸门只挡**投递**（fetchNow 已经同步跑完 ⇒ `inventoryCalls` 照样记下这次请求），不挡请求发出。
const fetch = (url, opts) => {
  const res = fetchNow(url, opts);
  return String(url).includes('/wallpaper-engine/inventory') ? inventoryHold.then(() => res) : res;
};

// 变异测试钩子：默认读构建产物，DSH_MUT_LIB 指向变异副本时读它。
const code = readFileSync(process.env.DSH_MUT_LIB || new URL('../lib/client.js', import.meta.url), 'utf8');
// ADR-0016 第三刀：玻璃写入/摘除（glass.js / glass-layer.js）随玻璃包出产物 ⇒
// 「写入面」判据读双产物拼接；CSS 门控选择器只住玻璃包产物（第四刀）。
const glassCode = readFileSync(new URL('../packages/glass/lib/client.glass.js', import.meta.url), 'utf8');
const writeFace = code + glassCode;
const independentSidebarSelector = 'body[data-we-glass-page][data-we-sidebar-glass] [data-we-surface-plate="right-sidebar"]';
const wallpaperGatedSidebarSelector = 'body[data-we-sidebar-glass][data-we-wallpaper] [data-dsh-better-sidebar]';
assert.ok(glassCode.includes(independentSidebarSelector), 'sidebar glass must not require an active wallpaper');
assert.ok(!glassCode.includes(wallpaperGatedSidebarSelector), 'legacy wallpaper-gated sidebar selector must be removed');
// ── 页面玻璃的门（用户报障：玻璃只在设了壁纸后才生效）────────────────────────────
// 口径：整页的玻璃令牌映射挂 **data-we-glass-page**（glass.js 恒挂：插件在跑就挂，
// 与有没有壁纸无关）；**data-we-wallpaper** 只剩"页面让开、露出壁纸层"那两条
// （bg-base / sidebar-fill 置透明）—— 壁纸不在场时那两条必须**不**生效，否则页面基色
// 会变透明（窗口底板透出来）。下面两条互为负对照：把映射锚回壁纸门 ⇒ 第一条红；
// 把让开那两条挪进页面玻璃块 ⇒ 第二条红。
// 朴素块体切片：实现在 `test/tools/assert-harness.mjs`（契约 = 两个 `indexOf`，不跳字符串/注释）。
const blockBodyOf = (needle, face) => naiveBlockBody(face || code, needle);
const pageGlassBlock = blockBodyOf('body[data-we-glass-page] {', glassCode); // 页玻璃锚点在玻璃包产物里
const wallpaperBlock = blockBodyOf('body[data-we-wallpaper] {');
assert.ok(pageGlassBlock && pageGlassBlock.includes('--dsw-alias-bg-layer-1')
  && pageGlassBlock.includes('--dsw-alias-markdown-code-block'),
  'page-glass token mapping must sit on body[data-we-glass-page] (glass works without a wallpaper)');
// ⚠️ 作用域是**整页**，不是聊天流：5cabb9e1 曾把它收窄成 :where([data-chat-flow])，
//    于是宿主自己的侧栏按钮 / 右栏页签栏 / 设置窗卡片全部退回实底（用户报障）。
//    这条负对照把"再收窄回去"钉成红。
//    扫面 = 玻璃产物（ADR-0016 第四刀后 CSS 门控选择器只住 `packages/glass/lib/client.glass.js`；
//    旧写法扫主产物 `code` ⇒ 选择器根本不在那个文件里，判据恒真）。
const narrowsPageGlassToChatFlow = (face) => /body\[data-we-glass-page\]\s*:where\(\[data-chat-flow\]\)/.test(face);
assert.ok(!narrowsPageGlassToChatFlow(glassCode),
  'page-glass token mapping must stay page-wide (host chrome outside the chat flow needs it too)');
// 负对照自证（牙）：同一个谓词喂一处合成字符串必须判红 —— 否则"没扫到"与"不存在"分不清。
assert.ok(narrowsPageGlassToChatFlow('body[data-we-glass-page] :where([data-chat-flow]) { --dsw-alias-bg-layer-1: red; }'),
  'negative control: the narrowing predicate must see the exact regression shape');
// ── 跨插件内联令牌：让页面让开的规则（门拆分后各管一枚令牌）必须带 !important ─────────
// 全界面插件（如 DS Bot 的 Bot 模式）用 DSH 的 ctx.theme.overrideTokens 给宿主上色，
// 宿主把合成后的令牌以**内联样式**写在 <body> 上。普通作者声明输给内联声明 ⇒ 页面基色 /
// 侧栏填充保持不透明，壁纸层被盖死（现场：DS Bot 模式下壁纸完全不可见）。作者
// !important 声明按层叠规则压过内联普通声明 ⇒ 壁纸在场期间这些令牌归本插件。
// 中栏基色只挂壁纸门（对话区透壁纸与玻璃行无关）；侧栏填充**额外挂玻璃门**
// （产品口径 2026-11-05 修订，取代 10-29 的「与玻璃行无关」：玻璃行关掉后回到
// ADR-0010 D2「除内容区壁纸外全部原生」，左右栏不再透壁纸）。
// !important 仍必须保留以压过宿主的内联主题令牌。
const bgLetThrough = (block) => /--dsw-alias-bg-base:\s*transparent\s*!important/.test(block || '');
const fillLetThrough = (block) => /--dsw-specific-sidebar-fill:\s*transparent\s*!important/.test(block || '');
const glassPageLight = blockBodyOf('body[data-we-wallpaper][data-we-glass-page] {');
const glassPageDark = blockBodyOf('body[data-ds-dark-theme][data-we-wallpaper][data-we-glass-page] {');
// bg-base 是**继承**的：必须挂在 body（壁纸门，玻璃无关）才能让中栏整条链路透壁纸。
assert.ok(bgLetThrough(wallpaperBlock),
  'bg-base must be let through on <body> under the wallpaper gate — it inherits, so clearing it on the conversation slot alone leaves opaque ancestors covering the wallpaper');
// sidebar-fill 额外挂玻璃门：玻璃行关掉后左右栏 / 顶栏回宿主原生（ADR-0010 D2）。
assert.ok(fillLetThrough(glassPageLight) && fillLetThrough(glassPageDark),
  'sidebar-fill must be let through by wallpaper AND glass gates (glass row off ⇒ sidebars go native per ADR-0010 D2)');
// ── #374 壁纸模式下会话滚动条与壁纸融合 ─────────────────────────────────────────
// 症状：壁纸模式下窗口右缘那条常驻滚动条（宿主给它配了 scrollbar-gutter: stable，
// 见 docs/CODE-STRUCTURE.md 的 [data-conversation-scroll] = _scrollBody）压着主题色的
// 槽底 / 拇指，与壁纸两张皮。修法：壁纸门下把槽底清透明、拇指换中性半透明。
// **拇指那条必须挂 :not([data-we-glass-page])** —— 玻璃行开着时 #157 已把四个
// --dsw-alias-scrollbar-* 令牌接进插件取色，盖上去就等于把它打回中性色。
const conversationScrollbarRules = (face) => ({
  track: /body\[data-we-wallpaper\]\s*\[data-conversation-scroll\]::-webkit-scrollbar-track\s*\{[^}]*background:\s*transparent\s*!important/.test(face),
  thumbGated: /body\[data-we-wallpaper\]:not\(\[data-we-glass-page\]\)\s*\[data-conversation-scroll\]::-webkit-scrollbar-thumb\s*\{[^}]*background-color:\s*rgba\(/.test(face),
});
const convScrollbar = conversationScrollbarRules(code);
assert.ok(convScrollbar.track,
  '#374：壁纸门下会话滚动容器的滚动条槽底必须清成 transparent（壁纸从槽位透出来）');
assert.ok(convScrollbar.thumbGated,
  '#374：拇指着色必须挂 :not([data-we-glass-page])（玻璃行开着时 #157 在管，别覆盖它）');
// 负对照自证（牙）：同一个谓词喂「没清槽底 / 拇指没挂玻璃豁免」的合成形态必须判红 ——
// 否则"没扫到规则"与"规则形态不对（比如漏了豁免、把 #157 打回去）"分不清。
{
  const noGate = conversationScrollbarRules(
    'body[data-we-wallpaper] [data-conversation-scroll]::-webkit-scrollbar-thumb { background-color: rgba(128,128,128,.45) !important; }');
  assert.ok(!noGate.track && !noGate.thumbGated,
    '#374 负对照：漏了槽底透明 / 漏了玻璃豁免的形态必须判红（判据不是恒真）');
}
assert.ok(!fillLetThrough(wallpaperBlock),
  'sidebar-fill must NOT be let through by the wallpaper gate alone — that would keep sidebars translucent with the glass row off');
// D2 的另一半：右栏没有自己的实底，玻璃行关掉时要补一块（否则跟着继承的 bg-base 一起透）。
assert.ok(code.includes('[data-we-wallpaper]:not([data-we-glass-page]) [data-sidebar-right-panel][data-sidebar-right-open]'),
  'the right sidebar needs an opaque base with the glass row off — and only while OPEN (an unconditional base covers the collapse button when the panel is closed)');
// 负对照（牙）：同一条 bg-base 判据对"去掉 !important 的同一块"必须判假 ——
// 否则"没扫到"与"写了但没带 !important"分不清（后者会被宿主的 <body> 内联令牌压掉）。
assert.ok(!bgLetThrough((wallpaperBlock || '').replaceAll('!important', '')),
  'negative control: the token let-through assertion must fail when !important is stripped');
assert.ok(/setAttribute\("data-we-glass-page", "on"\)/.test(writeFace)
  && /removeAttribute\("data-we-glass-page"\)/.test(writeFace),
  'the page-glass anchor must be mounted by glass.js and removed on dispose (paired; both halves in the glass bundle)');
assert.ok(glassCode.includes('body[data-we-sidebar-glass] :where([data-we-surface-runtime="content"])'),
  'sidebar content surfaces must follow both the sidebar switch and runtime ownership',
);
assert.ok(wallpaperBlock && code.includes('html[data-theme="light"] body[data-we-wallpaper][data-we-glass-page]:not([data-ds-dark-theme])'),
  'the wallpaper-only let-through lives on <body> under the wallpaper gate; the light-scheme text boost follows the glass row (ADR-0016: glass off = native labels)');
// #431：空窗补偿必须同时要求「html 已解析为 dark」与「body 深色标记缺席」。
// 只留前一条 ⇒ 正常深色主题下也会把字刷成浅色（跟用户自定义字色打架）；
// 只留后一条 ⇒ 又回到「用深色标记缺席反推浅色」那个病。两条都要，且作用域只到左栏座位。
assert.ok(/html\[data-theme="dark"\][^{]*div:has\(> \[data-slot="sidebar"\]\)/.test(code),
  '#431: the dark-marker window needs a left-sidebar-scoped label fallback (html resolved dark + body marker missing)');
assert.ok(/html\[data-theme="light"\] body\[data-we-wallpaper\][^;]*html\[data-ds-theme-source="light"\] body\[data-we-wallpaper\]/.test(code)
  && !/html:not\(\[data-theme="dark"\]\)/.test(code),
  '#431: the light-scheme text boost must be gated on the RESOLVED html theme, not on the transient body marker');
assert.ok(!/html\[data-theme="dark"\] body\[data-we-wallpaper\]\[data-we-glass-page\] div:has\(> \[data-slot="sidebar"\]\)/.test(code),
  '#431 negative control: the fallback must stay gated on the MISSING body dark marker — dropping that clause makes it fight normal dark mode');
// #431 同族纪律：`:not([data-ds-dark-theme])` 只能当 belt，不能单独当判据。
// 主包页面级 —— 每一行带这个条件的选择器都必须在**同一行**写明 html 的显式主题证据
// （data-theme / data-ds-theme-source / 两者都缺席时的回退）；单靠「深色标记缺席」就是
// 原来那个病：空窗期把浅色判据命中，黑字压上深色壁纸。
const mainNeg = code.split('\n').filter((l) => l.includes(':not([data-ds-dark-theme])'));
assert.ok(mainNeg.length > 0 && mainNeg.every((l) => /html\[data-(theme|ds-theme-source)=|html:not\(\[data-theme\]/.test(l)),
  '#431: every page-level "body lacks the dark marker" selector must prove the theme from <html> on the same line — '
  + (mainNeg.find((l) => !/html\[data-(theme|ds-theme-source)=|html:not\(\[data-theme\]/.test(l)) || ''),
);
// 负对照：老的裸判据必须被这条判据抓到（否则规则只是看着好看）。
assert.ok(!/^\s{2}body\[data-we-wallpaper\]\[data-we-glass-page\]:not\(\[data-ds-dark-theme\]\) \{$/m.test(code),
  '#431 negative control: the old bare "body lacks the dark marker → light" selector must be gone from the page stylesheet');
// 玻璃包唯一的例外：hover-preview 的白底（自带底板、配宿主浅色分支的深字，空窗期反而是对的）。
// 例外必须只落在预览锚点上 —— 换别的面就等于把同一个病搬进玻璃包。
const glassNeg = glassCode.split('\n').filter((l) => l.includes(':not([data-ds-dark-theme])'));
assert.ok(glassNeg.length > 0 && glassNeg.every((l) => l.includes('data-changes-hover-preview') || l.includes('data-changes-preview-path')),
  '#431: the only allowed bare negative inference is the hover-preview plate; got '
  + (glassNeg.find((l) => !l.includes('data-changes-hover-preview') && !l.includes('data-changes-preview-path')) || '').slice(0, 160),
);
assert.ok(!/body:not\(\[data-ds-dark-theme\]\)\[data-we-glass-page\] \[data-slot="sidebar"\]/.test(glassCode),
  '#431 negative control: the preview-only exemption must not swallow a sidebar-shaped rule');
// 宿主清底保留双门控，但只匹配挂载点外壳；未知插件的同名类不得被命中。
const clearGated = (suffix) => 'body[data-we-wallpaper][data-we-adapter="browser"]' + suffix;
const hostFrame = ' > #root > [class*="_frame"]:not([data-we-surface-preserve])';
const hostRoot = hostFrame + ' > [class*="_root"]:not([data-we-surface-preserve])';
// 宿主 0.30.1 在 #root 与 _frame 之间插入 [data-slot="root"]（display:contents）；
// 只匹配直挂路径会把 frame 漏成 sidebar-fill 实色（#310）。
const hostFrameSlot = ' > #root > [data-slot="root"] > [class*="_frame"]:not([data-we-surface-preserve])';
const hostRootSlot = hostFrameSlot + ' > [class*="_root"]:not([data-we-surface-preserve])';
assert.ok(code.includes(clearGated(',')),
  'the page canvas fallback must remain wallpaper+browser gated');
assert.ok(code.includes(clearGated(hostFrame)) && code.includes(clearGated(hostRoot)),
  'the container fallback must be limited to the outer host frame/root');
assert.ok(code.includes(clearGated(hostFrameSlot)) && code.includes(clearGated(hostRootSlot)),
  'the container fallback must also cover hosts that wrap the frame in [data-slot="root"]');
assert.ok(!code.includes(clearGated(' [class*="_frame"]')) && !code.includes(clearGated(' [class*="_root"]')),
  'the container fallback must not clear arbitrary third-party roots');
assert.ok((blockBodyOf(clearGated(hostRootSlot + ' {')) || '').includes('background: transparent !important'),
  'the known host canvas still needs an effective transparent fallback');
// AppFrame 本体锚点：宿主自己的 CSS 也用它上底（`[data-shell-overlay]` 是 layout 包写在
// AppFrame 直接子节点上的稳定锚点）。这条不依赖 adapter、也不依赖 AppFrame 是不是 #root
// 的直系子元素；停玻璃行后 frame 底若不透明会整片盖住 z-index:-2 的壁纸层。
const appFrameClear = 'body[data-we-wallpaper] :has(> [data-shell-overlay])';
assert.ok(code.includes(appFrameClear),
  'the AppFrame itself must be cleared under wallpaper (host paints it via the same [data-shell-overlay] anchor)');
assert.ok((blockBodyOf(appFrameClear + ' {') || '').includes('background: transparent !important'),
  'the AppFrame clear rule must actually set a transparent background');
assert.ok(!/(?:^|\n)\s*:has\(> \[data-shell-overlay\]\)\s*\{/.test(code),
  'negative control: the AppFrame clear must stay wallpaper-gated (no ungated host background rewrite)');
// 桌面壳 AppFrame 在 Windows titlebar 形态下把整块 frame 底刷成 --dsw-specific-sidebar-fill；
// 壁纸激活时必须清 frame 容器（不能依赖玻璃行的 token 清空），否则停玻璃行后壁纸被整片盖住。
const desktopClear = (suffix) => 'body[data-we-adapter^="desktop-"][data-we-wallpaper]' + suffix;
assert.ok(code.includes(desktopClear(' > #root')) && code.includes(desktopClear(hostFrame)) && code.includes(desktopClear(hostRoot)),
  'desktop shell AppFrame canvas must stay transparent under wallpaper, independent of the glass row (Windows titlebar paints frame with sidebar-fill)');
assert.ok(code.includes(desktopClear(hostFrameSlot)) && code.includes(desktopClear(hostRootSlot)),
  'desktop fallback must cover the [data-slot="root"] wrapper (host 0.30.1 inserts it between #root and _frame)');
assert.ok(!code.includes(desktopClear(' [class*="_frame"]')),
  'desktop fallback must not clear arbitrary nested frames');
assert.ok((blockBodyOf(desktopClear(hostRootSlot + ' {')) || '').includes('background: transparent !important'),
  'the desktop host canvas fallback must actually clear the frame background');
assert.ok((blockBodyOf(desktopClear(hostRootSlot + ' {')) || '').includes('background: transparent !important'),
  'the desktop wrapper path must actually clear the frame background');
console.log('sidebar glass selectors are wallpaper-independent: true · page glass is anchored on data-we-glass-page: true · desktop shell frame stays clear under wallpaper');
// #255⑤：滑杆右侧数值**默认可输入**（不再 opt-in）；拖动期只改 input.value，不写父级 textContent。
{
  const at = code.indexOf('function SliderRow(');
  const rest = at >= 0 ? code.slice(at) : '';
  const boundary = /\n\s*function [A-Za-z_$]/.exec(rest);
  const sliderSrc = boundary ? rest.slice(0, boundary.index) : rest;
  assert.ok(sliderSrc, 'SliderRow 必须能在产物里定位');
  assert.ok(sliderSrc.includes('opts.numberEdit !== false && !preformatted'),
    '滑杆数值框默认开启（#255⑤：右侧数字只能看不能改是用户报障那条）');
  assert.ok(!sliderSrc.includes('Boolean(opts.numberEdit)'), '旧的 opt-in 默认已被移除');
  const iInput = sliderSrc.indexOf('.we-picker__value-input');
  const iOut = sliderSrc.indexOf('.we-picker__value"');
  assert.ok(iInput >= 0 && iOut > iInput && sliderSrc.includes('input.value = String(el.value)'),
    'numberEdit 行拖动期必须先认输入框并只改 input.value（写 textContent 会抹掉 React 输入框子树）');
  // #255⑤ 后半：23 处「值+单位」预格式化后缀已改裸单位（否则那些行仍只读）；
  // 唯一保留的预格式化是吉祥物大小（显示倍率刻度 ≠ 存储刻度，保持只读）。
  const readSrc = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
  const bareUnitFiles = ['packages/glass/src/glass-panel.js', 'packages/glass/src/glass-presets-panel.js', 'src/panel-tabs/effects.js', 'src/panel-tabs/appearance.js'];
  const leftovers = bareUnitFiles.filter((rel) => /\+ "(?:px|%)"/.test(readSrc(rel)));
  assert.ok(leftovers.length === 0, '滑杆后缀应已全部改裸单位（仍预格式化的文件：' + leftovers.join(', ') + '）');
  assert.ok(/Math\.round\(sel\.ropeScale \* 100\) \+ "%"/.test(readSrc('src/panel-tabs.js')),
    '吉祥物大小保持预格式化只读回显（倍率刻度不同）');
}
// A3 之后客户端产物不再只有主 bundle 一份：packages/{fx,parallax}/lib/client.*.js 各自在
// 同一个 loader 上注册一份 bundle（id = 子包真实包名）。所以这里收**数组**，主 bundle = 第一份。
const cap = { handoffs: [] };
const sandbox = {
  window: {
    __ModuleLoader__: { load: (h) => { cap.handoffs.push(h); } },
    setTimeout: (fn, ms) => {
      const token = { fn, ms, cleared: false, via: 'window' };
      rotationTimers.push(token);
      return token;
    },
    clearTimeout: (token) => { if (token) token.cleared = true; },
  },
  document, localStorage, fetch, React,
  // 浏览器里裸 setTimeout/setInterval 就是 window 上的 —— 沙箱必须同样提供：
  // 只用裸全局的代码路径（live 心跳、转码进度轮询）否则会静默抛错，
  // 让这类行为断言变成假绿。
  setTimeout: (fn, ms) => {
    const token = { fn, ms, cleared: false, via: 'bare' };
    rotationTimers.push(token);
    return token;
  },
  clearTimeout: (token) => { if (token) token.cleared = true; },
  setInterval: (fn, ms) => {
    const token = { fn, ms, cleared: false, interval: true, via: 'interval' };
    rotationTimers.push(token);
    return token;
  },
  clearInterval: (token) => { if (token) token.cleared = true; },
};
// 事件监听表：客户端把未聚焦/遮挡与 ESC 处理器注册在 window/document 上。挂载台默认**没有**
// `addEventListener`，加上它（纯追加、不影响既有断言）才能让"注册了没有 / 派发后行为"可判。
// 注意处理器本身注册在 `useEffect` 里，而 mock React 的 `useEffect` 是空实现 ⇒ 需要那类断言的
// 用例要**临时**把它换成收集器（见 ESC 那段），跑完立刻还原。
const winListeners = {};
const docListeners = {};
const addListenerTo = (reg) => (ev, fn) => { (reg[ev] ||= []).push(fn); };
const removeListenerFrom = (reg) => (ev, fn) => {
  const a = reg[ev]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
};
sandbox.window.addEventListener = addListenerTo(winListeners);
sandbox.window.removeEventListener = removeListenerFrom(winListeners);
document.addEventListener = addListenerTo(docListeners);
document.removeEventListener = removeListenerFrom(docListeners);

// 可控时钟：「帧率上限」按钮只有走到门禁的**冷缓存**分支（probeGpuFramePin 的
// 30s TTL 过期）才能被行为断言测出是否真的走了门禁 —— 否则按钮路径与「选壁纸」
// 路径共用同一条 gpuFramePins 缓存命中，改回直调也照样绿。
const RealDate = Date;
const nowOffset = 0;
const FakeDate = function (...a) { return a.length ? new RealDate(...a) : new RealDate(RealDate.now() + nowOffset); };
FakeDate.now = () => RealDate.now() + nowOffset;
FakeDate.parse = RealDate.parse; FakeDate.UTC = RealDate.UTC; FakeDate.prototype = RealDate.prototype;
sandbox.Date = FakeDate;
vm.createContext(sandbox);
new vm.Script(code, { filename: 'client.js' }).runInContext(sandbox);

assert.ok(cap.handoffs.length >= 1, '主 bundle 必须且只能在 loader 上注册一份（拿到 ' + cap.handoffs.length + ' 份）');
const { id, factory } = cap.handoffs[0];
console.log('registered id:', id);

const requireMock = (spec) => {
  if (spec === 'react') return React;
  if (spec === 'react-dom') return { createPortal: (node) => node }; // modal renders inline in the mock
  throw new Error('unexpected require: ' + spec);
};
const exportsObj = factory(requireMock);
// #255⑤ 起滑杆右侧默认是可输入的 NumberValueInput（数值 input + 单位 span）⇒ 回显判据按子树
// 拼接：数值取 input 的 props.value、单位取文本子节点（只读回显行则直接是文本）。
const readoutTextOf = (node) => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  let out = node.props && node.props.value !== undefined ? String(node.props.value) : '';
  for (const child of node.children || []) out += readoutTextOf(child);
  return out;
};
const readoutOfSlider = (row) => {
  if (!row) return null;
  const hits = (row.children || []).filter((c) =>
    typeof c?.props?.className === 'string' && c.props.className.includes('we-picker__value'));
  return hits.length === 1 ? readoutTextOf(hits[0]) : null;
};
// ── A3：fx/parallax 的扩展模块描述符住在各自子包里 ─────────────────────────────
// 「扩展」页签的三张卡现在来自三个 bundle：avatar（本 bundle 模块作用域注册）、fx、parallax。
// 子包产物只在 loader 上注册自己那份 bundle，真正的注册动作发生在它们各自的 factory：
// 它们用 require('dsh-plugin-wallpaper-engine') 取主 bundle 的**显式键集**
// （src/core/host-bridge.js 的 HOST_BRIDGE_BINDINGS），再 registerExtensionModule / registerLayerHooks。
// 所以这里必须在 apply(ctx) **之前**、同一个 vm 上下文里把两份产物求值掉，且 requireMock 要把
// 主 bundle 的导出面交给它们 —— 否则页签只剩 avatar，:788 会红（这正是本判据要看见的形态）。
// 求值顺序**故意反着来**（先 parallax 后 fx）：屏上顺序必须由 descriptor.order 决定，
// 不许靠 bundle 求值顺序（三份 bundle 的到达顺序在真实 loader 里不保证）。
const SUBPACKAGE_CLIENT_ARTIFACTS = [
  ['../packages/parallax/lib/client.parallax.js', 'dsh-plugin-wallpaper-engine-parallax'],
  ['../packages/fx/lib/client.fx.js', 'dsh-plugin-wallpaper-engine-fx'],
  // P-C 第一刀：字体节（「字体自定义」那一节）已随子包出产物 —— 设置页/外观页要看到它，
  // 挂载台就必须像真实 loader 那样把这份 bundle 也求值掉（它的 factory 会往面板节注册表注册）。
  ['../packages/fonts/lib/client.fonts.js', 'dsh-plugin-wallpaper-engine-fonts'],
  // P2 季节节气与屋檐像素灵宠双独立子包浏览器半边（零跨包 import，经全局交换总线协作）：
  ['../packages/seasonal/lib/client.seasonal.js', 'dsh-plugin-wallpaper-engine-seasonal'],
  ['../packages/composer-mascots/lib/client.composer-mascots.js', 'dsh-plugin-wallpaper-engine-composer-mascots'],
  // P-D S3a：「壁纸库」页签第四节「自定义壁纸」随壁纸子包出产物（packages/media-bridge/lib/
  // client.media-bridge.js）。它的 factory 会往面板节注册表登记 library 节（order 40）⇒ 与真实
  // loader 同形，求值在 apply() **之前**，否则：788 那条「library tab has 自定义壁纸」会红。
  ['../packages/media-bridge/lib/client.media-bridge.js', 'dsh-plugin-wallpaper-engine-media-bridge'],
  // ADR-0016 第二刀：「主题预设」+「玻璃 UI」节渲染器随玻璃子包出产物。它的 factory 会调
  // 显式键集里的 registerPanelSection 把玻璃节登记进注册表；挂载台不求值它 ⇒ 外观页签的
  // 玻璃节就是 null（占位桩按 id 取不到渲染器），下面所有玻璃面板断言全会红。
  ['../packages/glass/lib/client.glass.js', 'dsh-plugin-wallpaper-engine-glass'],
];
const subRequireMock = (spec) => {
  if (spec === 'dsh-plugin-wallpaper-engine') return exportsObj;
  return requireMock(spec);
};
for (const [rel, expectedId] of SUBPACKAGE_CLIENT_ARTIFACTS) {
  const before = cap.handoffs.length;
  const subCode = readFileSync(new URL(rel, import.meta.url), 'utf8');
  new vm.Script(subCode, { filename: rel }).runInContext(sandbox);
  const loaded = cap.handoffs.slice(before);
  assert.equal(loaded.length, 1, rel + ' 必须恰好注册一份 bundle（实际 ' + loaded.length + ' 份）');
  assert.equal(loaded[0].id, expectedId, rel + ' 的 bundle id 必须逐字等于子包真实包名（客户端 require 才命中）');
  const subExports = loaded[0].factory(subRequireMock);
  assert.equal(typeof subExports.apply, 'function', rel + ' 的浏览器半边必须导出 apply');
  // 注意：产物在 vm 上下文里求值 ⇒ 它的数组是**另一个 realm** 的 Array，
  // assert.deepEqual（strict 下即 deepStrictEqual）会因原型不同而误判 ⇒ 只判长度。
  assert.equal(subExports.inject.length, 0, rel + ' 的浏览器半边不声明 inject');
}
console.log('subpackage bundles registered:', JSON.stringify(cap.handoffs.map((h) => h.id)));
console.log('factory keys:', Object.keys(exportsObj));
console.log('inject:', JSON.stringify(exportsObj.inject));
console.log('Symbol.toStringTag:', Object.prototype.toString.call(exportsObj));

const registrations = [];
const effects = [];
const pickerRenders = [];
const slots = {
  inject: (key, cb) => cb(),
  register: (opts, render) => { registrations.push({ key: opts.name, id: opts.id, label: opts.label, order: opts.order }); pickerRenders.push(render); },
};
// 侧栏官方档（字体节 / 玻璃高级行迁入侧栏后，它们的行为断言必须打在
// **侧栏 body 渲染台**上）：给 installSidebarRight 需要的两个可选服务桩 ——
// register 返回 disposer、openTab 空转即可；其余服务名（locale / theme / shortcuts）
// 一律 null ⇒ 各轮询路径停在第一次尝试（不 fire 它们的 250ms 定时器就不动）。
const sidebarRightTabsStub = { register: () => () => {} };
const sidebarRightStub = { openTab: () => {} };
const ctx = {
  slots,
  effect(fn) { effects.push(fn); fn(); return fn; },
  get: (name) => (name === 'sidebarRightTabs' ? sidebarRightTabsStub
    : name === 'sidebarRight' ? sidebarRightStub : null),
};

// apply(ctx) 在这个夹具里必须跑通：ctx 已提供 slots / effect / document / fetch，任何抛出都会
// 让后面的注册与层断言在"什么都没挂上"的空跑上继续绿下去（throw 只打印的话仍然 exit 0）。
let thrown = null;
try { exportsObj.apply(ctx); } catch (e) { thrown = (e && (e.stack || e.message)) || String(e); }
assert.equal(thrown, null, 'apply(ctx) 不得抛（夹具已给 slots/effect/document/fetch）：' + thrown);
console.log('apply threw: (none)');
console.log('slot registrations:', JSON.stringify(registrations));

// P-D S3b/S3c：浏览器半边新增的 host 键必须在**主 bundle 的公开键面**里。两种失败形状都钉住：
// ①键没登记 ⇒ `undefined`（子包自检会大声抛，但这条要在产物层面先红，不等运行期）；
// ②`rotationIntervalDefault` 允许"抄成同一个数字"——那是两份真源，改默认值就静默分叉，
//   所以必须钉**同源**（=== 设置 schema 的 DEFAULTS.rotationInterval）；负对照证明判据不恒真。
const NEW_WALLPAPER_HOST_KEYS = [
  'switchTransitionOf', 'SWITCH_TRANSITIONS', 'SWITCH_SPEEDS', 'SWITCH_DIR_LABELS', 'SWITCH_DIRS',
  'groupWallpapers', 'startCreateGroup', 'startEditGroup', 'saveEditingGroup', 'cancelEditGroup',
  'importPlaylistIntoDraft', 'Toggle', 'rotationIntervalDefault',
  // P-D S3c：第一节「当前壁纸」用到的三个。
  'VinylRecord', 'vinylSpinVisible', 'liveFailReasonOf',
  // P-D S3d：播放配置两节（倍速/帧率上限、适配/翻转）用到的两个。
  'FPS_CAP_VALUES', 'codecLabel',
];
// P-D S3c：属性面板入口**只能**经 ctx 传（渲染器拿到的是现成函数，不是 host 键）。
// 一旦有人把它登记成 host 键，跨包通道就从「ctx 注入」变成「主 bundle 键面」，
// 等于给渲染器开了第二个入口 —— 用负对照证明这条判据会红。
const propsPanelNotHostKey = (keys) => !keys.includes('renderUserPropsPanel');
assert.ok(propsPanelNotHostKey(exportsObj.hostBridgeKeys),
  'renderUserPropsPanel 不得登记为 host 键（属性面板入口只走 ctx）');
assert.ok(!propsPanelNotHostKey(['renderUserPropsPanel', 'weT']),
  'negative control：把 renderUserPropsPanel 放进键表 ⇒ 同一条判据必须判红');
for (const key of NEW_WALLPAPER_HOST_KEYS) {
  assert.ok(exportsObj.hostBridgeKeys.includes(key), '主 bundle 键面必须包含 P-D S3b 键：' + key);
  assert.notEqual(exportsObj[key], undefined, 'P-D S3b 键不得落到 undefined：' + key);
}
const rotationIntervalDefaultSameSource = (actual, schemaDefaults) =>
  actual === schemaDefaults.rotationInterval;
assert.ok(rotationIntervalDefaultSameSource(exportsObj.rotationIntervalDefault, SCHEMA_DEFAULTS),
  'rotationIntervalDefault 必须与 DEFAULTS.rotationInterval 同源（当前 '
  + exportsObj.rotationIntervalDefault + ' vs schema ' + SCHEMA_DEFAULTS.rotationInterval + '）');
assert.ok(!rotationIntervalDefaultSameSource(SCHEMA_DEFAULTS.rotationInterval + 1, SCHEMA_DEFAULTS),
  'negative control：把错值喂进同源判据必须判红（否则判据恒真）');

// ── P-D S3d：播放配置两节的两个新键必须是**同一引用 / 活绑定**，不是内容拷贝 ──────────
// FPS_CAP_VALUES 的裁判是设置 schema 导出的同一个数组对象；拷贝一份内容相同的数组必须判红。
// 内联模块是主 bundle 里的一份**同源副本**（构建期文本注入，不是同一个 JS 模块实例），所以判据分两层：
//   ① 稳定引用：getter 每次必须取回同一个数组（不许每次新建拷贝）；
//   ② 内容同源：档位表必须与 settings-schema 导出逐项一致（不许分叉）。
const stableArrayRef = (read) => {
  const first = read();
  const second = read();
  return first === second;
};
const sameFpsTable = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
assert.ok(stableArrayRef(() => exportsObj.FPS_CAP_VALUES),
  'FPS_CAP_VALUES 必须是稳定引用（每次取回同一个数组，不是每次新建拷贝）');
assert.ok(!stableArrayRef(() => [0, 60, 30]),
  'negative control：每次新建内容相同的数组 ⇒ 稳定引用判据必须判红');
assert.ok(sameFpsTable(exportsObj.FPS_CAP_VALUES, SCHEMA_FPS_CAP_VALUES),
  'FPS_CAP_VALUES 内容必须与 settings-schema 档位表一致（不许分叉）');
assert.ok(!sameFpsTable([...SCHEMA_FPS_CAP_VALUES, 24], SCHEMA_FPS_CAP_VALUES),
  'negative control：档位表分叉（多一档已退役的 24）必须判红');
// codecLabel 的裁判是「稳定 getter（每次取回同一个函数）+ 映射逐项一致」；外包一层就会红。
const CODEC_LABELS = { avc1: 'H.264', hvc1: 'H.265', hev1: 'H.265', av01: 'AV1', vp09: 'VP9', mp4v: 'MPEG-4' };
const codecLabelFirst = exportsObj.codecLabel;
const codecLabelSecond = exportsObj.codecLabel;
assert.ok(codecLabelFirst === codecLabelSecond,
  'codecLabel 必须是稳定 getter（每次取回同一个函数，不是临时包装）');
assert.ok(Object.entries(CODEC_LABELS).every(([codec, label]) => codecLabelFirst(codec) === label)
  && codecLabelFirst('xyz') === 'xyz',
  'codecLabel 必须与主包映射逐项一致（未知编码原样返回）');
assert.ok(exportsObj.codecLabel('avc1') !== 'H.265',
  'negative control：编码映射错位必须判红');

const sectionReg = registrations.find((r) => r.key === 'settings.section');
console.log('registered as first-level settings.section:', !!sectionReg);
console.log('section id:', sectionReg ? sectionReg.id : '(missing)');
console.log('section label:', sectionReg ? sectionReg.label : '(missing)');
assert.ok(!registrations.some((r) => r.key === 'settings.general.item'), 'no longer registered as general item:');

setTimeout(async () => {
  console.log('body children ids:', JSON.stringify(bodyEl.children.map((c) => c.id)));
  console.log('has wallpaper layer:', !!document.getElementById('dsh-wallpaper-engine-layer'));
  console.log('has scrim:', !!document.getElementById('dsh-wallpaper-engine-scrim'));
  console.log('body[data-we-wallpaper]:', JSON.stringify(bodyEl.attributes['data-we-wallpaper']));
  const p = bodyEl.style._props;
  console.log('--we-scrim-color:', JSON.stringify(p['--we-scrim-color']));
  console.log('--we-border-alpha:', JSON.stringify(p['--we-border-alpha']));
  console.log('--we-blur:', JSON.stringify(p['--we-blur']));
  console.log('--we-wallpaper-opacity (default 0% → unset):', JSON.stringify(p['--we-wallpaper-opacity']));
  assert.equal(p['--we-wallpaper-opacity'], undefined, 'wallpaper opacity must stay untouched by default (no identity-opacity compositing layer)');
  console.log('--we-accent:', JSON.stringify(p['--we-accent']));
  console.log('--we-glass-alpha:', JSON.stringify(p['--we-glass-alpha']));
  console.log('--we-glass-color:', JSON.stringify(p['--we-glass-color']));
  console.log('body[data-we-glass-window] (default on):', JSON.stringify(bodyEl.attributes['data-we-glass-window']));

  // ── P3-11 尾账：首载期「扫描 Wallpaper Engine…」的截取渲染 ────────────────────
  // 判据只定义一次，正/负对照共用（形态规则见 docs/DEV-GUIDE.md §4.7 约定 5）。
  const startupState = (root) => {
    const out = { hints: [], cards: 0, hasPickTrigger: false, errors: [] };
    (function walk(node) {
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (!node || typeof node !== 'object') return;
      const cls = typeof node.props?.className === 'string' ? node.props.className.split(/\s+/).filter(Boolean) : [];
      if (cls.includes('we-picker__card')) out.cards++;
      if (cls.includes('we-picker__error')) out.errors.push(String((node.children || [])[0] || ''));
      if (Array.isArray(node.children)) {
        if (cls.includes('we-picker__hint')) out.hints = out.hints.concat(node.children.filter((c) => typeof c === 'string'));
        if (node.children.includes('选择壁纸')) out.hasPickTrigger = true;
        node.children.forEach(walk);
      }
    })(root);
    return out;
  };
  const atStartup = startupState(pickerRenders[0]());
  assert.ok(atStartup.hints.includes('扫描 Wallpaper Engine…'),
    '库存应答落定之前必须渲染首载提示（当前 ' + JSON.stringify(atStartup.hints) + '）');
  assert.equal(atStartup.cards, 0, '首载期不得渲染壁纸卡片（当前 ' + atStartup.cards + ' 张）');
  assert.equal(atStartup.errors.length, 0, '首载期不得显示错误态（当前 ' + JSON.stringify(atStartup.errors) + '）');
  assert.equal(atStartup.hasPickTrigger, false, '首载期不得出现「选择壁纸」入口（出现即说明库存已经算完）');
  console.log('  ✓ 首载态：库存应答挂起时只渲染扫描提示');
  // 窗口真的关上：放行应答后**同一条判据**必须给出不同的答案 —— 否则"看见了首载态"可能只是
  // 渲染函数恒返回同一棵树（上面四条一起空转）。
  releaseInventoryHold();
  await new Promise((r) => { setTimeout(r, 80); });
  const afterBoot = startupState(pickerRenders[0]());
  // 只判**那句文案**：`we-picker__hint` 落定后在别处还有 9 个（页签提示等），
  // 拿"hint 总数为 0"当判据会把它们一起算进来 ⇒ 判据与首载态就不是同一件事了。
  assert.ok(!afterBoot.hints.includes('扫描 Wallpaper Engine…'), '库存落定后首载提示必须消失');
  assert.ok(afterBoot.hasPickTrigger, '库存落定后必须出现「选择壁纸」入口（这是窗口关上的证据）');
  console.log('  ✓ 首载态：应答放行后提示消失、入口出现');
  // 负对照：把**变异输入**喂进同一条判据
  const synthStartup = (classes, text) => ({ props: { className: classes }, children: [text] });
  assert.equal(startupState(synthStartup('we-picker__hint', '扫描 Wallpaper Engine…')).hints.length, 1,
    '负对照：判据必须认得首载提示');
  assert.equal(startupState(synthStartup('we-picker__card', 'x')).cards, 1,
    '负对照：判据必须数得出卡片');
  assert.equal(startupState(synthStartup('we-picker__error', '未检测到 Wallpaper Engine：x')).errors.length, 1,
    '负对照：判据必须认得错误态');
  assert.equal(startupState({ props: { className: 'we-picker' }, children: ['选择壁纸'] }).hasPickTrigger, true,
    '负对照：判据必须认得「选择壁纸」入口');

  // ── 画布兜底色（--we-wallpaper-underlay）────────────────────────────────────
  // 不变量：壁纸激活期间**根元素**带着一个不透明的壁纸代表色。它存在的理由是窗口 /
  // 标签页状态切换（最小化 → 任务栏缩略图 → 还原）时合成器可能拿不到壁纸层的像素，
  // 而页面自己若不画任何东西，露出的就是窗口底板 / 宿主 body 的纯白兜底。
  // 这里判行为侧：作者配色落到根元素（正）；作者填的 0 0 0 视作"没填" ⇒ 不设（负，在
  // 轮换一节里）。**载体必须是 html** 这条是样式表结构判据，落在 test/verify-readability.mjs 的 F6。
  {
    const rootProps = document.documentElement.style._props;
    console.log('--we-wallpaper-underlay:', JSON.stringify(rootProps['--we-wallpaper-underlay']));
    assert.equal(rootProps['--we-wallpaper-underlay'], 'rgb(18, 52, 86)',
      '作者配色必须在壁纸激活期间落到根元素（画布兜底色）');
    // 2026-10-30 启动性能：video 首采必须空闲调度（trace 里同步 getImageData 是 106ms 长任务），
    // 且 2D 上下文带 willReadFrequently；同时立绘必须是外置 URL（主产物不再带 base64）。
    // 行为侧这里没有 video stub，按产物源码钉住这三条回归。
    assert.ok(/if \(!again && kind === "VIDEO"\) scheduleUnderlaySampleTask\(run\);/.test(code)
      && /probe\.getContext\("2d", \{ willReadFrequently: true \}\)/.test(code),
      '视频兜底色首采必须走空闲调度 + willReadFrequently（启动性能 trace 2026-10-30）');
    assert.ok(code.includes('"/rope-art/whale.png"') && !code.includes('__ROPE_ART_'),
      '立绘必须外置为 URL（主产物不再携带 2.37MB base64；见 assets/rope/README.md）');
  }

  // ── 可见性恢复：一次性复合成微推 ────────────────────────────────────────────
  // 只在"隐藏 → 可见"这一个方向动层：普通 focus（用户点回窗口）不得触发 —— 否则每次点
  // 窗口都要动一次层。三条一起判：正（恢复可见 ⇒ 加上 + 下一拍撤掉）、两条负对照
  //（隐藏态不触发 / focus 不触发）。
  {
    const fireDoc = (type) => { for (const fn of (docListeners[type] || [])) fn(); };
    const fireWin = (type) => { for (const fn of (winListeners[type] || [])) fn(); };
    const node = document.getElementById('dsh-wallpaper-engine-layer');
    assert.ok(node, '微推断言需要屏上有一个壁纸层');
    const repaintTimers = () => rotationTimers.filter((t) => !t.cleared && !t.fired && t.ms === 32);
    const before = repaintTimers().length;
    document.hidden = false;
    fireDoc('visibilitychange');
    assert.ok(node.classList.contains('we-layer--repaint'),
      '恢复可见必须给壁纸层加一次性的复合成微推类');
    const timers = repaintTimers();
    assert.equal(timers.length, before + 1, '微推必须安排在下一拍撤掉（否则留下常驻合成层）');
    timers[timers.length - 1].fired = true;
    timers[timers.length - 1].fn();
    assert.ok(!node.classList.contains('we-layer--repaint'), '下一拍必须撤掉微推类');
    document.hidden = true;
    fireDoc('visibilitychange');
    assert.ok(!node.classList.contains('we-layer--repaint'), '负对照：还在隐藏态时不得触发微推');
    document.hidden = false;
    const idle = repaintTimers().length;
    fireWin('focus');
    assert.ok(!node.classList.contains('we-layer--repaint') && repaintTimers().length === idle,
      '负对照：普通 focus（点回窗口）不得触发微推');
  }

  // ── 轮换「就绪后切换 + 渐变」断言 ─────────────────────────────────
  // mock 环境无 addEventListener/Image → 准备管线特性探测失败即同步直通提交。
  // 按 5 分钟（300000ms）定位真正的轮换定时器，绕开 persist 防抖的 200ms
  // 定时器；提交结果同步看新层 dataset.weKey（含 selection.url），持久化
  // 需再手动 flush 200ms 的 persist 写。
  // 断言走 assert.ok：任何一条不成立 → 非零退出（只 console.log 的话，把轮换打回
  // 元素级领养也能 exit 0）。
  const rotCheck = (label, cond) => { assert.ok(cond, label); console.log('  ✓ ' + label); };
  const flushPersistWrites = () => {
    for (const t of rotationTimers.filter((item) => !item.cleared && !item.fired && item.ms === 200)) {
      t.fired = true;
      try { t.fn(); } catch (e) { console.log('persist flush threw:', e && e.message); }
    }
  };
  const findRotTimer = () => rotationTimers.find((item) => !item.cleared && !item.fired && item.ms === 5 * 60 * 1000);
  const fireRot = (t) => { t.fired = true; t.fn(); };
  // 切换过场（#112）：默认是「硬切」，所以下面这组轮换断言先经 UI 选成
  // 「交叉淡化」才有过渡路径；硬切与动画型过场各有专门断言（见本节末尾）。
  const findAriaBtn = (label) => {
    const tree = pickerRenders[0]();
    let hit = null;
    (function walk(node) {
      if (hit || !node || typeof node !== 'object') return;
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (node.props && node.props['aria-label'] === label) { hit = node; return; }
      if (Array.isArray(node.children)) node.children.forEach(walk);
    })(tree);
    return hit;
  };
  // 过场动画是**下拉菜单**（过场会持续增加，平铺按钮迟早挤爆）——
  // 断言集中在「选项集合 + 选中值驱动」两件事上，新增过场只需扩这张表。
  const TRANSITION_IDS = { 硬切: 'cut', 交叉淡化: 'fade', 推移: 'push', 擦除: 'wipe', 光圈: 'iris', 缩放: 'zoom', 条带: 'bars', 随机: 'random' };
  const findTransitionSelect = () => findAriaBtn('过场动画');
  const pickTransition = (label) => {
    const el = findTransitionSelect();
    assert.ok(el, '「过场动画」下拉必须存在');
    const id = TRANSITION_IDS[label];
    assert.ok(id, '测试用的过场名必须在这张表里：' + label);
    assert.ok(Array.isArray(el.children) && el.children.some((o) => o && o.props && o.props.value === id),
      '下拉里必须有这个过场选项：' + label);
    el.props.onChange({ target: { value: id } });
  };
  const preLayer = document.getElementById('dsh-wallpaper-engine-layer');
  const rotTimer = findRotTimer();
  rotCheck('rotation timer scheduled (5min)', !!rotTimer);
  rotCheck('切换过场 renders a dropdown with all eight transitions',
    (() => {
      const el = findTransitionSelect();
      if (!el || el.type !== 'select' || !Array.isArray(el.children)) return false;
      const ids = el.children.map((o) => o.props && o.props.value);
      const labels = el.children.map((o) => (o.children || [])[0]);
      return Object.keys(TRANSITION_IDS).length === ids.length
        && Object.values(TRANSITION_IDS).every((v) => ids.includes(v))
        && Object.keys(TRANSITION_IDS).every((l) => labels.includes(l))
        && el.props.value === 'cut'; // 默认硬切
    })());
  rotCheck('默认过场是硬切（未设置时）',
    JSON.parse(localStorage._store['dsh-wallpaper-engine:selection'] || '{}').switchTransition === undefined
      || JSON.parse(localStorage._store['dsh-wallpaper-engine:selection'] || '{}').switchTransition === 'cut');
  pickTransition('交叉淡化');
  if (rotTimer) {
    fireRot(rotTimer); // a → b（直通提交）
    const postLayer = document.getElementById('dsh-wallpaper-engine-layer');
    const weKey1 = postLayer && postLayer.dataset ? postLayer.dataset.weKey : '';
    rotCheck('rotation prepare: ready-commit switches layer to next (b/media/def)',
      !!postLayer && postLayer !== preLayer && weKey1.indexOf('/wallpaper-engine/media/def') !== -1);
    rotCheck('rotation fade: old layer marked weFading', !!preLayer && preLayer.dataset.weFading === '1');
    rotCheck('rotation fade: old layer yielded LAYER_ID', !!preLayer && preLayer.id === '');
    // 画布兜底色的负对照：换到 b（作者配色是 WE 新建工程的默认值 0 0 0 ⇒ 视作"没填"）之后，
    // 根元素**不得**继续带着上一张壁纸的颜色 —— 否则"照用纯黑"这条会静默把一张亮壁纸钉成黑底。
    rotCheck('画布兜底色：换到「颜色未填」的壁纸后根元素不再保留上一张的颜色',
      document.documentElement.style._props['--we-wallpaper-underlay'] === undefined);
    rotCheck('rotation fade: new layer carries the switch classes', !!postLayer
      && postLayer.className.indexOf('we-layer--switch') !== -1);
    rotCheck('rotation fade: 交叉淡化基准 = ROTATION_FADE_MS (1800ms)', !!postLayer
      && postLayer.style._props['--we-switch-ms'] === '1800ms');
    flushPersistWrites();
    rotCheck('rotation prepare: commit persisted (id b)',
      JSON.parse(localStorage._store['dsh-wallpaper-engine:selection']).id === 'b');
    // 第二次 fire（wrap）：上一份 fading 层被即时退役，选择绕回 a。
    const rotTimer2 = findRotTimer();
    rotCheck('rotation prepare: timer re-armed after commit', !!rotTimer2);
    if (rotTimer2) {
      fireRot(rotTimer2);
      const layer2 = document.getElementById('dsh-wallpaper-engine-layer');
      const weKey2 = layer2 && layer2.dataset ? layer2.dataset.weKey : '';
      rotCheck('rotation prepare: second ready-commit wraps (a/media/xyz)',
        !!layer2 && layer2 !== postLayer && weKey2.indexOf('/wallpaper-engine/media/xyz') !== -1);
      rotCheck('rotation fade: second switch also animates', !!layer2
        && layer2.className.indexOf('we-layer--switch') !== -1);
      rotCheck('rotation fade: previous fading layer retired immediately',
        bodyEl.children.indexOf(preLayer) === -1);
      flushPersistWrites();
      // ── 动画型过场：推移（方向默认左）+ 旧层同时退场 ──
      pickTransition('推移');
      const pushTimer = findRotTimer();
      rotCheck('rotation timer re-armed for the 推移 case', !!pushTimer);
      if (pushTimer) {
        const beforePush = document.getElementById('dsh-wallpaper-engine-layer');
        fireRot(pushTimer);
        const pushLayer = document.getElementById('dsh-wallpaper-engine-layer');
        rotCheck('推移：新层带 switch 类（入场层走通用 transition）', !!pushLayer
          && pushLayer !== beforePush
          && pushLayer.className.indexOf('we-layer--switch') !== -1);
        rotCheck('推移：基准 700ms 写入 --we-switch-ms', !!pushLayer
          && pushLayer.style._props['--we-switch-ms'] === '700ms');
        rotCheck('推移：新层终态回到 translate3d(0,0,0)', !!pushLayer
          && pushLayer.style.transform === 'translate3d(0, 0, 0)');
        rotCheck('推移：旧层同时位移出场并被压到新层之下', !!beforePush
          && beforePush.className.indexOf('we-layer--switch-out') !== -1
          && beforePush.style.transform === 'translate3d(-100%, 0, 0)'
          && beforePush.style.zIndex === '-3');
        // 收尾：过场结束必须把新层的临时样式清干净（否则满屏视频永久占合成层）。
        const cleanup = rotationTimers.find((t) => !t.cleared && !t.fired && t.ms === 760);
        rotCheck('推移：过场结束后清理定时器已排（ms+60）', !!cleanup);
        if (cleanup) {
          cleanup.fired = true; cleanup.fn();
          rotCheck('推移：收尾后新层回到干净的 we-layer（内联样式清空）',
            pushLayer.className === 'we-layer'
            && pushLayer.style.transform === '' && pushLayer.style.clipPath === ''
            && pushLayer.style._props['--we-switch-ms'] === undefined);
        }
        flushPersistWrites();
        // ── 条带（百叶窗）：终态必须是满屏矩形，且 N 块板都从进入侧（右侧）长出来 ──
        // 两个易错点都在终态里可判：① 方向反了 → 封闭边/板会跑到左侧；
        // ② 退回「锯齿扫过」那版（板塌成一条直边、与擦除无异）→ N 块板的深度点消失。
        pickTransition('条带');
        const barsTimer = findRotTimer();
        rotCheck('rotation timer re-armed for the 条带 case', !!barsTimer);
        if (barsTimer) {
          fireRot(barsTimer);
          const barsLayer = document.getElementById('dsh-wallpaper-engine-layer');
          const clip = barsLayer ? barsLayer.style.clipPath : '';
          rotCheck('条带：终态覆盖满屏且封闭边在右侧（方向 left）',
            !!clip && clip.indexOf('polygon(100.00% 0.00%') === 0
            && clip.indexOf('0.00% 0.00%') !== -1
            && clip.indexOf('100.00% 100.00%') !== -1);
          // 板数从产物里读，断言按 4N+1 算 —— 改板数不会误报，但**几何退回
          // 「锯齿扫过」那版**（点数公式不同）会翻红。
          const barsN = Number((code.match(/const SWITCH_BARS_TEETH = (\d+)/) || [])[1]);
          rotCheck('条带：N 块板的深度点都在（百叶窗，不是锯齿擦除）—— 点数 = 4N+1',
            !!clip && barsN >= 2 && (clip.match(/%/g) || []).length / 2 === 4 * barsN + 1);
          // 中段「板 + 缝」的几何在下面的单元级断言里直接算产物函数验证（终态看不出）。
          flushPersistWrites();
          // ── 硬切：默认值，旧层立即拆除、不排任何过场 ──
        pickTransition('硬切');
        const cutTimer = findRotTimer();
        rotCheck('rotation timer re-armed for the 硬切 case', !!cutTimer);
        if (cutTimer) {
          const beforeCut = document.getElementById('dsh-wallpaper-engine-layer');
          fireRot(cutTimer);
          const cutLayer = document.getElementById('dsh-wallpaper-engine-layer');
          rotCheck('硬切：旧层立即拆除（不进过渡路径）', !!beforeCut
            && bodyEl.children.indexOf(beforeCut) === -1);
          rotCheck('硬切：新层没有任何 switch 类或临时样式', !!cutLayer
            && cutLayer !== beforeCut
            && cutLayer.className.indexOf('we-layer--switch') === -1
            && cutLayer.style.transform === undefined
            && cutLayer.dataset.weFading === undefined);
          flushPersistWrites();
          // 下面的「手动点选也必须过渡」回归断言走的是交叉淡化这条腿
          // （历史 bug：只有轮换 commit 才淡、手动点选硬切），这里把过场选回去。
          pickTransition('交叉淡化');
        }
      }
      }
    }
  }
  assert.ok(pickerRenders.length > 0, 'picker 至少被渲染一次');
  if (pickerRenders.length) {
    // ── Tabbed IA: the picker splits into six tabs (壁纸/外观/吉祥物/效果/声音/
    //    高级 —— 「字体」已并入「外观」). Each WallpaperPicker instance keeps its
    //    active tab in localStorage; mock React's useState returns the initializer
    //    value, so re-seeding the key + re-rendering switches tabs deterministically. ──
    const TAB_KEY = 'dsh-wallpaper-engine:picker-tab';
    const setTab = (id) => localStorage.setItem(TAB_KEY, id);
    const renderPicker = () => {
      try { return pickerRenders[0](); } catch (e) { console.log('picker render threw:', e && e.message); return null; }
    };
    // ── 侧栏 body 渲染台（字体节 / 玻璃高级行迁入侧栏后的行为断言落点）──
    // 注册路径真跑（installSidebarRight 经 ctx.get 桩拿到两个可选服务）⇒ registrations
    // 里 `sidebar.right.pane.tab` 与 pickerRenders **同一次 register 推入** ⇒ 按 key 定位。
    // 页签与两块折叠块的展开态都住 localStorage（qp-tab / qp-font-open / qp-glass-detail，
    // 同"仅 UI 状态不进 config.json"口径）⇒ 渲染前播种，渲染即为「外观页 · 两块展开」。
    const renderSidePane = () => {
      localStorage.setItem('dsh-wallpaper-engine:qp-tab', 'appearance');
      localStorage.setItem('dsh-wallpaper-engine:qp-font-open', '1');
      localStorage.setItem('dsh-wallpaper-engine:qp-glass-detail', '1');
      localStorage.setItem('dsh-wallpaper-engine:qp-glass-zones-open', '1');
      localStorage.setItem('dsh-wallpaper-engine:qp-glass-zones-expand', '1');
      // 「全局 UI 配色」节：第三个折叠块，默认收起 ⇒ 侧栏台也播种展开，
      // 否则它的色板不进树、那几条断言会空转（"判据空转"比红更糟）。
      localStorage.setItem('dsh-wallpaper-engine:qp-ui-color-open', '1');
      // ── 「细节 / 玻璃 UI / 侧边栏圆角」三节整节折叠（「在侧边栏默认收敛」）──
      //    同一条口径：这三节**默认收起** ⇒ 侧栏台播种展开，让**下面那批"能调到 X"的老断言
      //    继续在等价前提（展开态）下测它们本来要测的东西（控件在不在、接线通不通）。
      //    ⚠️ 别把老断言删掉或改成"判不在" —— 那会把"控件坏了"和"默认收起了"混成同一件事；
      //    新行为（默认收起 / 点节头能展开 / 设置页不受影响）由本文件末尾那一组**新判据**承担。
      localStorage.setItem('dsh-wallpaper-engine:qp-detail-open', '1');
      localStorage.setItem('dsh-wallpaper-engine:qp-glass-ui-open', '1');
      localStorage.setItem('dsh-wallpaper-engine:qp-corners-open', '1');
      const i = registrations.findIndex((r) => r.key === 'sidebar.right.pane.tab');
      assert.ok(i >= 0 && i < pickerRenders.length,
        '侧栏 body 必须已注册（installSidebarRight 真跑 —— ctx.get 桩缺了先红这里）');
      try { return pickerRenders[i](); } catch (e) { console.log('sidebar render threw:', e && e.message); return null; }
    };
    const countMatches = (root, re) => (JSON.stringify(root).match(re) || []).length;
    // Find the .we-picker__ctl row whose subtree mentions `text`, then the
    // first input with onChange inside it — the pill-switch input is nested
    // inside label.we-picker__switch within that SAME row.
    const findCtlInput = (root, text) => {
      let row = null;
      (function walk(node) {
        if (row || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls.includes('we-picker__ctl') && JSON.stringify(node).includes(text)) { row = node; return; }
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      let hit = null;
      (function find(node) {
        if (hit || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(find); return; }
        if (node.type === 'input' && node.props && typeof node.props.onChange === 'function') { hit = node; return; }
        if (Array.isArray(node.children)) node.children.forEach(find);
      })(row);
      return hit;
    };
    const findSliderRow = (root, label) => {
      let hit = null;
      (function walk(node) {
        if (hit || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        const children = Array.isArray(node.children) ? node.children : [];
        const lbl = children.find((c) => c && typeof c === 'object' && Array.isArray(c.children) && c.children.includes(label));
        if (cls.includes('we-picker__slider-row') && lbl) hit = node;
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      return hit;
    };
    const sliderMax = (row) => (row ? JSON.stringify(row).match(/"max":"(\d+)"/)?.[1] : null);
    // 下限（可负的滑块要用它）：`"min":"-400"` —— 负号必须一起判，否则"范围丢了负半边"
    // 这种回归在只判 max 的断言下完全看不见（位置偏移就是第一个可负的滑块）。
    const sliderMin = (row) => (row ? JSON.stringify(row).match(/"min":"(-?\d+)"/)?.[1] : null);
    const findRangeInput = (row) =>
      (Array.isArray(row?.children) ? row.children : [])
        .find((c) => c && typeof c === 'object' && c.type === 'input');

    // ── 壁纸库 tab (default): card head + tab bar + wallpaper controls. ──
    localStorage.removeItem(TAB_KEY);
    let tree = renderPicker();
    let treeText = JSON.stringify(tree);
    assert.ok(countMatches(tree, /"role":"tab"/g) === 6, 'tab bar renders (6 tabs):');
    assert.ok(treeText.includes('"we-tabs__tab we-tabs__tab--active"') && treeText.includes('自动轮播'), 'default tab is 壁纸库:');
    assert.ok(treeText.includes('"选择壁纸"'), 'library tab has 选择壁纸:');
    assert.ok(treeText.includes('自定义壁纸'), 'library tab has 自定义壁纸:');
    console.log('other tabs keep their controls out of the tree:',
      !treeText.includes('玻璃透明度') && !treeText.includes('字体自定义') && !treeText.includes('吉祥物大小'));

    // ── 设置页签重组（UI 重构）：六个页签 = 壁纸库 / 外观 / 播放 / 系统 / 扩展 / 关于 ──
    //    原六页签合并：壁纸 → 壁纸库；效果+声音 → 播放；吉祥物+高级 → 系统；外观原样；
    //    「扩展」是后加的**模块容器**（注册表在 src/panel-tabs.js 的 extensionModules()，
    //    排在「关于」之前）；「关于」是后加的静态页（**排在最后**，唯一不读面板状态的那个）。
    {
      const tabButtons = [];
      (function walk(node) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (node.props && node.props.role === 'tab') tabButtons.push(node);
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(tree);
      const labels = tabButtons.map((b) => String((b.children || [])[0] || ''));
      assert.deepEqual(labels, ['壁纸库', '外观', '播放', '系统', '扩展', '关于'],
        'tab bar must render exactly 壁纸库/外观/播放/系统/扩展/关于');
      // 指示胶囊的宽度按**可见页签数**现算 —— 加/减页签忘改这里会当场错位（且只在视觉上错）。
      // 本台子里子包浏览器半边在台上 ⇒ 六个页签全可见（`visibleTabs.length === 6`）；"半缺席 ⇒
      // 5 个"那条见下面 D-6(b) 的 gate 判据（值由 `visibleTabs.length` 推，不写死）。
      assert.ok(JSON.stringify(tree).includes('calc((100% - 6px) / 6)'),
        'tab pill width must be derived from visibleTabs.length (all 6 tabs visible here)');
    }

    // ── D-6(b)：整页归子包浏览器半边的页签 ⇒ 按面板节注册表现存性 gate ──────────────
    //    这一组不重写判据逻辑：把 `src/client.js` 里的**真实源码切片**（三张表的字面量 + 三个
    //    函数体）取出来，在受控的 `wePanelSectionsOf` / `localStorage` 桩下求值。判据与实现
    //    同源 —— 实现若回到恒 `PICKER_TABS`，① 立刻红（负对照 ④ 在同一个求值器上跑）。
    {
      // 取文口径：客户端正文族（正文 + src/client/*.js）。PICKER_TABS / TAB_SECTION_OWNER 自
      // 2026-11-28 起住 src/client/picker-tabs.js；按单文件读会让装置自检直接判红。
      const srcRaw = clientText();
      const src = srcRaw.replace(/\r\n/g, '\n');
      const litOf = (needle, re) => {
        const m = src.match(re);
        assert.ok(m, 'D-6(b) 装置自检：src 里切得出 ' + needle);
        return m[1];
      };
      const tabsLit = litOf('PICKER_TABS', /const PICKER_TABS = (\[[\s\S]*?\n\];)/);
      const legacyLit = litOf('PICKER_TAB_LEGACY', /const PICKER_TAB_LEGACY = (\{[\s\S]*?\n?\};)/);
      const ownerLit = litOf('TAB_SECTION_OWNER', /const TAB_SECTION_OWNER = (\{[^}]*\};)/);
      const bodyOf = (name) => {
        const b = braceBody(src, name);
        assert.ok(typeof b === 'string' && b.length > 0, 'D-6(b) 装置自检：' + name + ' 的函数体切出来了');
        return b;
      };
      const makeGate = (visibleBody) => new Function('wePanelSectionsOf', 'localStorage',
        'const weT = (s) => s;\n'
        + 'const PICKER_TAB_KEY = "dsh-wallpaper-engine:picker-tab";\n'
        + 'const PICKER_TABS = ' + tabsLit + '\n'
        + 'const PICKER_TAB_LEGACY = ' + legacyLit + '\n'
        + 'const TAB_SECTION_OWNER = ' + ownerLit + '\n'
        + 'function visiblePickerTabs() {' + visibleBody + '}\n'
        + 'function resolvePickerTab(id) {' + bodyOf('resolvePickerTab') + '}\n'
        + 'function readSavedPickerTab() {' + bodyOf('readSavedPickerTab') + '}\n'
        + 'return { visiblePickerTabs, resolvePickerTab, readSavedPickerTab };');
      const registryStub = (sections) => (panelId) => (sections[panelId] || []).slice();
      const storageStub = (saved) => ({
        getItem: (k) => (k === 'dsh-wallpaper-engine:picker-tab' && saved ? saved : null),
      });
      const liveBody = bodyOf('visiblePickerTabs');
      const gate = (visibleBody, sections, saved) => makeGate(visibleBody)(
        registryStub(sections), storageStub(saved));
      const idsOf = (g) => g.visiblePickerTabs().map((t) => t.id);
      const ALL_IDS = ['library', 'appearance', 'playback', 'system', 'extensions', 'about'];
      const WITHOUT_LIBRARY = ALL_IDS.filter((id) => id !== 'library');

      // ⓪ 实现本身不许回退成恒表（切片里必须真读注册表 + 唯一映射常量）。
      assert.ok(!/^\s*return PICKER_TABS;\s*$/.test(liveBody),
        'D-6(b) visiblePickerTabs must not be a constant PICKER_TABS passthrough');
      assert.ok(liveBody.includes('TAB_SECTION_OWNER[t.id]') && liveBody.includes('wePanelSectionsOf(owner).length > 0'),
        'D-6(b) visiblePickerTabs must filter by the section-registry presence of the owner page');
      assert.match(ownerLit.replace(/\s+/g, ' ').trim(), /^\{ library: "library" \};$/,
        'D-6(b) TAB_SECTION_OWNER is the single-source tab→section map (library only, no component names)');

      // ① 注册表空（子包浏览器半边缺席）⇒ 只剩其它五个页签；library 不可达、也不可能成为 activeTab。
      const empty = gate(liveBody, {}, '');
      assert.deepEqual(idsOf(empty), WITHOUT_LIBRARY,
        'D-6(b) ① empty registry ⇒ library tab is gated out (exactly the other 5 remain)');
      assert.equal(empty.resolvePickerTab('library'), 'appearance',
        'D-6(b) ① gated library can never be the effective activeTab (falls back to first visible)');
      assert.equal(empty.resolvePickerTab('extensions'), 'extensions',
        'D-6(b) ① other tabs keep their ids');
      assert.ok(empty.visiblePickerTabs().length > 0, 'D-6(b) ① tab bar is never empty (empty tab unreachable)');

      // ② 正对照：注册表里 ≥1 个 library 节 ⇒ 六个页签全在，且顺序与 PICKER_TABS 一致。
      const present = gate(liveBody, { library: [{ id: 'current' }] }, '');
      assert.deepEqual(idsOf(present), ALL_IDS,
        'D-6(b) ② ≥1 library section ⇒ library appears, PICKER_TABS order preserved');
      assert.equal(present.resolvePickerTab('library'), 'library',
        'D-6(b) ② 正对照：library 可见时停在 library');

      // ③ localStorage 存着 library 但被 gate ⇒ 生效页签回落第一个可见（不是 library）。
      const savedLibrary = gate(liveBody, {}, 'library');
      assert.equal(savedLibrary.readSavedPickerTab(), 'library',
        'D-6(b) ③ 装置自检：readSavedPickerTab 仍认 library（旧 id 校验/迁移照旧）');
      assert.equal(savedLibrary.resolvePickerTab(savedLibrary.readSavedPickerTab()), 'appearance',
        'D-6(b) ③ 负对照：存着 library 但被 gate ⇒ 回落第一个可见页签（回落成 library 即红）');
      const savedOld = gate(liveBody, {}, 'wallpaper');
      assert.equal(savedOld.resolvePickerTab(savedOld.readSavedPickerTab()), 'appearance',
        'D-6(b) ③ 旧 id wallpaper→library 迁移后仍被 gate ⇒ 同样回落');
      const savedMascot = gate(liveBody, {}, 'mascot');
      assert.equal(savedMascot.resolvePickerTab(savedMascot.readSavedPickerTab()), 'extensions',
        '旧 id mascot 迁移到 extensions（聊天吉祥物已迁入扩展页）');
      const savedSystem = gate(liveBody, {}, 'system');
      assert.equal(savedSystem.resolvePickerTab(savedSystem.readSavedPickerTab()), 'system',
        'D-6(b) ③ 可见页签的存档照旧生效');

      // ④ 负对照：把 gate 改回恒 PICKER_TABS ⇒ ① 必须判红（证明 ① 不是恒真）。
      const oldIds = idsOf(gate('return PICKER_TABS;', {}, ''));
      assert.deepEqual(oldIds, ALL_IDS, 'D-6(b) ④ 装置自检：旧实现确实把 library 放回来');
      assert.notDeepEqual(oldIds, WITHOUT_LIBRARY, 'D-6(b) ④ 负对照：残留恒 PICKER_TABS ⇒ ① 判红');

      // ⑤ 其它页签在两种注册表形态下都在、顺序不变（gate 只对"整页归子包"的页签生效）。
      for (const g of [empty, present]) {
        assert.deepEqual(idsOf(g), (g === empty ? WITHOUT_LIBRARY : ALL_IDS),
          'D-6(b) ⑤ only the gated tab changes; the rest keep membership + order');
      }

      // ⑥ 接线（读**构建产物**）：三处消费点必须都走现算的可见表，胶囊宽度/tabIdx 不写死。
      //    先判"产物里没有恒表回退"——负对照（改回恒 PICKER_TABS 的变异体）就落在这一条上。
      assert.ok(!/function visiblePickerTabs\(\) \{\s*return PICKER_TABS;\s*\}/.test(code),
        'D-6(b) ⑥ emitted bundle must not contain the constant passthrough implementation');
      assert.ok(code.includes('const visibleTabs = visiblePickerTabs();'),
        'D-6(b) ⑥ picker recomputes visibleTabs once per render (no cached snapshot)');
      assert.ok(code.includes('const owner = TAB_SECTION_OWNER[t.id];'),
        'D-6(b) ⑥ emitted bundle keeps the single-source owner map');
      // #496 第一刀：初始页签改走 pickerInitialTab()（先结算「上次挂载有没有画完」再 resolve）。
      //   判据保留原来的意图 —— **初始值必须经过 resolvePickerTab**，不能直接吃存档：
      //   直接 `readSavedPickerTab()` 会把被 gate 的页签（甚至上次卡死的那一页）塞成首帧激活页。
      assert.ok(code.includes('React.useState(() => pickerInitialTab())'),
        'D-6(b) ⑥ initial activeTab is wired through pickerInitialTab()');
      assert.ok(!code.includes('React.useState(() => readSavedPickerTab())'),
        'D-6(b) ⑥ initial activeTab must not bypass resolvePickerTab (raw saved tab)');
      const initBody = bodyOf('pickerInitialTab');
      assert.ok(initBody.includes('resolvePickerTab('),
        'D-6(b) ⑥ pickerInitialTab still resolves through resolvePickerTab (never a gated tab)');
      assert.ok(initBody.includes('readSavedPickerTab()'),
        'D-6(b) ⑥ pickerInitialTab still honors the saved tab (the fallback is a repair, not a reset)');
      assert.ok(/visibleTabs\.map\(\(t\) => React\.createElement\("button"/.test(code),
        'D-6(b) ⑥ tab buttons render from the visible table (gated tab has no button)');
      assert.ok(code.includes('"calc((100% - 6px) / " + visibleTabs.length'),
        'D-6(b) ⑥ pill width is derived from visibleTabs.length');
      assert.ok(!code.includes('"calc((100% - 6px) / " + PICKER_TABS.length'),
        'D-6(b) ⑥ pill width must not go back to PICKER_TABS.length');
      assert.ok(code.includes('visibleTabs.findIndex((t) => t.id === activeTab)'),
        'D-6(b) ⑥ tabIdx is derived from visibleTabs');
      console.log('D-6(b) tab gate: empty-registry tabs = ' + idsOf(empty).join('/')
        + ' · with-library tabs = ' + idsOf(present).join('/'));
    }

    // ── #496 第一刀：加载看门狗（src/client/picker-tabs.js）──────────────────────────
    //    守的是"卡死一次之后再也进不去设置"这条闭环：卡死页被记忆下来 ⇒ 每次启动都撞同一面墙。
    //    判据直接跑实现函数体（braceBody 切片），不是在断言里重写一遍语义 —— 实现改口径会当场红。
    //    三条负对照各对应一条口径：
    //      ③ 同一轮里另一份实例刚写的标记不算崩溃（否则用户被无端踹回壁纸库）；
    //      ① 标记必须落 localStorage（写 sessionStorage 的变异体在重启后收不到标记）；
    //      ⑤ 回落必须改写入档（只回落不落盘 ⇒ 下次启动照旧撞墙）。
    {
      const src = clientText().replace(/\r\n/g, '\n');
      const bodyOf = (name) => {
        const b = braceBody(src, name);
        assert.ok(typeof b === 'string' && b.length > 0, '看门狗装置自检：' + name + ' 的函数体切出来了');
        return b;
      };
      const MOUNT_KEY = 'dsh-wallpaper-engine:picker-mount';
      const TAB_KEY = 'dsh-wallpaper-engine:picker-tab';
      // 慢挂载门槛从**实现**里取（不在判据里重写一遍数值）：改门槛就改一处，判据跟着走。
      const slowLit = (() => {
        const m = src.match(/const PICKER_MOUNT_SLOW_MS = (\d+);/);
        assert.ok(m, '看门狗装置自检：src 里切得出 PICKER_MOUNT_SLOW_MS');
        return m[1];
      })();
      const makeGuard = (startedAt) => new Function('localStorage', 'reportClientDiag',
        'const PICKER_TAB_KEY = ' + JSON.stringify(TAB_KEY) + ';\n'
        + 'const PICKER_MOUNT_KEY = ' + JSON.stringify(MOUNT_KEY) + ';\n'
        + 'const PICKER_PAGE_STARTED_AT = ' + startedAt + ';\n'
        + 'const PICKER_MOUNT_SLOW_MS = ' + slowLit + ';\n'
        + 'const PICKER_TABS = [{ id: "library" }, { id: "appearance" }, { id: "playback" }];\n'
        + 'const PICKER_TAB_LEGACY = {};\n'
        + 'function visiblePickerTabs() { return PICKER_TABS; }\n'
        + 'function resolvePickerTab(id) { return PICKER_TABS.some((t) => t.id === id) ? id : PICKER_TABS[0].id; }\n'
        + 'function readSavedPickerTab() {' + bodyOf('readSavedPickerTab') + '}\n'
        + 'function readPickerJson(key) {' + bodyOf('readPickerJson') + '}\n'
        + 'function writePickerJson(key, value) {' + bodyOf('writePickerJson') + '}\n'
        + 'function dropPickerJson(key) {' + bodyOf('dropPickerJson') + '}\n'
        + 'function beginPickerTabMount(tab) {' + bodyOf('beginPickerTabMount') + '}\n'
        + 'function endPickerTabMount(tab) {' + bodyOf('endPickerTabMount') + '}\n'
        + 'function consumeCrashedPickerTabMounts() {' + bodyOf('consumeCrashedPickerTabMounts') + '}\n'
        + 'function pickerInitialTab() {' + bodyOf('pickerInitialTab') + '}\n'
        + 'return { beginPickerTabMount, endPickerTabMount, consumeCrashedPickerTabMounts, pickerInitialTab };');
      const NOW = 1000000000000;
      const store = (seed) => {
        const m = new Map(Object.entries(seed || {}));
        return {
          getItem: (k) => (m.has(k) ? m.get(k) : null),
          setItem: (k, v) => { m.set(k, String(v)); },
          removeItem: (k) => { m.delete(k); },
        };
      };
      const diag = [];

      // ① 正路：挂载开始写标记，首帧画完摘掉（不留现场）。
      let s = store();
      let g = makeGuard(NOW)(s, (e) => diag.push(e));
      g.beginPickerTabMount('appearance');
      assert.ok(s.getItem(MOUNT_KEY), '看门狗 ①：挂载开始必须落标记（否则卡死无从判定）');
      g.endPickerTabMount('appearance');
      assert.equal(s.getItem(MOUNT_KEY), null, '看门狗 ①：正常画完必须摘掉标记，不留假阳性');

      // ①b 「画出来了但很慢」：标记照样摘掉（不算崩溃），但必须留一条取证行 ——
      //    #496 要回答"是慢还是死"，两种失败形态不能挤在同一条日志里。
      s = store({ [MOUNT_KEY]: JSON.stringify({ appearance: Date.now() - 4000 }) });
      const slowDiag = [];
      makeGuard(NOW)(s, (e, d) => slowDiag.push(e + ':' + d)).endPickerTabMount('appearance');
      assert.ok(slowDiag.some((x) => x.startsWith('picker-mount-slow:')),
        '看门狗 ①b：慢挂载必须留取证行（tab + 毫秒）');
      assert.equal(s.getItem(MOUNT_KEY), null, '看门狗 ①b：慢挂载仍算"画完了"，标记要摘掉');

      // ①c 记账表被写成数组：不得让标记静默消失（`typeof [] === "object"` ⇒ `book[tab]` 会挂成
      //    非索引属性，`JSON.stringify` 时被丢掉），必须按"没有"重建一张对象表。
      s = store({ [MOUNT_KEY]: '[]' });
      makeGuard(NOW)(s, (e) => diag.push(e)).beginPickerTabMount('appearance');
      const rebuilt = JSON.parse(s.getItem(MOUNT_KEY));
      assert.ok(rebuilt && !Array.isArray(rebuilt) && rebuilt.appearance > 0,
        '看门狗 ①c：数组形态的旧值不能把记账表吃掉（标记会静默失效）');

      // ② 上一轮留下的标记 = 崩溃页；结算返回它，并且当场清掉（否则每次启动都判一次）。
      s = store({ [MOUNT_KEY]: JSON.stringify({ appearance: NOW - 5000 }) });
      g = makeGuard(NOW)(s, (e) => diag.push(e));
      assert.deepEqual(g.consumeCrashedPickerTabMounts(), ['appearance'],
        '看门狗 ②：本页加载之前写下、一直没摘掉的页签判为"上次没画完"');
      assert.equal(s.getItem(MOUNT_KEY), null, '看门狗 ②：结算后必须清空，否则用户永远回不到自己的页签');

      // ③ 负对照：同一轮里另一份实例刚写的标记不算崩溃（设置页与侧栏抽屉同时挂载）。
      s = store({ [MOUNT_KEY]: JSON.stringify({ library: NOW + 10 }) });
      assert.deepEqual(makeGuard(NOW)(s, (e) => diag.push(e)).consumeCrashedPickerTabMounts(), [],
        '看门狗 ③ 负对照：本页加载之后写的标记 = 正在挂载，不是崩溃证据');
      assert.ok(s.getItem(MOUNT_KEY), '看门狗 ③：不能顺手擦掉另一份实例的挂号');

      // ④ 多页记账：只有旧的算崩溃，新的原样留着。
      s = store({ [MOUNT_KEY]: JSON.stringify({ appearance: NOW - 5000, library: NOW + 10 }) });
      assert.deepEqual(makeGuard(NOW)(s, (e) => diag.push(e)).consumeCrashedPickerTabMounts(), ['appearance'],
        '看门狗 ④：按页签记账，只有旧标记算崩溃');
      assert.deepEqual(JSON.parse(s.getItem(MOUNT_KEY)), { library: NOW + 10 },
        '看门狗 ④：新标记必须留在表里（它还在挂载）');

      // ⑤ 初始页签：存档页正是崩溃页 ⇒ 回落到首个可见页签，并把回落值写回记忆。
      s = store({ [TAB_KEY]: 'appearance', [MOUNT_KEY]: JSON.stringify({ appearance: NOW - 5000 }) });
      g = makeGuard(NOW)(s, (e) => diag.push(e));
      assert.equal(g.pickerInitialTab(), 'library', '看门狗 ⑤：卡死页不得自动恢复（否则无限卡死闭环还在）');
      assert.equal(s.getItem(TAB_KEY), 'library',
        '看门狗 ⑤ 负对照：回落值必须落盘（只回落不落盘 ⇒ 下次启动照旧撞墙）');

      // ⑥ 正对照：没有崩溃标记时，存档照旧生效（这条是"修复不是重置"的对照组）。
      s = store({ [TAB_KEY]: 'appearance' });
      assert.equal(makeGuard(NOW)(s, (e) => diag.push(e)).pickerInitialTab(), 'appearance',
        '看门狗 ⑥ 正对照：没有崩溃现场时，用户记住的页签照旧生效');

      // ⑦ 口径①：标记必须落 localStorage。写 sessionStorage 的变异体在桌面端重启后收不到标记，
      //    看门狗会静默失效 —— 这正是最容易写错、也最难在测试里看见的一处。
      const codeOnly = src.split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n');
      assert.ok(codeOnly.includes('localStorage.setItem(key'),
        '看门狗 ⑦：记账表必须走 localStorage（读/写都经 readPickerJson / writePickerJson）');
      assert.ok(codeOnly.includes('writePickerJson(PICKER_MOUNT_KEY'),
        '看门狗 ⑦：挂载标记必须写进记账表（PICKER_MOUNT_KEY）');
      assert.ok(!codeOnly.includes('sessionStorage'),
        '看门狗 ⑦ 负对照：不得用 sessionStorage（重启即清空，看门狗永远等不到标记）');

      // ⑧ 接线：首帧 effect 的 cleanup 也要补摘一次挂号 —— 兜「两次切页签间隔 <2 帧」与
      //    「面板在首帧之前卸载」。只写不摘的话这两种窄情况会留成假阳性（下次启动误回落）。
      assert.ok(src.includes('endPickerTabMount(activeTab);'),
        '看门狗 ⑧：首帧 effect 的 cleanup 必须补摘一次挂号');
      console.log('看门狗（#496 第一刀）：记账/结算/回落/清理 十条判据全过');
    }

    // ── 「扩展」页签（第六个）：一个**模块容器** —— 表里没模块时只画空态 ──
    //    它的价值在"容器还在、模块真的按注册表上架、且没跟别的页签串内容"：后续功能都只往
    //    src/panel-tabs.js / 子包里加一项，页签本身不该再改。
    //    现有六项（按 descriptor.order 排）：聊天吉祥物(0，放最上方以免大界面头轻脚重)、
    //    自定义会话头像(1)、点击效果与拖尾效果(2)、3D 效果(3)、性能监控(4)、助手回复气泡(4，先注册)
    //    （屋檐像素灵宠与季节与节日氛围已统一收口至「Beta 拓展实验室」）。
    {
      setTab('extensions');
      const extTree = renderPicker();
      const extText = JSON.stringify(extTree);
      for (const anchorText of ['扩展模块',
        '自定义会话头像', '启用自定义会话头像',
        '点击效果与拖尾效果', '启用点击与拖尾效果', '3D 效果', '启用 3D 效果',
        '性能监控', '启用性能监控', '助手回复气泡',
        '聊天吉祥物', '显示吉祥物', '吉祥物大小']) {
        assert.ok(extText.includes(anchorText), '「扩展」页签必须包含「' + anchorText + '」');
      }
      assert.ok(!extText.includes('屋檐像素灵宠') && !extText.includes('季节与节日氛围'),
        '已归属 Beta 的「屋檐像素灵宠」与「季节与节日氛围」不得重复出现在「扩展」页签');
      // 模块槽位的类名必须真的在树上（CSS 段与渲染器对不上是肉眼可见的回归）。
      assert.ok(extText.includes('"we-ext"') && extText.includes('"we-ext__module"'),
        '「扩展」页签必须画出模块容器 we-ext 与模块卡 we-ext__module');
      // 注册表**非空** ⇒ 空态不该再画（两者是互斥形态，留着会让用户以为没装上）。
      assert.ok(!extText.includes('还没有可用的扩展模块'), '注册表非空时不得再画空态');
      // 六条注册表项 ⇒ 恰好六张模块卡（漏一个模块、或把别的东西当模块画进去都会现形）。
      assert.equal((extText.match(/"we-ext__module"/g) || []).length, 6,
        '注册表里六项 ⇒ 「扩展」页签必须画出六张模块卡');
      // 聊天吉祥物已从系统页迁入扩展页：原入口与残留标题都不得再出现，系统页原有内容仍在。
      {
        setTab('system');
        const sysTree = renderPicker();
        const sysText = JSON.stringify(sysTree);
        assert.ok(sysText.includes('存储与资源路径') && sysText.includes('缓存位置')
          && sysText.includes('自定义壁纸存储位置') && sysText.includes('官方资源路径')
          && sysText.includes('界面与兼容'),
          '系统页必须把缓存、自定义壁纸存储、官方资源路径收在同一张卡，并保留界面兼容设置');
        assert.ok(!sysText.includes('聊天吉祥物') && !sysText.includes('显示吉祥物') && !sysText.includes('吉祥物大小'),
          '聊天吉祥物不得继续由系统页渲染（整块迁到扩展页）');
        assert.ok(!extText.includes('自定义壁纸存储位置') && !extText.includes('官方资源路径'),
          '两项目录路径只能出现在系统页，不得漏进扩展页');
        const sidebarUiSwitch = findCtlInput(sysTree, '启用侧边栏 UI');
        assert.ok(sidebarUiSwitch && sidebarUiSwitch.props.checked === false,
          '系统 → 界面与兼容必须显示「启用侧边栏 UI」开关，新用户默认关闭');
        setTab('extensions');
      }
      // **顺序即屏上顺序**（由 descriptor.order 决定）：大界面的聊天吉祥物(0)排第一，其余按既有 order。
      {
        const order = ['聊天吉祥物', '自定义会话头像', '点击效果与拖尾效果', '3D 效果', '性能监控', '助手回复气泡']
          .map((t) => extText.indexOf('"' + t + '"'));
        assert.ok(order.every((i) => i >= 0) && order.every((i, k) => k === 0 || i > order[k - 1]),
          '六张模块卡必须按 order 排列（聊天吉祥物第一、既有模块顺序不变）：' + JSON.stringify(order));
      }
      //  用户口径：扩展模块的出厂开关**全部默认关、按需开启** ⇒ 各模块的
      // 参数控件默认一律不画，否则会给人"关着也生效"的错觉；同时钉住默认值没被误改成 true。
      assert.ok(!extText.includes('头像大小') && !extText.includes('圆角强度'),
        '一号模块（自定义会话头像）总开关默认关 ⇒ 不得画出参数控件');
      assert.ok(!extText.includes('点击样式') && !extText.includes('拖尾光晕'),
        '二号模块（点击效果与拖尾效果）总开关关闭时不得画出任何参数控件');
      assert.ok(!extText.includes('背景缓动距离') && !extText.includes('缓动平滑'),
        '三号模块（3D 效果）总开关关闭时不得画出任何参数控件');
      // 说明文案里本来就写着「界面帧率」⇒ 只能认读数容器的类名（开了才画）。
      assert.ok(!extText.includes('"we-perf"'),
        '四号模块（性能监控）总开关关闭时不得画出任何读数');
      assert.ok(!extText.includes('背景雾化'),
        '五号模块（助手回复气泡）总开关默认关 ⇒ 不得画出雾化滑杆');
      // ── 一号模块（自定义会话头像）：默认关 ⇒ 只画总开关 + 说明；开了才长两方各一行
      //    （头像 + 昵称）与两个滑块 ──
      //    装饰本体（往宿主的消息行里补头像节点）在无头环境看不见 ⇒ 岛这一侧的判据盯
      //    "控件按开关长/收 + 两个滑块的量程是 schema 那一对 + 昵称真的接上了处理器"，
      //    屏上那半边由 verify-scene-live 的源码/样式段判据钉住。
      const avOn = findCtlInput(extTree, '启用自定义会话头像');
      assert.ok(avOn, '一号模块必须画出总开关（findCtlInput 能取到它的 onChange）');
      assert.equal(avOn && avOn.props.checked, false, '一号模块（头像）的总开关默认必须是关的');
      if (avOn) {
        avOn.props.onChange({ target: { checked: true } });
        flushPersistWrites();
        const avTree = renderPicker();
        const avText = JSON.stringify(avTree);
        for (const t of ['「我」的头像', '你的消息在右侧，头像跟着在右侧',
          '「助手」的头像', '助手的消息在左侧，头像跟着在左侧',
          '导入图片…', '头像大小', '圆角强度']) {
          assert.ok(avText.includes(t), '打开一号模块后「扩展」页签必须有「' + t + '」');
        }
        // 另三个模块的参数**不得**因为头像开着而出现（四张卡各管各的）。
        assert.ok(!avText.includes('点击样式') && !avText.includes('拖尾粗细') && !avText.includes('缓动平滑'),
          '另两个模块关着时，一号模块开着也不该画出它们的参数');
        // 两个滑块的量程必须与 lib/settings-schema.js 的 AVATAR_SIZE_* / AVATAR_RADIUS_* 一致。
        assert.equal(sliderMin(findSliderRow(avTree, '头像大小')), '24', '头像大小下限必须是 24px');
        assert.equal(sliderMax(findSliderRow(avTree, '头像大小')), '72', '头像大小上限必须是 72px');
        assert.equal(sliderMin(findSliderRow(avTree, '圆角强度')), '0', '圆角强度下限必须是 0%');
        assert.equal(sliderMax(findSliderRow(avTree, '圆角强度')), '100', '圆角强度上限必须是 100%');
        // 默认回显：40px / 100%（默认正圆是用户口径的一部分 —— 改默认值即改观感）。
        const avReadoutOf = (labelText) => readoutOfSlider(findSliderRow(avTree, labelText));
        assert.equal(avReadoutOf('头像大小'), '40px', '头像大小默认必须是 40px');
        assert.equal(avReadoutOf('圆角强度'), '100%', '圆角强度默认必须是 100%（正圆）');
        // 头像两方各一个「导入图片…」，另有聊天吉祥物自定义立绘的一个入口（同一扩展页、常驻）。
        assert.equal((avText.match(/导入图片…/g) || []).length, 3,
          '头像两方各一个 + 聊天吉祥物自定义立绘一个「导入图片…」入口');
        assert.ok(!avText.includes('清除'), '没导入过图片时不该画「清除」按钮');
        // ⚠️ **没有昵称**（用户口径：加了昵称太丑，整体移除）：这一页不该再出现昵称输入。
        assert.ok(!avText.includes('昵称'), '昵称已按用户口径移除，页签里不得再出现它');
        // 复位：总开关关掉（后续判据要的是"默认态"）。
        // 复位：总开关关掉（后续判据要的是"默认态"），昵称也清回去。
        const avOff = findCtlInput(renderPicker(), '启用自定义会话头像');
        if (avOff) avOff.props.onChange({ target: { checked: false } });
        flushPersistWrites();
        assert.ok(!JSON.stringify(renderPicker()).includes('头像大小'),
          '关掉一号模块总开关后它那一串参数必须收起来');
      }
      // 导入/清除的**失败文案**必须能把"宿主没重挂"这件事说出来（用户实测：改了宿主代码、
      // 只等客户端 HMR ⇒ 导入报「宿主返回 405」，而那个 405 其实是 SPA 兜底对 POST 的答复）。
      // 判据落在 `assetRouteFailure` 的裸 404/405 判别与那句文案上（与字体集/系统字体同口径，
      // 头像与立绘共用同一条腿 —— 文案里的 `{what}` 由调用点给），并要求请求走 `parse: "always"`
      //（否则非 2xx 的信封读不到，永远只剩裸状态码）。
      {
        // 取文口径：客户端正文族（正文 + src/client/*.js 助手模块）。头像裁切与立绘上传自
        // 2026-11-28 起住 src/client/handlers/image-assets.js；按单文件读会让"调用点走同一腿"这条判据恒假。
        const clientSrcForAvatar = clientText();
        assert.ok(/function assetRouteFailure\(res, what\)/.test(clientSrcForAvatar)
          && /res\.status === 404 \|\| res\.status === 405/.test(clientSrcForAvatar)
          && clientSrcForAvatar.includes('宿主里没有{what}路由：重启 DSH 后再试')
          && /postImageAsset\("\/avatar\/" \+ side, img\.blob, weT\("头像"\)\)/.test(clientSrcForAvatar)
          && /postImageAsset\("\/mascot", img\.blob, weT\("立绘"\)\)/.test(clientSrcForAvatar)
          && (clientSrcForAvatar.match(/parse: "always"/g) || []).length >= 1,
          '用户资产路由的失败文案必须区分"宿主里没有这条路由"（裸 404/405 ⇒ 提示重启 DSH）');
      }
      // ── 二号模块（点击效果与拖尾效果）：默认关 ⇒ 只画总开关 + 说明；开了才长参数 ──
      //    它与一/三号模块共用一个页签，判据的重点是"三张卡各自独立"：别的模块的参数不该
      //    在本模块的开关下长出来，反之亦然；两个子开关（点击 / 拖尾）关掉时只收起自己那一串。
      const fxOn = findCtlInput(extTree, '启用点击与拖尾效果');
      assert.ok(fxOn, '二号模块必须画出总开关（findCtlInput 能取到它的 onChange）');
      if (fxOn) {
        fxOn.props.onChange({ target: { checked: true } });
        flushPersistWrites();
        const fxTree = renderPicker();
        const fxText = JSON.stringify(fxTree);
        for (const t of ['点击效果', '在点击处炸开一圈光效', '点击样式', '点击时炸开的样子',
          '涟漪', '从点击处扩散的圆环', '星火', '向四周飞散的亮点', '两者', '圆环与星火一起',
          '半径', '点击光晕',
          '拖尾效果', '光标划过时留下会淡出的轨迹', '拖尾样式', '轨迹的样子',
          '彗尾', '一条渐隐的光带', '星尘', '留在原地的亮点',
          '拖尾时长', '拖尾粗细', '拖尾光晕', '不透明度', '混合模式',
          '正常', '正片叠底', '叠加', '滤色', '变亮',
          '效果配色', '跟随主题色', '彩虹', '自定义']) {
          assert.ok(fxText.includes(t), '打开二号模块后「扩展」页签必须有「' + t + '」');
        }
        // 另两个模块的参数**不得**因为二号模块开着而出现（三张卡各管各的）。
        assert.ok(!fxText.includes('头像大小') && !fxText.includes('背景缓动距离'),
          '另两个模块关着时，二号模块开着也不该画出它们的参数');
        // 滑块范围必须与 lib/settings-schema.js 的 KINDS 一致（改范围要同时改两处）。
        assert.equal(sliderMin(findSliderRow(fxTree, '半径')), '40', '点击半径下限必须是 40px');
        assert.equal(sliderMax(findSliderRow(fxTree, '半径')), '400', '点击半径上限必须是 400px');
        assert.equal(sliderMax(findSliderRow(fxTree, '点击光晕')), '100', '点击光晕上限必须是 100%');
        assert.equal(sliderMin(findSliderRow(fxTree, '拖尾时长')), '80', '拖尾时长下限必须是 80ms');
        assert.equal(sliderMax(findSliderRow(fxTree, '拖尾时长')), '2000', '拖尾时长上限必须是 2000ms');
        assert.equal(sliderMin(findSliderRow(fxTree, '拖尾粗细')), '1', '拖尾粗细下限必须是 1px');
        assert.equal(sliderMax(findSliderRow(fxTree, '拖尾粗细')), '12', '拖尾粗细上限必须是 12px');
        assert.equal(sliderMax(findSliderRow(fxTree, '拖尾光晕')), '100', '拖尾光晕上限必须是 100%');
        assert.equal(sliderMin(findSliderRow(fxTree, '不透明度')), '10', '不透明度下限必须是 10%');
        assert.equal(sliderMax(findSliderRow(fxTree, '不透明度')), '100', '不透明度上限必须是 100%');
        // 单位回显：ms 是本轮新增的第三种后缀（px / % / s 之外）—— 回显漏了它就会显示成裸数字。
        const fxReadoutOf = (labelText) => readoutOfSlider(findSliderRow(fxTree, labelText));
        assert.equal(fxReadoutOf('半径'), '140px', '半径回显带 px 单位（默认 140）');
        assert.equal(fxReadoutOf('拖尾时长'), '420ms', '拖尾时长回显带 ms 单位（默认 420）');
        assert.equal(fxReadoutOf('不透明度'), '85%', '不透明度回显带 % 单位（默认 85）');
        // ── 混合模式：这一层**没有「自动」档**（它刻意不采样壁纸像素）⇒ 5 档、默认滤色 ──
        const fxFindSelect = (root, aria) => {
          let hit = null;
          (function walk(node) {
            if (hit || !node || typeof node !== 'object') return;
            if (Array.isArray(node)) { node.forEach(walk); return; }
            if (node.type === 'select' && node.props && node.props['aria-label'] === aria) { hit = node; return; }
            if (Array.isArray(node.children)) node.children.forEach(walk);
          })(root);
          return hit;
        };
        const fxBlend = fxFindSelect(fxTree, '混合模式');
        assert.ok(fxBlend, '二号模块必须画出「混合模式」下拉（5 档平铺会挤成一团）');
        if (fxBlend) {
          assert.equal(fxBlend.props.value, 'screen', '二号模块的混合模式默认必须是「滤色」');
          const fxBlendText = JSON.stringify(fxBlend);
          for (const v of ['screen', 'normal', 'overlay', 'multiply', 'lighten']) {
            assert.ok(fxBlendText.includes('"value":"' + v + '"'), '二号模块的混合模式缺少档位 ' + v);
          }
          assert.equal((fxBlendText.match(/"type":"option"/g) || []).length, 5,
            '二号模块的混合模式必须恰好 5 个档位（与 FX_BLEND_VALUES 对齐）');
        }
        // ── 取色器**只在「自定义」档出现**（别的档颜色由主题或色相决定，摆着就是骗人） ──
        const fxFindButton = (root, label) => {
          let hit = null;
          (function walk(node) {
            if (hit || !node || typeof node !== 'object') return;
            if (Array.isArray(node)) { node.forEach(walk); return; }
            if (node.type === 'button' && String((node.children || [])[0]) === label) { hit = node; return; }
            if (Array.isArray(node.children)) node.children.forEach(walk);
          })(root);
          return hit;
        };
        const fxColorInputs = (root) => {
          const out = [];
          (function walk(node) {
            if (!node || typeof node !== 'object') return;
            if (Array.isArray(node)) { node.forEach(walk); return; }
            if (node.type === 'input' && node.props && node.props.type === 'color') out.push(node);
            if (Array.isArray(node.children)) node.children.forEach(walk);
          })(root);
          return out;
        };
        assert.equal(fxColorInputs(fxTree).length, 0, '「跟随主题色」档下不得出现自定义取色器');
        const fxCustomBtn = fxFindButton(fxTree, '自定义');
        assert.ok(fxCustomBtn, '二号模块必须画出配色档「自定义」');
        if (fxCustomBtn) {
          fxCustomBtn.props.onClick();
          flushPersistWrites();
          const fxCustomTree = renderPicker();
          const fxCustomText = JSON.stringify(fxCustomTree);
          assert.ok(fxCustomText.includes('自定义颜色'), '「自定义」档下必须画出「自定义颜色」取色行');
          const fxColors = fxColorInputs(fxCustomTree);
          assert.equal(fxColors.length, 1, '「自定义」档下必须恰好一个取色器');
          assert.equal(String(fxColors[0].props.value), '#4f8cff', '取色器默认值必须是 fxColor 的默认色');
          assert.equal(typeof fxColors[0].props.onInput, 'function', '取色器必须挂上 onInput（拖动期实时）');
          assert.equal(typeof fxColors[0].props.onChange, 'function', '取色器必须挂上 onChange（抬手落盘）');
          const fxAccentBtn = fxFindButton(renderPicker(), '跟随主题色');
          if (fxAccentBtn) fxAccentBtn.props.onClick();
          flushPersistWrites();
          assert.equal(fxColorInputs(renderPicker()).length, 0, '切回「跟随主题色」后取色器必须消失');
        }
        // ── 两个子开关各自收起自己那一串参数（"关掉了还能拖它的参数"是错觉） ──
        const clickOff = findCtlInput(renderPicker(), '在点击处炸开一圈光效');
        assert.ok(clickOff, '二号模块必须画出「点击效果」子开关');
        if (clickOff) {
          clickOff.props.onChange({ target: { checked: false } });
          flushPersistWrites();
          const noClickText = JSON.stringify(renderPicker());
          assert.ok(!noClickText.includes('点击样式') && !noClickText.includes('点击光晕'),
            '关掉「点击效果」后它自己那一串参数必须收起来');
          assert.ok(noClickText.includes('拖尾样式') && noClickText.includes('拖尾光晕'),
            '关掉「点击效果」不该动到拖尾那一串参数');
        }
        const trailOff = findCtlInput(renderPicker(), '光标划过时留下会淡出的轨迹');
        assert.ok(trailOff, '二号模块必须画出「拖尾效果」子开关');
        if (trailOff) {
          trailOff.props.onChange({ target: { checked: false } });
          flushPersistWrites();
          const noTrailText = JSON.stringify(renderPicker());
          assert.ok(!noTrailText.includes('拖尾样式') && !noTrailText.includes('拖尾光晕'),
            '关掉「拖尾效果」后它自己那一串参数必须收起来');
        }
        // 复位：总开关关掉（子开关那两条留在关着的档里没关系，总开关关着就都不画）。
        const fxOff = findCtlInput(renderPicker(), '启用点击与拖尾效果');
        if (fxOff) fxOff.props.onChange({ target: { checked: false } });
        flushPersistWrites();
      }
      // ── 三号模块（3D 效果）：默认关 ⇒ 只画总开关 + 说明；开了才长三个参数 ──
      //    它跟另两个模块最大的不同是**它一个 DOM 节点都不建**（行为层只往 body 写 CSS
      //    变量，位移在主包样式域模块的视差段里算）⇒ 岛这一侧的判据只盯"控件真的按开关
      //    长出来、关掉就收起"，屏上真的挪了多少像素由 verify-scene-live 的源码口径与
      //    样式段判据钉住（无头环境看不见像素）。
      const parOn = findCtlInput(extTree, '启用 3D 效果');
      assert.ok(parOn, '三号模块必须画出总开关（findCtlInput 能取到它的 onChange）');
      assert.equal(parOn && parOn.props.checked, false, '三号模块的总开关默认必须是关的');
      if (parOn) {
        parOn.props.onChange({ target: { checked: true } });
        flushPersistWrites();
        const parTree = renderPicker();
        const parText = JSON.stringify(parTree);
        for (const t of ['3D 效果', '光标移动时，壁纸与吉祥物沿屏幕中心的对称方向轻轻偏移；界面整块默认不动（要一起动就打开下面的「界面元素跟随」）',
          '背景缓动距离', '吉祥物跟随', '挂件也按「背景缓动距离」一起挪', '界面元素跟随',
          '输入卡片、会话文本区（连里面的用户气泡一起）与侧栏作为整块跟着挪：文字与底下的玻璃一起动', '缓动平滑']) {
          assert.ok(parText.includes(t), '打开三号模块后「扩展」页签必须有「' + t + '」');
        }
        // 另两个模块的参数**不得**因为三号开着而出现（三张卡各管各的）。
        assert.ok(!parText.includes('头像大小') && !parText.includes('拖尾粗细'),
          '另两个模块关着时，三号模块开着也不该画出它们的参数');
        // 滑块范围必须与 lib/settings-schema.js 的 KINDS 一致（改范围要同时改两处）。
        assert.equal(sliderMin(findSliderRow(parTree, '背景缓动距离')), '0', '背景缓动距离下限必须是 0%');
        assert.equal(sliderMax(findSliderRow(parTree, '背景缓动距离')), '10', '背景缓动距离上限必须是 10%');
        assert.equal(sliderMin(findSliderRow(parTree, '缓动平滑')), '0', '缓动平滑下限必须是 0%');
        assert.equal(sliderMax(findSliderRow(parTree, '缓动平滑')), '98', '缓动平滑上限必须是 98%');
        // 默认回显：背景是 1%（用户口径里写明的默认值 —— 改大了就是"一开就很晃"）。
        const parReadoutOf = (labelText, tree) => readoutOfSlider(findSliderRow(tree || parTree, labelText));
        assert.equal(parReadoutOf('背景缓动距离'), '1%', '背景缓动距离默认必须是 1%');
        assert.equal(parReadoutOf('缓动平滑'), '85%', '缓动平滑默认必须是 85%');
        // 吉祥物子开关默认**开**（用户口径第 4 条："如果可以，让吉祥物也参与"）：它只管
        // "挂件要不要跟着挪"，关掉只是不挪自己，不影响壁纸。
        const parMascot = findCtlInput(parTree, '挂件也按「背景缓动距离」一起挪');
        assert.ok(parMascot, '三号模块必须画出「吉祥物跟随」子开关');
        assert.equal(parMascot && parMascot.props.checked, true, '「吉祥物跟随」默认必须是开的');
        // 界面组子开关默认**关**（用户口径：它动的是真实界面 —— 输入卡片、会话文本区、侧栏，
        // 连文字一起挪，绝不能不问自取）：关着时只画它自己那一行，距离滑块连文案都不出现。
        const parUi = findCtlInput(parTree, '输入卡片、会话文本区（连里面的用户气泡一起）与侧栏作为整块跟着挪：文字与底下的玻璃一起动');
        assert.ok(parUi, '三号模块必须画出「界面元素跟随」子开关');
        assert.equal(parUi && parUi.props.checked, false, '「界面元素跟随」默认必须是关的');
        assert.equal(findSliderRow(parTree, '会话文本区距离'), null,
          '「界面元素跟随」关着时不该画出四个区域距离');
        if (parUi) {
          parUi.props.onChange({ target: { checked: true } });
          flushPersistWrites();
          const uiTree = renderPicker();
          // 四个区域距离**各是绝对百分比**（用户裁决 m02697-①③）：面板与存档**同一个单位**
          // ⇒ 滑杆域 = KINDS 域（0..10、步长 0.1，没变）；出厂值则是用户实际调好的那一组
          //（用户诉求 m04159：「修改原生前端在开启时的默认值」⇒ 1.2 / 1.8 / 1.6 / 1.4）。
          // 真源在 lib/settings-schema.js 的 DEFAULTS，这里按"面板必须照它回显"逐个钉住。
          const parNativeDefaults = {
            '会话文本区距离': '1.2%',
            '输入卡片距离': '1.8%',
            '侧栏距离': '1.6%',
            '用户气泡距离': '1.4%',
          };
          Object.keys(parNativeDefaults).forEach((label) => {
            assert.equal(sliderMin(findSliderRow(uiTree, label)), '0', label + ' 下限必须是 0%');
            assert.equal(sliderMax(findSliderRow(uiTree, label)), '10', label + ' 上限必须是 10%');
            assert.equal(parReadoutOf(label, uiTree), parNativeDefaults[label],
              label + ' 的默认回显必须是出厂值 ' + parNativeDefaults[label] + '（真源 = lib/settings-schema.js 的 DEFAULTS）');
          });
          assert.equal(findSliderRow(uiTree, '界面跟随距离'), null,
            '总倍率退役后不得再画出「界面跟随距离」');
          // 缓动元素设置分三类（用户裁决 m02697-③）：三张分组卡的标题按序都在树上。
          const sectionTitles = [];
          (function walk(node) {
            if (!node || typeof node !== 'object') return;
            if (Array.isArray(node)) { node.forEach(walk); return; }
            if (node.props?.className === 'we-picker__section-label') {
              sectionTitles.push(String((node.children || [])[0] ?? ''));
            }
            if (Array.isArray(node.children)) node.children.forEach(walk);
          })(uiTree);
          // （`扩展模块` 是注册表容器自己那张卡，排在本模块各行之前 ⇒ 只取末三张。）
          assert.deepEqual(sectionTitles.slice(-3), ['背景', '原生前端', '插件前端'],
            '缓动元素设置必须按 背景 / 原生前端 / 插件前端 三张分组卡排');
          assert.equal(sectionTitles[0], '扩展模块', '三张分组卡必须落在「扩展模块」容器之内');
          const uiText = JSON.stringify(uiTree);
          // 界面组在自己那一行上还挂着一句"整块跟着挪"的说明。
          assert.ok(uiText.includes('输入卡片、会话文本区（连里面的用户气泡一起）与侧栏作为整块跟着挪'),
            '「界面元素跟随」必须带一句说明它是整块一起挪的');
          // 「插件前端」那一张卡**有自己的开关**（用户诉求 m03549："把插件前端也单独归类加开关"；
          // 裁决 = 独立开关、默认关）：界面跟随开着而它关着时，这一卡**只有开关** —— 提示与槽位行
          // 一行都不许画（"关着还能拖参数"那条不变量在子开关上也照旧）。
          const parPluginHint = '别的插件注册进来的界面元素组（比如任务看板、市场面板）也跟着挪；默认关 —— 它动的是它们的真实界面';
          const parPlugin = findCtlInput(uiTree, parPluginHint);
          assert.ok(parPlugin, '「插件前端」必须画出它自己的开关「插件前端跟随」');
          assert.equal(parPlugin && parPlugin.props.checked, false,
            '「插件前端跟随」默认必须是关的（它动的是别的插件画出来的真实界面）');
          assert.ok(!uiText.includes('还没认到别的插件注册的前端元素组')
            && !uiText.includes('下面是运行期认到的'),
            '「插件前端跟随」关着时那一卡不得画出提示或槽位行');
          if (parPlugin) parPlugin.props.onChange({ target: { checked: true } });
          flushPersistWrites();
          const pluginTree = renderPicker();
          const pluginText = JSON.stringify(pluginTree);
          // 开了插件开关、而运行期一个槽位都没认到（这个夹具没有 DOM）⇒ 空那一条文案。
          assert.ok(pluginText.includes('还没认到别的插件注册的前端元素组'),
            '开了「插件前端跟随」却一个槽位都没认到时，必须给一句说明');
          // **独立于**「界面元素跟随」：把界面整块关掉，插件这一卡照旧（开关还开着、提示还在），
          // 而原生那四行跟着界面那一块一起收起来 —— 两张卡、两个开关，谁也不牵谁。
          const parUiOff = findCtlInput(pluginTree,
            '输入卡片、会话文本区（连里面的用户气泡一起）与侧栏作为整块跟着挪：文字与底下的玻璃一起动');
          if (parUiOff) parUiOff.props.onChange({ target: { checked: false } });
          flushPersistWrites();
          const pluginOnlyTree = renderPicker();
          const pluginOnlyText = JSON.stringify(pluginOnlyTree);
          const parPluginStill = findCtlInput(pluginOnlyTree, parPluginHint);
          assert.equal(parPluginStill && parPluginStill.props.checked, true,
            '「界面元素跟随」关掉后「插件前端跟随」必须照旧开着（两个开关互不依赖）');
          assert.ok(pluginOnlyText.includes('还没认到别的插件注册的前端元素组'),
            '「界面元素跟随」关掉后插件那一卡的说明必须还在');
          assert.equal(findSliderRow(pluginOnlyTree, '用户气泡距离'), null,
            '「界面元素跟随」关掉后原生那四行必须收起来');
        }
        // 复位：总开关关掉（后续判据要的是"默认态"）。关掉之后连同界面组那些行一起收干净。
        const parOff = findCtlInput(renderPicker(), '启用 3D 效果');
        if (parOff) parOff.props.onChange({ target: { checked: false } });
        flushPersistWrites();
        assert.ok(!JSON.stringify(renderPicker()).includes('背景缓动距离'),
          '关掉三号模块总开关后它那一串参数必须收起来');
        assert.equal(findSliderRow(renderPicker(), '用户气泡距离'), null,
          '关掉三号模块总开关后界面组那几行也必须收起来');
      }
      // 唯一激活的页签是「扩展」：只数类名不看文案，能同时挡住"没切过去"与"两个都亮"。
      const activeTabs = [];
      (function walk(node) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls.split(/\s+/).includes('we-tabs__tab--active')) activeTabs.push(String((node.children || [])[0] || ''));
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(extTree);
      assert.deepEqual(activeTabs, ['扩展'], '点开「扩展」后恰好只有它处于激活态');
      // 负对照：别的页签的控件不得漏进「扩展」（合并渲染器最容易犯的错）。
      assert.ok(!extText.includes('选择壁纸') && !extText.includes('玻璃透明度') && !extText.includes('紧凑布局'),
        '「扩展」页签不得混进别页签的控件');
    }

    // ── 「关于」页签：静态页 —— 简介 / 致谢 / 仓库与 Star / 两张交流群二维码 ──
    //    它的价值全在"内容真的画出来了"：漏一张码、链接指到别处、或者把面板控件
    //    混进来，都是用户一眼可见而别的判据看不见的回归。
    {
      setTab('about');
      tree = renderPicker();
      treeText = JSON.stringify(tree);
      const collectByClass = (root, token) => {
        const out = [];
        (function walk(node) {
          if (!node || typeof node !== 'object') return;
          if (Array.isArray(node)) { node.forEach(walk); return; }
          const cls = typeof node.props?.className === 'string' ? node.props.className : '';
          if (cls.split(/\s+/).includes(token)) out.push(node);
          if (Array.isArray(node.children)) node.children.forEach(walk);
        })(root);
        return out;
      };
      const tabs = collectByClass(tree, 'we-tabs__tab');
      assert.ok(tabs.length === 6 && String(String(tabs[5].children[0])) === '关于',
        '「关于」必须是最后一枚页签');
      assert.ok(treeText.includes('"we-tabs__tab we-tabs__tab--active"')
        && collectByClass(tree, 'we-tabs__tab--active').length === 1
        && String(String(collectByClass(tree, 'we-tabs__tab--active')[0].children[0])) === '关于',
        'about tab is active (and exactly one tab is active)');
      // 四块内容各有一个绝对锚点：简介 / 仓库 / 交流群 / 致谢。
      for (const anchorText of ['项目简介', '贡献者致谢', '去 GitHub 点亮 Star', '加入交流群', 'oneincase', 'YV3507']) {
        assert.ok(treeText.includes(anchorText), '关于页必须包含「' + anchorText + '」');
      }
      // 段落顺序是用户的明确口径（`贡献者致谢` 压尾）：简介 → 仓库/Star → 交流群 → 致谢。
      // 用序列化树里的**首次出现下标**比大小 —— 顺序错了必然有一个逆序。
      const ordered = (s) => {
        const idx = ['📖 项目简介', '⭐ 开源与支持', '💬 加入交流群', '🙏 贡献者致谢'].map((t) => s.indexOf(t));
        return idx.every((i) => i >= 0) && idx.every((v, i) => i === 0 || idx[i - 1] < v);
      };
      assert.ok(ordered(treeText),
        '关于页段落顺序必须是：项目简介 → 开源与支持 → 加入交流群 → 贡献者致谢（致谢压尾）');
      // 正/负对照：谓词本身两个方向都有牙（否则"顺序对了"可能只是它恒真）。
      assert.ok(ordered('📖 项目简介|⭐ 开源与支持|💬 加入交流群|🙏 贡献者致谢'), 'positive control: 顺序谓词对正确顺序判真');
      assert.ok(!ordered('🙏 贡献者致谢|⭐ 开源与支持|💬 加入交流群|📖 项目简介'), 'negative control: 致谢没压尾要被判出');
      assert.ok(!ordered('📖 项目简介|⭐ 开源与支持|❓ 缺一段'), 'negative control: 段落缺失要被判出');
      // 两张码：img 的 src 必须是**随包 PNG 的路由 URL**（经 apiUrl 拼前缀），且两张不同。
      // 反过来——**不许**出现内联 base64（那会把 240KB 压回 bundle）。
      const qrImgs = collectByClass(tree, 'we-about__qr-img');
      assert.equal(qrImgs.length, 2, '关于页必须正好渲染两张二维码图');
      const qrSrcs = qrImgs.map((n) => String(n.props.src || ''));
      assert.ok(qrSrcs.every((s) => s.startsWith('/wallpaper-engine/about-qr/')),
        '二维码必须走宿主路由 /about-qr/<文件名>（图本体是随包 PNG）');
      assert.ok(qrSrcs.every((s) => s.endsWith('.png')), '路由 URL 指向的必须是 .png');
      assert.ok(!qrSrcs.some((s) => s.startsWith('data:')),
        '二维码不得再内联为 data URI（用户口径：PNG 引入）');
      assert.ok(qrSrcs[0] !== qrSrcs[1], '两张二维码必须不是同一张图');
      assert.ok(qrImgs.every((n) => n.props.alt && String(n.props.alt).length > 0),
        '二维码必须带 alt（图片加载不出来时也得说得出这是哪张码）');
      // Star 按钮：真链接、新窗口、指到本仓。
      const starLinks = collectByClass(tree, 'we-about__star');
      assert.equal(starLinks.length, 1, '关于页必须有且只有一枚 Star 按钮');
      assert.equal(String(starLinks[0].props.href), 'https://github.com/elysia395/dsh-wallpaper-engine',
        'Star 按钮必须指向本仓地址');
      assert.equal(String(starLinks[0].props.target), '_blank', 'Star 按钮必须在新窗口打开');
      assert.ok(starLinks[0].props.rel && String(starLinks[0].props.rel).includes('noopener'),
        '外链必须带 rel=noopener');
      // 静态页的"负对照"：它会读面板状态就会带控件 —— 一条滑条都不许有。
      assert.equal(collectByClass(tree, 'we-picker__slider-row').length, 0,
        '「关于」是静态页：不得渲染任何滑条行');
      assert.ok(!/"type":"(checkbox|range|color|select)"/.test(treeText),
        '「关于」不得渲染任何表单控件');
      // negative control：别的页签不得出现关于页的文案（内容真的按页签隔离）。
      setTab('system');
      assert.ok(!JSON.stringify(renderPicker()).includes('去 GitHub 点亮 Star'),
        'negative control: 系统页不得混入关于页的内容');
      localStorage.removeItem(TAB_KEY);
    }

    // ── 「关于」页签的 star 数：切进去问一次、显示出来、TTL 内不再问，别的页签不问 ──
    //    走**真实点击路径**（tab 按钮的 onClick → switchTab → loadStarCount），不是
    //    直接调加载器 —— 这条断言要防的正是"切页签没接上"这种接线级回归。
    {
      const fresh = () => new Promise((r) => { setTimeout(r, 0); });
      const tabButton = (root, label) => {
        let hit = null;
        (function walk(node) {
          if (hit || !node || typeof node !== 'object') return;
          if (Array.isArray(node)) { node.forEach(walk); return; }
          if (node.props && node.props.role === 'tab'
            && String((node.children || [])[0] || '') === label) { hit = node; return; }
          if (Array.isArray(node.children)) node.children.forEach(walk);
        })(root);
        return hit;
      };
      setTab('system');
      let t = renderPicker();
      assert.equal(starCountCalls.length, 0, '别的页签一次都不该问 star 数（系统页渲染后）');
      const aboutBtn = tabButton(t, '关于');
      assert.ok(aboutBtn && typeof aboutBtn.props.onClick === 'function', '找得到「关于」页签按钮（否则后面是空转）');
      aboutBtn.props.onClick();
      await fresh();
      t = renderPicker();
      const aboutText = JSON.stringify(t);
      assert.equal(starCountCalls.length, 1, '切到「关于」页 ⇒ 恰好问一次 /star-count');
      assert.ok(aboutText.includes('⭐ 当前 428 star'), '取到之后把那行字画出来（当前 428 star）');
      assert.ok(!aboutText.includes('暂时取不到'), '取到值时不得同时出现失败文案');
      // TTL 内来回切：不再问（GitHub 未认证限流是整机共享的，别把额度烧在页签上）
      const sysBtn = tabButton(t, '系统');
      if (sysBtn && typeof sysBtn.props.onClick === 'function') sysBtn.props.onClick();
      const aboutBtn2 = tabButton(renderPicker(), '关于');
      if (aboutBtn2 && typeof aboutBtn2.props.onClick === 'function') aboutBtn2.props.onClick();
      await fresh();
      assert.equal(starCountCalls.length, 1, 'TTL 内切回来不重复问（缓存生效）');
      t = renderPicker();
      assert.ok(JSON.stringify(t).includes('⭐ 当前 428 star'), '值仍在（不会闪一下就没）');
      localStorage.removeItem(TAB_KEY);
    }

    // ── 外观 tab: swatches / sliders / sidebar-glass group. ──
    // ⚠️ 真迁移后**两棵渲染台分工**：设置页渲染台（renderPicker）钉简化配置与
    //    页签行为 + 迁移负断言（独立配置 / 字体节不再画）；侧栏渲染台（renderSidePane，
    //    qp-tab=appearance + 两块折叠块展开）钉高级行为（独立配置往返 / 胶囊 / 触发条 /
    //    字体开关）。两边的 handler 是同一份模块级实现，bodyEl 属性断言与哪棵树无关。
    setTab('appearance');
    // 默认子页签为「主题与配色」：主题模式 + 全局 UI 配色（6 色板 + 光标色）+ 思考态动图直接展开可见
    const setAppearanceSubTab = (sub) => {
      localStorage.setItem('dsh-wallpaper-engine:picker-appearance-subtab', sub);
      localStorage.setItem('dsh-wallpaper-engine:qp-appearance-subtab', sub);
    };
    setAppearanceSubTab('theme');
    tree = renderPicker();   // eslint-disable-line require-atomic-updates -- 顺序 await 的判据；tree 无并发读写
    treeText = JSON.stringify(tree);   // eslint-disable-line require-atomic-updates -- 顺序 await 的判据；treeText 无并发读写
    assert.ok(treeText.includes('"we-tabs__tab we-tabs__tab--active"'), 'appearance tab active:');
    assert.ok(treeText.includes('主题配色') && treeText.includes('字体排版')
      && treeText.includes('玻璃圆角') && treeText.includes('"Beta"'),
      '设置页 4 分段外观子页签栏必须在场（主题配色/字体排版/玻璃圆角/Beta）');
    {
      const idx = ['主题配色', '字体排版', '玻璃圆角'].map((k) => treeText.indexOf(k));
      assert.ok(idx.every((v) => v >= 0) && idx.every((v, i) => i === 0 || v > idx[i - 1]),
        '设置页外观子页签顺序必须为：主题配色 → 字体排版 → 玻璃圆角 → Beta');
      assert.ok(treeText.indexOf('玻璃圆角') < treeText.lastIndexOf('"Beta"'), 'Beta 必须位于玻璃圆角之后');
    }
    assert.ok(!treeText.includes('主题与配色') && !treeText.includes('液态玻璃与圆角') && !treeText.includes('字体与排版')
      && !treeText.includes('"外圆玻璃"') && !treeText.includes('"内圆玻璃"') && !treeText.includes('Beta 拓展实验室'),
      '设置页外观子页签文案不得保留旧版标签');
    const sideSubText = JSON.stringify(renderSidePane());
    assert.ok(sideSubText.includes('"主题配色"') && sideSubText.includes('"字体排版"') && sideSubText.includes('"玻璃圆角"') && sideSubText.includes('"Beta"')
      && !sideSubText.includes('"外圆玻璃"') && !sideSubText.includes('"内圆玻璃"') && !sideSubText.includes('Beta 拓展') && !sideSubText.includes('Beta 拓展实验室'),
      '侧边栏外观子页签必须同为：主题配色 / 字体排版 / 玻璃圆角 / Beta');
    assert.ok(treeText.includes('全局 UI 配色'), '设置页外观「主题配色」必须画「全局 UI 配色」卡');
    assert.ok(!treeText.includes('已由 Beta 接管') && !treeText.includes('is-beta-card-locked'),
      '主题模式卡片不再锁定或展示「已由 Beta 接管」');
    assert.ok(treeText.includes('"data-theme-stop":"outer"') && treeText.includes('"data-theme-stop":"inner"')
      && treeText.includes('>外圆<') || treeText.includes('"外圆"') && treeText.includes('"内圆"'),
      '主题模式胶囊必须展示四态（浅色 / 深色 / 外圆 / 内圆）');
    assert.equal((treeText.match(/"aria-label":"全局配色 /g) || []).length, 6,
      '分段「主题配色」下 ⇒ 「全局配色」6 个色板直接进树（零冗余折叠条）');
    assert.equal((treeText.match(/"aria-label":"光标颜色 #[0-9a-f]{6}"/gi) || []).length, 6,
      '光标颜色预设应有 6 个色板（原「输入光标」节的内容并入本节点亮）');
    assert.ok(treeText.includes('"aria-label":"光标颜色 自动"'),
      '光标颜色的「自动」键仍在（= 跟随 dsh 原生，并入后不该消失）');
    assert.ok(treeText.includes('自定义输入框光标颜色'),
      '光标颜色仍在（并入后不该消失）');
    // ── 内圆 = 玻璃态 + glassInnerCornersBeta；四态胶囊是唯一圆角入口，内外玻璃页不互斥 ──
    {
      const findTabBtn = (root, text) => {
        let hit = null;
        (function walk(node) {
          if (hit || !node || typeof node !== 'object') return;
          if (Array.isArray(node)) { node.forEach(walk); return; }
          if (node.type === 'button' && node.props?.role === 'tab' && JSON.stringify(node.children || []).includes(text)) { hit = node; return; }
          if (Array.isArray(node.children)) node.children.forEach(walk);
        })(root);
        return hit;
      };
      const glassTabBefore = findTabBtn(tree, '玻璃圆角');
      assert.ok(glassTabBefore && glassTabBefore.props.disabled !== true, '外圆模式下唯一「玻璃圆角」子页签必须可用');
      assert.equal(findTabBtn(tree, '内圆玻璃'), null, '内圆不再另占一个页签');
      assert.equal(findTabBtn(tree, '外圆玻璃'), null, '外圆不再另占一个页签');
      const innerStopBtn = (function findInnerStop(root) {
        let hit = null;
        (function walk(node) {
          if (hit || !node || typeof node !== 'object') return;
          if (Array.isArray(node)) { node.forEach(walk); return; }
          if (node.type === 'button' && node.props && node.props['data-theme-stop'] === 'inner'
              && String(node.props.className || '').includes('dtp-label-btn')) { hit = node; return; }
          if (Array.isArray(node.children)) node.children.forEach(walk);
        })(root);
        return hit;
      })(tree);
      assert.ok(innerStopBtn, '主题模式胶囊上必须存在「内圆」切换按钮');
      innerStopBtn.props.onClick();
    }
    assert.equal(bodyEl.attributes['data-we-inner-corners-beta'], 'on',
      '点击主题模式「内圆」后等价开启玻璃圆角态（data-we-inner-corners-beta=on）');
    tree = renderPicker();
    treeText = JSON.stringify(tree);
    assert.ok(!treeText.includes('已由 Beta 接管') && !treeText.includes('is-beta-card-locked'),
      '开启内圆后主题模式卡仍可随时切回外圆/深色/浅色，不得被锁定');
    {
      const findTabBtn = (root, text) => {
        let hit = null;
        (function walk(node) {
          if (hit || !node || typeof node !== 'object') return;
          if (Array.isArray(node)) { node.forEach(walk); return; }
          if (node.type === 'button' && node.props?.role === 'tab' && JSON.stringify(node.children || []).includes(text)) { hit = node; return; }
          if (Array.isArray(node.children)) node.children.forEach(walk);
        })(root);
        return hit;
      };
      const glassTabAfter = findTabBtn(tree, '玻璃圆角');
      assert.ok(glassTabAfter && glassTabAfter.props.disabled !== true, '内圆模式下同一「玻璃圆角」子页签仍必须可用');
      assert.ok(!JSON.stringify(glassTabAfter).includes('we-pmx-subtab-dot'),
        '旧内圆玻璃子页签的绿点不得回归到合并后的「玻璃圆角」页签；绿点只属于新 Beta');
    }
    // ── 主题配色：内圆专属项迁入此页；主题预设必须独立位于主题基底之前，UI配色位于其后 ──
    setAppearanceSubTab('theme');
    tree = renderPicker();
    treeText = JSON.stringify(tree);
    assert.ok(treeText.includes('主题基底'), '玻璃内圆开启后主题基底必须在主题配色中出现');
    assert.equal((treeText.match(/"className":"we-theme-base-swatch"/g) || []).length, 8,
      '#477：主题基底缩略色块应为 8 套');
    {
      const ti = treeText.indexOf('对话底部裁切');
      const tp = treeText.indexOf('主题预设');
      const tb = treeText.indexOf('主题基底');
      const ui = treeText.indexOf('全局 UI 配色');
      assert.ok(ti >= 0 && tp > ti && tb > tp && ui > tb, '主题配色顺序必须为：对话底部裁切 → 主题预设 → 主题基底 → 全局 UI 配色');
    }
    assert.equal(bodyEl.attributes['data-we-beta-status-dock'], 'on',
      '开启内圆时底栏状态条默认纳入玻璃');
    const statusDockSwitch = findCtlInput(tree, '底栏状态数据纳入玻璃');
    assert.ok(statusDockSwitch && statusDockSwitch.props.checked === true,
      '底栏状态开关必须与对话底部裁切同页，且内圆时默认勾选');
    assert.ok(treeText.includes('对话底部裁切'), '底栏状态不得取代对话底部裁切');
    statusDockSwitch.props.onChange({ target: { checked: false } });
    assert.equal(bodyEl.attributes['data-we-beta-status-dock'], undefined, '关闭底栏状态数据后门控属性必须移除');
    findCtlInput(renderPicker(), '底栏状态数据纳入玻璃').props.onChange({ target: { checked: true } });
    assert.equal(bodyEl.attributes['data-we-beta-status-dock'], 'on', '重新开启底栏状态数据后恢复');
    const findBaseBtn = (root, labelText) => {
      let hit = null;
      (function walk(node) {
        if (hit || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (node.type === 'button' && String(node.props?.className || '').includes('we-theme-base-pill')
            && JSON.stringify(node.children || []).includes(labelText)) { hit = node; return; }
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      return hit;
    };
    const obsBtn = findBaseBtn(tree, '玄紫夜阑');
    assert.ok(obsBtn, '#477：主题基底按钮在新位置出现');
    obsBtn.props.onClick();
    assert.equal(bodyEl.attributes['data-we-theme-base'], 'obsidian-violet', '主题基底选择仍生效');
    findBaseBtn(renderPicker(), '纯净官方').props.onClick();
    // ── 思考态动图：默认大肥鱼也可调展示尺寸；细调与像素锐利收进“高级”折叠区 ──
    {
      const currentTheme = renderPicker();
      const currentText = JSON.stringify(currentTheme);
      assert.ok(currentText.includes('默认大肥鱼 · 36px'), '默认大肥鱼显示当前尺寸状态');
      const findThinkingBtn = (root, label) => {
        let hit = null;
        (function walk(node) {
          if (hit || !node || typeof node !== 'object') return;
          if (Array.isArray(node)) { node.forEach(walk); return; }
          if (node.type === 'button' && String(node.props?.className || '').includes('we-thinking-seg-btn')
              && JSON.stringify(node.children || []).includes(label)) { hit = node; return; }
          if (Array.isArray(node.children)) node.children.forEach(walk);
        })(root);
        return hit;
      };
      const findThinkingPart = (root, cls) => {
        let hit = null;
        (function walk(node) {
          if (hit || !node || typeof node !== 'object') return;
          if (Array.isArray(node)) { node.forEach(walk); return; }
          if (String(node.props?.className || '').includes(cls)) { hit = node; return; }
          if (Array.isArray(node.children)) node.children.forEach(walk);
        })(root);
        return hit;
      };
      const size44 = findThinkingBtn(currentTheme, '醒目 44px');
      assert.ok(size44 && size44.props.disabled !== true && !String(size44.props.className).includes('is-locked'),
        '默认大肥鱼档位的展示尺寸预设必须可点，不再锁成死控件');
      size44.props.onClick();
      const sizedDefault = renderPicker();
      const sizedDefaultText = JSON.stringify(sizedDefault);
      assert.ok(sizedDefaultText.includes('默认大肥鱼 · 44px'), '默认大肥鱼选 44px 后状态与实时注入尺寸同步到 44px');
      assert.ok(String(findThinkingBtn(sizedDefault, '醒目 44px').props.className).includes('is-active'),
        '默认大肥鱼的 44px 预设必须成为激活态');
      findThinkingBtn(sizedDefault, '推荐 36px').props.onClick();
      assert.ok(JSON.stringify(renderPicker()).includes('默认大肥鱼 · 36px'), '默认大肥鱼可恢复 36px 推荐尺寸');
      const advanced = findThinkingPart(currentTheme, 'we-thinking-adv');
      assert.ok(advanced && advanced.type === 'details' && advanced.props.open !== true,
        '思考态动图必须有默认收起的高级折叠区');
      const advancedText = JSON.stringify(advanced);
      assert.ok(advancedText.includes('尺寸微调') && advancedText.includes('像素锐利模式'),
        '尺寸微调与像素锐利模式必须收进“思考态动图-高级”');
      const crispRow = findThinkingPart(currentTheme, 'we-thinking-crisp-row');
      assert.ok(crispRow && String(crispRow.props.className).includes('is-locked')
        && !currentText.includes('"key":"thinking-pixel-crisp"'),
        '默认大肥鱼只解锁尺寸，像素锐利仍只属于自定义动图');
      assert.ok(!currentText.includes('当前展示「默认大肥鱼」，切换为「自定义动图」即可解锁动图尺寸')
        && !currentText.includes('导入后将自动解锁动图尺寸与像素锐利选项')
        && !currentText.includes('we-thinking-lock-banner'),
        '默认大肥鱼档位不得再出现旧的尺寸锁定/未导入警告横幅');
      findThinkingBtn(currentTheme, '官方原生').props.onClick();
      const nativeTree = renderPicker();
      const nativeText = JSON.stringify(nativeTree);
      assert.ok(nativeText.includes('官方原生') && !nativeText.includes('we-thinking-lock-banner')
        && !nativeText.includes('当前使用 DSH 官方原生思考态'),
        '官方原生只以来源选中态和禁用控件表达，不再重复显示整卡警告横幅');
      const nativeSize = findThinkingBtn(nativeTree, '精致 28px');
      assert.ok(nativeSize && nativeSize.props.disabled === true && String(nativeSize.props.className).includes('is-locked'),
        '官方原生仍锁定展示尺寸');
      findThinkingBtn(nativeTree, '默认大肥鱼').props.onClick();
      assert.ok(JSON.stringify(renderPicker()).includes('默认大肥鱼 · 36px'), '测试后恢复默认大肥鱼 36px');
    }
    // ── 新 Beta：原 Beta 拓展与透镜追光；旧内圆玻璃主控/主题基底不再出现 ──
    setAppearanceSubTab('beta');
    tree = renderPicker();
    treeText = JSON.stringify(tree);
    assert.ok(!treeText.includes('启用 Prismux 内圆角玻璃') && !treeText.includes('内圆玻璃态'), '旧内圆玻璃整页不得残留于新 Beta');
    assert.ok(!treeText.includes('主题基底') && !treeText.includes('全局玻璃预设'), '主题基底/全局预设不得继续留在 Beta');
    assert.ok(treeText.includes('透镜折射与追光') && !treeText.includes('Beta 拓展实验室') && !treeText.includes('Beta 拓展需要'), '新 Beta 含透镜卡与原有子包卡，不再展示旧 Beta 拓展名称');
    // 切回主题配色，用胶囊切回外圆：内圆专属项隐藏，参数保留；再回内圆恢复
    setAppearanceSubTab('theme');
    tree = renderPicker();
    {
      const outerStop = (function find(root) {
        let hit = null;
        (function walk(node) {
          if (hit || !node || typeof node !== 'object') return;
          if (Array.isArray(node)) { node.forEach(walk); return; }
          if (node.type === 'button' && node.props && node.props['data-theme-stop'] === 'outer'
              && String(node.props.className || '').includes('dtp-label-btn')) { hit = node; return; }
          if (Array.isArray(node.children)) node.children.forEach(walk);
        })(root);
        return hit;
      })(tree);
      assert.ok(outerStop, '胶囊上应有外圆切换按钮');
      outerStop.props.onClick();
    }
    assert.equal(bodyEl.attributes['data-we-inner-corners-beta'], undefined, '切回外圆后圆角态运行门控移除');
    tree = renderPicker(); treeText = JSON.stringify(tree);
    assert.ok(!treeText.includes('主题基底') && !treeText.includes('底栏状态数据纳入玻璃'), '外圆时主题基底与底栏状态开关隐藏');
    assert.ok(treeText.includes('主题预设') && treeText.includes('全局 UI 配色'), '外圆时主题预设与 UI 配色仍在');
    // 再切回内圆，用于验证玻璃圆角页条件区和后续状态；参数未丢
    setAppearanceSubTab('theme');
    // ── 唯一「玻璃圆角」页：全局玻璃预设替代旧玻璃材质；外圆态保留旧区域玻璃结构 ──
    setAppearanceSubTab('glass');
    tree = renderPicker();
    treeText = JSON.stringify(tree);
    assert.ok(treeText.includes('全局玻璃预设') && !treeText.includes('"玻璃材质"'), '旧玻璃材质必须替换为全局玻璃预设');
    const findPresetBtn = (root, label) => {
      let hit = null;
      (function walk(node) {
        if (hit || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (node.type === 'button' && String(node.props?.className || '').includes('we-beta-preset-btn')
            && JSON.stringify(node.children || []).includes(label)) { hit = node; return; }
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      return hit;
    };
    assert.ok(findPresetBtn(tree, '轻透') && findPresetBtn(tree, '均衡') && findPresetBtn(tree, '自定义'), '全局玻璃预设提供轻透/均衡/自定义档');
    findPresetBtn(tree, '轻透').props.onClick();
    tree = renderPicker();
    assert.ok(String(findPresetBtn(tree, '轻透').props.className).includes('is-active'), '点击轻透后对应预设高亮');
    findPresetBtn(tree, '自定义').props.onClick();
    tree = renderPicker(); treeText = JSON.stringify(tree);
    assert.ok(treeText.includes('保真下限') && treeText.includes('玻璃底色') && treeText.includes('深色单独'), '全局预设自定义态包含保真下限与玻璃底色');
    assert.ok(findSliderRow(tree, '玻璃透明度') !== null, '自定义态保留玻璃透明度滑杆');
    assert.ok(treeText.includes('对话区') && treeText.includes('工作台分区独立玻璃') && treeText.includes('高级与兼容'),
      '外圆态区域玻璃保持 对话区 → 工作台分区独立玻璃 → 高级与兼容');
    assert.ok(treeText.includes('内容面（文件 / 编辑器 / 终端）'), '外圆态工作台区域玻璃保持现状');
    const findSepBtn = (root) => {
      let hit = null;
      (function walk(node) {
        if (hit || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (node.type === 'button' && String(node.props?.className || '').includes('we-beta-sep-btn')) { hit = node; return; }
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      return hit;
    };
    const sepBtn = findSepBtn(tree);
    assert.ok(sepBtn && sepBtn.props['aria-pressed'] === 'false', '深色单独默认关闭');
    sepBtn.props.onClick();
    tree = renderPicker();
    assert.equal(findSepBtn(tree).props['aria-pressed'], 'true', '深色单独可开启');
    const sepOnText = JSON.stringify(tree);
    assert.ok(sepOnText.includes('we-beta-sep-btn is-active'), '深色单独开启状态体现在统一控件上');
    // ── 新版 1:1 Prismux 工作台分区独立玻璃（三态分档：关闭 / 跟随 / 自定义）──
    const clickZoneMode = (root, zoneTitle, modeLabel) => {
      let card = null;
      (function walk(node) {
        if (card || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls.includes('we-pmx-zone-card') && JSON.stringify(node).includes(zoneTitle)) { card = node; return; }
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      assert.ok(card, '找得到工作台分区卡「' + zoneTitle + '」');
      let hit = null;
      (function findBtn(node) {
        if (hit || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(findBtn); return; }
        if (node.type === 'button' && JSON.stringify(node).includes('"' + modeLabel + '"')) { hit = node; return; }
        if (Array.isArray(node.children)) node.children.forEach(findBtn);
      })(card);
      assert.ok(hit, '分区卡「' + zoneTitle + '」找得到「' + modeLabel + '」按钮');
      hit.props.onClick();
    };
    assert.ok(treeText.includes('右侧栏'), '右侧栏三态分区卡在场:');
    assert.ok(treeText.includes('内容面（文件 / 编辑器 / 终端）'), '内容面三态分区卡在场:');
    assert.equal(bodyEl.attributes['data-we-sidebar-follow'], 'on', '默认跟随 ⇒ body 上有跟随属性');
    assert.equal(findSliderRow(tree, '侧栏模糊'), null, '右侧栏处于跟随态时不画「侧栏模糊」');
    assert.equal(findSliderRow(tree, '侧栏透明度'), null, '右侧栏处于跟随态时不画「侧栏透明度」');
    assert.equal(findSliderRow(tree, '内容面透明度'), null, '内容面处于跟随态时不画「内容面透明度」');
    // ── 切换至「字体与排版」子页签验证精简扁平后的字体排版结构 ──
    setAppearanceSubTab('typography');
    tree = renderPicker();
    treeText = JSON.stringify(tree);
    assert.ok(treeText.includes('字体与可读性') && treeText.includes('文字颜色'),
      '设置页「字体与排版」子页签必须画核心两卡（字体与可读性 / 文字颜色）');
    assert.ok(!treeText.includes('屋檐像素灵宠') && !treeText.includes('季节与节日氛围'),
      '「字体与排版」不得混入 Beta 拓展卡片');
    setAppearanceSubTab('beta');
    const betaExtText = JSON.stringify(renderPicker());
    assert.ok(betaExtText.includes('"Beta"') && (betaExtText.includes('屋檐像素灵宠') || betaExtText.includes('季节与节日氛围') || betaExtText.includes('Beta 当前没有已启用的实验功能')),
      '新 Beta 子菜单可正常切换并渲染子包卡或降级提示');
    assert.ok(betaExtText.includes('透镜折射与追光'), '新 Beta 同时显示透镜折射与追光卡');
    assert.ok(betaExtText.includes('"className":"we-pmx-subtab-dot"'),
      '启用屋檐像素灵宠或季节与节日氛围时，新 Beta 子页签必须渲染状态绿点');
    setAppearanceSubTab('typography');
    treeText = JSON.stringify(renderPicker());
    assert.ok(treeText.includes('默认字体') && treeText.includes('等宽与终端') && treeText.includes('正文实时预览'),
      '设置页「字体与排版」子页签必须画默认字体 / 等宽与终端 / 实时样本预览');
    assert.ok(findCtlInput(tree, '字体自定义') !== null,
      '设置页「字体与排版」子页签顶部总控必须包含「字体自定义」开关');
    // 切回「液态玻璃与圆角」子页签，继续侧栏渲染台的区域玻璃三态分档与量程断言
    setAppearanceSubTab('glass');
    tree = renderSidePane();
    // 右侧栏切到「关闭」⇒ 摘掉 data-we-sidebar-glass；切回「自定义」⇒ 挂回 data-we-sidebar-glass、摘掉 data-we-sidebar-follow 且滑块量程 = 60px / 100%
    clickZoneMode(tree, '右侧栏', '关闭');
    assert.equal(bodyEl.attributes['data-we-sidebar-glass'], undefined, '右侧栏选关闭 ⇒ 摘掉 data-we-sidebar-glass');
    tree = renderSidePane();
    assert.equal(findSliderRow(tree, '侧栏模糊'), null, '右侧栏关闭时不画滑块');
    clickZoneMode(tree, '右侧栏', '自定义');
    assert.equal(bodyEl.attributes['data-we-sidebar-glass'], 'on', '右侧栏选自定义 ⇒ 挂回 data-we-sidebar-glass');
    assert.equal(bodyEl.attributes['data-we-sidebar-follow'], undefined, '右侧栏选自定义 ⇒ 摘掉 data-we-sidebar-follow');
    tree = renderSidePane();
    assert.equal(sliderMax(findSliderRow(tree, '侧栏模糊')), '60', '侧栏模糊上限必须是 60px（与全局雾化同刻度，R4）');
    assert.equal(sliderMax(findSliderRow(tree, '侧栏透明度')), '100', '侧栏透明度上限必须是 100（规范刻度，R4）');
    assert.equal((JSON.stringify(tree).match(/"aria-label":"侧栏玻璃颜色 /g) || []).length, 6, '侧栏玻璃颜色预设应有 6 个色板');
    assert.ok(JSON.stringify(tree).includes('自定义侧栏玻璃颜色'), 'sidebar glass color custom input present:');
    // ── 新全局预设同样进入侧边栏；深色单独开关与选色入口共用同一状态 ──
    setTab('appearance');
    let sepTree = renderPicker();
    assert.equal(findSepBtn(sepTree).props['aria-pressed'], 'true', '设置页开启的深色单独状态在重渲染后保留');
    const sidePresetText = JSON.stringify(renderSidePane());
    assert.ok(sidePresetText.includes('全局玻璃预设') && sidePresetText.includes('玻璃底色'), '侧边栏也渲染新全局玻璃预设');
    assert.ok(sidePresetText.includes('we-beta-sep-btn is-active'), '侧边栏沿用同一深色单独状态');
    findSepBtn(sepTree).props.onClick();
    sepTree = renderPicker();
    assert.equal(findSepBtn(sepTree).props['aria-pressed'], 'false', '深色单独可关闭复原');
    tree = renderSidePane();
    // 内容面选「自定义」⇒ 画透明度 / 底色两行且量程 100%
    clickZoneMode(tree, '内容面（文件 / 编辑器 / 终端）', '自定义');
    tree = renderSidePane();
    assert.equal(sliderMax(findSliderRow(tree, '内容面透明度')), '100', '内容面透明度上限必须是 100（规范刻度，R4）');
    // 对话正文三挡分段（「关闭 / 液态玻璃 / 原生」）往返 + 表格可读底 + 思考条（master 门）
    const clickThinkGear = (root, label) => {
      let row = null;
      (function walk(node) {
        if (row || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (node.props?.role === 'group' && node.props?.['aria-label'] === '对话正文') { row = node; return; }
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      assert.ok(row, '找得到「对话正文」三挡行');
      let hit = null;
      (function findBtn(node) {
        if (hit || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(findBtn); return; }
        if (node.type === 'button' && JSON.stringify(node).includes('"' + label + '"')) { hit = node; return; }
        if (Array.isArray(node.children)) node.children.forEach(findBtn);
      })(row);
      assert.ok(hit, '三挡分段里找得到「' + label + '」按钮');
      hit.props.onClick();
    };
    assert.equal(findCtlInput(tree, '表格可读底'), null, '关挡 ⇒ 表格开关收起');
    clickThinkGear(tree, '液态玻璃');
    tree = renderSidePane();
    assert.equal(bodyEl.attributes['data-we-thinking-glass'], 'on', '选液态玻璃挡 ⇒ 玻璃门挂上');
    assert.equal(bodyEl.attributes['data-we-thinking-native'], undefined, '选液态玻璃挡 ⇒ 原生门不挂');
    const tableSwitch = findCtlInput(tree, '表格可读底');
    assert.equal(tableSwitch?.props.checked, true, '旧配置默认保留表格可读底');
    assert.equal(bodyEl.attributes['data-we-table-readability'], 'on');
    tableSwitch.props.onChange({ target: { checked: false } });
    flushPersistWrites();
    assert.equal(JSON.parse(localStorage._store['dsh-wallpaper-engine:selection']).tableReadability, false);
    assert.equal(bodyEl.attributes['data-we-table-readability'], undefined, '关闭可读底 ⇒ 表格门摘下');
    assert.equal(bodyEl.attributes['data-we-thinking-glass'], 'on', '思考块保持液态玻璃');
    tree = renderSidePane();
    assert.equal(findCtlInput(tree, '表格可读底').props.checked, false);
    // 选原生挡：赢过玻璃挡，表格开关收起
    clickThinkGear(tree, '原生');
    tree = renderSidePane();
    assert.equal(bodyEl.attributes['data-we-thinking-native'], 'on', '选原生挡 ⇒ 原生门挂上');
    assert.equal(bodyEl.attributes['data-we-thinking-glass'], undefined, '选原生挡 ⇒ 玻璃门摘下（互斥）');
    assert.equal(findCtlInput(tree, '表格可读底'), null, '原生挡 ⇒ 表格开关收起');
    assert.equal(bodyEl.attributes['data-we-table-readability'], undefined);
    clickThinkGear(tree, '液态玻璃');
    tree = renderSidePane();
    assert.equal(findCtlInput(tree, '表格可读底').props.checked, false, '切回液态玻璃仍记住表格偏好');
    findCtlInput(tree, '表格可读底').props.onChange({ target: { checked: true } });
    assert.equal(bodyEl.attributes['data-we-table-readability'], 'on', '重新开启 ⇒ 可读底恢复');
    // 收尾：关挡 ⇒ 两个门控属性都摘下
    clickThinkGear(tree, '关闭');
    tree = renderSidePane();
    treeText = JSON.stringify(tree);
    assert.equal(bodyEl.attributes['data-we-thinking-glass'], undefined, '关挡 ⇒ 玻璃门摘下');
    assert.equal(bodyEl.attributes['data-we-thinking-native'], undefined, '关挡 ⇒ 原生门摘下');
    assert.equal(sliderMax(findSliderRow(tree, '玻璃透明度')), '100', '玻璃透明度上限必须是 100（与 KINDS 同源）');
    assert.ok(!treeText.includes('设置窗口液态玻璃'), 'retired「设置窗口液态玻璃」switch must be gone:');
    // 收尾：右侧栏与内容面恢复「跟随」⇒ data-we-sidebar-follow 回来、自定义滑块收起
    clickZoneMode(tree, '右侧栏', '跟随');
    clickZoneMode(tree, '内容面（文件 / 编辑器 / 终端）', '跟随');
    assert.equal(bodyEl.attributes['data-we-sidebar-follow'], 'on', '重新切回跟随 ⇒ 属性回来');
    tree = renderSidePane();
    assert.equal(findSliderRow(tree, '侧栏模糊'), null, '重新切回跟随 ⇒ 侧栏滑块收起');
    assert.equal(findSliderRow(tree, '内容面透明度'), null, '重新切回跟随 ⇒ 内容面滑块收起');

    // ── 「其他区域玻璃」（P2）：分组 / 说明 / 能力标签 / 三态一次落地 ────────────
    // 原名「更多工作台分区」：8 项里只有内容面是工作台分区，其余混在一起且没有说明。
    treeText = JSON.stringify(tree);
    assert.ok(treeText.includes('其他区域玻璃'), '分区头已改名「其他区域玻璃」');
    assert.ok(treeText.includes('工作台') && treeText.includes('对话与正文') && treeText.includes('浮层与卡片'),
      '按「工作台 / 对话与正文 / 浮层与卡片」分组渲染');
    assert.ok(treeText.includes('实底去霜'), '浮层类卡片带能力标签「实底去霜」');
    assert.ok(treeText.includes('鼠标悬停时宿主弹出的信息卡'), '卡片带「这是什么面」的说明（hint）');
    // 三态一次落地：关闭 ⇒ 卡片显示已关闭；跟随 ⇒ 回跟随全局（处理器由 P2 组单测覆盖）
    clickZoneMode(tree, '悬停卡', '关闭');
    tree = renderSidePane();
    assert.ok(JSON.stringify(tree).includes('已关闭 · 保持实底'), '关闭悬停卡 ⇒ 卡片显示已关闭');
    clickZoneMode(tree, '悬停卡', '跟随');
    tree = renderSidePane();
    assert.ok(JSON.stringify(tree).includes('跟随全局'), '悬停卡切回跟随 ⇒ 卡片回「跟随全局」');
    assert.ok(treeText.includes('全部跟随全局'), '「其他区域玻璃」头上有「全部跟随全局」入口');

    // ── 「字体」已并入「外观」：老的 localStorage 页签值必须迁移过去（不能把用户甩回「壁纸」）。──
    setTab('font');
    setAppearanceSubTab('glass');
    tree = renderPicker();
    treeText = JSON.stringify(tree);
    assert.ok(treeText.includes('玻璃透明度'),
      'legacy "font" tab value must migrate to 外观 (its own rows must be on screen)');
    setAppearanceSubTab('typography');
    tree = renderPicker();
    treeText = JSON.stringify(tree);
    assert.ok(treeText.includes('字体自定义') && treeText.includes('字体与可读性'),
      '「字体与排版」子页签必须画 1:1 字体排版与「字体自定义」');
    // 侧栏渲染台（字体与排版子页签）
    tree = renderSidePane();
    treeText = JSON.stringify(tree);
    assert.ok(treeText.includes('字体自定义'), '侧栏外观「字体排版」必须画「字体自定义」');
    const fontSwitch = findCtlInput(tree, '字体自定义');
    assert.ok(fontSwitch, '侧栏字体自定义开关必须找得到（缺则后面断言零覆盖）');
    if (fontSwitch) {
      fontSwitch.props.onChange({ target: { checked: true } });
      tree = renderSidePane();
      treeText = JSON.stringify(tree);
      // 域是**渲染树**（与下面「默认字体」断言同源）：源码里有这三个控件不等于它们真被画出来。
      const fontControlsDrawn = (text) => text.includes('恢复默认') && text.includes('文字颜色')
        && text.includes('排版');
      assert.ok(fontControlsDrawn(treeText),
    '字体节必须揭示字体控件组（角色色组 + 排版角色组 + 恢复默认）—— 单一「字体颜色」行与全局字重/字族都已移除');
      // 对照：把这三个控件从渲染树里摘掉后，同一谓词必须判否（否则阳性判据恒真）。
      assert.ok(!fontControlsDrawn(treeText.replace('恢复默认', '').replace('文字颜色', '').replace('排版', '')),
    '对照：三个控件不在渲染树里时同一谓词必须判否（M1 的阳性判据不是恒真）');
      assert.ok(treeText.includes('默认字体'), '展开态下字体族两行（默认字体 / 终端字体）必须在场');
      fontSwitch.props.onChange({ target: { checked: false } });
    }

    // ── 光标颜色（#83）：切回「主题与配色」子页签验证「全局 UI 配色」与光标色 ──
    setAppearanceSubTab('theme');
    tree = renderSidePane();
    treeText = JSON.stringify(tree);
    assert.ok(treeText.includes('全局 UI 配色'), '外观 must host the 全局 UI 配色 section');
    assert.ok(!treeText.includes('输入光标'), '「输入光标」节已撤销（内容并入「全局 UI 配色」）');
    assert.equal((treeText.match(/"aria-label":"光标颜色 /g) || []).length, 7, '光标颜色应有 7 个色板（自动 + 6 预设）');
    assert.ok(treeText.includes('自定义光标颜色'), 'caret custom color input present:');
    const findSwatch = (root, aria) => {
      let hit = null;
      (function walk(node) {
        if (hit || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (node.props && node.props['aria-label'] === aria) { hit = node; return; }
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      return hit;
    };
    const caretWhite = findSwatch(tree, '光标颜色 #ffffff');
    const caretAuto = findSwatch(tree, '光标颜色 自动');
    // 前置**硬断言**（缺前置 = 默认红，不与"通过"同形）：`console.log('… present:', !!x && !!y)`
    // 加一句 `if (…) { asserts }` 的写法在控制项一改名时会让后面的断言**静默不跑**，而守卫照样绿
    // （零覆盖与通过同形）。所以这里用 assert.ok 把前置钉死。
    assert.ok(caretWhite && caretAuto,
      '光标颜色行必须同时有「#ffffff」预设与「自动」按钮（缺则后续断言零覆盖）');
    if (caretWhite && caretAuto) {
      caretWhite.props.onClick();
      tree = renderPicker();
      assert.equal(p['--we-caret-color'], '#ffffff', 'picking a caret color must arm --we-caret-color');
      const caretSt = document.getElementById('we-caret-patch');
      console.log('caret style injected with caret-color rule:',
        !!caretSt && String(caretSt.textContent || '').includes('caret-color: var(--we-caret-color) !important'));
      assert.ok(caretSt, 'we-caret-patch style element must exist while a caret color is set');
      caretAuto.props.onClick();
      tree = renderPicker();
      assert.equal(p['--we-caret-color'], undefined, '自动 must clear --we-caret-color');
      assert.equal(document.getElementById('we-caret-patch'), null, '自动 must remove the caret style element');
      console.log('caret 自动 restores native caret: true');
    }

    // ── 吉祥物 tab: rope toggle + form cards (live preview) + size slider. ──
    setTab('mascot');
    tree = renderPicker();
    const ropeToggle = findCtlInput(tree, '显示吉祥物');
    // 前置硬断言（同上：探测不是判据，缺了就红）。
    assert.ok(ropeToggle, '吉祥物页必须有「显示吉祥物」开关（缺则后续断言零覆盖）');
    if (ropeToggle) {
      assert.ok(ropeToggle.props.checked === false, 'rope toggle unchecked by default (composer-mascots replaces legacy mascot by default):');
      ropeToggle.props.onChange({ target: { checked: true } });
      tree = renderPicker();
      const ropeOn = findCtlInput(tree, '显示吉祥物');
      assert.ok(!!ropeOn && ropeOn.props.checked === true, 'checking shows the rope (checkbox on):');
      ropeToggle.props.onChange({ target: { checked: false } });
      tree = renderPicker();
      const ropeOff = findCtlInput(tree, '显示吉祥物');
      assert.ok(!!ropeOff && ropeOff.props.checked === false, 'unchecking hides the rope again (checkbox off):');
      ropeToggle.props.onChange({ target: { checked: true } });
    } else {
      console.log('mascot rope toggle: false (not found)');
    }
    // ── 吉祥物形态 = **横向 3D 轮播（coverflow）**（用户口径：「把吉祥物选择
    //    这块做成一个转盘方式选择」）。从"卡片一排"改过来时**必须保留的三条不变量**：
    //    ① **中心 = 当前生效的那一个**（中心若不是选中项，用户一眼看不出现在用的是哪个）；
    //    ② 「自定义立绘」排最后 —— 它是**动作**（导入 / 替换）不是"形态"，故不进 ‹ › 循环；
    //    ③ 内置项在自定义生效时**禁用**（点了不会变 ⇒ 不许做成"点了没反应"）。
    //    判据一律读 `aria-label`（顺序 + 身份），不读图标索引 —— 轮播的位置是行内
    //    transform，索引会随选中项漂移，拿 children 下标判会在换顺序时静默失效。
    const findMascotItems = (root) => {
      const found = [];
      (function walk(node) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls.split(/\s+/).includes('we-picker__mascot-item')) found.push(node);
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      return found;
    };
    const findMascotStage = (root) => {
      let hit = null;
      (function walk(node) {
        if (hit || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls.includes('we-picker__mascot-stage')) { hit = node; return; }
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      return hit;
    };
    const centerOf = (items) => items.find((c) => String(c.props.className).split(/\s+/).includes('we-picker__mascot-item--center'));
    const itemByLabel = (items, label) => items.find((c) => c.props['aria-label'] === label);
    let mascotItems = findMascotItems(tree);
    // 容器与 a11y：容器缺席 ⇒ 后面拿到的项可能来自别处（先钉住这一条）。
    assert.ok(JSON.stringify(tree).includes('we-picker__mascot-carousel'),
      '转盘容器必须在场（we-picker__mascot-carousel）');
    // ⚠️ **项数与序列都不写死**（加进八只「模型娘」时这里假红过一次）：
    //    要守的性质是"**每只内置各一项 + 「自定义」排最后**"，与到底有几只内置无关。
    //    序列从**宿主 schema 的枚举**推（那是单点真源），所以"加了图忘了扩枚举"这条
    //    会在下面当场红，而不是等宿主把新形态 sanitize 掉才发现。
    const ringSchemaSrc = readFileSync(new URL('../lib/settings-schema.js', import.meta.url), 'utf8');
    const ringEnum = ((ringSchemaSrc.match(/const ROPE_FORM_VALUES = \[([^\]]*)\]/) || [])[1] || '')
      .split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
    const ringLabels = (readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
      .match(/^\s{2}\w+:\s+\{ get label\(\) \{ return weT\("([^"]+)"\); \}/gm) || [])
      .map((l) => l.match(/weT\("([^"]+)"\)/)[1]);
    assert.ok(ringEnum.length >= 3 && ringLabels.length >= 3, '（判据前置）枚举与形态表都要数得到');
    assert.equal(ringLabels.length, ringEnum.length,
      '形态表条目数（' + ringLabels.length + '）必须等于 ROPE_FORM_VALUES 项数（' + ringEnum.length + '）');
    // 默认形态也**从真源推**（`DEFAULTS.ropeForm`）：「小女仆」除名、默认改 `deepseek`
    //   之后，"默认 = 枚举第一只"这条假设不再成立（第一只现在是「Deepseek_Pro」）⇒ 写死会假红。
    //   注意锚点：注释里也会出现 `ropeForm: "maid"` 这种字样 ⇒ 只认 `DEFAULTS` 那一行（缩进两格 + 行尾逗号）。
    const ringDefaultForm = ((ringSchemaSrc.match(/^ {2}ropeForm: "([a-z]+)",$/m) || [])[1] || '');
    const defaultLabel = ringLabels[ringEnum.indexOf(ringDefaultForm)] || '';
    assert.ok(!!defaultLabel,
      '（判据前置）能从真源推出发默认形态的显示名（DEFAULTS.ropeForm=' + ringDefaultForm + '）');
    const firstLabel = ringLabels[0], secondLabel = ringLabels[1], thirdLabel = ringLabels[2];
    const wantLabels = ringLabels.concat(['自定义']);
    assert.equal(mascotItems.length, wantLabels.length,
      '转盘的项数必须 = 内置形态数 + 「自定义」（' + wantLabels.length + ' 项：'
        + wantLabels.join(' / ') + '）');
    assert.deepEqual(mascotItems.map((c) => c.props['aria-label']), wantLabels,
      '项顺序必须是 内置形态（按枚举顺序）+ 自定义（自定义排最后）');
    // ① 中心 = 默认形态（真源里的 `DEFAULTS.ropeForm`）；且选中语义由 aria-pressed 承载（不只靠颜色/位置）
    assert.ok(!!centerOf(mascotItems) && centerOf(mascotItems).props['aria-label'] === defaultLabel,
      '默认中心项必须是「' + defaultLabel + '」（不变量：中心 = 当前生效的形态）');
    assert.ok(itemByLabel(mascotItems, defaultLabel).props['aria-pressed'] === 'true',
      defaultLabel + ' 应是 aria-pressed=true');
    assert.ok(itemByLabel(mascotItems, '自定义').props['aria-pressed'] === 'false',
      '没导入自定义立绘时它不是按下的那一项');
    // ② 点侧项 ⇒ 转到中心并生效（+ 负对照：旧的中心项必须**不再**是中心）
    itemByLabel(mascotItems, secondLabel).props.onClick(); tree = renderPicker();
    mascotItems = findMascotItems(tree);
    assert.ok(!!centerOf(mascotItems) && centerOf(mascotItems).props['aria-label'] === secondLabel,
      '点侧项后中心应变成' + secondLabel);
    assert.ok(centerOf(mascotItems) !== itemByLabel(mascotItems, defaultLabel),
      'negative control: 中心判据读的是位置（旧中心项不该仍是中心）');
    itemByLabel(mascotItems, thirdLabel).props.onClick(); tree = renderPicker();
    mascotItems = findMascotItems(tree);
    assert.ok(!!centerOf(mascotItems) && centerOf(mascotItems).props['aria-label'] === thirdLabel,
      '中心应变成' + thirdLabel);
    itemByLabel(mascotItems, firstLabel).props.onClick(); tree = renderPicker();
    mascotItems = findMascotItems(tree);
    assert.ok(!!centerOf(mascotItems) && centerOf(mascotItems).props['aria-label'] === firstLabel,
      '中心应转回' + firstLabel);
    // ③ ‹ › **两个箭头已按用户口径删掉**⇒ 判据反过来钉：**不许**再有它们。
    //    为什么不是"删掉判据就算了"：这个控件的箭头删过又加回来过一次（第二版为"按钮可点击"
    //    把它们从禁用改成可用），所以"它们不在了"是一条真实会回退的性质，值得钉住；
    //    而它们一旦回来就会挤窄舞台、并抢走最外侧那两张卡的点击（这正是历次缺陷的形态）。
    {
      let navCount = 0;
      (function walkNav(node) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walkNav); return; }
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls.includes('we-picker__mascot-nav')) navCount++;
        if (Array.isArray(node.children)) node.children.forEach(walkNav);
      })(tree);
      assert.equal(navCount, 0, '★ 转盘**不许**再有 ‹ / › 箭头（用户口径：把左右两个箭头去掉）');
    }
    // ④ 键盘：舞台上的 ← / → 是**键盘用户唯一的换形态入口**（箭头删了就剩它），且必须 preventDefault。
    //    顺带钉住 `cycle` 的循环面：**只在内置之间循环、永远不会停在「自定义」上**
    //    （自定义是"选文件"这个动作，落在它上面就会弹文件选择框）。
    {
      const stage = findMascotStage(tree);
      assert.ok(stage && typeof stage.props.onKeyDown === 'function', '转盘舞台必须挂 onKeyDown（方向键）');
      let prevented = 0;
      stage.props.onKeyDown({ key: 'ArrowRight', preventDefault: () => { prevented++; } });
      tree = renderPicker();
      mascotItems = findMascotItems(tree);
      assert.ok(!!centerOf(mascotItems) && centerOf(mascotItems).props['aria-label'] === secondLabel,
        'ArrowRight 应把中心推到下一个形态');
      assert.equal(prevented, 1, 'ArrowRight 必须 preventDefault（否则页面跟着横向滚动）');
      // 反向：ArrowLeft 退回去（同样每轮重取节点）
      const stage2 = findMascotStage(tree);
      let prevented2 = 0;
      stage2.props.onKeyDown({ key: 'ArrowLeft', preventDefault: () => { prevented2++; } });
      tree = renderPicker();
      mascotItems = findMascotItems(tree);
      assert.ok(!!centerOf(mascotItems) && centerOf(mascotItems).props['aria-label'] === firstLabel,
        'ArrowLeft 应把中心退回上一个形态');
      assert.equal(prevented2, 1, 'ArrowLeft 也必须 preventDefault');
      // 循环面：从第一只往左一格 ⇒ 应落到**最后一只内置**（而不是「自定义」）
      const back = itemByLabel(mascotItems, firstLabel);
      back.props.onClick(); tree = renderPicker();
      findMascotItems(tree);
      const lastBuiltin = ringLabels[ringLabels.length - 1];
      const s3 = findMascotStage(tree);
      s3.props.onKeyDown({ key: 'ArrowLeft', preventDefault: () => {} });
      tree = renderPicker();
      mascotItems = findMascotItems(tree);
      assert.equal(centerOf(mascotItems)?.props['aria-label'], lastBuiltin,
        '★ ← 从第一只退回必须落到**最后一只内置**「' + lastBuiltin + '」—— 不许停在「自定义」上'
          + '（那会让键盘用户一按键就弹文件选择框）');
      // 复位到第一只，免得后面那批断言依赖我这里的按键次序
      itemByLabel(mascotItems, firstLabel).props.onClick(); tree = renderPicker();
      mascotItems = findMascotItems(tree);
    }
    // ── ⑤ **3D 环的几何判据**（四次返工：控件从"平面轨道"换成**真 3D 圆环**）────
    //    要守的性质（**都与"有几只形态"无关** ⇒ 判据里不出现硬编码项数）：
    //      ① **角度等分**：第 i 张卡的角度 = i·360/n —— 不等分就不是闭合的环；
    //      ② **可点盒宽 = 立绘显示宽**：留透明内边距的话，那圈透明边会盖在邻卡上抢走它的点击
    //         （前几版"看着能点、点了却是别人"正是这个成因）；
    //      ③ **邻卡的可点盒在屏幕投影上不得与前排重叠** —— 这一条是**独立复算**出来的
    //         （四角投影 + 透视），不复述产品里的任何字面量；
    //      ④ **中心唯一且 = 当前生效的形态**：恰好一张卡的总角度 ≡ 0（mod 360）。
    //    判据只读渲染树里的行内值（角度 / 盒宽 / 半径 / 环旋转），不去猜 CSS。
    const tabsForRing = panelText();
    const numConst = (re, what) => {
      const v = Number((tabsForRing.match(re) || [])[1]);
      assert.ok(Number.isFinite(v), '（几何判据前置）源码里取不到 ' + what);
      return v;
    };
    const RING_BOX_PX = numConst(/const MASCOT_BOX_PX = (\d+);/, 'MASCOT_BOX_PX');
    const RING_FACTOR = numConst(/const MASCOT_RING_FACTOR = ([\d.]+);/, 'MASCOT_RING_FACTOR');
    const RING_PERSP = numConst(/const MASCOT_PERSP_PX = (\d+);/, 'MASCOT_PERSP_PX');
    const RING_PAD = numConst(/const MASCOT_CARD_PAD_PX = (\d+);/, 'MASCOT_CARD_PAD_PX');
    const RING_DESIGN_W = numConst(/const MASCOT_DESIGN_PANE_PX = (\d+);/, 'MASCOT_DESIGN_PANE_PX');
    const RING_SCALE_MAX = numConst(/const MASCOT_SCALE_MAX = ([\d.]+);/, 'MASCOT_SCALE_MAX');
    /**
     * 按面板宽度算 scale —— **独立复算**（与渲染器同一条算式，但不引用它的任何变量）。
     * 渲染器是纯函数、拿不到宽度 ⇒ 宽度由两端组件量好经 ctx 的 `paneWidth` 传进来；
     * 量不到（0 / undefined）时退回 1（设计档）。
     */
    const scaleOf = (paneW) => (Number(paneW) > 0
      ? Math.round(Math.min(RING_SCALE_MAX, Math.max(1, Number(paneW) / RING_DESIGN_W)) * 100) / 100
      : 1);
    const itemGeom = (root) => {
      const out = [];
      (function walk(node) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls.split(/\s+/).includes('we-picker__mascot-item')) {
          const st = node.props?.style || {};
          const tf = String(st.transform || '');
          out.push({
            label: node.props['aria-label'],
            w: parseFloat(String(st.width || '')),
            h: parseFloat(String(st.height || '')),
            ml: parseFloat(String(st.marginLeft || '')),
            mt: parseFloat(String(st.marginTop || '')),
            rot: Number((/rotateY\((-?[\d.]+)deg\)/.exec(tf) || [])[1]),
            z: Number((/translateZ\((-?[\d.]+)px\)/.exec(tf) || [])[1]),
            disabled: node.props.disabled === true,
          });
        }
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      return out;
    };
    const ringTransformOf = (root) => {
      let hit = null;
      (function walk(node) {
        if (hit || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls.includes('we-picker__mascot-ring')) { hit = String(node.props?.style?.transform || ''); return; }
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      return hit;
    };
    // 投影 **四角**（不是"宽度 × cos φ"那种近似）：算出一张卡在屏幕上的左右边界。
    // 卡片局部 x 轴在 rotateY(φ) 后指向 (cos φ, 0, −sin φ)；相机在 (0,0,P) 看向原点。
    const projectedBox = (phiDeg, R, W, H, P) => {
      const phi = (phiDeg * Math.PI) / 180;
      const cx = R * Math.sin(phi), cz = R * Math.cos(phi);
      const ux = Math.cos(phi), uz = -Math.sin(phi);
      const xs = [];
      for (const [sx] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        // sy 只影响纵坐标（环是绕水平轴转的，纵坐标不参与"会不会横向重叠"），
        // 所以这里只需把两个 x 方向算出来；四个角仍逐个走一遍，让"四角投影"名副其实。
        const x = cx + sx * (W / 2) * ux;
        const z = cz + sx * (W / 2) * uz;
        const k = P / (P - z);
        xs.push(x * k);
      }
      return { lo: Math.min(...xs), hi: Math.max(...xs) };
    };
    /** 相邻卡的可点盒与**前排**可点盒的最大重叠量（≤ 0 = 不重叠 = 不会抢点击）。 */
    const neighborOverlap = (R, W, H, P, count) => {
      const step = 360 / count;
      const front = projectedBox(0, R, W, H, P);
      let worst = -Infinity;
      for (const d of [1, -1]) {
        const b = projectedBox(d * step, R, W, H, P);
        worst = Math.max(worst, Math.min(b.hi, front.hi) - Math.max(b.lo, front.lo));
      }
      return worst;
    };
    {
      const geoms = itemGeom(tree);
      const count = geoms.length;
      assert.ok(count >= 3, '几何：应取到全部卡（实测 ' + count + ' 张）');
      assert.ok(geoms.every((g) => Number.isFinite(g.w) && Number.isFinite(g.rot) && Number.isFinite(g.z)),
        '几何：每张卡的盒宽 / 角度 / 半径都必须写在**行内**（判据据此对账）');
      // ① 角度等分
      const stepDeg = 360 / count;
      geoms.forEach((g, i) => {
        assert.ok(Math.abs(g.rot - i * stepDeg) < 0.01,
          '★ 角度等分：第 ' + i + ' 张应是 ' + (i * stepDeg).toFixed(3) + '°，实测 ' + g.rot);
      });
      // ② 可点盒宽统一 = MASCOT_BOX_PX；卡高**统一**且容得下最高的立绘；负 margin 把卡心落在环心
      assert.ok(geoms.every((g) => g.w === RING_BOX_PX),
        '★ 可点盒宽必须统一 = MASCOT_BOX_PX（' + RING_BOX_PX + '）；实测 ' + geoms.map((g) => g.w).join('/'));
      // ⚠️ 卡高不再写死：它由「最高的那只立绘 + 排版余量」推出。**写死过 120，
      //    而最高的立绘是 96 ⇒ 96+12+4+13 = 125 > 120，名字行被挤出卡外** —— 这是用户实测
      //    「上下有截断」的第二个来源。所以这里必须判"容得下"，而不只是"等于某个数"。
      const cardH = geoms[0].h;
      assert.ok(geoms.every((g) => g.h === cardH) && Number.isFinite(cardH) && cardH > 0,
        '★ 卡高必须统一且为正（实测 ' + geoms.map((g) => g.h).join('/') + '）');
      assert.ok(cardH >= RING_PAD,
        '★ 卡高（' + cardH + '）必须 ≥ 排版余量（' + RING_PAD + '）');
      assert.ok(geoms.every((g) => g.ml === -RING_BOX_PX / 2 && g.mt === -cardH / 2),
        '★ 负 margin 必须是 −盒宽/2 与 −卡高/2（否则卡不落在"环心为原点"的圆周上）');
      // ③ 半径 = 公式**独立复算**值（不复述源码字面量）
      const wantR = Math.round((RING_BOX_PX / 2) / Math.tan(Math.PI / count) * RING_FACTOR);
      assert.ok(geoms.every((g) => g.z === wantR),
        '★ 半径必须是 (卡宽/2)/tan(π/n)×系数 = ' + wantR + '，实测 ' + geoms[0].z);
      // ③′ **不抢点击**（这一条才是选半径系数的真正依据）：邻卡投影盒不得与前排重叠。
      const overlap = neighborOverlap(wantR, RING_BOX_PX, cardH, RING_PERSP, count);
      assert.ok(overlap <= 0,
        '★★ 邻卡的可点盒不得与前排重叠（实测重叠 ' + overlap.toFixed(2) + 'px）—— 重叠了就是'
          + '"看着能点、点了却是前排"，也就是前几版那个死带的同类缺陷');
      // 负对照：**必须能判出重叠**，否则主判据就是恒真的空转。
      //   ⚠️ 这里**不能**拿"系数 1.0"当负样本：按构造 (盒宽/2)/tan(π/n) 正是**相切**半径
      //   （邻卡的投影边刚好碰到前排），残差完全由四舍五入决定。并入 #180 时形态从
      //   11 涨到 12（环上 13 项，含「自定义」），同一组数字从 +0.20px 翻成 −0.09px ——
      //   于是"1.0 必须被判出重叠"这条自己先假了。负样本改取**明确过小**的 0.9，
      //   1.0 降级为单调性对照。
      {
        const R1 = Math.round((RING_BOX_PX / 2) / Math.tan(Math.PI / count) * 1.0);
        const ov1 = neighborOverlap(R1, RING_BOX_PX, cardH, RING_PERSP, count);
        const R9 = Math.round((RING_BOX_PX / 2) / Math.tan(Math.PI / count) * 0.9);
        const ov9 = neighborOverlap(R9, RING_BOX_PX, cardH, RING_PERSP, count);
        assert.ok(ov9 > 0,
          'negative control: 半径系数明显过小（0.9 ⇒ ' + R9 + 'px）必须被同一条判据判出邻卡与前排重叠，实测 '
            + ov9.toFixed(2) + 'px');
        // 再合成一档，确认判据不是只在那一组数字上成立
        assert.ok(ov9 > ov1,
          'negative control: 半径更小 ⇒ 重叠更多（判据是单调的，不是恒真/恒假）—— '
            + ov9.toFixed(2) + 'px（0.9）vs ' + ov1.toFixed(2) + 'px（1.0 = 相切）');
      }
      // 立绘不得宽于可点盒（宽了会被盒裁掉；"立绘 64 / 盒 80"那类错配正是死带的来源）
      // ── 等比缩放（用户口径：「左右也可以拉宽一点，顶格就行」）──────────────
      // ① 算式本身：**独立复算**（不引用渲染器里的变量），把四种档位的语义钉住。
      assert.equal(scaleOf(0), 1, '量不到宽度（0）⇒ scale 退回 1 —— 安全兜底：宁可小，也不能画坏');
      assert.equal(scaleOf(undefined), 1, '量不到宽度（undefined）⇒ 同样退回 1');
      assert.equal(scaleOf(RING_DESIGN_W), 1, '设计宽度（' + RING_DESIGN_W + '）⇒ scale 恰好 1');
      assert.equal(scaleOf(900), RING_SCALE_MAX,
        '宽面板必须被**高度预算**封顶在 ' + RING_SCALE_MAX + '（等比放大同时变高，不封顶会得到一个巨大控件）');
      assert.ok(scaleOf(500) > 1 && scaleOf(500) < RING_SCALE_MAX, '中间档：线性、未被封顶');
      {
        let prev = 0;
        for (const w of [200, RING_DESIGN_W, 400, 600, 900, 2000]) {
          const sc = scaleOf(w);
          assert.ok(sc >= prev, 'scale 必须随宽度单调不减（实测 ' + w + ' ⇒ ' + sc + '）');
          assert.ok(sc >= 1 && sc <= RING_SCALE_MAX, 'scale 必须落在 [1, ' + RING_SCALE_MAX + ']（实测 ' + sc + '）');
          prev = sc;
        }
      }
      // ② **每个尺寸都必须走 scale**：漏一处就是"卡变大了、立绘还是 64px"这类半拉子。
      //    这条比"色值对不对"重要 —— 它是"缩放被接上了一半"的唯一防线。
      {
        const sites = [
          ['卡宽', 'width: BOX_S + "px"'],
          ['卡高', 'height: CARD_H_PX + "px"'],
          ['卡心归零（负 margin）', 'marginLeft: (-BOX_S / 2)'],
          ['半径', 'translateZ(" + RADIUS_PX + "px)"'],
          ['透视', 'perspective: PERSP_S + "px"'],
          ['立绘盒宽', 'at(it.form.w)'],
          ['自定义立绘盒', 'at(previewW)'],
          ['窗口宽（贴住环）', 'maxWidth: RING_EXTENT_PX * 2'],
        ];
        const missingSites = sites.filter(([, needle]) => !tabsForRing.includes(needle));
        assert.equal(missingSites.length, 0,
          '这些位置必须吃**缩放后**的尺寸，漏了就是"缩放只接了一半"：'
            + missingSites.map(([what]) => what).join(' / '));
        // 负对照：把设计常量直接写回卡宽那一处 ⇒ 同一条判据必须判出（宽面板里卡不会变大）
        assert.ok(!/width: MASCOT_BOX_PX \+ "px"/.test(tabsForRing),
          'negative control: 卡宽不许再直接吃设计常量 MASCOT_BOX_PX');
        assert.ok(!/perspective: MASCOT_PERSP_PX/.test(tabsForRing),
          'negative control: 透视也不许直接吃设计常量（必须与半径同乘，否则放大率会漂）');
      }
      // ── 接线判据（实测「左右拉宽没生效」的**唯一**防线）────────────────────
      //    ⚠️ 为什么必须有这一条：上面那些几何判据都在测**渲染器**（隔离测试）。
      //    而真实链路上，宽度是在**面板组件**里量、经 ctx 的 `paneWidth` 进去的 ——
      //    吉祥物现在是「扩展」页最上方的注册模块，extensionCtx 必须把 handler 与 paneW 都转交给它。
      //    隔离测试证明不了"线接上了"，所以这里直接读源码核对这条线。
      {
        // 取文口径：客户端正文族 —— WallpaperPicker 组件体自 2026-11-28 起住
        // src/client/picker-component.js（量宽 effect 与 ctx 接线都在组件里）。
        const cliSrc = clientText();
        // ① 量宽度的 effect 必须在，且量的是模块卡布局外宽（不是被模块内边距压窄后的环那一行）
        assert.ok(/querySelector\("\.we-picker__mascot-carousel"\)/.test(cliSrc),
          '★ 必须有一个量环那一行宽度的 effect（量不到就永远是设计档尺寸）');
        assert.ok(/ResizeObserver\(measure\)/.test(cliSrc) && /addEventListener\("resize", measure\)/.test(cliSrc),
          '★ 量宽度必须同时挂 ResizeObserver 与 window resize（面板被拉宽/窗口缩放都要重量）');
        assert.ok(/el\.closest\("\.we-ext__module"\)/.test(cliSrc) && /moduleEl\.offsetWidth/.test(cliSrc),
          '★★ paneW 必须量扩展模块卡的布局外宽（offsetWidth）而不是被内边距压窄的 carousel.clientWidth；'
            + '后者比旧顶层分组少 30px，会让 scale=paneW/328 变小，且 getBoundingClientRect 还会被宿主 scale 动画影响');
        // ② `paneW` 与吉祥物动作必须进 **extensionCtx**（扩展页的模块都从这一份取外界）
        const call = cliSrc.match(/const extensionCtx = \(\) => \(\{([\s\S]*?)\n {2}\}\);/);
        assert.ok(call, '（前置）找不到 extensionCtx 的构造点');
        assert.ok(/paneWidth:\s*paneW/.test(call[1])
          && /onMascotFormConfirm/.test(call[1]) && /onRopeVisibilityChange/.test(call[1]),
          '★★ `extensionCtx` 必须转交 `paneWidth: paneW` 与吉祥物动作 —— 这是"量到的宽度真的流到环里"的接线；'
            + '漏了它，缩放永远是 1 且**任何隔离判据都不会红**（实测踩过）');
        const systemCall = cliSrc.match(/if \(activeTab === "system"\) return renderAdvancedTab\(\{([\s\S]*?)\n {4}\}\);/);
        assert.ok(systemCall, '（前置）找不到系统页的 renderAdvancedTab 调用点');
        assert.ok(!/renderMascotTab|paneWidth/.test(systemCall[1]),
          '★ 聊天吉祥物已迁出系统页：系统页不得再调用 renderMascotTab 或接收 paneWidth');
        assert.ok(/onStartEditCacheDir/.test(systemCall[1])
          && /onStartEditUploadDir/.test(systemCall[1]) && /onUploadDirDraft/.test(systemCall[1])
          && /onStartEditWeAssetsDir/.test(systemCall[1]) && /onWeAssetsDirDraft/.test(systemCall[1]),
          '★★ 系统页的存储与资源路径区必须拿到缓存 / 上传存储 / 官方资源三组处理器');
        const wallpaperCall = cliSrc.match(/return renderWallpaperTab\(\{([\s\S]*?)\n {4}\}\);/);
        assert.ok(wallpaperCall, '（前置）找不到 renderWallpaperTab 的调用点');
        assert.ok(!/onStartEditUploadDir|onStartEditWeAssetsDir|onUploadDirDraft|onWeAssetsDirDraft/.test(wallpaperCall[1]),
          '★ 上传目录 / 官方资源路径的编辑处理器已迁出壁纸库，不得留在 renderWallpaperTab 的 ctx');
        // ③ 反向：不许把它加在**不渲染吉祥物**的页签的 ctx 里（那是死接线，且会让人以为接好了）
        const appearanceCall = cliSrc.match(/if \(activeTab === "appearance"\) return renderAppearanceTab\(\{([\s\S]*?)\n {4}\}\)/);
        assert.ok(appearanceCall, '（前置）找不到 renderAppearanceTab 的调用点');
        assert.ok(!/paneWidth/.test(appearanceCall[1]),
          '★ `paneWidth` 不许留在**外观**页签的 ctx 里（外观页签不渲染吉祥物 ⇒ 那是死接线，'
            + '第一版就是这么错的：看着接好了，其实渲染器收到的是 undefined）');
      }
      // ── 指针捕获的**时机**（实测「自定义那个目前没法点击」的根因）──────────
      //    `setPointerCapture` 会把 pointerup 重定向到捕获元素，于是浏览器把 `click` 派发给
      //    「pointerdown 与 pointerup 的最近公共祖先」= **舞台** ⇒ 卡片自己的 onClick 收不到。
      //    所以：捕获**必须**发生在"越过拖动阈值"之后，**绝不许**在 pointerdown 里。
      {
        const startBody = (tabsForRing.match(/const dragStart = \(e\) => \{([\s\S]*?)\n {4}\};/) || [])[1] || '';
        const moveBody = (tabsForRing.match(/const dragMove = \(e\) => \{([\s\S]*?)\n {4}\};/) || [])[1] || '';
        assert.ok(startBody && moveBody, '（前置）dragStart / dragMove 都要能解析出函数体');
        assert.ok(!/setPointerCapture/.test(startBody),
          '★★ `dragStart`（pointerdown）里**绝不许** setPointerCapture —— 那会让浏览器把 click 派发给舞台，'
            + '卡片全都点不动（圆点在外面所以还点得动，极易误判成"只有某一项坏了"）');
        // 顺序判据（而不是"距离阈值多少字符以内"那种脆判据）：捕获必须**晚于**越阈判定。
        assert.ok(moveBody.indexOf("setPointerCapture") > moveBody.indexOf("MASCOT_DRAG_SLOP_PX"),
          '★★ `setPointerCapture` 必须在 `dragMove` 里、**越过拖动阈值之后**才调用'
            + '（捕获只是为了拖出舞台边界后仍收得到 pointermove / pointerup）');
        assert.ok(moveBody.indexOf("setPointerCapture") > moveBody.indexOf("dragging = true"),
          '★ 捕获与"进入拖动模式"必须同处一个分支（dragging 置位在前、捕获紧随其后）');
        assert.ok(/if \(!d\.dragging\) return;/.test(tabsForRing),
          '★ `dragEnd` 必须对"没越过阈值的点击"提前返回 —— 让浏览器照常把 click 交给卡片');
      }
      const formBoxes = [...readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
        .matchAll(/img: ROPE_IMG\w*,\s+w: (\d+), h: (\d+) \}/g)].map((m) => ({ w: Number(m[1]), h: Number(m[2]) }));
      assert.ok(formBoxes.length >= 3, '（前置）形态表里的显示盒要数得到（实测 ' + formBoxes.length + ' 个）');
      assert.ok(formBoxes.every((b) => b.w <= RING_BOX_PX),
        '★ 每个形态的显示盒宽都不得大于可点盒宽（' + RING_BOX_PX + '）；实测最宽 '
          + Math.max(...formBoxes.map((b) => b.w)));
      // ★★ **卡高必须容得下最高的立绘 + 排版余量** —— 这条是"上下有截断"那半个缺陷的判据。
      //    它之所以必须独立成条：上面那些判据全都只看横向（角度 / 盒宽 / 半径 / 重叠），
      //    整个横向几何**全对**的时候，纵向照样可以把名字挤出卡外（实测就是这么漏掉的）。
      const tallest = Math.max(...formBoxes.map((b) => b.h));
      assert.ok(cardH >= tallest + RING_PAD,
        '★★ 卡高（' + cardH + '）必须 ≥ 最高立绘（' + tallest + '）+ 排版余量（' + RING_PAD + '）= '
          + (tallest + RING_PAD) + '；否则名字行会被挤出卡片（实测漏过一次）');
      // ★★ **窗口高必须容得下 3D 透视放大后的卡片** —— 这是"上下有截断"的另半个缺陷。
      //    3D 透视会把卡片**整体**放大（前排约 1.2×），按卡高原样写窗口高就会切掉头顶与名字。
      const windowNode = (function find(root) {
        let hit = null;
        (function walk(node) {
          if (hit || !node || typeof node !== 'object') return;
          if (Array.isArray(node)) { node.forEach(walk); return; }
          const cls = typeof node.props?.className === 'string' ? node.props.className : '';
          if (cls.includes('we-picker__mascot-window')) { hit = node; return; }
          if (Array.isArray(node.children)) node.children.forEach(walk);
        })(root);
        return hit;
      })(tree);
      assert.ok(windowNode, '（前置）窗口层必须在场');
      const windowH = parseFloat(String(windowNode.props?.style?.height || ''));
      assert.ok(Number.isFinite(windowH) && windowH > 0,
        '★ 窗口高必须写在**行内**（它由渲染器算出来，判据据此对账）');
      const frontZoom = RING_PERSP / (RING_PERSP - wantR);
      const projectedH = cardH * frontZoom;
      assert.ok(windowH >= projectedH,
        '★★ 窗口高（' + windowH + '）必须 ≥ 卡片投影高（' + projectedH.toFixed(1) + 'px = 卡高 '
          + cardH + ' × 前排放大率 ' + frontZoom.toFixed(3) + '）；否则立绘头顶与名字底部会被切掉');
      // 负对照：**用真实的历史数字**（窗口写死 132、卡高写死 120）必须被**同一组不等式**判出。
      {
        const oldCardH = 120, oldWindowH = 132;
        assert.ok(oldCardH < tallest + RING_PAD,
          'negative control: 旧卡高 120 必须被"容得下最高立绘"那条判出（最高立绘 ' + tallest
            + ' + 余量 ' + RING_PAD + ' = ' + (tallest + RING_PAD) + '）');
        assert.ok(oldWindowH < oldCardH * frontZoom,
          'negative control: 旧窗口高 132 必须被"容得下投影"那条判出（120 × ' + frontZoom.toFixed(3)
            + ' = ' + (oldCardH * frontZoom).toFixed(1) + '）');
      }
      // ④ 中心唯一，且 = 当前生效的形态
      const ringRot = Number((/rotateY\((-?[\d.]+)deg\)/.exec(String(ringTransformOf(tree))) || [])[1]);
      assert.ok(Number.isFinite(ringRot), '★ 环必须带**行内** rotateY（拖动期要被直接改写）');
      const facing = geoms.map((g, i) => ({ i, a: (((g.rot + ringRot) % 360) + 360) % 360 }));
      const front = facing.filter((f) => Math.abs(f.a) < 0.01 || Math.abs(f.a - 360) < 0.01);
      assert.equal(front.length, 1,
        '★★ 恰好一张卡朝向观众（中心唯一）；实测 ' + front.length + ' 张 —— 朝向 ' + facing.map((f) => f.a.toFixed(1)).join('/'));
      assert.equal(geoms[front[0].i].label, firstLabel,
        '★★ 朝向观众的那张必须就是当前生效的形态（不变量：中心 = 选中的那只）');
      // 每只形态在环上只出现一次（重复了就等于同一只被排了两遍，转一圈会撞见两次）
      const seen = {};
      for (const g of geoms) seen[g.label] = (seen[g.label] || 0) + 1;
      assert.ok(Object.keys(seen).every((k) => seen[k] === 1),
        '每只形态在环上只许出现一次（重复的：'
          + Object.keys(seen).filter((k) => seen[k] > 1).join(' / ') + '）');
    }
    // ── ⑤′ 圆点：10 只内置时"按 › 十几次"太笨 ⇒ 圆点给直接跳任意一只的路 ──────────────
    {
      const dots = [];
      (function walk(node) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls.split(/\s+/).includes('we-picker__mascot-dot')) dots.push(node);
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(tree);
      assert.equal(dots.length, mascotItems.length,
        '圆点数必须 = 卡数（少一个就等于那只没法直接跳过去）');
      assert.equal(dots.filter((d) => d.props['aria-current'] === 'true').length, 1,
        '★ 恰好一个圆点标着 aria-current（"现在第几只"这件事只能有一个答案）');
      assert.equal(dots.filter((d) => d.props['aria-current'] === 'true')[0].props['aria-label'],
        '切换到「' + firstLabel + '」', '当前圆点必须标在生效的那一只上');
      assert.ok(dots.every((d) => typeof d.props.onClick === 'function' && d.props['aria-label']),
        '每个圆点都要有 onClick 与 aria-label（7px 的点本体不表意）');
      // 点某个圆点 ⇒ 那一只转到中心（走近路：这里从第 0 只跳到很靠后的一只，验证它真走通了）
      const far = dots[mascotItems.length - 2];
      far.props.onClick(); tree = renderPicker();
      mascotItems = findMascotItems(tree);
      const wantFar = wantLabels[mascotItems.length - 2];
      assert.ok(!!centerOf(mascotItems) && centerOf(mascotItems).props['aria-label'] === wantFar,
        '点圆点应把那一只转到中心（期望 ' + wantFar + '）');
      // 复位到第一只
      itemByLabel(mascotItems, firstLabel).props.onClick(); tree = renderPicker();
      findMascotItems(tree);
    }
    // ── ⑥ **按钮必须可点**（用户口径：「你按钮要可点击」）─────────────────────────
    //    更早那版在"自定义立绘生效时"把内置项与两个 ‹ › 全禁用了 ⇒ 只剩「自定义」与「清除」
    //    可点，用户的反馈就是"按钮都没办法点"。判据：**内置项与两个导航键在任何一档都不得
    //    带 disabled**（唯一允许禁用的是"正在导入"那一瞬时的自定义项）。
    {
      const boxes = itemGeom(tree);
      // ⚠️ 导航键已在按用户口径删除 ⇒ 这一组只判**卡本身**：内置项永不禁用。
      //    （"不许有 nav" 那一条在 ③ 里判过了，这里不重复。）
      assert.ok(boxes.filter((b) => b.label !== '自定义').every((b) => !b.disabled),
        '★ 所有内置项**永不禁用**（自定义立绘生效时点它走带确认的切换，而不是"点了没反应"）');
      assert.ok(!/disabled:\s*Boolean\(customArt\)/.test(tabsForRing),
        '★ 源码里不许再有 disabled: Boolean(customArt)（这正是"按钮都没办法点"的成因）');
      // ⚠️ 这条判据第一版我写成了 `assert.ok(!re.test('') || …)` —— 前半句恒真，
      //    于是整条**永远通过**（恒真的判据比没有判据更糟：它看起来有覆盖）。所以这里
      //    只留**单条**、可证伪的断言，并把反例写清楚。
      // 刀3：样式族已拆成 8 个域模块 + 组装点 ⇒ 取整族源码文本（构建序拼接）；判据不变。
      const stylesForRing = styleText();
      // nav 的样式规则也必须一起删干净（组件删了、样式留着就是死代码，而且下一个人看到
      // 规则还在会以为"这个控件本来有箭头"）。
      assert.ok(!/\.we-picker__mascot-nav\s*[\{:]/.test(stylesForRing),
        '★ nav 的样式规则也要删干净（组件已删；留着是死代码，还会误导后来人）');
      assert.ok(/\.we-picker__mascot-carousel\s*\{[^}]*display:\s*flex/.test(stylesForRing),
        '舞台必须在一条 flex 行里（居中由它负责）');
    }
    // ── ⑧ 拖动 / 抛掷 / 播报（3D 环上的实现；物理口径沿自前几版）──────────────────
    //    这些是**纯逻辑**，挂载台驱动不了 pointer 事件 ⇒ 判据落在源码口径 + 渲染树里的 a11y 节点。
    {
      const need = {
        '拖动期关掉过渡（否则"跟手"变"拖橡皮筋"）': /is-dragging/,
        '"点"与"拖"的分界': /MASCOT_DRAG_SLOP_PX = 6/,
        '抛掷投影时长 0.32s（参考实现同值）': /MASCOT_FLING_S = 0\.32/,
        '取样陈旧阈值（手指已停 ⇒ 速度 0）': /MASCOT_FLING_STALE_MS = 70/,
        '速度取样只留最近 100ms': /samples\[0\]\.t > 100/,
        '拖过一个相邻卡的屏幕间距 = 换一档': /const DEG_PER_PX = STEP_DEG \/ ADJACENT_PX;/,
        '吸附 = round(−rotation / 步进)': /Math\.round\(-projectedRot \/ STEP_DEG\)/,
        '拖动期直接改写**环**的 transform': /mascotDrag\.ring\.style\.transform/,
        'Home / End 键位': /e\.key === "Home"/,
        '走近路（最短有符号步数）': /const shortest = \(from, to\) =>/,
        // 「自定义立绘」是动作、**不是落点**：拖动碰上它要顺着同方向再走一格，
        // 否则一拖动就弹文件选择框（纯粹惊吓），或落在它上面变成"转了但没生效"。
        '拖动跳过动作项（不落在自定义上）': /if \(dir !== 0 && items\[norm\(target\)\]\.kind !== "builtin"\) target \+= dir;/,
      };
      const missing = Object.keys(need).filter((k) => !need[k].test(tabsForRing));
      assert.equal(missing.length, 0, '环交互缺项：' + missing.join(' / '));
      assert.ok(!/MASCOT_RUBBER|MASCOT_STEP_PX/.test(tabsForRing),
        '环形布局没有端点 ⇒ 源码里不许再有端点阻尼/线性步长那套（"有界滚动"才需要）');
      // 拖动期关过渡这条必须落在 **CSS** 上（写在 JS 里没用）。
      const stylesForDrag = styleText();
      assert.ok(/\.we-picker__mascot-ring\.is-dragging\s*\{\s*transition:\s*none/.test(stylesForDrag),
        '★ 拖动期必须由 CSS 关掉**环**的过渡（.is-dragging 那一条）');
      // 3D 机制必须齐全（缺一个就不是 3D 环了：preserve-3d 缺 ⇒ 压平；backface 缺 ⇒ 后半圈透出来）
      assert.ok(/\.we-picker__mascot-ring\s*\{[^}]*transform-style:\s*preserve-3d/.test(stylesForDrag),
        '★ 环必须 transform-style: preserve-3d（否则整圈被压平成 2D）');
      assert.ok(/\.we-picker__mascot-item\s*\{[^}]*backface-visibility:\s*hidden/.test(stylesForDrag),
        '★ 卡必须 backface-visibility: hidden（否则环的后半圈会透到中间来）');
      assert.ok(/\.we-picker__mascot-stage\s*\{[^}]*perspective:\s*\d+px/.test(stylesForDrag),
        '★ 3D 上下文根必须有 perspective');
      // ⚠️ 裁剪必须是**祖先**做的：overflow / mask 是"分组属性"，加在 perspective 那一层上
      //    会把 3D 上下文**压平**。这条是这次改动的关键结构约束，必须钉住。
      const stageBlock = (/\.we-picker__mascot-stage\s*\{([^}]*)\}/.exec(stylesForDrag) || [])[1] || '';
      assert.ok(!/overflow\s*:/.test(stageBlock),
        '★★ perspective 那一层不许写 overflow（分组属性会把 3D 压平）—— 裁剪交给祖先 .mascot-window');
      assert.ok(!/mask/.test(stageBlock),
        '★★ perspective 那一层不许写 mask（同上）');
      assert.ok(/\.we-picker__mascot-window\s*\{[^}]*overflow:\s*hidden/.test(stylesForDrag),
        '★ 裁剪必须落在祖先 .we-picker__mascot-window 上');
      // 屏读播报：必须是**留在无障碍树里**的 sr-only（display:none 会把播报一起摘掉）。
      assert.ok(JSON.stringify(tree).includes('"aria-live":"polite"'),
        '★ 转盘必须有 aria-live 播报节点（轮播不能只靠视觉）');
      assert.ok(!/\.we-sr-only\s*\{[^}]*display:\s*none/.test(stylesForDrag),
        '★ .we-sr-only 不许用 display:none（会连播报一起从无障碍树里摘掉）');
      assert.ok(/\.we-sr-only\s*\{[^}]*clip:\s*rect\(0, 0, 0, 0\)/.test(stylesForDrag),
        '.we-sr-only 用 clip 而不是 display:none');
    }
    // ── ⑦ 自定义立绘生效时点的"切换"要**先确认**（清除不可恢复）────────────────────
    const ropeScaleSlider = findSliderRow(tree, '吉祥物大小');
    // 前置硬断言（同光标色板那处）：改前这里是 `console.log(… present:, !!x)` + `if (x) { 断言 } else
    // { console.log('… not found') }` —— 那个 else **只打印**，所以是**静默跳过**：滑块一改名，下面三条
    // 断言一条都不跑，而这条守卫照样绿（零覆盖与通过同形）。同处的 min/max 判据也从 log 改成了断言。
    assert.ok(ropeScaleSlider, '「吉祥物大小」滑块必须在场（缺则后续断言零覆盖）');
    if (ropeScaleSlider) {
      const ri = findRangeInput(ropeScaleSlider);
      assert.ok(ri && String(ri.props.min) === '0.5' && String(ri.props.max) === '2.5',
        'rope size slider min/max 必须是 0.5 / 2.5');
      assert.ok(ri && String(ri.props.value) === '1', 'rope size default scale (1):');
      if (ri) ri.props.onInput({ target: { value: '1.5' } });
      tree = renderPicker();
      const ri2 = findRangeInput(findSliderRow(tree, '吉祥物大小'));
      assert.ok(ri2 && String(ri2.props.value) === '1.5', 'rope size slider updates to 1.5:');
      // 设置页形态卡片固定基础尺寸（用户口径）：「吉祥物大小」只作用于
      // 主页面 RopeDock，卡片不跟着缩放 —— 若有人把 `form.w * sel.ropeScale` 的
      // 乘法加回去，1.5 倍下小女仆会是 78px、Deepseek_Pro 144px，这里当场红。
      const artsAtScale = [];
      (function walkArt(n) {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) { n.forEach(walkArt); return; }
        const cls = typeof n.props?.className === 'string' ? n.props.className : '';
        if (cls.includes('we-picker__mascot-art')) artsAtScale.push(n);
        if (Array.isArray(n.children)) n.children.forEach(walkArt);
      })(tree);
      // 项数不写死（同上面两条口径）：要守的是"**每只内置**的立绘卡都在、且尺寸都没跟着
      // ropeScale 缩放"，与有几只内置无关。数量对齐形态表（加了图忘了渲染就会红）。
      assert.equal(artsAtScale.length, ringLabels.length,
        '1.5 倍下形态卡片立绘应有 ' + ringLabels.length + ' 个（= 内置形态数；卡片不消失）');
      // 前两只（Deepseek_Pro / 菲比啾比）与第一只「模型娘」的固定基础尺寸逐条钉住 —— 顺序由枚举决定。
      //   ⚠️ 「小女仆」从出厂形态除名（那只图改由「作者自用」预设携带）⇒ 这里从
      //      "maid / whale / phoebe" 改成 "whale / phoebe / 第一只模型娘"，索引与数字同步前移。
      assert.equal(artsAtScale[0] && artsAtScale[0].props.style?.height, '96px', 'Deepseek_Pro卡片高度固定 96px（不随滑块缩放）');
      assert.equal(artsAtScale[1] && artsAtScale[1].props.style?.height, '87px', '菲比啾比卡片高度固定 87px（不随滑块缩放）');
      // 八只「模型娘」也必须是**固定**尺寸、且各自等于形态表里写的那一对数（不是统一 64×64，
      // 也不是被 ropeScale 乘过）。这条同时钉住"8 张比例各不同 ⇒ 盒高逐个算"这个决定。
      for (let i = 2; i < artsAtScale.length; i++) {
        const w = artsAtScale[i].props.style?.width, h = artsAtScale[i].props.style?.height;
        assert.ok(/^\d+px$/.test(String(w)) && /^\d+px$/.test(String(h)),
          '第 ' + (i + 1) + ' 只（模型娘）卡片必须有固定 px 盒，实测 ' + w + ' / ' + h);
        assert.equal(w, '64px', '模型娘卡片宽度统一 64px（实测 ' + w + '）');
      }
      // ── 自定义立绘那张卡（用户口径：吉祥物可自定义导入；已导入时下一次导入覆盖上一次）──
      //    没导入过 ⇒ 卡片画「+」占位、标题是导入的 tooltip、**不得**出现「清除」；
      //    内置形态卡照旧可点（没有自定义立绘压着）。
      {
        const itemsNow = findMascotItems(tree);
        const custom = itemByLabel(itemsNow, '自定义');
        assert.ok(custom, '转盘里必须有「自定义」那一项（缺则后面断言零覆盖）');
        assert.equal(custom && custom.props.title, '导入图片…', '没导入过 ⇒ 那一项的提示是「导入图片…」');
        assert.ok(!JSON.stringify(tree).includes('清除'),
          '没导入过立绘时不得出现「清除」按钮');
        assert.ok(itemsNow.every((c) => c.props.disabled !== true), '没有自定义立绘时所有项都可点');
        // 立绘舞台与内置项**同一个盒**（最高的那张 64×96）：占位是该盒，导入后图片等比缩进它。
        const stageOf = (item) => item && item.children?.[0]?.props?.style;
        assert.ok(custom && stageOf(custom).width === '64px' && stageOf(custom).height === '96px',
          '自定义项的立绘舞台必须与最高的内置项同一个盒（64×96）');
      }
      // 已导入那一档用**源码口径**判（挂载台够不到 store：`selection` 只在 bundle 内部，
      // 而这个测试驱动的都是"控件 → 处理器 → setSetting"那条路；导入是唯一能把
      // mascotImage 写进去的动作，而它需要真文件 + 网络）。行为侧那半边由
      // test/verify-scene.mjs 的真 socket 路由用例（导入 / 覆盖 / 清除）覆盖。
      {
        // 取文口径：客户端正文族（正文 + src/client/*.js 助手模块）。吉祥物立绘的清除处理器
        // 自 2026-11-28 起住 src/client/handlers/image-assets.js，按单文件读会让"能截出来"这条前置恒假。
        const srcNow = clientText();
        const tabsNow = panelText();
        assert.ok(/function ropeArtOf\(selLike\)/.test(srcNow)
          && /apiUrl\("\/mascot\?v=" \+ encodeURIComponent\(name\)\)/.test(srcNow),
          '主页面吉祥物必须走 ropeArtOf（自定义优先）这条解析');
        assert.ok(/const previewArt = ropeArtOf\(sel\);/.test(tabsNow)
          && /const customArt = previewArt\.custom;/.test(tabsNow),
          '设置页的自定义立绘那一格必须复用同一条解析（两处各写一遍必然漂）');
        // 自定义生效时的三条：按钮变「替换图片…」+「清除」、内置项**仍然可点**（点了走带确认的
        // 切换 —— 用户口径「按钮要可点击」，旧的 `disabled: Boolean(customArt)` 正是
        // "按钮都没办法点"的成因）、中心项类名。
        // ⚠️ 原来还有第四条：渲染器的**提示行**里要写明"主页面用的是这张图"。
        //    用户口径「上面文案去掉」把整行提示删了 ⇒ 这一条随之删掉。这**不是放宽判据**：
        //    那条提示已不存在，"它在不在"就没有对象了；剩下三条都仍可在源码里逐字查到。
        assert.ok(tabsNow.includes('customArt ? weT("替换图片…（再导入会覆盖上一次）") : weT("导入图片…")')
          && tabsNow.includes('disabled: !isBuiltin && Boolean(sel.mascotBusy),')
          && tabsNow.includes('className: "we-picker__mascot-item" + (isCenter ? " we-picker__mascot-item--center" : "")')
          && !tabsNow.includes('disabled: Boolean(customArt)'),
          '自定义立绘生效时的三条（替换提示 / 只有导入中才禁用 / 中心项类名）必须在渲染器里逐条在位，且不得再按 customArt 禁用');
        // ── 「点内置项 = 换回出厂自带」的那条链（并入 #180 后的最终形态）──────
        //   #180 把单击改成**两步确认**（第一下只上膛，确认才换），我们这侧补的是**删除不变式**：
        //   先删掉导入的立绘文件、**删成功**才写 ropeForm + 摘两个引用键。
        //   顺序不能反 —— 先写档位再删图，DELETE 失败就会留下"档位变了、图还在"的半截状态
        //   （屏上没变化、设置里却已经不是原来那只）。这条不变式由本仓写、上游的测没有它。
        const fnBodyFrom = (marker, endMarker) => {
          const i = srcNow.indexOf(marker);
          const j = i < 0 ? -1 : srcNow.indexOf(endMarker, i);
          return i >= 0 && j > i ? srcNow.slice(i, j) : '';
        };
        const ropeChangeBody = fnBodyFrom('const onRopeFormChange = (form) => {', '\n};');
        const confirmBody = fnBodyFrom('const onMascotFormConfirm = () => {', '\n};');
        const clearBody = fnBodyFrom('function onMascotClear() {', '\n}');
        assert.ok(ropeChangeBody && confirmBody && clearBody,
          '（判据前置）三个吉祥物处理器都必须能在源码里截出来（改签名就得同步这条判据）');
        assert.ok(/if \(selection\.mascotImage\) \{/.test(ropeChangeBody)
          && /setTransient\("mascotPendingForm", String\(form\)\)/.test(ropeChangeBody)
          && /setTransient\("armedConfirm", "mascot-form"\)/.test(ropeChangeBody)
          && (ropeChangeBody.match(/setSetting\("ropeForm"/g) || []).length === 1,
          '有自定义立绘时点内置项只**上膛**（pending + armedConfirm）、不在这一枪里改档位（两步确认）');
        assert.ok(/setSetting\("ropeForm", form\); emit\(\);/.test(ropeChangeBody),
          '没有自定义立绘时仍是"写一个键、零网络"的短路（不为了删不存在的文件发请求）');
        // 顺序判据：写档位必须排在调用删除**之后**。
        const writesBeforeDelete = (body) => {
          const iDel = body.search(/onMascotClear\(\)/);
          const iSet = body.search(/setSetting\("ropeForm"/);
          return iSet >= 0 && (iDel < 0 || iSet < iDel);
        };
        assert.ok(!writesBeforeDelete(confirmBody),
          '★ 确认换形态必须**先删**导入的立绘、删成功后才写 ropeForm（失败时一个字段都不动）');
        // 负对照：把两段对调，同一条顺序判据必须判出（否则"顺序对"是一句恒真的空话）。
        assert.ok(writesBeforeDelete(confirmBody.replace(
          /const cleared = selection\.mascotImage \? onMascotClear\(\) : Promise\.resolve\(true\);/,
          'setSetting("ropeForm", form); const cleared = selection.mascotImage ? onMascotClear() : Promise.resolve(true);')),
          'negative control: 把"写档位"挪到删除之前，同一条顺序判据必须判出');
        assert.ok(/if \(!ROPE_FORM_VALUES\.includes\(form\)\) \{ emit\(\); return; \}/.test(confirmBody)
          && /disarmConfirm\(\);/.test(confirmBody)
          && /setTransient\("mascotPendingForm", ""\)/.test(confirmBody)
          && /cleared\.then\(\(ok\) => \{/.test(confirmBody)
          && /if \(!ok\) return;/.test(confirmBody)
          && /setSetting\("mascotImage", ""\);\s*setSetting\("mascotImageBox", ""\);/.test(confirmBody),
          '确认链：先撤下确认态 → 认枚举值域（不认的值只清备态、不换档）→ 删除回执为假时**一个字段都不动**，'
            + '为真才写档位 + 摘两个引用键');
        assert.ok(/return apiDelete\("\/mascot", \{ parse: "always" \}\)/.test(clearBody)
          && /return true;/.test(clearBody) && /return false;/.test(clearBody)
          && /setTransient\("mascotError"/.test(clearBody),
          '「清除自定义立绘」与确认链走**同一条** DELETE，且把成败以布尔回传（失败原因进 mascotError）');
        // 显示盒的算法在导入处（96×192 等比适配、短边不小于 28），主页面与预览读同一份设置。
        // 上限常量的真源在 schema（MASCOT_BOX_MAX_W/H，verify-contracts 的单源判据盯着）——
        // 这里钉"client 不本地重声明 + 导入记账三件"。
        assert.ok(!/const\s+MASCOT_BOX_MAX_W/.test(srcNow)
          && /MASCOT_BOX_MAX_W \/ img\.width/.test(srcNow)
          && /MASCOT_BOX_MIN_SIDE = 28/.test(srcNow)
          && /const box = Math\.max\(1, Math\.round\(img\.width \* k\)\) \+ "x" \+ Math\.max\(1, Math\.round\(img\.height \* k\)\);/.test(srcNow)
          && /setSetting\("mascotImage", posted\.name\);/.test(srcNow)
          && /setSetting\("mascotImageBox", box\);/.test(srcNow),
          '立绘导入必须把文件名与显示盒一起记账（上限常量只从 schema 引用；盒坏了 ropeArtOf 回落到内置形态）');
      }
      if (ri2) ri2.props.onInput({ target: { value: '1' } });
      tree = renderPicker();
    }

    // ── 「边框」「玻璃(→雾化)」已从「效果」移到「外观」的「细节」段：
    //    在新家要能在、在旧家必须不在（否则就是搬了个寂寞）。 ──
    setTab('appearance');
    localStorage.setItem('dsh-wallpaper-engine:picker-appearance-subtab', 'glass');
    localStorage.setItem('dsh-wallpaper-engine:picker-detail-open', '1');
    tree = renderPicker();
    assert.equal(sliderMax(findSliderRow(tree, '雾化')), '60', '雾化（原「玻璃」）必须在「外观」里，上限 60px');
    assert.equal(sliderMax(findSliderRow(tree, '边框')), '90', '边框必须在「外观」里，上限 90%');
    assert.equal(findSliderRow(tree, '玻璃'), null, '「玻璃」这个行名必须已改掉（避免与玻璃颜色/玻璃透明度撞车）');
    localStorage.removeItem('dsh-wallpaper-engine:picker-detail-open');
    setTab('effects');
    tree = renderPicker();
    assert.equal(findSliderRow(tree, '雾化'), null, '雾化 不得再留在「效果」');
    assert.equal(findSliderRow(tree, '边框'), null, '边框 不得再留在「效果」');
    console.log('边框 / 雾化 已迁到外观（效果里不再有）: ok');
    // 注意：效果页签的 tooltip 里仍会出现「玻璃」二字（壁纸透明度那条），所以这里
    // 用**结构化**判定（slider-row 的标签），不能用 treeText.includes('玻璃')。

    // ── 壁纸透明度（#82）: slider max 90; 60% → layer opacity 0.4; 0% unsets. ──
    const wpOpacityRow = findSliderRow(tree, '壁纸透明度');
    assert.equal(sliderMax(wpOpacityRow), '90', '壁纸透明度上限必须是 90%');
    const wpOpacityInput = findRangeInput(wpOpacityRow);
    assert.ok(wpOpacityInput, '壁纸透明度契约唯一覆盖：滑杆输入缺失 ⇒ 下面两条断言零覆盖（绝不删）');
    if (wpOpacityInput) {
      wpOpacityInput.props.onInput({ target: { value: '60' } });
      tree = renderPicker();
      assert.equal(p['--we-wallpaper-opacity'], '0.4', '壁纸透明度 60% must drive layer opacity 0.4');
      const wpReset = findRangeInput(findSliderRow(tree, '壁纸透明度'));
      assert.ok(wpReset, '壁纸透明度契约唯一覆盖：0% 重置输入缺失 ⇒ 最后一条断言零覆盖');
      if (wpReset) wpReset.props.onInput({ target: { value: '0' } });
      tree = renderPicker();
      assert.equal(p['--we-wallpaper-opacity'], undefined, '壁纸透明度 0% must unset the variable (identity opacity)');
      console.log('壁纸透明度 drives --we-wallpaper-opacity (0.4 @60%, unset @0%): true');
    }

    // ── 壁纸 tab again: modal / pagination / close card / sidebar stays armed.
    setTab('wallpaper');
    tree = renderPicker();
    // The thumbnail grid lives inside the picker MODAL now (settings page
    // shows only the summary + "选择壁纸" trigger). Open the modal by
    // invoking the trigger button's onClick, re-render, then count cards.
    const openBtn = [];
    (function walk(node) {
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (!node || typeof node !== 'object') return;
      const cls = typeof node.props?.className === 'string' ? node.props.className : '';
      if (cls.includes('we-picker__btn') && Array.isArray(node.children) && node.children.length === 1 && node.children[0] === '选择壁纸') openBtn.push(node);
      if (Array.isArray(node.children)) node.children.forEach(walk);
    })(tree);
    if (openBtn.length && typeof openBtn[0].props.onClick === 'function') {
      try { openBtn[0].props.onClick(); } catch (e) { console.log('open modal onClick threw:', e && e.message); }
    }
    tree = renderPicker();
    const collectCards = (root) => {
      const cards = [];
      (function walk2(node) {
        if (Array.isArray(node)) { node.forEach(walk2); return; }
        if (!node || typeof node !== 'object') return;
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        // 按**class 令牌**匹配，不是精确串：卡片有多个修饰态（`--selected` 当前播放、
        // `--checked` 批量勾选），枚举式精确匹配会把 `--checked` 的卡片整批漏掉。
        // 令牌匹配同时排除 `we-picker__card-wrap` 这类近似名（它不是 `we-picker__card`）。
        if (cls.split(/\s+/).includes('we-picker__card')) cards.push(node);
        if (Array.isArray(node.children)) node.children.forEach(walk2);
      })(root);
      return cards;
    };
    const clickPager = (root, label) => {
      let hit = null;
      (function walk(node) {
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (!node || typeof node !== 'object') return;
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls.includes('we-picker__btn') && Array.isArray(node.children) && node.children.length === 1 && node.children[0] === label) hit = node;
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      if (hit && typeof hit.props.onClick === 'function') { try { hit.props.onClick(); } catch (e) { console.log('pager click threw:', e && e.message); } }
      return hit;
    };
    // Virtual window（用户口径：**库视图不再分页**）：本台 React 是替身 ⇒
    // qpVirtWindow 的测量 effect 不跑，窗口恒为"未测量首窗" = 关闭卡 + 前 29 张
    // （PICKER_VP_FIRST = 30 条目）—— 恰好把窗口计算钉成**确定性**断言；滚动出的窗口
    // 归真浏览器（判定台/真机）。分页器从此不存在于库视图（轮换编辑器仍用它）。
    // 判据必须**真断言**：整块 `console.log` 只在日志里像断言、不判真假（形态规则见
    // docs/DEV-GUIDE.md §4.7 约定 5）。
    let cards = collectCards(tree);
    rotCheck('虚拟首窗：30 张卡（关闭卡 + 29）', cards.length === 30);
    rotCheck('虚拟首窗：库视图不再渲染分页器', !JSON.stringify(tree).includes('we-picker__pager'));
    const winText = JSON.stringify(cards);
    rotCheck('虚拟首窗：含首张（Wall 0）与窗尾（Wall 28）', winText.includes('Wall 0') && winText.includes('Wall 28'));
    rotCheck('虚拟首窗：窗外条目不渲染（Wall 29 / Video A / Scene C）',
      !winText.includes('Wall 29') && !winText.includes('Video A') && !winText.includes('Scene C'));
    rotCheck('筛选：无 frameUrl 的场景（Scene D）不进网格', !winText.includes('Scene D'));
    rotCheck('筛选：默认 Everyone 下 PG13 不进网格', !winText.includes('PG13 E'));
    // 窗口外的条目必须**可达**（这是"虚拟"与"砍掉"的分界）：搜索把库收敛进首窗。
    const findSearchBox = (root) => { let hit = null; (function walkS(n) {
      if (hit) return;
      if (Array.isArray(n)) { n.forEach(walkS); return; }
      if (!n || typeof n !== 'object') return;
      const c = typeof n.props?.className === 'string' ? n.props.className : '';
      if (c.split(/\s+/).includes('we-picker__search')) { hit = n; return; }
      if (Array.isArray(n.children)) n.children.forEach(walkS);
    })(root); return hit; };
    const searchBox = findSearchBox(tree);
    rotCheck('虚拟首窗：搜索框在（窗外条目经它可达）', Boolean(searchBox && searchBox.props.onInput));
    searchBox.props.onInput({ target: { value: 'Video A' } });
    tree = renderPicker();
    cards = collectCards(tree);
    rotCheck('虚拟首窗：搜索收敛后远端条目（Video A）落进首窗', cards.length === 2
      && JSON.stringify(cards).includes('Video A'));
    searchBox.props.onInput({ target: { value: '' } });
    tree = renderPicker();
    // 负对照：把**变异输入**喂进**同一条判据**，证明这两条判据真能失败
    const mutated = { props: { className: 'we-picker__card' },
      children: [{ props: { className: 'we-picker__card-wrap' }, children: [] }] };
    rotCheck('负对照：卡片判据不把近似类名算进去（多算一张就会被判出）',
      collectCards(mutated).length === 1 && collectCards({}).length === 0);
    rotCheck('负对照：搜索收敛判据两侧都真（清空后 Video A 回到窗外）',
      collectCards(tree).length === 30 && !JSON.stringify(collectCards(tree)).includes('Video A'));

    // ── #532 S1-2：侧栏库未测量首帧 ≤ 30 张卡（不再全量）+ 下占位撑出滚动条（尾部可达）──
    // 本台 React 的 useEffect 是空实现 ⇒ qpVirtWindow 停在"未测量首窗"：库里 33 张可播，
    // 修复前全量挂 33 张卡且无 spacer；修复后只画 QP_VP_FIRST=30 张 + 底部占位。
    {
      const collectByToken = (root, token) => {
        const out = [];
        (function walk(node) {
          if (Array.isArray(node)) { node.forEach(walk); return; }
          if (!node || typeof node !== 'object') return;
          const cls = typeof node.props?.className === 'string' ? node.props.className : '';
          if (cls.split(/\s+/).includes(token)) out.push(node);
          if (Array.isArray(node.children)) node.children.forEach(walk);
        })(root);
        return out;
      };
      const renderSideWallpaper = () => {
        localStorage.setItem('dsh-wallpaper-engine:qp-tab', 'wallpaper');
        localStorage.removeItem('dsh-wallpaper-engine:qp-wallpaper-subtab');
        localStorage.setItem('dsh-wallpaper-engine:qp-view', 'cards');
        const si = registrations.findIndex((r) => r.key === 'sidebar.right.pane.tab');
        assert.ok(si >= 0 && si < pickerRenders.length, '装置自检：侧栏注册必须在（S1-2 判据不得空转）');
        return pickerRenders[si]();
      };
      const sideTree = renderSideWallpaper();
      const sideCards = collectByToken(sideTree, 'we-qp__card');
      const sideSpacers = collectByToken(sideTree, 'we-qp__vspacer');
      const sideText = JSON.stringify(sideTree);
      const firstWindowShape = (cardCount, spacerCount, tailShown) =>
        cardCount > 0 && cardCount <= 30 && spacerCount >= 1 && !tailShown;
      rotCheck('S1-2：侧栏库未测量首帧 .we-qp__card ≤ 30（1000 张库不再全量挂 DOM）',
        firstWindowShape(sideCards.length, sideSpacers.length, sideText.includes('Video A')));
      rotCheck('S1-2：首窗尾部靠下占位撑出滚动条（尾部条目未被砍掉）',
        sideSpacers.length >= 1 && sideSpacers.some((sp) => Number.parseFloat(sp.props.style && sp.props.style.height) > 0));
      rotCheck('S1-2 负对照：旧形态（全量 33 张 / 无占位 / 尾部直出）必须被同一条判据判红',
        !firstWindowShape(33, 0, true));
    }

    // ── 0b：搜索 / 类型筛选 / 批量 / 隐藏页 / 卡片头计数 ──────────────────
    // 判据只在**一处**定义，正判据与负对照都调它（形态规则见 docs/DEV-GUIDE.md §4.7 约定 5）。
    const cardTexts = (root) => collectCards(root).map((c) => JSON.stringify(c));
    // 关闭卡也是 `we-picker__card`（分页计数里它一直算一张）⇒ 判"只剩匹配项"时必须先摘掉它。
    // #255③：关闭卡在有壁纸时显示「⏸ 暂停 / ▶ 播放」、无壁纸时「✕ 关闭」（关闭库视图）；
    // 文案会随状态变，所以按它在树里的**专属类名** `we-picker__card-close` 识别（不再按文案）。
    const wallpaperCardTexts = (root) => cardTexts(root).filter((s) => !s.includes('we-picker__card-close'));
    const onlyMatching = (root, needle) => {
      const t = wallpaperCardTexts(root);
      return t.length > 0 && t.every((s) => s.includes(needle));
    };
    const synthCards = (texts) => texts.map((t) => ({ props: { className: 'we-picker__card' }, children: [t] }));
    const findByProp = (root, name, value) => { let hit = null; (function walk(n) {
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (!n || typeof n !== 'object') return;
      if (n.props && n.props[name] === value) hit = n;
      if (Array.isArray(n.children)) n.children.forEach(walk);
    })(root); return hit; };
    const findByClass = (root, cls) => { let hit = null; (function walk(n) {
      if (hit) return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (!n || typeof n !== 'object') return;
      const c = typeof n.props?.className === 'string' ? n.props.className : '';
      if (c.split(/\s+/).includes(cls)) { hit = n; return; }
      if (Array.isArray(n.children)) n.children.forEach(walk);
    })(root); return hit; };
    // 按**按钮文字**找 `.we-picker__btn`。放在助手区（而不是某个用例中间）：0b 段之后有十几个
    // 用例要用它，声明在中间会让"谁在用它"取决于阅读顺序。
    const findBtnByText = (root, label) => { let hit = null; (function walk(n) {
      if (hit) return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (!n || typeof n !== 'object') return;
      const c = typeof n.props?.className === 'string' ? n.props.className : '';
      if (c.split(/\s+/).includes('we-picker__btn') && textOf(n) === label && typeof n.props.onClick === 'function') { hit = n; return; }
      if (Array.isArray(n.children)) n.children.forEach(walk);
    })(root); return hit; };
    const textOf = (root) => { let out = ''; (function walk(n) {
      if (typeof n === 'string') { out += n; return; }
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n.children)) n.children.forEach(walk);
    })(root); return out; };
    // 徽标只在**卡片头**里找：壁纸卡片自己也有 `we-picker__card-badge`（如「静态帧」），
    // 不限定范围会取到卡片上那个。
    const badgeOf = (root) => {
      const head = findByClass(root, 'we-picker__card-head');
      const b = head ? findByClass(head, 'we-picker__card-badge') : null;
      return b ? textOf(b) : null;
    };
    const persisted = () => JSON.parse(localStorage._store['dsh-wallpaper-engine:selection'] || '{}');

    // 卡片头徽标 = 当前（过滤后）**全量**可播放数；网格只渲染**虚拟首窗** —— 两者是
    // "全量与窗口"的关系（分页已退役，这里不再需要先翻回第 1 页）。
    tree = renderPicker();
    assert.equal(badgeOf(tree), '33', '卡片头徽标显示当前可播放数（全量）');
    assert.equal(collectCards(tree).length, 30, '首窗渲染关闭卡 + 29 张（未测量首窗 = 30 条目）');
    assert.ok(!JSON.stringify(tree).includes('we-picker__pager'), '分页器不再出现');

    // ── 模态框**标记等价**（搬迁前后逐字未变）────────────────────────────────
    // 模态框那棵子树被 116 个 `.we-picker__*` 选择器按**层级 / 相邻关系**选元素
    // （主包样式域模块，picker 族在 src/styles/panel.js），test/e2e-web-media-origin.mjs 里另有一份**手抄**的
    // picker DOM 镜像 —— 标记只要改一个类名、或只挪一层嵌套，CSS 与那份镜像都会**静默**漂，
    // 所以"搬走这段渲染"必须证明逐字未变。判据：以 `we-picker__modal` 为根深度优先遍历，
    // 把每个元素的 class 令牌按「深度:令牌」摊平成序列，与搬迁前录下的 golden 逐项相等。
    // 深度进序列 ⇒「增删一个类名」与「改一个层级」都会让判据变假（负对照实测）。
    // 三个状态各录一份：普通视图 / 批量模式（批量条 + 勾选标记）/ 隐藏页。
    const modalClassSequence = (root) => {
      const modal = findByClass(root, 'we-picker__modal');
      if (!modal) return [];
      const out = [];
      (function walk(node, depth) {
        if (Array.isArray(node)) { node.forEach((c) => walk(c, depth)); return; }
        if (!node || typeof node !== 'object') return;
        // Fragment 是透明容器（不产生 DOM）：不记 class、不进深度，子层原样摊平 ——
        // 否则虚拟窗口的 Fragment 会给卡片一个幻影层级，深度不再忠实于 DOM。
        if (node.type === 'Fragment') {
          if (Array.isArray(node.children)) node.children.forEach((c) => walk(c, depth));
          return;
        }
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        for (const token of cls.split(/\s+/).filter(Boolean)) out.push(depth + ':' + token);
        if (Array.isArray(node.children)) node.children.forEach((c) => walk(c, depth + 1));
      })(modal, 0);
      return out;
    };
    // 判据只有这一处：正判据与全部负对照都调它（形态规则见 docs/DEV-GUIDE.md §4.7 约定 5）。
    const classSequenceMatches = (seq, golden) =>
      seq.length === golden.length && seq.every((t, i) => t === golden[i]);
    // 只把**第一个**壁纸卡的深度 +1：序列长度不变，只有层级变 —— 用来证明逐项比较真在比内容。
    const bumpFirstCardDepth = (seq) => {
      const out = seq.slice();
      const i = out.findIndex((t) => t.startsWith('3:we-picker__card'));
      if (i >= 0) out[i] = '4:' + out[i].slice(2);
      return out;
    };
    // 2026-12-06：卡片顶部「类型 + 来源 + 运行态」收进横向并排容器（.we-picker__card-tags）⇒ NORMAL 按
    // WE_SEQ_DUMP 重新录制（+1 容器令牌/张、子角标层级 4→5；BATCH/HIDDEN 保持不变）。
    const EXPECTED_NORMAL_HEAD = [
      "0:we-picker__modal 1:we-picker__modal-head 2:we-picker__modal-head-left 3:we-vinyl 3:we-vinyl--playing 3:we-vinyl--sm",
      "4:we-vinyl__cover 5:we-vinyl__empty 4:we-vinyl__hole 3:we-picker__modal-title 2:we-picker__btn 1:we-picker__modal-tabs",
      "2:we-picker__btn 2:we-picker__tab 2:we-picker__tab--active 2:we-picker__btn 2:we-picker__tab 2:we-picker__btn",
      "2:we-picker__tab 1:we-picker__modal-body 2:we-picker__row 3:we-picker__hint 3:we-picker__btn 2:we-picker__row",
      "2:we-picker__filter-row 3:we-picker__text 3:we-picker__search 3:we-picker__rating-menu 4:we-picker__rating-btn 5:we-picker__rating-text",
      "5:we-picker__rating-caret 4:we-picker__rating-list 5:we-picker__rating-toggle 5:we-picker__rating-toggle--on 6:we-picker__rating-check 5:we-picker__rating-toggle",
      "6:we-picker__rating-check 5:we-picker__rating-toggle 6:we-picker__rating-check 5:we-picker__rating-toggle 6:we-picker__rating-check 3:we-picker__type-menu",
      "4:we-picker__type-btn 5:we-picker__rating-text 5:we-picker__rating-caret 4:we-picker__rating-list 5:we-picker__rating-toggle 5:we-picker__rating-toggle--on",
      "6:we-picker__rating-check 5:we-picker__rating-toggle 5:we-picker__rating-toggle--on 6:we-picker__rating-check 5:we-picker__rating-toggle 5:we-picker__rating-toggle--on",
      "6:we-picker__rating-check 5:we-picker__rating-toggle 5:we-picker__rating-toggle--on 6:we-picker__rating-check 3:we-picker__orientation-menu 3:we-picker__type-menu",
      "4:we-picker__type-btn 5:we-picker__rating-text 5:we-picker__rating-caret 4:we-picker__rating-list 5:we-picker__rating-toggle 5:we-picker__rating-toggle--on",
      "6:we-picker__rating-check 5:we-picker__rating-toggle 6:we-picker__rating-check 5:we-picker__rating-toggle 6:we-picker__rating-check 2:we-picker__grid",
      "3:we-picker__card 4:we-picker__card-close",
    ].join(' ').split(' ');
    const EXPECTED_NORMAL_CARD = [
      "3:we-picker__card", "4:we-picker__card-placeholder", "4:we-picker__card-tags",
      "5:we-picker__card-type", "5:we-picker__card-source", "5:we-picker__card-source--import",
      "4:we-picker__card-title", "4:we-picker__card-del", "4:we-picker__card-hide",
    ];
    const EXPECTED_NORMAL = [
      ...EXPECTED_NORMAL_HEAD,
      ...Array.from({ length: 29 }, () => EXPECTED_NORMAL_CARD).flat(),
      "1:we-picker__modal-foot", "2:we-picker__hint",
    ];
    const EXPECTED_BATCH = [
      "0:we-picker__modal 1:we-picker__modal-head 2:we-picker__modal-head-left 3:we-vinyl 3:we-vinyl--playing 3:we-vinyl--sm",
      "4:we-vinyl__cover 5:we-vinyl__empty 4:we-vinyl__hole 3:we-picker__modal-title 2:we-picker__btn 1:we-picker__modal-tabs",
      "2:we-picker__btn 2:we-picker__tab 2:we-picker__tab--active 2:we-picker__btn 2:we-picker__tab 2:we-picker__btn",
      "2:we-picker__tab 1:we-picker__modal-body 2:we-picker__row 3:we-picker__hint 3:we-picker__btn 2:we-picker__row",
      "2:we-picker__batch-bar 3:we-picker__hint 3:we-picker__btn 3:we-picker__btn 2:we-picker__row 2:we-picker__filter-row",
      "3:we-picker__text 3:we-picker__search 3:we-picker__rating-menu 4:we-picker__rating-btn 5:we-picker__rating-text 5:we-picker__rating-caret",
      "4:we-picker__rating-list 5:we-picker__rating-toggle 5:we-picker__rating-toggle--on 6:we-picker__rating-check 5:we-picker__rating-toggle 6:we-picker__rating-check",
      "5:we-picker__rating-toggle 6:we-picker__rating-check 5:we-picker__rating-toggle 6:we-picker__rating-check 3:we-picker__type-menu 4:we-picker__type-btn",
      "5:we-picker__rating-text 5:we-picker__rating-caret 4:we-picker__rating-list 5:we-picker__rating-toggle 5:we-picker__rating-toggle--on 6:we-picker__rating-check",
      "5:we-picker__rating-toggle 5:we-picker__rating-toggle--on 6:we-picker__rating-check 5:we-picker__rating-toggle 5:we-picker__rating-toggle--on 6:we-picker__rating-check",
      "5:we-picker__rating-toggle 5:we-picker__rating-toggle--on 6:we-picker__rating-check 3:we-picker__orientation-menu 3:we-picker__type-menu 4:we-picker__type-btn",
      "5:we-picker__rating-text 5:we-picker__rating-caret 4:we-picker__rating-list 5:we-picker__rating-toggle 5:we-picker__rating-toggle--on 6:we-picker__rating-check",
      "5:we-picker__rating-toggle 6:we-picker__rating-check 5:we-picker__rating-toggle 6:we-picker__rating-check 2:we-picker__grid 3:we-picker__card",
      "4:we-picker__card-close 3:we-picker__card 3:we-picker__card--checked 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check",
      "3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder",
      "4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check",
      "3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder",
      "4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check",
      "3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder",
      "4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check",
      "3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder",
      "4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check",
      "3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder",
      "4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check",
      "3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder",
      "4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check",
      "3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder",
      "4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check",
      "3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder",
      "4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check",
      "3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder",
      "4:we-picker__card-title 4:we-picker__card-check 3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check",
      "3:we-picker__card 4:we-picker__card-placeholder 4:we-picker__card-title 4:we-picker__card-check 1:we-picker__modal-foot 2:we-picker__hint",
    ].join(' ').split(' ');
    const EXPECTED_HIDDEN = [
      "0:we-picker__modal 1:we-picker__modal-head 2:we-picker__modal-head-left 3:we-vinyl 3:we-vinyl--playing 3:we-vinyl--sm",
      "4:we-vinyl__cover 5:we-vinyl__empty 4:we-vinyl__hole 3:we-picker__modal-title 2:we-picker__btn 1:we-picker__modal-tabs",
      "2:we-picker__btn 2:we-picker__tab 2:we-picker__btn 2:we-picker__tab 2:we-picker__tab--active 2:we-picker__btn",
      "2:we-picker__tab 1:we-picker__modal-body 2:we-picker__row 3:we-picker__hint 3:we-picker__btn 2:we-picker__grid",
      "3:we-picker__card 3:we-picker__card--hidden 4:we-picker__card-placeholder 4:we-picker__card-type 4:we-picker__card-title 4:we-picker__card-hide",
      "1:we-picker__modal-foot 2:we-picker__hint",
    ].join(' ').split(' ');
    const modalRoot = findByClass(tree, 'we-picker__modal');
    const seqNormal = modalClassSequence(tree);
    if (process.env.WE_SEQ_DUMP) console.log('SEQ_NORMAL_JSON=' + JSON.stringify(seqNormal));
    // 绝对锚点（不读 golden）：否则"两边都空"也算相等。
    if (!process.env.WE_SEQ_DUMP) {
      assert.equal(seqNormal.length, 337, '绝对锚点：普通视图的 class 令牌数（空序列不得算通过）');
      assert.ok(collectCards(modalRoot).length >= 25, '绝对锚点：模态框里的卡片数 ≥ 25（关闭卡 + 首窗 29 张）');
      assert.ok(classSequenceMatches(seqNormal, EXPECTED_NORMAL), '普通视图：模态框标记序列与下钻改版后逐字一致（golden 录自虚拟窗口形态）');
    }
    // 负对照：把**变异输入**喂进**同一条判据**
    assert.ok(!classSequenceMatches(seqNormal.filter((_, i) => i !== 7), EXPECTED_NORMAL),
      '负对照：删掉一个类名 ⇒ 判据变假');
    assert.ok(!classSequenceMatches(seqNormal.concat(['0:we-picker__fake']), EXPECTED_NORMAL),
      '负对照：插入一个类名 ⇒ 判据变假');
    assert.ok(!classSequenceMatches(bumpFirstCardDepth(seqNormal), EXPECTED_NORMAL),
      '负对照：只把一个节点的层级挪一格（长度不变）⇒ 判据变假');
    assert.ok(!classSequenceMatches([], EXPECTED_NORMAL), '负对照：空序列不得算作"一致"');

    // 搜索：标题过滤（输入即过滤）+ 瞬态不落盘
    const searchInput = findByClass(tree, 'we-picker__search');
    assert.ok(searchInput && typeof searchInput.props.onInput === 'function', '搜索框必须存在且可输入');
    searchInput.props.onInput({ target: { value: 'Wall 3' } });
    tree = renderPicker();
    assert.ok(onlyMatching(tree, 'Wall 3'), '搜索 Wall 3 ⇒ 网格只剩匹配项');
    assert.ok(collectCards(tree).length < 25, '命中数必须真的变少（不是换页）');
    assert.equal(Number(badgeOf(tree)), collectCards(tree).length - 1, '跨层对拍（搜索后）：徽标数 == 网格卡片数');
    assert.ok(!JSON.stringify(persisted()).includes('"search"'), '搜索是瞬态字段，不得落盘');
    // 负对照：把**变异输入**喂进同一条判据
    assert.ok(onlyMatching(synthCards(['Wall 3', 'Wall 30']), 'Wall 3'), '负对照：全匹配时判据为真');
    assert.ok(!onlyMatching(synthCards(['Wall 3', 'Wall 40']), 'Wall 3'), '负对照：混入一张不匹配 ⇒ 判据变假');
    assert.ok(!onlyMatching(synthCards([]), 'Wall 3'), '负对照：空网格不得算作「只剩匹配项」');
    // 搜不到 ⇒ 只剩关闭卡（网格空态），徽标归 0
    searchInput.props.onInput({ target: { value: '不存在的标题 zzz' } });
    tree = renderPicker();
    assert.equal(collectCards(tree).length, 1, '搜不到时网格只剩关闭卡');
    assert.equal(badgeOf(tree), '0', '搜不到时徽标显示 0');
    searchInput.props.onInput({ target: { value: '' } });
    tree = renderPicker();

    // 类型筛选：多档勾选（v8 起 typeFilter 是勾选集合）+ 持久化设置（走 setSetting），
    // 且真的换掉网格内容。UI 与分级共用 .we-picker__rating-check，按 value 区分档位。
    const typeBoxes = (t) => {
      const out = [];
      (function walk(n) {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) { n.forEach(walk); return; }
        if (n.type === 'input' && n.props && n.props.className === 'we-picker__rating-check'
          && ['video', 'web', 'image', 'scene'].indexOf(n.props.value) !== -1) out.push(n);
        if (Array.isArray(n.children)) n.children.forEach(walk);
      })(t);
      return out;
    };
    const typeBoxOf = (t, tier) => typeBoxes(t).find((n) => n.props.value === tier) || null;
    assert.equal(typeBoxes(tree).length, 4, '类型下拉必须有 4 个勾选框（视频/网页/图片/场景）');
    assert.ok(typeBoxOf(tree, 'scene') && typeBoxOf(tree, 'scene').props.checked, '默认勾满四档（= 不限类型）');
    for (const tier of ['video', 'web', 'image']) {
      const box = typeBoxOf(tree, tier);
      assert.ok(box && box.props.checked, '默认勾选 ' + tier);
      box.props.onChange();
      tree = renderPicker();
    }
    assert.ok(onlyMatching(tree, 'Scene'), '只勾「场景」⇒ 网格只剩场景卡');
    // 落盘是 200ms 去抖 ⇒ 读 localStorage 前必须先把在途的 persist 放掉（同 rotation 段的做法）
    for (const t of rotationTimers.filter((x) => !x.cleared && !x.fired && x.ms === 200)) { t.fired = true; t.fn(); }
    assert.deepEqual(persisted().typeFilter, ['scene'], '类型筛选是持久化设置（setSetting 落盘）');
    for (const tier of ['video', 'web', 'image']) {
      const box = typeBoxOf(tree, tier);
      assert.ok(box && !box.props.checked, '取消勾选后 ' + tier + ' 为未勾');
      box.props.onChange();
      tree = renderPicker();
    }
    assert.equal(collectCards(tree).length, 30, '类型勾满四档 ⇒ 网格恢复满窗（关闭卡 + 29）');

    // 批量模式：进入/勾选/计数/退出不留痕
    assert.ok(clickPager(tree, '批量'), '批量按钮必须存在');
    tree = renderPicker();
    const batchBar = findByClass(tree, 'we-picker__batch-bar');
    assert.ok(batchBar, '进入批量 ⇒ 出现批量条');
    assert.ok(textOf(batchBar).includes('已选 0 张'), '批量条初始计数为 0');
    const pickCard = collectCards(tree).find((c) => JSON.stringify(c).includes('Wall 0'));
    assert.ok(pickCard && typeof pickCard.props.onClick === 'function', '批量模式下卡片仍可点');
    pickCard.props.onClick();
    tree = renderPicker();
    assert.ok(textOf(findByClass(tree, 'we-picker__batch-bar')).includes('已选 1 张'), '点一张卡 ⇒ 计数变 1');
    const seqBatch = modalClassSequence(tree);
    if (process.env.WE_SEQ_DUMP) console.log('SEQ_BATCH_JSON=' + JSON.stringify(seqBatch));
    if (!process.env.WE_SEQ_DUMP) assert.ok(classSequenceMatches(seqBatch, EXPECTED_BATCH),
      '批量模式：模态框标记序列与下钻改版后逐字一致（多出批量条与勾选标记）');
    // 勾选标记是批量模式下卡片里的 `we-picker__card-check`（选中显示 ✓，未选为空字符串）
    const checkOf = (root, title) => {
      const card = collectCards(root).find((c) => JSON.stringify(c).includes(title));
      const span = card ? findByClass(card, 'we-picker__card-check') : null;
      return span ? textOf(span) : null;
    };
    assert.equal(checkOf(tree, 'Wall 0'), '✓', '被选中的卡片带 ✓ 勾选标记');
    assert.equal(checkOf(tree, 'Wall 1'), '', '未选中的卡片勾选标记为空（不是所有卡都算选中）');
    assert.ok(clickPager(tree, '取消'), '批量条必须有「取消」');
    tree = renderPicker();
    assert.equal(findByClass(tree, 'we-picker__batch-bar'), null, '退出批量 ⇒ 批量条消失');
    assert.equal(checkOf(tree, 'Wall 0'), null, '退出批量 ⇒ 勾选标记消失（零残留）');
    assert.ok(findByClass(tree, 'we-picker__card-hide'), '退出批量 ⇒ 卡片恢复「隐藏」按钮');
    // 负对照：批量条计数判据对变异输入有牙
    const fakeBar = { props: { className: 'we-picker__batch-bar' }, children: ['已选 9 张'] };
    assert.ok(!textOf(fakeBar).includes('已选 0 张') && textOf(fakeBar).includes('已选 9 张'),
      '负对照：计数判据读的是渲染值（换个数字就不再命中）');

    // 隐藏页：真隐藏一张 ⇒ hiddenIds +1 ⇒ 页签计数与隐藏页文案同步（跨状态一致）
    const flushPersistTimers = () => {
      for (const t of rotationTimers.filter((x) => !x.cleared && !x.fired && x.ms === 200)) { t.fired = true; t.fn(); }
    };
    const findHiddenTab = (root) => { let hit = null; (function walk(n) {
      if (hit) return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (!n || typeof n !== 'object') return;
      const c = typeof n.props?.className === 'string' ? n.props.className : '';
      if (c.split(/\s+/).includes('we-picker__tab') && textOf(n).includes('已隐藏')) { hit = n; return; }
      if (Array.isArray(n.children)) n.children.forEach(walk);
    })(root); return hit; };
    const hiddenCountMatches = (text, n) => text.includes('已隐藏 ' + n + ' 张');
    const beforeHidden = persisted().hiddenIds.length;
    const hideBtn = findByClass(tree, 'we-picker__card-hide');
    assert.ok(hideBtn && typeof hideBtn.props.onClick === 'function', '普通视图的卡片上必须有「隐藏」按钮');
    hideBtn.props.onClick({ stopPropagation() {} });
    tree = renderPicker();
    flushPersistTimers();
    assert.equal(persisted().hiddenIds.length, beforeHidden + 1, '隐藏一张 ⇒ hiddenIds 增 1（且被持久化）');
    assert.ok(findHiddenTab(tree) && textOf(findHiddenTab(tree)).includes('已隐藏（' + (beforeHidden + 1) + '）'),
      '页签上的已隐藏计数跟随 hiddenIds');
    assert.ok(!wallpaperCardTexts(tree).some((s) => s.includes('"Wall 0"')),
      '被隐藏的壁纸不再出现在普通网格里');
    findHiddenTab(tree).props.onClick();
    tree = renderPicker();
    assert.ok(hiddenCountMatches(textOf(tree), beforeHidden + 1),
      '隐藏页标题的计数与 hiddenIds 一致（当前 ' + (beforeHidden + 1) + '）');
    const seqHidden = modalClassSequence(tree);
    if (process.env.WE_SEQ_DUMP) console.log('SEQ_HIDDEN_JSON=' + JSON.stringify(seqHidden));
    if (!process.env.WE_SEQ_DUMP) assert.ok(classSequenceMatches(seqHidden, EXPECTED_HIDDEN),
      '隐藏页：模态框标记序列与下钻改版后逐字一致（头部行/问句行已移出网格）');
    // 负对照：把**变异输入**喂进同一条「计数一致」判据
    assert.ok(!hiddenCountMatches('已隐藏 7 张', 3) && hiddenCountMatches('已隐藏 3 张', 3),
      '负对照：计数对不上号判为假、对得上为真（判据不是恒真）');
    // 复原（否则后面依赖 Wall 0 在网格里的断言会红）：隐藏页里的按钮是"恢复此壁纸"
    // —— 与普通视图的"隐藏"**同类名**（`we-picker__card-hide`），靠 title 区分。
    const restoreBtn = findByClass(tree, 'we-picker__card-hide');
    assert.ok(restoreBtn && restoreBtn.props.title === '恢复此壁纸', '隐藏页卡片的按钮是「恢复此壁纸」');
    restoreBtn.props.onClick({ stopPropagation() {} });
    tree = renderPicker();
    flushPersistTimers();
    assert.equal(persisted().hiddenIds.length, beforeHidden, '恢复那张 ⇒ hiddenIds 回到原值');
    assert.ok(textOf(findHiddenTab(tree)).includes('已隐藏（' + beforeHidden + '）'), '页签计数随之回落');
    // 回到普通视图（后续段落假定它在普通视图）
    findByClass(tree, 'we-picker__tab').props.onClick();
    tree = renderPicker();

    // ── 0b：库视图初始焦点（页内下钻后不再有 Tab 陷阱 —— 它不是对话框了）──────
    const fakeButton = () => { const el = makeEl('button'); el.disabled = false; el.tabIndex = 0; el.getClientRects = () => [1]; return el; };
    const modalNode = findByClass(tree, 'we-picker__modal');
    assert.ok(modalNode, '库视图必须渲染（we-picker__modal 类名沿用）');
    assert.equal(modalNode.props.role, undefined, '下钻视图不得再是对话框（role=dialog 已移除）');
    // 初始焦点：面板在打开 picker 时置 `pickerFocusPending`，库视图返回按钮的 ref 消费它（一次性）
    const findCloseBtn = (root) => { let hit = null; (function walk(n) {
      if (hit) return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (!n || typeof n !== 'object') return;
      const c = typeof n.props?.className === 'string' ? n.props.className : '';
      if (c.split(/\s+/).includes('we-picker__btn') && textOf(n) === '返回' && typeof n.props.ref === 'function') { hit = n; return; }
      if (Array.isArray(n.children)) n.children.forEach(walk);
    })(root); return hit; };
    const closeBtn = findCloseBtn(tree);
    assert.ok(closeBtn, '库视图的返回按钮必须挂 ref（初始焦点落点）');
    const fakeClose = fakeButton();
    closeBtn.props.ref(fakeClose);
    assert.equal(document.activeElement, fakeClose, '打开库视图后初始焦点落在返回按钮上');
    const elsewhere = fakeButton(); elsewhere.focus();
    closeBtn.props.ref(fakeButton());
    assert.equal(document.activeElement, elsewhere, 'ref 只消费一次（第二次不得把焦点抢回来）');

    // 页内下钻后：库视图**替换**页签内容（同一时刻只有一棵树在渲染）—— 后续用例要操作
    // 页签里的控件（轮播列表下拉等），先经「返回」按钮退出库视图（真实路径，不是注入状态）。
    closeBtn.props.onClick();
    tree = renderPicker();
    assert.ok(!findByClass(tree, 'we-picker__modal'), '「返回」⇒ 库视图退出，页签内容回来');

    // ── 0b：轮换列表编辑器（选项文案 / 改间隔 / 删除组，**面板内确认**）────────
    // 破坏性动作一律走面板内确认（`armConfirm` + `renderConfirmRow`），所以这里挂的是**探针**
    // 而不是替身：真出现原生 `window.confirm` 就记一笔、并答 false（答 false ⇒ 动作不落地，
    // 下面那些"确认之后真的变了"的判据会当场变红）。计数在 0b 段末断言为 0。
    // 挂载台本来就没有 `window.confirm`，探针必须挂在**沙箱的 window** 上才拦得住。
    let nativeModalCalls = 0;
    sandbox.window.confirm = () => { nativeModalCalls++; return false; };
    // 问句行里那两枚按钮：**只在行内找**，避免与页面上其它「取消」（批量条退出批量、编辑器
    // 放弃改动）撞名 —— 撞名会让判据点错按钮，那正是"看着绿、其实没测到"。
    const confirmRowBtn = (t, label) => {
      const row = findByClass(t, 'we-picker__confirm-row');
      return row ? findBtnByText(row, label) : null;
    };
    const groupSel = findByProp(tree, 'aria-label', '轮播列表');
    assert.ok(groupSel && typeof groupSel.props.onChange === 'function', '轮播列表下拉必须存在');
    const groupOptionText = (sel) => sel.children.filter((o) => o && o.props && o.props.value !== undefined)
      .map((o) => textOf(o)).join(' | ');
    assert.ok(groupOptionText(groupSel).includes('My list（2 可播放 · 5 分钟）'),
      '每个列表的选项文案 = 名称（可播放数 · 间隔分钟）：' + groupOptionText(groupSel));
    // 改间隔：主行现在写**实时覆盖**（#254：不写回列表预设，预设仍由列表编辑器维护）
    const liveIntervalSel = findByProp(tree, 'aria-label', '实时轮转间隔');
    assert.ok(liveIntervalSel && typeof liveIntervalSel.props.onChange === 'function', '实时轮转间隔下拉必须存在');
    liveIntervalSel.props.onChange({ target: { value: '30' } });
    tree = renderPicker();
    flushPersistTimers();
    const activeGroup = () => persisted().rotationGroups.find((x) => x.id === persisted().rotationGroupId);
    assert.equal(persisted().rotationLiveInterval, 30, '实时改间隔 ⇒ 写进 rotationLiveInterval（并落盘）');
    assert.equal(activeGroup().interval, 5, '实时覆盖不得改写列表预设');
    assert.equal(findByProp(tree, 'aria-label', '实时轮转间隔').props.value, '30', '下拉回读实时值');
    assert.ok(textOf(tree).includes('当前覆盖：每 30 分钟（列表预设 5 分钟）'),
      '说明行必须写明覆盖值与原预设');
    // 「跟随列表预设」仍可回退
    findByProp(tree, 'aria-label', '实时轮转间隔').props.onChange({ target: { value: '0' } });
    tree = renderPicker();
    flushPersistTimers();
    assert.equal(persisted().rotationLiveInterval, 0, '选「跟随列表预设」⇒ 实时覆盖归零');
    assert.ok(textOf(tree).includes('每 5 分钟切换一次'), '回退后说明行回到列表预设');
    // 删除列表：**面板内两下**。第一下只置令牌（不删、且出现问句行），问句行的「确认」才删；
    // 「取消」把令牌清掉。三步都读**渲染出的**证据。
    const groupsBefore = persisted().rotationGroups.length;
    // 判据读**渲染出的**状态：`deleteGroup` 的落盘断言在下面单独用 `persisted()` 查（#292 起它会
    // `persistSelection()`），这里先只看面板内两下确认的渲染证据。
    const groupOptionCount = (t) => findByProp(t, 'aria-label', '轮播列表').children
      .filter((o) => o && o.props && o.props.value).length;
    const delBtn = () => findBtnByText(tree, '删除');
    delBtn().props.onClick(); // 第一下
    tree = renderPicker();
    assert.ok(findByClass(tree, 'we-picker__confirm-row'), '第一下必须出现问句行（面板内确认）');
    assert.ok(textOf(findByClass(tree, 'we-picker__confirm-row')).includes('My list'),
      '问句点明是哪一个列表：' + textOf(findByClass(tree, 'we-picker__confirm-row')));
    assert.equal(groupOptionCount(tree), groupsBefore, '第一下只待确认 ⇒ 不删（令牌不是动作）');
    assert.equal(delBtn().props.disabled, true,
      '待确认时原「删除」按钮置灰（指路到问句行，不留"再点一下是不是就删了"的猜测）');
    // 负对照：**取消** ⇒ 不删、问句行收起、原按钮恢复可点
    confirmRowBtn(tree, '取消').props.onClick();
    tree = renderPicker();
    assert.equal(groupOptionCount(tree), groupsBefore, '取消 ⇒ 不删（取消就是取消）');
    assert.equal(findByClass(tree, 'we-picker__confirm-row'), null, '取消 ⇒ 问句行收起（令牌已清）');
    assert.equal(delBtn().props.disabled, false, '取消 ⇒ 原按钮恢复可点');
    // 正路：第一下 → 问句行的「确认」⇒ 真删，且不留悬空 id
    delBtn().props.onClick();
    tree = renderPicker();
    assert.ok(confirmRowBtn(tree, '确认'), '第二下之前问句行的「确认」必须在场（否则正路不可达）');
    confirmRowBtn(tree, '确认').props.onClick();
    tree = renderPicker();
    assert.equal(groupOptionCount(tree), groupsBefore - 1, '确认 ⇒ 真删（下拉里少一个列表）');
    assert.equal(findByClass(tree, 'we-picker__confirm-row'), null, '落地后问句行收起（令牌已清）');
    assert.equal(findByProp(tree, 'aria-label', '轮播列表').props.value, '', '删掉活动列表 ⇒ 选择回落为空（不留悬空 id）');
    assert.ok(textOf(findByProp(tree, 'aria-label', '轮播列表')).includes('暂无轮播列表'),
      '删光之后下拉显示「暂无轮播列表」（而不是一个空下拉）');
    // #292：删除是结构变更，必须落盘。旧实现只 `splice` 内存、不调 `persistSelection()`，
    // 用户看到的是「删掉的列表重启后复活」；这里读 localStorage 的整段缓存（flush 后同步写入）。
    flushPersistTimers();
    assert.equal(persisted().rotationGroups.length, groupsBefore - 1,
      '#292：删除列表必须落盘（persisted().rotationGroups 从 ' + groupsBefore + ' 减到 '
      + (groupsBefore - 1) + '，实测 ' + persisted().rotationGroups.length + '）');

    // 新建 / 保存：此刻列表已被删空 ⇒ 保存后应恰好回到 1 个（断言是确定的）
    assert.ok(findBtnByText(tree, '新建'), '轮播列表必须有「新建」');
    findBtnByText(tree, '新建').props.onClick();
    tree = renderPicker();
    const nameInput = findByProp(tree, 'aria-label', '轮播列表名称');
    assert.ok(nameInput && typeof nameInput.props.onInput === 'function', '新建 ⇒ 打开编辑页（名称输入框）');
    assert.ok(findByProp(tree, 'aria-label', '轮播间隔'), '编辑页要有间隔档');
    assert.ok(findByProp(tree, 'aria-label', '轮播顺序'), '编辑页要有顺序档');
    // 选片走页内下钻（编辑器不再有内联网格）：点编辑器里的「选择壁纸」进库视图，
    // 草稿态点卡片 = 加入/移出，「返回」回编辑器继续保存。
    const editorPane = findByClass(tree, 'we-picker__editor');
    assert.ok(editorPane, '新建 ⇒ 编辑器必须在场');
    const draftOpen = findBtnByText(editorPane, '选择壁纸');
    assert.ok(draftOpen && typeof draftOpen.props.onClick === 'function', '编辑页要给「选择壁纸」下钻入口');
    draftOpen.props.onClick();
    tree = renderPicker();
    assert.ok(findByClass(tree, 'we-picker__modal'), '点选择壁纸 ⇒ 下钻库视图打开');
    assert.ok(!textOf(tree).includes('✕ 关闭'), '草稿态不渲染「关闭壁纸」卡（挑列表与当前播放无关）');
    const draftCard = findByClass(tree, 'we-picker__card');
    assert.ok(draftCard && typeof draftCard.props.onClick === 'function', '下钻视图要列出壁纸卡（首张即壁纸）');
    draftCard.props.onClick();
    tree = renderPicker();
    assert.ok(textOf(tree).includes('已选 1 个'), '点卡片 ⇒ 草稿已选 1 个（下钻顶部计数）');
    findBtnByText(tree, '返回').props.onClick();
    tree = renderPicker();
    assert.ok(findByProp(tree, 'aria-label', '轮播列表名称'), '返回 ⇒ 回到编辑器（名称输入在场）');
    assert.ok(textOf(tree).includes('已选 1 个'), '返回后编辑器仍显示已选 1 个');
    nameInput.props.onInput({ target: { value: '新列表' } });
    tree = renderPicker();
    assert.equal(findByProp(tree, 'aria-label', '轮播列表名称').props.value, '新列表', '名称输入回写草稿');
    assert.equal(groupOptionCount(tree), 0, '保存之前下拉里仍是 0 个（判据能区分保存前后）');
    findBtnByText(tree, '保存').props.onClick();
    tree = renderPicker();
    assert.equal(groupOptionCount(tree), 1, '保存 ⇒ 轮播列表从 0 变成 1');
    assert.ok(groupOptionText(findByProp(tree, 'aria-label', '轮播列表')).includes('新列表'),
      '新列表以草稿里的名字出现在下拉里');
    assert.equal(findByProp(tree, 'aria-label', '轮播列表名称'), null, '保存后编辑页关闭');
    // 负对照：把变异输入喂进同一条"下拉里出现该名字"判据
    assert.ok(!groupOptionText({ children: ['别的列表（1 可播放 · 5 分钟）'] }).includes('新列表'),
      '负对照：同一条判据对不含该名字的选项文案为假');
    // 切换活动列表：再造一个（夹具只有一个 ⇒ 要测"切到另一个"就得先造第二个）
    const optionIds = (t) => findByProp(t, 'aria-label', '轮播列表').children
      .filter((o) => o && o.props && o.props.value).map((o) => o.props.value);
    assert.equal(optionIds(tree).length, 1, '此刻恰好一个列表');
    findBtnByText(tree, '新建').props.onClick();
    tree = renderPicker();
    findByProp(tree, 'aria-label', '轮播列表名称').props.onInput({ target: { value: '第二个' } });
    tree = renderPicker();
    // 第二个列表同样走下钻选片（选片只有一个入口：库视图）。
    findBtnByText(findByClass(tree, 'we-picker__editor'), '选择壁纸').props.onClick();
    tree = renderPicker();
    findByClass(tree, 'we-picker__card').props.onClick();
    tree = renderPicker();
    findBtnByText(tree, '返回').props.onClick();
    tree = renderPicker();
    findBtnByText(tree, '保存').props.onClick();
    tree = renderPicker();
    assert.equal(optionIds(tree).length, 2, '再保存一个 ⇒ 两个列表');
    const activeNow = findByProp(tree, 'aria-label', '轮播列表').props.value;
    const other = optionIds(tree).find((id) => id !== activeNow);
    findByProp(tree, 'aria-label', '轮播列表').props.onChange({ target: { value: other } });
    tree = renderPicker();
    assert.equal(findByProp(tree, 'aria-label', '轮播列表').props.value, other,
      'onGroupChange ⇒ 活动列表真的切过去了（下拉值跟着变）');

    // ── 0b：批量隐藏（**面板内确认**）+ 隐藏页「全部恢复」────────────────────
    // 每一步都是"第一下只待确认、问句行的按钮才落地"：先「取消」（不隐藏、且不退批量），
    // 再「确认」（隐藏并从网格消失、自动退批量），最后用隐藏页的「全部恢复」把状态收回去。
    // 三步都读**渲染出的**证据。
    // 批量操作住在库视图里：上面的页签用例已把库视图退出 ⇒ 重新打开（真实路径）。
    findBtnByText(tree, '选择壁纸').props.onClick();
    tree = renderPicker();
    assert.ok(clickPager(tree, '批量'), '批量按钮必须存在');
    tree = renderPicker();
    const batchPick = collectCards(tree).find((c) => JSON.stringify(c).includes('Wall 0'));
    assert.ok(batchPick && typeof batchPick.props.onClick === 'function', '批量模式下卡片可点');
    batchPick.props.onClick();
    tree = renderPicker();
    findBtnByText(tree, '批量隐藏').props.onClick();
    tree = renderPicker();
    assert.ok(findByClass(tree, 'we-picker__confirm-row'), '「批量隐藏」第一下必须出现问句行');
    assert.ok(textOf(findByClass(tree, 'we-picker__confirm-row')).includes('1 张'),
      '问句按**当前**选中数现算（不是缓存下来的常量）：' + textOf(findByClass(tree, 'we-picker__confirm-row')));
    confirmRowBtn(tree, '取消').props.onClick();
    tree = renderPicker();
    assert.ok(wallpaperCardTexts(tree).some((s) => s.includes('"Wall 0"')), '取消 ⇒ 不隐藏（取消就是取消）');
    assert.ok(findByClass(tree, 'we-picker__batch-bar'), '取消 ⇒ 仍留在批量模式（选择没被清掉）');
    findBtnByText(tree, '批量隐藏').props.onClick();
    tree = renderPicker();
    confirmRowBtn(tree, '确认').props.onClick();
    tree = renderPicker();
    assert.ok(!wallpaperCardTexts(tree).some((s) => s.includes('"Wall 0"')), '确认 ⇒ 被隐藏的壁纸退出网格');
    assert.equal(findByClass(tree, 'we-picker__batch-bar'), null, '隐藏成功后自动退出批量模式');
    findHiddenTab(tree).props.onClick();
    tree = renderPicker();
    assert.ok(textOf(tree).includes('已隐藏 ' + (beforeHidden + 1) + ' 张'),
      '隐藏页计数 +1（批量隐藏走的是同一条隐藏路径）');
    assert.ok(findBtnByText(tree, '全部恢复'), '隐藏页必须有「全部恢复」');
    findBtnByText(tree, '全部恢复').props.onClick();
    tree = renderPicker();
    assert.ok(findByClass(tree, 'we-picker__confirm-row'), '「全部恢复」第一下必须出现问句行');
    assert.ok(textOf(findHiddenTab(tree)).includes('已隐藏（' + (beforeHidden + 1) + '）'),
      '待确认期间**没有恢复任何东西**（第一下只置令牌，计数不动）');
    confirmRowBtn(tree, '确认').props.onClick();
    tree = renderPicker();
    assert.ok(textOf(findHiddenTab(tree)).includes('已隐藏（' + beforeHidden + '）'), '确认 ⇒ 计数回到零基');
    findByClass(tree, 'we-picker__tab').props.onClick();
    tree = renderPicker();
    assert.ok(wallpaperCardTexts(tree).some((s) => s.includes('"Wall 0"')), '确认 ⇒ 那张壁纸回到网格');
    // 0b 段的收口断言：**全程零原生模态**。探针答 false ⇒ 真出现原生 confirm 时上面那些
    // "确认之后真的变了"的判据会全部变红，这里再把"一次都没发生"直接钉住。
    assert.equal(nativeModalCalls, 0, '全程零原生 window.confirm（破坏性动作一律走面板内确认）');

    // ── 0b：库存加载失败的错误态 + 「重试」恢复（WallpaperPicker 的两条早退分支）──
    // 进错误态的唯一入口是"重载库存失败"⇒ 先用页签里的「刷新」把它打失败（真实路径，不是注入状态）。
    // 「刷新」住在页签内容里，而库视图此时开着 ⇒ 先经「返回」退出（页内下钻两棵树互斥）。
    findBtnByText(tree, '返回').props.onClick();
    tree = renderPicker();
    const showsInventoryError = (t) => textOf(t).includes('未检测到 Wallpaper Engine：');
    inventoryFails = true;
    findBtnByText(tree, '刷新').props.onClick();
    await new Promise((r) => { setTimeout(r, 80); }); // 等 loadInventory 的 promise 落定
    tree = renderPicker();   // eslint-disable-line require-atomic-updates -- 顺序 await 的判据；tree 无并发读写
    assert.ok(showsInventoryError(tree), '库存加载失败 ⇒ 显示「未检测到 Wallpaper Engine：<原因>」');
    assert.ok(findBtnByText(tree, '重试'), '错误态必须给「重试」按钮（否则用户无路可走）');
    assert.equal(findBtnByText(tree, '刷新'), null, '错误态下整块面板被替换（不是叠在面板上）');
    // 负对照：把变异输入喂进同一条判据
    assert.ok(showsInventoryError({ children: ['未检测到 Wallpaper Engine：合成'] }),
      '负对照：合成文本必须被判为错误态（判据读的是渲染文本，不是常量）');
    // 重试：开关放回成功 ⇒ 点「重试」⇒ 面板与网格都应回来
    inventoryFails = false;
    findBtnByText(tree, '重试').props.onClick();
    await new Promise((r) => { setTimeout(r, 80); });
    tree = renderPicker();   // eslint-disable-line require-atomic-updates -- 顺序 await 的判据；tree 无并发读写
    assert.ok(!showsInventoryError(tree), '重试成功 ⇒ 错误态消失');
    assert.ok(findBtnByText(tree, '选择壁纸'), '恢复后回到正常面板（页签内容回来了；类型筛选在库视图里，下钻打开即有）');

    // #379：失败分支不许把手里那份库存换成空库 —— 换成 `wallpapers: []` 之后，
    // 任何一次 revalidateSelection() 都会把当前壁纸判成"已从库里移除"并
    // `setSetting("id", "")` 落盘 ⇒ 背景当场变黑、重启也回不来（用户视角 = 数据丢失）。
    // 判据读**真渲染**的产物：失败 + 重试成功后，壁纸层必须还在（层就是背景本身）。
    assert.ok(document.getElementById('dsh-wallpaper-engine-layer'),
      '★ #379：库存刷新失败不得清掉当前壁纸（失败只说明"这次没拿到新数据"）');
    // 本节后继用例以"无活动壁纸"为前提（挑选新壁纸要建首层、过渡要旧层），
    // 所以这里按用户路径显式清一次，而不是继续依赖失败分支顺手清空。
    const clearWallpaperBtn = findBtnByText(tree, '清除');
    assert.ok(clearWallpaperBtn, '前置：面板应有「清除」入口（清掉壁纸回到无壁纸状态）');
    clearWallpaperBtn.props.onClick();
    tree = renderPicker();
    assert.ok(!document.getElementById('dsh-wallpaper-engine-layer'), '前置：清除后壁纸层消失');

    // ── 0b：ESC 关闭 picker（处理器住在 useEffect 里 ⇒ 必须让 effect 跑一次才可达）──────
    // 做法：**临时**把 mock 的 `useEffect` 换成收集器 ⇒ 渲染一次拿到注册函数 ⇒ 立刻还原 ⇒
    // 再跑收集到的 effect（它们只做注册）⇒ 派发 keydown。全程不改全局行为，所以不会牵动既有
    // 断言里的定时器与监听时序（把 useEffect 永久改成"会跑"会打开一堆路径，那是另一件事）。
    if (!findByClass(tree, 'we-picker__modal')) {
      const reopener = findBtnByText(tree, '选择壁纸');
      assert.ok(reopener, '前置：模态框关着时必须能找到「选择壁纸」入口');
      reopener.props.onClick();
      tree = renderPicker();
    }
    assert.ok(findByClass(tree, 'we-picker__modal'), '前置：模态框当前是打开的');
    const collectedEffects = [];
    const realUseEffect = React.useEffect;
    React.useEffect = (fn) => { collectedEffects.push(fn); };
    tree = renderPicker();
    React.useEffect = realUseEffect;
    assert.ok(collectedEffects.length >= 1, '渲染期必须注册 effect（ESC 处理器就住在里面）');
    const keydownBefore = (winListeners['keydown'] || []).length;
    for (const fn of collectedEffects) { try { fn(); } catch { /* 依赖挂载台没有的宿主接口的 effect，忽略 */ } }
    assert.ok((winListeners['keydown'] || []).length > keydownBefore,
      '窗口上必须因此多一个 keydown 处理器（capture 注册）');
    const dispatchKey = (key) => {
      const beforeOpen = !!findByClass(renderPicker(), 'we-picker__modal');
      for (const fn of [...(winListeners['keydown'] || [])]) {
        fn({ key, type: 'keydown', stopPropagation() {}, preventDefault() {} });
      }
      return { beforeOpen, afterOpen: !!findByClass(renderPicker(), 'we-picker__modal') };
    };
    assert.deepEqual(dispatchKey('Enter'), { beforeOpen: true, afterOpen: true },
      '负对照：非 Escape 键不得关闭（与下一条共用同一条判据）');
    assert.deepEqual(dispatchKey('Escape'), { beforeOpen: true, afterOpen: false },
      'Escape ⇒ 关闭 picker（模态框从渲染树里消失）');

    // Turn the active wallpaper off through the real picker callback. Sidebar
    // theming must remain armed because it is an independent feature; only
    // wallpaper-owned layers and the data-we-wallpaper marker disappear.
    // 页面玻璃同理：data-we-glass-page 是"插件在跑"的锚点，**不**跟着壁纸走 ——
    // 它一掉，整个令牌映射与对话栏玻璃就整组不匹配（用户报障：玻璃只在设了壁纸后生效）。
    // #255③：关闭卡在有壁纸时改为「暂停/继续」（保留当前画面），不再清空壁纸 ——
    // 因此这里**不再**通过点击关闭卡来清壁纸；卡的两种形态由 test/verify-picker-model.mjs
    // 的源码契约守卫覆盖。本节只钉"页面玻璃 / 侧栏玻璃锚点与壁纸在场与否无关"。
    const closeCard = cards.find((card) => JSON.stringify(card).includes('we-picker__card-close'));
    assert.ok(closeCard && typeof closeCard.props.onClick === 'function', 'close-wallpaper card must be available');
    assert.equal(bodyEl.attributes['data-we-glass-page'], 'on', 'page glass anchor stays armed regardless of wallpaper');
    assert.equal(bodyEl.attributes['data-we-sidebar-glass'], 'on', 'sidebar glass must remain enabled');
    assert.equal(typeof p['--we-sidebar-color'], 'string', 'sidebar color variable must remain available');
    // 这里原本还有一条 `--we-sidebar-alpha`。它被删掉是因为该变量是**死码**：
    // 整份样式表里精确出现 1 次、且那次在注释里，没有任何 CSS 消费者（登记表实测确认）。
    // 断言"一个没人读的变量必须继续存在"守的是保真度的反面（adr/0007 第 4 问）。
    // 侧栏透明度真正接线的是它的两个下游：--we-sidebar-sheen / --we-sidebar-tint。
    assert.equal(typeof p['--we-sidebar-sheen'], 'string', 'sidebar sheen variable must remain available');
    assert.equal(typeof p['--we-sidebar-tint'], 'string', 'sidebar tint variable must remain available');
    assert.equal(typeof p['--we-sidebar-blur'], 'string', 'sidebar blur variable must remain available');
    console.log('page/sidebar glass anchors are wallpaper-independent: true');
  }

  // ── GPU 抓帧缓存：状态提示 + 清除入口（面板）──────────────────────────
  // 按用户决策：_gpu.png 存在时优先于「出图来源」全部档位，所以切档位
  // 的前置动作是先清除。这里验证完整链路：选中场景 → HEAD 探测 → 面板出现
  // 「清除 GPU 帧」→ 点击 → DELETE 打到 host → 提示行消失。
  {
    // 与上文 setTab 同款：mock 的 useState 每次渲染都取 initializer，
    // 重新种 localStorage 再渲染即可确定性地切到目标 tab。
    // 「画面」section（出图来源 + GPU 帧行）在「效果」tab 里。
    localStorage.setItem('dsh-wallpaper-engine:picker-tab', 'effects');
    assert.ok(pickerRenders.length > 0, 'picker render 回调必须已注册');
    // 等 boot 的 promise 链（loadPersisted → loadInventory →
    // revalidateSelection）全部落定：它会按持久化 id 覆盖选择。
    await new Promise((r) => { setTimeout(r, 80); });
    const renderPicker = () => {
      try { return pickerRenders[0](); } catch (e) { console.log('picker render threw:', e && e.message); return null; }
    };
    const reopenPicker = () => {
      const tree2 = renderPicker();
      const openBtn = [];
      (function walk(node) {
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (!node || typeof node !== 'object') return;
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls.includes('we-picker__btn') && Array.isArray(node.children) && node.children.length === 1
          && node.children[0] === '选择壁纸') openBtn.push(node);
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(tree2);
      if (openBtn.length) { try { openBtn[0].props.onClick(); } catch { /* ignore */ } }
      return renderPicker();
    };
    const findBtn = (root, label) => {
      let hit = null;
      (function walk(node) {
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (!node || typeof node !== 'object') return;
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls.includes('we-picker__btn') && Array.isArray(node.children) && node.children.length === 1
          && node.children[0] === label) hit = node;
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      return hit;
    };
    const findCard = (root, text) => {
      const cards = [];
      (function walk(node) {
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (!node || typeof node !== 'object') return;
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls === 'we-picker__card' || cls.startsWith('we-picker__card ')) cards.push(node);
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(root);
      return cards.find((card) => JSON.stringify(card).includes(text));
    };
    let tree3 = reopenPicker();
    // 前置：先点选一张视频壁纸把层建出来（上文「无活动壁纸」用例清掉了层），
    // 否则 scene C 是首层、无旧层可淡，手动淡出的断言失去对象。Wall 0 在虚拟
    // 首窗里（窗口第 1 个条目），直接可点。
    const seedCard = findCard(tree3, 'Wall 0');
    assert.ok(seedCard && typeof seedCard.props.onClick === 'function', 'video card (Wall 0) must be clickable');
    seedCard.props.onClick(); // 建首层（existing=null → 本步不淡，正常）
    tree3 = reopenPicker();
    // 场景 C 在窗外（库存第 33 张）—— 分页已退役，窗外条目靠**搜索**收敛进场。
    // 本回调自己的搜索框查找器（这里不共享外层助手作用域）。
    const findSearch = (root) => { let hit = null; (function walkS(n) {
      if (hit) return;
      if (Array.isArray(n)) { n.forEach(walkS); return; }
      if (!n || typeof n !== 'object') return;
      const c = typeof n.props?.className === 'string' ? n.props.className : '';
      if (c.split(/\s+/).includes('we-picker__search')) { hit = n; return; }
      if (Array.isArray(n.children)) n.children.forEach(walkS);
    })(root); return hit; };
    const search3 = findSearch(tree3);
    assert.ok(search3 && typeof search3.props.onInput === 'function', 'search box available for out-of-window cards');
    search3.props.onInput({ target: { value: 'Scene C' } });
    tree3 = reopenPicker();
    const sceneCard = findCard(tree3, 'Scene C');
    assert.ok(sceneCard && typeof sceneCard.props.onClick === 'function', 'scene C card must be clickable');
    findSearch(tree3).props.onInput({ target: { value: '' } });
    reopenPicker();
    const manualPreLayer = document.getElementById('dsh-wallpaper-engine-layer');
    sceneCard.props.onClick(); // 选中场景壁纸 → syncLayers → HEAD 探测
    await new Promise((r) => { setTimeout(r, 20); }); // 等 HEAD 探测的 promise 回来
    // 「画面」section（含 GPU 提示行）在页签内容里，库视图只渲染网格且与页签内容
    // 互斥（页内下钻）→ 选中后退出库视图再断言（退出按钮文案恰为「返回」）。
    const modalClose = findBtn(renderPicker(), '返回');
    assert.ok(modalClose, '库视图应有「返回」按钮');
    modalClose.props.onClick();
    assert.ok(sceneFrameHeadCalls.some((u) => u.includes('/scene-frame/ccc')),
      '选中场景壁纸后必须 HEAD 探测 GPU 帧状态（面板据此提示）');
    // ── 手动切换（非轮换）也是交叉淡化：判据按 weWid 判定（层上 weWid ≠ 当前选择 id →
    //    淡出），而不是只认轮换 commit 置的 pendingRotationFade —— 否则手动点选会硬切，
    //    旧层即拆、下一张的静态帧缓存直接上屏。syncLayers 在 onClick 内同步完成，无需再等待。
    const manualPostLayer = document.getElementById('dsh-wallpaper-engine-layer');
    assert.ok(manualPreLayer && manualPreLayer.dataset.weFading === '1',
      '手动切换：旧壁纸层必须标记 weFading 淡出保留（不得即拆）');
    assert.ok(manualPreLayer.id === '',
      '手动切换：旧层必须让出 LAYER_ID');
    assert.ok(manualPostLayer && manualPostLayer !== manualPreLayer
      && manualPostLayer.className.indexOf('we-layer--switch') !== -1,
      '手动切换：新层必须带 switch 过场类（交叉淡化，不是硬切）');
    assert.ok(manualPostLayer.dataset.weWid === 'c',
      '新层必须记录 weWid（后续重建按它判定是否换壁纸）');
    tree3 = renderPicker(); // 模态框已关：此时渲染的是 tab 面板（含「画面」section）
    // 画面来源三行的门禁：
    // 「出图来源」换的是 CPU 静态帧 → 只在 live 未生效时出现；「实时帧」（GPU 抓帧
    // 的重新截 / 清除 / 微缩预览）与「自定义画面」**不受实时渲染开关影响** —— 那张静帧
    // 正是切换途中与 live 首帧前给用户看的画面，构图不对时必须能立刻重抓。
    assert.ok(JSON.stringify(tree3).includes('出图来源'), '选中场景壁纸后面板应出现「出图来源」行');
    assert.ok(JSON.stringify(tree3).includes('自定义画面'),
      '「自定义画面」行必须可见（live 开着时也要能导入截图）');
    assert.ok(JSON.stringify(tree3).indexOf('出图来源') > JSON.stringify(tree3).indexOf('场景实时渲染'),
      '「出图来源」必须排在「场景实时渲染」开关注下方');
    // ── 实时帧：重新截 + 微缩预览（当前壁纸实时帧） ──
    {
      const gpuText = JSON.stringify(tree3);
      assert.ok(gpuText.includes('"重新截"'), '面板必须给出「重新截」（实时渲染开着时也能重抓当前帧）');
      assert.ok(gpuText.includes('实时帧'), '「实时帧」分组必须存在');
      const shot = (function find(n) {
        if (!n || typeof n !== 'object') return null;
        if (Array.isArray(n)) { for (const c of n) { const r = find(c); if (r) return r; } return null; }
        if (n.type === 'img' && String(n.props && n.props.className).includes('we-picker__frame-shot')) return n;
        if (Array.isArray(n.children)) { for (const c of n.children) { const r = find(c); if (r) return r; } }
        return null;
      })(tree3);
      assert.ok(shot, '槽里有实时帧时必须给出「当前壁纸实时帧」微缩预览');
      assert.ok(String(shot.props.src).indexOf('/scene-frame/ccc') !== -1
        && String(shot.props.src).indexOf('we-prev=') !== -1,
        '预览必须指向层里正在用的那个 scene-frame URL（+ 缓存破坏参数），否则预览与实屏不一致');
      assert.ok(gpuText.includes('2488×1376'),
        '预览旁必须显示实时帧的像素尺寸（宿主 X-WE-GPU-W/H）');
      // 「重新截」在**没有实时渲染**时的行为：给出可读原因，且**不许**动现有缓存。
      const deletesBefore = sceneFrameDeleteCalls.length;
      const recaptureBtn = findBtn(tree3, '重新截');
      assert.ok(recaptureBtn && typeof recaptureBtn.props.onClick === 'function', '「重新截」必须可点');
      recaptureBtn.props.onClick();
      tree3 = renderPicker();
      assert.ok(JSON.stringify(tree3).includes('拿不到实时画面'),
        '没有实时渲染时点「重新截」必须说明原因（而不是静默无事发生）');
      assert.equal(sceneFrameDeleteCalls.length, deletesBefore,
        '没有实时画面时「重新截」不得删除现有缓存（安全顺序：先抓到才清旧）');
      console.log('实时帧：重新截 + 微缩预览: ok');
    }
    assert.equal(animProbeSrcs.length, 0,
      '槽位已有 GPU 帧时不得启动任何 CPU 动画渲染（scene-anim 已删除）');
    // ── 设置页去重：高级页不再有「省电」卡；暂停统一收进播放页「播放与节能」，
    //    「启动时暂停」挪进「实时渲染」卡 ──
    {
      localStorage.setItem('dsh-wallpaper-engine:picker-tab', 'advanced');
      const adv = JSON.stringify(renderPicker());
      assert.ok(!adv.includes('省电') && !adv.includes('最小化/切页时暂停')
        && !adv.includes('使用电池时暂停') && !adv.includes('启动时暂停'),
        '高级页不得再渲染已撤掉的省电卡与旧重复行');
      assert.ok(adv.includes('高级与诊断') && adv.includes('live 诊断日志'), '高级 must host the live 诊断 group');
      localStorage.setItem('dsh-wallpaper-engine:picker-tab', 'effects');
      const eff = JSON.stringify(renderPicker());
      assert.ok(eff.includes('遮挡 / 最小化自动暂停') && eff.includes('使用电池时暂停'),
        '播放页「播放与节能」必须承接全部暂停项（含此前只在省电卡的用电池暂停）');
      assert.ok(eff.includes('实时壁纸播放时停用右栏模糊'), '播放页「播放与节能」必须给出右栏降模糊开关');
      assert.ok(eff.includes('启动时暂停') && eff.includes('实时渲染'),
        '启动时暂停必须改隶播放页「实时渲染」卡，不能再留在系统页');
      assert.ok(!eff.includes('live 诊断日志'), 'live 诊断日志 must not stay in 效果');
      console.log('系统省电卡已撤：暂停归播放与节能、启动时暂停归实时渲染、live 诊断留在高级: ok');
    }
    // ── 接线判据（#349「启动时暂停」）────────────────────────────────────────
    //    ⚠️ 上面那条只证明**渲染器**画得出开关 —— 隔离测试证明不了"线接上了"：
    //    处理器漏进 ctx 时开关照渲染、点了没反应（`onChange` 收到的是 undefined），
    //    而所有渲染判据照样全绿。所以这里直接读源码核对这条线（与 paneWidth 同款防线）。
    {
      // 取文口径：客户端正文族（正文 + src/client/*.js）。onStartPaused 自 2026-11-28 起住
      // src/client/handlers/settings-toggle-handlers.js；按单文件读会让这条判据恒假。
      const cliSrc = clientText();
      const call = cliSrc.match(/renderEffectsTab\(\{([\s\S]*?)\}\)/);
      assert.ok(call, '（前置）找不到 renderEffectsTab 的调用点');
      assert.ok(/\bonStartPaused\b/.test(call[1]),
        '★ `renderEffectsTab` 的 ctx 必须带 `onStartPaused` —— 漏了它，实时渲染卡里的启动开关点了没反应');
      assert.ok(/\bonPauseOnBattery\b/.test(call[1]),
        '★ `renderEffectsTab` 的 ctx 必须带 `onPauseOnBattery` —— 漏了它，用电池暂停搬到播放页后没有处理器');
      assert.ok(/function onStartPaused\(e\) \{ setSetting\("startPaused", e\.target\.checked\)/.test(cliSrc),
        '★ onStartPaused 必须把开关写进 `startPaused` 设置（不是瞬态、不是别的键）');
      // 启动语义：宿主设置落地后（loadPersisted 之后）把播放意图置为暂停，且只在开关为真时动手 ——
      // 少了这条，"开关存下来了但重启照样自动播放"会静默成立。
      assert.ok(/function applyStartPaused\(\) \{[\s\S]{0,400}?selection\.startPaused === true[\s\S]{0,200}?setTransient\("playing", false\)/.test(cliSrc),
        '★ applyStartPaused 必须在 `startPaused === true` 时把播放意图置为暂停');
      console.log('「启动时暂停」接线（ctx 处理器 + 启动语义）: ok');
    }
    const clearBtn = findBtn(tree3, '清除 GPU 帧');
    assert.ok(clearBtn, 'HEAD 报 X-WE-GPU=1 时面板必须给出「清除 GPU 帧」入口');
    // ── P2-L：宿主 500（unlink 失败，权限/占用）时不得当清除成功 ──
    // 分桶后 200 就是清除达成（含"本桶本来就没有"），真失败只剩 500：面板必须
    // 保留入口 + 给出提示，而不是静默显示成功。
    cccClearUnlinkFails = true;
    const probesBeforeFail = animProbeSrcs.length;
    clearBtn.props.onClick();
    await new Promise((r) => { setTimeout(r, 40); });
    tree3 = renderPicker();
    assert.ok(findBtn(tree3, '清除 GPU 帧'),
      'P2-L：宿主 500 时必须保留清除入口（不得当清除成功）');
    assert.ok(JSON.stringify(tree3).includes('清除失败'),
      'P2-L：清除失败必须给出提示，而不是静默显示成功');
    assert.equal(animProbeSrcs.slice(probesBeforeFail).length, 0,
      'P2-L：没真删掉就不能恢复 CPU 渲染（否则与仍在生效的 GPU 帧叠加）');
    cccClearUnlinkFails = false;
    const clearBtn2 = findBtn(renderPicker(), '清除 GPU 帧');
    assert.ok(clearBtn2, 'P2-L：失败后必须还能重试清除');
    clearBtn2.props.onClick();
    await new Promise((r) => { setTimeout(r, 40); }); // 等 DELETE + 清除后的 HEAD 判据回来
    assert.ok(sceneFrameDeleteCalls.some((u) => u.includes('/scene-frame-cache/ccc')),
      '点击清除必须 DELETE /scene-frame-cache/<token>');
    tree3 = renderPicker();
    assert.ok(!findBtn(tree3, '清除 GPU 帧'), '清除成功后提示行必须消失');
    // 目标形态：场景动画只保留 WebWallGL live 一条路线，回退链是
    // MP4 → 静态帧 → 单张大图 → 内嵌图；**没有 CPU 动画渲染**。清除 GPU 抓帧后画面回落
    // 静态帧链即可，不得启动分钟级的 CPU 渲染。
    assert.equal(animProbeSrcs.length, 0,
      '清除 GPU 帧后不得启动 CPU scene-anim 渲染（该路线已删除）');
    console.log('GPU 帧提示 + 清除入口链路: ok');
    console.log('GPU 帧优先于静态帧（清除后回落静态帧链，不再有 CPU 渲染）: ok');

    // ── CPU 动画渲染：源码里**钉死**这条路线不存在 ────────────────────────
    // 目标形态：场景动画只保留 WebWallGL live 一条路线，回退链是
    // MP4 → 静态帧 → 单张大图 → 内嵌图；**没有 CPU 动画渲染**（那种路线是分钟级 CPU 渲染，
    // 且会把 live 抓帧的静帧覆盖掉）。下面把它那一族入口逐个钉死：这些名字一旦回到源码，
    // 就说明这条路线被接了回来（点帧率档位重渲染、产物上屏、被 GPU 帧门禁挡住，一并失效）。
    for (const [what, needle] of [
      ['queueSceneAnimUpgrade', 'queueSceneAnimUpgrade'],
      ['maybeQueueSceneAnimUpgrade', 'maybeQueueSceneAnimUpgrade'],
      ['cancelSceneAnimUpgrade', 'cancelSceneAnimUpgrade'],
      ['/scene-anim 路由', '/scene-anim/'],
      ['sceneAnimProgress 状态', 'sceneAnimProgress'],
      ['betaSceneAnim 开关', 'betaSceneAnim'],
    ]) {
      assert.ok(!code.includes(needle), 'CPU 动画渲染路线已删除，不得复活：' + what);
    }


    // ⑤ 抓帧回填落地必须校验「发起时那张壁纸」，不得把状态记到当前壁纸头上。
    assert.ok(code.includes('if (String(selection.id || "") !== backfillWid) return;'),
      'GPU 抓帧回填落地必须校验壁纸身份（否则切走后会给新壁纸误标「已有 GPU 帧」）');

    // ⑤b 抓帧回填必须校验存帧**面积**（单主帧升级制），不只是「槽位有没有帧」：
    // 主帧比当前画布小 ⇒ cover 放大发糊；主帧更大 ⇒ 缩小显示无损失，保留。判据
    // 来自宿主的 X-WE-GPU-W/H（读 PNG 的 IHDR），升级规则"只升不降"，宿主 PUT
    // 侧另有一道面积守卫（frame-smaller 409）兜底竞态。
    assert.ok(code.includes('GPU_FRAME_AREA_TOL') && code.includes('"x-we-gpu-w"') && code.includes('"x-we-gpu-h"'),
      'GPU 抓帧回填必须校验主帧面积（偏小 → 升级重抓），行为级见 live-frame-backfill-smoke 的 G/H/I/J');

    // ⑤c 两条渐变链路的时长必须各自与常量同步（独立常量，不合并）：
    // - 轮换/手动切壁纸的过场（.we-layer--switch）= 类型基准 × 速度档；其中
    //   「交叉淡化」的基准直接引用 ROTATION_FADE_MS（1800ms），所以这两者对齐由
    //   SWITCH_TRANSITIONS 保证（下面按源码断言），CSS 只认内联 --we-switch-ms；
    // - GPU 静帧 → live 首帧（.we-live-iframe）= LIVE_FIRST_FADE_MS（1800ms）：
    //   手动切换壁纸时「静帧 → 实时画面」的缓慢过渡正是这条腿。0.8s 短窗口
    //   实测过渡太急，按用户明确要求回到与轮换同口径的 1.8s。
    const liveIframeCss = code.match(/\.we-layer \.we-live-iframe\s*\{[^}]*\}/);
    assert.ok(code.includes('ROTATION_FADE_MS = 1800') && code.includes('LIVE_FIRST_FADE_MS = 1800')
      && liveIframeCss && /transition:\s*opacity 1\.8s ease/.test(liveIframeCss[0]),
      '渐变时长必须与常量同步（live 首帧=LIVE_FIRST_FADE_MS 1.8s），改常量时同步 CSS');
    // 过场：时长由内联 --we-switch-ms 驱动（类型基准 × 速度档），CSS 侧三属性都读它 ——
    // 既保证「改基准只动一处」，也避免再出现「常量改了 CSS 忘改」的漂移。
    const switchCss = code.match(/\.we-layer--switch\s*\{[^}]*\}/);
    assert.ok(switchCss
      && ['transform', 'opacity', 'clip-path'].every((pv) =>
        new RegExp(pv + '\\s+var\\(--we-switch-ms').test(switchCss[0])),
      '过场必须只动 transform / opacity / clip-path，且时长统一取 --we-switch-ms（合成器友好 + 单一真源）');
    // i18n 之后 label 是 getter（`get label() { return weT("交叉淡化"); }`）——文案必须在
    // **渲染期**求值，不能在模块加载时冻结。判据因此改成"**只取 fade 这一条**对账"：
    // 它必须引用 ROTATION_FADE_MS、且**不得**出现 `ms: <数字>`（写死 1800 就会被判红）。
    // 不能再用 `[^}]*` 切条目：getter 体里自带 `}`，会把条目切在半路（判据静默失真）。
    const fadeFrom = code.indexOf('{ id: "fade"');
    const fadeNext = fadeFrom < 0 ? -1 : code.indexOf('{ id: "', fadeFrom + 4);
    const fadeEntry = fadeFrom >= 0 && fadeNext > fadeFrom ? code.slice(fadeFrom, fadeNext) : '';
    assert.ok(fadeEntry.includes('ms: ROTATION_FADE_MS') && !/ms: \d/.test(fadeEntry),
      '「交叉淡化」的基准必须直接引用 ROTATION_FADE_MS（不写死 1800）');

    // ⑤d 设置键**两端一致**（#106 那类「宿主白名单漏键 → 客户端设置被静默丢弃」的漂移）。
    // "从两边源码文本里抠键名"这条路不可行：两侧都改为**派生**（唯一真源
    // lib/settings-schema.js），源码里没有手写键列表可抠，而且抠名字也证明不了
    // "宿主真的会接受"。所以改判 ①键集派生 ②结构上必须委托 ③**行为**逐键与 golden 一致。
    {
      // 取文口径：客户端正文族（正文 + src/client/*.js 助手模块）—— 处理器搬出正文后，
      // 按单文件读会让"持久化直写必须与落盘配对"扫不到它们（漏判），也会把豁免名单判成空转。
      const src = clientText();
      const persistSrc = readFileSync(new URL('../src/settings/persistence.js', import.meta.url), 'utf8');
      const host = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8');
      const schemaMod = await import(new URL('../lib/settings-schema.js', import.meta.url).href);
      const { sanitizeFromSchema, serializeSettings, CLIENT_ONLY, DEFAULTS_ONLY, KINDS, DEFAULTS } = schemaMod;

      const persisted = Object.keys(serializeSettings({}));
      const clientSan = Object.keys(sanitizeFromSchema({}, 'client'));
      const hostSan = Object.keys(sanitizeFromSchema({}, 'host'));

      // ① 键集恒等式（全部派生，无手写清单）
      assert.deepEqual(persisted.slice().sort(), clientSan.slice().sort(),
        '持久化白名单必须与客户端 sanitize 键集完全相同');
      assert.deepEqual(hostSan.slice().sort(),
        clientSan.filter((k) => !CLIENT_ONLY.includes(k)).sort(),
        '宿主接受的键集 = 客户端键集 − CLIENT_ONLY');
      for (const k of CLIENT_ONLY) {
        assert.ok(clientSan.includes(k) && !hostSan.includes(k), 'CLIENT_ONLY 必须只存在于客户端：' + k);
      }
      for (const k of DEFAULTS_ONLY) {
        assert.ok(!clientSan.includes(k) && !hostSan.includes(k) && k in DEFAULTS,
          'DEFAULTS_ONLY 必须只在默认值里：' + k);
      }
      assert.ok(clientSan.includes('id') && hostSan.includes('id') && !('id' in DEFAULTS),
        'id 必须在两侧白名单里但不在 DEFAULTS 里（它是选中项，不是设置项）');

      // ①b F3 阶段 2：六个字体键**不在** settings 的持久化白名单里 —— 它们的值住
      //    `fontsets/<id>.json`（客户端通道见 src/settings/fontset-store.js，宿主侧见 lib/routes/fontsets.js）。
      //    与下面的 golden 夹具互为印证：这些键一旦回到白名单，宿主输出就会多出它们、夹具当场漂移。
      //    kind 元数据与默认值**仍须在册**：`sanitizeFontset` 按 `KINDS` 的 kind 消毒、按 `DEFAULTS` 兜底。
      const FONT_KEYS = ['themeColors', 'themeDarkSeparate', 'themeSize', 'themeWeight', 'themeFamily', 'globalFamily', 'componentFonts'];
      assert.deepEqual(FONT_KEYS.filter((k) => persisted.includes(k) || hostSan.includes(k)), [],
        '字体值自 F3 起住字体集文件，不得回到 settings 白名单');
      assert.ok(FONT_KEYS.every((k) => k in KINDS && k in DEFAULTS),
        '字体键的 kind 元数据与默认值仍须在 schema 里（sanitizeFontset 用）');

      // ①c `DEFAULTS_ONLY` 键**不得经落盘通道写**。三条入口的分工是：`setSetting` / `setFontValues`
      //    = 改设置**并落盘**，`setTransient` = 改瞬态字段、不落盘。一个不在持久化白名单里的键走
      //    `setSetting` ⇒ 白跑一次 debounce + 一次多余的宿主 PUT，而且**读起来像它会持久化**
      //    （实测一处：`onFontResetAll` 里写 `fontAdvanced`）。
      //    ⚠️ 判据**只禁落盘通道**，不禁裸直写：`media-prep.js` 的 `applySelection` 是**整批直写后
      //    一次 persist**（`type` / `blockedNote` / `sceneVideo` … 同型），禁裸写会逼出任意豁免。
      //    扫描面 = **产物**（= 全部内联模块的正文 ⇒ 不可能漏调用方，也不需要维护"可能是调用方的
      //    文件"清单 —— 清单漏一个文件，判据在那个文件上就恒真）。键集从 `DEFAULTS_ONLY` 派生。
      //    注释先剥掉（共享的字符串感知实现，见 test/tools/js-text.mjs）：`setTransient` 那条
      //    契约注释里正好点名了这些键。
      const persistingWritesOf = (text) => {
        const t = stripComments(text);
        return DEFAULTS_ONLY.filter((k) =>
          new RegExp('setSetting\\(\\s*[\'"]' + k + '[\'"]').test(t)
          || new RegExp('setFontValues\\(\\s*\\{[^}]*\\b' + k + '\\s*:').test(t));
      };
      assert.deepEqual(persistingWritesOf(code), [],
        'DEFAULTS_ONLY 键不得经落盘通道（setSetting / setFontValues）写：'
        + persistingWritesOf(code).join(', '));
      assert.deepEqual(persistingWritesOf('setSetting("fontAdvanced", false);'), ['fontAdvanced'],
        'negative control: 经落盘通道写仅默认值键会被判出');
      assert.deepEqual(persistingWritesOf('setFontValues({ themeTypeOnly: 1 });'), ['themeTypeOnly'],
        'negative control: 字体值入口写仅默认值键同样会被判出');
      assert.deepEqual(persistingWritesOf(
        'setTransient("fontAdvanced", false);\n// setSetting("fontAdvanced", x)\n/* setSetting("themeTypeOnly", y) */'),
      [], 'positive control: setTransient 本身、以及注释里的写法都不算（判据不是恒真）');

      // ①d `src/client.js` 里**非持久化字段**必须经 `setTransient` 改（契约的第三条入口）。
      //    口径由实现派生、**不维护字段清单**：持久化白名单 = `persisted`（`serializeSettings` 带的键），
      //    再排除 `id`（由 settings blob 顶层携带）与 `FONT_KEYS`（走字体集通道）⇒ 其余字段只在内存里
      //    活着，对它们落盘没有意义，裸直写 `selection.x = v` 等于绕过了"唯一入口"那句话。
      //    扫描面 = `src/client.js`：它是 store 的**属主**，三个入口都在这里。其它模块手上只有
      //    `selection`（没有入口可调）⇒ 它们的直写不在本条范围内，由 ①e 的上界棘轮盯着。
      const transientBareWrites = (text) => {
        const code = stripComments(text);
        const out = [];
        for (const m of code.matchAll(/(?<![\w.$])selection\.([\w$]+)\s*=(?!=)/g)) {
          const k = m[1];
          if (persisted.includes(k) || k === 'id' || FONT_KEYS.includes(k)) continue;
          out.push(k);
        }
        return out;
      };
      assert.deepEqual(transientBareWrites(src), [],
        'client.js 里非持久化字段必须经 setTransient 写，不得裸直写：' + transientBareWrites(src).join(', '));
      assert.deepEqual(transientBareWrites('selection.uploading = true;'), ['uploading'],
        'negative control: 瞬态字段裸直写会被判出');
      assert.deepEqual(transientBareWrites('selection.videoVolume = 0.5;'), [],
        'positive control: 持久化字段的直写不算（那条通道归 setSetting / ①c 管）');
      assert.deepEqual(transientBareWrites('setTransient("uploading", true);'), [],
        'positive control: 经 setTransient 写不算（判据不是恒真）');
      assert.deepEqual(transientBareWrites('// selection.uploading = true;'), [],
        'positive control: 注释里的写法不算（先剥注释）');
      assert.deepEqual(transientBareWrites('wrapper.selection.uploading = true;'), [],
        'positive control: 别的对象的同名字段不算（按 `selection.` 收口）');

      // ①e 上界棘轮：**其它模块**里对"已知瞬态字段"的裸直写（它们没有入口可调）。
      //    "已知瞬态字段" = 本仓任何 `setTransient("…")` 点过名的字段（派生，不手写清单）。
      //    ⚠️ 这 11 处**不是"孤立瞬态写入"**：读过一遍，是三类型路径，裸写是它们的**形态**而不是疏忽 ——
      //      · `src/media-prep.js` ×6 —— **整批应用**（`applySelection` 一族：写一批字段后一次
      //        `persistSelection()`；同一批里还有持久化字段与 `type` / `id` 等）；
      //      · `src/live-layer.js` ×2 —— `syncLayers` 内部，**本次渲染正由 emit 驱动**（源码注释写明
      //        "这里不 emit：本次 syncLayers 正是由 emit 驱动的"）；
      //      · `src/effects.js` ×3 —— **卸载清理**（禁用 / HMR 后不留上一张壁纸的播放态）。
      //      · `src/settings/preset-store.js` ×1 —— 通道失败文案的唯一写点（`setPresetError` 助手：
      //        清单 / 应用 / 保存 / 删除四条路的失败与清空都汇到它，写点收口是一处 ——
      //         引入玻璃预设时按本棘轮要求归的类）。
      //      给它们注入入口是**仪式**而不是收口（"禁裸写会逼出任意豁免"那条注记就是这个意思）⇒ 这条
      //      棘轮的作用是**不许变多**：新增一处即红，由人判定它属于哪一类，并顺手把上界按实测下调。
      //
      //    ⚠️ **扫描面必须从 `INLINE_MODULES` 派生**（原先写的是 `readdirSync('../src/')` +
      //      `.filter(f => f.endsWith('.js'))`）：那条路径**按目录项名判扩展名**，而目录项名不以
      //      `.js` 结尾 ⇒ **`src/font/` 整个目录隐式脱出判据**（实测），且 `lib/settings-schema.js`
      //      这个"两侧共用内核"从来没被扫过。这正是 DEV-GUIDE §4.7 约定 4 禁止的形状 ——
      //      手工清单漏一行，那个文件**静默失去覆盖**。所以扫描面取**真源**：构建脚本里被内联的每一个文件。
      const REMAINING_CROSS_MODULE_MAX = 12;
      const repoRoot = new URL('../', import.meta.url);
      /** 被内联进 bundle 的每一个文件（真源 = 构建脚本的 INLINE_MODULES）。 */
      const inlineModules = (() => {
        const region = readFileSync(new URL('scripts/build-client.mjs', repoRoot), 'utf8')
          .match(/const INLINE_MODULES = \[([\s\S]*?)\n\];/);
        return region ? [...region[1].matchAll(/file:\s*['"]([^'"]+)['"]/g)].map((m) => m[1]) : [];
      })();
      // `src/client.js` **不在** INLINE_MODULES 里 —— 它是正文，构建脚本单独读它。
      // 漏掉它 = 瞬态字段的域几乎为空（实测：只剩 4 个），判据当场失效。
      const CLIENT_BODY = 'src/client.js';
      const scannedModules = [CLIENT_BODY, ...inlineModules.filter((f) => f !== CLIENT_BODY)];
      const moduleTextOf = (f) => readFileSync(new URL(f, repoRoot), 'utf8');
      // 覆盖面地板：与扫描逻辑**无关**的绝对数（解析器静默返回空表 / 清单被删空时，下面每条都会空转）。
      const SCAN_FLOOR = { modules: 20, subdirModules: 3, transient: 20 };
      assert.ok(inlineModules.length >= SCAN_FLOOR.modules,
        '覆盖面：INLINE_MODULES 解析出 ≥' + SCAN_FLOOR.modules + ' 项（防解析器返回空表）—— 得 ' + inlineModules.length);
      assert.ok(scannedModules.includes(CLIENT_BODY),
        '覆盖面：扫描面必须含正文 ' + CLIENT_BODY + '（它不在 INLINE_MODULES 里，漏掉它瞬态域会空）');
      assert.ok(inlineModules.includes('lib/settings-schema.js'),
        '覆盖面：扫描面必须含"两侧共用内核" lib/settings-schema.js');
      assert.ok(scannedModules.filter((f) => /^src\/[^/]+\//.test(f)).length >= SCAN_FLOOR.subdirModules,
        '覆盖面：扫描面含 ≥' + SCAN_FLOOR.subdirModules + ' 个 src/ **子目录**里的模块（' +
        '原先的 readdirSync 写法在这里恒为 0，正是本判据要防的回归）');
      assert.ok(scannedModules.every((f) => { try { return readFileSync(new URL(f, repoRoot), 'utf8').length > 0; } catch { return false; } }),
        '登记的每个 file 都能读到');
      // 负对照（合成输入 → 同一个判据）：合成清单里放一个 src/ 子目录模块，覆盖面断言必须认出来。
      const subdirsOf = (list) => list.filter((f) => /^src\/[^/]+\//.test(f));
      assert.ok(subdirsOf(['src/font/synthetic.js']).length === 1 && subdirsOf(['src/top.js']).length === 0,
        '负对照：覆盖面地板认得出 src/ 子目录模块（不是恒真）');
      const knownTransient = new Set();
      for (const f of scannedModules) {
        const t = stripComments(moduleTextOf(f));
        for (const m of t.matchAll(/setTransient\(\s*['"]([\w$]+)['"]/g)) knownTransient.add(m[1]);
      }
      assert.ok(knownTransient.size >= SCAN_FLOOR.transient,
        '覆盖面：瞬态字段域 ≥' + SCAN_FLOOR.transient + ' 个（它派生自 setTransient 的调用点，' +
        '只在 client.js 里 —— 实测漏掉正文后会缩到 4）—— 得 ' + knownTransient.size);
      const crossModule = [];
      for (const f of scannedModules) {
        if (f === CLIENT_BODY) continue;
        const t = stripComments(moduleTextOf(f));
        for (const m of t.matchAll(/(?<![\w.$])selection\.([\w$]+)\s*=(?!=)/g)) {
          if (knownTransient.has(m[1])) crossModule.push(f + ':' + m[1]);
        }
      }
      assert.ok(crossModule.length <= REMAINING_CROSS_MODULE_MAX,
        'client.js 之外对已知瞬态字段的裸直写只许下降（上界 ' + REMAINING_CROSS_MODULE_MAX + '）：'
        + crossModule.length + ' 处 → ' + crossModule.join(', '));
      assert.ok(crossModule.length > 0 || REMAINING_CROSS_MODULE_MAX === 0,
        '棘轮空转：上界还有余量却没有直写可收 ⇒ 该把上界下调');
      // 回归探针：把合成内容写进一个**真实存在的**子目录模块，同一条判据必须报出来
      // （原先的扫描面在这个探针上会得到 0 ⇒ 探针就能证明"洞已被堵上"）。
      const injected = { file: 'src/font/apply.js', text: 'selection.uploading = true;\n' };
      const probeHits = [...stripComments(injected.text).matchAll(/(?<![\w.$])selection\.([\w$]+)\s*=(?!=)/g)]
        .filter((m) => knownTransient.has(m[1]));
      assert.equal(probeHits.length, 1,
        '回归探针：写进 src/font/（子目录）模块的瞬态直写必须被扫描面覆盖（得 ' + probeHits.length + '）');

      // ①e-2 **其余直写必须可枚举**（原先是"不可见的第三类"）。
      //    为什么需要：瞬态字段是**派生**的（`setTransient("…")` 的点名），于是任何一个
      //    **模块内部持有、不进设置也不进瞬态**的字段（`transcodeState` / `mediaInfo` /
      //    `fontSetError` …）都在判据视野之外 —— 实测 111 处、23 个字段、覆盖 6 个模块，
      //    而"这个字段归谁负责"只能靠通读代码回答。这不是"禁止直写"（那会逼出任意豁免，
      //    见上面那条警示），而是**把看不见的第三类变成一张可枚举、可复核、只许缩小的表**。
      //    ⚠️ 表里每一行的 `why` 是**人写下的理由**，判据只保证它非空 —— 判断仍归人。
      const UNREGISTERED_DIRECT_WRITES = {
        'src/effects.js': {
          why: '卸载清理（禁用 / HMR 后不留上一张壁纸的播放态）；无 emit 是刻意的 —— 这一路径本身就是"把屏上痕迹收干净"',
          fields: ['sceneAudioUrl', 'sceneHasAudio'],
        },
        'src/settings/fontset-store.js': {
          why: '字体集通道内部的加载态/错误文案/清单；面板经 client.js 的渲染期读取消费（不是每次改动都 emit）',
          fields: ['fontSetActive', 'fontSetError', 'fontSets'],
        },
        'src/settings/preset-store.js': {
          why: '玻璃预设通道内部的清单投影（活跃清单；已删除的出厂不回来，无隐藏形态）；错误文案已收口到 setPresetError 单写点（verify-client ①e 棘轮）',
          fields: ['glassPresets'],
        },        'src/live-layer.js': {
          why: '实时看护的会话内标志：组装点（syncLayers 收尾那一跳）也会直写它，故与看护域两处分别登记（登记表按「哪个文件真的写了」记账）',
          fields: ['sceneLiveActive'],
        },
        'src/live-layer/watch.js': {
          why: '实时看护的会话内标志；该字段的直写随实时管线的看护域搬进本模块（入口仍是 `startLiveWatch` / `stopLiveWatch`）',
          fields: ['sceneLiveActive'],
        },
        'src/media-prep.js': {
          why: '**整批应用**：`applySelection` 一族写一批字段后一次 `persistSelection()` / 一次 emit，逐个注入入口是仪式',
          fields: ['liveFrame', 'mediaExt', 'mediaInfo', 'previewUrl', 'propsUrl', 'sceneAudioUrl',
            'sceneFrameUrl', 'sceneHasAudio', 'sceneLiveActive', 'sceneLiveSrc', 'sceneVideo',
            'schemeColor', 'slideIntervalMs', 'slidesUrl', 'transcodeState', 'type', 'webLiveSrc'],
        },
        'src/settings/persistence.js': {
          why: '启动加载期的一次性赋值（宿主→本地合并的结果），随后由调用方 emit',
          fields: ['hostLoaded', 'sidebarPresent'],
        },
        'src/settings/system-fonts.js': {
          why: '本机字体清单通道的瞬态（不落盘、不进字体集）：清单 / 在途 / 失败文案 / 取得时刻'
            + '由 ensureSystemFonts 的取数生命周期写入，面板渲染期读取（client.js selection 初始化处有同段注释）',
          fields: ['systemFonts', 'systemFontsApproximate', 'systemFontsAt', 'systemFontsError', 'systemFontsLoading'],
        },
        'src/wallpaper/video-layer.js': {
          why: '视频通道拥有这三个字段的写入权（client.js 那段注释写明）；进度由 /transcode-progress 轮询驱动，'
            + '源码在 syncLayers 内部明确标注 "no emit() here"',
          fields: ['mediaInfo', 'transcodeProgress', 'transcodeReady', 'transcodeState'],
        },
      };
      // 判据（派生，不手写字段清单）：一个模块里"既不在持久化白名单、也不被 setTransient 点名"的字段。
      // 正判据与负对照**调同一个函数**（§4.7 约定 5）—— 负对照喂的是合成源码文本。
      const unregisteredFieldsIn = (srcText, persistedKeys, transientKeys) => [...new Set(
        [...stripComments(srcText).matchAll(/(?<![\w.$])selection\.([\w$]+)\s*=(?!=)/g)]
          .map((m) => m[1])
          .filter((k) => !persistedKeys.has(k) && !transientKeys.has(k)),
      )].sort();
      const persistedSet = new Set(persisted);
      const outside = [...new Set(scannedModules
        .map((f) => [f, f === CLIENT_BODY ? [] : unregisteredFieldsIn(moduleTextOf(f), persistedSet, knownTransient)])
        .flatMap(([f, ks]) => ks.map((k) => f + ':' + k)))].sort();
      const registered = new Set(Object.entries(UNREGISTERED_DIRECT_WRITES)
        .flatMap(([f, e]) => e.fields.map((k) => f + ':' + k)));
      const unknown = outside.filter((x) => !registered.has(x));
      assert.deepEqual(unknown, [],
        '这两类之外的字段直写必须登记进 UNREGISTERED_DIRECT_WRITES（新字段 = 一次可见的改动）：'
        + unknown.join(', '));
      // 只许缩小：表里的每一项都必须在源码里真实命中（否则该删）
      const stale = [...registered].filter((x) => !outside.includes(x));
      assert.deepEqual(stale, [], '登记表不空转（这些条目已无对应直写，该删）：' + stale.join(', '));
      // 每一条都要有书面理由（判据只保证"有人写过"，判断归人）
      const noReason = Object.entries(UNREGISTERED_DIRECT_WRITES)
        .filter(([, e]) => !e.why || e.why.trim().length < 10).map(([f]) => f);
      assert.deepEqual(noReason, [], '登记表每一项都要有非空的 why（人写下的理由）：' + noReason.join(', '));
      // 负对照：同一条判据对合成源码必须报出新字段；已登记的与两类已知字段都不许被报出
      assert.deepEqual(
        unregisteredFieldsIn('selection.brandNew = 1;', persistedSet, knownTransient), ['brandNew'],
        '负对照：未登记的字段会被同一条判据报出');
      assert.deepEqual(
        unregisteredFieldsIn('selection.fontSetError = 1;\nselection.uploading = 2;\nselection.volume = 3;',
          new Set(['volume']), new Set(['uploading'])), ['fontSetError'],
        '正/负对照：持久化与瞬态两类都不算"未登记"，只有第三类算');
      assert.deepEqual(unregisteredFieldsIn('// selection.ghost = 1;', persistedSet, knownTransient), [],
        'positive control: 注释里的写法不算（判据先剥注释）');
      // 覆盖面：登记表非空（否则上面的"零 unknown"会在空表上恒真）
      assert.ok(registered.size >= 10, '覆盖面：登记表 ≥10 项（防表被清空后判据空转）—— 得 ' + registered.size);

      // ①f **令牌动作总是通知**（`armConfirm` / `disarmConfirm` 都不得"没变就早返回"）。
      //    为什么：这两个函数经常被拿来**顶替一句 `emit()`**（"换上下文 ⇒ 顺手清令牌"、收起子分支…）
      //    —— 一旦"本来就没有令牌"时静默返回，那条路径就**丢了重渲染**：视图停在上一个状态，直到
      //    用户碰了别的控件才把两次变化一起兑现（实测：收起「字体集预设」时开关不动、再点别的按钮
      //    才连带收起）。多一次幂等重渲比丢一次重渲便宜得多 ⇒ 不做"没变就不发"的优化。
      //    判据只看"`emit()` 之前有没有 `return`"（`emit(); return;` 这种收尾不算缺陷）。
      const notifiesEveryTime = (text, name) => {
        const m = stripComments(String(text)).match(new RegExp('const ' + name + ' = \\([^)]*\\) => \\{([\\s\\S]*?)\\}'));
        if (!m) return false;
        const at = m[1].search(/\bemit\(\)/);
        if (at < 0) return false;
        return !/\breturn\b/.test(m[1].slice(0, at));
      };
      assert.ok(notifiesEveryTime(src, 'armConfirm') && notifiesEveryTime(src, 'disarmConfirm'),
        'armConfirm / disarmConfirm 必须每次都 emit（不得早返回）—— 它们常被用来顶替 emit()');
      assert.ok(notifiesEveryTime('const disarmConfirm = () => { y(); emit(); };', 'disarmConfirm') === true,
        'positive control: 总是通知的实现不算（判据不是恒真）');
      assert.ok(notifiesEveryTime('const disarmConfirm = () => { if (!x) return; y(); emit(); };', 'disarmConfirm') === false,
        'negative control: "没变就早返回"的令牌动作会被判出');
      assert.ok(notifiesEveryTime('const disarmConfirm = () => { if (!x) return; };', 'disarmConfirm') === false,
        'negative control: 早返回且不通知的令牌动作同样被判出');
      // 配套：那条收起分支**走的是 `disarmConfirm()`**（于是继承上面的通知义务）。
      // 窗口取 800 字符 —— 只圈住同一个处理器内部，跨处理器不会误配。
      const closePathGoesThroughToken = (text) =>
        /onOpen:[\s\S]{0,800}?else disarmConfirm\(\);/.test(stripComments(String(text)));
      assert.ok(closePathGoesThroughToken(src),
        '「字体集预设」的收起分支必须调 disarmConfirm()（否则上面那条与这条路径无关）');
      assert.ok(closePathGoesThroughToken('onOpen: (v) => { if (v) busy(x); else disarmConfirm(); },') === true,
        'positive control: 走令牌动作的收起分支不算（判据不是恒真）');
      assert.ok(closePathGoesThroughToken('onOpen: (v) => { if (v) busy(x); else { /* 什么也不做 */ } },') === false,
        'negative control: 收起分支不走令牌动作会被判出');

      // ①g **持久化字段的直写必须与落盘配对**（"改了不生效 / 刷新后回退"那一类）。
      //    口径：扫 `src/client.js` 的实现面，对每个**持久化白名单里**的字段的 `selection.x = …`
      //    直写，要求它**所在的函数体**里有 `persistSelection()` 或 `setSetting(`（后者内部会落盘）。
      //    ⚠️ 函数级判据看不见"调用点落盘" ⇒ 那份豁免是**显式且只许缩小**的，每条写明为什么安全，
      //    并且判据会检查它不空转（名单里的函数必须真的还在源码里，否则该删）。
      const PERSIST_ELSEWHERE = {
        seedGroupsFromPlaylists: '唯一调用点在读缓存后首次播种，紧随其后就是 persistSelection()',
        setCustomFrameLocal: '两个调用点（onCustomFrameFile / onClearCustomFrame）在各自分支里都落盘 —— '
          + '导入那支走 setSetting("url", …)，无 sceneFrameUrl 时走 else persistSelection()',
      };
      /** 第 at 行（0 基）所在的函数体；找不到函数返回 null。 */
      const fnBodyAt = (ls, at) => {
        let owner = null;
        for (let i = 0; i <= at && i < ls.length; i++) {
          const m = /^(\s*)(?:function\s+([\w$]+)|const\s+([\w$]+)\s*=\s*(?:async\s*)?\()/.exec(ls[i]);
          if (m) owner = { name: m[2] || m[3], start: i, indent: m[1].length };
        }
        if (!owner) return null;
        for (let i = at + 1; i < ls.length; i++) {
          if (/^\s*\}/.test(ls[i]) && (ls[i].match(/^\s*/)[0] || '').length === owner.indent) {
            return { name: owner.name, body: ls.slice(owner.start, i + 1).join('\n') };
          }
        }
        return { name: owner.name, body: ls.slice(owner.start).join('\n') };
      };
      /** 判据（正/负对照共用）：返回"没和落盘配对"的 `字段@函数:L行` 清单。 */
      const unpairedPersistedWrites = (text, exempt = []) => {
        const ls = stripComments(String(text)).split('\n');
        const out = [];
        ls.forEach((line, i) => {
          if (/function (setSetting|setTransient)\(field, value\)/.test(line)) return;
          for (const m of line.matchAll(/(?<![\w.$])selection\.([\w$]+)\s*=(?!=)/g)) {
            if (!persisted.includes(m[1])) continue;
            const hit = fnBodyAt(ls, i);
            if (hit && exempt.includes(hit.name)) continue;
            const paired = Boolean(hit) && (/persistSelection\(\)/.test(hit.body) || /setSetting\(/.test(hit.body));
            if (!paired) out.push(m[1] + '@' + (hit ? hit.name : '(无函数)') + ':L' + (i + 1));
          }
        });
        return out;
      };
      const unpaired = unpairedPersistedWrites(src, Object.keys(PERSIST_ELSEWHERE));
      assert.deepEqual(unpaired, [],
        '持久化字段的直写必须与落盘配对；未配对：' + unpaired.join(', '));
      const staleExempt = Object.keys(PERSIST_ELSEWHERE)
        .filter((n) => !new RegExp('(?:function\\s+' + n + '\\b|const\\s+' + n + '\\s*=)').test(stripComments(src)));
      assert.deepEqual(staleExempt, [], 'PERSIST_ELSEWHERE 里已不存在的函数该删：' + staleExempt.join(', '));
      assert.deepEqual(
        unpairedPersistedWrites('function f() { selection.videoVolume = 1; }\n'), ['videoVolume@f:L1'],
        'negative control: 未配对的持久化字段直写会被判出');
      assert.deepEqual(
        unpairedPersistedWrites('function f() { selection.videoVolume = 1; persistSelection(); }\n'), [],
        'positive control: 同一函数里落了盘 ⇒ 不算（判据不是恒真）');
      assert.deepEqual(
        unpairedPersistedWrites('function f() { selection.videoVolume = 1; setSetting("x", 1); }\n'), [],
        'positive control: `setSetting(` 同函数也算落盘（它内部会 persist）');
      assert.deepEqual(
        unpairedPersistedWrites('function f() { selection.uploading = true; }\n'), [],
        'positive control: 瞬态字段不归这条判据（那是 ①d 的范围）');
      assert.deepEqual(
        unpairedPersistedWrites('function f() { selection.videoVolume = 1; }\n', ['f']), [],
        'positive control: 豁免名单里的函数不算（豁免生效）');

      // ①h **面板处理器不得"写了 store 却没有任何能通知的动作"**（横向排查的产物）。
      //    判据：先把"能通知的名字"按**传递闭包**算出来（种子 = `emit` + 下面四个显式列出的助手，
      //    再反复把"体内调用了闭包里某个名字"的本地定义并进来）；然后对每个**处理器形态**
      //    （`onXxx:` / `onXxx =` / `setXxx` / `changeXxx` / `toggleXxx`）且**写了 store** 的定义，
      //    要求它体内调用闭包里的任意名字。
      //    ⚠️ 已知边界：这是**处理器级**判据 —— "同一处理器里某一支通知、另一支不通知"它看不出
      //    （收起「字体集预设」那个缺陷正是那一形态）；那一形态由 ①f 的机制契约兜住（令牌动作总是
      //    通知 + 收起分支必须走它）。本条的职责是拦住"**整个处理器**都不会通知"这一类。
      //    扫描面**派生**自构建脚本的 `INLINE_MODULES`（= 真正被内联进产物的那些模块），**不硬编码
      //    文件名**：新增一个模块（实测形状：上游带来的 `src/theme-follow.js`，它落在旧扫描面之外）
      //    时自动进面 —— 否则"处理器必须通知"这条判据对新模块**静默失效**，正是它要防的那类失效。
      const inlineFiles = [...readFileSync(new URL('../scripts/build-client.mjs', import.meta.url), 'utf8')
        .matchAll(/file:\s*'([^']+)'/g)].map((m) => m[1]);
      const panelSrcs = [...new Set(['src/client.js', ...inlineFiles])]
        .map((f) => { try { return readFileSync(new URL('../' + f, import.meta.url), 'utf8'); } catch { return ''; } });
      const defRe = DEF; // 定义形态正则与 branch-notify 共用：形态只许定义一次，各抄一份会在补齐时分叉
      const defsOf = (text) => {
        const ls = stripComments(String(text)).split('\n');
        const out = [];
        ls.forEach((l, i) => {
          const m = defRe.exec(l);
          if (!m) return;
          const name = defName(m);
          // ⚠️ 单行定义（`const onX = (v) => { … };`）必须就地收尾：否则会一路吞掉**后面的处理器**，
          //    把它们的 `emit()` 算到这个身上 —— 那是假阴性（反向探针实测过）。
          const opens = (l.match(/\{/g) || []).length;
          const closes = (l.match(/\}/g) || []).length;
          if (opens === 0 || opens === closes) { out.push({ name, body: l }); return; }
          const indent = m[1].length;
          let end = ls.length;
          for (let k = i + 1; k < ls.length; k++) {
            if (ls[k].trim() === '') continue;
            const ind = (ls[k].match(/^\s*/)[0] || '').length;
            if (ind < indent) { end = k; break; }
            if (/^\s*\}/.test(ls[k]) && ind === indent) { end = k + 1; break; }
          }
          out.push({ name, body: ls.slice(i, end).join('\n') });
        });
        return out;
      };
      const NOTIFY_HELPERS = ['busy', 'done', 'armConfirm', 'disarmConfirm'];
      const callsAny = (body, names) => [...names].some((n) => new RegExp('(?:^|[^\\w$.])' + n + '\\s*\\(').test(body));
      const notifyingNames = (defs) => {
        const names = new Set(['emit', ...NOTIFY_HELPERS]);
        for (let pass = 0; pass < 8; pass++) {
          for (const d of defs) if (!names.has(d.name) && callsAny(d.body, names)) names.add(d.name);
        }
        return names;
      };
      // 闭包的种子要干净：显式列出的助手必须**自身**真的 emit（否则闭包被污染、判据变松）
      const helperDefs = defsOf(src).filter((d) => NOTIFY_HELPERS.includes(d.name));
      assert.deepEqual(
        NOTIFY_HELPERS.filter((n) => !helperDefs.some((d) => d.name === n && /\bemit\(\)/.test(d.body))), [],
        'NOTIFY_HELPERS 里每个名字都必须自身真的 emit');
      const writesRe = /(setTransient\(|setSetting\(|setFontValues\(|(?<![\w.$])selection\.[\w$]+\s*=(?!=))/;
      const silentHandlers = (text) => {
        const defs = defsOf(text);
        const names = notifyingNames(defs);
        return defs.filter((d) => /^(?:on[A-Z]|set[A-Z]|change[A-Z]|toggle[A-Z])/.test(d.name)
          && writesRe.test(d.body) && !callsAny(d.body, names)).map((d) => d.name);
      };
      const HANDLERS_NOTIFY_ELSEWHERE = {
        setSetting: '它就是入口本身（写 + 落盘）：通知由调用点负责',
        setFontValues: '它就是入口本身（写字体值 + 落盘）：通知由调用点负责',
        setTransient: '它就是入口本身（只写内存）：通知由调用点负责',
        setCustomFrameLocal: '两个调用点（onCustomFrameFile / onClearCustomFrame）在各自分支里都 emit',
      };
      // 口径同上：运行时是一个扁平作用域，处理器可以调用兄弟模块里的通知助手（2026-11-28 搬迁后
      // onRatingFilterToggle / onTypeFilterToggle 的通知走正文的 emit）—— 按单文件判会误报，
      // 按作用域整体判一次（与 ①i 同一口径）。
      const silent = silentHandlers(panelSrcs.join('\n;\n'))
        .filter((n) => !(n in HANDLERS_NOTIFY_ELSEWHERE));
      assert.deepEqual(silent, [],
        '面板处理器写 store 却不会通知（视图会静默停在旧状态）：' + silent.join(', '));
      const staleHandlerExempt = Object.keys(HANDLERS_NOTIFY_ELSEWHERE)
        .filter((n) => !panelSrcs.some((t) => defsOf(t).some((d) => d.name === n)));
      assert.deepEqual(staleHandlerExempt, [],
        'HANDLERS_NOTIFY_ELSEWHERE 里已不存在的定义该删：' + staleHandlerExempt.join(', '));
      assert.deepEqual(silentHandlers('const onX = (v) => { setTransient("a", v); };\n'), ['onX'],
        'negative control: 写了 store 却不会通知的处理器会被判出');
      assert.deepEqual(silentHandlers('const onX = (v) => { setTransient("a", v); emit(); };\n'), [],
        'positive control: 直接 emit ⇒ 不算（判据不是恒真）');
      assert.deepEqual(silentHandlers('const onX = (v) => { setTransient("a", v); busy(p); };\n'), [],
        'positive control: 调用会通知的助手 ⇒ 不算');
      assert.deepEqual(silentHandlers('const onX = (v) => { helper(); };\nconst helper = () => { emit(); };\n'), [],
        'positive control: 间接（调用了会通知的本地函数）⇒ 不算（闭包生效）');
      assert.deepEqual(silentHandlers('const onX = (v) => { const y = v; };\n'), [],
        'positive control: 不写 store 的处理器不归这条判据');

      // ①i **分支级**：每条从处理器出口离开的路径，都必须在该路径**最后一次写 store 之后**通知过。
      //    为什么还要这一条：①h 是**处理器级**的 —— 体内某处能通知就放过，于是"`if` 的两支里只有
      //    一支通知"它看不见（实测缺陷正是那一形态：收起「字体集预设」时视图停在旧状态）。
      //    判据与审计工具同源（`test/tools/branch-notify.mjs` 的 `pathNotifications`：按花括号配平
      //    切语句、把 `if/else if/else` 展开成路径、路径数封顶）。它自己的**边界**写在那份工具头里
      //    （缩进/单行 if 的形态、`try`/`switch`/循环体不展开、通知按名字闭包判定）。
      const BRANCH_NOTIFY_ELSEWHERE = {
        onRenameCommit: '通知由 `busy()` 的 `done` 在 promise 解析后才发（在写之后）—— 位置分析看不见时序',
        setCustomFrameLocal: '函数内不通知，两个调用点在各自分支里都 `emit`（同 ①h 的豁免）',
        // 拖动档（live）**有意**不通知：拖动中不重渲染（数值回显由控件就地更新 —— SliderRow 的
        // --we-fill），抬手那一次（change）走完整路径；音量本身在拖动档已经即时生效
        //（weApplyAudio + syncSceneAudio），不是"改了不生效"。同 commitLiveSetting 的两档口径。
        onVideoVolume: 'live 档有意不 emit（拖动中不重渲染，回显由控件就地更新）；抬手档 emit',
      };
      // 取文口径：运行时是**一个扁平作用域**（正文 + INLINE_MODULES 全部内联进同一工厂），
      // 所以处理器完全可以调用兄弟模块里的通知助手。按单文件判会把"跨文件但同作用域"的通知
      // 当成缺失（2026-11-28 头像裁切搬进 src/client/handlers/image-assets.js 后，onAvatarCropConfirm
      // 的通知走的就是仍留在正文的 closeAvatarCrop —— 实测假阳性）。合并成一份作用域文本判一次。
      const branchSilent = pathNotifications(panelSrcs.join('\n;\n'))
        .map((s) => s.split('@')[0]).filter((n) => !(n in BRANCH_NOTIFY_ELSEWHERE));
      assert.deepEqual(branchSilent, [],
        '有分支路径写了 store 却在该路径最后一次写之后没有通知：' + branchSilent.join(', '));
      const staleBranchExempt = Object.keys(BRANCH_NOTIFY_ELSEWHERE)
        .filter((n) => !panelSrcs.some((t) => defsOf(t).some((d) => d.name === n)));
      assert.deepEqual(staleBranchExempt, [],
        'BRANCH_NOTIFY_ELSEWHERE 里已不存在的定义该删：' + staleBranchExempt.join(', '));
      // 覆盖面地板（棘轮，与扫描逻辑**无关**的绝对数）：①i 的判据形态是"扫描器输出 − 豁免表 ⇒ 空"，
      // 于是扫描器一旦退化（定义形态认不出 / 定义域解析成空），这条断言会**静默恒真**。
      // 380 = 扫描面上"处理器形态定义"的实测下限（正文 + INLINE_MODULES 共 41 个文件）。
      // 定义形态识别退化（少认一种形态）会让 ①h/①i 一起空转，所以这个数只降不升：
      // 真删处理器时才跟着改小。路径展开行为由下方的正/负对照钉住。
      const handlerDefCount = panelSrcs.reduce((n, t) =>
        n + definitionsOf(t).filter((d) => /^(?:on[A-Z]|set[A-Z]|change[A-Z]|toggle[A-Z])/.test(d.name)).length, 0);
      assert.ok(handlerDefCount >= 380,
        '①i 覆盖面地板：扫描面上的处理器形态定义 ≥380（防定义形态识别退化后 ①h/①i 一起空转）—— 得 ' + handlerDefCount);
      // 负对照就是**历史缺陷形态**（无条件写 + `if` 只有一支通知）—— 反向探针实测过：它会被判出。
      assert.deepEqual(
        pathNotifications('const onX = (v) => {\n  setTransient("a", v);\n  if (v) busy(p);\n  else { /* 什么都不做 */ }\n};\n')
          .map((s) => s.split('@')[0]),
        ['onX'], 'negative control: 「无条件写 + 只有一支通知」会被判出');
      assert.deepEqual(
        pathNotifications('const onX = (v) => {\n  setTransient("a", v);\n  if (v) busy(p);\n  else emit();\n};\n'), [],
        'positive control: 两支都通知 ⇒ 不算（判据不是恒真）');
      assert.deepEqual(
        pathNotifications('const onX = (v) => {\n  if (v) setTransient("a", v);\n  emit();\n};\n'), [],
        'positive control: 条件写 + 后面兜底 emit ⇒ 不算');
      assert.deepEqual(
        pathNotifications('const onX = (v) => {\n  if (v) { setTransient("a", v); emit(); }\n  else { setTransient("b", v); emit(); }\n};\n'), [],
        'positive control: 两支各自写、各自通知 ⇒ 不算');

      // ② 结构：两侧都必须**委托**给 schema，宿主不得再有手写逐键白名单。
      //    ⚠️ `serializeSelection` 住在 src/settings/persistence.js ⇒ 那一条按文件归属分源；
      //    `sanitizeSettings` 住在 client.js，是对同一份 schema 的另一侧入口。
      assert.ok(/sanitizeFromSchema\(o, "client"\)/.test(src), '客户端 sanitizeSettings 必须委托给 schema');
      assert.ok(/serializeSettings\(selection\)/.test(persistSrc),
        '客户端 serializeSelection 必须委托给 schema（现在住在 src/settings/persistence.js）');
      assert.ok(/sanitizeFromSchema\(raw, 'host'\)/.test(host), '宿主 sanitizeSettings 必须委托给 schema');
      const handWritten = (host.match(/clampNum\(o\.|clampStr\(o\./g) || []).length;
      assert.equal(handWritten, 0,
        '宿主不得再手写逐键白名单（发现 ' + handWritten + ' 处）—— 手抄正是漂移的来源');

      // ③ golden：设置规范化的**漂移棘轮**夹具（逐键固定值）。它的期望值录自**录制当时实现
      //    输出**（补键时按「引入时行为」重钉），
      //    所以它只证明「输出没有无理由地变化」，**不证明这些取值本身正确** —— 取值该不该
      //    是这样，看 `lib/settings-schema.js` 的 DEFAULTS / KINDS 与各键的设计意图。
      //    ⚠️ **两侧都逐用例比对值**（本轮补上 client 侧）：
      //      · **host 侧** = 宿主 `lib/index.js` 的 `sanitizeSettings`（落盘形状；整侧 null 用
      //        夹具哨兵 `__null__` 表示）；
      //      · **client 侧** = 浏览器 `src/client.js` 的 `sanitizeSettings`（含 CLIENT_ONLY 键，
      //        如 `frameVariants`/`customFrames` —— 键集与 host **不同**，所以两侧必须各自比对，
      //        不能只守半边）。
      //      ⚠️ client 侧**必须逐用例比对值**：只守 host 时（④ 只在活值上钉 client == host、
      //      ⑥ 只用键集），把夹具里 **18 个用例的 client 值全部改坏**仍会
      //      `verify-client` 与 `verify-glass-surfaces` **双绿** ⇒ 那半数据是**死的**。
      //      现在它同样被棘轮住：client 侧漂移 = 红。
      //    重录走 `node test/tools/regen-golden.mjs`：不带 `--write --intend <侧>:<键>` 只能报告，
      //    且除声明键外的漂移会被拒绝写入（期望值不许与被测对象同源 —— 重录 = 承认漂移，
      //    提交信息里要写明意图）。
      //    键的**存在性**另有 `test/verify-glass-surfaces.mjs` 的 ⑥ 键集快照管：它比的是
      //    夹具自身逐用例的自洽（某用例漏补会红），**一个键在所有用例里都没补则抓不到**
      //    —— 那一类只有 `test/tools/regen-golden.mjs` 报。
      const golden = JSON.parse(readFileSync(
        new URL('../test/fixtures/settings-sanitize-golden.json', import.meta.url), 'utf8'));
      const canon = (o) => JSON.stringify(o && typeof o === 'object' && !Array.isArray(o)
        ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]])) : o);
      const goldenDrift = { host: [], client: [] };
      for (const c of golden.cases) {
        const want = c.host === '__null__' ? null : c.host;
        if (canon(sanitizeFromSchema(c.input, 'host')) !== canon(want)) goldenDrift.host.push(c.name);
        if (canon(sanitizeFromSchema(c.input, 'client')) !== canon(c.client)) goldenDrift.client.push(c.name);
      }
      assert.deepEqual(goldenDrift.host, [],
        '宿主设置规范化与夹具快照不一致 —— 夹具是**漂移棘轮**（期望值录自录制当时的实现输出，'
        + '只证明"没有无理由地变化"、不证明取值正确）：先判断这次漂移是不是有意的，'
        + '有意则连同夹具一起更新并写明意图。漂移用例：' + goldenDrift.host.join(', '));
      assert.deepEqual(goldenDrift.client, [],
        '**客户端**设置规范化与夹具快照不一致 —— client 侧同样是漂移棘轮（本轮补上；'
        + '此前它没有任何判据比对 ⇒ 那半数据是死的）：有意则 `node test/tools/regen-golden.mjs '
        + '--write --intend client:<键>` 重录并写明意图。漂移用例：' + goldenDrift.client.join(', '));
      // 地板与两条负对照：证明上面那条 client 比对**不是空对空**、也确实有牙。
      {
        const withClient = golden.cases.filter((c) => c.client && typeof c.client === 'object'
          && Object.keys(c.client).length > 0);
        assert.ok(golden.cases.length >= 10 && withClient.length === golden.cases.length,
          '两侧夹具都必须非空：' + golden.cases.length + ' 个用例里 client 侧非空的有 ' + withClient.length + ' 个');
        // 负对照 1：拿**真实现输出**改一个键 ⇒ 必须与夹具不等（同一条 canon 比对判出）
        const c0 = withClient[0];
        const got = sanitizeFromSchema(c0.input, 'client');
        const key = Object.keys(got)[0];
        const v = got[key];
        const bumped = (typeof v === 'number' ? v + 1
          : typeof v === 'string' ? v + '__nc__'
            : Array.isArray(v) ? [...v, '__nc__'] : { ...(v || {}), __nc__: true });
        assert.ok(canon({ ...got, [key]: bumped }) !== canon(got),
          'negative control: client 侧改坏一个键必须被同一条比对判出（否则这条棘轮没牙）');
        // 负对照 2：client 侧不是 host 侧的复制品（否则"两份独立比对"是假的）
        assert.ok(golden.cases.some((c) => canon(c.client) !== canon(c.host === '__null__' ? null : c.host)),
          'negative control: 夹具里 client 与 host 必须至少有一例不同（证明两侧是两份独立数据）');
      }

      // ③b #159② 玻璃色的形状规则（迁移 + 读容忍 + 半对补齐）。每条各钉一条真实的
      //     静默失败路径，而不是"函数返回了个对象"：
      //     · v5 及更早的存档是**标量** hex —— 不认它，用户存了半天的颜色升级后变白釉；
      //     · **不过迁移段**的读路径也必须认标量（ADR-0011 D6 之后这条来路换了，但**依然存在**）：
      //       ① 用户层旧预设文件（本次改造直接作废、不做兼容，可文件还在盘上，`readPresetAt`
      //          拒读前仍会先过一遍形状）；② **手改的 `config.json`**（用户本机那份就是标量
      //          `#0d1524` 且 `settingsVersion` 还是 5）；③ 测试台架自造的输入。
      //          ⚠️ 出厂预设正文**已不再是这条来路**：七套已按新 tag 重建、`glassColor` 写成一对
      //          `{light, dark}`（t1），所以"出厂档是标量"这句话从起不再成立。
      //     · 只写一侧（历史形态 / 手改文件）⇒ 另一侧要跟着那一侧，不能掉回白釉（保住色相）。
      //     反过来"半对补齐"也意味着**不允许**再产出半对：`{light}` 那种入参进来必须成对出去
      //     （面板的选中态与"关掉开关收敛"都靠这个等式）。
      const glassPairOf = (input) => (sanitizeFromSchema(input, 'host') || {}).glassColor;
      assert.deepEqual(glassPairOf({ glassColor: '#123456' }),
        { light: '#123456', dark: '#123456' }, '老式标量玻璃色 ⇒ 迁移成两侧同值');
      assert.deepEqual(glassPairOf({ glassColor: { light: '#010203', dark: '#040506' } }),
        { light: '#010203', dark: '#040506' }, '显式一对 ⇒ 原样保留（两套不再被压成一套）');
      assert.deepEqual(glassPairOf({ glassColor: { dark: '#040506' } }),
        { light: '#040506', dark: '#040506' }, '只剩深色一侧 ⇒ 浅色跟着它（不回白釉）');
      assert.deepEqual(glassPairOf({ glassColor: { light: '#010203' } }),
        { light: '#010203', dark: '#010203' }, '只剩浅色一侧 ⇒ 深色跟着它');
      assert.deepEqual(glassPairOf({ glassColor: { light: 'nope', dark: '#040506' } }),
        { light: '#040506', dark: '#040506' }, '坏的那一侧由好的一侧补齐（不是整对丢掉）');
      assert.deepEqual(glassPairOf({ glassColor: { light: 'nope', dark: 'also-nope' } }),
        { light: '#ffffff', dark: '#ffffff' }, '两侧都非法 ⇒ 回白釉一对');
      assert.deepEqual(glassPairOf({ glassColor: 42 }),
        { light: '#ffffff', dark: '#ffffff' }, '非字符串非对象 ⇒ 回白釉一对（永不抛）');
      assert.deepEqual(glassPairOf({ glassColor: ' #0d1524 ' }),
        { light: '#0d1524', dark: '#0d1524' }, '标量周围带空白 ⇒ 去空白后认它');
      // 迁移不是"读容忍"的替代品：老存档（输入带旧版本号）走完迁移也必须是一对，
      // 且版本号被盖成当前值（夹具 ③ 里 18 个用例的这次漂移就是这么被发现的）。
      const migratedV5 = sanitizeFromSchema({ settingsVersion: 5, glassColor: '#0d1524' }, 'host') || {};
      assert.deepEqual(migratedV5.glassColor, { light: '#0d1524', dark: '#0d1524' },
        'v5 老存档 ⇒ 迁移后玻璃色是一对');
      assert.equal(migratedV5.settingsVersion, sanitizeFromSchema({}, 'host').settingsVersion,
        '规范化后版本号盖成当前值（对照同一入口规范化空档的版本，不写死数字：抬版本时这条不该红）');
      // 读容忍的**真实入口**：带当前版本的档**不过迁移** ⇒ 标量只能由 `readGlassColors` 自己认。
      // ⚠️ 来路（ADR-0011 D6 之后）：**手改的 config.json**（本机那份就是标量 + 旧版本号，绕过迁移直传）、
      //    **作废后仍留在盘上的用户层旧预设**、以及测试台架自造的输入。
      //    出厂预设正文**已从这条来路退出** —— 七套已重建为新 tag 且写成一对 `{light, dark}`。
      // ⚠️ 上面那条"老式标量"其实是被**迁移**接住的（不过版本号或版本号更老），走不到标量分支；
      //    这一条才是钉住读容忍的那条（删掉标量分支 ⇒ 手改档/旧预设静默变白釉）。
      assert.deepEqual(sanitizeFromSchema({ settingsVersion: 6, glassColor: ' #0d1524 ' }, 'host').glassColor,
        { light: '#0d1524', dark: '#0d1524' },
        '当前版本号的档（手改 config.json / 用户层旧预设，出厂预设已不再是这条来路）：标量玻璃色必须由读容忍认下');
      // 出厂默认：开关默认关 = "一个颜色管两套"。深色那侧的出厂观感来自 src/effects.js
      // 按主题钳制，不是"存了一个深色值"。
      assert.deepEqual(glassPairOf({}), { light: '#ffffff', dark: '#ffffff' },
        '玻璃色默认白釉一对');
      assert.equal((sanitizeFromSchema({}, 'host') || {}).glassDarkSeparate, false,
        '「深色单独设置」默认关（出厂就是一个颜色管两套）');
      assert.ok(KINDS.glassColor && KINDS.glassColor.kind === 'glassColors',
        'glassColor 必须走 glassColors 归一（旧的 hex 只认单个色 ⇒ 一对根本进不来）');

      // ③c 两层**各自在场**（#159② 的 v5→v6 迁移 + 读容忍）。这里是**结构**判据，不是行为判据 ——
      //     理由必须写清楚，否则以后有人会"顺手"把它换成行为断言：两层对**读出来的值**等价
      //     （`readGlassColors` 对任何入参都产出完整一对 ⇒ `sanitizeFromSchema` 的输入输出逐字节
      //     不变），实测删掉 `migrateSettings` 里 v6 那一步，③b 的每一条**照样全绿**。
      //     两层要保的是两件不同的事，各有一条静默失败路径：
      //       · 读容忍：**手改过的 config.json**（本机那份 = 标量 + 旧版本号，绕过迁移直传）、
      //         **作废后仍在盘上的用户层旧预设**、测试台架的 selection —— 这些**不过迁移**
      //         （预设那条路还显式盖当前版本号短路）⇒ 删它，老档立刻变白釉。
      //         ⚠️ ADR-0011 D6 之后出厂预设正文**已退出这条来路**（七套重建为新 tag、写成一对），
      //         但读容忍本身仍然必要 —— 上面三项就是它现在的真实入口。
      //         这一层**有行为判据**（③b 里"当前版本号的档 + 标量"那条）；下面再补一条结构判据当保险。
      //       · 一次性迁移：让**存档形状**收敛到当前刻度。形状本身没有行为可观测，所以只能
      //         钉"那一步在场"，并在下面配负对照证明这条判据不是恒真。
      const schemaSrc = readFileSync(new URL('../lib/settings-schema.js', import.meta.url), 'utf8');
      // 朴素"从头配平"切片（含外层花括号）：实现在 `test/tools/assert-harness.mjs`。
      const bodyOf = naiveFuncSlice;
      const migrationHasV6 = (text) => /out\.glassColor\s*=\s*\{\s*light:\s*out\.glassColor\s*,\s*dark:\s*out\.glassColor\s*\}/.test(bodyOf(text, 'migrateSettings'));
      const readerHasScalar = (text) => /typeof\s+raw\s*===\s*'string'/.test(bodyOf(text, 'readGlassColors'));
      assert.ok(migrationHasV6(schemaSrc),
        'v5→v6 迁移必须在场：`migrateSettings` 里要有「标量 ⇒ 两侧同值」那一步（消掉旧存档的标量形状）');
      assert.ok(readerHasScalar(schemaSrc),
        '读容忍必须在场：`readGlassColors` 要认标量（出厂预设 / 手改档不过迁移段）');
      // 负对照：把同一套抽取 + 正则用在"删掉那一层"的文本上必须判 false（否则上面两条是恒真的）。
      const noV6 = schemaSrc.replace(
        /if \(typeof out\.glassColor === 'string'\) \{\s*out\.glassColor = \{ light: out\.glassColor, dark: out\.glassColor \};\s*\}/, '');
      const noScalar = schemaSrc.replace(/if \(typeof raw === 'string'\) \{/, 'if (false) {');
      assert.notEqual(noV6, schemaSrc, 'negative control: 抽取用到的迁移形态必须真能匹配到（否则负对照是空的）');
      assert.notEqual(noScalar, schemaSrc, 'negative control: 抽取用到的读容忍形态必须真能匹配到（否则负对照是空的）');
      assert.ok(!migrationHasV6(noV6), 'negative control: 删掉迁移那一步后，③c 的迁移判据必须判红');
      assert.ok(!readerHasScalar(noScalar), 'negative control: 删掉读容忍那一步后，③c 的读容忍判据必须判红');

      // ④ 共有键上 client 与 host 必须逐键相同 —— 这就是"两侧不会再漂"的定义。
      //    （历史差异只剩非对象输入：host 返回 null、client 返回默认值，见 schema 头注释。）
      const sharedDrift = [];
      for (const c of golden.cases) {
        if (!c.input || typeof c.input !== 'object') continue;
        const cl = sanitizeFromSchema(c.input, 'client') || {};
        const ho = sanitizeFromSchema(c.input, 'host') || {};
        for (const k of hostSan) {
          if (JSON.stringify(cl[k]) !== JSON.stringify(ho[k])) sharedDrift.push(c.name + ':' + k);
        }
      }
      assert.deepEqual(sharedDrift, [],
        '共有键上 client 与 host 必须给出相同结果（漂移：' + sharedDrift.slice(0, 5).join(', ') + '）');

      // 切换过场三键仍必须三处都在（#106 的当事键，单独钉一次）
      for (const k of ['switchTransition', 'switchTransitionDir', 'switchTransitionSpeed']) {
        assert.ok(persisted.includes(k) && hostSan.includes(k) && KINDS[k],
          '切换过场的设置键必须在 schema + 两侧白名单里：' + k);
      }
      // 方向映射钉死：left = 新画面自右进入（擦除从右侧长出来 / 条带从右端长出）。
      // 这条是纯源码契约 —— 终态看不出方向（起点被 reflow 后的终态覆盖），但方向
      // 反了用户一眼就能看出，所以必须锁住映射本身。
      assert.ok(/if \(dir === "up"\) return "inset\(100% 0 0 0\)";/.test(code)
        && /const fromEnd = dir === "left" \|\| dir === "up";/.test(code)
        && /const inward = fromEnd \? -1 : 1;/.test(code),
        '方向映射必须保持「left = 画面向左移动 / 新画面自右进入」（擦除与条带同语义）');

      // 条带几何（单元级）：DOM 里只能看到终态，而「中段有没有板缝」才是百叶窗的
      // 关键 —— 直接从产物里取出 barsPolygon 在 p=0.5 求值。板缝一旦合并（例如
      // slat 恒等于 period），中段就退化成一块实心矩形，肉眼看与「擦除」无异
      // （用户实测反馈：擦除和条带分不出来）。这里把那个退化钉死。
      {
        const i = code.indexOf('function barsPolygon(');
        assert.ok(i >= 0, 'barsPolygon 必须存在');
        let depth = 0, started = false, srcFn = '';
        for (let j = i; j < code.length; j++) {
          if (code[j] === '{') { depth++; started = true; }
          else if (code[j] === '}') { depth--; if (started && depth === 0) { srcFn = code.slice(i, j + 1); break; } }
        }
        const n = Number((code.match(/const SWITCH_BARS_TEETH = (\d+)/) || [])[1]);
        const fn = new Function('const SWITCH_BARS_TEETH = ' + n + ';\n' + srcFn + '\nreturn barsPolygon;')();
        const xsOf = (poly) => [...new Set([...poly.matchAll(/([\d.]+)% ([\d.]+)%/g)].map((m) => Number(m[1])))];
        const ptsOf = (poly) => [...poly.matchAll(/([\d.]+)% ([\d.]+)%/g)].map((m) => [Number(m[1]), Number(m[2])]);
        for (const p of [0.3, 0.5]) {
          const pts = ptsOf(fn('left', p));
          const depthX = 100 * (1 - p);            // dir=left：板从右侧伸进来 p
          assert.ok(pts.some((q) => Math.abs(q[0] - depthX) < 0.01),
            '条带 p=' + p + ' 必须有「板深」点 x≈' + depthX.toFixed(1) + '（实际 x：' + JSON.stringify(xsOf(fn('left', p))) + '）');
          // 缝里那条「脊」必须是有长度的线段：板厚 slat = p/N < 周期 period 时缝才存在。
          // 板厚一旦等于周期（缝合并），脊上的相邻点 y 相同 → 长度归零 → 中段就是一块
          // 实心矩形，肉眼与「擦除」无异（用户实测反馈的原始问题）。这条把该退化钉死。
          const spineYs = pts.filter((q) => q[0] > 99 && q[0] < 100).map((q) => q[1]);
          // 脊上的点是**成对**发出的（每条缝一对：缝起点 → 缝终点），所以必须成对相减。
          // 跨缝相减会得到「周期」而恒定非零，那样板厚等于周期也测不出来。
          const gapLens = [];
          for (let k = 0; k + 1 < spineYs.length; k += 2) gapLens.push(Math.abs(spineYs[k + 1] - spineYs[k]));
          assert.ok(gapLens.some((g) => g > 0.5),
            '条带 p=' + p + ' 的缝必须有非零长度（缝存在 → 百叶窗而非实心擦除）；缝长：' + JSON.stringify(gapLens.slice(0, 6)));
        }
        // 两端必须退化：p=0 零面积（什么都没露出）、p=1 满屏（块缝闭合）。
        const xs0 = xsOf(fn('left', 0)).map(Number);
        const xs1 = xsOf(fn('left', 1)).map(Number);
        assert.ok(xs0.length > 0, 'barsPolygon 未抽出任何值 ⇒ .every() 恒真');
        assert.ok(xs0.every((v) => v > 99.9), '条带 p=0 必须零面积（不能一开始就露出板）');
        assert.ok(xs1.some((v) => v < 0.1) && xs1.some((v) => v > 99.9),
          '条带 p=1 必须覆盖满屏（从进入侧一路铺到对侧）');
        console.log('条带几何（板 + 缝 · 两端退化）: ok');
      }
      // 默认 = 硬切（用户裁决：先上零成本零风险，等「最帅的」定了再改这一处）。
      // 断在**被测产物**（code）上，这样 DSH_MUT_LIB 变异也能验到这条有牙。
      assert.ok(/switchTransition: "cut"/.test(code), '默认过场必须是硬切（DEFAULTS.switchTransition）');
      assert.ok(persisted.length > 0 && hostSan.length > 0 && golden.cases.length > 0,
    '设置键两端对账：三份来源都非空（客户端 ' + persisted.length + ' / 宿主 ' + hostSan.length + ' / golden ' + golden.cases.length + '）');
    }

    // ⑥ 行为级不变量：整条流程（选中 → HEAD 探测 → 抓帧回填 → 清除 → 后续重建）
    // 里 animProbeSrcs 必须恒为 0 —— 一帧 CPU 动画渲染都不许启动（回退走静态帧链）。
    // 点帧率档位、关场景动画这两条路径都不得改走分钟级的 CPU 重渲染。
    renderPicker();
    assert.equal(animProbeSrcs.length, 0,
      'CPU 动画渲染已删除：全流程不得出现任何 /scene-anim 请求');
    console.log('CPU 动画渲染路线已删除（源码钉死 + 行为级零请求）: ok');

    // ── #295：库存失败态必须早退 ──────────────────────────────────────────────
    // 一次「宿主不可达」不等于「库空了」：失败分支造的是全空 next，只够让面板显示错误态。
    // 若继续往下跑播种 / 轮播校验，就会烧掉 rotationSeeded 并把 rotationEnabled 置 false 落盘
    // （用户看到的是"自动轮播莫名其妙关了，重启也还关着"）。断在被测产物（code）上 ⇒
    // DSH_MUT_LIB 变异也能验到；负对照用同一个函数对变异文本判假。
    const hasInventoryFailureEarlyReturn = (src) => {
      const at = src.indexOf('if (next.error) {');
      // ⚠️ 从 at 之后找这两句：构建期把 src/client/*.js 助手模块内联在**正文之前**，这些处理器
      // （onToggleRotation 等）同样会写 rotationEnabled / rotationSeeded —— 从头找会把前置模块
      // 里的那次写到前面去，判据随之恒假（2026-11-28 把播放处理器搬出正文后实测）。
      const seed = src.indexOf('selection.rotationSeeded = true;', at);
      const disable = src.indexOf('selection.rotationEnabled = false;', at);
      if (at < 0 || seed < 0 || disable < 0) return false;
      if (!(at < seed && at < disable)) return false;
      return /emit\(\);\s*return;/.test(src.slice(at, seed));
    };
    assert.ok(hasInventoryFailureEarlyReturn(code),
      '#295：库存加载失败必须早退（emit 一次 + return），不许拿全空 next 继续跑播种 / 轮播校验');
    assert.ok(!hasInventoryFailureEarlyReturn(code.replace('if (next.error) {', 'if (false) {')),
      '负对照：去掉早退条件后同一条判据必须判假（判据有牙）');
    console.log('#295 库存失败早退: ok');

    // ── #253：设置面板三条布局口径 ─────────────────────────────────────────────
    // 作者的复现是「左说明 + 右控件」行在 564px 内容宽下的取宽问题：
    //   ① 分段控件用 flex:1（basis 0）⇒ 长说明吃满整行后只剩几十像素，按钮被压成窄格；
    //   ② 「吉祥物 · 指向」那行 11 个键在同一行里互相截断（basis 0 的项不参与换行计算）；
    //   ③ 色板行与说明同排 ⇒ 短说明的行把色板推到右端、长说明的行把它挤下一行，右侧「自定义」顶出面板。
    // 修法全在 CSS 口径 + 一处类名，断在产物 code 上任一回归都能看住。
    const hasCtlWrapSegLayout = (src) => /\.we-picker__ctl--wrap > \.we-picker__seg \{[^}]*grid-auto-flow: column[^}]*grid-auto-columns: 1fr/.test(src)
      && /\.we-picker__ctl--wrap > \.we-picker__seg\.we-picker__seg--chips \{[^}]*flex-wrap: wrap/.test(src)
      && /\.we-picker__ctl--wrap > \.we-picker__swatches \{ flex: 1 0 100%; \}/.test(src);
    assert.ok(hasCtlWrapSegLayout(code), '#253：分段控件与色板行必须落三条取宽口径（不许再被长说明压扁）');
    // 那行 11 键的「吉祥物 · 指向」住在玻璃包产物里（ADR-0016 第四刀后壁纸节按包出户）⇒ 扫 writeFace。
    assert.ok(/we-picker__seg we-picker__seg--chips/.test(writeFace),
      '#253：「吉祥物 · 指向」那行必须挂 chips 段类名（11 键换行 + 每键取内容宽）');
    assert.ok(!hasCtlWrapSegLayout(code.replace('  .we-picker__ctl--wrap > .we-picker__swatches { flex: 1 0 100%; }', '')),
      '负对照：删掉「色板独占整行」那条口径后同一条判据必须判假（判据有牙）');
    console.log('#253 设置面板取宽口径: ok');

    // ── sceneVideo 诚实化的时序补拉 ────────────────────────────────────────
    // 宿主对 sceneVideo 是「按 pkg 真探测」：未命中缓存时先给 null（不猜）并把探测
    // 投到后台，而客户端启动时那次 inventory 必然早于定论 ⇒ 必须有一次延迟补拉，
    // 否则真正内嵌 MP4 的场景首屏会掉到静态帧（实测 35 个场景里有 3 个）。
    {
      const before = inventoryCalls.length;
      // 只看 `window.setTimeout` 的 3000ms：sceneVideo 补拉走 window.setTimeout；
      // 玻璃行状态探测走裸 setTimeout（同一沙箱，不能混为一谈）。
      const tick = rotationTimers.filter((t) => !t.cleared && t.ms === 3000 && t.via === 'window');
      assert.ok(tick.length >= 1,
        '启动加载完 inventory 后必须安排一次 sceneVideo 时序补拉（3000ms 定时器）');
      for (const t of tick) { t.cleared = true; t.fn(); }
      await new Promise((r) => { setTimeout(r, 40); });
      assert.equal(inventoryCalls.length, before + 1,
        'sceneVideo 补拉必须真的重拉一次 inventory');
      assert.ok(!rotationTimers.some((t) => !t.cleared && t.ms === 3000 && t.via === 'window'),
        'sceneVideo 补拉只做一次：补拉自身不得再排定时器（否则变成轮询）');
      console.log('sceneVideo 时序补拉（一次 · 不自触发）: ok');
    }
  }
  assert.ok(effects.length > 0, '效果链至少要跑过一次（effects 记录 ' + effects.length + ' 条）');

// ⑦ 条件求值器住在独立模块（src/core/we-cond.js），因此可以直接 import 做**行为**测试
// —— 这是抽模块的核心收益（不必对 src/client.js 做文本断言）。
// 期望值是**行为快照**：抽模块只允许"行为不动"。
// ⚠️ 已知语义：本求值器把 `===` / `!==` 也走**宽松**比较（当前实现如此）。
//    若将来要改成严格比较，必须同步本表并评估对真实壁纸 condition 的影响。
{
  const { weEvalCondition, weCondTokenize, weCondParse } = await import(
    new URL('../src/core/we-cond.js', import.meta.url).href);

  const CASES = [
    // [说明, 表达式, values, 期望]
    ['无条件（空串）', '', undefined, true],
    ['空白条件', '   ', undefined, true],
    ['数值相等命中', 'x == 1', { x: 1 }, true],
    ['字符串同值也算相等（宽松）', 'x == 1', { x: '1' }, true],
    ['数值不等', 'x == 1', { x: 2 }, false],
    ['=== 目前也是宽松比较', 'x === 1', { x: '1' }, true],
    ['!= 取反', 'x != 1', { x: 1 }, false],
    ['与运算真', 'a && b', { a: 1, b: 1 }, true],
    ['与运算假', 'a && b', { a: 1, b: 0 }, false],
    ['或运算', 'a || b', { a: 0, b: 1 }, true],
    ['取反', '!a', { a: 0 }, true],
    ['取反带括号', '!(a)', { a: 0 }, true],
    ['浮点大于命中', 'a > 1.5', { a: 2 }, true],
    ['浮点大于不满足', 'a > 1.5', { a: 1 }, false],
    ['大于等于', 'a >= 2', { a: 2 }, true],
    ['字符串字面量比较', 'str == "hi"', { str: 'hi' }, true],
    ['成员访问', 'obj.prop == 1', { obj: { prop: 1 } }, true],
    ['括号组合', '(a == 1) && (b != 2)', { a: 1, b: 3 }, true],
    ['嵌套成员 + 与运算', 'p.mode == 1 && p.on', { p: { mode: 1, on: true } }, true],
    ['枚举字符串比较', 'mode == "auto"', { mode: 'auto' }, true],
    ['三元素（不支持）→ fail open 可见', 'a ? 1 : 0', { a: 1 }, true],
    ['赋值（不支持）→ fail open 可见', 'a = 1', { a: 1 }, true],
    ['垃圾表达式 → fail open 可见', '@@@', {}, true],
    ['values 缺失 → fail open 可见', 'a == 1', undefined, true],
  ];
  const wrong = [];
  for (const [label, expr, values, want] of CASES) {
    let got;
    try { got = weEvalCondition(expr, values); } catch (e) { got = 'THREW:' + e.message; }
    if (got !== want) wrong.push(label + '（期望 ' + want + ' 实得 ' + got + '）');
  }
  assert.deepEqual(wrong, [], '条件求值器行为必须与搬移前一致：' + wrong.join(' / '));

  // 负对照：故意植入一条**错期望**，检测器必须恰好抓到它（证明上面的比较真在比，
  // 而不是恒真）。
  const planted = CASES.concat([['植入的错期望', 'x == 1', { x: 2 }, true]]);
  const plantedWrong = planted.filter(([, expr, values, want]) => {
    let got;
    try { got = weEvalCondition(expr, values); } catch { got = 'THREW'; }
    return got !== want;
  });
  assert.deepEqual(plantedWrong.map((c) => c[0]), ['植入的错期望'],
    '负对照：植入的那条错期望必须被抓到（且只抓到它）');

  // 编译结果按表达式缓存（拖动滑块时每帧要过数百项）—— 同表达式两次必须是同一函数
  const f1 = weCondParse(weCondTokenize('a == 1'));
  const f2 = weCondParse(weCondTokenize('a == 1'));
  assert.equal(typeof f1, 'function', 'weCondParse 必须返回可调用函数');
  assert.equal(f1({ a: 1 }), true, '编译出的函数必须可直接求值');
  assert.equal(typeof f2, 'function', '重复编译必须同样可用');
  assert.ok(CASES.length >= 20, '条件求值器用例表不得被清空（当前 ' + CASES.length + ' 例）');
}

// ── store 写入的单一入口 ───────────────────────────────────────────────────
// "赋值 + persistSelection()" 是两件事：漏掉 persist 就是"改了不生效/刷新后回退"，
// 而没有任何判据会红。收成 `setSetting(field, value)`（写 + 落盘）与
// `setTransient(field, value)`（只写）之后，判据可以断言：
//   · **页签**（src/panel-tabs.js）连 `selection` 都不许提 —— 只能经 ctx 的两个入口；
//   · client.js 里"赋值 + 紧跟 persistSelection()"的手抄形态为 **0**（棘轮只许减少）；
//   · 两个入口本身是唯一的"写 + 落盘"实现处（反查：入口体内必须有 selection[field] = 与
//     persistSelection()，否则判据是空转）。
{
  const tabsSrc2 = panelText();   // 刀4：页签族并集（5 个域模块 + 组装点）。
  const storeSrc = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8');
  // ⚠️ **先剥注释再判**（规则 ⑦）：本文件头的契约注释必须能点名 `selection.` / `editing` 才能把
  // "为什么不许写"讲清楚 —— 不剥注释的判据会逼着后来人删掉那条解释（把"为什么"从代码里抹掉）。
  // 这一条与下面 `seamCrossings` 的口径现在一致（那里本来就剥）：判据只针对**代码**。
  const tabRefs = (stripComments(tabsSrc2).match(/(^|[^.\w$])selection\.|persistSelection/g) || []).length;
  assert.equal(tabRefs, 0,
    '页签不得直接读写 selection / persistSelection（必须走 ctx 的 setSetting / setTransient）');
  assert.equal((stripComments(tabsSrc2).match(/(^|[^.\w$])selection\./g) || []).length, 0,
    '负对照：剥注释后页签仍不得出现 `selection.`（同一判据对代码有牙）');
  assert.equal((stripComments('// selection.x = 1;\nconst a = 1;\n').match(/(^|[^.\w$])selection\./g) || []).length, 0,
    '负对照：注释里的 `selection.` 不得被算作违规');
  assert.equal((stripComments('selection.x = 1;').match(/(^|[^.\w$])selection\./g) || []).length, 1,
    '负对照：代码里的 `selection.` 必须被算作违规');
  const pairs = (storeSrc.match(/selection\.[A-Za-z_$][\w$]*\s*=[^=][^\n]*persistSelection\(\);/g) || []).length;
  assert.equal(pairs, 0, 'client.js 里不许再有手抄的"赋值 + persistSelection()"（当前 ' + pairs + ' 处）');
  assert.ok(/function setSetting\(field, value\) \{\s*\n\s*selection\[field\] = value;\s*\n\s*persistSelection\(\);/.test(storeSrc),
    'setSetting 必须是"写 store + 落盘"的唯一实现处');
  assert.ok(/function setTransient\(field, value\) \{\s*\n\s*selection\[field\] = value;/.test(storeSrc),
    'setTransient 必须是"只写 store"的实现处（瞬态字段不落盘）');
  // 负对照：判据对合成文本有牙（手抄形态 / 页签直写都必须被判出）
  assert.ok(/selection\.[A-Za-z_$][\w$]*\s*=[^=][^\n]*persistSelection\(\);/
    .test('selection.x = 1; persistSelection();'), '负对照：手抄形态必须能被判出');
  assert.ok(((('selection.y = 2;').match(/(^|[^.\w$])selection\.|persistSelection/g) || []).length) === 1,
    '负对照：页签直写必须能被判出');
}

// ── P3-11 阶段 2/3：搬出去的渲染器都只经 ctx（不写 selection / 不自发通知）──────
// 两次搬迁的契约同口径：模态框 → `src/picker/picker-modal.js`（那 11 处原本内联改 `selection.*`
// 的箭头都成了 ctx 里的具名回调，动作体留在组件里）；属性面板 → `src/picker/picker-props-panel.js`
// （面板状态与「改一个属性」的动作同样留在组件里，渲染器只拿值 + 回调）。
// 判据只有这一处：数"越过接缝直呼"的次数 —— **按代码判**（先剥注释，否则这些文件的头注
// 自己提到这两个词就会被误伤）。
{
  // 唯一判据。剥注释走共享的字符串感知实现（test/tools/js-text.mjs），与
  // scripts/build-client.mjs 的"浏览器安全"扫描同口径。
  const seamCrossings = (text) => {
    const code = stripComments(text);
    return {
      selection: (code.match(/(^|[^.\w$])selection\b/g) || []).length,
      notify: (code.match(/\bemit\s*\(/g) || []).length,
      readsCtx: /\}\s*=\s*ctx;/.test(code),
    };
  };
  // 每条都带一个**非空转锚点**：那串必须在文件里真的存在，否则"零次越界"只是扫了个空文件。
  const RENDERERS = [
    { file: '../src/picker/picker-modal.js', user: '库视图',
      anchor: ['function renderPickerModal(ctx)', 'we-picker__modal-head'] },
    { file: '../src/picker/picker-props-panel.js', user: '属性面板',
      anchor: ['function renderPickerPropsPanel(ctx)', 'we-picker__props-row'] },
    // P4-15：`panel-tabs.js` 此前**不在**这张表里 —— 它用的是上面那条更弱的判据（只数
    // `selection.` 字面量），于是三类越界全都漏过去了：直接 `emit()`、写模块状态
    //（`propsPanelOpen = !propsPanelOpen`）、改 ctx 别名的子对象（`editing.name = …`）。
    // 同一批"搬出去的渲染器"必须**同一条口径**，否则接缝纪律只对其中两个文件成立。
    { file: '../src/panel-tabs.js', family: 'src/panel-tabs', user: '页签',
      anchor: ['function renderWallpaperTab(ctx)', 'function renderAppearanceTab(ctx)',
        'function renderEffectsTab(ctx)', 'function renderAdvancedTab(ctx)',
        'function renderExtensionsTab(ctx)'] },
    // P-D S3a：「自定义壁纸」节搬进了 packages/media-bridge 的浏览器半边 ⇒ 同一条接缝纪律必须
    // 对包内文件成立（否则"搬出去"等于把这条判据的射程悄悄缩小，正是刀4 那次的教训）。
    { file: '../packages/media-bridge/src/wallpaper-uploads-section.js', user: '壁纸库自定义壁纸节',
      anchor: ['function renderWallpaperUploadsSection(ctx) {', 'we-picker__uploads-list'] },
    // P-D S3b：切换过场 / 自动轮播两节也搬进包内 ⇒ 同一条接缝纪律必须对包内文件成立。
    { file: '../packages/media-bridge/src/wallpaper-transition-section.js', user: '壁纸库切换过场节',
      anchor: ['function renderWallpaperTransitionSection(ctx) {', 'we-picker__seg'] },
    { file: '../packages/media-bridge/src/wallpaper-rotation-section.js', user: '壁纸库自动轮播节',
      anchor: ['function renderWallpaperRotationSection(ctx) {', 'we-picker__rotation-interval'] },
    // P-D S3c：第一节「当前壁纸」也搬进包内（四节全出户）⇒ 同一条接缝纪律必须对包内文件成立。
    { file: '../packages/media-bridge/src/wallpaper-current-section.js', user: '壁纸库当前壁纸节',
      anchor: ['function renderWallpaperCurrentSection(ctx) {', 'we-picker__current-actions'] },
    // P-D S3d：播放配置两节（倍速/帧率上限、适配/翻转）搬进包内 ⇒ 同一条接缝纪律必须对包内文件成立。
    { file: '../packages/media-bridge/src/playback-rate-section.js', user: '播放页倍速/帧率上限节',
      anchor: ['function renderEffectsPlaybackSection(ctx) {', 'we-picker__prog-track'] },
    { file: '../packages/media-bridge/src/wallpaper-fit-section.js', user: '播放页适配/翻转节',
      anchor: ['function renderEffectsFitSection(ctx) {', 'weT("水平翻转")'] },
  ];
  for (const r of RENDERERS) {
    // 刀4：`family` 条目按构建序扫**族并集**（节渲染器搬出去了，单文件读法会漏掉它们）。
    const src = r.family ? scopeText(r.family) : readFileSync(new URL(r.file, import.meta.url), 'utf8');
    const got = seamCrossings(src);
    assert.ok(r.anchor.every((a) => src.includes(a)),
      r.file + ' 必须真的含有' + r.user + '渲染器（否则下面的零次判据是空转）');
    assert.ok(got.readsCtx, r.user + '渲染器必须从 `ctx` 解构取外界（唯一入参）');
    assert.equal(got.selection, 0, r.user + '渲染器不得直接读写 selection（当前 ' + got.selection + ' 处）');
    assert.equal(got.notify, 0, r.user + '渲染器不得自己发通知（当前 ' + got.notify + ' 处）');
  }
  // 负对照：把**变异输入**喂进同一条判据 —— 两种越界各一例，且正常文本不得被误伤。
  const planted = seamCrossings('const onX = () => { selection.modalView = "normal"; emit(); };');
  assert.equal(planted.selection, 1, '负对照：直写 selection 必须被判出');
  assert.equal(planted.notify, 1, '负对照：自己发通知必须被判出');
  assert.equal(seamCrossings('  // 契约：不写 selection、不自己发通知\n  const a = 1;\n').selection, 0,
    '负对照：注释里提到这两个词不得被误伤（注释先剥掉）');
  assert.equal(seamCrossings('function f(ctx) { const { sel } = ctx; return sel; }').readsCtx, true,
    '正对照：从 ctx 解构的文本必须被认出来');
  assert.equal(seamCrossings('function f() { const { sel } = ctx; return sel; }').readsCtx, true,
    '正对照：解构本身被判据认作"经 ctx 取外界"（判据盯的是解构形态）');

  // ── P4-15：渲染器不得**改写**经 ctx 拿到的东西 / 模块级状态 ──────────────────
  // 这一类 `seamCrossings` **看不见**：它数的是 `selection` 与 `emit(`，而实测的越界形态是
  //   · `propsPanelOpen = !propsPanelOpen` —— 裸标识符的**模块级**状态（连 `selection` 都不含）；
  //   · `editing.name = …` —— `editing` 是 `selection.editing` 的 **ctx 别名**（同样不含 `selection.`）。
  // 两条都躲过了旧判据，却正是"渲染器成了状态的写入方"这件事本身。
  const MUTABLE_ALIASES = ['editing', 'sel', 'current', 'group', 'groups', 'fontSet',
    'propsPanelOpen', 'pickerFocusPending', 'pickerOpener', 'selection'];
  const MUTATORS = ['push', 'pop', 'splice', 'shift', 'unshift', 'sort', 'reverse'];
  /** 返回被**改写**的别名名单（只认赋值与原地变更，不认读取 —— 读取是渲染器的本分）。 */
  const aliasMutations = (text) => {
    const code = stripComments(text);
    const hits = [];
    for (const a of MUTABLE_ALIASES) {
      const head = '(^|[^.\\w$])' + a;
      const forms = [
        head + '\\s*(?:=[^=]|\\+=|-=|\\+\\+|--)',                                  // a = … / a += … / a++
        head + '(?:\\.\\w+)+\\s*=[^=]',                                            // a.b = …
        head + '(?:\\.\\w+)*\\.(?:' + MUTATORS.join('|') + ')\\s*\\(',             // a.push( / a.b.splice(
      ];
      if (forms.some((f) => new RegExp(f, 'm').test(code))) hits.push(a);
    }
    return hits;
  };
  for (const r of RENDERERS) {
    // 刀4：`family` 条目按构建序扫**族并集**（节渲染器搬出去了，单文件读法会漏掉它们）。
    const src = r.family ? scopeText(r.family) : readFileSync(new URL(r.file, import.meta.url), 'utf8');
    const muts = aliasMutations(src);
    assert.equal(muts.length, 0,
      r.user + '渲染器不得改写 ctx 别名 / 模块状态（命中 ' + muts.join(', ') + '）');
  }
  // 负对照：三类真实越界各一例必须被判出；纯读取与注释提及不得被误伤。
  assert.deepEqual(aliasMutations('const f = (ctx) => { propsPanelOpen = !propsPanelOpen; };'), ['propsPanelOpen'],
    '负对照：写模块级状态必须被判出');
  assert.deepEqual(aliasMutations('const f = (ctx) => { editing.name = e.target.value; };'), ['editing'],
    '负对照：改 ctx 别名的子对象必须被判出');
  assert.deepEqual(aliasMutations('const f = (ctx) => { group.wallpaperIds.push(id); };'), ['group'],
    '负对照：原地变更数组必须被判出');
  assert.deepEqual(aliasMutations('const f = (ctx) => { return sel.flip ? groups.map(g => g.name) : editing.name; };'), [],
    '负对照：纯读取（含成员访问与 map）不得被误伤');
  assert.deepEqual(aliasMutations('// propsPanelOpen = x; editing.name = y;\nconst a = 1;'), [],
    '负对照：注释里提到这些形态不得被误伤（注释先剥掉）');
}

// ── B4-a：库视图渲染器已拆成"派生 + 装配"，那棵层级契约最重的标记移进了子渲染器 ──────
// `renderPickerModal` 只应"派生窗口 + 装配"，不再内联 `we-picker__modal*` 标记（标记按层级 /
// 相邻关系绑定 116 个选择器，见文件头注）。判据盯**代码**：装配函数体内不得再出现标记，
// 且必须调用子渲染器；负对照证明同一条判据能判出"标记确实在子渲染器里"（否则是个恒真判据）。
{
  const src = readFileSync(new URL('../src/picker/picker-modal.js', import.meta.url), 'utf8');
  // 取"函数体"：从声明处到下一个同级声明（`\n  function `/`\n  export {`）—— 不靠行号。
  const bodyOf = (name) => {
    const i = src.indexOf('function ' + name + '(');
    assert.ok(i >= 0, '找不到 ' + name + '（判据不得空转）');
    const j = src.indexOf('\n  function ', i + 1);
    return src.slice(i, j === -1 ? src.indexOf('\n  export {', i) : j);
  };
  const SUB_RENDERERS = ['renderPickerVSpacer', 'renderPickerCloseCard', 'renderPickerPickCard',
    'renderPickerHiddenBody', 'renderPickerNormalBody', 'renderPickerModalHead', 'renderPickerModalTabs',
    'renderPickerModalFoot', 'renderPickerBatchBar', 'renderPickerFilterRow'];
  for (const n of SUB_RENDERERS) {
    assert.ok(src.includes('function ' + n + '('),
      '库视图子渲染器 ' + n + ' 必须存在（工厂作用域声明）');
  }
  const assy = bodyOf('renderPickerModal');
  assert.ok(assy.includes('renderPickerModalHead(ctx)') && assy.includes('renderPickerHiddenBody(ctx, hiddenWin)')
    && assy.includes('renderPickerNormalBody(ctx, draft, draftIdSet, normalWin)'),
    'renderPickerModal 必须是"派生 + 装配"：直接调子渲染器');
  assert.ok(!assy.includes('we-picker__modal-head') && !assy.includes('we-picker__modal-body'),
    'renderPickerModal 体内不得再内联 modal-head / modal-body 标记（已移入子渲染器）');
  // 负对照：同一条判据对子渲染器本身必须判得出（标记确实在子渲染器里）——证明判据有牙。
  assert.ok(bodyOf('renderPickerModalHead').includes('we-picker__modal-head')
    && bodyOf('renderPickerHiddenBody').includes('we-picker__modal-body'),
    '负对照：modal-head / modal-body 标记必须落在子渲染器体内');
}

// ── B4-b：快捷面板渲染器已拆成"派生 + 装配"，标记移进了 qpRender* 子渲染器 ────────
// `QuickPanel` 只应"hooks + 派生 + 装配"，不再内联列表行 / 卡片 / 当前壁纸 / 视图栏 /
// 底栏 / 库区这几棵子树的标记（`.we-qp__*` 按层级与相邻关系绑定样式，见文件头注）。
// 判据盯**代码**：装配函数体内不得再出现那批标记，且必须调子渲染器；负对照证明同一条
// 判据能判出"标记确实在子渲染器里"（否则是个恒真判据）。
{
  const src = readFileSync(new URL('../src/ui/quick-panel.js', import.meta.url), 'utf8');
  const bodyOf = (name) => {
    const i = src.indexOf('function ' + name + '(');
    assert.ok(i >= 0, '找不到 ' + name + '（判据不得空转）');
    const j = src.indexOf('\n  function ', i + 1);
    return src.slice(i, j === -1 ? src.indexOf('\n  export {', i) : j);
  };
  const SUB_RENDERERS = ['qpRenderRow', 'qpRenderCard', 'qpRenderSpacer', 'qpRenderCurrent',
    'qpRenderRotation', 'qpRenderTabs', 'qpRenderWallpaperPane', 'qpRenderAppearancePane',
    'qpRenderPlaybackPane', 'qpRenderViewBar', 'qpRenderList', 'qpRenderFoot',
    'qpRenderLibrarySection'];
  const qpStart = src.indexOf('function QuickPanel(');
  assert.ok(qpStart > 0, '找不到 QuickPanel（判据不得空转）');
  for (const n of SUB_RENDERERS) {
    const at = src.indexOf('function ' + n + '(');
    assert.ok(at >= 0 && at < qpStart,
      '快捷面板子渲染器 ' + n + ' 必须在 QuickPanel 之前声明（工厂作用域）');
  }
  const assy = bodyOf('QuickPanel');
  assert.ok(assy.includes('qpRenderCurrent(sel, current, playbackLive)')
    && bodyOf('qpRenderPlaybackPane').includes('qpRenderRotation(sel, groups, playable)')
    && assy.includes('qpRenderTabs(qpTab, switchQpTab)')
    // 壁纸档的装配挪进 qpRenderWallpaperPane（二级 bar + 三档内容，见 #503）：
    // 装配点调它、它再调库那一节 —— 两级都在工厂作用域里。
    && assy.includes('qpRenderWallpaperPane(') && bodyOf('qpRenderWallpaperPane').includes('qpRenderLibrarySection(')
    && assy.includes('qpRenderFoot(foot)'),
    'QuickPanel 必须是"派生 + 装配"：直接调子渲染器');
  assert.ok(!assy.includes('we-qp__item') && !assy.includes('we-qp__card') && !assy.includes('we-qp__current')
    && !assy.includes('we-qp__viewbar') && !assy.includes('we-qp__foot') && !assy.includes('we-qp__library'),
    'QuickPanel 体内不得再内联那批子树标记（已移入 qpRender* 子渲染器）');
  // 负对照：同一条判据对子渲染器本身必须判得出（标记确实在子渲染器里）——证明判据有牙。
  assert.ok(bodyOf('qpRenderRow').includes('we-qp__item') && bodyOf('qpRenderFoot').includes('we-qp__foot')
    && bodyOf('qpRenderViewBar').includes('we-qp__viewbar'),
    '负对照：item / foot / viewbar 标记必须落在对应的 qpRender* 子渲染器体内');
  // ── 删除入口在侧栏也要在（与设置页壁纸库同一套两段式）────────────────────────
  // 行 / 卡各一枚「删除」按钮（都调模块级的 requestDeleteWallpaper），确认/说明行由装配点
  // 画的**共用** renderDeleteRow 提供（一份标记，两个壳）。判据盯代码，负对照删调用点后
  // 同一条判据必须判红 —— 否则"侧栏没有删除"会静默回归。
  const bodyIn = (source, name) => {
    const i = source.indexOf('function ' + name + '(');
    const j = source.indexOf('\n  function ', i + 1);
    return source.slice(i, j === -1 ? source.indexOf('\n  export {', i) : j);
  };
  const hasDeleteEntry = (source, name) => bodyIn(source, name).includes('requestDeleteWallpaper(');
  assert.ok(hasDeleteEntry(src, 'qpRenderRow') && hasDeleteEntry(src, 'qpRenderCard')
    && assy.includes('renderDeleteRow(sel)'),
    '侧栏删除入口：行 / 卡各一枚删除按钮，且装配点画共用的确认/说明行');
  assert.ok(!hasDeleteEntry(src.replace('requestDeleteWallpaper(w)', 'noop(w)'), 'qpRenderRow'),
    '负对照：删掉渲染器里的调用点 ⇒ 同一条判据判红');
}

// ── B4-b2：虚拟面板的窗口必须跟随**祖先**滚动容器的尺寸 / 布局变化重测（issue #340）──
// 侧栏官方档 sc === el，观察 el 就够了；但设置页库视图的网格随内容生长（max-height:none），
// sc 是祖先容器 —— 容器变高时 el 的尺寸常常不变，只观察 el 会让 start/end 停在上一次
// 测量的旧值（旧会话里"只能看到局部卡片"）。这里把 qpVirtWindow 的**原函数**放进最小
// DOM 替身里跑行为，而不是只 grep 源码：
//   · 容器变高且**不滚动**（稳定信号；缩小可能只是网格被动重排）⇒ 窗口必须自己扩大；
//   · 容器只改相对位置（宿主换会话 / 插队头）⇒ MutationObserver 也要触发重测；
//   · 卸载 ⇒ RO / MO / scroll 监听全部解绑。
{
  const src = readFileSync(new URL('../src/ui/quick-panel.js', import.meta.url), 'utf8');
  // #532 S1-2：未测量不得全量渲染（1000 张库首帧全挂 DOM）。契约 = 首窗 QP_VP_FIRST 条 +
  // 下占位（按兜底列数折算，撑出滚动条、尾部可达）。判据带负对照自证有牙。
  const unmeasuredContract = (s) =>
    /const vEnd = vMeasured[\s\S]{0,200}?: Math\.min\(QP_VP_FIRST, filtered\.length\)/.test(s)
    && /const vBtmH = rowsAfter > 0\b/.test(s)
    && !/const vBtmH = vMeasured && rowsAfter > 0\b/.test(s)
    && /const vCols = vMeasured\b/.test(s);
  assert.ok(unmeasuredContract(src),
    '未测量（首帧 / 刚切视图）必须只渲染首窗 QP_VP_FIRST 条 + 按兜底列数补下占位，量完下一帧再收窄');
  assert.ok(!unmeasuredContract(src.replace('Math.min(QP_VP_FIRST, filtered.length)', 'filtered.length')),
    'negative control S1-2：未测量回退全量渲染时同一条判据必须判红');
  assert.ok(!unmeasuredContract(src.replace('const vBtmH = rowsAfter > 0', 'const vBtmH = vMeasured && rowsAfter > 0')),
    'negative control S1-2：未测量时丢下占位（尾部不可达）时同一条判据必须判红');
  assert.ok(src.includes('setListNode(node)'), '回调 ref 必须在 el 迟到时触发重测（#340 同族）');
  const constOf = (name) => {
    const m = new RegExp('const ' + name + ' = [^;]+;').exec(src);
    assert.ok(m, '找不到虚拟滚动常量 ' + name + '（判据不得空转）');
    return m[0];
  };
  const codeText = [
    ...[ 'QP_ROW_H', 'QP_ROW_GAP', 'QP_CARD_H', 'QP_CARD_GAP', 'QP_CARD_MIN', 'QP_VP_OVERSCAN', 'QP_VP_FIRST'
    ].map(constOf),
    'function qpFindScroller(el) {' + braceBody(src, 'qpFindScroller') + '}',
    'function qpVirtWindow(ref, count, itemH, gap, cards, tag, node) {' + braceBody(src, 'qpVirtWindow') + '}',
    'globalThis.__qpVirt = { qpFindScroller, qpVirtWindow };',
  ].join('\n');

  const makeNode = (tag) => ({
    tagName: String(tag).toUpperCase(),
    parentElement: null,
    clientWidth: 0, clientHeight: 0, scrollTop: 0, scrollHeight: 0, offsetWidth: 0,
    overflowY: 'visible',
    rect: { top: 0, height: 0 },
    listeners: {},
    querySelector: () => null,
    getBoundingClientRect() { return { top: this.rect.top, height: this.rect.height, width: this.clientWidth }; },
    addEventListener(ev, fn) { (this.listeners[ev] ||= new Set()).add(fn); },
    removeEventListener(ev, fn) { if (this.listeners[ev]) this.listeners[ev].delete(fn); },
  });
  const body = makeNode('body');
  const sc = makeNode('div');            // 祖先滚动容器（设置页内容列）
  const wrap = makeNode('div');
  const el = makeNode('div');            // 虚拟网格（随内容生长，自身尺寸不随容器变）
  el.parentElement = wrap; wrap.parentElement = sc; sc.parentElement = body;
  sc.overflowY = 'auto'; sc.scrollHeight = 2000; sc.clientHeight = 300;
  sc.rect = { top: 0, height: 300 };
  el.clientWidth = 746; el.clientHeight = 300; el.rect = { top: 0, height: 300 };

  const ros = []; const mos = [];
  class FakeRO {
    constructor(cb) { this.cb = cb; this.targets = []; this.disconnected = false; ros.push(this); }
    observe(t) { this.targets.push(t); }
    disconnect() { this.disconnected = true; }
  }
  class FakeMO {
    constructor(cb) { this.cb = cb; this.targets = []; this.options = null; this.disconnected = false; mos.push(this); }
    observe(t, o) { this.targets.push(t); this.options = o; }
    disconnect() { this.disconnected = true; }
  }
  const qpWinState = { box: null };
  const qpCleanups = [];
  const ReactStub = {
    useState(init) {
      const box = { value: typeof init === 'function' ? init() : init };
      qpWinState.box = box;
      return [box.value, (u) => { box.value = typeof u === 'function' ? u(box.value) : u; }];
    },
    useRef: (v) => ({ current: v }),
    useEffect(fn) { const cleanup = fn(); if (typeof cleanup === 'function') qpCleanups.push(cleanup); },
  };
  const rafQueue = [];
  const ctx = {
    React: ReactStub,
    document: { body },
    window: { addEventListener() {}, removeEventListener() {} },
    getComputedStyle: (n) => ({ overflowY: n.overflowY }),
    requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
    cancelAnimationFrame() {},
    ResizeObserver: FakeRO,
    MutationObserver: FakeMO,
  };
  vm.createContext(ctx);
  new vm.Script(codeText, { filename: 'quick-panel-virt.js' }).runInContext(ctx);
  const { qpVirtWindow } = ctx.__qpVirt;
  const flushRaf = () => { const q = rafQueue.splice(0); q.forEach((fn) => fn()); };
  const fire = (insts) => insts.forEach((i) => i.cb());

  // 初始：容器 300px、网格 5 列 ⇒ 只画 9 行（45 条），200 条里其余都靠 spacer 撑开。
  // coreStart/coreEnd 是**不含 overscan** 的视口内核（300px / 100px 行距 = 3 行 = 15 条），
  // 渲染侧只给内核内的行挂图片 src（S4-2）。
  qpVirtWindow({ current: el }, 200, 92, 8, true, 'normal');
  assert.equal(qpWinState.box.value.end, 45, '初始窗口按祖先容器高度测量（300px / 5 列 = 45 条）');
  assert.equal(qpWinState.box.value.coreStart, 0, '初始内核下界 = 0（未滚动）');
  assert.equal(qpWinState.box.value.coreEnd, 15, '初始内核上界 = 15（视口 300px 只覆盖 3 行，缓冲行不算内核）');
  const scRo = ros.filter((r) => r.targets.includes(sc));
  assert.ok(scRo.length >= 1, 'ResizeObserver 必须观察祖先滚动容器 sc（#340 的根因）');

  // 稳定复现：容器放大到 746px、**不滚动**，只触发 sc 自己的尺寸回调 ⇒ 窗口必须立即扩到 70 条。
  sc.clientHeight = 746; sc.rect.height = 746;
  fire(scRo);
  flushRaf();
  assert.equal(qpWinState.box.value.end, 70, '祖先容器变高且不滚动时窗口必须自动重测（放大是稳定信号）');
  assert.equal(qpWinState.box.value.coreEnd, 40, '容器 746px 增高 ⇒ 内核上界跟着到 40（8 行）');

  // 容器尺寸不变、只改相对位置（网格被宿主整体上移 400px）⇒ MutationObserver 触发重测。
  const scMo = mos.filter((m) => m.targets.includes(sc));
  assert.ok(scMo.length >= 1 && scMo[0].options && scMo[0].options.attributes === true
    && String(scMo[0].options.attributeFilter) === 'class,style',
    'MutationObserver 必须观察 sc 的 class/style（尺寸不变、位置变的布局切换）');
  el.rect.top = -400;
  fire(scMo);
  flushRaf();
  assert.equal(qpWinState.box.value.end, 90, 'sc 布局位置变化必须触发重测（hidden 400px ⇒ 18 行 = 90 条）');
  assert.equal(qpWinState.box.value.coreStart, 20, '滚过 400px ⇒ 内核下界 = 20（第 5 行起，不含 overscan 缓冲）');
  assert.equal(qpWinState.box.value.coreEnd, 60, '滚过 400px、视口 746px ⇒ 内核上界 = 60（4..11 共 8 行 = 40 条）');

  // 卸载：两类观察器与 scroll 监听都要解绑（否则旧会话切走后仍会被宿主布局反复唤醒）。
  qpCleanups.forEach((fn) => fn());
  assert.ok(ros.every((r) => r.disconnected) && mos.every((m) => m.disconnected),
    '卸载时必须断开 ResizeObserver / MutationObserver');
  assert.equal((sc.listeners.scroll && sc.listeners.scroll.size) || 0, 0, '卸载时必须移除 scroll 监听');
}

// ── B4-b2b：滚动容器**迟到**时也必须补挂监听（隐藏子树里预挂的会话 tab 身体）──────────
// 官方档 tab 身体在非活动会话的 hidden 子树里预挂（keepMounted）：加载时 display:none ⇒
// scrollHeight/clientHeight 都是 0，qpFindScroller 返回 null。会话切过来（hidden 去掉）
// 容器才出现。老实现只在 effect 挂载时挂一次 scroll 监听，sc 迟到 ⇒ 永远没人挂，RO 触发的
// 那次 measure 把窗口收成一小段后就再也不重测（"新会话只显示一部分壁纸、滚到底没有更多"）。
// 判据：显示后窗口必须重测，且**迟到的 sc 也补挂了 scroll 监听**，真滚动能继续翻。
{
  const src = readFileSync(new URL('../src/ui/quick-panel.js', import.meta.url), 'utf8');
  // #532 S1-2 同上：未测量只画首窗 + 下占位，不再全量。
  assert.ok(/const vEnd = vMeasured[\s\S]{0,200}?: Math\.min\(QP_VP_FIRST, filtered\.length\)/.test(src)
    && /const vBtmH = rowsAfter > 0\b/.test(src) && !/const vBtmH = vMeasured && rowsAfter > 0\b/.test(src),
    '未测量（首帧 / 刚切视图）只画首窗 QP_VP_FIRST 条 + 下占位，量完下一帧再收窄');
  assert.ok(src.includes('setListNode(node)'), '回调 ref 必须在 el 迟到时触发重测（#340 同族）');
  const constOf = (name) => {
    const m = new RegExp('const ' + name + ' = [^;]+;').exec(src);
    assert.ok(m, '找不到虚拟滚动常量 ' + name + '（判据不得空转）');
    return m[0];
  };
  const codeText = [
    ...[ 'QP_ROW_H', 'QP_ROW_GAP', 'QP_CARD_H', 'QP_CARD_GAP', 'QP_CARD_MIN', 'QP_VP_OVERSCAN', 'QP_VP_FIRST'
    ].map(constOf),
    'function qpFindScroller(el) {' + braceBody(src, 'qpFindScroller') + '}',
    'function qpVirtWindow(ref, count, itemH, gap, cards, tag, node) {' + braceBody(src, 'qpVirtWindow') + '}',
    'globalThis.__qpVirt = { qpFindScroller, qpVirtWindow };',
  ].join('\n');

  const makeNode = (tag) => ({
    tagName: String(tag).toUpperCase(),
    parentElement: null,
    clientWidth: 0, clientHeight: 0, scrollTop: 0, scrollHeight: 0, offsetWidth: 0,
    overflowY: 'visible',
    rect: { top: 0, height: 0 },
    listeners: {},
    querySelector: () => null,
    getBoundingClientRect() { return { top: this.rect.top, height: this.rect.height, width: this.clientWidth }; },
    addEventListener(ev, fn) { (this.listeners[ev] ||= new Set()).add(fn); },
    removeEventListener(ev, fn) { if (this.listeners[ev]) this.listeners[ev].delete(fn); },
  });
  const body = makeNode('body');
  const sc = makeNode('div');            // 会话可见后才出现的滚动容器（挂载时量不到）
  const el = makeNode('div');            // 虚拟网格
  el.parentElement = sc; sc.parentElement = body;

  const ros = []; const mos = [];
  class FakeRO {
    constructor(cb) { this.cb = cb; this.targets = []; this.disconnected = false; ros.push(this); }
    observe(t) { if (!this.targets.includes(t)) this.targets.push(t); }
    unobserve(t) { this.targets = this.targets.filter((x) => x !== t); }
    disconnect() { this.disconnected = true; }
  }
  class FakeMO {
    constructor(cb) { this.cb = cb; this.targets = []; this.options = null; this.disconnected = false; mos.push(this); }
    observe(t, o) { if (!this.targets.includes(t)) this.targets.push(t); this.options = o; }
    unobserve(t) { this.targets = this.targets.filter((x) => x !== t); }
    disconnect() { this.disconnected = true; }
  }
  const qpWinState = { box: null };
  const qpCleanups = [];
  const ReactStub = {
    useState(init) {
      const box = { value: typeof init === 'function' ? init() : init };
      qpWinState.box = box;
      return [box.value, (u) => { box.value = typeof u === 'function' ? u(box.value) : u; }];
    },
    useRef: (v) => ({ current: v }),
    useEffect(fn) { const cleanup = fn(); if (typeof cleanup === 'function') qpCleanups.push(cleanup); },
  };
  const rafQueue = [];
  const ctx = {
    React: ReactStub,
    document: { body },
    window: { addEventListener() {}, removeEventListener() {} },
    getComputedStyle: (n) => ({ overflowY: n.overflowY }),
    requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
    cancelAnimationFrame() {},
    ResizeObserver: FakeRO,
    MutationObserver: FakeMO,
  };
  vm.createContext(ctx);
  new vm.Script(codeText, { filename: 'quick-panel-virt-late-sc.js' }).runInContext(ctx);
  const { qpVirtWindow } = ctx.__qpVirt;
  const flushRaf = () => { const q = rafQueue.splice(0); q.forEach((fn) => fn()); };
  const fire = (insts) => insts.forEach((i) => i.cb());

  // 隐藏态挂载：没有任何可滚祖先 ⇒ 量不到 sc
  qpVirtWindow({ current: el }, 200, 92, 8, true, 'normal');
  assert.equal((sc.listeners.scroll && sc.listeners.scroll.size) || 0, 0,
    '前提自检：隐藏子树里挂载时解析不到 sc，此刻不可能有 scroll 监听');
  assert.equal(qpWinState.box.value.end, 30,
    '量不到尺寸（隐藏子树 / 未布局）⇒ 先按首窗 QP_VP_FIRST 兜底，不把全库挂进 DOM');
  assert.equal(qpWinState.box.value.cols, 0, '未测量首窗的 cols 必须为 0（渲染侧据此按未测量补占位）');
  assert.equal(qpWinState.box.value.coreEnd, 30, '未测量首窗整窗按内核内处理（≤ QP_VP_FIRST 条）');

  // 会话切过来：容器出现且可滚，网格拿到尺寸 ⇒ el 的 RO 触发一次 measure
  sc.overflowY = 'auto'; sc.scrollHeight = 2000; sc.clientHeight = 300;
  sc.rect = { top: 0, height: 300 };
  el.clientWidth = 746; el.clientHeight = 300; el.rect = { top: 0, height: 300 };
  const elRo = ros.filter((r) => r.targets.includes(el));
  assert.ok(elRo.length >= 1, 'el 的 ResizeObserver 必须一直观察（隐藏态挂载也要挂）');
  fire(elRo);
  flushRaf();
  assert.equal(qpWinState.box.value.end, 45,
    'sc 迟到出现后必须重测窗口（300px / 5 列 = 45 条）');
  assert.equal(qpWinState.box.value.coreEnd, 15, '显示后内核上界 = 15（视口 300px 只覆盖 3 行）');
  assert.equal((sc.listeners.scroll && sc.listeners.scroll.size) || 0, 1,
    '迟到的 sc 必须补挂 scroll 监听（本次 bug 的根因）');
  assert.ok(mos.some((m) => m.targets.includes(sc)),
    '迟到的 sc 也要挂 MutationObserver（尺寸不变、只改 class/style 的布局切换）');

  // 真滚动必须继续重测（老实现这里没有监听 ⇒ 永远停在 45 条）
  el.rect.top = -400;
  sc.listeners.scroll.forEach((fn) => fn());
  flushRaf();
  assert.equal(qpWinState.box.value.end, 65,
    '补挂的 scroll 监听必须生效（滚出 400px ⇒ 13 行 = 65 条）');
  assert.equal(qpWinState.box.value.coreStart, 20, '滚出 400px ⇒ 内核下界 = 20（第 5 行）');
  assert.equal(qpWinState.box.value.coreEnd, 35, '滚出 400px、视口 300px ⇒ 内核上界 = 35（4..6 共 3 行）');

  // 换容器（同一组件换壳 / 祖先滚动容器被替换）：旧容器必须摘监听并 unobserve，
  // 新容器补挂 —— 只在卸载时 disconnect 会随换壳次数累积被观察目标。
  const sc2 = makeNode('div');
  el.parentElement = sc2; sc2.parentElement = body;
  sc.overflowY = 'visible';
  sc2.overflowY = 'auto'; sc2.scrollHeight = 3000; sc2.clientHeight = 300; sc2.rect = { top: 0, height: 300 };
  el.rect = { top: 0, height: 300 };
  fire(ros.filter((r) => r.targets.includes(el)));
  flushRaf();
  assert.equal((sc.listeners.scroll && sc.listeners.scroll.size) || 0, 0,
    '换容器后旧容器必须摘掉 scroll 监听');
  assert.equal((sc2.listeners.scroll && sc2.listeners.scroll.size) || 0, 1,
    '换容器后新容器必须挂上 scroll 监听');
  assert.ok(ros.every((r) => !r.targets.includes(sc)) && mos.every((m) => !m.targets.includes(sc)),
    '换容器后旧容器必须从 ResizeObserver / MutationObserver 上 unobserve');
  assert.ok(ros.some((r) => r.targets.includes(sc2)) && mos.some((m) => m.targets.includes(sc2)),
    '换容器后新容器必须被 RO / MO 观察');

  // 卸载：迟挂的监听与观察器都要解绑
  qpCleanups.forEach((fn) => fn());
  assert.equal((sc.listeners.scroll && sc.listeners.scroll.size) || 0, 0,
    '卸载时必须移除补挂的 scroll 监听');
  assert.ok(ros.every((r) => r.disconnected) && mos.every((m) => m.disconnected),
    '卸载时必须断开 ResizeObserver / MutationObserver');
}

// ── B4-b3：#532 S4-2 视口内核外的缓冲行 / 卡只画同布局骨架、不挂图片 src ───────────────
// 行为判据（不是 grep）：把 quick-panel 的 qpRenderRow / qpRenderCard / qpRenderList 与
// picker 的 renderPickerPickCard / renderPickerHiddenBody **原函数**放进最小 React 替身，
// 按 nearFrom/nearTo 渲染两行 / 两张卡：只有内核内的条目出现 img（没有 src ⇒ 不解码、
// 不驻留显存），窗口外的条目保留同布局结构（卡仍占同高、行仍有 thumb 底块）但无 img。
{
  const qpSrc = readFileSync(new URL('../src/ui/quick-panel.js', import.meta.url), 'utf8');
  const pmSrc = readFileSync(new URL('../src/picker/picker-modal.js', import.meta.url), 'utf8');
  const fnOf = (face, name) => {
    const m = new RegExp('function ' + name + '\\([^)]*\\) \\{').exec(face);
    assert.ok(m, 'B4-b3 装置自检：源码里切得出 function ' + name + '(…) {');
    return m[0] + braceBody(face, name) + '}';
  };
  const ReactStub = {
    Fragment: 'Fragment',
    createElement(type, props, ...children) { return { type, props: props || {}, children }; },
  };
  const qCtx = {
    React: ReactStub,
    applySelection() {}, cardKeyDown() {}, requestDeleteWallpaper() {},
    CARD_TYPE_LABELS: { video: '视频', scene: '场景' },
    wallpaperSourceOf: () => 'we', wallpaperSourceLabel: () => 'WE 库',
    weT: (s) => s, qpTypes: () => [{}, {}, {}, {}],
  };
  vm.createContext(qCtx);
  new vm.Script([
    fnOf(qpSrc, 'qpRenderRow'), fnOf(qpSrc, 'qpRenderCard'), fnOf(qpSrc, 'qpRenderSpacer'), fnOf(qpSrc, 'qpRenderList'),
    'globalThis.__qpRender = { qpRenderRow, qpRenderCard, qpRenderList };',
  ].join('\n'), { filename: 'quick-panel-render.js' }).runInContext(qCtx);
  const pCtx = {
    React: ReactStub,
    cardKeyDown() {}, requestDeleteWallpaper() {}, hideWallpapers() {}, restoreWallpapers() {}, applySelection() {},
    CARD_TYPE_LABELS: { video: '视频', scene: '场景' },
    wallpaperSourceOf: () => 'we', wallpaperSourceLabel: () => 'WE 库',
    weT: (s) => s,
    renderConfirmRow: () => null,
    renderPickerVSpacer: (key, h) => ({ type: 'div', props: { className: 'we-picker__vspacer', style: { height: h + 'px' } }, children: [] }),
  };
  vm.createContext(pCtx);
  new vm.Script([
    fnOf(pmSrc, 'renderPickerPickCard'), fnOf(pmSrc, 'renderPickerHiddenBody'),
    'globalThis.__pickerRender = { renderPickerPickCard, renderPickerHiddenBody };',
  ].join('\n'), { filename: 'picker-card-render.js' }).runInContext(pCtx);
  const walk = (node, fn) => {
    if (Array.isArray(node)) { node.forEach((n) => walk(n, fn)); return; }
    if (!node || typeof node !== 'object') return;
    fn(node);
    (Array.isArray(node.children) ? node.children : []).forEach((c) => walk(c, fn));
  };
  const imgsIn = (node) => { const out = []; walk(node, (n) => { if (n.type === 'img') out.push(n); }); return out; };
  const tokensIn = (node) => {
    const out = [];
    walk(node, (n) => {
      const cls = n.props && typeof n.props.className === 'string' ? n.props.className : '';
      cls.split(/\s+/).filter(Boolean).forEach((t) => out.push(t));
    });
    return out;
  };
  const rows = [
    { id: 1, title: 'A', preview: '/p/1', type: 'video' },
    { id: 2, title: 'B', preview: '/p/2', type: 'video' },
  ];
  const sel = { id: 99 };
  const cardsOf = (root) => { const out = []; walk(root, (n) => { const cls = n.props && typeof n.props.className === 'string' ? n.props.className : ''; if (cls.split(/\s+/).includes('we-qp__card')) out.push(n); }); return out; };
  // 卡片档：2 张，内核只含第 0 张（near [0,1)）⇒ 第 1 张是骨架、无 img，但仍是一张同布局卡。
  const cardRoot = qCtx.__qpRender.qpRenderList(null, rows, 'cards', true, 0, 0, '', [], [], sel, null, 0, 1);
  const cards = cardsOf(cardRoot);
  const cardImgs = imgsIn(cardRoot);
  assert.equal(cards.length, 2, '窗口外卡必须仍在 DOM 里（同布局骨架，不是被删掉/塌陷）');
  assert.equal(cardImgs.length, 1, '只有内核内的卡挂 img（1 张），窗口外缓冲卡不得挂图片 src');
  assert.equal(cardImgs[0].props.src, '/p/1', '内核内的卡照常挂 preview src');
  assert.ok(tokensIn(cards[1]).includes('we-qp__card-skeleton'), '窗口外卡必须有骨架占位（同尺寸底块）');
  assert.ok(!tokensIn(cards[0]).includes('we-qp__card-skeleton'), '内核内的卡不得画骨架');
  // 列表档：2 行，内核只含第 0 行 ⇒ 第 1 行无 img、thumb 带 --skeleton，行仍在。
  const rowRoot = qCtx.__qpRender.qpRenderList(null, rows, 'list', false, 0, 0, '', [], [], sel, null, 0, 1);
  const rowImgs = imgsIn(rowRoot);
  assert.equal(tokensIn(rowRoot).filter((t) => t === 'we-qp__item').length, 2, '窗口外行必须仍在 DOM 里');
  assert.equal(rowImgs.length, 1, '只有内核内的行挂 img（1 张），窗口外缓冲行不得挂图片 src');
  assert.ok(tokensIn(rowRoot).includes('we-qp__item-thumb--skeleton'), '窗口外行的 thumb 必须带骨架类');
  // 负对照：near 覆盖整个窗口（未测量首窗 ≤ 30 条的情况）⇒ 2 张都挂图（判据不是恒真）。
  const allNear = qCtx.__qpRender.qpRenderList(null, rows, 'cards', true, 0, 0, '', [], [], sel, null, 0, 2);
  assert.equal(imgsIn(allNear).length, 2, 'negative control S4-2：内核覆盖全窗时两张卡必须都挂图');
  assert.ok(!tokensIn(allNear).includes('we-qp__card-skeleton'), 'negative control S4-2：全窗内核内不得出现骨架');
  // 不给 near（其它调用点）按内核内处理：qpRenderCard(w, sel) 仍挂图。
  assert.equal(imgsIn(qCtx.__qpRender.qpRenderCard({ id: 1, title: 'A', preview: '/p/1', type: 'video' }, sel)).length, 1,
    '旧调用点（不传 near）必须保持原行为：照常挂图');
  // picker 卡片（normal / hidden 共用同一 near 语义）：near=false → 无 img + 骨架；无预览 → 仍占位文案。
  const pickCtx = { sel: { id: 1, batchMode: false, batchSelected: [] }, onPickCard() {} };
  const w2 = { id: 2, title: 'B', preview: '/p/2', type: 'video', own: false };
  const nearCard = pCtx.__pickerRender.renderPickerPickCard(pickCtx, w2, false, new Set(), false);
  const farCard = pCtx.__pickerRender.renderPickerPickCard(pickCtx, w2, false, new Set(), true);
  assert.equal(imgsIn(nearCard).length, 0, 'picker 窗口外缓冲卡不得挂图片 src');
  assert.ok(tokensIn(nearCard).includes('we-picker__card-skeleton'), 'picker 窗口外缓冲卡必须画骨架');
  assert.equal(imgsIn(farCard).length, 1, 'picker 内核内卡照常挂图');
  assert.ok(!tokensIn(farCard).includes('we-picker__card-skeleton'), 'picker 内核内卡不得画骨架');
  assert.equal(imgsIn(pCtx.__pickerRender.renderPickerPickCard(pickCtx, w2, false, new Set())).length, 1,
    'picker 旧调用点（不传 near）必须保持原行为：照常挂图');
  const noPreview = pCtx.__pickerRender.renderPickerPickCard(pickCtx, { id: 3, title: 'C', preview: null, type: 'video', own: false }, false, new Set(), false);
  assert.ok(tokensIn(noPreview).includes('we-picker__card-placeholder'), '无预览卡（即使窗口外）仍显示「无预览」占位，不画骨架');
  // hidden 页内联卡片同样按内核区间决定是否挂图。
  const hiddenCtx = { hiddenList: rows, armedConfirm: '', onArmConfirm() {}, onDisarmConfirm() {}, cdMode: false, gridRef: null };
  const hiddenRoot = pCtx.__pickerRender.renderPickerHiddenBody(hiddenCtx, { items: rows, topH: 0, btmH: 0, nearFrom: 0, nearTo: 1 });
  const hiddenCards = []; walk(hiddenRoot, (n) => { const cls = n.props && typeof n.props.className === 'string' ? n.props.className : ''; if (cls.split(/\s+/).includes('we-picker__card')) hiddenCards.push(n); });
  assert.equal(hiddenCards.length, 2, '已隐藏页两张卡都在（窗口外不删卡）');
  assert.equal(imgsIn(hiddenRoot).length, 1, '已隐藏页只有内核内的卡挂 img');
  assert.ok(tokensIn(hiddenRoot).includes('we-picker__card-skeleton'), '已隐藏页窗口外卡必须画骨架');
  // 装配侧把内核下标传进渲染器（不是只靠上面的直接调用）：normal / hidden 两处 map 都要传 near。
  assert.ok(pmSrc.includes('renderPickerPickCard(ctx, w, draft, draftIdSet, i >= normalWin.nearFrom && i < normalWin.nearTo)'),
    'normal 页 map 必须把 [{nearFrom,nearTo}) 的内核判定传给 renderPickerPickCard');
  assert.ok(pmSrc.includes('i >= hiddenWin.nearFrom && i < hiddenWin.nearTo'),
    'hidden 页 map 必须把 [{nearFrom,nearTo}) 的内核判定用于挂图判定');
  assert.ok(/const nearFrom = meas[\s\S]{0,120}vwin\.coreStart/.test(pmSrc) && /const nearTo = meas[\s\S]{0,120}vwin\.coreEnd/.test(pmSrc),
    'pickerWindow 必须把 vwin 的 coreStart/coreEnd 折进 items 切片相对下标 nearFrom/nearTo');
  // 样式必须在（骨架同尺寸覆盖）：
  const quickCss = readFileSync(new URL('../src/styles/quick.js', import.meta.url), 'utf8');
  const panelCss = readFileSync(new URL('../src/styles/panel.js', import.meta.url), 'utf8');
  assert.ok(quickCss.includes('.we-qp__card-skeleton {') && quickCss.includes('.we-qp__item-thumb--skeleton {'),
    'quick 面板骨架样式必须在（否则普通色卡下骨架无底色）');
  assert.ok(panelCss.includes('.we-picker__card-skeleton {'), 'picker 卡片骨架样式必须在');
}

// ── B4-c：设置页「外观 / 播放」两节也已拆成"派生 + 装配"，标记移进了子渲染器 ──────────
// `renderAppearanceFontSection` / `renderMascotTab` / `renderEffectsPlaybackSection` 不再内联
// 那几棵子树（字体角色 / 组件表、吉祥物卡片一排、转码进度条）的标记。判据盯**代码**：
// 装配函数体内不得再出现那批标记，且必须调子渲染器；负对照证明同一条判据能判出
// "标记确实在子渲染器里"（否则是个恒真判据）。
{
  // P-C 第一刀：字体节（连同它的 `renderFont*` 子渲染器）已随子包出产物 ⇒ 这一族的"运行时真实
  // 作用域"从"主包页签族"变成"主包页签族 ∪ 字体包的节源码"。判据强度不变（还是同一批标记与
  // 声明序），只是取文来源跟着实现走 —— 不并上它，HELPERS 那五条会以"找不到"的形式假红。
  const fontsSectionSrc = readFileSync(
    new URL('../packages/fonts/src/appearance-font-section.js', import.meta.url), 'utf8');
  // P-D S3d：播放配置两节（倍速/帧率上限、适配/翻转）也随子包出产物 ⇒ 同一条并集口径再补上壁纸包
  // 的播放节源码（renderTranscodeProgress 与 renderEffectsPlaybackSection 仍同工厂作用域，判据强度不变；
  // 不并 = HELPERS 与「派生+装配」判据会以「找不到」的形式假红）。
  const playbackSectionSrc = readFileSync(
    new URL('../packages/media-bridge/src/playback-rate-section.js', import.meta.url), 'utf8');
  const src = panelText() + '\n;\n' + fontsSectionSrc + '\n;\n' + playbackSectionSrc;   // 刀4：页签族并集（helper 声明顺序判据按构建序）。
  const bodyOf = (name) => {
    const i = src.indexOf('function ' + name + '(');
    assert.ok(i >= 0, '找不到 ' + name + '（判据不得空转）');
    const j = src.indexOf('\n  function ', i + 1);
    return src.slice(i, j === -1 ? src.length : j);
  };
  const HELPERS = ['renderFontGlobalFamily', 'renderFontColorRoles', 'renderFontTypeRoles',
    'renderFontComponents', 'renderFontSet', 'renderMascotFormCards', 'renderTranscodeProgress'];
  for (const n of HELPERS) {
    assert.ok(src.includes('function ' + n + '('),
      '设置页子渲染器 ' + n + ' 必须存在（工厂作用域声明）');
  }
  const GROUPS = [
    { consumer: 'renderAppearanceFontSection', calls: ['renderFontGlobalFamily(sel, onGlobalFamily',
      'renderFontColorRoles(sel, officialColorOf', 'renderFontTypeRoles(sel, typeRoles',
      'renderFontComponents(sel, onFontAdvanced', 'renderFontSet(fontSet)'] },
    { consumer: 'renderMascotTab', calls: ['renderMascotFormCards(sel, previewArt, previewW, previewH'] },
    { consumer: 'renderEffectsPlaybackSection', calls: ['renderTranscodeProgress(sel)'] },
  ];
  for (const g of GROUPS) {
    const ci = src.indexOf('function ' + g.consumer + '(');
    assert.ok(ci > 0, '找不到 ' + g.consumer + '（判据不得空转）');
    for (const c of g.calls) {
      const h = c.slice(0, c.indexOf('('));
      assert.ok(src.indexOf('function ' + h + '(') < ci,
        h + ' 必须在 ' + g.consumer + ' 之前声明（工厂作用域）');
      assert.ok(bodyOf(g.consumer).includes(c),
        g.consumer + ' 必须是"派生 + 装配"：直接调 ' + h);
    }
  }
  assert.ok(!bodyOf('renderMascotTab').includes('we-picker__mascot-carousel')
    && !bodyOf('renderEffectsPlaybackSection').includes('we-picker__prog-track')
    && !bodyOf('renderAppearanceFontSection').includes('we-picker__font-table'),
    '装配函数体内不得再内联那批子树标记（已移入子渲染器）');
  // 负对照：同一条判据对子渲染器本身必须判得出（标记确实在子渲染器里）——证明判据有牙。
  assert.ok(bodyOf('renderMascotFormCards').includes('we-picker__mascot-carousel')
    && bodyOf('renderTranscodeProgress').includes('we-picker__prog-track')
    && bodyOf('renderFontTypeRoles').includes('we-picker__font-table'),
    '负对照：mascot-carousel / prog-track / font-table 标记必须落在对应的子渲染器体内');
}

// ── 判据纪律：本文件不许有"log 形式的伪判据" ─────────────────────────────────
// `console.log('x (expect 1):', n === 1)` 在日志里**像**断言，实际不判真假 —— 产品改坏了
// 它照样 exit 0。棘轮**基线 0**：本文件必须一处都没有；
// `catch` 里的错误上报不是判据，排除在外。
{
  const selfSrc = readFileSync(new URL(import.meta.url), 'utf8');
  // 判据只认**以 `console.log(` 开头的语句**：伪判据都是这种形态，而本段自己的负对照行以
  // `assert.equal(` 开头（它的字符串字面量里正是带着 `console.log(… === …)` 样本）——
  // 不收紧就会被自己的对照绊倒（同 `docs/DEV-GUIDE.md` §4.7 约定 3 那条陷阱）。
  const isFakeJudgement = (line) => {
    const t = line.trim();
    if (!/^console\.log\(/.test(t)) return false;      // 不是 log 语句
    if (/catch|threw|\.message/.test(t)) return false; // 错误上报不是判据
    return /(===|!==|\.includes\(|\.length|\.some\(|\.every\()/.test(t) || /expect|应该|必须|不得/.test(t);
  };
  const fakeJudgements = (src) => src.split('\n')
    .map((line, i) => ({ n: i + 1, line }))
    .filter((x) => isFakeJudgement(x.line));
  const found = fakeJudgements(selfSrc);
  assert.equal(found.length, 0,
    'log 形式的伪判据必须为 0（39 处已清零，不许再出现）：行 ' + found.map((x) => x.n).join(','));
  // 负对照：把**变异输入**喂进同一条判据
  assert.equal(fakeJudgements("  console.log('x (expect 1):', n === 1);").length, 1,
    '负对照：log 形式的伪判据必须能被判出');
  assert.equal(fakeJudgements("  assert.equal(n, 1, 'x');").length, 0,
    '负对照：真断言不得被误伤');

  // 同族的第二种形态：`console.log('… present:', !!x)` 之后紧跟
  // `if (x) { …断言… }` —— 探测日志不判真假，而"缺失即跳过断言"让后面的判据**零覆盖仍绿**
  // （缺前置与通过同形，见 `docs/DEV-GUIDE.md` §4.7 约定 8 的反面）。判据只看**紧邻的非空行**是否
  // 用同一个标识符做 `if (x)`；`if (!x) assert.fail(…)` 那种"缺了就红"的正写法**不算**。
  const probeThenSkip = (src) => {
    const ls = src.split('\n');
    const out = [];
    ls.forEach((line, i) => {
      if (!/^console\.log\(/.test(line.trim())) return;
      const m = /!!\s*([A-Za-z_$][\w$]*)/.exec(line);
      if (!m) return;
      for (let k = i + 1; k < Math.min(ls.length, i + 4); k++) {
        const nxt = ls[k].trim();
        if (!nxt) continue;
        if (new RegExp('^if\\s*\\(\\s*' + m[1] + '\\b').test(nxt)) out.push({ n: i + 1 });
        break;
      }
    });
    return out;
  };
  const probeSkips = probeThenSkip(selfSrc);
  assert.equal(probeSkips.length, 0,
    '探测日志 + 紧跟的条件跳过必须为 0（缺前置不许与"通过"同形）：行 ' + probeSkips.map((x) => x.n).join(','));
  assert.equal(probeThenSkip("  console.log('x present:', !!w);\n  if (w) { assert.ok(1); }").length, 1,
    '负对照：探测日志 + 条件跳过必须能被判出');
  assert.equal(probeThenSkip("  console.log('x present:', !!w);\n  assert.ok(w, 'w 必须存在');").length, 0,
    '正对照：探测之后是硬断言 ⇒ 不算（判据不是恒真）');
  assert.equal(probeThenSkip("  console.log('x present:', !!w);\n  if (!w) assert.fail('缺 w');").length, 0,
    '正对照：「缺了就红」的写法不算');
  assert.equal(fakeJudgements("  catch (e) { console.log('threw:', e && e.message); }").length, 0,
    '负对照：catch 里的错误上报不得被当成判据');
}

// ── 拖动期的 live 档：色板 / 滑块每格只写"看得见的那部分" ─────────────────────
// 现场（用户实测）：在原生颜色轮盘里拖动时，**每格**都 `setSetting + emit()` —— emit 让整棵
// 面板（设置页那棵最重：字体表 + 12 个色块 + 字体集编辑器）重渲染，而 emit 的订阅者里那次
// **全量** applyEffects 还会重建字体样式表、同步场景音频、并读一次 `getComputedStyle`
//（壁纸透明度 > 0 时 ⇒ **强制同步样式计算**，整页 style recalc）—— 拖动因此发涩。
// 现在两档：`input`（拖动中）= 写值 + `applyEffects({ live: true })`（跳过与本次改动无关的
// 重活，样式变量照旧全量写）、**不 emit**；`change`（抬手）= 完整一次（emit → 全量 applyEffects）。
// 三层判据：① 两个行构造器把 live 传下去；② 会拖动的处理器都经 `commitLiveSetting` 收口；
// ③ **行为**：拿真 `src/effects.js` 在带间谍的 DOM 替身上跑，live 档必须不读 getComputedStyle、
// 不碰字体 / 场景音频，但照样写样式变量；同一份替身下无参调用必须**两样都做**（负对照）。
{
  // 取文口径：客户端正文族（正文 + src/client/*.js 助手模块）。播放/外观处理器搬出正文后，
  // 按单文件读会让 declOf('onVideoVolume') 取到空串（判据恒假）。
  const clientSrc = clientText();
  const effectsText = readFileSync(new URL('../src/effects.js', import.meta.url), 'utf8');
  const declOf = (name) => {
    const i = clientSrc.indexOf('function ' + name + '(') >= 0
      ? clientSrc.indexOf('function ' + name + '(') : clientSrc.indexOf('const ' + name + ' = ');
    return i < 0 ? '' : clientSrc.slice(i, i + 700);
  };
  // ① 行构造器：input 传 true、change 传 false（拖动档 / 抬手档的分界就在这两处）。
  assert.ok(clientSrc.includes('onInput: (e) => { liveFill(e.currentTarget); onInput(Number(e.target.value), true); }'),
    'SliderRow 的 input 必须走拖动档（live=true）并就地更新 --we-fill');
  assert.ok(clientSrc.includes('onChange: (e) => onInput(Number(e.target.value), false),'),
    'SliderRow 的 change 必须是抬手档（live=false）');
  // 滑块右侧那格必须是**数值回显**（值 + 单位），不是只印一个单位 —— 拖动期由 liveFill
  // 就地改写同一格（面板全域生效：每个走 SliderRow 的控件都受益）。
  // ⚠️ 合并 #135 订正：旧调用点传的是**已格式化的"值+单位"整串**（如 `35 + "%"`），
  // 直接 `String(v) + unit` 会拼成 "3535%"、拖动期还会叠出陈旧单位 —— 现在按
  // "串里有没有数字"分两口径：裸单位（新滑杆）回显值 + 单位；预格式化整串（旧调用点）原样。
  assert.ok(clientSrc.includes('const preformatted = /\\d/.test(unit);')
    && clientSrc.includes('}, readout(value)),'),
    'SliderRow 第三格必须回显（readout(value)：裸单位 = 值 + 单位；预格式化整串 = 原样）');
  assert.ok(clientSrc.includes('if (out && !preformatted) out.textContent = readout(el.value);'),
    'SliderRow 拖动期就地改写右侧数值（仅裸单位口径；预格式化旧口径保持 main 既有观感）');
  // 可输入数值区（SliderRow 的 numberEdit）：编辑期**必须不受控**。
  // 为什么钉这条：受控写法（value 由设置渲染 + 每敲一键写设置）在"删空重打"这一路会自锁 ——
  // 退格把框清成空串，空串不是合法值 ⇒ 不写设置 ⇒ React 把旧值渲回去 ⇒ 用户看到"数字删不掉"
  // （实测报回来的原话：「我在输入框里不能删除已有数字」）。修法 = 本地 draft + 回车 / 失焦提交：
  //   · 正向：编辑期给 defaultValue（不受控）、提交走 onCommit、空串直接放弃编辑；
  //   · 负向对照：**不许**再出现"每键写设置"的那种受控 input（onInput 里直接调 onInput(…, true)）。
  assert.ok(clientSrc.includes('function NumberValueInput(props)')
    && clientSrc.includes('...(editing ? { defaultValue: draft } : { value: String(value) }),'),
    '可输入数值区必须走 NumberValueInput（编辑期 defaultValue 不受控）');
  assert.ok(clientSrc.includes('if (s === "") return;'),
    '可输入数值区的空串必须是"放弃编辑"（否则删空会被当成 0 写进去）');
  // 负向对照：受控 + 每键写设置的那种写法不许回来。
  assert.ok(!/we-picker__value-input[\s\S]{0,900}?onInput: \(e\) => \{[\s\S]{0,300}?onInput\(Number\(raw\), true\)/.test(clientSrc),
    '可输入数值区不得每敲一键就写设置（那正是"数字删不掉"的成因）');
  assert.ok(clientSrc.includes('onInput: (e) => onPick(e.target.value, true),')
    && clientSrc.includes('onChange: (e) => onPick(e.target.value, false),'),
    'swatchRow 的自定义色盘必须同样分 input / change 两档');
  // ② 会拖动的处理器都收口到同一条：写值 + （live ? 只应用样式 : emit）。
  const DRAGGABLE = ['onScrim', 'onWallpaperOpacity', 'onBorder', 'onBlur', 'onWallpaperBlur',
    'onBackgroundBrightness', 'onBackgroundContrast', 'onBackgroundSaturate', 'onAccent',
    'onGlassColor', 'onGlassAlpha', 'onSidebarBlur', 'onSidebarAlpha', 'onSidebarColor',
    'onSidebarContentAlpha', 'onSidebarContentColor', 'onCaretColor'];
  const notRouted = DRAGGABLE.filter((n) => !declOf(n).includes('commitLiveSetting('));
  assert.equal(notRouted.length, 0, '拖动类处理器必须经 commitLiveSetting（拖动档不 emit）：' + notRouted.join(', '));
  assert.ok(declOf('commitLiveSetting').includes('if (live) applyEffects({ live: true });')
    && declOf('commitLiveSetting').includes('else emit();'),
    'commitLiveSetting 必须只有这两个分支（live ⇒ 只应用样式；抬手 ⇒ emit，全量那一次由订阅者跑）');
  // 音量滑块不走 applyEffects（它直接改 media 元素），但同样要"拖动不 emit"。
  assert.ok(declOf('onVideoVolume').includes('if (!live) emit();'),
    'onVideoVolume 拖动档必须跳过 emit（音量本身照样即时生效）');
  // ③ 行为：真 effects.js + 间谍替身。`with` + Proxy 让未知自由名自动得到记录用的替身
  //   （不必手抄一份依赖清单；清单漏一个就会以 ReferenceError 响亮地红）。
  const props = [];
  const named = [];
  const spy = { gets: 0 };
  const noop = () => {};
  const stubTarget = {
    selection: {
      scrim: 0, wallpaperOpacity: 40, accent: '#4f8cff', glassColor: '#ffffff', glassAlpha: 0,
      blur: 0, border: 0, fontCustom: true, caretColor: '', sidebarBlur: 0, sidebarAlpha: 0,
      sidebarColor: '#ffffff', sidebarContentAlpha: 0, sidebarContentColor: '', sidebarGlass: true,
      glassWindow: false, wallpaperBlur: 0, backgroundBrightness: 100, backgroundContrast: 100,
      backgroundSaturate: 100, objectFit: 'cover', flip: false,
    },
    document: {
      body: {
        style: {
          setProperty: (k, v) => { props.push(k + '=' + v); },
          removeProperty: (k) => { props.push('-' + k); },
        },
        setAttribute: noop, removeAttribute: noop, hasAttribute: () => false, offsetHeight: 1,
      },
      getElementById: () => null,
    },
    getComputedStyle: () => { spy.gets++; return { getPropertyValue: () => '' }; },
    GLASS_SATURATE: 1.3, SCRIM_ID: 'we-scrim', LAYER_ID: 'we-layer',
    adapterCaps: () => ({ target: 'plain-browser' }),
    detectMicaSupport: () => true, detectSoftwareRender: () => false,
    useLegacySaturateCoupling: () => false,
    weClampSurfaceColor: (hex) => hex,
    // 名字被记录下来的替身（字体样式表 / 场景音频 / 光标注入 —— 拖动档一概不该碰）
    snapshotHostFontDefaults: () => { named.push('snapshotHostFontDefaults'); },
    applyComponentFonts: () => { named.push('applyComponentFonts'); },
    removeFontStyles: () => { named.push('removeFontStyles'); },
    removeComponentFonts: () => { named.push('removeComponentFonts'); },
    applyCaretStyles: () => { named.push('applyCaretStyles'); },
    removeCaretStyles: () => { named.push('removeCaretStyles'); },
    syncSceneAudio: () => { named.push('syncSceneAudio'); },
    resolveWallpaperFadeBg: () => '#000000',
  };
  const scope = new Proxy(stubTarget, {
    // 只接管"替身里有"或"全局也没有"的名字 —— 否则连 `Math` / `String` 也会被当成自由名
    // 拿到一个记录用的替身（第一版就是这样炸的）。
    has: (t, k) => (k in t) || !(k in globalThis),
    get: (t, k) => (k in t ? t[k] : () => { named.push(String(k)); return undefined; }),
    set: () => true,
  });
  // `new Function` 不是模块环境 ⇒ 先剥掉 `export { … }`（构建期内联时也是这么剥的；
  // 共享实现见 test/tools/js-text.mjs 的 stripExportBlocks —— 别在这里再抄一份正则）。
  const effectsBody = stripExportBlocks(effectsText);
  const mod = new Function('__scope', 'with (__scope) { ' + effectsBody + '\nreturn { applyEffects, clearEffects }; }')(scope);
  const run = (opts) => {
    props.length = 0; named.length = 0; spy.gets = 0;
    mod.applyEffects(opts);
    return { props: props.slice(), named: named.slice(), gets: spy.gets };
  };
  // 冷启动边界：**第一次** applyEffects 就是拖动档（缓存还空着）时允许算一次 —— 之后不再算。
  const cold = run({ live: true });
  assert.ok(cold.gets <= 1 && cold.props.length >= 15 && cold.props.some((p) => p.startsWith('--we-accent-src=')),
    '拖动档冷启动（无缓存）：最多算一次淡出底色，但样式变量照写 —— 写了 ' + cold.props.length + ' 个');
  run(); // 抬手档：算出并缓存淡出底色
  const live = run({ live: true });
  assert.ok(live.props.length >= 15 && live.props.some((p) => p.startsWith('--we-accent-src=')),
    '拖动档照样写样式变量（不是提前 return 的空转）—— 写了 ' + live.props.length + ' 个');
  assert.equal(live.gets, 0,
    '拖动档不得读 getComputedStyle（那就是每格一次强制同步样式计算，拖动发涩的主因）');
  assert.equal(live.named.filter((n) => ['snapshotHostFontDefaults', 'applyComponentFonts', 'removeFontStyles',
    'removeComponentFonts', 'syncSceneAudio'].includes(n)).length, 0,
    '拖动档不得重建字体样式表 / 同步场景音频（与本次拖动无关）：' + live.named.join(', '));
  const full = run();
  assert.ok(full.gets >= 1, '负对照：抬手档（无参）必须走完整路 —— 该读的读（getComputedStyle 至少 1 次）');
  assert.ok(full.named.includes('snapshotHostFontDefaults') && full.named.includes('applyComponentFonts'),
    '负对照：抬手档必须重建字体样式表（fontCustom=true ⇒ snapshot + apply）');
  assert.ok(full.named.includes('syncSceneAudio'), '负对照：抬手档必须同步场景音频');
  assert.ok(full.named.includes('removeWallpaperFadeBg') === false, '（防呆：名字记录器本身工作正常）');
}

// ── #159①：宿主切深浅主题后，淡出底色缓存必须被清掉（行为级）────────────────────
// 事故：`--we-wallpaper-fade-bg` 是 .we-layer 那块 z-index −2 衬底的底色（透明底色会让
// backdrop-filter 失效，所以必须垫一个实色），而它的解析结果缓存在 effects.js 的
// `lastFadeBg` 里、**只在 applyEffects 被调用时**重算。宿主切主题（翻转 body 的
// data-ds-dark-theme）不会调用我们，本仓唯一的主题订阅（theme-follow）由开关门控、
// 默认关 ⇒ 缓存停在旧主题的底色上，而它给**每一面玻璃**当衬底 ⇒ 整页被染成过期色。
// 判据走真 src/effects.js（与上面那条拖动档判据同一个 with 挂载台），四件：
//   ① 观察者真的挂在 body 上、只认 data-ds-dark-theme、且幂等（只挂一个）；
//   ② 负对照：翻转属性但**不派发** ⇒ 拖动档仍旧值（证明缓存确实是黏的，判据不是空转）；
//   ③ 派发之后拖动档必须拿到新主题的底色；
//   ④ clearEffects 必须断开（否则卸载后观察者留在宿主 DOM 上）。
{
  const fxSrc = readFileSync(new URL('../src/effects.js', import.meta.url), 'utf8');
  const fxProps = [];
  const fxBody = {
    style: { setProperty: (k, v) => fxProps.push(k + '=' + v), removeProperty: (k) => fxProps.push('-' + k) },
    _attrs: new Set(),
    setAttribute(k) { this._attrs.add(k); },
    removeAttribute(k) { this._attrs.delete(k); },
    hasAttribute(k) { return this._attrs.has(k); },
    offsetHeight: 1,
  };
  const fxObservers = [];
  class FakeMutationObserver {
    constructor(cb) { this.cb = cb; this.disconnected = false; fxObservers.push(this); }
    observe(target, opts) { this.target = target; this.opts = opts; }
    disconnect() { this.disconnected = true; }
  }
  const fxTarget = {
    selection: {
      scrim: 0, wallpaperOpacity: 40, accent: '#4f8cff', glassColor: '#ffffff', glassAlpha: 0,
      blur: 0, border: 0, fontCustom: false, caretColor: '', sidebarBlur: 0, sidebarAlpha: 0,
      sidebarColor: '#ffffff', sidebarContentAlpha: 0, sidebarContentColor: '', sidebarGlass: true,
      glassWindow: false, wallpaperBlur: 0, backgroundBrightness: 100, backgroundContrast: 100,
      backgroundSaturate: 100, objectFit: 'cover', flip: false,
    },
    document: {
      body: fxBody,
      getElementById: () => null,
      createElement: () => ({ style: {}, dataset: {} }),
      head: { appendChild: () => {} },
    },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    MutationObserver: FakeMutationObserver,
    GLASS_SATURATE: 1.3, SCRIM_ID: 'we-scrim', LAYER_ID: 'we-layer',
    adapterCaps: () => ({ target: 'plain-browser' }),
    detectMicaSupport: () => true, detectSoftwareRender: () => false,
    useLegacySaturateCoupling: () => false,
    weClampSurfaceColor: (hex) => hex,
    snapshotHostFontDefaults: () => {}, applyComponentFonts: () => {}, removeFontStyles: () => {},
    removeComponentFonts: () => {}, applyCaretStyles: () => {}, removeCaretStyles: () => {},
    syncSceneAudio: () => {},
  };
  const fxScope = new Proxy(fxTarget, {
    has: (t, k) => (k in t) || !(k in globalThis),
    get: (t, k) => (k in t ? t[k] : () => undefined),
    set: () => true,
  });
  const fxMod = new Function('__scope',
    'with (__scope) { ' + stripExportBlocks(fxSrc) + '\nreturn { applyEffects, clearEffects }; }')(fxScope);
  // 只走**拖动档**：那是唯一读缓存的路径（抬手档无论如何都会重算）。
  const liveFadeBg = () => {
    fxProps.length = 0;
    fxMod.applyEffects({ live: true });
    return fxProps.filter((p) => p.startsWith('--we-wallpaper-fade-bg=')).pop();
  };
  assert.equal(liveFadeBg(), '--we-wallpaper-fade-bg=#ffffff', '冷启动（无暗色属性）的衬底 = 纯白');
  const watch = fxObservers[0];
  assert.ok(fxObservers.length === 1 && watch && watch.target === fxBody
    && JSON.stringify(watch.opts) === JSON.stringify({ attributes: true, attributeFilter: ['data-ds-dark-theme'] }),
    '#159①：切主题的失效观察者必须挂在 body 上且只认 data-ds-dark-theme —— 实测 '
    + fxObservers.length + ' 个 / ' + JSON.stringify(watch && watch.opts));
  fxBody.setAttribute('data-ds-dark-theme');
  assert.equal(liveFadeBg(), '--we-wallpaper-fade-bg=#ffffff',
    '负对照：属性翻转但观察者没回调时，拖动档必须仍拿旧值（否则这条判据测的就不是缓存失效）');
  assert.equal(fxObservers.length, 1, '观察者只许挂一次（幂等）：实测 ' + fxObservers.length);
  watch.cb([{ type: 'attributes' }]);
  assert.equal(liveFadeBg(), '--we-wallpaper-fade-bg=#000000',
    '#159①：切到深色后拖动档必须重算到 #000000（缓存被失效）');
  // ── #194②：宿主切深浅色时**必须当场重算并写回**，只"失效"是不够的 ────────────────
  // 用户口径（issue #194 第二条）：切深浅色后只有插件自己的浮层跟上（它们的取色走 CSS 的
  // `body[data-ds-dark-theme]` 孪生、浏览器自己换），**主页面**要"点进设置随便切一个项目"
  // 才跟着变 —— 因为主页面那层玻璃等的是这条衬底变量，而"只失效"的语义就是"等下一次
  // applyEffects"，而那次永远由用户改设置触发。
  // 判据（唯一真源）：把"主题翻转"喂给一个观察者，看它有没有把新值写到 body 上。
  const backdropWrittenOnFlip = (w) => {
    fxProps.length = 0;
    w.cb([{ type: 'attributes' }]);
    return fxProps.filter((p) => p.startsWith('--we-wallpaper-fade-bg=')).pop();
  };
  assert.equal(backdropWrittenOnFlip(watch), '--we-wallpaper-fade-bg=#000000',
    '#194②：切深浅色 ⇒ 观察者必须**当场**重算并写回衬底（只清缓存 = 症状本身）');
  // 负对照：同一个判据喂给"只失效、不重算"的旧观察者 ⇒ 一个字节都不许写。
  const legacyWatch = new FakeMutationObserver(() => { /* #159① 旧行为：只清缓存 */ });
  assert.equal(backdropWrittenOnFlip(legacyWatch), undefined,
    'negative control: 只失效不重算的旧观察者必须被这条判据判出（它确实一个字节都没写）');
  fxMod.clearEffects();
  assert.ok(watch.disconnected, '#159①：clearEffects 必须断开主题观察者（否则卸载后它还挂在宿主 DOM 上）');
  // 装置自检（**不是**产品判据）：上一条断言的是桩的标志位，只有先证明"没调过 disconnect 的
  // 观察者不会被判成已断开"，上一条才可能是假的（DEV-GUIDE §4.7 约定 8：判据被中和时必须变红）。
  const neverDisconnected = new FakeMutationObserver(() => {});
  neverDisconnected.observe(fxBody, {});
  assert.ok(neverDisconnected.disconnected === false,
    'negative control: 没调 disconnect 的观察者不许判成已断开');
}

// ── #148 宿主半：焦点被**无手势地**搬进壁纸帧时必须交还给用户本来在用的元素 ──────────
// 事故：壁纸（WE 场景 / 网页）每 0.9–3.6 s 调一次 `element.focus()`，把键盘从 DSH 手里拿走 ——
// 用户在输入框打字、输入法候选到一半就断。壁纸帧那一半在 `lib/we-focus-guard.js`（手势窗口），
// 这里钉**宿主文档**那一半：帧内改不到的路径（跨源 `top.focus()`、`autofocus`、`showModal()`、
// `label` 转发）把焦点搬走后，由宿主把它搬回来。判据四件：
//   ① 装上的监听器清单 + 自证对象（真机可核）；
//   ② 三条判据**同时**成立才交还，每条都配一条负对照（焦点落在宿主元素上 / 有真实手势 /
//      focusout 来自别的元素）；
//   ③ 两道保险（记住项过期 / 交还频率）各自负对照；
//   ④ 拆除函数摘干净、可重装，且重复安装不叠加。
// 全部走**真 src/wallpaper/focus-handback.js**（`with` + Proxy 的同一套挂载台；未知自由名直接抛，
// 漏抄依赖清单会响亮地红）。
{
  const fhSrc = readFileSync(new URL('../src/wallpaper/focus-handback.js', import.meta.url), 'utf8');
  const buildFh = (source) => {
    const listeners = [];
    const focused = [];
    // ── 虚拟时钟（issue #210）──────────────────────────────────────────────────────
    // 本段判的全是**时序语义**：focusout 之后那一拍（模块里的 `setTimeout(handBack, 0)`）、
    // 1000ms 手势窗口、300ms 交还间隔、120000ms 记住项过期、拆除时清在途定时器。它们只由模块
    // 自己的 `Date.now()` / `setTimeout` / `clearTimeout` 决定。真等墙钟会让同一条判据随 CI 负载
    // 漂移 —— Windows runner 上实测过 `A3-F2 ... {"handbacks":1,"skipped":4}`（期望 skipped===3，
    // 同一 sha 的另一次 run 又绿，issue #210）。
    // 这里把这三个自由名注入 `with` scope（Proxy 的 `has` 对 target 里已有的键直接放行），模块每次
    // 读时钟 / 挂定时器都走这口队列 ⇒ 同一段序列永远同一结果。这不是"造假时钟骗过判据"：模块的行为
    // 一条没变、断言口径也一条没缩，只是把边界钉在精确的毫秒上（999ms 一定未到点、+101ms 一定到点），
    // 而墙钟版本连"刚好 1000ms"都只能碰运气。
    let vnow = 1e6;             // 起点离 0 远一点：`lastHandBackAt = 0` 的初始化不能被当成"刚交还过"
    let vseq = 0;
    let vqueue = [];
    class VDate extends Date {
      constructor(...args) { super(...(args.length ? args : [vnow])); }
      static now() { return vnow; }
    }
    const vSetTimeout = (fn, ms) => {
      const id = ++vseq;
      vqueue.push({ at: vnow + Math.max(Number(ms) || 0, 0), id, fn });
      return id;
    };
    const vClearTimeout = (id) => { vqueue = vqueue.filter((t) => t.id !== id); };
    // advance(ms)：把时钟推到 +ms，途中按"到点时刻 → 登记顺序"依次跑完所有到点的任务；任务里新挂的
    // 定时器只要也在目标时刻内就继续跑（所以 `0ms` 的任务会在 advance(0) 里跑完）。
    const advance = (ms) => {
      const target = vnow + Math.max(Number(ms) || 0, 0);
      for (let guard = 0; ; guard += 1) {
        if (guard > 10000) throw new Error('虚拟时钟：同一段 advance 里跑了超过 10000 个任务（疑似 0ms 自旋）');
        vqueue.sort((a, b) => (a.at - b.at) || (a.id - b.id));
        const next = vqueue[0];
        if (!next || next.at > target) break;
        vqueue.shift();
        vnow = next.at;         // 时钟只前进到该任务到点的那一刻
        next.fn();
      }
      vnow = target;
      return vnow;
    };
    const drop = (l) => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
    const win = {
      addEventListener: (t, fn) => { listeners.push({ on: 'window', t, fn }); },
      removeEventListener: (t, fn) => { drop(listeners.find((l) => l.on === 'window' && l.t === t && l.fn === fn)); },
    };
    const doc = {
      body: { tagName: 'BODY' }, documentElement: { tagName: 'HTML' }, activeElement: null,
      addEventListener: (t, fn) => { listeners.push({ on: 'document', t, fn }); },
      removeEventListener: (t, fn) => { drop(listeners.find((l) => l.on === 'document' && l.t === t && l.fn === fn)); },
    };
    const scope = new Proxy({ document: doc, window: win, Date: VDate, setTimeout: vSetTimeout, clearTimeout: vClearTimeout }, {
      has: (t, k) => (k in t) || !(k in globalThis),
      // 未知自由名直接抛：漏抄依赖清单要响亮地红，而不是悄悄拿到一个返回 undefined 的替身。
      get: (t, k) => (k in t ? t[k] : () => { throw new Error('focus-handback 引用了未预期的自由名 ' + String(k)); }),
      set: (t, k, v) => { t[k] = v; return true; },
    });
    const mod = new Function('__scope',
      'with (__scope) { ' + stripExportBlocks(source) + '\nreturn { installFocusHandback }; }')(scope);
    const hostInput = { tagName: 'INPUT', isConnected: true, focus: () => { focused.push('input'); } };
    const hostButton = { tagName: 'BUTTON', isConnected: true, focus: () => { focused.push('button'); } };
    const frame = { tagName: 'IFRAME', className: 'we-media we-iframe', isConnected: true };
    // 事件派发：同类型全部监听器都跑一遍（真实 DOM 里也是这样，我们只挂一份）。
    const fire = (type, target) => { for (const l of listeners.slice()) if (l.t === type) l.fn({ type, target }); };
    return { mod, listeners, focused, win, doc, hostInput, hostButton, frame, fire,
      advance, now: () => vnow, pendingTimers: () => vqueue.length };
  };
  const A = buildFh(fhSrc);
  const disposeA = A.mod.installFocusHandback();
  assert.ok(typeof disposeA === 'function', '#148 宿主半：installFocusHandback 必须返回拆除函数（挂 ctx.effect）');
  assert.ok(A.listeners.filter((l) => l.on === 'document').length === 5
    && A.listeners.filter((l) => l.on === 'window').length === 4,
    '#148 宿主半：监听器清单 = document 上 focusin/focusout/keydown/beforeinput/input（后三个只为刷新「最近使用」）+ window 上 pointerdown/mousedown/touchstart/keydown，实测 '
    + JSON.stringify(A.listeners.map((l) => l.on + ':' + l.t)));
  assert.ok(A.win.__weFocusHandback && A.win.__weFocusHandback.active === true,
    '#148 宿主半：状态必须挂到 window.__weFocusHandback 上（真机控制台自证"交还了几次"）');
  assert.equal(A.mod.installFocusHandback(), disposeA, '#148 宿主半：重复安装必须幂等（返回同一个拆除函数）');
  assert.equal(A.listeners.length, 9, '#148 宿主半：重复安装不许叠加第二套监听器，实测 ' + A.listeners.length);

  // ② 正常交还：用户在输入框里 → 焦点被搬进壁纸帧 → 搬回来。
  A.fire('focusin', A.hostInput);
  assert.equal(A.win.__weFocusHandback.lastEl, A.hostInput,
    '#148 宿主半：focusin 必须记住用户最后在用的那个元素');
  A.doc.activeElement = A.frame;
  A.fire('focusout', A.hostInput);
  A.advance(0);
  assert.deepEqual(A.focused, ['input'],
    '#148 宿主半：焦点被搬进壁纸帧 ⇒ 必须交还给用户本来在用的元素（实测 ' + JSON.stringify(A.focused) + '）');
  assert.equal(A.win.__weFocusHandback.handbacks, 1, '#148 宿主半：交还次数必须如实记账');
  // 壁纸帧自己拿到 focusin 时不许覆盖"记住的元素"（覆盖了 = 下一轮就没得交还，整条机制空转）。
  A.fire('focusin', A.frame);
  assert.equal(A.win.__weFocusHandback.lastEl, A.hostInput,
    '#148 宿主半：壁纸帧自己拿到 focusin 时不许覆盖记住的宿主元素');

  // §11 A3-F1：`lastHandBackAt` 现在挂在 state 上（不再是闭包局部）⇒ 每条负对照前**清零**。
  // 否则"刚刚交还过（< MIN_GAP_MS）"会抢在②③⑤任何一条判定之前 return，把负对照全变成假绿
  // —— 实测删掉 ②/③/⑤ 里任意一条判据，verify-client 仍然是 EXIT 0。
  const resetGap = () => { A.win.__weFocusHandback.lastHandBackAt = 0; };

  // ②负对照之一：焦点落进**宿主元素**（不是壁纸帧）⇒ 不交还（否则会和用户正常切焦点拉锯）。
  resetGap();
  A.doc.activeElement = A.hostButton;
  A.fire('focusin', A.hostInput);
  A.fire('focusout', A.hostInput);
  A.advance(0);
  assert.equal(A.win.__weFocusHandback.handbacks, 1,
    '负对照①：焦点落到宿主元素上时不许交还（否则用户每次点别处都被拽回来）');

  // ②负对照之二：`activeElement` 是壁纸帧但**已断开** ⇒ 不交还（聚焦一个不在文档里的元素毫无意义）。
  resetGap();
  A.doc.activeElement = { tagName: 'IFRAME', className: 'we-iframe', isConnected: false };
  A.fire('focusout', A.hostInput);
  A.advance(0);
  assert.equal(A.win.__weFocusHandback.handbacks, 1,
    '负对照②：壁纸帧已断开时不许交还');

  // ②负对照之三：focusout 来自**别的**元素 ⇒ 连判断都不进（否则每次 blur 都要走一轮）。
  resetGap();
  A.doc.activeElement = A.frame;
  A.fire('focusin', A.hostButton);
  const skipBefore = A.win.__weFocusHandback.skipped;
  A.fire('focusout', A.hostInput);
  A.advance(0);
  assert.ok(A.win.__weFocusHandback.handbacks === 1 && A.win.__weFocusHandback.skipped === skipBefore,
    '负对照③：focusout 的 target 不是记住的那个元素时不交还、也不记 skipped（只认"刚从它离开"）');

  // ③ 保险一：记住项过期（半天前点过的输入框不许被翻出来抢焦点）。
  //    ⚠️ 先把虚拟时钟推过 MIN_GAP、并**清零 lastHandBackAt** 再测：否则"没交还"可能是频率下限拦的，
  //    判据就不精确了（首版正是这样"看着绿、其实测的不是这条"—— 它掩盖了阳性对照的失败）。
  A.advance(320);
  resetGap();
  A.win.__weFocusHandback.lastAt = A.now() - 200000; // 虚拟时钟：把"半天前"钉在 200s 之前
  A.doc.activeElement = A.frame;
  const skippedBefore = A.win.__weFocusHandback.skipped;
  A.fire('focusout', A.hostButton);
  A.advance(0);
  assert.ok(A.win.__weFocusHandback.handbacks === 1 && A.win.__weFocusHandback.skipped === skippedBefore + 1,
    '#148 宿主半：记住项超过 STALE_MS 就不交还（且要记一次 skipped，真机据此区分"没触发"与"没装上"）');

  // ③ 阳性对照：间隔够、记住项新鲜 ⇒ 交还成立（同时也是下一条负对照的前提）。
  resetGap();
  A.win.__weFocusHandback.lastAt = A.now();
  A.fire('focusout', A.hostButton);
  A.advance(0);
  assert.equal(A.win.__weFocusHandback.handbacks, 2,
    '#148 宿主半：正常条件下交还成立（为下一条负对照提供前提）');

  // ③ 保险二：交还频率下限（壁纸高频夺焦时不至于把主线程拖成焦点乒乓）。
  A.doc.activeElement = A.frame;
  A.fire('focusout', A.hostButton);
  A.advance(0);
  assert.equal(A.win.__weFocusHandback.handbacks, 2,
    '#148 宿主半：两次交还之间必须隔 MIN_GAP_MS（紧随其后的第二次不许再交还）');
  A.advance(320);
  A.fire('focusout', A.hostButton);
  A.advance(0);
  assert.equal(A.win.__weFocusHandback.handbacks, 3,
    '负对照：间隔够了（320ms > MIN_GAP_MS）就必须恢复交还 ⇒ 上一条判的不是别的东西');

  // ④ 拆除：摘干净、标记 inactive、拆完不再交还。
  disposeA();
  assert.equal(A.listeners.length, 0, '#148 宿主半：拆除函数必须摘掉全部监听器，残留 ' + A.listeners.length);
  assert.equal(A.win.__weFocusHandback.active, false, '#148 宿主半：拆除后状态必须标记 inactive');
  A.doc.activeElement = A.frame;
  A.fire('focusout', A.hostButton);
  A.advance(0);
  assert.equal(A.win.__weFocusHandback.handbacks, 3, '负对照：拆除后不许再交还');
  assert.ok(typeof A.mod.installFocusHandback() === 'function', '#148 宿主半：拆除后必须能重新装上');

  // ④'' §11 A3-F2：手势窗口里跳过的交还**不永久丢失** —— 窗口关闭时自动补交一次。
  //    没有这一步：焦点进壁纸帧之后宿主收不到 keydown（`gestureAt` 就此冻结），唯一的触发
  //    路径（focusout 的那个 setTimeout）也不会再来 ⇒ 打字期间被夺走的焦点永久掉地。
  //    用**独立实例**，免得补交定时器插入上面那串计量序列。
  const R = buildFh(fhSrc);
  const disposeR = R.mod.installFocusHandback();
  R.fire('focusin', R.hostInput);
  R.fire('pointerdown', null); // 用户自己去点了壁纸 ⇒ 这一轮先跳过
  assert.ok(R.win.__weFocusHandback.gestureAt > 0,
    '#148 宿主半：window 上的四类手势必须刷新"最近真实交互"时间戳');
  R.doc.activeElement = R.frame;
  R.fire('focusout', R.hostInput);
  R.advance(0);
  assert.ok(R.win.__weFocusHandback.handbacks === 0 && R.win.__weFocusHandback.skipped === 1
    && R.focused.length === 0,
    'A3-F2 前提：手势窗口内先跳过（不许立刻交还，且要记一次 skipped），实测 '
    + JSON.stringify({ handbacks: R.win.__weFocusHandback.handbacks, skipped: R.win.__weFocusHandback.skipped, focused: R.focused }));
  R.advance(1150); // 窗口 1000ms 关闭 ⇒ 无需新的 focusout，补交自己发生
  assert.deepEqual(R.focused, ['input'],
    'A3-F2：手势窗口里跳过的交还必须在窗口关闭后补一次（实测 ' + JSON.stringify(R.focused) + '）');
  assert.equal(R.win.__weFocusHandback.handbacks, 1, 'A3-F2：补交也要如实记账');
  // 补交只有**一个在途定时器**：窗口里再来几次 focusout 不叠加、也不立刻交还。
  R.fire('pointerdown', null);
  R.doc.activeElement = R.frame;
  R.fire('focusout', R.hostInput);
  R.fire('focusout', R.hostInput);
  R.advance(0);
  assert.ok(R.win.__weFocusHandback.handbacks === 1 && R.win.__weFocusHandback.skipped === 3,
    'A3-F2：窗口内重复 focusout 不立刻补交、每次跳过都记账，实测 '
    + JSON.stringify({ handbacks: R.win.__weFocusHandback.handbacks, skipped: R.win.__weFocusHandback.skipped }));
  // 拆除必须清掉在途的补交定时器（否则拆完还有异步动静，真机上则是永远醒着的空定时器）。
  // 观测点 = `state.retrying`（自证面里就带着"有没有一个在途的补交定时器"）：只看 handbacks
  // 是抓不到的 —— 定时器即使活着也会被 handBack 首行的 `!active` 挡住，交还计数不变。
  assert.equal(R.win.__weFocusHandback.retrying, true,
    'A3-F2 前提：窗口内跳过一次之后必须真的挂着一个在途补交定时器（否则下一条判据没在判它）');
  disposeR();
  assert.equal(R.win.__weFocusHandback.retrying, false,
    'A3-F2/F5：拆除必须清掉在途的补交定时器（`retrying` 仍为 true = 定时器泄漏，实测被清掉后才是 false）');
  assert.equal(R.pendingTimers(), 0,
    'A3-F2/F5：拆除必须在队列里**真的清掉**在途补交定时器（只把 `retrying` 置 false 不够 —— 定时器还活着）');
  R.advance(1150);
  assert.equal(R.win.__weFocusHandback.handbacks, 1,
    'A3-F2：拆除后补交不许再发生（实测补交又在拆除后发生了）');

  // ④'''' #169 §3：focusout 排的 0ms 交还任务也要存句柄 —— 拆除只清 retryTimer 不够。
  //    观测点 = 虚拟定时器队列：`handBack` 首行的 `!active` 会挡住交还，只看 handbacks 抓不到
  //    "拆完还剩一个醒着的空定时器"；句柄没存时，dispose 清不掉它，队列里会留下 1 个。
  const H = buildFh(fhSrc);
  const disposeH = H.mod.installFocusHandback();
  H.fire('focusin', H.hostInput);
  H.doc.activeElement = H.frame;
  H.fire('focusout', H.hostInput);
  assert.equal(H.pendingTimers(), 1, '#169 §3 前提：focusout 必须真的排了一个在途的 0ms 交还任务');
  H.fire('focusout', H.hostInput);
  assert.equal(H.pendingTimers(), 2,
    '#169 §3：每次 focusout 都排一个 0ms 任务（既有语义：每次跳过都记账）⇒ 两个句柄都要入账');
  disposeH();
  assert.equal(H.pendingTimers(), 0,
    '#169 §3：拆除必须清掉 focusout 排的全部 0ms 交还任务（只清 retryTimer = 拆完它们仍会醒来）');
  H.advance(0);
  assert.equal(H.win.__weFocusHandback.handbacks, 0,
    '负对照：拆除后这些任务不许再交还（handbacks 必须保持 0）');

  // ④''' §11 A3-F2（issue #210）：手势窗口**未到点**时一次都不许补交。补交定时器若不等窗口就动手
  //    （或跳过时当场补交），用户在窗口里刚点的壁纸会被抢回焦点 —— 与"照他点的来"直接矛盾。虚拟时钟
  //    让这条判据钉在精确的边界上：999ms 一定未到点，再走 101ms 一定到点（墙钟版本只能碰运气）。
  const W = buildFh(fhSrc);
  W.mod.installFocusHandback();
  W.fire('focusin', W.hostInput);
  W.fire('pointerdown', null);
  W.doc.activeElement = W.frame;
  W.fire('focusout', W.hostInput);
  W.advance(0);
  assert.ok(W.win.__weFocusHandback.handbacks === 0 && W.win.__weFocusHandback.skipped === 1
    && W.win.__weFocusHandback.retrying === true,
    'A3-F2 前提：窗口内 skip 一次并挂上在途补交定时器，实测 '
    + JSON.stringify({ handbacks: W.win.__weFocusHandback.handbacks, skipped: W.win.__weFocusHandback.skipped, retrying: W.win.__weFocusHandback.retrying }));
  W.advance(999);
  assert.deepEqual(W.focused, [],
    'A3-F2：手势窗口未到点（999ms < 1000ms）时一次都不许补交，实测 ' + JSON.stringify(W.focused));
  W.advance(101);
  assert.deepEqual(W.focused, ['input'],
    'A3-F2：窗口到点（999 + 101 > 1000ms）后必须补交一次，实测 ' + JSON.stringify(W.focused));
  assert.equal(W.win.__weFocusHandback.handbacks, 1, 'A3-F2：到点补交也要如实记账');
  W.mod.installFocusHandback()();
  assert.equal(W.pendingTimers(), 0, 'A3-F2：拆除后虚拟队列里不许还留着补交定时器（否则它还会醒来）');
  W.advance(1150);
  assert.deepEqual(W.focused, ['input'],
    'negative control：拆除后到点不许补交（交还次数不变，实测 ' + JSON.stringify(W.focused) + '）');

  // ④' 环境能力：本仓的 verify 挂载台用 stub `document`（只有 body / style，没有 addEventListener）
  //     ⇒ 必须安静退场（返回 null、不抛、不留半个监听器）。实测 verify-transcode-state 的挂载台
  //     就是这种 document，`ctx.effect` 里抛会中断整条 apply（首版正是这样红的）。
  const bare = buildFh(fhSrc);
  bare.doc.addEventListener = undefined;
  let bareThrew = false;
  let bareRet = 'unset';
  try { bareRet = bare.mod.installFocusHandback(); } catch { bareThrew = true; }
  assert.ok(bareThrew === false && bareRet === null,
    '#148 宿主半：宿主 DOM 能力不全时必须安静退场（返回 null 且不抛），实测 ret=' + String(bareRet));
  assert.equal(bare.listeners.length, 0, '#148 宿主半：退场时不许留下半个监听器');

  // 变异负对照（判据真的在判"手势"与"落点"）：喂同一份源码的两个改写版，各拆掉一条判据。
  // ⚠️ 锚点必须与源码**逐字**相同（含行尾注释）：上游在判断头后面补过 `// ③ 是用户自己点的`，
  // 少一个字符 `replace` 就落空 ⇒ 变异体与原版逐字相同 ⇒ 那抹绿是假的（下面那条 assert 就是防这个）。
  const mutGestureSrc = fhSrc.replace(
    'if (now - state.gestureAt <= GESTURE_WINDOW_MS) { // ③ 是用户自己点的',
    'if (false) { /* 去掉手势判定 */');
  assert.ok(mutGestureSrc !== fhSrc,
    'negative control 的改写必须真的命中源码（否则变异体 = 原版，绿是假的）');
  const mutGesture = buildFh(mutGestureSrc);
  mutGesture.mod.installFocusHandback();
  mutGesture.fire('pointerdown', null);
  mutGesture.fire('focusin', mutGesture.hostInput);
  mutGesture.doc.activeElement = mutGesture.frame;
  mutGesture.fire('focusout', mutGesture.hostInput);
  mutGesture.advance(0);
  assert.deepEqual(mutGesture.focused, ['input'],
    'negative control: 摘掉"最近真实交互"判定 ⇒ 有手势也会交还 ⇒ 上面那条负对照不是空转');
  const mutTargetSrc = fhSrc.replace('if (!weIsWallpaperFrame(active) || !active.isConnected) { // ② 焦点得真的在壁纸帧里',
    'if (false) { /* 不看落点 */');
  assert.ok(mutTargetSrc !== fhSrc, 'negative control 的改写必须真的命中源码');
  const mutTarget = buildFh(mutTargetSrc);
  mutTarget.mod.installFocusHandback();
  mutTarget.fire('focusin', mutTarget.hostInput);
  mutTarget.doc.activeElement = mutTarget.hostButton;
  mutTarget.fire('focusout', mutTarget.hostInput);
  mutTarget.advance(0);
  assert.deepEqual(mutTarget.focused, ['input'],
    'negative control: 摘掉"焦点得在壁纸帧里"判定 ⇒ 落到宿主元素也交还 ⇒ 上面那条负对照不是空转');

  // 变异负对照（issue #210：A3-F2 的时序判据必须"有牙"）：把 A3-F2 的关键序列喂给三份改写源码 ——
  // 同一台虚拟时钟、同一串动作，观测量只要偏离原版，就说明对应的判据确实在判它（而不是靠墙钟碰巧绿）。
  // 序列 = 窗口内 skip 一次 ⇒ 窗口未到点不许补交 ⇒ 到点必须补交 ⇒ 窗口里两次 focusout 不立刻补交
  // 且每次都记账 ⇒ 拆除把在途定时器从队列里清掉。
  const replayA3F2 = (src) => {
    const M = buildFh(src);
    M.mod.installFocusHandback();
    M.fire('focusin', M.hostInput);
    M.fire('pointerdown', null);            // 手势窗口内
    M.doc.activeElement = M.frame;
    M.fire('focusout', M.hostInput);
    M.advance(0);                           // focusout 之后那一拍
    M.advance(999);                         // 窗口未到点（GESTURE_WINDOW_MS = 1000）
    const atWindowEdge = M.focused.length;
    M.advance(101);                         // 窗口到点
    const afterWindow = M.focused.length;
    M.fire('pointerdown', null);            // 窗口里再来两次 focusout
    M.doc.activeElement = M.frame;
    M.fire('focusout', M.hostInput);
    M.fire('focusout', M.hostInput);
    M.advance(0);
    const skipped = M.win.__weFocusHandback.skipped;
    const handbacks = M.win.__weFocusHandback.handbacks;
    const pendingBeforeDispose = M.pendingTimers();
    M.mod.installFocusHandback()();         // 幂等返回同一个拆除函数
    M.advance(1150);
    return { atWindowEdge, afterWindow, skipped, handbacks, pendingBeforeDispose,
      pendingAfterDispose: M.pendingTimers(), focusedAfterDispose: M.focused.length };
  };
  // 装置自检（不是产品判据）：原版源码在这条序列上的观测量 —— 三条变异都对着它比。
  const a3f2Base = replayA3F2(fhSrc);
  assert.deepEqual(a3f2Base,
    { atWindowEdge: 0, afterWindow: 1, skipped: 3, handbacks: 1, pendingBeforeDispose: 1,
      pendingAfterDispose: 0, focusedAfterDispose: 1 },
    '装置自检：原版 A3-F2 序列的观测量（未到点 0 次补交 / 到点 1 次 / skipped=3 / 拆除后队列空），实测 '
    + JSON.stringify(a3f2Base));
  // 变异①：干脆不挂补交定时器 ⇒ "窗口关闭后补一次"整条判据的对象消失。
  const mutNoRetrySrc = fhSrc.replace('if (retryTimer === null) {', 'if (false) { /* 变异①：不挂补交定时器 */');
  assert.ok(mutNoRetrySrc !== fhSrc, 'negative control 的改写必须真的命中源码（变异①去掉补交分支）');
  const mutNoRetry = replayA3F2(mutNoRetrySrc);
  assert.ok(mutNoRetry.afterWindow === 0 && mutNoRetry.handbacks === 0 && mutNoRetry.pendingBeforeDispose === 0,
    'negative control（变异①去掉补交分支）：`窗口关闭后必须补一次`要判红 —— 实测 ' + JSON.stringify(mutNoRetry));
  // 变异②：窗口里跳过了却不记账 ⇒ `skipped` 自证面骗人（真机分不清"没触发"与"没装上"）。
  // ⚠️ 锚点**不跨行**：跨行（`;\n      //`）会踩 CRLF 检出（本仓全仓 LF 契约，但工作区可能是 CRLF）⇒
  // `replace` 落空 ⇒ 变异体 = 原版 ⇒ 下面那条 assert 判红。只改顶格那一行即可达到同样效果。
  const mutNoSkipSrc = fhSrc.replace('state.skipped += 1;', '/* 变异②：不记账 */');
  assert.ok(mutNoSkipSrc !== fhSrc, 'negative control 的改写必须真的命中源码（变异②skipped 不自增）');
  const mutNoSkip = replayA3F2(mutNoSkipSrc);
  assert.ok(mutNoSkip.skipped === 0,
    'negative control（变异②skipped 不自增）：`每次跳过都记账`要判红 —— 实测 skipped=' + mutNoSkip.skipped);
  // 变异③：补交**不等窗口**（"挂上定时器就把手势窗口当过去"）⇒ 用户在窗口里刚点的壁纸被抢回焦点。
  // ⚠️ 这个变异与 `GESTURE_WINDOW_MS` 的边界是**互相咬合**的：把延迟表达式换成 `0` 会让
  // "跳过 ⇒ 补交 ⇒ 仍判定在窗口内 ⇒ 再跳过" 变成 **0ms 自旋** —— 夹具的虚拟时钟会在 10000 个任务处
  // 抛 `同一段 advance 里跑了超过 10000 个任务（疑似 0ms 自旋）`。那是**夹具的自保在响**，不是判据在响；
  // 但它同样构成"这个改写是有害的"证据。因此：把自旋**当作被拦住**记账（并断言它确实是自旋，不是别的错）。
  // 生产侧正是靠 `+ 1` 避开这个自洽边界的 —— 这条注释与下面的兜底一起把该事实钉住。
  const mutEarlySrc = fhSrc.replace(
    'Math.max(state.gestureAt + GESTURE_WINDOW_MS - now, 0) + 1);', '0);');
  assert.ok(mutEarlySrc !== fhSrc, 'negative control 的改写必须真的命中源码（变异③提前补交）');
  let mutEarly = null;
  let spun = null;
  try { mutEarly = replayA3F2(mutEarlySrc); } catch (err) { spun = String(err && err.message); }
  assert.ok(mutEarly !== null || /0ms 自旋/.test(spun || ''),
    'negative control（变异③提前补交）：要么判红（窗口未到点就补交），要么被虚拟时钟的 0ms 自旋护栏拦下；'
    + '实测抛的是别的错：' + spun);
  if (mutEarly !== null) {
    assert.ok(mutEarly.atWindowEdge === 1,
      'negative control（变异③提前补交）：`窗口未到点不许补交`要判红 —— 实测 999ms 时已经补交 ' + mutEarly.atWindowEdge + ' 次');
  }

  // ⑤ §11 #169 §2：新鲜度按「最近一次使用」算，不是「最近一次聚焦」。
  //    同一个输入框连续打字 > STALE_MS（期间只有 keydown/input，没有 focusin）⇒ 焦点被夺走后
  //    必须仍能交还；旧语义会把它判成「过期」，恰好在交还机制要服务的场景（打字中）里失效。
  const U = buildFh(fhSrc);
  U.mod.installFocusHandback();
  U.fire('focusin', U.hostInput);
  U.advance(150000);                        // 打了 150s 字：只可能是 keydown/input
  U.fire('keydown', U.hostInput);
  U.fire('input', U.hostInput);
  U.advance(60000);                         // 距最后一次使用 60s、距聚焦 210s（> STALE_MS=120s）
  U.doc.activeElement = U.frame;
  U.fire('focusout', U.hostInput);
  U.advance(0);
  assert.deepEqual(U.focused, ['input'],
    '#169 §2：长时打字后（> STALE_MS）交还必须仍然成立 —— 新鲜度按「最近使用」算，实测 '
    + JSON.stringify(U.focused));
  assert.equal(U.win.__weFocusHandback.handbacks, 1, '#169 §2：这次交还要如实记账');
  // 负对照：把「使用刷新」摘掉 ⇒ 同一序列必须判红（证明上面那条判的是这条语义）。
  const noUseSrc = fhSrc.replace(
    'state.lastAt = Date.now(); // #169：最近一次使用',
    '/* 变异：#169 不刷新「最近一次使用」 */');
  assert.ok(noUseSrc !== fhSrc, 'negative control 的改写必须真的命中源码（#169 使用刷新）');
  const M2 = buildFh(noUseSrc);
  M2.mod.installFocusHandback();
  M2.fire('focusin', M2.hostInput);
  M2.advance(150000);
  M2.fire('keydown', M2.hostInput);
  M2.fire('input', M2.hostInput);
  M2.advance(60000);
  M2.doc.activeElement = M2.frame;
  M2.fire('focusout', M2.hostInput);
  M2.advance(0);
  assert.ok(M2.focused.length === 0 && M2.win.__weFocusHandback.handbacks === 0
    && M2.win.__weFocusHandback.skipped >= 1,
    'negative control（摘掉「使用刷新」）：长时打字后交还要判红（skipped 记一次）—— 实测 '
    + JSON.stringify({ focused: M2.focused, handbacks: M2.win.__weFocusHandback.handbacks, skipped: M2.win.__weFocusHandback.skipped }));

  // ⑥ §11 #169 §1：宿主侧把焦点腾到 `body` 的那一族只**记账**、不交还（补偿分支等真机样本）。
  //    旧实现里这个分支是静默 return：`handbacks`/`skipped` 都不动，真机分不清两族成因。
  const B = buildFh(fhSrc);
  const disposeB = B.mod.installFocusHandback();
  B.fire('focusin', B.hostInput);
  B.doc.activeElement = B.doc.body;          // 宿主重排/重合成把焦点腾到 body
  B.fire('focusout', B.hostInput);
  B.advance(0);
  assert.equal(B.win.__weFocusHandback.handbacks, 0,
    '#169 §1：落点是 body 时不许交还（没有可交还的帧，抢回来就是另一种焦点抢占）');
  assert.equal(B.win.__weFocusHandback.bodyLandings, 1,
    '#169 §1：body 落点必须单独记账（旧实现静默 return，真机看不到这一族）');
  assert.ok(B.win.__weFocusHandback.lastBodyAt > 0, '#169 §1：body 落点要带时间戳（自证面可读）');
  // 第二条观测入口：`focusin` 直接落在 body（旧实现同样静默 return）。
  B.fire('focusin', B.doc.body);
  assert.equal(B.win.__weFocusHandback.bodyLandings, 2,
    '#169 §1：focusin 落到 body 也要记账（两条入口同一个计数器）');
  // 负对照：落点是**宿主元素** ⇒ 不许记进 bodyLandings（否则读数分不清两族）。
  B.doc.activeElement = B.hostButton;
  B.fire('focusout', B.hostInput);
  B.advance(0);
  assert.equal(B.win.__weFocusHandback.bodyLandings, 2,
    '负对照：焦点落在宿主元素上不是 body 落点，bodyLandings 不许涨');
  disposeB();
  B.fire('focusin', B.doc.body);
  assert.equal(B.win.__weFocusHandback.bodyLandings, 2, '拆除后不许再记账（监听器已摘干净）');
}

// ── 滑块的取值域必须**同源于 schema**（为一个真实事故补的判据）────────────────────
// 事故（用户实测）：R4 把刻度改成 0–100 时改了 `KINDS` 与面板量程，**漏了处理器里手写的四处**；
// 而 `clampNum` 是"**越界即回落到默认值**"（不是截断）⇒ 拖过旧上限的瞬间滑块**跳回默认值**
// —— 用户看到的就是"「玻璃透明度」最多只能拉到 20%"（20 正是 `DEFAULTS.glassAlpha`）。
// 判据口径：凡 `clampNum(…, DEFAULTS.<键>)` 的调用，取值域必须写成 `...schemaRange("<键>")`
// （两处都要、且键名必须与被钳的那个键一致）⇒ 以后改 `KINDS` 不会再有第二处要改。
{
  // 取文口径：客户端正文族 —— 处理器搬进 src/client/*.js 后，单文件读会漏掉它们的取值域。
  const src = clientText();
  // ⚠️ 正则要同时认得**两种形态**：修好的 `clampNum(v, ...schemaRange("k"), DEFAULTS.k)` 源码里只有
  //    三个实参（spread 在运行期展开成两个），而写手的旧形态是四个（`v, 0, 60, DEFAULTS.k`）。
  //    所以按"最后一个实参是 DEFAULTS.<键>"来切，把它前面的部分整体当"取值域"。
  const grab = (text) => [...text.matchAll(/clampNum\(\s*([^;]*?),\s*DEFAULTS\.([A-Za-z0-9_]+)\s*\)/g)]
    .map((m) => {
      const parts = m[1].split(',').map((s) => s.trim());
      return { key: m[2], value: parts[0], range: parts.slice(1).join(', ') };
    });
  const calls = grab(src);
  // 违规口径：取值域里出现**数字字面量**（那才会与 KINDS 漂移）。
  // ⚠️ 具名常量（`ROPE_SCALE_MIN` / `ROPE_SCALE_MAX`）**不算违规**：schema 的 KINDS 引用的就是
  //    这两个名字（`min: 'ROPE_SCALE_MIN'`）⇒ 改常量时两边一起改，本来就是同源。
  const bad = calls.filter((c) => /\d/.test(c.range) && c.range !== '...schemaRange("' + c.key + '")');
  assert.ok(calls.length >= 6, '覆盖面：至少 6 处处理器钳制带 DEFAULTS 回退（防判据空转），实测 ' + calls.length);
  assert.equal(bad.length, 0, '取值域不许出现数字字面量（必须走 schemaRange 或具名常量，否则改 KINDS 会漏改）—— 违规：'
    + bad.map((c) => c.key + '(' + c.range + ')').join(', '));
  // 负对照（喂**同一个** grab）：`0, 60` 这种数字字面量必须判出；`...schemaRange(...)` 与具名常量不判出。
  const synth = grab('clampNum(pct, 0, 60, DEFAULTS.glassAlpha)')[0];
  const good = grab('clampNum(pct, ...schemaRange("glassAlpha"), DEFAULTS.glassAlpha)')[0];
  const named = grab('clampNum(scale, ROPE_SCALE_MIN, ROPE_SCALE_MAX, DEFAULTS.ropeScale)')[0];
  assert.ok(synth && /\d/.test(synth.range) && good && !/\d/.test(good.range)
    && named && !/\d/.test(named.range),
    'negative control: `0, 60` 判出；`...schemaRange(...)` 与具名常量不判出');
}

// ── 皮肤中心互操作：皮肤在台上 ⇒ 我方整族退场（壁纸 + 玻璃门控）────────────────
// 判据四件：① 单腿信号（DOM 观察；轮询腿与对方路由依赖随 dsh-skins#49 契约落定整体删除）；
// ② 只读对方（绝不写它的标记）；③ 退场在玻璃三层门控点都生效、复位带滞回、手动重选立刻退；
// ④ 复位按记忆且不抢用户新选择。
{
  // 取文口径：客户端正文族 —— 皮肤互操作的 ctx.effect 挂载点在 apply() 里，自 2026-11-28
  // 起住 src/client/plugin-apply.js。
  const clientSrc = clientText();
  const glassSrc = readFileSync(new URL('../packages/glass/src/glass.js', import.meta.url), 'utf8');
  // ADR-0016 第三刀：effects 的玻璃段随玻璃层出户 ⇒ 门控判据读 glass-layer 源码。
  const glassLayerSrc = readFileSync(new URL('../packages/glass/src/glass-layer.js', import.meta.url), 'utf8');
  const mediaSrc = readFileSync(new URL('../src/media-prep.js', import.meta.url), 'utf8');
  // ① 单腿：只观察对方的公开标记。轮询（GET /api/skin-center/v2/active）在对方的显式动作
  //    契约（dsh-skins#49：试穿/应用/重复应用都写 html[data-dsh-skin]）落地后不该再回来。
  //    ⚠️ 判据只看**代码**（剥注释）：文件头注释里会写这条路由的历史，字面量匹配会误伤。
  const clientCode = stripComments(clientSrc);
  assert.ok(/attributeFilter: \["data-dsh-skin"\]/.test(clientSrc),
    '互操作：DOM 那条腿必须只观察对方的 data-dsh-skin');
  assert.ok(!clientCode.includes('skin-center/v2/active') && !clientCode.includes('SKIN_ACTIVE_URL'),
    '互操作：轮询腿与对方路由的依赖必须已删除（信号契约落地后不再需要）');
  assert.ok(clientSrc.includes('ctx.effect(() => installSkinInterop()'),
    '互操作：观察器必须随 fiber 挂载（卸载即摘）');
  // 装入瞬间只认领现状、不当作动作：启动期 enter→清壁纸→设置合并复活→exit 的抖动会把用户的
  // 壁纸选择抹掉（实测刷新闪烁的放大器）。判据钉死"认领"分支且 install 里不再有 enter；
  // 认领的记忆从**盘上落的那份**拿（enter 写的两枚键），没落过盘才退回空记忆。
  assert.ok(/skinYielded = true;\s*\n\s*skinYieldMemory = \{\s*\n\s*id: rid,/.test(clientSrc)
    && /rotationEnabled: rid \? selection\.skinYieldRestoreRotation === true : selection\.rotationEnabled === true/.test(clientSrc)
    && /reportClientDiag\("skin-yield", "adopt · install\/dom"\)/.test(clientSrc),
    '互操作：install 腿必须只"认领"（id 为空且皮肤在台上；记忆从盘上落的那份拿），不新建退场');
  const installBody = clientSrc.slice(clientSrc.indexOf('function installSkinInterop()'), clientSrc.indexOf('function installSkinInterop()') + 2200);
  assert.ok(!/enterSkinYield\(/.test(installBody) && /adopt · install\/dom/.test(installBody),
    '互操作：install 路径不许再调 enterSkinYield（启动不是用户动作）');
  // ①a 启动竞态判据：壁纸腿要"过一拍仍在台上 + 标记在场"（对方的运行时会在我们的标记之前
  //     先按持久化选择上妆；把它当动作 ⇒ 有壁纸时刷新掉壁纸），设置在途（!loaded）一律不算。
  //     无壁纸腿也要进 —— 玻璃与壁纸正交（data-we-glass-page 恒挂），无壁纸用户中途试穿 /
  //     应用皮肤也得摘玻璃（安装期的 adopt 只管启动那一拍，这条腿管中途上台）。
  assert.ok(/function scheduleSkinYieldEnter\(/.test(clientSrc)
    && /if \(!document\.documentElement\.hasAttribute\("data-dsh-skin"\)\) return;/.test(clientSrc)
    && /const wallMarkerOn = !!\(document\.body && document\.body\.hasAttribute\("data-we-wallpaper"\)\);/.test(clientSrc)
    && /if \(!wallMarkerOn && \(selection\.id \|\| !selection\.loaded\)\) return;/.test(clientSrc)
    && /enterSkinYield\(reason \+ "\/dom"\)/.test(clientSrc)
    && /SKIN_YIELD_ENTER_GRACE_MS = \d+/.test(clientSrc),
    '互操作：退场要"过一拍仍在 + 我方在台上（壁纸在台，或无壁纸且设置已就位）"才执行（竞态不许清壁纸；无壁纸也要摘玻璃）');
  // ①b 跨插件读契约（dsh-skins 的首屏预判，issue #51）：对方在出文档之前同步读
  //     `<DSH_WE_DATA_DIR || ~/.dsh-wallpaper-engine>/config.json` 的 `settings.id`
  //     （非空 ⇒ 首帧不画皮肤）。路径 / 环境变量名 / 键名是**双边契约**，单方面改动会把
  //     首帧预判打回"皮肤先闪一下"。
  // 数据目录内核已纯搬移到 lib/kernel/data-dir.js（P0 库化）⇒ 读取面 = 门面 + 该模块。
  const hostSrc = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
    + '\n' + readFileSync(new URL('../lib/kernel/data-dir.js', import.meta.url), 'utf8');
  assert.ok(hostSrc.includes('process.env.DSH_WE_DATA_DIR')
    && hostSrc.includes("join(pluginDataDir(), 'config.json')"),
    '首屏预判契约：数据目录环境变量名与 config.json 路径不能被单方面改名');
  const schemaMod = await import(new URL('../lib/settings-schema.js', import.meta.url).href);
  assert.ok(schemaMod.serializeSettings({ id: 'x' }).id === 'x',
    '首屏预判契约：settings.id 必须始终被序列化进持久化文件');
  assert.ok(schemaMod.serializeSettings({}).id === '',
    '首屏预判契约：没有选择时 settings.id 必须是空串（对方按"非空"判定壁纸在台）');
  // ② 只读纪律：绝不写对方的任何标记（一旦写了就会与对方的切换引擎打架）。
  assert.ok(!/setAttribute\(\s*["']data-dsh-skin["']/.test(clientSrc)
    && !/delete\s+document\.body\.dataset\.dshSkinCenter/.test(clientSrc),
    '互操作只读：不许写对方的 data-dsh-skin / data-dsh-skin-center');
  // ③ 退场在三处门控点都生效：glass 的整族摘除、玻璃层的两处（思考玻璃 / 侧栏跟随）。
  assert.ok(glassSrc.includes('data-we-sidebar-fullclear') && glassSrc.includes('skinYieldActive()'),
    '退场：glass 整族门控要有摘除路径');
  const yieldIdx = glassSrc.indexOf('skinYieldActive()');
  const pageGateIdx = glassSrc.indexOf('setAttribute("data-we-glass-page"');
  assert.ok(yieldIdx >= 0 && pageGateIdx > yieldIdx, '退场必须先于本函数挂任何玻璃面');
  assert.ok(/selection\.thinkingGlass && !selection\.thinkingNative && !skinYield/.test(glassLayerSrc),
    '退场：思考玻璃门控点要带让路守卫');
  assert.ok(/selection\.thinkingNative && !skinYield/.test(glassLayerSrc),
    '退场：原生挡门控点要带让路守卫（三挡的第二半，2026-10-06）');
  assert.ok(/selection\.sidebarGlass && selection\.sidebarFollowGlobal && !skinYield/.test(glassLayerSrc),
    '退场：侧栏跟随门控点要带让路守卫');
  // ③b 复位滞回：对方 refresh 会先摘标记再补回，瞬时摘不许直接复位（现场踩过 0.7s 抢回壁纸）。
  assert.ok(/function scheduleSkinYieldExit\(/.test(clientSrc)
    && /cancelSkinYieldExit\(\)/.test(clientSrc)
    && /SKIN_YIELD_EXIT_GRACE_MS = \d+/.test(clientSrc)
    && /if \(skinYielded\) scheduleSkinYieldExit\(reason\)/.test(clientSrc),
    '复位要有滞回（schedule/cancel + 宽限常量），瞬时摘标记不许直接复位');
  // ③c 手动重选壁纸 = 最新显式动作 ⇒ 立刻退让路，且不拿记忆里的旧 id 覆盖用户的新选择。
  assert.ok(/opts\.fromManual\s*&&\s*typeof skinYieldActive === "function" && skinYieldActive\(\)/.test(mediaSrc)
    && /exitSkinYield\("manual-pick", \{ skipRestore: true \}\)/.test(mediaSrc),
    '让路态里的手动重选要立刻退出让路（只认 fromManual）');
  assert.ok(/function exitSkinYield\(reason, opts\)/.test(clientSrc)
    && /if \(!skipRestore && !selection\.id && mem\.id\) \{/.test(clientSrc)
    && /applySelection\(mem\.id, \{ fromSkinRestore: true \}\)/.test(clientSrc),
    '手动重选退出时不许用记忆里的旧 id 覆盖用户的新选择（放回那次带 fromSkinRestore）');
  // ④ 复位：按记忆放回（在 exitSkinYield 里）；轮播必须一起按停；诊断行留痕。
  assert.ok(/if \(!skinYielded\) return;/.test(clientSrc)
    && clientSrc.includes('if (selection.rotationEnabled) setSetting("rotationEnabled", false)'),
    '退场：必须先按停轮播，否则空 id 会被 rotation 自动补位');
  assert.ok(clientSrc.includes('reportClientDiag("skin-yield"'),
    '退场 / 复位要留诊断行（skin-yield），否则现场无法回放是谁触发的');
  // ⑤ 让路记忆**落盘**（跨重启）：enter 落（skinYieldRestoreId / skinYieldRestoreRotation）、
  //    exit 消费即清、认领从盘上拿、启动复位按盘上放回（boot-restore 借 exit 的消费路径）。
  assert.ok(/setSetting\("skinYieldRestoreId", skinYieldMemory\.id\);/.test(clientSrc)
    && /setSetting\("skinYieldRestoreRotation", skinYieldMemory\.rotationEnabled\);/.test(clientSrc)
    && /setSetting\("skinYieldRestoreId", ""\);/.test(clientSrc)
    && /setSetting\("skinYieldRestoreRotation", false\);/.test(clientSrc)
    && /exitSkinYield\("boot-restore"\)/.test(clientSrc),
    '让路记忆要落盘（enter 落 / exit 清 / 认领与启动复位读盘），否则重启一次就丢');
  const noClear = clientSrc.replace('setSetting("skinYieldRestoreId", "");', '/* 漏清 */');
  assert.ok(!/setSetting\("skinYieldRestoreId", ""\);/.test(noClear),
    'negative control: 复位漏清落盘记忆即判红');
  // 负对照（喂**同一个**判据）：三处退化都必须判出；轮询腿被加回来也必须判出。
  const stripped = glassLayerSrc.replace(/&& !skinYield/g, '');
  assert.ok(!/selection\.thinkingGlass && !skinYield/.test(stripped)
    && !/selection\.sidebarGlass && selection\.sidebarFollowGlobal && !skinYield/.test(stripped),
    'negative control: 摘掉让路守卫即判红');
  const noHyst = clientSrc.replace('if (skinYielded) scheduleSkinYieldExit(reason);', 'if (skinYielded) exitSkinYield(reason + "/cleared");');
  assert.ok(!/if \(skinYielded\) scheduleSkinYieldExit\(reason\)/.test(noHyst),
    'negative control: 复位退回"立即 exit"即判红');
  const med = mediaSrc.replace('opts.fromManual', 'true');
  assert.ok(!/opts\.fromManual\s*&&\s*typeof skinYieldActive/.test(med),
    'negative control: 手动重选钩子改吃所有调用即判红');
  const noAdopt = clientSrc.replace(
    /skinYielded = true;\s*\n\s*skinYieldMemory = \{\s*\n\s*id: rid,/,
    'enterSkinYield("install/dom"); /*');
  assert.ok(!/skinYielded = true;\s*\n\s*skinYieldMemory = \{\s*\n\s*id: rid,/.test(noAdopt),
    'negative control: 认领分支退回 enter 即判红');
  const noStageGate = clientSrc.replace('if (!wallMarkerOn && (selection.id || !selection.loaded)) return;',
    '/* 去掉在台前提 */');
  assert.ok(!/if \(!wallMarkerOn && \(selection\.id \|\| !selection\.loaded\)\) return;/.test(noStageGate),
    'negative control: 去掉"我方在台上"这个前提即判红');
  // 回退负对照：单腿旧条件（只认壁纸标记 ⇒ 无壁纸用户永远进不了让路）也必须判出。
  const oneLegRegress = clientSrc.replace(
    'if (!wallMarkerOn && (selection.id || !selection.loaded)) return;',
    'if (!(document.body && document.body.hasAttribute("data-we-wallpaper"))) return;');
  assert.ok(!/if \(!wallMarkerOn && \(selection\.id \|\| !selection\.loaded\)\) return;/.test(oneLegRegress),
    'negative control: 退回"只认壁纸标记"的单腿旧条件即判红');
  const noEnterHyst = clientSrc.replace('if (!document.documentElement.hasAttribute("data-dsh-skin")) return; // 瞬时翻转：已自纠',
    '/* 去掉瞬时翻转前提 */');
  assert.ok(!/if \(!document\.documentElement\.hasAttribute\("data-dsh-skin"\)\) return;/.test(noEnterHyst),
    'negative control: 去掉"过一拍仍在台上"这个前提即判红');
  const wrongPath = hostSrc.replace("join(pluginDataDir(), 'config.json')", "join(pluginDataDir(), 'config2.json')");
  assert.ok(!wrongPath.includes("join(pluginDataDir(), 'config.json')"),
    'negative control: 配置文件路径被改名即判红');
  assert.ok(schemaMod.serializeSettings({ id: '' }).id === '',
    'negative control: 空 id 不会被伪造成非空（对方据此判"壁纸在台"）');
  const revived = clientCode.replace('const SKIN_YIELD_EXIT_GRACE_MS',
    'const SKIN_ACTIVE_URL = "/api/skin-center/v2/active";\nconst SKIN_YIELD_EXIT_GRACE_MS');
  assert.ok(revived.includes('skin-center/v2/active'),
    'negative control: 判据能发现轮询腿被加回来（喂同一份剥注释源码）');
  // ⑥ 主题维度（用户口径：WE 在台时主题归 WE；退场把**改过的那份**放回；任何外部主题切换
  //    不硬覆盖回去）：清空路径放回、让路态整族不写、复位那次带 fromSkinRestore（让位标记
  //    不复位 —— 皮肤窗口里改过的主题不被放回打回）。行为面在 test/verify-theme-follow.mjs ⑧。
  const themeSrc = readFileSync(new URL('../src/theme-follow.js', import.meta.url), 'utf8');
  assert.ok(mediaSrc.includes('themeFollowRelease();')
    && /themeFollowOnWallpaper\(selection, \{ fromSkinRestore: !!\(opts && opts\.fromSkinRestore\) \}\);/.test(mediaSrc),
    '主题维度：清空路径要放回、评估要透传"皮肤放回"标志（src/media-prep.js）');
  assert.ok(clientSrc.includes('applySelection(mem.id, { fromSkinRestore: true });'),
    '主题维度：皮肤退场放回壁纸时带 fromSkinRestore（src/client.js）');
  assert.ok((themeSrc.match(/\|\| themeFollowSkinYielded\(\)\)|if \(themeFollowSkinYielded\(\)\)/g) || []).length === 5,
    '主题维度：评估 / 写 / 图源 / 两条帧腿共 5 处写入口都要带皮肤让路门');
  assert.ok(/function themeFollowRelease\(\)/.test(themeSrc)
    && /if \(themeFollowYield\) return;/.test(themeSrc)
    && /if \(current && current !== themeFollowWritten\) return;/.test(themeSrc),
    '主题维度：放回要带"别人接管过就不碰"的两层判据（让位标记 + 现值比对）');
  const noRelease = mediaSrc.replace('themeFollowRelease();', '/* 漏放回 */');
  assert.ok(!/themeFollowRelease\(\);/.test(noRelease), 'negative control: 清空路径漏放回即判红');
  const gateRe = /\|\| themeFollowSkinYielded\(\)\)|if \(themeFollowSkinYielded\(\)\)/g;
  const noThemeGate = themeSrc.replace(gateRe, '');
  assert.ok((noThemeGate.match(gateRe) || []).length !== 5,
    'negative control: 摘掉主题的皮肤让路门即判红');
  const stompBack = themeSrc.replace('if (current && current !== themeFollowWritten) return;', '/* 无脑放回 */');
  assert.ok(!/if \(current && current !== themeFollowWritten\) return;/.test(stompBack),
    'negative control: 放回变成无脑覆盖（不看现值）即判红');
}

// ── issue #194①：设置导航图标补丁换上去的必须是 **svg 本身**（不是包一层 span）──────
// 事故：官方设置 nav 的图标是 shell 的 navIcon(id) 直接渲染的 `<svg class="…navIcon">` ——
// 它是 navCell（`display:flex; align-items:center`）的**直接** flex 项，被块化后精确居中；
// 而本插件的 DOM 补丁换成"一个 `<span>` + 里面一个行内 svg"：行内 svg 坐在 span 自己行盒的
// **基线**上，继承来的 `line-height:22px` 在它底下留出降部空隙 ⇒ 图标整体比文字高约 2px，
// 正是用户报障的截图（"图标和文字没上下居中对齐"）。第二半根因是类名：`SVGElement.className`
// 是 **SVGAnimatedString 对象**，`span.className = iconEl.className` 会被字符串化成
// `"[object SVGAnimatedString]"` ⇒ shell 的 `flex:none` 等尺寸/弹性约束一起丢。
// 判据（唯一真源）：补丁交给 replaceChild 的那个元素必须**本身是 svg**、且带上宿主那一格的
// class；两个负对照各打一半（包 span / 用 className 属性取类名），与正判据共用这一条。
{
  // ⚠️ 先归一成 LF（`\r\n?` → `\n`）：CI 的 Windows 检出是 CRLF（`core.autocrlf=true`），而
  //    本组两条负对照的锚点是**跨行**字面量 —— 不归一时一个字都匹配不到、`replace` 原样返回
  //    ⇒ 判据会在 Windows 上红成"锚点漂了"（实测：本判据第一次跑 CI 就是这么红的）。
  //    与 verify-glass-surfaces / verify-scene-live 同一口径、同一处方。
  const navRaw = readFileSync(new URL('../src/ui/nav-icon.js', import.meta.url), 'utf8');
  const navSrc = navRaw.replace(/\r\n?/g, '\n');
  const navSwapOk = (el) => !!el && el.tagName === 'svg' && el.attrs.class === 'Dws9Sa_navIcon';

  const navEl = (tag) => {
    const attrs = {};
    return {
      tagName: tag, attrs, children: [], nodeType: 1,
      // 真 DOM 的语义差：SVG 元素的 className 是 SVGAnimatedString **对象**（本 issue 第二半
      // 根因），HTML 元素才是字符串 —— 负对照②靠这条差异把"用属性取类名"那条路判红。
      get className() { return tag === 'svg' ? { baseVal: attrs.class || '' } : (attrs.class || ''); },
      set className(v) { attrs.class = String(v); },
      getAttribute: (k) => (k in attrs ? attrs[k] : null),
      setAttribute: (k, v) => { attrs[k] = String(v); },
      appendChild(c) { this.children.push(c); return c; },
      // 假 DOM 不解析标记：任何 innerHTML 都产出一个 svg 子节点（判据查的是"补丁换上的是不是
      // svg 元素"，不是"字符串解析对不对"—— 后者由 weIconSvgString 的静态形状承担）。
      set innerHTML(v) { this._html = String(v); this.children = [navEl('svg')]; },
      get firstElementChild() { return this.children[0] || null; },
      get lastElementChild() { return this.children[this.children.length - 1] || null; },
      get childElementCount() { return this.children.length; },
    };
  };

  // 跑真源码（可换成变异版）：返回补丁交给 btn.replaceChild 的那个元素。
  const runNavPatch = (src) => {
    const btn = navEl('button');
    const hostIcon = navEl('svg');            // 宿主的兜底齿轮：它本身就是那个 svg
    hostIcon.setAttribute('class', 'Dws9Sa_navIcon');
    btn.textContent = '壁纸引擎';
    btn.appendChild(hostIcon);
    btn.appendChild(navEl('span'));
    let swapped = null;
    btn.replaceChild = (node, old) => {
      swapped = node;
      btn.children = btn.children.map((c) => (c === old ? node : c));
      return old;
    };
    const body = navEl('body');
    body.querySelectorAll = (sel) => (sel === 'nav button' ? [btn] : []);
    const scope = new Proxy({
      document: { body, createElement: navEl, querySelector: () => null },
      MutationObserver: class { observe() {} disconnect() {} },
      weT: (s) => s,
      weOnLocaleChange: () => () => {},
    }, {
      has: (t, k) => (k in t) || !(k in globalThis),
      get: (t, k) => (k in t ? t[k] : () => undefined),
      set: () => true,
    });
    const mod = new Function('__scope',
      'with (__scope) { ' + stripExportBlocks(src) + '\nreturn { installWeNavIcon }; }')(scope);
    mod.installWeNavIcon();
    return swapped;
  };

  assert.equal(navSwapOk(runNavPatch(navSrc)), true,
    '#194①：补丁必须换上一个**本身是 svg**、且带宿主 class 的图标');
  // 变异器：锚点漂了就自己红（不能静默原样返回 —— 那样负对照会退化成永远为真的空转）。
  // 内部再归一一次换行，好让 CRLF 版源码也能被同一条变异命中（见本块末尾的装置自检③）。
  const navMutate = (from, to) => (src) => {
    const lf = src.replace(/\r\n?/g, '\n');
    assert.ok(lf.includes(from), '装置自检：变异锚点必须在源码里（锚点漂了就该红）— '
      + JSON.stringify(from.split('\n')[0]));
    return lf.replace(from, to);
  };
  // 负对照①：包一层 span（改动前的写法，且类名从属性上抄）⇒ 同一条判据必须判红。
  const toLegacySpan = navMutate(
    '        const holder = document.createElement("div");\n'
      + '        holder.innerHTML = weIconSvgString(16);\n'
      + '        const icon = holder.firstElementChild;\n'
      + '        if (!icon) continue;                 // innerHTML 被拒 / 结构异常：这条按钮保齿轮\n'
      + '        const cls = iconEl.getAttribute ? iconEl.getAttribute("class") : "";\n'
      + '        if (cls) icon.setAttribute("class", cls);\n',
    '        const icon = document.createElement("span");\n'
      + '        icon.className = iconEl.className;\n'
      + '        icon.innerHTML = weIconSvgString(16);\n');
  const legacySpan = toLegacySpan(navSrc);
  assert.notEqual(legacySpan, navSrc, '装置自检：负对照①的变异必须真的落在源码上（锚点漂了就该红）');
  assert.equal(navSwapOk(runNavPatch(legacySpan)), false,
    'negative control①：包一层 span（旧写法）即判红');
  // 负对照②：换 svg 这件事做对了，但类名走 `iconEl.className`（SVGAnimatedString 对象）
  // ⇒ 类名串成 "[object …]"、shell 的约束丢光 ⇒ 同一条判据必须判红。
  const toPropClass = navMutate(
    '        const cls = iconEl.getAttribute ? iconEl.getAttribute("class") : "";\n'
      + '        if (cls) icon.setAttribute("class", cls);\n',
    '        icon.className = iconEl.className;\n');
  const propClass = toPropClass(navSrc);
  assert.notEqual(propClass, navSrc, '装置自检：负对照②的变异必须真的落在源码上');
  assert.equal(navSwapOk(runNavPatch(propClass)), false,
    'negative control②：类名改走 SVGElement.className（SVGAnimatedString）即判红');
  // 装置自检③（判据自身的平台鲁棒性）：同一组变异喂给 **CRLF 版**源码也必须落地 —— 这条钉的
  // 是"上面那次 LF 归一不是多余的"（CI 的 windows-latest 检出就是 CRLF；不归一的话本组判据会
  // 红成"锚点漂了"，实测过）。
  const crlfNav = navSrc.replace(/\n/g, '\r\n');
  assert.notEqual(toLegacySpan(crlfNav), crlfNav, '装置自检：CRLF 检出上负对照①的变异也必须落地');
  assert.notEqual(toPropClass(crlfNav), crlfNav, '装置自检：CRLF 检出上负对照②的变异也必须落地');
}

// ── 调色板 Dashboard 自触发 pill 展开（模式 f：控件打开面板）────────────────────
// 改造前：`.we-cp-dashboard` 零 transition，`open &&` 条件渲染硬切 —— 面板凭空出现、
// 凭空消失，用户会以为点错了。改造后：面板自 pill 所在的那一角缩放展开，关闭有退场；
// 入场必须**两段式**（插入时只有起点态，下一帧才加 is-open）—— 插入即终态的元素不会对
// 初始样式起 CSS Transition，入场会静默不播（评审 M3）。
//
// 判据分两层：① 代码 / 样式静态判据（剥注释：文件头与实现注释里会写这些类名的来历，
// 字面量匹配会误伤）；② 行为判据：迷你 React 跑**真组件源码**，点按钮 / 走 rAF /
// 造 transitionend，断言「完成」走退场、入场两段式、关闭清理在途定时器。
{
  const popSrc = readFileSync(new URL('../src/ui/color-popover.js', import.meta.url), 'utf8');
  const cssSrc = readFileSync(new URL('../src/styles/prismux.js', import.meta.url), 'utf8');
  const popCode = stripComments(popSrc);
  const cssCode = stripComments(cssSrc);

  // ① 展开原点跟着面板相对 pill 的方位翻面（默认右上；被挤到上方/左侧时取反）。
  assert.ok(/transformOrigin: origin\.x \+ " " \+ origin\.y/.test(popCode),
    '面板没有按 pill 方位设置 transform-origin（会从离 pill 最远的一角长出来）');
  assert.ok(/flippedX \? "left" : "right"/.test(popCode) && /flippedY \? "bottom" : "top"/.test(popCode),
    '展开原点没有随面板翻面（被挤到上方/左侧时仍从原角长出来）');

  // ② 关闭走退场，不是条件渲染硬切：DOM 要留一拍，退场播完才卸载。
  assert.ok(/\(open \|\| leaving\) && React\.createElement/.test(popCode),
    '面板仍是条件渲染硬切（open &&）—— 关闭时凭空消失');
  assert.ok(/const beginClose = \(\) => \{\s*\n\s*setOpen\(false\);\s*\n\s*setLeaving\(true\);/.test(popCode),
    '关闭没有先播退场再卸载');
  // 「完成」是最高频的关闭方式：必须与点外部 / Esc / 别的面板打开同走 beginClose。
  // 旧写法 `onClick: () => setOpen(false)` 会绕过退场立即卸载（评审 M2）—— 行为面由
  // 下面的迷你 React 判据覆盖，这里先钉住接线，避免被改回去。
  const footOnClick = (popCode.match(/className: "we-cp-foot-btn is-done",\s*onClick: ([^,\n]+),/) || [])[1];
  assert.equal(footOnClick, 'beginClose',
    '「完成」按钮没有走 beginClose（会绕过退场、硬切卸载）');
  // 兜底定时器：reduced-motion 下没有位移过渡，transitionend 可能不来，面板会永远留在 DOM 上。
  assert.ok(/setTimeout\(done, WE_CP_EXIT_MS \+ 60\)/.test(popCode),
    '退场没有兜底定时器（reduced-motion 下 transitionend 不来，面板会永远挡住下面的元素）');

  // ③ 样式：只动 transform / opacity（不碰 width / height / top / left，避免布局重排）。
  const dashRule = (cssCode.match(/\.we-cp-dashboard \{[\s\S]*?\n {2}\}/) || [''])[0];
  assert.ok(/transform: scale\(0\.92\)/.test(dashRule) && /opacity: 0;/.test(dashRule),
    '起点态不是"缩在原点 + 透明"');
  assert.ok(/\.we-cp-dashboard\.is-open \{[\s\S]{0,120}?transform: scale\(1\)/.test(cssCode),
    '终态没有放回 scale(1)');
  assert.ok(!/(transition|animation)[^;]*\b(width|height|top|left|margin|padding)\b/.test(dashRule),
    '过渡里出现了触发布局重排的属性（只许 transform / opacity）');
  assert.ok(/transition:\s*\n\s*transform 230ms cubic-bezier\(0\.32, 0\.72, 0, 1\)/.test(dashRule),
    '展开曲线 / 时长不是 230ms cubic-bezier(.32,.72,0,1)');

  // ④ 减弱动态效果：去掉位移与缩放，只留约 150ms 的淡入淡出（状态切换本身不能丢）。
  // ⚠️ 样式表里有**多个** prefers-reduced-motion 块（别的组件也有），必须找
  //    `.we-cp-dashboard` 规则**之后**的那一个 —— 用 indexOf 从文件头找会命中无关的那个。
  const dashAt = cssCode.indexOf('.we-cp-dashboard {');
  assert.ok(dashAt > 0, '样式里没有 .we-cp-dashboard 规则');
  const reducedAt = cssCode.indexOf('@media (prefers-reduced-motion: reduce)', dashAt);
  assert.ok(reducedAt > dashAt, '.we-cp-dashboard 之后没有 prefers-reduced-motion 分支');
  // 取该 media 块**之后**的一段（块尾由嵌套花括号决定，正则贪婪匹配不可靠）。
  const reduced = cssCode.slice(reducedAt, reducedAt + 400);
  assert.ok(/\.we-cp-dashboard \{[\s\S]{0,80}?transform: none;/.test(reduced),
    'reduced-motion 下没有去掉位移/缩放（transform 应为 none）');
  assert.ok(/transition: opacity 150ms ease;/.test(reduced),
    'reduced-motion 下没有只留 150ms 淡入淡出');
  // 退场类 is-leaving 必须有样式落点（否则注释里「两个类由样式层决定过渡」就是说谎；
  // 评审 2.3 记了这条）。只许写不参与几何的声明：写 transform/opacity 会盖掉
  // reduced-motion 分支的 `transform: none`（specificity 高于顺序）。
  const leavingRule = (cssCode.match(/\.we-cp-dashboard\.is-leaving \{[\s\S]*?\n {2}\}/) || [''])[0];
  assert.ok(/pointer-events: none;/.test(leavingRule),
    '退场态 is-leaving 在样式里没有落点（类名只由 JS 加、CSS 无规则）');
  assert.ok(!/transform\s*:/.test(leavingRule) && !/opacity\s*:/.test(leavingRule),
    'is-leaving 规则里重复写了 transform / opacity（会盖掉 reduced-motion 分支）');

  // ⑤ 负对照：把 beginClose 换回 setOpen(false)（退回硬切），判据必须判红。
  const hardCut = popCode.replace(/const beginClose = \(\) => \{[\s\S]*?\n[ ]{2}\};/,
    'const beginClose = () => { setOpen(false); };');
  assert.notEqual(hardCut, popCode, '装置自检：负对照的变异必须真的落在源码上');
  assert.equal(/const beginClose = \(\) => \{\s*\n\s*setOpen\(false\);\s*\n\s*setLeaving\(true\);/.test(hardCut), false,
    'negative control：退回硬切后判据必须判红');
  // 负对照②：去掉 transform-origin（面板从中心长出来，不再自 pill 展开）。
  const noOrigin = popCode.replace(/transformOrigin: origin\.x \+ " " \+ origin\.y,/, '');
  assert.notEqual(noOrigin, popCode, '装置自检：负对照②的变异必须真的落在源码上');
  assert.equal(/transformOrigin: origin\.x \+ " " \+ origin\.y/.test(noOrigin), false,
    'negative control②：去掉 transform-origin 后判据必须判红');
  // 负对照③：过渡里混入 width（触发布局重排），判据必须判红。
  const layoutAnim = dashRule.replace('transform 230ms cubic-bezier(0.32, 0.72, 0, 1),', 'transform 230ms cubic-bezier(0.32, 0.72, 0, 1), width 230ms ease,');
  assert.notEqual(layoutAnim, dashRule, '装置自检：负对照③的变异必须真的落在源码上');
  assert.ok(/(transition|animation)[^;]*\b(width|height|top|left|margin|padding)\b/.test(layoutAnim),
    'negative control③：过渡里混入 width 时判据必须判红');

  // ── ② 行为判据：迷你 React 跑**真组件源码** ────────────────────────────────
  // 本文件顶部的 React 桩 `useState: (init) => [init, () => {}]` 不重渲染，只能验首帧；
  // 而 M2/M3 都是**状态机**问题（点「完成」后是否留一拍退场、插入后下一帧才挂终态类）。
  // 所以这里自带一个极简但真会重渲染的 hook 实现：useState / useRef / useEffect（依赖比较 +
  // cleanup）+ 手动 flush，rAF / setTimeout / 事件监听全部可控。它跑的是 readFileSync 读到的
  // **同一份源码**（with 作用域注入 React / DOM / 定时器），不是另抄一遍组件。
  const makePopoverHarness = (srcText, opts = {}) => {
    const hooks = [];
    let hookPos = 0;
    let dirty = false;
    let pendingEffects = [];
    let tree = null;
    const timers = new Map();      // id -> { fn, ms }
    let timerSeq = 0;
    const rafs = new Map();        // id -> fn
    let rafSeq = 0;
    const winListeners = new Map();
    const docListeners = new Map();
    const addL = (bag, type, fn) => { const s = bag.get(type) || new Set(); s.add(fn); bag.set(type, s); };
    const rm = (bag, type, fn) => { const s = bag.get(type); if (s) s.delete(fn); };
    const emit = (bag, type, ev) => { const s = bag.get(type); if (s) [...s].forEach((fn) => fn(ev)); };
    const React = {
      Fragment: 'Fragment',
      createElement(type, props, ...children) {
        if (typeof type === 'function') return type({ ...(props || {}), children });
        return { type, props: props || {}, children };
      },
      useState(init) {
        const i = hookPos++;
        if (!(i in hooks)) hooks[i] = { value: typeof init === 'function' ? init() : init };
        const slot = hooks[i];
        return [slot.value, (updater) => {
          const next = typeof updater === 'function' ? updater(slot.value) : updater;
          if (!Object.is(next, slot.value)) { slot.value = next; dirty = true; }
        }];
      },
      useRef(init) {
        const i = hookPos++;
        if (!(i in hooks)) hooks[i] = { ref: { current: init } };
        return hooks[i].ref;
      },
      useEffect(fn, deps) {
        const i = hookPos++;
        const slot = hooks[i] || (hooks[i] = { deps: undefined, cleanup: undefined });
        const prev = slot.deps;
        const changed = !prev || !deps || deps.length !== prev.length
          || deps.some((d, k) => !Object.is(d, prev[k]));
        if (changed) pendingEffects.push({ i, fn, deps });
      },
    };
    let mod = null;
    const render = () => {
      do {
        dirty = false;
        hookPos = 0;
        pendingEffects = [];
        tree = mod.WeColorPopoverPill({ value: '#4f8cff', label: '颜色', presets: ['#ffffff', '#000000'] });
        // 先清后建（与 React 的 effect 顺序一致）。
        for (const eff of pendingEffects) {
          const slot = hooks[eff.i];
          if (slot && typeof slot.cleanup === 'function') {
            const cleanup = slot.cleanup;
            slot.cleanup = undefined;
            cleanup();
          }
        }
        for (const eff of pendingEffects) {
          const slot = hooks[eff.i] || (hooks[eff.i] = { deps: undefined, cleanup: undefined });
          slot.deps = eff.deps;
          const cleanup = eff.fn();
          slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
        }
      } while (dirty);
      return tree;
    };
    const scope = new Proxy({
      React,
      document: {
        addEventListener: (type, fn) => addL(docListeners, type, fn),
        removeEventListener: (type, fn) => rm(docListeners, type, fn),
        body: {},
      },
      window: {
        innerWidth: 1280,
        innerHeight: 800,
        addEventListener: (type, fn) => addL(winListeners, type, fn),
        removeEventListener: (type, fn) => rm(winListeners, type, fn),
        dispatchEvent: (ev) => emit(winListeners, ev && ev.type, ev),
      },
      CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
      setTimeout: (fn, ms) => { const id = ++timerSeq; timers.set(id, { fn, ms }); return id; },
      clearTimeout: (id) => { timers.delete(id); },
      requestAnimationFrame: opts.noRaf ? undefined : (fn) => { const id = ++rafSeq; rafs.set(id, fn); return id; },
      cancelAnimationFrame: (id) => { rafs.delete(id); },
      weT: (s) => s,
      performance: { now: () => 0 },
      getComputedStyle: () => ({ getPropertyValue: () => '' }),
    }, {
      has: (target, key) => (key in target) || !(key in globalThis),
      get: (target, key) => (key in target ? target[key] : () => undefined),
      set: () => true,
    });
    mod = new Function('__scope',
      'with (__scope) {\n' + stripExportBlocks(srcText) + '\nreturn { WeColorPopoverPill }; }')(scope);
    const walk = (node, out = []) => {
      if (!node || typeof node !== 'object') return out;
      out.push(node);
      const kids = Array.isArray(node.children) ? node.children : [];
      for (const child of kids) walk(child, out);
      return out;
    };
    const leaf = (re) => walk(tree).find((c) => c && c.props && re.test(String(c.props.className || '')));
    const panel = () => leaf(/we-cp-dashboard/);
    const trigger = () => leaf(/we-picker__swatch-custom/);
    const doneBtn = () => leaf(/we-cp-foot-btn is-done/);
    const flush = () => { if (dirty) render(); };
    const mount = () => { render(); };
    const openByTrigger = () => {
      const btn = trigger();
      if (!btn.props.ref.current) {
        // pill 的假元素：只被 computePosition 读一次 rect。
        btn.props.ref.current = {
          getBoundingClientRect: () => ({ left: 100, right: 140, top: 100, bottom: 124, width: 40, height: 24 }),
        };
      }
      btn.props.onClick();
      flush();
    };
    const closeByEscape = () => { emit(docListeners, 'keydown', { key: 'Escape' }); flush(); };
    const clickDone = () => { doneBtn().props.onClick(); flush(); };
    const hasClass = (cls) => {
      const p = panel();
      return !!p && String(p.props.className || '').split(/\s+/).includes(cls);
    };
    const fireTransition = (propertyName) => {
      const p = panel();
      if (!p) throw new Error('面板已不在树上，无法投递 transitionend');
      if (!p.props.ref.current) p.props.ref.current = {};
      p.props.onTransitionEnd({ target: p.props.ref.current, propertyName });
      flush();
    };
    const flushRaf = () => {
      const q = [...rafs.values()];
      rafs.clear();
      q.forEach((fn) => fn());
      flush();
    };
    const flushTimers = (onlyMs) => {
      const q = [...timers.entries()].filter(([, t]) => onlyMs === undefined || t.ms === onlyMs);
      q.forEach(([id, t]) => { timers.delete(id); t.fn(); });
      flush();
    };
    const timerCount = (ms) => [...timers.values()].filter((t) => t.ms === ms).length;
    return {
      mount, flush, flushRaf, flushTimers, timerCount, openByTrigger, closeByEscape, clickDone,
      fireTransition, panel, trigger, doneBtn, hasClass, rafs, timers,
    };
  };

  // 正对照 + M2/M3 行为断言（跑真源码）。
  const popH = makePopoverHarness(popSrc);
  popH.mount();
  assert.equal(popH.panel(), undefined, '前提自检：未打开时面板不挂载');
  // M3：打开那一拍只能有起点态，下一帧才挂终态类。
  popH.openByTrigger();
  const panelAtMount = popH.panel();
  assert.ok(panelAtMount, 'M3：打开后面板必须已插入（两段式第一段）');
  assert.ok(!/is-open/.test(String(panelAtMount.props.className || '')),
    'M3：面板插入时已带 is-open 终态类 —— 入场动画不会播（CSS Transition 不对初始样式起过渡）');
  assert.equal(popH.rafs.size, 1, 'M3：插入后必须排队一拍 rAF 去挂终态类');
  popH.flushRaf();
  assert.ok(popH.hasClass('is-open'), 'M3：下一帧后必须挂上 is-open 终态类');
  // M2：点「完成」必须走退场，而不是硬切卸载。
  popH.clickDone();
  assert.ok(popH.panel(), 'M2：点「完成」后面板必须留在 DOM 上播退场（旧写法会立即卸载）');
  assert.ok(popH.hasClass('is-leaving'), 'M2：点「完成」后必须置 is-leaving 退场态');
  assert.ok(!popH.hasClass('is-open'), 'M2：退场时必须移除 is-open（回到起点态）');
  // 子元素冒泡的 transitionend（target 不是面板）不得收口退场。
  const panelLeaving = popH.panel();
  panelLeaving.props.ref.current = panelLeaving.props.ref.current || {};
  panelLeaving.props.onTransitionEnd({ target: {}, propertyName: 'transform' });
  popH.flush();
  assert.ok(popH.panel(), '子元素冒泡的 transitionend 不得提前收口退场');
  // opacity 的 160ms 过渡先到：不得卸载（230ms 的缩放退场会被拦腰截断）。
  popH.fireTransition('opacity');
  assert.ok(popH.panel(), 'opacity 的 transitionend 不得提前收口退场（230ms 缩放会被截断）');
  popH.fireTransition('transform');
  assert.equal(popH.panel(), undefined, '退场结束（transform transitionend）后面板必须卸载');
  assert.equal(popH.timers.size, 0, 'transitionend 收口后必须清掉兜底定时器');
  // 关闭打断：在途入场 rAF 必须被取消，不能「关了又冒出来」。
  popH.openByTrigger();
  assert.equal(popH.rafs.size, 1, '前提自检：重开后又排队一拍 rAF');
  popH.closeByEscape();
  assert.equal(popH.rafs.size, 0, '关闭时必须取消在途的入场 rAF（否则 is-open 会后补到退场面板上）');
  popH.flushRaf();
  assert.ok(!popH.hasClass('is-open'), '关闭后不得冒出 is-open');
  popH.flushTimers();
  assert.equal(popH.panel(), undefined, '没有 transitionend 时兜底定时器必须卸载面板');
  // 快速关-开打断：不能卡死在半路。
  popH.openByTrigger();
  popH.flushRaf();
  popH.openByTrigger();   // 关闭
  popH.openByTrigger();   // 立即重开
  popH.flushRaf();
  assert.ok(popH.panel() && popH.hasClass('is-open'), '快速关-开打断后必须回到展开态（不卡死）');
  // 重复点「完成」：不重复计时、不卡死，仍能正常收口。
  popH.clickDone();
  popH.clickDone();
  assert.ok(popH.panel() && popH.hasClass('is-leaving'), '重复点「完成」不得把退场状态卡坏');
  popH.fireTransition('transform');
  assert.equal(popH.panel(), undefined, '重复点「完成」后仍能正常收口卸载');

  // 无 rAF 环境：入场用 setTimeout(…,0) 兜底；关闭时在途定时器必须清掉。
  const noRafH = makePopoverHarness(popSrc, { noRaf: true });
  noRafH.mount();
  noRafH.openByTrigger();
  assert.ok(noRafH.panel() && !noRafH.hasClass('is-open'), '无 rAF 环境：插入时同样只有起点态');
  assert.equal(noRafH.timerCount(0), 1, '无 rAF 环境：应排队一拍 setTimeout(…,0) 去挂终态类');
  noRafH.flushTimers(0);
  assert.ok(noRafH.hasClass('is-open'), '无 rAF 环境：下一拍后必须挂上 is-open');
  noRafH.openByTrigger();   // 关闭
  noRafH.openByTrigger();   // 重开（入场定时器在途）
  assert.equal(noRafH.timerCount(0), 1, '前提自检：重开后入场定时器已排队');
  noRafH.closeByEscape();
  assert.equal(noRafH.timerCount(0), 0, '关闭必须清掉在途的入场定时器（无 rAF 环境）');

  // ── 负对照：行为判据必须能抓住 M2/M3 的回归 ────────────────────────────────
  const judgeDoneExit = (srcText) => {
    try {
      const hh = makePopoverHarness(srcText);
      hh.mount();
      hh.openByTrigger();
      hh.flushRaf();
      assert.ok(hh.hasClass('is-open'), '前提：面板已展开');
      hh.clickDone();
      assert.ok(hh.panel(), '点「完成」后面板必须留在 DOM 上播退场');
      assert.ok(hh.hasClass('is-leaving'), '点「完成」后必须置 is-leaving');
      hh.fireTransition('opacity');
      assert.ok(hh.panel(), 'opacity transitionend 不得提前收口');
      return true;
    } catch { return false; }
  };
  const judgeEntrance = (srcText) => {
    try {
      const hh = makePopoverHarness(srcText);
      hh.mount();
      // 第一段：还没到下一拍就关闭 ⇒ 在途 rAF 必须被取消（否则退场面板会被补上终态类）。
      hh.openByTrigger();
      assert.ok(hh.panel(), '前提：面板已插入');
      assert.ok(!hh.hasClass('is-open'), '插入时不得带 is-open 终态类');
      assert.equal(hh.rafs.size, 1, '插入后应排队一拍 rAF');
      hh.openByTrigger();   // 立即关闭
      assert.equal(hh.rafs.size, 0, '关闭后不得留下在途 rAF（会「关了又冒出来」）');
      hh.flushRaf();
      hh.flush();
      assert.ok(!hh.hasClass('is-open'), '关闭后不得冒出 is-open');
      // 第二段：正常走完两段式。
      hh.openByTrigger();
      assert.equal(hh.rafs.size, 1, '重开后应排队一拍 rAF');
      hh.flushRaf();
      assert.ok(hh.hasClass('is-open'), '下一帧后应挂 is-open');
      // 无 rAF 兜底：开场排队 setTimeout(…,0)，关闭时在途定时器必须清掉。
      const nn = makePopoverHarness(srcText, { noRaf: true });
      nn.mount();
      nn.openByTrigger();
      assert.ok(!nn.hasClass('is-open'), '无 rAF：插入时不得带 is-open');
      assert.equal(nn.timerCount(0), 1, '无 rAF：应排队 setTimeout(…,0)');
      nn.closeByEscape();
      assert.equal(nn.timerCount(0), 0, '关闭必须清掉在途的入场定时器');
      // 无 rAF：正常走完，确认兜底真的会挂终态类。
      nn.openByTrigger();
      assert.equal(nn.timerCount(0), 1, '无 rAF：重开应重新排队');
      nn.flushTimers(0);
      assert.ok(nn.hasClass('is-open'), '无 rAF：下一拍后应挂 is-open');
      return true;
    } catch { return false; }
  };
  assert.ok(judgeDoneExit(popSrc), '正对照：真源码必须通过「完成走退场」行为判据');
  assert.ok(judgeEntrance(popSrc), '正对照：真源码必须通过入场两段式行为判据');
  const hardCutDone = popSrc.replace('onClick: beginClose,', 'onClick: () => setOpen(false),');
  assert.notEqual(hardCutDone, popSrc, '装置自检：负对照①的变异必须真的落在源码上');
  assert.equal(judgeDoneExit(hardCutDone), false,
    'negative control①：「完成」绕过 beginClose（硬切卸载）时行为判据必须判红');
  const instantOpen = popSrc.replace(
    '(open && !leaving && entered ? " is-open" : "")',
    '(open && !leaving ? " is-open" : "")'
  );
  assert.notEqual(instantOpen, popSrc, '装置自检：负对照②的变异必须真的落在源码上');
  assert.equal(judgeEntrance(instantOpen), false,
    'negative control②：插入即终态（入场不播）时行为判据必须判红');
  const noCancelRaf = popSrc.replace(
    'if (enterRafRef.current && typeof cancelAnimationFrame === "function") cancelAnimationFrame(enterRafRef.current);',
    ''
  );
  assert.notEqual(noCancelRaf, popSrc, '装置自检：负对照③的变异必须真的落在源码上');
  assert.equal(judgeEntrance(noCancelRaf), false,
    'negative control③：关闭不取消在途 rAF 时行为判据必须判红（「关了又冒出来」）');
  const noPropFilter = popSrc.replace('e.propertyName === "transform" && ', '');
  assert.notEqual(noPropFilter, popSrc, '装置自检：负对照④的变异必须真的落在源码上');
  assert.equal(judgeDoneExit(noPropFilter), false,
    'negative control④：不辨 transition 属性时行为判据必须判红（opacity 先到会截断退场）');

  console.log('调色板 Dashboard 自 pill 展开（原点翻面 / 「完成」走退场 / 入场两段式 / reduced-motion / 关闭清在途定时器）: ok');
}

// ── 页签指示胶囊：移动中拉伸、到位收拢（模式 g：拖动与吸附）────────────────────
// 改造前：胶囊只做平移（translateX），形状全程不变 —— 像一块滑块被推过去。
// 改造后：平移仍由父元素管（合成器属性），形变由子元素 .we-tabs__pill-fill 承担，
// 换页签时 React key 变化 ⇒ 子节点重建 ⇒ 形变动画重播。
//
// ⚠️ 为什么形变原点居中、不按移动方向分左右：指示器往哪边走都是"整体鼓一下再收拢"
//    （液态指示器的标准形态）。按方向分左右需要在渲染函数里引入组件级 ref 记上一帧
//    索引 —— 而 QuickPanel 的子渲染器必须是纯派生 + 装配（见上面那条结构性判据），
//    verify-scene-live 还会用真渲染器在隔离环境里跑，那里的组件级 ref 不存在。
{
  const pickerSrc = readFileSync(new URL('../src/client/picker-component.js', import.meta.url), 'utf8');
  const qpSrc = readFileSync(new URL('../src/ui/quick-panel.js', import.meta.url), 'utf8');
  const setCss = readFileSync(new URL('../src/styles/settings.js', import.meta.url), 'utf8');
  const pmxCss = readFileSync(new URL('../src/styles/prismux.js', import.meta.url), 'utf8');
  const pickerCode = stripComments(pickerSrc);
  const qpCode = stripComments(qpSrc);
  const setCode = stripComments(setCss);
  const pmxCode = stripComments(pmxCss);

  // ① 三处渲染点都要带子元素，且 key 跟着索引变（否则动画不重播）。
  for (const [label, code] of [['picker-component', pickerCode], ['quick-panel', qpCode]]) {
    assert.ok(/className: "we-tabs__pill-fill"/.test(code),
      label + '：指示胶囊没有形变子元素');
    assert.ok(/key: tabIdx,[\s\S]{0,80}?className: "we-tabs__pill-fill"/.test(code),
      label + '：形变子元素没有用 key 绑定索引（换页签时动画不会重播）');
  }
  // 视图切换那一处用的是 0/1 布尔索引，单独核。
  assert.ok(/key: view === "cards" \? 1 : 0,[\s\S]{0,80}?className: "we-tabs__pill-fill"/.test(qpCode),
    'quick-panel：视图切换的胶囊没有用 key 绑定索引');
  // 三处渲染点一个都不能漏（picker 1 处 + quick-panel 2 处）。
  const fillCount = (pickerCode.match(/className: "we-tabs__pill-fill"/g) || []).length
    + (qpCode.match(/className: "we-tabs__pill-fill"/g) || []).length;
  assert.equal(fillCount, 3, '形变子元素应恰有 3 处（picker 1 + quick-panel 2），实际 ' + fillCount);

  // ② 父元素只管平移：底色 / 描边 / 阴影必须搬到子元素上（否则形变拉不动底色）。
  const pillRule = (setCode.match(/\.we-tabs__pill \{[\s\S]*?\n {2}\}/) || [''])[0];
  assert.ok(pillRule && !/background:/.test(pillRule) && !/box-shadow:/.test(pillRule),
    '父元素上仍有底色 / 阴影 —— 形变拉不动它们（应搬到 .we-tabs__pill-fill）');
  assert.ok(/transition: transform 280ms/.test(pillRule),
    '父元素平移不是 280ms（与形变时长不一致 ⇒ 两段动画不同步）');
  const fillRule = (setCode.match(/\.we-tabs__pill-fill \{[\s\S]*?\n {2}\}/) || [''])[0];
  assert.ok(/background:/.test(fillRule) && /box-shadow:/.test(fillRule),
    '形变子元素没有承接底色 / 阴影');
  assert.ok(/animation: we-pill-morph 280ms/.test(fillRule),
    '形变子元素没有挂 we-pill-morph 动画');

  // ③ 关键帧首末帧必须重合（静止时胶囊形状不变，否则切换前后会有跳变）。
  const kf = (setCode.match(/@keyframes we-pill-morph \{[\s\S]*?\n {2}\}/) || [''])[0];
  assert.ok(kf, '缺 we-pill-morph 关键帧');
  const firstFrame = (kf.match(/0%\s*\{([^}]*)\}/) || ['', ''])[1];
  const lastFrame = (kf.match(/100%\s*\{([^}]*)\}/) || ['', ''])[1];
  assert.ok(/scale\(1, 1\)/.test(firstFrame) && /scale\(1, 1\)/.test(lastFrame),
    '关键帧首末帧不是 scale(1,1) —— 切换前后静止时形状会跳变');
  assert.ok(/scale\(1\.14, 0\.86\)/.test(kf), '中段没有"横向拉长、纵向压扁"的形变');

  // ④ 主题覆盖那条也要跟着搬（否则玻璃主题下底色还挂在父元素上、形变拉不动）。
  assert.ok(/\.we-qp \.we-tabs__pill-fill,[\s\S]{0,40}?\.we-picker \.we-tabs__pill-fill \{/.test(pmxCode),
    'prismux 的主题覆盖没有跟着搬到 .we-tabs__pill-fill');

  // ⑤ 减弱动态效果：指示器直接到位，去掉平移与形变。
  const reducedAt = setCode.indexOf('@media (prefers-reduced-motion: reduce)');
  assert.ok(reducedAt > 0, 'settings.js 缺 prefers-reduced-motion 分支');
  const reduced = setCode.slice(reducedAt, reducedAt + 400);
  assert.ok(/\.we-tabs__pill \{ transition: none; \}/.test(reduced)
    && /\.we-tabs__pill-fill \{ animation: none; \}/.test(reduced),
    'reduced-motion 下没有同时关掉平移与形变');

  // ⑥ 负对照：去掉 key（动画不重播）⇒ 判据必须判红。
  const noKey = pickerCode.replace(/key: tabIdx,[\s\S]{0,80}?className: "we-tabs__pill-fill"/,
    'className: "we-tabs__pill-fill"');
  assert.notEqual(noKey, pickerCode, '装置自检：负对照①的变异必须真的落在源码上');
  assert.equal(/key: tabIdx,[\s\S]{0,80}?className: "we-tabs__pill-fill"/.test(noKey), false,
    'negative control①：去掉 key 后判据必须判红');
  // 负对照②：把底色搬回父元素（形变拉不动）⇒ 判据必须判红。
  const bgOnParent = pillRule.replace('will-change: transform;', 'will-change: transform;\n    background: red;');
  assert.notEqual(bgOnParent, pillRule, '装置自检：负对照②的变异必须真的落在源码上');
  assert.ok(/background:/.test(bgOnParent),
    'negative control②：底色搬回父元素时判据必须判红');
  // 负对照③：关键帧首末帧不重合 ⇒ 判据必须判红。
  const badKf = kf.replace('100% { transform: scale(1, 1); }', '100% { transform: scale(1.2, 1); }');
  assert.notEqual(badKf, kf, '装置自检：负对照③的变异必须真的落在源码上');
  assert.equal(/scale\(1, 1\)/.test((badKf.match(/100%\s*\{([^}]*)\}/) || ['', ''])[1]), false,
    'negative control③：末帧不回到 scale(1,1) 时判据必须判红');

  console.log('页签指示胶囊：移动中拉伸 / 到位收拢（3 处渲染点 / 关键帧首末帧重合 / reduced-motion）: ok');
}

// ── #478 回归：新会话空态（无对话流）下 Beta 内圆角玻璃挖孔仍须命中主画窗 ──────
{
  const cutoutSrc = readFileSync(new URL('../src/ui/shell-cutout.js', import.meta.url), 'utf8');
  const makeNode = (opts = {}) => {
    const attrs = new Map(Object.entries(opts.attrs || {}));
    const node = {
      nodeType: 1,
      parentElement: null,
      children: [],
      _display: opts.display || 'flex',
      _rect: opts.rect || { left: 260, top: 40, width: 960, height: 760 },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      removeAttribute(k) { attrs.delete(k); },
      getBoundingClientRect() { return this._rect; },
      appendChild(child) { child.parentElement = this; this.children.push(child); return child; },
      matchesSingle(sel) {
        const m = sel.trim().match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
        if (!m) return false;
        const val = attrs.get(m[1]);
        return m[2] === undefined ? attrs.has(m[1]) : val === m[2];
      },
      querySelector(selector) {
        const parts = selector.split(',').map((s) => s.trim()).filter(Boolean);
        const queue = [...this.children];
        while (queue.length) {
          const cur = queue.shift();
          if (parts.some((p) => cur.matchesSingle(p))) return cur;
          queue.push(...cur.children);
        }
        return null;
      },
    };
    return node;
  };

  const loadCutout = (getComputedStyleFn) => {
    const scope = new Proxy({
      getComputedStyle: getComputedStyleFn,
    }, {
      has: (t, k) => (k in t) || !(k in globalThis),
      get: (t, k) => (k in t ? t[k] : () => undefined),
      set: () => true,
    });
    return new Function('__scope',
      'with (__scope) { ' + stripExportBlocks(cutoutSrc) + '\nreturn { findWeStageFrameElement }; }')(scope);
  };

  const { findWeStageFrameElement } = loadCutout((el) => ({ display: el._display, visibility: 'visible' }));

  const buildShell = (buildStage) => {
    const body = makeNode({ rect: { left: 0, top: 0, width: 1280, height: 800 } });
    const frameRoot = makeNode({ attrs: { 'data-we-titlebar-anchor': '1' }, rect: { left: 0, top: 0, width: 1280, height: 800 } });
    const appRow = makeNode({ rect: { left: 0, top: 40, width: 1280, height: 760 } });
    const sidebar = makeNode({ attrs: { 'data-slot': 'sidebar' }, rect: { left: 0, top: 40, width: 260, height: 760 } });
    const stageCol = makeNode({ rect: { left: 260, top: 40, width: 1020, height: 760 } });
    buildStage(stageCol);
    appRow.appendChild(sidebar);
    appRow.appendChild(stageCol);
    frameRoot.appendChild(appRow);
    body.appendChild(frameRoot);
    return {
      body,
      documentElement: body,
      stageCol,
      querySelector: (sel) => body.querySelector(sel),
    };
  };

  // 场景 1：新会话空态，[data-slot="main.conversation"] 为 display: contents，内部仅有 [data-composer-seat]
  const emptyDoc = buildShell((stageCol) => {
    const mainConv = makeNode({
      attrs: { 'data-slot': 'main.conversation' },
      display: 'contents',
      rect: { left: 0, top: 0, width: 0, height: 0 },
    });
    const composer = makeNode({
      attrs: { 'data-composer-seat': '1' },
      rect: { left: 360, top: 420, width: 720, height: 120 },
    });
    mainConv.appendChild(composer);
    stageCol.appendChild(mainConv);
  });
  assert.equal(findWeStageFrameElement(emptyDoc), emptyDoc.stageCol,
    '#478：新会话空态（main.conversation 为 display: contents 且无对话流）仍须精准回溯到主画窗列');

  // 场景 2：仅有 [data-composer-seat]（无 main.conversation 包裹）也能回溯到主画窗列
  const composerOnlyDoc = buildShell((stageCol) => {
    const composer = makeNode({
      attrs: { 'data-composer-seat': '1' },
      rect: { left: 360, top: 420, width: 720, height: 120 },
    });
    stageCol.appendChild(composer);
  });
  assert.equal(findWeStageFrameElement(composerOnlyDoc), composerOnlyDoc.stageCol,
    '#478：仅存在 [data-composer-seat] 时仍须命中主画窗列且不吞并左侧栏');

  // 场景 3：活跃对话态（[data-chat-flow]）保持原有命中结果
  const activeDoc = buildShell((stageCol) => {
    const chatFlow = makeNode({
      attrs: { 'data-chat-flow': '1' },
      rect: { left: 260, top: 40, width: 1020, height: 640 },
    });
    stageCol.appendChild(chatFlow);
  });
  assert.equal(findWeStageFrameElement(activeDoc), activeDoc.stageCol,
    '#478：活跃对话态（[data-chat-flow]）回溯行为零回归');
}

// ── 对话区底部截断：优先贴齐输入卡（[data-composer-card]）顶沿并做元素级渐进隐藏（#560）──
{
  const cutoutSrc = readFileSync(new URL('../src/ui/shell-cutout.js', import.meta.url), 'utf8');
  const underlaySrc = readFileSync(new URL('../src/live-layer/underlay.js', import.meta.url), 'utf8');
  const effectsSrc = readFileSync(new URL('../src/effects.js', import.meta.url), 'utf8');
  const clientSrc = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8');
  const appearanceSrc = readFileSync(new URL('../src/panel-tabs/appearance.js', import.meta.url), 'utf8');
  const pickerSrc = readFileSync(new URL('../src/client/picker-component.js', import.meta.url), 'utf8');
  const quickPanelSrc = readFileSync(new URL('../src/ui/quick-panel.js', import.meta.url), 'utf8');
  assert.ok(underlaySrc.includes('syncWeConversationCutoffRuntime(Boolean(active) && selection.chatBottomClip !== false)'),
    'setWallpaperActive 必须按 chatBottomClip（默认开）同步启停对话区底部截断运行时');
  assert.ok(effectsSrc.includes('disposeWeConversationCutoffRuntime()'),
    'clearEffects 必须卸载对话区底部截断运行时');
  assert.equal(SCHEMA_DEFAULTS.chatBottomClip, true, 'chatBottomClip 默认必须为 true（保持 #541 的现有行为）');
  assert.equal(SCHEMA_KINDS.chatBottomClip && SCHEMA_KINDS.chatBottomClip.kind, 'boolTrue',
    'chatBottomClip 的缺键语义必须是 true（旧配置与旧预设缺键不改行为）');
  assert.ok(clientSrc.includes('function onChatBottomClip(e)')
    && clientSrc.includes('setSetting("chatBottomClip", e.target.checked)'),
    'onChatBottomClip 必须走唯一的 setSetting 入口写回新键');
  assert.ok(appearanceSrc.includes('onChatBottomClip')
    && appearanceSrc.includes('sel.chatBottomClip !== false'),
    '外观主题页必须渲染 chatBottomClip 开关并按 !== false 读取（缺键视为开）');
  assert.ok(pickerSrc.includes('onChatBottomClip') && quickPanelSrc.includes('onChatBottomClip'),
    '设置页与侧栏快捷面板的 ctx 都必须把 onChatBottomClip 接到同一份处理器');

  const makeCutoffNode = (opts = {}) => {
    const attrs = new Map(Object.entries(opts.attrs || {}));
    const props = new Map();
    const prio = new Map();
    const normalizeMask = (val) => String(val)
      .replace(/\bto bottom,\s*/g, '')
      .replace(/rgba\(0,\s*0,\s*0,\s*1\)/g, 'rgb(0, 0, 0)');
    const node = {
      nodeType: 1,
      tagName: opts.tagName || 'DIV',
      className: opts.className || '',
      parentElement: null,
      children: [],
      childNodes: [],
      isConnected: true,
      _display: opts.display || 'flex',
      _computed: opts.computed || null,
      _rect: opts.rect || { left: 0, top: 0, width: 800, height: 600, bottom: 600 },
      style: {
        getPropertyValue(k) { return props.get(k) || ''; },
        getPropertyPriority(k) { return prio.get(k) || ''; },
        setProperty(k, v, p = '') {
          const val = (k === 'mask-image' || k === '-webkit-mask-image') && opts.normalizeMask
            ? normalizeMask(v)
            : String(v);
          props.set(k, val);
          prio.set(k, p || '');
        },
        removeProperty(k) { props.delete(k); prio.delete(k); },
      },
      hasAttribute(k) { return attrs.has(k); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      removeAttribute(k) { attrs.delete(k); },
      getBoundingClientRect() {
        const r = this._rect;
        return {
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
          bottom: r.bottom !== undefined ? r.bottom : (r.top + r.height),
        };
      },
      appendChild(child) {
        if (child.nodeType === 1) {
          child.parentElement = this;
          this.children.push(child);
        }
        this.childNodes.push(child);
        return child;
      },
      contains(target) {
        if (target === this) return true;
        return this.children.some((c) => c.contains(target));
      },
      matchesSingle(sel) {
        const m = sel.trim().match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
        if (!m) return false;
        const val = attrs.get(m[1]);
        return m[2] === undefined ? attrs.has(m[1]) : val === m[2];
      },
      closest(sel) {
        const parts = sel.split(',').map((s) => s.trim()).filter(Boolean);
        for (let cur = this; cur; cur = cur.parentElement) {
          if (parts.some((p) => cur.matchesSingle(p))) return cur;
        }
        return null;
      },
      querySelector(sel) {
        const all = this.querySelectorAll(sel);
        return all.length ? all[0] : null;
      },
      querySelectorAll(sel) {
        const parts = sel.split(',').map((s) => s.trim()).filter(Boolean);
        const out = [];
        const walk = (root) => {
          for (const c of root.children) {
            if (parts.some((p) => c.matchesSingle(p))) out.push(c);
            walk(c);
          }
        };
        walk(this);
        return out;
      },
    };
    return node;
  };

  const listeners = new Map();
  let rafSeq = 0;
  const rafQueue = [];
  const fakeWin = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      if (listeners.has(type)) listeners.get(type).delete(fn);
    },
    requestAnimationFrame(cb) {
      const id = ++rafSeq;
      rafQueue.push({ id, cb });
      return id;
    },
    cancelAnimationFrame(id) {
      const at = rafQueue.findIndex((item) => item.id === id);
      if (at >= 0) rafQueue.splice(at, 1);
    },
  };
  const flushRaf = () => {
    let guard = 0;
    while (rafQueue.length > 0 && guard++ < 20) {
      const item = rafQueue.shift();
      item.cb(0);
    }
  };

  let rectReads = 0;
  let styleReads = 0;
  let resizeCbs = [];
  let mutationCbs = [];
  class FakeResizeObserver {
    constructor(cb) { this.cb = cb; resizeCbs.push(cb); }
    observe() {}
    unobserve() {}
    disconnect() { resizeCbs = resizeCbs.filter((fn) => fn !== this.cb); }
  }
  class FakeMutationObserver {
    constructor(cb) { this.cb = cb; mutationCbs.push(cb); }
    observe() {}
    disconnect() { mutationCbs = mutationCbs.filter((fn) => fn !== this.cb); }
  }

  const loadCutoff = (docRef) => {
    const scope = new Proxy({
      document: docRef,
      getComputedStyle: (el) => {
        styleReads += 1;
        return { display: el._display, visibility: 'visible', ...(el._computed || {}) };
      },
      window: fakeWin,
      ResizeObserver: FakeResizeObserver,
      MutationObserver: FakeMutationObserver,
    }, {
      has: (t, k) => (k in t) || !(k in globalThis),
      get: (t, k) => (k in t ? t[k] : () => undefined),
      set: () => true,
    });
    return new Function('__scope',
      'with (__scope) { ' + stripExportBlocks(cutoutSrc)
      + '\nreturn { computeWeConversationCutoffBand, computeWeConversationBottomCutPx, findWeConversationCutoffTargets, installWeConversationCutoff, syncWeConversationCutoffRuntime, disposeWeConversationCutoffRuntime }; }')(scope);
  };

  const body = makeCutoffNode({ attrs: { 'data-we-wallpaper': 'on' }, rect: { left: 0, top: 0, width: 1280, height: 800 } });
  const content = makeCutoffNode({ attrs: { 'data-conversation-content': '', 'data-content-phase': 'active' }, rect: { left: 260, top: 76, width: 1020, height: 724 } });
  const scroller = makeCutoffNode({ attrs: { 'data-conversation-scroll': '' }, rect: { left: 260, top: 76, width: 1020, height: 724 } });
  const overscroll = makeCutoffNode({ attrs: { 'data-conversation-overscroll': 'none' }, rect: { left: 260, top: -400, width: 1020, height: 1400, bottom: 1000 } });
  const flow = makeCutoffNode({ attrs: { 'data-chat-flow': '' }, rect: { left: 320, top: -400, width: 880, height: 1400, bottom: 1000 } });
  // 模拟真实消息行结构：上方代码块 + 助手回复（含 display:contents 包装与多个段落）+ 卡下段落
  const upperBubble = makeCutoffNode({
    className: 'md-code-block',
    normalizeMask: true,
    rect: { left: 320, top: 200, width: 840, height: 180, bottom: 380 },
  });
  const assistantRow = makeCutoffNode({
    attrs: { 'data-chat-flow-kind': 'assistant-step' },
    rect: { left: 320, top: 400, width: 840, height: 420, bottom: 820 },
  });
  const contentsWrap = makeCutoffNode({
    display: 'contents',
    rect: { left: 0, top: 0, width: 0, height: 0, bottom: 0 },
  });
  const markdownRoot = makeCutoffNode({
    className: 'abc_markdown',
    rect: { left: 320, top: 400, width: 840, height: 420, bottom: 820 },
  });
  const pAbove = makeCutoffNode({
    tagName: 'P',
    normalizeMask: true,
    rect: { left: 320, top: 400, width: 840, height: 220, bottom: 620 },
  });
  const pStraddle = makeCutoffNode({
    tagName: 'P',
    normalizeMask: true,
    rect: { left: 320, top: 680, width: 840, height: 60, bottom: 740 },
  });
  const pBelow = makeCutoffNode({
    tagName: 'P',
    normalizeMask: true,
    rect: { left: 320, top: 750, width: 840, height: 40, bottom: 790 },
  });
  markdownRoot.appendChild(pAbove);
  markdownRoot.appendChild(pStraddle);
  markdownRoot.appendChild(pBelow);
  contentsWrap.appendChild(markdownRoot);
  assistantRow.appendChild(contentsWrap);
  flow.appendChild(upperBubble);
  flow.appendChild(assistantRow);

  // 真实 DSH 结构：[data-composer-seat] 顶沿 670，内部留 24px 透明缓冲后才是 [data-composer-card]（top: 694）
  const seat = makeCutoffNode({ attrs: { 'data-composer-seat': '' }, rect: { left: 260, top: 670, width: 1020, height: 130, bottom: 800 } });
  const card = makeCutoffNode({ attrs: { 'data-composer-card': '' }, rect: { left: 320, top: 694, width: 880, height: 80, bottom: 774 } });
  seat.appendChild(card);
  overscroll.appendChild(flow);
  scroller.appendChild(overscroll);
  scroller.appendChild(seat);
  content.appendChild(scroller);
  body.appendChild(content);

  const countRect = (node) => {
    const orig = node.getBoundingClientRect.bind(node);
    node.getBoundingClientRect = () => { rectReads += 1; return orig(); };
  };
  [scroller, overscroll, flow, seat, card].forEach(countRect);

  const fakeDoc = {
    body,
    documentElement: body,
    defaultView: fakeWin,
    querySelectorAll: (s) => body.querySelectorAll(s),
    querySelector: (s) => body.querySelector(s),
  };

  const {
    computeWeConversationCutoffBand,
    computeWeConversationBottomCutPx,
    findWeConversationCutoffTargets,
    installWeConversationCutoff,
    syncWeConversationCutoffRuntime,
    disposeWeConversationCutoffRuntime,
  } = loadCutoff(fakeDoc);

  assert.equal(computeWeConversationBottomCutPx(
    { top: 76, height: 724 },
    { bottom: 670, height: 594 },
    { top: 670, height: 130 },
  ), 0, '无 card 且未超出输入座位顶沿时裁切量必须为 0');
  assert.equal(computeWeConversationBottomCutPx(
    { top: 76, height: 724 },
    { bottom: 920, height: 1600 },
    { top: 670.4, height: 130 },
  ), 250, '无 card 回退到座位顶沿时必须按 Math.floor(seatTop) 向上取整计算');
  assert.equal(computeWeConversationBottomCutPx(
    { top: 76, height: 724 },
    { bottom: 920, height: 1600 },
    { top: 90, height: 130 },
  ), 0, '过窄视口或未就位座位（anchorTop <= scrollerTop + 40）不得误裁');
  // #560 核心：存在 [data-composer-card] 时，裁切点位必须贴齐 cardTop（694）而非 seatTop（670）
  assert.equal(computeWeConversationBottomCutPx(
    { top: 76, height: 724 },
    { bottom: 690, height: 614 },
    { top: 670, height: 130, bottom: 800 },
    { top: 694, height: 80, bottom: 774 },
  ), 0, '#560：消息在座位透明顶距区（670..694）内未触及 [data-composer-card] 时不得裁切');
  const bandSample = computeWeConversationCutoffBand(
    { top: 76, height: 724 },
    { bottom: 760, height: 684 },
    { top: 670, height: 130, bottom: 800 },
    { top: 694, height: 80, bottom: 774 },
  );
  assert.deepEqual(bandSample, { cutPx: 66, fadeStartY: 694, fadeEndY: 726, fadePx: 32 },
    '#560：渐进带必须以 cardTop=694 为起点、向输入卡内延展 32px');

  assert.equal(findWeConversationCutoffTargets(fakeDoc).length, 1, 'active 态必须定位到消息流裁切目标');
  content.setAttribute('data-content-phase', 'hero');
  assert.equal(findWeConversationCutoffTargets(fakeDoc).length, 0, 'hero 空态不得参与底部截断');
  content.setAttribute('data-content-phase', 'active');

  // 对话内容容器在 scroller 内侧且处于 hero 态时也必须跳过
  const nestedDocBody = makeCutoffNode({ attrs: { 'data-we-wallpaper': 'on' } });
  const nestedScroller = makeCutoffNode({ attrs: { 'data-conversation-scroll': '' } });
  const nestedContent = makeCutoffNode({ attrs: { 'data-conversation-content': '', 'data-content-phase': 'hero' } });
  const nestedFlow = makeCutoffNode({ attrs: { 'data-chat-flow': '' } });
  const nestedSeat = makeCutoffNode({ attrs: { 'data-composer-seat': '' } });
  nestedContent.appendChild(nestedFlow);
  nestedScroller.appendChild(nestedContent);
  nestedScroller.appendChild(nestedSeat);
  nestedDocBody.appendChild(nestedScroller);
  assert.equal(findWeConversationCutoffTargets({
    body: nestedDocBody,
    documentElement: nestedDocBody,
    querySelectorAll: (s) => nestedDocBody.querySelectorAll(s),
    querySelector: (s) => nestedDocBody.querySelector(s),
  }).length, 0, '[data-conversation-content] 作为 scroller 子孙处于 hero 态时也必须跳过');

  // 0.2.2 宿主无 [data-conversation-overscroll] 时回退到 flow.parentElement，且禁止目标包含座位
  const legacyBody = makeCutoffNode({ attrs: { 'data-we-wallpaper': 'on' } });
  const legacyScroller = makeCutoffNode({ attrs: { 'data-conversation-scroll': '' }, rect: { left: 0, top: 76, width: 1020, height: 724 } });
  const legacyScrollWrap = makeCutoffNode({ rect: { left: 0, top: -200, width: 1020, height: 1100, bottom: 900 } });
  const legacyFlow = makeCutoffNode({ attrs: { 'data-chat-flow': '' }, rect: { left: 0, top: -200, width: 880, height: 1100, bottom: 900 } });
  const legacySeat = makeCutoffNode({ attrs: { 'data-composer-seat': '' }, rect: { left: 0, top: 670, width: 1020, height: 130 } });
  legacyScrollWrap.appendChild(legacyFlow);
  legacyScroller.appendChild(legacyScrollWrap);
  legacyScroller.appendChild(legacySeat);
  legacyBody.appendChild(legacyScroller);
  const legacyTargets = findWeConversationCutoffTargets({
    body: legacyBody,
    documentElement: legacyBody,
    querySelectorAll: (s) => legacyBody.querySelectorAll(s),
    querySelector: (s) => legacyBody.querySelector(s),
  });
  assert.equal(legacyTargets.length, 1);
  assert.equal(legacyTargets[0].targetEl, legacyScrollWrap, '0.2.2 无 data-conversation-overscroll 时必须回退到 flow.parentElement');

  // 双向包含守卫：若 seat 意外落在 flow 内部，绝不允许把包含座位的元素当裁切目标
  legacyFlow.appendChild(legacySeat);
  assert.equal(findWeConversationCutoffTargets({
    body: legacyBody,
    documentElement: legacyBody,
    querySelectorAll: (s) => legacyBody.querySelectorAll(s),
    querySelector: (s) => legacyBody.querySelector(s),
  }).length, 0, '目标与座位存在包含关系时必须跳过，防止把输入框一起裁掉');

  const handle = installWeConversationCutoff(fakeDoc);
  // 1) 外层容器与上方代码块/段落绝不挂 clip-path 或 mask-image，保住 backdrop-filter
  assert.equal(overscroll.style.getPropertyValue('clip-path'), '',
    '外层 overscroll 容器不得再挂 clip-path');
  assert.equal(overscroll.style.getPropertyValue('mask-image'), '',
    '外层 overscroll 容器不得挂 mask-image（防止生成全局 Backdrop Root）');
  assert.equal(flow.style.getPropertyValue('mask-image'), '',
    '[data-chat-flow] 不得挂 mask-image');
  assert.equal(upperBubble.style.getPropertyValue('mask-image'), '',
    '输入卡上方的代码块必须保持零 mask-image，完整保留 backdrop-filter');
  assert.equal(pAbove.style.getPropertyValue('mask-image'), '',
    '输入卡上方的段落必须保持完全可见（零 mask-image）');
  // 2) 跨越 [694, 726] 的段落获得渐进线性渐隐，落入 726 以下的段落完全隐去
  assert.equal(pStraddle.style.getPropertyValue('mask-image'),
    'linear-gradient(rgb(0, 0, 0) 14px, rgba(0, 0, 0, 0) 46px)',
    '跨越 cardTop(694)..726 的段落必须按相对局部坐标渐进淡出');
  assert.equal(pBelow.style.getPropertyValue('mask-image'),
    'linear-gradient(rgba(0, 0, 0, 0) 0px, rgba(0, 0, 0, 0) 100%)',
    '完全落入 fadeEndY(726) 之下的段落必须完全隐去');

  // 滚动进入透明缓冲带（670 < bottom <= 694）：在到达 [data-composer-card] 前不得提前裁切，且 Chrome 规范化读回值可干净还原
  overscroll._rect = { left: 260, top: -710, width: 1020, height: 1400, bottom: 690 };
  pStraddle._rect = { left: 320, top: 620, width: 840, height: 60, bottom: 680 };
  pBelow._rect = { left: 320, top: 682, width: 840, height: 8, bottom: 690 };
  const readsBeforeScroll = rectReads;
  for (const fn of listeners.get('scroll') || []) fn({ target: overscroll });
  assert.equal(rectReads, readsBeforeScroll, '滚动事件只能排下一帧 rAF，不得在事件处理器里同步读布局');
  flushRaf();
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '',
    '滚动至未触及 [data-composer-card] 顶沿（694）时，Chrome 规范化读回值也必须无痕还原 mask-image');
  assert.equal(pStraddle.style.getPropertyValue('-webkit-mask-image'), '',
    '还原时必须同步移除 -webkit-mask-image');
  assert.equal(pBelow.style.getPropertyValue('mask-image'), '');

  // 向上回滚触发 ResizeObserver 重新渐隐；摘掉 data-we-wallpaper 后自动恢复
  overscroll._rect = { left: 260, top: -400, width: 1020, height: 1400, bottom: 1000 };
  pStraddle._rect = { left: 320, top: 680, width: 840, height: 60, bottom: 740 };
  pBelow._rect = { left: 320, top: 750, width: 840, height: 40, bottom: 790 };
  for (const fn of resizeCbs) fn([]);
  flushRaf();
  assert.ok(pStraddle.style.getPropertyValue('mask-image').includes('rgba(0, 0, 0, 0) 46px'),
    'ResizeObserver 回调必须重新计算渐进淡出');

  // 助手气泡（有自身背景）跨越渐隐带时停在气泡容器本身，保证气泡底框与正文同步淡出
  markdownRoot._computed = { backgroundColor: 'rgba(255, 255, 255, 0.58)' };
  handle.syncNow();
  assert.ok(markdownRoot.style.getPropertyValue('mask-image').includes('rgb(0, 0, 0) 294px, rgba(0, 0, 0, 0) 326px'),
    '带自身背景的助手气泡跨越渐隐带时必须在气泡容器自身渐隐，防止底框残留');
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '',
    '改由气泡容器接管渐隐后，子段落原有 mask 必须立即归还');
  markdownRoot._computed = null;
  handle.syncNow();

  // 叶级 mask 依赖消息内部结构/样式，不能继续把 [data-chat-flow] 内部变化一律忽略。
  // 用 rAF 合并：回调本身不读布局；下一帧才恢复正确 mask。
  const readsBeforeFlowAttrMut = rectReads;
  markdownRoot._computed = { backgroundColor: 'rgba(255, 255, 255, 0.58)' };
  for (const fn of mutationCbs) fn([{ type: 'attributes', attributeName: 'style', target: markdownRoot }]);
  assert.equal(rectReads, readsBeforeFlowAttrMut, '消息内部样式变化只能排 rAF，不能在 MutationObserver 回调里同步读布局');
  flushRaf();
  assert.ok(markdownRoot.style.getPropertyValue('mask-image').includes('rgb(0, 0, 0) 294px'),
    '消息内部样式变化后，下一帧必须重算并改由带底色的气泡容器渐隐');
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '',
    '改由气泡容器接管后，子段落原 mask 必须在异步重算中归还');
  markdownRoot._computed = null;
  handle.syncNow();

  const lateParagraph = makeCutoffNode({
    tagName: 'P',
    normalizeMask: true,
    rect: { left: 320, top: 690, width: 840, height: 30, bottom: 720 },
  });
  markdownRoot.appendChild(lateParagraph);
  const readsBeforeFlowChildMut = rectReads;
  for (const fn of mutationCbs) fn([{ type: 'childList', target: markdownRoot, addedNodes: [lateParagraph], removedNodes: [] }]);
  assert.equal(rectReads, readsBeforeFlowChildMut, '消息内部子节点新增也只能排 rAF，不能在 observer 回调里同步读布局');
  flushRaf();
  assert.ok(lateParagraph.style.getPropertyValue('mask-image').includes('linear-gradient'),
    '消息内部新增的渐隐带内段落必须在下一帧获得 mask');

  body.removeAttribute('data-we-wallpaper');
  handle.syncNow();
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '',
    '壁纸门摘除后必须自动清除 mask-image');

  // 负对照：若外部改写了 mask-image，dispose 不得覆盖外部值
  body.setAttribute('data-we-wallpaper', 'on');
  handle.syncNow();
  pStraddle.style.setProperty('mask-image', 'linear-gradient(rgb(255, 0, 0), rgb(0, 0, 255))');
  handle.dispose();
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), 'linear-gradient(rgb(255, 0, 0), rgb(0, 0, 255))',
    '负对照：外部改写 mask-image 时 dispose 不得误删外部样式');
  assert.equal(pStraddle.style.getPropertyValue('-webkit-mask-image'), '',
    '外部只改 mask-image 时，仍必须回收本插件写的 -webkit-mask-image');

  // 连续 emit 防重排：已挂载时重复调用 syncWeConversationCutoffRuntime(true) 必须 0 次布局读取
  pStraddle.style.removeProperty('mask-image');
  pStraddle.style.removeProperty('-webkit-mask-image');
  syncWeConversationCutoffRuntime(true);
  const readsAfterInstall = rectReads;
  const stylesAfterInstall = styleReads;
  for (let i = 0; i < 30; i++) syncWeConversationCutoffRuntime(true);
  assert.equal(rectReads, readsAfterInstall, 'P1：连续 30 次 syncWeConversationCutoffRuntime(true) 不得触发同步 getBoundingClientRect');
  assert.equal(styleReads, stylesAfterInstall, 'P1：连续 30 次 syncWeConversationCutoffRuntime(true) 不得触发同步 getComputedStyle');
  flushRaf();
  assert.ok(pStraddle.style.getPropertyValue('mask-image').includes('linear-gradient'),
    'emit 链路排的异步重算必须在下一帧保留/恢复正确 mask');
  const maskBeforeClipOff = pStraddle.style.getPropertyValue('mask-image');
  assert.ok(maskBeforeClipOff.includes('linear-gradient'),
    '前置：chatBottomClip 开启时跨渐隐带的段落必须先有元素级 mask');
  const readsBeforeOff = rectReads;
  syncWeConversationCutoffRuntime(false);
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '',
    'chatBottomClip 关闭（runtime false）必须卸载并清掉元素级 mask，回到无裁切行为');
  assert.equal(pStraddle.style.getPropertyValue('-webkit-mask-image'), '',
    'chatBottomClip 关闭时必须同步清掉 -webkit-mask-image，不留残留');
  assert.equal(rectReads, readsBeforeOff, '关闭裁切不得触发同步布局读取');
  syncWeConversationCutoffRuntime(true);
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), maskBeforeClipOff,
    '重新打开 chatBottomClip 必须恢复同一段元素级渐隐 mask');
  assert.equal(pStraddle.style.getPropertyValue('-webkit-mask-image'), maskBeforeClipOff,
    '重新打开 chatBottomClip 必须同时恢复 -webkit-mask-image');
  disposeWeConversationCutoffRuntime();
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '', 'runtime 卸载必须清掉渐进裁切样式');

  // overlay 视图分支（Trajectory 等，无子节点时直接对视图容器做渐进裁切）
  const overlayBody = makeCutoffNode({ attrs: { 'data-we-wallpaper': 'on' } });
  const overlayScroller = makeCutoffNode({ attrs: { 'data-conversation-scroll': '' }, rect: { left: 0, top: 76, width: 1020, height: 724 } });
  const overlayView = makeCutoffNode({
    attrs: { 'data-conversation-composer-overlay': '' },
    normalizeMask: true,
    rect: { left: 0, top: 76, width: 1020, height: 724, bottom: 800 },
  });
  const overlaySeat = makeCutoffNode({ attrs: { 'data-composer-seat': '' }, rect: { left: 0, top: 670, width: 1020, height: 130, bottom: 800 } });
  const overlayCard = makeCutoffNode({ attrs: { 'data-composer-card': '' }, rect: { left: 40, top: 694, width: 940, height: 80, bottom: 774 } });
  overlaySeat.appendChild(overlayCard);
  overlayScroller.appendChild(overlayView);
  overlayScroller.appendChild(overlaySeat);
  overlayBody.appendChild(overlayScroller);
  const overlayHandle = installWeConversationCutoff({
    body: overlayBody,
    documentElement: overlayBody,
    defaultView: fakeWin,
    querySelectorAll: (s) => overlayBody.querySelectorAll(s),
    querySelector: (s) => overlayBody.querySelector(s),
  });
  assert.equal(overlayView.style.getPropertyValue('mask-image'),
    'linear-gradient(rgb(0, 0, 0) 618px, rgba(0, 0, 0, 0) 650px)',
    'overlay 视图同样必须在 [data-composer-card] 顶沿渐进淡出');
  overlayHandle.dispose();
  console.log('对话区底部截断（输入卡顶沿渐进隐藏）契约与生命周期: ok');
}

// ── #491：非纯基底锁定「玻璃底色」行（只锁控件、不改已存参数；切回纯净即恢复）──────
{
  const appSrc = readFileSync(new URL('../packages/glass/src/glass-panel.js', import.meta.url), 'utf8');
  assert.ok(appSrc.includes('const glassColorLocked = innerRoundOn && globalBaseId !== "pure";'),
    '#491：锁定判据必须同时要求内圆开启与非纯基底');
  assert.ok(appSrc.includes('"aria-disabled": glassColorLocked ? "true" : undefined'),
    '#491：锁定行必须暴露 aria-disabled');
  assert.ok(appSrc.includes('disabled: glassColorLocked,'),
    '#491：锁定态控件必须 disabled');
  assert.equal((appSrc.match(/!glassColorLocked && onGlassColor\(/g) || []).length, 4,
    '#491：两个取色 pill 的 onPick/onReset 共 4 处都必须在锁定态短路（不改已存参数）');
  assert.ok(appSrc.includes('已由主题基底接管') && appSrc.includes('we-beta-lock-badge'),
    '#491：锁定行必须给出「已由主题基底接管」的原因');
}

// ── #500：设置页内容比窗口高时显示可见滚动条 + 底部下滚提示条 ──────────────────
{
  const settingsCss = readFileSync(new URL('../src/styles/settings.js', import.meta.url), 'utf8');
  assert.ok(settingsCss.includes('[data-we-settings-scroller="1"]')
    && settingsCss.includes('[data-we-settings-scroller="1"]::-webkit-scrollbar-thumb'),
    '#500：设置页滚动容器必须声明可见滚动条样式');
  assert.ok(settingsCss.includes('.we-picker__scroll-cue') && settingsCss.includes('.we-picker__scroll-cue-btn'),
    '#500：必须包含粘性底部下滚提示条样式');

  const pickerCompSrc = readFileSync(new URL('../src/client/picker-component.js', import.meta.url), 'utf8');
  assert.ok(pickerCompSrc.includes('data-we-settings-scroller')
    && pickerCompSrc.includes('we-picker__scroll-cue-btn')
    && pickerCompSrc.includes('onScrollDownCue'),
    '#500：WallpaperPicker 必须绑定滚动容器探测与底部下滚提示按钮');

  // 行为级测试：模拟一个溢出的设置弹窗滚动容器，验证标记、提示显隐与点击下滚
  const scrollerListeners = {};
  const scrollerAttrs = {};
  const scroller = {
    scrollTop: 0,
    clientHeight: 400,
    scrollHeight: 960,
    scrollBy({ top }) { this.scrollTop += top; },
    setAttribute(k, v) { scrollerAttrs[k] = v; },
    removeAttribute(k) { delete scrollerAttrs[k]; },
    getAttribute(k) { return scrollerAttrs[k] || null; },
    addEventListener(ev, fn) { scrollerListeners[ev] = fn; },
    removeEventListener(ev) { delete scrollerListeners[ev]; },
    parentElement: null,
  };
  const rootEl = { parentElement: scroller };
  let scrollCueState = false;
  let cleanupEffect = null;
  const withWinDoc = (cb) => {
    const savedWin = globalThis.window;
    const savedDoc = globalThis.document;
    globalThis.window = {
      getComputedStyle: (n) => (n === scroller ? { overflowY: 'auto' } : { overflowY: 'visible' }),
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    globalThis.document = { body: {}, documentElement: {} };
    try { return cb(); } finally {
      if (savedWin === undefined) delete globalThis.window; else globalThis.window = savedWin;
      if (savedDoc === undefined) delete globalThis.document; else globalThis.document = savedDoc;
    }
  };
  withWinDoc(() => {
    const m = /const \[canScrollDown, setCanScrollDown\] = React\.useState\(false\);\s*[\s\S]*?(React\.useEffect\(\(\) => \{[\s\S]*?\}, \[[\s\S]*?\]\);)\s*const onScrollDownCue = \(\) => \{([\s\S]*?)\};/.exec(pickerCompSrc);
    assert.ok(m, '#500：找不到滚动探测 effect 与 onScrollDownCue');
    const fn = new Function('React', 'pickerRootRef', 'settingsScrollerRef', 'setCanScrollDown',
      'sel', 'activeTab', 'pickerAppearanceSubTab', 'pickerFontOpen', 'pickerUiColorOpen', 'pickerDetailOpen', 'pickerGlassUiOpen', 'pickerGlassZonesOpen', 'pickerCornersOpen', 'pickerPresetsOpen',
      'let effectCleanup; const r = Object.assign({}, React, { useEffect: (cb) => { effectCleanup = cb(); } }); '
      + m[1].replace(/React\.useEffect/g, 'r.useEffect')
      + '\nreturn { effectCleanup, onScrollDownCue: () => {' + m[2] + '} };');
    const out = fn(React, { current: rootEl }, { current: null }, (updater) => {
      scrollCueState = typeof updater === 'function' ? updater(scrollCueState) : updater;
    }, { loaded: true, inventory: {}, pickerOpen: false }, 'system', 'theme', true, true, false, true, true, false, true);
    cleanupEffect = out.effectCleanup;
    assert.equal(scrollerAttrs['data-we-settings-scroller'], '1', '#500：溢出时必须在滚动容器上标记 data-we-settings-scroller="1"');
    assert.equal(scrollCueState, true, '#500：内容超出可视高度时必须显示下滚提示');
    out.onScrollDownCue();
    assert.ok(scroller.scrollTop > 0, '#500：点击下滚提示按钮必须推动滚动容器向下滚动');
    scroller.scrollTop = 560;
    scrollerListeners.scroll();
    assert.equal(scrollCueState, false, '#500：滚动到底部后下滚提示必须自动隐藏');
    if (typeof cleanupEffect === 'function') cleanupEffect();
    assert.equal(scrollerAttrs['data-we-settings-scroller'], undefined, '#500：卸载清理时必须移除滚动标记');
  });
  console.log('#500 设置页可见滚动条与底部下滚提示: ok');
}

// ── 壁纸卡片角标横向并排容器与统一样式契约 ────────────────────────────────────
{
  const panelCss = readFileSync(new URL('../src/styles/panel.js', import.meta.url), 'utf8');
  const quickCss = readFileSync(new URL('../src/styles/quick.js', import.meta.url), 'utf8');
  const qpSrc = readFileSync(new URL('../src/ui/quick-panel.js', import.meta.url), 'utf8');
  assert.ok(panelCss.includes('.we-picker__card-tags')
    && panelCss.includes('.we-picker__card-tags > .we-picker__card-type')
    && panelCss.includes('.we-picker__card-tags > .we-picker__card-source')
    && panelCss.includes('position: static;'),
    '设置页壁纸卡片必须提供横向并排角标容器（.we-picker__card-tags）');
  assert.ok(quickCss.includes('.we-qp__card-tags')
    && quickCss.includes('.we-qp__card-tags > .we-qp__card-type')
    && quickCss.includes('.we-qp__card-tags > .we-qp__card-source')
    && qpSrc.includes('we-qp__card-tags'),
    '快捷面板壁纸卡片必须提供横向并排角标容器（.we-qp__card-tags）');
  assert.ok(panelCss.includes('rgba(18, 22, 30, 0.84)') && quickCss.includes('rgba(18, 22, 30, 0.84)'),
    '类型角标必须带显式边框与深色半透底衬，避免黑色封面下背景消失');
  console.log('壁纸卡片角标横向布局与样式契约: ok');
}

// ── #508：液态玻璃设置窗独立关闭底色与遮罩 ────────────────────────────────────
{
  const schemaSrc = readFileSync(new URL('../lib/settings-schema.js', import.meta.url), 'utf8');
  assert.match(schemaSrc, /glassSettingsWindowClear:\s*false,/, '#508：glassSettingsWindowClear 默认必须为 false');
  assert.match(schemaSrc, /glassSettingsWindowClear:\s*\{\s*kind:\s*'boolFalse'\s*\}/, '#508：kind 必须为 boolFalse');

  const pickerCompSrc = readFileSync(new URL('../src/client/picker-component.js', import.meta.url), 'utf8');
  assert.ok(pickerCompSrc.includes('onGlassSettingsWindowClear')
    && !pickerCompSrc.includes('data-we-settings-window-clear'),
    '#508：WallpaperPicker 传递 onGlassSettingsWindowClear；透明设置窗不再绑在 .we-picker 属性上（否则切页失效）');

  const appSrc = readFileSync(new URL('../src/panel-tabs/appearance.js', import.meta.url), 'utf8');
  assert.ok(/showMode\s*&&\s*!isSidebar\s*&&\s*!glassUnavailable\s*&&\s*themeMode\s*===\s*"glass"[\s\S]*weT\("透明设置窗底色"\)/.test(appSrc),
    '#508：「透明设置窗底色」必须只在玻璃模式设置页挂载');

  const qpSrc = readFileSync(new URL('../src/ui/quick-panel.js', import.meta.url), 'utf8');
  assert.ok(qpSrc.includes('"onGlassSettingsWindowClear"'), '#508：侧栏档 ctx 占位表必须包含 onGlassSettingsWindowClear');

  const glassCss = readFileSync(new URL('../packages/glass/src/glass-css.js', import.meta.url), 'utf8');
  const maskHeader = 'body[data-we-glass-page][data-we-glass-window]:not([data-we-glass-fallback])[data-we-settings-window-mask-clear]';
  const dlgHeader = 'body[data-we-glass-page][data-we-glass-window]:not([data-we-glass-fallback])[data-we-settings-window-mask-clear] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])';
  assert.ok(glassCss.includes(maskHeader) && glassCss.includes('--dsw-alias-bg-mask-1: transparent;'),
    '#508：遮罩清零规则必须由设置窗的 body 镜像标记门控并置 --dsw-alias-bg-mask-1: transparent');
  assert.ok(glassCss.includes(dlgHeader + ' {')
    && glassCss.includes('--dsw-alias-bg-layer-1: transparent;')
    && glassCss.includes('--dsw-alias-bg-layer-2: transparent;')
    && glassCss.includes('--dsw-alias-bg-layer-3: transparent;')
    && glassCss.includes('--we-optics-bg: none;')
    && glassCss.includes(dlgHeader + '::before {')
    && glassCss.includes('background-color: transparent;')
    && glassCss.includes('background-image: none;'),
    '#508：设置窗清除规则必须清零底色层、optics 遮纱与 ::before 渐变，同时保留雾化与折射');
  assert.ok(!glassCss.includes('.we-picker[data-we-settings-window-clear]'),
    '#508：设置窗透明规则不得依赖 .we-picker（切到其它设置页 .we-picker 会卸载）');

  // 判据要有牙：真正让功能成立的是新规则（0,7,1）顺序无关地压过基础浅/深两条
  //（0,3,1）/（0,4,1）。基础规则哪天加一个 :has()/:not()，功能会静默失效，
  // 上面的字符串判据仍会全绿 —— 所以这里直接算特异性，并配一条负对照。
  const baseLightHeader = 'body[data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])';
  const baseDarkHeader = 'body[data-ds-dark-theme][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])';
  assert.ok(glassCss.includes(baseLightHeader + ' {') && glassCss.includes(baseDarkHeader + ' {'),
    '#508：基础浅/深设置窗规则必须仍在（特异性对照的锚点）');

  const specCmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  const specificityOf = (selector) => {
    let s = String(selector).replace(/:where\([^()]*\)/g, '');
    let ids = 0, classes = 0, elements = 0;
    // :has / :not / :is 取参数里最高的一条（与 CSS 规范一致）。
    s = s.replace(/:(has|not|is)\(([^()]*)\)/gi, (m, kind, arg) => {
      const best = arg.split(',').map(specificityOf).sort(specCmp).pop() || [0, 0, 0];
      ids += best[0]; classes += best[1]; elements += best[2];
      return '';
    });
    ids += (s.match(/#[\w-]+/g) || []).length;
    classes += (s.match(/\[[^\]]*\]/g) || []).length;
    s = s.replace(/\[[^\]]*\]/g, '');
    classes += (s.match(/\.[\w-]+/g) || []).length;
    classes += (s.match(/:(?!:)[a-z-]+/gi) || []).length;
    elements += (s.match(/(?:^|[\s>+~])([a-z][\w-]*)/gi) || []).length;
    return [ids, classes, elements];
  };
  const newSpec = specificityOf(dlgHeader);
  const lightSpec = specificityOf(baseLightHeader);
  const darkSpec = specificityOf(baseDarkHeader);
  assert.ok(specCmp(newSpec, lightSpec) > 0 && specCmp(newSpec, darkSpec) > 0,
    '#508：新规则特异性必须严格大于基础浅/深两条（否则底色清不掉，且无任何报错）');

  const weakenedHeader = dlgHeader
    .replace('[data-we-settings-window-mask-clear]', '')
    .replace(':not([data-we-glass-fallback])', '');
  assert.ok(!(specCmp(specificityOf(weakenedHeader), darkSpec) > 0),
    '#508 负对照：把选择器削弱后（去掉开关的 body 标记与回退排除）特异性判据必须判红');

  assert.ok(/settingsWindowNative[\s\S]{0,160}glassSurfacePolicy/.test(appSrc)
    && /canClearWindow\s*&&\s*switchRow\(weT\("透明设置窗底色"\)/.test(appSrc),
    '#508：设置窗口策略为「保留原生」时不得画该开关（避免死开关）');
  console.log('#508 液态玻璃设置窗透明底色与遮罩契约: ok');
}

console.log('\nALL CLIENT CHECKS DONE');
}, 50);
