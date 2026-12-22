/**
 * routes/workshop.js — **创意工坊**族路由：搜索 / 条目详情 / 下载工具状态与安装 / 凭据 / 下载任务。
 *
 * 全部挂在 `${BASE}/workshop` 前缀下（一条 prefix 注册覆盖所有端点，与 settings / presets /
 * cache-dir 同款形态）。为什么是独立族模块：这一族天然 ≥3 条，且语义完全自洽（工坊搜索 +
 * DepotDownloader 下载），按 §7-6 必须拆成 `lib/routes/<族>.js`（导出 `registerWorkshopRoutes`）。
 *
 * 端点（客户端 `src/client/handlers/workshop-handlers.js` 消费，见 docs/ROUTE-INDEX.md）：
 *   GET    /workshop/search?q&type&sort&days&page&tags[]=…&exclude[]=…
 *   GET    /workshop/item?id=<id>
 *   GET    /workshop/download-tool                → 工具状态（含是否支持/已装/版本/许可/来源）
 *   POST   /workshop/download-tool/install        → 触发安装（进度经 progress 轮询）
 *   GET    /workshop/download-tool/progress       → 安装进度 { phase, progress, message }
 *   GET    /workshop/credentials                  → { configured, username, verified, token, lastError }
 *   POST   /workshop/credentials  { username, password }
 *   DELETE /workshop/credentials
 *   POST   /workshop/login/qr/start               → 启动 DD 扫码登录会话 { status, qr, username, error }
 *   GET    /workshop/login/qr/status              → 同上（前端轮询）
 *   POST   /workshop/login/qr/cancel              → 取消进行中的扫码会话
 *   POST   /workshop/login/password/start  { username, password } → 账密登录会话（含 2FA guard）
 *   GET    /workshop/login/password/status        → 账密登录状态 { status, guard, statusText, username, error }
 *   POST   /workshop/login/password/guard  { code } → 回填 Steam Guard 验证码
 *   POST   /workshop/login/password/cancel        → 取消账密登录会话
 *   POST   /workshop/download     { itemId, title? }   → { taskId }
 *   GET    /workshop/downloads                     → 任务列表
 *   POST   /workshop/downloads/cancel  { id }
 *   POST   /workshop/downloads/retry   { id }
 *   POST   /workshop/downloads/guard   { id, code }
 *   POST   /workshop/downloads/remove  { id }
 *   POST   /workshop/downloads/clear
 *
 * 契约：`registerWorkshopRoutes(webServer, c)`；`c` 里是这一族**用到但不属于它**的东西：
 *   · `disposers`       ← 清理句柄数组（卸载回滚）
 *   · `base`            ← `${BASE}` 前缀
 *   · `log`             ← 日志面
 *   · `CONTROL_JSON_MAX_BYTES` ← 小控制面 JSON 体上限（导入自 http-body 的单一真源）
 *   · `armBodyIdleTimeout` ← 收体 60s 无数据即超时
 *   · `workshop`        ← createWorkshopService() 实例（search / detail）
 *   · `tools`           ← depotdl 工具状态/安装（toolStatus / installDepotDownloader / invalidateDetectCache）；
 *                        `status()` 走异步探测链 ⇒ 返回 Promise，本族路由必须接住 resolve / reject 两侧
 *   · `downloads`       ← createDownloadManager() 实例
 *   · `credentials`     ← { status, save, clear }（download-manager 的凭据面）
 * 收体走 `bodyReader`（本模块自 import，不经 c）；应答走 `sendJson`。
 */

import { bodyReader } from '../http-body.js';
import { sendJson } from '../json-response.js';
import { ensureSystemCA } from '../workshop.js';

const WORKSHOP_MAX_BYTES = 64 * 1024;

/** `c` 字段声明面：与 `registerWorkshopRoutes` 的解构逐键相等（verify-inject-contracts 对账）。 */
export const DEPS = ['disposers', 'base', 'log', 'workshop', 'tools', 'downloads', 'credentials', 'armBodyIdleTimeout', 'appendDiagLine'];

function methodOf(req) { return String((req && req.method) || 'GET').toUpperCase(); }

/** 封面代理的字节上限（Steam 封面 ~几十到几百 KB；超过多半不是图）。 */
const PREVIEW_MAX_BYTES = 8 * 1024 * 1024;
/** 封面代理的整体预算（ms）：上游挂住时请求不许永久占着 socket。 */
const PREVIEW_TIMEOUT_MS = 15000;
/**
 * Valve 的精确官方图片主机。创意工坊封面的 `preview_url` 由 Steam 返回，实测（浏览页与
 * GetPublishedFileDetails 批量详情）固定是 `images.steamusercontent.com` 这一台 CDN；
 * 它是**外部不可控**的 Valve 域；但仍解析并只让「本地代理」网段落入白名单，
 * 不把 169.254 / link-local 等危险地址一并放行。
 *
 * 为什么需要专门豁免：本机经加速器（Watt Toolkit / Steam++ 类）访问 Steam 时，这类工具会
 * 把 Steam CDN 域名解析到**自己网段**（172.16.0.0/12 的容器地址，如 172.19.0.x）并由本地
 * 反向代理回源 —— 这是这类工具的正常工作方式。宿主 `proxyImage` 的私网校验把它当成
 * rebinding 一刀切（502 private address），封面全部丢失；前端 onError 隐藏图片 ⇒ 工坊
 * 列表「标题在、封面全暗」。
 *
 * 信任边界：`/workshop/preview` 的入参只允许 `*.steamusercontent.com` 主机（路由层白名单），
 * 但其中**只有官方图片主机**是 Valve 自有的；对官方主机仍解析 DNS，只额外允许
 * RFC1918 / 环回 / IPv6 ULA 这类本地代理地址，其余私网答案（如 169.254 元数据、
 * link-local、0.0.0.0）仍拒；其余同域后缀主机保留原守卫。
 */
const PREVIEW_TRUSTED_IMAGE_HOSTS = new Set(['images.steamusercontent.com']);
/** 私网/环回地址黑名单（与 packages/media-bridge/lib/url-source.js 的 isPrivateAddress 同口径）。 */
const PREVIEW_PRIVATE_V4 = [
  /^127\./, /^10\./, /^0\./,
  /^192\.168\./, /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
];
const PREVIEW_PRIVATE_V6 = [
  /^::1$/, /^::$/, /^f[cd][0-9a-f]{2}:/i, /^fe[89ab][0-9a-f]:/i,
  // IPv4 映射/兼容写法（::ffff:127.0.0.1 之类）一律按私网处理。
  /^::ffff:/i, /^::\d+\.\d+\.\d+\.\d+$/,
];
/**
 * 官方图片主机允许的「本地代理」地址（仅 RFC1918 / 环回 / IPv6 ULA / ::1）。
 * 这是 `isPreviewPrivateHost` 的一个更窄子集：加速器把官方 CDN 指到自己的内网代理是
 * 正常场景，但 `169.254.169.254`、`fe80::/10` 等不是本地代理，不能随官方主机豁免。
 */
function isPreviewAllowedProxyAddress(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  const v4 = h.startsWith('::ffff:') ? h.slice('::ffff:'.length) : h;
  if (/^127\./.test(v4) || /^10\./.test(v4) || /^192\.168\./.test(v4)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(v4)) return true;
  return h === '::1' || /^f[cd][0-9a-f]{2}:/i.test(h);
}
/**
 * 主机名是否落在私网/环回（DNS rebinding 的判据）。
 * 只看**字面**形态：域名本身不判（那需要解析，交给 proxyImage 的逐跳校验）。
 * 导出是为了让守卫能直接测行为，而不是只读源码字符串。
 * @param {string} host 已去方括号的 hostname
 */
export function isPreviewPrivateHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  return PREVIEW_PRIVATE_V4.some((re) => re.test(h)) || PREVIEW_PRIVATE_V6.some((re) => re.test(h));
}

/**
 * 封面 URL 主机是否需要跳过私网淘汰。
 * 仅 Valve 精确官方图片主机返回 true（见 PREVIEW_TRUSTED_IMAGE_HOSTS 的注释）。
 * 不导出：它是 proxyImage 的内部实现细节，行为由 verify-workshop 的注入 fetch/lookup
 * 判据覆盖（官方主机解析到私网仍回吐；非官方主机仍拒）；导出会占用"零消费者导出"名额。
 * @param {string|undefined} hostname 带或不带方括号均可
 */
function isPreviewTrustedImageHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  return PREVIEW_TRUSTED_IMAGE_HOSTS.has(h);
}

/**
 * 抓取一张 steamusercontent 封面并同源回吐。带 8 MiB 上限、仅透传 Content-Type。
 * 失败一律 502（浏览器 onError 会隐藏这张图，不阻塞列表）。
 *
 * 三条边界（缺一条就是可被利用的面）：
 *   ① **整体超时**（AbortSignal.timeout）：上游挂住时旧实现会永久占着 socket。
 *   ② **流式计闸**：旧实现先 `await resp.arrayBuffer()` 把整包读进堆、再判 8 MiB ——
 *      上游用 chunked（没有 content-length）回一个 2 GB 响应，宿主堆先被撑爆才被拒。
 *      现在按累计字节数边读边判，超限立刻 abort。
 *   ③ **私网校验**：主机白名单只看后缀 `steamusercontent.com`，而 DNS 可以把该域名
 *      解析到 127.0.0.1（DNS rebinding）⇒ 宿主会回吐本机响应字节。这里在发起前
 *      解析一次，任一答案是私网即拒；仅官方图片主机的本地代理地址（RFC1918/环回/ULA）
 *      例外，元数据 / link-local 仍拒（口径与 url-source.js 的 resolvePublicAddresses 一致；
 *      不跨目录 import 是因为主包 lib/ 不在子包 files 里，跨 import 会破坏发布面）。
 *
 * `deps` 是**测试接缝**（生产调用不传 ⇒ 用真 fetch / 真 DNS）：
 *   只读源码字符串的判据咬不住「字面量还在、但执行路径被改掉」的变异
 *   （例如把 `resp.body` 换成 null 逼主路径回落 arrayBuffer、或把 signal 从 init 里删掉），
 *   所以守卫用注入的 fetchImpl / lookupImpl 做**行为**验证。
 * @param {URL} url 已通过主机白名单的目标
 * @param {{statusCode:number, setHeader:(name:string, value:string)=>void, end:(body?:string)=>void}} res 应答对象
 * @param {{fetchImpl?:Function, lookupImpl?:Function}} [deps]
 */
export async function proxyImage(url, res, deps) {
  const opts = deps || {};
  ensureSystemCA();
  const doFetch = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!doFetch) { res.statusCode = 502; res.end('no fetch'); return; }
  // ③ 私网校验：字面 IP 直接判，域名解析后判。
  //    官方图片主机同样解析；只有本地代理地址（RFC1918/环回/ULA）可作为私网答案，
  //    其余 *.steamusercontent.com 主机以及 link-local/元数据地址仍任一私网即拒。
  const trustedHost = isPreviewTrustedImageHost(url.hostname);
  try {
    const lookup = opts.lookupImpl || (await import('node:dns/promises')).lookup;
    const list = await lookup(url.hostname, { all: true, verbatim: true });
    if (!Array.isArray(list) || !list.length) { res.statusCode = 502; res.end('dns empty'); return; }
    const blocked = list.some((item) => {
      const address = item && item.address;
      if (!isPreviewPrivateHost(address)) return false;
      return !(trustedHost && isPreviewAllowedProxyAddress(address));
    });
    if (blocked) { res.statusCode = 502; res.end('private address'); return; }
  } catch { res.statusCode = 502; res.end('dns failed'); return; }
  // ① 整体超时 + `redirect: 'manual'`：不跟随重定向 —— 否则首跳主机白名单可通过 30x
  // 跳到内网/元数据地址（本机 SSRF）。CDN 直链正常就是 200，无需跟随跳转。
  let signal;
  try { signal = AbortSignal.timeout(PREVIEW_TIMEOUT_MS); } catch { signal = undefined; }
  let resp;
  try {
    resp = await doFetch(url, {
      headers: { 'User-Agent': 'DSH-WallpaperEngine/1.0' },
      redirect: 'manual',
      ...(signal ? { signal } : {}),
    });
  } catch { res.statusCode = 502; res.end('fetch error'); return; }
  if (!resp || resp.status === 0 || (resp.status >= 300 && resp.status < 400)) {
    res.statusCode = 502; res.end('upstream redirect/blocked'); return;
  }
  if (!resp.ok) { res.statusCode = 502; res.end('upstream ' + (resp && resp.status)); return; }
  const len = Number(resp.headers.get('content-length')) || 0;
  if (len > PREVIEW_MAX_BYTES) { res.statusCode = 502; res.end('too large'); return; }
  const type = resp.headers.get('content-type') || 'image/jpeg';
  // ② 流式计闸：边读边累计，超限立刻 abort（不把整包收进堆再判）。
  let buf;
  try {
    const body = resp.body;
    if (!body || typeof body.getReader !== 'function') {
      // 老运行时没有流式 body：回落整读（content-length 已在上方判过，chunked 仍可能超限，
      // 但这条回落只在没有 ReadableStream 的宿主上生效）。
      buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length > PREVIEW_MAX_BYTES) { res.statusCode = 502; res.end('too large'); return; }
    } else {
      const reader = body.getReader();
      const chunks = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const piece = Buffer.from(value);
        total += piece.length;
        if (total > PREVIEW_MAX_BYTES) {
          try { await reader.cancel(); } catch { /* ignore */ }
          res.statusCode = 502; res.end('too large'); return;
        }
        chunks.push(piece);
      }
      buf = Buffer.concat(chunks, total);
    }
  } catch { res.statusCode = 502; res.end('read error'); return; }
  res.setHeader('Content-Type', type);
  // 封面内容按 URL 稳定，可短缓存（避免反复走 CDN）。
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.end(buf);
}

/** 收一个 JSON body（带上限 + 超时），回调拿到解析后的对象或 null。 */
function readJson(req, res, c, onBody) {
  let timedOut = false;
  let tooLarge = false;
  if (typeof c.armBodyIdleTimeout === 'function') {
    c.armBodyIdleTimeout(req, () => { timedOut = true; sendJson(res, 408, { error: 'request timeout' }); });
  }
  const reader = bodyReader(req, {
    maxBytes: WORKSHOP_MAX_BYTES,
    shouldStop: () => timedOut,
    onOverflow: () => { tooLarge = true; sendJson(res, 413, { error: 'payload too large' }); },
  });
  req.on('data', reader.onData);
  req.on('end', () => {
    if (timedOut || tooLarge) return;
    let body;
    try { body = JSON.parse(reader.text() || '{}') || {}; } catch { body = null; }
    onBody(body);
  });
  req.on('error', () => { res.statusCode = 400; res.end('request error'); });
}

export function registerWorkshopRoutes(webServer, c) {
  const { disposers, log, workshop, tools, downloads, credentials, base: BASE, appendDiagLine } = c;
  // 诊断采样（issue #595 P1）：只记脱敏的方法、子路径、状态码与耗时，绝不记录请求体/凭据/验证码。
  // 高频轮询路径（/downloads、进度与扫码状态）正常时 10s 采样一次，出错或慢请求立即落盘；
  // 封面代理 /preview 只在失败或明显偏慢时落盘，避免 30 张缩略图冲掉 stall 诊断环。
  const diagPollSeen = new Map();
  const DIAG_POLL_PATHS = new Set(['/downloads', '/download-tool/progress', '/login/qr/status', '/login/password/status']);
  const DIAG_POLL_DEDUP_MS = 10000;
  const DIAG_SLOW_MS = 500;
  const DIAG_PREVIEW_SLOW_MS = 1000;
  const diagWrite = typeof appendDiagLine === 'function' ? appendDiagLine : null;
  function traceWorkshopReq(method, sub, res, startedAt) {
    if (!diagWrite) return;
    try {
      res.on('finish', () => {
        try {
          const status = res.statusCode || 0;
          const durationMs = Math.max(0, Date.now() - startedAt);
          if (sub === '/preview' && status < 400 && durationMs < DIAG_PREVIEW_SLOW_MS) return;
          if (DIAG_POLL_PATHS.has(sub) && status < 400 && durationMs < DIAG_SLOW_MS) {
            const key = method + ' ' + sub;
            const now = Date.now();
            const last = diagPollSeen.get(key) || 0;
            if (now - last < DIAG_POLL_DEDUP_MS) return;
            diagPollSeen.set(key, now);
            while (diagPollSeen.size > 32) {
              const oldest = diagPollSeen.keys().next();
              if (oldest.done) break;
              diagPollSeen.delete(oldest.value);
            }
          }
          diagWrite('workshop-http', { method, path: sub.slice(0, 80), status, durationMs });
        } catch { /* 诊断失败不影响主路径 */ }
      });
    } catch { /* ignore */ }
  }

  // 安装进度的滚动快照（install 是异步长任务，进度经内存变量共享给 progress 端点）。
  let installState = { running: false, phase: 'idle', progress: 0, message: '' };

  const handler = (req, res) => {
    const startedAt = Date.now();
    const method = methodOf(req);
    let pathname = '/';
    let sp;
    try { const u = new URL(req.url || '/', 'http://x'); pathname = u.pathname; sp = u.searchParams; } catch { sp = new URLSearchParams(); }
    // 去掉 `${BASE}/workshop` 前缀 → 子路由。
    const sub = pathname.replace(new RegExp('^' + (BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) + '/workshop'), '') || '/';
    traceWorkshopReq(method, sub, res, startedAt);

    // GET /search
    if (sub === '/search' && method === 'GET') {
      const param = {
        query: sp.get('q') || '',
        type: sp.get('type') || '',
        sort: sp.get('sort') || 'trend',
        days: sp.get('days') ? Number(sp.get('days')) : null,
        page: sp.get('page') ? Number(sp.get('page')) : 1,
        tagGroups: sp.getAll('tag').map((s) => s.split('|').filter(Boolean)),
        excludedTags: sp.getAll('exclude'),
      };
      workshop.search(param).then(
        (r) => sendJson(res, 200, r),
        (e) => { log('workshop search failed: ' + (e && e.message), 'warn'); sendJson(res, 502, { error: String((e && e.message) || e) }); },
      );
      return;
    }

    // GET /preview?u=<encoded steam image url>
    // 代理创意工坊封面：Steam 的 images.steamusercontent.com 在 DSH GUI 的 CSP（img-src 只放
    // 同源 / data:）下会被浏览器拦掉 ⇒ 由宿主抓取后**同源**回吐字节。仅放行 steamusercontent.com
    // 主机（取图地址是公开 CDN 资源），带体积上限与短缓存。
    if (sub === '/preview' && method === 'GET') {
      const raw = sp.get('u') || '';
      let target;
      try {
        target = new URL(raw);
      } catch { target = null; }
      const hostOk = target && /(^|\.)steamusercontent\.com$/i.test(target.hostname)
        && (target.protocol === 'https:' || target.protocol === 'http:');
      if (!hostOk) { res.statusCode = 400; res.end('bad preview url'); return; }
      // proxyImage 是 async：必须接住拒绝，否则一次 DNS 抖动就是一条 unhandled rejection
      // （旧实现是 .then().catch() 链，天然有兜底）。
      proxyImage(target, res).catch(() => {
        try { res.statusCode = 502; res.end('preview failed'); } catch { /* ignore */ }
      });
      return;
    }

    // GET /item?id=
    if (sub === '/item' && method === 'GET') {
      const id = sp.get('id') || '';
      if (!id) { sendJson(res, 400, { error: '缺少 id' }); return; }
      workshop.detail(id).then(
        (it) => sendJson(res, it ? 200 : 404, it || { error: 'not found' }),
        (e) => sendJson(res, 502, { error: String((e && e.message) || e) }),
      );
      return;
    }

    // GET /download-tool
    if (sub === '/download-tool' && method === 'GET') {
      // 状态探测是异步的（PATH 探测要起子进程，最坏等满 5s；同步跑会把宿主事件循环钉死，
      // 期间下载轮询 / 扫码状态 / 别的请求全停）。所以这里不能再「调完就发」：
      // 成功 200、失败 500 { error } 的对外契约与旧同步版本逐字相同，只是换成续接。
      const fail = (e) => { try { sendJson(res, 500, { error: String(e && e.message) }); } catch { /* 应答已发出 / 连接已断 */ } };
      let pending;
      try { pending = Promise.resolve(tools.status()); } catch (e) { fail(e); return; }
      pending.then(
        (status) => { try { sendJson(res, 200, status); } catch (e) { fail(e); } },
        fail,
      );
      return;
    }

    // POST /download-tool/install
    if (sub === '/download-tool/install' && method === 'POST') {
      if (installState.running) { sendJson(res, 409, { error: '安装已在进行中' }); return; }
      // running=true 放在读到 body 之后设置：若请求体在解析前就 error/overflow（客户端中途断开），
      // onBody 永远不会触发，就不会把 installState 永久钉死在 running→之后所有安装都 409。
      let started = false;
      const armRunning = () => {
        if (!started) { started = true; installState = { running: true, phase: 'download', progress: 0, message: '开始安装…' }; }
      };
      readJson(req, res, c, (body) => {
        armRunning();
        const force = Boolean(body && body.force);
        // mode: 'direct' 直连 / 'auto'（默认，直连不通自动换国内加速前缀）。
        // 只放行这两个已知值：否则 `mode` 会被当作 URL 前缀拼进 fetch 目标（SSRF / 任意源），
        // 而下载的字节随后会被解压并当作可执行文件安装。任何别的串一律退回 'auto'。
        let mode = body && typeof body.mode === 'string' ? body.mode : 'auto';
        if (mode !== 'direct' && mode !== 'auto') mode = 'auto';
        // 记住这次选的下载通道：下次「修复工具」默认沿用（直连/国内加速）。开始就记，
        // 即便本次因网络失败也保留用户的选择。
        try { if (typeof tools.rememberMode === 'function') tools.rememberMode(mode); } catch { /* ignore */ }
        // 安装是长任务（下载 ~75MB + 解压）：**立即 202 应答「已启动」**，结果一律经
        // /download-tool/progress 轮询获取 —— 不把长耗时压在那条 POST 响应上（后者会被
        // 某些部署的宿主/反代掐断，造成「其实装好了却报失败」的假失败）。
        sendJson(res, 202, { started: true });
        tools.install({
          force, mode,
          onProgress: (p) => { installState = { running: true, phase: p.phase, progress: p.progress, message: p.message }; },
        }).then(
          () => { installState = { running: false, phase: 'done', progress: 100, message: '安装完成' }; },
          (e) => { installState = { running: false, phase: 'failed', progress: 0, message: String((e && e.message) || e) }; },
        );
      });
      return;
    }

    // GET /download-tool/progress
    if (sub === '/download-tool/progress' && method === 'GET') {
      sendJson(res, 200, installState);
      return;
    }

    // GET/POST/DELETE /credentials
    if (sub === '/credentials') {
      // GET 是异步的：令牌目录扫描在登录过的机器上要遍历上万个文件，同步版会卡住宿主
      // 事件循环（实测 2 万条目阻塞 167ms）。应答形状逐字不变，只是晚几毫秒到。
      if (method === 'GET') {
        Promise.resolve(credentials.status()).then((st) => sendJson(res, 200, st))
          .catch(() => sendJson(res, 500, { error: 'credentials-status-failed' }));
        return;
      }
      if (method === 'POST') {
        readJson(req, res, c, (body) => {
          if (!body || typeof body.username !== 'string' || !body.username.trim()) {
            sendJson(res, 400, { error: '请填写 Steam 用户名' }); return;
          }
          if (typeof body.password !== 'string' || !body.password) {
            sendJson(res, 400, { error: '请填写 Steam 密码' }); return;
          }
          try {
            credentials.save(body.username.trim(), body.password);
          } catch (e) {
            // 保存失败绝不崩宿主（实测：rename EPERM 曾以 uncaughtException 带走整个 DSH NEXT），
            // 给前端 500 + 人话，让用户重试而不是看到宿主整个重启。
            sendJson(res, 500, { error: '保存 Steam 凭据失败：' + String((e && e.message) || e) });
            return;
          }
          sendJson(res, 200, { ok: true, username: body.username.trim(), verified: false });
        });
        return;
      }
      if (method === 'DELETE') { credentials.clear(); sendJson(res, 200, { ok: true }); return; }
      res.statusCode = 405; res.end('method not allowed');
      return;
    }

    // 扫码登录（DD 原生 -qr）：start 启动会话 / status 轮询 / cancel 取消。
    if (sub === '/login/qr/start' && method === 'POST') {
      try { sendJson(res, 200, downloads.qrLoginStart()); }
      catch (e) { sendJson(res, 500, { error: String((e && e.message) || e) }); }
      return;
    }
    if (sub === '/login/qr/status' && method === 'GET') {
      try { sendJson(res, 200, downloads.qrLoginStatus()); }
      catch (e) { sendJson(res, 500, { error: String((e && e.message) || e) }); }
      return;
    }
    if (sub === '/login/qr/cancel' && method === 'POST') {
      try { downloads.qrLoginCancel(); sendJson(res, 200, { ok: true }); }
      catch (e) { sendJson(res, 500, { error: String((e && e.message) || e) }); }
      return;
    }
    // 兜底：在真实控制台窗口里跑 DD 的 -qr（插件不解析字符，只等 token 落盘）。
    if (sub === '/login/qr/console' && method === 'POST') {
      try { sendJson(res, 200, downloads.qrConsoleStart()); }
      catch (e) { sendJson(res, 500, { error: String((e && e.message) || e) }); }
      return;
    }

    // 账密登录（含可能的 Steam Guard 2FA）：start / status / guard / cancel。
    if (sub === '/login/password/start' && method === 'POST') {
      readJson(req, res, c, (body) => {
        if (!body || typeof body.username !== 'string' || !body.username.trim()) {
          sendJson(res, 400, { error: '请填写 Steam 用户名' }); return;
        }
        if (typeof body.password !== 'string' || !body.password) {
          sendJson(res, 400, { error: '请填写 Steam 密码' }); return;
        }
        try {
          sendJson(res, 200, downloads.pwLoginStart(body.username.trim(), body.password));
        } catch (e) {
          sendJson(res, 500, { error: String((e && e.message) || e) });
        }
      });
      return;
    }
    if (sub === '/login/password/status' && method === 'GET') {
      try { sendJson(res, 200, downloads.pwLoginStatus()); }
      catch (e) { sendJson(res, 500, { error: String((e && e.message) || e) }); }
      return;
    }
    if (sub === '/login/password/guard' && method === 'POST') {
      readJson(req, res, c, (body) => {
        const code = body && body.code != null ? String(body.code).trim() : '';
        if (!code) { sendJson(res, 400, { error: '请填写验证码' }); return; }
        let ok;
        try { ok = downloads.pwLoginSubmitGuard(code); } catch { ok = false; }
        sendJson(res, ok ? 200 : 400, ok ? { ok: true } : { ok: false, error: '当前登录不需要验证码，或验证码提交失败' });
      });
      return;
    }
    if (sub === '/login/password/cancel' && method === 'POST') {
      try { downloads.pwLoginCancel(); sendJson(res, 200, { ok: true }); }
      catch (e) { sendJson(res, 500, { error: String((e && e.message) || e) }); }
      return;
    }

    // POST /download  { itemId, title? }
    if (sub === '/download' && method === 'POST') {
      readJson(req, res, c, (body) => {
        const itemId = body && String(body.itemId || '').trim();
        // itemId 会拼进 uploads/<itemId>/ 并作为 DD 的 -pubfile 参数 ⇒ 必须严格白名单
        // （WE 创意工坊 id 是纯数字）。否则 `../..` 可路径穿越、`-xxx` 可参数注入。
        if (!/^\d{1,20}$/.test(itemId)) { sendJson(res, 400, { error: '无效的 itemId' }); return; }
        let taskId;
        try { taskId = downloads.enqueue(itemId, body.title); }
        catch (e) { sendJson(res, 400, { error: String((e && e.message) || e) }); return; }
        sendJson(res, 200, { taskId });
      });
      return;
    }

    // GET /downloads
    if (sub === '/downloads' && method === 'GET') {
      const meta = typeof downloads.meta === 'function' ? downloads.meta() : null;
      sendJson(res, 200, {
        tasks: downloads.list(),
        ...(meta ? { running: meta.running, maxConcurrent: meta.maxConcurrent } : {}),
      });
      return;
    }

    // POST /downloads/clear  （只清理已完成/失败的终态记录，不动进行中/排队中）
    if (sub === '/downloads/clear' && method === 'POST') {
      const removed = downloads.clearFinished();
      sendJson(res, 200, { ok: true, removed });
      return;
    }

    // POST /downloads/<action>  { id[, code] }
    const m = /^\/downloads\/(cancel|retry|guard|remove)$/.exec(sub);
    if (m && method === 'POST') {
      const action = m[1];
      readJson(req, res, c, (body) => {
        const id = body && Number(body.id);
        if (!id) { sendJson(res, 400, { error: '缺少 id' }); return; }
        let ok = false;
        let error = '';
        if (action === 'cancel') {
          ok = downloads.cancel(id);
          if (!ok) error = '任务不存在或已结束，无法取消';
        } else if (action === 'retry') {
          ok = downloads.retry(id);
          if (!ok) error = '仅失败的任务可以重试，或同一壁纸已有进行中的任务';
        } else if (action === 'guard') {
          ok = downloads.submitGuard(id, body.code);
          if (!ok) error = '当前任务不需要验证码，或验证码提交失败';
        } else if (action === 'remove') {
          ok = downloads.remove(id);
          if (!ok) error = '仅已完成或失败的任务可以清除';
        }
        sendJson(res, ok ? 200 : 400, ok ? { ok } : { ok, error });
      });
      return;
    }

    res.statusCode = 404;
    res.end('not found');
  };

  disposers.push(webServer.register({
    kind: 'prefix',
    path: `${BASE}/workshop`,
    handler,
  }));
}

export { WORKSHOP_MAX_BYTES };
