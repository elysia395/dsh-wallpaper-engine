/**
 * packages/mascot-avatar/lib/routes/avatar-model.js — **按模型的助手头像族**路由：
 * 查看（GET / HEAD，按文件名）/ 导入（POST，按模型键）/ 解绑（DELETE，按模型键）/ 孤儿回收（POST /gc）。
 *
 * 为什么独立成族、且用独立前缀 `/avatar-model`：`/avatar` 是**前缀**注册（`${BASE}/avatar`），
 * 任何挂在它下面的路径都会被当成 `<side>` 去查白名单、判成 `bad-side`。把新端点塞进去，
 * 或靠"注册顺序先后"让它先命中，都是隐性耦合（顺序一改就坏）。独立前缀让两族互不相干，
 * 也让既有的 `/avatar/<side>` 行为逐字节不变（本需求的第一条验收）。
 *
 * 契约：`registerAvatarModelRoutes(webServer, c)`；`c` 里是这一族**用到但不属于它**的东西。
 *   · `disposers` / `base`        ← 清理句柄数组与路径前缀
 *   · `serveFile`                ← 静态发送（带 Range / 条件 GET）
 *   · `modelAvatarPath`          ← 文件名 → 绝对路径（白名单校验 + 限定在头像目录内）
 *   · `listModelAvatarNames`     ← 目录里现有的模型头像名（GC 用）
 *   · `avatarDir`                ← 头像目录（导入落盘）
 *   · `MODEL_AVATAR_FILE_RE` / `MODEL_AVATAR_GC_MIN_AGE_MS` / `AVATAR_EXT` / `AVATAR_MAX_BYTES`
 *   · `readConfig`               ← 读当前设置（GC 的引用集合来自它，见下）
 *   · `atomicWriteFileP`         ← 原子落盘（`.tmp` + rename）
 *   · `armBodyIdleTimeout` / `lingerClose` ← 请求体 idle 超时与收尾
 *   · `http`                     ← 共享读体器与 JSON 应答（零主包说明符）
 *
 * 不变量：
 *   · **文件名是白名单，不是拼出来的路径**：`modelAvatarPath(name)` 只认 `model-<stamp>.<ext>`，
 *     且拼接发生在头像目录之内 ⇒ 路径穿越在这一步就不可能。
 *   · **导入只写新文件**：模型引用由设置路由保存；回收只读取 `config.json.settings.avatarModelImages`。
 *     设置段或映射缺失、读失败时整轮跳过，刚上传的文件在保护期内不删，避免引用尚未落盘就被当成孤儿。
 *   · **DELETE 只解绑，不删文件**：删文件是回收那一步的事（见下），解绑只回答"这个键不再指向它"。
 *     理由：同一个文件可能被两个模型键共用（快捷复用条就是这么用的），按解绑删会误删别人的脸。
 *   · **回收按「当前引用集合」而不是引用计数**：计数器要与每一次写入严格同步，错一次就永远对不上；
 *     而"谁还在引用"这件事每次都能从设置里现算（真源 = `avatarModelImages` 的全部值）。
 *     因此回收是幂等的、可随时重跑的：不在集合里的 `model-*` 文件就是孤儿。
 *   · **长缓存由文件名担保**：URL 上带的就是文件名，换图即换名 ⇒ 成功路径给 immutable；
 *     错误响应绝不能被缓存（否则导入后仍显示上次的 404）。
 *   · 注册返回值必须推进 `c.disposers`，否则卸载 / HMR 后路由仍挂着已释放的处理器。
 */

import { existsSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

/** 文件名里那段时间戳（`Date.now()` 的 36 进制 + 4 位随机）：换图即换名。 */
function modelAvatarStamp() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/** 注入契约（P2-7A / ADR-0013 D12）：本族从 `c` 消费的**必需**键。 */
export const DEPS = ['disposers', 'base', 'serveFile', 'avatarDir',
  'MODEL_AVATAR_FILE_RE', 'MODEL_AVATAR_KEY_RE', 'MODEL_AVATAR_GC_MIN_AGE_MS', 'AVATAR_EXT', 'AVATAR_MAX_BYTES', 'readConfig',
  'atomicWriteFileP', 'armBodyIdleTimeout', 'lingerClose', 'http'];

export function registerAvatarModelRoutes(webServer, c) {
  const {
    disposers, base: BASE, serveFile, avatarDir,
    MODEL_AVATAR_FILE_RE, MODEL_AVATAR_KEY_RE, MODEL_AVATAR_GC_MIN_AGE_MS, AVATAR_EXT, AVATAR_MAX_BYTES, readConfig,
    atomicWriteFileP, armBodyIdleTimeout, lingerClose, http,
  } = c;

  /**
   * 文件名 → 绝对路径（没有则 null）。
   * 调用方给的是**文件名**，不是路径：只认 `MODEL_AVATAR_FILE_RE` 的白名单形状，
   * 拼接永远发生在 `avatarDir()` 之内 ⇒ 路径穿越在这一步就不可能。
   * 逻辑住本族而不是 media-dirs：它只服务这一族（全局那两张的 `avatarPath` 是另一套前缀读法），
   * 而组件视图的键集有棘轮上限（见 lib/kernel/component-session.js）。
   */
  function modelAvatarPath(name) {
    const n = String(name || '');
    if (!MODEL_AVATAR_FILE_RE.test(n)) return null;
    const p = join(avatarDir(), n);
    return existsSync(p) ? p : null;
  }

  /** 目录里全部模型头像文件名（回收按它与设置里的引用集合做差）。读不到目录 ⇒ 空表。 */
  function listModelAvatarNames() {
    const out = [];
    let entries;
    try { entries = readdirSync(avatarDir()); } catch { return out; }
    for (const name of entries) if (MODEL_AVATAR_FILE_RE.test(name)) out.push(name);
    return out;
  }

  /** 当前设置里还被引用的模型头像文件名集合。配置或映射缺失、读失败 ⇒ null，整轮不回收。 */
  function referencedNames() {
    let cfg;
    try { cfg = readConfig(); } catch { return null; }
    const settings = cfg && cfg.settings;
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return null;
    const table = settings.avatarModelImages;
    if (!table || typeof table !== 'object' || Array.isArray(table)) return null;
    const set = new Set();
    for (const k of Object.keys(table)) {
      const v = table[k];
      if (typeof v === 'string' && v) set.add(v);
    }
    return set;
  }

  disposers.push(webServer.register({
    kind: 'prefix',
    path: `${BASE}/avatar-model`,
    handler: (req, res) => {
      const method = (req.method || 'GET').toUpperCase();
      const url = new URL(req.url || '/', 'http://x');
      const pathname = url.pathname;
      const rest = pathname.slice(`${BASE}/avatar-model`.length).replace(/^\/+/, '').replace(/\/+$/, '');
      const json = (code, payload) => http.sendJson(res, code, payload);

      // ── /avatar-model/gc：按当前设置的引用集合回收孤儿文件 ──────────────────────
      // 只在 POST 下开放：它改磁盘，不该被一次预取或缓存探测触发。
      if (rest === 'gc') {
        if (method !== 'POST') { json(405, { error: 'method not allowed' }); return; }
        const refs = referencedNames();
        if (refs === null) { json(500, { error: 'cannot read settings' }); return; }
        const removed = [];
        const now = Date.now();
        for (const name of listModelAvatarNames()) {
          if (refs.has(name)) continue;
          const path = join(avatarDir(), name);
          try {
            const st = statSync(path);
            if (!st.isFile() || now - st.mtimeMs < MODEL_AVATAR_GC_MIN_AGE_MS) continue;
            unlinkSync(path);
            removed.push(name);
          } catch { /* 读不到或删不掉都保留，下一轮再收 */ }
        }
        json(200, { ok: true, removed, kept: refs.size });
        return;
      }

      // ── /avatar-model/<name>：按文件名查看（长缓存；不存在 404 + no-store）────────
      if (rest) {
        if (method !== 'GET' && method !== 'HEAD') { json(405, { error: 'method not allowed' }); return; }
        if (!MODEL_AVATAR_FILE_RE.test(rest)) { json(400, { error: 'bad-name' }); return; }
        const p = modelAvatarPath(rest);
        if (!p) { json(404, { error: 'not-found' }); return; }
        res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
        serveFile(p, req, res, method === 'HEAD');
        return;
      }

      // ── /avatar-model?key=<provider/model>：导入（POST）/ 解绑（DELETE）──────────
      const key = url.searchParams.get('key') || '';
      if (!MODEL_AVATAR_KEY_RE.test(key)) { json(400, { error: 'bad-key' }); return; }

      if (method === 'DELETE') {
        // 只解绑：设置由客户端改（它才知道整表），这里只回答"这个键的图是哪张"。
        // 不删文件 —— 同一个文件可能被别的键共用，按解绑删会误删别人的脸。
        json(200, { ok: true, key });
        return;
      }
      if (method !== 'POST') { json(405, { error: 'method not allowed' }); return; }

      const ctype = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const ext = AVATAR_EXT[ctype];
      if (!ext) {
        json(415, { error: '不支持的格式：' + ctype + '（仅支持 JPG / PNG / WebP）' });
        return;
      }
      const dir = avatarDir();
      let timedOut = false;
      let tooLarge = false;
      armBodyIdleTimeout(req, () => {
        timedOut = true;
        json(408, { error: 'request timeout' });
      });
      // 上限 + 收完一次性解码 —— 唯一实现见主包 lib/http-body.js（经注入面 `http`）。
      const reader = http.bodyReader(req, {
        maxBytes: AVATAR_MAX_BYTES,
        shouldStop: () => timedOut || tooLarge,
        onOverflow: () => {
          tooLarge = true;
          json(413, { error: '图片过大（上限 8MB）' });
        },
      });
      req.on('data', reader.onData);
      req.on('end', () => {
        if (timedOut || tooLarge) return;
        const body = reader.buf();
        if (!body.length) { json(400, { error: 'empty body' }); return; }
        const name = 'model-' + modelAvatarStamp() + '.' + ext;
        atomicWriteFileP(join(dir, name), body).then(
          () => json(200, { ok: true, key, name, bytes: body.length }),
          () => {
            json(500, { error: 'write failed' });
            lingerClose(req, res);
          },
        );
      });
      req.on('error', () => { if (!timedOut && !tooLarge) json(400, { error: 'request error' }); });
    },
  }));
}
