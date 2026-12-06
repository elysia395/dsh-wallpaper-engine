#!/usr/bin/env node
/**
 * diag-stats.mjs —— **现场诊断日志统计器**（手动工具，不进 `npm run verify` 链）。
 *
 * 回答的问题：**这台机器上插件最近到底在干什么、卡在哪里？**
 * 插件把运行期真值写进数据目录下的 `diag/`（`http.jsonl`，8MB 轮转一代）：
 * `live-guard` 长任务、`live-fps` 帧率、`apply` 选中落地、`live-build/live-ready` 启动延迟、
 * `req` 路由、渲染页诊断等。本工具把它汇总成一张可读报表，用于：
 *   · 用户报"卡/慢/闪"时先看现场（不用登门开 DevTools）；
 *   · 改动前后的对照（长任务条数、UI 低帧占比、启动延迟、apply 频度）。
 *
 * 只读：不写、不删、不改用户的诊断日志。
 *
 * 用法：
 *   node test/tools/diag-stats.mjs
 *   node test/tools/diag-stats.mjs --dir "C:/tmp/we-diag"   # 指向 diag 子目录
 *   node test/tools/diag-stats.mjs --json          # 机器可读摘要
 *
 * 退出码：0 = 生成报表；2 = 找不到诊断日志（**不给假绿**）。
 */
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const argOf = (name, dflt) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('用法: node test/tools/diag-stats.mjs [--dir <diag 子目录>] [--json]');
  process.exit(0);
}
const DIR = argOf('--dir', join(homedir(), '.dsh-wallpaper-engine', 'diag'));
const AS_JSON = argv.includes('--json');
const FILES = ['http.jsonl.1', 'http.jsonl'];

const lines = [];
const fileInfo = [];
for (const f of FILES) {
  const p = join(DIR, f);
  let raw;
  try { raw = readFileSync(p, 'utf8'); } catch { continue; }
  let size = 0;
  try { size = statSync(p).size; } catch { /* ignore */ }
  fileInfo.push({ file: f, mb: Number((size / 1048576).toFixed(1)) });
  for (const l of raw.split('\n')) {
    if (!l) continue;
    try { lines.push(JSON.parse(l)); } catch { /* 半行/坏行跳过 */ }
  }
}
if (!lines.length) {
  console.error('找不到可解析的诊断日志：' + DIR + '（先让用户跑一会儿插件再来）');
  process.exit(2);
}
lines.sort((a, b) => a.t - b.t);

const t0 = lines[0].t;
const t1 = lines[lines.length - 1].t;
const spanH = (t1 - t0) / 3600000;
const q = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] : NaN);
const bucketOf = (t) => Math.floor((t - t0) / 21600000); // 6h

const report = {
  dir: DIR,
  files: fileInfo,
  lines: lines.length,
  from: new Date(t0).toISOString(),
  to: new Date(t1).toISOString(),
  spanHours: Number(spanH.toFixed(1)),
};

// 事件构成
const mix = {};
for (const l of lines) {
  const k = l.kind + ':' + (l.event || '');
  mix[k] = (mix[k] || 0) + 1;
}
report.eventMix = mix;

// 6h 桶：总量 / fps / 长任务 / apply / req
const buckets = {};
for (const l of lines) {
  const b = bucketOf(l.t);
  const rec = (buckets[b] = buckets[b] || { total: 0, fps: 0, guard: 0, apply: 0, req: 0 });
  rec.total++;
  if (l.event === 'live-fps') rec.fps++;
  if (l.event === 'live-guard') rec.guard++;
  if (l.event === 'apply') rec.apply++;
  if (l.kind === 'req') rec.req++;
}
report.buckets6h = buckets;

// UI 帧率（live-fps）：按壁纸类型给分位
const fpsRows = [];
for (const l of lines) {
  if (l.event !== 'live-fps') continue;
  const m = /ui=([\d.-]+) web=([\d.-]+) rnd=([\d.-]+) cap=([\d.-]+) win=([\d.]+)s playing=([\d.-]+)/.exec(l.detail || '');
  if (m) fpsRows.push({ type: l.type || '?', ui: +m[1], rnd: +m[3], playing: +m[6] });
}
const byType = {};
for (const r of fpsRows) (byType[r.type] = byType[r.type] || []).push(r);
report.liveFps = {};
for (const [type, rows] of Object.entries(byType)) {
  const uis = rows.map((r) => r.ui).filter((v) => v >= 0).sort((a, b) => a - b);
  const rnds = rows.map((r) => r.rnd).filter((v) => v >= 0).sort((a, b) => a - b);
  const playing = rows.filter((r) => r.playing === 1);
  report.liveFps[type] = {
    samples: rows.length,
    uiP50: q(uis, 0.5), uiP10: q(uis, 0.1), uiP1: q(uis, 0.01), uiMin: uis[0],
    rndP50: q(rnds, 0.5),
    uiUnder30: uis.filter((v) => v < 30).length,
    playingSamples: playing.length,
  };
}
report.liveFpsTotal = { samples: fpsRows.length, uiUnder30: fpsRows.filter((r) => r.ui < 30).length };

// 长任务（live-guard：stall=Nms 才有值）
const guards = [];
for (const l of lines) {
  if (l.event !== 'live-guard') continue;
  const m = /stall=(\d+)ms/.exec(l.detail || '');
  guards.push({
    t: l.t,
    ms: m ? +m[1] : 0,
    glass: /glass=off/.test(l.detail || '') ? 'off' : 'on',
    last: (/last=([^\s]+)/.exec(l.detail || '') || [])[1] || '',
  });
}
const stalls = guards.map((g) => g.ms).filter((v) => v > 0).sort((a, b) => a - b);
report.longTasks = {
  guardLines: guards.length,
  stalls: stalls.length,
  p50: q(stalls, 0.5), p90: q(stalls, 0.9), max: stalls[stalls.length - 1] || 0,
  glassOn: guards.filter((g) => g.glass === 'on' && g.ms > 0).length,
  glassOff: guards.filter((g) => g.glass === 'off').length,
  lastPhase: (() => {
    const c = {};
    for (const g of guards) if (g.last) c[g.last.replace(/:\d+ms@.*$/, '')] = (c[g.last.replace(/:\d+ms@.*$/, '')] || 0) + 1;
    return c;
  })(),
};

// 场景实时渲染启动：live-build → live-ready 延迟
const builds = lines.filter((l) => l.event === 'live-build');
const readies = lines.filter((l) => l.event === 'live-ready');
const lat = [];
for (const b of builds) {
  const r = readies.find((x) => x.t > b.t && x.t - b.t < 60000 && x.id === b.id);
  if (r) lat.push(r.t - b.t);
}
lat.sort((a, b) => a - b);
report.liveBoot = {
  builds: builds.length,
  readies: readies.length,
  latencyMs: { p50: q(lat, 0.5), p90: q(lat, 0.9), max: lat[lat.length - 1] || 0, n: lat.length },
};

// apply 频度与集中度
const applies = lines.filter((l) => l.event === 'apply');
const perMin = {};
for (const a of applies) { const k = Math.floor(a.t / 60000); perMin[k] = (perMin[k] || 0) + 1; }
const ids = {};
for (const a of applies) ids[a.id || a.detail] = (ids[a.id || a.detail] || 0) + 1;
report.apply = {
  total: applies.length,
  distinctIds: Object.keys(ids).length,
  topIds: Object.entries(ids).sort((a, b) => b[1] - a[1]).slice(0, 5),
  stormMinutes: Object.values(perMin).filter((n) => n >= 10).length,
  peakPerMin: Math.max(0, ...Object.values(perMin)),
};

// 路由请求构成（req 事件；宿主只记采样/去重后的）
const routes = {};
for (const l of lines) {
  if (l.kind !== 'req') continue;
  const k = String(l.route || '?');
  routes[k] = (routes[k] || 0) + 1;
}
report.requests = Object.entries(routes).sort((a, b) => b[1] - a[1]).slice(0, 12);

// 可疑行（错误/失败/超时）。⚠️ 不能拿裸 `fail` 匹配：渲染页心跳行里正常带着 `fails=0`，
// 会把几万条健康心跳算成"可疑"。
const suspicious = {};
for (const l of lines) {
  const s = String(l.msg || l.event || '');
  const hit = /error|failed|failure|timeout|crash|超时|失败|丢失|异常/i.test(s);
  if (!hit) continue;
  if (/fails=0/.test(s) && !/error|failed|failure|timeout|crash/i.test(s)) continue;
  const k = s.replace(/\d+/g, 'N').slice(0, 90);
  suspicious[k] = (suspicious[k] || 0) + 1;
}
report.suspicious = Object.entries(suspicious).sort((a, b) => b[1] - a[1]).slice(0, 10);

if (AS_JSON) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

console.log('诊断日志：' + report.dir + '（' + report.files.map((f) => f.file + '=' + f.mb + 'MB').join(' / ') + '）');
console.log('行数 ' + report.lines + ' · 时间 ' + report.from + ' → ' + report.to + '（' + report.spanHours + 'h）');
console.log('');
console.log('事件构成：' + Object.entries(mix).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => k + '=' + v).join(' '));
console.log('');
console.log('6h 桶：total/fps/guard/apply/req');
for (const [b, r] of Object.entries(buckets)) console.log('  #' + b, JSON.stringify(r));
console.log('');
console.log('UI 帧率（live-fps）：');
for (const [type, v] of Object.entries(report.liveFps)) {
  console.log('  ' + type + ': n=' + v.samples + ' ui p50/p10/p1=' + v.uiP50 + '/' + v.uiP10 + '/' + v.uiP1
    + ' rnd p50=' + v.rndP50 + ' <30fps=' + v.uiUnder30 + '（playing=1 样本 ' + v.playingSamples + '）');
}
console.log('');
console.log('长任务（live-guard）：stall ' + report.longTasks.stalls + ' 条，p50=' + report.longTasks.p50
  + 'ms p90=' + report.longTasks.p90 + 'ms max=' + report.longTasks.max + 'ms；glass on/off='
  + report.longTasks.glassOn + '/' + report.longTasks.glassOff);
console.log('  停顿前最后相位：' + JSON.stringify(report.longTasks.lastPhase));
console.log('场景启动 build→ready：n=' + report.liveBoot.latencyMs.n + ' p50=' + report.liveBoot.latencyMs.p50
  + 'ms p90=' + report.liveBoot.latencyMs.p90 + 'ms max=' + report.liveBoot.latencyMs.max + 'ms');
console.log('apply：total=' + report.apply.total + ' distinctIds=' + report.apply.distinctIds
  + ' stormMinutes(>=10/min)=' + report.apply.stormMinutes + ' peak=' + report.apply.peakPerMin + '/min');
console.log('  top ids：' + JSON.stringify(report.apply.topIds));
console.log('路由（req 采样）：' + JSON.stringify(report.requests));
console.log('可疑行：' + (report.suspicious.length ? '' : '（无）'));
for (const [k, v] of report.suspicious) console.log('  ' + v + '× ' + k);
console.log('');
console.log('注：live-guard 的 stall 采样自带节流（被并掉的用 (+N) 带出）；后台/隐藏页的 live-fps 低值属预期。');
