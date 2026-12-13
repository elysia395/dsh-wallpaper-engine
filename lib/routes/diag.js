/**
 * routes/diag.js — **诊断族**路由：客户端渲染链路的落盘上报（`/client-diag`）与宿主的
 * 渲染页告警通道 / 读取（`/diag`、`/diag-log`）。
 *
 * 为什么值得独立成文件：这一族的依赖面小且固定 —— "这条路由依赖什么"
 * 在签名上一眼看全，改诊断上报只需读这一个文件，
 * 而**依赖写在签名上**（`c`）。
 *
 * 契约：`registerDiagRoutes(webServer, c)`；`c` 里是这一族**用到但不属于它**的东西：
 *   · `disposers`       ← `apply` 的清理句柄数组；注册返回值必须推进去
 *   · `appendDiagLine`  ← `lib/diag-trace.js` 的落盘函数（多族共用，经门面注入）
 *   · `log`             ← `lib/log.js` 的宿主日志入口（本族只管上报**经它**分级，不自己写终端）
 *   · `notice`          ← `lib/notice.js` 的提示通道（`/client-diag` 上的 `live-ready` 走它）
 *   · `base`            ← 路径前缀 `BASE`（宿主唯一的定义处；这里以别名 BASE 使用）
 *   · `onHandleDiag`    ← **出参**（可省略）：把本族的 `handleDiag` 交回 `apply`，供壁纸媒体源的
 *     根路径 `/diag` 复用**同一个**实现。为什么是回调而不是返回值：调用点必须保持
 *     `register<族>Routes(webServer, {…})` 这一**语句形态**（`test/tools/host-route-index.mjs`
 *     的调用点正则认的就是行首即函数名），加赋值前缀会让本族被判成"孤儿族模块"。
 *     与 `disposers` 同species —— 那个也是 apply 拥有、族往里写的出参。
 *   · `componentsProbe` ← **只读探针**（`lib/index.js` 的 `componentProbe()`）：组件行的装载面。
 *     声明 / 已装载 / 缺口随 `/diag-log` 的 `components` 字段出门 —— 组件行缺行或被 disable 时
 *     本包零代码执行、该族整族 404，而客户端「看」是静默坏（`<img src>` 没有 onerror）
 *     ⇒ 需要一个人能一眼看出的落点。可省略（老调用点）：那时字段为 `null`。
 * 族内状态（`diagLog` / `handleDiag`）是本文件的局部量 —— 只被这一族使用，**不经过 context**。
 *
 * 不变量：
 *   · 注册顺序按原样：`/client-diag` → `/diag`（前缀）→ `/diag-log`；
 *   · `/diag` 的两处落点**共用同一个 handleDiag**：应用源这里是 `${BASE}/diag`（渲染页与
 *     客户端 liveLog 都按它上报）；另一处挂在壁纸媒体源上（见 `lib/media-origin.js` 的
 *     `ensureMediaOrigin`），给旧渲染页与媒体源时代留的兼容通道。**应用源不再注册根
 *     `/diag`**：根路径太通用，别的插件先占时会被注册面容错当成「1.3.3 残留」吞掉，
 *     诊断就悄悄落到对方处理器里（issue #507）。故本族把 `handleDiag`
 *     **经返回值交出去**（`lib/media-origin.js` 在媒体源闭包里消费它，见那里的 `mediaDiagHandler`）。
 *   · 落盘（`appendDiagLine`）、内存环形缓冲与 `/diag-log` 的应答形状**与本族的分级无关**：
 *     分级只决定这一行经 `log` 的哪一档，不动档案。
 *   · `/diag` 的**无级别上报默认 `info`**（未知消息宁可安静也不误报）：只有消息文本命中
 *     失败模式表才升级到 `warn`。**发送端自带 `&lvl=` 时以它为准** —— 客户端
 *     `src/live-layer.js` 的 liveLog 与渲染页（上游 WebWallGL 的 `diag-level.ts`，
 *     见）都自己声明级别；三档之一即采用，未知 / 缺失才回落模式表。
 *     模式表因此是**兜底**（旧产物 / 其它写入者），不是主路径。
 *   · 注册返回值必须推进 `c.disposers`，否则卸载后路由仍挂着一个已释放的处理器；
 *   · `/client-diag` 的三条早退（非 POST 405 / 超 64KB 413 / 早退不落盘）由
 *     `test/verify-scene-live.mjs` 的 Level E 以真实请求钉住。
 */

/**
 * 渲染器上报的失败模式表：**只在发送端没带 `&lvl=` 时**起作用 —— 命中即 `warn`
 * （影响显示效果的非正常表现），其余 `info`。无级别的上报**默认 `info`** 是刻意的 ——
 * 未知消息宁可安静也不误报；代价是渲染器新增一种真正的失败文案时不会自动升级，须补进这张表。
 *
 * 上游渲染页（2.0.2 起）每条上报都自带级别，所以这条路径是给**旧产物**与其它写入者
 * 兜底的：它比上游的 `classifyDiag` 保守（不判 `error`，也认不出「失败 0」之外的计数形态），
 * 宁可少报严重级别，也不把统计行打成故障。
 *
 * 两处**必须**比"出现某个词"更严，否则纯统计行会被误升级成问题（终端当场多出噪音）：
 *   · `失败` 后面紧跟计数 `0` 时不算（`bake: 后台补烘完成 0 张（失败 0，产物 0.0MB）`
 *     是"零失败"的完成行，不是失败）；
 *   · `ERR` 要词首（`\b`），否则纹理 / 着色器名里的 `…TERRAIN…` 这类子串会误命中。
 */
const FAIL_REPORT_RE = /失败(?!\s*[:：]?\s*0)|\bERR|不可用|黑屏|fallback/;

// 收 body 的**唯一缓冲实现**（累加 + 字节计闸 + 一次解码）—— 见 lib/http-body.js。
// 本族只有 `/client-diag` 一处要收体，且它是**有界小体**（诊断上报），故正常走共享实现。
import { bodyReader } from '../http-body.js';
import { snapshot } from '../perf-metrics.js';

/** 一条 `/diag` 上报该走哪一档：客户端自带的三档之一优先，否则问模式表。 */
function levelForReport(msg, lvl) {
  if (lvl === 'error' || lvl === 'warn' || lvl === 'info') return lvl;
  return FAIL_REPORT_RE.test(msg) ? 'warn' : 'info';
}

// ── #270：客户端心跳的「沉默判定」 ────────────────────────────────────────────
// 整页冻结在档案里的形状是**沉默**，不是一行错误 —— 客户端与渲染页同线程，卡住时谁也
// 写不出东西。所以只能反过来记：下一次心跳到达时，回头看一眼「上一条心跳离现在多久」。
//
// 两条通道各自记账（#270 评审后续）：
//   · `live-fps`：实时壁纸每 5s 一条 ⇒ 窗口 [15s, 5min]（三拍以内不算；超 5min 更像
//     关页 / 休眠 / 换壁纸，宁愿漏记也不要制造假现场）；
//   · `beat`：**任何壁纸类型**都有的 60s 心跳 ⇒ 窗口 [90s, 10min]。视频 / 静态壁纸
//     根本没有 live-fps，旧实现只认 live-fps 时那两类现场一行都记不到（报告人 12-12
//     用视频壁纸整窗冻结就是这么丢的）。
// ⚠️ 两条通道**走的不是同一条上报**：`live-fps` 是 `POST /client-diag` 的 JSON 体；
// `beat` 与 `play-state` 是 liveLog 的 `GET /diag?msg=…` 文本行（见 parseLiveLogLine）——
// 只把解析挂在 /client-diag 上会得到一个真机上永远不触发的假仪表。
// 判据是纯函数，`test/verify-logging.mjs` 的 R6 直接喂值对边界与整段序列下断言。
export const CLIENT_SILENT_MIN_MS = 15000;
export const CLIENT_SILENT_MAX_MS = 5 * 60 * 1000;
export const CLIENT_SILENT_BEAT_MIN_MS = 90 * 1000;
export const CLIENT_SILENT_BEAT_MAX_MS = 10 * 60 * 1000;

/** 每条周期通道的沉默窗口。没列在这里的事件不参与沉默判定。 */
const CLIENT_SILENT_CHANNELS = {
  'live-fps': { min: CLIENT_SILENT_MIN_MS, max: CLIENT_SILENT_MAX_MS },
  beat: { min: CLIENT_SILENT_BEAT_MIN_MS, max: CLIENT_SILENT_BEAT_MAX_MS },
};

export function clientSilenceGap(prevAt, prevPlaying, now, minMs = CLIENT_SILENT_MIN_MS, maxMs = CLIENT_SILENT_MAX_MS) {
  if (!prevAt || prevPlaying !== 1) return 0;
  const gap = Number(now) - Number(prevAt);
  return gap >= Number(minMs) && gap <= Number(maxMs) ? gap : 0;
}

/** 这一条周期行算不算「页面还活着」：beat 看 `hidden=0`，live-fps 看 `playing=1`。 */
export function clientSilenceEligible(event, detail) {
  const text = String(detail || '');
  if (event === 'beat') return /(?:^|\s)hidden=0(?:\s|$)/.test(text);
  if (event === 'live-fps') return /(?:^|\s)playing=1(?:\s|$)/.test(text);
  return false;
}

/**
 * 把一条客户端诊断行喂进沉默判定（就地更新 `state`，返回 `{ gap, via }`；gap > 0 时
 * 调用方落一行 `client-silent`）。
 *
 * 三条口径：
 *   · 同一份 state 内同一段沉默只记一次 —— 记完把这个 state 里的通道都归零，下一拍从
 *     "现在"重新起算。（生产上 `beat` 按页面实例各一份 state、`live-fps` 全局一份，所以
 *     同一段空窗可能两条通道各落一行，`via=` 区分粒度 —— 那不是重复计数。）
 *   · 可见性切换（`play-state` 的 tab-hidden / tab-visible）是**预期沉默**，直接清账，
 *     否则"藏了三分钟再回来"会被算成冻结；
 *   · 不在这里判"壁纸是否在播" —— 那是 `clientSilenceEligible` 的事，每条通道看自己的字段。
 */
export function clientSilenceStep(state, event, detail, now) {
  const at = now === undefined ? Date.now() : Number(now);
  const resetAll = () => {
    for (const key of Object.keys(state)) { state[key].at = 0; state[key].ok = 0; }
  };
  if (event === 'play-state') {
    if (/(?:^|\s)tab-(?:hidden|visible)(?:\s|$)/.test(String(detail || ''))) resetAll();
    return { gap: 0, via: '' };
  }
  const spec = CLIENT_SILENT_CHANNELS[event];
  if (!spec) return { gap: 0, via: '' };
  const channel = state[event] || { at: 0, ok: 0 };
  const gap = clientSilenceGap(channel.at, channel.ok, at, spec.min, spec.max);
  if (gap) resetAll();
  state[event] = { at, ok: clientSilenceEligible(event, detail) ? 1 : 0 };
  return gap ? { gap, via: event } : { gap: 0, via: '' };
}

// `liveLog`（src/live-layer/diag.js）的报文形如：
//   `[we-live d8·p<pageId>] <event> · <detail>`
// 它走的是 `GET ${BASE}/diag?msg=…`，**不是** `/client-diag` 的 JSON 体 —— `beat` 与
// `play-state` 只在这里见得到。`p<pageId>` 让多窗口 / 多标签页各记各的账。
const LIVE_LOG_LINE_RE = /^\[we-live\s+([^\]]*?)\]\s+([^\s\u00b7]+)(?:\s+\u00b7\s+([\s\S]*))?$/;
const LIVE_PAGE_RE = /\u00b7p([A-Za-z0-9?]+)/;

/** 解析一条 `liveLog` 文本行；不是这个形状（渲染页 / 其它写入者）返回 null。 */
export function parseLiveLogLine(msg) {
  const m = LIVE_LOG_LINE_RE.exec(String(msg || ''));
  if (!m) return null;
  const page = LIVE_PAGE_RE.exec(m[1]);
  return { page: page ? page[1] : '', event: m[2], detail: m[3] || '' };
}

/** 注入契约（P2-7A / ADR-0013 D12）：本族从 `c` 消费的**必需**键 —— 门面/组件行调用点必须逐键给到（判据 test/verify-inject-contracts.mjs 双向对账）。 */
export const DEPS = ['disposers', 'appendDiagLine', 'log', 'notice', 'base', 'onHandleDiag', 'componentsProbe'];

export function registerDiagRoutes(webServer, c) {
  const { disposers, appendDiagLine, log, notice, base: BASE, onHandleDiag, componentsProbe } = c;
  // 3c-6. 客户端（浏览器半）行为上报：渲染链路的关键步骤落盘 —— 排查只在
  //       某个宿主环境出现的问题时，「走了哪条分支、在哪一步停下」比事后猜有用。
  //
  // 分流：这条 POST 同时承载「场景壁纸已就绪」这一条**成功事实** ⇒ 按 body 的
  // `event`/`type` 认出它，送进提示通道（`lib/notice.js`）而**不是**日志通道。
  // 落盘与三条早退都不受影响（落盘是档案，与提示通道互不替代）。
  const isSceneReady = (body) =>
    String(body.event || '') === 'live-ready' && String(body.type || '') === 'scene';
  // 心跳沉默检测的跨请求状态（两条周期通道各自记账，见 clientSilenceStep）。
  const clientSilenceState = {
    'live-fps': { at: 0, ok: 0 },
    beat: { at: 0, ok: 0 },
  };
  // `beat` / `play-state` 走 liveLog 的 `GET /diag`，按页面实例（`p<pageId>`）各记一份；
  // 上限 32，防止反复刷新产生的短期 page id 无限堆积。
  const pageSilence = new Map();
  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/client-diag`,
    handler: (req, res) => {
      if ((req.method || '').toUpperCase() !== 'POST') { res.statusCode = 405; res.end(); return; }
      let done = false;
      const reader = bodyReader(req, {
        maxBytes: 64 * 1024,
        shouldStop: () => done,
        onOverflow: () => { done = true; res.statusCode = 413; res.end(); },
      });
      req.on('data', reader.onData);
      req.on('end', () => {
        if (done) return;
        done = true;
        try {
          const body = JSON.parse(reader.text());
          const event = String(body.event || '');
          const detail = String(body.detail || '');
          // #270：先补一行「刚刚沉默了多久」，再记本条 —— 档案里的顺序就是时间顺序，
          // 读的人不必再按时间戳去还原「这条之前断了几秒」。
          const silence = clientSilenceStep(clientSilenceState, event, detail, Date.now());
          if (silence.gap) appendDiagLine('client-silent', { gap: silence.gap, via: silence.via });
          appendDiagLine('client', {
            event,
            type: String(body.type || ''),
            id: String(body.id || ''),
            detail: detail.slice(0, 300),
            src: String(body.src || '').slice(0, 200),
          });
          // `live-ready` 是 `src/live-layer.js` 在 first-frame-ok 里程碑发出的那一条
          //（与 liveLog("first-frame-ok", …) 同一处）。文案里的「场景」与判据里的
          // type 一致：网页壁纸的成功事实由媒体源那条提示承担，缺口不留在这里。
          if (isSceneReady(body)) notice('scene-ready', '场景壁纸已就绪');
        } catch { /* 坏 payload 忽略 */ }
        res.statusCode = 204;
        res.end();
      });
    },
  }));

  // 3c-7. Renderer diagnostics sink. WebWallGL's reportDiag() (lib/webwallgl/renderer.js)
  //       and the client liveLog (src/live-layer/diag.js) both fire a pixel request at
  //       `${BASE}/diag?msg=…` — the plugin's own namespace, NOT the root path. Those
  //       messages are the only window into what happens inside the renderer page (shim
  //       injection failures, fallbacks to a bare iframe, sound-layer errors, …), which
  //       is exactly what a "wallpaper goes black" report needs. Keep a bounded ring
  //       buffer and mirror to the host log; a debug route lets us read it back.
  const diagLog = [];
  const reportLog = log.tag('renderer');
  const handleDiag = (req, res) => {
    try {
      const u = new URL(req.url || `${BASE}/diag`, 'http://x');
      const msg = u.searchParams.get('msg') || '';
      if (msg) {
        diagLog.push({ t: Date.now(), msg });
        if (diagLog.length > 200) diagLog.shift();
        // #270：`beat` / `play-state` 走 liveLog 的 GET /diag（不是 /client-diag 的 JSON 体）——
        // 在这里解析后喂给同一条沉默判定，按页面实例隔离，多窗口互不清账。
        const live = parseLiveLogLine(msg);
        if (live && (live.event === 'beat' || live.event === 'play-state')) {
          let state = pageSilence.get(live.page);
          if (!state) {
            state = { beat: { at: 0, ok: 0 } };
            pageSilence.set(live.page, state);
            if (pageSilence.size > 32) pageSilence.delete(pageSilence.keys().next().value);
          }
          const silence = clientSilenceStep(state, live.event, live.detail, Date.now());
          if (silence.gap) appendDiagLine('client-silent', { gap: silence.gap, via: live.event, page: live.page });
        }
        // 落盘：DSH Desktop 的运行日志不收录 host 的 stdout，而渲染页的内部告警
        //（shim 未注入 / 退回裸 iframe / 声音层失败…）是排查「壁纸黑屏」的关键，
        // 必须与 4xx 记录写进同一个可事后读取的文件。
        appendDiagLine('renderer', { msg: msg.slice(0, 300) });
        reportLog(msg, levelForReport(msg, u.searchParams.get('lvl')));
      }
    } catch { /* ignore malformed */ }
    res.statusCode = 204;
    res.end();
  };
  // 两个发送端都按 `${BASE}/diag` 上报（渲染页见 lib/webwallgl/renderer.js 的 reportDiag，
  // 客户端见 src/live-layer/diag.js 的 liveLog）。**应用源不再注册根路径 `/diag`**：根
  // 路径太通用，别的插件先占时会被注册面容错当成「1.3.3 残留」吞掉，诊断就悄悄落到
  // 对方处理器里（issue #507）；前缀路径是本插件自己的命名空间。
  disposers.push(webServer.register({ kind: 'exact', path: `${BASE}/diag`, handler: handleDiag }));
  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/diag-log`,
    handler: (req, res) => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      // `components`（P2-4 A2）：组件装载探针 —— 只在**这里**读一次，仍走 `res.end(JSON.stringify(…))`
      // 与 `application/json`（不得改用 sendJson：那会换掉 Content-Type，老客户端按 JSON 解析的假设会破）。
      // `perf`：性能监控面板带 `?perf=1` 轮询时，回本进程 CPU 快照；
      // 不带参数时为 `null`（不影响既有读诊断日志的调用方）。
      let perf = null;
      try {
        const wantPerf = new URL(req.url || '/diag-log', 'http://x').searchParams.has('perf');
        if (wantPerf) perf = snapshot();
      } catch { /* ignore malformed */ }
      res.end(JSON.stringify({
        entries: diagLog.slice(-80),
        components: typeof componentsProbe === 'function' ? componentsProbe() : null,
        perf,
      }));
    },
  }));
  // 出参交付（见文件头的 `onHandleDiag`）：媒体源的根路径 `/diag` 必须落到**同一个**
  // 落盘 / 分级 / 环形缓冲实现上，否则媒体源上的告警会另起一份、`/diag-log` 读不到。
  if (onHandleDiag) onHandleDiag(handleDiag);
}
