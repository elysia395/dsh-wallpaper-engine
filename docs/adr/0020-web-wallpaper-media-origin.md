# ADR-0020: 壁纸媒体由宿主自建的独立 loopback 源提供（Dedicated loopback media origin）

- **Date**: 2027-01-02
- **Status**: Accepted
- **Deciders**: YV3507
- **Supersedes**: [ADR-0005](../archive/adr/0005-media-loopback-origin.md)（旧版已归档；本版是完整替代）
- **Related**: [ADR-0001](./0001-webwallgl-in-tree-live-renderer.md)（WebWallGL 渲染路线）

> 实现与围栏不变量在 `lib/media-origin.js` 的 `ensureMediaOrigin` / `mediaOriginBase` /
> `mediaOriginInfo`、`lib/serve.js` 的 `handleSceneFiles`、`lib/inventory.js` 的 `webFieldsFor`
> 与 `packages/media-bridge/lib/routes/scene-serve.js` 的文件头；本文只记为什么需要第二个源、
> 做了哪些取舍。

## Context

场景与网页壁纸的载荷（`scene.pkg`、`project.json`、网页入口 HTML 及其全部子资源）最初都从
**应用源**出去——宿主插件注册在 DSH webserver 上的同源路由。

这曾看起来能成立：场景渲染页是同源非沙箱 frame，带正常 `Origin`，Desktop 能力头栅栏会放行。
但实际约束来自两处：

- **场景载荷的体积**：大的 `scene.pkg` 经应用源传输会赶不上首帧预算；独立 loopback 源实测快得多。
- **网页壁纸的严格沙箱**：它必须运行在 `sandbox="allow-scripts"` 下，文档是不透明源（opaque origin）。
  浏览器给它的子资源请求标 `Sec-Fetch-Site: cross-site`，脚本发起的 `fetch()` / XHR 还带 `Origin: null`。

宿主对插件路由有两类请求准入，都会拒绝这种请求：

- DSH Desktop 的能力头栅栏要求请求带 `x-dsh-desktop-renderer`，而这个头只注入给来自应用源的同源 frame。
- DSH 0.3/0.4 Web 宿主在进入插件路由前做统一请求准入：`dsh-host-webserver` 调用 `authorize()`，
  `dsh-client-connection` 的 `isTrustedApiRequest()` 拒绝 `Sec-Fetch-Site: cross-site`。
  这条与壳层形态无关：即使正确识别为原生浏览器、且只开一个 DSH，网页壁纸仍会 403、停在空画布。

旧 ADR-0005 的 D5 曾认为「只有带能力头栅栏的桌面壳才需要独立源，原生浏览器可以走应用源」。
这个前提已被 Web 宿主的事实推翻；把载荷可达性寄托在壳层探测上也不可靠。同时，旧版说
「场景壁纸仍走应用源」已不再描述现行实现——场景同样需要独立源，但理由是带宽而不是准入。

这一对真实张力是：**沙箱隔离**要保留，**宿主插件路由的请求准入**又不能为了不透明源而放开；
载荷又必须由宿主提供（只服务已枚举的壁纸目录，不能放开文件系统）。出路是让载荷不经过插件路由。

## Decision

**宿主自建并监听第二个 loopback HTTP 源**（`ensureMediaOrigin`），只服务壁纸载荷与既有诊断通道；
宿主侧的目录围栏继续保留。配套决定：

- **D1 —— 独立源只服务载荷**：它接 `/scene-files/` 载荷与兼容诊断通道，不把普通应用路由搬过去；
  媒体源不是应用源的后门。
- **D2 —— 两处挂载共用同一段处理逻辑**（`handleSceneFiles(req, res, mount)`）：应用源与媒体源
  的行为必须一致（目录围栏 / CORS / shim 与种子注入 / Range）；`mount` 只影响请求记录，不影响行为。
- **D3 —— 记录策略按挂载分型**：应用源逐请求全记；媒体源只记文档型请求与错误——
  网页壁纸子资源太多，全量记录会把诊断环冲掉。
- **D4 —— 媒体源地址只以访问器形式跨模块提供**：`mediaOrigin` 是作用域可变量，
  把 `port` / `base` 拷进 context 或闭包就是陈旧快照。对外只给函数（`mediaOriginBase()` /
  `mediaOriginInfo()`）。
- **D5 —— 起不来时不静默**：绑定失败会记住（不反复重试），诊断留痕 + 用户可见提示，并让客户端
  回落应用源，而不是给一张空白。回落应用源在启用请求准入的宿主上会 403；该失败必须保留可见。
- **D6 —— 网页壁纸入口与全部子资源无条件走独立媒体源**：`mediaOriginBase()` 不读取适配目标、
  能力头或 Electron UA；`webFieldsFor` 用该源拼 `webLiveSrc`。`adapterTarget` 只保留壳层材质、
  失焦暂停与面板行等语义，不再决定载荷源。
- **D7 —— 场景载荷同样按需走独立源**：理由是带宽，与适配形态无关；库里存在可实时渲染的场景时
  才懒启动，起不来才回落应用源。
- **D8 —— 按需、随机、可退出**：库里有可用网页壁纸或可实时渲染场景时才监听；监听 `127.0.0.1`
  的随机空闲端口；服务生命周期不阻止宿主优雅退出。
- **D9 —— 跨源许可是窄的，围栏不放松**：媒体源只为载荷服务，放行 `Range` 与必要头、`OPTIONS`；
  目录围栏仍在壁纸目录内解析目标，越界一律拒绝并留痕。
- **D10 —— 远程 HTTP 客户端是明确边界**：独立源只监听 loopback；远程页面把绝对 URL 剥成相对
  路径后仍走宿主应用源，DSH 0.3/0.4 的跨站准入会拒绝它。要让远程网页壁纸稳定工作，需要宿主
  提供可经代理访问的豁免或独立载荷入口；本决定不宣称覆盖它。

## Consequences

**收益**

- 网页壁纸在本地浏览器与桌面端都有可达载荷，宿主插件路由的准入约束不被削弱。
- 沙箱隔离与第三方 HTML 不沾宿主 origin 的边界保留（也是 ADR-0001 里网页壁纸复用渲染页骨架的前提）。
- 场景与网页共用同一套载荷处理、CORS、缓存与目录围栏，行为不再按适配形态分叉。
- 大场景包享有独立 loopback 源的带宽，不再与宿主插件路由的其余请求争道。

**代价（我们放弃了什么）**

- 多了一个**不在插件路由表中**的进程内监听口：多一份生命周期要管，读路由索引的人也容易漏掉它。
- 起不来时只能回落应用源，而应用源在严格宿主上可能 403；这条失败只能在诊断 / 提示中呈现。
- 请求记录必须分型（D3）；「为什么这张壁纸没加载」要在两个源之间判断。
- 跨模块必须坚持访问器（D4），否则会埋下陈旧端口 / 地址的静默 bug。
- 适配目标不再能作为「强制回应用源」的逃生口；媒体源自身的问题要靠诊断，而不是手选浏览器绕过。
- 远程 HTTP 访问仍未解决（D10），需要宿主侧配合。

## 重新考虑的触发线

- 宿主允许不透明源的同源插件路由请求（取消能力头与跨站准入，或给沙箱资源明确豁免）⇒
  网页壁纸不再需要第二源；若场景带宽问题也消失，可以删除独立源。
- 宿主提供可远程代理、且不经过插件路由准入的正式壁纸载荷通道 ⇒ 可以替换独立 loopback 源，
  并同时解决远程访问。
- 网页壁纸改为不需要严格沙箱（例如上游提供受控的同源执行环境）⇒ 可以重新评估单源路径。
- 媒体源成为其他功能的通用依赖 ⇒ 应提升为一等「载荷源」抽象，而不是继续在路由里分 `mount`。

## 参考

- 媒体源、失败记忆与访问器：`lib/media-origin.js`（`ensureMediaOrigin` / `mediaOriginBase` / `mediaOriginInfo`）
- 两处挂载共用的处理函数、目录围栏与 CORS：`lib/serve.js`（`handleSceneFiles`）
- 网页壁纸入口：`lib/inventory.js`（`webFieldsFor`）
- 载荷服务族与围栏不变量：`packages/media-bridge/lib/routes/scene-serve.js`
- 渲染路线与载荷挂载：`docs/adr/0001-webwallgl-in-tree-live-renderer.md`
- 旧版决策（历史）：[`docs/archive/adr/0005-media-loopback-origin.md`](../archive/adr/0005-media-loopback-origin.md)
