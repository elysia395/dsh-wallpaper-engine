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
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { createCheck } from './tools/assert-harness.mjs';
import { registerUploadRoutes } from '../packages/media-bridge/lib/routes/upload.js';
import { bodyReader } from '../lib/http-body.js';
import { resolveUploadFile } from '../lib/upload-dir.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ISO = join(ROOT, '.test-cache', 'upload-remove-guard');
const { check, stats } = createCheck();
let seq = 0;

function freshUploadDir() {
  seq += 1;
  const base = join(ISO, 'case-' + seq);
  const uploads = join(base, 'uploads');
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

console.log('\n' + (stats.failed === 0 ? '✅ ' : '❌ ') + 'verify-upload-remove: ' + stats.passed + ' passed, ' + stats.failed + ' failed');
process.exit(stats.failed === 0 ? 0 : 1);
