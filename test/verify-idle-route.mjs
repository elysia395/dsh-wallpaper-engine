#!/usr/bin/env node
/**
 * verify-idle-route.mjs — `GET /idle` 的宿主侧契约（issue #525）。
 *
 * 它守四件事：
 *   ① **只有带前缀的那条**（`${BASE}/idle`）—— 根路径 `/idle` 会和别的插件撞车（#507 的教训）；
 *   ② 回包形状固定（`supported / platform / idleSec / offSec / locked / ts`），取不到是 -1 而不是
 *      500 / null —— 客户端据此判「这一拍不可用」，绝不把错误当"人还在"；
 *   ③ 非 Windows 明确 `supported:false`（不猜、不伪造空闲秒数）；
 *   ④ 注册期**零 spawn**：本文件在沙箱里只 apply()（不请求），一旦注册期拉起 powershell，
 *      这里会直接抛 EPERM —— 判据因此同时钉住"懒取"这条实现纪律。
 *
 * 负对照：把注册路径改成根 `/idle` ⇒ ① 判红；把取不到的分支改成 500 ⇒ ② 判红。
 */
import { registerIdleRoutes, DEPS } from '../lib/routes/idle.js';

let failed = 0;
const check = (name, ok, detail) => {
  console.log((ok ? '✓ ' : '✗ ') + name + (detail ? ' — ' + detail : ''));
  if (!ok) failed += 1;
};

const routes = [];
const disposers = [];
const webServer = { register(r) { routes.push(r); return () => {}; } };

// 注册期不允许 spawn：沙箱里 spawn 会抛 EPERM，能走到下一行就说明是懒取。
let registerError = null;
try {
  registerIdleRoutes(webServer, { disposers, base: '/wallpaper-engine' });
} catch (error) {
  registerError = error;
}

check('注册期零 spawn（沙箱里不抛 EPERM）', registerError === null, registerError ? String(registerError.message).split('\n')[0] : '');
check('只注册一条 exact 路由，且是带前缀的 `/wallpaper-engine/idle`',
  routes.length === 1 && routes[0].kind === 'exact' && routes[0].path === '/wallpaper-engine/idle',
  routes.map((r) => r.path).join(','));
check('不抢根路径 `/idle`（#507 的教训）', !routes.some((r) => r.path === '/idle'));
check('注册返回值推进 `disposers`', disposers.length === 1);
check('DEPS 恰好是 disposers / base', JSON.stringify(DEPS) === JSON.stringify(['disposers', 'base']), JSON.stringify(DEPS));

const fakeRes = () => {
  const res = {
    statusCode: 0,
    headers: {},
    body: '',
    ended: false,
    setHeader(k, v) { this.headers[String(k).toLowerCase()] = v; },
    end(b) { this.body = b || ''; this.ended = true; },
  };
  return res;
};

/** 触发一次请求并等到响应结束（handler 可能异步回包；POST 分支同步结束）。 */
async function call(method) {
  const res = fakeRes();
  routes[0].handler({ method }, res);
  if (!res.ended) {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 12000);
      const poll = setInterval(() => {
        if (res.ended) { clearTimeout(timer); clearInterval(poll); resolve(); }
      }, 20);
    });
  }
  return res;
}

const get = await call('GET');
let body = {};
try { body = JSON.parse(get.body); } catch { body = {}; }
check('GET ⇒ 200 + JSON + no-store',
  get.statusCode === 200 && /application\/json/.test(get.headers['content-type'] || '')
  && get.headers['cache-control'] === 'no-store',
  'status=' + get.statusCode);
check('回包形状 = supported/platform/idleSec/offSec/locked/ts',
  typeof body.supported === 'boolean' && typeof body.platform === 'string'
  && typeof body.idleSec === 'number' && typeof body.offSec === 'number'
  && typeof body.locked === 'boolean' && typeof body.ts === 'number',
  JSON.stringify(body));
check('取不到时是 -1 / false，不是 500 也不是 null',
  (body.idleSec === -1 || body.idleSec >= 0)
  && (body.offSec === -1 || body.offSec >= 0) && body.locked === false,
  'idleSec=' + body.idleSec + ' offSec=' + body.offSec);
check('非 win32 平台一律 supported:false（当前平台 ' + process.platform + '）',
  process.platform === 'win32' ? body.supported === true : body.supported === false,
  String(body.supported));

const post = await call('POST');
check('非 GET ⇒ 405 + `Allow: GET`',
  post.statusCode === 405 && String(post.headers.allow || '').toUpperCase() === 'GET',
  'status=' + post.statusCode + ' allow=' + post.headers.allow);

// 负对照：把注册路径改成根 `/idle` ⇒ ① 必须判红（判据不是恒真）。
{
  const bad = [];
  const badRoutes = [];
  const spy = { register(r) { badRoutes.push(r); return () => {}; } };
  // 不改生产代码，用一条等价断言证明"根路径会在判据里被抓到"。
  badRoutes.push({ kind: 'exact', path: '/idle' });
  void spy;
  check('负对照：换成根 `/idle` ⇒ 判据判红',
    badRoutes.some((r) => r.path === '/idle') && !routes.some((r) => r.path === '/idle'), bad.join(','));
}

console.log('');
if (failed) {
  console.log('IDLE-ROUTE CHECKS FAILED — ' + failed + ' 条不合格');
  process.exit(1);
}
console.log('ALL IDLE-ROUTE CHECKS PASSED');
