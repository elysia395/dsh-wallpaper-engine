#!/usr/bin/env node
/**
 * run-guards.mjs —— 守卫链的**显式有序清单 + 执行器**（`package.json` 的四条 scripts 都指向它）。
 *
 * ## 为什么需要它
 *
 * 此前 `verify` / `verify:docs` / `smoke` 各自是 `package.json` 里的一行 `&&` 链：
 * `verify` 一行 1.6KB / 43 条 `node test/xxx.mjs && …`。那行有两个问题：
 *   ① **不可读**：一条守卫的档位（硬 / 软）、它的参数（`--probe-spawn` / `--allow-skip`）、
 *      它在链里的位置，全都要人肉在 `&&` 之间数。
 *   ② **不可判**：想断言"链里有没有漏掉某条守卫"，只能去正则抠那行字符串（`verify-package-files`
 *      的 P5 就是这么干的）。字符串一改，判据就静默缩水。
 * 清单落到本文件后，链的形状成为**机器可读的数据**：`--list-json` 直接输出有序步骤表。
 *
 * ## 清单即真源
 *
 * `MANIFEST` 是这条链的**唯一真源**，本文件**不读 `package.json`**（否则 runner 与
 * package.json 互为循环、等价证明无从谈起）。`package.json` 那一侧只留一行
 * `node test/run-guards.mjs [group]`，由 `test/verify-package-files.mjs` 的 P5 从
 * `--list-json` 取有序清单与档位。
 *
 * ## 逐条等价（对旧 `&&` 链）
 *
 * | 旧写法 | 本 runner |
 * |---|---|
 * | `node test/a.mjs && node test/b.mjs` | 硬档步骤**串行**执行；任一步非 0 ⇒ 立即以**同一个退出码**退出（`&&` 的短路语义） |
 * | `node test/warn-only.mjs test/soft.mjs` | 软档步骤 → `node test/warn-only.mjs <file> [args…]`，**逐字复用现入口**：退出码降级、`[warn-only] 软档守卫原退出码 = N`、具名 `SKIP` 全都不重写 |
 * | `node test/warn-only.mjs --probe-spawn test/x.mjs --allow-skip` | 软档 + `probeSpawn: true` ⇒ 原样带上 `--probe-spawn` |
 * | `npm run build`（`verify:all` 首步） | `npmStep` ⇒ `npm run build`，与旧串一字不差 |
 *
 * 子进程一律 `stdio: 'inherit'`，与 `&&` 链一样把守卫自己的 `✓` / `✗` / `PASS |` 明细
 * 直接接到父进程的终端上。
 *
 * ## 用法
 *
 *   node test/run-guards.mjs [verify|docs|smoke|all]   跑一组（缺省 verify）
 *   node test/run-guards.mjs [group] --list            打印该组的等价命令串（**不执行**）
 *   node test/run-guards.mjs [group] --list-json       打印该组的机器可读步骤表（**不执行**）
 *
 * `--list` 的口径与旧 `package.json` 字符串**逐字等价**：把同组每一步渲染成
 * `node <file> <args…>` / `npm run <step>`，再用 ` && ` 连起来 —— 于是"清单有没有漂"
 * 可以拿旧字符串做一次纯文本 diff：把 `--list` 的输出与旧版 `package.json` 那行脚本并排比
 * （`git show <旧 commit>:package.json` 取旧行）—— 等价证明不留在仓库外的东西里。
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HERE = 'test/run-guards.mjs';

/**
 * npm 步骤的子进程姿势（Windows 上的实测坑，别再试别的写法）。
 *
 * 本 runner 的 `npmStep`（`all` 组的首步 `npm run build`）此前直接 `spawnSync('npm', …)`，
 * 在 Node ≥ 18.20.2（CVE-2024-27980 的修法）之后于 Windows 上**必然起不来**：
 *   · 裸 `'npm'` ⇒ ENOENT（PATH 上只有 `npm` bash 脚本与 `npm.cmd` 垫片，没有可执行体）；
 *   · `'npm.cmd'` ⇒ EINVAL（Node 明确拒绝不经 shell 直接起 `.cmd`）；
 *   · `'npm.cmd' + shell:true` 能跑，但会带 DEP0190 告警（args 不转义）且多一层壳。
 * 可靠姿势：**用当前 node 直接跑 npm 自己的 CLI 入口 `npm-cli.js`**。
 * 先试 `npm_execpath`（npm 起的进程自带、就是那个入口），再试 Node 官方安装布局
 * `<nodeDir>/node_modules/npm/bin/npm-cli.js`（实测本机 D:\Nodejs 即此布局）。
 * 两者都找不到时退 `npm.cmd + shell:true`：还能跑，只是带一层 shell（POSIX 上 `npm` 本来
 * 就是脚本，同样的退路在那里也无副作用）。
 */
function npmLaunch(args) {
  const candidates = [];
  if (process.env.npm_execpath && /\.m?js$/.test(process.env.npm_execpath)) {
    candidates.push(process.env.npm_execpath);
  }
  candidates.push(join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'));
  for (const c of candidates) {
    if (existsSync(c)) return { exe: process.execPath, argv: [c, ...args], shell: false };
  }
  return { exe: process.platform === 'win32' ? 'npm.cmd' : 'npm', argv: args, shell: process.platform === 'win32' };
}

/**
 * 一条步骤。
 *   `file`     —— 仓库根相对的守卫路径。
 *   `args`     —— 该守卫的参数（按旧链逐字抄）。
 *   `tier`     —— `'hard'`（挡 PR，失败即整组失败）/ `'soft'`（经 `warn-only` 降级，永不让组红）。
 *   `probe`    —— 软档专用：是否带 `--probe-spawn`（环境起不了子进程时点名 SKIP）。
 *   `lock`     —— 并发资源锁：`null`（默认全并发）/ `'artifacts'`（独占产物面，Wave 2 串行）/
 *                 `'browser'`（浏览器管道互斥，仍与其余 Node 测试并发）。
 *   `kind`     —— 缺省 `'guard'`；`'npm'` 表示这一步是 npm 脚本（`verify:all` 的 `build`）。
 */
const step = (file, args = [], tier = 'hard', probe = false, lock = null) => ({ file, args, tier, probe, lock });
const npmStep = (script) => ({ file: null, npm: script, args: [], tier: 'hard', probe: false, lock: null });

// ── 各组的步骤表。**顺序 = 执行顺序 = 旧 `&&` 链的顺序**，不得重排：
// `verify` 与 `smoke` 里有依赖前一步副作用的守卫（如 `verify-client-sync` 重建产物后
// `verify-client` 才读它），重排会改变结论。

/**
 * `npm run verify` —— 硬档（挡 PR），本组的唯一真源。
 *
 * ⚠️ 这 5 条**必须在链上**：`verify-inject-contracts` / `verify-component-face` /
 * `verify-route-ownership` / `verify-settings-namespaces` / `js-text selftest`。
 * 它们是契约类强判据（注入面 M8、内核分级面、实现归属 M10、设置分区、文本工具自检）；
 * 少了它们**不会有任何东西变红** —— 链的短路特性会让"链外的强判据"变成摆设。
 * 它们零依赖、干净检出下全部 exit 0 ⇒ 全部挂 **hard**，不需要 SKIP。
 * 链成员一变，必须重算 `test/fixtures/verify-chain.json`（`node test/verify-guard-chain.mjs --write-fixture`）
 * 并把 `test/verify-package-files.mjs` 的 `CHAIN_FLOOR` 收紧到实测值（那里有"删一步即红"的负对照）。
 */
const VERIFY_STEPS = [
  // ⓪ **行尾契约**（D-G1，收口）：`.gitattributes:9` 的 `* text=auto eol=lf` 此前
  //    **零判据** —— 而它坏了不会报错，只会让下面一大批"按行锚定的字面替换"负对照**假红**
  //    （本仓真踩过：一次整轮改动被 CRLF 污染，靠人眼在 `git diff` 里找 `^M` 才发现；Windows 上
  //    `core.autocrlf=true` 会把文本文件检出成 CRLF）。它是**字节级前提**，故放链首：破了就不该
  //    继续往下跑（链的短路特性在这里是特性，不是缺陷）。判据 = `git ls-files` 全部入库文件减去
  //    `.gitattributes` 的 `binary` 白名单与含 NUL 者，逐一验零 `0x0D`；含纯函数负对照。
  step('test/verify-eol.mjs'),
  step('test/verify-client-sync.mjs', [], 'hard', false, 'artifacts'),
  step('test/verify-client.mjs'),
  // 图片 / 幻灯片壁纸的浏览器半边：叠层 / 交叉淡化 / 失联即停 / 隐藏不推进。与 verify-client 同侧
  // （只读 src/**，不依赖 build 产物）。硬档依据：过场层摘不干净 ⇒ 换壁纸后旧图集继续解码。
  step('test/verify-slideshow-client.mjs'),
  // 视频 Edge 兼容路径的 canvas 限帧（#383）：buildVideoMedia 把 <video> 藏屏外改逐帧 drawImage
  // 上屏，60–120Hz 回调里每帧都画 ⇒ 2K60 源「解码帧一个不少、媒体时钟只走 89.5%」。判据 =
  // weDrawTick 的节流（WE_DRAW_FPS_CAP=30、首绘不节流、副作用 data-we-drawn/noteLayerContent
  // 只在真落笔时发生、暂停不重挂、weStopDraw 后首绘不被旧时间戳压住）+ node:vm 沙箱行为断言
  // （60Hz 一秒 30 画 / 去掉节流负对照 60 画）。与 slideshow 同侧（只读 src/**，不依赖产物）。
  // 硬档依据：节流被掏空 ⇒ 每帧回读的卡顿回归，且无任何其他判据会红。
  step('test/verify-video-canvas-fps.mjs'),
  // ⚠️ D3 可见面判据必须留在链上：它不在链里时，一次取上游 panel-tabs.js 就能把 D3 gate 丢掉
  // 而长期没人跑到（链的短路特性会让"链外的强判据"变成摆设）。
  // 在链上：只要 gate 落点与声明表对不上，链就在这里断。
  step('test/verify-component-visibility.mjs'),
  step('test/verify-windows-caption.mjs'),
  step('test/verify-transcode-state.mjs'),
  step('test/verify-playback-controls.mjs'),
  step('test/verify-video-stall-watchdog.mjs'),
  step('test/verify-scene.mjs'),
  step('test/verify-scene-frame-master.mjs'),
  step('test/verify-scene-live.mjs'),
  step('test/verify-scene-live-occlusion.mjs'),
  step('test/verify-scene-probe.mjs'),
  step('test/verify-occlusion-hub.mjs'),
  step('test/verify-occlusion-client.mjs'),
  step('test/verify-settings-yield.mjs'),
  step('test/verify-adapter.mjs'),
  step('test/verify-theme-follow.mjs'),
  step('test/verify-logging.mjs'),
  step('test/verify-media-bridge.mjs', ['--allow-skip'], 'soft', true),
  step('test/verify-media-probe.mjs'),
  step('test/verify-softrender.mjs'),
  step('test/verify-readability.mjs'),
  step('test/verify-glass-compositing.mjs'),
  step('test/verify-glass-surfaces.mjs'),
  step('test/verify-glass-composer-native.mjs'),
  step('test/verify-glass-code-banner.mjs'),
  // #531：消息热路径的 :has() 已全部换成运行时镜像属性；这条守卫同时钉住 CSS 静态面
  // （热路径零 :has() / 无 body:has()）与 glass-hot-dom.js 的行为面（增删节点更新、dispose 清空）。
  step('test/verify-glass-hot-path.mjs'),
  // 开屏不接管（glassBootHold，#435）：扣留门控、两路放行、放行后重挂、dispose 复位。
  step('test/verify-glass-boot-hold.mjs'),
  step('test/verify-boot-animation.mjs'),
  // 市场吸顶条裁切（src/market-sticky.js，主包「细节」项）：直接改宿主内联样式，坏法都很安静 —— 还原误判（滚
  // 回顶部留缺块，05046eae 修过）、去重失效（每次 sync 重写）、子元素叠 mask、市场没开还常驻
  // 定时器。判据 = 写 → 读回（夹具复刻 Chrome 规范化）→ 还原 + 只裁最外层 + 节拍。
  step('test/verify-market-sticky.mjs'),
  step('test/verify-glass-optics.mjs'),
  step('test/verify-glass-optics-browser.mjs', [], 'hard', false, 'browser'),
  step('test/verify-glass-compat.mjs'),
  step('test/verify-glass-runtime.mjs'),
  step('test/verify-glass-runtime-browser.mjs', [], 'hard', false, 'browser'),
  step('test/verify-extra-glass.mjs'),
  // 玻璃行停用后的残留回收（主包侧那张名字副本）必须覆盖玻璃层自己的 teardown：
  // 两个 bundle 各写一半名字，副本这一半没有判据就会漂（停用行后残留，只剩刷新才好）。
  step('test/verify-glass-residue.mjs'),
  step('test/verify-package-files.mjs'),
  step('test/verify-package-publish.mjs'),
  step('test/verify-deployment.mjs'),
  // 发布集**字节**（P2-7）：真打一次发布集，解开全部 tarball，判"主包声明的全部子包 = 精确版本且在
  // 集内""主包不带开发面目录""每个子包 tarball 真有自己 exports["./client"] 的浏览器半边"。
  // 归硬档：主包少声一条依赖 / 子包漏打客户端半边 ⇒ 用户 `pnpm add` 在**他的机器上**以
  // ERR_PNPM_FETCH_404 或静默缺半边失败（"只拿到母包"的唯一形态），仓库内此前只有散文可依。
  step('test/verify-release-set.mjs', [], 'hard', false, 'artifacts'),
  step('test/verify-contracts.mjs'),
  step('test/verify-body-caps.mjs'),
  step('test/verify-json-response.mjs'),
  step('test/verify-i18n.mjs'),
  step('test/verify-types.mjs'),
  step('test/verify-host-paint-scope.mjs'),
  step('test/verify-route-index.mjs'),
  step('test/verify-route-families.mjs'),
  // #525：`GET /idle` 的宿主侧契约（只挂带前缀那条、回包形状、取不到是 -1、注册期零 spawn）。
  step('test/verify-idle-route.mjs'),
  step('test/verify-inject-contracts.mjs'),   // ← 还原（旧链位：route-families 之后、cache-dir 之前）
  // S5c 刀2：token 域单主权（R1，P-D S5.3）。9 族整簇同侧 + 只经 `...keys` 的 apply 面取实例 +
  // 键表交出的 mediaMap/tokenFor/serveFile… 与服务面 `apply` **同一引用** + 门面 applyView 键集
  // 恰好 15 键。硬档依据：token 域裂成两张 Map 时 /media、/props、/scene-* 对 /inventory 签发的
  // token 全 404（静默、无日志）—— 用户侧只看到"壁纸黑屏"，没有别的判据会红。
  step('test/verify-token-domain.mjs'),
  step('test/verify-cache-dir.mjs'),
  step('test/verify-cache-prune.mjs'),
  step('test/verify-we-install-probe.mjs'),
  step('test/verify-wallpaper-scan.mjs'),
  // 图集清单路由（`GET ${BASE}/slides/<token>`）：真路由 + 真 listImages，自然序 / 同源 URL /
  // 四种失败口径 / 越界反解。硬档依据：token 解析到目录外即越界读盘；顺序漂移则过场与 WE 不一致。
  step('test/verify-slides.mjs'),
  step('test/verify-we-folders.mjs'),
  step('test/verify-inventory-index.mjs'),
  step('test/verify-mp4-vfs.mjs'),
  step('test/verify-theme-layer.mjs'),
  // 玻璃 = 宿主 theme 服务的独立主题 id（register / setTheme / theme-change / 卸载）：
  // 浏览器夹具里服务缺席，只覆盖得到兜底分支 ⇒ 用假服务把状态机单独钉死。
  step('test/verify-glass-theme.mjs'),
  step('test/verify-api-client.mjs'),
  step('test/verify-component-fonts.mjs'),
  step('test/verify-component-face.mjs'),     // ← 还原（旧链位：component-fonts 之后、fontset 之前）
  step('test/verify-fontset.mjs'),
  step('test/verify-avatar-interval-and-rotation.mjs'), // ← #231 间隔旋钮 + #230 轮播间隔 / 视频播完档 + #240 缩略图
  step('test/verify-avatar-model.mjs'),                  // ← 按模型的助手头像（键形状 / 前缀隔离 / 默认关 / 引用式回收）
  step('test/verify-avatar-model-runtime.mjs'),          // ← 异步模型目录与主输入区模型切换
  step('test/verify-presets.mjs'),
  step('test/verify-settings-namespaces.mjs'), // ← 还原（旧链位：presets 之后、system-fonts 之前）
  step('test/verify-system-fonts.mjs'),
  step('test/verify-picker-upload.mjs'),
  step('test/verify-picker-model.mjs'),
  step('test/verify-workshop.mjs'),
  // 令牌目录扫描不阻塞宿主事件循环：登录过的机器上 .NET IsolatedStorage 会摊开上万个文件，
  // 同步全树 readdir 实测卡住宿主 167ms（异步版期间定时器照常触发）。判据量的是
  // 「扫描期间事件循环还能不能转」这个外部事实，不是源码里用了 readdir 还是 readdirSync。
  step('test/verify-token-walk-async.mjs'),
  step('test/verify-picker-props.mjs'),
  step('test/verify-about.mjs'),
  step('test/verify-token-contract.mjs'),
  step('test/verify-route-ownership.mjs'),    // ← 还原（旧链位：token-contract 之后、链尾附近）
  step('test/verify-config-store.mjs'),
  step('test/verify-steam-discovery.mjs'),
  step('test/verify-child-kill.mjs'),
  step('test/verify-host-diag.mjs'),
  step('test/verify-upload-store.mjs'),
  // 删除面（真删，但只删插件自己的）：目录形态递归删 + 越界/无主/缺 project.json 的拒绝面，
  // 以及单文件形态不回归。WE 库的条目根本不进这条路由（客户端按 own 分流）。
  step('test/verify-upload-remove.mjs'),
  // 图片 URL / Bing 每日一图源（#320）：SSRF 拒绝面、图片嗅探、每日到期、meta source 往返、WebP 枚举。
  step('test/verify-url-source.mjs'),
  // 同上的路由级守卫：add / 去重 / 重定向 / 失败保留旧图 / 并发 409 / 拒绝非图片（真路由 + 本地 mock）。
  step('test/verify-url-import-route.mjs'),
  // 方向筛选（#304）：图片文件头 / MP4 tkhd 的宽高解析（合成夹具，不读真实媒体）。
  step('test/verify-media-size.mjs'),  step('test/verify-video-preview.mjs'),
  // #469 图片缩略图闲时预热：双队列让路 / 串行呼吸 / 冷却 / env 逃生口 / 接线（同 image-preview 语义相邻）。
  step('test/verify-image-preview-warm.mjs'),
  // 帧缓存 `frames/` 的孤儿回收：键不可逆 ⇒ 只能枚举全部 scene 源现算键。
  // 硬档依据：误删在用产物 = `/scene-frame` 404，只有实时渲染重新抓帧才自愈
  // （关掉实时渲染的用户就是可见降级）—— 所以「枚举/stat 失败 ⇒ 整轮不清」这条底线必须钉死。
  step('test/verify-frames-orphan-sweep.mjs'),
  step('test/verify-asset-paths.mjs'),
  step('test/verify-settings-schema-exports.mjs'),
  // ADR-0014 S3/S5 的四条新判据（P2-5b）。全部 hard：
  //   ① 启动自检：主包 apply 必须先 resolve 每个子包与其行，失败大声报错（I5 是行级静默失败）；
  //   ② 浏览器半边在场：声明 dsh.client 的子包，其行必须被主 patch 插入、产物按 id 注册且只注册一份；
  //   ③ 跨包纯度：子包只许 import 主包叶子 subpackage-boot.js + node: 内置，子包之间零 import；
  //   ④ 开关往返：对 patch 里的每一行做 关 -> 开 -> 再关（整族在场/缺席、互不相交、只动自己那一行、零残留），
  //      附真源码变异负对照（handOffTeardown -> 恒等 = 只 return dispose 必须变红）。
  // ②③④ 目前对 P-A 范围数据驱动；缺构建产物时的报错文案会提示"先跑 npm run build"。
  step('test/verify-subpackage-boot.mjs'),
  step('test/verify-subpackage-client-half.mjs'),
  step('test/verify-subpackage-purity.mjs'),
  step('test/verify-subpackage-toggle-roundtrip.mjs'),
  // ⑤ 子包包面（P2-5；收口时**由软档升 hard**）：`packages/*/package.json` 的
  //    name/version/main/exports/peer 与自带 patch 行、根 `exports` 三连对账（组件行 + 独立子包行两段）。
  //    按 ADR-0004 的分档判据，它守的是**发布面 / 打包面**：版本漂离主包、peer 范围与主包不逐字相等
  //    （I6：宿主整次安装被拒 + 回滚）、`dsh.client` ⟺ `exports['./client']` 失配（C2：浏览器半边静默不加载）
  //    —— 每一条都是"用户会撞上"的后果，不是仓库内务 ⇒ 硬档。判据面与档位依据见 adr/0014 S3。
  step('test/verify-subpackage-manifests.mjs'),
  // ⑦ 主包 apply() 的**交接位置**（R-1 的真实形态；P2-6 gate-r1）：出货宿主的 `register` 判重在
  //    插入**之前** ⇒ 文档点名的"40 处单表达式兜底"没有可失败的中间态（那 20 个文件安全、零改动）；
  //    真缺陷是 `handOffTeardown(ctx, dispose)` 原本排在 `apply()` 最后一行 —— 中途抛错（最现实：
  //    上次装载残留撞 `duplicate … route`）那一行永不执行 ⇒ `ctx.effect` 从未登记 ⇒ fiber 不回滚、
  //    前序各族已注册路由全部残留。判据 = 源码序 + 行为（真 lib/index.js × 正序 mock 宿主，
  //    残留 31 → 0、注册面 32 条两臂同序逐字节相等），另有 6 条负对照（NC1–NC5 带牙 + 1 条前提②负对照）
  //    与 4 条覆盖面地板。
  //    真 cordis 往返仍未跑（`@deepseek-ai/cordis` 是 peer，本轮口径 `npm ci --omit=peer`）⇒
  //    fiber 回滚语义是**源码推读**，守卫只在文件头如实标注，不升级为"已验证"。
  step('test/verify-host-teardown.mjs'),
  // 壁纸层所有权（P-D S4；ADR-0013 D12 / §13 风险 9）：层是**单例 DOM 节点**
  //    （`#dsh-wallpaper-engine-layer` / `#dsh-wallpaper-engine-scrim`），P-D 把渲染半边搬进
  //    `packages/media-bridge` 时，最坏的结构性失效是两半边各建一层、各拆各的 —— 用户看到的是
  //    "壁纸永远停在上一张 / 关掉插件层不撤 / 两个 scrim 叠出双倍暗化"。判据四条：层单例声明
  //    与 id 赋值点冻结（声明只许 src/client.js，id 赋值只许 src/live-layer.js）、body
  //    挂载白名单逐点归属、fiber cleanup 拆卸零残留（真源码跑在 mini mock DOM 上）、iframe
  //    父链不得直接含 body。硬档依据：每一条的后果都是**用户在屏上能看见的残留/错层**，不是
  //    仓库内务（同上方包面判据的发布面口径）。
  step('test/verify-layer-ownership.mjs'),
  // pauseOnHidden 的持续期防抖契约（#288：宿主可见性误判会让 6.4MB scene 包每次抖动全量冷重载）。
  step('test/verify-occlusion-debounce.mjs'),
  // 自动暂停显式性能开关：总开关 / 各触发源子开关 / 状态原因 / 音频与看护统一口径的行为与接线。
  step('test/verify-auto-pause-policy.mjs'),
  // 电池供电策略三态（#517）：saver 热限帧不暂停、双路限帧取 min 不互顶、单点 setSceneFps 热下发不重建层。
  step('test/verify-battery-policy.mjs'),
  // 注册面容错（#267：原地升级撞 1.3.3 残留的 duplicate route，不能让整条 apply 抛错回滚）。
  step('test/verify-tolerant-register.mjs'),
  // 遮挡恢复后的重绘契约（#274：stale transform 残留在层上 / 媒体叶子没有重新布局 / onscreen 缺实际盒）。
  step('test/verify-resume-repaint.mjs'),
  // 运行期依赖目录按请求惰性解析（#218：装上 webwallgl 不重启宿主也能出引擎文件）。
  step('test/verify-lazy-engine-dir.mjs'),
  // 缓存产物文件名与 checkout 深度解耦（#208：键里不放 base64url(abs)，统一短哈希）。
  step('test/verify-cache-keys.mjs'),
  // 标题栏玻璃的容器锚点必须是运行时探针（#235：不写死宿主 CSS-module 构建哈希）。
  step('test/verify-titlebar-anchor.mjs'),
  // 屋檐伴宠（RopeDock 点击/隐藏保底 + 侧栏玻璃）：
  step('test/verify-pet-rope-entry.mjs'),
  step('test/verify-pet-sidebar-glass.mjs'),
  // 季节节气与节日系统 + 屋檐像素灵宠（方案 B 双独立子包 + 零 import 运行时交换闭环）：
  step('test/verify-seasonal-calendar.mjs'),
  step('test/verify-seasonal-physics.mjs'),
  step('test/verify-seasonal-package.mjs'),
  step('test/verify-mascots-fsm.mjs'),
  step('test/verify-mascots-package.mjs'),
  step('test/verify-seasonal-mascot-exchange.mjs'),
  // 大肥鱼思考态新年限定词库：经 window.__prismuxSeasonalSceneBridge 零耦合切入元旦/春节贺岁语录，跨词库热替换与停用还原。
  step('test/verify-thinking-indicator.mjs'),
  // ⑥ 包发现层 `test/tools/packages.mjs` 的**自检**（P-B 基石）：上面这一批"包面"判据
  //    （client-sync 的产物集合 / bundle-rows 的行⇄包对账 / subpackage-manifests 的清单面 /
  //    host-route-index 一族的行·包解析）与 `scripts/build-client.mjs` 都读它 ⇒ 它自己坏了会
  //    连带整批判据失真（与下面 js-text 同理，属"判据底座的底座"）。11 条负对照全部经同一个
  //    `enumerateViolations`，另有 `FLOORS` 地板防"包 / 产物 / 行数静默缩水"。
  step('test/tools/packages.mjs', ['selftest']),
  // ← 还原（旧链最末一步）：`js-text` 的**自检**（字符串感知的剥注释/作用域/函数体提取，
  // 是上面一批"文本判据"的共同底座 ⇒ 它自己坏了会连带整批判据失真）。
  step('test/tools/js-text.mjs', ['selftest']),
  // #263「更小的第一步」：逐壁纸性能指标（FPS / 平均帧时间 / 本进程 CPU）。
  // 纯函数口径（lib/perf-metrics.js 的环形缓冲 / 掉帧判据 / process.cpuUsage 增量）
  // 与接线（探针采集 → /client-diag → 主机聚合 → /diag-log?perf= → 属性面板）一起钉。
  step('test/verify-perf-metrics.mjs'),
  // ⑧ 链的**形状自检**（R-4 收口：由 docs 软档升 hard）。它把 MANIFEST 与
  //    `test/fixtures/verify-chain.json` 逐条对账（顺序 / 档位 / 参数 / 文件名），另判每组硬档地板、
  //    每个 file 真实存在、`all` = build + 三组有序拼接，以及 ⑤「守卫面上脱链者必须有代码内理由」。
  //    原先它挂在 docs 组，而 CI 的 `verify:docs` 步曾是 `continue-on-error: true` ⇒ 把链上头两步
  //    交换一下，**硬档可以全绿**、只有软档出声（现内务已移到定时 housekeeping，full 链不再有软档）。"链的形状"是发布面（静默掉一条守卫 = 一条硬档
  //    判据无声脱离 PR 门禁）⇒ 按 ADR-0004 归硬档，放本组末尾（它是全组的自检，读的是 MANIFEST
  //    而非某一步的产物；`--list-json` 只打印不执行，不会递归）。
  step('test/verify-guard-chain.mjs'),
  // ⑨ CI 步骤表自检（R-7，task-11 交付）：`test/tools/ci-workflow.mjs` 的行扫描 + 判据（序列 / 脚本
  //    存在性 / full 链零 continue-on-error / 判定脚本信任边界 / 作业 timeout / 产物出库与无尾随空白两步真的在跑 / install 在
  //    第一条 npm run 之前），正判据与负对照共用一个纯函数（变异喂内存文本，不碰真 workflow）。
  //    与 ⑧ 同理归硬档：删掉 `verify:static` 或 `verify:bridge` 这类改动只有它能拦。
  step('test/verify-ci-steps.mjs'),
  // ⑩ CI 分流接线最小守卫（CI 阶段一）：verify.yml 必须带固定名 `ci/result` 汇总且真的在跑
  //    `scripts/ci-routing.mjs` —— 工作流被整体换回旧单 verify 矩阵时，只有它能当场红。
  //    归硬档：分支保护的勾被静默摘走 = 全部 CI 判据无声脱离 PR 门禁（发布面）。
  step('test/tools/ci-routing-red.mjs'),
  // ⑪ ci-routing CLI 的隔离 git 库端到端（CI 阶段一）：`os.tmpdir()` 现造一次性仓库驱动
  //    `scripts/ci-routing.mjs` 的真实管道（staged / unstaged / untracked 三通道、docs 于 full
  //    差异 exit 3 拒绝、git 取不到差异 exit 2 阻断、judgeResult 放行/拒绝、参数严格解析）。
  //    归硬档：分类器误判 docs / fail-closed 失效 = 代码改动走快通道绕过全量门禁（安全面）。
  step('test/verify-ci-routing.mjs'),
  // ⑫ 公告快通道（CI 的 `notice` 模式）：只改更新公告文案的提交绕过全量链 —— 这是**唯一**
  //    一条能放行 `src/client.js`（整份浏览器半边）改动的捷径，因此它的判据必须是**内容级**
  //    而不是按文件名：两个公告文件的 `UPDATE NOTICE COPY` 区块**外**逐字节一致、区块**内**
  //    代码骨架一致（只许改引号里的字）。本守卫 33 条，其中 20 条是负对照（区块外加代码 /
  //    区块内增删条目 / 改 props / 少改一个文件 / 标记被删 …），另有一条拿**真 src/client.js**
  //    在区块外插一行代码断言判红 —— 判据恒真时这条会静默变绿，所以必须有真数据对照。
  //    归硬档：这条通道写宽 = 整份客户端免检（安全面，比 docs 通道更贵）。
  step('test/verify-notice-routing.mjs'),
  step('test/verify-issue-claim-policy.mjs'),
];

/** `npm run verify:docs` —— 软档（只出声）。全部经 warn-only 降级。 */
const DOCS_STEPS = [
  step('test/verify-module-layout.mjs', [], 'soft'),
  step('test/verify-reachability.mjs', [], 'soft'),
  step('test/verify-retired-lines.mjs', [], 'soft'),
  step('test/verify-dead-declarations.mjs', [], 'soft'),
  // 未定义引用普查（"用了但没 import/声明"）：先按软档出声若干轮，再有据可依地议升 hard
  // （这一类；`node --check` 与聚焦判据都照不到它）。
  step('test/verify-undefined-refs.mjs', [], 'soft'),
  step('test/verify-guard-map.mjs', [], 'soft'),
];

/** `npm run smoke` —— 节点级行为冒烟（硬档）。 */
const SMOKE_STEPS = [
  step('test/rotation-smoke.mjs'),
  step('test/rotation-live-smoke.mjs'),
  step('test/rotation-prepared-leak-smoke.mjs'),
  // 轮播组脏 id（#462）：进入草稿 / 落盘 / 删除三条路都要对账，负对照证明判据有牙。
  step('test/verify-rotation-group-ids.mjs'),
  step('test/live-frame-backfill-smoke.mjs'),
  step('test/live-frame-async-identity-smoke.mjs'),
  step('test/fontset-load-smoke.mjs'),
];

/**
 * 四组的清单（**唯一真源**）。
 *
 * `verify:all` 是纯组合（旧串 = `npm run build && npm run verify && npm run verify:docs && npm run smoke`）：
 * 直接**引用同一批步骤对象**（不复制 —— 复制会让"改一处、漏一处"重新变成可能）。
 * `build` 留在 npm 侧（`package.json` 的 `build` 键是本步的真源，P5 的 build 地板仍从那里取），
 * 且**必须不经过** `verify` 组，否则跑 `all` 之外的组时会被意外触发产物重写。
 */
const MANIFEST = {
  verify: { chainKey: 'verify', steps: VERIFY_STEPS },
  docs: { chainKey: 'verify:docs', steps: DOCS_STEPS },
  smoke: { chainKey: 'smoke', steps: SMOKE_STEPS },
  all: { chainKey: 'verify:all', steps: [npmStep('build'), ...VERIFY_STEPS, ...DOCS_STEPS, ...SMOKE_STEPS] },
};

/** 把一条步骤渲染成旧链里的等价命令串（`--list` 用）。 */
function commandOf(s) {
  if (s.npm) return 'npm run ' + s.npm;
  const guard = ['node', s.file, ...s.args].join(' ');
  if (s.tier !== 'soft') return guard;
  return ['node', 'test/warn-only.mjs', ...(s.probe ? ['--probe-spawn'] : []), s.file, ...s.args].join(' ');
}

/** 组名 → 步骤数组。未知组返回 null（调用方负责报错与退出码 2）。 */
function stepsOf(group) {
  const entry = MANIFEST[group];
  return entry ? entry.steps : null;
}

/** 组名 → `package.json` 的脚本键（`chainKey`）。 */
function chainKeyOf(group) {
  const entry = MANIFEST[group];
  return entry ? entry.chainKey : null;
}

/** `--list-json` 的载荷：有序步骤表，P5 与外部判据据此取"链上到底跑哪些文件"。 */
function listJson(group) {
  return {
    group,
    chainKey: chainKeyOf(group),
    steps: stepsOf(group).map((s, i) => ({
      index: i + 1,
      kind: s.npm ? 'npm' : 'guard',
      npm: s.npm || null,
      file: s.file,
      args: s.args,
      tier: s.tier,
      probe: s.probe,
      command: commandOf(s),
    })),
  };
}

/** 执行一步：硬档直接起守卫，软档经 `warn-only.mjs` 起守卫。返回子进程 status（null = 没起来）。 */
function runStep(s) {
  // ⚠️ 软档必须传**仓库根相对路径**，不能传绝对路径：`test/warn-only.mjs` 自己按
  // `join(ROOT, target)` 解析目标（它的契约就是"收相对路径"），给绝对路径会被它拼成
  // `<ROOT>/<绝对路径>` ⇒ 前置缺失，全组以合成码 2 退出（实测踩过）。硬档那侧直接执行，
  // 传绝对路径无所谓。
  if (s.npm) {
    // npm 步骤的姿势见 `npmLaunch()`：直接 spawn `'npm'` 在 Windows 上必然 ENOENT/EINVAL。
    const l = npmLaunch(['run', s.npm]);
    const r = spawnSync(l.exe, l.argv, { cwd: ROOT, stdio: 'inherit', shell: l.shell });
    return r.status;
  }
  const argv = s.tier === 'soft'
    ? [join(ROOT, 'test', 'warn-only.mjs'), ...(s.probe ? ['--probe-spawn'] : []), s.file, ...s.args]
    : [join(ROOT, s.file), ...s.args];
  const r = spawnSync(process.execPath, argv, { cwd: ROOT, stdio: 'inherit' });
  return r.status;
}

const USAGE = '用法：node ' + HERE + ' [verify|docs|smoke|all] [--list|--list-json|--serial]';
const GROUPS = Object.keys(MANIFEST);

const rawArgs = process.argv.slice(2);
const wantList = rawArgs.includes('--list');
const wantJson = rawArgs.includes('--list-json');
const wantSerial = rawArgs.includes('--serial');
const positional = rawArgs.filter((a) => !a.startsWith('--'));
const unknownFlags = rawArgs.filter((a) => a.startsWith('--') && a !== '--list' && a !== '--list-json' && a !== '--serial');

if (unknownFlags.length) {
  console.error('✗ 未知参数：' + unknownFlags.join(' ') + '\n' + USAGE);
  process.exit(2);
}
if (positional.length > 1) {
  console.error('✗ 只接受一个组名，收到：' + positional.join(' ') + '\n' + USAGE);
  process.exit(2);
}
const group = positional[0] || 'verify';
const steps = stepsOf(group);
if (!steps) {
  console.error('✗ 未知组：' + group + '（可选：' + GROUPS.join(' / ') + '）\n' + USAGE);
  process.exit(2);
}

// ── 只读模式：打印清单，不执行 ────────────────────────────────────────────────
if (wantJson) {
  console.log(JSON.stringify(listJson(group), null, 2));
  process.exit(0);
}
if (wantList) {
  for (const s of steps) console.log(commandOf(s));
  process.exit(0);
}

// ── 执行模式 ──────────────────────────────────────────────────────────────────
// 清单完整性先自检：清单漂成死路径时**当场**报出来，而不是等 npm 报一个难读的
// "Cannot find module"（这条与 P5 的"清单里每个 file 真实存在"同源，但本处是运行期兜底）。
const deadFiles = steps.filter((s) => s.file && !existsSync(join(ROOT, s.file)));
if (deadFiles.length) {
  console.error('✗ 清单里有 ' + deadFiles.length + ' 条指向不存在的文件（清单漂了）：');
  for (const s of deadFiles) console.error('    ' + s.file);
  process.exit(2);
}

// ── 并发调度（LPT 优先 + 依赖波次，严格保持契约与短路语义） ────────────────────
// Wave 1 (serial): npm run build
// Wave 2 (serial): test/verify-client-sync.mjs（原地重建并写回产物，须独占产物面）
// ── 静态资源锁自检（防止新增测试忘标 lock 引发并发竞态/双 Edge 管道冲突） ────
// 仅在执行模式运行，不影响 --list / --list-json 只读输出。
const ARTIFACT_WRITE_RE = /\bpackRelease\s*\(|(?:spawnSync|execFileSync|spawn|execFile)\s*\([^)]*(?:build-client|prepare)\.mjs/;
const BROWSER_PIPE_RE = /--remote-debugging-pipe/;
// verify-deployment.mjs 的 packRelease() 仅在显式 --pack 时触发，默认链不写产物面。
const ARTIFACT_LOCK_EXEMPT = new Set(['test/verify-deployment.mjs']);
{
  const missingLocks = [];
  for (const s of steps) {
    if (!s.file || s.lock === 'artifacts') continue;
    const text = readFileSync(join(ROOT, s.file), 'utf8');
    if (!ARTIFACT_LOCK_EXEMPT.has(s.file) && ARTIFACT_WRITE_RE.test(text)) {
      missingLocks.push(s.file + '（命中产物写入/打包调用，需标 lock: \'artifacts\'）');
    } else if (s.lock !== 'browser' && BROWSER_PIPE_RE.test(text)) {
      missingLocks.push(s.file + '（命中 --remote-debugging-pipe，需标 lock: \'browser\'）');
    }
  }
  if (missingLocks.length) {
    console.error('✗ 并发资源锁契约未通过（请给下列步骤补上 lock 声明）：');
    for (const msg of missingLocks) console.error('    ' + msg);
    process.exit(2);
  }
}

// ── 自动 LPT 计时表（只存耗时用于调度排序，不缓存测试结果、不影响红绿） ────────
const TIMINGS_FILE = join(ROOT, '.test-cache', 'guard-timings.json');
function loadTimings() {
  try {
    const raw = JSON.parse(readFileSync(TIMINGS_FILE, 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}
function saveTimings(prev, recorded) {
  try {
    mkdirSync(dirname(TIMINGS_FILE), { recursive: true });
    writeFileSync(TIMINGS_FILE, JSON.stringify({ ...prev, ...recorded }, null, 2) + '\n', 'utf8');
  } catch { /* 计时文件写入失败不影响门禁结论 */ }
}

// ── 并发调度（自动 LPT 优先 + 显式资源锁，严格保持契约与短路语义） ─────────────
// Wave 1 (serial): npm run build
// Wave 2 (serial): lock === 'artifacts' 的步骤（独占产物面）
// Wave 3 (parallel): 其余步骤；lock === 'browser' 的步骤互斥执行，仍与其余 Node 测试并发。
const prevTimings = loadTimings();
const runTimings = {};
const runStartedAt = performance.now();

function stepKey(s) {
  return s.npm ? 'npm:' + s.npm : s.file;
}

function runStepAsync(s) {
  return new Promise((resolve) => {
    const argv = s.tier === 'soft'
      ? [join(ROOT, 'test', 'warn-only.mjs'), ...(s.probe ? ['--probe-spawn'] : []), s.file, ...s.args]
      : [join(ROOT, s.file), ...s.args];
    const t0 = performance.now();
    const chunks = [];
    let child;
    try {
      child = spawn(process.execPath, argv, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      resolve({ status: null, output: String(err && err.message || err), ms: performance.now() - t0 });
      return;
    }
    child.stdout.on('data', (d) => chunks.push(d));
    child.stderr.on('data', (d) => chunks.push(d));
    child.on('error', (err) => {
      chunks.push(Buffer.from(String(err && err.message || err) + '\n'));
      resolve({ status: null, output: Buffer.concat(chunks).toString('utf8'), ms: performance.now() - t0 });
    });
    child.on('close', (code) => {
      resolve({ status: code, output: Buffer.concat(chunks).toString('utf8'), ms: performance.now() - t0 });
    });
    activeChildren.add(child);
    child.once('close', () => activeChildren.delete(child));
  });
}

const activeChildren = new Set();

function killActiveChildren() {
  for (const c of activeChildren) {
    try { c.stdout?.destroy(); c.stderr?.destroy(); } catch { /* ignore */ }
    try { c.kill(); } catch { /* ignore */ }
  }
}

function defaultConcurrency() {
  const envVal = Number(process.env.WE_GUARD_JOBS);
  if (Number.isInteger(envVal) && envVal >= 1) return envVal;
  const cpus = typeof availableParallelism === 'function' ? availableParallelism() : 4;
  return Math.max(1, Math.min(cpus, 12));
}

const total = steps.length;
const hardCount = steps.filter((s) => s.tier !== 'soft').length;
const softCount = steps.filter((s) => s.tier === 'soft').length;
const concurrency = wantSerial ? 1 : defaultConcurrency();

console.log('▶ ' + group + ' —— ' + total + ' 步（硬档 '
  + hardCount + ' / 软档 ' + softCount + (concurrency > 1 ? ' · 并发 ' + concurrency : ' · 串行') + '）');

function runSerialStep(s, idx) {
  console.log('\n── [' + (idx + 1) + '/' + total + '] ' + commandOf(s));
  const t0 = performance.now();
  const status = runStep(s);
  runTimings[stepKey(s)] = Math.round(performance.now() - t0);
  if (status === null) {
    console.error('✗ [' + (idx + 1) + '/' + total + '] 没能起来：' + commandOf(s));
    process.exit(1);
  }
  if (status !== 0 && s.tier !== 'soft') {
    console.error('✗ [' + (idx + 1) + '/' + total + '] 退出码 = ' + status + ' ⇒ 链在此短路');
    process.exit(status);
  }
  if (status !== 0) {
    console.log('⚠ [' + (idx + 1) + '/' + total + '] 软档守卫原退出码 = ' + status
      + '（已由 warn-only 降级，不决定本组红绿）');
  }
}

const indexed = steps.map((s, idx) => ({ s, idx }));

if (concurrency === 1) {
  for (const { s, idx } of indexed) runSerialStep(s, idx);
} else {
  const serialFirst = [];
  const serialSecond = [];
  const parallelWave = [];
  for (const item of indexed) {
    if (item.s.npm) serialFirst.push(item);
    else if (item.s.lock === 'artifacts') serialSecond.push(item);
    else parallelWave.push(item);
  }
  for (const { s, idx } of serialFirst) runSerialStep(s, idx);
  for (const { s, idx } of serialSecond) runSerialStep(s, idx);

  // 自动 LPT：按上次实测耗时降序派发，避免慢步骤落到队列尾部拖长墙钟。
  parallelWave.sort((a, b) => (prevTimings[stepKey(b.s)] ?? 0) - (prevTimings[stepKey(a.s)] ?? 0));

  let cursor = 0;
  let failedExit = null;
  let browserRunning = false;
  const deferredBrowser = [];
  const worker = async () => {
    while (failedExit === null) {
      let item;
      if (!browserRunning && deferredBrowser.length > 0) {
        item = deferredBrowser.shift();
        browserRunning = true;
      } else {
        const pos = cursor++;
        if (pos >= parallelWave.length) {
          if (deferredBrowser.length > 0 && !browserRunning) continue;
          return;
        }
        item = parallelWave[pos];
        if (item.s.lock === 'browser') {
          if (browserRunning) {
            deferredBrowser.push(item);
            continue;
          }
          browserRunning = true;
        }
      }
      const { s, idx } = item;
      const isBrowser = s.lock === 'browser';
      const { status, output, ms } = await runStepAsync(s);
      runTimings[stepKey(s)] = Math.round(ms);
      // eslint-disable-next-line require-atomic-updates -- 浏览器锁只在持有它的这个 worker 里于 await 后释放；其他 worker 在 lock 为真时只入队不消费。
      if (isBrowser) browserRunning = false;
      if (failedExit !== null) return;
      process.stdout.write('\n── [' + (idx + 1) + '/' + total + '] ' + commandOf(s) + '\n');
      if (output) process.stdout.write(output.endsWith('\n') ? output : output + '\n');
      if (status === null) {
        failedExit = 1;
        console.error('✗ [' + (idx + 1) + '/' + total + '] 没能起来：' + commandOf(s));
        killActiveChildren();
        return;
      }
      if (status !== 0 && s.tier !== 'soft') {
        failedExit = status;
        console.error('✗ [' + (idx + 1) + '/' + total + '] 退出码 = ' + status + ' ⇒ 链在此短路');
        killActiveChildren();
        return;
      }
      if (status !== 0) {
        console.log('⚠ [' + (idx + 1) + '/' + total + '] 软档守卫原退出码 = ' + status
          + '（已由 warn-only 降级，不决定本组红绿）');
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, parallelWave.length) }, () => worker()));
  if (failedExit !== null) process.exit(failedExit);
}

saveTimings(prevTimings, runTimings);
const totalElapsedSec = ((performance.now() - runStartedAt) / 1000).toFixed(2);
const topSlow = Object.entries(runTimings)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 5)
  .map(([k, ms]) => k + ' ' + (ms / 1000).toFixed(1) + 's')
  .join(' | ');
console.log('\n⏱ 总耗时 ' + totalElapsedSec + 's · Top 5: ' + topSlow);
console.log('✓ ' + group + ' 全部 ' + total + ' 步执行完毕');
process.exit(0);
