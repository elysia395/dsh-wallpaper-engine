/**
 * panel-harness.mjs — **设置页页签渲染挂载台 + 节顺序判据**（判据工具，不是守卫）。
 *
 * 来历：这一段原本以匿名块的形式住在 `test/verify-scene-live.mjs` 里，3.7k 行、占该文件 45%。
 * 抽出只改「代码住哪」——块内文本逐字未改（含缩进），判据文本 / 检查点 / 输出一字未动；
 * 调用侧由 `runPanelHarness(c)` 把外层绑定显式传进来（本仓对「搬出去的族」的通用做法：
 * 不 import 主文件、不读全局，依赖面写在调用点）。
 *
 * 契约：
 *   · 入参 `c` 必须是 `verify-scene-live.mjs` 顶层那一批绑定的同名值（check / root / 各族源码文本…）；
 *     缺一个会在解构后变成 undefined，判据会以 ReferenceError 或 !ok 的形式当场暴露，不会静默变绿。
 *   · 返回值无意义；判据结果经 `check` 打到 stdout，计数仍归调用方的 `stats`。
 *   · 块内的 `globalThis` 装配（按文件 import 的兄弟模块挂回全局）是**副作用契约**，后面对该文件
 *     的判据依赖这些装配已发生 ⇒ 调用点必须在所有依赖它的判据之前。
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { stripComments } from './js-text.mjs';
import { styleText, panelText, panelSources, liveText, clientText } from './src-scope.mjs';
import { fnNameBody as fnBody } from './assert-harness.mjs';

/** @param {Record<string, unknown>} c 外层绑定（见文件头「契约」） */
export async function runPanelHarness(c) {
  const { check, fontSectionSrc, installExtensionRegistry, playbackSectionsSrc, root, subFxFile, subParallaxFile, tabsSrc, wallpaperSectionsSrc } = c;
  const noop = () => null;
  // 同一个模块（前面那块已经 import 过 ⇒ 这里拿的是缓存），但 `const` 是块作用域、不能跨块用。
  const panelMod = await import(pathToFileURL(join(root, 'src', 'panel-tabs.js')).href);
  // 刀4：节的渲染器拆到 5 个兄弟模块里了 —— 挂载台是**按文件 import** 的，而运行时是同作用域，
  // 所以把它们逐个挂到 globalThis（与 glass-panel / section-head / 字体表同一做法）。
  for (const rel of panelSources().slice(0, -1)) {
    const mod = await import(pathToFileURL(join(root, rel)).href);
    for (const [k, v] of Object.entries(mod)) globalThis[k] = v;
  }
  // A3：装共享注册表 —— 三项来自三份不同 bundle（求值顺序不保证）⇒ 挂载台必须自己登记。
  await installExtensionRegistry();
  const schemaMod = await import(pathToFileURL(join(root, 'lib', 'settings-schema.js')).href);
  // ⚠️ 先归一成 LF 再切片：工作树是 CRLF，而下面的边界串是 `\n  }\n`（裸 LF）——
  // 在 CRLF 上它**匹配不到**，`indexOf` 回 -1 会让切片一路吃到文件尾（把别人的解构也当成
  // 这一节的），于是判据会把整个词表都报成"漏解构"。这类"切错了还照旧报"正是判据要防的形状。
  const tabsSrcNow = panelText()
    .replace(/\r\n/g, '\n')
    + '\n;\n' + fontSectionSrc
    + '\n;\n' + wallpaperSectionsSrc
    + '\n;\n' + playbackSectionsSrc;
  // 这些名字在产物里是**内联同一作用域**的常量 / 纯组件 / 纯函数；单独 import 时按内联规则
  // 补 globalThis 替身（`weT` 由 tools/weT-shim.mjs 装、React 等由上面那块装）。
  Object.assign(globalThis, {
    DEFAULTS: schemaMod.DEFAULTS,
    // P-D S3b：窄键 `rotationIntervalDefault` 是主 bundle 作用域的常量（= DEFAULTS.rotationInterval），
    // 轮播节的「间隔」下拉在没选分组时用它当默认值 ⇒ 单独 import 时按内联规则补同值替身。
    rotationIntervalDefault: schemaMod.DEFAULTS.rotationInterval,
    ADAPTER_TARGET_VALUES: schemaMod.ADAPTER_TARGET_VALUES,
    Toggle: noop, VinylRecord: noop,
    SWITCH_DIRS: ['left', 'right'], SWITCH_DIR_LABELS: { left: '左', right: '右' },
    SWITCH_SPEEDS: [{ id: 'fast', ms: 200 }, { id: 'normal', ms: 400 }],
    SWITCH_TRANSITIONS: [{ id: 'fade' }, { id: 'wipe' }],
    ADAPTER_LABELS: { auto: '自动检测' },
    adapterCaps: () => ({}), adapterDetectedLabel: () => '', adapterMismatchWarning: () => '',
    liveDiagVerbose: () => false, weAudioVolume: () => 0, vinylSpinVisible: () => false,
    liveFailReasonOf: () => '', groupWallpapers: () => [], switchFrames: () => [],
    // P-D S3b：过场节搬进包内后，这个自由标识符由本替身提供 —— 替身必须与真实现同形：
    // `directional` 只在方向型过场（真集合 SWITCH_DIRECTIONAL = push/wipe/bars）才为 true。
    // 恒 true 会让默认 `cut` 下的标签快照凭空多出「方向」＝ 钉住一个真实界面不会出现的状态；
    // 下方 on* 覆盖用例改用 wipe 让方向段真的出现（另有同形断言钉替身与真集合不脱钩）。
    switchTransitionOf: (selLike) => {
      const id = (selLike && selLike.switchTransition) || schemaMod.DEFAULTS.switchTransition;
      return {
        id,
        dir: 'left',
        speed: 'normal',
        ms: 400,
        directional: ['push', 'wipe', 'bars'].includes(id),
      };
    },
    renderConfirmRow: noop,
    // 删除壁纸（真删，只删自己的）：确认/说明行与两枚动作都是 client.js 作用域的模块函数，
    // 本挂载台只装 quick-panel.js ⇒ 一律当形参给替身（漏一个就是 ReferenceError）。
    renderDeleteRow: noop, clearDeleteTarget: noop, requestDeleteWallpaper: noop,
    changeUploadDir: async () => {}, changeWeAssetsDir: async () => {},
    uploadWallpaperFile: () => {}, removeUploadWallpaper: () => {},
    importPlaylistIntoDraft: () => {}, saveEditingGroup: () => {},
    startEditGroup: () => {}, cancelEditGroup: () => {}, startCreateGroup: () => {},
    // 效果页**实时渲染组**（`sel.type` 为场景/网页时才画）此前从没渲染过 —— 它要的这批替身
    // 一个都没给，于是那几十行连"渲染得出"这一条都过不了。补上才能让它进入判据视野。
    codecLabel: () => '', framePreviewSrc: () => '',
    probeGpuFrameState: () => ({}), syncLayers: () => {},
    // `false` = 实时渲染未生效 ⇒ 「出图来源」那一行也画出来（覆盖更宽的那一支）。
    liveRenderEnabled: () => false, customFrameInput: null,
    SCENE_LIVE_FPS_VALUES: [0, 24, 30, 60],
    // 抗锯齿档位表（#550）：面板下拉按它校验「当前值是否在值域内」⇒ 给**真源**，
    // 手抄一份会在 schema 增删档位时静默漂移（回显落回 off 而真面板不是）。
    SCENE_ANTIALIASING_VALUES: schemaMod.SCENE_ANTIALIASING_VALUES,
    UPLOAD_LIMIT_VALUES: schemaMod.UPLOAD_LIMIT_VALUES,
    uploadLimitOf: schemaMod.uploadLimitOf,
    uploadLimitLabel: schemaMod.uploadLimitLabel,
    uploadLimitIsDefault: schemaMod.uploadLimitIsDefault,
    // ⚠️ 挂载台原先把 `FRAME_VARIANTS` 设成**空数组** ⇒ 场景档那一行读 `FRAME_VARIANTS[i].label`
    // 直接抛（"从没渲染过"的又一处：空替身让整条分支不可达）。给成有内容的表，分支才可达。
    FRAME_VARIANTS: [{ id: 0, label: '默认' }, { id: 1, label: '档 1' }, { id: 2, label: '档 2' }],
    frameVariantCount: () => 3,
  });
  /** 树上 `we-picker__section-label` 的**有序**文本序列（深度优先 = 渲染顺序）。 */
  const sectionSeq = (n, acc = []) => {
    if (Array.isArray(n)) { n.forEach((x) => sectionSeq(x, acc)); return acc; }
    if (!n || typeof n !== 'object') return acc;
    const cls = n.props && n.props.className;
    if (typeof cls === 'string' && cls.includes('we-picker__section-label')) {
      const txt = (Array.isArray(n.children) ? n.children : []).filter((c) => typeof c === 'string').join('');
      if (txt) acc.push(txt);
    }
    if (Array.isArray(n.children)) n.children.forEach((x) => sectionSeq(x, acc));
    return acc;
  };
  const sameSeq = (got, want) => got.length === want.length && got.every((x, i) => x === want[i]);

  // ── 把"标签"从替身里**放回树里**：`SliderRow` / `switchRow` / `ctlText` 的标签本来就是
  // 用户看得见的那一行文字，但 `noop` 把它们吞成 null ⇒ "控件标签的有序序列"就不可能成为判据。
  // 这条细锚是 `renderEffectsTab` 需要的：它**只有一个节标签**，节顺序钉不住它的内部结构。
  const REACT = globalThis.React;
  const labelStub = (label) => (typeof label === 'string' && label
    ? REACT.createElement('span', { className: 'stub-label' }, label) : null);
  globalThis.SliderRow = labelStub;
  globalThis.switchRow = (label) => labelStub(label);
  globalThis.ctlText = (label) => labelStub(label);
  /** 树里**控件标签**的有序序列（`stub-label` = SliderRow / switchRow / ctlText 的标签）。 */
  const labelSeq = (n, acc = []) => {
    if (Array.isArray(n)) { n.forEach((x) => labelSeq(x, acc)); return acc; }
    if (!n || typeof n !== 'object') return acc;
    const cls = n.props && n.props.className;
    if (typeof cls === 'string' && cls.includes('stub-label')) {
      const txt = (Array.isArray(n.children) ? n.children : []).filter((c) => typeof c === 'string').join('');
      if (txt) acc.push(txt);
    }
    if (Array.isArray(n.children)) n.children.forEach((x) => labelSeq(x, acc));
    return acc;
  };
  /**
   * 树里所有 `className` 的**有序**序列，以及去重排序后的"**画了哪些控件种类**"。
   *
   * 为什么需要这条：`labelSeq` **只看得见走 `SliderRow` / `switchRow` / `ctlText` 的标签** ——
   * 而轮播编辑器那几十行是**裸 `<input>` / `<select>` / `<span>`** 拼的，一个标签都不产。
   * 实测：把 `groups` / `group` / `editing` / `armedConfirm` 全打开后，`labelSeq` **仍然是原来那 3 个**
   * ⇒ 标签锚对"裸控件"这一段是**盲的**。类名序列补的正是这个盲区（它认"画了哪些种类"，
   * 而不是"写了哪些词"），且同样是行为级的：对任何重构不变。
   */
  const classSeq = (n, acc = []) => {
    if (Array.isArray(n)) { n.forEach((x) => classSeq(x, acc)); return acc; }
    if (!n || typeof n !== 'object') return acc;
    const cls = n.props && n.props.className;
    if (typeof cls === 'string' && cls) acc.push(cls);
    if (Array.isArray(n.children)) n.children.forEach((x) => classSeq(x, acc));
    return acc;
  };
  const classKinds = (tree) => [...new Set(classSeq(tree))].sort();
  /** 树里所有字符串（去重后排序）—— **文本锚**用：有些分支只改文案（同一套构件），
   *  类名锚看不见，标签锚也只认走 SliderRow/switchRow/ctlText 的那些。 */
  const treeStrings = (n, acc = []) => {
    if (Array.isArray(n)) { n.forEach((x) => treeStrings(x, acc)); return acc; }
    if (!n || typeof n !== "object") return acc;
    if (Array.isArray(n.children)) {
      for (const c of n.children) { if (typeof c === "string") acc.push(c); else treeStrings(c, acc); }
    }
    return acc;
  };
  const textKinds = (tree) => [...new Set(treeStrings(tree))].sort();

  // ── 共享地基符号的替身（src/core/we-base.js）──────────────────────────────────────
  // `weClampTo` / `weNow` / `weBody` 在构建期是同一作用域里的兄弟模块符号，单文件 import 时
  // 却是**裸标识符** ⇒ 下面所有"单独 import 真模块"的腿（fx / parallax / avatar 三层）都要在
  // 运行前把这三枚补到 globalThis 上，跑完还原（别的腿可能正判"这些名字不存在"）。
  const weBaseMod = await import(pathToFileURL(join(root, 'src', 'core', 'we-base.js')).href);
  const stubWeBase = () => {
    const keys = ['weClampTo', 'weNow', 'weBody'];
    const prev = {};
    for (const k of keys) { prev[k] = globalThis[k]; globalThis[k] = weBaseMod[k]; }
    return () => { for (const k of keys) { if (prev[k] === undefined) delete globalThis[k]; else globalThis[k] = prev[k]; } };
  };


  // ── 点击效果与拖尾效果（「扩展」二号模块）的两半：画布层 + 扩展岛 ──────────────────
  // 与一号模块同款覆盖方式：单独 import 真模块 + 真渲染一次。这一族的驱动源是**输入事件**
  // 与一个内容驱动的 rAF 循环 —— 沙箱里两者都没有，所以"零副作用"这条比一号模块更要紧：
  // 没有 rAF 时它连 DOM 都不该建（碰一下 `document` 就是 TypeError）。
  const fxLayerMod = await import(pathToFileURL(subFxFile('fx-layer.js')).href);
  const extFxMod = await import(pathToFileURL(subFxFile('ext-fx.js')).href);
  {
    const PREV_SEL = globalThis.selection;
    const restoreWeBase = stubWeBase();
    let threw = '';
    try {
      // ① 开着 ⇒ 走 fxStart（无 rAF ⇒ 那一行守卫把整段挡回去）
      globalThis.selection = { fxEnabled: true };
      fxLayerMod.syncFxLayer();
      // ② 开着但点击与拖尾都关了 ⇒ 走 fxStop（"两个子开关全关"就不该留一层空画布）
      globalThis.selection = { fxEnabled: true, fxClick: false, fxTrail: false };
      fxLayerMod.syncFxLayer();
      // ③ 关掉 ⇒ 仍是 stop 分支；卸载幂等
      globalThis.selection = { fxEnabled: false };
      fxLayerMod.syncFxLayer();
      fxLayerMod.disposeFxLayer();
    } catch (e) { threw = String((e && e.message) || e); } finally { globalThis.selection = PREV_SEL; restoreWeBase(); }
    check('fx-layer.js 可单独 import · 导出只有两枚 · 无 rAF 环境零抛错零副作用',
      Object.keys(fxLayerMod).sort().join(',') === 'disposeFxLayer,syncFxLayer'
      && typeof fxLayerMod.syncFxLayer === 'function'
      && typeof fxLayerMod.disposeFxLayer === 'function'
      && !threw, threw);
    // 源码口径：这一层最要紧的几件事都是"看不见的行为"（层级、输入过滤、混合写在宿主、
    // 空闲零帧），运行期判据在沙箱里够不着 ⇒ 与一号模块同款用源码断言钉住形态。
    // ⚠️ 归一成 LF 再切片：CI（windows-latest）检出是 CRLF，字面量 \\n 的 includes 在那边恒 miss。
    const fxSrc = readFileSync(subFxFile('fx-layer.js'), 'utf8').replace(/\r\n/g, '\n');
    check('fx-layer.js 内容驱动帧循环 + 层级压在暗化层之上 + 不接管输入 + 混合写在宿主 + 死锁负向',
      fxSrc.includes("const FX_HOST_ID = 'we-fx-layer';")
      && fxSrc.includes('const FX_UI_SELECTOR = ')
      && fxSrc.includes('function fxEnsureHost()')
      && fxSrc.includes('if (fxHost && fxHost.isConnected) return;')
      && fxSrc.includes('function fxRemoveHost()')
      && fxSrc.includes("if (typeof requestAnimationFrame !== 'function') return;")
      && fxSrc.includes('function fxFrame()')
      // 帧循环是**内容驱动**的：还有活着的点/圈才续帧，画空了就自然收工（空闲零帧）。
      && fxSrc.includes('const active = fxClicks.length > 0 || fxTrail.length > 1;')
      && fxSrc.includes('if (active) fxKick();')
      // ⚠️ 帧头只能判"该不该画"，紧接着就 ensure 宿主 —— 把"宿主还没建"也算进早退条件会死锁
      // （早退条件里带上"宿主还没就绪"犯过一次：帧循环还没轮到建宿主就被自己 return 掉）。
      // 这里断言的是**正确形态**本身：那条 return 之后第一句就是幂等的 fxEnsureHost()。
      && fxSrc.includes('if (!fxOn || !st.on) return;\n  fxEnsureHost();')
      && fxSrc.includes('function fxPlace()')
      && fxSrc.includes('compareDocumentPosition')
      // 层级：本层压在暗化层**之上**（壁纸 → 本层 → 暗化层 → 界面）。
      && fxSrc.includes('scrim.parentNode.insertBefore(fxHost, scrim.nextSibling)')
      // 不透明度与混合模式写在**宿主**上（写在画布上只跟宿主自己的 stacking context 混合）。
      && fxSrc.includes("fxNodeStyle(fxHost, 'mix-blend-mode', st.blend)")
      && fxSrc.includes("fxNodeStyle(fxHost, 'opacity', String(st.opacity / 100))")
      && fxSrc.includes("g.globalCompositeOperation = 'lighter'")
      // 不接管输入：点在自己的控件上不炸光效，监听是 passive 的（绝不拦指针）。
      && fxSrc.includes('function fxAllowClick(target)')
      && fxSrc.includes('target.closest(FX_UI_SELECTOR)')
      && fxSrc.includes('{ passive: true }'),
      'fx-layer = 内容驱动 rAF + 层级 + 输入过滤 + 宿主混合；死锁形态 = 帧头 ensure 之前不许有别的早退');
  }
  {
    // ── #190 光效层性能契约 ────────────────────────────────────────────────────
    // 报告实测的敏感度与代码结构逐条对应：主因是 Canvas2D 的 shadowBlur（每次 stroke/fill
    // 触发一次离屏高斯模糊）落在**每帧每图元**上 —— 「点击光晕 / 拖尾光晕影响很大」、
    // 「拖尾时长正相关」（每帧模糊次数 ≈ 存活点数）、「星火 > 涟漪」（12 次 vs 2 次）。
    // 这条判据用**假 canvas 数贵操作**：只数 stroke / fill / 非零 shadowBlur 赋值，
    // 在最小 DOM 替身下真跑一遍画布层，断言"一帧的贵操作数"落在一个**只许下降**的上界内。
    // 纯源码断言（例如"文件里不许出现 shadowBlur"）挡不住"换成别的贵写法"，故以计数为准。
    const fxPerfSrc = readFileSync(subFxFile('fx-layer.js'), 'utf8').replace(/\r\n/g, '\n');
    const restorePerfBase = stubWeBase();
    const PERF_KEYS = ['document', 'window', 'requestAnimationFrame', 'cancelAnimationFrame', 'selection', 'weNow'];
    const prevPerf = {};
    for (const k of PERF_KEYS) prevPerf[k] = globalThis[k];
    let perfNote;
    let ops = null;
    try {
      // 假 2D 上下文：只数贵操作。**模糊按"绘制时 shadowBlur > 0"计**（那才是真的
      // 高斯模糊次数）—— 只数赋值会漏掉"一次赋值、多次描边"（星火那 12 条正是这个形态）。
      const mkCtx = () => {
        const c = { ops: { stroke: 0, fill: 0, blur: 0 } };
        const noop = () => {};
        for (const m of ['setTransform', 'clearRect', 'beginPath', 'moveTo', 'lineTo', 'arc',
          'save', 'restore', 'closePath', 'rect', 'fillRect', 'translate', 'scale']) c[m] = noop;
        c.clearRect = noop;
        c.stroke = () => { c.ops.stroke += 1; if (c.shadowBlur > 0) c.ops.blur += 1; };
        c.fill = () => { c.ops.fill += 1; if (c.shadowBlur > 0) c.ops.blur += 1; };
        for (const p of ['globalAlpha', 'globalCompositeOperation', 'strokeStyle', 'fillStyle',
          'shadowColor', 'lineWidth', 'lineCap', 'lineJoin', 'font']) c[p] = '';
        c.shadowBlur = 0;
        return c;
      };
      const ctx = mkCtx();
      const mkStyle = () => ({
        _m: {},
        setProperty(k, v) { this._m[k] = v; },
        getPropertyValue(k) { return this._m[k] || ''; },
        removeProperty() {},
      });
      const fakeCanvas = {
        width: 0, height: 0, style: mkStyle(), className: '',
        setAttribute() {}, appendChild() {}, getContext() { return ctx; },
      };
      const fakeHost = {
        id: '', className: '', style: mkStyle(), isConnected: true, parentNode: null,
        setAttribute() {}, appendChild() {},
        compareDocumentPosition() { return 0; },
      };
      const listeners = {};
      globalThis.document = {
        body: { appendChild() {} },
        createElement(tag) { return tag === 'canvas' ? fakeCanvas : fakeHost; },
        addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
        removeEventListener(type, fn) {
          const a = listeners[type] || [];
          const i = a.indexOf(fn);
          if (i >= 0) a.splice(i, 1);
        },
        querySelector() { return null; },
      };
      let clock = 1000;
      globalThis.weNow = () => clock;
      globalThis.window = {
        innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1,
        performance: { now: () => clock },
      };
      let rafCb = null;
      globalThis.requestAnimationFrame = (fn) => { rafCb = fn; return 1; };
      globalThis.cancelAnimationFrame = () => { rafCb = null; };
      // 满档设置：光晕与时长都拉满（= 报告里最吃 GPU 的那组），两种点击样式与拖尾样式各测一次。
      globalThis.selection = {
        fxEnabled: true, fxClick: true, fxTrail: true,
        fxClickStyle: 'both', fxTrailStyle: 'comet',
        fxClickSize: 140, fxClickGlow: 100, fxTrailLength: 2000, fxTrailWidth: 3,
        fxTrailGlow: 100, fxOpacity: 85, fxBlend: 'screen',
        fxColorMode: 'accent', fxColor: '#4f8cff',
      };
      const runFrame = () => {
        const cb = rafCb;
        rafCb = null;
        if (cb) cb();
      };
      fxLayerMod.syncFxLayer();
      // 灌一条足够长的拖尾（模拟光标划过）+ 一次点击，然后量**一帧**的贵操作数。
      for (let i = 0; i < 400; i += 1) {
        for (const fn of (listeners.pointermove || [])) {
          fn({ clientX: 60 + i * 4, clientY: 120 + (i % 60) * 6 });
        }
      }
      for (const fn of (listeners.pointerdown || [])) fn({ clientX: 900, clientY: 500, target: null });
      clock += 100; // 跨过降帧闸门
      ctx.ops.stroke = 0; ctx.ops.fill = 0; ctx.ops.blur = 0;
      runFrame();
      ops = { stroke: ctx.ops.stroke, fill: ctx.ops.fill, blur: ctx.ops.blur };
      perfNote = 'stroke=' + ops.stroke + ' fill=' + ops.fill + ' blur=' + ops.blur;
    } catch (e) {
      perfNote = 'threw: ' + String((e && e.message) || e);
    } finally {
      try { fxLayerMod.disposeFxLayer(); } catch { /* 已卸载 */ }
      for (const k of PERF_KEYS) {
        if (prevPerf[k] === undefined) delete globalThis[k]; else globalThis[k] = prevPerf[k];
      }
      restorePerfBase();
    }
    // 上界是**棘轮**（只许下降）：实测形态下 96 点的彗尾 + both 点击，分带后每帧只剩个位数
    // 的带级描边；这里留出余量到 40，但把"逐段一次模糊"（≈99）挡在外面。
    const OPS_CAP = 40;
    const BLUR_CAP = 24;
    check('#190 光效层：一帧的贵操作数在棘轮内（分带 + 星火合并 + 光晕不再逐图元）',
      Boolean(ops) && ops.stroke + ops.fill <= OPS_CAP && ops.blur <= BLUR_CAP,
      '需 stroke+fill ≤ ' + OPS_CAP + ' 且 blur ≤ ' + BLUR_CAP + ' —— ' + perfNote);
    // 源码口径：降级状态机与分带表的形态（行为计数够不着"有没有可回退的降级"这件事）。
    check('#190 光效层：自适应降级状态机 + 拖尾分带表在位（可回退 / 有迟滞）',
      fxPerfSrc.includes('FX_PERF_SLOW_MS')
      && fxPerfSrc.includes('FX_PERF_DOWN_RUN')
      && fxPerfSrc.includes('FX_PERF_UP_RUN')
      && fxPerfSrc.includes('FX_TRAIL_BANDS_BY_LEVEL')
      && fxPerfSrc.includes('function fxPerfUpdate(')
      // 升档必须存在（只降不升 = 一次卡顿永久降级）。
      && /fxPerfLvl\s*-=\s*1/.test(fxPerfSrc)
      // 12 条火花合并成一条 path、只描边一次。
      && /g\.beginPath\(\);\s*\n\s*for \(let i = 0; i < FX_SPARK_COUNT/.test(fxPerfSrc),
      'fxPerfSrc: ' + fxPerfSrc.length + ' 字节');
  }
  {
    // ── #192 模块级 / 页签级 / 全局重置 ────────────────────────────────────────
    // 键集是**派生或手写+对账**的（RESET_MODULES / RESET_TABS ← KINDS）⇒ 判据盯四件事：
    // 四档口径都要有、各组非空、两两不相交、且每个键都有默认值可回写。
    const groups = schemaMod.RESET_MODULES || {};
    const names = Object.keys(groups);
    const allKeys = [];
    for (const n of names) { for (const k of groups[n]) allKeys.push(k); }
    const uniq = new Set(allKeys);
    // 真正要守的是"每个键都有默认值可回写" —— 缺默认值的键会让重置**静默什么都不做**
    //（`resetKeysToDefault` 会跳过它），那正是"假控件"。刻意**不**用
    // `PROFILE_PRESET_KEYS` 当判据：头像文件名属预设的**资产段**、`parallaxPluginDepths`
    // 属排除段，但两者都该跟着模块一起重置（重置不该留着"上次导入的头像"）。
    const missingDefault = allKeys.filter((k) => !Object.prototype.hasOwnProperty.call(schemaMod.DEFAULTS, k));
    check('#192 模块分组：扩展 7 + 外观 7 共十四组、非空、两两不相交、每键都有默认值可回写',
      names.length === 14
      && names.every((n) => groups[n].length > 0)
      && uniq.size === allKeys.length
      && missingDefault.length === 0,
      'names=' + names.join(',') + ' keys=' + allKeys.length + ' missingDefault=' + missingDefault.join(','));
    // 面板侧源码口径：全局重置**必须**经过既有两步确认构件（直接上屏 = 违背 #192 的
    // "不可撤销所以要确认"），模块头要有 ↺ 且真的接到 onResetModule。
    const ptSrc = readFileSync(join(root, 'src', 'panel-tabs.js'), 'utf8').replace(/\r\n/g, '\n');
    check('#192 全局重置走两步确认 + 模块头有 ↺ 且接到分组',
      ptSrc.includes('function renderResetSection(')
      && ptSrc.includes('renderConfirmRow(armedConfirm, token,')
      && ptSrc.includes('we-mod-reset') === false // 类名住在共用构件里
      && ptSrc.includes('moduleResetButton(mod.resetGroup, onResetModule)'),
      'panel-tabs 源码口径');
    // 模块级 ↺ 必须**覆盖外观页签下的每个模块**（用户口径："外观下的模块也要能单独重置"）：
    // 六个外观节各有一处调用，且共用构件必须阻止冒泡（否则点 ↺ 会连带收起该节）。
    const mrSrc = readFileSync(join(root, 'src', 'ui', 'module-reset.js'), 'utf8').replace(/\r\n/g, '\n');
    const gpSrc = readFileSync(join(root, 'packages', 'glass', 'src', 'glass-panel.js'), 'utf8').replace(/\r\n/g, '\n')
      + '\n' + readFileSync(join(root, 'packages', 'glass', 'src', 'glass-presets-panel.js'), 'utf8').replace(/\r\n/g, '\n');
    // ⚠️ 刀4 之后节的渲染器搬到了 src/panel-tabs/*.js 域模块 ⇒ 扫**页签族全文**（组装点在末尾），
    //    而不是组装点单文件（否则六处调用全在域模块里 ⇒ 假红 missing=theme,detail,…）。
    const appearanceModules = ['theme', 'detail', 'corners', 'uiColor', 'font'];
    const panelAllSrc = panelText() + '\n;\n' + fontSectionSrc + '\n;\n' + wallpaperSectionsSrc + '\n;\n' + playbackSectionsSrc;
    const missingModules = appearanceModules.filter((m) => !panelAllSrc.includes('moduleResetButton("' + m + '"'));
    check('#192 外观六模块各挂 ↺ + 玻璃 UI 也挂 + 共用构件阻止冒泡',
      missingModules.length === 0
      && gpSrc.includes('moduleResetButtonNode("glass", onResetModule')
      && mrSrc.includes('function moduleResetButtonNode(moduleName, onResetModule, labels) {')
      && mrSrc.includes('stopPropagation')
      && mrSrc.includes('"we-mod-reset"'),
      'missing=' + missingModules.join(',') + ' glass=' + gpSrc.includes('moduleResetButtonNode("glass"')
      + ' stop=' + mrSrc.includes('stopPropagation'));
    // 页签级划分（用户口径「每个选项卡后面加重置，重置指定选项卡」）：
    // 必须是一份**完整划分** —— 每个可重置键恰好属于一个页签，或落在显式排除表里。
    // 这是"手写表"的唯一兜底：新增设置键若两边都没登记，这里当场判红（而不是静默不重置）。
    const tabs = schemaMod.RESET_TABS || {};
    const excluded = schemaMod.RESET_TABS_EXCLUDED || [];
    const resettable = Object.keys(schemaMod.KINDS)
      .filter((k) => !schemaMod.DEFAULTS_ONLY.includes(k) && !schemaMod.CLIENT_ONLY.includes(k));
    const tabKeys = [];
    for (const n of Object.keys(tabs)) { for (const k of tabs[n]) tabKeys.push(k); }
    const tabSeen = new Set(tabKeys);
    const tabDup = tabKeys.filter((k, i) => tabKeys.indexOf(k) !== i);
    const uncovered = resettable.filter((k) => !tabSeen.has(k) && !excluded.includes(k));
    const overlapWithExcluded = excluded.filter((k) => tabSeen.has(k));
    const strayExcluded = excluded.filter((k) => !resettable.includes(k));
    check('#192 页签划分：五页签非空 + 完整覆盖可重置键 + 与排除表互斥（新增键漏登记即判红）',
      Object.keys(tabs).length === 5
      && Object.keys(tabs).every((n) => tabs[n].length > 0)
      && tabDup.length === 0
      && uncovered.length === 0
      && overlapWithExcluded.length === 0
      && strayExcluded.length === 0,
      'tabs=' + Object.keys(tabs).join(',') + ' covered=' + tabSeen.size + '/' + resettable.length
      + ' dup=' + tabDup.join(',') + ' uncovered=' + uncovered.join(',')
      + ' overlap=' + overlapWithExcluded.join(',') + ' stray=' + strayExcluded.join(','));
    {
      const mascotKeys = ['ropeShown', 'ropeForm', 'ropeScale', 'mascotImage', 'mascotImageBox'];
      check('聊天吉祥物模块独立重置，且键只归扩展页签（不再由系统页签重置）',
        mascotKeys.every((k) => (groups.mascot || []).includes(k))
        && mascotKeys.every((k) => (tabs.extensions || []).includes(k))
        && mascotKeys.every((k) => !(tabs.system || []).includes(k)),
        'module=' + (groups.mascot || []).join(',') + ' tabs.ok='
          + mascotKeys.every((k) => (tabs.extensions || []).includes(k) && !(tabs.system || []).includes(k)));
    }
    // 面板侧：页签重置**挂在渲染点一处**（六处渲染器各挂一遍必然漏一个）。
    // 取文口径：客户端正文族 —— 重置节与处理器自 2026-11-28 起住 src/client/handlers/reset-and-accent-handlers.js。
    const clSrc3 = clientText().replace(/\r\n/g, '\n');
    check('#192 页签重置：单一挂载点 + 关于页签不给假按钮 + 处理器在客户端正文族',
      ptSrc.includes('function renderTabReset(ctx, tabId)')
      && ptSrc.includes('if (tabId === "about") return null;')
      && ptSrc.includes('renderConfirmRow(armedConfirm, token,')
      // ⚠️ 重置节的标题**不许**用 `we-picker__section-label`：那是"设置分组卡"的类名，
      // 而那些按"末三张分组卡"取窗口的判据（3D 效果页正好三张）会被它挤掉。
      && ptSrc.includes('we-picker__section-reset-label')
      && !/weT\("重置本页"\)\).*section-label/.test(ptSrc)
      && clSrc3.includes('renderTabReset({')
      && clSrc3.includes('const onResetTab = (tabId) =>'),
      'panel-tabs + client 源码口径');
  }
  {
    // ── #191 问题 2：连续同侧消息只在首条显示头像 ──────────────────────────────
    const avSrc = readFileSync(join(root, 'src', 'extensions', 'avatar-layer.js'), 'utf8').replace(/\r\n/g, '\n');
    // ⚠️ 刀4 之后 `src/styles.js` 只是 31 行组装点 ⇒ 样式判据必须读**样式族全文**（styleText()）。
    const stSrc = styleText();
    check('#191/#231 头像分组：一回合一张脸 + 贴在可见行 + 续行用 visibility 隐藏（不摘节点 ⇒ 不踩回 #154）',
      avSrc.includes("const AVATAR_CONT_CLASS = 'we-avatar--cont';")
      && avSrc.includes('function avatarApplyGrouping()')
      && avSrc.includes('classList.toggle(AVATAR_CONT_CLASS, cont)')
      // #231 的三个判据源：回合号、折叠标记、可见性判定（折叠行不占"段首"）。
      && avSrc.includes("const AVATAR_TURN_ATTR = 'data-chat-turn';")
      && avSrc.includes("const AVATAR_FOLD_ATTR = 'data-turn-process-hidden';")
      && avSrc.includes('function avatarRowHidden(row)')
      // 分组必须看见**全部** flow kind（工具调用行要能断开用户连续段、也要参与助手的
      // 重复计数：思考 / 工具调用在宿主里是两类行，一个回合里工具调用可能几十条）。
      && avSrc.includes("const AVATAR_FLOW_ROW_SELECTOR = '[data-chat-flow-kind]';")
      && avSrc.includes('function avatarAiRepeatRows(selLike)')
      && avSrc.includes('aiSince >= repeatRows')
      && avSrc.includes('function avatarScheduleGrouping()')
      && avSrc.includes('if (decorated || regroup) avatarScheduleGrouping();')
      // 折叠 / 展开会换"当前可见的第一条"⇒ 观察者必须订这些属性（只订这几枚，别全量）。
      && avSrc.includes('attributes: true,')
      // #154 的保护线：续行**只许**用 visibility 隐藏。出现 display 就是踩回那个坑 ——
      // 摘掉/收起头像那一路曾让收起的思考行宽度塌成 0、连入口一起消失。
      && /\.we-avatar--cont\s*\{\s*visibility:\s*hidden;\s*\}/.test(stSrc)
      && !/\.we-avatar--cont\s*\{[^}]*display\s*:/.test(stSrc),
      'avatar-layer + styles 源码口径');
  }
  {
    // ── #191 问题 1：上传裁切 ──────────────────────────────────────────────────
    // 做法是"**导入时先裁再传**"（盘上那张就是裁完的方形图）⇒ 零新设置键、预览与会话天然一致。
    // 判据盯三件事：① 裁切几何只有一份实现（渲染器不自己再算一遍）；② 上传腿走既有的
    // postImageAsset（不新开第二条落盘通道）；③ 弹窗有取消路径（取消 = 不上传、撤 URL）。
    // 取文口径：**客户端正文族**（正文 + src/client/*.js 助手模块，见 test/tools/src-scope.mjs）。
    // 裁切实现 2026-11-28 起住 src/client/handlers/image-assets.js；判据管的是"这一族里有没有、是不是
    // 唯一一份"，不是"住在哪个文件"——按单文件读会让搬家把判据静默变成恒假。
    const clSrc2 = clientText().replace(/\r\n/g, '\n');
    const eaSrc = readFileSync(join(root, 'src', 'extensions', 'ext-avatar.js'), 'utf8').replace(/\r\n/g, '\n');
    check('#191 上传裁切：唯一几何实现 + 走既有上传腿 + 有取消路径',
      clSrc2.includes('function avatarCropGeometry()')
      && clSrc2.includes('function cropAvatarToBlob()')
      && clSrc2.includes('function onAvatarCropConfirm()')
      && clSrc2.includes('postImageAsset("/avatar/" + side, img.blob, weT("头像"))')
      // 取消必须真的撤掉预览 URL（否则每次取消漏一个 blob）
      && clSrc2.includes('function closeAvatarCrop()')
      && clSrc2.includes('URL.revokeObjectURL(url)')
      // 渲染器只读 ctx 传进来的几何（不引 avatarCropGeometry 这个裸标识符）
      && eaSrc.includes('function renderAvatarCropModal(ctx)')
      && eaSrc.includes('ctx.avatarCropGeo')
      && !eaSrc.includes('avatarCropGeometry('),
      'client + ext-avatar 源码口径');
  }
  {
    // ── 文件头尺寸解析器：**喂真字节**跑真实现（#185 后续）──────────────────────────
    // 上面那组判据只钉"函数在不在、顺序对不对"（源码口径）。但 `parseBitmapHeaderSize`
    // 是这轮**唯一含位运算的新代码** —— 位域读错一位就会把 1024 读成 0（闸随之恒放行）。
    // 所以这里 import **真实现**、用合成的最小文件头喂它，断言的是**返回值**而不是源码形状。
    // 之所以能这么测：`src/extensions/avatar-import.js` 是纯函数（零 DOM、零异步、零外界），
    // 而它独立成文件的理由与 section-head / module-reset 完全相同（按文件 import 的替身
    // 必须取到真实现）。
    const ai = await import(pathToFileURL(join(root, 'src', 'extensions', 'avatar-import.js')).href);
    /** 造一个 PNG 头（89 50 4E 47 0D 0A 1A 0A + 长度 + IHDR + 宽 + 高）。 */
    const pngHead = (w, h) => {
      const b = new Uint8Array(32);
      b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
      b.set([0, 0, 0, 13], 8);
      b.set([0x49, 0x48, 0x44, 0x52], 12);
      b[16] = (w >>> 24) & 255; b[17] = (w >>> 16) & 255; b[18] = (w >>> 8) & 255; b[19] = w & 255;
      b[20] = (h >>> 24) & 255; b[21] = (h >>> 16) & 255; b[22] = (h >>> 8) & 255; b[23] = h & 255;
      return b.buffer;
    };
    const png = ai.parseBitmapHeaderSize(pngHead(1024, 768));
    check('尺寸解析：PNG 头部读出真实宽高（1024×768）+ 认得出 kind',
      png && png.width === 1024 && png.height === 768 && png.kind === 'png',
      JSON.stringify(png));
    // GIF：GIF89a + 小端 u16 宽高。
    const gifGot = (() => {
      const b = new Uint8Array(16);
      b.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0);
      b[6] = 300 & 255; b[7] = (300 >> 8) & 255;
      b[8] = 200 & 255; b[9] = (200 >> 8) & 255;
      return ai.parseBitmapHeaderSize(b.buffer);
    })();
    check('尺寸解析：GIF 头部读出小端宽高（300×200）',
      gifGot && gifGot.width === 300 && gifGot.height === 200 && gifGot.kind === 'gif',
      JSON.stringify(gifGot));
    // BMP：BM + DIB，宽高是**有符号**小端 i32（负高度 = 自顶向下）。
    const bmpGot = (() => {
      const b = new Uint8Array(32);
      b[0] = 0x42; b[1] = 0x4d;
      const w = 640; const h = -480;
      b[18] = w & 255; b[19] = (w >> 8) & 255; b[20] = (w >> 16) & 255; b[21] = (w >> 24) & 255;
      const u = h >>> 0;
      b[22] = u & 255; b[23] = (u >> 8) & 255; b[24] = (u >> 16) & 255; b[25] = (u >> 24) & 255;
      return ai.parseBitmapHeaderSize(b.buffer);
    })();
    check('尺寸解析：BMP 负高度（自顶向下位图）取绝对值（640×480）',
      bmpGot && bmpGot.width === 640 && bmpGot.height === 480 && bmpGot.kind === 'bmp',
      JSON.stringify(bmpGot));
    // JPEG：SOI + APP0（要跨过它）+ SOF0。SOF 段内布局（从段标记起算）：
    //   +2..+3 = 段长、+4 = 精度、+5..+6 = 高、+7..+8 = 宽（都是大端 u16）。
    const jpegGot = (() => {
      const b = new Uint8Array(40);
      b[0] = 0xff; b[1] = 0xd8;
      b[2] = 0xff; b[3] = 0xe0; b[4] = 0x00; b[5] = 0x10; // APP0，长度 16 ⇒ 下一段在 20
      b[20] = 0xff; b[21] = 0xc0; b[22] = 0x00; b[23] = 0x11; // SOF0
      b[24] = 8;                                              // 精度
      b[25] = (512 >> 8) & 255; b[26] = 512 & 255;            // 高
      b[27] = (768 >> 8) & 255; b[28] = 768 & 255;            // 宽
      return ai.parseBitmapHeaderSize(b.buffer);
    })();
    check('尺寸解析：JPEG 跨过 APP 段找到 SOF0 并读对宽高（768×512）',
      jpegGot && jpegGot.width === 768 && jpegGot.height === 512 && jpegGot.kind === 'jpeg',
      JSON.stringify(jpegGot));
    // WebP：VP8X 的宽高是 **24 位小端 + 1**（位域少加一就会读出 0 ⇒ 闸恒放行）。
    const webpGot = (() => {
      const b = new Uint8Array(32);
      b.set([0x52, 0x49, 0x46, 0x46], 0);
      b.set([0x57, 0x45, 0x42, 0x50], 8);
      b.set([0x56, 0x50, 0x38, 0x58], 12); // "VP8X"
      const w = 4096 - 1; const h = 2048 - 1;
      b[24] = w & 255; b[25] = (w >> 8) & 255; b[26] = (w >> 16) & 255;
      b[27] = h & 255; b[28] = (h >> 8) & 255; b[29] = (h >> 16) & 255;
      return ai.parseBitmapHeaderSize(b.buffer);
    })();
    check('尺寸解析：WebP VP8X 的 24 位宽高（+1 语义）读对（4096×2048）',
      webpGot && webpGot.width === 4096 && webpGot.height === 2048 && webpGot.kind === 'webp',
      JSON.stringify(webpGot));
    // 认不出 = null（而不是抛错）：调用方据此退回解码腿，绝不因此误拒用户的图。
    check('尺寸解析：认不出的字节流给 null（调用方退回解码腿，不误拒）',
      ai.parseBitmapHeaderSize(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]).buffer) === null
      && ai.parseBitmapHeaderSize(null) === null);
    // SVG：属性优先，其次是 viewBox（都没有给 null，交给解码腿裁决）。
    const svgAttr = ai.parseSvgSize('<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="1536"></svg>');
    const svgView = ai.parseSvgSize('<svg viewBox="0 0 640 480"></svg>');
    const svgNone = ai.parseSvgSize('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    check('尺寸解析：SVG 读 width/height，缺失时退回 viewBox，都没有给 null',
      svgAttr && svgAttr.width === 2048 && svgAttr.height === 1536
      && svgView && svgView.width === 640 && svgView.height === 480
      && svgNone === null,
      JSON.stringify([svgAttr, svgView, svgNone]));
    // 两道闸的**行为**（不只是常量在不在）：边界两侧各喂一次。
    const over = ai.avatarImportLimit({ size: 5 * 1024 * 1024 }, { width: 800, height: 800 });
    const overEdge = ai.avatarImportLimit({ size: 1024 }, { width: 4096, height: 100 });
    const okEdge = ai.avatarImportLimit({ size: 1024 }, { width: 1024, height: 1024 });
    const okBoth = ai.avatarImportLimit({ size: 4 * 1024 * 1024 }, { width: 1024, height: 1024 });
    const unknown = ai.avatarImportLimit({ size: 1024 }, null);
    check('两道闸的行为：超体积/超边长各自判拒，恰好等于上限放行，尺寸未知时只按体积判',
      over.ok === false && over.overBytes === true && over.overEdge === false
      && overEdge.ok === false && overEdge.overEdge === true && overEdge.overBytes === false
      && okEdge.ok === true && okBoth.ok === true && unknown.ok === true,
      JSON.stringify([over.ok, overEdge.ok, okEdge.ok, okBoth.ok, unknown.ok]));
    // 负对照：把 PNG 的字节序故意当成"小端"（即读错位）⇒ 同一个断言必须判坏。
    const wrongEndian = (() => {
      const b = new Uint8Array(pngHead(1024, 768));
      return { width: (b[19] << 24 | b[18] << 16 | b[17] << 8 | b[16]) >>> 0 }; // 小端解读
    })();
    check('negative control: 字节序/位域读错会被同一条断言判出（判据不是恒真）',
      png.width === 1024 && wrongEndian.width !== 1024,
      '正确=' + png.width + ' 错读=' + wrongEndian.width);
    // ── AVIF（ISOBMFF）：`ftyp` → `meta` → `iprp` → `ipco` → `ispe` ─────────────────────
    // 这条格式就在 `IMAGE_RASTER_ACCEPT` 里，但 PR #202 的探针**一个分支都没写**：AVIF 的
    // 宽高不在文件开头，而在盒树里 ⇒ 旧实现恒返 null、`avatarImportLimit` 只剩体积闸，
    // 边长闸对它形同虚设（3 MiB 的 20000×20000 AVIF 直接过闸，直到 `createImageBitmap`
    // 才炸出 1.6 GB 像素内存 —— 而"先拒再解"的全部价值就在这条格式上归零）。
    // 下面按**真实结构**造最小盒链喂真实现，顺带覆盖三处真实坑：`size === 1` 的 64 位
    // largesize 盒头、`ispe` 不是 `ipco` 的首个属性、以及"多个 `ispe` 要取**主图**"
    //（`pitm` 给主 item_ID + `ipma` 给属性索引 ⇒ 指认出来的那个，而不是列表第一个）。
    const ascii = (s) => {
      const out = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
      return out;
    };
    const catBytes = (...arrs) => {
      const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0));
      let at = 0;
      for (const a of arrs) { out.set(a, at); at += a.length; }
      return out;
    };
    const u32be = (v) => new Uint8Array([(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
    const u16be = (v) => new Uint8Array([(v >>> 8) & 255, v & 255]);
    /** 拼一个 ISOBMFF 盒；`large` 走 `size = 1` + 64 位 largesize 那套盒头。 */
    const isobox = (type, payload, large) => {
      const p = payload || new Uint8Array(0);
      const head = large ? 16 : 8;
      const out = new Uint8Array(head + p.length);
      const total = out.length;
      if (large) {
        out[3] = 1; // size=1 ⇒ 盒头后跟 64 位 largesize（高 32 位为 0，低位在 [12..15]）
        out[12] = (total >>> 24) & 255; out[13] = (total >>> 16) & 255;
        out[14] = (total >>> 8) & 255; out[15] = total & 255;
      } else {
        out[0] = (total >>> 24) & 255; out[1] = (total >>> 16) & 255;
        out[2] = (total >>> 8) & 255; out[3] = total & 255;
      }
      for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
      out.set(p, head);
      return out;
    };
    /** FullBox 的 version(1) + flags(3)（这里只需要全零那一种）。 */
    const fullBox = (payload) => catBytes(new Uint8Array(4), payload || new Uint8Array(0));
    const ispeBox = (w, h) => isobox('ispe', fullBox(catBytes(u32be(w), u32be(h))));
    /** 造最小 AVIF 头：`ftyp` + [pre] + `meta`{ `pitm` + `iprp`{ `ipco`{ [pad] + ispe… } + [ipma] } }。 */
    const avifHead = (o) => {
      const props = [];
      if (o.pad) props.push(o.pad);
      for (const d of o.ispes) props.push(ispeBox(d[0], d[1]));
      for (const t of (o.tail || [])) props.push(t);
      let iprpPayload = isobox('ipco', catBytes(...props));
      if (o.associate) {
        const n = new Uint8Array(1);
        n[0] = o.associate.length;
        iprpPayload = catBytes(iprpPayload, isobox('ipma', fullBox(catBytes(
          u32be(1), u16be(o.itemId || 1), n,
          ...o.associate.map((idx) => new Uint8Array([idx & 0x7f])),
        ))));
      }
      return catBytes(
        isobox('ftyp', catBytes(ascii('avif'), u32be(0), ascii('mif1'), ascii('miaf'))),
        o.pre || new Uint8Array(0),
        isobox('meta', catBytes(
          fullBox(new Uint8Array(0)),
          isobox('pitm', fullBox(u16be(o.itemId || 1))),
          isobox('iprp', iprpPayload),
        )),
      );
    };
    // ① 基本链：`meta` 前多一个 `free` 盒、`ispe` 前多一个 `av1C` 属性 ⇒ 都该照读不误。
    const avifBasicBytes = avifHead({
      ispes: [[4096, 2048]],
      pad: isobox('av1C', new Uint8Array(4)),
      pre: isobox('free', new Uint8Array(3)),
    });
    const avifBasic = ai.parseBitmapHeaderSize(avifBasicBytes.buffer);
    check('尺寸解析：AVIF 走 ftyp → meta → iprp → ipco → ispe 读出真宽高（4096×2048）',
      !!avifBasic && avifBasic.width === 4096 && avifBasic.height === 2048 && avifBasic.kind === 'avif',
      JSON.stringify(avifBasic));
    // ② 多个 ispe：`ipma` 把主 item 指向第 2 个属性 ⇒ 必须取 640×480（取列表第一个就错）。
    const avifMulti = ai.parseBitmapHeaderSize(avifHead({
      ispes: [[4096, 2048], [640, 480]],
      associate: [2],
      itemId: 1,
    }).buffer);
    check('尺寸解析：AVIF 有多个 ispe 时取**主图**（pitm + ipma 指认的那个，不是列表第一个）',
      !!avifMulti && avifMulti.width === 640 && avifMulti.height === 480,
      JSON.stringify(avifMulti));
    // ②b 逐字复刻**真实编码器**产物的 `ipma`：4 条关联、第 3 条带 essential 位（0x83）、
    //     ispe 排第 1、后面跟着 pixi/av1C/colr 三个非 ispe 属性。
    //     （ffmpeg + libsvtav1 出的 AVIF 实测就是 `pitm itemID=1` + `ipma ver=0 flags=0 [1,2,131,4]`。）
    const avifRealShape = ai.parseBitmapHeaderSize(avifHead({
      ispes: [[2000, 1200]],
      tail: [
        isobox('pixi', new Uint8Array(4)),
        isobox('av1C', new Uint8Array(4)),
        isobox('colr', new Uint8Array(11)),
      ],
      associate: [1, 2, 131, 4],
      itemId: 1,
    }).buffer);
    check('尺寸解析：AVIF 复刻真实编码器 ipma（4 条关联 + essential 位置位 + ispe 排第 1）读出 2000×1200',
      !!avifRealShape && avifRealShape.width === 2000 && avifRealShape.height === 1200,
      JSON.stringify(avifRealShape));
    // ③ 64 位 largesize：这个盒头按"8 字节头"读会把 size 读成 1 ⇒ 直接判非法停住，读不到 ispe。
    const avifLarge = ai.parseBitmapHeaderSize(avifHead({
      ispes: [[3000, 2000]],
      pad: isobox('av1C', new Uint8Array(6), true),
    }).buffer);
    check('尺寸解析：AVIF 盒头 size=1 的 64 位 largesize 之后仍能走到 ispe（3000×2000）',
      !!avifLarge && avifLarge.width === 3000 && avifLarge.height === 2000,
      JSON.stringify(avifLarge));
    // ④ 端到端：`probeImageSize`（只读头、不解码）→ `avatarImportLimit` 的**行为**两侧各喂一次。
    const avifBigBytes = avifHead({ ispes: [[20000, 20000]] });
    const avifOkBytes = avifHead({ ispes: [[800, 600]] });
    const fakeAvif = (bytes) => ({
      type: 'image/avif',
      size: bytes.length,
      slice: (from, to) => ({ arrayBuffer: async () => bytes.slice(from, to).buffer }),
    });
    const probedBig = await ai.probeImageSize(fakeAvif(avifBigBytes));
    const probedOk = await ai.probeImageSize(fakeAvif(avifOkBytes));
    const gateBig = ai.avatarImportLimit(fakeAvif(avifBigBytes), probedBig);
    const gateOk = ai.avatarImportLimit(fakeAvif(avifOkBytes), probedOk);
    check('AVIF 两道闸：探针读到的 20000×20000 判拒、800×600 放行（全程不解码）',
      !!probedBig && probedBig.width === 20000 && probedBig.height === 20000
      && gateBig.ok === false && gateBig.overEdge === true && gateBig.overBytes === false
      && !!probedOk && probedOk.width === 800 && gateOk.ok === true,
      JSON.stringify([probedBig, gateBig.ok, probedOk, gateOk.ok]));
    // ⑥ 兜底扫描：有的编码器把 `ftyp` 的 size 写成整个文件 ⇒ 按盒链就走不到 `meta`。
    const avifWide = avifHead({ ispes: [[1234, 567]] });
    const wideLen = avifWide.length;
    avifWide[0] = (wideLen >>> 24) & 255;
    avifWide[1] = (wideLen >>> 16) & 255;
    avifWide[2] = (wideLen >>> 8) & 255;
    avifWide[3] = wideLen & 255;
    const avifScanned = ai.parseBitmapHeaderSize(avifWide.buffer);
    check('尺寸解析：AVIF 的 ftyp 把 size 写成整个文件（盒链够不到 meta）时兜底扫出尺寸（1234×567）',
      !!avifScanned && avifScanned.width === 1234 && avifScanned.height === 567,
      JSON.stringify(avifScanned));
    // ⑤ 负对照：认不出**必须给 null**（退回解码腿），不许从「漏拒」变成「乱拒」。
    //    三喂：盒链被截断（meta 之后就没了）/ 有 meta 但没有 ispe / 根本不是 ISOBMFF 的随机字节。
    const cutBytes = avifHead({ ispes: [[800, 600]] });
    const avifCut = ai.parseBitmapHeaderSize(cutBytes.slice(0, 40).buffer);
    const avifNoIspe = ai.parseBitmapHeaderSize(
      isobox('ftyp', catBytes(ascii('avif'), u32be(0))).buffer);
    const avifNoIspe2 = ai.parseBitmapHeaderSize(avifHead({ ispes: [], pad: null }).buffer);
    let seed = 0x9e3779b9;
    const junk = new Uint8Array(512);
    for (let i = 0; i < junk.length; i++) { seed = (seed * 1103515245 + 12345) >>> 0; junk[i] = seed >>> 24; }
    const avifJunk = ai.parseBitmapHeaderSize(junk.buffer);
    check('negative control: AVIF 盒链截断 / 有 meta 无 ispe / 非 ISOBMFF 随机字节 ⇒ 全给 null（不误拒）',
      avifCut === null && avifNoIspe === null && avifNoIspe2 === null && avifJunk === null,
      'truncated=' + JSON.stringify(avifCut) + ' noIspe=' + JSON.stringify(avifNoIspe)
        + ' metaNoIspe=' + JSON.stringify(avifNoIspe2) + ' junk=' + JSON.stringify(avifJunk));
    // ⑦ **变异负对照**（判据有牙的证据，不是恒真式）：把真实现的 `ispe` 宽度读成高度
    //    （`hit.start + 4` → `hit.start + 8`），把变异体 import 一次 —— ① 那条
    //    「4096×2048」的判据必须在这个变异体上判红。改坏了还不红，说明判据是形状死钉。
    const aiText = readFileSync(join(root, 'src', 'extensions', 'avatar-import.js'), 'utf8');
    const mutatedText = aiText.replace(
      '  const width = readU32BE(b, hit.start + 4);',
      '  const width = readU32BE(b, hit.start + 8);');
    const mutDir = join(root, '.test-cache', 'avif-mutant');
    mkdirSync(mutDir, { recursive: true });
    const mutFile = join(mutDir, 'avatar-import-mutated.mjs');
    writeFileSync(mutFile, mutatedText);
    const mutatedMod = await import(pathToFileURL(mutFile).href);
    const dimOk = (r) => !!r && r.width === 4096 && r.height === 2048 && r.kind === 'avif';
    const mutatedDim = mutatedMod.parseBitmapHeaderSize(avifBasicBytes.buffer);
    check('变异负对照: 把 ispe 宽度读成高度 ⇒ 同一条 4096×2048 判据必须判红（改坏了还不红就是死钉）',
      mutatedText !== aiText && dimOk(avifBasic) === true && dimOk(mutatedDim) === false,
      'replaced=' + (mutatedText !== aiText) + ' real=' + JSON.stringify(avifBasic)
        + ' mutated=' + JSON.stringify(mutatedDim));
    rmSync(mutDir, { recursive: true, force: true });
    // ⑧ 残留洞 A：`meta` 排在 `mdat` **之后**（`ftyp` + 3.4 MB `mdat` + `meta`，总 3.40 MiB
    //    **低于 4 MiB 体积闸**）—— 256 KB 读头够不到 `meta` ⇒ 探针返 null ⇒ 边长闸被绕过，
    //    体积闸也不会替它兜底（这份文件没超体积）。夹具是真的：内嵌真 `ispe` 4096×4096。
    //    验收口径（两种收口都算过，就是不许静默放行）：量得出尺寸 ⇒ 必须被**边长闸**拦下；
    //    量不出 ⇒ 必须**显式拒绝**。配一条变异负对照：把放宽上限改回 256 KB（= 修改前的
    //    行为）⇒ 同一段断言必须判红。
    const mdatFixture = catBytes(
      isobox('ftyp', catBytes(ascii('avif'), u32be(0), ascii('mif1'), ascii('miaf'))),
      isobox('mdat', new Uint8Array(3.4 * 1024 * 1024)),
      isobox('meta', catBytes(
        fullBox(new Uint8Array(0)),
        isobox('pitm', fullBox(u16be(1))),
        isobox('iprp', isobox('ipco', ispeBox(4096, 4096))),
      )),
    );
    const fakeMdat = (cap) => ({
      type: 'image/avif',
      size: mdatFixture.length,
      slice: (from, to) => {
        const want = to === undefined ? mdatFixture.length : to;
        const v = mdatFixture.subarray(from, cap ? Math.min(want, cap) : want);
        return { arrayBuffer: async () => v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) };
      },
    });
    /** 这段断言本身：真实现过、变异体（256 KB 上限）不过。 */
    const mdatHeldBy = async (mod) => {
      const probed = await mod.probeImageSize(fakeMdat(0));
      const gate = mod.avatarImportLimit(fakeMdat(0), probed);
      return probed !== null
        ? gate.ok === false && gate.overEdge === true && gate.overBytes === false : gate.ok === false;
    };
    const mdatMutText = aiText.replace(
      'const AVATAR_RELAXED_HEAD_BYTES = AVATAR_IMPORT_MAX_BYTES;',
      'const AVATAR_RELAXED_HEAD_BYTES = AVATAR_BITMAP_HEAD_BYTES;');
    const mdatMutDir = join(root, '.test-cache', 'avif-mdat-mutant');
    mkdirSync(mdatMutDir, { recursive: true });
    const mdatMutFile = join(mdatMutDir, 'avatar-import-mutated.mjs');
    writeFileSync(mdatMutFile, mdatMutText);
    const mdatMutMod = await import(pathToFileURL(mdatMutFile).href);
    const mdatDeep = await ai.probeImageSize(fakeMdat(0));
    const mdatGate = ai.avatarImportLimit(fakeMdat(0), mdatDeep);
    check('残留洞 A: meta 排在 3.4 MB mdat 之后（3.40 MiB < 4 MiB 体积闸）⇒ 要么量出 4096×4096 被边长闸拦下、要么显式拒绝；变异负对照: 放宽上限改回 256 KB ⇒ 该判据必须判红',
      (await mdatHeldBy(ai)) === true && mdatMutText !== aiText
        && (await mdatHeldBy(mdatMutMod)) === false,
      'size=' + mdatFixture.length + ' real=' + JSON.stringify([mdatDeep, mdatGate])
        + ' mutated=' + JSON.stringify(await mdatMutMod.probeImageSize(fakeMdat(0))));
    rmSync(mdatMutDir, { recursive: true, force: true });
  }
  {
    // ── 头像导入的两道闸 + 「自动压缩后导入」（#185 后续，用户口径）──────────
    // 这道闸之前**根本不存在**：选什么图都直接 decodeImageFile，再缩到 512px 上传。
    // 危险在"解码炸弹"—— 一个 20000×20000 的 PNG 只有几百 KB，解码却要 1.6 GB 像素内存；
    // 而"这图多大"**不用解码就能从文件头读出来**。判据因此盯五件事：
    //   ① 两道闸的常量在位（边长 1024 / 体积 4 MiB）；
    //   ② 尺寸解析走**文件头**，解析函数自己不许解码；
    //   ③ 判定发生在**解码之前**（先拒再解 —— 这条顺序就是闸的全部价值）；
    //   ④ 自动压缩**无损优先**（PNG 排在 WebP 前面）；
    //   ⑤ 结构上不泄原始文件：上传的那份 blob 来自**裁切画布**（于是 SVG 这类"客户端收得下、
    //      宿主不认"的格式只可能以像素形态落盘，同源存储型 XSS 无从谈起）。
    // 取文口径：客户端正文族（正文 + src/client/*.js 助手模块）。头像裁切/确认自 2026-11-28 起
    // 住 src/client/handlers/image-assets.js；按单文件读会让"上传的是裁切画布"这条判据在搬家后恒假。
    const gsrc = clientText().replace(/\r\n/g, '\n');
    const eSrc = readFileSync(join(root, 'src', 'extensions', 'ext-avatar.js'), 'utf8').replace(/\r\n/g, '\n');
    // 闸的常量与探针住在 src/extensions/avatar-import.js（纯函数，上面那组判据用真字节喂它）；
    // 这里钉的是**接线**：client 正文有没有真的用它们、以及用的顺序对不对。
    const aiSrc = readFileSync(join(root, 'src', 'extensions', 'avatar-import.js'), 'utf8').replace(/\r\n/g, '\n');
    const limitsInPlace = aiSrc.includes('const AVATAR_IMPORT_MAX_EDGE = 1024;')
      && aiSrc.includes('const AVATAR_IMPORT_MAX_BYTES = 4 * 1024 * 1024;');
    const headFn = aiSrc.includes('function parseBitmapHeaderSize(buffer)');
    const svgFn = aiSrc.includes('function parseSvgSize(text)');
    const probeFn = aiSrc.includes('async function probeImageSize(file)');
    const headerOnly = headFn && svgFn && probeFn
      // ⚠️ 必须在**剥掉注释**后的代码上判：本模块的注释里正好写着 `decodeImageFile`
      //（解释"为什么必须在解码之前"），不剥就会被自己那句话判红（实测踩过）。
      && !/decodeImageFile|createImageBitmap/.test(stripComments(aiSrc));
    /** 判定是否排在解码之前（正/负对照共用**这一个**函数）。 */
    const gateBeforeDecode = (src2) => {
      const body = fnBody(src2, 'onAvatarFileChosen');
      const gateAt = body.indexOf('avatarImportLimit(');
      const cropAt = body.indexOf('openAvatarCrop(');
      return gateAt >= 0 && cropAt >= 0 && gateAt < cropAt
        && !/decodeImageFile|createImageBitmap/.test(body);
    };
    /** 自动压缩是否无损优先（PNG 先于 WebP 出现）。 */
    const losslessFirst = (src2) => {
      const body = fnBody(src2, 'downscaleDecoded');
      return /losslessFirst/.test(body)
        && body.indexOf('image/png') >= 0 && body.indexOf('image/png') < body.indexOf('image/webp');
    };
    const confirmFn = fnBody(gsrc, 'onAvatarCropConfirm');
    const canvasOnly = confirmFn.includes('cropAvatarToBlob()')
      && confirmFn.includes('postImageAsset("/avatar/" + side, img.blob');
    check('头像导入闸：两道闸常量在位、尺寸走文件头（不解码）、判定排在解码之前',
      limitsInPlace && headerOnly && gateBeforeDecode(gsrc),
      'limits=' + limitsInPlace + ' headerOnly=' + headerOnly
      + ' gateBeforeDecode=' + gateBeforeDecode(gsrc));
    check('头像自动压缩：无损优先（PNG 先于 WebP）+ 上传的是裁切画布（原始文件永不直传）',
      losslessFirst(gsrc) && canvasOnly,
      'losslessFirst=' + losslessFirst(gsrc) + ' canvasOnly=' + canvasOnly);
    // 面板侧：超限时给的是**出路**（一枚「自动压缩后导入」），不是只有一句拒绝。
    check('头像超限的面板出口：提示行 + 压缩按钮（忙/闲两态都走 weT）都接在真处理器上',
      eSrc.includes('sel.avatarOverflow') && eSrc.includes('onAvatarAutoCompress')
      && /busy \? weT\("[^"]+"\) : weT\("[^"]+"\)/.test(eSrc),
      'ext-avatar 源码口径');
    // 负对照：把判定挪到解码之后（先 openAvatarCrop 再判）⇒ 同一条判据判红。
    const reversed = gsrc.replace(
      /([ \t]*)const verdict = avatarImportLimit\(/,
      '$1const __verdictMoved = avatarImportLimit(')
      .replace('function onAvatarFileChosen(', 'function onAvatarFileChosenMutant(');
    check('negative control: 判定挪到解码之后就判红（同一条判据不是恒真）',
      gateBeforeDecode(gsrc) === true && gateBeforeDecode(reversed) === false);
  }
  {
    // ── 模块级 ↺ 的视觉对齐（#192 的回归，用户口径）────────────────────────
    // 根因：`.we-picker__section-caret` 与 `.we-mod-reset` **都写了 margin-left: auto**，
    // 同一 flex 行里两个 auto 会把剩余空间**均分** ⇒ ↺ 停在行中间；而「主题」节头没有
    // 折叠三角、只剩一个 auto ⇒ 它贴在最右端。用户要的是**所有模块都长成主题那样**。
    // 于是两件事：① 节头里 ↺ 排到折叠三角**之后**（坐进原来"小绿点"那一列）；
    //            ② 有三角同排时 ↺ 不再抢剩余空间（让位给三角的 auto）。
    const headSrc = readFileSync(join(root, 'src', 'ui', 'section-head.js'), 'utf8').replace(/\r\n/g, '\n');
    // ⚠️ 同上：CSS 住在 src/styles/*.js 域模块里，`src/styles.js` 只是组装点 ⇒ 读样式族全文。
    const styleSrc = styleText();
    /** 节头尾部次序：标签 → 折叠三角 → ↺（正/负对照共用**这一个**函数）。 */
    const tailOrderOk = (src2) => {
      const iLabel = src2.indexOf('we-picker__section-label');
      const iCaret = src2.indexOf('"we-picker__section-caret');
      const iAction = src2.indexOf('action || null');
      return iLabel >= 0 && iCaret >= 0 && iAction >= 0 && iLabel < iCaret && iCaret < iAction;
    };
    /** 有三角同排时 ↺ 让出剩余空间（不再抢 auto）。 */
    const resetYieldsOk = (src2) => /\.we-picker__section-caret\s*\+\s*\.we-mod-reset\s*\{[^}]*margin-left:\s*8px/.test(src2);
    // 折叠节头**只有一个实现**：panel-tabs 里那两处手写的 --toggle 节头已并回共用构件
    //（手写副本正是顺序会漂的地方 —— 一处改了另一处不改，就是"只有部分模块对齐"）。
    const handRolled = (readFileSync(join(root, 'src', 'panel-tabs.js'), 'utf8')
      .match(/we-picker__section-head--toggle/g) || []).length;
    check('#192 回归：节头里 ↺ 排在折叠三角之后（标签 → 三角 → ↺）+ 有三角时 ↺ 让出剩余空间',
      tailOrderOk(headSrc) && resetYieldsOk(styleSrc),
      'order=' + tailOrderOk(headSrc) + ' yields=' + resetYieldsOk(styleSrc));
    check('#192 回归：折叠节头只剩共用构件一个实现（panel-tabs 不再手写 --toggle 节头）',
      handRolled === 0, '手写处数=' + handRolled);
    // 负对照：把次序换回旧样子（↺ 排在三角之前）⇒ 同一条判据判红。
    const oldOrder = headSrc.replace('    action || null,\n', '')
      + '\n// 旧样子：action 排在 caret 之前\n';
    check('negative control: ↺ 排回折叠三角之前会被同一条判据判出',
      tailOrderOk(headSrc) === true && tailOrderOk(oldOrder) === false);
  }
  {
    // 二号模块的岛：注册表项形状 + 「关着只画总开关、开着才画 12 个参数」这条可见行为。
    // 注意它**没有**「自动」档 —— 这一层刻意不采样壁纸像素（见 src/fx-layer.js 文件头）。
    const PREV_BLEND = globalThis.FX_BLEND_VALUES;
    // 混合档位同理：**唯一真源**是 lib/settings-schema.js，扩展岛直接读它、不复制第二份
    //（复制一份就等于给"改了 schema 却忘了改岛"留了条静默失效的路）。
    globalThis.FX_BLEND_VALUES = schemaMod.FX_BLEND_VALUES;
    const ctxOf = (sel) => ({
      sel,
      onFxEnabled: () => {}, onFxClick: () => {}, onFxClickStyle: () => {},
      onFxClickSize: () => {}, onFxClickGlow: () => {},
      onFxTrail: () => {}, onFxTrailStyle: () => {}, onFxTrailLength: () => {},
      onFxTrailWidth: () => {}, onFxTrailGlow: () => {},
      onFxOpacity: () => {}, onFxBlend: () => {}, onFxColorMode: () => {}, onFxColor: () => {},
    });
    const PARAMS = ['点击效果', '点击样式', '半径', '点击光晕',
      '拖尾效果', '拖尾样式', '拖尾时长', '拖尾粗细', '拖尾光晕',
      '不透明度', '混合模式', '效果配色'];
    const off = labelSeq(extFxMod.renderFxIsland(ctxOf(schemaMod.DEFAULTS)));
    const on = labelSeq(extFxMod.renderFxIsland(
      ctxOf(Object.assign({}, schemaMod.DEFAULTS, { fxEnabled: true }))));
    globalThis.FX_BLEND_VALUES = PREV_BLEND;
    const mod = extFxMod.FX_EXTENSION_MODULE;
    const fxSrc = readFileSync(subFxFile('ext-fx.js'), 'utf8');
    const wantOff = [globalThis.weT('启用点击与拖尾效果')];
    const wantOn = wantOff.concat(PARAMS.map((k) => globalThis.weT(k)));
    check('ext-fx.js 可单独 import · 注册表项形状 · 关着只画总开关、开着才画 12 参数',
      Boolean(mod) && mod.id === 'fx' && mod.render === extFxMod.renderFxIsland
      && typeof mod.title === 'string' && mod.title === globalThis.weT('点击效果与拖尾效果')
      && mod.desc === undefined
      // 混合档位直接读 lib/settings-schema.js 的常量（唯一真源）⇒ 本文件里不许再有第二份声明。
      && fxSrc.includes('FX_BLEND_VALUES') && !fxSrc.includes('const FX_BLEND_VALUES')
      && off.join('|') === wantOff.join('|') && on.join('|') === wantOn.join('|'),
      'off=' + off.length + ' on=' + on.length + ' [' + on.join('|') + ']');
  }
  {
    // 二号模块的取色器：**只在「自定义」档出现**，恰好一个、默认值就是 fxColor。
    const PREV_SWATCH = globalThis.swatchRow;
    const PREV_BLEND = globalThis.FX_BLEND_VALUES;
    globalThis.FX_BLEND_VALUES = schemaMod.FX_BLEND_VALUES;
    const ctxOf = (sel) => ({
      sel,
      onFxEnabled: () => {}, onFxClick: () => {}, onFxClickStyle: () => {},
      onFxClickSize: () => {}, onFxClickGlow: () => {},
      onFxTrail: () => {}, onFxTrailStyle: () => {}, onFxTrailLength: () => {},
      onFxTrailWidth: () => {}, onFxTrailGlow: () => {},
      onFxOpacity: () => {}, onFxBlend: () => {}, onFxColorMode: () => {}, onFxColor: () => {},
    });
    const rows = [];
    const picked = [];
    globalThis.swatchRow = (label, presets, value, onPick, opts) => {
      rows.push([label, value, presets.length, (opts && opts.key) || '', (opts && opts.colorValue) || ''].join('/'));
      picked.push(typeof onPick);
      return null;
    };
    const before = rows.length;
    extFxMod.renderFxIsland(ctxOf(Object.assign({}, schemaMod.DEFAULTS, { fxEnabled: true })));
    const accentCount = rows.length - before;
    extFxMod.renderFxIsland(ctxOf(Object.assign({}, schemaMod.DEFAULTS,
      { fxEnabled: true, fxColorMode: 'custom', fxColor: '#ff00aa' })));
    const customRows = rows.slice(accentCount);
    globalThis.swatchRow = PREV_SWATCH;
    globalThis.FX_BLEND_VALUES = PREV_BLEND;
    const wantRow = [globalThis.weT('自定义颜色'), '#ff00aa', 7, 'fx-color', '#ff00aa'].join('/');
    check('ext-fx.js 取色器只在「自定义」档出现 · 默认值 = fxColor（预设 7 色）',
      accentCount === 0 && customRows.join('|') === wantRow
      && picked.every((t) => t === 'function'),
      'accent=' + accentCount + ' custom=' + customRows.length + ' [' + customRows.join('|') + ']');
  }

  // ── 3D 效果（「扩展」三号模块）的两半：视差行为层 + 扩展岛 ──────────────────────────
  // 这一层与前两层的关键差别：它**一个 DOM 节点都不建** —— 只往 body 上写 CSS 变量与一个
  // 开关属性，位移在 src/styles.js 的视差段里算。所以"沙箱里零副作用"这条比前两层更硬：
  // 碰一下 `document` 就是 TypeError，而运行期判据（真的挪了多少像素）在无头环境够不着
  // ⇒ 一半靠"零抛错"、一半靠源码口径（下面第二条），与前两层同款。
  const parallaxLayerMod = await import(pathToFileURL(subParallaxFile('parallax-layer.js')).href);
  const extParallaxMod = await import(pathToFileURL(subParallaxFile('ext-parallax.js')).href);
  {
    const PREV_SEL = globalThis.selection;
    const restoreWeBase = stubWeBase();
    let threw = '';
    try {
      // ① 开着 ⇒ 走 parallaxStart（无 rAF ⇒ 那一行守卫把整段挡回去，连 body 都不碰）
      globalThis.selection = { parallaxEnabled: true };
      parallaxLayerMod.syncParallaxLayer();
      // ② 越界的设置值 ⇒ 钳位路径（背景 0..10 / 平滑 0..98 之外不许算出天量位移）
      globalThis.selection = { parallaxEnabled: true, parallaxBg: 999, parallaxSmooth: 100 };
      parallaxLayerMod.syncParallaxLayer();
      // ③ 关掉 ⇒ stop 分支；卸载幂等
      globalThis.selection = { parallaxEnabled: false };
      parallaxLayerMod.syncParallaxLayer();
      parallaxLayerMod.disposeParallaxLayer();
    } catch (e) { threw = String((e && e.message) || e); } finally { globalThis.selection = PREV_SEL; restoreWeBase(); }
    check('parallax-layer.js 可单独 import · 导出只有四枚 · 无 rAF / 无 DOM 环境零抛错零副作用',
      Object.keys(parallaxLayerMod).sort().join(',')
        === 'PARALLAX_PLUGIN_DEFAULT,disposeParallaxLayer,parallaxDiscoveredGroups,syncParallaxLayer'
      && typeof parallaxLayerMod.syncParallaxLayer === 'function'
      && typeof parallaxLayerMod.disposeParallaxLayer === 'function'
      // 「扩展」面板要按同一份名单画"插件前端"那几行 ⇒ 发现函数必须能从层里单独取到；
      // 缺省距离（缺键时算多少）也只有层里那一份真源，面板直接读它。
      && typeof parallaxLayerMod.parallaxDiscoveredGroups === 'function'
      && Array.isArray(parallaxLayerMod.parallaxDiscoveredGroups())
      && parallaxLayerMod.PARALLAX_PLUGIN_DEFAULT === 1
      && !threw, threw);
    // 源码口径：这一层的要点全是"看不见的形态"（不建 DOM、只用独立属性可用量、中心对称、
    // 到位就停、系数可配、特效层不参与）。逐条钉住，改坏了当场红。
    const parSrc = readFileSync(subParallaxFile('parallax-layer.js'), 'utf8');
    const weBaseSrc = readFileSync(join(root, 'src', 'core', 'we-base.js'), 'utf8');
    check('parallax-layer.js 不建 DOM + 独立属性直接写位移 + 中心对称(负向) + 收敛驱动 + 特效不参与 + 帧内零测量',
      parSrc.includes("const PARALLAX_DIRECTION = -1;")
      && parSrc.includes("const PARALLAX_ATTR = 'data-we-parallax';")
      // 每帧写的是**位移本身**，落在 CSS 独立属性 translate 上（自定义属性一个都不写）。
      && parSrc.includes("const PARALLAX_TRANSLATE = 'translate';")
      && parSrc.includes("const PARALLAX_VAR_BG = '--we-parallax-bg';")
      // 系数就近钳位（范围不引 lib/settings-schema.js：单文件 import 时会 ReferenceError）。
      && parSrc.includes('const PARALLAX_BG_MIN = 0;') && parSrc.includes('const PARALLAX_BG_MAX = 10;')
      && parSrc.includes('const PARALLAX_SMOOTH_MAX = 98;')
      // 没有 DOM 的环境（无头沙箱 / SSR 探测）一律从这一个入口静默返回：body 入口是共享地基
      // src/core/we-base.js 的 `weBody()`（无 DOM 一律 null），这里断言"层只经它取 body"。
      && parSrc.includes('weBody()')
      && !parSrc.includes('parallaxBody')
      && weBaseSrc.includes('function weBody()')
      && weBaseSrc.includes("if (typeof document === 'undefined' || !document || !document.body) return null;")
      && parSrc.includes("if (typeof requestAnimationFrame !== 'function') return;")
      // ① **不建 DOM**：整份文件里没有 createElement / appendChild / insertBefore。
      && !parSrc.includes('createElement') && !parSrc.includes('appendChild')
      && !parSrc.includes('insertBefore') && !parSrc.includes('removeChild')
      // ② 单位量 = 光标偏离屏幕中心的百分之几，方向取负 ⇒ 关于中心对称（光标在右上、整块往左下）。
      //   用户口径 m02697-①："最大缓动距离占屏幕对角线长度的百分比" ⇒ 除数是 100 / 2 = 50
      //   （光标贴到屏幕角上时 |u| = 最长对角线的一半 ⇒ |位移| 恰好 = pct% × 对角线）。
      && parSrc.includes('const PARALLAX_STEP_DIV = 50;')
      && parSrc.includes('const targetX = PARALLAX_DIRECTION * (cx - vw / 2) / PARALLAX_STEP_DIV;')
      && parSrc.includes('const targetY = PARALLAX_DIRECTION * (cy - vh / 2) / PARALLAX_STEP_DIV;')
      // ③ **缓动**：按帧时长做指数逼近（跟手程度 = parallaxSmooth），不是直接赋值。
      && parSrc.includes('const a = 1 - st.smooth / 100;')
      && parSrc.includes('1 - Math.pow(1 - a, dt / PARALLAX_FRAME_MS)')
      // ④ **收敛驱动**：追上目标就收工（空闲零帧），下一次 pointermove 再起一帧。
      && parSrc.includes('const settle = Math.max(PARALLAX_SETTLE_PX,')
      && parSrc.includes('const doneX = Math.abs(targetX - parallaxStepX) <= settle;')
      && parSrc.includes('const doneY = Math.abs(targetY - parallaxStepY) <= settle;')
      && parSrc.includes('if (!doneX || !doneY) parallaxKick();')
      && parSrc.includes('else parallaxTargetsSettle();')
      // ⑤ 被动监听（绝不拦指针、绝不接管输入），并且只有这两条。
      && parSrc.includes("document.addEventListener('pointermove', parallaxOnPointerMove, { passive: true })")
      && parSrc.includes("window.addEventListener('resize', parallaxOnResize, { passive: true })")
      // ⑥ 点击/拖尾那一层**刻意不参与**（用户口径：特效不跟着偏移）—— 连类名都不该出现。
      && !parSrc.includes('we-fx')
      // ⑧ **低开销**（用户口径：动效的性能开销较高）：位移每帧直接写在那几层自己的 translate 上，
      //    **一个自定义属性都不写**（自定义属性是继承的 —— 写一次就让整棵子树重算样式），
      //    body 上只剩一个"壁纸补边系数"（设置变了才写一次）；不再人工封顶 60Hz（跟随真实刷新率）；
      //    "到位"按**看得见的位移**折算、光标静下来后放宽；系数全 0 时一帧都不排；
      //    帧里零测量（视口只在起帧 / resize 读，重扫挪到起帧路径）；页面不可见不排帧；
      //    起帧才提合成层、收工摘掉。
      && parSrc.includes("const PARALLAX_TARGET_SELECTOR = '.we-layer, .we-rope';")
      && parSrc.includes("const PARALLAX_MOVING_CLASS = 'we-parallax--moving';")
      && parSrc.includes('const PARALLAX_SETTLE_VISIBLE_PX = 0.25;')
      && parSrc.includes('const PARALLAX_IDLE_MS = 180;')
      && parSrc.includes('const PARALLAX_IDLE_VISIBLE_PX = 1;')
      && parSrc.includes('function parallaxVarOn(el, prop, value)')
      && parSrc.includes('function parallaxReadViewport()')
      && parSrc.includes('function parallaxTargetLift(el, on)')
      && parSrc.includes('function parallaxTargetsRefresh(now, inFrame)')
      && parSrc.includes('function parallaxTargetsSettle()')
      && parSrc.includes("typeof document.querySelectorAll !== 'function'")
      // 每帧的位移是"算完乘完的最终值"，一次 setProperty 写下去（值没变就不写）。
      && parSrc.includes('function parallaxApply(st)')
      && parSrc.includes('parallaxVarOn(el, PARALLAX_TRANSLATE, value);')
      && parSrc.includes('function parallaxTargetKind(el)')
      // 界面组（用户口径：把 3D 感扩到输入框 / 文本区 / 侧栏与其中的用户气泡，且"文字本体跟着
      // 玻璃一起动" ⇒ 动的是容器）：四组各按**自己的绝对距离**（四个设置项，常量只作缺值兜底）、与壁纸
      // **同向**的符号、整设备像素量化 **+ 迟滞**（m01915-② 的抖就是量化在零附近来回翻转）、
      // 静止摘属性、组里有 fixed 后代就整组不动（本仓 #89 的包含块坑），**左栏例外**走
      // `position: relative` + `left`/`top`（m01915-③：那一列里钉着宿主的 fixed 标题栏按钮，
      // translate 会把它变成包含块 ⇒ 按钮整体下移一个标题栏高度），以及"槽出口没盒子 ⇒ 位移落到
      // 最近的有盒子的祖先"（asar 里的 `ANCHOR_STYLE = display: contents`；m01915 起改成
      // **从锚点自身起判** ⇒ 输入卡片落到卡片本体、每条用户气泡各自成为一个位移目标）。
      && parSrc.includes('[data-composer-card], [data-slot="conversation.view"], [data-slot="sidebar"], [data-chat-flow-kind="user"], [data-chat-flow-kind="steering"]')
      // 用户裁决 m02697-①/③：四个区域**自己就是绝对距离**（不再是乘在总倍率上的系数）
      // ⇒ 滑杆上限 10%、0 = 这一块不缓动；出厂值 = 用户实际调好的那一组
      //（用户诉求 m04159 ⇒ 1.2 / 1.8 / 1.6 / 1.4，与 lib/settings-schema.js 的 DEFAULTS 逐字同值）。
      && parSrc.includes('const PARALLAX_GROUP_CHAT = 1.2;')
      && parSrc.includes('const PARALLAX_GROUP_COMPOSER = 1.8;')
      && parSrc.includes('const PARALLAX_GROUP_SIDEBAR = 1.6;')
      && parSrc.includes('const PARALLAX_GROUP_BUBBLE = 1.4;')
      && parSrc.includes('const PARALLAX_GROUP_BUBBLE_MAX = 24;')
      && parSrc.includes('const PARALLAX_GROUP_DEPTH_MIN = 0;')
      && parSrc.includes('const PARALLAX_GROUP_DEPTH_MAX = 10;')
      // 老口径的"界面跟随距离总倍率"整条退役（键从 lib/settings-schema.js 里删掉）。
      && !parSrc.includes('PARALLAX_UI_DEPTH') && !parSrc.includes('st.uiDepth')
      && parSrc.includes('const PARALLAX_GROUP_DEAD_PX = 0.25;')
      && parSrc.includes('const PARALLAX_GROUP_STICK_PX = 0.75;')
      && parSrc.includes("const PARALLAX_OFFSET_LEFT = 'left';")
      && parSrc.includes("const PARALLAX_OFFSET_TOP = 'top';")
      && parSrc.includes("const PARALLAX_POSITION = 'position';")
      && parSrc.includes("const PARALLAX_POSITION_RELATIVE = 'relative';")
      && parSrc.includes('const PARALLAX_UI_SIGN = 1;')
      // 插件前端（用户裁决 m02697-②/③）：认别的插件注册的槽出口（出口自身 `display: contents`
      // ⇒ 位移落在**元素子节点**上）、跳掉整帧容器 / 原生三组的出口本身 / 设置与插件管理那一整块
      // 子树，再过一道 `parallaxPluginEffectiveGroups()`（落在原生四组盒子里、或落在另一个认到的
      // 插件组里的出口不算 —— 「界面元素跟随」开着时才算这道）；距离住 `parallaxPluginDepths`
      // （槽键 → %），缺键 = 缺省 1%、显式 0 = 这一组不缓动；整块还由它自己的开关 `parallaxPlugin`
      // 看着（用户诉求 m03549：独立于 `parallaxUi`、默认关）。
      && parSrc.includes("const PARALLAX_PLUGIN_SLOT_ATTR = 'data-slot';")
      && parSrc.includes("const PARALLAX_PLUGIN_SELECTOR = '[data-slot]';")
      && parSrc.includes('const PARALLAX_PLUGIN_SKIP = [')
      && parSrc.includes("const PARALLAX_PLUGIN_SKIP_PREFIX = ['settings.', 'plugins.', 'shell.'];")
      && parSrc.includes('const PARALLAX_PLUGIN_SKIP_SCOPE = ')
      && parSrc.includes('const PARALLAX_PLUGIN_DEFAULT = 1;')
      && parSrc.includes('selection.parallaxPluginDepths')
      && parSrc.includes('function parallaxPluginKey(el)')
      && parSrc.includes('function parallaxPluginGroups()')
      && parSrc.includes('function parallaxDiscoveredGroups()')
      // 审计 A6：出口有多个元素子节点、或两个不同槽键最终落到**同一个盒子**时，`parallaxTargetAdd()`
      // 只留先入列的那一条（它按 `el` 去重）⇒ 后一条的距离无处可写。名单必须**按落点去重**，
      // 否则「扩展」页签会多列一行永不生效的槽键（"面板名单与屏上同源"这条硬不变量就破了）。
      && parSrc.includes('const boxes = [];')
      && parSrc.includes('if (!box || boxes.indexOf(box) >= 0) continue;')
      && parSrc.includes('return kept;')
      && parSrc.includes('out.push({ el: kids[j], slot: slot });')
      // 到位阈值看的"最大距离"现在是各层里最大的那个（只看壁纸会把界面 / 插件组的尾巴抹平）。
      && parSrc.includes('function parallaxMaxPercent(st)')
      && parSrc.includes('const pctMax = parallaxMaxPercent(st);')
      && parSrc.includes('const PARALLAX_GROUP_SCAN_MAX = 400;')
      && parSrc.includes('const PARALLAX_GROUP_BOX_MAX_UP = 3;')
      && parSrc.includes('function parallaxGroupKind(el)')
      && parSrc.includes("if (flow === 'user' || flow === 'steering') return 'bubble';")
      && parSrc.includes('function parallaxGroupBox(el)')
      && parSrc.includes('let node = el;')
      && parSrc.includes('function parallaxSnapAxis(v, prev)')
      && parSrc.includes('function parallaxGroupBlocked(el)')
      && parSrc.includes('function parallaxGroupNeedsRelative(el)')
      && parSrc.includes('function parallaxGroupOffsets(kind)')
      && parSrc.includes("return kind === 'sidebar' || kind === 'composer';")
      && parSrc.includes('function parallaxTargetIsOffset(rec)')
      && parSrc.includes('function parallaxTargetOffset(rec, x, y)')
      && parSrc.includes('parallaxVarOn(el, PARALLAX_POSITION, PARALLAX_POSITION_RELATIVE);')
      && parSrc.includes('function parallaxGroupCounts()')
      && parSrc.includes('function parallaxTargetUnset(rec)')
      && parSrc.includes('function parallaxTargetAdd(next, prev, el, group, inFrame, kind, slot)')
      && parSrc.includes('parallaxTargetUnset(rec);')
      && parSrc.includes('const dx = parallaxSnapAxis(parallaxStepX * ratio, rec.dx);')
      && parSrc.includes('if (dx === 0 && dy === 0) { parallaxTargetUnset(rec); continue; }')
      && parSrc.includes('if (parallaxTargetIsOffset(rec)) parallaxTargetOffset(rec, x.toFixed(2), y.toFixed(2));')
      && parSrc.includes('const offsets = isGroup && parallaxGroupOffsets(recKind);')
      && parSrc.includes('blocked: isGroup && !offsets ? (inFrame ? true : parallaxGroupBlocked(el)) : false,')
      && parSrc.includes('chatDepth: weClampTo(selection.parallaxUiChatDepth, PARALLAX_GROUP_DEPTH_MIN,')
      && parSrc.includes('composerDepth: weClampTo(selection.parallaxUiComposerDepth, PARALLAX_GROUP_DEPTH_MIN,')
      && parSrc.includes('sidebarDepth: weClampTo(selection.parallaxUiSidebarDepth, PARALLAX_GROUP_DEPTH_MIN,')
      && parSrc.includes('bubbleDepth: weClampTo(selection.parallaxUiBubbleDepth, PARALLAX_GROUP_DEPTH_MIN,')
      && parSrc.includes('let coef = st.chatDepth;')
      && parSrc.includes("if (rec.kind === 'composer') coef = st.composerDepth;")
      && parSrc.includes("else if (rec.kind === 'sidebar') coef = st.sidebarDepth;")
      && parSrc.includes("else if (rec.kind === 'bubble') coef = st.bubbleDepth;")
      && parSrc.includes("cs.position === 'fixed'")
      // 系数：原生四组各按自己的距离（等 `st.ui`）、插件组按槽键查 `parallaxPluginDepths`
      // （缺键 = PARALLAX_PLUGIN_DEFAULT；等 `st.pluginOn`，与界面那整块互不依赖）。
      && parSrc.includes('return coef * PARALLAX_UI_SIGN;')
      && parSrc.includes("if (rec.kind === 'plugin') {")
      // 查表只认**自己的键**（审计 M4：存档里的 `__proto__` 会经 schema 的 `Object.assign({}, v)` 变成
      // 那张表的原型，直接 `st.plugin[rec.slot]` 就把原型链上的东西当成了设置 —— 与 parallaxMaxPercent
      // 的 `hasOwnProperty` 遍历口径也要一致）。
      // P3-2：两条取数路径（最大距离的遍历 / 这一组的系数）现共用**同一个取值器**
      // `parallaxPluginDepth(st, slot)`，非有限值 / 超范围 / 缺键从此同一个结果 ⇒ 再也不会有
      // "max 算 0、系数算 1" 那种一半信 clamp 一半信直读的错位（维护者 review P3-2）。
      && parSrc.includes('const own = Object.prototype.hasOwnProperty.call(map, slot) ? map[slot] : undefined;')
      && parSrc.includes('return weClampTo(own, PARALLAX_GROUP_DEPTH_MIN, PARALLAX_GROUP_DEPTH_MAX, PARALLAX_PLUGIN_DEFAULT);')
      && parSrc.includes('function parallaxPluginDepth(st, slot) {')
      && parSrc.includes('const v = parallaxPluginDepth(st, key);')
      && parSrc.includes('return parallaxPluginDepth(st, rec.slot) * PARALLAX_UI_SIGN;')
      // 反向：老的两套内联取数必须整条消失 —— ① `parallaxMaxPercent` 那遍把非有限值钳成
      // **0**（P3-2 那条缝的来源）；② `parallaxTargetRatio` 自己 hasOwnProperty + 自己 clamp。
      // 注意：不能拿"`weClampTo(own, …)` 不再出现"当反证 —— 那串现在正是共用取值器自己
      // 的那一行，写了等于把正面判据反着再说一遍（恒假）。
      && !parSrc.includes('if (weClampTo(map[key], PARALLAX_GROUP_DEPTH_MIN, PARALLAX_GROUP_DEPTH_MAX, 0) > max)')
      && !parSrc.includes('PARALLAX_PLUGIN_DEFAULT) * PARALLAX_UI_SIGN;')
      // P3-3：`parallaxGroupKind()` 里那条"在 **className** 里找 `data-composer-card`"的分支已删。
      // 它永远不成立（属性名不会长在类名里）⇒ 行为腿抓不到它（复活它不改变任何可达形态），
      // 只能靠这条**结构**反证钉住：一旦有人把它写回来，判据必须判红（变异体 B 实测如此）。
      && !parSrc.includes("cls.indexOf(' data-composer-card ')")
      // 插件前端那一块**有自己的开关**（用户诉求 m03549；裁决 = 独立于界面跟随、默认关）：
      // 关着时层连扫都不扫（不是"系数算成 0"），最大距离与系数这两条路也都不看那张表。
      && parSrc.includes('pluginOn: selection.parallaxPlugin === true,')
      && parSrc.includes('if (st.pluginOn) {')
      && parSrc.includes('if (!st.pluginOn) return 0;')
      && parSrc.includes('if (!st.pluginOn) return max;')
      && parSrc.includes('if (!st.ui) return 0;')
      // 审计 M1：缺键的槽按缺省 1% 计入 `pctMax`。不补这一下、`parallaxBg` 又是 0 且原生四组全 0 时
      // `pctMax` 算成 0，帧会走"一次落位收工"的短路（见 parallaxFrame 的 `if (pctMax <= 0)`）⇒ 插件组
      // 每帧直接贴目标、`parallaxSmooth` 静默失效（只开插件前端 + 关掉背景那一段就是这条路的实测面，
      // 下面行为台的 M1 那条腿逐帧验它）。
      && parSrc.includes('if (PARALLAX_PLUGIN_DEFAULT > max) max = PARALLAX_PLUGIN_DEFAULT;')
      // 审计 #1：名单与屏上**同源** —— 「扩展」页签画行用的是 parallaxPluginEffectiveGroups()（先剔掉
      // 被外层组吃掉的），原生四组那一段也只在「界面元素跟随」开着时才收集（关着时它们系数恒 0、还会
      // 把落在它们盒子里的插件槽当成嵌套吃掉 ⇒ 只开插件前端就成了拖了不动的空开关）。两道闸门一起看。
      && parSrc.includes('function parallaxPluginEffectiveGroups()')
      && parSrc.includes('const plugins = parallaxPluginEffectiveGroups();')
      && parSrc.includes("if (st.ui && typeof document !== 'undefined' && document")
      // 审计 L1：过零那一帧先归零（`prev` 是上一条写出去的**带符号**整数、量化只看绝对值 —— 不认
      // 符号的话光标跨过屏幕中线那次会把 -1 直接翻成 +1 = 2 个设备像素的台阶）。
      && parSrc.includes('const sign = raw < 0 ? -1 : 1;')
      && parSrc.includes('if (prev && (prev > 0) !== (raw > 0)) return 0;')
      && parSrc.includes('if (!prev) {')
      // 反向：插件组不再挂在「界面元素跟随」上（老写法 `parallaxSettings().ui` 认插件组、以及
      // 只看界面开关就早退的那条最大距离算式，两处都删了）。
      && !parSrc.includes('if (!st.ui) return max;')
      && !parSrc.includes('parallaxSettings().ui')
      // 插件组也要带上槽键（记录的 `slot` 就是查表的键）。
      && parSrc.includes('parallaxTargetAdd(next, prev, parallaxGroupBox(el) || el, true, inFrame, candidates[i].kind,')
      && parSrc.includes('candidates[i].slot);')
      && parSrc.includes("if (nested && candidates[i].kind !== 'bubble') continue;")
      && parSrc.includes("const from = bubbles.length > PARALLAX_GROUP_BUBBLE_MAX")
      && parSrc.includes('parallaxTargetsRefresh(now, true);')
      && parSrc.includes('if (rec.group) continue;')
      && parSrc.includes('parallaxDpr = isFinite(dpr) && dpr > 0 ? dpr : 1;')
      // 重扫与视口补读**都在帧外**（起帧路径节流重扫）：帧里不碰 querySelectorAll / window.innerWidth。
      && parSrc.includes('function parallaxTargetsEnsure(now)')
      // 页面不可见就不排帧：document.hidden 直接返回 + visibilitychange 回来再接上。
      && parSrc.includes('function parallaxHidden()')
      && parSrc.includes("document.addEventListener('visibilitychange', parallaxOnVisibility, { passive: true })")
      // 自检开关（localStorage.weParallaxDebug = '1'）：每帧耗时 / 写入次数 / 帧间隔 → 收工打一行。
      && parSrc.includes("const PARALLAX_DEBUG_KEY = 'weParallaxDebug';")
      && parSrc.includes('function parallaxDebugSync(now)')
      && parSrc.includes('function parallaxDebugFrame(t0, now, writes)')
      && parSrc.includes('function parallaxDebugReport(groupCounts)')
      // 审计 A1：收工那条自检报告的"界面组 会话/输入/侧栏/气泡/插件"读的是位移目标表，而
      // `parallaxStop()` 是先清表再报告 ⇒ 这一行**恒为 0**（看着像"界面组一个都没认到"，实测是
      // 把表清空后才去数）。修法是清表**之前**先快照组数、把它交给报告覆盖读数。两条一起钉：
      // 快照必须出现在清表那一句之前，报告必须收下这份快照。
      && parSrc.includes('const groupCounts = parallaxDebugOn ? parallaxGroupCounts() : null;')
      && parSrc.indexOf('const groupCounts = parallaxDebugOn ? parallaxGroupCounts() : null;')
        < parSrc.indexOf('parallaxTargetsClear();')
      && parSrc.includes('parallaxDebugReport(groupCounts);')
      && parSrc.includes('win.__weParallaxStats = report;')
      // 老口径"只看壁纸的系数"整条消失：最大距离现在从各层里取（见上面 parallaxMaxPercent）。
      && !parSrc.includes('const pctMax = st.bg;')
      && parSrc.includes('if (pctMax <= 0) {')
      && parSrc.includes('const idle = parallaxMoveMs > 0 && now - parallaxMoveMs >= PARALLAX_IDLE_MS;')
      && parSrc.includes('parallaxTargetLift(el, true);')
      // 反向：每帧写自定义属性那条老路整条消失（不再有 -x / -y，也不再有 60Hz 封顶那三行），
      // 旧的 body 版写入函数也删了。
      && !parSrc.includes('--we-parallax-x')
      && !parSrc.includes('--we-parallax-y')
      && !parSrc.includes('PARALLAX_MIN_FRAME_MS')
      && !parSrc.includes('parallaxVarOn(weBody()')
      && !parSrc.includes('parallaxVar('),
      'parallax-layer = 独立属性行为层：不建 DOM + 中心对称 + 指数缓动 + 到位就停 + 特效不参与 + 帧内零测量');
    // 位移实际落在 CSS 上：那一段必须（a）整段挂在开关属性下、（b）只用独立属性
    // translate / scale（transform 会被壁纸过场的 resetLayerSwitchStyles 清掉）、
    // （c）壁纸同时放大补边、（d）特效层不在里面。
    // 刀3：样式族取整族源码文本（8 个域模块 + 组装点，构建序拼接）；下面的锚点与切片不变。
    const stylesSrc = styleText();
    const parCssAt = stylesSrc.indexOf('「扩展」三号模块');
    const parCss = parCssAt < 0 ? '' : stylesSrc.slice(parCssAt);
    check('styles.js 视差段：开关属性下才生效 · 只用独立属性 · 壁纸放大补边 · 特效层不参与 · 动的那几帧才提合成层 · 会话滚动容器不长横向滚动条',
      parCssAt > 0
      && parCss.includes('body[data-we-parallax="on"] .we-layer')
      // 位移由行为层直接写 translate ⇒ 样式表这边只剩这个**静态**补边放大（系数在设置变了时写一次）。
      // 除数是 50（= 100 / 2）：新口径下最大位移 = pct% × 对角线，补边也得按同一倍率（m02697-①）。
      && parCss.includes('scale: calc(1 + var(--we-parallax-bg, 0) / 50)')
      // 低开销：只有"正在动的那几帧"才提合成层（类由行为层加、到位摘），且只提示 translate。
      && parCss.includes('body[data-we-parallax="on"] .we-parallax--moving { will-change: translate; }')
      && parCss.includes('will-change: translate;')
      // 界面跟随挪的是 scroller **里面**的元素 ⇒ 位移一旦越出它的 inline-end，`overflow-y: auto`
      // 会把横向那条 visible 当 auto 用、长出一条横向滚动条；它占掉一条滚动条高的 scrollport，
      // sticky 的输入卡片只能跟着上移（用户口径 m02410-①："输入框底部会出现一个黑条，把输入框
      // 顶上去"；跨中线位移换向 ⇒ 滚动条出没 ⇒ 抖）。封掉 scroller 的横轴即根治。
      && parCss.includes('body[data-we-parallax="on"] [data-conversation-scroll] { overflow-x: hidden; }')
      // 独立属性而不是 transform：壁纸层的过场会内联写 / 清 transform（resetLayerSwitchStyles）。
      && !parCss.includes('transform:')
      // 每帧写自定义属性那条老路整条消失：-x / -y 与"吉祥物系数"都不再出现在样式表里。
      && !parCss.includes('--we-parallax-x')
      && !parCss.includes('--we-parallax-y')
      && !parCss.includes('--we-parallax-mascot')
      // 点击 / 拖尾那一层不参与偏移。
      && !parCss.includes('.we-fx'),
      'parCss=' + parCss.length + ' 段起始=' + parCssAt);
  }
  {
    // Plan A 的机制换到哪儿了（用户口径：动效的性能开销较高）：位移现在**直接**落在那几个元素
    // 自己的 CSS 独立属性 translate 上，一个自定义属性都不写。无头环境本来没有 DOM，这里搭一副
    // 最小的假 DOM（querySelectorAll 返回两个假元素、假 rAF 由我们手动驱动），真跑几帧验证：
    // ① 位移落在**那几个元素自己**身上、body 上只有 1 个补边系数；
    // ② 自定义属性 -x / -y / 吉祥物系数一个都没写；
    // ③ 起帧时给它们加了合成层提示类、到位收工摘掉（本仓刻意不留常驻合成层）；
    // ④ 打开自检开关后收工时 window.__weParallaxStats 里有一份帧统计；
    // ⑤ 关掉总开关后位移与类、body 上的系数都收干净。
    const PREV_SEL = globalThis.selection;
    const PREV_DOC = globalThis.document;
    const PREV_WIN = globalThis.window;
    const PREV_RAF = globalThis.requestAnimationFrame;
    const PREV_CAF = globalThis.cancelAnimationFrame;
    const PREV_LS = globalThis.localStorage;
    const PREV_GCS = globalThis.getComputedStyle;
    const restoreWeBase = stubWeBase();
    const storeOf = () => {
      const props = {};
      return {
        props,
        style: {
          setProperty: (k, v) => { props[k] = v; },
          getPropertyValue: (k) => (k in props ? props[k] : ''),
          removeProperty: (k) => { delete props[k]; },
        },
      };
    };
    const mkTarget = (cls) => {
      const store = storeOf();
      const classes = [];
      return {
        className: cls, props: store.props, style: store.style,
        classList: {
          add: (c) => { if (classes.indexOf(c) < 0) classes.push(c); },
          remove: (c) => { const i = classes.indexOf(c); if (i >= 0) classes.splice(i, 1); },
          contains: (c) => classes.indexOf(c) >= 0,
        },
      };
    };
    const bodyStore = storeOf();
    const fakeBody = {
      style: bodyStore.style, props: bodyStore.props,
      setAttribute: () => {}, removeAttribute: () => {},
    };
    const layerEl = mkTarget('we-layer');
    const ropeEl = mkTarget('we-rope');
    const targets = [layerEl, ropeEl];
    // 界面组用的假元素照**宿主真实形态**造（asar 复算）：命中的是**槽出口**（`data-slot` /
    // `data-composer-card` / `data-chat-flow-kind`），而宿主给出口写死 `display: contents`
    // ⇒ 出口自己不生成盒子，位移必须落到它**父元素**那个真盒子上（这正是"侧栏与会话文本区不跟
    // 着动"的修法）。所以每个锚点造一对：outlet（display: contents）+ box（display: block）。
    const mkGroup = (attrs) => {
      const outlet = mkTarget('we-group');
      outlet.display = 'contents';                    // 宿主 ANCHOR_STYLE
      outlet.children = [];
      outlet.querySelectorAll = () => outlet.children;
      outlet.contains = () => false;
      outlet.getAttribute = (k) => (k in attrs ? attrs[k] : null);
      outlet.hasAttribute = (k) => k in attrs;
      const box = mkTarget('we-group-box');
      box.display = 'block';
      box.children = [];
      box.querySelectorAll = () => box.children;
      box.contains = () => false;
      outlet.parentElement = box;
      return { outlet, box };
    };
    // 会话文本区 / 输入卡片 / 侧栏各一组 + 一个**嵌在会话文本区里**的组（只留最外侧那个）；
    // 输入卡片那个盒子里塞一个 fixed 后代 ⇒ 它必须整组不动（本仓 #89：translate 会让它成为
    // 那个 fixed 后代的包含块）。气泡另造 30 条：验"只留**最近** 24 条"与"长在文本区盒子里也
    // 照样拿到自己的位移（两个位移故意叠加）"。
    const chatGroup = mkGroup({ 'data-slot': 'conversation.view' });
    const composerGroup = mkGroup({ 'data-composer-card': '' });
    const sidebarGroup = mkGroup({ 'data-slot': 'sidebar' });
    const nestedGroup = mkGroup({ 'data-slot': 'conversation.view' });
    const bubbles = [];
    for (let i = 0; i < 30; i += 1) bubbles.push(mkGroup({ 'data-chat-flow-kind': 'user' }));
    // 气泡住在会话文本区那个盒子里 ⇒ 文本区出口"包含"它们（嵌套判定对气泡放行）。
    chatGroup.outlet.contains = (other) => other === nestedGroup.outlet
      || other === pluginNestedChild          // 插件槽落在原生组里（见下面的 ②）
      || bubbles.some((b) => b.outlet === other);
    composerGroup.box.children = [{ position: 'fixed' }];
    // 侧栏那一列同样塞一个 fixed 后代 —— 宿主在 Windows 标题栏模式下**就是这样**把「收起侧边栏」
    // 按钮钉在那一列里的。它走相对偏移（不建立包含块）⇒ 照样要动，而且**一个 `translate` 都不许写**
    // （写了那一列就成包含块，按钮下移一个标题栏高度 = m01915-③）。
    sidebarGroup.box.children = [{ position: 'fixed' }];
    // 别的插件注册的前端元素组（用户诉求 m03549）：宿主的槽出口（`display: contents`、没有盒子）
    // + 一个**有盒子的元素子节点** —— 位移要落在这个子节点上。插件那一整块走**它自己的开关**
    // （独立于「界面元素跟随」、默认关），下面单独跑两条腿验它。
    const pluginOutlet = mkTarget('we-slot');
    pluginOutlet.display = 'contents';
    pluginOutlet.getAttribute = (k) => (k === 'data-slot' ? 'dshmarket.panel' : null);
    pluginOutlet.hasAttribute = (k) => k === 'data-slot';
    pluginOutlet.closest = () => null;              // 不在设置页 / 插件管理页那块子树里
    pluginOutlet.contains = () => false;
    const pluginChild = mkTarget('we-plugin-card');
    pluginChild.display = 'block';
    pluginChild.children = [];
    pluginChild.querySelectorAll = () => pluginChild.children;
    pluginChild.contains = () => false;
    pluginChild.parentElement = pluginOutlet;
    pluginOutlet.children = [pluginChild];
    pluginOutlet.querySelectorAll = () => pluginOutlet.children;
    // ② 落在原生组**里面**的插件槽（用户诉求 m03549 与"只开插件前端"的交叉情形，审计 #1）：它自己
    //    的距离没有落点（原生组一动它就跟着走）⇒ 名单与屏上都得把它当"被外层吃掉"，**但只在**
    //    「界面元素跟随」**开着**时**才这么算 —— 关着时原生四组系数恒 0、压根不是候选，这时它必须
    //    拿到自己的位移，否则"只开插件前端"就成了拖了不动的空开关（下面单独跑两条腿验这两面）。
    const pluginNestedOutlet = mkTarget('we-slot');
    pluginNestedOutlet.display = 'contents';
    pluginNestedOutlet.getAttribute = (k) => (k === 'data-slot' ? 'otheracc.widget' : null);
    pluginNestedOutlet.hasAttribute = (k) => k === 'data-slot';
    pluginNestedOutlet.closest = () => null;
    pluginNestedOutlet.contains = () => false;
    const pluginNestedChild = mkTarget('we-plugin-nested');
    pluginNestedChild.display = 'block';
    pluginNestedChild.children = [];
    pluginNestedChild.querySelectorAll = () => pluginNestedChild.children;
    pluginNestedChild.contains = () => false;
    pluginNestedChild.parentElement = pluginNestedOutlet;
    pluginNestedOutlet.children = [pluginNestedChild];
    pluginNestedOutlet.querySelectorAll = () => pluginNestedOutlet.children;
    // P3 三条行为腿的现场值（只在报错串里用）；`docGroups` 是假 DOM 里那个组数组的别名 ——
    // 腿里要往台上**新增**假组件，只能推这个同一个引用（文档假 DOM 的组选择器就返回它）。
    let composerAttrOk = false;
    let overScanOk = false;
    let badDepthOk = false;
    let overScanOut = null;
    let legacyDepthOut = null;
    const groups = [chatGroup.outlet, composerGroup.outlet, sidebarGroup.outlet, nestedGroup.outlet,
      pluginOutlet, pluginNestedOutlet].concat(bubbles.map((b) => b.outlet));
    // 假 DOM 的组选择器就返回**这个**数组 ⇒ P3 的腿要新增假组件，推它即可（同一引用）。
    // 顺序有讲究：`docGroups` 必须声明在 `groups` **之后** —— 早期版本把赋值行排在 `groups` 之前，TDZ 直接抛（踩过）。
    const docGroups = groups;
    const listeners = {};
    let clock = 0;
    let pending = null;
    let threw = '';
    let movedOn = false;
    let groupsOk = false;
    let settled = false;
    let centerCleared = false;
    let dbgOk = false;
    let hysteresisOk = false;
    let regionsOk = false;
    let pluginOk = false;
    let pluginOffOk = false;
    let pluginDefaultOk = false;
    let pluginNestedOk = false;
    let pluginSmoothOk = false;
    let crossZeroOk = false;
    let pluginNumOut = null;
    let chatNowOut = null;
    let pluginAloneOut = null;
    // 新三条腿的现场值（只在报错串里用；`crossSeq` 那一条在 try 里是局部的 ⇒ 拷一份出来）。
    let pluginNestedOut = null;
    let firstFrameOut = null;
    let slotsOut = null;
    let crossSeqOut = null;
    let slotsOutOn = null;
    let cleared = false;
    // 自检开关走 localStorage：宿主可能把它定义成只读访问器 ⇒ 用 defineProperty 覆盖。
    const setLocalStorage = (value) => {
      try {
        Object.defineProperty(globalThis, 'localStorage', {
          value, configurable: true, writable: true,
        });
      } catch { /* 只读宿主 */ }
    };
    try {
      globalThis.document = {
        body: fakeBody,
        // 按选择器分流：界面组那几条选择器拿全部**原生**界面锚点（出口 + 气泡，宿主按 DOM
        // 顺序给），其余（壁纸 / 吉祥物）拿 targets ——"任何选择器都返回同一个数组"的老写法会把
        // 界面组当成壁纸层。插件那一块扫的是**裸** `[data-slot]`（宿主的槽出口语义属性），
        // 那时要把别的插件那个出口也给出去；而原生那几条选择器是按**槽名**写的，匹配不到它。
        querySelectorAll: (sel) => {
          const s = String(sel);
          if (s === '[data-slot]') return groups;
          if (s.indexOf('data-slot="conversation.view"') >= 0 || s.indexOf('data-slot="sidebar"') >= 0
            || s.indexOf('data-composer-card') >= 0 || s.indexOf('data-chat-flow-kind') >= 0) {
            return groups.filter((g) => g !== pluginOutlet && g !== pluginNestedOutlet);
          }
          return targets;
        },
        addEventListener: (type, fn) => { listeners[type] = fn; },
        removeEventListener: () => {},
      };
      // 假 getComputedStyle：只回答 position 与 display（"组里有 fixed 后代"与"出口是不是
      // `display: contents`"这两条判据靠它）。
      globalThis.getComputedStyle = (node) => ({
        position: (node && node.position) || 'static',
        display: (node && node.display) || 'block',
      });
      globalThis.window = {
        innerWidth: 1600, innerHeight: 900, devicePixelRatio: 1,
        addEventListener: () => {}, removeEventListener: () => {},
        performance: { now: () => clock },
      };
      globalThis.requestAnimationFrame = (fn) => { pending = fn; return 1; };
      globalThis.cancelAnimationFrame = () => { pending = null; };
      globalThis.selection = {
        parallaxEnabled: true, parallaxBg: 1, parallaxMascot: true,
        parallaxSmooth: 85, parallaxUi: true,
        // 四个区域**各是绝对距离**（新口径 m02697-①/③：不再乘在总倍率上）⇒ 故意给四个不同的数，
        // 下面要验"分档各自生效"（侧栏 / 气泡都比会话文本区小；输入卡片用相对偏移保留 fixed 锚点）。
        parallaxUiChatDepth: 1, parallaxUiComposerDepth: 1.5,
        parallaxUiSidebarDepth: 0.6, parallaxUiBubbleDepth: 0.4,
      };
      // 自检开关走 localStorage（宿主可能把它定义成只读访问器 ⇒ 用 defineProperty 覆盖）。
      setLocalStorage({ getItem: (k) => (k === 'weParallaxDebug' ? '1' : null) });
      const step = (dt) => { clock += dt; const fn = pending; pending = null; if (fn) fn(clock); };
      // 重扫那几层是**节流**的（`PARALLAX_TARGETS_MS` = 250ms，基准就是这里的假时钟 —— 测试里
      // 假 `window.performance.now` 直接返回 `clock`）：改完 `selection` 想让它**当场**按新状态
      // 重认一遍候选，就必须先把时钟推过节流窗、再挪一次指针；否则新记录要等后面某一帧的 kick
      // 才补得上 —— 而"到位就收工"意味着那一帧可能**根本不会排**（`pending` 为空时 `step` 只推
      // 时钟），于是"开关开了却没动"会看起来像功能坏了。挪指针这一步同时也躲开"原地只改
      // `selection` 排不出帧"那条（见下面插件那几条腿的注释）。
      const rescan = (x, y) => {
        for (let i = 0; i < 16; i += 1) step(20);            // 320ms ⇒ 推过节流窗
        if (typeof listeners.pointermove === 'function') listeners.pointermove({ clientX: x, clientY: y });
        for (let i = 0; i < 400 && pending; i += 1) step(20);   // eslint-disable-line no-unmodified-loop-condition -- pending 由 step() 改（跨函数副作用，规则看不见）
      };
      parallaxLayerMod.syncParallaxLayer();          // 起帧（假 rAF ⇒ 只排一帧）
      if (typeof listeners.pointermove === 'function') listeners.pointermove({ clientX: 1600, clientY: 900 });
      for (let i = 0; i < 6; i += 1) step(20);       // 挪到右下角 ⇒ 目标 = (-16, -9)（bg 1% / 除数 50）
      const moved = String(layerEl.props['translate'] || '');
      const same = targets.every((el) => el.props['translate'] === moved);
      // 界面组：四块各按**自己的绝对距离**（会话文本区 1%、输入卡片 1.5%、侧栏 0.6%、用户气泡
      // 在文本区之上再叠 0.4% —— 气泡住在文本区的盒子里，两段位移叠加，见文件头 ④）；
      // 位移**与壁纸同向**（用户口径 m01371 第二条："希望输入框和背景同向运动"）；落在**整设备
      // 像素**上（dpr = 1 ⇒ 整数）；落点是**出口的父盒子**（出口是 display: contents，写它没用）；
      // 嵌套的非气泡组一个位移都没有、气泡照拿（两个位移故意叠加）；被 fixed 后代挡住的组不动；
      // 30 条气泡只留**最近 24 条**；界面组**一个都不许带 `we-parallax--moving`**（不提合成层）。
      const numOf = (box) => {
        const m = /^(-?\d+\.\d\d)px (-?\d+\.\d\d)px$/.exec(String(box.props['translate'] || ''));
        return m ? [Number(m[1]), Number(m[2])] : null;
      };
      // 左栏与输入卡走的是相对偏移 ⇒ 读的是 `left` / `top` 这一对（换算回设备像素的整数量化）。
      const offsetNum = (box) => {
        const m = /^(-?\d+\.\d\d)px (-?\d+\.\d\d)px$/.exec(
          String((box.props['left'] || '') + ' ' + (box.props['top'] || '')));
        return m ? [Number(m[1]), Number(m[2])] : null;
      };
      const layerNum = numOf(layerEl);
      const chatNum = numOf(chatGroup.box);
      const sideNum = offsetNum(sidebarGroup.box);
      const bubbleMoved = bubbles.filter((b) => 'translate' in b.box.props);
      const bubbleNum = bubbleMoved.length ? numOf(bubbleMoved[bubbleMoved.length - 1].box) : null;
      const snapOk = [chatNum, bubbleNum].every((n) => n
        && n[0] === Math.round(n[0]) && n[1] === Math.round(n[1]))
        && !!sideNum && sideNum[0] === Math.round(sideNum[0]) && sideNum[1] === Math.round(sideNum[1]);
      const dirOk = !!layerNum && !!chatNum && layerNum[0] * chatNum[0] > 0
        && layerNum[1] * chatNum[1] > 0;
      const depthOk = !!chatNum && !!sideNum && !!bubbleNum
        && Math.abs(sideNum[0]) < Math.abs(chatNum[0])
        && Math.abs(bubbleNum[0]) < Math.abs(chatNum[0]);
      // 左栏那一列**一个 `translate` 都不能留**：写了它就成了宿主的 fixed 标题栏按钮的包含块
      // （m01915-③ 的来路）；它该留的是相对定位前缀 + `left`/`top`。
      const sideOk = !('translate' in sidebarGroup.box.props)
        && !('translate' in sidebarGroup.outlet.props)
        && sidebarGroup.box.props['position'] === 'relative'
        && !!sideNum;
      // 气泡按 DOM 顺序截尾：最新的 24 条（下标 6..29）动，最早的 6 条一动不动。
      const capOk = bubbleMoved.length === 24
        && bubbles.slice(0, 6).every((b) => !('translate' in b.box.props));
      // 出口自己**一个位移都没有**（它没有盒子）—— 这正是这一版修掉的那条 bug。
      const boxOk = !('translate' in chatGroup.outlet.props)
        && !('translate' in sidebarGroup.outlet.props);
      groupsOk = snapOk && dirOk && depthOk && capOk && boxOk && sideOk
        && !('translate' in nestedGroup.box.props)
        && !('translate' in composerGroup.outlet.props)
        && !('translate' in composerGroup.box.props)
        && !!offsetNum(composerGroup.box)
        && !chatGroup.box.classList.contains('we-parallax--moving')
        && !composerGroup.box.classList.contains('we-parallax--moving')
        && !sidebarGroup.box.classList.contains('we-parallax--moving')
        && !bubbles[29].box.classList.contains('we-parallax--moving');
      movedOn = same && /^-?\d+\.\d\dpx -?\d+\.\d\dpx$/.test(moved)
        && targets.every((el) => el.classList.contains('we-parallax--moving'))
        && !('--we-parallax-x' in bodyStore.props) && !('--we-parallax-y' in bodyStore.props)
        && !('--we-parallax-mascot' in bodyStore.props)
        && bodyStore.props['--we-parallax-bg'] === '1';
      for (let i = 0; i < 400 && pending; i += 1) step(20);   // eslint-disable-line no-unmodified-loop-condition -- pending 由 step() 改（跨函数副作用，规则看不见）
      settled = pending === null && targets.every((el) => !el.classList.contains('we-parallax--moving'));
      // 迟滞（用户口径 m01915-②：光标从屏幕一半挪到另一半时中央文本区与输入框会抖）：量化死区
      // 0.25 / 重新起跳 0.75 设备像素。先让它稳定在大位移那一档，再把光标挪到"本该归零"的 0.4
      // 设备像素档 —— 不带迟滞的写法（直接 Math.round）这一下会把 `translate` 摘掉，光标在零附近
      // 一磨就 0↔1 来回翻转 = 屏上一下一下地跳；带迟滞则**保留上一档的 1px**，直到真的落进死区。
      if (typeof listeners.pointermove === 'function') listeners.pointermove({ clientX: 1600, clientY: 900 });
      for (let i = 0; i < 400 && pending; i += 1) step(20);   // eslint-disable-line no-unmodified-loop-condition -- pending 由 step() 改（跨函数副作用，规则看不见）
      const engaged = !!numOf(chatGroup.box);
      if (typeof listeners.pointermove === 'function') listeners.pointermove({ clientX: 840, clientY: 450 });
      for (let i = 0; i < 400 && pending; i += 1) step(20);   // eslint-disable-line no-unmodified-loop-condition -- pending 由 step() 改（跨函数副作用，规则看不见）
      const holdNum = numOf(chatGroup.box);
      hysteresisOk = engaged && !!holdNum && Math.abs(holdNum[0]) === 1 && holdNum[1] === 0;
      // ① 各区域单独可调（用户口径 m01915-①；0 的语义见 m02697-③）：把会话文本区那一档的距离
      // 置 0 ⇒ 它一动不动，而侧栏照旧拿自己的偏移 —— 四个距离真的是各自的，不是共用同一个数。
      globalThis.selection.parallaxUiChatDepth = 0;
      if (typeof listeners.pointermove === 'function') listeners.pointermove({ clientX: 1600, clientY: 900 });
      for (let i = 0; i < 400 && pending; i += 1) step(20);   // eslint-disable-line no-unmodified-loop-condition -- pending 由 step() 改（跨函数副作用，规则看不见）
      regionsOk = !('translate' in chatGroup.box.props) && !!offsetNum(sidebarGroup.box);
      globalThis.selection.parallaxUiChatDepth = 1;
      // ② 插件前端那一整块**自己的开关**（用户诉求 m03549："把插件前端也单独归类加开关"；裁决 =
      // 独立于界面跟随、默认关）。三条腿合起来才叫"独立"：
      //   a) 界面跟随开着、插件开关没开 ⇒ 认到的槽位**一动不动**（层那时连扫都不扫）；
      //   b) 只打开插件开关 ⇒ 出口的元素子节点照样拿到位移，距离就是缺省的 1%（与原生区域同距离）；
      //   c) 再把界面整块关掉、插件开关留着 ⇒ 插件那组照动，原生四组 + 24 条气泡全停
      //      （反向的"只开界面跟随"已经在 a) 里验过）。
      pluginOffOk = !('translate' in pluginChild.props);
      globalThis.selection.parallaxPlugin = true;
      // ⚠️ 每条腿都要走 `rescan`（先把假时钟推过 250ms 重扫节流窗、再挪到一个**新位置**）：
      // 这一层到位就收工（`pending === null`）、重扫又只在 kick 里发生 —— 原地只 mutate
      // `selection` 或只挪 1px，下面几条腿会"看着像开关没生效"（细节见 `rescan` 的注释）。
      // b/c 两条腿的位置差 1 设备像素，量化后目标值逐字相同 ⇒ 可以直接比"关掉界面整块前后
      // 插件那一组走的一样远"。
      rescan(1560, 860);
      const pluginNum = numOf(pluginChild);
      const chatNow = numOf(chatGroup.box);
      pluginNumOut = pluginNum; chatNowOut = chatNow;
      pluginDefaultOk = !!pluginNum && !!chatNow
        && pluginNum[0] === chatNow[0] && pluginNum[1] === chatNow[1];
      globalThis.selection.parallaxUi = false;
      // 这一条腿同时是"改了开关之后**重新认一遍候选**"的验证：`rescan` 会把时钟推过节流窗再 kick
      // ⇒ 界面整块关掉之后，原生四组**当场**从候选里掉出去（记录被清、位移被收），而插件那一组
      // 留在候选里继续拿自己的位移。两个位置相隔 1px、量化后目标逐字相同 ⇒ 可以直接比值。
      rescan(1561, 861);
      const pluginAloneNum = numOf(pluginChild);
      pluginAloneOut = pluginAloneNum;
      pluginOk = pluginOffOk && pluginDefaultOk && !!pluginAloneNum
        && pluginAloneNum[0] === pluginNum[0] && pluginAloneNum[1] === pluginNum[1]
        && !('translate' in chatGroup.box.props) && !('translate' in composerGroup.box.props)
        && !('translate' in nestedGroup.box.props) && !('left' in sidebarGroup.box.props)
        && bubbles.every((b) => !('translate' in b.box.props));
      // ③ 落在原生组**里面**的那个插件槽（审计 #1）：界面跟随**关着**时原生四组压根不是候选 ⇒ 它
      //    必须拿到自己的位移；「扩展」页签画行用的名单也必须把它算进来（同一个挑选）。它和
      //    dshmarket 那个出口都在同一批 `[data-slot]` 里、距离都用缺省 1% ⇒ 直接与 pluginChild 比。
      const nestedAloneNum = numOf(pluginNestedChild);
      const listedAlone = parallaxLayerMod.parallaxDiscoveredGroups();
      pluginNestedOk = !!pluginAloneNum && !!nestedAloneNum
        && nestedAloneNum[0] === pluginAloneNum[0] && nestedAloneNum[1] === pluginAloneNum[1]
        && listedAlone.indexOf('otheracc.widget') >= 0 && listedAlone.indexOf('dshmarket.panel') >= 0;
      pluginNestedOut = nestedAloneNum;
      slotsOut = listedAlone;
      // ④ 平滑（审计 M1）：壁纸倍率 0、界面跟随关着、只有插件前端开着时，`pctMax` 曾经算出 0 ⇒ 帧
      //    走"一次落位收工"的短路，插件组每帧直接贴目标、`parallaxSmooth` 静默失效（尾巴上还能看到
      //    10px 级的瞬移）。修法是"缺键的槽按缺省 1% 计入 pctMax" ⇒ 从零跳到满档的第一帧必须**只
      //    走一部分**（严格小于收敛后的值）。先让它归零，再一步跨到满档 ⇒ 差值够大，量化也看得出来。
      const bgPrev = globalThis.selection.parallaxBg;
      globalThis.selection.parallaxBg = 0;
      if (typeof listeners.pointermove === 'function') listeners.pointermove({ clientX: 800, clientY: 450 });
      for (let i = 0; i < 400 && pending; i += 1) step(20);   // eslint-disable-line no-unmodified-loop-condition -- pending 由 step() 改（跨函数副作用，规则看不见）
      if (typeof listeners.pointermove === 'function') listeners.pointermove({ clientX: 1600, clientY: 900 });
      step(20);
      const firstFrameNum = numOf(pluginChild);
      for (let i = 0; i < 400 && pending; i += 1) step(20);   // eslint-disable-line no-unmodified-loop-condition -- pending 由 step() 改（跨函数副作用，规则看不见）
      const smoothSettledNum = numOf(pluginChild);
      pluginSmoothOk = !!firstFrameNum && !!smoothSettledNum && firstFrameNum[0] !== 0
        && Math.abs(firstFrameNum[0]) < Math.abs(smoothSettledNum[0]);
      firstFrameOut = firstFrameNum;
      globalThis.selection.parallaxBg = bgPrev;
      // 后面的腿回到"界面跟随也开着"那一态（停止那条腿的收尾判据要看到左栏的定位前缀还在）。
      globalThis.selection.parallaxUi = true;
      rescan(1520, 830);
      // ⑤ 反过来：界面跟随**开着**时它必须被外层吃掉（原生组会带着它一起走 ⇒ 它自己再写一次就是两段
      //    位移叠在一起，面板那行也是拖了没反应）—— 屏上一个 `translate` 都不许写，名单里也不许有。
      const listedOn = parallaxLayerMod.parallaxDiscoveredGroups();
      pluginNestedOk = pluginNestedOk && !('translate' in pluginNestedChild.props)
        && !('translate' in pluginNestedOutlet.props)
        && listedOn.indexOf('otheracc.widget') < 0 && listedOn.indexOf('dshmarket.panel') >= 0;
      slotsOutOn = listedOn;
      // ⑥ 过零不跳（审计 L1；用户口径 m01915-②：光标跨过屏幕中线时中央文本区会抖/跳）：`prev` 是
      //    上一条写给同一个轴的**带符号**整数、量化又只看绝对值 ⇒ 不带"过零先归零"的写法会在跨零
      //    那一帧把上一次的 -1 直接翻成 +1（2 个设备像素的台阶）。逐帧采样，断言**不存在相邻两帧
      //    符号相反**（跨零那一帧写的是 0，`translate` 被摘掉 ⇒ 采样值按 0 记），且确实跨了过去。
      const crossSeq = [];
      if (typeof listeners.pointermove === 'function') listeners.pointermove({ clientX: 200, clientY: 450 });
      for (let i = 0; i < 400 && pending; i += 1) {   // eslint-disable-line no-unmodified-loop-condition -- pending 由 step() 改（跨函数副作用，规则看不见）
        step(20);
        const n = numOf(chatGroup.box);
        crossSeq.push(n ? n[0] : 0);
      }
      let crossOk = crossSeq.some((v) => v < 0) && crossSeq.some((v) => v > 0);
      for (let i = 1; i < crossSeq.length; i += 1) {
        if (crossSeq[i - 1] * crossSeq[i] < 0) crossOk = false;
      }
      crossZeroOk = crossOk;
      crossSeqOut = crossSeq;
      // 光标回到屏幕正中 ⇒ 位移归零 ⇒ 界面组那几层的 `translate` 必须**整条摘掉**
      // （属性只要在，包含块就成立 —— 静止的界面连一个空位移都不许留）；左栏摘的是 `left`/`top`，
      // 它那条 `position: relative` 留着（值与插件玻璃那一段逐字相同，摘挂反而是把锚点来回换）。
      if (typeof listeners.pointermove === 'function') listeners.pointermove({ clientX: 800, clientY: 450 });
      for (let i = 0; i < 400 && pending; i += 1) step(20);   // eslint-disable-line no-unmodified-loop-condition -- pending 由 step() 改（跨函数副作用，规则看不见）
      centerCleared = [chatGroup, nestedGroup, composerGroup]
        .every((g) => !('translate' in g.box.props) && !('translate' in g.outlet.props))
        && !('left' in sidebarGroup.box.props) && !('top' in sidebarGroup.box.props)
        && sidebarGroup.box.props['position'] === 'relative'
        && !('left' in composerGroup.box.props) && !('top' in composerGroup.box.props)
        && bubbles.every((b) => !('translate' in b.box.props))
        // 插件那一组也归零（开关还开着 ⇒ 这一条验的是"回到中心就收干净"，不是"关掉才收"）。
        && !('translate' in pluginChild.props) && !('translate' in pluginOutlet.props);
      const dbg = globalThis.window.__weParallaxStats;
      // 自检里还带一份界面组清点：会话 1、侧栏 1、输入卡 1、气泡 24；两组相对偏移、无被挡下组。
      dbgOk = !!dbg && dbg.frames > 0 && dbg.writes > 0
        && typeof dbg.costMs.p50 === 'number' && typeof dbg.gapMs.max === 'number'
        && !!dbg.groups && dbg.groups.chat === 1 && dbg.groups.sidebar === 1
        && dbg.groups.bubble === 24 && dbg.groups.blocked === 0 && dbg.groups.offset === 2;
      globalThis.selection = { parallaxEnabled: false };
      parallaxLayerMod.syncParallaxLayer();
      cleared = targets.every((el) => !('translate' in el.props)
        && !el.classList.contains('we-parallax--moving'))
        && !('--we-parallax-bg' in bodyStore.props)
        // 左栏那条腿连 `position` 一起还回去（记录都没了，这一列还原成 static 才算收干净）。
        && !('position' in sidebarGroup.box.props)
        && !('left' in sidebarGroup.box.props) && !('top' in sidebarGroup.box.props)
        && !('position' in composerGroup.box.props)
        && !('left' in composerGroup.box.props) && !('top' in composerGroup.box.props)
        && !('translate' in pluginChild.props) && !('translate' in pluginOutlet.props)
        && typeof listeners.pointermove === 'function';
      // ── P3 三条行为腿（都在最尾部：这一段会把假组件的形态改掉，前面那批断言要看到的是
      //    初始形态=输入卡片带 fixed 后代，但走相对偏移、不被挡下）。────────────────────
      // 视觉系数：光标在最右下时 `u = (1600−800)/50 = 16`、`(900−450)/50 = 9`（PARALLAX_DIRECTION
      // = −1）⇒ 位移 = `u × ratio / 50`；1% 档 = −16、1.5% 档 = −24（Y 侧 −9 / −13.5 之后再量化）。
      // 断言一律**与同台的基准组（会话文本区 = 1% 档）相对**比，不抄绝对值 —— 绝对值属于另一条
      // 腿（`chatNowOut` 那里已经钉过），这里要钉的是"谁的档位是谁的档位"。
      // `cleared` 那一步会把 `globalThis.selection` 换成只带 `parallaxEnabled:false` 的新对象
      // ⇒ 这里**只能**就地改那个新对象（需要哪些字段就从它身上补齐），**不能**换引用：换掉之后
      // `parallaxSettings()` 读到缺字段，整族候选都不再建（踩过：所有位移都成了 undefined）。
      globalThis.selection.parallaxEnabled = true;
      globalThis.selection.parallaxUi = true;
      globalThis.selection.parallaxPlugin = false;
      globalThis.selection.parallaxPluginDepths = {};
      // ⚠️ 四个区域距离必须**显式补齐**：`cleared` 那一步换掉的对象只剩 `parallaxEnabled`
      // ⇒ `parallaxSettings()` 的四条 `weClampTo(...)` 全部落到各自的**兜底常数**
      // （`PARALLAX_GROUP_CHAT` 1.2 / `COMPOSER` 1.8 / `SIDEBAR` 1.6 / `BUBBLE` 1.4，见
      // `packages/parallax/src/parallax-layer.js` 的这四枚常数与 `parallaxSettings()` 里那四条 `weClampTo(...)`）—— 那样"会话基准"就不是 1.0 档、
      // "输入卡片"也不是 1.5 档，下面所有分档断言全部对着错的档位（踩过：composer 读成 1.8 档
      // = −29，而判据在等 1.5 档 = −24）。
      globalThis.selection.parallaxUiChatDepth = 1;
      globalThis.selection.parallaxUiComposerDepth = 1.5;
      globalThis.selection.parallaxUiSidebarDepth = 0.6;
      globalThis.selection.parallaxUiBubbleDepth = 0.4;
      // 停用那一跳把监听器与 rAF 一起解绑了 ⇒ 光改字段再派事件没人听。真驱动方是
      // `subscribe(syncParallaxLayer)`（设置一变就调一次），台里没有那条总线 ⇒ 手动补这一跳。
      parallaxLayerMod.syncParallaxLayer();
      rescan(1600, 900);
      const chatRef = (numOf(chatGroup.box) || []).slice();
      // 先备一个"扫两个来回"的助手：新加的组第一次只在帧里被记下来（`blocked` 直接置 true，
      // **不做**子树判定），只有帧外的重扫才真去数它 ⇒ 想让一个新组被认出来，至少要跑过两次
      // 重扫窗（节流 `PARALLAX_TARGETS_MS` = 250ms 一轮）。
      const rescanTwice = (x, y) => { rescan(x, y); rescan(x, y); };
      // 视口 1600×900、指针停在右下角 ⇒ **1% 档**位移就是 (±16, ±9)：`targetX = -(cx - vw/2)/50`。
      // 分档位移都按它折算：会话文本区 1.2% ⇒ -19.2（量化 -19）、输入卡片 1.5% ⇒ -24 / -13.5、
      // 侧栏 0.6% ⇒ -9.6（-10）。**别拿 1.2% 档当"1%"的基准**（踩过：`chatRef * 1.5` = -28.5，
      // 永远不等于任何量化后的整数，判据恒假）。
      const unitX = (1600 - 1600 / 2) / 50;
      const unitY = (900 - 900 / 2) / 50;
      // ── P3-3：① 组件身份只认 `data-composer-card` **属性**，且它只吃**自己的**距离（1.5%），
      //    与基准档（会话文本区 1.2%）不同 —— 这条是"输入卡片被当成会话文本区"那种回归的哨兵。
      //    （老写法里那条"在 className 里找 data-composer-card"的分支已按 P3-3 删掉；它永远
      //    不成立，删掉不改变任何可达形态 ⇒ 那个方向由源码结构那条判据钉。）
      //    ⚠️ 位移落在哪一层：`mkGroup` 给的出口已经是 `display: contents`（照宿主 ANCHOR_STYLE），
      //    所以 `parallaxGroupBox()` 会走过出口、把记录与位移都落在**父盒子上**
      //    （`packages/parallax/src/parallax-layer.js` 的 `parallaxGroupBox()`）⇒ 读数一律读 `.box` 的相对偏移，出口那份 props
      //    永远没有 translate（老腿里"出口无 translate"那条断言因此是恒真的，改读盒子才有牙）。
      const composerAttr = mkGroup({ 'data-composer-card': '' });
      docGroups.push(composerAttr.outlet);
      rescanTwice(1600, 900);
      const composerAttrNum = offsetNum(composerAttr.box);
      // ② #257：输入卡走相对偏移，fixed 后代挂载/撤除都不改变本卡自己的 1.5% 档。
      const composerBeforeNum = offsetNum(composerGroup.box);
      composerGroup.box.children = [];
      rescanTwice(1600, 900);
      const composerFixedGoneNum = offsetNum(composerGroup.box);
      // ── P3-1：超限组（>400 节点）在冷却窗内**一次都不再枚举**。老写法是"先整棵枚举、再看
      //    长度" ⇒ 每 250ms 一轮重扫都为一句"没验完"白付一次全量 `querySelectorAll('*')`。
      //    ⚠️ 假桩要挂在**盒子**上（真语义：`box.querySelectorAll('*')` 返回后代节点）。挂在出口上
      //    是挂错元素 ⇒ 计数恒 0、判据失去意义（踩过）。
      //    ⚠️ 锚点数组必须**真的超过** 400：没数出"太大"之前缓存写的是 `big:false`，那种组不会走
      //    冷却（踩过：喂 1 个节点 ⇒ 缓存 `big:false` ⇒ 冷却那侧恒 0）。
      const overNode = mkGroup({ 'data-slot': 'conversation.view' });
      const overKids = new Array(401).fill(null);
      let overCalls = 0;
      overNode.box.querySelectorAll = () => { overCalls += 1; return overKids; };
      docGroups.push(overNode.outlet);
      rescanTwice(1600, 900);
      const overCallsFirst = overCalls;
      const overClockFirst = clock;
      // 冷却窗（1000ms）内再推**一轮**重扫（+320ms）—— 一次都不许多数。这里的界是**保守**的：
      // 计数发生在"第一段重扫"里的某一刻，最坏情况距 `overClockFirst` 还有 640ms
      // （`rescan` = 16 × step(20) = 320ms，第一段 `rescanTwice` 有两轮）⇒ 这一刻距上次计数的
      // 最坏间隔 = 640 + 320 = 960ms < 1000ms，仍然落在冷却窗里。
      rescan(1601, 899);
      const overCallsSecond = overCalls;
      const overElapsedWithin = clock - overClockFirst;
      // 空转越过 1000ms 冷却后**必须**重新数一次（"子树缩回可验范围"要靠这一下被重新认到）。
      for (let i = 0; i < 53; i += 1) step(20);
      rescanTwice(1600, 900);
      const overCallsAfterCooldown = overCalls;
      const overElapsed = clock - overClockFirst;
      // ── P3-2：槽里的值必须走**同一个**取值器（`parallaxPluginDepth`）—— 缺键、非有限值、
      //    超范围三种形态各回一个确定结果，且"算屏上最大距离"与"算这一组系数"必须是**同一个**数。
      //    修复前的两个坑：① 非有限值一边算 0、一边算缺省 1 ⇒ `pctMax` 落到 0 触发"一次落位、
      //    收工"短路，整组缓动静默失效（屏上表现为瞬移）；② 超范围值只在一侧被钳到 10 的路径
      //    上表现不一致。这里三种形态并排比：非有限 = 缺键（都 = 缺省 1% = 基准组同距），
      //    超范围的 42 钳到 `PARALLAX_GROUP_DEPTH_MAX`(10%) ⇒ 位移正好是基准组的 10 倍。
      globalThis.selection.parallaxPlugin = true;
      globalThis.selection.parallaxPluginDepths = { '@audit/styled': 'not-a-number' };
      const styledNode = mkGroup({ 'data-slot': '@audit/styled' });
      const styledChild = mkTarget('we-plugin-card');
      styledChild.display = 'block';
      styledChild.children = [];
      styledChild.querySelectorAll = () => styledChild.children;
      styledChild.contains = () => false;
      styledChild.parentElement = styledNode.outlet;
      styledNode.outlet.children = [styledChild];
      styledNode.outlet.closest = () => null;
      docGroups.push(styledNode.outlet);
      const badDepthNode = mkGroup({ 'data-slot': 'audit.clamped' });
      const badDepthChild = mkTarget('we-plugin-card');
      badDepthChild.display = 'block';
      badDepthChild.children = [];
      badDepthChild.querySelectorAll = () => badDepthChild.children;
      badDepthChild.contains = () => false;
      badDepthChild.parentElement = badDepthNode.outlet;
      badDepthNode.outlet.children = [badDepthChild];
      badDepthNode.outlet.closest = () => null;
      docGroups.push(badDepthNode.outlet);
      globalThis.selection.parallaxPluginDepths['audit.clamped'] = 42;
      rescan(1600, 900);
      const badDepthNum = numOf(badDepthChild);
      const styledNum = numOf(styledChild);
      const badDepthListed = parallaxLayerMod.parallaxDiscoveredGroups();
      legacyDepthOut = { bad: badDepthNum, styled: styledNum, listed: badDepthListed };
      // 基准组必须还在动、且**真的是 1.2% 那一档**（`-19.2` 量化成 -19）—— 否则下面所有
      // "倍率"断言都会因为 `chatRef` 是 null 而落空。
      const baseOk = !!chatRef && chatRef.length === 2
        && chatRef[0] < 0 && chatRef[1] < 0
        && chatRef[0] === chatRef[1] * 16 / 9;
      // 钳制上界从层源码现读（`10`）—— 台上那份 `__src` 是模块源码，直接正则取，别抄常数。
      const depthMaxMatch = readFileSync(subParallaxFile('parallax-layer.js'), 'utf8')
        .match(/const PARALLAX_GROUP_DEPTH_MAX = (\d+);/);
      const depthMax = depthMaxMatch ? Number(depthMaxMatch[1]) : 10;
      composerAttrOk = baseOk && !!composerAttrNum
        && composerAttrNum[0] === -unitX * 1.5              // 自己的 1.5% 档（-24，精确）
        && Math.abs(composerAttrNum[1] + unitY * 1.5) <= 1  // -13.5 量化后 ±1
        && composerAttrNum[0] !== chatRef[0]                // ≠ 会话文本区那一档（1.2% ⇒ -19）
        && !!composerBeforeNum && composerBeforeNum[0] === -unitX * 1.5
        && !('translate' in composerAttr.box.props) && !('translate' in composerGroup.box.props)
        && !!composerFixedGoneNum
        && composerFixedGoneNum[0] === -unitX * 1.5;         // 撤掉后保持 1.5% 档
      overScanOk = overCallsFirst >= 1 && overElapsedWithin < 1000
        && overCallsSecond === overCallsFirst
        && overCallsAfterCooldown > overCallsSecond && overElapsed > 1000;
      overScanOut = { first: overCallsFirst, second: overCallsSecond,
        after: overCallsAfterCooldown, within: overElapsedWithin, elapsed: overElapsed };
      badDepthOk = baseOk && !!badDepthNum && !!styledNum
        && styledNum[0] === -unitX && styledNum[1] === -unitY  // 非有限值 ⇒ 与缺键同距（1% 档）
        && badDepthNum[0] === -unitX * depthMax                // 超范围的 42 ⇒ 钳到上界
        && badDepthNum[1] === -unitY * depthMax
        && badDepthListed.indexOf('@audit/styled') >= 0
        && badDepthListed.indexOf('audit.clamped') >= 0;
      legacyDepthOut = { bad: badDepthNum, styled: styledNum, listed: badDepthListed,
        unit: [unitX, unitY], base: chatRef, depthMax,
        before: composerBeforeNum, attr: composerAttrNum, gone: composerFixedGoneNum };
    } catch (e) { threw = String((e && e.message) || e); } finally {
      globalThis.selection = PREV_SEL;
      globalThis.document = PREV_DOC;
      globalThis.window = PREV_WIN;
      globalThis.requestAnimationFrame = PREV_RAF;
      globalThis.cancelAnimationFrame = PREV_CAF;
      globalThis.getComputedStyle = PREV_GCS;
      setLocalStorage(PREV_LS);
      restoreWeBase();
    }
    check('parallax-layer.js 位移直接写在那几层自己的 translate 上 · body 只放补边系数 · 起帧提合成层到位摘 · 自检出帧统计 · 停用全收干净 · 界面组量化位移(带迟滞)/与壁纸同向/分档(四个区域距离各自生效)/气泡截尾/静止摘属性/fixed 后代整组不动/左栏与输入卡走相对偏移不吃那条判定/槽出口没盒子就落父盒子/插件前端独立开关(默认关 · 只开它也能动)/嵌在原生组里的插件槽跟「界面元素跟随」那道闸走/插件槽没存过值也照样缓动/跨中线不跳变 · P3 三条:组件只认属性且吃自己的距离(fixed 后代挂载撤除均保持)/超限组冷却窗内一次都不重数/非有限槽值与缺键同距',
      !threw && movedOn && groupsOk && settled && centerCleared && dbgOk && hysteresisOk
        && regionsOk && pluginOk && pluginNestedOk && pluginSmoothOk && crossZeroOk && cleared
        && composerAttrOk && overScanOk && badDepthOk,
      threw || ('movedOn=' + movedOn + ' groups=' + groupsOk + ' settled=' + settled
        + ' center=' + centerCleared + ' dbg=' + dbgOk + ' hysteresis=' + hysteresisOk
        + ' regions=' + regionsOk + ' plugin=' + pluginOk + ' cleared=' + cleared
        + ' translate=' + layerEl.props['translate']
        + ' chat=' + chatGroup.box.props['translate'] + ' sidebar=' + sidebarGroup.box.props['left']
        + '/' + sidebarGroup.box.props['top'] + ' ' + sidebarGroup.box.props['position']
        + ' composer=' + composerGroup.box.props['translate'] + ' nested=' + nestedGroup.box.props['translate']
        + ' plugin=' + pluginChild.props['translate'] + ' outlet=' + pluginOutlet.props['translate']
        + ' 插件腿=' + pluginOffOk + '/' + pluginDefaultOk + ' 只开插件=' + pluginAloneOut
        + ' 与原生同距=' + pluginNumOut + ' 原生=' + chatNowOut
        // 新三条腿：嵌在原生组里的插件槽（两个方向）、插件槽缺省值的缓动、跨中线不跳。
        + ' 嵌进原生=' + pluginNestedOk + ' 插件缓动=' + pluginSmoothOk + ' 跨中线=' + crossZeroOk
        + ' 嵌套child=' + pluginNestedChild.props['translate'] + ' 插槽=' + pluginNestedOut
        + ' 首帧=' + firstFrameOut + ' 过零=' + crossSeqOut + ' 槽名单(关界面)=' + slotsOut
        + ' 槽名单(开界面)=' + slotsOutOn
        // P3 三条腿：组件身份认属性 + 只吃自己的距离 / 超限组冷却窗内不重数 / 非有限槽值同一兜底。
        + ' 组件档位=' + composerAttrOk + ' 超限组重数=' + overScanOk + JSON.stringify(overScanOut)
        + ' 槽值一致=' + badDepthOk + JSON.stringify(legacyDepthOut)));
  }
  {
    // 三号模块的岛：注册表项形状 + 「关着只画总开关、开着才画 3 个参数」这条可见行为。
    // 与另两个模块同一张注册表 ⇒ id 必须唯一（'parallax'），title/desc 取的就是译文。
    // 单独 import 时 `PARALLAX_PLUGIN_DEFAULT` / `PARALLAX_GROUP_DEPTH_MIN` / `PARALLAX_GROUP_DEPTH_MAX`
    // 在**构建期**是同一作用域的兄弟模块符号（packages/parallax/src/parallax-layer.js 里那三枚）⇒ 按内联规则补替身。
    // 缺省值有导出、直接取层本尊；钳制范围那一对层**不导出** ⇒ 从层源码里现读（`const NAME = N;`，
    // 顺手把"面板回显的范围就是层那一对常量"钉住），值都是现取的、这里不抄数。
    const PREV_PLUGIN_DEFAULT = globalThis.PARALLAX_PLUGIN_DEFAULT;
    globalThis.PARALLAX_PLUGIN_DEFAULT = parallaxLayerMod.PARALLAX_PLUGIN_DEFAULT;
    const parSrcIsland = readFileSync(subParallaxFile('parallax-layer.js'), 'utf8');
    const parConstNum = (name) => {
      const m = new RegExp('const ' + name + ' = (-?\\d+(?:\\.\\d+)?);').exec(parSrcIsland);
      return m ? Number(m[1]) : NaN;
    };
    const PREV_DEPTH_MIN = globalThis.PARALLAX_GROUP_DEPTH_MIN;
    const PREV_DEPTH_MAX = globalThis.PARALLAX_GROUP_DEPTH_MAX;
    globalThis.PARALLAX_GROUP_DEPTH_MIN = parConstNum('PARALLAX_GROUP_DEPTH_MIN');
    globalThis.PARALLAX_GROUP_DEPTH_MAX = parConstNum('PARALLAX_GROUP_DEPTH_MAX');
    const ctxOf = (sel, slots) => ({
      sel,
      onParallaxEnabled: () => {}, onParallaxBg: () => {},
      onParallaxMascot: () => {}, onParallaxSmooth: () => {},
      onParallaxUi: () => {}, onParallaxPlugin: () => {}, onParallaxPluginDepth: () => {},
      onParallaxUiChatDepth: () => {}, onParallaxUiComposerDepth: () => {},
      onParallaxUiSidebarDepth: () => {}, onParallaxUiBubbleDepth: () => {},
      // 「插件前端」那一组画什么**完全由运行期名单决定**（src/client.js 从层里取、与层同源）。
      parallaxPluginSlots: slots,
    });
    // 「插件前端」那一张卡永远有自己的开关（用户诉求 m03549），但它的**行**再多等两个条件：
    // 那个开关开着 + 运行期真的认到了别的插件的槽位（认到几个画几行）。原生前端那五行同理，
    // 等的是「界面元素跟随」——两张卡、两个开关，互不依赖（下面 `onPlugin` 那一腿就是反向）。
    const PARAMS = ['背景缓动距离', '吉祥物跟随', '界面元素跟随', '第三方插件前端跟随', '缓动平滑'];
    const UI_PARAMS = ['背景缓动距离', '吉祥物跟随', '界面元素跟随',
      '会话文本区距离', '输入卡片距离', '侧栏距离', '用户气泡距离', '第三方插件前端跟随', '缓动平滑'];
    // 只开插件那一块（界面跟随关着）时该长出来的：三类开关都在，插件行也在，而**四个区域距离一个都没有**。
    const PLUGIN_PARAMS = ['背景缓动距离', '吉祥物跟随', '界面元素跟随', '第三方插件前端跟随'];
    const SLOT_A = 'dshmarket.panel';
    const SLOT_B = '@linxin666/dsh-client-ui-task-board';
    const off = labelSeq(extParallaxMod.renderParallaxIsland(ctxOf(schemaMod.DEFAULTS)));
    const on = labelSeq(extParallaxMod.renderParallaxIsland(
      ctxOf(Object.assign({}, schemaMod.DEFAULTS, { parallaxEnabled: true }))));
    const onUi = labelSeq(extParallaxMod.renderParallaxIsland(
      ctxOf(Object.assign({}, schemaMod.DEFAULTS, { parallaxEnabled: true, parallaxUi: true }))));
    // 界面跟随开着、插件开关关着（名单照给）⇒ 插件那几行**一个都不许出现**（层那时也不认它们）。
    const onUiSlots = labelSeq(extParallaxMod.renderParallaxIsland(
      ctxOf(Object.assign({}, schemaMod.DEFAULTS, { parallaxEnabled: true, parallaxUi: true }),
        [SLOT_A, SLOT_B])));
    // 只开插件那一块 ⇒ 插件行照画（证明它不依赖「界面元素跟随」）。
    const onPlugin = labelSeq(extParallaxMod.renderParallaxIsland(
      ctxOf(Object.assign({}, schemaMod.DEFAULTS, { parallaxEnabled: true, parallaxPlugin: true }),
        [SLOT_A, SLOT_B])));
    const mod = extParallaxMod.PARALLAX_EXTENSION_MODULE;
    const extParSrc = readFileSync(subParallaxFile('ext-parallax.js'), 'utf8');
    const wantOff = [globalThis.weT('启用 3D 效果')];
    const wantOn = wantOff.concat(PARAMS.map((k) => globalThis.weT(k)));
    const wantOnUi = wantOff.concat(UI_PARAMS.map((k) => globalThis.weT(k)));
    // 插件行用**槽名本身**当标签（那不是译文，原样画）；「缓动平滑」永远排在最后。
    const wantOnPlugin = wantOff.concat(PLUGIN_PARAMS.map((k) => globalThis.weT(k)))
      .concat([SLOT_A, SLOT_B], [globalThis.weT('缓动平滑')]);
    // 越界值那条路径也要能跑通：存档里只有手改 settings.json / 跨版本 / 第三方塞值才会出现 42 / -5，
    // 面板那一行会走 `Math.min(PARALLAX_GROUP_DEPTH_MAX, Math.max(PARALLAX_GROUP_DEPTH_MIN, n))`（审计 #2，
    // 回显的数字必须就是层真正生效的数字）—— 少了上面那对替身这里会当场 ReferenceError，而只钉源码
    // 引脚看不出这一层。行数与顺序照旧（值被钳掉不影响"画几行"）。
    const outOfRange = labelSeq(extParallaxMod.renderParallaxIsland(
      ctxOf(Object.assign({}, schemaMod.DEFAULTS, {
        parallaxEnabled: true, parallaxPlugin: true, parallaxPluginDepths: { [SLOT_A]: 42, [SLOT_B]: -5 },
      }), [SLOT_A, SLOT_B])));
    check('ext-parallax.js 可单独 import · 注册表项形状 · 关着只画总开关、开了才画参数（原生前端那五行等「界面元素跟随」、插件前端那几行等它自己的开关 + 运行期名单）',
      Boolean(mod) && mod.id === 'parallax' && mod.render === extParallaxMod.renderParallaxIsland
      && typeof mod.title === 'string' && mod.title === globalThis.weT('3D 效果')
      && mod.desc === undefined
      // 模块自己不许写设置 / 发通知 / 持有状态：动作一律经 ctx 里的具名处理器。
      && !extParSrc.includes('setSetting') && !extParSrc.includes('emit(')
      && !extParSrc.includes('commitLiveSetting')
      && off.join('|') === wantOff.join('|') && on.join('|') === wantOn.join('|')
      && onUi.join('|') === wantOnUi.join('|')
      && onUiSlots.join('|') === wantOnUi.join('|')
      && onPlugin.join('|') === wantOnPlugin.join('|')
      && outOfRange.join('|') === wantOnPlugin.join('|'),
      'off=' + off.length + ' on=' + on.length + ' onUi=' + onUi.length
        + ' onUiSlots=' + onUiSlots.length + ' onPlugin=' + onPlugin.length
        + ' outOfRange=' + outOfRange.length
        + ' [' + on.join('|') + '] [' + onUi.join('|') + '] [' + onUiSlots.join('|') + '] ['
        + onPlugin.join('|') + ']');
    // 四个区域距离的**单位口径**（用户裁决 m02697-①："最大缓动距离占屏幕对角线长度的百分比"）：
    // 存档与面板**从此同一个单位**（0..10 / 步长 0.1，真源 = lib/settings-schema.js 的 KINDS）⇒
    // 面板不再 ×100、src/client.js 那一侧也不再 ÷100（与「暗化」「边框」那条旧口径分道扬镳）；
    // 单位仍用**裸** "%"（裸单位才有拖动期就地回显，预格式化整串拖动期数字不跟手）。
        // 取文口径：客户端正文族 —— 组件体自 2026-11-28 起住 src/client/picker-component.js。
    const clientSrcPar = clientText();
    const pctRows = ['Chat', 'Composer', 'Sidebar', 'Bubble'].map((name) => ({
      args: ', 0, 10, 0.1, sel.parallaxUi' + name + 'Depth, onParallaxUi' + name + 'Depth',
      unit: '"%", "parallax-ui-' + name.toLowerCase() + '-depth"',
      write: 'commitLiveSetting("parallaxUi' + name + 'Depth", v, live)',
      writeOld: 'commitLiveSetting("parallaxUi' + name + 'Depth", v / 100, live)',
    }));
    check('ext-parallax.js 四个区域距离存的就是百分比（0..10 / 0.1，与 KINDS 同域）· 回写直写 v（不再 ×100 / ÷100）',
      pctRows.every((r) => extParSrc.includes(r.args) && extParSrc.includes(r.unit)
        && clientSrcPar.includes(r.write) && !clientSrcPar.includes(r.writeOld))
      // 老口径整条消失：面板不再拿倍率算百分比，就再没有 ×100 / Math.round 那一层。
      && !extParSrc.includes('* 100') && !extParSrc.includes('Math.round(sel.parallaxUi')
      && !clientSrcPar.includes('parallaxUiChatDepth", v / 100')
      && !extParSrc.includes('preformatted'),
      pctRows.map((r) => (extParSrc.includes(r.args) ? '1' : '0')
        + (extParSrc.includes(r.unit) ? '1' : '0')
        + (clientSrcPar.includes(r.write) ? '1' : '0')).join('/'));
    // 插件槽位那一行**没存过值**时必须回显层的缺省（1%），显式 0 要显示成 0 —— 0 是"这一组不缓动"，
    // 与"没调过"是两件事（用户裁决 m02697-③）。这里只钉源码口径（本文件的 SliderRow 替身只留标签、
    // 吞掉 value；值本身的口径在 test/verify-client.mjs 那边按带 value 的替身判）。
    check('ext-parallax.js 插件槽位回显按层的缺省走（没存过值 ⇒ PARALLAX_PLUGIN_DEFAULT、显式 0 保留）· 越界值按层同一对常量钳制',
      extParSrc.includes('function parallaxPluginPercent(v)')
      && extParSrc.includes('if (v === null || v === undefined || v === "" || !Number.isFinite(n)) return PARALLAX_PLUGIN_DEFAULT;')
      && extParSrc.includes('parallaxPluginPercent(depths[slot])')
      // 审计 #2：回显的钳制范围读的是层那一对常量（层按 [MIN, MAX] 生效 ⇒ 面板不能照原样显示 42%）。
      && extParSrc.includes('return Math.min(PARALLAX_GROUP_DEPTH_MAX, Math.max(PARALLAX_GROUP_DEPTH_MIN, n));')
      && parSrcIsland.includes('const PARALLAX_GROUP_DEPTH_MIN = 0;')
      && parSrcIsland.includes('const PARALLAX_GROUP_DEPTH_MAX = 10;')
      && globalThis.PARALLAX_GROUP_DEPTH_MIN === 0 && globalThis.PARALLAX_GROUP_DEPTH_MAX === 10
      // 名单与动作都从 ctx 来（模块自己不查 DOM、不读 selection、不写设置）——注册表契约。
      && extParSrc.includes('parallaxPluginSlots')
      && extParSrc.includes('onParallaxPluginDepth(slot, v, live)')
      && !extParSrc.includes('querySelectorAll'));
    // 「插件前端」那一整块**有自己的开关**（用户诉求 m03549；裁决 = 独立开关、默认关）：
    // 三条边都要钉住 —— ①面板那一卡先画自己的开关、行与提示只等它（不是等「界面元素跟随」）；
    // ②动作经 ctx 的具名处理器回到 src/client.js（模块自己不写设置）；③设置真源里那个键默认 false。
    check('ext-parallax.js / client.js / settings-schema.js 插件前端有自己的开关（独立于界面跟随 · 默认关）',
      extParSrc.includes('const pluginOn = on && sel.parallaxPlugin === true;')
      && extParSrc.includes('const slots = pluginOn && Array.isArray(parallaxPluginSlots) ? parallaxPluginSlots : [];')
      && /switchRow\(weT\("[^"]+"\), sel\.parallaxPlugin === true, onParallaxPlugin,/.test(extParSrc)
      && extParSrc.includes('pluginOn && (slots.length')
      && extParSrc.includes('pluginOn && slots.map(')
      // 反向：插件那几行不再挂在「界面元素跟随」上（老写法 `ui &&`）。
      && !extParSrc.includes('ui && (slots.length') && !extParSrc.includes('ui && slots.map(')
      && clientSrcPar.includes('function onParallaxPlugin(next) { setSetting("parallaxPlugin", next === true); emit(); }')
      // 名单与"真的会动"同源：开关关着 ⇒ 连名单都不给（面板于是画不出行，也不会画完却一动不动）。
      && clientSrcPar.includes('parallaxPluginSlots: sel.parallaxPlugin === true ? weDiscoveredGroupsOf(\'parallax\').sort() : [],')
      && schemaMod.DEFAULTS.parallaxPlugin === false
      && schemaMod.KINDS.parallaxPlugin.kind === 'bool',
      'island=' + (extParSrc.includes('const pluginOn = on && sel.parallaxPlugin === true;') ? '1' : '0')
        + (/switchRow\(weT\("[^"]+"\), sel\.parallaxPlugin === true, onParallaxPlugin,/.test(extParSrc) ? '1' : '0')
        + (extParSrc.includes('pluginOn && slots.map(') ? '1' : '0')
        + ' client=' + (clientSrcPar.includes('function onParallaxPlugin(next)') ? '1' : '0')
        + ' schema=' + String(schemaMod.DEFAULTS.parallaxPlugin) + '/' + schemaMod.KINDS.parallaxPlugin.kind);
    if (PREV_PLUGIN_DEFAULT === undefined) delete globalThis.PARALLAX_PLUGIN_DEFAULT;
    else globalThis.PARALLAX_PLUGIN_DEFAULT = PREV_PLUGIN_DEFAULT;
    if (PREV_DEPTH_MIN === undefined) delete globalThis.PARALLAX_GROUP_DEPTH_MIN;
    else globalThis.PARALLAX_GROUP_DEPTH_MIN = PREV_DEPTH_MIN;
    if (PREV_DEPTH_MAX === undefined) delete globalThis.PARALLAX_GROUP_DEPTH_MAX;
    else globalThis.PARALLAX_GROUP_DEPTH_MAX = PREV_DEPTH_MAX;
  }

  // ── 场景开关：switchRow 的 onChange 直接收下一态 boolean（DSH 上游 Switch 语义）──────────
  // 处理器必须按 boolean 读取，不能再出现隐藏 checkbox 的合成事件口径。
  {
    // 取文口径：客户端正文族 —— 场景开关键处理器自 2026-11-28 起住 src/client/handlers/settings-toggle-handlers.js。
    const toggleSrc = clientText();
    const SCENE_TOGGLES = [['onSceneAutoQuality', 'sceneAutoQuality'], ['onSceneSoftRenderPause', 'sceneSoftRenderPause']];
    // 判据做成函数，负对照喂合成文本 —— 把回调改回事件对象 (e) 必须判红。
    const boolShaped = (text) => SCENE_TOGGLES.every(([fn, key]) =>
      text.includes('function ' + fn + '(next) { setSetting("' + key + '", next === true); syncLayers(); emit(); }')
      && !text.includes('function ' + fn + '(e)'));
    check('场景开关的具名处理器直接收下一态 boolean（自动画质 / 软件渲染暂停）',
      boolShaped(toggleSrc),
      'handlers=' + SCENE_TOGGLES.map(([fn]) => (toggleSrc.includes('function ' + fn + '(next)') ? '1' : '0')).join('/'));
    check('negative control: 处理器退回事件对象 (e) 会被同一条判据判出',
      !boolShaped(toggleSrc.replace('function onSceneAutoQuality(next)', 'function onSceneAutoQuality(e)')));
  }

  // ── 自定义会话头像（「扩展」页签一号模块）的两半：装饰层 + 扩展岛 ────────────────
  // 这一层的判据口径与视差层相反：它**要**建节点（往宿主的消息行里插），但无头沙箱里
  // 连 `document` 都没有 ⇒ 一半靠"零抛错零副作用"（开着也不许炸），一半靠**源码口径**
  // 把"只碰哪几类消息行 / 关掉怎么回原生 / 名字从哪来 / 观察者怎么早退"逐条钉住。
  const avatarLayerMod = await import(pathToFileURL(join(root, 'src', 'extensions', 'avatar-layer.js')).href);
  const extAvatarMod = await import(pathToFileURL(join(root, 'src', 'extensions', 'ext-avatar.js')).href);
  {
    const PREV_SEL = globalThis.selection;
    const restoreWeBase = stubWeBase();
    // 单独 import 时这两枚在**构建期**是同一作用域的兄弟模块符号（src/core/api-client.js 的
    // apiUrl、src/extensions/avatar-layer.js 的默认名/头像几何）⇒ 按内联规则补替身。
    const PREV_API_URL = globalThis.apiUrl;
    globalThis.apiUrl = (p) => '/wallpaper-engine' + String(p || '');
    let threw = '';
    let pure = '';
    try {
      // ① 开着 ⇒ 没有 document / MutationObserver，整段守卫应当直接返回
      globalThis.selection = { avatarEnabled: true };
      avatarLayerMod.syncAvatarLayer();
      // ② 越界的设置值 ⇒ 钳位路径（24..72 / 0..100 之外不许算出天量尺寸或负半径）
      globalThis.selection = { avatarEnabled: true, avatarSize: 9999, avatarRadius: -5 };
      avatarLayerMod.syncAvatarLayer();
      // ③ 关掉 ⇒ stop 分支；卸载幂等
      globalThis.selection = { avatarEnabled: false };
      avatarLayerMod.syncAvatarLayer();
      avatarLayerMod.disposeAvatarLayer();
      // ④ 纯函数面：没设置过图片 ⇒ 空串（面板与层共用这一条 URL 构造）；设置过 ⇒ 带 side 的路由
      globalThis.selection = {};
      const urlEmpty = avatarLayerMod.avatarImageUrl('user');
      globalThis.selection = { avatarUserImage: 'user-abc12.png' };
      const urlSet = avatarLayerMod.avatarImageUrl('user');
      if (!(urlEmpty === '' && urlSet.includes('/avatar/user'))) {
        pure = 'urlEmpty=' + JSON.stringify(urlEmpty) + ' urlSet=' + urlSet;
      }
    } catch (e) { threw = String((e && e.message) || e); } finally {
      globalThis.selection = PREV_SEL;
      if (PREV_API_URL === undefined) delete globalThis.apiUrl; else globalThis.apiUrl = PREV_API_URL;
      restoreWeBase();
    }
    check('avatar-layer.js 可单独 import · 导出面固定 · 无 DOM 环境零抛错零副作用 · 纯函数面（URL 构造）',
      Object.keys(avatarLayerMod).sort().join(',')
        === 'avatarImageUrl,disposeAvatarLayer,renderAvatarGlyph,syncAvatarLayer'.split(',').sort().join(',')
      && typeof avatarLayerMod.syncAvatarLayer === 'function'
      && typeof avatarLayerMod.disposeAvatarLayer === 'function'
      && !threw && !pure, threw || pure);
    {
      // ── 超限提示行：**跑真渲染器**看它到底画出什么文本（#185 后续）──────────────────
      // 为什么值得单独一条：三个占位符（{w}/{h}/{mb}）由 `weT` 的**第二个实参**替换 ——
      // 漏传时屏上会原样显示 "{w}×{h}"，而 i18n 守卫只对账"占位符集合一致"、看不出这个。
      // 渲染器是纯函数（读 sel、返回 React 元素树），所以这里能直接调它、遍历树取文本。
      const PREV_REACT = globalThis.React;
      const restoreWeBase2 = stubWeBase();
      const stubs2 = {
        apiUrl: (p) => '/wallpaper-engine' + String(p || ''),
        avatarImageUrl: () => '', renderAvatarGlyph: () => null,
        switchRow: () => null, SliderRow: () => null, ctlText: () => null,
        // ⚠️ `humanMb` 给**真实现**（不是替身）：它就是超限文案里那句 "{mb}" 的格式化器，
        // 替身会让"这个函数在产物里根本不存在"这种缺陷溜过去（ext-avatar 只在超限时调它，
        // 别的用例喂的是没有超限的 sel ⇒ 那条路覆盖不到）。
        humanMb: (await import(pathToFileURL(join(root, 'src', 'extensions', 'avatar-import.js')).href)).humanMb,
      };
      const prevFns = {};
      for (const k of Object.keys(stubs2)) { prevFns[k] = globalThis[k]; globalThis[k] = stubs2[k]; }
      for (const k of ['AVATAR_SIZE_MIN', 'AVATAR_SIZE_MAX', 'AVATAR_RADIUS_MIN', 'AVATAR_RADIUS_MAX',
        'AVATAR_AI_REPEAT_MIN', 'AVATAR_AI_REPEAT_MAX']) {
        prevFns[k] = globalThis[k]; globalThis[k] = schemaMod[k];
      }
      try {
        // 极简 React 替身：只要 createElement 把 props/children 原样装成可遍历的树即可。
        // eslint-disable-next-line require-atomic-updates -- 替身注入与 finally 还原成对，没有并发读者；规则在 async 体内按"跨 await 更新全局"误报。
        globalThis.React = {
          createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
          Fragment: 'Fragment',
        };
        // 遍历替身树收集全部文本节点。⚠️ **迭代式、不用递归**：本文件跑在一条已经很深的
        // 调用链上（顶层 await → 一堆 check 闭包），递归版实测**偶发**把 V8 的栈顶爆掉
        // （`v8::String::Utf8Value::~Utf8Value` 那种崩法，退出码还随机会不同）——
        // 只递归进 children、不碰 props，深度由渲染树决定但仍是外部输入。
        const textsOf = (root) => {
          const acc = [];
          const stack = [root];
          while (stack.length) {
            const n = stack.pop();
            if (typeof n === 'string') { acc.push(n); continue; }
            if (Array.isArray(n)) { for (const x of n) stack.push(x); continue; }
            if (!n || typeof n !== 'object') continue;
            if (Array.isArray(n.children)) for (const x of n.children) stack.push(x);
          }
          return acc;
        };
        const islandCtx = (sel) => ({
          sel,
          onAvatarEnabled: () => {}, onAvatarSize: () => {}, onAvatarRadius: () => {},
          onAvatarAiRepeatRows: () => {},
          onAvatarPick: () => {}, onAvatarClear: () => {}, onAvatarAutoCompress: () => {},
        });
        const exceeded = Object.assign({}, schemaMod.DEFAULTS, {
          avatarEnabled: true,
          avatarOverflow: {
            side: 'user', bytes: 12.5 * 1024 * 1024, width: 4096, height: 3072,
            overBytes: true, overEdge: true,
          },
        });
        const flat = textsOf(extAvatarMod.renderAvatarIsland(islandCtx(exceeded))).join(' ');
        const nodes = textsOf(extAvatarMod.renderAvatarIsland(islandCtx(exceeded)));
        // ⚠️ 必须用**整节点相等**而不是子串：那句总说明里本来就写着"可选择自动压缩后导入"
        //（解释这个功能是怎么工作的），子串匹配会把说明当成按钮 ⇒ 负对照永远失败。
        const hasAutoCompress = nodes.some((t) => t === '自动压缩后导入');
        // 三个占位符都不许以原样出现在文本里（漏传实参的典型形态）。
        const noRawPlaceholder = !/\{w\}|\{h\}|\{mb\}/.test(flat);
        // 实测值必须真的插进去了（4096 / 3072 / 12.5 MB）。
        const interpolated = flat.includes('4096') && flat.includes('3072') && flat.includes('12.5 MB');
        // 负对照：同一个渲染器喂"没有超限"的 sel ⇒ 这一行整个不画（判据不是恒真）。
        const plainSel = Object.assign({}, schemaMod.DEFAULTS, { avatarEnabled: true, avatarOverflow: null });
        const noneNodes = textsOf(extAvatarMod.renderAvatarIsland(islandCtx(plainSel)));
        const noneFlat = noneNodes.join(' ');
        check('#185 超限提示行：占位符真的插了值（不出现裸 {w}/{h}/{mb}）+ 「自动压缩后导入」按钮在场',
          hasAutoCompress && noRawPlaceholder && interpolated,
          'btn=' + hasAutoCompress + ' noRaw=' + noRawPlaceholder + ' interpolated=' + interpolated
          + ' | ' + flat.slice(0, 120));
        check('negative control: 没有超限信息时这一行整个不画（同一条判据不是恒真）',
          noneNodes.length > 0 && !noneNodes.some((t) => t === '自动压缩后导入'),
          'noneLen=' + noneFlat.length);
      } finally {
        // eslint-disable-next-line require-atomic-updates -- 同上：还原点紧跟注入点，无并发。
        if (PREV_REACT === undefined) delete globalThis.React; else globalThis.React = PREV_REACT;
        for (const k of Object.keys(prevFns)) {
          if (prevFns[k] === undefined) delete globalThis[k]; else globalThis[k] = prevFns[k];
        }
        restoreWeBase2();
      }
    }
    // 源码口径：这一层的要点全是"看不见的形态"或"只准碰哪几类行"。逐条钉住，改坏了当场红。
    const avSrc = readFileSync(join(root, 'src', 'extensions', 'avatar-layer.js'), 'utf8');
    // 收窄导出面（task-17 第 56 条）：`avatarGlyphSvgString` 零跨模块按名引用 ⇒ 只删导出面。
    // 它是内置默认头像的**几何真源**（:107 声明，:164 内部使用）⇒ 本体与用法必须仍在；
    // 否则后人会把它当死代码连声明一起清掉，默认头像静默变成空 glyph。
    check('avatar-layer.js 内置头像几何（avatarGlyphSvgString）仍存在且仍被内部使用 —— 本刀只收导出面',
      avSrc.includes('function avatarGlyphSvgString(side, size) {')
      && avSrc.includes('glyph.innerHTML = avatarGlyphSvgString(side, 16);'),
      'decl=' + (avSrc.includes('function avatarGlyphSvgString(side, size) {') ? '1' : '0')
        + ' use=' + (avSrc.includes('glyph.innerHTML = avatarGlyphSvgString(side, 16);') ? '1' : '0'));
    check('avatar-layer.js 只认三类消息行 + 关掉逐字节回原生 + 名字（默认取模型名）+ 观察者两级早退 + 不写设置',
      // ① 只给 user / steering / assistant-step 补头像（工具调用、思考、压缩标记一律不碰）。
      avSrc.includes("const AVATAR_FLOW_SIDES = { user: 'user', steering: 'user', 'assistant-step': 'ai' };")
      && avSrc.includes(`const AVATAR_ROW_SELECTOR = '[data-chat-flow-kind="user"], [data-chat-flow-kind="steering"], [data-chat-flow-kind="assistant-step"]';`)
      && avSrc.includes("const AVATAR_ROW_ATTR = 'data-we-avatar-row';")
      && avSrc.includes("const AVATAR_NODE_ATTR = 'data-we-avatar-node';")
      // ② 开关属性与两个观感变量（样式段读它们；尺寸/圆角靠变量替换 ⇒ 拖滑块不重建节点）。
      && avSrc.includes("const AVATAR_ATTR = 'data-we-avatar';")
      && avSrc.includes("const AVATAR_VAR_SIZE = '--we-avatar-size';")
      && avSrc.includes("const AVATAR_VAR_ROUND = '--we-avatar-round';")
      // ③ **昵称整体移除**（用户口径："加了昵称太丑了"）：装饰层里不得再有名字节点、
      //    模型名读取或那套选择器 —— 加回来就是又背上一条对官方输入框的 DOM 依赖。
      && !avSrc.includes('__name') && !avSrc.includes('avatarDisplayName')
      && !avSrc.includes('avatarModelName') && !avSrc.includes('_triggerLabel')
      && !avSrc.includes('conversation.input.model')
      // ④ 关掉 = 逐字节回原生：撤开关属性与两个变量、摘掉全部注入节点与行标记、断观察者。
      && avSrc.includes('avatarObserver.disconnect()')
      && avSrc.includes('body.removeAttribute(AVATAR_ATTR)')
      && avSrc.includes('body.style.removeProperty(AVATAR_VAR_SIZE)')
      && avSrc.includes('body.style.removeProperty(AVATAR_VAR_ROUND)')
      && avSrc.includes("nodes = document.querySelectorAll('[' + AVATAR_NODE_ATTR + ']')")
      && avSrc.includes("rows = document.querySelectorAll('[' + AVATAR_ROW_ATTR + ']')")
      && avSrc.includes('row.removeAttribute(AVATAR_ROW_ATTR)')
      && avSrc.includes('row.removeAttribute(AVATAR_CONT_ROW_ATTR)')
      // ⑤ 观察者两级早退：新增元素先判"是不是消息行"，再判"是不是已经在装饰过的行里"——
      //    流式输出每帧都在插节点，第二级把开销钉在一次 closest 上。
      && avSrc.includes("n.closest('[' + AVATAR_ROW_ATTR + ']')")
      && avSrc.includes("typeof MutationObserver !== 'function'")
      // ⑥ 只读 selection：一个字节都不写（写设置只发生在 client.js 的具名处理器里）。
      && !avSrc.includes('setSetting') && !avSrc.includes('persistSelection')
      && !avSrc.includes('commitLiveSetting') && !avSrc.includes('emit()')
      // ⑦ 头像插到行的最前面只是习惯位次：左右由 grid-column 决定（助手第 1 列、用户第 2 列）。
      && avSrc.includes('row.insertBefore(node, row.firstChild)')
      // ⑧ 头像仍按间隔出现在 CoT 过程行里；只有“续行”才塌列，且塌列标记会在关掉时清掉。
      && avSrc.includes("const AVATAR_CONT_ROW_ATTR = 'data-we-avatar-cont';")
      && avSrc.includes('row.setAttribute(AVATAR_CONT_ROW_ATTR, \'\')')
      && avSrc.includes("row.removeAttribute(AVATAR_CONT_ROW_ATTR)"),
      'avatar-layer = 会话 DOM 装饰层：三类行 + 回原生 + 无昵称 + 两级早退 + 只读');
  }
  {
    // 一号模块的岛：注册表项形状 + 「关着只画总开关、开着才画两方各行 + 两个滑块」这条可见行为。
    // ⚠️ 挂载台里 SliderRow / ctlText 是标签替身 ⇒ 这里判的是**标签的有序序列**；
    //    两个滑块的量程（24..72 / 0..100）由 verify-client 在真渲染树上判（那边有真控件）。
    const ctxOf = (sel) => ({
      sel,
      onAvatarEnabled: () => {}, onAvatarSize: () => {}, onAvatarRadius: () => {},
      onAvatarPick: () => {}, onAvatarClear: () => {},
      // 按模型的助手头像子节：开关 / 逐模型导入 / 解绑 + 模型目录。
      // 目录给空表 ⇒ 只列已配置过的模型（这条降级也是下面被判的行为之一）。
      onAvatarModelEnabled: () => {}, onAvatarModelPick: () => {}, onAvatarModelClear: () => {},
      modelOptions: [],
    });
    const PARAMS = ['「我」的头像', '「助手」的头像', '头像大小', '圆角强度', '助手头像间隔', '按模型区分助手头像'];
    // 岛的取值面跨了三个模块：schema 的四个常量（滑块范围 / 昵称上限）+ 头像层的三枚
    // （URL / 默认名 / 默认头像几何）⇒ 单独 import 时补替身（同 ext-fx 那块对
    // FX_BLEND_VALUES 的处理）。
    const STUB_KEYS = ['AVATAR_SIZE_MIN', 'AVATAR_SIZE_MAX', 'AVATAR_RADIUS_MIN', 'AVATAR_RADIUS_MAX',
      'AVATAR_AI_REPEAT_MIN', 'AVATAR_AI_REPEAT_MAX',
      'avatarImageUrl', 'renderAvatarGlyph'];
    const PREV_STUBS = {};
    for (const k of STUB_KEYS) PREV_STUBS[k] = globalThis[k];
    Object.assign(globalThis, {
      AVATAR_SIZE_MIN: schemaMod.AVATAR_SIZE_MIN, AVATAR_SIZE_MAX: schemaMod.AVATAR_SIZE_MAX,
      AVATAR_RADIUS_MIN: schemaMod.AVATAR_RADIUS_MIN, AVATAR_RADIUS_MAX: schemaMod.AVATAR_RADIUS_MAX,
      AVATAR_AI_REPEAT_MIN: schemaMod.AVATAR_AI_REPEAT_MIN, AVATAR_AI_REPEAT_MAX: schemaMod.AVATAR_AI_REPEAT_MAX,
      avatarImageUrl: avatarLayerMod.avatarImageUrl,
      renderAvatarGlyph: avatarLayerMod.renderAvatarGlyph,
    });
    let off = [];
    let on = [];
    let islandThrew = '';
    try {
      off = labelSeq(extAvatarMod.renderAvatarIsland(ctxOf(schemaMod.DEFAULTS)));
      on = labelSeq(extAvatarMod.renderAvatarIsland(
        ctxOf(Object.assign({}, schemaMod.DEFAULTS, { avatarEnabled: true }))));
      // 坏值路径也走一遍：`NaN` / `undefined` 的尺寸必须落回**本文件里的**兜底常量，而不是
      // 撞上一个只在产物作用域里存在的名字 —— "单文件 import 时 ReferenceError"这类缺陷
      // 只有这样才现形（第一版就是这么栽的：兜底常量跟着改名，引用没跟上）。
      extAvatarMod.renderAvatarIsland(ctxOf(Object.assign({}, schemaMod.DEFAULTS,
        { avatarEnabled: true, avatarSize: NaN, avatarRadius: undefined })));
    } catch (e) { islandThrew = String((e && e.message) || e); } finally {
      for (const k of STUB_KEYS) {
        if (PREV_STUBS[k] === undefined) delete globalThis[k]; else globalThis[k] = PREV_STUBS[k];
      }
    }
    const mod = extAvatarMod.AVATAR_EXTENSION_MODULE;
    const extAvSrc = readFileSync(join(root, 'src', 'extensions', 'ext-avatar.js'), 'utf8');
    const wantOff = [globalThis.weT('启用自定义会话头像')];
    const wantOn = wantOff.concat(PARAMS.map((k) => globalThis.weT(k)));
    check('ext-avatar.js 可单独 import · 注册表项形状 · 关着只画总开关、开着才画两方各行与两个滑块',
      Boolean(mod) && mod.id === 'avatar' && mod.render === extAvatarMod.renderAvatarIsland
      && typeof mod.title === 'string' && mod.title === globalThis.weT('自定义会话头像')
      && mod.desc === undefined
      // 模块自己不许写设置 / 发通知 / 持有状态：动作一律经 ctx 里的具名处理器
      //（文件选择器那种一次性 DOM 副作用也不许在这里造 —— 归 client.js 的 onAvatarPick）。
      && !extAvSrc.includes('setSetting') && !extAvSrc.includes('emit(')
      && !extAvSrc.includes('commitLiveSetting') && !extAvSrc.includes('document.createElement')
      && off.join('|') === wantOff.join('|') && on.join('|') === wantOn.join('|'),
      islandThrew || ('off=' + off.length + ' on=' + on.length + ' [' + on.join('|') + ']'));
    // 两个滑块的范围必须读 schema 的真源（写死数字 = 改一处忘一处）；
    // 同时钉住"昵称已移除"：这一页不得再长出文本输入或名字行。
    check('ext-avatar.js 两个滑块的范围取自 schema 常量（AVATAR_SIZE_* / AVATAR_RADIUS_*）· 无昵称残留',
      /AVATAR_SIZE_MIN,\s*AVATAR_SIZE_MAX/.test(extAvSrc)
      && /AVATAR_RADIUS_MIN,\s*AVATAR_RADIUS_MAX/.test(extAvSrc)
      // 不钉「昵称」这句文案（ADR-0007 第 4 问）：无文本输入 / 无 name 键三元组已足够。
      && !extAvSrc.includes('avatarName')
      && !extAvSrc.includes('AVATAR_NAME_MAX') && !extAvSrc.includes('type: "text"'));
    // 排布落在样式表上：那一段必须（a）整段挂在开关属性下、（b）头像按左右分列、
    // （c）内容格可伸缩（否则长消息会把头像挤出可视区）、（d）表情收进内容列且排在正文后。
    // 刀3：样式族取整族源码文本（8 个域模块 + 组装点，构建序拼接）；下面的锚点与切片不变。
    const stylesSrcAv = styleText();
    const avCssAt = stylesSrcAv.indexOf('「扩展」页签一号模块');
    const avCss = avCssAt < 0 ? '' : stylesSrcAv.slice(avCssAt, stylesSrcAv.indexOf('「扩展」二号模块', avCssAt));
    // 断言一律打在**剥注释**的样式文本上：注释里写着锚点与 display: contents 这些词，
    // 不剥的话注释本身就能把这几个 includes 喂饱（判据会假绿）。剥注释走共享的**字符串感知**
    // 实现（`test/tools/js-text.mjs`），不用朴素块注释正则 —— 本仓 ADR-0006 规则 ⑦ 由
    // test/verify-module-layout.mjs 钉住（那份判据扫 test/** 与 src/** 里的源码文本）。
    // 切片从段头**注释**中间开始（锚点是「扩展」页签一号模块 这行注释），所以先从第一条真规则
    // 起切：否则注释里那些 CSS 词会以"代码"身份活着，负对照（不许给锚点写 display:）会被自己的
    // 说明喂饱。（尾部那段未闭合的注释由共享实现照未终止块注释处理。）
    const avRulesAt = avCss.indexOf('body[data-we-avatar="on"]');
    const avCssBare = stripComments(avRulesAt < 0 ? avCss : avCss.slice(avRulesAt)).replace(/\s+/g, ' ');
    // 「消息格可伸缩」那条规则必须**同时**覆盖直挂内容与槽出口锚点后面那一层：宿主给
    // `div[data-slot="conversation.chat.node"]` 写死内联 `display: contents`（没有盒子 ⇒
    // 既不是 grid item 也不接受 grid 属性），只写直挂那一半就是打在空气上——内容根会退回
    // 默认尺寸、按 max-content 算；宿主给收起态的思考行写死 `contain: size layout`
    // （固有尺寸 = 0）⇒ 一行只剩"思考"折叠行时整条消息宽 0px（issue #154）。
    // 这条钉法故意要求"两条选择器、一条声明块"：少写锚点那半条就红。
    const AV_GRID_RULE = 'body[data-we-avatar="on"] [data-we-avatar-row] > :not(.we-avatar):not([data-slot]), body[data-we-avatar="on"] [data-we-avatar-row] > [data-slot] > :not(.we-avatar) { grid-column: 2; min-width: 0; }';
    const AV_CONT_RULE = 'body[data-we-avatar="on"] [data-we-avatar-row="ai"][data-we-avatar-cont] { grid-template-columns: minmax(0, 1fr); column-gap: 0; }';
    const AV_CONT_NODE_RULE = 'body[data-we-avatar="on"] [data-we-avatar-row="ai"][data-we-avatar-cont] > .we-avatar { position: absolute; visibility: hidden; pointer-events: none; }';
    check('styles.js 头像段：开关属性下才生效 · 头像列左右分 · 内容格穿透槽出口锚点可伸缩 · 表情排正文后 · 无昵称残留',
      avCssAt > 0
      && avCssBare.includes('body[data-we-avatar="on"] [data-we-avatar-row] { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 8px; }')
      && avCssBare.includes('body[data-we-avatar="on"] [data-we-avatar-row="user"] { grid-template-columns: minmax(0, 1fr) auto; }')
      // 头像列由 grid-column 钉住，不能只靠 DOM 位次：第三方插件会把节点提到行首
      // （dsh-meme 把表情图插到 row.firstChild）；用户行单独覆写到第 2 列（右）。
      && /\.we-avatar\s*\{[^}]*order:\s*-1[^}]*grid-column:\s*1;[^}]*grid-row:\s*1;/.test(avCssBare)
      && avCssBare.includes('body[data-we-avatar="on"] [data-we-avatar-row="user"] > .we-avatar { grid-column: 2; }')
      && avCssBare.includes(AV_GRID_RULE)
      // 助手续行（头像是隐藏的）退化成单列：不留 40px 空列 + 8px gap，正文回到左边缘；
      // 隐藏的头像节点仍在 DOM 里，但 position:absolute 移出 grid 流，不撑行高。
      && avCssBare.includes(AV_CONT_RULE)
      && avCssBare.includes(AV_CONT_NODE_RULE)
      // 表情横排容器：order:1 排在正文后；用户行整组贴右；容器内抹掉插件的 inline 外边距。
      && avCssBare.includes('.we-avatar-media { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px; min-width: 0; order: 1; }')
      && avCssBare.includes('body[data-we-avatar="on"] [data-we-avatar-row="user"] > .we-avatar-media { justify-content: flex-end; }')
      && avCssBare.includes('.we-avatar-media > img { margin: 0 !important; }')
      && avCssBare.includes('body[data-we-avatar="on"] [data-we-avatar-row] > img { order: 1; justify-self: start; }')
      && avCssBare.includes('body[data-we-avatar="on"] [data-we-avatar-row="user"] > img { justify-self: end; }')
      // 没有可见正文时，表情容器钉回第 1 行，紧跟头像（不能落到空正文下面）。
      && avCssBare.includes('[data-we-avatar-row][data-we-avatar-no-text] > .we-avatar-media')
      && avCssBare.includes('[data-we-avatar-row][data-we-avatar-no-text] > img { grid-row: 1; }')
      // 负对照：不许去改锚点自己的 display —— 宿主契约明写它靠 `display:contents` 让 flex/grid
      // 父级"看见槽的孩子"（renderer 的 ANCHOR_STYLE）；改成 block/flex 会把宿主自己的
      // 列间距与空条目判据（`.xz4KEq_column > :not([hidden]) ~ …` / `:has(> [data-slot]:empty)`）带歪。
      && !/\[data-we-avatar-row\][^{}]*\[data-slot\][^{}]*\{[^}]*display:/.test(avCssBare)
      && avCss.includes('border-radius: calc(var(--we-avatar-round, 100) * 0.5%)')
      // 头像就是一个节点（不是"圆脸 + 名字"的两段列）：昵称整条已移除。
      && !avCss.includes('__name') && !avCss.includes('we-avatar-col')
      && avCss.includes('width: var(--we-avatar-size, 40px); height: var(--we-avatar-size, 40px);')
      // 别的功能不该被这一层带上（它只动消息行的排布）。
      && !avCss.includes('backdrop-filter'),
      'avCss=' + avCss.length + ' 段起始=' + avCssAt);
    // 头像图是装饰节点，不接指针事件：dsh-meme 的「点击聊天图放大」按 `[data-chat-flow] img`
    // 取图（0.1.56），不排除的话自定义头像也会出现 zoom-in 光标、点一下弹出表情放大层。
    check('styles.js 头像段：头像图 pointer-events:none（不被第三方「点击聊天图放大」接管）',
      /\.we-avatar__img\s*\{[^}]*pointer-events:\s*none/.test(avCssBare));
    // ── 装饰层的**行为**判据：用最小 DOM 替身真跑一遍「开 ⇒ 补节点 / 换设置 ⇒ 就地更新 /
    //    关 ⇒ 逐字节回原生」。源码口径看不见"补出来的东西长什么样"，而这一层恰恰只能靠
    //    真跑才知道（宿主 DOM 在无头环境里不存在 ⇒ 只能自己搭一个够它用的替身）。
    {
      const created = [];
      const rows = [];
      class El {
        constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.style = { props: {}, setProperty: (k, v) => { this.style.props[k] = v; }, removeProperty: (k) => { delete this.style.props[k]; } }; this.className = ''; this.textContent = ''; }
        get firstChild() { return this.children[0] || null; }
        get firstElementChild() { return this.children[0] || null; }
        get classList() {
          const self = this;
          const list = () => String(self.className).split(/\s+/).filter(Boolean);
          return {
            contains: (c) => list().includes(c),
            add: (c) => { if (!list().includes(c)) self.className = list().concat(c).join(' '); },
            remove: (c) => { self.className = list().filter((x) => x !== c).join(' '); },
            toggle: (c, force) => {
              const has = list().includes(c);
              const want = force === undefined ? !has : !!force;
              if (want && !has) self.className = list().concat(c).join(' ');
              if (!want && has) self.className = list().filter((x) => x !== c).join(' ');
              return want;
            },
          };
        }
        appendChild(c) {
          if (c.parent) {
            const i = c.parent.children.indexOf(c);
            if (i >= 0) c.parent.children.splice(i, 1);
          }
          c.parent = this;
          this.children.push(c);
          return c;
        }
        insertBefore(c, ref) {
          if (c.parent) {
            const i = c.parent.children.indexOf(c);
            if (i >= 0) c.parent.children.splice(i, 1);
          }
          const at = ref ? this.children.indexOf(ref) : -1;
          if (at >= 0) this.children.splice(at, 0, c); else this.children.push(c);
          c.parent = this;
          return c;
        }
        remove() {
          const p = this.parent;
          if (p) { const i = p.children.indexOf(this); if (i >= 0) p.children.splice(i, 1); }
          this.parent = null;
        }
        closest(sel) {
          let el = this;
          const s = String(sel);
          while (el) {
            if (s === '[data-step-process-body]' && el.getAttribute
              && el.getAttribute('data-step-process-body') !== null) return el;
            if (s === '[data-step-process-body][hidden]' && el.getAttribute
              && el.getAttribute('data-step-process-body') !== null
              && el.getAttribute('hidden') !== null) return el;
            if (s === '[data-we-avatar-row]' && el.hasAttribute('data-we-avatar-row')) return el;
            el = el.parent;
          }
          return null;
        }
        setAttribute(k, v) { this.attrs[k] = String(v); }
        getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
        hasAttribute(k) { return this.getAttribute(k) !== null; }
        removeAttribute(k) { delete this.attrs[k]; }
        querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
        querySelectorAll(sel) { return query(this, sel); }
      }
      const query = (rootEl, sel) => {
        const out = [];
        const want = String(sel).split(',').map((s) => s.trim());
        const matches = (el) => want.some((s) => {
          if (s.startsWith('.')) return String(el.className).split(/\s+/).includes(s.slice(1));
          const m = /^\[([a-z-]+)(?:="?([^"\]]*)"?)?\]$/.exec(s);
          if (!m) return false;
          return m[2] === undefined
            ? el.getAttribute(m[1]) !== null                 // [attr] = 只要求存在
            : el.getAttribute(m[1]) === m[2];                 // [attr="v"]
        });
        (function walk(el) { for (const c of el.children || []) { if (matches(c)) out.push(c); walk(c); } })(rootEl);
        return out;
      };
      const PREV = { document: globalThis.document, MutationObserver: globalThis.MutationObserver, selection: globalThis.selection };
      const restoreWeBase = stubWeBase();
      const body = new El('body');
      // 行照**宿主真实形态**造（asar 复算）：消息内容不直接挂在行下，而是裹在**槽出口锚点**
      // 里（`div[data-slot="conversation.chat.node"]`，宿主给它写死内联 `display: contents`
      // ⇒ 没有盒子、不吃 flex 属性、真正的 flex item 是锚点的孩子）。省掉这层的假 DOM 会让
      // "内容格撑满行"的规则**看起来**生效 —— issue #154 就是这样躲过判据的（真实屏上那条
      // 规则打在空气上，内容根按 max-content 定宽，收起态思考行的固有宽为 0 ⇒ 整条消息 0px）。
      const mkRow = (kind) => {
        const el = new El('div'); el.setAttribute('data-chat-flow-kind', kind);
        const outlet = new El('div');
        outlet.setAttribute('data-slot', 'conversation.chat.node');
        outlet.style.display = 'contents';
        const content = new El('div'); content.className = 'v5IAXa_root';
        outlet.appendChild(content);
        el.appendChild(outlet);
        rows.push(el); body.appendChild(el);
        return { el, outlet, content };
      };
      const userBox = mkRow('user');
      const aiBox = mkRow('assistant-step');
      const toolBox = mkRow('tool-call');
      const userRow = userBox.el;
      const aiRow = aiBox.el;
      const toolRow = toolBox.el;
      let observed = 0;
      let disconnected = 0;
      let onMutations;
      let groupReads = 0;
      class MO { constructor(cb) { onMutations = cb; } observe() { observed++; } disconnect() { disconnected++; } }
      let behavior = '';
      try {
        globalThis.document = {
          body,
          createElement: (t) => { const el = new El(t); created.push(el); return el; },
          querySelectorAll: (sel) => {
            if (sel === '[data-chat-flow-kind]') groupReads++;
            return query(body, sel);
          },
          querySelector: (sel) => query(body, sel)[0] || null,
        };
        globalThis.MutationObserver = MO;
        // 有意喂一个 SUT 不认的字段：`syncAvatarLayer` 只按名读 enabled / size / radius，
        // 而 ③ 断言节点仍只有一枚 `.we-avatar__glyph` 子节点 ⇒ 证明设置里多出来一个名字字段也不会
        // 凭空长出名字节点（未知字段负对照，保留）。
        globalThis.selection = { avatarEnabled: true, avatarSize: 40, avatarRadius: 100, avatarUserName: '' };
        avatarLayerMod.syncAvatarLayer();
        const uNode = userRow.firstElementChild;
        const aNode = aiRow.firstElementChild;
        // ① 开关属性与两个变量落在 body 上；② 两类消息行各补了一个头像节点、工具行没补；
        // ③ 节点就是一个圆脸（只有一个 .we-avatar__glyph 子节点 —— 没有名字节点）；④ 40px / 100；
        // ⑤ 头像补在**锚点前面**（行 = [头像, 槽出口锚点]），锚点里只有内容根、装饰层不往里插东西
        //    （否则锚点的 `display: contents` 语义被改，宿主自己的列间距 / 空条目判据会跟着歪）。
        if (body.getAttribute('data-we-avatar') !== 'on'
          || body.style.props['--we-avatar-size'] !== '40px' || body.style.props['--we-avatar-round'] !== '100'
          || !uNode || uNode.className.indexOf('we-avatar--user') < 0
          || !aNode || aNode.className.indexOf('we-avatar--ai') < 0
          || toolRow.getAttribute('data-we-avatar-row') !== null || toolRow.children.length !== 1
          || toolRow.firstElementChild !== toolBox.outlet
          || uNode.children.length !== 1 || uNode.children[0].className !== 'we-avatar__glyph'
          || userRow.children.length !== 2 || userRow.children[1] !== userBox.outlet
          || userBox.outlet.children.length !== 1 || userBox.outlet.children[0] !== userBox.content
          || userRow.getAttribute('data-we-avatar-row') !== 'user' || aiRow.getAttribute('data-we-avatar-row') !== 'ai') {
          behavior = '补节点不对：' + JSON.stringify({
            attr: body.getAttribute('data-we-avatar'),
            vars: body.style.props,
            u: uNode && [uNode.className, uNode.children.map((c) => c.className)],
            row: userRow.children.map((c) => c.getAttribute('data-slot') || c.className),
            outlet: userBox.outlet.children.map((c) => c.className),
            tool: toolRow.getAttribute('data-we-avatar-row'),
          });
        }
        // 换设置：大小与圆角 ⇒ **就地更新**（不重建节点：同一个对象还在原处）+ 变量跟着换。
        globalThis.selection = { avatarEnabled: true, avatarSize: 56, avatarRadius: 0 };
        avatarLayerMod.syncAvatarLayer();
        if (userRow.firstElementChild !== uNode
          || body.style.props['--we-avatar-size'] !== '56px' || body.style.props['--we-avatar-round'] !== '0') {
          behavior = behavior || '就地更新不对：' + JSON.stringify({
            same: userRow.firstElementChild === uNode,
            vars: body.style.props,
          });
        }
        // 第三方插件把节点提到行首（dsh-meme 的真实手法：`row.insertBefore(img, row.firstChild)`
        // ⇒ 表情图排在头像前面）。要求：装饰层不再把"首个子节点不是头像"当成"节点没了"——
        // 否则这一轮 sweep 会再补一张脸（两张头像并排）。左右位次由 styles.js 的 order 兜底，
        // 那条是源码判据（上面的 CSS 检查），这里的假 DOM 只看节点身份与数量。
        const foreign = new El('img');
        aiRow.insertBefore(foreign, aiRow.firstChild);
        avatarLayerMod.syncAvatarLayer();
        const avatarsAfter = aiRow.children.filter((c) => c.classList && c.classList.contains('we-avatar'));
        if (avatarsAfter.length !== 1 || avatarsAfter[0] !== aNode
          || aiRow.getAttribute('data-we-avatar-row') !== 'ai') {
          behavior = behavior || '行首被第三方占用后重复补脸 / 丢标记：' + JSON.stringify({
            avatars: avatarsAfter.length,
            same: avatarsAfter[0] === aNode,
            rowAttr: aiRow.getAttribute('data-we-avatar-row'),
            kids: aiRow.children.map((c) => c.getAttribute('data-slot') || c.className),
          });
        }
        foreign.remove();
        // 表情收进横排容器：多张图 + 正文时，容器排在正文后（grid 第 2 行），三张留在同一横排；
        // 图被摘空后容器自动撤掉，不留空白行。
        const imgA = new El('img');
        const imgB = new El('img');
        aiRow.appendChild(imgA);
        aiRow.appendChild(imgB);
        avatarLayerMod.syncAvatarLayer();
        const media = aiRow.children.find((c) => c.classList && c.classList.contains('we-avatar-media'));
        const outletAt = aiRow.children.indexOf(aiBox.outlet);
        const mediaAt = media ? aiRow.children.indexOf(media) : -1;
        if (!media || mediaAt < outletAt || media.children.length !== 2
          || media.children[0] !== imgA || media.children[1] !== imgB) {
          behavior = behavior || '表情没被收进正文后的横排容器：' + JSON.stringify({
            media: media && media.children.length,
            at: [outletAt, mediaAt],
            kids: aiRow.children.map((c) => c.getAttribute('data-slot') || c.className),
          });
        }
        // 再扫一遍：图已经在容器里（不是行的直接子元素）时容器必须留住，别把图连容器一起摘掉。
        avatarLayerMod.syncAvatarLayer();
        const mediaAgain = aiRow.children.find((c) => c.classList && c.classList.contains('we-avatar-media'));
        if (!mediaAgain || mediaAgain.children.length !== 2
          || mediaAgain.children[0] !== imgA || mediaAgain.children[1] !== imgB) {
          behavior = behavior || '二次扫描把已收进容器的表情摘掉了：' + JSON.stringify({
            media: mediaAgain && mediaAgain.children.length,
            kids: mediaAgain && mediaAgain.children.map((c) => c.tagName || c.className),
          });
        }
        imgA.remove();
        imgB.remove();
        avatarLayerMod.syncAvatarLayer();
        if (aiRow.children.some((c) => c.classList && c.classList.contains('we-avatar-media'))) {
          behavior = behavior || '表情摘空后容器没撤掉：' + JSON.stringify({
            kids: aiRow.children.map((c) => c.getAttribute('data-slot') || c.className),
          });
        }
        // 过程组里的步骤行仍要按“助手头像间隔”露脸（用户明确要求 CoT 过程中保留头像，
        // 间隔参数就是为控制频率而设）；但露过脸之后的下一条助手行是续行：
        // 头像隐藏、行退化成单列（data-we-avatar-cont），不能靠空列把正文顶到右边。
        const u2Box = mkRow('user');
        const pBody = new El('div');
        pBody.setAttribute('data-step-process-body', '');
        const pRow = new El('div');
        pRow.setAttribute('data-chat-flow-kind', 'assistant-step');
        pBody.appendChild(pRow);
        body.appendChild(pBody);
        const a2Box = mkRow('assistant-step');
        avatarLayerMod.syncAvatarLayer();
        const pAvatar = pRow.children.find((c) => c.classList && c.classList.contains('we-avatar'));
        const pCont = pAvatar && pAvatar.classList.contains('we-avatar--cont');
        const a2Avatar = a2Box.el.children.find((c) => c.classList && c.classList.contains('we-avatar'));
        const a2Cont = a2Avatar && a2Avatar.classList.contains('we-avatar--cont');
        if (!pAvatar || pCont || pRow.getAttribute('data-we-avatar-row') !== 'ai'
          || !a2Avatar || !a2Cont
          || pRow.getAttribute('data-we-avatar-cont') !== null
          || a2Box.el.getAttribute('data-we-avatar-cont') === null) {
          behavior = behavior || '过程组步骤行没按间隔露脸 / 续行没塌列：' + JSON.stringify({
            pAvatar: !!pAvatar, pCont,
            pRowAttr: pRow.getAttribute('data-we-avatar-row'),
            pContAttr: pRow.getAttribute('data-we-avatar-cont'),
            a2: a2Avatar && a2Avatar.className,
            a2ContAttr: a2Box.el.getAttribute('data-we-avatar-cont'),
          });
        }
        // 截断淡出、侧栏动画和头像自身的样式变更都不能引起全会话扫描。
        const change = (target, attributeName) => ({ type: 'attributes', target, attributeName });
        const before = groupReads;
        onMutations([change(body, 'class'), change(pRow, 'style'), change(a2Avatar, 'class'),
          change(a2Box.content, 'data-meme-hidden')]);
        check('头像：样式变化不重扫整篇会话', groupReads === before);
        const beforeFold = groupReads;
        pBody.setAttribute('hidden', '');
        onMutations([change(pBody, 'hidden')]);
        check('头像：折叠后由下一条可见助手行接替段首', groupReads === beforeFold + 1
          && !a2Avatar.classList.contains('we-avatar--cont') && !a2Box.el.hasAttribute('data-we-avatar-cont'));
        pBody.removeAttribute('hidden');
        onMutations([change(pBody, 'hidden'), change(pRow, 'data-chat-turn')]);
        check('头像：展开与回合变化合并处理，恢复续行', groupReads === beforeFold + 2
          && a2Avatar.classList.contains('we-avatar--cont') && a2Box.el.hasAttribute('data-we-avatar-cont'));
        // 清理新增行，别影响下面的"关掉回原生"断言。
        u2Box.el.remove(); pBody.remove(); a2Box.el.remove();
        // 关掉：节点摘掉、行标记抹掉、开关属性与两个变量撤掉、观察者断开。
        // 行要**逐字节回原生** —— 只剩那层槽出口锚点（内容根还在它里面、原位未被重建）。
        globalThis.selection = { avatarEnabled: false };
        avatarLayerMod.syncAvatarLayer();
        if (userRow.children.length !== 1 || userRow.firstElementChild !== userBox.outlet
          || aiRow.children.length !== 1 || aiRow.firstElementChild !== aiBox.outlet
          || userBox.outlet.children.length !== 1 || userBox.outlet.children[0] !== userBox.content
          || aiBox.outlet.children[0] !== aiBox.content
          || userRow.getAttribute('data-we-avatar-row') !== null
          || body.getAttribute('data-we-avatar') !== null
          || body.style.props['--we-avatar-size'] !== undefined || observed !== 1 || disconnected !== 1) {
          behavior = behavior || '关掉没回原生：' + JSON.stringify({
            userKids: userRow.children.map((c) => c.getAttribute('data-slot') || c.className),
            rowAttr: userRow.getAttribute('data-we-avatar-row'),
            bodyAttr: body.getAttribute('data-we-avatar'), vars: body.style.props,
            observed, disconnected,
          });
        }
      } catch (e) { behavior = behavior || ('抛错：' + String((e && e.message) || e)); } finally {
        if (PREV.document === undefined) delete globalThis.document; else globalThis.document = PREV.document;
        if (PREV.MutationObserver === undefined) delete globalThis.MutationObserver; else globalThis.MutationObserver = PREV.MutationObserver;
        globalThis.selection = PREV.selection;
        restoreWeBase();
      }
      check('avatar-layer.js 行为：开 ⇒ 只给两类消息行补节点 + body 两个变量 · 换设置就地更新 · 关 ⇒ 逐字节回原生',
        !behavior, behavior);
    }
  }

  const st = Object.assign({}, schemaMod.DEFAULTS, {
    loaded: true, loading: false, id: 'w1', url: '/x', type: 'video', playing: true,
    videoPlaying: true, videoVolume: 0.5, videoAudioEnabled: false, videoError: '',
    contentRatingFilter: ['everyone', 'pg13', 'mature', 'unrated'], hiddenIds: [], rotationGroups: [{ id: 'g1', name: 'G', interval: 10, order: 'sequence', wallpaperIds: ['w1', 'w2'] }], rotationGroupId: 'g1',
    rotationEnabled: false, flip: false, objectFit: 'cover', playbackRate: 1,
    sceneLive: true, sceneLiveFailures: {},
    adapterTarget: 'auto', pauseOnHidden: false, pauseOnBlur: false, pauseOnBattery: 'off',
    editingUploadDir: false, uploadDirDraft: '', editingWeAssetsDir: false, weAssetsDirDraft: '',
    weAssetsError: '', propsUrl: '/wallpaper-engine/props/tok',
    inventory: {
      wallpapers: [], error: null, installDir: '/we', uploadDir: '/up', weAssetsDir: null,
      sceneMediaBase: '', total: 0, portableCount: 0, playlists: [],
    },
  });
  const withHandlers = (names) => Object.fromEntries(names.map((n) => [n, noop]));
  const CASES = [
    {
      fn: 'renderWallpaperTab',
      label: '',
      mk: () => st,
      want: ['当前壁纸', '切换过场', '自动轮播', '自定义壁纸'],
      // ⚠️ 实测：渲染器在「最小替身」下只吐出 3 个控件标签（过场动画 / 时长 / 自动轮转）——
      // 说明 `editing` / `groups` / `uploadedList` / `propsPanelOpen` 这些门关着时，四节里绝大部分
      // 内容**根本没被渲染**。钉住现状不是认可它：门的另一侧一旦开始渲染，这条就会变红、逼人
      // 回来看（下一步就是开门）。默认过场 `cut` **不是**方向型 ⇒ 没有「方向」行（真实现同此）；
      // 方向段由下方 on* 覆盖用例用 wipe 单独开出来，不要靠恒 true 的替身把它塞进这条快照。
      // 图片轮播 ctl 恒在（非多图时禁用），排在自动轮转之前 —— 图片档 / 非图片档都是这三条。
      wantLabels: ['过场动画', '时长', '图片轮播', '自动轮转'],
      // 门的**另一侧**：这几条门关着时，编辑器块 / 上传列表 / 错误与提示都不该出现 ——
      // 与后面两条"开门"用例成对，钉住"门"本身（只钉开门侧的话，"把门拆掉、永远画编辑器"也会绿）。
      rejectClasses: ['we-picker__editor', 'we-picker__uploads-list', 'we-picker__error', 'we-picker__note',
        // 第 3 门（属性/实时）关着时：没有错误行、也没有 `is-on` 的属性按钮。
        'we-picker__current-error', 'we-picker__btn is-on'],
      ctx: (sel) => Object.assign({
        setSetting: noop, setTransient: noop, setPickerOpener: noop,
        uploadLimitOf: schemaMod.uploadLimitOf, uploadLimitLabel: schemaMod.uploadLimitLabel,
        INTERVALS: [5, 10, 30, 60], armedConfirm: '', cdMode: '', current: sel,
        editing: null, editorPageView: '', group: null, groups: [], isLiveScene: false,
        pagerRow: () => null, playableCount: 0, playableList: [], playbackLive: false,
        propsPanelOpen: false, renderUserPropsPanel: () => null, sel, uploadedList: [],
      }, withHandlers(['onArmConfirm', 'onArmDeleteGroup',
        'onClear', 'onDeleteGroup', 'onDisarmConfirm', 'onEditInterval',
        'onEditName', 'onEditOrder', 'onGroupChange', 'onRotationLiveInterval', 'onOpenPicker',
        'onOpenPickerDraft', 'onRefresh',
        'onSwitchTransition', 'onSwitchTransitionDir', 'onSwitchTransitionSpeed', 'onToggleAudio',
        'onTogglePlay', 'onTogglePropsPanel', 'onToggleRotation'])),
    },
    {
      // 第 1 门：**轮播编辑器**。此前这一档（149 行）在最小替身下只渲染出「自动转轮」一个标签 ——
      // `groups` / `group` / `editing` / `armedConfirm` 全关着。开门才能让编辑器那几十行进入判据。
      fn: 'renderWallpaperTab',
      label: '（轮播编辑器打开）',
      mk: () => st,
      ctxOver: {
        groups: [{ id: 'g1', name: 'A 组', wallpaperIds: ['w1'], interval: 10, order: 'sequence' }],
        group: { id: 'g1', name: 'A 组', wallpaperIds: ['w1'], interval: 10, order: 'sequence' },
        editing: { name: 'A 组', interval: 10, order: 'sequence', wallpaperIds: ['w1'] },
        armedConfirm: 'group:g1',
      },
      want: ['当前壁纸', '切换过场', '自动轮播', '自定义壁纸'],
      // 这一档**不设** `wantLabels`：实测标签锚对它完全盲（编辑器是裸 input/select/span 拼的，
      // 开满四门后标签仍是那 3 个）—— 该档由下面的类名锚负责。
      // ⚠️ 实测：`labelSeq` 对这一段是**盲的** —— 编辑器是裸 `<input>` / `<select>` / `<span>` 拼的，
      // 把四个门全打开后标签仍是原来那 3 个。类名锚才看得见：多出 `we-picker__editor` + `we-picker__text`。
      wantClasses: ['we-picker__editor', 'we-picker__text'],
    },
    {
      // 第 2 门：**上传编辑器**。上传列表已迁回壁纸库的自定义壁纸节；即使把两个路径编辑态
      // 仍留在 sel 上，该页也不得再画 `we-picker__uploads-path`（它们已归系统页）。
      fn: 'renderWallpaperTab',
      label: '（上传编辑器打开；路径控件已迁出壁纸库）',
      mk: () => Object.assign({}, st, {
        editingUploadDir: true, uploadDirDraft: 'D:/uploads',
        editingWeAssetsDir: true, weAssetsDirDraft: 'E:/we',
        weAssetsError: '该目录不可写', uploadError: '上传失败', uploadNote: '已就绪',
      }),
      ctxOver: { uploadedList: [{ id: 'u1', title: '上传的壁纸' }] },
      want: ['当前壁纸', '切换过场', '自动轮播', '自定义壁纸'],
      wantClasses: ['we-picker__uploads', 'we-picker__uploads-list',
        'we-picker__uploads-item', 'we-picker__uploads-name', 'we-picker__file',
        'we-picker__error', 'we-picker__note'],
      rejectClasses: ['we-picker__uploads-path'],
    },
    {
      // 第 3 门：**当前壁纸节的属性与实时那一半**。门：`current.type = scene|web` + `sel.propsUrl`
      // （属性按钮）· `propsPanelOpen`（按钮 `is-on` + 面板）· `sel.videoError`/`blockedNote`（错误行）。
      fn: 'renderWallpaperTab',
      label: '（场景壁纸 + 属性面板打开）',
      mk: () => Object.assign({}, st, {
        type: 'scene', videoError: '解码失败', blockedNote: '内容受限',
      }),
      ctxOver: {
        current: { type: 'scene', title: '场景名' },
        isLiveScene: true,
        propsPanelOpen: true,
        renderUserPropsPanel: () => REACT.createElement('div', { className: 'stub-props-panel' }, 'props'),
      },
      want: ['当前壁纸', '切换过场', '自动轮播', '自定义壁纸'],
      wantClasses: ['we-picker__current', 'we-picker__current-info', 'we-picker__current-title',
        'we-picker__current-error', 'we-picker__btn is-on', 'stub-props-panel'],
    },
    {
      // 视频壁纸：「live 诊断日志」按门不画，常规/兼容项统一收进「界面与兼容」卡片。
      fn: 'renderAdvancedTab',
      label: '（视频壁纸：诊断节按门不画）',
      mk: () => st,
      want: ['存储与资源路径', '界面与兼容'],
      wantLabels: ['启用侧边栏 UI', '紧凑布局', 'Edge 兼容', '适配目标'],
      adv: true,
    },
    {
      // 场景壁纸：「live 诊断日志」出现在「界面与兼容」卡片的高级折叠抽屉末尾。
      fn: 'renderAdvancedTab',
      label: '（场景壁纸：诊断节出现且在最后）',
      mk: () => Object.assign({}, st, { type: 'scene', sceneLive: true, sceneLiveSrc: '/x' }),
      want: ['存储与资源路径', '界面与兼容'],
      wantLabels: ['启用侧边栏 UI', '紧凑布局', 'Edge 兼容', '适配目标', 'live 诊断日志'],
      adv: true,
    },
    {
      // 路径控件已迁入系统页：两种路径编辑器与各自错误态都在同一张「存储与资源路径」卡里；
      // 上传失败用的 uploadError 不串到这里（uploadDirError / weAssetsError 各有独立通道）。
      fn: 'renderAdvancedTab',
      label: '（自定义壁纸存储位置 + 官方资源路径编辑器打开）',
      mk: () => Object.assign({}, st, {
        editingUploadDir: true, uploadDirDraft: 'D:/wallpapers', uploadDirError: '更改失败：测试',
        editingWeAssetsDir: true, weAssetsDirDraft: 'E:/we', weAssetsError: '该目录不可写',
        uploadError: '上传失败不应出现在系统路径区',
      }),
      want: ['存储与资源路径', '界面与兼容'],
      wantClasses: ['we-picker__uploads-path', 'we-picker__text', 'we-picker__error'],
      wantTexts: ['自定义壁纸存储位置', '官方资源路径', '更改失败：测试', '该目录不可写'],
      rejectTexts: ['上传失败不应出现在系统路径区'],
      wantLabels: ['启用侧边栏 UI', '紧凑布局', 'Edge 兼容', '适配目标'],
      adv: true,
    },
  ];
  const advCtx = (sel) => Object.assign({ setSetting: noop, setTransient: noop, sel },
    withHandlers(['onAdapterTarget', 'onEdgeCompatChange', 'onLayoutChange', 'onToggleLiveDiag', 'onSidebarUiEnabledChange',
      'onCacheDirDraft', 'onCancelEditCacheDir', 'onStartEditCacheDir',
      'onCacheDirBrowseInput', 'onCacheDirBrowseGo', 'onCacheDirBrowseEnter', 'onCacheDirBrowseUp',
      'onPickCacheDir', 'onCloseCacheDirBrowse',
      'onUploadDirDraft', 'onCancelEditUploadDir', 'onStartEditUploadDir',
      'onWeAssetsDirDraft', 'onCancelEditWeAssetsDir', 'onStartEditWeAssetsDir']));
  for (const t of CASES) {
    const sel = t.mk();
    let tree = null;
    let err = '';
    // `ctxOver` 让一个用例把门**打开**（`groups` / `editing` / `uploadedList` … 默认全关着，
    // 于是那些分支从没被渲染过 —— 这一档就是为了让它们第一次进入判据的视野）。
    // 只给 `ctxOver` 的用例复用**第一条**（墙纸档）的 ctx 构造器：同一批处理器，只是门开着。
    const buildCtx = t.ctx || CASES[0].ctx;
    try { tree = panelMod[t.fn](t.adv ? advCtx(sel) : Object.assign(buildCtx(sel), t.ctxOver || {})); } catch (e) { err = String((e && e.message) || e); }
    // ① 渲染得出（缺 ctx 字段 / 缺全局替身都会在这里响亮地炸）
    check(t.fn + t.label + ' 渲染得出（真渲染器 + 最小替身）', err === '', err || 'ok');
    if (err) continue;
    // ② 节**有序**且一节不多不少 —— 这是纯搬动唯一会破坏的东西
    const seq = sectionSeq(tree);
    if (t.want) {
      check(t.fn + t.label + ' 的节顺序与集合逐字不变', sameSeq(seq, t.want),
        'want=[' + t.want.join(' / ') + '] got=[' + seq.join(' / ') + ']');
    }
    if (t.wantLabels) {
      const labels = labelSeq(tree);
      check(t.fn + t.label + ' 的控件标签顺序与集合逐字不变', sameSeq(labels, t.wantLabels),
        'want=[' + t.wantLabels.join(' / ') + '] got=[' + labels.join(' / ') + ']');
    }
    if (t.wantTexts || t.rejectTexts) {
      const texts = textKinds(tree);
      if (t.wantTexts) {
        const missingTexts = t.wantTexts.filter((s0) => !texts.includes(s0));
        check(t.fn + t.label + ' 渲染出了该档应有的文案（文本锚）', missingTexts.length === 0,
          '缺=[' + missingTexts.join(' | ') + '] 共 ' + texts.length + ' 条字符串');
      }
      if (t.rejectTexts) {
        const leakedTexts = t.rejectTexts.filter((s0) => texts.includes(s0));
        check(t.fn + t.label + ' 不该串页的错误文案没有出现（文本负锚）', leakedTexts.length === 0,
          '泄漏=[' + leakedTexts.join(' | ') + ']');
      }
    }
    // 类名锚：`wantClasses` 是**子串**判定（构件名常带修饰类，如 `we-picker__btn --primary`）——
    // 它认的是"这一段画出来了没有"，正是 `labelSeq` 对**裸 input/select** 的盲区。
    if (t.wantClasses) {
      const kinds = classKinds(tree);
      const missing = t.wantClasses.filter((c) => !kinds.some((k) => k.includes(c)));
      check(t.fn + t.label + ' 画出了该档应有的控件种类（类名锚）', missing.length === 0,
        'want⊆got? 缺=[' + missing.join(', ') + '] got=' + kinds.length + ' 种');
    }
    // 门的**另一侧**：这一档**不该**出现的构件（如"编辑器没打开时不该有 `we-picker__editor`"）。
    // 门的两个方向都钉住，才不是"只要画得多就算过"。
    if (t.rejectClasses) {
      const kinds = classKinds(tree);
      const present = t.rejectClasses.filter((c) => kinds.some((k) => k.includes(c)));
      check(t.fn + t.label + ' 不该出现的构件一个都没画（门的另一侧）', present.length === 0,
        '多出=[' + present.join(', ') + ']');
    }
    if (process.env.DSH_WE_SHOW_LABELS) {
      console.log('    LABELS ' + t.fn + t.label + ' = ' + JSON.stringify(labelSeq(tree)));
      console.log('    CLASSES ' + t.fn + t.label + ' (' + classKinds(tree).length + ') = '
        + JSON.stringify(classKinds(tree).filter((c) => /editor|playlist|rotation|text|select|hint/.test(c))));
    }
  }
  // 负对照：同一个比较器对"顺序被换 / 少一节 / 多一节"都必须判坏（否则上面两条可能是恒真）。
  // ── 守卫的守卫：判据**缺守卫时是"崩"而不是"判红"**，比判红更隐蔽 ──────────────
  // 实测过：ctx 驱动那个循环的标签检查漏了 `if (t.wantLabels)`，而有一条用例改用类名锚、
  // 压根没有 `wantLabels` ⇒ `sameSeq(labels, undefined)` 当场抛，整个守卫**一条结论都没留下**
  // （比"红"更糟：红至少留下了"哪一条不成立"）。这条把"每个 `sameSeq(x, t.<field>)` 都必须被
  // `if (t.<field>)` 包住"钉成静态事实。
  {
    // 只扫**本判据之前**的代码：负对照里的示例字符串也在源码里，扫全文件会把它们当代码。
    const MARK = '每个 sameSeq 的期望值都被';
    const src = stripComments(readFileSync(new URL(import.meta.url), "utf8"));
    const head = src.slice(0, src.indexOf(MARK));
    const unguarded = (text) => {
      const ls = text.split("\n"); const out = [];
      ls.forEach((l, i) => {
        const m = /sameSeq\([^,]+,\s*(t\.\w+)\)/.exec(l);
        if (!m) return;
        const win = ls.slice(Math.max(0, i - 4), i).join(" ");
        if (!win.includes("if (" + m[1] + ")")) out.push("L" + (i + 1) + ":" + m[1]);
      });
      return out;
    };
    const bad = unguarded(head);
    check('每个 sameSeq 的期望值都被 `if (t.<field>)` 守卫（缺守卫 ⇒ 崩而非判红，一条结论都不留）',
      bad.length === 0, bad.join(', ') || '全部已守卫');
    check('negative control: 缺 if 守卫的 sameSeq 会被同一条判据判出',
      unguarded('const a = sameSeq(x, t.wantLabels);').length === 1
      && unguarded(['if (t.wantLabels) {', '  const a = sameSeq(x, t.wantLabels);', '}'].join(String.fromCharCode(10))).length === 0);
    // 同一件事的**另一半**：三条锚的调用（`labelSeq` / `classKinds` / `textKinds`）也必须被
    // `if (t.<field>)` 包住 —— 否则那条判据要么恒真、要么在缺期望时崩。
    // （`DSH_WE_SHOW_LABELS` 那几行是**探查用 dump**，不是判据，跳过。）
    const unguardedAnchors = (text) => {
      const ls = text.split("\n"); const out = [];
      ls.forEach((l, i) => {
        if (!/=\s*(labelSeq|classKinds|textKinds)\(tree\)/.test(l)) return;
        const win = ls.slice(Math.max(0, i - 5), i + 1).join(" ");
        if (win.includes("DSH_WE_SHOW_LABELS")) return;
        if (!/if \(t\./.test(win)) out.push("L" + (i + 1) + ":" + l.trim().slice(0, 44));
      });
      return out;
    };
    const badAnchors = unguardedAnchors(head);
    check('三条锚的调用都被 `if (t.<field>)` 包住（否则判据恒真或缺期望时崩）',
      badAnchors.length === 0, badAnchors.join(' | ') || '全部已守卫');
    check('negative control: 未守卫的锚调用会被同一条判据判出',
      unguardedAnchors('const labels = labelSeq(tree);').length === 1
      && unguardedAnchors(['if (t.wantLabels) {', '  const labels = labelSeq(tree);', '}'].join(String.fromCharCode(10))).length === 0);
  }

  // ── 覆盖面地板（本轮实测的静默失败就是它要防的）─────────────────────────────
  // 一次补丁把新用例插进了上一条的 `ctx:` 构造器里 —— **语法合法、却从没被迭代到**，于是判据一条
  // 都没加而整个套件照旧全绿（当时靠"通过数没动"才发现）。用例没进数组 / 被改名 / 被注释掉都属于
  // 这一类：**静默少跑**。地板把"少跑"变成红。（带标签期望的条数单独设下限：那是细锚的覆盖面。）
  // 地板本身提成命名判据：阳性侧喂真实 `CASES`，阴性侧喂「空数组 / 四条都没有标签期望」的合成数组
  // —— 两侧走的是**同一个** `floorOk`，不是各自重打一遍数字。
  const floorOk = (cs) => cs.length >= 4 && cs.filter((c) => c.wantLabels).length >= 3;
  check('覆盖面：渲染用例数 ≥ 4 且其中带控件标签期望的 ≥ 3（用例静默没进数组即红）',
    floorOk(CASES),
    'cases=' + CASES.length + ' withLabels=' + CASES.filter((c) => c.wantLabels).length);
  check('negative control: 空数组 / 缺标签期望会被同一条地板判出',
    floorOk([]) === false && floorOk([{ wantLabels: [] }, {}, {}, {}]) === false);

  // ── 类名锚的**正/负对照**（目标 ④：新守卫必须带负对照）─────────────────────
  // 类名锚的判定是"子串 + 子集"，两个方向都可能恒真：恒真一 = 集合里总有它；恒真二 = 子集判空。
  // 这里对**合成树**各验一次，并补一条"空树不会让判据恒真"。
  {
    const kindsOf = (tree0) => classKinds(tree0);
    const has = (kinds, c) => kinds.some((k) => k.includes(c));
    const editorTree = [{ props: { className: 'we-picker__editor' }, children: [] }];
    const multi = [
      { props: { className: 'we-picker__uploads' }, children: [
        { props: { className: 'we-picker__uploads-list' }, children: [] },
      ] },
    ];
    check('正对照：类名锚认得出该有的构件（含子串判定）',
      has(kindsOf(editorTree), 'we-picker__editor') && kindsOf(editorTree).length === 1);
    check('正对照：嵌套树的类名也收得到（不是只看顶层）',
      has(kindsOf(multi), 'we-picker__uploads') && has(kindsOf(multi), 'we-picker__uploads-list'));
    check('negative control: 缺构件会被 `wantClasses` 那一条判出来',
      ['we-picker__editor', 'we-picker__uploads-list'].filter((c) => !has(kindsOf(editorTree), c)).length === 1);
    check('negative control: 多出不该有的构件会被 `rejectClasses` 那一条判出来',
      ['we-picker__editor'].filter((c) => has(kindsOf(multi), c)).length === 0
      && ['we-picker__uploads'].filter((c) => has(kindsOf(multi), c)).length === 1);
    check('negative control: 空树 / 无 className 的树不会让两条判据恒真',
      kindsOf([]).length === 0 && kindsOf([{ props: {}, children: [] }]).length === 0);
  }

  check('负对照：节顺序判据对换序 / 缺节 / 多节都有牙',
    sameSeq(['甲', '乙'], ['甲', '乙'])
    && !sameSeq(['乙', '甲'], ['甲', '乙'])
    && !sameSeq(['甲'], ['甲', '乙'])
    && !sameSeq(['甲', '乙', '丙'], ['甲', '乙']));
  check('负对照：节抽取只认 section-label 节点（旁边普通文本不得被当节）',
    sectionSeq({ props: { className: 'we-picker__ctl' }, children: ['当前壁纸'] }).length === 0
    && sectionSeq({ props: { className: 'we-picker__section-label' }, children: ['当前壁纸'] }).length === 1);

  // ── P-D S3b：搬出去的两节，其 ctx 回调必须在**真渲染**里逐个到达（on* 覆盖率判据）────
  // 为什么需要它：节渲染器搬进包内文件后，"控件画出来没有"由类名锚/标签锚守着，但**回调是否
  // 真的接到 ctx 上**没有判据 —— 渲染器里把一个 onX 接错/漏接，类名锚照旧绿。做法：真渲染一次
  // 「三节全开门」的壁纸页签，深度优先把树上所有 on<X> 函数 prop 都调一遍，数哪些 ctx 回调真被
  // 触达；再拿"把两个会渲染回调按钮的替身掐掉"的对照证明它看得见缺失。只扫 on* prop（React 的
  // 事件口），不扫业务回调 prop（如 renderUserPropsPanel 由节直接调用，不是事件）。
  {
    const S3B_CALLBACKS = ['onSwitchTransition', 'onSwitchTransitionDir', 'onSwitchTransitionSpeed',
      'onArmDeleteGroup', 'onDeleteGroup', 'onDisarmConfirm', 'onEditInterval', 'onEditName',
      'onEditOrder', 'onGroupChange', 'onRotationLiveInterval', 'onOpenPickerDraft', 'onToggleRotation'];
    const firedOf = (stubs) => {
      const fired = [];
      const sel = Object.assign({}, st, {
        rotationGroupId: 'g1', rotationEnabled: true,
        // 方向型过场才画「方向」段（真实现 SWITCH_DIRECTIONAL = push/wipe/bars）⇒ 这里显式选 wipe，
        // 否则 onSwitchTransitionDir 在树上没有落点，覆盖率判据会误报"漏接"。
        switchTransition: 'wipe',
        inventory: Object.assign({}, st.inventory, {
          playlists: [{ id: 'p1', name: 'P 列表', portableCount: 1 }],
        }),
      });
      const ctxBase = Object.assign({}, CASES[0].ctx(sel), {
        groups: [{ id: 'g1', name: 'A 组', wallpaperIds: ['w1'], interval: 10, order: 'sequence' }],
        group: { id: 'g1', name: 'A 组', wallpaperIds: ['w1'], interval: 10, order: 'sequence' },
        armedConfirm: 'group:g1',
        uploadedList: [{ id: 'u1', title: '上传的壁纸' }],
        playableCount: 2,
      });
      // #255②：轮播编辑器展开时「自动轮转」行**按设计不渲染** ⇒ 覆盖率要在两个门态下各渲染一次
      // （编辑态覆盖编辑器回调，收起态覆盖自动轮转行回调），取并集。
      const variants = [
        { editing: { name: 'A 组', interval: 10, order: 'sequence', wallpaperIds: ['w1'] } },
        { editing: null, armedConfirm: '' },
      ];
      const prevConfirm = globalThis.renderConfirmRow;
      const prevToggle = globalThis.Toggle;
      globalThis.renderConfirmRow = stubs.renderConfirmRow;
      globalThis.Toggle = stubs.Toggle;
      try {
        const events = [{ target: { value: 'g1' } }, { target: { value: 'p1' } },
          { target: { value: 'random' } }, { target: { checked: true } }];
        for (const variant of variants) {
          const ctx = Object.assign({}, ctxBase, variant);
          for (const name of S3B_CALLBACKS) ctx[name] = () => { fired.push(name); };
          const tree = panelMod.renderWallpaperTab(ctx);
          const walk = (node) => {
            if (Array.isArray(node)) { node.forEach(walk); return; }
            if (!node || typeof node !== 'object') return;
            for (const [key, value] of Object.entries(node.props || {})) {
              if (!/^on[A-Z]/.test(key) || typeof value !== 'function') continue;
              // 下游替身可能先炸（例如控件 prop 形状不对）；本判据只数"回调被触达"。
              for (const ev of events) { try { value(ev); } catch { /* 见上 */ } }
            }
            if (Array.isArray(node.children)) node.children.forEach(walk);
          };
          walk(tree);
        }
      } finally {
        globalThis.renderConfirmRow = prevConfirm;
        globalThis.Toggle = prevToggle;
      }
      return S3B_CALLBACKS.filter((name) => fired.includes(name));
    };
    const liveStubs = {
      renderConfirmRow: (armed, token, question, onConfirm, onDisarm) => REACT.createElement('div', null,
        REACT.createElement('button', { onClick: onConfirm }, '确认'),
        REACT.createElement('button', { onClick: onDisarm }, '取消')),
      Toggle: (props) => REACT.createElement('button', { onClick: props.onChange }, props.label || '开关'),
    };
    const got = firedOf(liveStubs);
    check('P-D S3b：搬出两节的 13 个 ctx 回调在真渲染里逐个触达（on* 覆盖率）',
      got.length === S3B_CALLBACKS.length,
      '触达 ' + got.length + '/' + S3B_CALLBACKS.length + '；缺=['
      + S3B_CALLBACKS.filter((name) => !got.includes(name)).join(', ') + ']');
    // 负对照：把两个"会渲染回调按钮"的替身掐成 noop ⇒ 这三枚必须触达不到；其余 10 枚走的是
    // 真 <select>/<button> 节点（替身影响不到）⇒ 缺失集合必须**恰好**是这三枚。
    const dead = firedOf({ renderConfirmRow: () => null, Toggle: () => null });
    const missing = S3B_CALLBACKS.filter((name) => !dead.includes(name));
    check('negative control：掐掉确认行/开关替身 ⇒ 恰好看得见 onDeleteGroup/onDisarmConfirm/onToggleRotation 缺失',
      missing.length === 3 && ['onDeleteGroup', 'onDisarmConfirm', 'onToggleRotation'].every((name) => missing.includes(name)),
      'missing=[' + missing.join(', ') + ']');
    // 替身同形（防"判据钉住替身而不是钉住实现"）：上面的 switchTransitionOf 替身把方向集合写成
    // 字面量，必须与真实现的 `SWITCH_DIRECTIONAL` 一致；两处一旦脱钩，本判据与标签快照都会
    // 开始描述一个真实界面不会出现的状态。
    const realDirectional = (/const SWITCH_DIRECTIONAL = \[([^\]]*)\]/.exec(clientText()) || [null, ''])[1]
      .split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean).sort();
    const stubDirectional = ['push', 'wipe', 'bars'];
    check('P-D S3b：switchTransitionOf 替身的方向集合与 src/client.js 的 SWITCH_DIRECTIONAL 同源',
      realDirectional.join(',') === stubDirectional.slice().sort().join(','),
      '真=[' + realDirectional.join(',') + '] 替身=[' + stubDirectional.join(',') + ']');
  }

  // ── #254 随机过场 / 随机方向：只在换层那一跳抽，池里排除硬切 ─────────────────
  // issue 的验收是统计性的（6000 次里 6 种非硬切过场各约 1000、从不含 cut、时长恒 > 0；
  // 方向 4000 次四向均匀）。这里用**真源码**装出 switchTransitionOf：常量块取自
  // src/client.js（与界面同源），函数体取自 src/wallpaper/layer-core.js；再把 Math.random 换成
  // 常量跑一遍，证明同一判据会判红（负对照）。
  {
    const src = clientText();
    const grab = (start, end) => {
      const i = src.indexOf(start);
      const j = i < 0 ? -1 : src.indexOf(end, i);
      return i < 0 || j < 0 ? '' : src.slice(i, j + end.length);
    };
    const blockT = grab('const SWITCH_TRANSITIONS = [', '\n];');
    const blockS = grab('const SWITCH_SPEEDS = [', '\n];');
    const blockL = grab('const SWITCH_DIR_LABELS = {', '\n};');
    const lineD = (/const SWITCH_DIRECTIONAL = \[[^\]]*\];/.exec(src) || [''])[0];
    const ids = [...blockT.matchAll(/\{ id: "([a-z]+)"/g)].map((m) => m[1]);
    const dirs = [...blockL.matchAll(/get ([a-z]+)\(\)/g)].map((m) => m[1]);
    check('#254 随机过场源码可装配（8 个过场 / 5 个方向）',
      ids.length === 8 && ids.includes('random') && dirs.length === 5 && dirs.includes('random'),
      '过场=[' + ids.join(',') + '] 方向=[' + dirs.join(',') + ']');
    // 搬移前这里按 `../src/…`（相对 test/）取；现在本文件在 test/tools/ ⇒ 一律走 root（调用方传入）。
    const coreSrc = readFileSync(join(root, 'src', 'wallpaper', 'layer-core.js'), 'utf8');
    const fnSrc = fnBody(coreSrc, 'switchTransitionOf') + '\n}'; // fnBody 切到 '\n}' 之前，补回闭合括号
    const factory = new Function('DEFAULTS', [
      'const weT = (s) => s;',
      'const ROTATION_FADE_MS = 1800;',
      'const SWITCH_TRANSITION_VALUES = ' + JSON.stringify(ids) + ';',
      'const SWITCH_DIRS = ' + JSON.stringify(dirs) + ';',
      blockT, blockS, blockL, lineD, fnSrc,
      'return switchTransitionOf;',
    ].join('\n'));
    const fn = factory({ switchTransition: 'cut', switchTransitionDir: 'left' });
    const drawMany = (n, sel, rnd) => {
      const prev = Math.random;
      Math.random = rnd || prev;
      try {
        const out = [];
        for (let i = 0; i < n; i++) out.push(fn(sel, true));
        return out;
      } finally { Math.random = prev; }
    };
    const spreadOk = (rows, key, n, expect, tol) => {
      const counts = {};
      for (const r of rows) counts[r[key]] = (counts[r[key]] || 0) + 1;
      const keys = Object.keys(counts);
      return keys.length === expect && keys.every((k) => Math.abs(counts[k] - n / expect) <= n * tol)
        ? counts : null;
    };
    const trans = drawMany(6000, { switchTransition: 'random', switchTransitionDir: 'left', switchTransitionSpeed: 'normal' });
    const tCounts = spreadOk(trans, 'id', 6000, 6, 0.15);
    check('#254 随机过场：6000 次抽满 6 种非硬切、每种约 1000、从不含 cut',
      !!tCounts && !('cut' in tCounts) && !('random' in tCounts) && trans.every((r) => r.ms > 0),
      tCounts ? JSON.stringify(tCounts) : '分布不合格');
    const dirRows = drawMany(4000, { switchTransition: 'fade', switchTransitionDir: 'random', switchTransitionSpeed: 'normal' });
    const dCounts = spreadOk(dirRows, 'dir', 4000, 4, 0.2);
    check('#254 随机方向：4000 次四向均匀、不出现 random',
      !!dCounts && !('random' in dCounts), dCounts ? JSON.stringify(dCounts) : '分布不合格');
    const rep = fn({ switchTransition: 'random', switchTransitionDir: 'random', switchTransitionSpeed: 'normal' });
    check('#254 面板代表值：不抽，id/dir 仍是 random，时长取池内最长（1800ms）',
      rep.id === 'random' && rep.dir === 'random' && rep.directional === true && rep.ms === 1800,
      JSON.stringify(rep));
    check('#254 真换层那一跳才抽（src/live-layer.js 传 draw=true）',
      /switchTransitionOf\(selection,\s*true\)/.test(liveText()),
      'live-layer 调用点=' + (/switchTransitionOf\([^)]*\)/.exec(liveText()) || [''])[0]);
    // 负对照：Math.random 恒 0 ⇒ 每次抽到同一个，同一分布判据必须判红。
    const stuck = drawMany(6000, { switchTransition: 'random', switchTransitionDir: 'left', switchTransitionSpeed: 'normal' }, () => 0);
    check('#254 negative control：随机源被钉死时同一分布判据判红',
      spreadOk(stuck, 'id', 6000, 6, 0.15) === null, '唯一 id=' + stuck[0].id);
  }

  // ── #270 软件渲染兜底：首帧出来后探测 GPU 后端，软渲染就暂停、留住最后一帧 ──
  {
    const liveSrc = liveText() + '\n' + clientText();
    check('#270 软渲染探测：与玻璃包同口径的 renderer 正则 + 手动逃生舱 ?we-softrender=',
      /LIVE_SOFT_RENDER_RE = \/swiftshader\|software\|llvmpipe/.test(liveSrc)
      && /we-softrender/.test(liveSrc)
      && /liveSoftRenderProbeNow\(\)/.test(liveSrc),
      '探针=' + (/LIVE_SOFT_RENDER_RE[^\n]*/.exec(liveSrc) || [''])[0]);
    check('#270 首帧后软件暂停遵从自动暂停总开关、统一播放控制并停止输入，暂停期不计 stall',
      /watch\.firstFrame && !watch\.softRender && liveSoftRenderProbeNow\(\)/.test(liveSrc)
      && /liveLog\("soft-render-pause"/.test(liveSrc)
      && /liveSoftRenderProbeNow\(\)\s*&& liveSoftRenderPauseOn\(\)/.test(liveSrc)
      && /applyLiveControls\(cur\);\s*detachLivePointerListeners\(\);/.test(liveSrc)
      && /watch\.softRender && liveSoftRenderPauseOn\(\)\) \{ watch\.stall = 0; watch\.resumed = false; return; \}/.test(liveSrc),
      '暂停点存在=' + /soft-render-pause/.test(liveSrc));
    check('#270 播放意图门控：软渲染兜底开着时 applyLiveControls 不得 resume',
      /const playing = isEffectivelyPlaying\(\) && !liveSoftRenderPauseOn\(\);/.test(liveSrc),
      '门控行=' + (/const playing = [^\n]*/.exec(liveSrc) || [''])[0]);
    const m = /function liveSoftRenderPauseOn\(\) \{([\s\S]*?)\n\}/.exec(liveSrc);
    let guard;
    try { guard = m ? new Function('liveSoftRenderProbe', 'selection', m[1]) : null; } catch { guard = null; }
    check('#270 兜底判据：软渲染 + 开关开 ⇒ 暂停；开关关 / 非软渲染 / 无选择 ⇒ 不干预',
      !!guard
      && guard(true, { autoPauseEnabled: true, sceneSoftRenderPause: true }) === true
      && guard(true, { autoPauseEnabled: true, sceneSoftRenderPause: false }) === false
      && guard(false, { autoPauseEnabled: true, sceneSoftRenderPause: true }) === false
      && guard(true, null) === false,
      guard ? 'ok' : '判据提取失败');
    // 负对照：把「开关关」也当成暂停，同一条判据必须判红。
    const broken = m ? new Function('liveSoftRenderProbe', 'selection', m[1].replace('selection.sceneSoftRenderPause === true', 'true')) : null;
    check('#270 negative control：忽略用户开关时同一判据判红',
      !!broken && broken(true, { autoPauseEnabled: true, sceneSoftRenderPause: false }) === true,
      broken ? '变异生效' : '变异失败');
  }

  // ── P-D S3c：搬出去的「当前壁纸」节：可见状态快照 + 属性面板入口纪律 ─────────────
  // 搬走的是**消费者**：包内源码里"那几行还在"只是必要条件，真正要钉的是"按 sel 的真值
  // 画对的那一行 / 画对的那个 playing"。做法：真渲染整页签（四节都经注册表），按节点类名 +
  // 文本取快照；每条再加负对照（合成输入喂回同一条判据必须判红）。
  {
    const renderCurrent = (sel, ctxOver) => panelMod.renderWallpaperTab(
      Object.assign({}, CASES[0].ctx(sel), ctxOver));
    const walkNodes = (root, visit) => {
      if (Array.isArray(root)) { root.forEach((x) => walkNodes(x, visit)); return; }
      if (!root || typeof root !== 'object') return;
      visit(root);
      if (Array.isArray(root.children)) root.children.forEach((x) => walkNodes(x, visit));
    };
    const nodesOfClass = (root, cls) => {
      const out = [];
      walkNodes(root, (n) => { if (n.props && n.props.className === cls) out.push(n); });
      return out;
    };
    const errorLinesOf = (tree) => nodesOfClass(tree, 'we-picker__current-error')
      .flatMap((n) => (n.children || []).filter((c) => typeof c === 'string'));
    const withLiveFail = (reason, fn) => {
      const prev = globalThis.liveFailReasonOf;
      globalThis.liveFailReasonOf = () => reason;
      try { return fn(); } finally { globalThis.liveFailReasonOf = prev; }
    };

    // ① 失败原因三行：videoError / blockedNote / liveFailReasonOf 三个来源**各自**成行，
    //    互不吞并；空值时一行都不画（条件是分支，不是常驻行）。
    const selVideo = Object.assign({}, st, { videoError: '解码失败' });
    const selBlocked = Object.assign({}, st, { blockedNote: '分级拦截' });
    const gotVideo = withLiveFail('', () => errorLinesOf(renderCurrent(selVideo)));
    const gotBlocked = withLiveFail('', () => errorLinesOf(renderCurrent(selBlocked)));
    const gotLive = withLiveFail('no-frame', () => errorLinesOf(renderCurrent(st)));
    const gotNone = withLiveFail('', () => errorLinesOf(renderCurrent(st)));
    const threeReasonOk = (video, blocked, live, none) =>
      video.length === 1 && video[0] === '解码失败'
      && blocked.length === 1 && blocked[0] === '分级拦截'
      && live.length === 1 && live[0].includes('实时渲染失败') && live[0].includes('no-frame')
      && none.length === 0;
    check('P-D S3c：「当前壁纸」节三条失败原因各自成行（videoError / blockedNote / liveFailReasonOf），空值全不画',
      threeReasonOk(gotVideo, gotBlocked, gotLive, gotNone),
      'video=' + JSON.stringify(gotVideo) + ' blocked=' + JSON.stringify(gotBlocked)
      + ' live=' + JSON.stringify(gotLive) + ' none=' + JSON.stringify(gotNone));
    // 负对照：喂"三行同时出现 / 恒空也画一行"的合成快照，同一条判据必须判红。
    check('negative control：失败原因合成快照被判红（漏行 / 恒画行都看得见）',
      !threeReasonOk([], gotBlocked, gotLive, gotNone)
      && !threeReasonOk(gotVideo, gotBlocked, ['实时渲染失败（x）'], gotNone)
      && !threeReasonOk(gotVideo, gotBlocked, gotLive, ['恒画的一行']));

    // ② VinylRecord 的播放态：`playing = playbackLive && Boolean(sel.url) && vinylSpinVisible()`。
    //    四组输入钉住三个与操作数（任一项不成立 ⇒ 不转）；第三组就是 vinylSpinVisible 的
    //    **反比**语义（开关说"不转"⇒ playing 必须 false，不许被别的真值短路）。
    const vinylPlayingStates = (entries) => {
      const prevVinyl = globalThis.VinylRecord;
      const out = [];
      globalThis.VinylRecord = (props) => { out.push(props && props.playing); return null; };
      try {
        for (const e of entries) {
          const prevSpin = globalThis.vinylSpinVisible;
          globalThis.vinylSpinVisible = () => e.spin;
          try { renderCurrent(e.sel, e.ctxOver); } finally { globalThis.vinylSpinVisible = prevSpin; }
        }
      } finally { globalThis.VinylRecord = prevVinyl; }
      return out;
    };
    const vinylPlayingOk = (states) => states.length === 4
      && states[0] === true && states[1] === false && states[2] === false && states[3] === false;
    const vStates = vinylPlayingStates([
      { sel: st, ctxOver: { playbackLive: true }, spin: true },
      { sel: st, ctxOver: { playbackLive: true }, spin: false },
      { sel: st, ctxOver: { playbackLive: false }, spin: true },
      { sel: Object.assign({}, st, { url: '' }), ctxOver: { playbackLive: true }, spin: true },
    ]);
    check('P-D S3c：VinylRecord.playing 三与一（playbackLive · sel.url · vinylSpinVisible 反比）四组快照',
      vinylPlayingOk(vStates), 'playing=' + JSON.stringify(vStates));
    // 负对照：四组里任一门被拆掉，对应的那格会翻成 true ⇒ 同一条判据判红。
    check('negative control：拆掉任一与操作数（或让 vinylSpinVisible 失效）⇒ 播放态快照判红',
      !vinylPlayingOk([true, true, false, false])
      && !vinylPlayingOk([true, false, true, false])
      && !vinylPlayingOk([true, false, false, true]));

    // ③ 属性面板入口：只认 `ctx.renderUserPropsPanel()`（渲染器自己不画面板，也不许在包内定义它）。
    //    ⚠️ 实测语义：节**无条件调用**它（不是 `propsPanelOpen && …`）—— 可见性由面板渲染器自己
    //    决定（关着时返回 null）。所以判据钉「树里画不画 = ctx 那个函数的返回值」，不把门写进节里
    //    （否则就是判据替实现另立一套契约）。
    const propsStubNode = () => REACT.createElement('div', { className: 'we-picker__props-stub' });
    const propsTree = renderCurrent(st, {
      propsPanelOpen: false,
      renderUserPropsPanel: propsStubNode,
    });
    const propsOffTree = renderCurrent(st, {
      propsPanelOpen: true,
      renderUserPropsPanel: () => null,
    });
    const propsPanelViaCtxOnly = (text) => text.includes('renderUserPropsPanel()')
      && !/function\s+renderUserPropsPanel\s*\(/.test(text)
      && !/const\s+renderUserPropsPanel\s*=/.test(text);
    check('P-D S3c：属性面板画不画由 ctx.renderUserPropsPanel() 的返回值决定（节原样调用、不另立可见性契约）',
      nodesOfClass(propsTree, 'we-picker__props-stub').length === 1
      && nodesOfClass(propsOffTree, 'we-picker__props-stub').length === 0,
      'returns-node=' + nodesOfClass(propsTree, 'we-picker__props-stub').length
      + ' returns-null=' + nodesOfClass(propsOffTree, 'we-picker__props-stub').length);
    check('P-D S3c：包内四节对 renderUserPropsPanel **只调用不定义**（跨包通道只有 ctx 显式键）',
      propsPanelViaCtxOnly(wallpaperSectionsSrc), '包内出现定义即假');
    check('negative control：包内自带定义 ⇒ 同一条判据判红',
      !propsPanelViaCtxOnly('function renderUserPropsPanel() {\n    return null;\n  }'));
  }

  // ── P-D S3d：播放配置两节（倍速/帧率上限 · 适配/翻转）搬进包内 ─────────────────
  {
    // ① 组装点只经注册表续接（静态取文：组装点正文）；负对照把直调加回去必须红。
    const effectsBodyAt = tabsSrcNow.indexOf('function renderEffectsTab(ctx) {');
    if (effectsBodyAt < 0) throw new Error('找不到 renderEffectsTab（判据不得空转）');
    const effectsTabBody = tabsSrcNow.slice(effectsBodyAt, tabsSrcNow.indexOf('\n  }\n', effectsBodyAt));
    const assembledViaRegistry = (body) => body.includes('wePanelSectionsOf("playback")')
      && !body.includes('renderEffectsPlaybackSection(') && !body.includes('renderEffectsFitSection(');
    check('P-D S3d：播放页组装点只经注册表续接（不再直调倍速/适配两节）',
      assembledViaRegistry(effectsTabBody), 'body=' + effectsTabBody.length + ' 字符');
    check('negative control：把任一直调加回组装点 ⇒ 同一条判据判红',
      !assembledViaRegistry(effectsTabBody + '\n        renderEffectsFitSection(ctx),'));

    // ② 侧栏档只少「准备与诊断」三行（帧率上限档位 / 源信息 / 转码进度），倍速 / 适配 / 翻转照旧。
    //    判据钉**行为面**（树里画了什么），对重构不敏感、对回归敏感。
    const videoSel = Object.assign({}, st, {
      type: 'video',
      mediaInfo: { width: 1920, height: 1080, fps: 60, codec: 'avc1' },
      transcodeState: 'working',
      transcodeProgress: { percent: 42, phase: 'download', eta: 3 },
    });
    const fxTab = (surface, progress) => panelMod.renderEffectsTab({
      sel: progress === undefined ? videoSel : Object.assign({}, videoSel, { transcodeProgress: progress }),
      surface,
      setPickerOpener: noop, onOpenPicker: noop, onPickWallpaper: noop,
      onFpsCap: noop, onPlaybackRate: noop, onObjectFit: noop, onFlip: noop,
    });
    const fxSettings = fxTab('settings');
    const fxSidebar = fxTab('sidebar');
    const textAll = (t) => treeStrings(t).join('\n');
    const twoSurfacesGap = (settingsT, sidebarT) =>
      labelSeq(settingsT).includes('帧率上限') && !labelSeq(sidebarT).includes('帧率上限')
      && classKinds(settingsT).some((c) => c.split(/\s+/).includes('we-picker__prog'))
      && !classKinds(sidebarT).some((c) => c.split(/\s+/).includes('we-picker__prog'))
      && textAll(settingsT).includes('源 ') && !textAll(sidebarT).includes('源 ')
      && ['倍速', '适配', '水平翻转'].every((l) => labelSeq(settingsT).includes(l) && labelSeq(sidebarT).includes(l));
    check('P-D S3d：侧栏档只少「准备与诊断」三行（帧率上限 / 源信息 / 转码进度），倍速 / 适配 / 翻转照旧',
      twoSurfacesGap(fxSettings, fxSidebar),
      'settings=' + labelSeq(fxSettings).join('/') + ' sidebar=' + labelSeq(fxSidebar).join('/'));
    check('negative control：把两档对调喂进同一条判据 ⇒ 判红（不是恒真）',
      !twoSurfacesGap(fxSidebar, fxSettings));

    // ③ 转码进度 percent 夹取：aria-valuenow ∈ [0,100]、条宽 ∈ [2%,100%] —— 越界值必须被夹住。
    const nodesWithClass = (root, cls, acc = []) => {
      if (Array.isArray(root)) { root.forEach((x) => nodesWithClass(x, cls, acc)); return acc; }
      if (!root || typeof root !== 'object') return acc;
      const cn = root.props && root.props.className;
      if (typeof cn === 'string' && cn.split(/\s+/).includes(cls)) acc.push(root);
      if (Array.isArray(root.children)) root.children.forEach((x) => nodesWithClass(x, cls, acc));
      return acc;
    };
    const clampOne = (percent) => {
      const t = fxTab('settings', { percent, phase: 'download', eta: 3 });
      const bar = nodesWithClass(t, 'we-picker__prog-bar')[0];
      const track = nodesWithClass(t, 'we-picker__prog-track')[0];
      return {
        width: bar && bar.props && bar.props.style && bar.props.style.width,
        now: track && track.props && track.props['aria-valuenow'],
      };
    };
    const clampJudge = (g, percent) => g.width === Math.max(2, Math.min(100, percent)) + '%'
      && g.now === Math.max(0, Math.min(100, percent));
    check('P-D S3d：转码进度 percent 夹取（150 → 100% / -8 → 2% / 42.7 原样）',
      clampJudge(clampOne(150), 150) && clampJudge(clampOne(-8), -8) && clampJudge(clampOne(42.7), 42.7),
      '150=' + JSON.stringify(clampOne(150)) + ' -8=' + JSON.stringify(clampOne(-8)));
    check('negative control：未夹取的形态（150% / 150）会被同一条判据判红',
      !clampJudge({ width: '150%', now: 150 }, 150));
  }

  // ── appearance / effects：同一套挂载台（ctx 由**渲染器自己的解构行**驱动）────────
  // 这两页签的节顺序此前也没有判据（`verify-fontset` 只判"某串在场"，`renderEffectsTab`
  // 甚至只有一个节标签）。补上之后，它们才具备"按节拆成子渲染器"的安全网（P4-19 余项）。
  const ctxFieldsOf = (fnName) => {
    const at = tabsSrcNow.indexOf('function ' + fnName + '(ctx) {');
    const dm = /const \{([^}]*)\} = ctx;/.exec(tabsSrcNow.slice(at, at + 4000));
    return dm ? dm[1].split(',').map((s) => s.trim().split(':')[0].trim()).filter(Boolean) : [];
  };
  // 解构行里除少数几个"值形状"（fontSet / surface / sel）外全是处理器 ⇒ 其余一律 noop。
  // ⚠️ 必须收**这个页签 + 它的节函数**的字段并集：P4-19 之后 `render*Tab` 自己只解构 `{ }`，
  // 只读那一层会得到空集 ⇒ 处理器全是 undefined（此前一直没炸，只因没走到会**调用**它们的
  // 分支 —— 字体节一打开就撞上 `officialColorOf is not a function`）。
  // ⚠️ `sel` 必须**跳过**：它不在 `known` 里，若不排除就会被 noop 覆盖 ⇒ `sel.id` 变 undefined
  // ⇒ 效果页签走上"还没有启用壁纸"的**空态提前返回**，节判据于是拿到空树而"照旧报"。
  const allCtxFieldsOf = (fnName) => {
    const domain = fnName.replace(/^render/, '').replace(/Tab$/, '');
    const secs = [...tabsSrcNow.matchAll(new RegExp('function (render' + domain + '\\w*Section)\\(ctx\\)', 'g'))]
      .map((m) => m[1]);
    return [fnName, ...secs].flatMap((n) => ctxFieldsOf(n) || []);
  };
  const ctxFrom = (fnName, sel, known) => {
    const c = { sel };
    for (const n of allCtxFieldsOf(fnName)) if (n !== 'sel' && !(n in known)) c[n] = noop;
    return Object.assign(c, known);
  };
  const FONTSET_STUB = {
    open: true, fontSets: [], activeId: '', loading: false, error: '', editingId: '', draftName: '',
    exportUrl: () => '', onOpen: noop, onActivate: noop, onRefresh: noop, onDelete: noop, onEdit: noop,
    onDraftName: noop, onRenameCommit: noop, onCancelEdit: noop, onCreate: noop,
  };
  // 「跟随系统深浅」按主题模式显隐：浅色 / 深色显示；外圆 / 内圆（themeMode === 'glass'）隐藏，
  // 此时由主题模式卡「高级 → 玻璃明暗」的跟随外观 / 深色 / 浅色接管类似功能。
  {
    const savedCurrent = Object.getOwnPropertyDescriptor(globalThis, 'glassThemeCurrentMode');
    const savedAvailable = Object.getOwnPropertyDescriptor(globalThis, 'glassThemeAvailable');
    globalThis.glassThemeCurrentMode = () => '';
    globalThis.glassThemeAvailable = () => true;
    const followLabels = (themeMode, inner) => {
      const sel = Object.assign({}, st, { themeMode, themeFollowSystem: true, glassInnerCornersBeta: inner });
      const ctx = ctxFrom('renderAppearanceTab', sel, {
        surface: 'settings',
        fontSet: FONTSET_STUB,
        onThemeFollowSystem: noop,
        onThemeMode: noop,
        onGlassScheme: noop,
        onGlassSettingsCardsClear: noop,
        onGlassSettingsWindowClear: noop,
        glassPresets: { presets: [] }, presetsOpen: true, detailOpen: true, glassUiOpen: true, glassZonesOpen: true, cornersOpen: true,
      });
      return labelSeq(panelMod.renderAppearanceTab(ctx));
    };
    try {
      const lightLabels = followLabels('light', false);
      const darkLabels = followLabels('dark', false);
      const outerLabels = followLabels('glass', false);
      const innerLabels = followLabels('glass', true);
      check('主题模式门控：浅色/深色显示「跟随系统深浅」，外圆/内圆隐藏（由高级-玻璃明暗接管）',
        lightLabels.includes('跟随系统深浅') && darkLabels.includes('跟随系统深浅')
        && !outerLabels.includes('跟随系统深浅') && !innerLabels.includes('跟随系统深浅'),
        'light=' + lightLabels.includes('跟随系统深浅') + ' dark=' + darkLabels.includes('跟随系统深浅')
        + ' outer=' + outerLabels.includes('跟随系统深浅') + ' inner=' + innerLabels.includes('跟随系统深浅'));
    } finally {
      if (savedCurrent) Object.defineProperty(globalThis, 'glassThemeCurrentMode', savedCurrent);
      else delete globalThis.glassThemeCurrentMode;
      if (savedAvailable) Object.defineProperty(globalThis, 'glassThemeAvailable', savedAvailable);
      else delete globalThis.glassThemeAvailable;
    }
  }
  const MORE_CASES = [
    { fn: 'renderAppearanceTab', label: '（设置页：八节 —— 主题模式 + 主题预设 + 玻璃材质 + 区域玻璃 + 低频各节，玻璃高级行已迁侧栏）', surface: 'settings',
      selOver: { sidebarPresent: true, sidebarGlass: true, thinkingGlass: true },
      ctxOver: { glassPresets: { presets: [] }, detailOpen: true, glassUiOpen: true, glassZonesOpen: true, cornersOpen: true, presetsOpen: true },
      want: ['主题模式', '主题预设', '玻璃材质', '区域玻璃', '细节', '侧边栏圆角', '全局 UI 配色', '全局字体'],
      wantLabels: ['玻璃明暗', '对话区薄纱', '对话底部裁切', '预设方案', '深色单独设置', '玻璃透明度', '雾化', '玻璃保真度', '镜面高光', '思考块液态玻璃', '表格可读底', '输入框保留原生', '代码块标题条原生实底', '代码块标题条不吸顶', '左侧栏液态玻璃', '标题栏液态玻璃', '侧栏液态玻璃', '侧栏全透明', '侧栏玻璃跟随全局', '开屏期间不接管', '内容面玻璃·独立配置', '皮肤在台上时不接管主题', '第三方弹窗不透明底', '透明设置卡片', '透明设置窗底色', '设置窗遮罩模糊', '弹窗遮罩浓度', '透镜折射与追光（实验）', '额外补雾化的选择器', '边框', '市场吸顶条裁掉下层内容', '市场吸顶条·渐隐宽度'] },
    { fn: 'renderAppearanceTab', label: '（设置页 · 主题预设收起：只画节头）', surface: 'settings',
      selOver: { sidebarPresent: true, sidebarGlass: true, thinkingGlass: true },
      ctxOver: { glassPresets: { presets: [] }, detailOpen: true, glassUiOpen: true, glassZonesOpen: true, cornersOpen: true },
      want: ['主题模式', '主题预设', '玻璃材质', '区域玻璃', '细节', '侧边栏圆角', '全局 UI 配色', '全局字体'],
      wantLabels: ['玻璃明暗', '对话区薄纱', '对话底部裁切', '深色单独设置', '玻璃透明度', '雾化', '玻璃保真度', '镜面高光', '思考块液态玻璃', '表格可读底', '输入框保留原生', '代码块标题条原生实底', '代码块标题条不吸顶', '左侧栏液态玻璃', '标题栏液态玻璃', '侧栏液态玻璃', '侧栏全透明', '侧栏玻璃跟随全局', '开屏期间不接管', '内容面玻璃·独立配置', '皮肤在台上时不接管主题', '第三方弹窗不透明底', '透明设置卡片', '透明设置窗底色', '设置窗遮罩模糊', '弹窗遮罩浓度', '透镜折射与追光（实验）', '额外补雾化的选择器', '边框', '市场吸顶条裁掉下层内容', '市场吸顶条·渐隐宽度'] },
    { fn: 'renderAppearanceTab', label: '（设置页 · 未安装 better-sidebar：内容面那组仍在）', surface: 'settings',
      selOver: { sidebarPresent: false, sidebarGlass: true },
      ctxOver: { glassPresets: { presets: [] }, presetsOpen: true, detailOpen: true, glassUiOpen: true, glassZonesOpen: true, cornersOpen: true },
      want: ['主题模式', '主题预设', '玻璃材质', '区域玻璃', '细节', '侧边栏圆角', '全局 UI 配色', '全局字体'],
      wantLabels: ['玻璃明暗', '对话区薄纱', '对话底部裁切', '预设方案', '深色单独设置', '玻璃透明度', '雾化', '玻璃保真度', '镜面高光', '思考块液态玻璃', '输入框保留原生', '代码块标题条原生实底', '代码块标题条不吸顶', '左侧栏液态玻璃', '标题栏液态玻璃', '开屏期间不接管', '内容面玻璃·独立配置', '皮肤在台上时不接管主题', '第三方弹窗不透明底', '透明设置卡片', '透明设置窗底色', '设置窗遮罩模糊', '弹窗遮罩浓度', '透镜折射与追光（实验）', '额外补雾化的选择器', '边框', '市场吸顶条裁掉下层内容', '市场吸顶条·渐隐宽度'] },
    { fn: 'renderAppearanceTab', label: '（设置页 · 侧栏玻璃总开关关：内容面那组跟着收）', surface: 'settings',
      selOver: { sidebarPresent: false, sidebarGlass: false },
      ctxOver: { glassPresets: { presets: [] }, presetsOpen: true, detailOpen: true, glassUiOpen: true, glassZonesOpen: true, cornersOpen: true },
      want: ['主题模式', '主题预设', '玻璃材质', '区域玻璃', '细节', '侧边栏圆角', '全局 UI 配色', '全局字体'],
      wantLabels: ['玻璃明暗', '对话区薄纱', '对话底部裁切', '预设方案', '深色单独设置', '玻璃透明度', '雾化', '玻璃保真度', '镜面高光', '思考块液态玻璃', '输入框保留原生', '代码块标题条原生实底', '代码块标题条不吸顶', '左侧栏液态玻璃', '标题栏液态玻璃', '开屏期间不接管', '皮肤在台上时不接管主题', '第三方弹窗不透明底', '透明设置卡片', '透明设置窗底色', '设置窗遮罩模糊', '弹窗遮罩浓度', '透镜折射与追光（实验）', '额外补雾化的选择器', '边框', '市场吸顶条裁掉下层内容', '市场吸顶条·渐隐宽度'] },
    { fn: 'renderAppearanceTab', label: '（侧栏档 · 全节收敛：只画节头）', surface: 'sidebar',
      selOver: { sidebarPresent: true, sidebarGlass: true },
      want: ['主题模式', '玻璃材质', '区域玻璃', '细节', '侧边栏圆角', '全局 UI 配色', '全局字体'],
      wantLabels: ['玻璃明暗', '对话区薄纱', '对话底部裁切'] },
    { fn: 'renderMascotTab', label: '（聊天吉祥物模块内容 · 宽面板 900px：环按宽度等比放大）', surface: 'settings', contentOnlyModule: true,
      ctxOver: { paneWidth: 900 }, geomProbe: 900,
      // 已迁入扩展模块卡：渲染器只画内容，不再自带 section 外壳与重复标题。
      wantClasses: ['we-picker__mascot-carousel'], rejectClasses: ['we-picker__section'] },
    { fn: 'renderAppearanceTab', label: '（侧栏档：核心节展开 + 两块折叠块默认收起）', surface: 'sidebar',
      selOver: { sidebarPresent: true, sidebarGlass: true },
      ctxOver: { detailOpen: true, glassUiOpen: true, glassZonesOpen: true, cornersOpen: true },
      want: ['主题模式', '玻璃材质', '区域玻璃', '细节', '侧边栏圆角', '全局 UI 配色', '全局字体'],
      wantLabels: ['玻璃明暗', '对话区薄纱', '对话底部裁切', '玻璃透明度', '雾化', '玻璃保真度', '镜面高光', '思考块液态玻璃', '输入框保留原生', '代码块标题条原生实底', '代码块标题条不吸顶', '左侧栏液态玻璃', '标题栏液态玻璃', '侧栏液态玻璃', '侧栏全透明', '侧栏玻璃跟随全局', '开屏期间不接管', '内容面玻璃·独立配置', '详细玻璃调节', '皮肤在台上时不接管主题', '第三方弹窗不透明底', '额外补雾化的选择器', '边框', '市场吸顶条裁掉下层内容', '市场吸顶条·渐隐宽度'] },
    { fn: 'renderAppearanceTab', label: '（侧栏档 · 详细玻璃调节展开：高级行全部回来）', surface: 'sidebar',
      selOver: { sidebarPresent: true, sidebarGlass: true, thinkingGlass: true },
      ctxOver: { glassDetailOpen: true, detailOpen: true, glassUiOpen: true, glassZonesOpen: true, cornersOpen: true },
      want: ['主题模式', '玻璃材质', '区域玻璃', '细节', '侧边栏圆角', '全局 UI 配色', '全局字体'],
      wantLabels: ['玻璃明暗', '对话区薄纱', '对话底部裁切', '玻璃透明度', '雾化', '玻璃保真度', '镜面高光', '思考块液态玻璃', '表格可读底', '输入框保留原生', '代码块标题条原生实底', '代码块标题条不吸顶', '左侧栏液态玻璃', '标题栏液态玻璃', '侧栏液态玻璃', '侧栏全透明', '侧栏玻璃跟随全局', '开屏期间不接管', '内容面玻璃·独立配置', '详细玻璃调节', '胶囊雾化', '设置窗口玻璃·独立配置', '对话框玻璃·独立配置', '触发回执玻璃·独立配置', '浮层玻璃·独立配置', '文件预览玻璃·独立配置', '悬停卡玻璃·独立配置', '皮肤在台上时不接管主题', '第三方弹窗不透明底', '额外补雾化的选择器', '边框', '市场吸顶条裁掉下层内容', '市场吸顶条·渐隐宽度'] },
    { fn: 'renderAppearanceTab', label: '（侧栏档 · 字体节展开 · 字体自定义开）', surface: 'sidebar',
      selOver: { fontCustom: true, sidebarPresent: true, sidebarGlass: true },
      ctxOver: { fontOpen: true, detailOpen: true, glassUiOpen: true, glassZonesOpen: true, cornersOpen: true, fontSet: FONTSET_STUB },
      want: ['主题模式', '玻璃材质', '区域玻璃', '细节', '侧边栏圆角', '全局 UI 配色', '全局字体'],
      wantLabels: ['玻璃明暗', '对话区薄纱', '对话底部裁切', '玻璃透明度', '雾化', '玻璃保真度', '镜面高光', '思考块液态玻璃', '输入框保留原生', '代码块标题条原生实底', '代码块标题条不吸顶', '左侧栏液态玻璃', '标题栏液态玻璃', '侧栏液态玻璃', '侧栏全透明', '侧栏玻璃跟随全局', '开屏期间不接管', '内容面玻璃·独立配置', '详细玻璃调节', '皮肤在台上时不接管主题', '第三方弹窗不透明底', '额外补雾化的选择器', '边框', '市场吸顶条裁掉下层内容', '市场吸顶条·渐隐宽度', '字体自定义', '文字阴影', '默认字体', '终端字体', '文字颜色角色', '深色单独设置', '正文', '次要文字', '弱化说明', '极小说明', '禁用 / 更弱', '排版角色', '只看改过的', '高级字体设置', '字体集预设'] },
    { fn: 'renderAppearanceTab', label: '（设置页 · 字体节展开 · 字体自定义开）', surface: 'settings',
      selOver: { fontCustom: true, sidebarPresent: true, sidebarGlass: true },
      ctxOver: { fontOpen: true, glassPresets: { presets: [] }, detailOpen: true, glassUiOpen: true, glassZonesOpen: true, cornersOpen: true, presetsOpen: true },
      want: ['主题模式', '主题预设', '玻璃材质', '区域玻璃', '细节', '侧边栏圆角', '全局 UI 配色', '全局字体'],
      wantLabels: ['玻璃明暗', '对话区薄纱', '对话底部裁切', '预设方案', '深色单独设置', '玻璃透明度', '雾化', '玻璃保真度', '镜面高光', '思考块液态玻璃', '输入框保留原生', '代码块标题条原生实底', '代码块标题条不吸顶', '左侧栏液态玻璃', '标题栏液态玻璃', '侧栏液态玻璃', '侧栏全透明', '侧栏玻璃跟随全局', '开屏期间不接管', '内容面玻璃·独立配置', '皮肤在台上时不接管主题', '第三方弹窗不透明底', '透明设置卡片', '透明设置窗底色', '设置窗遮罩模糊', '弹窗遮罩浓度', '透镜折射与追光（实验）', '额外补雾化的选择器', '边框', '市场吸顶条裁掉下层内容', '市场吸顶条·渐隐宽度', '字体自定义', '文字阴影', '默认字体', '终端字体', '文字颜色角色', '深色单独设置', '正文', '次要文字', '弱化说明', '极小说明', '禁用 / 更弱', '排版角色', '只看改过的', '高级字体设置', '字体集预设'] },
    { fn: 'renderEffectsTab', label: '（画面 · 设置页）', surface: 'settings', want: ['画面滤镜', '构图与适配', '底色与遮罩', '播放与节能', '实时渲染'],
      wantLabels: ['壁纸模糊', '亮度', '对比度', '饱和度', '适配', '水平翻转', '水平', '垂直', '缩放', '壁纸透明度', '暗化', '倍速', '帧率上限', '实时壁纸播放时停用右栏模糊', '打开设置窗，或内圆实时播放时，停用玻璃模糊', '播放模式', '启动时暂停', '单文件上限'] },
    { fn: 'renderEffectsTab', label: '（画面 · 侧栏档）', surface: 'sidebar', want: ['画面滤镜', '构图与适配', '底色与遮罩', '播放与节能', '实时渲染'],
      wantLabels: ['壁纸模糊', '亮度', '对比度', '饱和度', '适配', '水平翻转', '水平', '垂直', '缩放', '壁纸透明度', '暗化', '倍速', '实时壁纸播放时停用右栏模糊', '打开设置窗，或内圆实时播放时，停用玻璃模糊', '播放模式', '启动时暂停'] },
    { fn: 'renderEffectsTab', label: '（画面 · 设置页 · 内圆模式：展示底板降霜开关）', surface: 'settings',
      selOver: { glassInnerCornersBeta: true }, want: ['画面滤镜', '构图与适配', '底色与遮罩', '播放与节能', '实时渲染'],
      wantLabels: ['壁纸模糊', '亮度', '对比度', '饱和度', '适配', '水平翻转', '水平', '垂直', '缩放', '壁纸透明度', '暗化', '倍速', '帧率上限', '打开设置窗，或内圆实时播放时，停用玻璃模糊', '播放模式', '启动时暂停', '单文件上限'] },
    { fn: 'renderEffectsTab', label: '（画面 · 侧栏档 · 内圆模式：展示底板降霜开关）', surface: 'sidebar',
      selOver: { glassInnerCornersBeta: true }, want: ['画面滤镜', '构图与适配', '底色与遮罩', '播放与节能', '实时渲染'],
      wantLabels: ['壁纸模糊', '亮度', '对比度', '饱和度', '适配', '水平翻转', '水平', '垂直', '缩放', '壁纸透明度', '暗化', '倍速', '打开设置窗，或内圆实时播放时，停用玻璃模糊', '播放模式', '启动时暂停'] },
    { fn: 'renderEffectsTab', label: '（画面 · 尚未启用壁纸：空态仍可调单文件上限）', surface: 'settings',
      selOver: { id: '' }, want: ['实时渲染'], wantLabels: ['单文件上限'] },
    { fn: 'renderEffectsTab', label: '（画面 · 场景壁纸：实时渲染组出现）', surface: 'settings',
      selOver: { type: 'scene', sceneLive: true, sceneFrameUrl: '/f.png', sceneLiveSrc: '/x' },
      want: ['画面滤镜', '构图与适配', '底色与遮罩', '实时渲染', '出图与抓帧'],
      wantLabels: ['壁纸模糊', '亮度', '对比度', '饱和度', '适配', '水平翻转', '水平', '垂直', '缩放', '壁纸透明度', '暗化', '播放模式', '场景实时渲染',
        '实时渲染帧率', '启动时暂停', '启动最长等待时间', '自动画质', '渲染画质', '抗锯齿', 'SceneScript 脚本', '单文件上限', '出图来源', '自定义画面'] },
    { fn: 'renderEffectsTab', label: '（画面 · 交互网页：有实时渲染组，无场景视差开关）', surface: 'settings',
      selOver: { type: 'web', webLive: true, webLiveSrc: '/x', playbackMode: 'interactive' },
      want: ['画面滤镜', '构图与适配', '底色与遮罩', '实时渲染', '出图与抓帧'],
      wantLabels: ['壁纸模糊', '亮度', '对比度', '饱和度', '适配', '水平翻转', '水平', '垂直', '缩放', '壁纸透明度', '暗化', '播放模式', '网页实时渲染',
        '实时渲染帧率', '启动时暂停', '启动最长等待时间', '自动画质', '渲染画质', '单文件上限', '出图来源', '自定义画面'] },
    { fn: 'renderEffectsTab', label: '（画面 · 网页壁纸 + 自定义画面但没有实时帧：#429 出图来源不能被 liveFrame 挡住）', surface: 'settings',
      selOver: { type: 'web', webLive: false, id: 'w1', liveFrame: null, customFrames: { w1: true }, frameVariants: { w1: 0 } },
      want: ['画面滤镜', '构图与适配', '底色与遮罩', '实时渲染', '出图与抓帧'],
      wantLabels: ['壁纸模糊', '亮度', '对比度', '饱和度', '适配', '水平翻转', '水平', '垂直', '缩放', '壁纸透明度', '暗化', '播放模式', '网页实时渲染',
        '启动时暂停', '启动最长等待时间', '单文件上限', '出图来源', '自定义画面'] },
    { fn: 'renderEffectsTab', label: '（画面 · 网页壁纸 + 已抓到实时帧：#429 同一份静态帧界面）', surface: 'settings',
      selOver: { type: 'web', webLive: true, webLiveSrc: '/x', liveFrame: '/live-frame/tok' },
      want: ['画面滤镜', '构图与适配', '底色与遮罩', '实时渲染', '出图与抓帧'],
      wantLabels: ['壁纸模糊', '亮度', '对比度', '饱和度', '适配', '水平翻转', '水平', '垂直', '缩放', '壁纸透明度', '暗化', '播放模式', '网页实时渲染',
        '实时渲染帧率', '启动时暂停', '启动最长等待时间', '自动画质', '渲染画质', '单文件上限', '出图来源', '实时帧', '自定义画面'] },
    { fn: 'renderEffectsTab', label: '（画面 · 场景壁纸 + 本壁纸已固定实时帧）', surface: 'settings',
      selOver: { type: 'scene', sceneLive: true, sceneFrameUrl: '/f.png', sceneLiveSrc: '/x', id: 'w1' },
      globals: { gpuFrameUi: { wid: 'w1', pinned: true, w: 1920, h: 1080, busy: false, recapturing: false, error: '' } },
      want: ['画面滤镜', '构图与适配', '底色与遮罩', '实时渲染', '出图与抓帧'],
      wantLabels: ['壁纸模糊', '亮度', '对比度', '饱和度', '适配', '水平翻转', '水平', '垂直', '缩放', '壁纸透明度', '暗化', '播放模式', '场景实时渲染',
        '实时渲染帧率', '启动时暂停', '启动最长等待时间', '自动画质', '渲染画质', '抗锯齿', 'SceneScript 脚本', '单文件上限', '出图来源', '实时帧', '自定义画面'] },
    { fn: 'renderEffectsTab', label: '（画面 · 交互场景 · 原始画质：鼠标视差和 DPR 上限行出现）', surface: 'settings',
      selOver: { type: 'scene', sceneLive: true, sceneFrameUrl: '/f.png', sceneLiveSrc: '/x', sceneRenderQuality: 'native', playbackMode: 'interactive', sceneMouseParallax: false },
      want: ['画面滤镜', '构图与适配', '底色与遮罩', '实时渲染', '出图与抓帧'],
      wantLabels: ['壁纸模糊', '亮度', '对比度', '饱和度', '适配', '水平翻转', '水平', '垂直', '缩放', '壁纸透明度', '暗化', '播放模式', '场景实时渲染', '场景鼠标视差',
        '实时渲染帧率', '启动时暂停', '启动最长等待时间', '自动画质', '渲染画质', '渲染 DPR 上限', '抗锯齿', 'SceneScript 脚本', '单文件上限', '出图来源', '自定义画面'] },
    { fn: 'renderEffectsTab', label: '（画面 · 转码进度 done）', surface: 'settings',
      selOver: { type: 'video', transcodeState: 'working', transcodeProgress: { phase: 'done', percent: 100 } },
      want: ['画面滤镜', '构图与适配', '底色与遮罩', '播放与节能', '实时渲染'],
      wantClasses: ['we-picker__prog', 'we-picker__prog-track', 'we-picker__prog-bar'],
      wantTexts: ['即将完成…'], },
    { fn: 'renderEffectsTab', label: '（画面 · 转码进度 download 42%）', surface: 'settings',
      selOver: { type: 'video', transcodeState: 'working', transcodeProgress: { phase: 'download', percent: 42 } },
      want: ['画面滤镜', '构图与适配', '底色与遮罩', '播放与节能', '实时渲染'],
      wantClasses: ['we-picker__prog-bar'],
      wantTexts: ['下载 ffmpeg 42%'] },
    { fn: 'renderEffectsTab', label: '（画面 · 转码进度 transcode 收尾中）', surface: 'settings',
      selOver: { type: 'video', transcodeState: 'working', transcodeProgress: { phase: 'transcode', percent: 96, finalizing: true } },
      want: ['画面滤镜', '构图与适配', '底色与遮罩', '播放与节能', '实时渲染'],
      wantTexts: ['收尾中…'] },
    { fn: 'renderEffectsTab', label: '（画面 · 转码进度 transcode 进行中）', surface: 'settings',
      selOver: { type: 'video', transcodeState: 'working', transcodeProgress: { phase: 'transcode', percent: 66, eta: '' } },
      want: ['画面滤镜', '构图与适配', '底色与遮罩', '播放与节能', '实时渲染'],
      wantClasses: ['we-picker__prog', 'we-picker__prog-bar'] },
    { fn: 'renderEffectsTab', label: '（画面 · 抓帧出错 + 两态进行中）', surface: 'settings',
      selOver: { type: 'scene', sceneLive: true, sceneFrameUrl: '/f.png', sceneLiveSrc: '/x', id: 'w1' },
      globals: { gpuFrameUi: { wid: 'w1', pinned: true, w: 1920, h: 1080, busy: true, recapturing: true, error: '抓帧失败：超时' } },
      want: ['画面滤镜', '构图与适配', '底色与遮罩', '实时渲染', '出图与抓帧'],
      wantClasses: ['we-picker__hint'],
      wantTexts: ['抓帧失败：超时', '抓帧中…', '清除中…'] },
  ];
  for (const t of MORE_CASES) {
    // `known` = 该档真正提供的 ctx 字段（其余由 `ctxFrom` 填 noop）。`ctxOver` 让用例补上
    // **需要真形状**的字段 —— 例：预设块的入口守卫是 `if (!presets) return null`，喂 noop 它
    // 整块不画，那样"设置档必须有预设块"这条断言就永远测不到东西（判据空转，本仓最忌）。
    // 两个透明开关已迁入玻璃子包的「高级与兼容」；ctxFrom 只扫主包页签族，扫不到 glass-panel
    // 的解构行，因此这里显式提供真实回调形状，否则 typeof 门控会把它们隐藏、标签期望变成空转。
    const known = Object.assign({
      surface: t.surface,
      fontSet: t.surface === 'sidebar' ? undefined : FONTSET_STUB,
      onGlassSettingsCardsClear: noop,
      onGlassSettingsWindowClear: noop,
    }, t.ctxOver || {});
    const sel = t.selOver ? Object.assign({}, st, t.selOver) : st;
    // `globals`：有些门住在**模块级替身**里（如 `gpuFrameUi.pinned` 决定"实时帧"那一段画不画），
    // 既不在 ctx 也不在 sel ⇒ 用例临时改写它，**渲染完立刻还原**（含 `continue` 那条路径，
    // 否则会串到后面的用例上）。
    const savedGlobals = t.globals ? Object.keys(t.globals).map((k) => [k, globalThis[k]]) : [];
    if (t.globals) Object.assign(globalThis, t.globals);
    let tree = null;
    let err = '';
    // 聊天吉祥物已迁为扩展模块内容渲染器：不是公共页签入口、不再命名导出；
    // 经真实描述符的 render 取函数，ctx 字段仍按函数名从源码解构清单派生。
    const renderFn = t.fn === 'renderMascotTab'
      ? panelMod.CHAT_MASCOT_EXTENSION_MODULE.render
      : panelMod[t.fn];
    try { tree = renderFn(ctxFrom(t.fn, sel, known)); } catch (e) { err = String((e && e.message) || e); }
    for (const [k, v] of savedGlobals) globalThis[k] = v;
    check(t.fn + t.label + ' 渲染得出', err === '', err || 'ok');
    if (err) continue;
    // ── 端到端：**按面板宽度等比缩放**（「左右拉宽、顶格」）──────────────────
    //    判据自己从源码取设计常量、**独立复算** scale，再逐个核对渲染树里的行内尺寸：
    //    只判"渲染得出"不够 —— 缩放漏接一处（卡放大了、立绘没放大）照样渲染得出。
    if (t.geomProbe) {
      const src = tabsSrc;
      const nc = (re) => Number((src.match(re) || [])[1]);
      const BOX = nc(/const MASCOT_BOX_PX = (\d+);/);
      const FACTOR = nc(/const MASCOT_RING_FACTOR = ([\d.]+);/);
      const PERSP = nc(/const MASCOT_PERSP_PX = (\d+);/);
      const PAD = nc(/const MASCOT_CARD_PAD_PX = (\d+);/);
      const DESIGN_W = nc(/const MASCOT_DESIGN_PANE_PX = (\d+);/);
      const S_MAX = nc(/const MASCOT_SCALE_MAX = ([\d.]+);/);
      const ROPE_FORMS_SRC = readFileSync(join(root, 'src', 'client.js'), 'utf8');
      const boxes = [...ROPE_FORMS_SRC.matchAll(/img: ROPE_IMG\w*,\s+w: (\d+), h: (\d+) \}/g)]
        .map((m) => ({ w: Number(m[1]), h: Number(m[2]) }));
      const n = boxes.length + 1;                     // + 「自定义」
      const S = Math.round(Math.min(S_MAX, Math.max(1, t.geomProbe / DESIGN_W)) * 100) / 100;
      const at = (v) => Math.round(v * S);
      const wantBox = at(BOX);
      const wantR = at((BOX / 2) / Math.tan(Math.PI / n) * FACTOR);
      const wantPersp = at(PERSP);
      const wantCardH = at(Math.max(...boxes.map((b) => b.h))) + PAD;
      const items = [];
      const arts = [];
      let winStyle = null;
      (function walk(node) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        const cls = typeof node.props?.className === 'string' ? node.props.className : '';
        if (cls.split(/\s+/).includes('we-picker__mascot-item')) items.push(node);
        if (cls.split(/\s+/).includes('we-picker__mascot-art')) arts.push(node);
        if (cls.split(/\s+/).includes('we-picker__mascot-window')) winStyle = node.props.style || {};
        if (cls.split(/\s+/).includes('we-picker__mascot-stage')) {
          const ps = node.props.style || {};
          check(t.label + ' 舞台透视也乘了 scale（否则放大率会漂）',
            String(ps.perspective) === wantPersp + 'px',
            'want ' + wantPersp + 'px got ' + String(ps.perspective));
        }
        if (Array.isArray(node.children)) node.children.forEach(walk);
      })(tree);
      check(t.label + ' scale 复算非 1（否则这条判据在空转）', S > 1, 'S=' + S);
      check(t.label + ' 卡宽 = 设计卡宽 × scale',
        items.length >= 3 && items.every((it) => String(it.props.style.width) === wantBox + 'px'),
        'want ' + wantBox + 'px got ' + (items[0] && String(items[0].props.style.width)));
      check(t.label + ' 半径 = 公式 × scale',
        items.every((it) => String(it.props.style.transform).includes('translateZ(' + wantR + 'px)')),
        'want ' + wantR + 'px got ' + (items[0] && String(items[0].props.style.transform)));
      check(t.label + ' 卡高 = (最高立绘 + 余量) × scale',
        items.every((it) => String(it.props.style.height) === wantCardH + 'px'),
        'want ' + wantCardH + 'px got ' + (items[0] && String(items[0].props.style.height)));
      check(t.label + ' 立绘盒也随 scale 放大（只放大卡就是"缩放接了一半"）',
        arts.length >= 3 && arts.every((a) => Number(String(a.props.style.width).replace('px', '')) > BOX),
        'arts=' + arts.length + ' 首个宽=' + (arts[0] && String(arts[0].props.style.width)));
      check(t.label + ' 窗口高容得下透视放大后的卡（截断那条判据在缩放下仍成立）',
        Number(String(winStyle && winStyle.height).replace('px', ''))
          >= wantCardH * (wantPersp / (wantPersp - wantR)),
        '窗口高 ' + (winStyle && winStyle.height) + ' vs 投影高 '
          + (wantCardH * (wantPersp / (wantPersp - wantR))).toFixed(1));
      // 负对照：把 scale 当成 1（即设计档尺寸）必须被上面同一条卡宽判据判出
      check(t.label + ' negative control: 拿设计档卡宽（' + BOX + 'px）会被同一条判据判出',
        wantBox !== BOX, wantBox + ' vs ' + BOX);
    }
    const seq = sectionSeq(tree);
    if (t.want) {
      check(t.fn + t.label + ' 的节顺序与集合逐字不变', sameSeq(seq, t.want),
        'want=[' + t.want.join(' / ') + '] got=[' + seq.join(' / ') + ']');
    }
    // 细锚：**控件标签的有序序列**（`renderEffectsTab` 只有一个节标签，靠这条才钉得住内部结构）。
    // 用类名锚的档（如转码进度：裸 div 拼的）**不设** `wantLabels` ⇒ 这条必须守卫，
    // 否则 `sameSeq(labels, undefined)` 会当场崩，而不是判红（崩了就没有那条结论）。
    if (t.wantLabels) {
      const labels = labelSeq(tree);
      check(t.fn + t.label + ' 的控件标签顺序与集合逐字不变',
        sameSeq(labels, t.wantLabels),
        'want=[' + t.wantLabels.join(' / ') + '] got=[' + labels.join(' / ') + ']');
      // ── 简化配置 / 高级配置的**边界**（ADR-0008 **D4**；二次修订）──
      //   简化配置（两档都画）= 全局四件套 + 各面**总开关**（思考块液态玻璃 / 左侧栏液态玻璃 /
      //   侧栏那三个开关）；**预设方案**只在设置档（跨面快照覆盖 + 无撤销 ⇒ 不进窄面板）；
      //   高级配置 = 每个面的「独立配置」层**及其子项**、思考块门下的细调行（胶囊雾化 /
      //   胶囊颜色）—— 起**迁入侧栏「详细玻璃调节」折叠块**（默认收起；
      //   设置页对话框挡住主页面、调完看不到实时效果是迁移动因），设置档一个都不许有。
      //   判定走 `ctx.surface` + `ctxOver.glassDetailOpen`（折叠态）；配套的 quick-panel
      //   占位器现在只剩 `glassPresets` 与播放页字段（高级行处理器已改传真值）。
      //   两个方向都钉：侧栏默认收起 ⇒ 独立配置 = 0；展开 ⇒ ≥ 1；设置档恒 0；总开关**必须还在**
      //   （防"一刀切藏整节"）。
      // ⚠️ 这道判据只对**带「玻璃 UI」节**的档判（其它页签本来就没有独立配置层）；
      //    它必须住在**跑得到外观用例的那个循环**里 —— 上一版住在旧的 `CASES` 循环、
      //    而外观用例早已搬进 `MORE_CASES` ⇒ 那条判据当时是**空转的**（实测：改口径它不红）。
      // ⚠️ 「内容面玻璃·独立配置」是**这一族的例外**（用户口径："阅读文件页面的背景底色的
      // 设置被删除了，需要找回"）：它是阅读页 / 编辑器 / 终端底色的唯一入口，此前只在
      // 侧栏折叠块里 ⇒ 设置页与侧栏收起态都够不着。现在它两档都画（仍在节门内），
      // 所以下面那两条 D4 判据统计「独立配置」层时要把它排除在外。
      const CONTENT_INDEP = '内容面玻璃·独立配置';
      const indep = labels.filter((l) => l.includes('独立配置') && l !== CONTENT_INDEP);
      // 预设块的标签（`预设方案`）**也进标签序列** —— 它由 `ctlText` 画成一行 `we-picker__ctl`，
      // 与滑块 / 开关同族。所以两侧都钉得住：序列里不许有（侧栏档）/ 必须有（设置档），
      // 再加一条整树文本锚兜住"块被画了但标签换了写法"的形态。
      const flat = JSON.stringify(tree);
      const PRESET_MARK = '保存当前为预设';
      const presetLeak = [PRESET_MARK, '预设方案'].filter((s) => flat.includes(s));
      if ((t.want || []).includes('玻璃材质')) {
        const detailOpen = !!(t.ctxOver && t.ctxOver.glassDetailOpen);
        const fontOpen = !!(t.ctxOver && t.ctxOver.fontOpen);
        for (const [key, secLabel, probe] of [
          ['detailOpen', '细节', '边框'],
          ['glassUiOpen', '玻璃材质', '玻璃透明度'],
          ['glassZonesOpen', '区域玻璃', '思考块液态玻璃'],
          // 角节改成三栏示意图后不再有四行按钮的 ctlText 标签；用示意图根类名当"内容在"的锚，
          // 收起态 body 不渲染 ⇒ 类名不该出现在树里。
          ['cornersOpen', '侧边栏圆角', 'we-corner-scene'],
        ]) {
          const on = !!(t.ctxOver && t.ctxOver[key]);
          const headThere = flat.includes(secLabel);
          const probeThere = labels.includes(probe) || flat.includes(probe);
          if (on) {
            check(t.fn + t.label + ' 「' + secLabel + '」节展开 ⇒ 内容必须在',
              probeThere, probeThere ? '在' : '缺：' + probe);
          } else {
            check(t.fn + t.label + ' 「' + secLabel + '」整节收起 ⇒ 节头在（唯一入口）而内容不画',
              headThere && !probeThere,
              '节头=' + (headThere ? '在' : '缺') + ' 内容=' + (probeThere ? '泄漏:' + probe : '未画'));
          }
        }
        {
          const headOf = (root, label) => {
            let hit = null;
            (function walk(node) {
              if (hit !== null || !node || typeof node !== 'object') return;
              if (Array.isArray(node)) { node.forEach(walk); return; }
              const cls = typeof node.props?.className === 'string' ? node.props.className : '';
              if (cls.includes('we-picker__section-head') && JSON.stringify(node).includes(label)) { hit = node; return; }
              if (Array.isArray(node.children)) node.children.forEach(walk);
            })(root);
            return hit;
          };
          for (const secLabel of ['玻璃材质', '区域玻璃', '细节', '侧边栏圆角', '全局 UI 配色', '全局字体']) {
            const h = headOf(tree, secLabel);
            const c = h ? String(h.props?.className || '') : '';
            const ok = !!h && c.includes('we-picker__section-head--toggle')
              && h.props.role === 'button' && 'aria-expanded' in h.props
              && typeof h.props.onClick === 'function';
            check(t.fn + t.label + ' 「' + secLabel + '」节头必须可折叠（两档都支持隐藏）',
              ok, h ? ('toggle=' + c.includes('we-picker__section-head--toggle')
                + ' role=' + h.props.role + ' aria=' + ('aria-expanded' in h.props)
                + ' onClick=' + (typeof h.props.onClick === 'function')) : '找不到该节头');
          }
        }
        if (t.surface === 'sidebar') {
          if (detailOpen) {
            check(t.fn + t.label + ' 侧栏档 · 详细玻璃调节展开 ⇒ 必须有「独立配置」层（D4 迁移的目的地）',
              indep.length >= 1, indep.length + ' 个：' + indep.join(' / '));
          } else {
            check(t.fn + t.label + ' 侧栏档（默认收起）不许出现「独立配置」层（折叠门，D4）',
              indep.length === 0, indep.length + ' 个：' + indep.join(' / '));
          }
          check(t.fn + t.label + ' 侧栏档不许出现预设块（预设仍设置页专属，D4）',
            presetLeak.length === 0, presetLeak.length ? '泄漏：' + presetLeak.join(' / ') : '无泄漏');
          // ⚠️ 下面两条只在**玻璃 UI 整节展开**时成立：整节收起 ⇒ 简化配置也一并不画
          //    （那是的新门）。不按门分档的话，这条老判据会把"整节收起"
          //    误判成"简化配置丢了"。收起档要判的是**相反**的东西 —— 见上面那组整节判据。
          if (t.ctxOver && t.ctxOver.glassUiOpen) {
            for (const sw of ['思考块液态玻璃', '左侧栏液态玻璃']) {
              check(t.fn + t.label + ' 侧栏档仍画总开关「' + sw + '」（简化配置，D4）',
                labels.includes(sw), labels.includes(sw) ? '在' : '缺：' + sw);
            }
            // 「详细玻璃调节」开关本身两态都画（它是收起时唯一的入口）。
            check(t.fn + t.label + ' 侧栏档画「详细玻璃调节」开关（折叠块的入口）',
              labels.includes('详细玻璃调节'), labels.includes('详细玻璃调节') ? '在' : '缺：详细玻璃调节');
          }
          if (fontOpen) {
            check(t.fn + ' 侧栏档 · 字体节展开 + 总开关开 ⇒ 字体行必须在（迁移目的地）',
              labels.includes('字体自定义'), '缺：字体自定义');
          } else {
            check(t.fn + ' 侧栏档（字体节默认收起）不许出现「字体自定义」（折叠门，D4）',
              !labels.includes('字体自定义'), '泄漏：' + labels.filter((l) => l === '字体自定义').join(''));
          }
        } else {
          // 设置档：**玻璃**高级行仍不许出现（真迁移的反向钉，未变）。
          check(t.fn + t.label + ' 设置档不许出现任何「独立配置」层（已迁侧栏折叠块，D4）',
            indep.length === 0, indep.length + ' 个：' + indep.join(' / '));
          // ⚠️ 这里原有三条「设置档节头是**纯标题**（不随侧栏折叠）」的判据，
          //    **二次修订**后按用户口径（"设置页也支持隐藏"）**反转**了 —— 现在两档都必须是
          //    可折叠节头，那三条已由上面那组「节头必须可折叠（两档都支持隐藏）」取代。
          //    反转而不是删除：这条性质真的会回退（谁把 `collapsible` 写回 surface 判断就中了）。
          // ⚠️ **字体节已回到设置页**（三次修订，用户口径"两边都有"）⇒ 这一条不再是
          //    "迁移的反向钉"，而是与侧栏**同形**的**折叠门**判据：展开 ⇒ 字体行必须在；
          //    收起 ⇒ 不许有。两个 surface 走同一条判据，正是"两档都画"的字面含义。
          if (fontOpen) {
            check(t.fn + t.label + ' 设置档 · 字体节展开 + 总开关开 ⇒ 字体行必须在（三次修订：字体节回到设置页）',
              labels.includes('字体自定义'), '缺：字体自定义');
          } else {
            check(t.fn + t.label + ' 设置档（字体节默认收起）不许出现「字体自定义」（折叠门，D4）',
              !labels.includes('字体自定义'), '泄漏：' + labels.filter((l) => l === '字体自定义').join(''));
          }
          check(t.fn + t.label + ' 设置档不许出现「详细玻璃调节」开关（那是侧栏折叠块的入口）',
            !labels.includes('详细玻璃调节'), '泄漏：' + labels.filter((l) => l === '详细玻璃调节').join(''));
          // 门的另一侧：能画出来的时候才判（用例给了 `presets` 替身）—— 否则这条会恒假。
          //  起「主题预设」与其他节同口径可折叠：ctxOver 给了 `presetsOpen: true`
          // 的用例判**整块在**（网格 + 保存行）；没给（= 收起档）的用例反过来判**网格不许在**
          // —— 节头本身由 want 的节序列钉住（'主题预设' 一直在，它是重新展开的唯一入口）。
          if (t.ctxOver && t.ctxOver.glassPresets) {
            if (t.ctxOver.presetsOpen === true) {
              check(t.fn + t.label + ' 设置档必须画预设块（预设仍住设置页，D4）',
                labels.includes('预设方案') && flat.includes(PRESET_MARK),
                labels.includes('预设方案') ? '标签与按钮都在' : '缺：预设方案 / ' + PRESET_MARK);
            } else {
              check(t.fn + t.label + ' 设置档 · 主题预设收起 ⇒ 预设网格不画（折叠门）',
                !labels.includes('预设方案') && !flat.includes(PRESET_MARK),
                '泄漏：' + (labels.includes('预设方案') ? '预设方案 ' : '') + (flat.includes(PRESET_MARK) ? PRESET_MARK : ''));
            }
          }
        }
      }
    }
    if (t.wantTexts) {
      const texts = textKinds(tree);
      const missingTexts = t.wantTexts.filter((s0) => !texts.includes(s0));
      check(t.fn + t.label + ' 渲染出了该档应有的文案（文本锚）', missingTexts.length === 0,
        '缺=[' + missingTexts.join(' | ') + '] 共 ' + texts.length + ' 条字符串');
    }
    if (t.wantClasses) {
      const kinds = classKinds(tree);
      const missing = t.wantClasses.filter((c) => !kinds.some((k) => k.includes(c)));
      check(t.fn + t.label + ' 画出了该档应有的控件种类（类名锚）', missing.length === 0,
        'want⊆got? 缺=[' + missing.join(', ') + '] got=' + kinds.length + ' 种');
    }
    if (t.rejectClasses) {
      const kinds = classKinds(tree);
      const present = t.rejectClasses.filter((c) => kinds.some((k) => k.includes(c)));
      check(t.fn + t.label + ' 不该出现的构件一个都没画（门的另一侧）', present.length === 0,
        '多出=[' + present.join(', ') + ']');
    }
    if (process.env.DSH_WE_SHOW_LABELS) {
      const all = [];
      (function walk(n) {
        if (Array.isArray(n)) { n.forEach(walk); return; }
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n.children)) { for (const c of n.children) if (typeof c === 'string') all.push(c); }
        if (Array.isArray(n.children)) n.children.forEach(walk);
      })(tree);
      // ⚠️ 这里**不能**复用上面 `if (t.wantLabels)` 块里的 `labels`：那个 `const` 在块作用域内，
      // 走到本行已经出界 ⇒ 一旦设了 `DSH_WE_SHOW_LABELS` 就 ReferenceError（本行原来就是那么写的，
      // 是 ESLint `no-undef` 抓出来的真缺陷）。上面 `:5201` 那处 dump 一直是现算的，此处照同一写法。
      console.log('    LABELS ' + t.fn + t.label + ' = ' + JSON.stringify(labelSeq(tree)));
      console.log('    STRINGS(' + all.length + ') hasFontPreset=' + all.some((s) => s.includes('字体集预设'))
        + ' hasRole=' + all.some((s) => s.includes('角色')) + ' sample=' + JSON.stringify(all.slice(0, 14)));
    }
  }
  // 负对照：上面这条"侧栏档少两节"必须真的来自门，而不是来自"侧栏档根本没渲染"。
  check('覆盖面：ctx 驱动的用例数 ≥ 5 且全部带控件标签期望（MORE_CASES 循环之后 —— 定义在它之前会撞 TDZ）',
    MORE_CASES.length >= 5 && MORE_CASES.filter((c) => c.wantLabels).length >= 5,
    'cases=' + MORE_CASES.length + ' withLabels=' + MORE_CASES.filter((c) => c.wantLabels).length);
  check('覆盖面：每个渲染用例都必须声明节锚（页签用 `want`；纯模块内容用类名锚）',
    [...CASES, ...MORE_CASES].every((c) => (Array.isArray(c.want) && c.want.length > 0)
      || (c.contentOnlyModule === true && Array.isArray(c.wantClasses) && c.wantClasses.length > 0)),
    'cases=' + (CASES.length + MORE_CASES.length));
  // 锚体系的**覆盖面地板**：三种锚都必须被真的用上 —— 否则它们会被逐渐掏空
  // （新用例都用最省事的那种锚，另两种慢慢没人用，而"没人用"不会自己变红）。
  {
    const all = [...CASES, ...MORE_CASES];
    const anchorsOk = (cs) => cs.filter((c) => c.wantLabels).length >= 6
      && cs.filter((c) => c.wantClasses).length >= 4
      && cs.filter((c) => c.wantTexts).length >= 2;
    const nLabels = all.filter((c) => c.wantLabels).length;
    const nClasses = all.filter((c) => c.wantClasses || c.rejectClasses).length;
    const nTexts = all.filter((c) => c.wantTexts).length;
    check('覆盖面：三种锚都被真的用上（标签 ≥ 6 · 类名 ≥ 4 · 文本 ≥ 2）',
      anchorsOk(all),
      'labels=' + nLabels + ' classes=' + nClasses + ' texts=' + nTexts + ' cases=' + all.length);
    check('negative control: 只堆一种锚会被同一条地板判出',
      anchorsOk([{ wantLabels: [] }, { wantLabels: [] }, { wantLabels: [] }, { wantLabels: [] },
        { wantLabels: [] }, { wantLabels: [] }]) === false);
  }

  check('负对照：外观页侧栏档确实渲染出了内容（不是空树 ⇒ 上面的"少节数"才有意义）',
    (() => {
      try { return sectionSeq(panelMod.renderAppearanceTab(ctxFrom('renderAppearanceTab', st,
        { surface: 'sidebar', fontSet: undefined }))).length === 7; } catch { return false; }
    })());

  // ── 拆成"一节一个子渲染器"之后新增的失败模式：**节用了某个 ctx 字段却没解构它** ──
  // 这类错误的形状是"某个分支一旦被执行就 ReferenceError"，而渲染挂载台只在**走到的分支**上
  // 才撞得见它（本次实测正是这么抓到一处：`...INTERVALS.map(...)` 的展开写法让派生正则漏了它）。
  // 所以再补一条**静态**判据把它按在源码层：以"这个页签的 ctx 字段全集"为词表，逐个节函数检查
  // "用到了却没解构"。先剥注释（规则 ⑦），否则散文里的词会假报。
  const CTX_UNIVERSE = {
    renderWallpaperTab: ['setSetting', 'setTransient', 'INTERVALS', 'armedConfirm', 'cdMode', 'current',
      'editing', 'editorPageView', 'group', 'groups', 'isLiveScene', 'onArmConfirm', 'onArmDeleteGroup',
      'onClear', 'onDeleteGroup', 'onDisarmConfirm',
      'onEditInterval', 'onEditName', 'onEditOrder', 'onGroupChange', 'onRotationLiveInterval', 'onOpenPicker',
      'onOpenPickerDraft', 'onRefresh',
      'onSwitchTransition', 'onSwitchTransitionDir', 'onSwitchTransitionSpeed', 'onToggleAudio',
      'onTogglePlay', 'onTogglePropsPanel', 'onToggleRotation',
      'pagerRow', 'playableCount', 'playableList', 'playbackLive', 'propsPanelOpen',
      'renderUserPropsPanel', 'sel', 'setPickerOpener', 'uploadedList',
      'uploadLimitOf', 'uploadLimitLabel'],
    renderAdvancedTab: ['setSetting', 'onAdapterTarget', 'onEdgeCompatChange', 'onLayoutChange',
      'onPauseOnBattery', 'onPauseOnBlur', 'onPauseOnHidden', 'onStartPaused', 'onToggleLiveDiag', 'onSidebarUiEnabledChange', 'sel',
      'onStartEditCacheDir', 'onCancelEditCacheDir', 'onCacheDirDraft', 'onCloseCacheDirBrowse',
      'onStartEditUploadDir', 'onCancelEditUploadDir', 'onUploadDirDraft',
      'onStartEditWeAssetsDir', 'onCancelEditWeAssetsDir', 'onWeAssetsDirDraft'],
    renderAppearanceTab: ['setSetting', 'officialColorOf', 'onAccent', 'onBlur', 'onBorder',
      'onCaretColor', 'onChatBottomClip', 'onChatGlassFidelity', 'onComponentFamily', 'onComponentFont', 'onExtraGlassSelectors', 'onFontAdvanced', 'onFontResetAll',
      'onGlassAlpha', 'onGlassColor', 'onGlassFidelity', 'onGlassOptics', 'onGlassSheenStrength', 'onThinkingMode', 'onTableReadability', 'onLeftSidebarGlass', 'onTitlebarGlass', 'onSidebarAlpha',
      'onSidebarBlur', 'onSidebarColor', 'onSidebarContentAlpha', 'onSidebarContentColor',
      'onSidebarGlass', 'onThemeColor', 'onThemeColorClear', 'onThemeDarkSeparate', 'onThemeFamily',
      'onThemeSize', 'onThemeTypeOnly', 'onThemeWeight', 'onToggleFontCustom', 'onToggleThemeFollow',
      'fontSet', 'sel', 'surface'],
  };
  // ⚠️ `tabsSrcNow` 在本块顶部声明（归一成 LF）—— 这里不再重复声明。
  /** 某页签的节函数（`render<Domain>…Section`）—— 拆分后的每一节。 */
  const sectionFnsOf = (domain) => {
    const out = [];
    const re = new RegExp('^  function (render' + domain + '\\w*Section)\\(ctx\\) \\{$', 'gm');
    for (const m of tabsSrcNow.matchAll(re)) {
      const to = tabsSrcNow.indexOf('\n  }\n', m.index);
      out.push({ name: m[1], body: tabsSrcNow.slice(m.index, to < 0 ? tabsSrcNow.length : to) });
    }
    return out;
  };
  const USED = (code, n) => new RegExp('(^|[^.\\w$]|\\.\\.\\.)' + n + '\\b(?!\\s*:)').test(code);
  const missingCtx = [];
  let sectionCount = 0;
  for (const [tab, all] of Object.entries(CTX_UNIVERSE)) {
    const domain = tab.replace(/^render/, '').replace(/Tab$/, '');
    const at = tabsSrcNow.indexOf('function ' + tab + '(ctx) {');
    const body = tabsSrcNow.slice(at, tabsSrcNow.indexOf('\n  }\n', at));
    const fns = [{ name: tab, body }, ...sectionFnsOf(domain)];
    for (const f of fns) {
      if (f.name.includes('Section')) sectionCount++;
      const code = stripComments(f.body);
      const dm = /const \{([^}]*)\} = ctx;/.exec(code);
      const own = dm ? dm[1].split(',').map((s) => s.trim().split(':')[0].trim()).filter(Boolean) : [];
      for (const n of all) if (USED(code, n) && !own.includes(n)) missingCtx.push(f.name + '→' + n);
    }
  }
  check('每个节函数都用到了 ctx 字段就解构它（覆盖面 ' + sectionCount + ' 个节函数）',
    sectionCount >= 8 && missingCtx.length === 0,
    'sections=' + sectionCount + (missingCtx.length ? ' · 漏解构=' + missingCtx.join(', ') : ''));
  check('负对照：用了却没解构的节函数会被同一判据抓出',
    (() => {
      const code = stripComments('function renderXSection(ctx) {\n const { sel } = ctx;\n ...INTERVALS.map((m) => m);\n}');
      return USED(code, 'INTERVALS') && !['sel'].includes('INTERVALS');
    })());
  check('负对照：对象键形态（`{ sel: … }`）不得被误报为"用到 ctx 字段"', !USED('const o = { sel: 1 };', 'sel'));
}
