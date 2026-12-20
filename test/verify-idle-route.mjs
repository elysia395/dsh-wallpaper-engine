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
import { readFileSync } from 'node:fs';
import { registerIdleRoutes, DEPS, parseVideoIdle, videoIdleOffSec } from '../lib/routes/idle.js';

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
check('注销句柄进 `disposers`（路由注册 + 长驻探针各一条）', disposers.length === 2, String(disposers.length));
check('DEPS 恰好是 disposers / base', JSON.stringify(DEPS) === JSON.stringify(['disposers', 'base']), JSON.stringify(DEPS));

// 源码判据（审计意见 #535）：探针必须是**长驻** powershell（Add-Type 只编一次），
// 不能每拍现编 C# —— 那会跟 #532 的降 CPU 尖峰直接打架；阈值要同时看交流 / 直流。
const idleSrc = readFileSync(new URL('../lib/routes/idle.js', import.meta.url), 'utf8');
const hasLongLivedProbe = (text) => /createWindowsIdleProbe/.test(text)
  && /IDLE_SERVER_ENCODED/.test(text) && !/measureIdleWindows/.test(text);
check('空闲探针是长驻 PowerShell（Add-Type 只编一次，不每拍现编 C#）', hasLongLivedProbe(idleSrc));
const parsed599 = parseVideoIdle('AC 0x00000000\nDC 0x000000f0\n');
check('熄屏阈值原始解析保留交流/直流两支', Boolean(parsed599 && parsed599.ac === 0 && parsed599.dc === 240),
  JSON.stringify(parsed599));
check('#599 当前交流：永不熄屏 ⇒ offSec=0，不再套用直流的 240s',
  videoIdleOffSec(parsed599, true) === 0, String(videoIdleOffSec(parsed599, true)));
check('#599 当前直流：按直流自己的 240s 生效；插电/电池两支分开',
  videoIdleOffSec(parsed599, false) === 240 && videoIdleOffSec({ ac: 180, dc: 240 }, false) === 240
  && videoIdleOffSec({ ac: 180, dc: 240 }, true) === 180);
check('供电来源未知：两支都 >0 取更早；任一支为 0 时返回 0 不猜（避免误暂停）',
  videoIdleOffSec({ ac: 180, dc: 240 }, null) === 180
  && videoIdleOffSec(parsed599, null) === 0
  && videoIdleOffSec({ ac: 240, dc: 0 }, undefined) === 0
  && videoIdleOffSec(null, true) === -1 && parseVideoIdle('') === null);
check('负对照：旧逻辑把 AC=0 的样例算成 DC=240（正是 #599 的误暂停来源）',
  (parsed599.ac === 0 ? parsed599.dc : Math.min(parsed599.ac, parsed599.dc)) === 240
  && videoIdleOffSec(parsed599, true) !== 240);
check('供电来源探针同时具备系统空闲与电源状态读取（GetSystemPowerStatus / Electron onBatteryPower）',
  /GetSystemPowerStatus/.test(idleSrc) && /onBatteryPower/.test(idleSrc));
check('负对照：把长驻探针换回「每次请求现起一个」⇒ 判据判红',
  hasLongLivedProbe(idleSrc.replace('createWindowsIdleProbe', 'measureIdleWindows')) === false);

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
let body;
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
  && (body.offSec === -1 || body.offSec >= 0) && typeof body.locked === 'boolean',
  'idleSec=' + body.idleSec + ' offSec=' + body.offSec);
check('非 win32 平台一律 supported:false（当前平台 ' + process.platform + '）',
  process.platform === 'win32' ? body.supported === true : body.supported === false,
  String(body.supported));

const post = await call('POST');
check('非 GET ⇒ 405 + `Allow: GET`',
  post.statusCode === 405 && String(post.headers.allow || '').toUpperCase() === 'GET',
  'status=' + post.statusCode + ' allow=' + post.headers.allow);

// 负对照：把注册路径换成根 `/idle` ⇒ 同一个判据必须判红（判据不是恒真）。
{
  const onlyPrefixed = (rs) => rs.length === 1 && rs[0].kind === 'exact'
    && rs[0].path === '/wallpaper-engine/idle' && !rs.some((r) => r.path === '/idle');
  check('负对照：换成根 `/idle` ⇒ 判据判红',
    onlyPrefixed(routes) === true && onlyPrefixed([{ kind: 'exact', path: '/idle' }]) === false);
}

// 收尾：/idle 的探针在 Windows 上是**长驻** powershell（Add-Type 只编一次），测试跑完必须
// 走路由的 disposer 把它收掉，否则本进程会被子进程句柄挂住（审计意见 #535 的配套）。
for (const dispose of disposers) { try { dispose(); } catch { /* ignore */ } }

console.log('');
if (failed) {
  console.log('IDLE-ROUTE CHECKS FAILED — ' + failed + ' 条不合格');
  process.exit(1);
}
console.log('ALL IDLE-ROUTE CHECKS PASSED');
