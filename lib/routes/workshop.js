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
 *   POST   /workshop/download     { itemId, title? }   → { taskId }
 *   GET    /workshop/downloads                     → 任务列表
 *   POST   /workshop/downloads/cancel  { id }
 *   POST   /workshop/downloads/retry   { id }
 *   POST   /workshop/downloads/guard   { id, code }
 *   POST   /workshop/downloads/remove  { id }
 *
 * 契约：`registerWorkshopRoutes(webServer, c)`；`c` 里是这一族**用到但不属于它**的东西：
 *   · `disposers`       ← 清理句柄数组（卸载回滚）
 *   · `base`            ← `${BASE}` 前缀
 *   · `log`             ← 日志面
 *   · `CONTROL_JSON_MAX_BYTES` ← 小控制面 JSON 体上限（导入自 http-body 的单一真源）
 *   · `armBodyIdleTimeout` ← 收体 60s 无数据即超时
 *   · `workshop`        ← createWorkshopService() 实例（search / detail）
 *   · `tools`           ← depotdl 工具状态/安装（toolStatus / installDepotDownloader / invalidateDetectCache）
 *   · `downloads`       ← createDownloadManager() 实例
 *   · `credentials`     ← { status, save, clear }（download-manager 的凭据面）
 * 收体走 `bodyReader`（本模块自 import，不经 c）；应答走 `sendJson`。
 */

import { bodyReader } from '../http-body.js';
import { sendJson } from '../json-response.js';
import { ensureSystemCA } from '../workshop.js';

const WORKSHOP_MAX_BYTES = 64 * 1024;

/** `c` 字段声明面：与 `registerWorkshopRoutes` 的解构逐键相等（verify-inject-contracts 对账）。 */
export const DEPS = ['disposers', 'base', 'log', 'workshop', 'tools', 'downloads', 'credentials', 'armBodyIdleTimeout'];

function methodOf(req) { return String((req && req.method) || 'GET').toUpperCase(); }

/** 封面代理的字节上限（Steam 封面 ~几十到几百 KB；超过多半不是图）。 */
const PREVIEW_MAX_BYTES = 8 * 1024 * 1024;

/**
 * 抓取一张 steamusercontent 封面并同源回吐。带 8 MiB 上限、仅透传 Content-Type。
 * 失败一律 502（浏览器 onError 会隐藏这张图，不阻塞列表）。
 */
function proxyImage(url, res) {
  ensureSystemCA();
  const doFetch = typeof fetch === 'function' ? fetch : null;
  if (!doFetch) { res.statusCode = 502; res.end('no fetch'); return; }
  // `redirect: 'manual'`：不跟随重定向 —— 否则首跳主机白名单可通过 30x 跳到内网/元数据地址
  // （本机 SSRF）。CDN 直链正常就是 200，无需跟随跳转。
  doFetch(url, { headers: { 'User-Agent': 'DSH-WallpaperEngine/1.0' }, redirect: 'manual' }).then(async (resp) => {
    if (!resp || resp.status === 0 || (resp.status >= 300 && resp.status < 400)) {
      res.statusCode = 502; res.end('upstream redirect/blocked'); return;
    }
    if (!resp.ok) { res.statusCode = 502; res.end('upstream ' + (resp && resp.status)); return; }
    const len = Number(resp.headers.get('content-length')) || 0;
    if (len > PREVIEW_MAX_BYTES) { res.statusCode = 502; res.end('too large'); return; }
    const type = resp.headers.get('content-type') || 'image/jpeg';
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length > PREVIEW_MAX_BYTES) { res.statusCode = 502; res.end('too large'); return; }
    res.setHeader('Content-Type', type);
    // 封面内容按 URL 稳定，可短缓存（避免反复走 CDN）。
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.end(buf);
  }).catch(() => { try { res.statusCode = 502; res.end('fetch error'); } catch { /* ignore */ } });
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
  const { disposers, log, workshop, tools, downloads, credentials, base: BASE } = c;

  // 安装进度的滚动快照（install 是异步长任务，进度经内存变量共享给 progress 端点）。
  let installState = { running: false, phase: 'idle', progress: 0, message: '' };

  const handler = (req, res) => {
    const method = methodOf(req);
    let pathname = '/';
    let sp;
    try { const u = new URL(req.url || '/', 'http://x'); pathname = u.pathname; sp = u.searchParams; } catch { sp = new URLSearchParams(); }
    // 去掉 `${BASE}/workshop` 前缀 → 子路由。
    const sub = pathname.replace(new RegExp('^' + (BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) + '/workshop'), '') || '/';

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
      proxyImage(target.toString(), res);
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
      try { sendJson(res, 200, tools.status()); } catch (e) { sendJson(res, 500, { error: String(e && e.message) }); }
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
      if (method === 'GET') { sendJson(res, 200, credentials.status()); return; }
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
            // 保存失败绝不崩宿主（2026-12-01 实锤：rename EPERM 曾以 uncaughtException 带走整个 DSH NEXT），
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
      sendJson(res, 200, { tasks: downloads.list() });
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
        if (action === 'cancel') ok = downloads.cancel(id);
        else if (action === 'retry') ok = downloads.retry(id);
        else if (action === 'guard') ok = downloads.submitGuard(id, body.code);
        else if (action === 'remove') ok = downloads.remove(id);
        sendJson(res, ok ? 200 : 400, { ok });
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
