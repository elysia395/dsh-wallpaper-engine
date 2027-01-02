# 排障

> **English**: [`en/TROUBLESHOOTING.md`](./en/TROUBLESHOOTING.md)（与本文同源：改一处请同步另一处）


> 面向新手的常见问题见 [`../README.beginner.md`](../README.beginner.md) 的 FAQ；
> 功能边界见 `../README.md` 的「已知限制」；升级顺序问题见 [`UPGRADING.md`](./UPGRADING.md)。

## 改了插件却"完全没作用"：先分清**客户端半**与**宿主半**

这条专治"改了代码、刷新了页面、现象一字不变"（实测踩过：大场景壁纸的首帧超时修复像没生效，
实际上是**宿主半从未重载**）。两半的加载方式完全不同：

| 半 | 从哪来 | 什么时候生效 |
|---|---|---|
| 客户端半（`lib/client.js` / `src/**`） | 宿主把**产物文件**当静态资源发给页面 | **刷新页面**即生效（诊断里 `client-boot` 的 build 标记会变） |
| 宿主半（`lib/index.js` 门面 + 它拆出的 `lib/**` 宿主模块 / `lib/routes/**`） | DSH 进程启动时 `apply(ctx)` **加载一次**，常驻内存 | **必须重启那个宿主**（官方 `DeepSeek Harness` 与社区 `DSH Desktop` 是**两个独立进程**，各加载一份） |

四条现场判据（都在本机 127.0.0.1 上，任选其一即可分辨）：

```powershell
# ① 新宿主才有这条路由：200 = 新代码在跑，404 = 宿主是旧的
curl.exe -s -o NUL -w "%{http_code}`n" "http://127.0.0.1:<GUI端口>/wallpaper-engine/scene-payload-progress?token=x"
# ② 新宿主的 inventory 才有 scenePkgBytes（大包首帧预算按它放大）
(Invoke-WebRequest "http://127.0.0.1:<GUI端口>/wallpaper-engine/inventory").Content | Select-String scenePkgBytes
# ③ 落盘时间对照：build-stamp.at 是**当前宿主 apply 的时刻**，比源文件 mtime 早 ⇒ 宿主没重载
Get-Content "$env:USERPROFILE\.dsh-wallpaper-engine\build-stamp.json"
Get-Item  <仓库根>\lib\index.js | Select-Object LastWriteTime
# ④ 进程启动时间：宿主进程的 StartTime 早于你改文件的时间 ⇒ 它内存里是旧模块
Get-Process 'DeepSeek Harness','DSH Desktop' | Select-Object ProcessName,Id,StartTime
```

顺带两条容易误判的点：

- **插件目录通常是 junction**（`~/.dsh/profiles/<profile>/node_modules/dsh-plugin-wallpaper-engine → 工作区`），
  所以"文件已经是新的"不代表"内存里是新的" —— 值得核对的是**加载时刻**，不是文件内容。
- **面板那行「实时渲染失败（…）已自动回退」来自持久化的失败记忆**（`config.json` 的
  `settings.sceneLiveFailures`），与"这次到底有没有出帧"无关。换管线（新 bundle / 宿主开始给出
  场景媒体源）后客户端会**自动作废一次**（见 [`CHANGELOG.md`](./CHANGELOG.md)），旧版本的记忆则要
  重开一次「场景实时渲染」开关才清。

### 安装失败：`ERR_PNPM_UNEXPECTED_VIRTUAL_STORE`

`dsh plugin --profile web add ...` 会把命令转发给 **pnpm**。如果你遇到下面的错误：

```text
[ERR_PNPM_UNEXPECTED_VIRTUAL_STORE] Unexpected virtual store location
dsh: pnpm failed in profile directory C:\Users\xxx\.dsh-desktop\profiles\web
```

**这不是插件本身的问题**（换任何一个插件安装都会失败），而是该 profile 目录的 pnpm 依赖状态失效了：
pnpm 在 `node_modules\.modules.yaml` 里记录了安装时的虚拟存储位置（绝对路径），一旦 profile 目录被
**移动 / 复制 / 备份恢复**过，或 pnpm 版本 / `virtual-store-dir` 配置发生变化，记录值与当前路径不一致，
pnpm 就会拒绝继续安装任何插件。

**修复（Windows PowerShell）：**

```powershell
# 1) 先退出 DSH 桌面端
# 2) 删除该 profile 的依赖目录（只删 node_modules 即可，配置/已装插件名不会丢）
Remove-Item "$env:USERPROFILE\.dsh-desktop\profiles\web\node_modules" -Recurse -Force
# 3) 重新安装本插件
dsh plugin --profile web add dsh-plugin-wallpaper-engine
```

> 只删除 `node_modules\.modules.yaml` 一个文件也能修复（pnpm 会自动重建并继续），删除整个
> `node_modules` 更彻底。如果 `.dsh-desktop` 被 OneDrive / 云同步 / 迁移工具动过，建议把它加入同步排除，避免复发。

### 安装失败：`ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED`

```text
[ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED] ... The git-hosted package "dsh-plugin-wallpaper-engine@0.6.8"
needs to execute build scripts but is not in the "allowBuilds" allowlist.
```

**说明你用了 `github:` 形式的安装命令**（例如 `dsh plugin --profile web add github:elysia395/dsh-wallpaper-engine`）。
客户端产物 `lib/client.js` **不入库**、安装期也**不跑任何构建脚本**（pnpm 11 出于供应链
安全默认拒绝 git 依赖的构建脚本）——因此 `github:` 直装拿不到客户端半边，不受支持。请改用
**npm 包名**安装（发布包在打包时已构建好产物，无需安装时编译）：

```sh
dsh plugin --profile web add dsh-plugin-wallpaper-engine
```

> 如果你的插件中心（dsh-plugin-hub）生成的是 `github:` 命令，请把它升级到**最新版本**——新版会自动反查
> npm 包名并切到 npm 通道。

### 安装失败：`generation peer validation failed: @deepseek-ai/dsh-client-runtime does not resolve`

> 只影响 **1.5.5 及更早**的插件版本。旧版曾把 `@deepseek-ai/dsh-client-runtime` 声明进
> `peerDependencies`（即使标了 `optional`）；DSH 0.3 起宿主已不再提供这个包，桌面端安装前的
> peer 检查是包级的、不读 optional，因而会拒绝更新。新版已从 `peerDependencies` /
> `peerDependenciesMeta` 移除它；先升级插件，不需要为这条报错升级或降级 DSH。

```text
generation-install: installed in 436ms
generation-install: generation peer validation failed: @deepseek-ai/dsh-client-runtime does not resolve from the installation closure
```

**新版的安装版本门槛只有 `engines.dsh`**（运行期不使用上述包）。当前值以清单为准（核对：
`node -e "console.log(require('./package.json').engines)"`），把 `dsh --version` 与它比对即可。
常见的不兼容是内核版本低于 `engines.dsh` 的下限（例如旧 DSH Desktop / `0.1.x` 线）。
这不是网络 / 镜像 / pnpm 状态问题。

**若 `engines.dsh` 不满足：先升级宿主，再装插件**（两步都要做）：

```sh
# 1) 把 DSH 内核升到 engines.dsh 声明的下限（官方桌面端更到最新即可）
#    自查：dsh --version 落在 engines.dsh 范围内
dsh --version
# 2) 重新安装
dsh plugin --profile web add dsh-plugin-wallpaper-engine
```

> 「桌面端显示 v0.10.0」是**应用**自己的版本号，与它打包的 **DSH 核心**版本不是一回事 ——
> 判据以 `dsh --version` 为准，并把它与 `package.json` 的 `engines.dsh` 比对；不满足就先升内核。

### 症状 → 先看哪里

| 症状 | 先检查 |
|---|---|
| 整页冻结（主窗口无响应，刷新或杀进程才恢复） | 这类现场在日志里的形状是**沉默**。先查 `~/.dsh-wallpaper-engine/diag/http.jsonl`：`client-silent`（`gap=` + `via=beat\|live-fps`，恢复后补记的沉默窗口；视频 / 静态壁纸只有 60s 的 `beat` 通道）与 `live-guard`（`via=` / `attr=iframe\|window` / `lt=`）。要归因到具体一侧就录 trace：以 `--remote-debugging-port=9222` 启动 DSH，另开终端跑包内脚本 `node <插件安装目录>/tools/trace-freeze.mjs --port 9222 --seconds 90`（零依赖，Node ≥ 22），把生成的 `trace-*.json` 拖进 <https://ui.perfetto.dev> 看 MainThread 长任务 —— 落在 iframe 的渲染 / WebGL 提交是帧循环，落在宿主 DOM / 玻璃 / React 提交是 UI 侧。没有本地包时也可从 GitHub raw 取同名脚本 |
| 面板上出现「宿主里没有字体集路由…」「宿主里没有本机字体路由…」或「宿主返回 404 / 405」 | 宿主是旧的：**宿主端代码只在启动时加载**，刷新页面只换前端 bundle。**重启 DSH**（`dsh web` 重开 / 桌面端退出再进）即可。自查两步：① `~/.dsh-wallpaper-engine/build-stamp.json` 的 `at` 必须晚于 `lib/index.js` 的 mtime；② `diag/http.jsonl` 里搜 `fontsets` / `system-fonts` —— **0 命中**说明请求根本没到插件（那种"裸状态码"只可能来自别的层） |
| 选了「默认字体 / 终端字体」里的某个本机字体，**一点变化都没有**（特殊文字照旧是口） | 先看那一行的状态说明：写着「已略过 N 个本浏览器取不到的字体名」说明有名字被筛掉了 —— **系统列出的族名不等于浏览器能匹配的族名**（`Apple Color Emoji` / `Symbol` / `Zapf Dingbats` / `Apple Braille` 这类系统保留字体，以及 `苹方-繁` / `黑体-繁` 这种「同一字体的另一种写法」）。TC/HK 那些变体请用**规范名**选（`PingFang TC` / `Heiti TC` 都在）。若换成能匹配的名字后**个别字符**仍是口：那是**没有任何已装字体覆盖那个码位**（换字体解决不了），把具体字符贴出来即可定位（Nerd Font 图标另有一类成因：字体是 v3 码位、内容写的是 v2 码位） |
| 侧栏那个"控制台 / 终端面板"的字体改不动（图标还是口） | 那个面板是 `dsh-ssh` 的 **xterm**，字体**只从选项来**，普通 CSS 规则改不动它 —— 我们通过它给皮肤留的 `--dsh-ssh-terminal-font` 钩子投递（「终端字体」那一行一处管两个终端：对话里的终端块 + 这个面板）。自查：① 刷新页面后**重开一次终端面板**（它在构造 / 重挂时才重新解析字体）；② 若在 `dsh-ssh` 自己的设置里填过 `terminalFontFamily`，**那个值优先级更高**，清掉它我们的钩子才生效；③ 打开 DevTools 看 `body` 上有没有 `--dsh-ssh-terminal-font`（没有说明字体自定义总开关关着，或那一行选的是「跟随」） |
| 下拉里找不到自己认识的字体（如 `PingFang SC` / `Heiti SC` / `Songti SC`），只看到「苹方-简」这类中文名 | macOS 上**同一个字体有两个名字**：`system_profiler` 给的是本地化名，插件的第二条腿（CoreText）会给规范英文名，两者都进清单 —— 先在列表里搜英文名（原生下拉支持首字母跳转：打 `Pin` 跳到 `PingFang SC`）。若英文名确实没有，多半是 CoreText 那条腿（`osascript`）被挡或缺失，点一次「重新扫描」并把 `~/.dsh-wallpaper-engine/system-fonts.json` 里的 `source` 一起反馈（正常是 `system_profiler+coretext`，只有 `system_profiler` 说明第二条腿没通） |
| 「默认字体 / 终端字体」的下拉里没有本机字体（只有内置那几个） | 三种成因，面板上都有话说：① 写着「正在读取本机字体…」= 第一次扫描还在跑（macOS 要遍历全部字体，**秒级到十秒级**，之后走缓存）；② 写着「本机字体读不到：…」= 按那句话查（多半是上一条"宿主没重挂"）；③ 只显示内置族键且**没有任何提示** = 系统里确实一个都没读到。成因 ① 还有第二段：清单到了之后那一行会短暂写着「正在校验本机字体…」—— 那是浏览器在查"哪些族名它真的能匹配"，这项检查是**分小片**跑的（#496：以前它在渲染期同步跑完，会把整窗冻住），所以先摆出全部名字，测完再收窄。装了新字体时点那一行的「重新扫描」（**跳过缓存**重扫，不必等缓存自然过期） |
| 本机字体清单写着「是按文件名推测的」 | 三条权威来源（macOS `system_profiler` / Windows PowerShell / Linux `fc-list`）都没拿到，退回**按字体文件名推**。清单能用，但名字可能带字重后缀（如「STHeiti Light」）——修好上一条那个工具的可用性后再点「重新扫描」即可拿到权威族名 |
| 设置面板突然空白 / 整块界面白掉 | 先搜客户端异常留痕：`client-error`（消息 + 栈前三行都在同一行诊断里）。已知一类是 **React #31**（对象数组被当成子节点渲染）；拿到 `client-error` 原文就能定位到具体行 |
| 确认一次（删除/隐藏之类）之后壁纸停住、输入框也没反应 | 原生 `confirm` 把焦点交给它自己的窗口 ⇒ 开着「窗口失焦时暂停」时壁纸会停；模态期间渲染线程被同步阻塞，而回来时的 `focus` 事件不保证送达（旧版本上只能重载）。遮挡判定按 `OCCLUSION_RECHECK_MS` 低频复核并留 `occlusion-recheck` 行（`lib/client.js`；丢事件也能自愈），字体集的删除也改成了面板内确认。旧版本上先点一下窗口或切走再切回 |
| 选择壁纸后的库视图是空的 | WE 是否装好并下载过壁纸；重启一次 `dsh web`（详见 [`../README.beginner.md`](../README.beginner.md) FAQ 1）。重启后仍为空就查**安装目录有没有被认出来**：`GET /wallpaper-engine/inventory` 的 `installDir` 为 `null` = 没认到安装 —— 现行版本同时认**经典布局**（顶层 `wallpaper32.exe`）与**当前版本的布局**（exe 在 `distribution\` 子目录里）。确认装好却仍是 `null` 时，用环境变量 `DSH_WE_STEAM_ROOT` 指到**含 `steamapps\` 的那一层**（Steam 根，不是 WE 安装夹）强制指定，再重启宿主 |
| 最小化 / 还原窗口时闪一整块白（默认暗化下偏浅灰），任务栏缩略图也是白的 | 露出来的是**窗口底板**。**现行行为**：壁纸激活期间根元素带一层不透明的壁纸代表色（画面主色 → 作者配色，`--we-wallpaper-underlay`），掉层从「白闪」降级成「同色底」；恢复可见时另做一次两帧的复合成微推。若**仍是纯白**（连底色都没有），说明窗口那一刻**一帧都没提交** —— 那是壳侧底板（win32 的 `BrowserWindow` 未设透明 `backgroundColor`），插件侧改不动，请附诊断里的 `onscreen` 行反馈 |
| 视频壁纸黑屏 / 冻在首帧 | 卡片上的播放按钮与提示文案：显示「播放」即未真正播放，点它重试；提示无法解码则换 **H.264** 编码的 MP4 |
| 壁纸自带的鼠标跟随、透视、特效或点击没有反应 | 在「壁纸引擎 → 播放 → 实时渲染」检查「播放模式」。默认的「背景模式」会关闭鼠标输入。选择「交互模式」，确认场景或网页正在实时播放，关闭设置后在 DSH 窗口内移动、单击鼠标左键。若显示自动暂停，先查看暂停原因。场景退回视频或静态帧后，原场景的交互脚本无法运行。网页壁纸请确认已开启「网页实时渲染」。 |
| 想关闭视差，保留点击和其他鼠标效果 | 在实时场景的「交互模式」下，关闭「播放 → 实时渲染 → 场景鼠标视差」。它只停内置相机跟随，重新开启时仍遵从作者的开关和强度。若整个背景随鼠标移动，可在「扩展 → 3D 效果」关闭「启用 3D 效果」。若视差由网页或自定义脚本实现，去「壁纸库 → 壁纸属性」查找作者提供的独立选项。切回背景模式会一并停掉点击与其他鼠标输入。 |
| 网页（Web）壁纸一片空白 / 只剩底色 | 网页壁纸默认走**实时渲染**（渲染页加载 `/scene-live/`，子资源经 `/scene-files/<token>/…` 取回）。**先刷新页面**；仍是空白就重启一次 `dsh web`（宿主端路由在插件加载时注册）。若怀疑是实时渲染路径的问题，可在「效果」页签关掉「**网页实时渲染**」验证**兼容路径**（`/wallpaper-engine/media/<token>` —— 退回普通 iframe 加载同一份入口 HTML）。两种路径下都用 DevTools 看 Network：子资源应当 200，出现 404/403 请附上该请求路径反馈 |
| 手选「适配目标」之后网页壁纸变黑 / 403（旧版插件） | 旧版把「原生浏览器」等同于网页壁纸走应用源；DSH 0.3/0.4 的 Web 宿主会用 `Sec-Fetch-Site: cross-site` 拒绝沙箱 iframe 对插件路由的请求。升级到修复后的插件（网页壁纸始终走独立媒体源）后，适配目标不再影响载荷源；仍在旧版时，改回「自动检测」或任一桌面目标可临时绕过 |
| 自己上传的壁纸看不到 | 库视图上方的**内容分级**筛选里把这张壁纸所在的分级勾上（未标注分级的自上传内容按 Everyone 处理） |
| 场景壁纸是静止画面 | **默认不该如此** —— 场景壁纸默认由 WebWallGL **实时渲染**（粒子 / 脚本 / 视差都会动）。先看「播放」→「效果」的「**场景实时渲染**」是否被关掉、以及开关下方是否显示失败原因（首帧超时 / 运行中断）：重开该开关会清空失败记忆并重试。只有实时渲染不可用时才会走「作者内嵌 MP4 → 实时抓帧 → 自定义画面 → 空态」这条链（首帧前先垫**作者的预览图**，不会黑屏）；不支持 WebGL2 的浏览器**必然**走那条链（**松散 `scene.json` 目录不在此列** —— 它同样实时渲染）—— 那种情况可用「出图来源」换一种出图方式，或导入「自定义画面」（见 [`HOW-IT-WORKS.md`](./HOW-IT-WORKS.md)） |
| 场景 / 网页壁纸黑屏，看护预算用尽后跳成静态帧（或只剩垫底画面） | 这是实时渲染的**看护降级**：首帧超时 ⇒ 降级（并按原因决定要不要记入失败记忆，见下）。先确认能访问外网/磁盘读取正常、显卡驱动可用（需要 WebGL2）；重开「场景实时渲染」/「网页实时渲染」开关可清空记忆重试。**首帧预算是按包大小现算的**（`liveFirstFrameBudget()`：基准 + `scenePkgBytes` ÷ 吞吐下限，封顶硬上限；常量与算法见 `lib/client.js` 的 `LIVE_FIRST_FRAME_*` / `LIVE_PAYLOAD_FLOOR_BPS`），而**传输还在进字节时一律不计超时**（宿主载荷账本 `GET /wallpaper-engine/scene-payload-progress?token=…`，客户端按心跳轮询）—— 所以"大包在慢慢下"不会再被误判成"渲染不出来"。**首帧确实没出来时分三种**：① 账本说"传过但没传完"（下载停滞 / 被别的实例饿死）⇒ 只记**会话内**软失败，不写所有窗口共用的失败记忆，冷却后自动重试（冷却时长与次数上限见 `LIVE_TRANSFER_RETRY_*`）；② 渲染页显式报加载失败（诊断 `liveFail · reason=load … error=…`，例如重启后旧媒体源端口失效导致的 `Failed to fetch`）⇒ 同样只记会话内软失败，自动重试前先刷新库存里的 `sceneMediaBase`，不会跨重启拉黑；③ 渲染页确实一直不出帧、且本窗口有整包完成证据 ⇒ 才按壁纸落盘首帧超时记忆；**运行期连续无帧（stall）同样只记会话内软失败**，冷却后重试。**现行行为**：提取 / 合成链不在本仓 —— 宿主**只在已有帧时才发图**（没有就 404 空态，**不生成、也不预热任何图**）；客户端首帧前垫的是**实时抓帧 → 作者的预览图 → 主题色**，所以**即使这张壁纸从来抓不到帧，首帧前也不是黑屏**。若仍长时间只有一块纯色，说明**连作者的预览图都没取到**（工程里没有 preview，或读取失败），请附上诊断行反馈 |
| 大场景壁纸（`scene.pkg` 上百 MB）反复「首帧超时」，但同一张图在别的窗口里很快出画面 | 典型的**载荷被饿死**。三条自查：① 是否同时开着**多个 DSH 窗口/标签页** —— 每个都是独立的客户端实例，各自会建自己的渲染页（现在**隐藏/未播放的实例不再拉载荷**，可见那个才拉）；② 「高级 → 适配」里 `GET /wallpaper-engine/media-origin` 是否**给得出地址** —— 场景载荷走独立媒体源是必须的（媒体源明显快于应用源；应用源可能迟迟不返回）；③ 诊断文件里 `liveFail` 那一行的 `载荷=` 字段：`"served":0,"completed":0` = 一个字节都没进来（传输根本没开始），`served>0 且 completed=0` = 传了但没传完（被饿死）。带上这两行反馈即可定位 |
| 帧率上限没效果 | 需要 ffmpeg（编码器优先 NVENC，无 N 卡时回落 libx264 软件编码）；拿不到 ffmpeg 时该功能自动关闭（见 `../README.md` 的「已知限制」）。ffmpeg 下载源与转码超时可用环境变量调（见下「帧率上限与媒体桥」） |
| 右栏关闭后，对话区右侧出现一块中灰 / 浅色板 | 右栏容器是「保留宽度、只隐藏子元素」，插件给该容器刷的玻璃底在关闭态也生效（`verify-host-paint-scope` 钉住）；临时办法：关掉「侧栏液态玻璃」总开关，或把该会话的右栏宽度拖到 0 |
| 设置改完重启又变回去 | 设置存宿主端文件（见下「设置存在哪」）—— 先确认 `~/.dsh-wallpaper-engine/config.json` 可写、且没有回退到旧版本。若宿主日志里出现「settings PUT 丢弃了白名单外的键」，说明客户端与宿主的字段清单不一致，附上该行反馈即可定位 |
| 桌面端更新点「安装并重启」失败，报「未能安全停止任务」 | 插件常驻句柄拖住宿主退出：更新前先禁用本插件（见下「桌面端自动更新失败」） |

### 终端输出：默认只报问题

宿主输出分三档，档位名就是日志方法名：

| 档 | 判据 | 终端默认 |
|---|---|---|
| `error` | 会导致**插件 / DSH / 系统**出问题（核心能力起不来、数据或进程被破坏、需要用户处理） | ✅ |
| `warn` | **影响显示效果**的非正常表现（降级、回退、围栏拒绝、首帧超时、重试、被拒的请求） | ✅ |
| `info` | 其余全部（诊断细节、逐帧统计、运行信息、成功事实的日志侧留痕） | ❌ |

**终端默认只有前两档** —— 所以「壁纸黑屏」这类问题在终端上是安静的，档案照常记录。要看细节
（逐张贴图、心跳、autosize gate、准备期探测…）：

```powershell
# Windows PowerShell（只影响本次启动）
$env:DSH_WE_LOG_LEVEL = "info"; dsh web
```

```sh
# macOS / Linux
DSH_WE_LOG_LEVEL=info dsh web
```

取值 `error` / `warn` / `info`（默认 `warn`，非法值按默认走）。

排障仍首选**档案**通道（不受终端闸门影响、也不随终端关闭而消失）：

- `~/.dsh-wallpaper-engine/diag/http.jsonl` —— 请求记录、路径围栏、渲染页与客户端上报；到上限即轮转为
  `http.jsonl.1` → `.2`（**保留 3 代**，目录占用有硬上界 24 MB；阈值与行形状见 `lib/diag-trace.js` 的文件头）；
- `~/.dsh-wallpaper-engine/diag/stall-<ts>.jsonl` —— 进入一次主线程停顿时的**现场切片**（最近 400 行 + 一行
  `slice` 头，10 s 节流、最多 10 份）。整页冻结的那一刻主线程什么都写不出来，要看的是**它倒下之前**那段上下文；
- `live-guard` 的 stall 行带归因尾巴：`via=heartbeat|longtask|loaf` + `attr=iframe|window`。
  `attr=iframe` ⇒ 长任务落在渲染页（帧循环被饿死），`attr=window` ⇒ 落在宿主窗口（DOM / 玻璃 / React 提交），
  `via=heartbeat` ⇒ 只有心跳迟到、没有 longtask 记录；`last=` 是停顿前最后一段够得上成本的相位；
- 心跳**沉默**：`client-silent gap=<ms>` 表示上一条 `playing=1` 的心跳之后断流 ≥15 s（≤5 min）——
  这是整页冻结在档案里唯一的形状（客户端与渲染页同线程，卡住时谁也写不出东西）；
- `GET http://127.0.0.1:<端口>/wallpaper-engine/diag-log` —— 最近一批渲染页 / 客户端上报（环形上限与返回窗口见 `lib/routes/diag.js`）。

成功提示（「壁纸媒体源已监听」「场景壁纸已就绪」）走**另一条通道**：终端上的一行
`[wallpaper-engine] … ✔`（**与日志行同前缀**，`✔` 只标记"这是成功提示、不是问题"），不经日志、
不带级别、不落档。它只在 **stdout 是终端**时出现 —— DSH 桌面端的宿主由 Electron 以管道启动，
`isTTY` 为假 ⇒ 桌面端默认安静。桌面端要看提示就显式开：

```powershell
$env:DSH_WE_NOTICE = "1"   # 启动 DSH 前设置；设成 0 则永久静默（连提示投递失败的 warn 也不报）
```

---

## 桌面端自动更新失败：「未能安全停止任务，更新尚未安装」

点「安装并重启」后更新失败，技术细节是：

```text
desktop update: Host did not complete graceful task teardown
(exit null, signal SIGTERM, shutdown acknowledged true, graceful deadline exceeded true)
```

**为什么**：桌面端更新要先让宿主进程干净退出。插件在宿主进程里起了几样常驻资源（媒体源 HTTP 服务及其 keep-alive 连接、转码用的子进程），只要还有一样没放掉，宿主就等不满那 10 秒优雅退出窗口，安装器判「没能安全停止任务」并放弃本次更新。

**插件侧可归因的部分已处理**：媒体源 HTTP 服务与连接都 `unref()`，不再阻止进程退出；剩下的在宿主 `DesktopHost.stop()` 的退出流程里，本仓改不了。

**绕过（实测有效）**：更新前先禁用插件，更新完再启用。

1. 设置 → 插件管理 → 壁纸引擎 → **禁用**
2. 重新执行桌面端更新
3. 更新完成后把插件启用回来

**判据**：报错里同时出现 `graceful deadline exceeded true`，且禁用插件后同一个更新一次成功 —— 两条都中就是这条，不是网络或签名问题。

**相关**：插件侧残留已处理，剩余在宿主退出流程。

---

## 创意工坊下载：加速器、证书与供应链

用 Watt Toolkit 之类的「Steam 加速」时，流量会被本地 MITM 代理接管：它的根证书只装在 Windows 证书库，而 Node 默认只信内置 CA，于是出网报 `fetch failed`（真实原因藏在外层 error 的 `cause.code` 里）。插件在真正出网前会**主动加载系统根证书**（`tls.setDefaultCACertificates('system')`），正常情况下无需任何配置。

| 环境变量 | 作用 | 默认值 / 取值 | 生效时点 |
| --- | --- | --- | --- |
| `DSH_WE_SYSTEM_CA=0` | 关掉系统证书加载（判断「是不是证书适配导致的」时用） | 默认加载；只认字面量 `0`，其它值照常加载 | 首次出网时读一次并记住，之后改要重启宿主 |
| `DSH_WE_NET_TIMEOUT_MS` | 出网单请求超时：浏览页取该值，详情页固定 2× | 30000（浏览页 30 s / 详情页 60 s） | 宿主启动时读一次 |
| `DSH_DEPOTDL_PATH` | 直接用本机已有的 DepotDownloader，跳过下载安装（探测顺序里排第一；路径不存在就当没设，继续按原顺序找） | 未设 | 每次探测时现读（探测结果有 60 s 缓存） |
| `DSH_WE_PASSWORD_POLICY` | Steam 密码落盘策略：`auto` / `never` / `memory-only`（详见下） | `auto`；其它任何值按 `auto` | 宿主启动时读一次 |
| `DSH_WE_QR_TTL_MS` | 面板内扫码登录单张二维码的有效期（DD 每次换码重新计时；「终端窗口扫码」那条兜底路径自带 5 分钟上限，不受它影响） | 75000（75 s） | 宿主启动时读一次 |

**毫秒型变量的取值口径**（`DSH_WE_NET_TIMEOUT_MS`、`DSH_WE_QR_TTL_MS`，以及下文的 `DSH_WE_TRANSCODE_TIMEOUT_MS`）：源码按 `Number(…) || 默认` 解析 —— `0`、空串、非数字一律回退默认；**负数会被原样采用**（多半立刻超时 / 过期），别设。

**「获取工坊详情失败：请求超时」，或列表能出但没有订阅数/标签**：详情接口（`api.steampowered.com` 的 POST）在加速器下偶发被挂住。插件会重试一次，仍失败就**降级**返回浏览页里的 id/标题/预览图（结果带 `degraded: true`），不让整次搜索失败。重试仍不通时可临时关掉加速器再搜。

**安装 DepotDownloader 报「安装包校验失败」**：插件按 `lib/depotdl.js` 里登记的 sha256 校验 zip。对不上说明上游重传了同一版本资产（或下载链路被替换）——**不要绕过**：先核对 [上游 release](https://github.com/SteamRE/DepotDownloader/releases) 的资产，再更新那张表。

**凭据**：Steam 账号密码存在 `<插件数据目录>/workshop-credentials.json`；POSIX 走 0600，Windows 额外用 `icacls` 去掉继承、只授权当前用户。密码**不进子进程命令行**（DD 从 stdin 读），也不回传前端。

**密码落盘策略（`DSH_WE_PASSWORD_POLICY`）**：插件没有对应的设置项，这是**唯一**能决定密码要不要落盘的开关。它在宿主启动时读一次（`lib/download-manager.js` 的 `PASSWORD_POLICY`），**改完必须重启宿主**才生效；取值大小写不敏感，其它任何值（含空串）都按 `auto` 处理。

- `auto`（默认）：能用系统能力加密就存密文 —— Windows 走 DPAPI（当前用户作用域）、macOS 走 Keychain、Linux 走 Secret Service，密文写进上面那个凭据文件；**加密不可用时直接丢弃密码**（只留用户名与 token 标记，下次要重新输入），绝不退回明文。
- `memory-only`：密码**不落盘**，只在本次宿主进程内记住（下载时由宿主喂给 DD），宿主重启或清除账号即丢。
- `never`：密码**既不落盘、也不留在内存里**。DD 的 refresh token 还在时下载照常免密；token 失效、DD 回头要密码时宿主没得喂，任务判失败并提示重新扫码或输入密码。⚠️ 启用后**第一次读凭据就会清掉**以前保存的密码（盘上密文 / 旧明文 + 系统密钥库条目），不可撤销 —— 详见下面的边界。

三条边界（都按源码）：

- `never` / `memory-only` 都**不读盘、也不解密**：只有 `auto` 会调系统能力解密凭据文件里的密码（`never` / `memory-only` 连 `unprotectSecret` 都不发起），盘上已有的密文或旧明文不会被解出来使用。
- `never` 还会在**读凭据路径主动清除**盘上已保存的密码（密文与旧明文）以及 macOS Keychain / Linux Secret Service 里的对应条目，并记一条 warn 日志。这是**不可撤销**的破坏性动作，而且可能发生在一次 `/credentials` 轮询里；清除后 `passwordSaved=false`，面板会显示「本机未保存密码，下载时会再次要求输入」那行提示。不想动盘上已有的密码就别用 `never`（`memory-only` 只忽略、不删除）。
- 它管不到 DepotDownloader 自己那份登录态：扫码与密码登录成功后，DD 都会把 **refresh token** 写进它的隔离存储（`<插件数据目录>/depotdl-home`，Windows 上还会落到 `%LOCALAPPDATA%\IsolatedStorage`）。token 不是密码，但拿着它就能免密下载。

**登录提示分型**：`Steam 账号或密码不正确`（InvalidPassword）/ `Steam 暂时拒绝了登录（限流）`（AccountLoginDeniedThrottle、RateLimitExceeded，等 30–60 分钟或改用扫码）/ `二维码已过期（FileNotFound）` / `登录后无法保存登录态（.NET IsolatedStorage）`，各不相同。失败时 DD 原始输出尾部会落到 `<插件数据目录>/workshop-dd-debug.log`（上限 200KB 自动轮转）便于排查。

---

## 壁纸库存突然清空 / 下载工具显示「未安装」（Windows 数据目录权限）

**症状**：插件列表里一张 `up-*`（已下载 / 自定义上传）都没有，创意工坊的下载工具显示未安装、
上传报错；但 `%USERPROFILE%\.dsh-wallpaper-engine\uploads` 里文件还在，`config.json` 与设置完好。

**原因（已修）**：保存 Steam 凭据时曾对**整个数据目录**执行
`icacls <数据目录> /inheritance:r /grant:r <用户>:F`。根目录被改成只有当前用户、授权又没带
`(OI)(CI)` ⇒ `uploads` / `depotdownloader` / `cache` / `thumbs` … 子目录全部丢掉继承来的访问权，
宿主读自己的目录得到 `EPERM`（库存扫描与工具探测都把这类失败当成"没有"）。**文件本身没丢。**

**恢复**（只改文件夹权限，不动文件内容；管理员 PowerShell）：

```powershell
$root = "$env:USERPROFILE\.dsh-wallpaper-engine"
takeown /F "$root" /A
icacls "$root" /grant "$env:USERNAME:(OI)(CI)F" /C
Get-ChildItem -LiteralPath $root -Directory | ForEach-Object {
  takeown /F $_.FullName /A
  icacls $_.FullName /grant "$env:USERNAME:(OI)(CI)F" /C
}
```

改完刷新面板（或重启 DSH）即可看到已下载壁纸与下载工具回来。**升级到含本修复的版本并重启 DSH 之前，
不要再保存 Steam 凭据**，否则同一处会再收紧一次。

## 打开壁纸面板时 CPU/GPU 占用高、缩略图第一次打开慢

面板打开时，视频壁纸的画布绘制会降到 15fps（`src/client/media-frame.js` 的节能档）：面板大半遮住壁纸，
降档几乎不可察觉，收起面板立刻回到 30fps。缩略图走「按需生成 + 后台串行预热」——清单重扫收尾会把缩略图
提前生成好，用户此刻的真实请求永远插队；已经热的一轮不会重复生成，也不会白等呼吸间隔。

四个环境变量可调（都带 `DSH_WE_` 前缀；前三个在宿主启动时读一次，`DSH_WE_PREVIEW_WARM` 每次调用现问）：

| 环境变量 | 作用 | 默认 |
| --- | --- | --- |
| `DSH_WE_PREVIEW_CONCURRENCY` | 缩略图并发生成闸（clamp 1–8） | 1 |
| `DSH_WE_PREVIEW_WARM=0` | 关掉后台缩略图预热 | 开启 |
| `DSH_WE_PREVIEW_WARM_GAP_MS` | 预热每张**真生成**后的呼吸间隔（0–5000 ms） | 100 |
| `DSH_WE_PREVIEW_WARM_MAX` | 单轮预热条目上限（0 = 不设限，默认与库存对齐） | 0 |
| `DSH_WE_PREVIEW_FALLBACK_ORIGINAL=1` | 缩略图生成失败时回原图（默认关闭：回 404，卡片空着） | 关闭 |

想更快清完冷缓存，把 `DSH_WE_PREVIEW_CONCURRENCY` 调到 4–8（默认 1 是为了把冷缓存滚动时的 CPU 峰值压在 50% 以下，代价只是首批略慢）；想彻底不让后台碰 ffmpeg，用
`DSH_WE_PREVIEW_WARM=0`。缩略图缓存在 `<插件数据目录>/thumbs`，删掉它只会让缩略图下次重新生成。

## 帧率上限与媒体桥：ffmpeg 供给、转码超时与调试开关

「帧率上限」要在宿主侧把视频重编码一遍（AV1/NVENC 优先，无 N 卡时回落 libx264 软件编码），拿不到 ffmpeg 时该功能自动关闭；媒体桥（Now Playing / 系统音频频谱）**懒启动** —— 第一次访问 `/media-status` 这类取数路由时才拉起中间件。这两条链路上有四个环境变量：

| 环境变量 | 作用 | 默认值 / 取值 | 生效时点 |
| --- | --- | --- | --- |
| `DSH_WE_FFMPEG_URL` | ffmpeg 二进制的下载源（自建镜像 / 内网源） | 未设 = 内置两个源（npmmirror 与 GitHub）并行竞速，先成功者胜；设了就**只**用这一个地址 | 每次真正发起下载时现读，不用重启宿主 |
| `DSH_WE_TRANSCODE_TIMEOUT_MS` | 单个转码任务的硬超时（该任务的所有编码器尝试共享这一份预算） | 900000（15 min） | 宿主启动时读一次 |
| `DSH_WE_MEDIA_DEBUG=1` | 媒体桥调试：给中间件子进程加 `--verbose`，并把它 stderr 的内容以 `info` 级别转进宿主日志（`中间件: …`） | 关；只认字面量 `1` | `--verbose` 要等**下次起子进程**（重启宿主 / 中间件崩溃后重启 / 空闲停进程后被再次访问）；stderr 转发立即生效 |
| `DSH_WE_MEDIA_NO_AUDIO=1` | 媒体桥只取元数据、永不碰系统音频采集（不会弹「音频录制」授权） | 关；只认字面量 `1` | 每次请求都现读，但后端只启动一次 ⇒ 实际以**首次访问媒体路由**时的值为准，之后改要重启宿主 |

**ffmpeg 下载源**：填的是**指向二进制文件本身的完整 URL**（插件不会在后面拼文件名）。只有真正要下载时才会读它 —— 解析顺序是 `DSH_WE_FFMPEG`（直接指定可执行文件）→ 插件目录下的 `ffmpeg/ffmpeg(.exe)` → `<插件数据目录>/ffmpeg/ffmpeg(.exe)` 缓存（不存在或摘要不符才下载）→ 系统 PATH。所以设了 `DSH_WE_FFMPEG`、或盘上已有通过校验的缓存时，这个变量根本不会被读；**换镜像前先删掉缓存里那个 ffmpeg**。不论从哪个源下，字节都必须与 ffmpeg-static `b6.0` 对应平台资产的钉死 sha256 一致（另查体积 ≥ 20 MB 与 PE / ELF / Mach-O 文件头），对不上就在执行前中止；单个源 5 分钟超时。全部失败时，失败原因（URL + 错误）会出现在转码路由的 502 详情里（`download: …`），随后回落到系统 PATH 的 `ffmpeg`；还不行就回到「拿不到 ffmpeg ⇒ 帧率上限自动关闭、客户端继续放原片」。

**转码超时**：预算是**按任务**算的，不是按编码器尝试算的（AV1/NVENC → H.264/NVENC → libx264 三档共享同一份）；排队等并发闸（最多 2 个任务同时转）**不消耗**这份预算，计时从真正开始编码起算。超时后子进程被杀、路由回 502、客户端退回原片。解析口径见上面「毫秒型变量的取值口径」。

**媒体桥调试**：`DSH_WE_MEDIA_DEBUG=1` 转进宿主日志的那部分是 `info` 级别 —— 终端默认不显示（见上面「终端输出：默认只报问题」），要配合 `DSH_WE_LOG_LEVEL=info` 一起用；每段 stderr 截断到 400 字符。

**关掉系统音频采集**：`DSH_WE_MEDIA_NO_AUDIO=1` 时中间件带 `--no-audio` 启动、也不订阅频谱事件，`/audio-spectrum` 因此报 `running: false`，客户端**不装音频桥** —— 场景壁纸继续用内置模拟源 / 包内音频分析，不会被喂一屏 0；Now Playing 与封面照常。设置里 `audioSource=off` 且 `mediaIntegration=false` 时后端根本不启动，这个变量也就用不上。

## 已知行为边界（**不是 bug**，但很容易被当成 bug 报）

下面几条都是"**宁留旧画面，也不露底色**"（以及玻璃的实底射程）这条取舍的必然代价，登记在这里是为了让
"看起来卡了 / 闪了一下 / 这块怎么不透"的现象有解释。判据见下；读数见 `docs/CHANGELOG.md` 的对应条目。

### 切到某张壁纸后"点了没反应"，屏上还是旧壁纸

切层内容闸门只在"新层**真的有画面**"或"这一级判失败"时放行。若媒体请求**挂住**（既不成功也不失败），
新层就一直待显影，屏上是旧壁纸 —— 用户看到的形态是"点了没反应 + 设置里显示的与屏上不是同一张"。

**现状**：视频档已有**有界**兜底 —— 每 `VIDEO_POSTER_BUDGET_MS` 复查一次（见 `src/wallpaper/video-layer.js`），
只有屏上真有东西才放行；到 `VIDEO_STALL_GIVE_UP_MS` 仍无画面就**继续留旧壁纸**，并在诊断档案里记一条
`video-stall` warn。**"超时后放行到主题色 / 底色"这条被明确否决** —— 那正是"纯色帧"那个 bug 的形态
（闸门在 `readyState = 0` 时被预算放行 ⇒ 用户盯着整块底色一两秒）。

### 页面刚加载后的第一张壁纸，会先有一小段底色

那时**没有旧层可守**，闸门压根没武装 ⇒ 首帧到位前屏上是层底色。实测这条"刚加载后的第一张"路上
`loadedmetadata` 来得很快（读数与条件见 `docs/CHANGELOG.md` 的对应条目）。

**现状（未做）**：仍会露这一小段底色；候选方案（给视频档一个**真静帧**当门面，复用已有的抽帧路径）登记在 [`wip/UNIMPLEMENTED.md`](./wip/UNIMPLEMENTED.md)。

### 切到"网页壁纸（旧链）"时有一小段白 / 空

切层闸门认的是 `iframe.we-live-iframe` 的 `we-live-on`；裸 `iframe.we-iframe` 落在"不拦"那一档。

**现状（未做）**：仍可能短暂白 / 空；`iframe` 自己的 `load` / `error` 跨域也会触发（`prepareWebProbe` 已在用），把这两个信号接进闸门信号表的方案登记在 [`wip/UNIMPLEMENTED.md`](./wip/UNIMPLEMENTED.md)。

### 控制台里两条「看起来像故障」的 404

排查时先对一眼，别把它们当根因：

- **`…/wallpaper-engine/live-frame/<token>`** —— 网页壁纸的**首帧缓存**只在这张壁纸 live 渲染起来、
  客户端回填之后才存在。在那之前这条请求必然落空，poster 会自动回落到作者预览图（功能正常，
  只是浏览器把 ≥400 记成控制台红字）。该路由现为 **204 空响应**：不产生红字，`<img>` 仍触发
  `onerror` 回落，行为一个字没变。
- **`…/wallpaper-engine/scene-files/<token>/scene.json`** —— 引擎对「`project.json` 声明 `scene.json`、
  盘上只有 `scene.pkg`」的那批壁纸做的**松散工程探测**；取不到就回退 pkg，这是它们能挂的前提，
  不是缺文件。

`test/tools/diagnose-web-blank.mjs` 已把这两条列进**预期噪音白名单**（输出成「[预期噪音] N 条」），
白屏排查时不会再淹掉真错误。

### 玻璃态下，第三方浮层还是半透明：没有稳定锚点的那一类

「第三方弹窗不透明底 → 给第三方插件的弹窗补实底」（`floaterSolidBase`，默认开）按**稳定锚点**认浮层。
下面这几类本身不带锚点，玻璃态下会呈现「半透明且没有霜」（底色 α ≈ 0.65、
`backdrop-filter: none`），背后内容直接透上来：

- `body` 直系的框架层容器（第三方插件自绘的覆盖层 / 抽屉 / 自定义菜单）；
- 吸顶条、悬浮工具条这类没有 dialog 语义的常驻浮层；
- 既不带 `role`、也不匹配既有实底规则的第三方容器。

**做法：只认稳定锚点，不猜类名。** 按类名匹配等于把第三方的内部结构写进本插件 —— 对方改一次类名
就静默失效，而且会误伤同名面板。现在有三条确定的锚点路（都受同一把 `floaterSolidBase` 门控制）：

1. **ARIA 面**：`role="dialog"` / `role="alertdialog"` 与 `aria-modal="true"`（覆盖「弹窗语义写在
   aria-modal 上、没有 role」的一类）；
2. **用户声明**：把浮层的 CSS 选择器写进「额外补雾化的选择器」（`extraGlassSelectors`）—— 这些面在
   玻璃态下若**只能退回原生**（无法安全玻璃化，例如 `position: static`），运行时会给它打上
   `data-we-solid-base`，玻璃 CSS 据此补实底（`--we-readability-base` + 无 `backdrop-filter`）；
3. **插件自带锚点**：第三方插件的根节点可直接写 `data-we-solid-base` 当稳定锚点（本插件只认锚点，
   不依赖对方的类名或内部结构）；宿主对话框继续走 `data-we-host-dialog` 的原生档兜底。

**边界**：以上都得在「给第三方插件的弹窗补实底」开着时生效（默认开）；关掉后所有浮层（连同 ARIA
弹窗）回到宿主原生的半透明观感。锚点由运行时成对写入/还原 —— 从额外选择器里删掉、面回到可玻璃化
档位、行级开关重挂或 dispose 时都会摘掉，不会留残影。未声明且未带锚点的第三方面仍维持现状
（这正是"不猜"的代价），可用下面的兜底：

- 关掉「给第三方插件的弹窗补实底」⇒ 所有浮层回到宿主原生的半透明观感；
- 若某个浮层只是"没有霜"、不是"透得看不清"，用「额外补雾化的选择器」给它补模糊 —— 那条只加模糊
  通道，**不是**实底。
