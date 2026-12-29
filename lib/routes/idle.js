/**
 * routes/idle.js — 「人离开了吗」：`GET /idle`（issue）。
 *
 * 响应（`Cache-Control: no-store`）：
 *   { supported, platform, idleSec, offSec, locked, ts }
 *   · supported  boolean  本平台能不能给出真实的空闲秒数（当前只有 Windows）
 *   · idleSec    number   用户输入空闲秒数；-1 = 这一拍取不到
 *   · offSec     number   电源计划「关闭显示器」秒数；0 = 永不熄屏；-1 = 取不到
 *   · locked     boolean  会话是否锁屏（取不到恒 false —— 平台没有对应 API 时不猜）
 *
 * 存在理由：桌面壳下 `adapterCaps().blurPause` 恒为 false（失焦不暂停），`pauseOnHidden`
 * 只认最小化 / 切页，遮挡复核只看「窗口被盖住」——「人离开但窗口还在前台」这一类**没有任何
 * 暂停判据**，而 Edge 兼容模式刻意把 `<video>` 留在 DOM 里当解码器、场景 BGM 也是
 * 常驻 `<audio>`：只要有正在播放的媒体元素，Chromium 就挂着 `PowerSaveBlocker`，Windows 侧落成
 * `SetThreadExecutionState(ES_DISPLAY_REQUIRED)`（隐含 `ES_SYSTEM_REQUIRED`），系统空闲计时器
 * 被持续重置 ⇒ **整机不睡**。网页侧拿不到「最后一次输入距今多久」，只有宿主能取。
 *
 * 取值来源（为什么不走 electron）：
 *   · 宿主是独立 node 进程（`dsh-desktop-host`），不是 Electron 主进程，`powerMonitor` 通常
 *     取不到；能取到就用（`getSystemIdleTime` / `isSystemLocked`），取不到走**一条长驻的
 *     PowerShell 探针**（见 `createWindowsIdleProbe`）：`Add-Type` 只编一次，之后每个请求
 *     只往 stdin 写一行、从 stdout 读一行。**不要**每次请求都新起 powershell —— 那会每拍
 *     现编一次 C#（csc + `%TEMP%` 落文件），跟本仓的「降 CPU 尖峰」直接打架；
 *   · 「关闭显示器」阈值：`powercfg /q SCHEME_CURRENT SUB_VIDEO VIDEOIDLE` 的十六进制索引。
 *     中文系统的输出是 GBK、标签解出来是乱码，所以**不匹配标签**，只按 `0x…` 出现顺序取
 *     最后两个（交流 / 直流）。最终 `offSec` 按**当前供电**选对应那一支（0 = 当前供电下
 *     永不熄屏，客户端不据空闲阈值暂停）；只有供电来源未知时才退回「两支都 >0 取更早值、
 *     任一支为 0 则取 0」的安全口径（#599：交流 0 + 直流 240 不能被算成交流 240）。
 *     供电来源来自 Electron `powerMonitor.onBatteryPower`，独立宿主走长驻 PowerShell 探针里的
 *     `GetSystemPowerStatus`；
 *   · `locked`：只有 electron `powerMonitor.isSystemLocked` 能给；独立宿主下恒为 `false`
 *     （Win+L 后要等 `idleSec >= offSec` 才会停），这是已知边界，客户端不依赖它单独判离开。
 *
 * 边界：
 *   · 只注册带前缀的那一条（`${BASE}/idle`）—— 根路径 `/idle` 会和别的插件撞车；
 *   · 非 Windows ⇒ `{ supported: false }`，客户端据此不启用这条判据（**不猜、不伪造**）；
 *   · 宿主设置里 `idleProbeEnabled !== true`（#650 默认关，升级缺键视为未授权）或
 *     `autoPauseEnabled === false` 或 `pauseOnIdle === false` ⇒ 直接回
 *     `{ supported, idleSec:-1, offSec:-1, locked:false }`，不 spawn PowerShell、不跑 powercfg
 *     （#646/#650：不能只靠客户端内存门控；多窗口 / 旧客户端 / 直接 GET 也必须短路）；
 *   · Windows 探针连续失败熔断后同样直接回 -1 / -1，直到宿主重启，期间不再 spawn 也不刷新
 *     `powercfg` 缓存；
 *   · 取不到一律 -1 / false，绝不让路由 500：诊断是增强项，抖动不能影响壁纸本身；
 *   · 3 秒内复用上次查询并按经过时间补偿（连点不会每次拉起 powershell），在途查询合并。
 */
import { execFile, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { sendJson } from '../json-response.js';

/** 注入契约（P2-7A / ADR-0013 D12）：本族从 `c` 消费的必需键。 */
export const DEPS = ['disposers', 'base', 'readSettings'];
// 可选注入钩子（仅供路由级测试替换真实进程调用；生产调用点不传入时回落到 child_process 原实现）。
export const OPTIONAL_DEPS = ['spawn', 'execFile'];

const IS_WIN = process.platform === 'win32';

/**
 * 宿主侧门控与客户端 `idlePollingEnabled` 同口径（#650 显式 opt-in）：
 * 必须同时满足持久化 `idleProbeEnabled === true`、总开关非 false、空闲暂停非 false。
 * 没有设置文件 / 升级旧存档缺 `idleProbeEnabled` 时一律视为未同意（fail-closed，绝不由旧默认推定同意）；
 * `autoPauseEnabled` / `pauseOnIdle` 本身默认 true，旧档缺这两键时按默认 true 处理，但新键只认字面 true。
 * @param {Record<string, any> | null | undefined} settings
 * @returns {boolean}
 */
export function idlePauseConfigured(settings) {
  if (!settings || typeof settings !== 'object') return false;
  if (settings.idleProbeEnabled !== true) return false;
  return settings.autoPauseEnabled !== false && settings.pauseOnIdle !== false;
}

/** 熄屏阈值的重取间隔（用户改电源计划后最多 10 分钟跟上）。 */
const VIDEOIDLE_REFRESH_MS = 10 * 60 * 1000;
/** 探针应答超时：首次要等 Add-Type 编完（冷机实测 ~1s），给足余量。 */
const IDLE_REPLY_TIMEOUT_MS = 5000;
/** 连续失败达到此数后熔断，直到宿主进程重启才再试（#646）。 */
const IDLE_FAIL_LIMIT = 2;

/**
 * 长驻探针的 PowerShell 正文：**只编一次** `Add-Type`，之后按行收请求、按行回秒数。
 * 用 `-EncodedCommand`（UTF-16LE base64）传：不随包发 .ps1，也不受 `-Command` 引号重解析影响。
 * 进程空闲时阻塞在 ReadLine，CPU 占用接近 0；生命周期由 `disposers` 收掉。
 */
const IDLE_SERVER_PS = [
  "$src = @'",
  'using System;',
  'using System.Runtime.InteropServices;',
  'public class IdleTime {',
  '  [StructLayout(LayoutKind.Sequential)]',
  '  public struct LII { public uint cbSize; public uint dwTime; }',
  '  [StructLayout(LayoutKind.Sequential)]',
  '  public struct SPS { public byte AC; public byte Flag; public byte Percent; public byte Saver; public uint Life; public uint Full; }',
  '  [DllImport("user32.dll")]',
  '  public static extern bool GetLastInputInfo(ref LII p);',
  '  [DllImport("kernel32.dll")]',
  '  public static extern bool GetSystemPowerStatus(out SPS p);',
  '  public static uint Get() {',
  '    LII l = new LII();',
  '    l.cbSize = (uint)Marshal.SizeOf(l);',
  '    if (!GetLastInputInfo(ref l)) return 0;',
  '    return ((uint)Environment.TickCount - l.dwTime) / 1000;',
  '  }',
  '  public static int OnAc() {',
  '    SPS p;',
  '    if (!GetSystemPowerStatus(out p)) return -1;',
  '    if (p.AC == 1) return 1;',
  '    if (p.AC == 0) return 0;',
  '    return -1;',
  '  }',
  '}',
  "'@",
  'Add-Type -TypeDefinition $src',
  'while ($true) {',
  '  $line = [Console]::In.ReadLine()',
  '  if ($null -eq $line) { break }',
  '  [Console]::Out.WriteLine("{0} {1}", [IdleTime]::Get(), [IdleTime]::OnAc())',
  '  [Console]::Out.Flush()',
  '}',
].join('\n');

const IDLE_SERVER_ENCODED = Buffer.from(IDLE_SERVER_PS, 'utf16le').toString('base64');

/**
 * 解析 `powercfg /q … VIDEOIDLE` 的输出：所有 `0x…` 的最后两个 = 当前交流 / 直流电源设置（秒）。
 * 返回 `{ ac, dc }`；取不到返回 null。0 = 该供电下「永不熄屏」。
 * @param {string} stdout
 * @returns {{ ac: number, dc: number } | null}
 */
export function parseVideoIdle(stdout) {
  const all = [];
  const re = /0x([0-9a-fA-F]{1,8})/g;
  let m;
  while ((m = re.exec(stdout)) !== null) all.push(parseInt(m[1], 16));
  if (all.length < 2) return null;
  return { ac: all[all.length - 2], dc: all[all.length - 1] };
}

/**
 * 按当前供电选择熄屏阈值：onAc=true 交流、false 直流、null/undefined 未知。
 * 返回 0 = 当前供电下永不熄屏（客户端的 offSec > 0 条件自然不触发空闲暂停）；-1 = 取不到。
 * 未知供电来源时：两支都 >0 取更早值（无论插电/电池都不会漏掉真实熄屏点）；任一支为 0
 * 则返回 0，避免把「另一支的 240s」错套到可能正处于「永不熄屏」的供电上（#599）。
 * @param {{ ac: number, dc: number } | null | undefined} parsed
 * @param {boolean | null | undefined} onAc
 * @returns {number}
 */
export function videoIdleOffSec(parsed, onAc) {
  if (!parsed || typeof parsed.ac !== 'number' || typeof parsed.dc !== 'number') return -1;
  const { ac, dc } = parsed;
  if (onAc === true) return ac;
  if (onAc === false) return dc;
  if (ac > 0 && dc > 0) return Math.min(ac, dc);
  return 0;
}

/**
 * 长驻 Windows 空闲探针：按需拉起**一条** powershell（Add-Type 只编一次），之后逐请求
 * 写一行 stdin、读一行 stdout。空闲时阻塞在 ReadLine，几乎不占 CPU；进程随 `disposers`
 * 一起收掉。关闭探测时主动停止子进程并结清在途请求，保留熔断状态。
 * 连续失败达到 IDLE_FAIL_LIMIT 后熔断，直到宿主重启才再试（#646：被安全软件
 * 拦截时不再周期性拉起 PowerShell）；成功应答才清零失败计数。熔断期间一律回 -1。
 * @param {Array<() => void>} disposers
 * @param {{spawn?:Function, now?:Function}} [deps] 测试注入（默认使用真实的 child_process.spawn / Date.now）
 */
export function createWindowsIdleProbe(disposers, deps = {}) {
  const spawnImpl = typeof deps.spawn === 'function' ? deps.spawn : spawn;
  const now = typeof deps.now === 'function' ? deps.now : Date.now;
  let child = null;
  let buffer = '';
  let retryAt = 0;
  let failStreak = 0;
  /** 在途请求队列：`{ cb, timer }`（客户端 15s 一拍，正常最多一条；队列只为兜住并发）。 */
  const queue = [];

  function settle(value, onAc) {
    const item = queue.shift();
    if (!item) return;
    clearTimeout(item.timer);
    try { item.cb(value, onAc); } catch { /* ignore */ }
  }

  function failAll() {
    while (queue.length) settle(-1, -1);
  }

  function stopChild() {
    const dying = child;
    child = null;
    buffer = '';
    // spawn 失败时 Node 的 ChildProcess `pid === undefined`，此时 kill() 既不抛也不返回
    //（守卫 test/verify-child-kill.mjs 的不变量 A）：必须先判 pid 再杀。
    if (dying && dying.pid !== undefined) { try { dying.kill(); } catch { /* ignore */ } }
    failAll();
  }

  /** 异步 spawn 失败 / 超时 / 提前退出统一计入失败；达到上限后熔断到宿主重启。 */
  function markFailure() {
    failStreak += 1;
    // 不能用固定周期重试：安全软件拦截 spawn 时，每次重试都会再次拉起 PowerShell 并触发告警。
    if (failStreak >= IDLE_FAIL_LIMIT) retryAt = Number.POSITIVE_INFINITY;
  }

  function startChild() {
    if (now() < retryAt) return false;
    let spawned = null;
    try {
      spawned = spawnImpl('powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', IDLE_SERVER_ENCODED],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch {
      markFailure();
      return false;
    }
    child = spawned;
    // 身份守卫：被 kill 的旧进程的 exit 回调不能把**新**进程句柄清掉。
    const onGone = () => {
      if (child !== spawned) return;
      child = null;
      buffer = '';
      markFailure();
      failAll();
    };
    spawned.once('exit', onGone);
    spawned.once('error', onGone);
    try {
      // spawn 失败（没有 powershell / 策略拦截）时，stdio 流可能异步发 'error'（EPIPE 等）。
      // 不挂监听就是未捕获异常 ⇒ 会把**宿主进程**带下来；同时计入失败冷却，
      // 不能让失败的探针在每次 /idle 请求上重新编译 Add-Type。
      const onStreamError = () => {
        if (child !== spawned) return;
        markFailure();
        stopChild();
      };
      spawned.stdin.on('error', onStreamError);
      spawned.stdout.on('error', onStreamError);
      spawned.stdout.once('end', onGone);
      spawned.stdout.setEncoding('utf8');
      spawned.stdout.on('data', (chunk) => {
        // 超时被 stopChild 换下来的旧进程仍可能迟到输出；不能让它混进新进程的 buffer/队列，
        // 更不能把新请求的 failStreak 清零（#646 熔断会被迟到 stdout 绕过）。
        if (child !== spawned) return;
        buffer += chunk;
        let nl;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          // Add-Type / PowerShell 的杂项输出（警告、版本横幅）可能混进 stdout：只认
          // `<idle秒数>` 或 `<idle秒数> <onAc 1|0|-1>` 两种行，其它一律跳过。
          // （兼容只回 idle 的旧探针格式：onAc 缺省按 -1 未知处理。）
          const m = /^(\d+)(?:\s+(-?\d+))?$/.exec(line);
          if (!m) continue;
          const onAcValue = m[2] === undefined ? -1 : parseInt(m[2], 10);
          const onAc = onAcValue === 1 || onAcValue === 0 ? onAcValue : -1;
          failStreak = 0;
          retryAt = 0;
          settle(parseInt(m[1], 10), onAc);
        }
      });
    } catch {
      stopChild();
      return false;
    }
    return true;
  }

  function request(cb) {
    if (!child && !startChild()) return cb(-1, -1);
    const timer = setTimeout(() => { markFailure(); stopChild(); }, IDLE_REPLY_TIMEOUT_MS);
    queue.push({ cb, timer });
    try {
      child.stdin.write('idle\n');
    } catch {
      markFailure();
      stopChild();
    }
  }

  disposers.push(() => {
    retryAt = Number.POSITIVE_INFINITY;
    stopChild();
  });
  return { request, stop: stopChild, isCircuitOpen: () => retryAt === Number.POSITIVE_INFINITY };
}

/**
 * @param {any} webServer 宿主 HTTP server（`register()` 形态；`node:http` 的 Server 类型上没有 register，
 *   静态棘轮的 TS2339 基线是 0，这里按其它路由族的写法用 any）
 * @param {{ disposers: Array<() => void>, base: string, readSettings?: () => any, spawn?: Function, execFile?: Function }} c
 */
export function registerIdleRoutes(webServer, c) {
  const { disposers, base: BASE, readSettings, spawn: spawnOpt, execFile: execFileOpt } = c;
  const execFileImpl = typeof execFileOpt === 'function' ? execFileOpt : execFile;

  // ── electron powerMonitor（拿得到就优先用；拿不到不是错误）────────────────────
  let powerMonitor = null;
  let resolvedPm = false;
  function getPowerMonitor() {
    if (resolvedPm) return powerMonitor;
    resolvedPm = true;
    try {
      const require = createRequire(import.meta.url);
      // 非字面量模块名：`tsc --checkJs` 的棘轮基线是 0 错，字面量 `require('electron')`
      // 会因为没有 Electron 的类型声明报 TS2307（宿主里它还经常根本装不到）。
      const ELECTRON_ID = 'electron';
      const el = require(ELECTRON_ID);
      powerMonitor = (el && typeof el === 'object' && el.powerMonitor) || null;
    } catch { powerMonitor = null; }
    return powerMonitor;
  }

  // ── 熄屏阈值 ───────────────────────────────────────────────────────────────
  const video = { ac: null, dc: null, at: 0, busy: false };

  function refreshVideoIdle() {
    if (!IS_WIN || video.busy) return;
    video.busy = true;
    try {
      execFileImpl('powercfg', ['/q', 'SCHEME_CURRENT', 'SUB_VIDEO', 'VIDEOIDLE'],
        { windowsHide: true, timeout: 5000, encoding: 'buffer' }, (err, stdout) => {
          video.busy = false;
          if (err || !stdout) return;
          let text = '';
          try { text = Buffer.isBuffer(stdout) ? stdout.toString('latin1') : String(stdout); } catch { /* ignore */ }
          const parsed = parseVideoIdle(text);
          if (parsed) { video.ac = parsed.ac; video.dc = parsed.dc; video.at = Date.now(); }
        });
    } catch {
      // 沙箱 / 受限环境里 spawn 可能在调用点就抛（不是回调里的 err）⇒ 保持"取不到"。
      video.busy = false;
    }
  }

  function currentOffSec(onAcState) {
    if (!IS_WIN) return -1;
    if (Date.now() - video.at > VIDEOIDLE_REFRESH_MS) refreshVideoIdle();
    if (video.ac === null || video.dc === null) return -1;
    const onAc = onAcState === 1 ? true : onAcState === 0 ? false : null;
    return videoIdleOffSec({ ac: video.ac, dc: video.dc }, onAc);
  }

  // ── 空闲秒数 ───────────────────────────────────────────────────────────────
  // 长驻探针：首次请求才 spawn（注册期零 spawn），之后每拍只读一行输出。
  const idleProbe = createWindowsIdleProbe(disposers, typeof spawnOpt === 'function' ? { spawn: spawnOpt } : {});

  function hostIdlePauseConfigured() {
    if (typeof readSettings !== 'function') return false;
    try { return idlePauseConfigured(readSettings()); } catch { return false; }
  }

  function getIdleSec(cb) {
    const mon = getPowerMonitor();
    const electronOnAc = () => {
      try {
        if (mon && typeof mon.onBatteryPower === 'boolean') return mon.onBatteryPower ? 0 : 1;
        if (mon && typeof mon.isOnBatteryPower === 'function') return mon.isOnBatteryPower() ? 0 : 1;
      } catch { /* 取不到按未知处理 */ }
      return -1;
    };
    if (mon && typeof mon.getSystemIdleTime === 'function') {
      try {
        const n = mon.getSystemIdleTime();
        if (typeof n === 'number' && n >= 0) return cb(n, electronOnAc());
      } catch { /* 回落到平台探针 */ }
    }
    if (!IS_WIN) return cb(-1, -1);
    idleProbe.request(cb);
  }

  // 阈值**懒取**：注册期不 spawn（守卫会只 apply() 不请求；沙箱里 spawn 还可能直接抛），
  // 第一次请求时由 `currentOffSec()` 触发。

  const handler = (req, res) => {
    if ((req.method || 'GET').toUpperCase() !== 'GET') {
      res.statusCode = 405;
      res.setHeader('Allow', 'GET');
      res.end('method not allowed');
      return;
    }
    // 客户端门控不能替代持久化门控：宿主必须自己读同一份持久化 settings 里的 idleProbeEnabled === true，
    // 否则另一个窗口 / 旧客户端 / 直接 GET 在默认状态下仍会拉起 PowerShell（#650 验收项）。
    // 未 opt-in 或总开关/空闲暂停关闭或探针熔断时在此短路：不进 getPowerMonitor/getIdleSec/currentOffSec，
    // 因此既不 spawn powershell.exe，也不执行 powercfg。
    if (!hostIdlePauseConfigured() || (IS_WIN && idleProbe.isCircuitOpen())) {
      idleProbe.stop();
      sendJson(res, 200, {
        supported: IS_WIN,
        platform: process.platform,
        idleSec: -1,
        offSec: -1,
        locked: false,
        ts: Date.now(),
      });
      return;
    }
    let locked = false;
    const mon = getPowerMonitor();
    if (mon && typeof mon.isSystemLocked === 'function') {
      try { locked = !!mon.isSystemLocked(); } catch { /* ignore */ }
    }
    getIdleSec((idleSec, onAcState) => {
      sendJson(res, 200, {
        supported: IS_WIN,
        platform: process.platform,
        idleSec,
        // 关断会用 -1 结清队列，不能在这个回调里又启动 powercfg。
        offSec: idleSec < 0 ? -1 : currentOffSec(onAcState),
        locked,
        ts: Date.now(),
      });
    });
  };

  disposers.push(webServer.register({ kind: 'exact', path: `${BASE}/idle`, handler }));
  // 关闭后客户端不会再发 /idle，必须在设置落盘时收掉常驻探针。
  return (settings) => {
    if (!idlePauseConfigured(settings)) idleProbe.stop();
  };
}
