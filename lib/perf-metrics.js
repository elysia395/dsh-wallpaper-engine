/**
 * perf-metrics.js — #263：本进程 CPU 采样（性能监控扩展的宿主半）。
 *
 * 为什么只有 CPU 留在这里：帧率与帧时间由**渲染侧**直接量（场景取 WebWallGL 的
 * FrameStats、视频取 totalVideoFrames、界面取宿主 rAF），浏览器半自己就能算完并显示；
 * 而 `process.cpuUsage()` 只有 Node 侧拿得到，且必须跨请求保存「上次采样」基线 ——
 * 所以这一份聚合器只承担这一件事。
 *
 * 契约：
 *   · `snapshot()` —— { cpu }：距上次采样的本进程 CPU 百分比（单核 100% 满）。
 *   · `resetPerfMetrics()` —— 清空采样基线（测试用）。
 *
 * 口径：CPU = 两次采样之间 (user + system) 增量 / **单调时钟**增量，单位 %（单核 100% 满；
 * 多线程同时跑可以超过 100%）。首次采样没有基线，
 * 返回 0 —— 调用方（性能监控面板）把 0 当作"还没有基线"显示 —，第二秒起才是真值。
 *
 * 为什么分母不能用 `Date.now()`：那是墙上钟，会被 NTP 校时 / 手动改时间 / 休眠唤醒**回拨**。
 * 回拨后 elapsed 变小（甚至非正），cpu 就会被算成**虚高**或直接**归零**（旧实现靠
 * `elapsed > 0` 兜住非正那一档，所以不会出负数 —— 但归零同样误导：面板显示"CPU 归零"，
 * 排障会被引向"进程没在跑"的错误方向）。`process.hrtime.bigint()` 单调，不受校时影响。
 *
 * 依赖：仅 node:process（ESM、无 React、无 DOM）—— 可直接在 Node 里单元测试。
 */
import { cpuUsage, hrtime } from 'node:process';

/** 上次 CPU 采样。 */
let lastCpu = null;
/** 上次 CPU 采样的单调时钟读数（ns）。null = 无基线。 */
let lastCpuAt = null;

/**
 * 快照本进程 CPU 占用（%，单核 100% 满）。
 * 用 `process.cpuUsage()` 的**增量**除以单调时钟增量 —— 累计值本身没有意义。
 * @returns {{cpu:number}}
 */
export function snapshot() {
  const now = hrtime.bigint();
  const usage = cpuUsage();
  if (!lastCpu || lastCpuAt === null) {
    lastCpu = usage;
    lastCpuAt = now;
    return { cpu: 0 };
  }
  const deltaUs = (usage.user - lastCpu.user) + (usage.system - lastCpu.system);
  const elapsedNs = Number(now - lastCpuAt);
  lastCpu = usage;
  lastCpuAt = now;
  // elapsedNs 恒 > 0（单调时钟不回拨），但仍按非正/非有限兜底：
  // 绝不把 NaN / Infinity 交给面板（它们会让进度条与告警判据失效）。
  if (!(elapsedNs > 0) || !Number.isFinite(deltaUs)) return { cpu: 0 };
  const cpu = Math.max(0, (deltaUs / 1000) / (elapsedNs / 1e6) * 100);
  return { cpu: Number.isFinite(cpu) ? cpu : 0 };
}

/** 清空采样基线（测试用）。 */
export function resetPerfMetrics() {
  lastCpu = null;
  lastCpuAt = null;
}
