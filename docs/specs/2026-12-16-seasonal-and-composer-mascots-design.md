# Prismux 季节节气系统与灵檐像素伴宠（Composer Mascots）子包集成设计规格与实施计划

- 日期：2026-12-16
- 状态：待确认（修订版 v2 —— 已纳入“零跨包 import 纯交换架构 + 替换旧吉祥物默认态 + 点击等价打开侧栏 + 多连击 GitHub 求 Star 彩蛋 + 彻底移除旧 `pet-link`”全部决策）
- 目标仓库：`dsh-wallpaper-engine`（`D:\Harbor\02_Forks\dsh-wallpaper-engine`）
- 来源代码：`Prismux`（`D:\Harbor\01_Core\Prismux`，基线提交 `6c799324`）
- 架构选型：**方案 B（零 `import`、纯运行时交换协作的双独立子包）**：`packages/seasonal` + `packages/composer-mascots`，同时**全量下线并清除旧版 `packages/pet-link`**。

---

## 1. 背景与核心产品决策

将 Prismux 的季节节气与中西节日系统、灵檐像素伴宠系统（`composer-mascots`）及其双向交互能力按 `dsh-wallpaper-engine` 的子包契约（[ADR-0014](../adr/0014-subpackage-contract.md)）接入 DSH Web GUI，并按最新旨意完成产品定位切换与历史包袱清理：

1. **方案 B 零 `import` 纯交换协作**：
   - `packages/seasonal` 与 `packages/composer-mascots` 作为两个完全独立的 `client-half-assets` 子包交付，彼此 `lib/**` 与 `src/**` **绝对零互相 `import`、零引用、零主包说明符**；
   - 两子包宿主半边仅消费主包 Cordis 服务 `ctx.wallpaperEngineHost` 的显式冻结键视图；
   - 浏览器半边仅通过主包构建期绑定的 `HOST_BRIDGE_BINDINGS` 获取公共能力（React、ReactDOM、i18n、`apiUrl`/`apiFetch`、`wallSidebarToggle`、`wallSidebarOpenTab`、仓库 URL、扩展/面板/层钩子注册等），两子包之间的全部业务联动完全通过浏览器全局交换协议 `window.__prismuxSeasonalSceneBridge` + 自定义生命周期事件动态完成。
2. **新 Pet 作为新版默认吉祥物（支持新旧双开）**：
   - **定位**：底部输入框屋檐上方的新版像素伴宠（`packages/composer-mascots`）替换旧版悬垂拉绳吉祥物成为**默认开箱体验**（默认 `enabled: true`）；
   - **新旧可同时开启**：旧版拉绳吉祥物（`RopeDock`）保留全部能力与外观设置（仍可在设置中选择/同时开启），仅将其出厂默认值 `lib/settings-schema.js` 的 `ropeShown` 由 `true` 改为 **`false`**（用户随时可按需双开）；
   - **抽屉保底不随拉绳隐藏而失效**：当 `ropeShown === false` 时，`RopeDock` 仅隐藏浮空拉绳按钮（`.we-rope`），当处于抽屉回退态时 `.we-repo-panel` 抽屉及 `ropeDrawerControl` 注册保持在线，保障单开新版 Pet 时也能平滑弹出壁纸库。
3. **点击与连击交互语义重构**：
   - **单击新 Pet 本体**（点击位移 `< 6px`，区别于横向拖拽调整位置）：触发柔和摸头动画反馈与 5 连击 GitHub 求 Star 彩蛋（不抖动切换侧边栏；壁纸侧边栏由右键 Pet 直达 Beta 拓展或单击季节屋檐道具切换）；
   - **横向拖拽新 Pet**：沿输入框屋檐水平移动并持久化 `positionXRatio`；若直接拖拽到季节道具上方松手且季节子包在线，则交换触发 `drag_to_prop` 季节联动玩耍；
   - **右键新 Pet**：直接调用 `wallSidebarOpenTab("appearance", "betaExt")` 打开壁纸库侧边栏并切入「Beta 拓展」界面（不再弹出悬浮右键菜单）；
   - **多连击彩蛋（连续 5 次快速点击 Pet）**：放弃 Prismux 原有的 `Simple!` / `simple.ai` 彩蛋，替换为**本项目 GitHub 求 Star 彩蛋**：伴宠播放 `celebrate` 欢呼动作、头顶弹出中英双语卖萌求 Star 气泡，并调用 `window.open(ABOUT_REPO_URL, '_blank', 'noopener,noreferrer')` 跳转打开本项目仓库主页（`https://github.com/elysia395/dsh-wallpaper-engine`）。
4. **彻底移除旧版 `pet-link`**：
   - 不再支持外部 `dsh-pet-dshwe` / `dsh-pet` 桌宠联动，**全仓删除旧版 `pet-link` 的全部前后端定义、路由、安装/调参脚本、样式、词表、门面以及专测与守卫条目**，全面轻装升级为内生双子包架构。

---

## 2. 功能全量范围

### 2.1 `packages/seasonal`（`dsh-plugin-wallpaper-engine-seasonal`）

- **天文与中西历法引擎**：24 节气太阳黄经精确计算、1900–2100 中国农历与传统节日（春节、元宵、清明、端午、七夕、中秋、重阳）、西方节日（新年快乐 1 月 1 日跨文化独立触发、情人节、复活节 Computus 算法、万圣节、圣诞节）、南北半球季节反转；清明节保持 `solemn` 克制风格。
- **HiDPI Canvas2D 屋檐上下文堆积物理引擎**：1D 元胞 `SeasonalHeightfield` 与安息角松弛、四季（冬雪山脊与冰棱/秋枫堆/春樱花瓣堆/夏露苔藓高光）与 12 大节日专属屋檐堆积、边缘玻璃折射 `renderProceduralRimGlassEffect`，以及上下文占比骤降（≥ `12%`）时的 `compaction` 瞬间物理抖落爆裂。
- **112px 三景深环境粒子与 16 种互动道具**：≤ 22 粒子、30fps 上限、粒子落地实时向高度场沉积、34 张角标 WebP 叠层与 84 张欢迎页顶部节日贴纸（共 134 个 WebP，2.83 MB）；支持隐藏/遮挡/失焦/低功耗/减弱动画时 0 FPS 全休眠。
- **UI 控制面**：外观「Beta 拓展实验室」子页签集成设置卡、`Ctrl+Alt+S` / `⌥⌘S` 非阻塞浮窗控制面板（含 4 季 + 中西节日 + 右侧正立竖排新年快乐胶囊 + 24 节气即时预览切换、强度三档、节日范围、半球开关、上下文堆料试看滑杆与模拟压缩抖落/触发屋檐互动）。

### 2.2 `packages/composer-mascots`（`dsh-plugin-wallpaper-engine-composer-mascots`）

- **12 位规范模型像素伴宠**：`claude`、`gemini`、`gpt`、`deepseek`、`glm`、`qwen`、`grok`、`minimax`、`kimi`、`hunyuan`、`muse`、`mimo`（含旧别名归并），自带 `catalog.json` + 12 张 6×9 基础图集（480×720）+ 12 张 6×17 季节专属图集（480×1360，含 `row 0` 步行、`row 1..4` 四季、`row 5..16` 十二节日，共 26 个文件，7.81 MB）。
- **10 态 FSM 与 0 FPS 休眠**：`idle` / `typing` / `working` / `waiting` / `celebrate` / `error` / `sleep`（5 分钟静默 `Zzz`）/ `pet` / `walking` / `seasonal_play`，未就绪季节图集自动降级基础 `celebrate` 帧行，页面隐藏/失焦/低功耗停帧停定时器。
- **联动交换编排**：订阅 `__prismuxSeasonalSceneBridge`；屋檐道具点击或拖宠赴道具时自动编排 `walk_to_prop` → `play_at_prop`（2.8s）→ `walk_home`，并在伴宠头顶展示当前伴宠在该节气（12×24 = 288 组）/ 节日（12×12 = 144 组）的专属双语台词与中性兜底台词；当季节子包未加载/被停用时，100% 独立运行不报错。

---

## 3. 零 `import` 纯交换子包边界（ADR-0014）

### 3.1 目录与清单形态

两个新子包与原有 `pet-link` 同属 `client-half-assets` 形态，清单顶层键序、缩进、`files` 单行写法严格一致：

| 属性 | `packages/seasonal` | `packages/composer-mascots` |
|---|---|---|
| 包名 | `dsh-plugin-wallpaper-engine-seasonal` | `dsh-plugin-wallpaper-engine-composer-mascots` |
| 主 patch 行 ID | `wallpaper-engine-seasonal` | `wallpaper-engine-composer-mascots` |
| 客户端入口 & 构建产物 | `src/client.js` → `lib/client.seasonal.js` | `src/client.js` → `lib/client.composer-mascots.js` |
| 构建配方 | `packages/seasonal/client.build.json` | `packages/composer-mascots/client.build.json` |
| 清单形态 | `client-half-assets` | `client-half-assets` |
| 宿主配置落盘 | `<pluginDataDir>/seasonal-config.json` | `<pluginDataDir>/composer-mascots-config.json` |

> `lib/client.seasonal.js` 与 `lib/client.composer-mascots.js` 不入库，随 `.gitignore` 与 `test/verify-client-sync.mjs` 由 `npm run build` 自动生成并校验同步。

### 3.2 跨包运行时交换协议

1. **宿主服务键交换（`lib/subpackage-boot.js`）**：
   - 从 `SUBPACKAGE_KEY_TABLE` 移除 `'pet-link'`；
   - 新增 `'seasonal'` 与 `'composer-mascots'`，各自仅声明最小需求冻结键：`['disposers', 'base', 'http', 'pluginDataDir', 'serveFile', 'tolerantWebServer']`（支持 `tolerantWebServer` 重载容错，对齐 `verify-tolerant-register.mjs`）；
   - 两子包 `lib/index.js` 只允许 `export const inject = ['webServer', 'wallpaperEngineHost']`，零主包或兄弟子包 `import`。
2. **主包 → 子包浏览器键交换（`src/core/host-bridge.js`）**：
   - 从 `HOST_BRIDGE_BINDINGS` 移除旧 `pet-link` 专用的 `registerPetLink`、`wallSidebarOpen`、`wallSidebarClose`（按消费面审视，仅保留仍在用或新子包要用的显式键）；
   - 新增/开放显式键给新子包：
     - `ReactDOM` / `createPortal`（或主包暴露的安全 `ReactDOM` 引用）；
     - `weLocaleId` / `weOnLocaleChange`（双语动态跟随宿主 `locale` 服务）；
     - `wallSidebarToggle`（供 `composer-mascots` 单击等价开合壁纸库侧栏/抽屉）；
     - `ABOUT_REPO_URL`（供 5 连击 GitHub 求 Star 彩蛋跳转同一真相源 `https://github.com/elysia395/dsh-wallpaper-engine`）；
     - 现有复用键：`React`, `weT`, `useWeLocale`, `apiUrl`, `apiFetch`, `switchRow`, `SliderRow`, `ctlText`, `sectionHead`, `registerPanelSection`, `registerExtensionModule`, `registerLayerHooks`。
3. **子包 ↔ 子包浏览器交换（`window.__prismuxSeasonalSceneBridge`）**：
   - `packages/seasonal` 启动后挂出只读 API 与事件订阅器到 `window.__prismuxSeasonalSceneBridge` 并派发 `CustomEvent('prismux:seasonal-bridge-ready')`；行停用销毁时置空并派发 `CustomEvent('prismux:seasonal-bridge-disposed')`；
   - `packages/composer-mascots` 注册事件监听并按需读取 `globalThis.__prismuxSeasonalSceneBridge` 进行道具登记观测、活跃伴宠在场宣告（气泡所有权让渡）与道具联动事件交换；全程零 `import`、零加载顺序假设。

---

## 4. 宿主端路由设计与鉴权安全加载

两包宿主路由统一挂载在 `${BASE}`（`/wallpaper-engine`）前缀，按族拆文件保证每文件导出 `DEPS`、每族 `< FAMILY_TRIGGER`、且全部 `PUT` 接口使用 `http.bodyReader` 强制 `http.CONTROL_JSON_MAX_BYTES` 字节闸与单次 UTF-8 解码：

### 4.1 `packages/seasonal/lib/`

1. `packages/seasonal/lib/routes/seasonal-state.js`（`DEPS = ['disposers', 'base', 'http', 'pluginDataDir']`）：
   - `GET ${BASE}/seasonal-row-state` → `{ row: 'seasonal', enabled: true }`（用于行热开关停用时 404 自熄探测）；
   - `GET / PUT ${BASE}/seasonal/config` → 白名单校验与原子落盘 `seasonal-config.json`。
2. `packages/seasonal/lib/routes/seasonal-assets.js`（`DEPS = ['disposers', 'base', 'http', 'serveFile']`）：
   - `GET / HEAD ${BASE}/seasonal/assets`（`kind: 'prefix'`）→ 白名单校验子目录 `{frames, props, welcome-toppers/<festivalId>}` 与 `/^[a-z0-9-]+\.webp$/` 后走 `serveFile` 输出带缓存头的 WebP。

### 4.2 `packages/composer-mascots/lib/`

1. `packages/composer-mascots/lib/routes/mascots-state.js`（`DEPS = ['disposers', 'base', 'http', 'pluginDataDir']`）：
   - `GET ${BASE}/composer-mascots-row-state` → `{ row: 'composer-mascots', enabled: true }`；
   - `GET / PUT ${BASE}/composer-mascots/config` → 校验 `enabled`、`mode`、`sizePx`、`positionXRatio`、`overrideHarnessId`、`seasonalInteractionEnabled` 后原子落盘 `composer-mascots-config.json`。
2. `packages/composer-mascots/lib/routes/mascots-assets.js`（`DEPS = ['disposers', 'base', 'http', 'serveFile']`）：
   - `GET ${BASE}/composer-mascots/manifest` → 读取并返回标准化 `catalog.json` 及本地图集就绪位；
   - `GET / HEAD ${BASE}/composer-mascots/atlas` → 按 `harnessId` 与 `pack=base|seasonal` 映射至包内白名单 PNG，交由 `serveFile` 输出 `image/png`。

> **DSH Token 鉴权保护**：浏览器侧一律禁止将路由地址直接写入 `<img src>`，必须通过 `apiFetch(apiUrl(path), { parse: false, signal })` 拉取 `Blob` → `URL.createObjectURL(blob)`；组件卸载 / 行停用自熄时立即 `abort()` 并发请求并集中 `revokeObjectURL`。

---

## 5. 浏览器端源码组织与 DSH DOM/运行时适配

- **纯 JS + `React.createElement`**：两子包浏览器代码全部以原生 ES2022 编写，按依赖顺序列入各自 `client.build.json` 的 `inline` 数组，顶层作用域标识符严格去重。
- **DSH DOM 与 Cordis 状态感知（非侵入旁路 Portal）**：
  - 屋檐舞台：通过轻量 `MutationObserver` 跟踪 `[data-composer-seat]` / `[data-composer-card]`，以 React Portal 挂在输入卡顶部外缘（`bottom: 100%`）与卡内边框叠层；`ResizeObserver` 同步宽度与缩放边界；
  - 模型与对话状态：读取 `[data-composer-seat]` 模型选择按钮/状态、`[data-chat-running]` 流式运行标志、确认/审批挂起状态、`[data-composer-input]` / `textarea` 敲击与静置（2.4s / 5min）、以及 `[data-composer-stat]` 上下文百分比（≥12% 下降触发 `compaction` 抖落）；
  - 底部微标与欢迎页贴纸：挂载于 `[data-composer-dock]` 安全尾位及空会话欢迎页品牌容器上方；
  - 0 FPS 节电门：监听 `document.hidden`、`visibilitychange`、`blur`/`focus`、`prefers-reduced-motion: reduce`，命中时即刻暂停全部 rAF 与精灵步进。

---

## 6. 旧版 `pet-link` 彻底删除清单与守卫重校准计划

### 6.1 旧版 `pet-link` 移除清单

1. **目录与产物**：删除 `packages/pet-link/` 全部文件。
2. **主包接线与静态资源**：
   - 删除 `src/client/pet-link-facade.js`、`src/i18n/i18n-copy-pet-link.js`；
   - 从 `scripts/build-client.mjs` 的 `INLINE_MODULES` 移除上述两项；
   - 从 `src/i18n/i18n-copy.js` 移除 `WE_I18N_EN_PET_LINK` 展开；
   - 从 `src/styles/ext.js` 删除 `.we-pet-link__*` CSS 段；
   - 从 `src/extensions/extension-registry.js` 删除 `wePetLinkApi`、`weRegisterPetLink`、`wePetLinkService`；
   - 从 `src/core/host-bridge.js` 删除 `registerPetLink`、`wallSidebarOpen`、`wallSidebarClose` 暴露，切换为暴露 `wallSidebarToggle` / `ABOUT_REPO_URL` / `ReactDOM` / `weLocaleId` / `weOnLocaleChange`；
   - 从 `src/client/plugin-apply.js` 删除 `petLink.warmup()` 与 `petLink.dispose()`；
   - 清理 `src/client/rope-dock.js` 中的 `officialPull` 与 `petLink.performer` / `petLink.mascot` 调用，还原为纯粹的拉绳点击/拖动手势开关 `wallSidebarToggle` / `wallSidebarOpen` / `wallSidebarClose`；并在 `hidden` 仅隐藏 `.we-rope` 而保留非官方态抽屉承载；
   - 清理 `src/client.js` 中关于 `petLink` 的注释、`extModules` 排序假设，以及在 `lib/settings-schema.js` 中把 `ropeShown` 默认值设为 `false`。
3. **清单、引导与测试清理**：
   - `package.json`：删除 `dsh-plugin-wallpaper-engine-pet-link` 及 `verify:pet-link*` / `verify:pet-install` 脚本；添加新两包的 `devDependencies`（`file:packages/seasonal`、`file:packages/composer-mascots`）与便捷验证脚本；
   - `cordis.patch.yml`：移除 `wallpaper-engine-pet-link` 行，追加 `wallpaper-engine-seasonal` 与 `wallpaper-engine-composer-mascots`；
   - 删除专测 `pet-link` 的离线/安装/热插拔/调参测试（`test/pet-link-anim-request.mjs` 以及 `test/verify-pet-{egg,extension-card,hotplug-client,hotplug-host,hotplug-integration,install,link,linked,mascot,official,optional-probe,package,panel,tuner,tuner-browser,tuner-coverage}.mjs`）；
   - 重整 `test/verify-pet-rope-entry.mjs`、`test/verify-pet-sidebar-diag.mjs`、`test/verify-pet-sidebar-rebound.mjs` 为去 `petLink` 化后的纯净 `RopeDock` 手势/隐藏抽屉与侧栏回归检查（并完整保留 `test/verify-pet-sidebar-glass.mjs` 测 `glass-surfaces.js`）；
   - 更新 `test/verify-i18n.mjs`（去掉 `PETLINK_*` 与 `VALUE_ALLOW` 中 5 个 meme/actions 条目，替换为 `seasonal` 与 `composer-mascots` 自成双语词表零漏译/零孤儿双向对账及 `{Zh, En}` 数据对完整校验）、`test/verify-client.mjs`（更新 `SUBPACKAGE_CLIENT_ARTIFACTS`、`ropeShown === false`、扩展页签模块顺序与标题校验）、`test/verify-tolerant-register.mjs`、`test/verify-subpackage-manifests.mjs`、`test/verify-route-families.mjs`、`test/verify-host-teardown.mjs`、`test/verify-layer-ownership.mjs`、`test/verify-token-domain.mjs`、`test/verify-guard-map.mjs`；
   - 更新 `test/tools/packages.mjs` 的 `FLOORS = { packages: 9, clientArtifacts: 8, rows: 10 }`（主包之外实测 9 个子包、8 份浏览器半边产物、根 patch 10 行）。

### 6.2 新增守卫覆盖与验证门槛

为确保删除旧 `pet-link` 测试后不降低整仓门禁密度（保持并高于 `verify-package-files.mjs` `CHAIN_FLOOR` 与 `guard-chain.mjs` `TIER_FLOOR`），新增以下硬档验证脚本并挂入 `test/run-guards.mjs` 与 `test/fixtures/verify-chain.json`（使用 `--write-fixture` 同步重冻结）：

1. `test/verify-seasonal-calendar.mjs`：24 节气黄经算法、1900–2100 农历对照（含闰月）、复活节 Computus、半球反转、`resolveSeasonalSnapshot` 优先级、清明节 `solemn` 文案纯洁性（严禁祝贺词）。
2. `test/verify-seasonal-physics.mjs`：`SeasonalHeightfield` 沉积、安息角松弛、肩角跌落曲线、12 节日高度场轮廓、`compaction` 骤降抖落爆裂触发与 0-FPS 休眠判定。
3. `test/verify-seasonal-package.mjs`：宿主路由热插拔 200/404、`CONTROL_JSON_MAX_BYTES` 超限 413 拒绝、WebP 白名单与路径穿越 400/404 拦截、`apiFetch` blob objectURL 释放。
4. `test/verify-mascots-fsm.mjs`：10 态 FSM 状态机优先级、12 个 canonical harness + 别名识别、`peek-first` / `full` 姿态切换、6×9 与 6×17 行数与 4 帧旧表兼容、`computeMascotPropVisitRatio` 零重叠避让。
5. `test/verify-mascots-package.mjs`：`manifest` 与 `atlas` 路由（含 base/seasonal 查询与缺失 404 JSON）、配置校验、点击等价 `wallSidebarToggle`、连续 5 击跳转 `ABOUT_REPO_URL` GitHub 求 Star 彩蛋、零残余卸载。
6. `test/verify-seasonal-mascot-exchange.mjs`：严禁互相 import 的纯交换协同测试 —— 先启 seasonal / 先启 mascots / 单开任一 / 热启停任一场景下的 `window.__prismuxSeasonalSceneBridge` 双向交互、`walk_to_prop -> play_at_prop -> walk_home` 时序、288 节气 + 144 节日伴宠语录全覆盖，以及旧 `RopeDock` 默认隐藏但与新 Pet 双开互不冲突回归。

---

## 7. 实施步骤计划（待批准后执行）

1. **阶段 1 —— 清理旧版 `pet-link` 及其主包胶水与配置**：移除 `packages/pet-link`、删除 `pet-link-facade.js` / `i18n-copy-pet-link.js` / CSS / `extension-registry` 接口、`lib/settings-schema.js` 切换 `ropeShown: false` 并调顺 `RopeDock` 隐藏期抽屉注册；清理 `package.json`、`cordis.patch.yml`、`lib/subpackage-boot.js` 与 `src/core/host-bridge.js`。
2. **阶段 2 —— 迁移资产与落地 `packages/seasonal`**：迁移 134 个 WebP 到 `packages/seasonal/assets/`，编写合规 `package.json` / `cordis.patch.yml` / `locale/` / `lib/`（宿主路由与配置持久化）/ `src/`（历法、目录与 432 组语录、Canvas2D 物理、16 道具 SVG、粒子舞台、控制面板、外观卡片、交换桥 `__prismuxSeasonalSceneBridge`、`row-state` 自熄）及 `client.build.json`。
3. **阶段 3 —— 迁移资产与落地 `packages/composer-mascots`**：迁移 `catalog.json` 与 24 张 PNG 到 `packages/composer-mascots/assets/`，编写合规 `package.json` / `cordis.patch.yml` / `locale/` / `lib/` / `src/`（10 态 FSM、harness 识别、图集按需解码缓存、右键菜单、屋檐拖拽/单击 `wallSidebarToggle`/5 击 GitHub 求 Star 彩蛋、纯事件发现季节交换桥与巡游状态机）及 `client.build.json`。
4. **阶段 4 —— 守卫更新、新增验证、自动生成物刷新与全量回归**：清理旧 `pet-link` 测试、更新 `FLOORS` / `CHAIN_FLOOR` / `verify-i18n.mjs` / `verify-client.mjs` 等受影响守卫、新增 6 个专项验证并重冻结 `verify-chain.json`、执行 `npm run build`、运行 `--write` 刷新 `docs/ROUTE-INDEX.md` 与 `docs/GUARD-MAP.md`、更新 `docs/CODE-STRUCTURE.md`，最终全绿通过 `npm run verify:all`、`npm run verify:static`、`npm run lint`、`npm run typecheck`。
