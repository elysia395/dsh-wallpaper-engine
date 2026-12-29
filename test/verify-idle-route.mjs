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
import { EventEmitter } from 'node:events';
import { registerIdleRoutes, DEPS, parseVideoIdle, videoIdleOffSec, createWindowsIdleProbe, idlePauseConfigured } from '../lib/routes/idle.js';

let failed = 0;
const check = (name, ok, detail) => {
  console.log((ok ? '✓ ' : '✗ ') + name + (detail ? ' — ' + detail : ''));
  if (!ok) failed += 1;
};

const routes = [];
const disposers = [];
const webServer = { register(r) { routes.push(r); return () => {}; } };
let savedSettings = null;
// 行为级零 spawn 证据：路由注入假 spawn 与假 execFile（不碰真实 powershell.exe / powercfg），记录调用次数。
let routeSpawnCalls = 0;
let routeStopCalls = 0;
let powercfgCalls = 0;
const makeFakeProbeProc = () => {
  const dataCbs = [];
  const errCbs = [];
  const proc = {
    pid: 4321,
    stdin: {
      write() {
        queueMicrotask(() => { for (const cb of dataCbs) cb('120 1\n'); });
        return true;
      },
      on(ev, cb) { if (ev === 'error') errCbs.push(cb); },
    },
    stdout: {
      setEncoding() {},
      on(ev, cb) { if (ev === 'data') dataCbs.push(cb); },
      once(ev, cb) { if (ev === 'end') errCbs.push(cb); },
    },
    once() {},
    kill() { routeStopCalls += 1; return true; },
  };
  return proc;
};
const fakeSpawn = (cmd) => { routeSpawnCalls += 1; if (cmd !== 'powershell.exe') throw new Error('unexpected spawn ' + cmd); return makeFakeProbeProc(); };
const fakeExecFile = (cmd, _args, _opts, cb) => {
  if (cmd === 'powercfg') powercfgCalls += 1;
  queueMicrotask(() => cb && cb(null, Buffer.from('AC 0x0000003c\r\nDC 0x000000f0\r\n'), ''));
};

// 注册期不允许 spawn：沙箱里 spawn 会抛 EPERM，能走到下一行就说明是懒取。
let registerError = null;
let syncIdleProbe;
try {
  syncIdleProbe = registerIdleRoutes(webServer, { disposers, base: '/wallpaper-engine', readSettings: () => savedSettings, spawn: fakeSpawn, execFile: fakeExecFile });
} catch (error) {
  registerError = error;
}

check('注册期零 spawn（沙箱里不抛 EPERM）', registerError === null, registerError ? String(registerError.message).split('\n')[0] : '');
check('只注册一条 exact 路由，且是带前缀的 `/wallpaper-engine/idle`',
  routes.length === 1 && routes[0].kind === 'exact' && routes[0].path === '/wallpaper-engine/idle',
  routes.map((r) => r.path).join(','));
check('不抢根路径 `/idle`（#507 的教训）', !routes.some((r) => r.path === '/idle'));
check('注销句柄进 `disposers`（路由注册 + 长驻探针各一条）', disposers.length === 2, String(disposers.length));
check('DEPS 恰好是 disposers / base / readSettings', JSON.stringify(DEPS) === JSON.stringify(['disposers', 'base', 'readSettings']), JSON.stringify(DEPS));
check('宿主设置门控（#650 显式 opt-in）：idleProbeEnabled 必须字面 true 才放行，缺键/null 一律视为未授权',
  idlePauseConfigured(null) === false
  && idlePauseConfigured(undefined) === false
  && idlePauseConfigured({}) === false
  && idlePauseConfigured({ autoPauseEnabled: true, pauseOnIdle: true }) === false
  && idlePauseConfigured({ idleProbeEnabled: false, autoPauseEnabled: true, pauseOnIdle: true }) === false
  && idlePauseConfigured({ idleProbeEnabled: 'true', autoPauseEnabled: true, pauseOnIdle: true }) === false
  && idlePauseConfigured({ idleProbeEnabled: true, autoPauseEnabled: true, pauseOnIdle: true }) === true
  && idlePauseConfigured({ idleProbeEnabled: true }) === true
  && idlePauseConfigured({ idleProbeEnabled: true, autoPauseEnabled: false, pauseOnIdle: true }) === false
  && idlePauseConfigured({ idleProbeEnabled: true, autoPauseEnabled: true, pauseOnIdle: false }) === false);

// 源码判据（审计意见 #535）：探针必须是**长驻** powershell（Add-Type 只编一次），
// 不能每拍现编 C# —— 那会跟 #532 的降 CPU 尖峰直接打架；阈值要同时看交流 / 直流。
const idleSrc = readFileSync(new URL('../lib/routes/idle.js', import.meta.url), 'utf8');
const hasLongLivedProbe = (text) => /createWindowsIdleProbe/.test(text)
  && /IDLE_SERVER_ENCODED/.test(text) && !/measureIdleWindows/.test(text);
check('空闲探针是长驻 PowerShell（Add-Type 只编一次，不每拍现编 C#）', hasLongLivedProbe(idleSrc));
{
  const shortAt = idleSrc.indexOf('if (!hostIdlePauseConfigured() || (IS_WIN && idleProbe.isCircuitOpen()))');
  const getIdleAt = idleSrc.indexOf('getIdleSec((idleSec', shortAt);
  const offSecAt = idleSrc.indexOf('currentOffSec(onAcState)', shortAt);
  check('设置关闭 / 探针熔断时，/idle 在取空闲秒数与刷新 powercfg 前短路',
    shortAt >= 0 && getIdleAt > shortAt && offSecAt > shortAt);
}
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
check('#650 默认 / 无存档设置（idleProbeEnabled 缺省）首次直接 GET：返回 -1/-1 且零 PowerShell、零 powercfg',
  body.idleSec === -1 && body.offSec === -1 && body.locked === false
  && routeSpawnCalls === 0 && powercfgCalls === 0,
  JSON.stringify({ idleSec: body.idleSec, offSec: body.offSec, routeSpawnCalls, powercfgCalls }));

const post = await call('POST');
check('非 GET ⇒ 405 + `Allow: GET`',
  post.statusCode === 405 && String(post.headers.allow || '').toUpperCase() === 'GET',
  'status=' + post.statusCode + ' allow=' + post.headers.allow);

// 宿主侧设置短路：#646 不能只靠客户端内存门控（多窗口 / 旧客户端 / 直接 GET）。
// 关闭任一开关后响应仍保持同一形状，但两个阈值必须是 -1，且不进入探针与 powercfg 路径。
{
  savedSettings = { autoPauseEnabled: true, pauseOnIdle: false };
  const offIdle = await call('GET');
  const offIdleBody = JSON.parse(offIdle.body);
  check('宿主 pauseOnIdle=false ⇒ /idle 短路为 idleSec/offSec=-1',
    offIdle.statusCode === 200 && offIdleBody.supported === (process.platform === 'win32')
      && offIdleBody.idleSec === -1 && offIdleBody.offSec === -1 && offIdleBody.locked === false,
    JSON.stringify(offIdleBody));
  savedSettings = { autoPauseEnabled: false, pauseOnIdle: true, idleProbeEnabled: true };
  const offAuto = await call('GET');
  const offAutoBody = JSON.parse(offAuto.body);
  check('宿主 autoPauseEnabled=false ⇒ /idle 同样短路为 idleSec/offSec=-1',
    offAuto.statusCode === 200 && offAutoBody.idleSec === -1 && offAutoBody.offSec === -1,
    JSON.stringify(offAutoBody));
  savedSettings = { autoPauseEnabled: true, pauseOnIdle: true, idleProbeEnabled: false };
  const offOptIn = await call('GET');
  const offOptInBody = JSON.parse(offOptIn.body);
  check('宿主 idleProbeEnabled=false（其余两键为 true）⇒ 直接 GET 仍短路且不启动 PowerShell/powercfg',
    offOptInBody.idleSec === -1 && offOptInBody.offSec === -1 && routeSpawnCalls === 0 && powercfgCalls === 0,
    JSON.stringify({ body: offOptInBody, routeSpawnCalls, powercfgCalls }));
  savedSettings = { autoPauseEnabled: true, pauseOnIdle: true };
  const legacyMissing = await call('GET');
  const legacyBody = JSON.parse(legacyMissing.body);
  check('宿主升级旧存档缺 idleProbeEnabled（pauseOnIdle 为 true）⇒ 不推定同意，短路且零 spawn',
    legacyBody.idleSec === -1 && legacyBody.offSec === -1 && routeSpawnCalls === 0 && powercfgCalls === 0,
    JSON.stringify({ body: legacyBody, routeSpawnCalls }));
  // 显式三键齐真后进入原探针路径（在 Windows 上会调用注入的假 spawn 与假 powercfg；非 Windows 不 spawn）。
  savedSettings = { idleProbeEnabled: true, autoPauseEnabled: true, pauseOnIdle: true };
  const optedIn = await call('GET');
  const optedBody = JSON.parse(optedIn.body);
  check('三键齐真 opt-in 后 /idle 真正进入探针（Windows 触发假 spawn/powercfg，非 Windows supported:false 且无 spawn）',
    optedIn.statusCode === 200 && optedBody.idleSec === (process.platform === 'win32' ? 120 : -1)
      && (process.platform === 'win32'
        ? (routeSpawnCalls >= 1 && powercfgCalls >= 1)
        : (routeSpawnCalls === 0 && powercfgCalls === 0 && optedBody.supported === false)),
    JSON.stringify({ body: optedBody, routeSpawnCalls, powercfgCalls }));
  // 设置落盘后没有新一轮 GET 也要停止子进程，并结清在途请求。
  const spawnBeforeClose = routeSpawnCalls;
  const pending = call('GET');
  savedSettings = { idleProbeEnabled: false, autoPauseEnabled: true, pauseOnIdle: true };
  syncIdleProbe(savedSettings);
  const cancelled = JSON.parse((await pending).body);
  check('撤销授权时立即停止常驻进程，迟到输出无效',
    routeStopCalls === spawnBeforeClose && cancelled.idleSec === -1 && cancelled.offSec === -1);
  const closedAgain = await call('GET');
  const closedBody = JSON.parse(closedAgain.body);
  check('开启后再关闭 idleProbeEnabled ⇒ 立即短路为 -1/-1 且不再调用探针（含已有子进程）',
    closedBody.idleSec === -1 && closedBody.offSec === -1 && routeSpawnCalls === spawnBeforeClose,
    JSON.stringify({ body: closedBody, spawnBeforeClose, routeSpawnCalls }));
  savedSettings.idleProbeEnabled = true;
  const reopened = JSON.parse((await call('GET')).body);
  check('再次授权可以重新探测，主动停止不计为失败',
    process.platform === 'win32' ? reopened.idleSec === 120 && routeSpawnCalls === 2 : routeSpawnCalls === 0);
  savedSettings = null;
}

// 未注入 readSettings（极端装配缺失）同样 fail-closed：宁可不探测也不自动启动 PowerShell。
{
  const routes2 = [];
  const disposers2 = [];
  let spawn2 = 0;
  registerIdleRoutes({ register(r) { routes2.push(r); return () => {}; } }, {
    disposers: disposers2,
    base: '/wallpaper-engine',
    spawn: () => { spawn2 += 1; return makeFakeProbeProc(); },
    execFile: fakeExecFile,
  });
  const res2 = fakeRes();
  routes2[0].handler({ method: 'GET' }, res2);
  const b2 = JSON.parse(res2.body);
  check('未提供 readSettings 时 /idle fail-closed 短路且零 spawn',
    b2.idleSec === -1 && b2.offSec === -1 && spawn2 === 0,
    JSON.stringify({ body: b2, spawn2 }));
}

// 负对照：把注册路径换成根 `/idle` ⇒ 同一个判据必须判红（判据不是恒真）。
{
  const onlyPrefixed = (rs) => rs.length === 1 && rs[0].kind === 'exact'
    && rs[0].path === '/wallpaper-engine/idle' && !rs.some((r) => r.path === '/idle');
check('负对照：换成根 `/idle` ⇒ 判据判红',
    onlyPrefixed(routes) === true && onlyPrefixed([{ kind: 'exact', path: '/idle' }]) === false);
}

// #646：探针连续失败后必须熔断，不能每 5 分钟重新拉起 PowerShell（安全软件会反复告警）。
// 行为测试用注入的假 spawn，不启动真实 powershell。
const fakeChild = () => {
  const child = new EventEmitter();
  child.pid = 4242;
  child.stdin = new EventEmitter();
  child.stdin.write = () => true;
  child.stdout = new EventEmitter();
  child.stdout.setEncoding = () => {};
  child.kill = () => {};
  return child;
};
const requestOnce = (probe) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('probe callback timeout')), 2000);
  probe.request((idleSec, onAc) => { clearTimeout(timer); resolve({ idleSec, onAc }); });
});

{

  const ds = [];
  let calls = 0;
  let clock = 1000000;
  const probe = createWindowsIdleProbe(ds, {
    spawn: () => {
      calls += 1;
      const c = fakeChild();
      queueMicrotask(() => c.emit('exit', 1));
      return c;
    },
    now: () => clock,
  });
  await requestOnce(probe);
  await requestOnce(probe);
  const twoFails = calls;
  const openAfterTwo = probe.isCircuitOpen();
  clock += 10 * 60 * 1000;
  const third = await requestOnce(probe);
  check('探针连续失败 2 次后熔断：过了原来 5 分钟冷却窗口仍不再 spawn，直接回 -1',
    twoFails === 2 && calls === 2 && openAfterTwo === true && third.idleSec === -1 && third.onAc === -1,
    'calls=' + calls + ' open=' + openAfterTwo + ' third=' + JSON.stringify(third));
  check('负对照：熔断前确实尝试过 2 次', twoFails === 2, 'twoFails=' + twoFails);
  for (const d of ds) d();
}

// 成功应答会清零连续失败计数：失败→成功→失败 后仍应允许下一次 spawn。
{
  const ds = [];
  const behaviors = ['fail', 'ok', 'fail', 'ok'];
  let nextBehavior = 0;
  let calls = 0;
  const probe = createWindowsIdleProbe(ds, {
    spawn: () => {
      calls += 1;
      const c = fakeChild();
      c.stdin.write = () => {
        const behavior = behaviors[nextBehavior++];
        queueMicrotask(() => {
          if (behavior === 'ok') c.stdout.emit('data', '15 1\n');
          else c.emit('exit', 1);
        });
        return true;
      };
      return c;
    },
  });
  const results = [];
  for (let i = 0; i < behaviors.length; i++) results.push(await requestOnce(probe));
  check('成功应答清零失败计数：失败→成功→失败→成功 仍能继续探测',
    calls === 3 && results[1].idleSec === 15 && results[1].onAc === 1
      && results[3].idleSec === 15 && results[3].onAc === 1 && probe.isCircuitOpen() === false,
    'calls=' + calls + ' results=' + JSON.stringify(results));
  for (const d of ds) d();
}

// 超时 / exit 换下来的旧子进程可能继续吐迟到输出；它不能污染新请求的 buffer/队列，
// 更不能把新请求的 failStreak 清零（否则刚建立的熔断会被绕过）。
{
  const ds = [];
  let calls = 0;
  let firstChild = null;
  let secondChild = null;
  const probe = createWindowsIdleProbe(ds, {
    spawn: () => {
      calls += 1;
      const c = fakeChild();
      if (calls === 1) firstChild = c;
      else secondChild = c;
      return c;
    },
  });
  const firstReq = requestOnce(probe);
  firstChild.emit('exit', 1);
  const firstResult = await firstReq;
  const secondReq = requestOnce(probe);
  let secondSettled = false;
  secondReq.then(() => { secondSettled = true; });
  firstChild.stdout.emit('data', '999 1\n');
  await Promise.resolve();
  await Promise.resolve();
  const staleIgnored = secondSettled === false;
  secondChild.stdout.emit('data', '12 1\n');
  const secondResult = await secondReq;
  check('旧子进程迟到 stdout 被身份守卫丢弃，不污染新请求',
    calls === 2 && firstResult.idleSec === -1 && staleIgnored
      && secondResult.idleSec === 12 && secondResult.onAc === 1 && probe.isCircuitOpen() === false,
    'calls=' + calls + ' staleIgnored=' + staleIgnored + ' second=' + JSON.stringify(secondResult));
  for (const d of ds) d();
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
