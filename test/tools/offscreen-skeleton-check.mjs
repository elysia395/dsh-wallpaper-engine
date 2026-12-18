/**
 * B4-b3（#532 S4-2）：视口内核外的缓冲行 / 卡只画同布局骨架、不挂图片 src。
 *
 * 从 test/verify-client.mjs 原样搬出（仅调整相对路径深度），自带最小 React 夹具；
 * 由 verify-client 在原位置调用。入口使用 check() 供 guard-targets 识别。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { braceBody } from './assert-harness.mjs';

export function runOffscreenSkeletonChecks() {
  const check = (ok, message) => assert.ok(ok, message);
// ── B4-b3：#532 S4-2 视口内核外的缓冲行 / 卡只画同布局骨架、不挂图片 src ───────────────
// 行为判据（不是 grep）：把 quick-panel 的 qpRenderRow / qpRenderCard / qpRenderList 与
// picker 的 renderPickerPickCard / renderPickerHiddenBody **原函数**放进最小 React 替身，
// 按 nearFrom/nearTo 渲染两行 / 两张卡：只有内核内的条目出现 img（没有 src ⇒ 不解码、
// 不驻留显存），窗口外的条目保留同布局结构（卡仍占同高、行仍有 thumb 底块）但无 img。
{
  const qpSrc = readFileSync(new URL('../../src/ui/quick-panel.js', import.meta.url), 'utf8');
  const pmSrc = readFileSync(new URL('../../src/picker/picker-modal.js', import.meta.url), 'utf8');
  const fnOf = (face, name) => {
    const m = new RegExp('function ' + name + '\\([^)]*\\) \\{').exec(face);
    check(m, 'B4-b3 装置自检：源码里切得出 function ' + name + '(…) {');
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
  check(tokensIn(cards[1]).includes('we-qp__card-skeleton'), '窗口外卡必须有骨架占位（同尺寸底块）');
  check(!tokensIn(cards[0]).includes('we-qp__card-skeleton'), '内核内的卡不得画骨架');
  // 列表档：2 行，内核只含第 0 行 ⇒ 第 1 行无 img、thumb 带 --skeleton，行仍在。
  const rowRoot = qCtx.__qpRender.qpRenderList(null, rows, 'list', false, 0, 0, '', [], [], sel, null, 0, 1);
  const rowImgs = imgsIn(rowRoot);
  assert.equal(tokensIn(rowRoot).filter((t) => t === 'we-qp__item').length, 2, '窗口外行必须仍在 DOM 里');
  assert.equal(rowImgs.length, 1, '只有内核内的行挂 img（1 张），窗口外缓冲行不得挂图片 src');
  check(tokensIn(rowRoot).includes('we-qp__item-thumb--skeleton'), '窗口外行的 thumb 必须带骨架类');
  // 负对照：near 覆盖整个窗口（未测量首窗 ≤ 30 条的情况）⇒ 2 张都挂图（判据不是恒真）。
  const allNear = qCtx.__qpRender.qpRenderList(null, rows, 'cards', true, 0, 0, '', [], [], sel, null, 0, 2);
  assert.equal(imgsIn(allNear).length, 2, 'negative control S4-2：内核覆盖全窗时两张卡必须都挂图');
  check(!tokensIn(allNear).includes('we-qp__card-skeleton'), 'negative control S4-2：全窗内核内不得出现骨架');
  // 不给 near（其它调用点）按内核内处理：qpRenderCard(w, sel) 仍挂图。
  assert.equal(imgsIn(qCtx.__qpRender.qpRenderCard({ id: 1, title: 'A', preview: '/p/1', type: 'video' }, sel)).length, 1,
    '旧调用点（不传 near）必须保持原行为：照常挂图');
  // picker 卡片（normal / hidden 共用同一 near 语义）：near=false → 无 img + 骨架；无预览 → 仍占位文案。
  const pickCtx = { sel: { id: 1, batchMode: false, batchSelected: [] }, onPickCard() {} };
  const w2 = { id: 2, title: 'B', preview: '/p/2', type: 'video', own: false };
  const nearCard = pCtx.__pickerRender.renderPickerPickCard(pickCtx, w2, false, new Set(), false);
  const farCard = pCtx.__pickerRender.renderPickerPickCard(pickCtx, w2, false, new Set(), true);
  assert.equal(imgsIn(nearCard).length, 0, 'picker 窗口外缓冲卡不得挂图片 src');
  check(tokensIn(nearCard).includes('we-picker__card-skeleton'), 'picker 窗口外缓冲卡必须画骨架');
  assert.equal(imgsIn(farCard).length, 1, 'picker 内核内卡照常挂图');
  check(!tokensIn(farCard).includes('we-picker__card-skeleton'), 'picker 内核内卡不得画骨架');
  assert.equal(imgsIn(pCtx.__pickerRender.renderPickerPickCard(pickCtx, w2, false, new Set())).length, 1,
    'picker 旧调用点（不传 near）必须保持原行为：照常挂图');
  const noPreview = pCtx.__pickerRender.renderPickerPickCard(pickCtx, { id: 3, title: 'C', preview: null, type: 'video', own: false }, false, new Set(), false);
  check(tokensIn(noPreview).includes('we-picker__card-placeholder'), '无预览卡（即使窗口外）仍显示「无预览」占位，不画骨架');
  // hidden 页内联卡片同样按内核区间决定是否挂图。
  const hiddenCtx = { hiddenList: rows, armedConfirm: '', onArmConfirm() {}, onDisarmConfirm() {}, cdMode: false, gridRef: null };
  const hiddenRoot = pCtx.__pickerRender.renderPickerHiddenBody(hiddenCtx, { items: rows, topH: 0, btmH: 0, nearFrom: 0, nearTo: 1 });
  const hiddenCards = []; walk(hiddenRoot, (n) => { const cls = n.props && typeof n.props.className === 'string' ? n.props.className : ''; if (cls.split(/\s+/).includes('we-picker__card')) hiddenCards.push(n); });
  assert.equal(hiddenCards.length, 2, '已隐藏页两张卡都在（窗口外不删卡）');
  assert.equal(imgsIn(hiddenRoot).length, 1, '已隐藏页只有内核内的卡挂 img');
  check(tokensIn(hiddenRoot).includes('we-picker__card-skeleton'), '已隐藏页窗口外卡必须画骨架');
  // 装配侧把内核下标传进渲染器（不是只靠上面的直接调用）：normal / hidden 两处 map 都要传 near。
  check(pmSrc.includes('renderPickerPickCard(ctx, w, draft, draftIdSet, i >= normalWin.nearFrom && i < normalWin.nearTo)'),
    'normal 页 map 必须把 [{nearFrom,nearTo}) 的内核判定传给 renderPickerPickCard');
  check(pmSrc.includes('i >= hiddenWin.nearFrom && i < hiddenWin.nearTo'),
    'hidden 页 map 必须把 [{nearFrom,nearTo}) 的内核判定用于挂图判定');
  check(/const nearFrom = meas[\s\S]{0,120}vwin\.coreStart/.test(pmSrc) && /const nearTo = meas[\s\S]{0,120}vwin\.coreEnd/.test(pmSrc),
    'pickerWindow 必须把 vwin 的 coreStart/coreEnd 折进 items 切片相对下标 nearFrom/nearTo');
  // 样式必须在（骨架同尺寸覆盖）：
  const quickCss = readFileSync(new URL('../../src/styles/quick.js', import.meta.url), 'utf8');
  const panelCss = readFileSync(new URL('../../src/styles/panel.js', import.meta.url), 'utf8');
  check(quickCss.includes('.we-qp__card-skeleton {') && quickCss.includes('.we-qp__item-thumb--skeleton {'),
    'quick 面板骨架样式必须在（否则普通色卡下骨架无底色）');
  check(panelCss.includes('.we-picker__card-skeleton {'), 'picker 卡片骨架样式必须在');
}
}
