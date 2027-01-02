/**
 * 渲染页运行时兜底检查：旧装配错误、首帧失败、看门狗、释放/恢复、挂死 load 的可见兜底。
 *
 * 从 test/verify-scene-live.mjs 原样搬出（仅包装为 async 工具并注入 check/pageJs/pageDir）；
 * 断言顺序、计时器替身与负对照保持不变。
 */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';

export async function runRendererPageRuntimeChecks({ check, pageJs, pageDir }) {
  {
    const loads = [];
    const frames = new Set();
    const frameClasses = new Set();
    // 计时器一律由本用例托管：装配看门狗是「load() 挂死」的唯一落点，真实等 30s 没法测，
    // 把回调抓在手里就能确定性地模拟「到点了，装配还是没落定」。
    const timers = [];
    const setTimeoutStub = (fn, ms) => { timers.push({ fn, ms, canceled: false }); return timers.length - 1; };
    const clearTimeoutStub = (id) => { if (timers[id]) timers[id].canceled = true; };
    const latestWatchdog = () => timers.filter((t) => t.ms === 30000).pop();
    let onError;
    let releases = 0;
    const inst = {
      load: () => new Promise((resolve, reject) => { loads.push({ resolve, reject }); }),
      on: (_event, handler) => { onError = handler; },
      release: () => { releases++; },
      restore() {},
      setVolume() {},
    };
    const window = {
      addEventListener() {},
      frameElement: { classList: { add: (name) => frameClasses.add(name), remove: (name) => frameClasses.delete(name) } },
    };
    const host = { appendChild: (frame) => frames.add(frame) };
    runInNewContext(pageJs.replaceAll('import.meta.url', JSON.stringify(pathToFileURL(join(pageDir, 'renderer.js')).href)), {
      WebWallGL: { createScene: () => inst, httpSource: (url) => url },
      location: { search: '?src=first&mediaBase=http://fixture', href: 'http://fixture/' },
      document: {
        getElementById: () => host,
        addEventListener() {},
        createElement: () => ({
          setAttribute() {},
          addEventListener(_name, listener) { this.onLoad = listener; },
          remove() { frames.delete(this); },
        }),
      },
      MutationObserver: class { observe() {} },
      URL, URLSearchParams, window, setTimeout: setTimeoutStub, clearTimeout: clearTimeoutStub,
    });
    const settle = () => new Promise((resolve) => { setImmediate(resolve); });
    window.__wp.setWallpaper({ src: 'second' });
    onError(new Error('old canvas emitted while replacing its source'));
    loads[0].reject(new Error('obsolete load'));
    await settle();
    check('obsolete renderer errors leave the current scene in place', frames.size === 0 && releases === 0);
    check('当前装配的 loadError 在失败前为空（旧壁纸的拒绝不污染新装配）',
      window.__wp.getState().loadError === null, String(window.__wp.getState().loadError));
    loads[1].reject(new Error('first frame timed out'));
    await settle();
    const firstFallback = [...frames][0];
    check('promise-only first-frame failure mounts one fallback',
      frames.size === 1 && releases === 1 && firstFallback?.src.endsWith('/default-wallpaper/index.html'));
    check('装配失败通过 getState().loadError 暴露给父看护（不再只写诊断）',
      window.__wp.getState().loadError === 'first frame timed out',
      String(window.__wp.getState().loadError));
    check('loading fallback leaves the host poster visible', frameClasses.size === 0);
    firstFallback?.onLoad();
    check('loaded fallback is revealed on the outer frame', frameClasses.has('we-live-fallback-ready'));
    window.__wp.setWallpaper({ src: 'third' });
    firstFallback?.onLoad();
    check('a new scene clears the old fallback class and ignores its late load event',
      frameClasses.size === 0 && frames.size === 0);
    loads[2].resolve();
    await settle();
    check('a settled load disarms the hang watchdog (no bogus fallback later)',
      latestWatchdog()?.canceled === true);
    check('重建成功会清掉上一轮的 loadError（否则旧失败会误降级新场景）',
      window.__wp.getState().loadError === null, String(window.__wp.getState().loadError));
    onError(new Error('engine emitted an error after mount'));
    check('runtime engine error still mounts a fallback', frames.size === 1 && releases === 2);
    check('运行期 error 也进入 getState().loadError',
      window.__wp.getState().loadError === 'engine emitted an error after mount',
      String(window.__wp.getState().loadError));
    window.__wp.setWallpaper({ src: 'fourth' });
    const releasedWatchdog = latestWatchdog();
    window.__wp.release();
    check('a released renderer disarms its pending hang watchdog', releasedWatchdog?.canceled === true);
    loads[3].reject(new Error('released load'));
    await settle();
    check('released renderer load cannot mount a fallback', frames.size === 0 && releases === 3);
    window.__wp.restore();
    onError(new Error('restore failed'));
    const restoredFallback = [...frames][0];
    check('restored renderer still reports runtime failures', frames.size === 1 && releases === 4);
    window.__wp.release();
    restoredFallback?.onLoad();
    check('fallback loaded after release stays hidden', frameClasses.size === 0);
    // 引擎挂死（load() 既不 resolve 也不 reject）：装配失败没有落点 —— loadSettled 一直
    // false、error 全被吞，用户只剩宿主的占位图。看门狗必须把它落成一次可见的兜底。
    window.__wp.setWallpaper({ src: 'fifth' });
    const hangWatchdog = latestWatchdog();
    const releasesBeforeHang = releases;
    hangWatchdog?.fn();
    await settle();
    check('a hung load() still mounts the fallback when the watchdog fires',
      frames.size === 1 && releases === releasesBeforeHang + 1,
      'frames=' + frames.size + ' releases=' + releases);
  }
}
