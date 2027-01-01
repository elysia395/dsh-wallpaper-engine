/**
 * verify-glass-theme.mjs — 「玻璃 = 宿主 theme 服务里的独立主题 id」的状态机守卫。
 *
 * 为什么单独一条：这段逻辑只在**有 theme 服务**的宿主里生效，浏览器夹具里服务缺席 ⇒
 * 主线守卫只能覆盖"兜底"分支。这里用一个假服务（register / setTheme / getTheme / theme-change）
 * 把四条契约钉死：
 *   A. attach 时注册一次玻璃主题 id，且 token 覆盖里只有静态安全的 --dsw-alias-bg-base；
 *   B. 显式选玻璃 ⇒ setTheme('wallpaper-glass')；显式选浅/深 ⇒ setTheme('light'/'dark')；
 *   C. 外部（用户 / 别的插件）改了主题 ⇒ 回写 body 属性 + 通知 onExternal 追平，且**不反向写回**；
 *   D. dispose 注销主题 id 并解订阅（卸载后宿主回落持久化偏好）。
 *
 * 负对照：把 register 换成抛错实现，A 必须判红；不订阅 theme/change，C 必须判红。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../src/ui/glass-theme.js', import.meta.url), 'utf8');
const scenario = `
const attrs = Object.create(null);
const body = { setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; } };
const document = { body };
const calls = { register: [], setTheme: [], dispose: 0 };
let snapshot = { preference: 'light', active: { id: 'light', colorScheme: 'light' } };
let onTheme = null;
const theme = {
  register: (def) => { calls.register.push(def); return () => { calls.dispose++; }; },
  setTheme: (id) => {
    calls.setTheme.push(id);
    const scheme = id === 'dark' || id === 'wallpaper-glass' ? 'dark' : 'light';
    snapshot = { preference: id, active: { id, colorScheme: scheme } };
    if (onTheme) onTheme(snapshot);
  },
  getTheme: () => snapshot,
};
const ctx = { on: (name, cb) => { if (name === 'theme/change') onTheme = cb; return () => { onTheme = null; }; } };
const external = [];
const attached = glassThemeAttach(theme, ctx, { onExternal: (m) => external.push(m) });

// A：一次注册深/浅两个 id，token 都只有一条静态安全项
assert.equal(attached, true, 'attach 必须成功');
assert.equal(calls.register.length, 2, '深/浅两档各注册一次（同 id 二次注册会抛）');
assert.equal(calls.register[0].id, 'wallpaper-glass');
assert.equal(calls.register[0].colorScheme, 'dark', '深色档必须显式声明 dark：缺 colorScheme 时宿主按未定义处理 ⇒ 深色令牌与 dark 属性全丢（整片面板不透明浅底）');
assert.equal(calls.register[1].id, 'wallpaper-glass-light');
assert.equal(calls.register[1].colorScheme, 'light', '浅色档必须声明 light：宿主按它摘掉 data-ds-dark-theme 并改用浅色令牌');
for (const reg of calls.register) {
  assert.deepEqual(Object.keys(reg.tokens), ['--dsw-alias-bg-base']);
  assert.equal(reg.tokens['--dsw-alias-bg-base'], 'transparent', 'token 必须是扁平字符串（嵌套 {light,dark} 会被写成 [object Object]）');
}

// B：显式选择（默认档 = dark，老配置零迁移）
assert.equal(glassThemeApply('glass', { explicit: true }), true);
assert.deepEqual(calls.setTheme, ['wallpaper-glass']);
assert.equal(attrs['data-we-theme-mode'], 'glass', '属性按快照回写');

// C：外部改主题 ⇒ 追平 + 回写，且不再写回宿主（此段尚无 selection ⇒ 自愈不启动，模拟让位）
external.length = 0;
snapshot = { active: { id: 'dark', colorScheme: 'dark' } };
onTheme(snapshot);
assert.deepEqual(external, ['dark'], '外部接管必须通知');
assert.equal(attrs['data-we-theme-mode'], 'dark', '属性跟随快照');
assert.deepEqual(calls.setTheme, ['wallpaper-glass'], '外部变化不得反向写回');

// B2：设置切到浅色档 ⇒ 同一次 apply 换到第二个 id
selection = { glassScheme: 'light', themeMode: 'glass', hostLoaded: true, textShadow: false };
assert.equal(glassThemeApply('glass', { explicit: true }), true);
assert.deepEqual(calls.setTheme, ['wallpaper-glass', 'wallpaper-glass-light'], '浅色档必须 setTheme 到第二个 id');
assert.equal(attrs['data-we-theme-mode'], 'glass', '浅色玻璃仍是 glass 模式（三态不为它加第四态）');

// B3（#665 / #672）：玻璃明暗的 'auto'（「跟随外观」）与普通模式「跟随系统深浅」同效果：
// 直接按系统 prefers-color-scheme 选玻璃档，不受宿主 preference（固定浅/深或玻璃自定义 id）影响。
selection = { glassScheme: 'auto', themeMode: 'glass', hostLoaded: true, textShadow: false };
mq.matches = true; // 系统深色
snapshot = { preference: 'light', active: { id: 'light', colorScheme: 'light' } }; // 宿主固定浅色不应干扰
assert.equal(glassThemeApply('glass', { explicit: true }), true);
assert.equal(calls.setTheme[calls.setTheme.length - 1], 'wallpaper-glass',
  'auto 跟随系统深色 ⇒ 深色玻璃（不读宿主固定偏好）');
assert.equal(glassThemeApply('glass', { explicit: true }), true);
assert.equal(calls.setTheme.length, 3, '系统未变时，仅宿主偏好变化不得重切玻璃档');
mq.matches = false; // 系统浅色
assert.equal(glassThemeApply('glass', { explicit: true }), true);
assert.equal(calls.setTheme[calls.setTheme.length - 1], 'wallpaper-glass-light',
  'auto 跟随系统浅色 ⇒ 浅色玻璃');
assert.equal(attrs['data-we-theme-mode'], 'glass', 'auto 仍是 glass 模式（不为它加第四态）');

// 非显式调用只回显，不写宿主
assert.equal(glassThemeApply('light', { explicit: false }), true);
assert.deepEqual(calls.setTheme, ['wallpaper-glass', 'wallpaper-glass-light', 'wallpaper-glass', 'wallpaper-glass-light']);

// D：卸载（两个 id 各注销一次）
glassThemeDispose();
assert.equal(calls.dispose, 2, 'dispose 必须注销两个玻璃主题');
assert.equal(onTheme, null, 'dispose 必须解订阅');
`;

const mq = { matches: true };
const ctx = vm.createContext({ console, assert, mq, window: { matchMedia: () => mq } });
vm.runInContext(src, ctx, { filename: 'glass-theme.js' });
try {
  vm.runInContext(scenario, ctx, { filename: 'glass-theme.scenario.js' });
  console.log('PASS | 玻璃主题状态机：注册 / 显式选择 / 外部追平 / 卸载');
} catch (error) {
  console.error('FAIL | 玻璃主题状态机：' + (error && error.message ? error.message : error));
  process.exit(1);
}

// #562：外部主题插件也有自己的“恢复我的主题”逻辑。壁纸原先在每次 theme/change 后都抢回
// wallpaper-glass，遇到同样自愈的第三方主题会互相 setTheme 形成微任务风暴。用假主题服务把
// “外部接管”和“外部又抢回内建深色”两种形态做成可重复的回归，不能等冻结了才发现。
async function runThemeConflict(competitor) {
  const conflictCtx = vm.createContext({ console, setTimeout, clearTimeout });
  vm.runInContext(src, conflictCtx, { filename: 'glass-theme.conflict.js' });
  return vm.runInContext(`
    (async () => {
      const LIMIT = 24;
      let snapshot = { preference: 'light', active: { id: 'light', colorScheme: 'light' } };
      const listeners = [];
      const calls = [];
      const external = [];
      let scheduled = false;
      let stopped = false;
      let takes = 0;
      const schemeOf = (id) => id === 'light' || id === 'wallpaper-glass-light' ? 'light' : 'dark';
      const theme = {
        register: () => () => {},
        setTheme: (id) => {
          calls.push(id);
          snapshot = { preference: id, active: { id, colorScheme: schemeOf(id) } };
          if (calls.length >= LIMIT) { stopped = true; return; }
          for (const cb of [...listeners]) cb(snapshot);
        },
        getTheme: () => snapshot,
      };
      selection = { themeMode: 'glass', glassScheme: 'dark', hostLoaded: true, textShadow: false };
      const ctx = {
        on: (name, cb) => {
          listeners.push(cb);
          return () => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); };
        },
      };
      const externalCb = (mode) => {
        external.push(mode);
        if (selection.themeMode !== mode) selection.themeMode = mode;
      };
      glassThemeAttach(theme, ctx, { onExternal: externalCb });
      // 模拟 dsh-catppuccin 0.7.6：看到壁纸主题就把自己的 flavor 在微任务里切回来。
      listeners.push((snap) => {
        if (!snap.active.id.startsWith('wallpaper-glass') || scheduled) return;
        scheduled = true;
        Promise.resolve().then(() => {
          scheduled = false;
          if (stopped) return;
          takes++;
          theme.setTheme(COMPETITOR);
        });
      });
      glassThemeApply('glass', { explicit: true });
      await new Promise((resolve) => setTimeout(resolve, 0));
      const first = { calls: [...calls], external: [...external], mode: selection.themeMode, takes, stopped };
      // 外部主题已经稳定接管时，用户再点壁纸玻璃也不应立刻开启下一轮互切。
      calls.length = 0;
      external.length = 0;
      selection.themeMode = 'glass';
      glassThemeApply('glass', { explicit: true });
      await new Promise((resolve) => setTimeout(resolve, 0));
      return { first, second: { calls: [...calls], external: [...external], mode: selection.themeMode, stopped } };
    })()
  `.replace('COMPETITOR', JSON.stringify(competitor)), conflictCtx, { filename: 'glass-theme.conflict.scenario.js' });
}

{
  const cat = await runThemeConflict('catppuccin-mocha');
  assert.equal(cat.first.stopped, false, '遇到同样自愈的 Catppuccin 主题时不得进入 setTheme 风暴');
  assert.deepEqual([...cat.first.calls], ['wallpaper-glass', 'catppuccin-mocha'],
    '壁纸让路后由 Catppuccin 保持自己的主题，不再把 glass 抢回来');
  assert.deepEqual([...cat.first.external], ['dark'], '外部主题接管必须通知设置层追平为宿主深浅模式');
  assert.equal(cat.first.mode, 'dark', '外部主题接管后不能继续按 glass 给 UI 上色');
  assert.equal(cat.first.takes, 1, '外部主题只应接管一次，不应被反复挑回来');
  assert.deepEqual([...cat.second.calls], [], '外部主题接管期间，显式点壁纸玻璃不应重新写宿主主题');
  assert.equal(cat.second.mode, 'dark', '无法取得主题所有权时仍追平到外部的深/浅模式');
  console.log('PASS | 外部自定义主题接管：壁纸让路，Catppuccin 形态不再来回切主题');

  const builtin = await runThemeConflict('dark');
  assert.equal(builtin.first.stopped, false, '外部反复抢回内建深色时必须有限次自愈后熔断');
  assert.equal(builtin.first.calls.filter((id) => id === 'wallpaper-glass').length, 4,
    '启动/adopt 的自愈额度 = 首次显式选择 1 次 + 窗口内最多 3 次重试');
  assert.equal(builtin.first.mode, 'dark', '自愈额度耗尽后必须让路并把主题模式追平为 dark');
  assert.deepEqual([...builtin.first.external], ['dark'], '额度耗尽时只需通知一次追平');
  console.log('PASS | 自愈有界：反复抢回内建主题的第三方最多被重试 3 次，随后让路');
}

// #665：玻璃明暗 auto（跟随外观）下，宿主 native light/dark 快照（启动 adopt / 回拉偏好）不是外部
// 接管，不得把 themeMode=glass 永久改成 light/dark；用户主动点 DSH 原生外观时仍应让路。
{
  const g = vm.createContext({ console, assert });
  vm.runInContext(src, g, { filename: 'glass-theme.665-guard.js' });
  const out = vm.runInContext(`
    let snapshot = { preference: 'dark', active: { id: 'dark', colorScheme: 'dark' } };
    const theme = {
      register: () => () => {},
      setTheme: (id) => { snapshot = { preference: id, active: { id, colorScheme: id === 'light' || id === 'wallpaper-glass-light' ? 'light' : 'dark' } }; },
      getTheme: () => snapshot,
    };
    selection = { themeMode: 'glass', glassScheme: 'auto', themeFollowSystem: false, hostLoaded: true, textShadow: false };
    const external = [];
    glassThemeAttach(theme, { on: () => () => {} }, { onExternal: (mode) => { external.push(mode); selection.themeMode = mode; } });
    const yielded = glassThemeYieldExternal(snapshot);
    const beforeNativeClick = { yielded, mode: selection.themeMode, external: [...external] };
    const clicked = glassThemeYieldExternal(snapshot, { allowNative: true });
    const afterNativeClick = { clicked, mode: selection.themeMode, external: [...external] };
    ({ beforeNativeClick, afterNativeClick });
  `, g, { filename: 'glass-theme.665-guard.scenario.js' });
  assert.equal(out.beforeNativeClick.yielded, false, '#665：auto 玻璃下内建 native 快照不得当外部接管让路');
  assert.deepEqual([...out.beforeNativeClick.external], [], '#665：不得通知 onExternal 改写 themeMode');
  assert.equal(out.beforeNativeClick.mode, 'glass', '#665：themeMode 必须保持 glass');
  assert.equal(out.afterNativeClick.clicked, true, '用户主动点原生外观仍应让路');
  assert.deepEqual([...out.afterNativeClick.external], ['dark'], '用户主动点原生外观时触发追平');
  assert.equal(out.afterNativeClick.mode, 'dark', '用户主动点原生外观后 themeMode 追平为所选档');
  console.log('PASS | #665：玻璃明暗 auto 忽略宿主 native 回退快照，不把 themeMode 误写成深色；用户主动点原生外观仍让位');
}

// #672：玻璃明暗 auto（跟随外观）在系统明暗媒体查询变化时自动切换浅/深玻璃档，themeMode 保持 glass。
{
  const g = vm.createContext({ console, assert });
  vm.runInContext(src, g, { filename: 'glass-theme.auto-mq.js' });
  const out = vm.runInContext(`
    let dark = true;
    const listeners = [];
    const mq = {
      get matches() { return dark; },
      addEventListener: (n, cb) => { if (n === 'change') listeners.push(cb); },
      removeEventListener: (n, cb) => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); },
    };
    const window = { matchMedia: () => mq };
    const attrs = Object.create(null);
    const document = { body: { setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k] ?? null } };
    let snapshot = { preference: 'light', active: { id: 'light', colorScheme: 'light' } };
    const calls = [];
    const theme = {
      register: () => () => {},
      setTheme: (id) => { calls.push(id); const scheme = id === 'light' || id === 'wallpaper-glass-light' ? 'light' : 'dark'; snapshot = { preference: id, active: { id, colorScheme: scheme } }; },
      getTheme: () => snapshot,
    };
    selection = { themeMode: 'glass', glassScheme: 'auto', themeFollowSystem: false, hostLoaded: true, textShadow: false };
    glassThemeAttach(theme, { on: () => () => {} }, { onExternal: () => {} });
    glassThemeApply('glass', { explicit: true });
    const first = { last: calls[calls.length - 1], listeners: listeners.length, mode: selection.themeMode };
    dark = false;
    for (const cb of [...listeners]) cb();
    const second = { last: calls[calls.length - 1], mode: selection.themeMode, attr: attrs['data-we-theme-mode'] };
    ({ first, second });
  `, g, { filename: 'glass-theme.auto-mq.scenario.js' });
  assert.equal(out.first.last, 'wallpaper-glass', 'auto + 系统深色初始应落深色玻璃');
  assert.equal(out.first.listeners, 1, 'auto 应绑定一条系统明暗媒体查询监听');
  assert.equal(out.first.mode, 'glass', 'auto 下 themeMode 保持 glass');
  assert.equal(out.second.last, 'wallpaper-glass-light', '系统由深转浅应自动切到浅色玻璃');
  assert.equal(out.second.mode, 'glass', '系统切换后 themeMode 仍为 glass');
  assert.equal(out.second.attr, 'glass', '回写 body 属性仍为 glass');
  console.log('PASS | 玻璃明暗 auto 跟随系统媒体查询切换浅/深玻璃档，themeMode 始终 glass');
}

// #672 桌面端：玻璃 auto 期间把宿主 html[data-ds-theme-source] 保持为 system，避免 ThemePresenter
// 把 Electron nativeTheme 钉成玻璃当前 colorScheme，导致系统切换不再改变 prefers-color-scheme。
{
  const g = vm.createContext({ console, assert });
  vm.runInContext(src, g, { filename: 'glass-theme.desktop-source.js' });
  const out = vm.runInContext(`
    const observers = [];
    class MutationObserver {
      constructor(cb) { this.cb = cb; this.active = true; observers.push(this); }
      observe() {}
      disconnect() { this.active = false; }
    }
    const attrs = Object.create(null);
    const documentElement = {
      getAttribute: (k) => attrs[k] ?? null,
      setAttribute: (k, v) => { attrs[k] = String(v); },
      hasAttribute: (k) => k in attrs,
    };
    const bodyAttrs = Object.create(null);
    const document = {
      documentElement,
      body: {
        setAttribute: (k, v) => { bodyAttrs[k] = String(v); },
        getAttribute: (k) => bodyAttrs[k] ?? null,
        removeAttribute: (k) => { delete bodyAttrs[k]; },
      },
    };
    const mq = { matches: true, addEventListener: () => {}, removeEventListener: () => {} };
    const window = { matchMedia: () => mq };
    attrs['data-platform'] = 'win32';
    attrs['data-ds-theme-source'] = 'system';
    let snapshot = { preference: 'light', active: { id: 'light', colorScheme: 'light' } };
    const theme = {
      register: () => () => {},
      setTheme: (id) => { snapshot = { preference: id, active: { id, colorScheme: id === 'light' || id === 'wallpaper-glass-light' ? 'light' : 'dark' } }; },
      getTheme: () => snapshot,
    };
    selection = { themeMode: 'glass', glassScheme: 'auto', themeFollowSystem: false, hostLoaded: true, textShadow: false };
    glassThemeAttach(theme, { on: () => () => {} }, { onExternal: () => {} });
    glassThemeApply('glass', { explicit: true });
    const afterAuto = attrs['data-ds-theme-source'];
    attrs['data-ds-theme-source'] = 'dark';
    for (const o of observers) if (o.active) o.cb();
    const afterPresenter = attrs['data-ds-theme-source'];
    selection.glassScheme = 'dark';
    glassThemeApply('glass', { explicit: true });
    const afterLeave = attrs['data-ds-theme-source'];
    attrs['data-ds-theme-source'] = 'light';
    delete attrs['data-platform'];
    selection.glassScheme = 'auto';
    glassThemeApply('glass', { explicit: true });
    const afterWeb = attrs['data-ds-theme-source'];
    ({ afterAuto, afterPresenter, afterLeave, afterWeb, activeScheme: snapshot.active.colorScheme });
  `, g, { filename: 'glass-theme.desktop-source.scenario.js' });
  assert.equal(out.afterAuto, 'system', '玻璃 auto + 桌面壳应把 data-ds-theme-source 保持 system');
  assert.equal(out.afterPresenter, 'system', '宿主 ThemePresenter 写回 colorScheme 后插件应重新压回 system');
  assert.equal(out.afterLeave, out.activeScheme, '离开 auto 后应恢复宿主等价的主题来源值');
  assert.equal(out.afterWeb, 'light', 'Web 端没有 data-platform 时不接管');
  console.log('PASS | 桌面端玻璃 auto 保持 nativeTheme=system，离开 auto/Web 端不接管');
}

// 负对照：register 抛错 ⇒ attach 后 glassThemeApply('glass') 必须拿不到成功
const negCtx = vm.createContext({ console });
vm.runInContext(src, negCtx, { filename: 'glass-theme.neg.js' });
const neg = vm.runInContext(`
  const calls = [];
  const theme = { register: () => { throw new Error('nope'); }, setTheme: (id) => calls.push(id), getTheme: () => ({ active: { id: 'light', colorScheme: 'light' } }) };
  glassThemeAttach(theme, { on: () => () => {} }, {});
  const ok = glassThemeApply('glass', { explicit: true });
  ({ ok, calls });
`, negCtx, { filename: 'neg.js' });
assert.equal(neg.ok, false, '负对照：注册失败时不得假装成功');
assert.equal(neg.calls.length, 0, '负对照：注册失败时不得 setTheme');
console.log('PASS | 负对照：注册失败 ⇒ 不写宿主、不冒成功');

// 静态面：原生「外观」行的接管提示必须存在，且**只提示不强制**（无 setTheme / 无 pointer 拦截）
{
  const prismux = readFileSync(new URL('../src/styles/prismux.js', import.meta.url), 'utf8');
  const selector = 'div:is([data-slot="settings.general.item"] *):has(> div > button[aria-pressed])::after';
  assert.ok(prismux.includes(selector), '外观行注记的选择器必须按结构定位（slot outlet + 三个 aria-pressed 按钮）');
  assert.ok(prismux.includes('var(--we-theme-takeover-hint'), '注记文案必须走 CSS 变量（可随语言切换）');
  const afterStart = prismux.indexOf('button[aria-pressed])::after');
  const afterBlock = prismux.slice(afterStart, prismux.indexOf('}', prismux.indexOf('{', afterStart)));
  assert.ok(afterStart >= 0 && /pointer-events:\s*none/.test(afterBlock), '注记本身 pointer-events:none（点击照常落到原生按钮）');
  assert.ok(/white-space:\s*nowrap/.test(afterBlock) && /text-overflow:\s*ellipsis/.test(afterBlock),
    '外观行的接管注记必须单行（nowrap + 极端窄宽省略）：不得让末尾单字折到第二行压住下方分隔线');
  const glassSrc = readFileSync(new URL('../src/ui/glass-theme.js', import.meta.url), 'utf8');
  assert.ok(/function glassThemeSyncTakeoverHint\(\)/.test(glassSrc), '提示文案由 glass-theme 写入 CSS 变量');
  assert.ok(glassSrc.includes('weT("已被DSH Wallpaper Engine接管")'), '文案必须走 weT 词条（i18n 守卫对账）');
  assert.ok(!glassSrc.includes('请勿在此处修改'), '旧的长接管提示应已删除');
  // 玻璃态不再强制文字阴影：用户随时可以关；进入/离开各维护一次记忆
  const fontApply = readFileSync(new URL('../src/font/apply.js', import.meta.url), 'utf8');
  assert.ok(!fontApply.includes('glassActive'), '玻璃态不得再强制开启文字阴影（applyTextShadow 只看 #403 开关）');
  assert.ok(glassSrc.includes('function glassThemeEnterTextShadow(') && glassSrc.includes('function glassThemeLeaveTextShadow('), '进入/离开玻璃态必须各自维护文字阴影记忆');
  assert.ok(glassSrc.includes('glass-text-shadow-prev'), '离开玻璃态要恢复进入前的浅/深色值');
  // 重启/宿主 adopt 不得把玻璃打回浅色：要有幂等自愈，但外部自定义主题和持续抢回要能熔断
  assert.ok(glassSrc.includes('function glassThemeReassert('), '必须有幂等自愈：设置是 glass 时重新 setTheme');
  assert.ok(glassSrc.includes('glassThemeNativeClickAt') && glassSrc.includes('aria-pressed'), '只有原生「外观」行点击才让位（点击窗口检测）');
  assert.ok(glassSrc.includes('function glassThemeYieldExternal(') && glassSrc.includes('function glassThemeIsForeignId('),
    '必须能识别第三方自定义 theme id 并走统一的让路通知');
  assert.ok(glassSrc.includes('GLASS_THEME_RECOVERY_MAX_ATTEMPTS'), '自愈必须有尝试次数上限');
  const effectsSrc = readFileSync(new URL('../src/effects.js', import.meta.url), 'utf8');
  // 启动竞态：宿主设置合并前不得抢回玻璃（浅/深用户会闪一帧透明玻璃）
  const hostGates = (glassSrc.match(/hostLoaded !== true/g) || []).length;
  assert.ok(hostGates >= 2, '启动期必须有两道 hostLoaded 闸：reassert 与 theme/change 监听');
  assert.ok(effectsSrc.includes('selection.hostLoaded === true'), '未合并宿主设置时不得写 glass 属性');
  // 玻璃子包行停用 ⇒ 不得抢回玻璃主题（否则得到没有配方的透明底）
  const clientSrc = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8');
  assert.ok(clientSrc.includes('function glassComponentAvailable()'), '主包必须提供 glass 行可用性判据');
  assert.ok(glassSrc.includes('glassComponentAvailable'), 'apply / reassert 在玻璃行停用时必须让路');
  assert.ok(effectsSrc.includes('glassRowOff'), '属性兜底必须回落到宿主浅/深偏好');
  assert.ok(effectsSrc.includes('glassThemeReassert()'), 'applyEffects 每次跑都要顺带自愈一次');
  console.log('PASS | 原生「外观」行只加提示：结构选择器 + 变量文案，不拦截点击');
}

// #632：皮肤在台上且默认开「皮肤在台上时不接管主题」时，暂停宿主主题接管；关闭开关或皮肤离场恢复。
{
  const skinCtx = vm.createContext({ console, assert });
  vm.runInContext(src, skinCtx, { filename: 'glass-theme.skin-coexist.js' });
  const skinResult = vm.runInContext(`
      const attrs = Object.create(null);
      const rootStyle = { props: {}, setProperty(k, v) { this.props[k] = v; },
        removeProperty(k) { delete this.props[k]; } };
      const body = {
        setAttribute: (k, v) => { attrs[k] = v; },
        getAttribute: (k) => Object.hasOwn(attrs, k) ? attrs[k] : null,
        removeAttribute: (k) => { delete attrs[k]; },
      };
      const document = { body, documentElement: { style: rootStyle } };
      const weT = (s) => s;
      let skinOn = true;
      globalThis.skinThemeYieldActive = () => selection.skinThemeCoexist !== false && skinOn;
      let snapshot = { preference: 'dark', active: { id: 'dark', colorScheme: 'dark' } };
      let onTheme = null;
      const calls = { register: [], setTheme: [], dispose: 0 };
      const theme = {
        register: (def) => { calls.register.push(def); return () => { calls.dispose++; }; },
        setTheme: (id) => {
          calls.setTheme.push(id);
          const scheme = id === 'light' || id === 'wallpaper-glass-light' ? 'light' : 'dark';
          snapshot = { preference: id, active: { id, colorScheme: scheme } };
          if (onTheme) onTheme(snapshot);
        },
        getTheme: () => snapshot,
      };
      const external = [];
      const ctx = { on: (name, cb) => { if (name === 'theme/change') onTheme = cb; return () => { onTheme = null; }; } };
      selection = { skinThemeCoexist: true, themeMode: 'glass', glassScheme: 'dark', hostLoaded: true, textShadow: false };
      glassThemeAttach(theme, ctx, { onExternal: (m) => external.push(m) });

      // 无皮肤：开关默认开也与改动前一致，照常接管主题并写模式门 / 提示。
      skinOn = false;
      glassThemeApply('glass', { explicit: true });
      const baseline = { calls: [...calls.setTheme], attr: attrs['data-we-theme-mode'],
        hint: Boolean(rootStyle.props['--we-theme-takeover-hint']) };

      // 皮肤上台：非显式回显会先退回宿主原来的 dark，再摘主题门 / 提示。
      skinOn = true;
      glassThemeApply('glass');
      const paused = { calls: [...calls.setTheme], attr: attrs['data-we-theme-mode'],
        hint: Boolean(rootStyle.props['--we-theme-takeover-hint']), external: [...external] };
      // 暂停期间的显式切换也不得写宿主主题。
      glassThemeApply('light', { explicit: true });
      const blocked = { calls: [...calls.setTheme], attr: attrs['data-we-theme-mode'] };

      // 皮肤仍在台上，但关闭共存开关 ⇒ 立即恢复本插件所接管主题。
      selection.skinThemeCoexist = false;
      glassThemeApply(selection.themeMode);
      const resumedBySwitch = { calls: [...calls.setTheme], attr: attrs['data-we-theme-mode'],
        hint: Boolean(rootStyle.props['--we-theme-takeover-hint']) };
      // 打开共存再次暂停；皮肤离开后恢复。
      selection.skinThemeCoexist = true;
      glassThemeApply(selection.themeMode);
      const pausedAgain = { calls: [...calls.setTheme], attr: attrs['data-we-theme-mode'] };
      skinOn = false;
      glassThemeApply(selection.themeMode);
      const resumedBySkinLeave = { calls: [...calls.setTheme], attr: attrs['data-we-theme-mode'],
        hint: Boolean(rootStyle.props['--we-theme-takeover-hint']), external: [...external] };
      ({ baseline, paused, blocked, resumedBySwitch, pausedAgain, resumedBySkinLeave });
  `, skinCtx, { filename: 'glass-theme.skin-coexist.scenario.js' });

  assert.deepEqual([...skinResult.baseline.calls], ['wallpaper-glass'],
    '#632 无皮肤：默认开共存的玻璃主题仍照原逻辑 setTheme');
  assert.equal(skinResult.baseline.attr, 'glass', '#632 无皮肤：主题模式门照旧写入');
  assert.equal(skinResult.baseline.hint, true, '#632 无皮肤：接管提示照旧');
  assert.deepEqual([...skinResult.paused.calls], ['wallpaper-glass', 'dark'],
    '#632 皮肤在台上：暂停时退回本插件接管前的宿主偏好（dark）');
  assert.equal(skinResult.paused.attr, undefined, '#632 皮肤在台上：不留下 data-we-theme-mode');
  assert.equal(skinResult.paused.hint, false, '#632 皮肤在台上：不显示「已被接管」提示');
  assert.deepEqual([...skinResult.paused.external], [],
    '#632 暂停时的主动退回不得被当作外部接管去改写 themeMode 设置');
  assert.deepEqual([...skinResult.blocked.calls], ['wallpaper-glass', 'dark'],
    '#632 暂停期间显式切换主题也只读不写宿主');
  assert.deepEqual([...skinResult.resumedBySwitch.calls],
    ['wallpaper-glass', 'dark', 'wallpaper-glass'],
    '#632 皮肤在台上但关闭开关：重新接管用户选中的主题');
  assert.equal(skinResult.resumedBySwitch.attr, 'glass', '#632 关闭开关后主题模式门恢复');
  assert.equal(skinResult.resumedBySwitch.hint, true, '#632 关闭开关后接管提示恢复');
  assert.equal(skinResult.pausedAgain.attr, undefined, '#632 再次打开开关后主题模式门再次摘除');
  assert.deepEqual([...skinResult.resumedBySkinLeave.calls],
    ['wallpaper-glass', 'dark', 'wallpaper-glass', 'dark', 'wallpaper-glass'],
    '#632 皮肤离开：再次按用户选择接管主题');
  assert.equal(skinResult.resumedBySkinLeave.attr, 'glass', '#632 皮肤离开后主题模式门恢复');
  assert.equal(skinResult.resumedBySkinLeave.hint, true, '#632 皮肤离开后接管提示恢复');
  assert.deepEqual([...skinResult.resumedBySkinLeave.external], [],
    '#632 同一会话内暂停 / 恢复均由本插件控制，不应被误判为外部接管');
  console.log('PASS | #632 皮肤主题共存：默认无影响 / 暂停退回 / 显式阻止 / 开关与皮肤离场恢复');
}

// #632 审阅：暂停期间用户 / 皮肤中心把宿主主题切到 light/dark 时，恢复阶段不得按旧设置覆盖它。
{
  const externalCtx = vm.createContext({ console, assert });
  vm.runInContext(src, externalCtx, { filename: 'glass-theme.skin-external.js' });
  const externalResult = vm.runInContext(`
    const attrs = Object.create(null);
    const rootStyle = { props: {}, setProperty(k, v) { this.props[k] = v; },
      removeProperty(k) { delete this.props[k]; } };
    const body = {
      setAttribute: (k, v) => { attrs[k] = v; },
      getAttribute: (k) => Object.hasOwn(attrs, k) ? attrs[k] : null,
      removeAttribute: (k) => { delete attrs[k]; },
    };
    const document = { body, documentElement: { style: rootStyle } };
    const weT = (s) => s;
    let skinOn = false;
    globalThis.skinThemeYieldActive = () => selection.skinThemeCoexist !== false && skinOn;
    let snapshot = { preference: 'dark', active: { id: 'dark', colorScheme: 'dark' } };
    let onTheme = null;
    const calls = { register: [], setTheme: [], dispose: 0 };
    const theme = {
      register: (def) => { calls.register.push(def); return () => { calls.dispose++; }; },
      setTheme: (id) => {
        calls.setTheme.push(id);
        const scheme = id === 'light' || id === 'wallpaper-glass-light' ? 'light' : 'dark';
        snapshot = { preference: id, active: { id, colorScheme: scheme } };
        if (onTheme) onTheme(snapshot);
      },
      getTheme: () => snapshot,
    };
    const external = [];
    const ctx = { on: (name, cb) => { if (name === 'theme/change') onTheme = cb; return () => { onTheme = null; }; } };
    selection = { skinThemeCoexist: true, themeMode: 'glass', glassScheme: 'dark', hostLoaded: true, textShadow: false };
    glassThemeAttach(theme, ctx, { onExternal: (m) => { external.push(m); selection.themeMode = m; } });
    glassThemeApply('glass', { explicit: true });
    const baseline = { calls: [...calls.setTheme], mode: selection.themeMode };
    skinOn = true;
    glassThemeApply(selection.themeMode);
    const paused = { calls: [...calls.setTheme], attr: attrs['data-we-theme-mode'], mode: selection.themeMode };
    // 用户 / 皮肤中心在暂停期主动选浅色。
    theme.setTheme('light');
    const chosen = { calls: [...calls.setTheme], attr: attrs['data-we-theme-mode'], mode: selection.themeMode,
      external: [...external], hint: Boolean(rootStyle.props['--we-theme-takeover-hint']) };
    // 暂停期间的设置回显 / applyEffects 不能把“离场后强制恢复旧主题”的意图重新装上。
    glassThemeApply(selection.themeMode);
    const synced = { calls: [...calls.setTheme], mode: selection.themeMode, attr: attrs['data-we-theme-mode'] };
    skinOn = false;
    glassThemeApply(selection.themeMode);
    const resumed = { calls: [...calls.setTheme], mode: selection.themeMode, attr: attrs['data-we-theme-mode'] };
    ({ baseline, paused, chosen, synced, resumed });
  `, externalCtx, { filename: 'glass-theme.skin-external.scenario.js' });

  assert.deepEqual([...externalResult.baseline.calls], ['wallpaper-glass'],
    '#632 外部选择：无皮肤时先正常接管玻璃主题');
  assert.deepEqual([...externalResult.paused.calls], ['wallpaper-glass', 'dark'],
    '#632 外部选择：进入暂停时退回宿主原主题');
  assert.equal(externalResult.chosen.mode, 'light',
    '#632 外部选择：暂停期间宿主主题改为 light 后必须追平 themeMode');
  assert.deepEqual([...externalResult.chosen.external], ['light'],
    '#632 外部选择：暂停期间的真正外部 setTheme 要通知设置层追平');
  assert.equal(externalResult.chosen.attr, undefined,
    '#632 外部选择：暂停期间仍不留下 data-we-theme-mode');
  assert.equal(externalResult.chosen.hint, false,
    '#632 外部选择：暂停期间不留下“已被本插件接管”的提示');
  assert.deepEqual([...externalResult.chosen.calls], ['wallpaper-glass', 'dark', 'light'],
    '#632 外部选择：宿主最终停在用户选择的 light');
  assert.deepEqual([...externalResult.synced.calls], ['wallpaper-glass', 'dark', 'light'],
    '#632 外部选择：暂停期的设置回显不会重新写宿主主题');
  assert.equal(externalResult.synced.mode, 'light',
    '#632 外部选择：暂停期 applyEffects 后仍保持用户的 light 选择');
  assert.deepEqual([...externalResult.resumed.calls], ['wallpaper-glass', 'dark', 'light'],
    '#632 外部选择：皮肤离场后不得再 setTheme 抢回暂停前的 glass 设置');
  assert.equal(externalResult.resumed.mode, 'light',
    '#632 外部选择：恢复后 themeMode 仍是用户暂停期间选的 light');
  assert.equal(externalResult.resumed.attr, 'light',
    '#632 外部选择：恢复后主题模式门回显为用户选择的 light');
  console.log('PASS | #632 暂停期外部主题选择：追平 themeMode / 设置回显不重置 / 离场不覆盖');
}

// DSH 的 system 偏好会解析为内建 light / dark，且 setTheme 同步触发 theme/change。
for (const scheme of ['light', 'dark']) {
  for (const scenario of ['leave', 'disable', 'choose', 'late-service']) {
    const selection = { skinThemeCoexist: true, themeMode: 'glass', glassScheme: 'dark', hostLoaded: true };
    let skin = scenario === 'late-service';
    const ctx = vm.createContext({ console, selection, weT: (s) => s,
      skinThemeYieldActive: () => skin && selection.skinThemeCoexist });
    vm.runInContext(src, ctx, { filename: 'glass-theme.skin-system.js' });
    let onTheme;
    const calls = [], external = [];
    const system = (id) => ({ preference: 'system', active: { id, colorScheme: id } });
    let snapshot = system(scheme);
    const theme = {
      getTheme: () => snapshot,
      register: () => () => {},
      setTheme(id) {
        calls.push(id);
        snapshot = id === 'system' ? system(scheme)
          : { preference: id, active: { id, colorScheme: id === 'light' ? 'light' : 'dark' } };
        onTheme(snapshot);
      },
    };
    if (skin) ctx.glassThemeApply('glass');
    ctx.glassThemeAttach(theme, { on: (name, cb) => { onTheme = cb; return () => {}; } },
      { onExternal: (mode) => { external.push(mode); selection.themeMode = mode; } });
    if (!skin) ctx.glassThemeApply('glass', { explicit: true });
    skin = true;
    ctx.glassThemeApply(selection.themeMode);
    const before = scenario === 'late-service' ? [] : ['wallpaper-glass', 'system'];
    assert.deepEqual(calls, before, '#632 暂停后应恢复宿主 system 偏好');
    assert.deepEqual(external, [], '#632 退回 system 不能改写用户保存的玻璃主题');
    if (scenario === 'choose') {
      theme.setTheme(scheme);
      assert.deepEqual(external, [scheme], '#632 相同明暗下从跟随系统切到固定模式也属于外部选择');
    } else {
      snapshot = system(scheme === 'light' ? 'dark' : 'light');
      onTheme(snapshot);
      assert.deepEqual(external, [], '#632 跟随系统翻转明暗不应视为用户改了主题偏好');
    }
    ctx.glassThemeApply(selection.themeMode);
    if (scenario === 'disable') selection.skinThemeCoexist = false;
    else skin = false;
    ctx.glassThemeApply(selection.themeMode);
    assert.equal(selection.themeMode, scenario === 'choose' ? scheme : 'glass');
    assert.deepEqual(calls, [...before, scenario === 'choose' ? scheme : 'wallpaper-glass'],
      '#632 恢复时只重接管仍归插件的主题');
  }
}
console.log('PASS | #632 跟随系统时区分明暗变化与真实改选，覆盖服务迟到和关闭共存');

// 回归：从浅色切回外圆/内圆玻璃（含旧迁移 glassScheme='auto'）不得落回浅色白底 wallpaper-glass-light
{
  const handlersSrc = readFileSync(new URL('../src/client/handlers/settings-toggle-handlers.js', import.meta.url), 'utf8');
  const handlerCtx = vm.createContext({
    console,
    assert,
    selection: null,
    setSetting: (k, v) => { handlerCtx.selection[k] = v; },
    applyEffects: () => {},
    emit: () => {},
    glassComponentAvailable: () => true,
  });
  vm.runInContext(src + '\n' + handlersSrc, handlerCtx, { filename: 'glass-theme.onThemeMode.js' });
  const res = vm.runInContext(`
    const attrs = Object.create(null);
    const document = { body: { setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k] ?? null } };
    let snapshot = { preference: 'dark', active: { id: 'wallpaper-glass', colorScheme: 'dark' } };
    const setThemeCalls = [];
    const theme = {
      register: () => () => {},
      setTheme: (id) => {
        setThemeCalls.push(id);
        const scheme = id === 'dark' || id === 'wallpaper-glass' ? 'dark' : 'light';
        snapshot = { preference: id, active: { id, colorScheme: scheme } };
      },
      getTheme: () => snapshot,
    };
    selection = { themeMode: 'glass', glassScheme: 'auto', glassInnerCornersBeta: false, hostLoaded: true, textShadow: false };
    glassThemeAttach(theme, { on: () => () => {} }, {});
    // 1) 从外圆切到浅色，再切回外圆、内圆：不得落入 wallpaper-glass-light
    onThemeMode('light');
    onThemeMode('outer');
    const afterOuter = { activeId: snapshot.active.id, glassScheme: selection.glassScheme, inner: selection.glassInnerCornersBeta, attr: attrs['data-we-theme-mode'] };
    onThemeMode('light');
    onThemeMode('inner');
    const afterInner = { activeId: snapshot.active.id, glassScheme: selection.glassScheme, inner: selection.glassInnerCornersBeta, attr: attrs['data-we-theme-mode'] };
    // 2) 显式选择浅色玻璃（glassScheme='light'）仍按用户显式档位保留
    selection.glassScheme = 'light';
    onThemeMode('light');
    onThemeMode('outer');
    const explicitLight = { activeId: snapshot.active.id, glassScheme: selection.glassScheme };
    ({ setThemeCalls, afterOuter, afterInner, explicitLight });
  `, handlerCtx, { filename: 'glass-theme.onThemeMode.scenario.js' });
  assert.deepEqual({ ...res.afterOuter }, { activeId: 'wallpaper-glass', glassScheme: 'dark', inner: false, attr: 'glass' },
    'auto 迁移用户从浅色切回外圆必须落到深色玻璃 wallpaper-glass（不得变白）');
  assert.deepEqual({ ...res.afterInner }, { activeId: 'wallpaper-glass', glassScheme: 'dark', inner: true, attr: 'glass' },
    'auto 迁移用户从浅色切回内圆必须落到深色玻璃 wallpaper-glass（不得变白）');
  assert.ok(!res.setThemeCalls.slice(0, 4).includes('wallpaper-glass-light'),
    'auto 迁移用户在浅色 ↔ 外圆/内圆切换全程不得触发 wallpaper-glass-light');
  assert.deepEqual({ ...res.explicitLight }, { activeId: 'wallpaper-glass-light', glassScheme: 'light' },
    '显式选择浅色玻璃（glassScheme=light）从浅色切回外圆时仍尊重其显式设置');
  console.log('PASS | 从浅色切换外圆/内圆：恢复用户玻璃设置，不再落入浅色白底');
}

// 回归：「跟随系统深浅」—— 写宿主偏好 system，由宿主 ThemeRuntime 按 OS 解析并发布；
// 手动选择 / 关闭跟随固定宿主偏好；玻璃态不参与；启动自愈把固定档写回 system。
{
  const handlersSrc = readFileSync(new URL('../src/client/handlers/settings-toggle-handlers.js', import.meta.url), 'utf8');
  const pluginApplySrc = readFileSync(new URL('../src/client/plugin-apply.js', import.meta.url), 'utf8');
  const counts = { apply: 0, emit: 0 };
  const followStorage = Object.create(null);
  const followCtx = vm.createContext({
    console,
    assert,
    setTimeout,
    clearTimeout,
    selection: null,
    setSetting: (k, v) => { followCtx.selection[k] = v; },
    applyEffects: () => { counts.apply++; },
    emit: () => { counts.emit++; },
    flushPersist: () => {},
    glassComponentAvailable: () => true,
    localStorage: {
      getItem: (k) => (k in followStorage ? followStorage[k] : null),
      setItem: (k, v) => { followStorage[k] = String(v); },
      removeItem: (k) => { delete followStorage[k]; },
    },
  });
  vm.runInContext(src + '\n' + handlersSrc + '\n' + pluginApplySrc, followCtx, { filename: 'glass-theme.follow-system.js' });
  const res = vm.runInContext(`
    const attrs = Object.create(null);
    const body = {
      setAttribute: (k, v) => { attrs[k] = v; },
      getAttribute: (k) => attrs[k] ?? null,
      removeAttribute: (k) => { delete attrs[k]; },
    };
    const document = {
      body,
      documentElement: { style: { setProperty() {}, removeProperty() {} } },
      addEventListener() {}, removeEventListener() {},
    };
    let osDark = true;
    const mq = {
      matches: osDark,
      listeners: new Set(),
      addEventListener(ev, fn) { if (ev === 'change') this.listeners.add(fn); },
      removeEventListener(ev, fn) { this.listeners.delete(fn); },
    };
    const window = { matchMedia: () => mq };
    let snapshot = { preference: 'dark', active: { id: 'dark', colorScheme: 'dark' } };
    const listeners = [];
    const setThemeCalls = [];
    const publish = () => { for (const cb of [...listeners]) cb(snapshot); };
    const resolvedId = (id) => id === 'system' ? (mq.matches ? 'dark' : 'light') : id;
    const schemeOf = (id) => (id === 'light' || id === 'wallpaper-glass-light') ? 'light' : 'dark';
    const theme = {
      register: () => () => {},
      setTheme: (id) => {
        setThemeCalls.push(id);
        if (snapshot.preference === id) return; // 对齐 ThemeRuntime.setTheme 的同值早退
        const rid = resolvedId(id);
        snapshot = { preference: id, active: { id: rid, colorScheme: schemeOf(rid) } };
        publish();
      },
      getTheme: () => snapshot,
    };
    const ctx = {
      on: (name, cb) => {
        if (name === 'theme/change') { listeners.push(cb); return () => listeners.splice(listeners.indexOf(cb), 1); }
        return () => {};
      },
    };
    selection = {
      themeMode: 'dark', themeFollowSystem: false, glassScheme: 'dark',
      hostLoaded: true, textShadow: false, glassInnerCornersBeta: false,
    };
    glassThemeAttach(theme, ctx, {
      // 真实现（plugin-apply.js）：这里不再复制一份追平逻辑。
      onExternal: glassThemeExternalChanged,
    });
    const flip = (dark) => {
      mq.matches = dark;
      if (snapshot.preference === 'system') {
        snapshot = { preference: 'system', active: { id: dark ? 'dark' : 'light', colorScheme: dark ? 'dark' : 'light' } };
        publish();
      }
      for (const fn of [...mq.listeners]) fn({ matches: dark });
    };
    const state = () => ({
      follow: selection.themeFollowSystem, mode: selection.themeMode,
      pref: snapshot.preference, active: snapshot.active.id, attr: attrs['data-we-theme-mode'],
    });

    onThemeFollowSystem(true);
    const afterEnable = { ...state(), lastSet: setThemeCalls[setThemeCalls.length - 1] };
    flip(false);
    const afterFlip = { ...state(), setThemeCount: setThemeCalls.length };
    onThemeMode('dark');
    const afterManual = state();
    flip(false);
    const afterFixedFlip = state();
    onThemeFollowSystem(true);
    const afterEnableLight = state();
    onThemeFollowSystem(false);
    const afterDisable = state();
    // 关闭后收到残留 / 在途的 system 快照：只追平明暗，不得重新打开开关。
    snapshot = { preference: 'system', active: { id: 'light', colorScheme: 'light' } };
    publish();
    const afterStaleSystem = state();
    onThemeMode('outer');
    const afterGlass = state();
    flip(true);
    const afterGlassFlip = state();
    onThemeFollowSystem(true);
    const afterFollowFromGlass = state();
    onThemeFollowSystem(false);
    const afterFollowFromGlassOff = state();
    // 启动自愈：跟随已开启但宿主偏好被落成固定档 ⇒ 写回 system。
    selection.themeFollowSystem = true;
    selection.themeMode = 'dark';
    snapshot = { preference: 'light', active: { id: 'light', colorScheme: 'light' } };
    glassThemeLastApplied = '';
    glassThemeReassert();
    const afterReassert = state();
    ({
      afterEnable, afterFlip, afterManual, afterFixedFlip, afterEnableLight, afterDisable, afterStaleSystem,
      afterGlass, afterGlassFlip, afterFollowFromGlass, afterFollowFromGlassOff, afterReassert,
    });
  `, followCtx, { filename: 'glass-theme.follow-system.scenario.js' });
  assert.deepEqual({ ...res.afterEnable }, { follow: true, mode: 'dark', pref: 'system', active: 'dark', attr: 'dark', lastSet: 'system' },
    '开启跟随：宿主偏好写 system，由宿主解析当前深色档');
  assert.deepEqual({ ...res.afterFlip }, { follow: true, mode: 'dark', pref: 'system', active: 'light', attr: 'light', setThemeCount: 1 },
    'OS 翻到浅色：宿主保持 system 并发布 light，插件不改写保存值、不额外 setTheme');
  assert.deepEqual({ ...res.afterManual }, { follow: false, mode: 'dark', pref: 'dark', active: 'dark', attr: 'dark' },
    '手动点选深色：退出跟随并把宿主偏好固定为 dark');
  assert.deepEqual({ ...res.afterFixedFlip }, { follow: false, mode: 'dark', pref: 'dark', active: 'dark', attr: 'dark' },
    '退出跟随后 OS 翻转不再改变固定档');
  assert.deepEqual({ ...res.afterEnableLight }, { follow: true, mode: 'light', pref: 'system', active: 'light', attr: 'light' },
    '再次开启跟随：按当前 OS 浅色解析');
  assert.deepEqual({ ...res.afterDisable }, { follow: false, mode: 'dark', pref: 'dark', active: 'dark', attr: 'dark' },
    '关闭跟随：恢复开启前的深色并固定宿主偏好');
  assert.deepEqual({ ...res.afterStaleSystem }, { follow: false, mode: 'light', pref: 'system', active: 'light', attr: 'light' },
    '关闭后残留 system 快照只追平 themeMode，绝不重新打开 themeFollowSystem');
  assert.deepEqual({ ...res.afterGlass }, { follow: false, mode: 'glass', pref: 'wallpaper-glass', active: 'wallpaper-glass', attr: 'glass' },
    '手动切到玻璃态：退出跟随并接管玻璃主题');
  assert.deepEqual({ ...res.afterGlassFlip }, { follow: false, mode: 'glass', pref: 'wallpaper-glass', active: 'wallpaper-glass', attr: 'glass' },
    '玻璃态不受系统深浅变化影响');
  assert.deepEqual({ ...res.afterFollowFromGlass }, { follow: true, mode: 'dark', pref: 'system', active: 'dark', attr: 'dark' },
    '从玻璃态开启跟随：离开玻璃，改由宿主 system 解析');
  assert.deepEqual({ ...res.afterFollowFromGlassOff }, { follow: false, mode: 'glass', pref: 'wallpaper-glass', active: 'wallpaper-glass', attr: 'glass' },
    '从玻璃开启跟随后关闭：恢复开启前的玻璃态，宿主偏好写回玻璃主题');
  assert.deepEqual({ ...res.afterReassert }, { follow: true, mode: 'dark', pref: 'system', active: 'dark', attr: 'dark' },
    '启动自愈：宿主停在固定档时把偏好写回 system');
  console.log('PASS | 跟随系统深浅：宿主 system 偏好 / OS 实时切换 / 真实 onExternal / 手动退出 / 关闭恢复原模式 / 残留快照不重开 / 玻璃隔离 / 启动自愈');
}

// 回归（审阅修复）：真实 onExternal 不得绕过开关；无 theme 服务不画开关；停用 / 卸载恢复宿主偏好；
// 跟随自愈有界；关闭跟随时恢复开启前的主题模式。
{
  const pluginApplySrc = readFileSync(new URL('../src/client/plugin-apply.js', import.meta.url), 'utf8');

  // A. 开关关闭 + 宿主 preference=system + OS 翻转：保持关闭，只追平明暗；插件不写宿主。
  {
    const g = vm.createContext({
      console, assert, setTimeout, clearTimeout,
      selection: null,
      setSetting: (k, v) => { g.selection[k] = v; },
      applyEffects: () => {}, emit: () => {}, flushPersist: () => {},
      glassComponentAvailable: () => true,
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    });
    vm.runInContext(src + '\n' + pluginApplySrc, g, { filename: 'glass-theme.onExternal.js' });
    const out = vm.runInContext(`
      const attrs = Object.create(null);
      const document = {
        body: { setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k] ?? null, removeAttribute: (k) => { delete attrs[k]; } },
        documentElement: { style: { setProperty() {}, removeProperty() {} } },
        addEventListener() {}, removeEventListener() {},
      };
      const mq = { matches: true, listeners: new Set(), addEventListener(ev, fn) { if (ev === 'change') this.listeners.add(fn); }, removeEventListener(ev, fn) { this.listeners.delete(fn); } };
      const window = { matchMedia: () => mq };
      let snapshot = { preference: 'system', active: { id: 'dark', colorScheme: 'dark' } };
      const listeners = [];
      const publish = () => { for (const cb of [...listeners]) cb(snapshot); };
      const setThemeCalls = [];
      const theme = {
        register: () => () => {},
        setTheme: (id) => {
          setThemeCalls.push(id);
          const rid = id === 'system' ? (mq.matches ? 'dark' : 'light') : id;
          snapshot = { preference: id, active: { id: rid, colorScheme: (rid === 'dark' || rid === 'wallpaper-glass') ? 'dark' : 'light' } };
          publish();
        },
        getTheme: () => snapshot,
      };
      const tctx = { on: (name, cb) => { if (name === 'theme/change') { listeners.push(cb); return () => listeners.splice(listeners.indexOf(cb), 1); } return () => {}; } };
      selection = { themeMode: 'dark', themeFollowSystem: false, glassScheme: 'dark', hostLoaded: true, textShadow: false, glassInnerCornersBeta: false };
      glassThemeAttach(theme, tctx, { onExternal: glassThemeExternalChanged });
      // 宿主在 preference=system 下随 OS 翻到浅色并发布（不经过插件 setTheme）。
      mq.matches = false;
      snapshot = { preference: 'system', active: { id: 'light', colorScheme: 'light' } };
      publish();
      for (const fn of [...mq.listeners]) fn({ matches: false });
      ({
        follow: selection.themeFollowSystem, mode: selection.themeMode, pref: snapshot.preference,
        active: snapshot.active.id, attr: attrs['data-we-theme-mode'], setThemeCount: setThemeCalls.length,
      });
    `, g, { filename: 'glass-theme.onExternal.scenario.js' });
    assert.deepEqual({ ...out }, { follow: false, mode: 'light', pref: 'system', active: 'light', attr: 'light', setThemeCount: 0 },
      '开关关闭时，宿主 preference=system 的 OS 翻转只追平 themeMode，不得自动打开跟随，也不得写宿主');
  }

  // C. 停用 / 卸载：本插件把宿主偏好写成过 system 时恢复固定浅 / 深；开关本来就关闭时不替用户改原生偏好。
  {
    const g = vm.createContext({
      console, assert, setTimeout, clearTimeout,
      selection: null,
      setSetting: (k, v) => { g.selection[k] = v; },
      applyEffects: () => {}, emit: () => {}, flushPersist: () => {},
      glassComponentAvailable: () => true,
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    });
    vm.runInContext(src + '\n' + pluginApplySrc, g, { filename: 'glass-theme.dispose.js' });
    const out = vm.runInContext(`
      const document = {
        body: { setAttribute() {}, getAttribute: () => null, removeAttribute() {} },
        documentElement: { style: { setProperty() {}, removeProperty() {} } },
        addEventListener() {}, removeEventListener() {},
      };
      const mq = { matches: true, listeners: new Set(), addEventListener(ev, fn) { if (ev === 'change') this.listeners.add(fn); }, removeEventListener(ev, fn) { this.listeners.delete(fn); } };
      const window = { matchMedia: () => mq };
      let snapshot = { preference: 'system', active: { id: 'light', colorScheme: 'light' } };
      const listeners = [];
      const publish = () => { for (const cb of [...listeners]) cb(snapshot); };
      const setThemeCalls = [];
      const theme = {
        register: () => () => {},
        setTheme: (id) => {
          setThemeCalls.push(id);
          const rid = id === 'system' ? (mq.matches ? 'dark' : 'light') : id;
          snapshot = { preference: id, active: { id: rid, colorScheme: (rid === 'dark' || rid === 'wallpaper-glass') ? 'dark' : 'light' } };
          publish();
        },
        getTheme: () => snapshot,
      };
      const tctx = { on: (name, cb) => { if (name === 'theme/change') { listeners.push(cb); return () => listeners.splice(listeners.indexOf(cb), 1); } return () => {}; } };
      selection = { themeMode: 'dark', themeFollowSystem: true, glassScheme: 'dark', hostLoaded: true, textShadow: false, glassInnerCornersBeta: false };
      glassThemeAttach(theme, tctx, { onExternal: glassThemeExternalChanged });
      glassThemeApply('system', { explicit: true });
      const beforeDispose = { pref: snapshot.preference, follow: selection.themeFollowSystem };
      glassThemeDispose();
      const afterDispose = {
        pref: snapshot.preference, activeId: snapshot.active.id,
        lastSet: setThemeCalls[setThemeCalls.length - 1], setThemeCount: setThemeCalls.length, listeners: listeners.length,
      };
      // 负对照：开关本来关闭、宿主原生外观自己就是 system ⇒ 停用不得替用户改成固定档。
      glassThemeAttach(theme, tctx, { onExternal: glassThemeExternalChanged });
      selection.themeFollowSystem = false;
      selection.themeMode = 'light';
      selection.hostLoaded = true;
      snapshot = { preference: 'system', active: { id: 'light', colorScheme: 'light' } };
      const countBeforeNegative = setThemeCalls.length;
      glassThemeDispose();
      const negative = { added: setThemeCalls.length - countBeforeNegative, pref: snapshot.preference };
      ({ beforeDispose, afterDispose, negative });
    `, g, { filename: 'glass-theme.dispose.scenario.js' });
    assert.deepEqual({ ...out.beforeDispose }, { pref: 'system', follow: true },
      '（前置）跟随开启时宿主偏好被写成 system');
    assert.deepEqual({ ...out.afterDispose }, { pref: 'dark', activeId: 'dark', lastSet: 'dark', setThemeCount: 2, listeners: 0 },
      '停用 / 卸载：把跟随写入的 system 换回固定档（selection.themeMode），并摘掉订阅');
    assert.deepEqual({ ...out.negative }, { added: 0, pref: 'system' },
      '开关本来就关闭时，停用不得替用户改写宿主原生外观偏好');
  }

  // D. 跟随自愈有界：外部持续把宿主偏好写成固定档时最多重试 3 次，之后不再 setTheme；
  //    用户显式开启 / 切档（非自愈）才重置预算。
  {
    const g = vm.createContext({
      console, assert, setTimeout, clearTimeout,
      selection: null,
      setSetting: (k, v) => { g.selection[k] = v; },
      applyEffects: () => {}, emit: () => {}, flushPersist: () => {},
      glassComponentAvailable: () => true,
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    });
    vm.runInContext(src + '\n', g, { filename: 'glass-theme.reassert-budget.js' });
    const out = vm.runInContext(`
      const document = { body: { setAttribute() {}, getAttribute: () => null, removeAttribute() {} }, documentElement: { style: { setProperty() {}, removeProperty() {} } }, addEventListener() {}, removeEventListener() {} };
      const mq = { matches: true, listeners: new Set(), addEventListener(ev, fn) { if (ev === 'change') this.listeners.add(fn); }, removeEventListener(ev, fn) { this.listeners.delete(fn); } };
      const window = { matchMedia: () => mq };
      let snapshot = { preference: 'dark', active: { id: 'dark', colorScheme: 'dark' } };
      const listeners = [];
      const publish = () => { for (const cb of [...listeners]) cb(snapshot); };
      const setThemeCalls = [];
      const theme = {
        register: () => () => {},
        setTheme: (id) => {
          setThemeCalls.push(id);
          const rid = id === 'system' ? (mq.matches ? 'dark' : 'light') : id;
          snapshot = { preference: id, active: { id: rid, colorScheme: (rid === 'dark' || rid === 'wallpaper-glass') ? 'dark' : 'light' } };
          publish();
        },
        getTheme: () => snapshot,
      };
      const tctx = { on: (name, cb) => { if (name === 'theme/change') { listeners.push(cb); return () => listeners.splice(listeners.indexOf(cb), 1); } return () => {}; } };
      selection = { themeMode: 'dark', themeFollowSystem: true, glassScheme: 'dark', hostLoaded: true, textShadow: false, glassInnerCornersBeta: false };
      glassThemeAttach(theme, tctx, { onExternal: () => {} });
      glassThemeRecoveryAt = [];
      const attempts = [];
      for (let i = 0; i < 4; i++) {
        // 模拟外部主题在每次自愈后把宿主偏好重新写成固定档。
        snapshot = { preference: 'dark', active: { id: 'dark', colorScheme: 'dark' } };
        attempts.push(glassThemeReassert());
      }
      const countAfterBurst = setThemeCalls.length;
      // 用户显式开启 / 切档（fromReassert 缺席）重置预算。
      snapshot = { preference: 'system', active: { id: 'dark', colorScheme: 'dark' } };
      glassThemeApply('light', { explicit: true });
      snapshot = { preference: 'dark', active: { id: 'dark', colorScheme: 'dark' } };
      const retryAfterExplicit = glassThemeReassert();
      ({ attempts: attempts.join(','), countAfterBurst, retryAfterExplicit, totalSetTheme: setThemeCalls.length });
    `, g, { filename: 'glass-theme.reassert-budget.scenario.js' });
    assert.equal(out.attempts, 'true,true,true,false',
      '跟随自愈连续遇到外部固定档：前 3 次重试，第 4 次熔断不再写宿主');
    assert.equal(out.countAfterBurst, 3, '3 次重试恰好写 3 次 setTheme(system)');
    assert.equal(out.retryAfterExplicit, true, '用户显式切档后预算重置，允许下一次自愈');
    assert.equal(out.totalSetTheme, 4, '预算重置后自愈能再写一次宿主');
  }

  // B. 主题模式门控：「跟随系统深浅」只在浅色 / 深色模式画；外圆 / 内圆（themeMode === 'glass'）
  // 由「高级 → 玻璃明暗」接管类似功能，此时不得显示本开关。无 theme 服务时同样不画。
  {
    const appearanceSrc = readFileSync(new URL('../src/panel-tabs/appearance.js', import.meta.url), 'utf8');
    const expAt = appearanceSrc.lastIndexOf('export {');
    const appearanceModuleSrc = expAt >= 0 ? appearanceSrc.slice(0, expAt) : appearanceSrc;
    const switches = [];
    let available = false;
    const handler = () => {};
    const g = vm.createContext({
      React: { createElement: (type, props, ...children) => ({ type, props: props || {}, children }), Fragment: 'Fragment' },
      weT: (s) => s,
      switchRow: (label, checked, onChange) => { switches.push({ label, checked, onChange }); return { type: 'switch', label }; },
      moduleResetButton: () => null,
      SliderRow: () => null,
      ctlText: () => null,
      skinThemeYieldActive: () => false,
      glassThemeCurrentMode: () => '',
      glassThemeEffectiveMode: (m) => (m === 'light' || m === 'dark') ? m : 'glass',
      glassThemeAvailable: () => available,
      glassComponentAvailable: () => true,
      CelestialThemeCapsule: () => null,
    });
    vm.runInContext(appearanceModuleSrc, g, { filename: 'appearance.gate.js' });
    const render = (over = {}) => {
      switches.length = 0;
      g.__ctx = {
        sel: { themeMode: 'dark', themeFollowSystem: true, glassScheme: 'dark', glassInnerCornersBeta: false, chatVeil: 0, chatBottomClip: false, ...over },
        surface: 'settings',
        onResetModule: () => {}, onChatVeil: () => {}, onChatBottomClip: () => {}, onGlassBetaStatusDock: () => {},
        onThemeMode: () => {}, onThemeFollowSystem: handler, onGlassScheme: () => {},
      };
      vm.runInContext('renderAppearanceThemeSection(__ctx)', g, { filename: 'appearance.render.js' });
      const rows = switches.slice();
      return { labels: rows.map((s) => s.label), followRow: rows.find((s) => s.label === '跟随系统深浅') };
    };
    available = false;
    const whenUnavailable = render();
    available = true;
    const whenLight = render({ themeMode: 'light' });
    const whenDark = render({ themeMode: 'dark' });
    const whenOuter = render({ themeMode: 'glass', glassInnerCornersBeta: false });
    const whenInner = render({ themeMode: 'glass', glassInnerCornersBeta: true });
    assert.ok(!whenUnavailable.labels.includes('跟随系统深浅'),
      '无 theme 服务时不得渲染「跟随系统深浅」开关（' + whenUnavailable.labels.join('/') + '）');
    assert.ok(whenLight.labels.includes('跟随系统深浅'),
      '浅色模式应渲染「跟随系统深浅」开关（' + whenLight.labels.join('/') + '）');
    assert.ok(whenDark.labels.includes('跟随系统深浅'),
      '深色模式应渲染「跟随系统深浅」开关（' + whenDark.labels.join('/') + '）');
    assert.ok(!whenOuter.labels.includes('跟随系统深浅'),
      '外圆模式不得渲染「跟随系统深浅」开关（由高级-玻璃明暗接管；' + whenOuter.labels.join('/') + '）');
    assert.ok(!whenInner.labels.includes('跟随系统深浅'),
      '内圆模式不得渲染「跟随系统深浅」开关（由高级-玻璃明暗接管；' + whenInner.labels.join('/') + '）');
    assert.equal(whenDark.followRow && whenDark.followRow.checked, true, '开关回显 sel.themeFollowSystem');
    assert.equal(whenDark.followRow && whenDark.followRow.onChange === handler, true, '开关 onChange 接到 onThemeFollowSystem');
  }
}

console.log('ALL GLASS THEME CHECKS PASSED');
