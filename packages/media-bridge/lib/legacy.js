/**
 * legacy.js — 「系统正在播放」的两路数据源（宿主侧实现，现为**回落路径**）。
 *
 * 首选实现是 media-bridge 子进程（packages/media-bridge/lib/supervisor.js：
 * macOS 走 MediaRemote + CoreAudio Process Tap、Windows 走 GSMTC + WASAPI、
 * Linux 走 MPRIS + PulseAudio/PipeWire，三平台同一套 API）。本文件保留一个版本
 * 做兜底：产物取不到、子进程起不来、协议版本不匹配、或连续崩溃超预算时，**媒体后端门面**
 * （packages/media-bridge/lib/backend.js 的 `createMediaBackend()`）自动切回这里 —— 能力降级，但功能不消失。
 *
 * 两路数据源：
 *
 *   1. 音频频谱（64 段）：macOS 走随包分发的 CoreAudio Process Tap 小工具
 *      （packages/media-bridge/lib/audio-tap.swift，首次使用用 swiftc -O 编译并缓存；采集的是**系统输出**
 *      的 loopback，不是麦克风）；Linux/Windows 走 ffmpeg + monitor/虚拟设备。
 *      统一输出 64 段（0-255），由宿主 /audio-spectrum 提供。
 *   2. Now Playing（歌名/歌手/专辑/播放态/进度/封面）：macOS 用 media-control
 *      （系统级 MediaRemote）；Linux 用 playerctl（MPRIS）。Windows 没有（回落
 *      路径不提供 Windows 的媒体集成，那条只有中间件有）。
 *
 * 设计约束：
 *   - **懒启动**：宿主第一次被问到数据时才启动（macOS 首次会触发「音频录制」授权
 *     弹窗；没人用就不该弹、也不该花几十秒编译）。
 *   - **全程可降级**：任何一环不可用都只改 status/hint（供设置界面引导），
 *     绝不影响壁纸本身 —— 渲染页在没有数据时仍用内置模拟源。
 *   - Linux / Windows 未安装依赖时**回落模拟源**（status=unavailable + 安装引导），
 *     符合「有则用、无则回落」的产品约定。
 */
import { spawn as spawnDefault, execFile } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, statSync, renameSync, writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchImageFromUrl, sniffImage } from './url-source.js';

const BANDS = 64;
/** 本地封面文件的大小上限（`file:` 封面来自播放器广播，属外部输入）。 */
const ARTWORK_MAX_BYTES = 10 * 1024 * 1024;

/**
 * 读 `file:` 封面：只接受常规文件、≤10MB、且首块是真实图片魔数。
 * `fileURLToPath` 负责还原 `file:///C:/…` / `file:///tmp/…`（手写去前缀在 Windows 上会
 * 留下 `/C:/…` 这种非法路径）；符号链接一律拒绝。
 * @param {string} rawUrl
 * @returns {{ buffer: Buffer, mime: string }}
 */
function readLocalArtwork(rawUrl) {
  const p = fileURLToPath(String(rawUrl));
  const lst = lstatSync(p);
  if (lst.isSymbolicLink() || !lst.isFile()) throw new Error('artwork-not-a-file');
  if (!(lst.size > 0) || lst.size > ARTWORK_MAX_BYTES) throw new Error('artwork-too-large');
  const buffer = readFileSync(p);
  const kind = sniffImage(buffer);
  if (!kind) throw new Error('artwork-not-an-image');
  return { buffer, mime: kind.mime };
}
const SELF_DIR = dirname(fileURLToPath(import.meta.url));
/** audio-tap.swift 随本包走（与本文件同目录）—— P-F 出户后本文件在 `packages/media-bridge/lib/`，不再跨包指向主包 `lib/`。 */
const TAP_SWIFT = resolve(SELF_DIR, 'audio-tap.swift');

// ── 迷你 radix-2 FFT（Linux/Windows 的 ffmpeg 源用；macOS 的 Swift 工具自带 vDSP）──
/** 原地复数 FFT（长度必须是 2 的幂）。 */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cwr = 1;
      let cwi = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k];
        const ui = im[i + k];
        const vr = re[i + k + len / 2] * cwr - im[i + k + len / 2] * cwi;
        const vi = re[i + k + len / 2] * cwi + im[i + k + len / 2] * cwr;
        re[i + k] = ur + vr;
        im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr;
        im[i + k + len / 2] = ui - vi;
        const nwr = cwr * wr - cwi * wi;
        cwi = cwr * wi + cwi * wr;
        cwr = nwr;
      }
    }
  }
}

/**
 * PCM（Float32，长度 2 的幂）→ 64 段（0-255）。
 * 分箱与 dB 映射和 Swift 端一致，保证 macOS 与 ffmpeg 两路观感相同。
 */
function bandsFromPcm(samples, out) {
  const n = samples.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    // Hann 窗
    re[i] = samples[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  }
  fft(re, im);
  const half = n / 2;
  const usable = half * 0.72; // 截掉最高频段（能量极微）
  const lo = 2;
  for (let b = 0; b < BANDS; b++) {
    const f0 = lo + Math.floor(usable * (b / BANDS) ** 2);
    const f1 = Math.max(f0 + 1, lo + Math.floor(usable * ((b + 1) / BANDS) ** 2));
    let peak = 0;
    for (let f = f0; f < f1 && f < half; f++) {
      const mag = Math.sqrt(re[f] * re[f] + im[f] * im[f]) / n;
      if (mag > peak) peak = mag;
    }
    const db = 20 * Math.log10(Math.max(peak, 1e-7));
    const norm = Math.max(0, Math.min(1, (db + 70) / 70));
    out[b] = Math.round(norm * 255);
  }
  return out;
}

/**
 * `execFile` 的 Promise 版：命令不存在 / 超时都收成一个 { err } 结果，不抛。
 * 本文件的探测命令（pactl / ffmpeg / swiftc）以前用 spawnSync，最坏会把宿主事件循环
 * 钉住 5–180s；改成异步后探测期间 /audio-spectrum 等路由照常应答。
 */
function execFileAsync(cmd, args, opts) {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { ...opts, encoding: 'utf8' }, (err, stdout, stderr) => {
        resolve({ err, stdout: stdout || '', stderr: stderr || '', status: err ? (typeof err.code === 'number' ? err.code : 1) : 0 });
      });
    } catch (err) {
      resolve({ err, stdout: '', stderr: '', status: 1 });
    }
  });
}

/** 平台默认的系统音频采集方式（Linux/Windows）。返回 { args, hint } 或 null。 */
async function detectFfmpegSource(platform) {
  if (platform === 'linux') {
    let monitor = '@DEFAULT_MONITOR@'; // PipeWire / PA 的 ffmpeg pulse 后端支持该别名
    try {
      const r = await execFileAsync('pactl', ['info'], { timeout: 3000, windowsHide: true });
      const sink = r.status === 0 ? (/Default Sink:\s*(\S+)/.exec(r.stdout || '') || [])[1] : null;
      if (sink) monitor = sink + '.monitor';
    } catch { /* 用别名兜底 */ }
    return {
      args: ['-hide_banner', '-loglevel', 'error', '-f', 'pulse', '-i', monitor,
             '-f', 's16le', '-ac', '1', '-ar', '16000', '-'],
      hint: '需要 ffmpeg 与 PulseAudio/PipeWire（monitor 源）',
    };
  }
  if (platform === 'win32') {
    let dev = null;
    try {
      const r = await execFileAsync('ffmpeg', ['-hide_banner', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'],
        // windowsHide：GUI 宿主（Electron / DSH Desktop）里 spawn 控制台子进程会闪黑框
        { timeout: 5000, windowsHide: true });
      const text = (r.stdout || '') + (r.stderr || '');
      const m = /"([^"]*(?:Stereo Mix|立体声混音|CABLE Output|VB-Audio)[^"]*)"/i.exec(text);
      if (m) dev = m[1];
    } catch { /* ignore */ }
    if (!dev) {
      return {
        args: null,
        hint: '未检测到系统音频采集设备：请在「声音设置 → 录制」启用「立体声混音」，或安装 VB-Cable 虚拟声卡后重试（未启用时壁纸回落模拟频谱）',
      };
    }
    return {
      args: ['-hide_banner', '-loglevel', 'error', '-f', 'dshow', '-i', `audio=${dev}`,
             '-f', 's16le', '-ac', '1', '-ar', '16000', '-'],
      hint: String(dev),
    };
  }
  return null;
}

/**
 * @param {object} o
 * @param {string} o.dataDir 插件数据目录 —— 只用于 macOS 音频 tap 的编译产物
 *   （`<dataDir>/bin/we-audio-tap`，属工具链，不随「缓存位置」走）。
 * @param {string|(() => string)} [o.cacheBaseDir] 缓存根（见 `lib/kernel/data-dir.js` 的 `cacheBaseDir()`）：
 *   封面缓存落 `<cacheBaseDir>/artwork`。缺省 `<dataDir>/cache`，行为与从前逐字一致；
 *   传访问器时**每写一次封面现问一次**（改了「缓存位置」不必重启宿主）。
 * @param {(text: any, level?: string) => void} [o.log] 日志被调用面（`log(msg, level?)`）；缺省空实现。
 * @param {boolean} [o.audio] 音频频谱开关（跟用户设置走：路由族 `ensureMedia()` 每次现读设置，
 *   由媒体后端门面 `backend.js` 按需构造本实现时传入）。
 * @param {any} [o.spawnImpl] 仅单测：替换 `child_process.spawn`。
 * @param {any} [o.detectSourceImpl] 仅单测：替换系统音频采集源探测。
 * @param {any} [o.compileTapImpl] 仅单测：替换 macOS `we-audio-tap` 的 swift 编译调用。
 * @param {string} [o.platform] 仅单测：替换平台判定（默认 `process.platform`）。
 */
export function createMediaBridge({ dataDir, cacheBaseDir = join(dataDir, 'cache'), log = () => {}, audio = true, spawnImpl = null, detectSourceImpl = null, compileTapImpl = null, platform = process.platform }) {
  // 可注入的 spawn / 采集源探测 / 平台名仅供单测稳定驱动音频热开关；生产走原生实现。
  const spawn = spawnImpl || spawnDefault;
  const detectAudioSource = detectSourceImpl || detectFfmpegSource;
  const cacheRoot = () => (typeof cacheBaseDir === 'function' ? cacheBaseDir() : cacheBaseDir);
  const state = {
    audio: { status: 'idle', hint: '' },       // idle|compiling|running|denied|unavailable
    nowPlaying: { status: 'idle', hint: '' },  // idle|running|unavailable
  };
  let spectrum = new Uint8Array(BANDS);
  let np = null;          // setMedia 的 wire（无播放时 null）
  let artworkFile = null; // 封面缓存文件（供 /now-playing/artwork）
  let artworkMime = '';   // 封面实际 MIME（路由按它回 Content-Type）
  let artworkKey = '';
  // 封面后缀白名单：媒体源给的 MIME 决定存什么后缀（存错后缀 = 浏览器按错误
  // 类型解码，PNG 会直接不显示）。
  const ARTWORK_EXT = {
    'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png',
    'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp',
  };
  /** 写封面缓存并清掉其它后缀的旧文件（否则路由可能继续发上一条封面）。 */
  function writeArtwork(buf, mime) {
    try {
      const ext = ARTWORK_EXT[String(mime || '').toLowerCase()] || 'jpg';
      const dir = join(cacheRoot(), 'artwork');
      mkdirSync(dir, { recursive: true });
      for (const e of new Set(Object.values(ARTWORK_EXT))) {
        if (e !== ext) { try { unlinkSync(join(dir, 'now-playing.' + e)); } catch { /* ignore */ } }
      }
      const f = join(dir, 'now-playing.' + ext);
      writeFileSync(f, buf);
      artworkFile = f;
      artworkMime = mime || 'image/jpeg';
      return true;
    } catch {
      return false;
    }
  }
  let audioProc = null;
  let audioEnabled = audio !== false;
  let audioGen = 0;
  let tapBinaryBuilding = null;
  let npTimer = null;
  let started = false;
  let stopped = false;

  const setAudio = (status, hint = '') => { state.audio = { status, hint }; };

  // ── macOS：Swift 工具（编译缓存 + 64 字节帧解析）────────────────────────────
  async function ensureTapBinary() {
    const src = TAP_SWIFT;
    const bin = join(dataDir, 'bin', 'we-audio-tap');
    try {
      if (existsSync(bin) && statSync(bin).mtimeMs >= statSync(src).mtimeMs) return bin;
    } catch { /* 继续编译 */ }
    // 编译一次、多个调用共用：首次交互切到 background 再切回 interactive 时，可能两次
    // startAudio 都落在冷编译窗口；若各起一个 swiftc 共用 bin.tmp，会互相覆盖/rename 竞争。
    if (tapBinaryBuilding) {
      if (audioEnabled && !stopped) setAudio('compiling');
      return tapBinaryBuilding;
    }
    const building = (async () => {
      if (audioEnabled && !stopped) setAudio('compiling');
      mkdirSync(dirname(bin), { recursive: true });
      // swiftc -O 首次可能跑几十秒：异步执行，期间宿主事件循环照常转（旧 spawnSync 会钉死 180s）。
      const r = compileTapImpl
        ? await compileTapImpl(src, bin + '.tmp')
        : await execFileAsync('swiftc', ['-O', src, '-o', bin + '.tmp'], { timeout: 180000, windowsHide: true });
      if (r && (r.err || r.status !== 0)) {
        // 编译失败时用户可能已切回 background：别把 off 覆盖成 unavailable。
        if (audioEnabled && !stopped) {
          setAudio('unavailable', '未找到 Swift 编译器（Xcode Command Line Tools）—— 安装后重试；当前回落模拟频谱');
        }
        return null;
      }
      try { renameSync(bin + '.tmp', bin); } catch { /* ignore */ }
      return bin;
    })();
    tapBinaryBuilding = building;
    try { return await building; }
    finally { if (tapBinaryBuilding === building) tapBinaryBuilding = null; }
  }

  function stopAudio() {
    audioGen += 1;
    if (audioProc && audioProc.pid !== undefined) { try { audioProc.kill(); } catch { /* ignore */ } }
    audioProc = null;
    spectrum = new Uint8Array(BANDS);
    setAudio('off', '已在设置中关闭「系统音频反应」');
  }

  function spawnTap(bin, gen) {
    if (stopped || !audioEnabled || gen !== audioGen) return; // await 编译期间已 stop()/关闭
    let acc = Buffer.alloc(0);
    const proc = spawn(bin, [], { stdio: ['ignore', 'pipe', 'pipe'] });
    audioProc = proc;
    proc.stdout.on('data', (c) => {
      if (audioProc !== proc) return;
      acc = Buffer.concat([acc, c]);
      while (acc.length >= BANDS) {
        spectrum = new Uint8Array(acc.subarray(0, BANDS));
        acc = acc.subarray(BANDS);
      }
    });
    proc.stderr.on('data', (c) => {
      if (audioProc !== proc) return;
      const m = String(c);
      if (/tap-create-failed/.test(m)) {
        setAudio('denied', '未获得「音频录制」权限：请在「系统设置 → 隐私与安全性 → 音频录制」中勾选 DSH Desktop（或你的终端/DSH 宿主），然后重试');
      } else if (/ready/.test(m)) {
        setAudio('running');
      } else if (/failed/.test(m)) {
        setAudio('unavailable', m.trim().slice(0, 200));
      }
    });
    proc.on('error', (err) => {
      // 必须挂：`spawn` 失败（二进制不存在/不可执行）是**异步**发到 'error' 事件上的，
      // 而 `try/catch` 只挡得住同步抛。没人监听时 Node 直接抛 Unhandled 'error' event ⇒
      // 整个宿主半边进程崩死（不是某条路由 500）。同形于下面的 exit 处理器。
      if (audioProc === proc) audioProc = null;
      if (!stopped && audioEnabled && gen === audioGen) setAudio('unavailable', String((err && err.message) || err));
    });
    proc.on('exit', (code) => {
      if (audioProc === proc) audioProc = null;
      if (!stopped && audioEnabled && gen === audioGen && state.audio.status === 'running') {
        setAudio('unavailable', `采集进程退出（code ${code}）`);
      }
    });
  }

  // ── Linux/Windows：ffmpeg + monitor/虚拟设备 ───────────────────────────────
  function spawnFfmpeg(spec, gen) {
    if (stopped || !audioEnabled || gen !== audioGen) return; // 探测 await 期间已 stop()/关闭
    let carry = Buffer.alloc(0);
    const N = 1024; // 16k 采样 → 64ms 窗口（bin ≈ 15.6Hz）
    const proc = spawn('ffmpeg', spec.args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      // Windows 上必须带：否则 ffmpeg 会开一个可见的控制台窗口（黑框）
      windowsHide: true,
    });
    audioProc = proc;
    setAudio('running', spec.hint);
    proc.stdout.on('data', (c) => {
      if (audioProc !== proc) return;
      carry = Buffer.concat([carry, c]);
      const need = N * 2; // s16le
      while (carry.length >= need) {
        const chunk = carry.subarray(0, need);
        carry = carry.subarray(need);
        const f = new Float32Array(N);
        for (let i = 0; i < N; i++) f[i] = chunk.readInt16LE(i * 2) / 32768;
        bandsFromPcm(f, spectrum);
      }
    });
    proc.stderr.on('data', (c) => {
      if (audioProc !== proc) return;
      const m = String(c).trim();
      if (m) log('ffmpeg: ' + m.slice(0, 200), 'info');
    });
    proc.on('error', (err) => {
      // 必须挂：`ffmpeg` 不在 PATH 时 spawn 失败是以 'error' 事件异步到达的，没有监听就
      // 变成 Unhandled 'error' event ⇒ 宿主半边进程整只崩掉（`detectFfmpegSource` 只探
      // 设备，不校验 ffmpeg 是否存在）。同形于下面的 exit 处理器。
      if (audioProc === proc) audioProc = null;
      if (!stopped && audioEnabled && gen === audioGen) setAudio('unavailable', String((err && err.message) || err));
    });
    proc.on('exit', (code) => {
      if (audioProc === proc) audioProc = null;
      if (!stopped && audioEnabled && gen === audioGen && state.audio.status === 'running') {
        setAudio('unavailable', `ffmpeg 退出（code ${code}）`);
      }
    });
  }

  async function startAudio() {
    if (!audioEnabled || stopped) return;
    const gen = ++audioGen;
    try {
      if (platform === 'darwin') {
        const bin = await ensureTapBinary();
        if (stopped || !audioEnabled || gen !== audioGen || !bin) return;
        spawnTap(bin, gen);
        return;
      }
      if (platform === 'linux' || platform === 'win32') {
        const spec = await detectAudioSource(platform);
        if (stopped || !audioEnabled || gen !== audioGen) return;
        if (!spec || !spec.args) {
          setAudio('unavailable', spec ? spec.hint : '当前平台不支持系统音频采集，回落模拟频谱');
          return;
        }
        spawnFfmpeg(spec, gen);
        return;
      }
      setAudio('unavailable', '当前平台不支持系统音频采集，回落模拟频谱');
    } catch (err) {
      // 异步探测/编译失败只改 status，绝不让异常变成 unhandled rejection 带走宿主。
      if (!stopped && audioEnabled && gen === audioGen) setAudio('unavailable', String((err && err.message) || err));
    }
  }

  // ── Now Playing ────────────────────────────────────────────────────────────
  // 例行轮询是否支持 --no-artwork：新版 media-control 默认会把封面 base64 一起吐出来
  //（每秒几百 KB JSON），例行心跳只需要曲目信息；换曲那次才连封面一起取。
  // 老版本没有这个开关 → 失败后回退成不带参数，只回退一次。
  let npNoArtwork = true;

  function pollNowPlaying() {
    if (stopped) return;
    if (platform === 'darwin') {
      const args = npNoArtwork ? ['get', '--no-artwork'] : ['get'];
      execFile('media-control', args, { timeout: 3000 }, (err, stdout) => {
        if (err && npNoArtwork) {
          // 老版本不认这个 flag：关掉它重试一次（本次先当失败处理，下个 tick 就好）
          npNoArtwork = false;
          return;
        }
        if (stopped) return;
        if (err) {
          state.nowPlaying = { status: 'unavailable', hint: '需要 media-control（brew install media-control）' };
          np = null;
          return;
        }
        try {
          const o = JSON.parse(stdout);
          const has = Boolean(o && (o.title || o.artist));
          np = has ? {
            hasMedia: true,
            title: String(o.title || ''),
            artist: String(o.artist || ''),
            album: String(o.album || ''),
            playing: Boolean(o.playing),
            state: o.playing ? 1 : 2,
            position: Number(o.elapsedTime) || 0,
            duration: Number(o.duration) || 0,
            thumbnail: artworkFile ? '/wallpaper-engine/now-playing/artwork' : undefined,
          } : null;
          state.nowPlaying = { status: 'running', hint: '' };
          if (has) takeArtworkMac(o);
        } catch { /* 非 JSON：忽略本次 */ }
      });
      return;
    }
    if (platform === 'linux') {
      execFile('playerctl', ['metadata', '--format', '{{title}}\t{{artist}}\t{{album}}\t{{status}}\t{{mpris:artUrl}}'],
        { timeout: 3000 }, (err, stdout) => {
          if (stopped) return;
          if (err) {
            state.nowPlaying = { status: 'unavailable', hint: '需要 playerctl（apt/dnf/pacman 安装后重试）' };
            np = null;
            return;
          }
          const [title, artist, album, status, art] = String(stdout).trim().split('\t');
          const has = Boolean(title);
          // MPRIS 的 artUrl 可能是 http(s) 远端地址：下载到本地缓存，宿主统一用
          // 自己的 /now-playing/artwork 提供（远端 URL 在沙箱壁纸里既跨源、又可能
          // 需要 Referer）。
          const artKey = `${title || ''}|${artist || ''}|${art || ''}`;
          if (has && artKey !== artworkKey) {
            artworkKey = artKey;
            // [security] `mpris:artUrl` 由**播放器**广播，是外部输入：远程封面必须走
            // url-source 的安全抓取器（私网 SSRF 黑名单 + 地址钉扎 + 大小上限 + 图片魔数），
            // 本地 `file:` 封面则只接受 ≤10MB 的真实图片。此前直接 `fetch()` / `readFileSync()`
            // ⇒ 一个恶意播放器就能让宿主去读任意本地文件、或探测内网端口。
            if (/^https?:/i.test(String(art || ''))) {
              fetchImageFromUrl(String(art), { maxBytes: ARTWORK_MAX_BYTES, timeoutMs: 5000 })
                .then(({ buffer, mime }) => { writeArtwork(buffer, mime); })
                .catch(() => { artworkFile = null; artworkMime = ''; });
            } else if (/^file:/i.test(String(art || ''))) {
              try { const a = readLocalArtwork(String(art)); writeArtwork(a.buffer, a.mime); }
              catch { artworkFile = null; artworkMime = ''; }
            }
          }
          np = has ? {
            hasMedia: true, title: title || '', artist: artist || '', album: album || '',
            playing: status === 'Playing', state: status === 'Playing' ? 1 : 2,
            thumbnail: art || undefined,
          } : null;
          state.nowPlaying = { status: 'running', hint: '' };
        });
      return;
    }
    state.nowPlaying = { status: 'unavailable', hint: 'Windows 的媒体集成在二期提供' };
  }

  /**
   * macOS 封面获取。**通用路径是 media-control 自己带的 `artworkData`**（base64 +
   * `artworkMimeType`，来自系统 MediaRemote）—— 任何播放器都有封面：实测汽水音乐
   *（com.soda.music）、Music.app、Spotify、浏览器里的音乐页都能拿到。只问
   * Spotify 的 AppleScript 会让非 Spotify 播放器一律没封面 —— 所以那条路只当兜底
   * （见下面的流程）。
   *
   * 流程：例行轮询用 `--no-artwork` 省流量 → 发现换曲（key 变化）时再取一次带封面的
   * `media-control get`，解 base64 落盘；失败才回退 Spotify 的 AppleScript（老版本
   * media-control 无 artworkData 时仍然有封面）。
   */
  function takeArtworkMac(o) {
    const key = String(o.contentItemIdentifier || `${o.title || ''}|${o.artist || ''}|${o.album || ''}`);
    if (!key || key === artworkKey) return;
    artworkKey = key;
    if (platform !== 'darwin') return;
    execFile('media-control', ['get'], { timeout: 4000, maxBuffer: 32 * 1024 * 1024 }, (err, stdout) => {
      if (stopped) return;
      let b64 = '';
      let mime = '';
      if (!err) {
        try {
          const full = JSON.parse(stdout);
          b64 = typeof full.artworkData === 'string' ? full.artworkData : '';
          mime = String(full.artworkMimeType || '');
        } catch { /* 忽略：走兜底 */ }
      }
      if (b64 && writeArtwork(Buffer.from(b64, 'base64'), mime)) return;
      fetchSpotifyArtwork();
    });
  }

  /** 兜底：Spotify 的 artwork url（media-control 没给封面数据时）。 */
  function fetchSpotifyArtwork() {
    execFile('osascript', ['-e', 'tell application "Spotify" to if it is running then return artwork url of current track'],
      { timeout: 3000 }, (err, stdout) => {
        const url = !err && /^https?:/.test(String(stdout).trim()) ? String(stdout).trim() : '';
        if (!url) { artworkFile = null; artworkMime = ''; return; }
        // 同上：Spotify 的 artwork url 也是外部输入，走同一套安全抓取器。
        fetchImageFromUrl(url, { maxBytes: ARTWORK_MAX_BYTES, timeoutMs: 5000 })
          .then(({ buffer, mime }) => { writeArtwork(buffer, mime); })
          .catch(() => { artworkFile = null; artworkMime = ''; });
      });
  }

  return {
    start() {
      if (started || stopped) return;
      started = true;
      log('启动内置媒体实现（音频频谱 + Now Playing）' + (audioEnabled ? '' : '（音频已在设置中关闭）'), 'info');
      // 用户关掉「系统音频反应」时不要在这里偷偷打开采集 —— 否则回落路径会重新
      // 申请音频权限、白占一路采集，与设置里的开关矛盾。
      if (audioEnabled) startAudio();
      else setAudio('off', '已在设置中关闭「系统音频反应」');
      pollNowPlaying();
      npTimer = setInterval(pollNowPlaying, 1000);
      // 宿主优雅退出不等插件 unload ⇒ 定时器必须 unref，否则事件循环永远撑住、更新回滚。
      try { npTimer.unref?.(); } catch { /* ignore */ }
    },
    /** 运行时切换系统音频采集（interactive↔background）；Now Playing 轮询不受影响。 */
    setAudio(enabled) {
      const want = enabled !== false;
      if (audioEnabled === want) return;
      audioEnabled = want;
      if (!started || stopped) {
        if (!want) setAudio('off', '已在设置中关闭「系统音频反应」');
        return;
      }
      if (!want) { stopAudio(); return; }
      setAudio('idle', '');
      startAudio();
    },
    stop() {
      stopped = true;
      audioGen += 1;
      if (npTimer) { try { clearInterval(npTimer); } catch { /* ignore */ } npTimer = null; }
      // 判 pid 再 kill：ffmpeg 缺失时 spawn 失败 ⇒ `pid === undefined`，此时 `kill()` 会
      // 同步挂死事件循环（不抛，`try/catch` 挡不住）。pid 不在就没有进程可杀。
      if (audioProc && audioProc.pid !== undefined) { try { audioProc.kill(); } catch { /* ignore */ } }
      audioProc = null;
    },
    spectrum: () => spectrum,
    nowPlaying: () => np,
    artworkFile: () => artworkFile,
    artworkMime: () => artworkMime,
    /**
     * 反向控制在本实现里**不提供**：内置路径是纯读取（macOS 侧靠 `media-control`
     * 读快照、Windows/Linux 侧读各自会话），没有任何一条能下发命令的通道。
     * 明确返回不可用，让调用方把「壁纸按钮控制不了播放器」如实显示出来 ——
     * 而不是造一个假的成功。
     */
    control: () => ({ ok: false, error: 'control-unsupported' }),
    status: () => ({ backend: 'legacy', audio: { ...state.audio }, nowPlaying: { ...state.nowPlaying } }),
  };
}
