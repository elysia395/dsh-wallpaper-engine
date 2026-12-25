# 升级指南

> **English**: [`en/UPGRADING.md`](./en/UPGRADING.md)（与本文同源：改一处请同步另一处）
>
> 本文只回答「升级前后要做什么」：每个版本改了什么见 [`CHANGELOG.md`](./CHANGELOG.md)，
> 渲染 / 缓存等机制见 [`HOW-IT-WORKS.md`](./HOW-IT-WORKS.md)，安装失败排查见 [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md)。

## 适用范围

- **内核**：支持 DSH 0.1 / 0.2 / 0.3 / 0.4 四支。0.1 线自 `0.1.0-rc.2` 起；抽查实测到 `0.1.7-rc.2`（`0.1.3-alpha.2` 因 `fs-ext` 原生编译缺 VS C++ 工作负载未验成）；0.4 线自 `0.4.0-alpha.1` 起；0.5 / 1.0 明确不支持（安装门禁会拒绝）。**精确下限始终以 `package.json` 的 `engines.dsh` 为准**，本文不复制版本号。
- **Node.js**：`>= 22.12.0`（`engines.node`）。
- 不依赖内置 pet 或 Electron；官方 pet 是独立插件。
- 数据都在 `~/.dsh-wallpaper-engine/`（Windows：`C:\Users\<你>\.dsh-wallpaper-engine\`），各子目录分工见 [`HOW-IT-WORKS.md`](./HOW-IT-WORKS.md)。

## 升级前

1. **完全退出宿主**（托盘 / 后台进程也要退）。
2. **备份数据目录**，至少：`config.json`、`secret`（1.5.4 起的壁纸 token 密钥）、`fontsets/`、`glass-presets/`；上传与缓存目录按需。
3. **老用户先清内置 pet**：停用 / 移除旧 `dsh-we-pet-builtin`；官方 pet 需单独安装带 `petApi7340` 的版本。安装器不会自动删除旧 profile 的依赖或数据。

## 升级步骤

1. **升内核**：把 DSH 升到 `engines.dsh` 下限 —— 桌面端在「顶部导航栏 → 版本信息」检查更新，或到 [GitHub Releases](https://github.com/anywhere-labs/dsh-desktop/releases) 下载。
2. **更新插件**：`dsh plugin --profile web add dsh-plugin-wallpaper-engine`（桌面端把 `web` 换成 `desktop`），或在插件市场里点更新。
3. **其它插件一并更新**：旧插件在新内核下可能直接加载失败；`dsh-better-sidebar` 无版本要求，但建议更到最新。
4. **重启后检查**：设置页能打开、顶部拉绳在、壁纸能出图。

> 源码安装不走 npm：完全退出宿主后更新整个源码目录，再按 [源码部署步骤](../README.md) 重跑安装器。

## 升级后会发生什么

| 版本 | 一句话 | 详情 |
|---|---|---|
| 1.5.6 | 皮肤主题共存；设置窗遮罩模糊独立开关；WebWallGL 3.5.1 修复场景渲染并恢复 SceneScript 三档；加载失败自动恢复；开关 / 默认值与 DSH 0.3 更新收口 | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.6 |
| 1.5.5 | 支持 DSH 0.1–0.4；电池省电三态（省电降档不暂停）；默认背景播放模式；季节氛围与屋檐灵宠；工坊下载增强；WebWallGL 3.5；可选页面遮挡降帧与按模型头像 | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.5 |
| 1.5.4 | DSH 0.3 可装；拉绳与性能悬浮窗恢复；壁纸 token 改为 HMAC（**备份 `secret`**）；缩略图失败改 404；「人离开」让路；对话区底部裁切 | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.4 |
| 1.5.3 | 玻璃明暗三档、出厂预设换血、设置窗打开时视频暂停、原始画质改为 opt-in | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.3 |
| 1.5.2 | 外观四段式重构、移除「主题随壁纸」、`application` 壁纸不再显示 | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.2 |
| 1.5.0 | 创意工坊（Steam 扫码登录、DepotDownloader 自动安装）、可删除自己的壁纸 | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.0 |

### 1.5.6：升级后会发生什么

- **皮肤在台上时不接管主题（#632，默认开）**：检测到 `dsh-client-ui-skin-center` 等第三方皮肤的 `html[data-dsh-skin]` 标记（或既有皮肤让路态）时，暂停主题模式、主题预设、主题基底与全局 UI 配色的写入，并退回本插件接管前的宿主主题；皮肤离场或关闭开关后，按保存的主题选择恢复。开关在「外观 → 玻璃圆角 → 区域玻璃 → 高级与兼容」，暂停时也保证该页签可达。没有第三方皮肤时行为与 1.5.5 一致，壁纸层与玻璃层原有的皮肤让路不变。
- **设置窗遮罩模糊独立开关（#629，默认关）**：关闭（默认）时只去掉设置窗打开期间的宿主遮罩模糊；显式打开后遮罩跟随全局「雾化」。两种状态都不改全局 `--we-blur`、遮罩深浅或设置窗自身的独立雾化。原「遮罩浓度」更名「设置窗遮罩浓度」，现在只调遮罩深浅；若同时开着「实时壁纸播放时停用内圆底板模糊」（`liveShellBlurYield`），显式的设置窗遮罩模糊优先决定遮罩模糊，旧性能开关仍负责底板与设置窗自身的降霜。
- **WebWallGL 3.5.1（#633）**：1.5.5 实际随包的是 3.5.0；本版升到精确 `3.5.1`。它把基础 MDL 片元 shader 还原为 3.4.0 的无阴影基准，把阴影 shader 改为惰性编译；阴影 shader 失败时回退无阴影，上下文丢失后的受控恢复关闭阴影。修复 Windows 上部分 Puppet 场景初始化 `MDL 着色器链接失败` 并丢失 WebGL 上下文的问题，同时恢复「完全信任 / 隔离运行 / 关闭」SceneScript 三档。默认仍按 `trusted` 兼容优先，按壁纸覆盖的 `sceneScriptTrust` 与 `scriptTrust` 接线不变；Windows 真机复测了场景首帧，其他场景与强制阴影失败分支未逐一复现。
- **场景加载失败改为自动恢复（#631）**：渲染页把装配 / 加载错误暴露给场景与网页看护，下一拍即可识别；显式加载失败只记会话内软失败并做有上限的自动重试，不再落盘成持久首帧超时。重试前会刷新库存，`inventorySignature` 纳入 `sceneMediaBase`，宿主媒体源换端口后能重建到新地址；切换壁纸、重开实时渲染或新一轮调度会作废旧计时器与迟到响应。诊断构建号升到 `d9`，首次加载会一次性作废旧失败记忆，无需手工清记忆。
- **降载开关默认值**：`liveShellBlurYield` 从默认开改为默认关，新装用户打开设置窗不再默认摘掉遮罩 / 设置窗磨砂；显式保存过 `true` 的配置保持 `true`。自动暂停总开关及子开关、`liveGlassBlurYield`、场景抗锯齿默认值不变。
- **设置页口径与兼容性**：「按页面遮挡自动降低场景帧率」改在「播放与节能」里，仍在自动暂停总开关管辖下；内圆模式有意隐藏「工作台分区独立玻璃」及其窗口外框 / 右侧栏，只保留「其他区域玻璃」，不修改外圆偏好。设置开关改为受控 `role=switch`，缺键回退统一到 `DEFAULTS`；全局重置改称「重置预设设置」，不改壁纸、播放模式、电池策略、工坊下载设置与导入素材。移除过时的 `@deepseek-ai/dsh-client-runtime` 可选 peer，DSH 0.3 桌面端更新不再被插件管理器的缺失包检查拒绝；DSH 0.1–0.4 支持范围不变。

### 1.5.5：升级后会发生什么

- **DSH 支持范围扩到 0.1–0.4**：本版新纳入 DSH 0.1 线（自 `0.1.0-rc.2` 起，抽查到 `0.1.7-rc.2`）并放行 DSH 0.4（自 `0.4.0-alpha.1` 起）；0.5 / 1.0 仍被明确挡住。0.4 上全新 profile 首次安装时，宿主异步写入的 `dark` 偏好把玻璃主题拉回的问题已修好；老宿主不必升级。
- **电池策略改成三态**：`pauseOnBattery` 旧布尔值自动迁移（`true`→`pause`、`false`→`off`），默认仍是 `off`，不改变老用户行为。`saver` 只在电池供电时把场景 / 网页实时渲染的热目标压到 30 fps 以内：不暂停、不改保存的帧率档、不重编码视频，接回电源恢复；`pause` 仍受「自动暂停」总开关控制，`saver` 不受它控制。该键不随外观预设导入导出。
- **默认播放模式是背景**：`playbackMode=background` 时不注入鼠标指针、也不采集系统音频（依赖鼠标交互、系统音频频谱的壁纸要切到「交互」）；场景 / 网页自带的 BGM 与模拟频谱照常。
- **省电开关的默认值**：内圆主题的「实时壁纸播放时停用内圆底板模糊」（`liveShellBlurYield`）默认**开启**，实时播放与设置窗让路时会摘掉整屏底板模糊以省 GPU；外圆的「停用右栏模糊」（`liveGlassBlurYield`）默认**关闭**。自动暂停新增总开关与按触发源的子开关，默认均开；场景抗锯齿默认仍关，需要时可在播放设置选 FXAA / MSAA。
- **扩展与发布包变化**：聊天吉祥物与右栏壁纸入口默认开启（「启用侧边栏 UI」可在系统设置关闭）；新增 `composer-mascots`（屋檐像素灵宠）与 `seasonal`（季节与节日氛围）两个子包，**旧 `pet-link` 子包从发布集移除**。若旧 profile 中仍手工保留 `dsh-plugin-wallpaper-engine-pet-link`，建议停用 / 移除后再重启，避免旧拉绳与新的灵宠同时出现。
- **上传与下载**：单文件上限新增 1 / 4 / 16GB 档，大文件档会停用整片抽帧转码；创意工坊增加下载任务细节、并发 / 上限 / 网络设置和账密登录（含 2FA），旧的扫码方式仍可用。
- **其它默认与行为**：壁纸属性面板可直接加载 WE 里保存的命名预设；对话底部裁切默认仍开，可在外观关闭；工坊下载任务面板可通过下载高级设置隐藏。新增「按页面遮挡自动降低场景帧率」（`pageOcclusionEnabled`）和「按模型区分助手头像」（`avatarModelEnabled`）两个**默认关闭**的可选功能；原来的 Linux X11 遮挡开关 `pauseOnCovered` 语义与默认值不变，已显示消息的历史模型归属在重新加载会话后仍无法还原。
- **SceneScript 兼容优先（WebWallGL 3.5）**：本版把引擎升到 3.5.0，它把 `scriptTrust` 的默认值改为 `off`。本插件为兼容优先，缺省按 `trusted` 显式传给引擎 —— 升级后动态文字 / 交互的脚本行为与旧版一致（与 Wallpaper Engine 一致）。请只在来源可信的壁纸库上使用该默认；若发现安全问题，把对应壁纸改为「关闭」或「隔离」。可在「播放 → 实时渲染 → 渲染高级参数 → SceneScript 脚本」按壁纸覆盖：**完全信任（兼容优先，默认）** = 主线程执行，脚本拥有与渲染页相同的权限；**隔离运行（实验）** = 受限 Worker 沙箱（当前仍有兼容性缺口：动态文字字号、指针状态、`thisScene.getLayer` / `registerAudioBuffers` 等）；**关闭（仅静态画面）** = 不执行脚本，文字停在快照 / 属性绑定值。任何模式失败时引擎保留已渲染的静态画面，并在诊断与面板提示。该选择按壁纸 id 保存在本机，不随外观 / 整机预设导入导出。

**帧缓存会重建一次**：实时帧缓存键带管线版本（`lib/media/frame-store.js` 的 `LIVE_FRAME_KEY_VERSION`），抓帧 / 渲染逻辑一改就升版，旧产物全部不命中、每张场景壁纸重新抓一次 —— **预期行为，不是回归**。过期孤儿会在启动后自动回收（`lib/media/frames-orphan-sweep.js`）：单轮最多删 2 GiB，读不到源时整轮跳过，宁可留着也不错删。

## 出问题怎么办

| 症状 | 先看哪里 / 怎么恢复 |
|---|---|
| 安装被版本门禁拒绝 | 先把内核升到 `engines.dsh` 下限。确认要冒险时，按宿主报错给出的 exact-version 豁免方式授权 —— 未验证的宿主可能崩溃或只坏一半，不建议 |
| 拉绳 / 性能悬浮窗不出现 | DSH 0.3 需要 1.5.4+（`createRoot` 入口迁移）；先确认插件版本，再在 DevTools 查 `#dsh-wallpaper-engine-rope-dock` 是否为 `null` |
| 壁纸黑屏 / 不出图 | 出图来源链与失败记忆见 [`HOW-IT-WORKS.md`](./HOW-IT-WORKS.md) |
| 设置页空白 / 卡死 | 1.5.3 起会自动放弃卡死的默认页签、回落到壁纸库；手动仍可进入 |
| 掉帧 / CPU 偏高 | 缩略图并发（`DSH_WE_PREVIEW_CONCURRENCY`）、「原始画质」、实时渲染开关；细节见 [`HOW-IT-WORKS.md`](./HOW-IT-WORKS.md) |
| 缩略图空着 | 没装 ffmpeg 时默认返回 404；要旧的「慢一点但可用」行为，设 `DSH_WE_PREVIEW_FALLBACK_ORIGINAL=1` |

**总原则**：把内核升到下限、把插件更新到最新即可恢复；**不需要回滚插件**。

## 兼容性与验证

- 守卫链由哪些步骤组成，以 `test/run-guards.mjs` 的 `MANIFEST` 为准；`package.json` 的 `scripts` 只是入口。
- 当前版本以 `package.json` 的 `version` 为准；已发布版本见 npm 包页 / GitHub Releases。
- 真机基线记录在 `.github/harness-baseline.json`，由 `harness-compat` 工作流生成。

## 更早的升级台阶

更早的升级台阶（含设置持久化改造）见 [`CHANGELOG.md`](./CHANGELOG.md) 与 [`changelog/`](./changelog/) 分卷。
