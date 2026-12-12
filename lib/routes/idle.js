/**
 * routes/idle.js — 「人离开了吗」：`GET /idle`（issue #525）。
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
 * 暂停判据**，而 1.5.0 起的 Edge 兼容模式刻意把 `<video>` 留在 DOM 里当解码器、场景 BGM 也是
 * 常驻 `<audio>`：只要有正在播放的媒体元素，Chromium 就挂着 `PowerSaveBlocker`，Windows 侧落成
 * `SetThreadExecutionState(ES_DISPLAY_REQUIRED)`（隐含 `ES_SYSTEM_REQUIRED`），系统空闲计时器
 * 被持续重置 ⇒ **整机不睡**。网页侧拿不到「最后一次输入距今多久」，只有宿主能取。
 *
 * 取值来源（为什么不走 electron）：
 *   · 宿主是独立 node 进程（`dsh-desktop-host`），不是 Electron 主进程，`powerMonitor` 通常
 *     取不到；能取到就用（`getSystemIdleTime` / `isSystemLocked`），取不到走平台命令；
 *   · Windows：`user32!GetLastInputInfo` —— 与系统判断「空闲」完全同源（见下面 `IDLE_PS`），
 *     用 `-EncodedCommand` 传而不是 `-File`：不随包发布脚本文件，也不会被参数重解析搞坏；
 *   · 「关闭显示器」阈值：`powercfg /q SCHEME_CURRENT SUB_VIDEO VIDEOIDLE` 的十六进制索引。
 *     中文系统的输出是 GBK、标签解出来是乱码，所以**不匹配标签**，只按 `0x…` 出现顺序取
 *     「倒数第二个 = 当前交流电源设置」，与系统语言无关。
 *
 * 边界：
 *   · 只注册带前缀的那一条（`${BASE}/idle`）—— 根路径 `/idle` 会和别的插件撞车（#507 的教训）；
 *   · 非 Windows ⇒ `{ supported: false }`，客户端据此不启用这条判据（**不猜、不伪造**）；
 *   · 取不到一律 -1 / false，绝不让路由 500：诊断是增强项，抖动不能影响壁纸本身；
 *   · 3 秒内复用上次查询并按经过时间补偿（连点不会每次拉起 powershell），在途查询合并。
 */
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { sendJson } from '../json-response.js';

/** 注入契约（P2-7A / ADR-0013 D12）：本族从 `c` 消费的必需键。 */
export const DEPS = ['disposers', 'base'];

const IS_WIN = process.platform === 'win32';

/** 熄屏阈值的重取间隔（用户改电源计划后最多 10 分钟跟上）。 */
const VIDEOIDLE_REFRESH_MS = 10 * 60 * 1000;
/** 空闲秒数的复用窗口（配合按经过时间补偿）。 */
const IDLE_FRESH_MS = 3000;

/**
 * GetLastInputInfo 的 PowerShell 外壳（一次 Add-Type，取「距最后一次输入」的秒数）。
 * 用 `-EncodedCommand`（UTF-16LE base64）传入：不需要随包发 .ps1，也不受 `-Command`
 * 里引号被重新解析的影响。
 */
const IDLE_PS = [
  "$src = @'",
  'using System;',
  'using System.Runtime.InteropServices;',
  'public class IdleTime {',
  '  [StructLayout(LayoutKind.Sequential)]',
  '  public struct LII { public uint cbSize; public uint dwTime; }',
  '  [DllImport("user32.dll")]',
  '  public static extern bool GetLastInputInfo(ref LII p);',
  '  public static uint Get() {',
  '    LII l = new LII();',
  '    l.cbSize = (uint)Marshal.SizeOf(l);',
  '    if (!GetLastInputInfo(ref l)) return 0;',
  '    return ((uint)Environment.TickCount - l.dwTime) / 1000;',
  '  }',
  '}',
  "'@",
  'Add-Type -TypeDefinition $src',
  '[IdleTime]::Get()',
].join('\n');

const IDLE_ENCODED = Buffer.from(IDLE_PS, 'utf16le').toString('base64');

/**
 * 解析 `powercfg /q … VIDEOIDLE` 的输出：所有 `0x…` 里倒数第二个 = 当前交流电源设置（秒）。
 * @param {string} stdout
 * @returns {number}
 */
function parseVideoIdle(stdout) {
  const all = [];
  const re = /0x([0-9a-fA-F]{1,8})/g;
  let m;
  while ((m = re.exec(stdout)) !== null) all.push(parseInt(m[1], 16));
  if (all.length < 2) return -1;
  return all[all.length - 2];
}

/**
 * @param {any} webServer 宿主 HTTP server（`register()` 形态；`node:http` 的 Server 类型上没有 register，
 *   静态棘轮的 TS2339 基线是 0，这里按其它路由族的写法用 any）
 * @param {{ disposers: Array<() => void>, base: string }} c
 */
export function registerIdleRoutes(webServer, c) {
  const { disposers, base: BASE } = c;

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
  const video = { offSec: -1, at: 0, busy: false };

  function refreshVideoIdle() {
    if (!IS_WIN || video.busy) return;
    video.busy = true;
    try {
      execFile('powercfg', ['/q', 'SCHEME_CURRENT', 'SUB_VIDEO', 'VIDEOIDLE'],
        { windowsHide: true, timeout: 5000, encoding: 'buffer' }, (err, stdout) => {
          video.busy = false;
          if (err || !stdout) return;
          let text = '';
          try { text = Buffer.isBuffer(stdout) ? stdout.toString('latin1') : String(stdout); } catch { /* ignore */ }
          const offSec = parseVideoIdle(text);
          if (offSec >= 0) { video.offSec = offSec; video.at = Date.now(); }
        });
    } catch {
      // 沙箱 / 受限环境里 spawn 可能在调用点就抛（不是回调里的 err）⇒ 保持"取不到"。
      video.busy = false;
    }
  }

  function currentOffSec() {
    if (!IS_WIN) return -1;
    if (Date.now() - video.at > VIDEOIDLE_REFRESH_MS) refreshVideoIdle();
    return typeof video.offSec === 'number' ? video.offSec : -1;
  }

  // ── 空闲秒数 ───────────────────────────────────────────────────────────────
  const idle = { lastSec: -1, at: 0, busy: false, pending: null };

  function measureIdleWindows(cb) {
    try {
      execFile('powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', IDLE_ENCODED],
        { windowsHide: true, timeout: 8000, encoding: 'utf8' }, (err, stdout) => {
          if (err) return cb(-1);
          const n = parseInt(String(stdout || '').trim(), 10);
          cb(Number.isFinite(n) && n >= 0 ? n : -1);
        });
    } catch {
      // 受限环境（沙箱 / 无 powershell）里 spawn 可能在调用点就抛 ⇒ 当作"这一拍取不到"。
      cb(-1);
    }
  }

  function getIdleSec(cb) {
    const mon = getPowerMonitor();
    if (mon && typeof mon.getSystemIdleTime === 'function') {
      try {
        const n = mon.getSystemIdleTime();
        if (typeof n === 'number' && n >= 0) return cb(n);
      } catch { /* 回落到平台命令 */ }
    }
    if (!IS_WIN) return cb(-1);
    // 3 秒内复用上次结果并按经过时间补偿：连点刷新不该每次都拉起 powershell。
    if (idle.lastSec >= 0 && Date.now() - idle.at < IDLE_FRESH_MS) {
      return cb(idle.lastSec + Math.floor((Date.now() - idle.at) / 1000));
    }
    if (idle.busy) {
      if (idle.pending) idle.pending.push(cb); else idle.pending = [cb];
      return;
    }
    idle.busy = true;
    measureIdleWindows((sec) => {
      idle.busy = false;
      if (sec >= 0) { idle.lastSec = sec; idle.at = Date.now(); }
      cb(sec);
      const q = idle.pending || [];
      idle.pending = null;
      for (const fn of q) { try { fn(sec); } catch { /* ignore */ } }
    });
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
    let locked = false;
    const mon = getPowerMonitor();
    if (mon && typeof mon.isSystemLocked === 'function') {
      try { locked = !!mon.isSystemLocked(); } catch { /* ignore */ }
    }
    getIdleSec((idleSec) => {
      sendJson(res, 200, {
        supported: IS_WIN,
        platform: process.platform,
        idleSec,
        offSec: currentOffSec(),
        locked,
        ts: Date.now(),
      });
    });
  };

  disposers.push(webServer.register({ kind: 'exact', path: `${BASE}/idle`, handler }));
}
