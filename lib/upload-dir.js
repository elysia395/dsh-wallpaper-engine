/**
 * upload-dir.js —— 上传目录的**解析链 + 运行期状态与迁移**（上游把这些留在门面私有位置）。
 *
 * 为什么单独成模块：上游的 `lib/index.js` 把 `UPLOAD_DIR`（可变模块状态）+ `resolveUploadFile` +
 * `setUploadDir` 留在**门面内**，只把「解析默认/候选目录」交给一个独立 kit。本分支不分家：
 * 解析链由本模块的 `createUploadDirResolution()` 就地给出（见下），运行期状态与迁移也收在这里，
 * 不再内联在内核工厂体内。本分支的门面是薄适配层（P0 库化后不再持有实现），因此由
 * `lib/kernel/host-kernel.js` 在**模块加载期**建一次（`UPLOAD_DIR` 的 env 解析时点是被判据钉住的）。
 *
 * 注入契约（照抄上游门面的依赖面，逐条都有买家）：
 *   · `defaultUploadDir` / `resolveUploadDir` ← 本模块 `createUploadDirResolution()` 的返回值
 *     （默认值唯一真源在那里；内核只 import + 注入）
 *   · `ensureDir` · `pathExistsP` · `moveFileP` · `enqueueConfigWrite`
 *   · `pluginDataDir`（`resolveUploadDir()` 的兜底根）
 *
 * ⚠️ `UPLOAD_DIR` 是**运行期可变**的模块内状态：`setUploadDir` 改写它，`getUploadDir()` 是访问器
 * （不是值快照）—— 把值传进路由族会导致"刚改完上传目录、清单却仍列旧目录"。
 */
import { readdirSync } from 'node:fs';
import { cp, lstat, readdir, rename, rm, stat } from 'node:fs/promises';
import { join, normalize, relative, resolve } from 'node:path';
import { isAbsentFsError, isContainedLexical, isContainedRealSync } from './fs-paths.js';

/**
 * 上传目录的**解析链**：默认目录 + 三级优先。从 `lib/kernel/host-kernel.js` 的工厂体内提取出来
 * （内联在门面里时判据无法 import，只能靠 boot 内核 + env 覆盖；拆出来才能直接测）。
 *
 * 默认值的**唯一真源**在这里：`<pluginDataDir>/uploads`。三级优先逐字保留上游语义：
 *   ① `DSH_WE_UPLOAD_DIR`（env，原样返回、不 trim）
 *   ② `config.json` 的根字段 `uploadDir`（两侧空白 trim 后用）
 *   ③ `<pluginDataDir>/uploads`
 * @param {object} deps
 * @param {() => string} deps.pluginDataDir 数据目录访问器（认 `DSH_WE_DATA_DIR`）
 * @param {() => { uploadDir?: unknown }} deps.readConfig    配置读取（读不到回 `{}`；根字段 `uploadDir`）
 */
export function createUploadDirResolution({ pluginDataDir, readConfig }) {
  function defaultUploadDir() { return join(pluginDataDir(), 'uploads'); }
  function resolveUploadDir() {
    if (process.env.DSH_WE_UPLOAD_DIR) return process.env.DSH_WE_UPLOAD_DIR;
    const cfg = readConfig();
    if (typeof cfg.uploadDir === 'string' && cfg.uploadDir.trim()) return cfg.uploadDir.trim();
    return defaultUploadDir();
  }
  return { defaultUploadDir, resolveUploadDir };
}


/** 上传体积上限：512 MB（单个壁纸视频）。与上游 `lib/index.js` 同值。 */
export const UPLOAD_MAX_BYTES = 512 * 1024 * 1024;

/** 上传文件名模式：`<up-id>.<ext>`（组 1 = id、组 2 = ext）。与上游 `lib/index.js` 同值。 */
const UPLOAD_FILE_RE = /^(up-[a-z0-9-]+)\.(mp4|jpg|jpeg|png|webp)$/i;

/**
 * 上传 id → 该文件在目录内的绝对路径；找不到或不合法返回 `null`。
 *
 * 包含性判据用 `relative()` 而不是拼分隔符：上游注释记录的实测是
 * `abs.startsWith(root + '\\')` 在 macOS/Linux 上永远不命中（`normalize` 产出 `/`）。
 * @param {string} dir
 * @param {string} id
 * @returns {string|null}
 */
export function resolveUploadFile(dir, id) {
  if (typeof id !== 'string' || !/^up-[a-z0-9-]+$/.test(id)) return null;
  const root = normalize(dir);
  try {
    for (const entry of readdirSync(dir)) {
      const m = UPLOAD_FILE_RE.exec(entry);
      if (m && m[1].toLowerCase() === id.toLowerCase()) {
        const abs = normalize(join(dir, entry));
        const rel = relative(root, abs);
        if (!rel || rel.startsWith('..') || /^[\\/]/.test(rel)) return null;
        return abs;
      }
    }
  } catch { return null; }
  return null;
}

/**
 * 迁移一个 WE 工程目录。优先同卷 rename；跨卷时递归复制成功后再删源目录。
 * 复制中途失败会尽量清掉本次新建的目标，源目录保持不动。
 */
async function moveTreeP(src, dst) {
  try {
    await rename(src, dst);
    return true;
  } catch { /* 跨卷或目标已存在等：尝试复制 */ }
  let dstExisted = true;
  try { await lstat(dst); } catch { dstExisted = false; }
  let copied = false;
  try {
    await cp(src, dst, { recursive: true, errorOnExist: true, force: false });
    copied = true;
    await rm(src, { recursive: true, force: true });
    return true;
  } catch {
    // 只清理“本次新建且复制失败”的半成品；复制已完整但删源失败时宁可在两处都留着。
    if (!copied && !dstExisted) { try { await rm(dst, { recursive: true, force: true }); } catch { /* ignore */ } }
    return false;
  }
}

/**
 * 建上传目录套件（模块加载期一次）。
 *
 * @param {object} deps
 * @param {string|(() => string)} deps.defaultUploadDir 出厂默认目录：**值或惰性访问器**
 *   （内核构造点传的是 `createUploadDirResolution()` 的 `defaultUploadDir()` 访问器——
 *   它是"默认值唯一真源"；这里两种形态都接受，取值时才调用）
 * @param {() => string} deps.resolveUploadDir 解析链（env → config → 默认）
 * @param {(dir: string) => unknown} deps.ensureDir 惰性 mkdir（memoized）——
 *   上游形态是 `ensureUploadDir()`（=`ensureDirOnce(getUploadDir())`，见 `lib/upload-store.js`）；
 *   本 kit 自己持有 `UPLOAD_DIR`，所以注入**收目录的** mkdir 并由 kit 把当前目录传进去。
 *   ⚠️ 修前 host-kernel 注入的是裸 `ensureDirOnce` 却按 `ensureUploadDir()` 无参调用 ⇒
 *   `mkdirSync(undefined)` 被 ensureDirOnce 自己的空 catch 吞掉 / 直接 TypeError（实测
 *   POST /upload-dir 回 500 `ensureUploadDir is not a function`）。
 * @param {() => Record<string, unknown>} deps.readConfig 配置读取（`setUploadDir` 落盘用）
 * @param {(cfg: Record<string, unknown>) => unknown} deps.writeConfig 配置整份原子写
 *   —— 上游 `setUploadDir` **自己持久化** `cfg.uploadDir = target`；搬进本 kit 时这条线丢了，
 *   结果是"改了上传目录、重启即回退"（用户可见的"改了却像没生效"）。
 * @param {(p: string) => Promise<boolean>} deps.pathExistsP
 * @param {(src: string, dst: string) => Promise<boolean>} deps.moveFileP
 * @param {<T>(fn: () => Promise<T>) => Promise<T>} deps.enqueueConfigWrite 配置写队列（整段迁移串行）
 * @param {Function} deps.readProjectP WE 工程 `project.json` 读取（枚举 `up-dir-*` 时用）
 * @param {Function} deps.resolveSceneMainFileP 场景主文件解析（`scene.json` 声明 / 随包 `scene.pkg`）
 * @param {number} [deps.SCAN_CHUNK] 工程目录扫描分块（缺省 32，避免一次扇出淹掉 libuv 线程池）
 * @param {string[]|(() => string[])} [deps.previewCandidates] 预览候选名（可传访问器：上传库 kit 后建）
 * @param {(e: unknown) => void} [deps.onIoError] 严格模式钩子：给了就把 I/O 异常**先**交给它
 *   （它抛 ⇒ 整轮放弃）。**不给 = 行为逐字不变**。删除型调用方（帧缓存孤儿回收）用它保证
 *   「读不到 ≠ 没有」—— 漏掉一个上传工程目录就会把在用产物判成孤儿删掉。
 * @param {(p: string) => Promise<boolean>} [deps.mustExistP] **严格根**存在性探针（可选）：
 *   给了就用它代替宽口径 `pathExistsP` 校验上传库根（读不到 / ENOENT 都由它抛错 ⇒ 整轮放弃；
 *   离线盘与「从没上传过」不可区分，宁可留着垃圾）。不给 = 行为逐字不变。
 * @param {(base: string, target: string) => boolean} [deps.containedReal] 真实路径围栏
 *   （缺省 fail-closed 的 `isContainedRealSync`；孤儿回收传 `isContainedRealStrict`）。
 * @param {(p: string) => Promise<{isFile:()=>boolean,isDirectory:()=>boolean,size:number,mtimeMs:number}>} [deps.statP]
 *   `stat` 的可注入替身（缺省 `node:fs/promises.stat`；仅测试瞬态 stat 错误时用）。
 */
export function createUploadDirKit({
  defaultUploadDir, resolveUploadDir, ensureDir, pathExistsP, moveFileP, enqueueConfigWrite,
  readConfig, writeConfig,
  readProjectP, resolveSceneMainFileP, SCAN_CHUNK = 32, previewCandidates = [],
  onIoError, containedReal, mustExistP, statP = stat,
}) {
  /** 严格模式钩子（可选）；不给时 `ioFailed` 是 no-op ⇒ 行为逐字不变。 */
  const ioFailed = (e) => { if (onIoError) onIoError(e); };
  const realContained = containedReal || isContainedRealSync;
  // ⚠️ 加载期解析（env 必须在 import 门面之前设好）—— 时点契约由 test/verify-adapter.mjs 钉住。
  // `defaultUploadDir` 两种形态都接受（值 / 惰性访问器）：内核传的是访问器。
  let UPLOAD_DIR = typeof resolveUploadDir === 'function' ? resolveUploadDir()
    : (typeof defaultUploadDir === 'function' ? defaultUploadDir() : defaultUploadDir);

  /** 取**当前**上传目录的访问器（不是值快照）。 */
  function getUploadDir() { return UPLOAD_DIR; }

  /**
   * 切换上传目录（落盘到 config.json）并迁移既有文件。
   * 整段跑在 `enqueueConfigWrite` 里：迁移 + `uploadDir` 持久化串行，不与 settings 的读-改-写交错。
   * @param {string} newDir
   * @param {boolean} [migrate]
   */
  function setUploadDir(newDir, migrate) {
    return enqueueConfigWrite(async () => {
      // env 优先于 config 且重启后仍指回 env 目录：这时把旧目录搬走只会让用户以为上传丢了。
      // 明确拒绝切换，不迁移、不改写 cfg.uploadDir、不改运行期当前目录。
      if (process.env.DSH_WE_UPLOAD_DIR) {
        throw Object.assign(
          new Error('上传目录由环境变量 DSH_WE_UPLOAD_DIR 指定，无法在设置中切换；请先修改该环境变量并重启'),
          { code: 'UPLOAD_DIR_ENV_LOCKED', statusCode: 409 },
        );
      }
      const oldDir = normalize(UPLOAD_DIR);
      const target = normalize(newDir);
      if (oldDir.toLowerCase() === target.toLowerCase()) {
        UPLOAD_DIR = target;
        return { uploadDir: target, migrated: 0, skipped: 0, same: true };
      }
      ensureDir(UPLOAD_DIR);   // 上游：`ensureUploadDir()` = `ensureDirOnce(getUploadDir())`
      ensureDir(target);
      let migrated = 0;
      let skipped = 0;
      if (migrate !== false && (await pathExistsP(oldDir))) {
        let entries;
        try { entries = await readdir(oldDir); } catch { entries = []; }
        for (const entry of entries) {
          if (entry === '.meta.json' || UPLOAD_FILE_RE.test(entry)) {
            // 逐项 await：迁移大量大文件时让出事件循环，避免一次性并发打满 IO。
            if (await moveFileP(join(oldDir, entry), join(target, entry))) migrated += 1;
            else skipped += 1;
            continue;
          }
          let isDir = false;
          try { isDir = (await lstat(join(oldDir, entry))).isDirectory(); } catch { /* 读不到按未迁移计 */ }
          let isProject = false;
          if (isDir) {
            try { isProject = (await statP(join(oldDir, entry, 'project.json'))).isFile(); } catch { /* 非工程目录 */ }
          }
          if (isDir && isProject) {
            // 工坊下载 / 手拷的 WE 工程是目录形态：整棵迁移，不能把它们留在旧目录后报成功。
            if (await moveTreeP(join(oldDir, entry), join(target, entry))) migrated += 1;
            else skipped += 1;
            continue;
          }
          // 其它未知条目也不静默丢掉：如实计入 skipped，调用方 / UI 可据此提示未迁移项。
          skipped += 1;
        }
      }
      // 运行期写者只有本函数，且整段跑在写队列里 ⇒ await 期间不会有第二个 setUploadDir 插进来。
      // eslint-disable-next-line require-atomic-updates -- 见上：全段串行在 enqueueConfigWrite 写队列里，写者唯一。
      UPLOAD_DIR = target;
      // 落盘（上游 `setUploadDir` 同款顺序与写法）：不写这一句，"改了上传目录"只活到本次进程结束 ——
      // 重启后解析链（env → config → 默认）又回旧目录，正是用户可见的"改了却像没生效"。
      // 整段仍在 `enqueueConfigWrite` 串行链里 ⇒ 与 settings 的读-改-写不会互相吞改动。
      const cfg = readConfig();
      cfg.uploadDir = target;
      writeConfig(cfg);
      ensureDir(UPLOAD_DIR);   // 上游此处那句 ensureUploadDir()（现在 UPLOAD_DIR 已是新目录）
      return { uploadDir: target, migrated, skipped, same: false };
    });
  }

  /**
   * 枚举"存储位置"目录里的**用户自有内容**（上游 `lib/index.js` 的门面级实现，逐字搬入）：
   *   1. `up-*.ext` 单文件上传（`UPLOAD_FILE_RE`）；
   *   2. **WE 工程目录**（含 `project.json`：`scene.pkg` / `scene.json` / `index.html` / `*.mp4`）
   *      —— 旧扫描器只认形态 1，把存储位置指向这种下载目录时一张场景壁纸都找不到。
   * `up-dir-` 前缀让目录形态与 `up-*` 同属"用户自有内容"，同时避开上传管理列表
   * （`/remove` 只解析 `up-*.ext` 文件 ⇒ 目录不会被误删）。
   * @param {string} dir
   */
  async function enumerateUploadsP(dir) {
    // 严格模式（删除型调用方）：上传库根「读不到」不能当成「上传库为空」—— 否则整个上传库的
    // 源会被静默省略（目录存在但 stat 暂时失败），回收会把它们的在用帧判成孤儿。
    // ENOENT 同样抛错：外置盘离线与「用户从没上传过」不可区分，按本仓「宁可留着垃圾」的纪律
    // 本轮放弃（代价是清理延后，不删是对的）。宽口径（默认）逐字不变。
    if (mustExistP) await mustExistP(dir);
    else if (!(await pathExistsP(dir))) return [];
    let entries;
    try { entries = await readdir(dir); } catch (e) { ioFailed(e); return []; }
    const files = [];
    const dirs = [];
    // 单文件也走有界并发。按目录原顺序消费结果，严格模式仍由 ioFailed 中止整轮清扫。
    for (let i = 0; i < entries.length; i += SCAN_CHUNK) {
      const chunk = entries.slice(i, i + SCAN_CHUNK);
      const hits = await Promise.all(chunk.map(async (entry) => {
        if (!entry || entry.startsWith('.')) return null;
        const abs = join(dir, entry);
        try { return { entry, abs, st: await statP(abs) }; } catch (e) { ioFailed(e); return null; }
      }));
      for (const hit of hits) {
        if (!hit) continue;
        const { entry, abs, st } = hit;
        if (st.isFile()) {
          const m = UPLOAD_FILE_RE.exec(entry);
          if (!m) continue;
          const ext = m[2].toLowerCase();
          const id = m[1];
          const type = ext === 'mp4' ? 'video' : 'image';
          files.push({ id, type, fileAbs: abs, previewAbs: type === 'image' ? abs : null, bytes: st.size, mtimeMs: st.mtimeMs });
        } else if (st.isDirectory()) {
          dirs.push({ name: entry, abs });
        }
      }
    }
    // WE 工程目录按 SCAN_CHUNK 分块：每个都要读 project.json + 几次存在性探测，
    // 而下载目录可能有几百个 —— 不设上限的扇出会淹掉 libuv 线程池（与 Steam 扫描同一纪律）。
    const projects = [];
    for (let i = 0; i < dirs.length; i += SCAN_CHUNK) {
      const chunk = dirs.slice(i, i + SCAN_CHUNK);
      const hits = await Promise.all(chunk.map(async ({ name, abs }) => {
        const proj = await readProjectP(abs);
        if (!proj || proj.type === 'application') return null;
        // [security] 工坊下载 / 手工拷入的 `project.json` 是**外部可控输入**：`file` /
        // `preview` / `slides` 都可能是 `"file": "../../../.ssh/id_ed25519"` 这类越界路径。
        // Steam 库扫描（lib/wallpaper-scan.js）早就有同一道围栏，这条 uploads 链路也要有同一道围栏
        // —— 越界路径会被登记进 mediaMap，`/media`、`/preview`、`/scene-files` 就能原样
        // 交出宿主任意可读文件。围栏两层：① 词法（挡 `..` 与绝对路径，且**不拿**越界声明
        // 去探存在性）；② 真实路径（挡符号链接 / Windows Junction），异常一律 fail-closed。
        const declaredSafe = typeof proj.file === 'string' && proj.file !== ''
          && isContainedLexical(abs, resolve(abs, proj.file));
        // 场景：解析真实容器 —— `project.json` 常声明 `scene.json` 而只随包 `scene.pkg`。
        const fileRel = proj.type === 'scene'
          ? ((await resolveSceneMainFileP(abs, declaredSafe ? proj.file : null))
            || (declaredSafe ? proj.file : null))
          : (declaredSafe ? proj.file : null);
        if (!fileRel) return null;
        const fileAbs = resolve(abs, fileRel);
        // 主文件的一次 stat 同时给出存在性、bytes（上传上限闸门）与 mtimeMs（清单的
        // 尺寸缓存指纹）；旧实现只对 video 再 stat 一次，图片/网页项目仍要另发 fstat。
        let mainStat = null;
        try { mainStat = await statP(fileAbs); }
        catch (e) {
          // 主文件确实不存在（ENOENT/ENOTDIR）⇒ 照旧不可用。
          if (isAbsentFsError(e)) return null;
          // 其余是瞬态 stat 失败（Windows 共享冲突、权限抖动等）：旧口径对 video 会保留条目
          // 并让 bytes 未知（放行）；这里也保留，但先经过严格钩子与存在性/真实路径围栏。
          ioFailed(e);
          if (!(await pathExistsP(fileAbs))) return null;
        }
        if (!realContained(abs, fileAbs)) return null;
        const bytes = mainStat ? mainStat.size : null;
        const mtimeMs = mainStat ? mainStat.mtimeMs : null;
        // 先词法围栏，再碰磁盘：preview 是上传者可控字符串，UNC/绝对路径不能先被
        // pathExistsP/realContained 拿去 access()/stat()（Windows 会发起 SMB 探测）。
        let previewAbs = null;
        if (proj.preview) {
          const candidate = resolve(abs, proj.preview);
          if (isContainedLexical(abs, candidate) && await pathExistsP(candidate) && await realContained(abs, candidate)) {
            previewAbs = candidate;
          }
        }
        if (!previewAbs) {
          // `previewCandidates` 允许传**函数**：上传库 kit 在本 kit 之后才建（它要注入本 kit 的
          // `getUploadDir`）⇒ 列表只能惰性取，否则会读到 undefined。
          const cands = typeof previewCandidates === 'function' ? (previewCandidates() || []) : (previewCandidates || []);
          for (const cand of cands) {
            const p = join(abs, cand);
            if ((await pathExistsP(p)) && realContained(abs, p)) { previewAbs = p; break; }
          }
        }
        return {
          id: `up-dir-${name}`,
          title: proj.title || name,
          type: proj.type,
          fileAbs,
          bytes,
          mtimeMs,
          previewAbs,
          contentrating: proj.contentrating,
          // 作者配色必须透传（漏掉它 = 「主题随壁纸」对这些壁纸永不生效）。
          schemeColor: proj.schemeColor,
          // 图片 / 幻灯片项目：图集清单与 WE 预设周期必须透传（清单的图集字段据此生成）。
          // 越界条目在这里逐条丢弃：`/slides/<token>` 是**按目录重新列出**的
          //（见 packages/media-bridge/lib/routes/slides.js），这张清单只用于「图集张数」展示。
          slides: Array.isArray(proj.slides)
            ? proj.slides.filter((s) => typeof s === 'string' && isContainedLexical(abs, resolve(abs, s)))
            : [],
          slideIntervalMs: proj.slideIntervalMs,
        };
      }));
      for (const hit of hits) if (hit) projects.push(hit);
    }
    const out = [...files, ...projects];
    out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return out;
  }

  return { getUploadDir, setUploadDir, resolveUploadFile, UPLOAD_MAX_BYTES, UPLOAD_FILE_RE, enumerateUploadsP };
}
