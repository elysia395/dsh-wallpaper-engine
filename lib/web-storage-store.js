/**
 * web-storage-store.js — 网页壁纸自身 Web Storage 的**宿主侧受控持久化**（issue #528）。
 *
 * 严格沙箱（`sandbox="allow-scripts"`，无 `allow-same-origin`）下 iframe 是不透明源，
 * 浏览器拒绝 `localStorage`；注入的 WE shim 只能退化成**纯内存**对象，于是壁纸自己记住的
 * 布局 / 沉浸 / 衣橱 / 收藏等状态一重开（或层重建）就回到初始。
 *
 * 本模块是那条状态通道的**唯一落盘点**，与沙箱语义无关、**不放宽**安全策略：
 *   · 按壁纸 token（`/scene-files/<token>/…` 的 token，等价于壁纸目录）各存一份
 *     `key → string` 快照，落在 `<插件数据目录>/web-storage/<token>.json`；
 *   · 有**键名 / 键数 / 值长 / 总字节**四道上限（见下方常量，全部由
 *     `sanitizeWebStorage()` 统一裁决），超限整份拒写而不是截断；
 *   · 读侧（HTML 注入时同步取快照做种子）与写侧（`POST …/__we-storage`）走同一份
 *     校验函数，不存在"只在某一侧收窄"的漂移；
 *   · token 只接受 base64url 字符集（与 `tokenFor` 的产物一致）⇒ 文件名不可越界。
 *
 * 只存 `localStorage`：会话级 `sessionStorage` 的语义是"本次加载/会话"，shim 的内存实现
 * 已足够，**刻意不落盘**（落盘会把"会话态"变成"跨重启态"，语义变了）。
 *
 * 与既有 WE 用户属性（`settings.userProps`，见 `lib/shim-seed.js:buildSeedScript`）的分工：
 * 用户属性是**作者在 project.json 里声明、用户在面板里改**的强类型值；本模块存的是壁纸
 * **自己**通过 Web Storage 写的自由键值。两者都以 token 为键、都跨重启存活，但互不覆盖。
 *
 * 写失败 / 读失败一律**软降级**（读回空快照、写报错由路由转 500）：持久化是增强项，
 * 绝不允许它的抖动把壁纸本身弄挂。
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pluginDataDir } from './kernel/data-dir.js';

/** 存储目录名（`<pluginDataDir>/web-storage/`）。 */
const WEB_STORAGE_DIR = 'web-storage';

/** token 字符集：`tokenFor` 产出的 base64url（`A-Z a-z 0-9 - _`）。 */
const TOKEN_RE = /^[A-Za-z0-9_-]{1,512}$/;

/** 单张壁纸的快照上限：键数 / 键长 / 值长 / UTF-8 总字节。四者任一超限即整份拒写。 */
export const WEB_STORAGE_MAX_KEYS = 64;
export const WEB_STORAGE_MAX_VALUE_LEN = 8192;
const WEB_STORAGE_MAX_KEY_LEN = 128;
const WEB_STORAGE_MAX_BYTES = 32 * 1024;

/** 一份完整快照（JSON 外层 wrapper）的请求体上限 —— 与 `CONTROL_JSON_MAX_BYTES` 同量级。 */
export const WEB_STORAGE_BODY_MAX_BYTES = 64 * 1024;

/** token 是否可安全用作文件名（与路由命中的 token 同判）。 */
function isWebStorageToken(token) {
  return typeof token === 'string' && TOKEN_RE.test(token);
}

/** 存储目录（每次现算，认 `DSH_WE_DATA_DIR` —— 守卫因此能与真实用户目录隔离）。 */
export function webStorageDir() {
  return join(pluginDataDir(), WEB_STORAGE_DIR);
}

/** 某 token 的落盘路径；非法 token 返回空串（调用方应据此拒绝）。 */
export function webStoragePath(token) {
  return isWebStorageToken(token) ? join(webStorageDir(), `${token}.json`) : '';
}

/**
 * 读一张壁纸的持久化快照；文件缺失 / 损坏 / 非对象一律回空对象（软降级）。
 *
 * 与写侧**同一套上限**（键数 / 键长 / 值长 / 序列化总字节）：超出的条目在读取时丢弃，
 * 而不是整份拒读 —— 一份被手改大的旧文件只该丢掉尾部，不该让壁纸回到全空、更不该把
 * 几十 MB 的内联种子注进 HTML。`null` 原型是为了让 `__proto__` 这类键能作为普通键读写
 * （普通 `{}` 上它是原型 setter，赋值会被静默忽略 —— 写侧同理）。
 * @param {string} token
 * @returns {Record<string, string>}
 */
export function readWebStorage(token) {
  if (!isWebStorageToken(token)) return {};
  let raw;
  try {
    raw = readFileSync(webStoragePath(token), 'utf8');
  } catch {
    return {};
  }
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out = Object.create(null);
  let kept = 0;
  for (const key of Object.keys(obj)) {
    if (kept >= WEB_STORAGE_MAX_KEYS) break;
    const value = obj[key];
    if (typeof key !== 'string' || key === '' || key.length > WEB_STORAGE_MAX_KEY_LEN) continue;
    if (typeof value !== 'string' || value.length > WEB_STORAGE_MAX_VALUE_LEN) continue;
    out[key] = value;
    kept += 1;
  }
  // 先按条目收，再按**落盘字节**回退：只丢尾部，不整份清空。
  let keys = Object.keys(out);
  while (keys.length > 0 && Buffer.byteLength(JSON.stringify(out), 'utf8') > WEB_STORAGE_MAX_BYTES) {
    delete out[keys[keys.length - 1]];
    keys = Object.keys(out);
  }
  return out;
}

/**
 * 裁决一份**待写入**快照（键值均为字符串）。只做校验与归一，不落盘。
 * @param {unknown} input
 * @returns {{ ok: boolean, data: Record<string, string>, error: string }}
 */
export function sanitizeWebStorage(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, data: {}, error: 'storage must be an object' };
  }
  const keys = Object.keys(input);
  if (keys.length > WEB_STORAGE_MAX_KEYS) {
    return { ok: false, data: {}, error: `too many keys (max ${WEB_STORAGE_MAX_KEYS})` };
  }
  // `null` 原型：`__proto__` 在普通对象上是原型 setter，字符串赋值会被静默忽略 ⇒
  // 壁纸存了这个键会"当场能读、重启消失"。写侧与读侧都必须是 null 原型。
  const data = Object.create(null);
  for (const key of keys) {
    if (typeof key !== 'string' || key === '' || key.length > WEB_STORAGE_MAX_KEY_LEN) {
      return { ok: false, data: {}, error: 'invalid key' };
    }
    const value = input[key];
    if (typeof value !== 'string') {
      return { ok: false, data: {}, error: 'values must be strings' };
    }
    if (value.length > WEB_STORAGE_MAX_VALUE_LEN) {
      return { ok: false, data: {}, error: 'value too long' };
    }
    data[key] = value;
  }
  // 总字节按**落盘形态**（JSON 序列化后的 UTF-8 字节）判：请求体就是这份 JSON 套一层
  // wrapper，所以「32 KiB」与 body 的 64 KiB 上限同一套口径 —— 不再出现"按原始字节合规、
  // 按序列化字节超限"的分裂（控制字符转义会放大到 6 倍）。
  if (Buffer.byteLength(JSON.stringify(data), 'utf8') > WEB_STORAGE_MAX_BYTES) {
    return { ok: false, data: {}, error: 'payload too large' };
  }
  return { ok: true, data, error: '' };
}

/**
 * 原子写入一张壁纸的快照（tmp + rename；同目录 rename 在 Windows 上映射为原子替换）。
 * 写入内容已经过 `sanitizeWebStorage` 的调用方负责；这里再兜一次非法 token。
 * @param {string} token
 * @param {Record<string, string>} data
 */
export function writeWebStorage(token, data) {
  if (!isWebStorageToken(token)) throw new Error('invalid web-storage token');
  const dir = webStorageDir();
  mkdirSync(dir, { recursive: true });
  const file = webStoragePath(token);
  const tmp = `${file}.tmp${process.pid}`;
  writeFileSync(tmp, JSON.stringify(data), 'utf8');
  try {
    renameSync(tmp, file);
  } catch {
    // 跨设备 / 目标被占用：退回直写（尽力而为，和 config 的原子写同一退路）。
    writeFileSync(file, JSON.stringify(data), 'utf8');
  }
}
