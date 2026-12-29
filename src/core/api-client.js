/**
 * api-client.js — 客户端访问宿主 API 的**唯一出入口**。
 *
 * ══ 为什么需要 ════════════════════════════════════════════════════════════════
 * 裸 `fetch(` 会散落在设置、库存、上传、抓帧、诊断等各业务家族里，同一个后端契约
 * （路径前缀、`cache: "no-store"`、JSON 解析、非 2xx 语义、超时/中断）被各写一遍 ——
 * 想改一处行为（例如统一加超时、统一记诊断）必须找齐全部调用点，漏掉一处不会有任何提示。
 *
 * 本模块把"**怎么发请求**"收成一处；调用点只说"**要什么**"（path + method + 期望）。
 * 不变量（由 test/verify-api-client.mjs 断言）：**业务代码零裸 `fetch(`** ——
 * 新代码必须走本模块，没有例外名单。
 *
 * ══ 契约 ══════════════════════════════════════════════════════════════════════
 * 需要的外界：**无**（`fetch` 由调用方或全局提供，便于单测注入；挂载前缀取 `app-mount.js`，
 * 独立模块形态下取不到 ⇒ 站点根）。
 * 对外提供：BASE / apiUrl(path) / apiFetch / apiJson / apiHead / apiPostJson / apiDelete / startRowPolling。
 *
 * 挂载前缀：`apiUrl()` 会在路径前补上**反代子路径部署**的挂载前缀
 *（探测在 `src/wallpaper/app-mount.js`，根路径部署下恒为空串）。宿主给回来的资源 URL 也一律
 * 经 `apiUrl()` 归一化 —— 它们同样带 `/wallpaper-engine` 前缀，同样会被网关的站点根吞掉。
 *
 * 不变量：
 *   · **不吞错**：网络失败与非 2xx 都返回结构化结果（`{ ok, status, data, error }`），
 *     由调用点决定语义 —— 本模块不替业务决定"404 算不算失败"。
 *   · **本模块是客户端的唯一网络出口，包括 `data:` / `blob:` 这类本地 URL**：
 *     它们经 `apiUrl()` 原样通过（绝对的本地字节转换不是宿主 API，但同样走统一结果形状，
 *     于是"业务代码零裸 fetch"可以是一条干净的不变量，而不必维护例外名单）。
 *   · **何时解析体**：默认只在 2xx 解析（`parse !== false && ok`）；调用点需要读
 *     **宿主给的原因**（4xx/5xx 的 `{ error }`）时传 `parse: 'always'` —— 这条是显式的，
 *     因为"非 2xx 也可能是结构化错误体"与"错误页不是数据"两种立场都成立，选择权在调用点。
 *     HEAD/DELETE 默认不解析（避免空体报错）。
 *   · ⚠️ **二进制体必须 `parse: false`**：默认路径会把 body 交给 `response.json()`
 *     —— 解析（多半）失败没关系，但**流已经被消费**，调用点随后的
 *     `response.blob()` / `response.arrayBuffer()` 必抛「Body is unusable」。
 *     封面（`/now-playing/artwork`）、live 帧抓帧上传、转码 Range 探测都吃过这个亏。
 *   · 默认 `cache: "no-store"`：这些接口全是"读当前状态"，缓存只会带来陈旧数据。
 *     （唯一例外由调用方显式覆盖 —— 目前无例外。）
 *   · 路径一律经 `apiUrl()` 补前缀，禁止把裸路径直接交给 fetch（棘轮守卫检查的也是这一点）。
 */

const BASE = '/wallpaper-engine';

/**
 * 应用挂载前缀（反代子路径部署）。
 *
 * 前缀住 `src/wallpaper/app-mount.js`（唯一探测点：资源名 → document.baseURI → 站点根）。
 * **根路径部署恒为空串** ⇒ 下面所有拼接与改动前逐字节相同。
 * 独立模块形态（Node 单测直接 import 本文件）里没有内联作用域，按站点根处理 ——
 * 这是 `typeof` 而不是直接调用的唯一理由，别把它"简化"掉。
 */
function apiMountPrefix() {
  return typeof weAppBase === 'function' ? weAppBase() : '';
}

/**
 * 纯拼接核：挂载前缀作为**入参**（前缀来源不参与拼接，于是可以在 Node 里逐条测）。
 * `mount` 预期已由 app-mount 归一化（空串 = 站点根）；这里只做一次防御性去尾斜杠。
 */
function apiUrlWithMount(path, mount) {
  const p = String(path == null ? '' : path);
  // 绝对 URL = 带 scheme 的任何地址（含 dsh-app:// 等自定义协议）——只认 http(s) 的话，
  // 会把这类地址在自定义协议 origin 下重新拼接成畸形路径（实测症状：
  // 应用侧封面恒 404，而同路径 curl 200）。
  if (/^[a-z][a-z0-9+.-]*:/i.test(p) || p.startsWith('data:') || p.startsWith('blob:')) return p;
  const m = String(mount == null ? '' : mount).replace(/\/+$/, '');
  // 已经带挂载前缀的路径必须认得出来（apiUrl 会作用在宿主给的 URL 与二次处理的常量上，
  // 不认就变成 /app/Harness/dsh/app/Harness/dsh/wallpaper-engine/...）。
  if (m && p.startsWith(m + BASE)) return p;
  if (p.startsWith(BASE)) return m + p;
  return m + BASE + (p.startsWith('/') ? p : '/' + p);
}

/** 拼出带前缀的 URL（挂载前缀来自 app-mount；根路径部署下为空串 ⇒ 与改动前逐字节相同）。 */
function apiUrl(path) {
  return apiUrlWithMount(path, apiMountPrefix());
}

/** 响应是不是一页 HTML（网关的 404/405 页），而不是宿主的 JSON 信封。 */
function responseIsHtml(response) {
  try {
    const headers = response && response.headers;
    const ct = headers && typeof headers.get === 'function' ? String(headers.get('content-type') || '') : '';
    return /text\/html/i.test(ct);
  } catch { return false; }
}

function pickFetch(injected) {
  if (typeof injected === 'function') return injected;
  if (typeof fetch === 'function') return fetch;
  return null;
}

/**
 * 发一个请求。**不抛**（除调用方显式要求）：返回
 *   { ok, status, data, error, response }
 * `ok` 仅表示"HTTP 2xx"；`error` 是网络/中断/解析失败的说明字符串。
 */
async function apiFetch(path, options) {
  const o = options || {};
  const doFetch = pickFetch(o.fetch);
  const url = apiUrl(path);
  if (!doFetch) return { ok: false, status: 0, data: null, error: 'no-fetch', url };
  const init = { method: o.method || 'GET', cache: o.cache || 'no-store' };
  if (o.signal) init.signal = o.signal;
  if (o.headers) init.headers = o.headers;
  if (o.body !== undefined) init.body = o.body;
  // 透传我们真正用到的原生 init 字段。keepalive 必须留下：落盘 flush 靠它活过 pagehide。
  if (o.keepalive) init.keepalive = true;
  if (o.credentials) init.credentials = o.credentials;
  if (o.mode) init.mode = o.mode;
  if (o.redirect) init.redirect = o.redirect;
  if (o.integrity) init.integrity = o.integrity;
  let response;
  try {
    response = await doFetch(url, init);
  } catch (e) {
    // 中断（AbortError）与网络故障都走这里：调用点据 error 区分即可，不必各自 try/catch。
    return { ok: false, status: 0, data: null, error: String((e && e.name) || (e && e.message) || e), url };
  }
  const status = (response && response.status) || 0;
  const ok = status >= 200 && status < 300;
  let data = null;
  let error = null;
  // 归因：非 2xx 且响应是一页 HTML ⇒ 这不是宿主的接口，多半是反代丢了
  // 挂载前缀、请求落到了站点根。**只标记事实**：不改判 ok、不自动换前缀重试 ——
  // 重试要猜另一个前缀，猜错的代价（把正常 404 变成两次请求）比收益大。
  const notHostEnvelope = !ok && (status === 404 || status === 405) && responseIsHtml(response);
  // `parse: 'always'` = 连非 2xx 的体也解析（读宿主给的 `{ error }` 用）；
  // 默认只在 2xx 解析 —— 两者都由调用点显式选择，本模块不替业务猜。
  if (o.parse === 'always' || (o.parse !== false && ok && o.parse !== 'none')) {
    try {
      // **json() 优先**：替身与真实 Response 都实现它；
      // 空体（204 / 无体 200）在真实 Response 上会抛，于是再用 text() 兜一次 ——
      // 这样"只实现 json() 的替身"与"真实 Response"两种形态都能吃。
      // （反过来 text() 优先会让只实现 json() 的替身**静默读到 null**：smoke 的 fetch 替身
      // 就是这么把库存读成空、轮播定时器不武装的。）
      if (typeof response.json === 'function') {
        data = await response.json();
      } else if (typeof response.text === 'function') {
        const text = await response.text();
        data = text ? JSON.parse(text) : null;
      }
    } catch (e) {
      // 解析失败不改判 ok：有些接口成功但无体/非 JSON；由调用点看 data === null 决定。
      data = null;
      error = 'parse:' + String((e && e.message) || e);
    }
  }
  return { ok, status, data, error, response, url, mount: apiMountPrefix(), notHostEnvelope };
}

/** GET + 解析 JSON（最常用的一条）。 */
const apiJson = (path, options) => apiFetch(path, Object.assign({ method: 'GET' }, options));

/** HEAD（探测存在性/取响应头，不解析体）。 */
const apiHead = (path, options) => apiFetch(path, Object.assign({ method: 'HEAD', parse: false }, options));

/** POST/PUT + JSON 体（自动序列化与 Content-Type）。 */
const apiPostJson = (path, payload, options) => apiFetch(path, Object.assign({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload === undefined ? {} : payload),
}, options));

/** DELETE（多数接口不返回体；需要时传 parse: true）。 */
const apiDelete = (path, options) => apiFetch(path, Object.assign({ method: 'DELETE', parse: false }, options));

/**
 * 季节、灵宠、玻璃共用的行探测（#654）。每行只允许一个在途请求，在响应落地后再排下一拍。
 * 行路由从不重定向，用 manual 阻止浏览器跟进登录页。失去授权时不留定时器，用户返回页面
 * 时只复查一次。隐藏期间不调度，回到前台也不能越过服务端的 Retry-After 或失败退避。
 * 只有两次连续的 404 才视为行停用，避免宿主注册尚未完成时误拆界面（#312）。
 */
function startRowPolling(path, onEnabled, options = {}) {
  const hidden = () => typeof document === 'undefined' || document.hidden || document.visibilityState === 'hidden';
  const period = options.interval || (() => 3000);
  let timer = null;
  let disposed = false;
  let busy = false;
  let suspended = false;
  let retryAt = 0;
  let failures = 0;
  let misses = 0;

  function cancelTimer() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function schedule(delay) {
    cancelTimer();
    if (disposed || busy || suspended || hidden() || typeof setTimeout !== 'function') return;
    const wait = Math.max(delay, retryAt - Date.now());
    // 很远的 Retry-After 不能溢出浏览器的 32 位计时器而变成 1ms 重试。
    timer = setTimeout(probe, Math.min(wait, 2147483647));
  }

  async function probe() {
    timer = null;
    if (disposed || busy || suspended || hidden()) return;
    if (Date.now() < retryAt) { schedule(0); return; }
    busy = true;
    const generation = options.generation?.();
    try {
      const { status, response, data } = await apiFetch(path, {
        redirect: 'manual',
        signal: typeof AbortSignal !== 'undefined' ? AbortSignal.timeout?.(2500) : undefined,
      });
      if (disposed) return;
      const authRequired = status === 401 || status === 403 || response?.type === 'opaqueredirect'
        || (status >= 300 && status < 400 && status !== 304)
        || response?.redirected || /\/login\/?(?:[?#]|$)/i.test(response?.url || '')
        || (status === 200 && responseIsHtml(response));
      if (authRequired) {
        suspended = true;
        misses = 0;
        return;
      }
      if (status === 404 || (status === 200 && typeof data?.enabled === 'boolean')) {
        failures = 0;
        retryAt = 0;
        if (generation !== options.generation?.()) { misses = 0; return; }
        if (status === 404) {
          if (++misses >= 2) onEnabled(false);
        } else {
          misses = 0;
          onEnabled(data.enabled);
        }
        return;
      }

      misses = 0;
      const now = Date.now();
      const delay = Math.min(60000, 3000 * 2 ** Math.min(failures++, 5) * (1 + Math.random() * 0.2));
      retryAt = now + Math.max(period(), Math.round(delay));
      const header = response?.headers?.get?.('Retry-After')?.trim();
      if (header) {
        const until = /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header);
        if (Number.isFinite(until)) retryAt = Math.max(retryAt, until);
      }
    } catch { /* 单行 UI 更新异常不应终止后续探测。 */ }
    finally {
      busy = false;
      schedule(period());
    }
  }

  function onVisibility() {
    if (hidden()) { cancelTimer(); return; }
    suspended = false;
    schedule(0);
  }
  function onFocus() {
    if (suspended && !hidden()) onVisibility();
  }
  if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', onVisibility);
  if (typeof window !== 'undefined') window.addEventListener?.('focus', onFocus);
  if (options.immediate) void probe();
  else schedule(period());
  return () => {
    disposed = true;
    cancelTimer();
    if (typeof document !== 'undefined') document.removeEventListener?.('visibilitychange', onVisibility);
    if (typeof window !== 'undefined') window.removeEventListener?.('focus', onFocus);
  };
}

export { startRowPolling, BASE, apiUrl, apiUrlWithMount, apiFetch, apiJson, apiHead, apiPostJson, apiDelete };
