/**
 * #416/#578 媒体帧同步计时与音频桥行为检查。
 *
 * 从 test/verify-scene-live.mjs 原样搬出（仅改为 async 工具函数并注入 check/root）；
 * 负对照、计数口径与断言顺序保持不变。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

export async function runMediaFrameTimingChecks({ check, root }) {
  // ── #416 行为面：真跑一遍定时回调，数每秒请求数（静态判据证明不了「到底发了几次」）──
  // 口径：一个 tick = 50ms。播放中 100 tick = 5s ⇒ 频谱 100 次（20Hz）、Now Playing 5 次（1Hz）；
  // 隐藏 / 暂停 ⇒ 0 次；宿主 running=false ⇒ 首拍之后按 1Hz 降频（5s 内个位数）。
  {
    const mediaFrameSrc = readFileSync(join(root, 'src', 'client', 'media-frame.js'), 'utf8');
    const bootMedia = (opts = {}) => {
      const state = { playing: true, hostRunning: true, ...opts };
      const calls = [];
      const bridgeCalls = [];
      const spectrumWaiters = [];
      let tick = null;
      const frame = {
        isConnected: true,
        contentWindow: {
          __wp: {
            setAudioBridge(fn) { bridgeCalls.push(fn); },
            setMedia() {},
            setMediaControl() {},
          },
          __scene: { layers: opts.layers || [] },
        },
      };
      const selection = {
        audioSource: 'auto',
        mediaIntegration: opts.mediaIntegration !== false,
        playbackMode: opts.playbackMode || 'interactive',
        sceneLiveActive: true,
      };
      const sandbox = {
        document: { hidden: false, body: {} },
        window: { devicePixelRatio: 1 },
        performance: { now: () => 0 },
        AbortSignal,
        setInterval: (fn) => { tick = fn; return 1; },
        clearInterval: () => {},
        // 媒体同步已改成自调度 setTimeout（暂停 1s / 播放 50ms / 背景 Now Playing 1s）：把这两个周期的回调记为 tick。
        setTimeout: (fn, ms) => { if (ms === 50 || ms === 1000) tick = fn; return 1; },
        clearTimeout: () => {},
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {},
        selection,
        isEffectivelyPlaying: () => state.playing,
        apiJson: (path, o) => {
          calls.push({ path, opts: o });
          if (opts.deferSpectrum && path === '/audio-spectrum') {
            return new Promise((resolve) => {
              spectrumWaiters.push(() => resolve({
                ok: true, status: 200, data: { ok: true, running: state.hostRunning, bands: [1, 2, 3] },
              }));
            });
          }
          return Promise.resolve({ ok: true, status: 200, data: { ok: true, running: state.hostRunning, bands: [1, 2, 3] } });
        },
        apiFetch: async () => ({ ok: true }),
        apiPostJson: async () => ({ ok: true }),
        syncMediaControl: () => {},
        reportClientDiag: () => {},
        liveWatch: opts.deferSpectrum ? { frame } : null,
      };
      const api = runInNewContext(mediaFrameSrc + '\n;({ startMediaSync, restartMediaSyncForLiveFrame });', sandbox, { filename: 'media-frame.js' });
      if (opts.start !== false) api.startMediaSync(frame);
      return {
        calls,
        bridgeCalls,
        hasTimer: () => typeof tick === 'function',
        setHidden(v) { sandbox.document.hidden = v; },
        setPlaying(v) { state.playing = v; },
        setHostRunning(v) { state.hostRunning = v; },
        setPlaybackMode(v) { selection.playbackMode = v; },
        restart() { api.restartMediaSyncForLiveFrame(); },
        pendingSpectrum() { return spectrumWaiters.length; },
        resolveSpectrum() { const resolve = spectrumWaiters.shift(); if (resolve) resolve(); return Boolean(resolve); },
        async ticks(n) {
          for (let i = 0; i < n; i += 1) { tick(); await new Promise((r) => { setImmediate(r); }); }
        },
      };
    };
    const count = (h, path) => h.calls.filter((c) => c.path === path).length;
    const baseline = bootMedia();
    await baseline.ticks(100);
    check('播放中频谱 ≈20 次/秒、Now Playing 1 次/秒（#416 基线）',
      count(baseline, '/audio-spectrum') === 100 && count(baseline, '/now-playing') === 5,
      'spectrum=' + count(baseline, '/audio-spectrum') + ' nowPlaying=' + count(baseline, '/now-playing'));
    check('频谱请求带 2s 超时看门狗（signal 在 init 里）',
      Boolean(baseline.calls[0] && baseline.calls[0].opts && baseline.calls[0].opts.signal));
    const hiddenCase = bootMedia();
    hiddenCase.setHidden(true);
    await hiddenCase.ticks(100);
    const pausedCase = bootMedia({ playing: false });
    await pausedCase.ticks(100);
    check('页面隐藏 / 壁纸暂停时频谱请求为 0（#416 主判据：不再给 media-bridge 续命）',
      count(hiddenCase, '/audio-spectrum') === 0 && count(pausedCase, '/audio-spectrum') === 0,
      'hidden=' + count(hiddenCase, '/audio-spectrum') + ' paused=' + count(pausedCase, '/audio-spectrum'));
    const degraded = bootMedia({ hostRunning: false });
    await degraded.ticks(100);
    const degradedCount = count(degraded, '/audio-spectrum');
    check('宿主 running=false 时频谱退到 1Hz（5s 内个位数，不是 100 次）',
      degradedCount >= 4 && degradedCount <= 7, 'spectrum=' + degradedCount);
    check('宿主 running=false 时不装音频桥（保持原负向语义：桥调用全为 null）',
      degraded.bridgeCalls.length > 0 && degraded.bridgeCalls.every((fn) => fn === null),
      'bridge=' + degraded.bridgeCalls.map((fn) => (fn === null ? 'null' : 'fn')).join(','));

    // #578 背景模式：不拉 /audio-spectrum、不装音频桥，只保留 1Hz Now Playing。
    const bgCase = bootMedia({ playbackMode: 'background' });
    await bgCase.ticks(100);
    check('#578 背景模式：0 次 /audio-spectrum、音频桥保持 null、Now Playing 元数据照常轮询',
      count(bgCase, '/audio-spectrum') === 0
        && count(bgCase, '/now-playing') === 100
        && bgCase.bridgeCalls.length > 0 && bgCase.bridgeCalls.every((fn) => fn === null),
      'spectrum=' + count(bgCase, '/audio-spectrum') + ' nowPlaying=' + count(bgCase, '/now-playing')
        + ' bridge=' + bgCase.bridgeCalls.map((fn) => (fn === null ? 'null' : 'fn')).join(','));
    const quietCase = bootMedia({ playbackMode: 'background', mediaIntegration: false });
    check('#578 背景模式且媒体集成关闭：不创建定时器/不轮询',
      !quietCase.hasTimer() && quietCase.calls.length === 0,
      'timer=' + quietCase.hasTimer() + ' calls=' + quietCase.calls.length);
    const audioLayer = {
      image: 'composelayer_0', visible: true, visibleSelf: true,
      effects: [{ file: 'Simple_Audio_Bars_01' }],
    };
    const layerCase = bootMedia({ playbackMode: 'interactive', hostRunning: false, layers: [audioLayer] });
    await layerCase.ticks(2);
    const hiddenWhileInteractive = audioLayer.visible === false;
    layerCase.setPlaybackMode('background');
    await layerCase.ticks(1);
    check('#578 背景模式恢复此前因宿主 running=false 被收起的音频反应层（模拟频谱照常可见）',
      hiddenWhileInteractive && audioLayer.visible === true && audioLayer.visibleSelf === true,
      'hidden=' + hiddenWhileInteractive + ' visible=' + audioLayer.visible + '/' + audioLayer.visibleSelf);

    // #578 运行时切换：interactive→background 立即停频谱并卸桥；切回 interactive 重新启动。
    const dynamic = bootMedia({ playbackMode: 'interactive' });
    await dynamic.ticks(10);
    const beforeSpectrum = count(dynamic, '/audio-spectrum');
    const bridgedBefore = dynamic.bridgeCalls.some((fn) => typeof fn === 'function');
    dynamic.setPlaybackMode('background');
    await dynamic.ticks(1);
    const afterBackground = count(dynamic, '/audio-spectrum');
    check('#578 interactive→background：立即不再发 /audio-spectrum，音频桥置 null',
      bridgedBefore && afterBackground === beforeSpectrum
        && dynamic.bridgeCalls[dynamic.bridgeCalls.length - 1] === null,
      'spectrum=' + beforeSpectrum + '→' + afterBackground + ' lastBridge=' + dynamic.bridgeCalls[dynamic.bridgeCalls.length - 1]);
    dynamic.setPlaybackMode('interactive');
    await dynamic.ticks(3);
    const afterInteractive = count(dynamic, '/audio-spectrum');
    check('#578 background→interactive：频谱轮询恢复，音频桥重新安装',
      afterInteractive > afterBackground
        && typeof dynamic.bridgeCalls[dynamic.bridgeCalls.length - 1] === 'function',
      'spectrum=' + afterBackground + '→' + afterInteractive);

    // 审查回归（PR #583）：旧代次的 /audio-spectrum 响应在切到 background 后才返回，
    // 不得再写状态/重装桥；旧 finally 也不得清掉新代次正在进行的请求的 busy。
    const stale = bootMedia({ deferSpectrum: true, playbackMode: 'interactive' });
    await stale.ticks(1);
    const staleFirstPending = stale.pendingSpectrum();
    stale.setPlaybackMode('background');
    stale.restart();
    await stale.ticks(1);
    const spectrumBeforeStaleResolve = count(stale, '/audio-spectrum');
    stale.resolveSpectrum();
    await new Promise((r) => { setImmediate(r); });
    await new Promise((r) => { setImmediate(r); });
    check('#583 review：background 重启后到达的旧频谱响应不得重新安装音频桥',
      staleFirstPending === 1 && spectrumBeforeStaleResolve === 1
        && stale.bridgeCalls.length > 0 && stale.bridgeCalls.every((fn) => fn === null),
      'pending=' + staleFirstPending + ' spectrum=' + spectrumBeforeStaleResolve
        + ' bridge=' + stale.bridgeCalls.map((fn) => (fn === null ? 'null' : 'fn')).join(','));
    // 旧 finally 的 busy 守卫：background→interactive 新请求 B 在途时，resolve 旧的 A；
    // 如果 A 的 finally 把模块级 busy 清成 false，下一 tick 会错误地再发 C。
    stale.setPlaybackMode('interactive');
    stale.restart();
    await stale.ticks(1);
    const afterNewRequest = count(stale, '/audio-spectrum');
    await stale.ticks(1);
    check('#583 review：旧频谱请求的 finally 不会清掉新代次的 mediaFetchBusy',
      afterNewRequest === 2 && count(stale, '/audio-spectrum') === 2 && stale.pendingSpectrum() === 1,
      'newReq=' + afterNewRequest + ' afterTick=' + count(stale, '/audio-spectrum')
        + ' pending=' + stale.pendingSpectrum());
    stale.resolveSpectrum();
    await new Promise((r) => { setImmediate(r); });
    await new Promise((r) => { setImmediate(r); });
    check('#583 review：新代次的频谱响应仍能正常安装音频桥',
      typeof stale.bridgeCalls[stale.bridgeCalls.length - 1] === 'function');
  }
}
