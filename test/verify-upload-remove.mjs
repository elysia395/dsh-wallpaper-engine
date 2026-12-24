#!/usr/bin/env node
/**
 * 聚焦守卫：`POST ${BASE}/remove` 的两条腿。
 *
 * 由来（用户口径「真删，但只删自己的」）：
 *   · 单文件上传（`up-*.ext`）一直可删 —— 既有行为，不许回归；
 *   · **目录形态**（`up-dir-<单段目录名>`：工坊下载 / 手工拷入的 WE 工程）现在也真删，
 *     但只允许删**上传目录的直接子项**、非符号链接、且含 `project.json`；
 *   · WE 库里的壁纸**永远不经过这条路由**（客户端按 `own` 分流，宿主这里再兜一层 id 形态）。
 *
 * 判据口径（docs/DEV-GUIDE.md §4.7）：
 *   · 全部用**真路由 handler**（`registerUploadRoutes`）+ 真 `bodyReader` + 假 req/res；
 *   · 每条判据都同时断言「删对了」与「没删别的」（越界/无主/缺 project.json 一律 400 且盘上不变）；
 *   · 每条正向判据都有负对照形态：拒绝面的用例本身就是「不该发生」的反向断言。
 *
 * Usage: node test/verify-upload-remove.mjs
 */
import { existsSync, mkdirSync, readdirSync, rmSync, statfsSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { stat as fspStat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { createCheck } from './tools/assert-harness.mjs';
import { registerUploadRoutes } from '../packages/media-bridge/lib/routes/upload.js';
import { bodyReader } from '../lib/http-body.js';
import { resolveUploadFile, createUploadDirKit } from '../lib/upload-dir.js';
import { createWallpaperScanKit } from '../lib/wallpaper-scan.js';
import { extOf } from '../lib/fs-paths.js';
import { inspectWorkdirBeforeInstall } from '../lib/download-manager.js';
import { uploadLimitOf } from '../lib/settings-schema.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ISO = join(ROOT, '.test-cache', 'upload-remove-guard');
const { check, stats } = createCheck();
let seq = 0;

function freshUploadDir() {
  seq += 1;
  const base = join(ISO, 'case-' + seq);
  const uploads = join(base, 'uploads');
  rmSync(base, { recursive: true, force: true });
  mkdirSync(uploads, { recursive: true });
  return { base, uploads };
}

function makeProjectDir(uploads, name, withProject) {
  const dir = join(uploads, name);
  mkdirSync(dir, { recursive: true });
  if (withProject) writeFileSync(join(dir, 'project.json'), '{"type":"scene","file":"scene.json"}');
  writeFileSync(join(dir, 'scene.json'), '{}');
  return dir;
}

/** 起一份真路由（只取 /remove 那条），返回 post(body) → {status, body}。 */
function bootRemoveRoute(uploads) {
  const handlers = new Map();
  const webServer = {
    register(def) { handlers.set(def.path, def.handler); return () => handlers.delete(def.path); },
  };
  registerUploadRoutes(webServer, {
    disposers: [],
    base: '/wallpaper-engine',
    tokenFor: (p) => 'tok-' + p,
    UPLOAD_EXT: {},
    UPLOAD_MAX_BYTES: 512 * 1024 * 1024,
    CONTROL_JSON_MAX_BYTES: 64 * 1024,
    ensureUploadDir: () => { mkdirSync(uploads, { recursive: true }); return uploads; },
    readUploadMeta: () => ({}),
    metaEntry: () => ({ title: '', sha256: null, contentrating: null, source: null }),
    setUploadMeta: async () => {},
    removeUploadMeta: async () => {},
    resolveUploadFile,
    setUploadDir: async () => {},
    normalizeUserDir: () => null,
    armBodyIdleTimeout: () => {},
    lingerClose: () => {},
    http: { bodyReader },
  });
  const handler = handlers.get('/wallpaper-engine/remove');
  if (typeof handler !== 'function') throw new Error('未注册 /remove 路由');
  return (body) => new Promise((resolve) => {
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      end(text) { resolve({ status: this.statusCode, body: String(text || '') }); },
    };
    const req = Readable.from([Buffer.from(JSON.stringify(body))]);
    req.method = 'POST';
    req.url = '/wallpaper-engine/remove';
    handler(req, res);
  });
}

const jsonOf = (r) => { try { return JSON.parse(r.body); } catch { return null; } };

// ── ① 目录形态：真删 ──────────────────────────────────────────────────────────
{
  const { uploads } = freshUploadDir();
  const dir = makeProjectDir(uploads, '1234567890', true);
  const keep = join(uploads, 'up-keep.jpg');
  writeFileSync(keep, 'x');
  const r = await bootRemoveRoute(uploads)({ id: 'up-dir-1234567890' });
  check('目录形态：200 且 removed=true', r.status === 200 && jsonOf(r)?.removed === true, r.body);
  check('目录形态：目录整棵消失', !existsSync(dir));
  check('目录形态：同目录里的其它条目不受影响', existsSync(keep) && existsSync(join(uploads, 'up-keep.jpg')));
  check('目录形态：上传目录本身还在', existsSync(uploads));
}

// ── ② 目录形态的拒绝面：一律 400，且盘上不变 ─────────────────────────────────
{
  const { uploads } = freshUploadDir();
  // ②a 不是 WE 工程（缺 project.json）
  const plain = join(uploads, 'not-a-project');
  mkdirSync(plain, { recursive: true });
  writeFileSync(join(plain, 'index.html'), '<html></html>');
  const r1 = await bootRemoveRoute(uploads)({ id: 'up-dir-not-a-project' });
  check('缺 project.json ⇒ 400 且目录保留', r1.status === 400 && existsSync(plain), r1.body);

  // ②b 路径穿越形态：父级目录与上传目录自己都不许被删
  const outside = join(uploads, '..', 'outside');
  mkdirSync(outside, { recursive: true });
  writeFileSync(join(outside, 'project.json'), '{}');
  const r2 = await bootRemoveRoute(uploads)({ id: 'up-dir-..' });
  check('up-dir-.. ⇒ 400 且父级目录保留', r2.status === 400 && existsSync(outside) && existsSync(uploads), r2.body);

  // ②c 带分隔符的 id（不是单段目录名）
  const r3 = await bootRemoveRoute(uploads)({ id: 'up-dir-a/b' });
  check('up-dir-a/b ⇒ 400', r3.status === 400, r3.body);

  // ②d 不存在的目录
  const r4 = await bootRemoveRoute(uploads)({ id: 'up-dir-does-not-exist' });
  check('不存在的目录 ⇒ 400', r4.status === 400, r4.body);

  // ②e WE 库形态的 id（含分隔符 / 非 up-dir）一律拒绝 —— 插件从不删 WE 目录
  const weish = join(uploads, '..', 'we-library', '123');
  mkdirSync(weish, { recursive: true });
  writeFileSync(join(weish, 'project.json'), '{}');
  const r5 = await bootRemoveRoute(uploads)({ id: '431960/123' });
  check('WE 形态 id ⇒ 400 且 WE 目录保留', r5.status === 400 && existsSync(weish), r5.body);

  // ②f 符号链接（POSIX 才建得起来；Windows 无特权时跳过并如实说明）
  if (process.platform !== 'win32') {
    const link = join(uploads, 'linked');
    symlinkSync(outside, link, 'dir');
    const r6 = await bootRemoveRoute(uploads)({ id: 'up-dir-linked' });
    check('符号链接 ⇒ 400 且链接与目标都保留', r6.status === 400 && existsSync(link) && existsSync(outside), r6.body);
  } else {
    console.log('  （跳过符号链接用例：Windows 上创建目录软链需要额外权限）');
  }
}

// ── ③ 单文件形态：既有行为不许回归 ───────────────────────────────────────────
{
  const { uploads } = freshUploadDir();
  const file = join(uploads, 'up-abc123.jpg');
  writeFileSync(file, 'x');
  const r = await bootRemoveRoute(uploads)({ id: 'up-abc123' });
  check('单文件形态：200 且文件消失', r.status === 200 && jsonOf(r)?.removed === true && !existsSync(file), r.body);
  const r2 = await bootRemoveRoute(uploads)({ id: 'up-abc123' });
  check('单文件形态：重复删除 ⇒ 400（不再假装成功）', r2.status === 400, r2.body);
}

// ── ④ 上传接口：首块魔数必须与声明的 Content-Type 一致（VULN-06）────────────────
const UPLOAD_EXT = { 'video/mp4': 'mp4', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** 起一份真 /upload 路由，返回 post(bytes, contentType, reqOpts?) → { status, body }。 */
function bootUploadRoute(uploads, policy = {}) {
  const settings = { uploadMaxBytes: policy.raw !== undefined ? policy.raw : (policy.max || 512 * 1024 * 1024) };
  const handlers = new Map();
  const webServer = {
    register(def) { handlers.set(def.path, def.handler); return () => handlers.delete(def.path); },
  };
  registerUploadRoutes(webServer, {
    disposers: [],
    base: '/wallpaper-engine',
    tokenFor: (p) => 'tok-' + p,
    UPLOAD_EXT,
    UPLOAD_MAX_BYTES: 512 * 1024 * 1024,
    CONTROL_JSON_MAX_BYTES: 64 * 1024,
    ensureUploadDir: () => { mkdirSync(uploads, { recursive: true }); return uploads; },
    readUploadMeta: () => ({}),
    metaEntry: () => ({ title: '', sha256: null, contentrating: null, source: null }),
    setUploadMeta: async () => {},
    removeUploadMeta: async () => {},
    resolveUploadFile,
    setUploadDir: async () => {},
    normalizeUserDir: () => null,
    armBodyIdleTimeout: () => {},
    lingerClose: () => {},
    http: { bodyReader },
    readConfig: () => ({ settings }),
    uploadLimitOf,
  });
  const handler = handlers.get('/wallpaper-engine/upload');
  if (typeof handler !== 'function') throw new Error('未注册 /upload 路由');
  return (bytes, contentType, reqOpts = {}) => new Promise((resolve) => {
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      end(text) { resolve({ status: this.statusCode, body: String(text || '') }); },
    };
    const req = Readable.from([Buffer.from(bytes)]);
    req.method = 'POST';
    req.url = '/wallpaper-engine/upload?title=t';
    req.headers = { 'content-type': contentType };
    if (reqOpts.declaredLength !== undefined) req.headers['content-length'] = String(reqOpts.declaredLength);
    handler(req, res);
  });
}

const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PE_HEAD = (() => {
  const b = Buffer.alloc(0x80);
  b[0] = 0x4d; b[1] = 0x5a;
  b.writeUInt32LE(0x40, 0x3c);
  b[0x40] = 0x50; b[0x41] = 0x45; b[0x42] = 0; b[0x43] = 0;
  return b;
})();
const tmpLeftovers = (uploads) => readdirSync(uploads).filter((n) => n.endsWith('.tmp'));

{
  const { uploads } = freshUploadDir();
  const ok = await bootUploadRoute(uploads)(Buffer.concat([PNG_HEAD, Buffer.alloc(64, 7)]), 'image/png');
  check('魔数相符：PNG 头 + image/png ⇒ 200 且真的落盘',
    ok.status === 200 && readdirSync(uploads).some((n) => /\.png$/.test(n)), ok.body);

  const htmlAsPng = await bootUploadRoute(uploads)(Buffer.from('<html><script>alert(1)</script></html>'), 'image/png');
  check('伪造 Content-Type：HTML 正文声称 image/png ⇒ 415', htmlAsPng.status === 415, htmlAsPng.body);

  const peAsPng = await bootUploadRoute(uploads)(Buffer.concat([PE_HEAD, Buffer.alloc(64, 0)]), 'image/png');
  check('PE 可执行体声称 image/png ⇒ 415', peAsPng.status === 415, peAsPng.body);

  const short = await bootUploadRoute(uploads)(Buffer.from('abc'), 'image/png');
  check('不足 12 字节 ⇒ 415（连魔数都凑不齐）', short.status === 415, short.body);

  // 清理挂在写流的 'close' 上（Windows 上「打开中的文件」删不掉，必须等句柄释放）⇒ 等一拍再断言。
  await new Promise((r) => { setTimeout(r, 300); });
  check('被拒的上传不留 .tmp 残留', tmpLeftovers(uploads).length === 0, tmpLeftovers(uploads).join(','));
}

// ── ④b 单文件上限档位：默认 512MiB；1/4/16GiB 由设置动态放大，非合法值回落默认 ───────
{
  const { uploads } = freshUploadDir();
  const png = Buffer.concat([PNG_HEAD, Buffer.alloc(16, 1)]);
  const MiB = 1024 * 1024;
  const G = 1024 * 1024 * 1024;
  const atLimit = (max, declared) => bootUploadRoute(uploads, { max })(png, 'image/png', { declaredLength: declared });

  const oldLimit = await atLimit(512 * MiB, 600 * MiB);
  check('默认 512MiB 档：Content-Length 超限 ⇒ 413 旧文案，且在落盘前拒绝',
    oldLimit.status === 413 && oldLimit.body.includes('文件过大（上限 512MB）')
      && readdirSync(uploads).filter((n) => n.startsWith('up-') || n.endsWith('.tmp')).length === 0,
    oldLimit.body);
  const oneG = await atLimit(1 * G, 600 * MiB);
  let freeBytes = null;
  try {
    const fsInfo = statfsSync(uploads);
    freeBytes = Number(fsInfo.bavail ?? fsInfo.bfree) * Number(fsInfo.bsize);
  } catch { /* 与路由同口径：读不到余量就不启用额外闸门 */ }
  // 真盘余量在窄 CI 机器上可能不够「600MiB 声明量 + 256MiB 固定预留」：不把环境不足误报为功能失败。
  // 走不同档位仍能确定性验证上限（上/下界断言与 512→1GiB 的文案都已由前置/超限用例覆盖）。
  if (freeBytes === null || freeBytes >= 600 * MiB + 256 * MiB) {
    check('1GiB 档：同一 600MiB 文件通过上限检查并允许写入', oneG.status === 200, oneG.body);
  } else {
    check('1GiB 档（窄磁盘前提）：同一样本按磁盘余量保护返回 507，而不是功能误判',
      oneG.status === 507 && oneG.body.includes('磁盘空间不足'), oneG.body);
  }
  const oneGOver = await atLimit(1 * G, 1 * G + 1);
  check('1GiB 档：超过 1GiB ⇒ 413 且文案写 1GB（不是写死 512MB）',
    oneGOver.status === 413 && oneGOver.body.includes('文件过大（上限 1GB）'), oneGOver.body);
  const fourGOver = await atLimit(4 * G, 4 * G + 1);
  check('4GiB 档：超过 ⇒ 413 且文案写 4GB',
    fourGOver.status === 413 && fourGOver.body.includes('文件过大（上限 4GB）'), fourGOver.body);
  const sixteenGOver = await atLimit(16 * G, 16 * G + 1);
  check('16GiB 档：超过 ⇒ 413 且文案写 16GB',
    sixteenGOver.status === 413 && sixteenGOver.body.includes('文件过大（上限 16GB）'), sixteenGOver.body);
  const invalid = await bootUploadRoute(uploads, { raw: 3 * G })(png, 'image/png', { declaredLength: 600 * MiB });
  check('配置被篡改成非法档位：服务端按默认 512MiB 拒绝（不信任客户端设置）',
    invalid.status === 413 && invalid.body.includes('文件过大（上限 512MB）'), invalid.body);
}

// ── ⑤ 工坊下载落盘前整包安检（VULN-03）──────────────────────────────────────
{
  const { base } = freshUploadDir();
  const mk = (name, project, files) => {
    const dir = join(base, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'project.json'), JSON.stringify(project));
    for (const [rel, bytes] of Object.entries(files || {})) writeFileSync(join(dir, rel), bytes);
    return dir;
  };
  const rejects = (dir) => { try { inspectWorkdirBeforeInstall(dir); return false; } catch { return true; } };

  check('伪装 Scene：包里带 app_wallpaper.exe ⇒ 整包拒绝',
    rejects(mk('q1', { type: 'scene', file: 'scene.pkg' }, { 'scene.pkg': 'x', 'app_wallpaper.exe': 'MZ' })));
  check('改名伪装：payload_seed.bin 带 MZ+PE 头 ⇒ 整包拒绝',
    rejects(mk('q2', { type: 'scene', file: 'scene.pkg' }, { 'scene.pkg': 'x', 'payload_seed.bin': PE_HEAD })));
  check('声明 application 类型 ⇒ 整包拒绝',
    rejects(mk('q3', { type: 'application', file: 'app.exe' }, { 'app.exe': 'MZ' })));
  check('非 web 类型里出现脚本 ⇒ 整包拒绝',
    rejects(mk('q4', { type: 'scene', file: 'scene.pkg' }, { 'scene.pkg': 'x', 'run.ps1': 'echo' })));
  check('干净场景包 ⇒ 放行',
    !rejects(mk('q5', { type: 'scene', file: 'scene.pkg' }, { 'scene.pkg': Buffer.alloc(128, 1) })));
  check('网页壁纸带合法前端脚本 ⇒ 放行',
    !rejects(mk('q6', { type: 'web', file: 'index.html' }, { 'index.html': '<html></html>', 'app.js': 'console.log(1)' })));
}

// ── ⑥ uploads 扫描的目录围栏（VULN-01：工坊 project.json 的 file/preview 是外部输入）──
{
  const { base, uploads } = freshUploadDir();
  const outside = join(base, 'secret.txt');
  writeFileSync(outside, 'TOP-SECRET');
  const scan = createWallpaperScanKit({
    WE_APPID: '431960',
    pathExistsP: async (p) => existsSync(p),
    isFileP: async (p) => { try { return statSync(p).isFile(); } catch { return false; } },
    isDirectoryP: async (p) => { try { return statSync(p).isDirectory(); } catch { return false; } },
    extOf,
    schemeToCss: () => null,
  });
  const kit = createUploadDirKit({
    defaultUploadDir: uploads,
    resolveUploadDir: () => uploads,
    ensureDir: () => {},
    pathExistsP: async (p) => existsSync(p),
    moveFileP: async () => true,
    enqueueConfigWrite: (fn) => fn(),
    readConfig: () => ({}),
    writeConfig: () => {},
    readProjectP: scan.readProjectP,
    resolveSceneMainFileP: scan.resolveSceneMainFileP,
    SCAN_CHUNK: 8,
    previewCandidates: ['preview.png'],
  });
  const proj = (name, project, files) => {
    const dir = join(uploads, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'project.json'), JSON.stringify(project));
    for (const [rel, bytes] of Object.entries(files || {})) writeFileSync(join(dir, rel), bytes);
  };
  proj('100', { type: 'scene', file: '../../../secret.txt' });
  proj('101', { type: 'video', file: '../../secret.txt' });
  proj('102', { type: 'video', file: 'clip.mp4', preview: '../../secret.txt' }, { 'clip.mp4': Buffer.alloc(64, 2) });
  proj('103', { type: 'video', file: 'clip.mp4', preview: 'preview.png' }, { 'clip.mp4': Buffer.alloc(64, 2), 'preview.png': Buffer.alloc(32, 3) });
  const listed = await kit.enumerateUploadsP(uploads);
  const ids = listed.map((x) => x.id).join(',');
  check('越界 file ⇒ 整条不登记（不再把宿主任意文件挂成媒体）', !listed.some((x) => x.id === 'up-dir-100' || x.id === 'up-dir-101'), ids);
  check('越界 preview ⇒ 只丢预览、壁纸保留',
    listed.some((x) => x.id === 'up-dir-102' && x.previewAbs === null)
      && !listed.some((x) => x.previewAbs && String(x.previewAbs).includes('secret.txt')), ids);
  check('同目录内的合法工程照常登记',
    listed.some((x) => x.id === 'up-dir-103' && String(x.fileAbs).endsWith('clip.mp4')), ids);
  check('上传目录枚举给视频带真实字节数（库存据此按当前上限禁选）',
    listed.find((x) => x.id === 'up-dir-103').bytes === 64);
}

// 单文件也按项目扫描的批量上限探测。用在途数验证并发，避免依赖机器速度。
{
  const { uploads } = freshUploadDir();
  const ids = Array.from({ length: 11 }, (_, i) => 'up-' + i);
  for (const id of ids) writeFileSync(join(uploads, id + '.png'), '图片');
  writeFileSync(join(uploads, '.meta.json'), '{}');
  let active = 0;
  let peak = 0;
  const visited = [];
  const failure = new Error('模拟上传文件暂时不可读');
  const deps = {
    defaultUploadDir: uploads, pathExistsP: async (p) => existsSync(p), SCAN_CHUNK: 3,
    statP: async (p) => {
      visited.push(p);
      peak = Math.max(peak, ++active);
      try {
        const st = await fspStat(p);
        if (p === join(uploads, 'up-4.png')) throw failure;
        return st;
      } finally { active--; }
    },
  };
  const rows = await createUploadDirKit(deps).enumerateUploadsP(uploads);
  check('分批探测单文件，跳过点文件且在途上限受 SCAN_CHUNK 约束',
    peak === 3 && visited.length === ids.length && active === 0, '峰值=' + peak);
  check('单个探测失败保留其余结果，顺序按 id 排列，预览与图片同源',
    rows.map((r) => r.id).join() === ids.filter((id) => id !== 'up-4').sort().join()
    && rows.every((r) => r.previewAbs === r.fileAbs && r.bytes > 0));
  const strict = createUploadDirKit({ ...deps, onIoError(e) { throw e; } });
  const error = await strict.enumerateUploadsP(uploads).then(() => null, (e) => e);
  check('严格清扫遇到同一故障必须保留原始错误，不能拿残缺结果清扫', error === failure);
}

// ── ⑦ 上传工程主文件 stat 瞬态失败：ENOENT/ENOTDIR 照旧丢弃，其余保留但 bytes/mtimeMs 未知 ──
{
  const { uploads } = freshUploadDir();
  const scan = createWallpaperScanKit({
    WE_APPID: '431960',
    pathExistsP: async (p) => existsSync(p),
    isFileP: async (p) => { try { return statSync(p).isFile(); } catch { return false; } },
    isDirectoryP: async (p) => { try { return statSync(p).isDirectory(); } catch { return false; } },
    extOf,
    schemeToCss: () => null,
  });
  const proj = (name, project, files) => {
    const dir = join(uploads, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'project.json'), JSON.stringify(project));
    for (const [rel, bytes] of Object.entries(files || {})) writeFileSync(join(dir, rel), bytes);
  };
  proj('201', { type: 'video', file: 'clip.mp4' }, { 'clip.mp4': Buffer.alloc(64, 4) });
  proj('202', { type: 'video', file: 'missing.mp4' });
  const mainPath = join(uploads, '201', 'clip.mp4');
  let failMain = true;
  const flakyStat = async (p) => {
    if (failMain && p === mainPath) {
      const e = new Error('simulated sharing violation');
      e.code = 'EBUSY';
      throw e;
    }
    return fspStat(p);
  };
  const kit = createUploadDirKit({
    defaultUploadDir: uploads,
    resolveUploadDir: () => uploads,
    ensureDir: () => {},
    pathExistsP: async (p) => existsSync(p),
    moveFileP: async () => true,
    enqueueConfigWrite: (fn) => fn(),
    readConfig: () => ({}),
    writeConfig: () => {},
    readProjectP: scan.readProjectP,
    resolveSceneMainFileP: scan.resolveSceneMainFileP,
    SCAN_CHUNK: 8,
    previewCandidates: [],
    statP: flakyStat,
  });
  const transient = await kit.enumerateUploadsP(uploads);
  const t201 = transient.find((x) => x.id === 'up-dir-201');
  check('主文件 stat 瞬态失败（EBUSY）：不丢条目，bytes/mtimeMs 留 null，文件路径不变',
    !!t201 && t201.bytes === null && t201.mtimeMs === null && t201.fileAbs === mainPath,
    JSON.stringify(t201 && { bytes: t201.bytes, mtimeMs: t201.mtimeMs, fileAbs: t201.fileAbs }));
  check('主文件确实不存在（ENOENT）：仍丢弃条目（不误保留）',
    !transient.some((x) => x.id === 'up-dir-202'), transient.map((x) => x.id).join(','));
  failMain = false;
  const recovered = await kit.enumerateUploadsP(uploads);
  const r201 = recovered.find((x) => x.id === 'up-dir-201');
  check('stat 恢复后同一条目重新带上真实 bytes 与 mtimeMs',
    !!r201 && r201.bytes === 64 && Number.isFinite(r201.mtimeMs),
    JSON.stringify(r201 && { bytes: r201.bytes, mtimeMs: r201.mtimeMs }));
}

console.log('\n' + (stats.failed === 0 ? '✅ ' : '❌ ') + 'verify-upload-remove: ' + stats.passed + ' passed, ' + stats.failed + ' failed');
process.exit(stats.failed === 0 ? 0 : 1);
