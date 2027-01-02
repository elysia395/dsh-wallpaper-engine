+# ADR-0020: 网页壁纸载荷无条件走独立媒体源（Web wallpaper payloads always use the dedicated media origin）

- **Date**: 2027-01-02
- **Status**: Accepted
- **Deciders**: YV3507
- **Amends**: ADR-0005

> 实现见 `lib/media-origin.js` 的 `mediaOriginBase` / `ensureMediaOrigin` 与 `lib/inventory.js` 的
> `webFieldsFor`。本文只记为什么放弃 ADR-0005 D5 的适配器门控。

## Context

ADR-0005 的 D5 把「网页壁纸是否需要独立媒体源」交给适配目标判定，理由是：只有带能力头栅栏的
桌面壳才会拒绝沙箱 iframe 对插件路由的请求，原生浏览器没有这层栅栏，可以继续走应用源。

DSH 0.3.0/0.4.0 的 Web 宿主改变了这个前提：`dsh-host-webserver` 在进入插件路由前统一调用
`authorize()`，`dsh-client-connection` 的 `isTrustedApiRequest()` 会把 `Sec-Fetch-Site: cross-site`
的请求直接拒绝为 403。网页壁纸必须跑在 `sandbox="allow-scripts"` 的不透明源里，浏览器给它的入口
和子资源打的正是这个值。于是即使被正确识别成原生浏览器、且只开一个 DSH，网页壁纸也会停在空画布：
入口 HTML 可能加载成功，但脚本与素材被 403；插件还会因 iframe `load` 事件误判首帧成功。

对照宿主的原始处理循环：0.2.2 的 `dsh-host-webserver` 在插件路由处直接调用 responder，未经过这层
统一准入；0.3.0/0.4.0 会在调用前执行 `authorize`。0.2.2 的 `dsh-client-connection` 虽然也有
cross-site 判断，但其插件路由没有接入；因此同一张隔离后的网页壁纸在 0.2.2 正常、0.3.0/0.4.0 返回
403。结果与同时打开的 DSH 数量无关。

`adapterTarget` 仍用于壳层材质、失焦暂停和面板行等桌面/浏览器差异；它不再决定网页壁纸载荷从哪个
源出去。

## Decision

**D1 —— 网页壁纸入口与全部子资源无条件走宿主自建的独立 loopback 媒体源。** `mediaOriginBase()`
不再读取 `adapterTarget`、能力头或 Electron UA；`webFieldsFor` 继续用该源拼 `webLiveSrc`。只有媒体源
绑定失败时才回落应用源相对路径（此时在带请求准入的宿主上会 403，诊断保留该失败）。

**D2 —— 媒体源仍按需懒启动。** 库里存在网页壁纸或可实时渲染的场景时才监听；场景走
`ensureSceneMediaOrigin()` 的理由仍是带宽（与适配形态无关）。

**D3 —— 适配目标只保留壳层与界面语义。** 面板说明与状态行不再声称「原生浏览器 ⇒ 应用源」；手选
浏览器与检测到栅栏不再被描述为网页壁纸必然 403。`adapterCaps().fence` 只作为观测元数据保留。

**D4 —— 远程 HTTP 客户端不在本决定的覆盖范围。** 独立源只监听 loopback；远程页面把绝对 URL 剥成
相对路径后仍走宿主应用源，DSH 0.3/0.4 的跨站准入会拒绝它。要让远程网页壁纸也稳定工作，需要宿主
提供可经代理访问的豁免或独立载荷入口，这是另一个决定。

## Consequences

**收益**

- 网页壁纸的本地浏览器与桌面端共享同一条已验证的载荷路径，不再用「宿主形态猜对了没有」决定能否
  出画面。
- 多开、手动切换适配目标、原生浏览器访问都不再触发 403 黑屏；排查路径从两个源收敛到真正出问题的
  那个源。
- 保留了沙箱、目录围栏、CORS 与独立 loopback 的隔离边界。

**代价（我们放弃了什么）**

- 原生浏览器访问也会常驻一个额外的 loopback 监听（和场景壁纸原本就需要的那个相同），多一份生命
  周期管理。
- 适配目标不再能作为「强制回应用源」的逃生口；遇到媒体源自身问题的宿主只能靠诊断定位，而不是手选
  浏览器。
- 远程 HTTP 访问的网页壁纸仍受宿主准入限制，需要宿主侧配合；不能靠本机媒体源解决。

## 重新考虑的触发线

- 宿主允许不透明源的同源插件路由请求（取消能力头与跨站准入，或给沙箱资源明确豁免）⇒ 可以回到
  零额外监听的单源路径。
- 宿主提供一套可远程代理、且不经过插件路由准入的正式壁纸载荷通道 ⇒ 可以替换独立 loopback 源，并
  同时解决远程访问。
- 媒体源成为其他功能的通用依赖 ⇒ 应提升为一等「载荷源」抽象，而不是继续在 inventory 里拼 URL。

## 参考

- 媒体源与无条件门控：`lib/media-origin.js`（`mediaOriginBase` / `ensureMediaOrigin`）
- 网页壁纸入口：`lib/inventory.js`（`webFieldsFor`）
- 原决定：`docs/adr/0005-media-loopback-origin.md`
