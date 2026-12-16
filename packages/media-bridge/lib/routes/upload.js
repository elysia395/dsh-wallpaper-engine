/**
 * routes/upload.js — **上传资产族**路由：导入（`/upload`）、删除（`/remove`）与
 * 上传目录切换（`/upload-dir`）。
 *
 * 为什么值得独立成文件：这三条路由是**唯一**会写上传目录的一组 ——
 * "谁能动上传目录、动完谁负责迁移"收在本文件里就能一次读完。
 * 这三条注册与它们的依赖都在一处，
 * 而**依赖写在签名上**（`c`）。
 *
 * 契约：`registerUploadRoutes(webServer, c)`；`c` 里是这一族**用到但不属于它**的东西。
 * 上传资产的**存储层**（`ensureUploadDir` / `readUploadMeta` / `metaEntry` / `setUploadMeta` /
 * `removeUploadMeta` / `resolveUploadFile` / `setUploadDir` / `UPLOAD_MAX_BYTES`）住在
 * `lib/upload-store.js`（`normalizeUserDir` 也由它导出）；MIME→扩展名契约表 `UPLOAD_EXT` 随
 * 「目录与路径」族住在 `lib/media/media-dirs.js`。两者都由门面注入，不是路由族的私产：存储层由
 * `/inventory` 与上传族共用（`/we-assets-dir` 只用到 `normalizeUserDir`），`UPLOAD_EXT` 是
 * `test/verify-contracts.mjs` 读取的**跨半边契约表**。它们的归属是那条依赖，不是路由族的边界。
 *   · `disposers` / `base`        ← 清理句柄数组与路径前缀
 *   · `tokenFor`                  ← `apply` 作用域的 token 生成器（多族共用）
 *   · `UPLOAD_EXT` / `UPLOAD_MAX_BYTES` ← MIME→扩展名映射与 512MB 上限
 *   · `CONTROL_JSON_MAX_BYTES`    ← 小控制面 JSON 请求体的统一上限（64KB，见下"收 body"）
 *   · `ensureUploadDir` / `readUploadMeta` / `metaEntry` / `setUploadMeta` / `removeUploadMeta`
 *   · `resolveUploadFile` / `setUploadDir` / `normalizeUserDir`
 *   · `armBodyIdleTimeout` / `lingerClose` ← 请求体 idle 超时与"写应答后再断"的收尾
 *
 * 不变量：
 *   · **收 body 必须同时满足两条**（本族是本仓该不变量的权威表述处）：
 *     ① **有上限** —— 逐块累加却从不比较长度，异常大的请求体会把宿主堆无界撑大（默认只听
 *        loopback，但 webserver 允许 `host: 0.0.0.0`，而这几条都是 POST）。上限用
 *        `CONTROL_JSON_MAX_BYTES`（小控制面 JSON），大载荷走流式落盘那条腿（见下）。
 *     ② **收完一次性解码** —— 逐块 `body += chunk` 会把落在两个 TCP 分片之间的多字节码点
 *        切成 U+FFFD，用户可见字符串（壁纸 id / 字体名 / 字体族）被静默写坏且客户端不知道。
 *        正确形态是 `chunks.push(chunk)` + `Buffer.concat(chunks).toString('utf8')`。
 *     判据：`test/verify-body-caps.mjs` 从磁盘枚举**每一个** `req.on('data')` 站点并断言上限在位 ——
 *     这条从"靠人记得抄"改成机器判。
 *   · **上传目录是跨族共享的可变量**：本模块一律经上面那些模块级助手读写它，**不得**缓存目录值的
 *     副本 —— `setUploadDir` 会重新赋值它，缓存副本会让"改了目录却仍写回老目录"静默发生。
 *   · **流式落盘**：边收边写 `.tmp`、边更新 sha256，完成后 rename 发布。**不得**把上限 512MB 的
 *     请求体整个缓冲在内存里；`.tmp` 与目标同目录，rename 才是同设备原子操作。
 *   · **中途断开必须清理**：上传中途关标签页 / 断网不会走 `req 'end'` / `'error'` / 超时
 *     ⇒ `req 'close'` 里必须销毁写流并清 `.tmp`，否则上传目录里留下一个打开的文件描述符与
 *     最多 512MB 的 `.tmp`（启动清扫只看 transcode / ffmpeg / preview 目录，不扫 uploads）。
 *     而 `completed` 置位后**不得**再销毁写流 —— 否则发布回调不执行，文件永远停在 `.tmp`。
 *   · **内容去重**：同 sha256 的重复上传返回既有条目（`duplicate: true`）并丢弃刚收的临时文件；
 *     meta 的 sha256 **无条件写**（没有 title 也要写），否则去重比对不到哈希、形同虚设。
 *   · **背压**：`ws.write` 返回 false ⇒ `req.pause()`，`'drain'` 后恢复。
 *   · `armBodyIdleTimeout` 60s 无数据 ⇒ 408（客户端连上不发数据不得永久占住 socket）。
 *   · `/remove` 只删 uploads 目录内、`up-…` 形状的 id：`resolveUploadFile` 复检规范化后的前缀
 *     ⇒ 路径穿越不可能（id 由宿主生成，不接受调用方给的路径）。
 *   · **目录形态（`up-dir-<单段目录名>`）由这条路由真删**（工坊下载 / 手工拷入的 WE 工程）：
 *     目录必须是 uploads 的**直接子项**、不是符号链接、且含 `project.json`（与
 *     `enumerateUploadsP` 的登记条件一致）—— 三者缺一即 400。WE 库里的壁纸从不经过这条
 *     路由：客户端先按 inventory 的 `own` 分流，宿主这里再兜一层 id 形态。
 *   · `/upload-dir` 只接受**绝对路径**（`normalizeUserDir`），且该路径必须能解析成目录
 *     （缺失则 mkdir；存在但不是目录 ⇒ 400），否则拒绝而不是留下一个坏配置。
 *   · 注册返回值必须推进 `c.disposers`，否则卸载 / HMR 后路由仍挂着已释放的处理器。
 */

import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, lstatSync, mkdirSync, renameSync, rmSync, statSync, statfsSync, unlinkSync } from 'node:fs';
import { isAbsolute, join, normalize, relative } from 'node:path';
// 图片魔数的**唯一真源**在本包 url-source.js（下载路径已在用它）；这里复用同一份，
// 避免「/upload 只信 Content-Type、下载路径却嗅魔数」的两套标准。
import { sniffImage } from '../url-source.js';
// 收 body 的**唯一缓冲实现**（累加 + 字节计闸 + 一次解码）经调用点显式给的 `http` 面拿
//（`http.bodyReader`，本文件不再 import 主包）。流式落盘那两处是本模块的结构性豁免，
// 见 `lib/http-body.js` 文件头与下面的"流式落盘"不变量。

/**
 * 首块字节的魔数校验：声明的扩展名必须与真实文件头一致。
 *
 * 为什么：`/upload` 此前只按请求头 `Content-Type` 映射后缀，伪造 `Content-Type: image/png`
 * 就能把任意二进制（含 HTML / PE）落进 uploads/，再经 `/media/<token>` 原样发出去。
 * 只嗅**首块**（不缓存整个文件）：15 字节足够区分 JPG/PNG/WebP/MP4。
 * @param {Buffer} head 首块字节（≥12）
 * @param {string} ext `UPLOAD_EXT` 映射出的扩展名
 * @returns {boolean}
 */
function matchesUploadMagic(head, ext) {
  if (!head || head.length < 12) return false;
  if (ext === 'mp4') {
    // ISO-BMFF：第 4–7 字节是 box 类型。只认常见首 box ⇒「HTML/PE 改名 .mp4」过不了。
    const box = head.toString('ascii', 4, 8);
    return box === 'ftyp' || box === 'moov' || box === 'mdat' || box === 'free' || box === 'skip' || box === 'wide';
  }
  const kind = sniffImage(head);
  if (!kind) return false;
  return kind.ext === (ext === 'jpeg' ? 'jpg' : ext);
}

/** 注入契约（P2-7A / ADR-0013 D12）：本族从 `c` 消费的**必需**键 —— 门面/组件行调用点必须逐键给到（判据 test/verify-inject-contracts.mjs 双向对账）。 */
export const DEPS = ['disposers', 'base', 'tokenFor', 'UPLOAD_EXT', 'UPLOAD_MAX_BYTES', 'CONTROL_JSON_MAX_BYTES', 'ensureUploadDir', 'readUploadMeta', 'metaEntry', 'setUploadMeta', 'removeUploadMeta', 'resolveUploadFile', 'setUploadDir', 'normalizeUserDir', 'armBodyIdleTimeout', 'lingerClose', 'http', 'readConfig', 'uploadLimitOf'];

export function registerUploadRoutes(webServer, c) {
  const {
    disposers, base: BASE, tokenFor, UPLOAD_EXT, UPLOAD_MAX_BYTES, CONTROL_JSON_MAX_BYTES,
    ensureUploadDir, readUploadMeta, metaEntry, setUploadMeta, removeUploadMeta,
    resolveUploadFile, setUploadDir, normalizeUserDir, armBodyIdleTimeout, lingerClose,
    http, readConfig, uploadLimitOf,
  } = c;
  /** 当前单文件上限：每次上传现读设置；缺 / 坏设置回默认 512 MiB，不信任可手改的配置文件。 */
  function currentUploadLimitBytes() {
    try {
      const cfg = typeof readConfig === 'function' ? readConfig() : null;
      const raw = cfg && cfg.settings ? cfg.settings.uploadMaxBytes : undefined;
      return typeof uploadLimitOf === 'function' ? uploadLimitOf(raw) : UPLOAD_MAX_BYTES;
    } catch { return UPLOAD_MAX_BYTES; }
  }
  /** 这四条静态原文进 WE_I18N_HOST_EN；按实际 bytes 选择，不能由未知数字拼出未翻译文案。 */
  function uploadTooLargeMessage(bytes) {
    if (bytes === 16 * 1024 * 1024 * 1024) return '文件过大（上限 16GB）';
    if (bytes === 4 * 1024 * 1024 * 1024) return '文件过大（上限 4GB）';
    if (bytes === 1 * 1024 * 1024 * 1024) return '文件过大（上限 1GB）';
    return '文件过大（上限 512MB）';
  }
  /** 有空余磁盘才开写：至少留 256 MiB 或上限的 1% 中较大者，避免一次大文件把系统盘写满。 */
  const UPLOAD_DISK_HEADROOM_MIN = 256 * 1024 * 1024;
  function freeDiskBytes(dir) {
    try {
      const st = statfsSync(dir);
      const avail = Number(st.bavail !== undefined ? st.bavail : st.bfree);
      const bsize = Number(st.bsize);
      if (!Number.isFinite(avail) || !Number.isFinite(bsize) || bsize <= 0) return null;
      return Math.max(0, avail * bsize);
    } catch { return null; }
  }
  // 4. Custom upload (raw body; MIME whitelist; writes into the uploads dir).
  //    Returns the new wallpaper entry so the client can refresh the inventory.
  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/upload`,
    handler: (req, res) => {
      const method = (req.method || 'GET').toUpperCase();
      if (method !== 'POST') {
        res.statusCode = 405; res.end('method not allowed'); return;
      }
      const query = new URL(req.url || '/', 'http://x').searchParams;
      const title = (query.get('title') || '').trim().slice(0, 80);
      const ctype = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const ext = UPLOAD_EXT[ctype];
      if (!ext) {
        res.statusCode = 415;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({
          error: '不支持的格式：' + ctype + '（仅支持 JPG / PNG / WebP / MP4）',
        }));
        return;
      }
      // 当前档位（每次现读）：默认 512 MiB；1/4/16 GiB 档只放大单文件入口。
      const maxBytes = currentUploadLimitBytes();
      const tooLargeMessage = uploadTooLargeMessage(maxBytes);
      const declared = Number(req.headers['content-length']);
      const hasDeclared = Number.isFinite(declared) && declared > 0;
      // 流式落盘：边收边写 .tmp 文件、边更新 sha256，完成后 rename 发布 —
      // 不把整个文件缓冲在内存里。.tmp 在同目录，rename 为同设备原子操作；失败路径
      //（超限/磁盘不足/超时/写错误）由 ws 'close' 清理临时文件。
      const dir = ensureUploadDir();
      const free = freeDiskBytes(dir);
      const reserve = Math.max(UPLOAD_DISK_HEADROOM_MIN, Math.ceil(maxBytes * 0.01));
      const diskLimit = free === null ? maxBytes : Math.max(0, free - reserve);
      const effectiveLimit = Math.min(maxBytes, diskLimit);
      const rejectEarly = (code, error) => {
        res.statusCode = code;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error }));
        lingerClose(req, res);
      };
      // 信任不了客户端就不要先建大 .tmp：Content-Length 有值就在读第一个字节前拒绝。
      // 无长度（分块）仍在下面的 data 回调里逐块计数，不能靠这个优化绕过上限。
      if (hasDeclared && declared > maxBytes) {
        rejectEarly(413, tooLargeMessage);
        return;
      }
      if (hasDeclared && declared > effectiveLimit) {
        rejectEarly(507, '磁盘空间不足，无法完成上传');
        return;
      }
      const id = 'up-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      const fileAbs = join(dir, id + '.' + ext);
      const tmpAbs = fileAbs + '.tmp';
      const hash = createHash('sha256');
      const ws = createWriteStream(tmpAbs);
      let size = 0;
      let failed = false;
      let completed = false; // 请求已成功应答 (临时文件已 rename 或本就该保留)
      // 首块魔数缓冲：够 12 字节就判一次，判过即不再累积（不缓存整个文件）。
      let headBuf = Buffer.alloc(0);
      let magicChecked = false;
      let tmpCleaned = false; // 防重复清理
      const cleanupTmp = () => {
        if (tmpCleaned) return;
        tmpCleaned = true;
        try { unlinkSync(tmpAbs); } catch { /* ignore */ }
      };
      const fail = (code, payload) => {
        if (failed) return;
        failed = true;
        try { ws.destroy(); } catch { /* ignore */ } // 'close' 里 cleanupTmp
        res.statusCode = code;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(payload));
        lingerClose(req, res);
      };
      ws.on('error', () => fail(500, { error: 'upload write failed' }));
      ws.on('close', () => { if (failed) cleanupTmp(); });
      // 上传中途关标签页/断网：不会走 req 'end' / 'error' / 超时 ⇒ 必须在这里销毁写流
      // 并清 .tmp。否则上传目录里留下一个打开的文件描述符 + 最多 512MB 的 .tmp
      //（启动清扫只看 transcode/ffmpeg/preview 目录，不扫 uploads）。
      req.once('close', () => {
        if (completed || failed) return;
        failed = true;
        try { ws.destroy(); } catch { /* ignore */ } // 'close' 里 cleanupTmp
        cleanupTmp();
      });
      // 60s 无数据即超时（见 armBodyIdleTimeout）。
      armBodyIdleTimeout(req, () => fail(408, { error: 'request timeout' }));
      req.on('data', (c) => {
        if (failed) return;
        size += c.length;
        if (size > maxBytes) {
          fail(413, { error: tooLargeMessage });
          return;
        }
        if (size > effectiveLimit) {
          fail(507, { error: '磁盘空间不足，无法完成上传' });
          return;
        }
        if (!magicChecked) {
          headBuf = headBuf.length ? Buffer.concat([headBuf, c]) : c;
          if (headBuf.length >= 12) {
            magicChecked = true;
            if (!matchesUploadMagic(headBuf, ext)) {
              fail(415, { error: '文件内容与声明格式不符（声明 ' + ext + '）' });
              return;
            }
          }
        }
        hash.update(c);
        // 背压：写流缓冲满时暂停读取，drain 后恢复。
        if (!ws.write(c)) req.pause();
      });
      ws.on('drain', () => { if (!failed) req.resume(); });
      req.on('end', () => {
        if (failed) return;
        // 不足 12 字节 ⇒ 不可能是合法媒体文件（连魔数都凑不齐）。
        if (!magicChecked) {
          fail(415, { error: '文件内容过短，不是有效媒体文件' });
          return;
        }
        // 请求体已完整收到: 从此处起临时文件由下面的 ws.end 回调负责发布
        // (rename 或清理), req 'close' 不得再销毁写流 (否则回调不会执行)。
        completed = true;
        ws.end(async () => {
          try {
            const sha = hash.digest('hex');
            // Content dedup: uploading the SAME file again must not create a
            // duplicate entry — return the existing wallpaper instead. meta
            // stores each upload's sha256; legacy entries without a hash never
            // match, so pre-existing uploads are unaffected.
            const meta = readUploadMeta();
            let dupId = null;
            for (const metaId of Object.keys(meta)) {
              if (metaEntry(meta, metaId).sha256 === sha) { dupId = metaId; break; }
            }
            if (dupId) {
              const existing = resolveUploadFile(dir, dupId);
              if (existing && existsSync(existing)) {
                // 内容已存在：丢弃刚收的临时文件，返回既有条目。
                failed = true; // 让 ws 'close' 清掉临时文件
                const eext = existing.slice(existing.lastIndexOf('.') + 1).toLowerCase();
                const etype = eext === 'mp4' ? 'video' : 'image';
                const etitle = metaEntry(meta, dupId).title || dupId;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.end(JSON.stringify({
                  id: dupId,
                  title: etitle,
                  type: etype,
                  playable: true,
                  duplicate: true,
                  media: `${BASE}/media/${tokenFor(existing)}`,
                  preview: etype === 'image' ? `${BASE}/preview/${tokenFor(existing)}` : null,
                }));
                return;
              }
              // meta says the id exists but the file is gone — fall through and
              // store a fresh copy under a new id.
            }
            renameSync(tmpAbs, fileAbs);
            // meta 无条件写（即便无 title 也记 sha256）：否则重复上传同一文件
            // 时 dedup 比对不到哈希，内容去重形同虚设。
            // 写已串行化（enqueueConfigWrite）⇒ **等它落盘再应答**：保持"响应即已持久化"，
            // 且下一次上传的 dedup 一定读得到这次的 sha256。
            await setUploadMeta(id, title || id, sha);
            const type = ext === 'mp4' ? 'video' : 'image';
            const payload = {
              id,
              title: title || id,
              type,
              playable: true,
              media: `${BASE}/media/${tokenFor(fileAbs)}`,
              preview: type === 'image' ? `${BASE}/preview/${tokenFor(fileAbs)}` : null,
            };
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(payload));
          } catch (err) {
            failed = true; // 让 ws 'close' 清掉临时文件
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: String(err && err.message ? err.message : err) }));
          }
        });
      });
      req.on('error', () => {
        if (!failed) {
          failed = true;
          try { ws.destroy(); } catch { /* ignore */ } // 'close' 里 cleanupTmp
          res.statusCode = 400; res.end('request error');
        }
      });
    },
  }));

  // 5. Custom upload removal — ONLY files inside the uploads dir with an
  //    `up-…` id (path traversal is impossible: the id is host-generated and
  //    resolveUploadFile re-checks the normalized prefix).
  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/remove`,
    handler: (req, res) => {
      const method = (req.method || 'GET').toUpperCase();
      if (method !== 'POST') {
        res.statusCode = 405; res.end('method not allowed'); return;
      }
      // 60s 无数据即超时（见 armBodyIdleTimeout）。
      let timedOut = false;
      let tooLarge = false;
      armBodyIdleTimeout(req, () => {
        timedOut = true;
        res.statusCode = 408;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'request timeout' }));
      });
      // 上限 + 收完一次性解码 —— 这两件事的唯一实现在 `lib/http-body.js`。
      const reader = http.bodyReader(req, {
        maxBytes: CONTROL_JSON_MAX_BYTES,
        shouldStop: () => timedOut,
        onOverflow: () => {
          tooLarge = true;
          res.statusCode = 413;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'payload too large' }));
        },
      });
      req.on('data', reader.onData);
      req.on('end', async () => {
        if (timedOut || tooLarge) return;
        const body = reader.text();
        let id = null;
        try { id = JSON.parse(body || '{}').id; } catch { /* ignore */ }
        // ── 目录形态（工坊下载 / 手工拷入的 WE 工程）：真删 ──────────────────────
        // 只接受 `up-dir-<单段目录名>`，且目录必须同时满足：uploads 的直接子项、非符号链接、
        // 含 project.json。三条与 enumerateUploadsP 的登记条件同源 —— 能被列出来的才允许被删。
        // WE 库的条目根本不走这条分支（客户端按 own 分流；这里再兜一层 id 形态）。
        const dirMatch = typeof id === 'string' ? /^up-dir-([^\\/]+)$/.exec(id) : null;
        if (dirMatch) {
          const name = dirMatch[1];
          const root = normalize(ensureUploadDir());
          const target = normalize(join(root, name));
          const rel = relative(root, target);
          const directChild = Boolean(rel) && !rel.startsWith('..') && !isAbsolute(rel)
            && rel.indexOf('/') < 0 && rel.indexOf('\\') < 0;
          let st = null;
          try { st = lstatSync(target); } catch { /* 不存在 = 下面统一 400 */ }
          if (name === '.' || name === '..' || !directChild
            || !st || !st.isDirectory() || st.isSymbolicLink()
            || !existsSync(join(target, 'project.json'))) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: 'invalid upload id' }));
            return;
          }
          let removedDir = false;
          try { rmSync(target, { recursive: true, force: true }); removedDir = true; } catch { /* 占用等：下面如实回 500 */ }
          // 删失败（Windows 上正被转码 / 预览句柄占用是最现实的形态）不许回 200：客户端会把
          // 200 当成功、重拉库存后条目还在，用户看到的是「点了没反应」。
          if (!removedDir) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: '目录被占用或权限不足，稍后重试' }));
            return;
          }
          await removeUploadMeta(id);
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ removed: true }));
          return;
        }
        const dir = ensureUploadDir();
        const abs = resolveUploadFile(dir, id);
        if (!abs) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'invalid upload id' }));
          return;
        }
        let removed = false;
        try { unlinkSync(abs); removed = true; } catch { /* ignore */ }
        // meta 写已串行化（enqueueConfigWrite）⇒ 等它落盘再应答（"响应即已持久化"）。
        await removeUploadMeta(id);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ removed }));
      });
      req.on('error', () => { res.statusCode = 400; res.end('request error'); });
    },
  }));

  // 6. Change the upload directory (persisted to config.json; survives
  //    restarts without env setup). Existing uploads migrate to the new
  //    location by default. The user enters an absolute path in the settings
  //    UI — most users prefer their data off the system (C:) drive.
  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/upload-dir`,
    handler: (req, res) => {
      const method = (req.method || 'GET').toUpperCase();
      if (method !== 'POST') {
        res.statusCode = 405; res.end('method not allowed'); return;
      }
      // 与同族其它两条同口径：idle 超时 + 上限 + 收完一次性解码（见文件头不变量）。
      let timedOut = false;
      let tooLarge = false;
      armBodyIdleTimeout(req, () => {
        timedOut = true;
        res.statusCode = 408;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'request timeout' }));
      });
      // 上限 + 收完一次性解码 —— 唯一实现见 `lib/http-body.js`。
      const reader = http.bodyReader(req, {
        maxBytes: CONTROL_JSON_MAX_BYTES,
        shouldStop: () => timedOut,
        onOverflow: () => {
          tooLarge = true;
          res.statusCode = 413;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'payload too large' }));
        },
      });
      req.on('data', reader.onData);
      req.on('end', () => {
        if (timedOut || tooLarge) return;
        const body = reader.text();
        let dirRaw = null;
        let migrate = true;
        try {
          const o = JSON.parse(body || '{}');
          dirRaw = o.dir;
          migrate = o.migrate !== false;
        } catch { /* ignore */ }
        const dir = normalizeUserDir(dirRaw);
        if (!dir) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({
            error: '请输入有效的绝对路径（如 D:\\MyWallpapers 或 /data/wallpapers）',
          }));
          return;
        }
        // The path must resolve to a directory (mkdir when missing; reject a
        // path that exists as a FILE).
        try { mkdirSync(dir, { recursive: true }); } catch { /* ignore */ }
        let isDir = false;
        try { isDir = statSync(dir).isDirectory(); } catch { /* ignore */ }
        if (!isDir) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: '无法在该路径创建目录（权限不足或路径被占用）' }));
          return;
        }
        // setUploadDir 是异步的（迁移走线程池 + 写串行化）。
        setUploadDir(dir, migrate).then(
          (result) => {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(result));
          },
          (err) => {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: String(err && err.message ? err.message : err) }));
          },
        );
      });
      req.on('error', () => { res.statusCode = 400; res.end('request error'); });
    },
  }));
}
