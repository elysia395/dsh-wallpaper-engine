#!/usr/bin/env node
/**
 * process-mem-sampler.mjs —— **进程内存/CPU 长窗采样器**（手动工具，不进 `npm run verify` 链）。
 *
 * 回答的问题：**插件跑久了到底有没有在涨？** 泄漏排查最缺的是"连续时间序列"，
 * 而不是某一刻的绝对值。本工具按固定间隔采样目标进程的 工作集 / 私有内存 / CPU / 线程 / 句柄，
 * 落成 CSV，结束时打印每个进程的**增长斜率**（MB/min）与句柄增量。
 *
 * 为什么是手动工具：
 *   · 泄漏判定需要"窗口内单调增长 + 隔离对照（停用插件/换壁纸）"，不是断言，不能进 CI；
 *   · Windows 用 PowerShell 读 WorkingSet/PrivateMemorySize/CPU/Handles，其它平台退化为 RSS。
 *   · 受限沙箱里 spawn 子进程会被拒（EPERM）⇒ 请在普通终端运行。
 *
 * 用法：
 *   node test/tools/process-mem-sampler.mjs                       # 默认 10 分钟 / 20s / 匹配 DSH NEXT
 *   node test/tools/process-mem-sampler.mjs --minutes 30 --interval 20 --match "DSH NEXT"
 *   node test/tools/process-mem-sampler.mjs --match "DSH NEXT|electron" --out .artifacts/mem.csv
 *
 * 输出：CSV（ts,pid,name,ws_mb,priv_mb,cpu_s,threads,handles）+ 结束时的斜率摘要。
 * 退出码：0 = 采到样本；2 = 前置缺失（平台不支持 / 采不到任何进程）。
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const argv = process.argv.slice(2);
const argOf = (name, dflt) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('用法: node test/tools/process-mem-sampler.mjs [--minutes N] [--interval S] [--match 正则] [--out csv]');
  process.exit(0);
}
const MINUTES = Number(argOf('--minutes', '10'));
const INTERVAL_S = Math.max(2, Number(argOf('--interval', '20')));
const MATCH = String(argOf('--match', 'DSH NEXT'));
const OUT = resolve(argOf('--out', join('.artifacts', 'perf', 'mem-samples.csv')));
if (!Number.isFinite(MINUTES) || MINUTES <= 0) {
  console.error('用法错误：--minutes 必须是正数');
  process.exit(2);
}
if (process.platform !== 'win32' && process.platform !== 'linux' && process.platform !== 'darwin') {
  console.error('不支持的平台：' + process.platform);
  process.exit(2);
}

const CSV_HEADER = 'ts,pid,name,ws_mb,priv_mb,cpu_s,threads,handles';
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, CSV_HEADER + '\n', 'utf8');

function readWindows() {
  const script = [
    '$ErrorActionPreference = "SilentlyContinue"',
    'Get-Process | Where-Object { $_.ProcessName -match $env:WE_MEM_MATCH } | ForEach-Object {',
    '  [pscustomobject]@{',
    '    pid = $_.Id; name = $_.ProcessName;',
    '    ws = [math]::Round($_.WorkingSet64 / 1MB, 1);',
    '    priv = [math]::Round($_.PrivateMemorySize64 / 1MB, 1);',
    '    cpu = [math]::Round($_.CPU, 1);',
    '    threads = $_.Threads.Count; handles = $_.HandleCount',
    '  }',
    '} | ConvertTo-Json -Compress',
  ].join('\n');
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
    env: Object.assign({}, process.env, { WE_MEM_MATCH: MATCH }),
  });
  if (r.error) {
    const code = r.error.code || '';
    // 受限沙箱里 spawn 子进程会被拒（EPERM）；别把它说成"没匹配到进程"。
    if (code === 'EPERM' || code === 'EACCES') {
      console.error('无法启动 PowerShell（' + code + '）：当前环境禁止 spawn 子进程。'
        + '请在普通终端（或对脚本放行的环境）里运行本工具。');
      process.exit(2);
    }
    return [];
  }
  if (r.status !== 0 || !r.stdout) return [];
  let parsed;
  try { parsed = JSON.parse(r.stdout); } catch { return []; }
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  return rows.filter((p) => p && p.pid).map((p) => ({
    pid: p.pid, name: p.name,
    ws: Number(p.ws) || 0, priv: Number(p.priv) || 0,
    cpu: Number(p.cpu) || 0, threads: Number(p.threads) || 0, handles: Number(p.handles) || 0,
  }));
}

function readPosix() {
  const re = new RegExp(MATCH);
  const r = spawnSync('ps', ['-eo', 'pid=,comm=,rss=,nlwp='], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  if (r.error) {
    const code = r.error.code || '';
    // 受限沙箱里 spawn 子进程会被拒（EPERM）；别把它说成"没匹配到进程"。
    if (code === 'EPERM' || code === 'EACCES') {
      console.error('无法启动 PowerShell（' + code + '）：当前环境禁止 spawn 子进程。'
        + '请在普通终端（或对脚本放行的环境）里运行本工具。');
      process.exit(2);
    }
    return [];
  }
  if (r.status !== 0 || !r.stdout) return [];
  const rows = [];
  for (const line of r.stdout.split('\n')) {
    const m = /^\s*(\d+)\s+(\S+)\s+(\d+)\s+(\d+)/.exec(line);
    if (!m) continue;
    const name = m[2];
    if (!re.test(name)) continue;
    const rssMb = Number((Number(m[3]) / 1024).toFixed(1));
    rows.push({
      pid: Number(m[1]), name, ws: rssMb, priv: rssMb,
      cpu: 0, threads: Number(m[4]) || 0, handles: 0,
    });
  }
  return rows;
}

const read = process.platform === 'win32' ? readWindows : readPosix;
const deadline = Date.now() + MINUTES * 60 * 1000;
const series = new Map(); // pid -> [{t, priv, handles}]
let samples = 0;

console.log('开始采样：匹配 /' + MATCH + '/，每 ' + INTERVAL_S + 's 一次，共 ' + MINUTES + 'min，写入 ' + OUT);
while (Date.now() < deadline) {
  const ts = new Date().toISOString();
  const rows = read();
  for (const p of rows) {
    appendFileSync(OUT, [ts, p.pid, JSON.stringify(p.name), p.ws, p.priv, p.cpu, p.threads, p.handles].join(',') + '\n', 'utf8');
    const arr = series.get(p.pid) || [];
    arr.push({ t: Date.now(), priv: p.priv, handles: p.handles });
    series.set(p.pid, arr);
  }
  samples += 1;
  if (!rows.length) console.log('  [' + ts.slice(11, 19) + '] 没匹配到进程（检查 --match）');
  await new Promise((r) => { setTimeout(r, INTERVAL_S * 1000); });
}

if (!samples || !series.size) {
  console.error('没采到任何样本：匹配 /' + MATCH + '/ 没有进程');
  process.exit(2);
}

console.log('');
console.log('摘要（斜率 = 私有内存线性回归，MB/min）：');
for (const [pid, pts] of series) {
  if (pts.length < 3) continue;
  const dt = (pts[pts.length - 1].t - pts[0].t) / 60000;
  if (dt <= 0) continue;
  const n = pts.length;
  const x0 = pts[0].t;
  const xs = pts.map((p) => (p.t - x0) / 60000);
  const ys = pts.map((p) => p.priv);
  const sx = xs.reduce((a, b) => a + b, 0), sy = ys.reduce((a, b) => a + b, 0);
  const sxy = xs.reduce((a, x, i) => a + x * ys[i], 0), sxx = xs.reduce((a, x) => a + x * x, 0);
  const slope = (n * sxy - sx * sy) / Math.max(1e-9, n * sxx - sx * sx);
  const first = pts[0], last = pts[pts.length - 1];
  console.log('  pid ' + pid + '：' + n + ' 点 / ' + dt.toFixed(1) + 'min · 私有 '
    + first.priv.toFixed(1) + '→' + last.priv.toFixed(1) + 'MB · 斜率 '
    + (slope >= 0 ? '+' : '') + slope.toFixed(1) + 'MB/min · 句柄 '
    + first.handles + '→' + last.handles);
}
console.log('');
console.log('判读提示：斜率持续为正 + 句柄持续增长才像泄漏；单窗口的正斜率也可能只是 GC 锯齿/会话内容增长。');
console.log('            要下结论，请做"停用插件 / 换壁纸"的隔离对照，或配合 test/tools/diag-stats.mjs。');
console.log('CSV：' + OUT);
