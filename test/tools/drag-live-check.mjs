/**
 * 拖动期 live 档（色板 / 滑块）契约：input 走 live、change 才 emit，且 live 不读布局/不重建字体。
 *
 * 从 test/verify-client.mjs 原样搬出（仅调整相对路径深度）；自带 effects.js 间谍挂载台，
 * 由 verify-client 在原位置调用。入口使用 check() 供 guard-targets 识别。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripExportBlocks } from './js-text.mjs';
import { clientText } from './src-scope.mjs';

export function runDragLiveChecks() {
  const check = (ok, message) => assert.ok(ok, message);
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
  const effectsText = readFileSync(new URL('../../src/effects.js', import.meta.url), 'utf8');
  const declOf = (name) => {
    const i = clientSrc.indexOf('function ' + name + '(') >= 0
      ? clientSrc.indexOf('function ' + name + '(') : clientSrc.indexOf('const ' + name + ' = ');
    return i < 0 ? '' : clientSrc.slice(i, i + 700);
  };
  // ① 行构造器：input 传 true、change 传 false（拖动档 / 抬手档的分界就在这两处）。
  check(clientSrc.includes('onInput: (e) => { liveFill(e.currentTarget); onInput(Number(e.target.value), true); }'),
    'SliderRow 的 input 必须走拖动档（live=true）并就地更新 --we-fill');
  check(clientSrc.includes('onChange: (e) => onInput(Number(e.target.value), false),'),
    'SliderRow 的 change 必须是抬手档（live=false）');
  // 滑块右侧那格必须是**数值回显**（值 + 单位），不是只印一个单位 —— 拖动期由 liveFill
  // 就地改写同一格（面板全域生效：每个走 SliderRow 的控件都受益）。
  // ⚠️ 合并 #135 订正：旧调用点传的是**已格式化的"值+单位"整串**（如 `35 + "%"`），
  // 直接 `String(v) + unit` 会拼成 "3535%"、拖动期还会叠出陈旧单位 —— 现在按
  // "串里有没有数字"分两口径：裸单位（新滑杆）回显值 + 单位；预格式化整串（旧调用点）原样。
  check(clientSrc.includes('const preformatted = /\\d/.test(unit);')
    && clientSrc.includes('}, readout(value)),'),
    'SliderRow 第三格必须回显（readout(value)：裸单位 = 值 + 单位；预格式化整串 = 原样）');
  check(clientSrc.includes('if (out && !preformatted) out.textContent = readout(el.value);'),
    'SliderRow 拖动期就地改写右侧数值（仅裸单位口径；预格式化旧口径保持 main 既有观感）');
  // 可输入数值区（SliderRow 的 numberEdit）：编辑期**必须不受控**。
  // 为什么钉这条：受控写法（value 由设置渲染 + 每敲一键写设置）在"删空重打"这一路会自锁 ——
  // 退格把框清成空串，空串不是合法值 ⇒ 不写设置 ⇒ React 把旧值渲回去 ⇒ 用户看到"数字删不掉"
  // （实测报回来的原话：「我在输入框里不能删除已有数字」）。修法 = 本地 draft + 回车 / 失焦提交：
  //   · 正向：编辑期给 defaultValue（不受控）、提交走 onCommit、空串直接放弃编辑；
  //   · 负向对照：**不许**再出现"每键写设置"的那种受控 input（onInput 里直接调 onInput(…, true)）。
  check(clientSrc.includes('function NumberValueInput(props)')
    && clientSrc.includes('...(editing ? { defaultValue: draft } : { value: String(value) }),'),
    '可输入数值区必须走 NumberValueInput（编辑期 defaultValue 不受控）');
  check(clientSrc.includes('if (s === "") return;'),
    '可输入数值区的空串必须是"放弃编辑"（否则删空会被当成 0 写进去）');
  // 负向对照：受控 + 每键写设置的那种写法不许回来。
  check(!/we-picker__value-input[\s\S]{0,900}?onInput: \(e\) => \{[\s\S]{0,300}?onInput\(Number\(raw\), true\)/.test(clientSrc),
    '可输入数值区不得每敲一键就写设置（那正是"数字删不掉"的成因）');
  check(clientSrc.includes('onInput: (e) => onPick(e.target.value, true),')
    && clientSrc.includes('onChange: (e) => onPick(e.target.value, false),'),
    'swatchRow 的自定义色盘必须同样分 input / change 两档');
  // ② 会拖动的处理器都收口到同一条：写值 + （live ? 只应用样式 : emit）。
  const DRAGGABLE = ['onScrim', 'onWallpaperOpacity', 'onBorder', 'onBlur', 'onWallpaperBlur',
    'onBackgroundBrightness', 'onBackgroundContrast', 'onBackgroundSaturate', 'onAccent',
    'onGlassColor', 'onGlassAlpha', 'onSidebarBlur', 'onSidebarAlpha', 'onSidebarColor',
    'onSidebarContentAlpha', 'onSidebarContentColor', 'onCaretColor'];
  const notRouted = DRAGGABLE.filter((n) => !declOf(n).includes('commitLiveSetting('));
  assert.equal(notRouted.length, 0, '拖动类处理器必须经 commitLiveSetting（拖动档不 emit）：' + notRouted.join(', '));
  check(declOf('commitLiveSetting').includes('if (live) applyEffects({ live: true });')
    && declOf('commitLiveSetting').includes('else emit();'),
    'commitLiveSetting 必须只有这两个分支（live ⇒ 只应用样式；抬手 ⇒ emit，全量那一次由订阅者跑）');
  // 音量滑块不走 applyEffects（它直接改 media 元素），但同样要"拖动不 emit"。
  check(declOf('onVideoVolume').includes('if (!live) emit();'),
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
  check(cold.gets <= 1 && cold.props.length >= 15 && cold.props.some((p) => p.startsWith('--we-accent-src=')),
    '拖动档冷启动（无缓存）：最多算一次淡出底色，但样式变量照写 —— 写了 ' + cold.props.length + ' 个');
  run(); // 抬手档：算出并缓存淡出底色
  const live = run({ live: true });
  check(live.props.length >= 15 && live.props.some((p) => p.startsWith('--we-accent-src=')),
    '拖动档照样写样式变量（不是提前 return 的空转）—— 写了 ' + live.props.length + ' 个');
  assert.equal(live.gets, 0,
    '拖动档不得读 getComputedStyle（那就是每格一次强制同步样式计算，拖动发涩的主因）');
  assert.equal(live.named.filter((n) => ['snapshotHostFontDefaults', 'applyComponentFonts', 'removeFontStyles',
    'removeComponentFonts', 'syncSceneAudio'].includes(n)).length, 0,
    '拖动档不得重建字体样式表 / 同步场景音频（与本次拖动无关）：' + live.named.join(', '));
  const full = run();
  check(full.gets >= 1, '负对照：抬手档（无参）必须走完整路 —— 该读的读（getComputedStyle 至少 1 次）');
  check(full.named.includes('snapshotHostFontDefaults') && full.named.includes('applyComponentFonts'),
    '负对照：抬手档必须重建字体样式表（fontCustom=true ⇒ snapshot + apply）');
  check(full.named.includes('syncSceneAudio'), '负对照：抬手档必须同步场景音频');
  check(full.named.includes('removeWallpaperFadeBg') === false, '（防呆：名字记录器本身工作正常）');
}
}
