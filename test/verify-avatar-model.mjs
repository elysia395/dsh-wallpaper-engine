#!/usr/bin/env node
/**
 * verify-avatar-model.mjs —— 「全局默认头像 + 按模型覆盖」的聚焦判据。
 *
 * 容易「看起来对、实际不对」的行为，均通过真实现与失败场景对照：
 *   ① **键的形状与消毒**：`<provider>/<model>` 才收，文件名必须是 `model-<stamp>.<ext>`；
 *      坏项**逐条丢弃**而不是整表作废（一条坏键不该清掉用户其它模型）；表项上限生效。
 *   ② **前缀隔离**：`model-*` 与全局的 `(user|ai)-*` 互不相交 —— 这是「不动既有读法」的物理前提。
 *   ③ **模型优先、回落全局**：装饰层对助手侧先问模型、没有才用全局；用户侧**永不**问模型。
 *      历史行在首次观察时钉住模型键，切换模型只影响新行（在假 DOM 上跑真装饰层，行为级判据）。
 *   ④ **默认关**：开关关着时，模型层不产出任何 URL（= 与改动前逐字节一致）。
 *   ⑤ **回收按落盘引用集合**：从真实 config kit 的 settings 段读取模型引用；共用图片不误删，
 *      刚上传尚未保存引用的文件在保护期内保留，配置缺失或读失败时整轮跳过。
 *   ⑥ **设置面登记齐**：两个新键在 KINDS / DEFAULTS / mascot 命名空间 / 重置划分 /
 *      预设排除段各就各位（漏一处 = 用户改了不生效或套预设被抹掉）。
 *   ⑦ **导入链**：模型头像也先校验再裁切，压缩、切模型与上传失败都不改变原定目标。
 *   ⑧ **面板行为**：只列当前模型、已配置过的模型与本次面板里用加号添加的模型（目录里其余的
 *      不自动列）；加号与「复用已配置头像」都是自绘 `<details>` 菜单，触发钮跟面板按钮同款配色、
 *      候选框跟面板同族底色、候选行是纯按钮（没有单选圆点），点一行即执行并收起；专属图片可
 *      恢复全局、复用；关闭开关收起。
 *
 * 需要的环境：无（纯 node，不联网、不起宿主进程）。
 * Usage: node test/verify-avatar-model.mjs
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, readdirSync, utimesSync, existsSync, statSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { Blob, File } from 'node:buffer';
import { createContext, runInContext } from 'node:vm';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCheck } from './tools/assert-harness.mjs';
import { createMediaDirsKit } from '../lib/media/media-dirs.js';
import { createConfigKit } from '../lib/kernel/config.js';
import { bodyReader } from '../lib/http-body.js';
import { stripExportBlocks, stripComments } from './tools/js-text.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const { check, stats } = createCheck();

const schemaMod = await import(pathToFileURL(join(ROOT, 'lib', 'settings-schema.js')).href);
const {
  DEFAULTS, KINDS, MODEL_AVATAR_FILE_RE, MODEL_AVATAR_KEY_RE, MODEL_AVATAR_GC_MIN_AGE_MS, AVATAR_MODEL_MAX,
  sanitizeFromSchema, SETTINGS_NAMESPACES, RESET_TABS, PRESET_EXCLUDED_KEYS,
} = schemaMod;

// ── ① 键的形状与消毒 ─────────────────────────────────────────────────────────
{
  const good = {
    'deepseek/deepseek-chat': 'model-abc12.png', 'llama.cpp/qwen.7b': 'model-zz9x.webp',
    'openrouter/anthropic/claude-fable-5': 'model-abc12.png',
    'openrouter/vendor/model:free': 'model-zz9x.webp',
    'cloudflare-workers-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast': 'model-abc12.png',
    'openrouter/~anthropic/claude-haiku-latest': 'model-zz9x.webp',
    'local/gpt-4o + preview': 'model-abc12.png',
  };
  const got = sanitizeFromSchema({ avatarModelImages: good }, 'host').avatarModelImages;
  check('① 合法键值原样保留（provider/model + model-<stamp>.<ext>）',
    Object.entries(good).every(([key, value]) => got[key] === value),
    JSON.stringify(got));
  // 负对照：每一条坏法都必须被丢掉，而旁边的合法项必须留下
  const mixed = {
    'deepseek/ok': 'model-abc12.png',
    'no-slash': 'model-abc12.png',                 // 键少一段
    'x/control\nline': 'model-abc12.png',          // 键里有控制字符
    ['p/' + 'x'.repeat(255)]: 'model-abc12.png',  // 键超过 256
    'x/y': '../secret.png',                        // 文件名穿越
    'x/z': 'model-abc12.exe',                      // 扩展名不在白名单
    'x/w': 'user-abc12.png',                       // 用了全局那张的前缀
    'x/v': 42,                                    // 值不是字符串
  };
  const san = sanitizeFromSchema({ avatarModelImages: mixed }, 'host').avatarModelImages;
  check('① 负对照：坏键 / 坏值逐条丢弃，合法项不受牵连',
    Object.keys(san).length === 1 && san['deepseek/ok'] === 'model-abc12.png',
    JSON.stringify(san));
  // 上限：超出的截断，且不会因为超限而整表作废
  const many = {};
  for (let i = 0; i < AVATAR_MODEL_MAX + 5; i++) many['p/m' + i] = 'model-abc12.png';
  const capped = sanitizeFromSchema({ avatarModelImages: many }, 'host').avatarModelImages;
  check('① 表项上限生效（超出截断）', Object.keys(capped).length === AVATAR_MODEL_MAX,
    Object.keys(capped).length + ' / max ' + AVATAR_MODEL_MAX);
  // 非对象输入 ⇒ 空表（不是抛、也不是把数组当表）
  check('① 负对照：非对象输入折成空表',
    Object.keys(sanitizeFromSchema({ avatarModelImages: [1, 2] }, 'host').avatarModelImages).length === 0
    && Object.keys(sanitizeFromSchema({ avatarModelImages: 'x' }, 'host').avatarModelImages).length === 0);
}

// ── ② 前缀隔离 ──────────────────────────────────────────────────────────────
{
  const model = 'model-abc12.png';
  const globals = ['user-abc12.png', 'ai-abc12.png'];
  check('② model-* 与全局 (user|ai)-* 互不相交（既有 avatarPath 读法零改动的前提）',
    MODEL_AVATAR_FILE_RE.test(model) && globals.every((g) => !MODEL_AVATAR_FILE_RE.test(g)));
  // 负对照：把前缀改掉就不再是合法模型图
  check('② 负对照：user-/ai- 前缀不被当成模型图',
    !MODEL_AVATAR_FILE_RE.test('user-abc12.png') && !MODEL_AVATAR_FILE_RE.test('ai-abc12.png'));
  const badKeys = ['', 'no-slash', '/x', 'x/', 'p/model\n', 'p/model\r\n', 'p/\u0000x', 'p/' + 'x'.repeat(255)];
  check('② 负对照：拒绝缺段、空 provider/model、控制字符与超长模型键',
    badKeys.every((key) => !MODEL_AVATAR_KEY_RE.test(key)));
  check('② 真实模型 ID：保留组织前缀、免费变体、@ / ~ / 加号 / 空白与合法键长边界',
    MODEL_AVATAR_KEY_RE.test('a/b/c') && MODEL_AVATAR_KEY_RE.test('openrouter/anthropic/claude-fable-5')
    && MODEL_AVATAR_KEY_RE.test('openrouter/vendor/model:free')
    && MODEL_AVATAR_KEY_RE.test('cloudflare-workers-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast')
    && MODEL_AVATAR_KEY_RE.test('openrouter/~anthropic/claude-haiku-latest')
    && MODEL_AVATAR_KEY_RE.test('local/gpt-4o + preview')
    && MODEL_AVATAR_KEY_RE.test('p/' + 'x'.repeat(254)));
}

// ── ③④ 装饰层的取值顺序（在隔离的假 DOM 里跑真模块）────────────────────────
{
  // 只取本模块：内联后同作用域，单独 import 时靠 globalThis 补外界。
  const layerMod = await import(pathToFileURL(join(ROOT, 'src', 'extensions', 'avatar-layer.js')).href);
  const layerSource = readFileSync(join(ROOT, 'src', 'extensions', 'avatar-layer.js'), 'utf8');
  check('③ 历史助手行固定首次模型键，切换当前模型不会改写旧行',
    layerSource.includes("const AVATAR_MODEL_ATTR = 'data-we-avatar-model'")
    && layerSource.includes('row.hasAttribute && row.hasAttribute(AVATAR_MODEL_ATTR)')
    && layerSource.includes('row.setAttribute(AVATAR_MODEL_ATTR, modelKey)')
    && layerSource.includes('avatarFillNode(existing, side, modelKey)'));
  check('③ 关闭头像时清理模型快照属性', layerSource.includes('row.removeAttribute(AVATAR_MODEL_ATTR)'));
  // 模型键解析模块也在这里被真求值：它只读 document，没有 DOM 时 resolve 返回最近观测值（空串），
  // 订阅在没有 MutationObserver 的环境里退化成"不建观察者"而不是抛错。
  const keyMod = await import(pathToFileURL(join(ROOT, 'src', 'core', 'model-key.js')).href);
  check('③ 模型键模块无 DOM 时零抛错（resolve 返回空串，订阅可取消）',
    keyMod.resolveModelKey() === '' && (() => {
      const off = keyMod.subscribeModelKey(() => {});
      off();
      return true;
    })());
  const prev = {
    selection: globalThis.selection, apiUrl: globalThis.apiUrl,
    resolveModelKey: globalThis.resolveModelKey, modelAvatarFileFor: globalThis.modelAvatarFileFor,
    weBody: globalThis.weBody, weClampTo: globalThis.weClampTo,
  };
  globalThis.apiUrl = (p) => '/wallpaper-engine' + String(p || '');
  globalThis.weClampTo = (v, lo, hi, def) => {
    const n = Number(v);
    return isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def;
  };
  globalThis.weBody = () => null;
  let modelAsked = 0;
  globalThis.resolveModelKey = () => 'deepseek/deepseek-chat';
  globalThis.modelAvatarFileFor = (sel, key) => {
    modelAsked++;
    return (sel && sel.avatarModelEnabled === true && key === 'deepseek/deepseek-chat')
      ? 'model-abc12.png' : '';
  };
  try {
    // ④ 默认关 ⇒ 模型层不给 URL（与改动前一致）
    globalThis.selection = { avatarModelEnabled: false, avatarAiImage: 'ai-abc12.png' };
    const offAi = layerMod.avatarImageUrl('ai');
    check('④ 默认关：全局那张照旧（模型层不产出 URL）',
      offAi.includes('/avatar/ai'), offAi);
    // ③ 打开 ⇒ 助手侧走模型；用户侧永不问模型
    globalThis.selection = { avatarModelEnabled: true, avatarUserImage: 'user-abc12.png' };
    const askedBefore = modelAsked;
    layerMod.avatarImageUrl('user');
    check('③ 用户侧不参与模型层（一次都不问）', modelAsked === askedBefore,
      'asked=' + (modelAsked - askedBefore));
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete globalThis[k]; else globalThis[k] = v;
    }
  }
}

// ── ③ 历史固定（行为级：假 DOM 上跑真装饰层，切换模型只影响新行）──────────────
{
  const keyMod = await import(pathToFileURL(join(ROOT, 'src', 'core', 'model-key.js')).href);
  const layerSource = stripExportBlocks(readFileSync(join(ROOT, 'src', 'extensions', 'avatar-layer.js'), 'utf8'));
  // 极简 DOM：只实现装饰层真正用到的那几样（属性、类名、子元素、插入 / 摘除、按选择器取回）。
  const makeDom = () => {
    const all = [];
    const make = (tag) => {
      const attrs = new Map();
      const el = {
        tagName: String(tag).toUpperCase(),
        className: '',
        innerHTML: '',
        onerror: null,
        children: [],
        parentNode: null,
        style: { setProperty() {}, removeProperty() {} },
        classList: {
          contains: (name) => String(el.className).split(/\s+/).includes(name),
          toggle: (name, on) => {
            const list = String(el.className).split(/\s+/).filter(Boolean);
            el.className = (on ? [...new Set([...list, name])] : list.filter((n) => n !== name)).join(' ');
          },
        },
        getAttribute: (name) => (attrs.has(name) ? attrs.get(name) : null),
        setAttribute: (name, value) => { attrs.set(name, String(value)); },
        hasAttribute: (name) => attrs.has(name),
        removeAttribute: (name) => { attrs.delete(name); },
        appendChild(kid) { kid.parentNode = el; el.children.push(kid); return kid; },
        insertBefore(kid, ref) {
          const at = ref ? el.children.indexOf(ref) : -1;
          if (at >= 0) el.children.splice(at, 0, kid); else el.children.push(kid);
          kid.parentNode = el;
          return kid;
        },
        remove() {
          const parent = el.parentNode;
          if (!parent) return;
          const at = parent.children.indexOf(el);
          if (at >= 0) parent.children.splice(at, 1);
          el.parentNode = null;
        },
        querySelector: () => null,
        querySelectorAll: () => [],
        closest: () => null,
        get firstChild() { return el.children[0] || null; },
        get firstElementChild() { return el.children[0] || null; },
      };
      let text = '';
      Object.defineProperty(el, 'textContent', {
        get: () => text,
        // 真 DOM 里写空串会清空子节点；装饰层在「图 / 内置头像」之间切换时靠这一句。
        set: (value) => { text = String(value); if (text === '') el.children.length = 0; },
      });
      all.push(el);
      return el;
    };
    const matches = (el, selector) => String(selector).split(',').some((part) => {
      const s = part.trim();
      const eq = /^\[([\w-]+)="([^"]*)"\]$/.exec(s);
      if (eq) return el.getAttribute(eq[1]) === eq[2];
      const has = /^\[([\w-]+)\]$/.exec(s);
      if (has) return el.hasAttribute(has[1]);
      return s.startsWith('.') ? el.classList.contains(s.slice(1)) : false;
    });
    const body = make('body');
    const document = {
      createElement: make,
      querySelectorAll: (selector) => all.filter((el) => matches(el, selector)),
    };
    const nodeOf = (row) => row.children.find((kid) => kid.classList.contains('we-avatar')) || null;
    const imgOf = (row) => {
      const node = nodeOf(row);
      const img = node && node.children.find((kid) => kid.tagName === 'IMG');
      return img ? img.getAttribute('src') : '';
    };
    const row = (kind, turn) => {
      const el = make('div');
      el.setAttribute('data-chat-flow-kind', kind);
      el.setAttribute('data-chat-turn', turn);
      return el;
    };
    return { document, body, row, nodeOf, imgOf };
  };
  const GLOBAL_AI = '/wallpaper-engine/avatar/ai?v=ai-global.png';
  const runPinning = (source) => {
    const dom = makeDom();
    const selection = {
      avatarEnabled: true, avatarModelEnabled: true, avatarSize: 40, avatarRadius: 100,
      avatarAiImage: 'ai-global.png', avatarUserImage: 'user-global.png',
      avatarModelImages: { 'p/a': 'model-a.png', 'p/b': 'model-b.png' },
      inventory: { components: {} },
    };
    const state = { current: 'p/a', reads: 0, subscriptions: 0 };
    const sandbox = createContext({
      document: dom.document,
      MutationObserver: class { constructor(callback) { this.callback = callback; } observe() {} disconnect() {} },
      selection,
      resolveModelKey: () => { state.reads++; return state.current; },
      subscribeModelKey: () => {
        state.subscriptions++;
        return () => { state.subscriptions--; };
      },
      modelAvatarFileFor: keyMod.modelAvatarFileFor,
      apiUrl: (path) => '/wallpaper-engine' + String(path || ''),
      weBody: () => dom.body,
      weClampTo: (value, lo, hi, def) => {
        const n = Number(value);
        return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def;
      },
    });
    runInContext(source, sandbox, { filename: 'src/extensions/avatar-layer.js' });
    const out = {};
    const rowA = dom.row('assistant-step', '1');
    const rowUser = dom.row('user', '0');
    sandbox.syncAvatarLayer();
    out.first = dom.imgOf(rowA);
    out.pinnedA = rowA.getAttribute('data-we-avatar-model');
    out.user = dom.imgOf(rowUser);
    out.userPinned = rowUser.hasAttribute('data-we-avatar-model');
    // 切模型后重新扫描时，已有行必须继续沿用首次观察到的模型键。
    state.current = 'p/b';
    const rowB = dom.row('assistant-step', '2');
    sandbox.syncAvatarLayer();
    out.afterSwitchA = dom.imgOf(rowA);
    out.afterSwitchPinnedA = rowA.getAttribute('data-we-avatar-model');
    out.b = dom.imgOf(rowB);
    out.pinnedB = rowB.getAttribute('data-we-avatar-model');
    // 当前模型没有覆盖：首次回落全局，之后也不追随。
    state.current = 'p/c';
    const rowC = dom.row('assistant-step', '3');
    sandbox.syncAvatarLayer();
    out.cFirst = dom.imgOf(rowC);
    state.current = 'p/a';
    sandbox.syncAvatarLayer();
    out.cAfter = dom.imgOf(rowC);
    // 当时解析不到模型：不钉空串；模型标签稍后出现时，同一行还能补认当前模型。
    state.current = '';
    const rowD = dom.row('assistant-step', '4');
    sandbox.syncAvatarLayer();
    out.dFirst = dom.imgOf(rowD);
    out.pinnedD = rowD.getAttribute('data-we-avatar-model');
    state.current = 'p/a';
    sandbox.syncAvatarLayer();
    out.dAfter = dom.imgOf(rowD);
    out.dPinnedAfter = rowD.getAttribute('data-we-avatar-model');
    // 覆盖图换新：已固定的行按自己的键取新图，不串到当前模型。
    selection.avatarModelImages['p/a'] = 'model-a2.png';
    sandbox.syncAvatarLayer();
    out.aAfterOverride = dom.imgOf(rowA);
    // 换图走原有 IMG 节点，异步失败时当前模型可能早就变了。
    state.current = 'p/b';
    dom.nodeOf(rowA).firstElementChild.onerror();
    out.afterError = dom.nodeOf(rowA).getAttribute('data-we-avatar-kind');
    state.reads = 0;
    const history = Array.from({ length: 200 }, (_, i) => dom.row('assistant-step', String(i + 5)));
    sandbox.syncAvatarLayer();
    out.historyReads = state.reads;
    out.historyOk = history.every((row) => dom.imgOf(row) === out.b);
    state.reads = 0;
    sandbox.syncAvatarLayer();
    out.repeatReads = state.reads;
    // 一批变更中既有单条插入又有整段粘贴，当前键为空也必须能复用。
    state.current = '';
    const extra = Array.from({ length: 40 }, (_, i) => dom.row('assistant-step', String(i + 205)));
    const first = Object.assign(extra[0], { nodeType: 1, matches: () => true });
    sandbox.avatarOnMutations([
      { type: 'childList', addedNodes: [first] },
      { type: 'childList', addedNodes: [{ nodeType: 1, querySelectorAll: () => extra.slice(1) }] },
    ]);
    out.mutationReads = state.reads;
    out.extraOk = extra.every((row) => dom.imgOf(row) === GLOBAL_AI);
    out.extraPinned = extra.filter((row) => row.hasAttribute('data-we-avatar-model')).length;
    out.subscriptions = state.subscriptions;
    // 关掉总开关：模型快照属性与头像节点都清掉。
    selection.avatarEnabled = false;
    sandbox.syncAvatarLayer();
    out.subscriptionsAfterStop = state.subscriptions;
    out.cleanedPinned = rowA.hasAttribute('data-we-avatar-model');
    out.cleanedNode = dom.nodeOf(rowA) === null;
    return out;
  };
  const real = runPinning(layerSource);
  check('③ 行为：首次观察按当前模型取脸，并把模型键钉在行上',
    real.first === '/wallpaper-engine/avatar-model/model-a.png' && real.pinnedA === 'p/a',
    real.first + ' · ' + real.pinnedA);
  check('③ 行为：用户侧不参与（无模型快照，仍是全局那张）',
    real.user === '/wallpaper-engine/avatar/user?v=user-global.png' && real.userPinned === false,
    real.user);
  check('③ 行为：切换模型后旧行头像不变（历史固定）',
    real.afterSwitchA === real.first && real.afterSwitchPinnedA === 'p/a',
    real.afterSwitchA);
  check('③ 行为：切换模型后新行用当前模型的头像',
    real.b === '/wallpaper-engine/avatar-model/model-b.png' && real.pinnedB === 'p/b',
    real.b + ' · ' + real.pinnedB);
  check('③ 行为：未配置模型首次回落全局，之后不追随当前模型',
    real.cFirst === GLOBAL_AI && real.cAfter === real.cFirst, real.cFirst + ' → ' + real.cAfter);
  check('③ 行为：当时解析不到模型不钉空串，模型键稍后出现时同一行补认专属头像',
    real.dFirst === GLOBAL_AI && real.pinnedD === null
    && real.dAfter === '/wallpaper-engine/avatar-model/model-a.png' && real.dPinnedAfter === 'p/a',
    real.dFirst + ' → ' + real.dAfter + ' · ' + real.pinnedD + ' → ' + real.dPinnedAfter);
  check('③ 行为：覆盖图换新时已固定的行按自己的键更新（不串到当前模型）',
    real.aAfterOverride === '/wallpaper-engine/avatar-model/model-a2.png', real.aAfterOverride);
  check('③ 历史头像换图失败仍按原模型回退，不串到当前模型', real.afterError === 'glyph', real.afterError);
  check('③ 一次补齐 200 条历史行只查一次输入区，已固定时不查',
    real.historyOk && real.historyReads === 1 && real.repeatReads === 0,
    '首次=' + real.historyReads + ' 重扫=' + real.repeatReads);
  check('③ 同一批新增 40 条助手行共用空键暂不固定，后续可补认',
    real.extraOk && real.extraPinned === 0 && real.mutationReads === 1,
    '查询次数=' + real.mutationReads + ' · 已固定=' + real.extraPinned);
  check('③ 模型观察者只随头像层挂载一次，关掉头像即退订',
    real.subscriptions === 1 && real.subscriptionsAfterStop === 0,
    '挂载=' + real.subscriptions + ' 关闭后=' + real.subscriptionsAfterStop);
  check('③ 行为：关掉总开关后模型快照属性与头像节点都清掉',
    real.cleanedPinned === false && real.cleanedNode === true,
    'pinned=' + real.cleanedPinned + ' node=' + real.cleanedNode);
  // 负对照：去掉「读快照」那一行 ⇒ 旧行跟着当前模型换脸，本组判据必须看得出差别。
  const pinRead = 'if (recordedModelKey) {';
  const mutated = layerSource.replace(pinRead, 'if (false) {');
  const mutant = runPinning(mutated);
  check('③ 负对照：去掉快照读取后旧行会跟着当前模型换脸（判据有牙）',
    mutated !== layerSource && mutant.afterSwitchA === '/wallpaper-engine/avatar-model/model-b.png',
    mutated === layerSource ? '替换未命中（变异无效）' : mutant.afterSwitchA);
}

// ── ⑤ 回收按引用集合（跑真路由 + 真实配置落盘，禁止平铺假 settings 掩盖读错段）────
{
  const iso = mkdtempSync(join(tmpdir(), 'we-avatar-model-'));
  const avatarsDir = join(iso, 'avatars');
  mkdirSync(avatarsDir, { recursive: true });
  try {
    const cfgPath = join(iso, 'config.json');
    const kit = createConfigKit({ configPath: cfgPath, pluginDataDir: iso });
    const shared = 'model-shared.png';
    const solo = 'model-solo.png';
    const orphan = 'model-orphan.png';
    const oldTime = new Date(Date.now() - MODEL_AVATAR_GC_MIN_AGE_MS - 60_000);
    const writeOld = (name) => {
      const path = join(avatarsDir, name);
      writeFileSync(path, 'x');
      utimesSync(path, oldTime, oldTime);
    };
    for (const name of [shared, solo, orphan, 'user-keep.png']) writeOld(name);
    // 合法文件名的目录也不是可删除的图片；stat 类型不明时必须保留。
    mkdirSync(join(avatarsDir, 'model-directory.png'));
    const { registerAvatarModelRoutes } = await import(
      pathToFileURL(join(ROOT, 'packages', 'mascot-avatar', 'lib', 'routes', 'avatar-model.js')).href);
    const routes = [];
    const webServer = { register: (r) => { routes.push(r); return () => {}; } };
    let readConfig = kit.readConfig;
    const media = createMediaDirsKit({
      pluginDataDir: () => iso, ensureDirOnce: (p) => p, readSettings: () => readConfig().settings,
      MODEL_AVATAR_FILE_RE, MODEL_AVATAR_GC_MIN_AGE_MS,
    });
    let sweeps = 0;
    registerAvatarModelRoutes(webServer, {
      disposers: [], base: '/wallpaper-engine', serveFile: () => {},
      avatarDir: media.avatarDir, modelAvatarPath: media.modelAvatarPath,
      sweepModelAvatars: () => { sweeps++; return media.sweepModelAvatars(); },
      MODEL_AVATAR_FILE_RE, MODEL_AVATAR_KEY_RE,
      AVATAR_EXT: { 'image/png': 'png' }, AVATAR_MAX_BYTES: 1024,
      atomicWriteFileP: kit.atomicWriteFileP,
      armBodyIdleTimeout: () => {}, lingerClose: () => {},
      http: { sendJson: (res, code, payload) => res.reply({ code, payload }), bodyReader },
    });
    const request = (path, body, opts = {}) => new Promise((resolve) => {
      const req = Object.assign(new EventEmitter(), {
        method: opts.method || 'POST', url: '/wallpaper-engine/avatar-model' + path,
        headers: { 'content-type': opts.ctype || 'image/png' },
      });
      routes[0].handler(req, { reply: resolve, setHeader() {}, end() {} });
      if (body) { req.emit('data', body); req.emit('end'); }
    });
    const settings = { avatarModelImages: { 'a/m1': shared, 'b/m2': shared, 'c/m3': solo } };
    await kit.writeSettings(settings);
    const result = await request('/gc');
    check('⑤ 主动清扫与启动清扫共用媒体目录的回收方法', sweeps === 1 && result.code === 200);
    check('⑤ 读取头像只接受已存在的模型图片', media.modelAvatarPath(shared) === join(avatarsDir, shared)
      && !media.modelAvatarPath('user-keep.png') && !media.modelAvatarPath('../' + shared)
      && !media.modelAvatarPath('model-directory.png'));
    const again = media.sweepModelAvatars();
    check('⑤ 重复清扫无副作用，引用集合按不同文件计数', !again.removed.length && again.kept === 2);
    const left = readdirSync(avatarsDir).sort();
    check('⑤ 真实 settings 段：只删旧孤儿，已引用图片、全局图片与目录都保留',
      result.code === 200 && !left.includes(orphan) && left.includes(shared) && left.includes(solo)
      && left.includes('user-keep.png') && left.includes('model-directory.png'), left.join(','));

    // 继承属性不是 MIME：constructor / __proto__ / toString 不得绕过白名单写出
    // 永不入 GC 白名单的文件（旧 /avatar 路由同样按自有属性查表）。
    const beforeBadMime = readdirSync(avatarsDir).sort().join('|');
    const badMime = [];
    for (const ctype of ['constructor', '__proto__', 'toString']) {
      const bad = await request('?' + new URLSearchParams({ key: 'fixture/bad-mime' }),
        Buffer.from('image-fixture'), { ctype });
      badMime.push(bad.code);
    }
    check('⑤ 新路由拒绝继承属性名的 Content-Type：415 且不落任何文件',
      badMime.every((code) => code === 415) && readdirSync(avatarsDir).sort().join('|') === beforeBadMime,
      badMime.join(',') + ' / ' + readdirSync(avatarsDir).join(','));

    // 复用前向宿主认领：刷新 mtime，使旧文件从此刻重新受 5 分钟保护；之后再 GC 不会误删。
    const claimName = 'model-claim1.png';
    writeOld(claimName);
    const claimPath = join(avatarsDir, claimName);
    const claim = await request('/claim?name=' + encodeURIComponent(claimName));
    const claimedMtime = statSync(claimPath).mtimeMs;
    const afterClaimSweep = await request('/gc');
    check('⑤ 复用认领刷新旧文件 mtime，并让它穿过随后一轮 GC',
      claim.code === 200 && claimedMtime > oldTime.getTime() && !afterClaimSweep.payload.removed.includes(claimName)
      && existsSync(claimPath), JSON.stringify({ claim, afterClaimSweep }));
    utimesSync(claimPath, oldTime, oldTime);
    await request('/gc');
    check('⑤ 认领不是永久豁免：保护期过后仍无引用时照常回收', !existsSync(claimPath));
    const missingClaim = await request('/claim?name=' + encodeURIComponent('model-miss12.png'));
    const badClaim = await request('/claim?name=' + encodeURIComponent('../secret.png'));
    check('⑤ 负对照：不存在或非法的头像名不能认领',
      missingClaim.code === 404 && badClaim.code === 400);

    // 两个模型共用图片：解绑其中一个仍有引用，最后一个解绑且落盘后才允许清理。
    delete settings.avatarModelImages['a/m1'];
    await kit.writeSettings(settings);
    await request('/gc');
    check('⑤ 解绑共用图片的一方：另一模型的引用仍受保护', existsSync(join(avatarsDir, shared)));
    delete settings.avatarModelImages['b/m2'];
    await kit.writeSettings(settings);
    await request('/gc');
    check('⑤ 最后一处引用解绑并落盘后：旧图片可回收，其他模型不受影响',
      !existsSync(join(avatarsDir, shared)) && existsSync(join(avatarsDir, solo)));

    // DELETE 不再是“200 但什么也没发生”的假解绑：本路由不拥有设置表，明确拒绝；
    // 真正的解绑由客户端 PUT settings 完成。
    const selectedKey = 'c/m3';
    const deleteReply = await request('?' + new URLSearchParams({ key: selectedKey }), undefined, { method: 'DELETE' });
    check('⑤ 负对照：DELETE /avatar-model 明确 405，不伪装成成功解绑',
      deleteReply.code === 405 && readConfig().settings.avatarModelImages[selectedKey] === solo);

    // 真 POST 落盘后马上 GC，此时设置尚未保存该文件：新文件保护期必须兜住这段窗口。
    const uploaded = await request('?' + new URLSearchParams({ key: 'fixture/upload-model' }), Buffer.from('image-fixture'));
    await request('/gc');
    check('⑤ 上传成功但设置尚未保存：新文件不会被回收',
      uploaded.code === 200 && MODEL_AVATAR_FILE_RE.test(uploaded.payload.name)
      && existsSync(join(avatarsDir, uploaded.payload.name)));
    const uploadedPath = join(avatarsDir, uploaded.payload.name);
    utimesSync(uploadedPath, oldTime, oldTime);
    await request('/gc');
    check('⑤ 负对照：保护期已过且仍无引用，上传孤儿可回收', !existsSync(uploadedPath));

    // readConfig 在读盘失败时会返回 {}；这与一个真实有效的空 model map 不能混为一谈。
    writeOld(orphan);
    const invalidConfigs = [{}, { settings: null }, { settings: {} }, { settings: { avatarModelImages: [] } }];
    for (const cfg of invalidConfigs) {
      kit.writeConfig(cfg);
      const skipped = await request('/gc');
      check('⑤ 负对照：缺失或无效配置不触发清理 ' + JSON.stringify(cfg),
        skipped.code === 500 && existsSync(join(avatarsDir, orphan)));
    }
    writeFileSync(cfgPath, '{invalid-json');
    const broken = await request('/gc');
    check('⑤ 负对照：配置文件损坏时不把读失败当作空引用集合',
      broken.code === 500 && existsSync(join(avatarsDir, orphan)));
    readConfig = () => { throw new Error('boom'); };
    const unavailable = await request('/gc');
    check('⑤ 负对照：配置读取抛错时整轮保留',
      unavailable.code === 500 && existsSync(join(avatarsDir, orphan)));
  } finally {
    rmSync(iso, { recursive: true, force: true });
  }
}

// ── ⑥ 设置面登记齐 ──────────────────────────────────────────────────────────
{
  const inDefaults = Object.prototype.hasOwnProperty.call(DEFAULTS, 'avatarModelEnabled')
    && DEFAULTS.avatarModelEnabled === false
    && Object.prototype.hasOwnProperty.call(DEFAULTS, 'avatarModelImages');
  const inKinds = KINDS.avatarModelEnabled && KINDS.avatarModelEnabled.kind === 'boolFalse'
    && KINDS.avatarModelImages && KINDS.avatarModelImages.kind === 'modelAvatarMap';
  const inNs = (SETTINGS_NAMESPACES.mascot || []).includes('avatarModelEnabled')
    && (SETTINGS_NAMESPACES.mascot || []).includes('avatarModelImages');
  const inReset = RESET_TABS.extensions.includes('avatarModelEnabled')
    && RESET_TABS.extensions.includes('avatarModelImages');
  const inPresetExcluded = PRESET_EXCLUDED_KEYS.includes('avatarModelEnabled')
    && PRESET_EXCLUDED_KEYS.includes('avatarModelImages');
  check('⑥ 两个新键：DEFAULTS / KINDS / mascot 命名空间 / 重置划分 / 预设排除段五处齐',
    inDefaults && inKinds && inNs && inReset && inPresetExcluded,
    'def=' + inDefaults + ' kinds=' + inKinds + ' ns=' + inNs + ' reset=' + inReset + ' excl=' + inPresetExcluded);
  // 负对照：预设的 settings 段里不许出现它们（否则套用预设会抹掉用户配的表）
  const presetSan = schemaMod.sanitizePresetValues({ avatarModelImages: { 'a/b': 'model-abc12.png' } });
  check('⑥ 负对照：预设正文不携带这两个键', !('avatarModelImages' in presetSan) && !('avatarModelEnabled' in presetSan));
}

// ── ⑦⑧ 跑真实客户端处理器与渲染器：只替换浏览器、画布与网络边界 ──────────────
{
  const importMod = await import(pathToFileURL(join(ROOT, 'src/extensions/avatar-import.js')).href);
  const keyMod = await import(pathToFileURL(join(ROOT, 'src/core/model-key.js')).href);
  const modelA = 'openrouter/anthropic/claude-fable-5';
  const modelB = 'other/claude-fable-5';
  const pngFile = (width, height, size = 24) => {
    const bytes = Buffer.alloc(Math.max(24, size));
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    bytes.writeUInt32BE(width, 16);
    bytes.writeUInt32BE(height, 20);
    return new File([bytes], 'avatar-fixture.png', { type: 'image/png' });
  };
  const state = {
    currentModel: modelA, decodes: [], uploads: [], fetches: [], draws: [], resized: [],
    uploadReply: { ok: true, name: 'model-uploaded.webp' },
    claimReply: { ok: true },
  };
  const cutBlob = new Blob(['cropped-only'], { type: 'image/webp' });
  const selection = Object.assign({}, DEFAULTS, {
    avatarEnabled: true, avatarModelEnabled: true, avatarBusy: '', avatarCropSide: '',
    avatarAiImage: 'ai-global.png', avatarUserImage: 'user-global.png',
    avatarModelImages: { [modelA]: 'model-before.png', [modelB]: 'model-other.png' },
  });
  const sandbox = createContext({
    ...importMod, selection, MODEL_AVATAR_KEY_RE, MODEL_AVATAR_FILE_RE, AVATAR_MODEL_MAX,
    File, Blob,
    URL: { createObjectURL: () => 'blob:avatar-fixture', revokeObjectURL() {} },
    weT: (text, vars = {}) => Object.entries(vars).reduce(
      (value, [key, next]) => value.replaceAll('{' + key + '}', String(next)), text),
    setTransient: (key, value) => { selection[key] = value; },
    setSetting: (key, value) => { selection[key] = value; },
    emit() {},
    resolveModelKey: () => state.currentModel,
    modelAvatarFileFor: keyMod.modelAvatarFileFor,
    apiUrl: (path) => '/wallpaper-engine' + path,
    apiFetch: (...args) => { state.fetches.push(args); return Promise.resolve(state.claimReply); },
    decodeImageFile: async (file) => {
      state.decodes.push(file);
      const size = await importMod.probeImageSize(file);
      return { width: size.width, height: size.height, close() {} };
    },
    downscaleDecoded: async () => ({ blob: pngFile(800, 600), width: 800, height: 600 }),
    downscaleImageBlob: async (blob) => { state.resized.push(blob); return { blob }; },
    postImageAsset: async (path, blob) => {
      state.uploads.push({ path, blob });
      return state.uploadReply;
    },
    document: {
      createElement: (tag) => {
        if (tag !== 'canvas') throw new Error('非预期 DOM 构造：' + tag);
        return {
          width: 0, height: 0,
          getContext: () => ({ drawImage: (...args) => state.draws.push(args) }),
          toBlob: (done) => done(cutBlob),
        };
      },
    },
    React: { Fragment: 'Fragment', createElement: (type, props, ...children) => ({ type, props: props || {}, children }) },
    switchRow: (label, value, onChange) => ({ type: 'switch', props: { value, onChange }, children: [label] }),
    ctlText: (label, hint) => ({ type: 'text', props: {}, children: [label, hint] }),
    SliderRow: () => null,
    AVATAR_SIZE_MIN: KINDS.avatarSize.min, AVATAR_SIZE_MAX: KINDS.avatarSize.max,
    AVATAR_RADIUS_MIN: KINDS.avatarRadius.min, AVATAR_RADIUS_MAX: KINDS.avatarRadius.max,
    AVATAR_AI_REPEAT_MIN: schemaMod.AVATAR_AI_REPEAT_MIN, AVATAR_AI_REPEAT_MAX: schemaMod.AVATAR_AI_REPEAT_MAX,
  });
  for (const file of ['src/client/handlers/avatar-ext-handlers.js', 'src/client/handlers/image-assets.js',
    'src/extensions/avatar-layer.js', 'src/extensions/ext-avatar.js']) {
    runInContext(stripExportBlocks(readFileSync(join(ROOT, file), 'utf8')), sandbox, { filename: file });
  }

  // 大图在真正解码之前被尺寸闸拦下，压缩后继续使用原模型键进入同一个裁切弹窗。
  const largeImage = pngFile(importMod.AVATAR_IMPORT_MAX_EDGE + 1, 800);
  await sandbox.onAvatarModelFileChosen(modelA, largeImage);
  check('⑦ 模型导入先过尺寸闸：超限不解码、不裁切、不上传',
    selection.avatarOverflow.overEdge === true && state.decodes.length === 0
    && !selection.avatarCropSide && state.uploads.length === 0);
  await sandbox.onAvatarAutoCompress();
  check('⑦ 超限压缩后进入真实裁切流程，保留原模型键',
    selection.avatarCropSide === modelA && selection.avatarCropW === 800 && selection.avatarCropH === 600
    && runInContext('avatarCropPending.modelKey', sandbox) === modelA);
  state.currentModel = modelB;
  await sandbox.onAvatarCropConfirm();
  const uploaded = state.uploads[0];
  check('⑦ 确认只上传裁切图，切模型后仍更新原模型且保留其他设置',
    state.uploads.length === 1 && uploaded.blob === cutBlob && state.resized[0] === cutBlob
    && new URL(uploaded.path, 'http://fixture').searchParams.get('key') === modelA
    && state.draws[0][1] === 100 && state.draws[0][3] === 600 && state.draws[0][4] === 600
    && selection.avatarModelImages[modelA] === 'model-uploaded.webp'
    && selection.avatarModelImages[modelB] === 'model-other.png'
    && selection.avatarAiImage === 'ai-global.png' && selection.avatarUserImage === 'user-global.png');
  check('⑦ 上传后没有立即请求 GC，裁切状态正常回收',
    state.fetches.length === 0 && !selection.avatarBusy && !selection.avatarCropSide);

  // 体积闸与格式闸也必须生效；通过闸的图片只打开裁切，取消时不上传。
  const decodedBefore = state.decodes.length;
  await sandbox.onAvatarModelFileChosen(modelA, pngFile(64, 64, 4 * 1024 * 1024 + 1));
  check('⑦ 负对照：超体积原图被拦在解码前',
    selection.avatarOverflow.overBytes === true && state.decodes.length === decodedBefore);
  await sandbox.onAvatarModelFileChosen(modelA, new File(['bad'], 'bad.txt', { type: 'text/plain' }));
  check('⑦ 负对照：不支持的格式不进入裁切与上传',
    !selection.avatarCropSide && state.uploads.length === 1 && Boolean(selection.avatarError));
  await sandbox.onAvatarModelFileChosen(modelA, pngFile(320, 200));
  sandbox.closeAvatarCrop();
  check('⑦ 取消裁切不上传、不修改已有模型头像',
    state.uploads.length === 1 && selection.avatarModelImages[modelA] === 'model-uploaded.webp');
  state.uploadReply = { ok: false, error: '夹具：上传被拒绝' };
  await sandbox.onAvatarModelFileChosen(modelA, pngFile(320, 200));
  await sandbox.onAvatarCropConfirm();
  check('⑦ 负对照：上传失败保留旧映射与其他模型头像，不触发 GC',
    selection.avatarModelImages[modelA] === 'model-uploaded.webp'
    && selection.avatarModelImages[modelB] === 'model-other.png'
    && selection.avatarError.includes('上传被拒绝') && state.fetches.length === 0);

  sandbox.onAvatarModelClear(modelA);
  check('⑦ 清除专属头像后跟随全局，其他模型与用户头像保持原配置',
    !(modelA in selection.avatarModelImages) && selection.avatarModelImages[modelB] === 'model-other.png'
    && sandbox.avatarModelImageUrl(selection, modelA) === ''
    && sandbox.avatarImageUrl('ai', selection).includes('/avatar/ai?v=ai-global.png')
    && selection.avatarUserImage === 'user-global.png' && state.fetches.length === 0);
  await sandbox.onAvatarModelReuse(modelA, selection.avatarModelImages[modelB]);
  const reuseClaim = state.fetches.at(-1);
  check('⑦ 复用已有模型图片只共享引用，来源模型不受影响',
    selection.avatarModelImages[modelA] === 'model-other.png'
    && selection.avatarModelImages[modelB] === 'model-other.png'
    && reuseClaim?.[0] === '/avatar-model/claim?name=model-other.png'
    && reuseClaim?.[1]?.method === 'POST' && !selection.avatarBusy);
  state.claimReply = { ok: false };
  const failedClaimKey = 'temp/claim-fail';
  await sandbox.onAvatarModelReuse(failedClaimKey, selection.avatarModelImages[modelB]);
  check('⑦ 负对照：宿主认领失败（文件已被 GC）不得保存悬空引用',
    !(failedClaimKey in selection.avatarModelImages) && selection.avatarError.includes('复用失败')
    && !selection.avatarBusy);
  state.claimReply = { ok: true };
  await sandbox.onAvatarModelReuse(modelA, 'model-unknown.png');
  check('⑦ 负对照：不能引用未配置的图片文件', selection.avatarModelImages[modelA] === 'model-other.png');

  // 第 51 个模型必须在客户端就被拦住（宿主消毒器会静默截断，不能等落盘后再丢）。
  const fullMap = {};
  for (let i = 0; i < AVATAR_MODEL_MAX; i++) fullMap['fill/m' + i] = 'model-abc12.png';
  await sandbox.onAvatarModelFileChosen('fill/race-confirm', pngFile(64, 64));
  const uploadsBeforeCapConfirm = state.uploads.length;
  selection.avatarModelImages = fullMap;
  await sandbox.onAvatarCropConfirm();
  check('⑦ 裁切等待期间另一个条目占满上限：确认时不保存第 51 项、清掉待裁状态',
    state.uploads.length === uploadsBeforeCapConfirm && !selection.avatarCropSide
    && selection.avatarError.includes(String(AVATAR_MODEL_MAX))
    && Object.keys(selection.avatarModelImages).length === AVATAR_MODEL_MAX);
  selection.avatarModelImages = fullMap;
  selection.avatarModelAdded = [];
  selection.avatarError = '';
  const overKey = 'fill/over-cap';
  const fetchesBeforeCap = state.fetches.length;
  await sandbox.onAvatarModelReuse(overKey, fullMap['fill/m0']);
  check('⑦ 达到上限后不能复用成新条目；已有条目仍可替换',
    !(overKey in selection.avatarModelImages) && selection.avatarError.includes(String(AVATAR_MODEL_MAX))
    && state.fetches.length === fetchesBeforeCap && !selection.avatarBusy);
  sandbox.onAvatarModelAdd(overKey);
  check('⑦ 达到上限后加号也不能添加未导入的新行',
    !selection.avatarModelAdded.includes(overKey) && selection.avatarError.includes(String(AVATAR_MODEL_MAX)));
  selection.avatarError = '';
  await sandbox.onAvatarModelFileChosen(overKey, pngFile(64, 64));
  check('⑦ 达到上限时选图/裁切确认前再次拦截，不产生上传或新引用',
    !selection.avatarCropSide && selection.avatarError.includes(String(AVATAR_MODEL_MAX)));
  selection.avatarError = '';
  await sandbox.onAvatarModelReuse('fill/m0', fullMap['fill/m1']);
  check('⑦ 上限只拦新增：替换已有模型的头像照常保存', Object.keys(selection.avatarModelImages).length === AVATAR_MODEL_MAX
    && selection.avatarModelImages['fill/m0'] === 'model-abc12.png' && selection.avatarError === '');

  // 遍历真实 React 渲染器返回的替身树，检查用户实际能看到的图片、说明与按钮。
  const treeNodes = (root) => {
    const found = [], todo = [root];
    while (todo.length) {
      const node = todo.pop();
      if (Array.isArray(node)) { todo.push(...node); continue; }
      if (!node || typeof node !== 'object') continue;
      found.push(node);
      if (Array.isArray(node.children)) todo.push(...node.children);
    }
    return found;
  };
  const textOf = (root) => {
    const values = [], todo = [root];
    while (todo.length) {
      const node = todo.pop();
      if (typeof node === 'string') { values.push(node); continue; }
      if (Array.isArray(node)) { todo.push(...node); continue; }
      if (node && Array.isArray(node.children)) todo.push(...node.children);
    }
    return values.join(' ');
  };
  selection.avatarModelImages = { [modelA]: 'model-custom.png' };
  selection.avatarModelAdded = [];
  state.currentModel = modelA;
  const modelC = 'third/claude-fable-5';
  const modelOptions = [{ key: modelA, label: '同名模型' }, { key: modelB, label: '同名模型' },
    { key: modelC, label: '第三个模型' }];
  const acts = { componentVisible: true, modelOptions, onModelPick() {}, onModelClear: sandbox.onAvatarModelClear,
    onModelReuse: sandbox.onAvatarModelReuse, onModelEnabled() {},
    onModelAdd: sandbox.onAvatarModelAdd, onModelRemove: sandbox.onAvatarModelRemove };
  const renderModels = () => sandbox.avatarModelSection(selection, acts);
  const rowsOf = (root) => treeNodes(root).filter((node) => node.type === 'div'
    && String(node.props.key || '').startsWith('avatar-model-'));
  const menuOf = (root, label) => treeNodes(root).find((node) => node.type === 'details'
    && treeNodes(node).some((kid) => kid.type === 'summary' && kid.props['aria-label'] === label));
  const buttonTexts = (row) => treeNodes(row).filter((node) => node.type === 'button').map(textOf);
  const noThrow = (fn) => { try { fn(); return true; } catch { return false; } };
  // 选项按**文档顺序**取（treeNodes 是栈式遍历，顺序是反的；这里要钉的是候选跟目录同序）。
  const inOrder = (root) => {
    const out = [];
    const visit = (node) => {
      if (Array.isArray(node)) { node.forEach(visit); return; }
      if (!node || typeof node !== 'object') return;
      out.push(node);
      if (Array.isArray(node.children)) node.children.forEach(visit);
    };
    visit(root);
    return out;
  };
  // 候选行按**文档顺序**取（treeNodes 是栈式遍历，顺序是反的；这里要钉的是候选跟目录同序）。
  const menuRows = (menu) => inOrder(menu).filter((node) => node.type === 'button'
    && node.props.className === 'we-avatar-model__option');
  const menuValues = (menu) => menuRows(menu).map((node) => node.props.value);
  const keyList = (root) => rowsOf(root).map((node) => node.props.key).join(' | ');
  const avatarStyles = readFileSync(join(ROOT, 'src', 'styles', 'ext.js'), 'utf8');
  const sideData = { user: { id: 'user', label: 'U', hint: 'u' }, ai: { id: 'ai', label: 'A', hint: 'a' } };
  const sideButtonTexts = (side) => treeNodes(sandbox.avatarSideRow(sideData[side], selection,
    { onPick() {}, onClear() {} })).filter((node) => node.type === 'button').map(textOf);
  selection.avatarBusy = 'user';
  const busyUserSide = sideButtonTexts('user');
  const idleAiSide = sideButtonTexts('ai');
  check('⑧ 全局头像导入时只有对应一侧显示「导入中…」，另一侧不被文案误导',
    busyUserSide.includes('导入中…') && !idleAiSide.includes('导入中…') && idleAiSide.includes('替换图片…'),
    busyUserSide.join('|') + ' / ' + idleAiSide.join('|'));
  selection.avatarBusy = modelA;
  check('⑧ 模型头像导入在途时，两侧全局头像只禁用、不改叫「导入中…」',
    !sideButtonTexts('user').includes('导入中…') && !sideButtonTexts('ai').includes('导入中…'));
  selection.avatarBusy = '';
  let rows = rowsOf(renderModels());
  const initialModels = renderModels();
  const rowA = rows.find((node) => node.props.key === 'avatar-model-' + modelA);
  check('⑧ 默认只列当前模型：目录里其余模型不自动出现，当前行带专属图与恢复按钮',
    rows.length === 1 && Boolean(rowA)
    && treeNodes(rowA).some((node) => node.type === 'img'
      && node.props.src === '/wallpaper-engine/avatar-model/model-custom.png')
    && buttonTexts(rowA).includes('替换图片…') && buttonTexts(rowA).includes('恢复跟随全局')
    && textOf(rowA).includes('已设置专属头像'),
    keyList(initialModels));
  const initialAdd = menuOf(initialModels, '添加模型');
  const initialSummary = initialAdd && treeNodes(initialAdd).find((node) => node.type === 'summary');
  check('⑧ 加号是自绘 <details> 菜单：触发钮挂面板按钮那一枚，候选只给目录里还没出现的模型，候选行是纯按钮（没有单选圆点），这一节不再有原生 select',
    Boolean(initialAdd) && initialAdd.props.className === 'we-picker__folder-menu we-avatar-model__menu'
    && Boolean(initialSummary) && initialSummary.props.className === 'we-picker__btn we-picker__folder-btn'
    && textOf(initialSummary).includes('+ 添加模型…') && textOf(initialSummary).includes('▾')
    && inOrder(initialAdd).some((node) => node.type === 'div' && node.props.className === 'we-picker__folder-list')
    && menuValues(initialAdd).join('|') === [modelB, modelC].join('|')
    && treeNodes(initialModels).every((node) => node.type !== 'select' && node.type !== 'input'),
    initialAdd ? menuValues(initialAdd).join(' | ') : '没有加号');
  check('⑧ 搜索框、计数与自滚动容器全部移除（渲染树与样式表里都不再有）',
    treeNodes(initialModels).every((node) => node.type !== 'input')
    && !textOf(initialModels).includes('显示')
    && !treeNodes(initialModels).some((node) => /we-avatar-model__(search|count|toolbar)/
      .test(String(node.props.className || '')))
    && !/we-avatar-model__(search|count|toolbar)/.test(avatarStyles));

  // 加号添加 → 新行还没有头像：回落全局预览，带「导入图片…」与「移除」。
  sandbox.onAvatarModelAdd(modelB);
  rows = rowsOf(renderModels());
  const rowB = rows.find((node) => node.props.key === 'avatar-model-' + modelB);
  check('⑧ 添加后出现新行：未导入时回落全局预览，带「导入图片…」与「移除」',
    selection.avatarModelAdded.join('|') === modelB
    && rows.length === 2 && Boolean(rowB)
    && treeNodes(rowB).some((node) => node.type === 'img' && node.props.src.includes('/avatar/ai?v=ai-global.png'))
    && buttonTexts(rowB).includes('导入图片…') && buttonTexts(rowB).includes('移除')
    && !buttonTexts(rowB).includes('恢复跟随全局')
    && textOf(rowB).includes('跟随全局助手头像'),
    keyList(renderModels()));
  check('⑧ 同名模型的提供商在可见文案中可区分',
    Boolean(rowA) && Boolean(rowB) && textOf(rowA).includes('openrouter') && textOf(rowB).includes('other'),
    textOf(rowA) + ' | ' + textOf(rowB));
  const addedMenu = menuOf(renderModels(), '添加模型');
  check('⑧ 已添加的模型不再出现在加号候选里',
    Boolean(addedMenu) && menuValues(addedMenu).join('|') === modelC,
    addedMenu ? menuValues(addedMenu).join(' | ') : '没有加号');
  sandbox.onAvatarModelAdd(modelA); sandbox.onAvatarModelAdd('no-slash');
  check('⑧ 负对照：已在列表里的模型与非法键都不会多出一行',
    rowsOf(renderModels()).length === 2 && !selection.avatarModelAdded.includes('no-slash'),
    keyList(renderModels()));

  // 导入成功后这一行变成专属头像：不再显示「移除」，可恢复全局，也可被别的模型复用。
  selection.avatarModelImages[modelB] = 'model-b.png';
  rows = rowsOf(renderModels());
  const rowBSet = rows.find((node) => node.props.key === 'avatar-model-' + modelB);
  const reuseInA = menuOf(rows.find((node) => node.props.key === 'avatar-model-' + modelA), '复用已配置头像');
  check('⑧ 导入后该行变为专属头像：不再显示「移除」，可恢复全局，也可被别的模型复用',
    rows.length === 2 && Boolean(rowBSet)
    && treeNodes(rowBSet).some((node) => node.type === 'img'
      && node.props.src === '/wallpaper-engine/avatar-model/model-b.png')
    && buttonTexts(rowBSet).includes('替换图片…') && buttonTexts(rowBSet).includes('恢复跟随全局')
    && !buttonTexts(rowBSet).includes('移除')
    && Boolean(reuseInA) && reuseInA.props.className === 'we-picker__folder-menu we-avatar-model__menu'
    && menuValues(reuseInA).join('|') === 'model-b.png',
    keyList(renderModels()));
  // 触发钮的配色必须跟本节其它按钮走：摘要同时挂 we-picker__btn，面板按钮的描边 / 底色 / 墨色
  // 由它继承；只挂「文件夹」那一档时用的是弹层行的不透明底，在玻璃面板上是一块黑，与整体割裂。
  const reuseSummary = reuseInA && treeNodes(reuseInA).find((node) => node.type === 'summary');
  check('⑧ 两个触发钮与本节其它按钮同款配色：摘要同时挂 we-picker__btn（不再用弹层行的不透明底）',
    Boolean(initialSummary) && initialSummary.props.className === 'we-picker__btn we-picker__folder-btn'
    && Boolean(reuseSummary) && reuseSummary.props.className === 'we-picker__btn we-picker__folder-btn');
  // 候选框的底色同样跟面板走：弹层行的不透明底换成面板那一族最不透明的一档，并补一道描边；
  // 候选行是纯按钮（重置了按钮默认的边框与底色）。
  const styleRules = stripComments(avatarStyles);
  const listRule = /\.we-avatar-model__menu\s*>\s*\.we-picker__folder-list\s*\{([^}]*)\}/.exec(styleRules);
  const optionRule = /\.we-avatar-model__option\s*\{([^}]*)\}/.exec(styleRules);
  check('⑧ 候选框的底色跟面板走（面板同族最不透明的一档 + 一道描边），候选行是纯按钮（重置了按钮默认边框与底色）',
    Boolean(listRule) && /background-color:\s*var\(--we-pmx-surface-3\b/.test(listRule[1])
    && /color:\s*var\(--we-pmx-ink\b/.test(listRule[1])
    && /border:\s*1px solid var\(--we-pmx-border\b/.test(listRule[1])
    && Boolean(optionRule) && /border:\s*0/.test(optionRule[1]) && /background:\s*transparent/.test(optionRule[1]),
    listRule ? listRule[1].replace(/\s+/g, ' ').trim() : '没有候选框那条规则');

  // 恢复跟随全局：不是当前模型的那一行直接消失（本次添加记录也一并清掉）。
  sandbox.onAvatarModelClear(modelB);
  rows = rowsOf(renderModels());
  check('⑧ 恢复跟随后那一行直接消失（当前模型除外）',
    !(modelB in selection.avatarModelImages) && !selection.avatarModelAdded.includes(modelB)
    && rows.length === 1 && rows[0].props.key === 'avatar-model-' + modelA,
    keyList(renderModels()));
  sandbox.onAvatarModelAdd(modelB); sandbox.onAvatarModelRemove(modelB);
  check('⑧ 移除只把未导入的行拿掉，不碰任何设置',
    rowsOf(renderModels()).length === 1 && !selection.avatarModelAdded.includes(modelB)
    && !(modelB in selection.avatarModelImages) && selection.avatarModelImages[modelA] === 'model-custom.png',
    keyList(renderModels()));

  // 目录里的模型都已列出 ⇒ 不画空下拉，只留一枚禁用按钮；目录不可用 ⇒ 什么都不画，已配置的行照常列出。
  const allListed = sandbox.avatarModelSection(selection,
    { ...acts, modelOptions: [{ key: modelA, label: '同名模型' }] });
  const allListedBtn = treeNodes(allListed)
    .find((node) => node.type === 'button' && textOf(node) === '没有可添加的模型');
  check('⑧ 目录里的模型都已列出时不画空下拉，只留一枚禁用的「没有可添加的模型」',
    !menuOf(allListed, '添加模型') && Boolean(allListedBtn) && allListedBtn.props.disabled === true,
    allListedBtn ? textOf(allListedBtn) : '没有那枚按钮');
  const noCatalog = sandbox.avatarModelSection(selection, { ...acts, modelOptions: [] });
  check('⑧ 目录不可用时不画加号，已配置的行照常列出',
    !menuOf(noCatalog, '添加模型') && rowsOf(noCatalog).length === 1
    && textOf(noCatalog).includes('暂时读不到模型列表'),
    keyList(noCatalog));
  const beforeCapImages = selection.avatarModelImages;
  selection.avatarModelImages = fullMap;
  selection.avatarModelAdded = [];
  const cappedView = renderModels();
  const capBtn = treeNodes(cappedView).find((node) => node.type === 'button'
    && textOf(node).includes('已达到模型头像上限（'));
  check('⑧ 第 50 个模型后加号变为禁用的上限提示，不再画出可点击的候选菜单',
    !menuOf(cappedView, '添加模型') && Boolean(capBtn) && capBtn.props.disabled === true
    && textOf(capBtn).includes(String(AVATAR_MODEL_MAX)),
    capBtn ? textOf(capBtn) : '没有上限提示');
  selection.avatarModelImages = beforeCapImages;

  sandbox.onAvatarModelAdd(modelB);
  selection.avatarAiImage = 'ai-changed.png';
  rows = rowsOf(renderModels());
  const rowBNow = rows.find((node) => node.props.key === 'avatar-model-' + modelB);
  const rowANow = rows.find((node) => node.props.key === 'avatar-model-' + modelA);
  check('⑧ 修改全局头像后，未配置模型联动，专属模型保持自己的图片',
    Boolean(rowBNow) && Boolean(rowANow)
    && treeNodes(rowBNow).some((node) => node.type === 'img' && node.props.src.includes('ai-changed.png'))
    && treeNodes(rowANow).some((node) => node.type === 'img' && node.props.src.includes('model-custom.png')),
    keyList(renderModels()));
  sandbox.onAvatarModelEnabled({ target: { checked: false } });
  let optionsRead = 0;
  sandbox.avatarModelSection(selection, { ...acts, get modelOptions() { optionsRead++; return []; } });
  check('⑧ 关闭按模型头像时不遍历候选目录', optionsRead === 0, '访问次数=' + optionsRead);
  check('⑧ 负对照：关闭按模型开关后列表收起、本次添加清空，组件不可用时整个子节隐藏',
    selection.avatarModelEnabled === false && selection.avatarModelAdded.length === 0
    && rowsOf(renderModels()).length === 0
    && sandbox.avatarModelSection(selection, { ...acts, componentVisible: false }) === null);
  selection.avatarModelEnabled = true;
  selection.avatarEnabled = false;
  check('⑧ 负对照：关闭头像总开关后不显示模型配置行',
    rowsOf(sandbox.renderAvatarIsland({ sel: selection, modelOptions })).length === 0);

  // 扩展岛把加号接到真实处理器：点候选行即加入本次列表并收起菜单（不经测试替身）。
  selection.avatarEnabled = true;
  selection.avatarModelAdded = [];
  const islandAdd = menuOf(sandbox.renderAvatarIsland({
    sel: selection, modelOptions,
    onAvatarModelAdd: sandbox.onAvatarModelAdd, onAvatarModelRemove: sandbox.onAvatarModelRemove,
  }), '添加模型');
  const islandDetails = { open: true };
  const islandRow = islandAdd && menuRows(islandAdd).find((node) => node.props.value === modelC);
  if (islandRow) islandRow.props.onClick({ currentTarget: { closest: () => islandDetails } });
  check('⑧ 扩展岛把加号接到真实处理器：点候选行即加入本次列表并收起菜单',
    Boolean(islandRow) && selection.avatarModelAdded.join('|') === modelC && islandDetails.open === false,
    islandAdd ? selection.avatarModelAdded.join(' | ') : '没有加号');
  // 负对照：事件里拿不到 details 祖先时照常执行、不抛（重复添加被处理器去重）。
  check('⑧ 负对照：没有 details 祖先的事件不抛，也不重复添加',
    Boolean(islandRow) && noThrow(() => islandRow.props.onClick({}))
    && selection.avatarModelAdded.join('|') === modelC);

  // 复用菜单：点一行即把那张图共享给当前模型并收起。
  // 文件名要过处理器的白名单（`model-<4~16 位戳>.<ext>`），所以这里用合法形状而不是上面的夹具名。
  selection.avatarModelImages[modelB] = 'model-b123.png';
  const reuseMenu = menuOf(rowsOf(renderModels()).find((node) => node.props.key === 'avatar-model-' + modelA),
    '复用已配置头像');
  const reuseDetails = { open: true };
  const reusePick = reuseMenu && menuRows(reuseMenu).find((node) => node.props.value === 'model-b123.png');
  if (reusePick) reusePick.props.onClick({ currentTarget: { closest: () => reuseDetails } });
  await new Promise((resolve) => { setTimeout(resolve, 0); });
  check('⑧ 复用菜单：点一行即共享那张图并收起菜单',
    Boolean(reusePick) && selection.avatarModelImages[modelA] === 'model-b123.png'
    && selection.avatarModelImages[modelB] === 'model-b123.png' && reuseDetails.open === false,
    reuseMenu ? menuValues(reuseMenu).join(' | ') : '没有复用菜单');
}

if (stats.failed) { console.log('\nAVATAR MODEL FAIL — ' + stats.failed + ' check(s) failed'); process.exit(1); }
console.log('\nALL AVATAR MODEL CHECKS PASSED (' + stats.passed + ')');
