#!/usr/bin/env node
/**
 * trace-freeze.mjs —— 从**外部进程**经 CDP 给 DSH 页面录一份 Performance trace（#270）。
 *
 * 为什么需要它：整页冻结时 DevTools 自己也在那个被冻住的渲染主线程上，打不开；
 * 但 Electron / Chromium 的远程调试端口仍由浏览器进程持有。本脚本不碰 UI，只连
 * `/json/list` 里那个 page target，发 `Tracing.start` / `Tracing.end`，把事件落成
 * 一个 JSON 文件 —— 冻结照录。
 *
 * 用法（Node ≥ 22，用到内置 WebSocket 与 fetch，零依赖）：
 *   node tools/trace-freeze.mjs --list
 *   node tools/trace-freeze.mjs --port 9222 --seconds 90
 *   node tools/trace-freeze.mjs --port 9222 --seconds 60 --url /wallpaper-engine/ --out trace.json
 *
 * 被录的一方要带调试端口启动：
 *   · 桌面端：`"DSH NEXT.exe" --remote-debugging-port=9222`
 *   · 浏览器：`msedge.exe --remote-debugging-port=9222 http://127.0.0.1:<DSH 端口>`
 *
 * 采集口径（写进 issue 时照这个说）：
 *   1. 先让页面跑到"随时会卡"的状态，然后**开始录**；
 *   2. 复现卡顿（卡完页面恢复后）立刻停（按 --seconds 到点自动停，Ctrl+C 也可提前停）；
 *   3. 把生成的 trace-*.json 拖进 https://ui.perfetto.dev（或 chrome://tracing）看一眼
 *      再上传 —— 重点看 MainThread 上的长任务归属。
 *
 * 判读速查：
 *   · 长任务落在 iframe 的渲染 / WebGL 提交 ⇒ 帧循环被饿死（scene 侧）；
 *   · 落在宿主 DOM / 玻璃 / React 提交 ⇒ UI 侧成本随页面规模上涨；
 *   · 配合插件的 live-guard / framegap 诊断行，按时间戳对齐。
 *
 * 退出码：0 成功；1 连接或录制失败；2 用法错误。
 */
import { writeFileSync } from "node:fs";

const USAGE = `用法：
  node tools/trace-freeze.mjs [--port 9222] [--seconds 90] [--out trace-<ts>.json] [--url <子串>]
  node tools/trace-freeze.mjs --list      # 只打印可录的 page target
  node tools/trace-freeze.mjs --help

启动被录页面时要带 --remote-debugging-port=<port>；本脚本默认连 9222。`;

function fail(message) {
  console.error("[trace-freeze] " + message);
  process.exit(1);
}

function usageError(message) {
  console.error("[trace-freeze] " + message);
  console.error(USAGE);
  process.exit(2);
}

function parseArgs(argv) {
  const out = { port: 9222, seconds: 90, out: "", url: "", list: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const take = () => {
      const value = argv[++i];
      if (value === undefined || value.startsWith("--")) usageError(arg + " 需要一个值");
      return value;
    };
    if (arg === "--help" || arg === "-h") { console.log(USAGE); process.exit(0); }
    else if (arg === "--list") out.list = true;
    else if (arg === "--port") out.port = Number(take());
    else if (arg === "--seconds") out.seconds = Number(take());
    else if (arg === "--out") out.out = take();
    else if (arg === "--url") out.url = take();
    else usageError("未知参数：" + arg);
  }
  if (!Number.isInteger(out.port) || out.port <= 0 || out.port > 65535) usageError("--port 非法");
  if (!Number.isFinite(out.seconds) || out.seconds < 5 || out.seconds > 600) usageError("--seconds 取 5–600");
  return out;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJson(path) {
  const url = "http://127.0.0.1:" + options.port + path;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  } catch (error) {
    fail("连不上 " + url + "（" + (error && error.message ? error.message : error) + "）。\n" +
      "被录页面需要用 --remote-debugging-port=" + options.port + " 启动，端口号与 --port 一致。");
  }
}

/** 极简 CDP 客户端：一请求一应答，事件回调。 */
class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.nextId = 0;
    this.pending = new Map();
    this.onEvent = () => {};
    this.closed = false;
  }
  open() {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("WebSocket 连接超时")), 8000);
      this.ws.onopen = () => { clearTimeout(timer); resolve(); };
      this.ws.onerror = () => { clearTimeout(timer); reject(new Error("WebSocket 连接失败")); };
      this.ws.onclose = () => { this.closed = true; for (const p of this.pending.values()) p.reject(new Error("CDP 连接已关闭")); this.pending.clear(); };
      this.ws.onmessage = (event) => {
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        if (message.id && this.pending.has(message.id)) {
          const pending = this.pending.get(message.id);
          this.pending.delete(message.id);
          if (message.error) pending.reject(new Error(message.error.message || "CDP 错误"));
          else pending.resolve(message.result);
          return;
        }
        if (message.method) this.onEvent(message.method, message.params || {});
      };
    });
  }
  send(method, params = {}) {
    if (this.closed) return Promise.reject(new Error("CDP 连接已关闭"));
    const id = ++this.nextId;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  close() { try { this.ws.close(); } catch { /* ignore */ } }
}

const options = parseArgs(process.argv.slice(2));

const version = await fetchJson("/json/version");
const targets = await fetchJson("/json/list");
const pages = targets.filter((t) => t.type === "page" && t.webSocketDebuggerUrl);

if (options.list) {
  console.log("[trace-freeze] " + version.Browser + "（协议 " + version["Protocol-Version"] + "）");
  if (!pages.length) console.log("（没有可录的 page target）");
  for (const page of pages) console.log("  " + page.title + "\n    " + page.url + "\n    " + page.webSocketDebuggerUrl);
  process.exit(0);
}

const page = options.url
  ? pages.find((p) => String(p.url).includes(options.url)) || pages.find((p) => String(p.title).includes(options.url))
  : pages[0];
if (!page) fail("没有匹配的 page target" + (options.url ? "（--url " + options.url + "）" : "") + "；先跑 --list 看看。");

const outFile = options.out || ("trace-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json");
const cdp = new Cdp(page.webSocketDebuggerUrl);
await cdp.open();

const chunks = [];
let collected = 0;
let resolveComplete;
const complete = new Promise((resolve) => { resolveComplete = resolve; });
cdp.onEvent = (method, params) => {
  if (method === "Tracing.dataCollected" && Array.isArray(params.value)) {
    collected += params.value.length;
    for (const event of params.value) chunks.push(event);
  } else if (method === "Tracing.tracingComplete") {
    resolveComplete();
  }
};

const CATEGORIES = [
  "devtools.timeline",
  "disabled-by-default-devtools.timeline",
  "disabled-by-default-devtools.timeline.frame",
  "blink",
  "blink.user_timing",
  "v8",
  "cc",
  "gpu",
  "viz",
  "latencyInfo",
].join(",");

console.log("[trace-freeze] 录制目标：" + page.url);
console.log("[trace-freeze] " + options.seconds + "s，类别 " + CATEGORIES.split(",").length + " 组 —— 卡顿复现后到点自动停（Ctrl+C 提前停）");

let stopping = false;
async function stop(reason) {
  if (stopping) return;
  stopping = true;
  console.log("[trace-freeze] 停止（" + reason + "），已收 " + collected + " 个事件；等待浏览器落盘…");
  try { await cdp.send("Tracing.end"); } catch (error) { fail("Tracing.end 失败：" + (error && error.message ? error.message : error)); }
  const timeout = sleep(30000).then(() => { throw new Error("等待 Tracing.tracingComplete 超时（30s）"); });
  try { await Promise.race([complete, timeout]); } catch (error) { fail(error.message); }
  cdp.close();
  if (!chunks.length) fail("没有收到任何 trace 事件（页面可能刚重载，或该 target 不允许 Tracing）");
  writeFileSync(outFile, JSON.stringify({ traceEvents: chunks }));
  console.log("[trace-freeze] 已写入 " + outFile + "（" + chunks.length + " 个事件）");
  console.log("[trace-freeze] 打开 https://ui.perfetto.dev 拖入该文件；重点看 MainThread 上的长任务由谁触发。");
  process.exit(0);
}

process.on("SIGINT", () => { stop("Ctrl+C").catch(() => process.exit(1)); });

await cdp.send("Tracing.start", {
  categories: CATEGORIES,
  options: "sampling-frequency=10000",
  transferMode: "ReportEvents",
});
await sleep(options.seconds * 1000);
await stop("到点");
