/**
 * 渲染页画质与 SceneScript 信任检查（#550 / #615 / #633）。
 *
 * 从 test/verify-scene-live.mjs 原样搬出（仅包装为顶层函数并注入依赖）；
 * 断言、负对照与运行时上下文保持不变。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { fnNameBody as fnBody } from './assert-harness.mjs';

export async function runScenePageQualityAndTrustChecks({ check, root, pageDir, pageJs, enginePkgDir }) {
  // ── #550：抗锯齿档必须真的传到 createScene（行为级，不是"文件里有 aa 字样"）────────
  // 渲染页是**独立求值**的经典脚本：它读不到 settings-schema，白名单只能自己再写一次。
  // 所以这里把**真的 pageJs** 逐档喂进 vm，抓 createScene 收到的第二个实参：只有这样才能
  // 证明"四种模式分别传到 createScene"，以及"不认识 / 缺省时回落 off"（旧引擎的升级行为）。
  {
    /** 用给定的 search 跑一遍渲染页，返回 createScene 收到的 options。 */
    const sceneContext = (search, seen, diags = []) => {
      const quality = { antiAliasing: 'off', particles: 'high', postProcessing: 'high' };
      const inst = {
        load: () => new Promise(() => {}), on() {}, release() {}, restore() {}, setVolume() {},
        getQuality: () => ({ ...quality }),
        setQuality(patch) { Object.assign(quality, patch || {}); },
      };
      const host = { appendChild() {}, querySelector: () => null };
      const ctx = {
        WebWallGL: {
          createScene: (_el, opts) => {
            seen.push(opts);
            quality.antiAliasing = (opts.quality && opts.quality.antiAliasing) || 'off';
            return inst;
          },
          httpSource: (url) => url,
        },
        location: { search, href: 'http://fixture/' },
        Image: class { set src(v) { diags.push(String(v)); } },
        document: {
          getElementById: () => host,
          addEventListener() {},
          // 兜底页路径会 createElement + appendChild：给形状正确的空实现，判据只关心建场参数。
          createElement: () => ({ className: '', dataset: {}, setAttribute() {}, addEventListener() {}, remove() {} }),
          visibilityState: 'visible',
        },
        MutationObserver: class { observe() {} },
        URL, URLSearchParams,
        window: { addEventListener() {}, frameElement: null },
        setTimeout: () => 0, clearTimeout() {},
      };
      ctx.inst = inst;
      return ctx;
    };
    const sceneOptionsFor = (search) => {
      const seen = [];
      runInNewContext(pageJs.replaceAll('import.meta.url', JSON.stringify(pathToFileURL(join(pageDir, 'renderer.js')).href)),
        sceneContext(search, seen));
      return seen[0] || null;
    };
    // 缺省与非法值都必须是"没有 quality 段"（= 引擎缺省 off，升级后建场参数逐字节不变）。
    const offOpts = sceneOptionsFor('?type=scene&src=tok&mediaBase=http://fixture');
    check('#550 缺省（URL 无 aa）不传 quality 段 —— 引擎默认 off，升级后建场参数不变',
      Boolean(offOpts) && !('quality' in offOpts));
    const explicitOff = sceneOptionsFor('?type=scene&src=tok&aa=off');
    check('#550 aa=off 同样不传 quality 段（显式关与缺省逐字节同形）',
      Boolean(explicitOff) && !('quality' in explicitOff));
    const unknownOpts = sceneOptionsFor('?type=scene&src=tok&aa=msaa8');
    check('#550 未知档（旧引擎 / 脏 URL）回落 off —— 不把引擎不认的串塞进 quality',
      Boolean(unknownOpts) && !('quality' in unknownOpts));
    // 四种模式各自到位，且**单选**：quality 段里只有 antiAliasing 一个键（不叠加粒子 / 后处理）。
    const modes = ['fxaa', 'msaa2', 'msaa4'];
    const gotModes = modes.map((m) => {
      const o = sceneOptionsFor('?type=scene&src=tok&aa=' + m);
      return o && o.quality && o.quality.antiAliasing === m && Object.keys(o.quality).length === 1 ? m : '';
    });
    check('#550 fxaa / msaa2 / msaa4 分别传到 createScene（且 quality 段只有 antiAliasing，单选不叠加）',
      gotModes.every(Boolean), modes.join('/') + ' → ' + gotModes.map((m) => m || '✗').join('/'));
    // 引擎实测：HDR 场景走 hdrSceneFbo 时不会建 MSAA 目标，驱动也可能拒绝采样数。
    // 插件不改引擎，但必须实际启用 FXAA 回退，而不是只显示 msaa 档却没有抗锯齿。
    const bootRenderer = (search, extra = {}) => {
      const seen = [], diags = [];
      const ctx = Object.assign(sceneContext(search, seen, diags), extra);
      runInNewContext(pageJs.replaceAll('import.meta.url', JSON.stringify(pathToFileURL(join(pageDir, 'renderer.js')).href)), ctx);
      return { seen, diags, ctx, wp: ctx.window.__wp };
    };
    // 只覆盖内置相机对鼠标的响应。作者属性可在关闭期间继续修改，Web 和指针通道不受影响。
    {
      let paint;
      const h = bootRenderer('?type=scene&src=tok&mouseParallax=0', { requestAnimationFrame: (cb) => { paint = cb; } });
      const camera = { user: 'autocam', value: true };
      const influence = { user: 'depth', value: 0.8 };
      const general = { cameraparallax: camera, cameraparallaxmouseinfluence: influence };
      h.ctx.window.__scene = { general };
      paint(10);
      check('场景视差：冷启动关闭，只置零鼠标影响，作者相机开关保持原样',
        general.cameraparallaxmouseinfluence === 0 && general.cameraparallax === camera && camera.value);
      const samples = [];
      h.ctx.inst.pushPointer = (...args) => samples.push(args);
      h.wp.pushPointer(0.3, 0.7, 1);
      h.wp.pushPointer(0.3, 0.7, 0);
      check('场景视差：关闭时仍透传坐标和左键', samples.length === 2 && samples[0][0] === 0.3
        && samples[0][1] === 0.7 && samples[0][2] === 1 && samples[1][2] === 0);
      h.ctx.inst.setProperties = (props) => {
        if (general.cameraparallaxmouseinfluence === influence) influence.value = props.depth;
        camera.value = props.autocam;
      };
      h.wp.updateWebProps({ depth: { value: 0.4 }, autocam: { value: false } });
      check('场景视差：关闭期间作者属性继续更新，设置仍限制相机跟随',
        influence.value === 0.4 && general.cameraparallaxmouseinfluence === 0);
      h.wp.setSceneMouseParallax?.(true);
      check('场景视差：重新允许时恢复最新的属性绑定，绝不强开作者已关的相机',
        general.cameraparallaxmouseinfluence === influence && influence.value === 0.4 && !camera.value);
      h.wp.setSceneMouseParallax?.(false);
      const next = { cameraparallax: true };
      h.ctx.window.__scene = { general: next };
      paint(30);
      check('场景视差：同文档重挂场景继承限制，不沿用旧场景绑定',
        next.cameraparallaxmouseinfluence === 0 && general.cameraparallaxmouseinfluence === influence);
      h.wp.setSceneMouseParallax?.(true);
      check('场景视差：原本没有影响系数的场景恢复引擎默认值',
        !('cameraparallaxmouseinfluence' in next));
      const web = bootRenderer('?type=web&src=tok&mouseParallax=0', { requestAnimationFrame: (cb) => { paint = cb; } });
      web.ctx.window.__scene = { general: next };
      web.wp.setSceneMouseParallax?.(false);
      paint(50);
      check('场景视差：网页不受参数或误调影响', !('cameraparallaxmouseinfluence' in next));
    }
    {
      const h = bootRenderer('?type=scene&src=tok&aa=msaa4');
      h.seen[0].onDiagnostic('hdr scene target: RGBA16F 1920x1080', 'info');
      await Promise.resolve();
      const st = h.wp.getAntiAliasingStatus();
      check('#550 HDR 场景选 MSAA 时热回退到 FXAA（不改用户 requested，并拒绝继续挂着无抗锯齿的 msaa4）',
        st.requested === 'msaa4' && st.effective === 'fxaa' && st.fallback === 'hdr'
          && h.ctx.inst.getQuality().antiAliasing === 'fxaa'
          && h.diags.some((s) => s.includes('antiAliasing') && s.includes('fxaa')),
        JSON.stringify({ status: st, diag: h.diags.filter((s) => s.includes('antiAliasing')) }));
    }
    {
      const h = bootRenderer('?type=scene&src=tok&aa=msaa2');
      h.seen[0].onDiagnostic('msaa: 驱动不支持 2x 多重采样，回退 off', 'warn');
      await Promise.resolve();
      const st = h.wp.getAntiAliasingStatus();
      check('#550 驱动 / FBO 拒绝 MSAA 时回退 FXAA，并回报 fallback=driver',
        st.requested === 'msaa2' && st.effective === 'fxaa' && st.fallback === 'driver'
          && h.ctx.inst.getQuality().antiAliasing === 'fxaa',
        JSON.stringify(st));
    }
    {
      const h = bootRenderer('?type=scene&src=tok&aa=off');
      h.wp.setAntiAliasing('fxaa');
      check('#550 运行时可热切 AA，不重载 iframe 也写入引擎 effective quality',
        h.wp.getAntiAliasingStatus().effective === 'fxaa' && h.ctx.inst.getQuality().antiAliasing === 'fxaa');
      h.ctx.inst.setQuality({ postProcessing: 'low' });
      h.wp.setAntiAliasing('msaa2');
      check('#550 热切保留自动画质已经降下来的后处理档，不把 postProcessing 顶回 high',
        h.ctx.inst.getQuality().postProcessing === 'low' && h.ctx.inst.getQuality().antiAliasing === 'msaa2');
      h.seen[0].onDiagnostic('hdr scene target: RGBA16F 1920x1080', 'info');
      await Promise.resolve();
      check('#550 HDR 诊断之后热选 MSAA 也必须立即落到 FXAA 回退',
        h.wp.getAntiAliasingStatus().effective === 'fxaa' && h.ctx.inst.getQuality().antiAliasing === 'fxaa');
      h.wp.setAntiAliasing('off');
      check('#550 用户关回关闭档后撤销回退并真正关闭 AA',
        h.wp.getAntiAliasingStatus().effective === 'off' && !h.wp.getAntiAliasingStatus().fallback
          && h.ctx.inst.getQuality().antiAliasing === 'off');
    }
    {
      const h = bootRenderer('?type=scene&src=tok&aa=fxaa');
      h.seen[0].onDiagnostic('hdr scene target: RGBA16F 1920x1080', 'info');
      await Promise.resolve();
      check('#550 HDR 场景显式选 FXAA 不触发回退（FXAA 在 tonemap 后仍有效）',
        h.wp.getAntiAliasingStatus().effective === 'fxaa' && !h.wp.getAntiAliasingStatus().fallback);
    }
    // 负对照：把白名单改成"透传任意串"（= 回到"旧引擎可能收到不认识的档"），同一条判据必须判红。
    const permissive = pageJs.replace('const antiAliasingOf = (v) => (ANTI_ALIASING_MODES.has(v) ? v : "off");',
      'const antiAliasingOf = (v) => v || "off";');
    const permissiveOk = (() => {
      if (permissive === pageJs) return false; // 锚点漂了就不算"判据有牙"
      const seen = [];
      runInNewContext(permissive.replaceAll('import.meta.url', JSON.stringify(pathToFileURL(join(pageDir, 'renderer.js')).href)),
        sceneContext('?type=scene&src=tok&aa=msaa8', seen));
      return Boolean(seen[0] && !('quality' in seen[0]));
    })();
    check('#550 negative control: 白名单改成透传任意串 ⇒ 未知档回落判据变红（判据不是恒真）',
      permissiveOk === false);
    // 渲染页的白名单必须与引擎类型声明的值域**同集**（真源现算，不手抄一份名单）：
    // 引擎将来加/删一档，这里会红，逼人回来看渲染页与设置 schema。
    const engineTypes = readFileSync(join(enginePkgDir, 'types.d.ts'), 'utf8');
    const aaTypeLine = engineTypes.match(/export type AntiAliasingMode = ([^;]+);/);
    const engineModes = aaTypeLine ? [...aaTypeLine[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
    const pageModes = (pageJs.match(/const ANTI_ALIASING_MODES = new Set\(\[([^\]]*)\]\)/) || [])[1];
    const pageModeList = pageModes ? [...pageModes.matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
    // 正判据与负对照**共用同一个比较口径**（少一档 / 多一档都必须判坏）。
    const sameModeSet = (want, got) => want.length >= 4 && got.length === want.length
      && want.every((m) => got.includes(m));
    check('#550 渲染页白名单 == 引擎 AntiAliasingMode 值域（顺序无关，逐项相等）',
      sameModeSet(engineModes, pageModeList),
      'engine=[' + engineModes.join(',') + '] page=[' + pageModeList.join(',') + ']');
    check('#550 negative control: 同一条比较口径对「少一档 / 多一档」都判坏（不是恒真）',
      !sameModeSet(engineModes, pageModeList.slice(1))
      && !sameModeSet(engineModes, [...pageModeList, 'msaa8'])
      && !sameModeSet([], pageModeList));

    // ── #615：SceneScript 信任档必须真的传到 createScene（兼容优先默认 trusted） ──────────
    // 3.5.0 的公共入口把脚本默认关掉：不传 scriptTrust 就会静默跳过脚本（主阻塞项）。
    // 本插件兼容优先：缺省 trusted / 可覆盖 isolated 或 off，未知值回落 trusted；白名单与引擎类型同集。
    {
      const wwglPkg = JSON.parse(readFileSync(join(root, 'node_modules', 'webwallgl', 'package.json'), 'utf8'));
      const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
      check('#633 修复：webwallgl 固定 3.5.1（含 MDL 阴影惰性编译 / 报错保真 / 上下文降级修复），不是浮动范围',
        rootPkg.dependencies && rootPkg.dependencies.webwallgl === '3.5.1' && wwglPkg.version === '3.5.1',
        'declared=' + (rootPkg.dependencies && rootPkg.dependencies.webwallgl) + ' installed=' + wwglPkg.version);
      const effectsPanelSrc = readFileSync(join(root, 'src', 'panel-tabs', 'effects.js'), 'utf8');
      check('#633 恢复：3.5.1 带回 scriptTrust，面板三档重新可用且不再禁用 / 强制回落 trusted',
        !/SCRIPT_TRUST_ENGINE_SUPPORTED/.test(effectsPanelSrc)
          && /className: "we-picker__select",\s*value: curScriptTrust,/.test(effectsPanelSrc)
          && !/disabled: !SCRIPT_TRUST_ENGINE_SUPPORTED/.test(effectsPanelSrc));

      const trustDefault = sceneOptionsFor('?type=scene&src=tok&mediaBase=http://fixture');
      check('#615 SceneScript 缺省（URL 无 scriptTrust）显式传 trusted（兼容优先，与旧版一致）',
        Boolean(trustDefault) && trustDefault.scriptTrust === 'trusted');
      const trustIsolated = sceneOptionsFor('?type=scene&src=tok&scriptTrust=isolated');
      check('#615 scriptTrust=isolated 原样传到 createScene',
        Boolean(trustIsolated) && trustIsolated.scriptTrust === 'isolated');
      const trustTrusted = sceneOptionsFor('?type=scene&src=tok&scriptTrust=trusted');
      check('#615 scriptTrust=trusted 原样传到 createScene',
        Boolean(trustTrusted) && trustTrusted.scriptTrust === 'trusted');
      const trustOff = sceneOptionsFor('?type=scene&src=tok&scriptTrust=off');
      check('#615 scriptTrust=off 原样传到 createScene',
        Boolean(trustOff) && trustOff.scriptTrust === 'off');
      const trustUnknown = sceneOptionsFor('?type=scene&src=tok&scriptTrust=trusted-evil');
      check('#615 scriptTrust 未知值回落 trusted（不把脏 URL 透传给引擎）',
        Boolean(trustUnknown) && trustUnknown.scriptTrust === 'trusted');

      const engineTrustLine = engineTypes.match(/export type ScriptTrustMode = ([^;]+);/);
      const engineTrustModes = engineTrustLine ? [...engineTrustLine[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
      const pageTrustLine = pageJs.match(/const SCRIPT_TRUST_MODES = new Set\(\[([^\]]*)\]\)/);
      const pageTrustModes = pageTrustLine ? [...pageTrustLine[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
      const sameTrustSet = (want, got) => want.length >= 1 && got.length === want.length && want.every((m) => got.includes(m));
      check('#615 渲染页信任档白名单 == 引擎 ScriptTrustMode 值域（现算，不手抄）',
        sameTrustSet(engineTrustModes, pageTrustModes) && engineTrustModes.includes('trusted'),
        'engine=[' + engineTrustModes.join(',') + '] page=[' + pageTrustModes.join(',') + ']');
      check('#615 negative control: 少一档 / 多一档 / 空集都被同一条判据判坏',
        !sameTrustSet(engineTrustModes, pageTrustModes.slice(1))
          && !sameTrustSet(engineTrustModes, [...pageTrustModes, 'evil'])
          && !sameTrustSet([], pageTrustModes));

      // 负对照：若渲染页白名单改成「透传任意串」，上面的未知档回落判据必须判红。
      const rawTrustPermissive = pageJs.replace(
        'const pageScriptTrust = SCRIPT_TRUST_MODES.has(params.get("scriptTrust")) ? params.get("scriptTrust") : "trusted";',
        'const pageScriptTrust = params.get("scriptTrust") || "trusted";');
      const negativeSeen = [];
      if (rawTrustPermissive !== pageJs) {
        runInNewContext(rawTrustPermissive.replaceAll('import.meta.url', JSON.stringify(pathToFileURL(join(pageDir, 'renderer.js')).href)),
          sceneContext('?type=scene&src=tok&scriptTrust=trusted-evil', negativeSeen));
      }
      check('#615 negative control: 白名单改成透传任意串 ⇒ 未知档回落判据变红',
        Boolean(negativeSeen[0]) && negativeSeen[0].scriptTrust !== 'trusted');

      // 提示用户（#615 评审「隔离失败保留静态内容并提示用户」）：把脚本诊断读回 __wpStats.script()。
      const hScript = bootRenderer('?type=scene&src=tok');
      hScript.seen[0].onDiagnostic('script trust: off', 'info');
      hScript.seen[0].onDiagnostic('scripts disabled: skipped 2', 'warn');
      const scriptState1 = hScript.ctx.window.__wpStats.script();
      check('#615 渲染页记录脚本跳过诊断（trust / skipped / warning）供父页面提示',
        scriptState1 && scriptState1.trust === 'off' && scriptState1.skipped === 2
          && String(scriptState1.warning).includes('scripts disabled: skipped 2'));
      hScript.seen[0].onDiagnostic('[isolated-script] worker error: boom', 'warn');
      check('#615 隔离脚本失败也会被记录为 warning（面板提示「已保留静态画面」）',
        String(hScript.ctx.window.__wpStats.script().warning).includes('[isolated-script]'));
      const watchSrc = readFileSync(join(root, 'src', 'live-layer', 'watch.js'), 'utf8');
      const probeSrc = readFileSync(join(root, 'src', 'live-layer', 'probe.js'), 'utf8');
      const effectsSrc = readFileSync(join(root, 'src', 'panel-tabs', 'effects.js'), 'utf8');
      check('#615 心跳读取脚本状态、变化才 emit，实时渲染区渲染 scriptNotice',
        watchSrc.includes('noteLiveScriptState(cur, watch.wid)')
          && probeSrc.includes('liveScriptNotices.set(key, notice)')
          && probeSrc.includes('if (notice !== prev) { try { emit(); }')
          && effectsSrc.includes('liveScriptNoticeOf(sel)')
          && effectsSrc.includes('scene-script-notice'));

      // 现场：trust=trusted 时引擎仍可能把解析失败 / 无可用入口的脚本计入 skipped。
      // 提示必须按实际 trust 区分，不能看到 skipped 就断言“已关闭未执行，请改完全信任”。
      const hTrusted = bootRenderer('?type=scene&src=tok&scriptTrust=trusted');
      hTrusted.seen[0].onDiagnostic('script trust: trusted', 'info');
      hTrusted.seen[0].onDiagnostic("object script 'myLayer.visible' 失败: scene is not defined @line 2", 'warn');
      hTrusted.seen[0].onDiagnostic('scripts disabled: skipped 1', 'warn');
      const trustedScriptState = hTrusted.ctx.window.__wpStats.script();
      const noticeBody = fnBody(probeSrc, 'liveScriptNoticeText') + '\n}';
      const renderScriptNotice = (info) => runInNewContext(
        noticeBody + '\n;liveScriptNoticeText(__info);',
        { __info: info, weT: (text, vars) => text.replace(/\{(\w+)\}/g, (_, key) => String(vars && vars[key])) },
      );
      const trustedScriptNotice = renderScriptNotice(trustedScriptState);
      check('#615 / #633 修复：完全信任下脚本解析失败被计入 skipped，不再误称“已关闭未执行、请改完全信任”',
        trustedScriptState.trust === 'trusted' && trustedScriptState.skipped === 1
          && trustedScriptNotice.includes('当前已设为「完全信任」')
          && trustedScriptNotice.includes('脚本解析失败或引擎暂不支持')
          && !trustedScriptNotice.includes('已关闭未执行')
          && !trustedScriptNotice.includes('改为「完全信任」或「隔离运行」'),
        trustedScriptNotice);
      const offScriptNotice = renderScriptNotice({ trust: 'off', skipped: 2 });
      const isolatedScriptNotice = renderScriptNotice({ trust: 'isolated', skipped: 2 });
      const unknownScriptNotice = renderScriptNotice({ trust: 'unexpected', skipped: 2 });
      check('#615 / #633 提示按实际信任档分支：off 仍指路、isolated 不再叫用户“改为隔离运行”、未知档不误判',
        offScriptNotice.includes('已关闭未执行')
          && isolatedScriptNotice.includes('在「隔离运行」下未执行')
          && !isolatedScriptNotice.includes('改为「完全信任」或「隔离运行」')
          && unknownScriptNotice.includes('确认「SceneScript 脚本」的当前信任档')
          && !unknownScriptNotice.includes('已关闭未执行')
          && renderScriptNotice({ trust: 'trusted', skipped: 0 }) === '');
    }
  }
}
