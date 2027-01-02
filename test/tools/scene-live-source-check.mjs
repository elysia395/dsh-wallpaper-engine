/**
 * verify-scene-live 的挂载前缀 / 远程 web 入口 / 画质档 / 抗锯齿 /
 * SceneScript 信任 / media-prep 降级检查。
 *
 * 从 test/verify-scene-live.mjs 原样搬出（仅包装为顶层函数并注入 check/root/liveSrc）；
 * 断言顺序与负对照保持不变。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

export function runSceneLiveEntryAndQualityChecks({ check, root, liveSrc }) {
  // ── #409 / #419：挂载前缀与远程端 web 入口 ──────────────────────────────────────
  {
    // #419 主修：网页壁纸的 iframe src 必须经 webLiveSrcFor —— 宿主给的是**媒体源 loopback
    // 绝对 URL**，非本机客户端打它就是打自己（症状：先闪作者预览图、随后整块黑）。
    const webEntryOk = (s) => s.includes('const src = isWeb ? webLiveSrcFor(webEntry) : selLike.sceneLiveSrc')
      && s.includes('function webLiveSrcFor(')
      && s.includes('function remoteLoopbackPath(')
      && s.includes('if (remoteRel) return apiUrl(remoteRel);');
    check('#419 远程 web 入口：loopback 绝对 URL 剥成相对路径（经代理回主端口）', webEntryOk(liveSrc));
    check('#419 负对照：直接把绝对 webLiveSrc 当 iframe src（黑屏病因）会被判红',
      webEntryOk(liveSrc)
      && !webEntryOk(liveSrc.replace('const src = isWeb ? webLiveSrcFor(webEntry) : selLike.sceneLiveSrc',
        'const src = isWeb ? webEntry : selLike.sceneLiveSrc')));
    // #409：渲染页 iframe 自身也是站点根下的插件路由 ⇒ 必须带挂载前缀。
    check('#409 渲染页 iframe URL 经 apiUrl（带挂载前缀）',
      liveSrc.includes('return apiUrl("/wallpaper-engine/scene-live/index.html?type="'));
    // #250：原始画质档必须把引擎已支持的 resources / renderDpr 覆盖带进 URL，并进 wantKey
    //（不进 key ⇒ 切档不重建渲染页 ⇒ 开关看起来完全没反应，与 autoq 同一个坑）。
    const qualityOk = (s) => s.includes('&resources=native&renderDpr=')
      && s.includes('sceneRenderQuality === "native"')
      && s.includes('"rqN" + (selection.sceneRenderDpr')
      && s.includes('Math.min(device, cap)')
      && s.includes('[0.75, 1, 1.5].includes(capRaw)');
    check('#250 原始画质档：URL 带 resources=native + renderDpr，且进 wantKey',
      qualityOk(liveSrc));
    check('#250 负对照：把 URL 覆盖摘掉会被判红',
      qualityOk(liveSrc) && !qualityOk(liveSrc.replace('&resources=native&renderDpr=', '')));
    // #550：抗锯齿档（`sceneAntiAliasing`）→ 渲染页 URL 的 `aa=` → `createScene({quality})`。
    // 判据盯这几处**必须同时成立**的东西，少一处开关就会以某种方式静默失效：
    //   ① URL 只在**场景**、且只在非 off 时追加 `aa=`（off 是引擎默认 ⇒ 旧 URL 逐字节不变）；
    //   ② 切换档位走 __wp.setAntiAliasing 热更，**不能**进 wantKey 重载整包；新帧只读
    //      渲染页回报的 requested 初始化账本，避免把自动画质的初始状态钉成显式值；
    //   ③ 预热 / 探测用的 selection 副本也要带上它 —— 那些 iframe 会被**整节点领养**、
    //      不重载，漏拷就会「预热的按 off 跑、冷建的按用户档跑」。
    const aaUrlOk = (s) => s.includes('!isWeb && liveAntiAliasing(selLike) !== "off"')
      && s.includes('"&aa=" + liveAntiAliasing(selLike)')
      && s.includes('SCENE_ANTIALIASING_VALUES.includes(raw) ? raw : "off"');
    check('#550 抗锯齿：初始 URL 只对场景追加 aa=，未知值回落 off',
      aaUrlOk(liveSrc));
    check('#550 negative control: 把「非 off 才追加」的开关摘掉（无条件追加 aa=off）会被判红',
      !aaUrlOk(liveSrc.replace('!isWeb && liveAntiAliasing(selLike) !== "off"', '!isWeb')));
    const aaHotOk = (s) => s.includes('liveApplied.antiAliasing !== wantAntiAliasing')
      && s.includes('wp.setAntiAliasing(wantAntiAliasing)')
      && s.includes('const wantAntiAliasing = selection.type === "scene" ? liveAntiAliasing(selection) : "off"')
      && s.includes('typeof wp.getAntiAliasingStatus === "function"');
    check('#550 抗锯齿热更：走 __wp.setAntiAliasing，并读渲染页 requested 初始化去重账本',
      aaHotOk(liveSrc));
    check('#550 negative control: 把热更调用摘掉会被判红', !aaHotOk(liveSrc.replace('wp.setAntiAliasing(wantAntiAliasing);', '')));
    const wantKeyBody = liveSrc.slice(liveSrc.indexOf('function layerWantKey('), liveSrc.indexOf('function obtainLayerNode('));
    check('#550 抗锯齿档不进入 layerWantKey（否则热更前会先重载整包）',
      !/"aa:"\s*\+\s*liveAntiAliasing\(selection\)/.test(liveSrc)
        && wantKeyBody.length > 0 && !wantKeyBody.includes('liveAntiAliasing(selection)'));
    {
      const prepMain = readFileSync(join(root, 'src', 'media-prep.js'), 'utf8');
      const prepStage = readFileSync(join(root, 'src', 'media-prep', 'prepare.js'), 'utf8');
      // 探测副本（media-prep 的 probeSel / prepare 的 liveSel）必须带同一格。
      const copiesOk = (text) => (text.match(/sceneAntiAliasing: selection\.sceneAntiAliasing/g) || []).length >= 1;
      check('#550 预热 / 探测的 selection 副本也带 sceneAntiAliasing（领养不重载，漏拷会按 off 跑）',
        copiesOk(prepMain) && copiesOk(prepStage));
      check('#550 negative control: 从副本里删掉这一格会被同一条判据判出',
        !copiesOk(prepMain.replace('sceneAntiAliasing: selection.sceneAntiAliasing,', '')));
    }
    // ── #615 评审：每壁纸 SceneScript 信任授权 → URL / wantKey / 预热副本 ───────────────────
    {
      const trustUrlOk = (s) => s.includes('!isWeb ? "&scriptTrust=" + liveScriptTrustOf(selLike) : ""');
      check('#615 SceneScript 信任档 → 初始 URL：对场景总是追加 scriptTrust（默认 trusted，可覆盖 off / isolated）',
        trustUrlOk(liveSrc));
      check('#615 negative control: 把「只对场景」的门摘掉（web 也追加）⇒ 判据判红',
        !trustUrlOk(liveSrc.replace('!isWeb ? "&scriptTrust="', 'true ? "&scriptTrust="')));
      check('#615 SceneScript 授权进 layerWantKey（切档重建渲染页；createScene 只建场读一次）',
        wantKeyBody.includes('liveScriptTrustOf(selection)') && wantKeyBody.includes('st:"'));
      const prepTrustMain = readFileSync(join(root, 'src', 'media-prep.js'), 'utf8');
      const prepTrustStage = readFileSync(join(root, 'src', 'media-prep', 'prepare.js'), 'utf8');
      check('#615 预热 / 探测的 selection 副本也带 sceneScriptTrust（领养不重载，漏拷会落到引擎默认 off）',
        prepTrustMain.includes('sceneScriptTrust: selection.sceneScriptTrust')
          && prepTrustStage.includes('sceneScriptTrust: selection.sceneScriptTrust'));
      // 行为级：抠出 liveScriptTrustOf 纯函数喂不同 selLike / map（缺键 = trusted 是兼容优先默认）。
      const trustSrc = (liveSrc.match(/function liveScriptTrustOf\(selLike\) \{[\s\S]*?\n\}/) || [''])[0];
      const trustOf = trustSrc
        ? runInNewContext(trustSrc + '\n({ liveScriptTrustOf }).liveScriptTrustOf')
        : null;
      check('#615 每壁纸信任查找：缺键 / 别的 id / 未知值 / 非对象回落 trusted；本壁纸可显式 off / isolated',
        Boolean(trustOf)
          && trustOf({ id: 'w1' }) === 'trusted'
          && trustOf({ id: 'w1', sceneScriptTrust: { w2: 'off' } }) === 'trusted'
          && trustOf({ id: 'w1', sceneScriptTrust: { w1: 'trusted' } }) === 'trusted'
          && trustOf({ id: 'w1', sceneScriptTrust: { w1: 'isolated' } }) === 'isolated'
          && trustOf({ id: 'w1', sceneScriptTrust: { w1: 'off' } }) === 'off'
          && trustOf({ id: 'w1', sceneScriptTrust: { w1: 'trusted-evil' } }) === 'trusted'
          && trustOf({ id: 'w1', sceneScriptTrust: 'trusted' }) === 'trusted'
          && trustOf(null) === 'trusted');
      // 处理器行为：选回 trusted 删键（回默认）；off / isolated 落映射（显式 off 不能被删成默认 trusted）。
      {
        const handlerSrc = readFileSync(join(root, 'src', 'client', 'handlers', 'settings-toggle-handlers.js'), 'utf8');
        const handlerFnSrc = (handlerSrc.match(/function onSceneScriptTrust\(v\) \{[\s\S]*?\n\}/) || [''])[0];
        const runHandler = (v) => {
          const selection = { id: 'w1', sceneScriptTrust: { w1: 'trusted', w2: 'isolated' } };
          const ctx = { selection, setSetting: (k, val) => { ctx.setting = [k, val]; }, syncLayers: () => {}, emit: () => {} };
          if (handlerFnSrc) runInNewContext(handlerFnSrc + '\nonSceneScriptTrust(' + JSON.stringify(v) + ');', ctx);
          return ctx;
        };
        const offRun = runHandler('off');
        const isoRun = runHandler('isolated');
        const trustRun = runHandler('trusted');
        const evilRun = runHandler('evil');
        check('#615 onSceneScriptTrust：off / isolated 存映射，“trusted” 删键回默认，其它壁纸保留，未知值忽略',
          Boolean(handlerFnSrc)
            && offRun.setting && offRun.setting[0] === 'sceneScriptTrust' && offRun.setting[1].w1 === 'off' && offRun.setting[1].w2 === 'isolated'
            && isoRun.setting && isoRun.setting[1].w1 === 'isolated'
            && trustRun.setting && !('w1' in trustRun.setting[1]) && trustRun.setting[1].w2 === 'isolated'
            && evilRun.setting === undefined);
      }
    }
    // #409：场景载荷基址的两支必须分开 —— 宿主媒体源的路由就在 BASE 下（**不带**挂载前缀），
    // 应用源回落是相对路径（**必须**带挂载前缀）。
    const sceneBase = (liveSrc.match(/function resolveSceneMediaBase\(\) \{[\s\S]{0,900}?\n\}/) || [''])[0];
    const sceneBaseOk = (s) => s.includes('hostSceneBase + SCENE_FILES_PATH')
      && s.includes('return apiUrl(SCENE_FILES_PATH);');
    check('#409 场景载荷基址：宿主源直拼路由、应用源回落走 apiUrl',
      sceneBaseOk(sceneBase), sceneBase.replace(/\s+/g, ' ').slice(0, 110));
    check('#409 负对照：应用源回落直拼 origin+路由（不带挂载前缀）会被判红',
      sceneBaseOk(sceneBase)
      && !sceneBaseOk(sceneBase.replace('return apiUrl(SCENE_FILES_PATH);',
        'return (typeof location !== "undefined" && location.origin ? location.origin : "") + SCENE_FILES_PATH;')));
    // #419 附带的两处降级（media-prep）：web 垫底图取原图、live 不可用时走静态图。
    const prep = readFileSync(new URL('../../src/media-prep.js', import.meta.url), 'utf8');
    check('#419 降级：web 的 previewUrl 走 scenePreviewUrl（full=1 原图）',
      prep.includes('selection.previewUrl = (w.type === "scene" || w.type === "web")'));
    // #429 后续：web 且 live 不可用时不再落 isStill（那里的 <img src=sel.url> 会把入口 HTML
    // 当图片），改为走 buildLivePoster —— 档 4 自定义画面 / 档 0 实时帧→作者预览图。
    check('#419 降级：web 且 live 不可用时走 buildLivePoster（不再是裸 iframe / 入口 HTML 的 <img>）',
      prep.includes('if (sel.type === "web") return buildLivePoster(sel);')
        && !prep.includes('|| (sel.type === "web" && !isLive)'));
    const webStaysOnPoster = (src) => src.includes('if (sel.type === "web") return buildLivePoster(sel);')
      && !src.includes('sel.type === "web" && !isLive');
    check('#419 负对照：把 web 加回 isStill（哪怕 poster 行还在）⇒ 同一条判据为假',
      !webStaysOnPoster(prep.replace('const isStill =', 'const isStill = (sel.type === "web" && !isLive) ||')));

    // 行为级（结构判据看不出"远程才剥、本机不剥"）：把两个纯函数抠进 vm，各喂一遍环境。
    // 抽取面 = originIsRemoteHttp … webLiveSrcFor（到 liveRenderUrl 之前），不含 selection 读取。
    {
      const from = liveSrc.indexOf('function originIsRemoteHttp(origin) {');
      const to = liveSrc.indexOf('function liveRenderUrl(');
      const fns = from >= 0 && to > from ? liveSrc.slice(from, to) : '';
      const load = (pageOrigin, text) => runInNewContext(
        text + '\n({ webLiveSrcFor, remoteLoopbackPath });',
        { location: { origin: pageOrigin }, URL, apiUrl: (p) => '/MOUNT' + p });
      const LOOPBACK = 'http://127.0.0.1:52341/wallpaper-engine/scene-files/tok/index.html';
      const REMOTE_PAGE = 'http://10.0.0.5:8080';
      const ok = (() => {
        if (!fns) return false;
        const remote = load(REMOTE_PAGE, fns);
        const local = load('http://127.0.0.1:65415', fns);
        return remote.webLiveSrcFor(LOOPBACK) === '/MOUNT/wallpaper-engine/scene-files/tok/index.html'
          && local.webLiveSrcFor(LOOPBACK) === LOOPBACK
          && remote.webLiveSrcFor('https://cdn.example.com/a/index.html') === 'https://cdn.example.com/a/index.html'
          && remote.webLiveSrcFor('/wallpaper-engine/scene-files/t/i.html') === '/MOUNT/wallpaper-engine/scene-files/t/i.html'
          && remote.remoteLoopbackPath('http://localhost:9/x') === '/x'
          && remote.remoteLoopbackPath('https://10.0.0.5:9/x') === '';
      })();
      check('#419 行为：远程页面剥 loopback（补挂载前缀）、本机与公网绝对 URL 原样', ok, fns ? '' : '抠不到函数');
      // 负对照：把剥离分支短路掉（= 回到 #419 的病因），同一组断言必须为假。
      const broken = load(REMOTE_PAGE, fns.replace('if (remoteRel) return apiUrl(remoteRel);', 'if (false && remoteRel) return apiUrl(remoteRel);'));
      check('#419 负对照：短路剥离分支后（原病因）行为判据变假',
        broken.webLiveSrcFor(LOOPBACK) === LOOPBACK
        && broken.webLiveSrcFor(LOOPBACK) !== '/MOUNT/wallpaper-engine/scene-files/tok/index.html');
    }
  }
}
