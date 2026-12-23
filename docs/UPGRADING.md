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
| 1.5.4 | DSH 0.3 可装；拉绳与性能悬浮窗恢复；壁纸 token 改为 HMAC（**备份 `secret`**）；缩略图失败改 404；「人离开」让路；对话区底部裁切 | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.4 |
| 1.5.3 | 玻璃明暗三档、出厂预设换血、设置窗打开时视频暂停、原始画质改为 opt-in | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.3 |
| 1.5.2 | 外观四段式重构、移除「主题随壁纸」、`application` 壁纸不再显示 | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.2 |
| 1.5.0 | 创意工坊（Steam 扫码登录、DepotDownloader 自动安装）、可删除自己的壁纸 | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.0 |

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
