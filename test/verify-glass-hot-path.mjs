#!/usr/bin/env node
/**
 * verify-glass-hot-path.mjs —— issue #531：消息热路径不得再用 `:has()`，且运行时镜像真的工作。
 *
 * ## 为什么必须有这条守卫
 * 性能问题不会让任何现有守卫变红：`:has()` 规则少一条多一条，CSS 都能正常解析、视觉也能对。
 * 真正坏掉时只表现为长会话流式输出时 `Recalculate Style` 40–51 ms（issue #531 的实测）。
 * 所以这里把两件事钉死：
 *   ① **样式表静态面**：`[data-chat-flow]` / `[data-slot="conversation.view"]` /
 *      `[data-conversation-scroll]` 作用域内的规则不得出现 `:has(`，`body:has(...)`
 *      这类 subject 为 body 的规则也不得出现（它们是整页子树失效的来源）。
 *   ② **运行时镜像面**：`packages/glass/src/glass-hot-dom.js` 必须真的把宿主锚点镜像成
 *      CSS 消费的 `data-we-*` 属性，并在增删节点后更新、dispose 时清干净。
 * ②用一棵最小假 DOM 驱动真模块（不是抄一遍逻辑），同时带负对照：非 only-child 表格、
 * 无 prompt 的 preview 都不得被打标。
 *
 * #531 评审后续又钉了三条「只有真实 mutation 形态才会踩」的边界：
 *   · 透明设置窗底色的本体底色镜像由 `selection.glassSettingsWindowClear` + 设置窗
 *     `[data-slot="settings.section"]` DOM 现算（开关翻转走 syncGlassHotDom、设置窗开合走
 *     childList 观察）；不得再绑 `.we-picker` 的挂载或属性 —— 切到其它设置页后 .we-picker
 *     卸载，透明效果仍须保持（这是 #508 的范围修复）；
 *   · 表格标记的判据含「兄弟数量」，而新兄弟不是锚点 ⇒ 目标元素必须定点重判；
 *   · 删除只做祖先定点重判，**不得重扫会话容器**（否则一次吸顶条卸载 = 整棵会话重扫）。
 *
 * 判据文件本身只读源码（不依赖构建产物）；`verify-client-sync` 会先重建产物。
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cssPartsOf } from './tools/src-scope.mjs';
import { stripComments, stripExportBlocks } from './tools/js-text.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;
const check = (name, ok, detail) => {
  console.log((ok ? '✓ ' : '✗ ') + name + (detail ? ' — ' + detail : ''));
  if (!ok) failed += 1;
};

// ── ① 静态面：从模板里抽出规则（与 verify-glass-surfaces 同一套朴素花括号扫描）────────
// 剥注释统一走 test/tools/js-text.mjs 的字符串感知实现（仓库口径：禁止朴素块注释正则）。
const stripCssComments = (s) => stripComments(s);
function rulesOf(cssText) {
  const rules = [];
  const stack = [];
  let buf = '';
  for (const ch of stripCssComments(cssText)) {
    if (ch === '{') { stack.push({ header: buf.replace(/\s+/g, ' ').trim(), body: '' }); buf = ''; }
    else if (ch === '}') { const rule = stack.pop(); if (rule) rules.push(rule); buf = ''; }
    else { buf += ch; if (stack.length) stack[stack.length - 1].body += ch; }
  }
  return rules.filter((rule) => rule.header && !rule.header.startsWith('@'));
}

const readCss = (rel) => cssPartsOf(readFileSync(join(ROOT, rel), 'utf8')).join('\n');
const GLASS_CSS = readCss('packages/glass/src/glass-css.js');
const MAIN_CSS = readCss('src/styles/base.js') + '\n' + readCss('src/styles/prismux.js');

const HOT_SCOPE = /\[data-chat-flow\]|\[data-slot="conversation\.view"\]|\[data-conversation-scroll\]/;
const hotRulesWithHas = (cssText) => rulesOf(cssText)
  .filter((rule) => HOT_SCOPE.test(rule.header) && rule.header.includes(':has('))
  .map((rule) => rule.header.slice(0, 180));

const glassHot = hotRulesWithHas(GLASS_CSS);
const mainHot = hotRulesWithHas(MAIN_CSS);
check('① 玻璃样式表：消息热路径作用域内零 :has()',
  glassHot.length === 0, glassHot.length ? glassHot.join(' | ') : '0 条');
check('① 主包样式表：消息热路径作用域内零 :has()',
  mainHot.length === 0, mainHot.length ? mainHot.join(' | ') : '0 条');

// `body:has(...)`：subject 是 body 的 :has() 会让每次 DOM 变更都重算整页候选集。
// 只匹配「body 后直接（只隔属性/类/伪类）就是 :has(」的形态，不误伤 body 后代里的 :has()。
const bodyHasRules = (cssText) => rulesOf(cssText)
  .filter((rule) => /(^|,)\s*body(?:[^\s,{]*?):has\(/.test(rule.header))
  .map((rule) => rule.header.slice(0, 180));
const bodyHas = [...bodyHasRules(GLASS_CSS), ...bodyHasRules(MAIN_CSS)];
check('① 全仓样式表：没有 subject 为 body 的 :has()（body:has(...)）',
  bodyHas.length === 0, bodyHas.length ? bodyHas.join(' | ') : '0 条');

// #659：不在消息流里的 :has() 同样会拖累流式输出。`div:has(...)` 会让 Chromium 对整页每个 div 求值，
// 消息流每追加一个节点就连带重算约 1900 个元素；`:has()` 前面必须先用位置或属性收窄候选。
// `A:has(...) > :not(...)` 的主体没有任何可索引的部分，效果相同。
// 左栏与 AppFrame 只认下面几种收窄写法；两段 `#root` 深度分别对应宿主有无 [data-slot="root"] 包装层，缺一不可。
const NARROWED_HAS = /(?::where\(#root > \* > \*, #root > \* > \* > \*\)|:where\(\[data-we-surface-runtime="left-sidebar"\]\)|\[data-we-left-sidebar-solid\]):has\(> \[data-slot="sidebar"\]\)|:where\(#root > \*, #root > \* > \*\):has\(> \[data-shell-overlay\]\)/g;
const WIDE_HAS = /:has\(> \[data-(?:slot="sidebar"|shell-overlay)\]|(?:^|[\s>+~,(])div:has\(> (?:div > )?button\[aria-pressed\]|:has\([^{]*\) > :not\(/;
const wideHasRules = (cssText) => rulesOf(cssText)
  .filter((rule) => WIDE_HAS.test(rule.header.replace(NARROWED_HAS, '')))
  .map((rule) => rule.header.slice(0, 180));
const wideHas = [GLASS_CSS, MAIN_CSS, readCss('packages/seasonal/src/seasonal/css.js')].flatMap(wideHasRules);
check('① 全仓样式表：左栏 / AppFrame / 外观行 / 季节外框的 :has() 都先收窄候选（#659）',
  wideHas.length === 0, wideHas.length ? wideHas.length + ' 条：' + wideHas.join(' | ') : '0 条');
check('① negative control: 未收窄或只认一种宿主深度的写法会被判出，已收窄的不误伤',
  wideHasRules('body div:has(> [data-slot="sidebar"]) { color: red }').length === 1
    && wideHasRules('body div:where(#root > * > *):has(> [data-slot="sidebar"]) { color: red }').length === 1
    && wideHasRules('body div:where(#root > * > *, #root > * > * > *):has(> [data-slot="sidebar"]) { color: red }').length === 0);

// 负对照：同一判据必须能抓住旧的 `[data-chat-flow] .x:has(...)` 与 `body:has(...)` 形态。
check('① negative control: 旧形态 `[data-chat-flow] .x:has(...)` / `body:has(...)` 会被判出',
  hotRulesWithHas('body[data-we-glass-page] [data-chat-flow] .md-code-block:has(> [data-code-block-banner]) { color: red }').length === 1
    && hotRulesWithHas('body[data-we-glass-page] [data-chat-flow] .x { color: red }').length === 0
    && bodyHasRules('body:has([data-rightbar-fullscreen]) [data-slot="main.conversation"] { visibility: hidden }').length === 1
    && bodyHasRules('body [data-rightbar-fullscreen] [data-slot="main.conversation"] { visibility: hidden }').length === 0);

// ── ② 运行时镜像面：CSS 必须消费这些属性，模块必须写出并清理它们 ───────────────────
const HOT_MODULE = readFileSync(join(ROOT, 'packages/glass/src/glass-hot-dom.js'), 'utf8');
const MARKERS = [
  'data-we-code-banner-wrap',
  'data-we-code-banner-block',
  'data-we-table-wrap',
  'data-we-tool-bash',
  'data-we-vcp-code',
  'data-we-preview-prompt',
  'data-we-settings-window-bg-clear',
];
const cssMissing = MARKERS.filter((attr) => !GLASS_CSS.includes('[' + attr + ']'));
const jsMissing = MARKERS.filter((attr) => !HOT_MODULE.includes('"' + attr + '"'));
check('② 七个镜像属性同时出现在 CSS 与 glass-hot-dom.js',
  cssMissing.length === 0 && jsMissing.length === 0,
  (cssMissing.length ? 'CSS 缺 ' + cssMissing.join(', ') : 'CSS 全在')
    + ' · ' + (jsMissing.length ? 'JS 缺 ' + jsMissing.join(', ') : 'JS 全在'));

const recipe = JSON.parse(readFileSync(join(ROOT, 'packages/glass/client.build.json'), 'utf8'));
const inlineFiles = (recipe.inline || []).map((entry) => entry.file);
check('② glass-hot-dom.js 已登记进玻璃包构建配方（不会静默不进产物）',
  inlineFiles.includes('src/glass-hot-dom.js'),
  inlineFiles.includes('src/glass-hot-dom.js') ? '已登记' : '缺失');

// ── ③ 行为面：最小假 DOM 驱动真模块 ────────────────────────────────────────────────
// 元素只实现模块真正用到的能力：tagName / className / children / attrs / matches /
// querySelector(All) / closest / firstElementChild。选择器只覆盖本模块写死的那几种。
function matchesSimple(el, selector) {
  let s = selector.trim();
  if (!s) return false;
  const tag = /^[a-zA-Z][\w-]*/.exec(s);
  if (tag) {
    if (String(el.tagName).toLowerCase() !== tag[0].toLowerCase()) return false;
    s = s.slice(tag[0].length);
  }
  const re = /(?:\.([\w-]+))|(?:\[([\w-]+)(?:([*^$~|]?=)["']?([^"'\]]*)["']?)?\])/g;
  let consumed = 0;
  let m;
  while ((m = re.exec(s)) !== null) {
    if (m.index !== consumed) return false;
    consumed = re.lastIndex;
    if (m[1]) {
      if (!el.classList.includes(m[1])) return false;
    } else {
      const actual = el.attrs.get(m[2]);
      if (actual === undefined) return false;
      if (m[3] === '*=') { if (!String(actual).includes(m[4])) return false; }
      else if (m[3] === '=') { if (String(actual) !== m[4]) return false; }
      else if (m[3]) return false;
    }
  }
  return consumed === s.length;
}
const matchesSelector = (el, selector) => selector.split(',').some((part) => matchesSimple(el, part));

class FakeElement {
  constructor(tag, attrs = {}, className = '') {
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.parentElement = null;
    this.children = [];
    this.attrs = new Map(Object.entries(attrs));
    if (className) this.attrs.set('class', className);
  }
  get className() { return this.attrs.get('class') || ''; }
  get classList() { return this.className.split(/\s+/).filter(Boolean); }
  get firstElementChild() { return this.children[0] || null; }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  removeAttribute(name) { this.attrs.delete(name); }
  hasAttribute(name) { return this.attrs.has(name); }
  appendChild(child) { child.parentElement = this; this.children.push(child); return child; }
  removeChild(child) {
    const at = this.children.indexOf(child);
    if (at >= 0) this.children.splice(at, 1);
    child.parentElement = null;
    return child;
  }
  contains(target) { return target === this || this.children.some((child) => child.contains(target)); }
  matches(selector) { return matchesSelector(this, selector); }
  closest(selector) {
    for (let node = this; node; node = node.parentElement) if (matchesSelector(node, selector)) return node;
    return null;
  }
  querySelectorAll(selector) {
    scanRoots.push(this);
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (matchesSelector(child, selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

// 记录每次 querySelectorAll 的 root —— 用来断言「删除不重扫会话容器」。
const scanRoots = [];

const root = new FakeElement('html');
const body = new FakeElement('body');
root.appendChild(body);
const documentStub = {
  nodeType: 9,
  documentElement: root,
  body,
  querySelectorAll: (selector) => root.querySelectorAll(selector),
  querySelector: (selector) => root.querySelector(selector),
};
let observer = null;
class FakeMutationObserver {
  constructor(callback) { this.callback = callback; this.disconnected = false; this.options = null; this.target = null; observer = this; }
  observe(target, options) { this.target = target; this.options = options; }
  disconnect() { this.disconnected = true; }
}

const selectionState = { glassSettingsWindowClear: false };
const moduleScope = new Proxy({
  document: documentStub,
  MutationObserver: FakeMutationObserver,
  selection: selectionState,
}, {
  has: (target, key) => (key in target) || !(key in globalThis),
  get: (target, key) => (key in target ? target[key] : () => undefined),
  set: () => true,
});
const mod = new Function('__scope',
  'with (__scope) { ' + stripExportBlocks(HOT_MODULE)
  + '\nreturn { syncGlassHotDom, disposeGlassHotDom }; }')(moduleScope);

// 宿主结构（与真机同形的最小切片）：
//   conversation.view > conversation-scroll > chat-flow > row
//   row > .md-code-block > .bannerWrap > [data-code-block-banner]
//   row > tableWrap > table；row > toolview > card > ([data-sample=bash], terminal)
//   row > [data-vcp-rawhtml] > div > div(box) > (pre>code, div>button[title=复制代码])
//   conversation.view > preview > previewPrompt
function buildFixture() {
  const conversation = new FakeElement('div', { 'data-slot': 'conversation.view' });
  const scroll = new FakeElement('div', { 'data-conversation-scroll': '' });
  const flow = new FakeElement('div', { 'data-chat-flow': '' });
  const row = new FakeElement('div', { 'data-chat-flow-kind': 'assistant-step' });
  body.appendChild(conversation);
  conversation.appendChild(scroll);
  scroll.appendChild(flow);
  flow.appendChild(row);

  const block = new FakeElement('div', {}, 'P_block md-code-block');
  const bannerWrap = new FakeElement('div', {}, 'P_bannerWrap');
  const banner = new FakeElement('div', { 'data-code-block-banner': '' });
  bannerWrap.appendChild(banner);
  block.appendChild(bannerWrap);
  const pre = new FakeElement('pre');
  pre.appendChild(new FakeElement('code'));
  block.appendChild(pre);
  row.appendChild(block);

  const tableWrap = new FakeElement('div', {}, 'P_tableScroll');
  tableWrap.appendChild(new FakeElement('table'));
  row.appendChild(tableWrap);

  const toolview = new FakeElement('div', { 'data-slot': 'tool.call.toolview' });
  const card = new FakeElement('div');
  card.appendChild(new FakeElement('div', { 'data-sample': 'bash' }));
  const bodyWrap = new FakeElement('div');
  bodyWrap.appendChild(new FakeElement('div', { 'data-terminal': '' }));
  card.appendChild(bodyWrap);
  toolview.appendChild(card);
  row.appendChild(toolview);

  const vcp = new FakeElement('div', { 'data-vcp-rawhtml': '' });
  const outer = new FakeElement('div');
  const box = new FakeElement('div');
  const vcpPre = new FakeElement('pre');
  vcpPre.appendChild(new FakeElement('code'));
  box.appendChild(vcpPre);
  const action = new FakeElement('div');
  action.appendChild(new FakeElement('button', { title: '复制代码' }));
  box.appendChild(action);
  outer.appendChild(box);
  vcp.appendChild(outer);
  row.appendChild(vcp);

  const preview = new FakeElement('div', {}, 'P_preview');
  preview.appendChild(new FakeElement('div', {}, 'P_previewPrompt'));
  conversation.appendChild(preview);

  const settingsDialog = new FakeElement('div', { role: 'dialog', 'data-we-surface-runtime': 'settings-window' });
  const settingsSection = new FakeElement('div', { 'data-slot': 'settings.section' });
  const settingsPicker = new FakeElement('div', {}, 'we-picker');
  settingsSection.appendChild(settingsPicker);
  settingsDialog.appendChild(settingsSection);
  body.appendChild(settingsDialog);

  return { conversation, scroll, flow, row, block, bannerWrap, banner, tableWrap, toolview, box, preview, settingsDialog, settingsSection, settingsPicker };
}

const fixture = buildFixture();
mod.syncGlassHotDom();
const has = (el, attr) => el.hasAttribute(attr);
check('③ 观察者只订阅 childList（透明设置窗按开关 + 设置窗 DOM 现算，不再靠 picker 属性翻转触发）',
  !!observer && !!observer.options
    && observer.options.childList === true
    && !observer.options.attributes
    && !observer.options.attributeFilter,
  'options=' + JSON.stringify(observer && observer.options));
check('③ 首轮全量扫描：代码块吸顶条 / 表格 / Bash / VCP / preview 均打上镜像属性',
  has(fixture.bannerWrap, 'data-we-code-banner-wrap')
    && has(fixture.block, 'data-we-code-banner-block')
    && has(fixture.tableWrap, 'data-we-table-wrap')
    && has(fixture.toolview, 'data-we-tool-bash')
    && has(fixture.box, 'data-we-vcp-code')
    && has(fixture.preview, 'data-we-preview-prompt'),
  'banner=' + has(fixture.bannerWrap, 'data-we-code-banner-wrap')
    + ' block=' + has(fixture.block, 'data-we-code-banner-block')
    + ' table=' + has(fixture.tableWrap, 'data-we-table-wrap')
    + ' bash=' + has(fixture.toolview, 'data-we-tool-bash')
    + ' vcp=' + has(fixture.box, 'data-we-vcp-code')
    + ' preview=' + has(fixture.preview, 'data-we-preview-prompt'));

check('③ #508：开关关闭时，即使设置窗存在也不打底色清除镜像标记',
  !body.hasAttribute('data-we-settings-window-bg-clear'),
  'body=' + body.hasAttribute('data-we-settings-window-bg-clear'));
selectionState.glassSettingsWindowClear = true;
mod.syncGlassHotDom();
check('③ #508：开关打开且设置窗存在 ⇒ body 底色清除镜像标记成立（不依赖 .we-picker 属性）',
  body.hasAttribute('data-we-settings-window-bg-clear'),
  'body=' + body.hasAttribute('data-we-settings-window-bg-clear'));

// 负对照：结构不满足的不能打标。
const tableWrap2 = new FakeElement('div');
tableWrap2.appendChild(new FakeElement('table'));
tableWrap2.appendChild(new FakeElement('span'));
fixture.row.appendChild(tableWrap2);
const preview2 = new FakeElement('div', {}, 'P_preview');
fixture.conversation.appendChild(preview2);
// syncGlassHotDom() 首次调用后已幂等：第二次不会重扫。这里用 dispose 复位后重装，
// 让新增的 tableWrap2 / preview2 真的被全量扫描到，否则下面的负对照恒假绿。
mod.disposeGlassHotDom();
mod.syncGlassHotDom();
check('③ negative control: 表格有兄弟元素 / preview 无 prompt 时不得打标',
  has(fixture.tableWrap, 'data-we-table-wrap')
    && !has(tableWrap2, 'data-we-table-wrap') && !has(preview2, 'data-we-preview-prompt'),
  'table2=' + has(tableWrap2, 'data-we-table-wrap') + ' preview2=' + has(preview2, 'data-we-preview-prompt'));

// 新增消息行：MutationObserver 批次里只处理新增子树。
const block2 = new FakeElement('div', {}, 'P_block md-code-block');
const wrap2 = new FakeElement('div', {}, 'P_bannerWrap');
wrap2.appendChild(new FakeElement('div', { 'data-code-block-banner': '' }));
block2.appendChild(wrap2);
fixture.row.appendChild(block2);
observer.callback([{ type: 'childList', target: fixture.row, addedNodes: [block2], removedNodes: [] }]);
check('③ 新增代码块后观察者补打标记（流式输出路径）',
  has(wrap2, 'data-we-code-banner-wrap') && has(block2, 'data-we-code-banner-block'),
  'wrap2=' + has(wrap2, 'data-we-code-banner-wrap') + ' block2=' + has(block2, 'data-we-code-banner-block'));

// 子锚点被移除：祖先上的旧标记必须被清掉，且**不许**把会话容器整棵重扫。
scanRoots.length = 0;
fixture.bannerWrap.removeChild(fixture.banner);
observer.callback([{ type: 'childList', target: fixture.bannerWrap, addedNodes: [], removedNodes: [fixture.banner] }]);
check('③ 吸顶条被移除后祖先上的旧标记同步清除（不留失效选择器）',
  !has(fixture.bannerWrap, 'data-we-code-banner-wrap') && !has(fixture.block, 'data-we-code-banner-block'),
  'wrap=' + has(fixture.bannerWrap, 'data-we-code-banner-wrap') + ' block=' + has(fixture.block, 'data-we-code-banner-block'));
check('③ 删除只重判祖先，不重扫会话容器（#531 的性能目标）',
  !scanRoots.includes(fixture.flow) && !scanRoots.includes(fixture.conversation) && !scanRoots.includes(fixture.row)
    && !scanRoots.includes(root) && !scanRoots.includes(documentStub.documentElement)
    && !scanRoots.includes(documentStub) && !scanRoots.includes(body),
  'scanned=' + scanRoots.length + '（flow/conversation/row、document/html/body 均不得作为扫描 root）');

// 表格标记的判据含「兄弟数量」，而新增的兄弟元素不是锚点 ⇒ 目标元素必须定点重判。
const tableWrap3 = new FakeElement('div');
tableWrap3.appendChild(new FakeElement('table'));
fixture.row.appendChild(tableWrap3);
observer.callback([{ type: 'childList', target: fixture.row, addedNodes: [tableWrap3], removedNodes: [] }]);
const tableWrap3Marked = has(tableWrap3, 'data-we-table-wrap');
const tableSibling = new FakeElement('span');
tableWrap3.appendChild(tableSibling);
observer.callback([{ type: 'childList', target: tableWrap3, addedNodes: [tableSibling], removedNodes: [] }]);
check('③ 表格包装多出兄弟元素后标记同步摘除（新兄弟不是锚点也要重判 target）',
  tableWrap3Marked && !has(tableWrap3, 'data-we-table-wrap'),
  'marked-before=' + tableWrap3Marked + ' marked-after=' + has(tableWrap3, 'data-we-table-wrap'));

// 壁纸库逐张插入卡片时，浏览器会在同一批交付许多指向同一个网格的记录。
// 直接计数，避免在不同机器上用毫秒阈值判断复杂度。
{
  const grid = new FakeElement('div', {}, 'we-picker__grid');
  const parent = new FakeElement('section');
  parent.appendChild(grid);
  const changes = Array.from({ length: 128 }, () => ({
    type: 'childList', target: grid, addedNodes: [grid.appendChild(new FakeElement('button'))], removedNodes: [],
  }));
  const counts = { grid: 0, parent: 0, walks: 0 };
  for (const [key, el] of [['grid', grid], ['parent', parent]]) {
    const read = el.getAttribute.bind(el);
    el.getAttribute = (name) => {
      if (name === 'data-we-table-wrap') counts[key]++;
      return read(name);
    };
  }
  grid.children[Symbol.iterator] = function () {
    counts.walks++;
    return Array.prototype[Symbol.iterator].call(this);
  };
  observer.callback(changes);
  check('③ 同批追加 128 张卡片时网格和祖先各检查一次，多子节点无需遍历判表格',
    counts.grid === 1 && counts.parent === 1 && counts.walks === 0, JSON.stringify(counts));
  const last = grid.removeChild(changes.at(-1).addedNodes[0]);
  observer.callback([{ type: 'childList', target: grid, addedNodes: [], removedNodes: [last] }]);
  check('③ 下一批删除仍重新检查网格和祖先，不跨批缓存',
    counts.grid === 2 && counts.parent === 2 && counts.walks === 0, JSON.stringify(counts));
}

// —— #508：开关翻转走真实 emit → syncGlassHotDom 路径，直接按 selection 现算 ——
selectionState.glassSettingsWindowClear = false;
mod.syncGlassHotDom();
check('③ #508：关掉开关后 body 底色清除镜像标记立刻摘除',
  !body.hasAttribute('data-we-settings-window-bg-clear'),
  'body=' + body.hasAttribute('data-we-settings-window-bg-clear'));
selectionState.glassSettingsWindowClear = true;
mod.syncGlassHotDom();
check('③ #508：开关翻回开时 body 标记随之恢复',
  body.hasAttribute('data-we-settings-window-bg-clear'),
  'body=' + body.hasAttribute('data-we-settings-window-bg-clear'));

// 切页：.we-picker 卸载，但设置窗 dialog 与 settings.section 仍在 ⇒ 透明效果必须保持。
fixture.settingsSection.removeChild(fixture.settingsPicker);
observer.callback([{ type: 'childList', target: fixture.settingsSection, addedNodes: [], removedNodes: [fixture.settingsPicker] }]);
check('③ #508：切到其它设置页（.we-picker 卸载）后透明底色镜像标记仍保留',
  body.hasAttribute('data-we-settings-window-bg-clear'),
  'body=' + body.hasAttribute('data-we-settings-window-bg-clear'));

// 关窗：被删的 dialog 子树包含 settings.section ⇒ body 标记必须回到 false（不残留透明遮罩）。
body.removeChild(fixture.settingsDialog);
observer.callback([{ type: 'childList', target: body, addedNodes: [], removedNodes: [fixture.settingsDialog] }]);
check('③ #508：设置窗关闭后 body 上的底色清除标记同步摘除',
  !body.hasAttribute('data-we-settings-window-bg-clear'),
  'body=' + body.hasAttribute('data-we-settings-window-bg-clear'));

// 重开在其它设置页（没有 .we-picker）⇒ 标记也恢复；再关掉开关，必须立刻回到不透明。
body.appendChild(fixture.settingsDialog);
observer.callback([{ type: 'childList', target: body, addedNodes: [fixture.settingsDialog], removedNodes: [] }]);
const reopenedClear = body.hasAttribute('data-we-settings-window-bg-clear');
selectionState.glassSettingsWindowClear = false;
mod.syncGlassHotDom();
check('③ #508：在其它设置页重开设置窗也恢复标记；再关开关立刻回到不透明',
  reopenedClear && !body.hasAttribute('data-we-settings-window-bg-clear'),
  'reopened=' + reopenedClear + ' after-toggle=' + body.hasAttribute('data-we-settings-window-bg-clear'));

// dispose：观察者断开 + 全页标记清空。
mod.disposeGlassHotDom();
const leftover = MARKERS.filter((attr) => documentStub.querySelectorAll('[' + attr + ']').length > 0);
check('③ dispose：观察者断开且七个镜像属性零残留',
  observer && observer.disconnected === true && leftover.length === 0,
  'disconnected=' + (observer && observer.disconnected) + ' leftover=' + (leftover.join(', ') || '0'));

check('④ 模块无顶层可执行语句 / 浏览器安全（构建脚本同口径的静态前提）',
  !/^(?:if|for|while|switch|try)\b/m.test(HOT_MODULE)
    && !/\brequire\s*\(|\bprocess\.\w/.test(HOT_MODULE),
  '无 import/require/process、无顶层控制流');

console.log(failed === 0 ? '\nverify-glass-hot-path: OK' : `\n${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
