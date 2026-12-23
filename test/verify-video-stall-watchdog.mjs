// verify-video-stall-watchdog.mjs —— 原生视频"标志仍在播、解码器却不前进"的看门狗。
//
// 直接执行 src/client/audio-playback.js 的函数与看门狗状态机。覆盖：
//   · 3 秒无 currentTime/已呈现帧进展 → load() 重启并恢复原位置；
//   · 正常前进、隐藏、暂停、让路、readyState 不足、收到 error 时都不误重启；
//   · 多次再停滞按 5s/15s 退避，最多 3 次；连续稳定播放 15s 后才清零重试历史；
//   · 耗尽后用户点「播放」可重置额度；currentTime 微抖不算进展；IDLE 贴缓冲末端仍能识别停滞；
//   · 元素被移除后停表并清状态。
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../src/client/audio-playback.js', import.meta.url), 'utf8');
const CLIENT = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8');
const HANDLERS = readFileSync(new URL('../src/client/handlers/playback-handlers.js', import.meta.url), 'utf8');
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + detail : ''));
}

check('看门狗常量与三次上限存在',
  /const VIDEO_STALL_AFTER_MS = 3000;/.test(SRC)
  && /const VIDEO_STALL_RETRY_BACKOFF_MS = \[5000, 15000\];/.test(SRC)
  && /const VIDEO_STALL_MAX_ATTEMPTS = 3;/.test(SRC)
  && /const VIDEO_STALL_STABLE_MS = 15000;/.test(SRC));
check('applyVideoPlayback 每次都会重新武装（已观察元素也走）',
  /if \(video\.dataset\.weStateWatched === "1"\) \{ armVideoStallWatch\(video\); return; \}/.test(CLIENT));
check('首次挂载 watchVideoState 的末段也会武装看门狗（删掉首次 arm 调用必红）',
  (CLIENT.match(/armVideoStallWatch\(video\)/g) || []).length >= 2
  && /armVideoStallWatch\(video\);\s*\n\s*\}\s*\n\s*\/\/ 应用期望的播放态/.test(CLIENT));
check('恢复动作是 load() 并沿用既有播放入口',
  /try \{ video\.load\(\); \}/.test(SRC) && /try \{ applyVideoPlayback\(video\); \}/.test(SRC));
check('仅在当前确实应播且前台可见时计时',
  /document\.hidden === true/.test(SRC) && /isEffectivelyPlaying\(\)/.test(SRC)
  && /Number\(video\.readyState\) >= 2/.test(SRC) && /video\.seeking === true/.test(SRC)
  && /function videoHasBufferedAhead\(/.test(SRC)
  && /if \(!videoHasBufferedAhead\(video\) && !videoStallIdleAtBufferEdge\(video\)\) return false;/.test(SRC));
check('load 后的 loadedmetadata 会恢复停滞前的时间点（并避开片尾）',
  /const at = st\.resumeAt;/.test(CLIENT) && /video\.currentTime = dur > 0/.test(CLIENT));
check('耗尽态会让播放状态回写为未在播放并显示可操作提示',
  /videoStallRecoveryExhausted\(video\)/.test(CLIENT)
  && /!video\.paused && !video\.ended && !video\.error && !stallExhausted/.test(CLIENT)
  && CLIENT.includes('视频长时间没有新画面，自动恢复已停止，请点击「播放」重试'));

// 将编译产物里的 syncVideoState 原文放进最小作用域，验证耗尽态对 UI 的真实输出。
const syncVideoStateSource = CLIENT.match(/function syncVideoState\(video\) \{[\s\S]*?\n\}/)?.[0];
if (!syncVideoStateSource) throw new Error('syncVideoState not found in built client');
function viewVideoState(exhausted, extra = {}) {
  const selection = { videoPlaying: false, videoError: 'stale' };
  let emitted = 0;
  const scope = {
    selection,
    videoStallRecoveryExhausted: () => exhausted,
    videoPlaybackError: () => '',
    playRefusalBlocks: () => false,
    weT: (text) => text,
    setTransient: (key, value) => { selection[key] = value; },
    emit: () => { emitted += 1; },
  };
  const syncVideoState = new Function('__scope',
    'with (__scope) { ' + syncVideoStateSource + '\n;return syncVideoState; }')(scope);
  syncVideoState({ paused: false, ended: false, error: null, ...extra });
  return { selection, emitted };
}
{
  const exhaustedView = viewVideoState(true);
  check('耗尽态 UI 不再显示播放中，并显示「点击播放重试」提示',
    exhaustedView.selection.videoPlaying === false
    && exhaustedView.selection.videoError.includes('自动恢复已停止，请点击「播放」重试')
    && exhaustedView.emitted === 1, JSON.stringify(exhaustedView.selection));
  const normalView = viewVideoState(false);
  check('未耗尽时仍按元素真实 paused 状态显示播放中',
    normalView.selection.videoPlaying === true && normalView.selection.videoError === ''
    && normalView.emitted === 1, JSON.stringify(normalView.selection));
}

const API = ['armVideoStallWatch', 'videoStallStates', 'applyVideoPlayback',
  'resetVideoStallRecovery', 'videoStallRecoveryExhausted'];
function makeHarness({ layerAware = false } = {}) {
  const clock = { t: 1_000_000 };
  let seq = 0;
  const timers = new Map();
  const logs = [];
  let effectivelyPlaying = true;
  let activeVideo = null;
  const syncCalls = [];
  const document = {
    hidden: false,
    ...(layerAware ? { getElementById: (id) => (id === 'layer'
      ? { contains: (v) => v === activeVideo } : null) } : {}),
  };
  const window = {
    setTimeout(fn, ms) {
      const id = ++seq;
      timers.set(id, { id, fn, due: clock.t + ms, ms });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
  };
  const scope = {
    window, document, Date: { now: () => clock.t },
    ...(layerAware ? { LAYER_ID: 'layer' } : {}),
    isEffectivelyPlaying: () => effectivelyPlaying,
    weAudioVolume: () => 0,
    playRefusalBlocks: () => false,
    syncVideoState: (video) => { syncCalls.push(video); },
    liveLog: (event, msg) => { logs.push({ event, msg }); },
  };
  const api = new Function('__scope',
    'with (__scope) { ' + SRC + '\n;return { ' + API.join(', ') + ' }; }')(scope);
  // 真正的 watchVideoState 在客户端正文；这里只替身它调用已在正文中验证过接线的武装入口。
  scope.watchVideoState = (video) => api.armVideoStallWatch(video);

  function advance(ms = 1000) {
    clock.t += ms;
    let guard = 0;
    for (;;) {
      const due = Array.from(timers.values()).filter((t) => t.due <= clock.t).sort((a, b) => a.due - b.due || a.id - b.id)[0];
      if (!due) break;
      timers.delete(due.id);
      due.fn();
      if (++guard > 10000) throw new Error('timer loop');
    }
  }
  function video(over = {}) {
    const listeners = {};
    const v = {
      tagName: 'VIDEO', dataset: {}, isConnected: true, paused: false, ended: false,
      error: null, seeking: false, readyState: 2, currentTime: 10, duration: 20,
      totalFrames: 100, _loadCount: 0, _playCount: 0, _pauseCount: 0, _listeners: listeners,
      _bufferedEnd: null,
      buffered: { length: 1, end() { return v._bufferedEnd === null ? v.currentTime + 10 : v._bufferedEnd; } },
      getVideoPlaybackQuality() { return { totalVideoFrames: this.totalFrames }; },
      addEventListener(t, fn) { (listeners[t] || (listeners[t] = [])).push(fn); },
      removeEventListener(t, fn) {
        const a = listeners[t] || [];
        const i = a.indexOf(fn);
        if (i >= 0) a.splice(i, 1);
      },
      _fire(t) { for (const fn of (listeners[t] || []).slice()) fn({ type: t }); },
      load() {
        this._loadCount += 1;
        this.paused = true;
        this.currentTime = 0;
        this.totalFrames = 0;
        this.readyState = 2;
      },
      play() { this._playCount += 1; this.paused = false; return Promise.resolve(); },
      pause() { this._pauseCount += 1; this.paused = true; },
      ...over,
    };
    return v;
  }
  return {
    api, clock, timers, logs, syncCalls, video, advance, document,
    setActive(v) { activeVideo = v; },
    setPlaying(v) { effectivelyPlaying = v; },
    get playing() { return effectivelyPlaying; },
    state(v) { return api.videoStallStates.get(v) || null; },
  };
}

{
  const h = makeHarness({ layerAware: true });
  const outgoing = h.video({ currentTime: 4, totalFrames: 20 });
  h.setActive({});
  h.api.applyVideoPlayback(outgoing);
  for (let i = 0; i < 10; i += 1) h.advance(1000);
  check('已退场但还挂在 DOM 的旧视频不属于当前层，看门狗不碰它', outgoing._loadCount === 0);

  const h2 = makeHarness({ layerAware: true });
  const current = h2.video();
  h2.setActive(current);
  h2.api.applyVideoPlayback(current);
  h2.setActive(null);
  for (let i = 0; i < 10; i += 1) h2.advance(1000);
  check('当前壁纸层尚不可见/未接上时不重启', current._loadCount === 0);
  h2.setActive(current);
  h2.api.applyVideoPlayback(current);
  h2.advance(1000); h2.advance(1000); h2.advance(1000);
  check('当前层重新可见后仍按同一套观察窗恢复', current._loadCount === 1);
}

{
  const h = makeHarness();
  const v = h.video();
  h.api.applyVideoPlayback(v);
  for (let i = 0; i < 3; i += 1) {
    v.currentTime += 0.001; // 帧数没动：不把浮点时间微抖当成已经恢复出帧
    h.advance(1000);
  }
  check('仅有 currentTime 微抖、帧数不增长也不算进展并恢复', v._loadCount === 1, 'load=' + v._loadCount);
}

{
  const h = makeHarness();
  const v = h.video();
  h.api.applyVideoPlayback(v);
  h.advance(1000);
  h.advance(1000);
  check('前两秒无进展不重启（先观察，不误判短暂抖动）', v._loadCount === 0);
  h.advance(1000);
  check('连续三秒 currentTime 与帧数都不动 → load() 重启一次', v._loadCount === 1 && v._playCount === 1,
    'load=' + v._loadCount + ' play=' + v._playCount);
  check('重启记住停滞前位置，供 loadedmetadata 恢复', h.state(v) && Math.abs(h.state(v).resumeAt - 10) < 0.001,
    'resumeAt=' + (h.state(v) && h.state(v).resumeAt));
  check('恢复留下诊断事件', h.logs.some((l) => l.event === 'video-resume' && /load\(\) restart/.test(l.msg)),
    JSON.stringify(h.logs.map((l) => l.msg)));
}

{
  const h = makeHarness();
  const v = h.video();
  h.api.applyVideoPlayback(v);
  for (let i = 0; i < 30; i += 1) {
    v.currentTime += 0.25;
    v.totalFrames += 5;
    h.advance(1000);
  }
  check('正常前进时永不重启', v._loadCount === 0 && v._playCount === 0);
  const before = v.currentTime;
  for (let i = 0; i < 20; i += 1) { v.currentTime += 0.25; h.advance(1000); }
  check('仅靠 currentTime 前进（质量统计缺失）也算进展', v._loadCount === 0 && v.currentTime > before);
}

{
  const h = makeHarness();
  const v = h.video();
  h.api.applyVideoPlayback(v);
  // 正常欠载：paused=false、readyState=2、currentTime 停住，但前方已没有缓冲数据。
  // 这正是浏览器的 buffering，而不是解码器假播放；不能 load() 把已有缓冲丢掉。
  v._bufferedEnd = v.currentTime;
  for (let i = 0; i < 12; i += 1) h.advance(1000);
  check('正常缓冲欠载（前方无数据）连续 12 秒不触发 load()', v._loadCount === 0, 'load=' + v._loadCount);
  // 数据又重新可用：前方有缓冲后，仍须连续 3 秒无进展才恢复（不能接着欠载前计时）。
  v._bufferedEnd = v.currentTime + 8;
  h.api.applyVideoPlayback(v);
  h.advance(1000); h.advance(1000);
  check('恢复前瞻缓冲后前两秒仍不重启', v._loadCount === 0, 'load=' + v._loadCount);
  h.advance(1000);
  check('前瞻缓冲存在但连续三秒无帧进展 → 仍能识别真正的假播放并恢复', v._loadCount === 1, 'load=' + v._loadCount);
}

{
  const h = makeHarness();
  const v = h.video();
  h.api.applyVideoPlayback(v);
  // 隐藏、让路都会让 isEffectivelyPlaying 为假；这里从判定函数和真实 visibility 两个方向各测一次。
  h.setPlaying(false);
  for (let i = 0; i < 30; i += 1) h.advance(1000);
  check('后台/让路/暂停判定为不应播时不重启', v._loadCount === 0, 'load=' + v._loadCount);
  h.setPlaying(true);
  h.document.hidden = true;
  for (let i = 0; i < 10; i += 1) h.advance(1000);
  check('document.hidden 时同样不重启', v._loadCount === 0);
  h.document.hidden = false;
  h.api.applyVideoPlayback(v);
  h.advance(1000); h.advance(1000); h.advance(1000);
  check('回到应播后仍需重新连续观察三秒才重启', v._loadCount === 1 && v.paused === false);
}

{
  const h = makeHarness();
  const v = h.video();
  h.api.applyVideoPlayback(v);
  h.advance(1000); // 已验证基线在 T0，若后台计时被冻结，旧基线会早于实际时间三秒以上
  h.setPlaying(false);
  h.api.applyVideoPlayback(v);
  check('进入后台的同步路径立即清观察窗（不依赖定时器在那段时间还能跑）',
    h.state(v) && h.state(v).lastTime === null && h.state(v).lastProgressAt === 0);
  h.setPlaying(true);
  h.api.applyVideoPlayback(v);
  h.advance(60000); // 浏览器把后台定时器冻住，回来才补一拍：这一拍只重建基线，不立刻重载
  check('后台冻结很久后回来的第一拍不误判为停滞', v._loadCount === 0);
  h.advance(1000); h.advance(1000); h.advance(1000);
  check('回来重新观察满三秒仍无进展才恢复', v._loadCount === 1);
}

{
  const h = makeHarness();
  const v = h.video({ paused: true });
  h.setPlaying(false);
  h.api.applyVideoPlayback(v);
  for (let i = 0; i < 20; i += 1) h.advance(1000);
  check('意图暂停（paused=true）不算停滞', v._loadCount === 0);
  h.setPlaying(true);
  v.paused = false;
  h.api.applyVideoPlayback(v);
  h.advance(1000); h.advance(1000); h.advance(1000); h.advance(1000);
  check('恢复播放后出现假播放态仍被看门狗兜住', v._loadCount === 0 || v._loadCount === 1 ? v._loadCount === 1 : false,
    'load=' + v._loadCount);

  const h2 = makeHarness();
  const v2 = h2.video({ readyState: 1 });
  h2.api.applyVideoPlayback(v2);
  for (let i = 0; i < 20; i += 1) h2.advance(1000);
  check('还没拿到当前帧（readyState<2）不按停滞处理', v2._loadCount === 0);
  v2.readyState = 2;
  v2.paused = false;
  h2.advance(1000); h2.advance(1000); h2.advance(1000); h2.advance(1000);
  check('等画面到手后开始新观察，三秒不动才重启', v2._loadCount === 1);
}

{
  const h = makeHarness();
  const v = h.video({ ended: true, paused: true });
  h.api.applyVideoPlayback(v);
  for (let i = 0; i < 10; i += 1) h.advance(1000);
  check('ended=true 不触发看门狗', v._loadCount === 0);
  const h2 = makeHarness();
  const v2 = h2.video({ error: { code: 3 } });
  h2.api.applyVideoPlayback(v2);
  for (let i = 0; i < 10; i += 1) h2.advance(1000);
  check('已有 error 不覆盖原错误语义、不自动 load', v2._loadCount === 0);
  const h3 = makeHarness();
  const v3 = h3.video({ seeking: true });
  h3.api.applyVideoPlayback(v3);
  for (let i = 0; i < 10; i += 1) h3.advance(1000);
  check('seeking 期间不判定停滞', v3._loadCount === 0);
  v3.seeking = false;
  h3.advance(1000); h3.advance(1000); h3.advance(1000); h3.advance(1000);
  check('seek 结束后重新观察，仍不动会恢复', v3._loadCount === 1);
}

{
  const h = makeHarness();
  const v = h.video();
  h.api.applyVideoPlayback(v);
  const syncBefore = h.syncCalls.length;
  const loadTimes = [];
  let seenLoads = 0;
  for (let i = 0; i < 90; i += 1) {
    h.advance(1000);
    while (seenLoads < v._loadCount) { loadTimes.push(h.clock.t); seenLoads += 1; }
  }
  check('反复无进展按退避重试：最多 3 次', v._loadCount === 3, 'load=' + v._loadCount);
  check('第二次与第三次分别等待 5s、15s 退避', loadTimes[1] - loadTimes[0] >= 5000
    && loadTimes[2] - loadTimes[1] >= 15000,
  'gaps=' + loadTimes.slice(1).map((t, i) => t - loadTimes[i]).join(','));
  check('达到上限后停止自动重试，不会形成重载死循环', v._loadCount === 3
    && h.logs.filter((l) => /auto recovery stopped/.test(l.msg)).length === 1);
  check('耗尽时通知播放状态刷新，标记可供 UI 读取',
    h.api.videoStallRecoveryExhausted(v) && h.syncCalls.length === syncBefore + 1,
    'syncCalls=' + h.syncCalls.length + ' before=' + syncBefore);
  check('点「播放」旁的入口会重置耗尽状态 / 观察窗并重新获得一轮恢复额度',
    h.api.resetVideoStallRecovery(v) && !h.api.videoStallRecoveryExhausted(v)
    && h.state(v).attempts === 0 && h.state(v).nextRetryAt === 0
    && h.state(v).lastTime === null && h.state(v).lastProgressAt === 0);
  for (let i = 0; i < 4; i += 1) h.advance(1000);
  check('手动重试后仍持续停滞时，约 3 秒观察后会再次 load()', v._loadCount === 4, 'load=' + v._loadCount);
}

{
  const h = makeHarness();
  const v = h.video();
  h.api.applyVideoPlayback(v);
  for (let i = 0; i < 40; i += 1) h.advance(1000);
  const syncBefore = h.syncCalls.length;
  check('持续停滞会让看门狗进入耗尽态', h.api.videoStallRecoveryExhausted(v) && v._loadCount === 3);
  v.currentTime += 0.5;
  v.totalFrames += 10;
  h.advance(1000);
  check('耗尽后画面自行恢复：状态与提示复位，且不额外 load',
    !h.api.videoStallRecoveryExhausted(v) && h.syncCalls.length === syncBefore + 1 && v._loadCount === 3,
    'syncCalls=' + h.syncCalls.length + ' load=' + v._loadCount);
  for (let i = 0; i < 15; i += 1) {
    v.currentTime += 0.5;
    v.totalFrames += 10;
    h.advance(1000);
  }
  check('恢复并稳定播放 15 秒后清零重试历史', h.state(v).attempts === 0 && v._loadCount === 3);
}

{
  const h = makeHarness();
  const v = h.video();
  v.networkState = 2; // LOADING：正常欠载，前方没有大于 0.1s 的缓冲时不应 load()
  v._bufferedEnd = v.currentTime + 0.05;
  h.api.applyVideoPlayback(v);
  for (let i = 0; i < 12; i += 1) h.advance(1000);
  check('网络仍在加载（LOADING）且缓冲贴末端：正常欠载连续 12 秒不误 load', v._loadCount === 0, 'load=' + v._loadCount);
  v.networkState = 1; // IDLE：浏览器不取数了；贴边无进展不再等待不存在的网络补包
  h.api.applyVideoPlayback(v);
  h.advance(1000); h.advance(1000); h.advance(1000);
  check('网络已空闲（IDLE）且缓冲贴末端、时间与帧都不动 → 仍能识别并恢复', v._loadCount === 1, 'load=' + v._loadCount);
}

{
  const h = makeHarness();
  const v = h.video();
  h.api.applyVideoPlayback(v);
  for (let i = 0; i < 3; i += 1) h.advance(1000);
  const afterOne = v._loadCount;
  for (let i = 0; i < 20; i += 1) {
    v.currentTime += 0.25;
    v.totalFrames += 3;
    h.advance(1000);
  }
  const st = h.state(v);
  check('稳定前进满 15 秒后清零历史', afterOne === 1 && st && st.attempts === 0,
    'afterOne=' + afterOne + ' attempts=' + (st && st.attempts));
  for (let i = 0; i < 3; i += 1) h.advance(1000);
  check('清零后再停三秒可重新恢复', v._loadCount === afterOne + 1);
}

{
  const h = makeHarness();
  const v = h.video();
  h.api.applyVideoPlayback(v);
  v.isConnected = false;
  h.advance(1000);
  const stBefore = h.timers.size;
  for (let i = 0; i < 10; i += 1) h.advance(1000);
  check('元素移除后停表并删除状态', stBefore === 0 && !h.state(v));
}

{
  const calls = [];
  let emitted = 0;
  const transient = {};
  const video = { dataset: { wePlayRefused: 'NotAllowedError' } };
  const scope = {
    selection: { playing: true, videoPlaying: false, type: 'video' },
    playbackIsVideoLike: () => true,
    document: { getElementById: () => ({ querySelector: (sel) => (sel === 'video' ? video : null) }) },
    LAYER_ID: 'layer',
    resetVideoStallRecovery: (v) => { calls.push(v); return true; },
    setTransient: (k, val) => { transient[k] = val; },
    emit: () => { emitted += 1; },
    takeIdleWakeGesture: () => false,
    clearIdleAwayNow: () => false,
  };
  const onTogglePlay = new Function('__scope',
    'with (__scope) { ' + HANDLERS + '\n;return onTogglePlay; }')(scope);
  onTogglePlay();
  check('耗尽后播放按钮走重试分支：清拒绝标记、重置看门狗、清提示并 emit',
    calls.length === 1 && calls[0] === video && video.dataset.wePlayRefused === undefined
    && transient.videoError === '' && emitted === 1 && scope.selection.playing === true);
}

const failed = results.filter((r) => !r.ok);
console.log('\n' + (failed.length === 0 ? 'ALL VIDEO STALL WATCHDOG CHECKS PASSED' : failed.length + ' CHECK(S) FAILED'));
process.exit(failed.length === 0 ? 0 : 1);
