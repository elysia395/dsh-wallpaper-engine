# 变更记录（Changelog）

> **English**: [`en/CHANGELOG.md`](./en/CHANGELOG.md)（与本文同源：改一处请同步另一处）
>
> 本文件承接原先堆在 README 首页的**版本公告与功能清单**。门面（`../README.md` / `../README.en.md`）
> 只保留与版本无关的亮点；带版本号、issue 号、性能数字的内容一律记在这里。
>
> **当前发布版本：`v1.5.2`**（2026-12-04；v1.4.x 已归档为分卷）。
> **历史版本已分卷**：v1.4.x 及更早（v1.4.0 – v1.4.3、v1.3.0 – v1.3.3、v1.2.0、v1.1.0、v1.0.1、v0.x）已按
> minor 迁到 [`changelog/`](./changelog/)，索引见文末「旧版本（已分卷归档）」；本文件只保留 **v1.5.x**。
>
> **归档说明**：本仓库从 **v0.6.8** 起才有 git tag，更早的版本没有独立标签。早于 v0.6.8 的条目
> 按**原 README 原文的版本标注**归档；原文未标注小版本的条目放进区间桶，不臆造版本号。
> 完整逐提交历史见 GitHub Commits / Releases；升级前置条件见 [`UPGRADING.md`](./UPGRADING.md)。
> `test/verify-scene-live.mjs` 这一类判据条数**只记该条写作当时的实测总数**（如 466 / 465），不是现在的总数 —— 后续条目会往上加（现为 502）；照原文保留，好让它与当次提交对得上。

### 未发布（出厂预设换血：「浅色壁纸专用」顶替「可读优先」，2026-12-09）

- **新增：出厂预设「浅色壁纸专用」**（文件 id `factory-light-wallpaper`，顶替「可读优先」的位置，出厂仍是 8 套）。出厂预设里此前没有一份显式的浅色档：想要「浅色壁纸 + 浅色玻璃」只能自己存一份快照。这份从当前浅色玻璃配置烘焙出 **174 键完整快照**（与其余 8 套键集逐键相同），显式携带 `themeMode: "glass"` 与 `glassScheme: "light"` —— 套用即钉住浅色档，不参与 #520 的 `auto` 迁移；奶油白玻璃 `#fffdf8` + 暖棕主色 `#551200`，吉祥物指向内置 `deepseek`，不携带头像与 `theme` 段。
- **观感与排版**：壁纸填充一律 `cover`（`contain` 在宽高比不一致时会在上下留出空白带 —— 初版快照正是带进了本机的 `contain`）；壁纸模糊 0、玻璃雾化 5px、玻璃透明度 60%（奶油底更实、壁纸不发虚、几乎没有磨砂感）。排版是**第一套带具体值**的出厂预设：`themeSize.markdown-base: 15`（正文 14 → 15px）、`componentFonts` 正文 / 表格 / 代码块字重 600、代码块与终端 13px —— 其余 7 套这两个段都是 `{}`，所以这是它新增的一层用户可感知行为。
- **文字色按 #276 的 AA 门槛分两侧给**：浅色档把 tertiary / caption / dimmed 从 `#8c7a6b` / `#a0907f` / `#bfb2a2`（对奶油白玻璃 2.04–4.04:1）调深为 `#75614f` / `#7a6656` / `#7e6a59`（5.05–5.77:1）；深色档另给一组浅暖色 `#f3e8da` / `#d6c6b4` / `#c2b1a0` / `#bba998` / `#b0a091`（对深色面板 7.1–15.0:1）。`themeColors` 是**成对**注册给宿主 `overrideTokens({ light, dark })` 的（`themeDarkSeparate` 只决定面板能否单独编辑深色列），两侧同值会让「切回深色 / 跟随外观」后深字压在深底上（primary 实测 1.15–1.24:1）—— 那是 #520「浅字压奶油白」的反向。
- **删：「可读优先」**（`factory-readable`）。它和「重磨砂」是同一块白玻璃的两个档位 —— 184 个键里只差 12 个：`blur` 36 vs 24、`glassAlpha` 45 vs 40，以及设置窗 / 浮窗 / 左栏的透明度 55 vs 100、模糊 32 vs 60；玻璃色、保真度、强调色完全相同。而「可读优先」这个**目标名**所承诺的事，已被 #276 的全局可读性地板（AA 4.5:1）替所有预设兜住，它自身没有任何额外开关 —— 于是保留差异更大的一端（重磨砂 = 最重雾化），删掉中间档。用户侧：套过它的人设置不变；隐藏 / 删除过它的人只留一个墓碑文件，不影响其它预设。
- **改名：「翠色晨纱(beta新外观)」→「翠色晨纱」**。它早已不是 beta，括注只在 1.5.2 的更新公告里还有意义（那是发布记录，不改；下一版公告会重写）。预设文件的 `name`、面板词表与英文词条同步。
- **落地**：`FACTORY_PRESET_ORDER` 第 7 位由 `factory-readable` 换成 `factory-light-wallpaper`（`PRESET_RETURN_MAX` 由它的长度派生，无需手改）、面板中文词表、英文词条、`verify-perf-metrics` 的预设清单与 `verify-presets` 的顺序 / 吉祥物指向 / 类型档断言同步；**出厂套数仍是 8 套，清单行数仍是 16**。
- **判据**：`verify-readability` 的 F11 从「只判 light」扩成 **light / dark 两侧都判 4.5:1**（深色面板 `#14161a`，附负对照），把「浅色档预设忘了写深色列」这类漂移钉在 CI 上；`verify-presets` 另加一条「出厂预设填充一律钉 `cover`」的钉子与负对照（8 套全 `cover`，喂一个 `contain` 必须判红）。

### 未发布（#520 旧预设不再被钉成深色玻璃，2026-12-09）

- **修复：1.5.2 之前导出的预设被新版强制套成深色玻璃**。1.4.x 的玻璃只是叠在宿主浅/深令牌上的 CSS 层，预设本身不存主题；1.5.2 引入三态主题（默认 `glass`）后，旧预设缺 `themeMode` / `glassScheme`，被消毒通道补成「玻璃 + 深色」⇒ 浅色设计的预设变成**浅字压奶油白玻璃**，发白发灰，且发布版里没有恢复入口。复现与数据见 [#520](https://github.com/elysia395/dsh-wallpaper-engine/issues/520)。
- **机制**：`glassScheme` 扩为 `auto | dark | light`，`DEFAULTS.glassScheme` **仍是 `dark`**（现有用户与「重置」口径逐字节不变）。两条通道把「缺键」读作 `auto`：**v8 及更早、带版本号的存档**（`migrateSettings`，把 1.5.1 时期实际用过的浅色玻璃还回来）与**1.5.2 之前的预设**（`sanitizePresetValues`）；显式写过 dark / light 的一律不动，**没有存档 / 空壳档 ⇒ 保持 dark**（新用户仍是深色玻璃）。旧的完整快照语义（ADR-0011「整套采用或整套不动」）不变。
- **口径变化（取代 #514 的一半）**：本版起玻璃**允许跟随**——`auto` 读宿主内建偏好，宿主偏好是「跟随系统」时按系统外观，并由插件自己挂 `prefers-color-scheme` 媒体查询（宿主在 `preference` 是自定义 id 时不会 publish，这正是 #514 当时把「跟随系统」留作后续的原因）。#514 的**另一半**（「不建议用户主动搓浅色玻璃」）保留：控件不摆到台面，收进「外观 → 主题模式 → 高级」折叠并带可读性警示。
- **入口**：明暗档从「液态玻璃与圆角 → 高级与兼容」移到**外观 → 主题模式**卡内的「高级」折叠，三档为跟随外观 / 深色 / 浅色。原位置的「浅色玻璃（实验）」开关撤掉 —— 开关表达不了三种状态，而且「关」会被读成 dark。切档时文字阴影仍按「旧档记忆 → 新档默认/记忆」搬一次，搬家动作收进 `glassThemeApply`（只在真的换档时做）。
- **判据**：`verify-presets` 新增一条（缺键 ⇒ auto、显式档位原样、`DEFAULTS` 仍是 dark）；`verify-glass-theme` 新增两条 auto（宿主深色偏好 ⇒ 深色 id、浅色偏好 ⇒ 浅色 id）；`verify-settings-namespaces` 新增 v8 → v9 迁移判据；`test/tools/panel-harness.mjs` 的控件标签 golden 补「高级 / 玻璃明暗」。

### 未发布（玻璃主题浅色档，#514，2026-12-07）

- **新增：玻璃主题可以切浅色档（隐藏高级项，默认关）**。壁纸在台时，玻璃主题此前固定为「深色底 + 浅色字」（v1.5.2 的外观重构就是为了保证壁纸上的可读性），浅色玻璃没有入口。现在入口在 设置 → 外观 → 液态玻璃与圆角 → 高级与兼容 →「浅色玻璃（实验）」；浅 / 深主题下该页签本来就被锁，这一行还按 `themeMode === "glass"` 与主题服务是否可用再 gate 一次（非分段渲染路径与侧栏同样隐藏）。切到浅 / 深主题时这一行隐藏、取值保留，回到玻璃主题按原档恢复。
- **机制**：玻璃主题现在向宿主 `theme` 服务注册**两个** id —— `wallpaper-glass`（`colorScheme: dark`，历史默认）与 `wallpaper-glass-light`（`light`）；`glassScheme` 只回答「当前 setTheme 该落到哪个 id」。`register()` 同 id 二次注册会抛，所以两个 id 在 attach 时一次注册完、且必须早于 `theme/change` 订阅（register 自己会 publish 一次）。浅色档不是第三套配色：宿主按 `colorScheme` 摘掉 `body[data-ds-dark-theme]` 并换浅色令牌，样式表里既有的浅色基底与深色孪生自动接管 ⇒ **零 CSS 改动**。
- **文字阴影**：深 / 浅**分档记忆**（localStorage 键后缀 `:light`）。浅色玻璃是深字，首次进入默认关（深字叠黑色阴影会糊）；切档时把旧档的选择记下、按新档的默认 / 记忆恢复一次，避免从深色玻璃带着黑阴影切过去。
- **自愈**：`glassThemeReassert` 不再只看「模式是不是 glass」，还看「活动 id 是不是当前档的目标 id」⇒ 设置切了浅色、宿主还停在深色 id 时会拉回；`theme/change` 里「外部接管」的判据也从模式串改成**活动 id**（原写法 `"glass" !== "wallpaper-glass"` 恒成立，双 id 之后会把自己的一次切换误判成外部接管、多写一遍设置）。
- **兜底**：老配置缺 `glassScheme` ⇒ 默认 `dark`，观感逐字节不变；宿主没有 theme 服务（旧版宿主）时整行隐藏，不会给出一个点了没反应的开关。
- **本版不含「跟随系统」**：宿主在 `preference` 是自定义主题 id 时不会响应系统明暗切换（它的 `prefers-color-scheme` 监听只在 `preference === "system"` 时 publish），自动跟随需要插件自己挂媒体查询再切 id，留作后续。
- **落地**：`glassScheme` 进设置真源（`KINDS` / `DEFAULTS` / `RESET_MODULES.glass` / `RESET_TABS.appearance` / `SETTINGS_NAMESPACES.appearance`），8 套出厂预设各补 `"glassScheme": "dark"`，设置夹具按 `--intend host:glassScheme --intend client:glassScheme` 重录；`verify-glass-theme` 改成双 id 断言（注册两次 / 浅档 setTheme / dispose 两次），`verify-scene-live` 的侧栏自由变量表补 `onGlassScheme`。

### 未发布（#270 诊断：停顿归因、现场切片、多代轮转，2026-12-07）

- **新增：`live-guard` 的 stall 行带 `via=` 与 `attr=`，把「主线程被占」拆成可归因的两半（#270）**。`longtask` 的 `attribution[].containerType` 以前只取了 `duration` 就扔掉 —— 现在 `attr=iframe` 表示长任务落在场景 / 网页渲染页（帧循环被饿死），`attr=window` 表示落在宿主窗口（DOM / 玻璃 / React 提交），`via=heartbeat` 表示只有心跳迟到、没有 longtask 记录，`via=loaf` 表示来自 LoAF。45 天来这条 issue 卡的就是这一格：没有它，1.2 s+ 的停顿只能停在「共享渲染线程」这个定位上，分不出该往哪一侧修。
- **新增：LoAF（`long-animation-frame`）观察器**。比录 trace 省事：entry 直接给「哪个脚本 / 函数」（`fn=`）、`invoker` 与 style+layout 时长（`sl=`），不用装工具、不用开调试端口。与 longtask 在 1 s 内去重 —— 同一次停顿不会在档案里变两行。
- **改：页面隐藏 / 壁纸未播放时的停顿改为 record-only**（`stall=…ms record-only hidden=0 playing=1 glass=on`）。旧实现第一行就 `return`，仪表恰好在最该记的那一刻缺席（报告人 2026-12-01 指出）。只留证据：不降帧、不写 `liveGuardUntil`，节流与玻璃关同规格但计数分开。
- **改：诊断轮转从 1 代改为 3 代**（`http.jsonl` + `.1` + `.2`，目录硬上界 24 MB）。单代 8 MB 几小时就翻，冻结前后那几分钟会被下一批 `live-fps` 采样直接冲掉。
- **新增：进入一次 stall 时另存现场切片** `~/.dsh-wallpaper-engine/diag/stall-<ts>.jsonl`。写的是宿主环形缓冲里最近 400 行（含请求记录、渲染页告警、客户端上报），10 s 节流、最多保留 10 份 —— 冻结那一刻主线程什么都写不出来，能保住的是它倒下之前的上下文。同一毫秒撞名时文件名追加 `-<n>`，绝不覆盖前一份现场。
- **新增：宿主侧「客户端心跳沉默」检测**。整页冻结在档案里的形状是「什么都没写」，所以只能反过来记：`live-fps` 心跳若在上一条指示 `playing=1` 之后断流 ≥15 s（且 ≤5 min），下一条到达时先补一行 `client-silent gap=<ms>`。超过 5 分钟按关页 / 休眠 / 换壁纸处理，**不记** —— 宁愿漏也不要制造假现场。窗口门控在纯函数 `clientSilenceGap()` 里，判据可直接喂边界值。
- **判据**：`verify-host-diag` 新增 S1–S4（触发 / 节流 / 只认 stall 行 / 份数上界，各配一个变异体）与 B5（多代轮转，`.2` 丢弃、`.1`→`.2`、base→`.1`）；`verify-scene-live` 新增三条（`via=`/`attr=`、record-only 在降帧之前、LoAF）；`verify-logging` 新增 R6（沉默窗口的 15 s / 5 min 边界 + 两条负对照）。



> 本版包含一次较大的外观 / 玻璃重构和一轮安全加固；升级后设置入口与部分默认行为会变化，详见本节末尾「升级注意」。

**本版重点**

- **外观与玻璃**：按 Prismux 重做外观入口，玻璃成为独立主题；Beta 内圆角 + 六大主题基底；思考态大肥鱼默认开启（#455）。
- **安全加固**：不可信壁纸包不再能读宿主文件或夹带可执行文件，`application` 类型不再登记（#457）。
- **新功能**：对话区薄纱（#454）、助手回复气泡（#460 / #461）、第 8 套出厂预设（#465）。
- **修复**：右栏全屏误隐藏（#459 / #463）、轮播组脏 id（#462 / #464）、停用玻璃行残留（#466）。
- **更新公告**：哨兵升到 `1.5.2`，六条换成本版的外观 / 安全 / 气泡 / 薄纱 / 第 8 套预设。第 ① 条「外观焕新」下面挂一条**不编号的缩进强调行**（强调色 + 左侧色条，修饰类 `we-update-notice__callout--accent`）指路：套一下第 8 套出厂预设「翠色晨纱(beta新外观)」就能直接看到新外观；原来塞在第 ⑥ 条里的「第 8 套出厂预设」随之挪走，不再重复。强调色走内联 `var(--we-accent)` 而不写进样式表 —— 该令牌是全局 UI 牌，写进 `.we-update-notice*` 的规则体会被「浮层规则必须带玻璃锚点」的棘轮误判成釉层变量。

#### 出厂预设与认领门禁（#465）

- **新增：第 8 套出厂预设「翠色晨纱(beta新外观)」**（文件 id 仍是 `factory-author-new`）。来源是作者本机存下的快照 `preset-mx7hhcw8-cc1k.json`（原名「作者自用new」）——原样烘焙成随包预设 `lib/glass-presets/factory-author-new.json`：163 个设置键（缺键按 `DEFAULTS` 补齐）、字体段 + 内嵌立绘（`mascot-mx0528oeqkyb.png`，52×57 显示盒）。落地时按出厂规矩**把类型档勾满四档**（外观预设不得替用户收窄壁纸分类，见 `verify-presets` 的钉子），其余值逐键保留。面板名字加英文词条；出厂数量由 7 套升到 8 套，清单行数护栏 `PRESET_RETURN_MAX` 必须跟着 +1（否则用户层第 8 个预设会被静默截掉——本次实测踩到，已补注释钉住）。

- **修复：同步 `issue-claim-policy` 的启动失败（认领门禁，issue #458）**。GitHub 对公开仓库默认不再放行 `pull_request_target`，这条工作流从 2026-12-03 起在**启动阶段**就 `startup_failure`，一条 check run 都不产生 ⇒ PR 的 required check 永远缺席，所有 PR（含维护者自己的）都被挡成 BLOCKED。现在改成锚在 CI 工作流 `verify` 的完成事件（`workflow_run`）：仍由基仓库、默认分支的工作流与令牌执行，**绝不**检出或执行 PR 树里的代码；只有 `pull_request` 触发的 verify 才判定，fork PR 给空数组时按 head SHA 反查关联 PR；`workflow_dispatch` 保留为人工补跑入口。`verify-issue-claim-policy` 的守卫同步改写（并加一条"不许退回 `pull_request`"的负判据——fork PR 的令牌只读，`checks.create` 会 403），CONTRIBUTING 的部署边界说明同步更正。另补一层定时兜底（每 6 小时）：首次贡献者的 fork PR 在维护者批准 CI 前不会跑 `verify`，只改 PR 正文也不会重新触发判定 —— 没有兜底时这两类 PR 永远得不到「创建后解释并关闭」。

#### 修复：轮播组脏 id（#462 / #464）

- **修复：删除壁纸后，轮播编辑器里的「已选 N 个」比实际多（#462）**。轮播组存的是壁纸 id，删除壁纸时没回收，而编辑器直接数原始数组长度；被删的那张没有卡片可点，全不勾也会剩 1，保存还会把脏 id 写回配置。现在进入草稿（`startEditGroup`）、从播放列表导入（`importPlaylistIntoDraft`）与落盘（`saveEditingGroup`）三处都按「库存里是否还存在」对账并去重（只查存在性，不碰浏览筛选/隐藏），删除入口（移除自定义 / 真删）再把 id 从所有组与当前草稿里摘掉。轮播运行路径本来就走 `groupWallpapers()` 过滤，功能不受影响；本轮修的是数字与落盘卫生。

#### 修复：右栏全屏误隐藏对话列（#459 / #463）

- **修复：会话 A 的右栏全屏（文件预览 / editor）时切到会话 B，B 的整个对话列被隐藏（#459）**。根因是全屏判据用 `:has([data-sidebar-right-panel="fullscreen"][data-sidebar-right-open])` 做全域匹配——宿主把**每个已挂载会话**的右栏面板都留在 DOM 里（非当前会话只是被祖先 `hidden`），切走后旧会话那份仍带 `-open`，当前会话的 `[data-slot="main.conversation"]` 被一起 `visibility:hidden`。改为宿主 AppFrame 的 `data-rightbar-fullscreen`（整页只有一个 frame，只反映**当前会话**是否全屏）。判据 `verify-host-paint-scope` 的 H5 同步换锚点，负对照由「fullscreen 改 push」改为「属性名改错」。

#### 新增：助手回复气泡（#456 / #460 / #461）

- **新增：「扩展 → 助手回复气泡」模块（默认关，`assistantBubbleEnabled`）**。壁纸在台时，给助手回复的 markdown 根垫一层**随内容收缩**的气泡（半透明底 + 边框 + 阴影），亮色壁纸下的正文更好读。颜色跟随玻璃配色，非玻璃态回退宿主表面色（不硬编码深浅）；雾化可调（`assistantBubbleBlur`，0–60px，**默认 0 = 只垫底色不模糊**，合成开销最低）；只在有壁纸时生效，关闭即逐字节恢复。落点：`src/extensions/ext-assistant-bubble.js`（扩展岛）、`src/extensions/assistant-bubble-layer.js`（CSS 注入 + 两个 body 变量）、两个设置键与 `assistantBubble` 复位组；选择器按 #456 的实测形态（三层 `> * > * > * >` 绕过 `display: contents`，属性值不加引号，`div[class*=markdown]` 抗哈希）。七套出厂预设（当时为七套）与设置夹具同步；判据由 `verify-client`（扩展页六张卡 / order）与 `verify-scene-live`（模块并集 / 页签划分）覆盖。
- **参数补齐（同日）**：自定义背景色 + 色板、不透明度、背景雾化、圆角与左下角圆角、内边距（上下 / 左右）、最大宽度（0 = 跟随内容列）、边框、阴影 —— 默认值全在 `DEFAULTS.assistantBubble*`，且只在开关打开时参与绘制。

#### 外观与玻璃重构（#455）

- **改：玻璃主题按「深色底 + 白字 + 文字阴影」保证壁纸上的可读性**。玻璃主题以 `colorScheme: 'dark'` 注册（继承深色令牌），修复：关掉玻璃子包后仍可能被抢回玻璃主题——玻璃外观全部由该子包注入，行停用时主包会得到一个没有配方的透明底。现在主包新增 `glassComponentAvailable()`：apply / reassert / 启动恢复 / 胶囊点击都先看行状态，玻璃行没跑时不写宿主主题、回落到宿主浅/深偏好，并在外观「主题配色」给出说明。

修复：关掉 `fonts` 子包后「字体排版」页签是一片空白——现在没有登记节时显示一句占位说明（子包未启用/未加载）。

修复：关掉 mascot-avatar 子包后主页吉祥物仍挂着（立绘走该子包的 `/mascot` 路由，行关掉后路由整族消失 ⇒ 只剩一张破图 + 一个无内容的点击热区）。现在 RopeDock 跟组件行一起 gate、整只吉祥物与抽屉一起收；同时把「扩展」页签的整页 gate 收回到头像模块本身——它以前会连带隐藏 pet-link / fx / parallax 这些别的组件行的模块。

修复：浅/深主题下「对话区薄纱」滑杆失效——Prismux 对齐时加的一层固定舞台薄纱（rgba .84/.82 + `!important`）正好盖在 base.js 的 chatVeil 规则上，只有玻璃主题（选择器不匹配）还看得见滑杆效果。移除此固定层后薄纱重新只由滑杆控制（0 = 完全透出壁纸），基色按明暗主题固定（浅色 #f8fafc / 深色 #0e1118，不再取用户玻璃染色——否则浅色模式会被深色玻璃色染成黑纱）；同时把「对话区薄纱」从「播放 → 底色与遮罩」移到「外观 → 主题配色」，并在浅/深主题下隐藏「外观 → 玻璃圆角」整组配置（改为一句话说明）。

修复：浅/深模式下启动瞬间偶尔闪一帧透明玻璃——启动早期 `selection` 还是默认值 `themeMode: glass`（宿主设置尚未合并），`glassThemeReassert`、启动期的显式 `setTheme('wallpaper-glass')`、以及无主题服务时的 `data-we-theme-mode` 兜底都会按默认值抢先套玻璃；现在这三处都以 `hostLoaded` 为闸，宿主设置合并前不抢、不追平、不写属性。

修复：启动后侧栏壁纸列表只显示前 30 条、工坊下载的副本在卡片视图里看不到——虚拟窗口未测量时以前退化成"前 30 条 + 不放 spacer"，于是尾部条目既不渲染也没有滚动条；现在未测量时全量渲染（量完下一帧再收窄），并用回调 ref 在列表元素迟到时触发重测。

修复：重启后玻璃态掉回浅色——宿主只持久化 light/dark/system，`onReady` 的一次性补写若错过设置加载就没有第二次；现在 `applyEffects` 每次都会幂等自愈（设置仍是 glass 而快照不是玻璃时重新 `setTheme`），并在 `theme/change` 里区分「宿主 adopt 回退」与「用户点了原生外观行」：前者抢回玻璃，后者才让位。

文字阴影不再强制：**首次进入玻璃态时默认开启**，之后按「上次玻璃态里的选择」恢复（localStorage 记忆；在玻璃态里关掉或打开都会记住）；**离开玻璃态时把浅/深色恢复到进入前的值**，不会因为逛一圈玻璃而改掉原模式的设置。字体页的「文字阴影」开关全程可用，不再禁用。

- **删：「主题随壁纸」整套用户面**。玻璃成为独立主题后，"按壁纸自动切深/浅"与三态胶囊是同一件事的两种表达 ⇒ 移除面板开关、`themeFollow` 设置键、`onToggleThemeFollow` 处理器与 `themeFollowAttach` 接线；首装作者深色与预设主题段改走 `glassThemeSetHostPreference`。`src/theme-follow.js` 暂时保留（`themeFollowSchemeColorOf` / `themeFollowModeColorOf` 仍是画布兜底底色的取色来源，已无主题写入路径）；其守卫删掉了设置/面板/持久化/接线四组已失效的判据。出厂预设补齐 PR #455 新增的 7 个设置键（此前一直缺，`verify-presets` 在 PR 上是红的）。

- **改：思考态动图默认开启（总开关 `thinkingIndicatorEnabled`）**。关着时客户端不解析图标、不改文案、不挂 MutationObserver / 轮播定时器，已注入的节点在切换瞬间由 `disposeThinkingIndicatorRuntime` 全部撤除并还原 DSH 原生思考指示；卡片只留开关与「已关闭」说明。已导入的动图、尺寸与语录设置保留，重新打开即恢复。

- **改：「玻璃」不再是第三态主题模式，而是宿主 `theme` 服务里注册的独立主题（`wallpaper-glass`）**。`ctx.theme.register({ id, tokens })` 注册后 `setTheme('wallpaper-glass')`，胶囊显示改读 `getTheme().active`；订阅 `theme/change` 回写 `data-we-theme-mode`，DSH 外观被外部改动时把本地 `themeMode` 追平（不再抢回用户选择）。预设套用补显式 `setTheme`，卸载补 `unregister`。主题定义显式声明 `colorScheme: 'dark'`（缺它会退回未定义配色，整片面板变不透明浅底）；token 覆盖只保留静态安全的一条 `--dsw-alias-bg-base: transparent`（扁平值，不支持按明暗分档）；`bg-layer-*` 等表面 token 依赖用户滑杆，仍由 `glass-css.js` 按同一张配方表统一接管。

#### 对话区薄纱（#454）

- **新增：对话区薄纱（`chatVeil`，0–90%，默认 0 = 现状）**。参考 Prismux 的 non-glass veil：不在文字后面做描边、也不按需开关一块底，而是给「文字承载面」一层**常驻、可调**的主题底薄纱（消息滚动容器 `[data-conversation-scroll]` 与会话头 `header:has([data-conversation-tabs])` 的 `background-color`），壁纸只透出一部分；0 时权重为 0、逐字节维持现状。设置行在「播放 → 明暗与透明」，方向与壁纸透明度相反（那个让壁纸淡出，这个给文字一面底）。判据：`verify-readability` 新增 I1–I3；设置规范化夹具按 `host:chatVeil` / `client:chatVeil` 重录（有意的漂移）。

#### 安全加固（#457）

- **加固：不可信壁纸包不再能读宿主文件、夹带可执行文件或调用宿主接口（#457）**。
  - `project.json` 的 `file` / `preview` / `slides` / `preset.customdirectory` 全部走路径围栏：词法包含判定 + `lstat` / `realpath` 失败即拒绝；越界 `file` 整条丢弃，越界 `preview` 只丢预览，`slides` 逐条过滤，越界声明不再拿去探存在性。
  - 工坊包落盘**前**安检：可执行 / 系统脚本扩展名、非 `web` 包的 `.js`、`MZ` + `PE` 伪装、符号链接、`application` 类型一律拒绝；先安检后删旧目录，失败保留上一份完好副本。
  - `/upload` 校验首块 12–16 字节魔数（PNG / JPEG / WebP / GIF / MP4），伪装扩展名回 415 并清 `.tmp`。
  - 壁纸入口 HTML 的**顶层导航**下发 `Content-Security-Policy: sandbox allow-scripts; frame-ancestors 'none'`；iframe 装载路径不加（保持已验证的渲染链）。
  - 注入标记从固定字面量改成每进程随机；渲染页 `src` / `mediaBase` 只放行同源或本机回环；occlusion 桥补 `origin` 校验；macOS Keychain 改 `security -i` + stdin；Linux MPRIS / Spotify 封面走安全抓取器；缓存 ffmpeg 解析后按摘要复核；Windows junction 判定修正。
  - **行为变更**：`application` 类型壁纸不再被登记（对齐 WE 2.8.49 的下架策略）；本地残留会从清单里消失。

#### 修复：停用玻璃行后的残留（#466）

- **修复：停用玻璃组件行后，左栏 / 标题栏 / 内容面仍残留玻璃，只有刷新才回到原生（#466）**。`disposeGlassLayer` 撤的 6 个名字此前不在主包回收表里（`data-we-composer-native`、`data-we-titlebar-anchor`、`--we-mask-strength`、`--we-left-sidebar-fidelity`、`--we-hovercard-blur`、`--we-hovercard-alpha`）；现在补齐，并新增 `verify-glass-residue` 双向对账（teardown ⊆ 回收表、回收表 ⊆ teardown）。

#### 内部：拆分、去重与文档校正（#466）

- **内部：客户端 / 测试拆分、重复实现合并、文档与 ADR 校正（#466）**。`src/client.js` 的皮肤互操作 / 确认行 / 首帧门拆到独立模块；`download-manager` 的扫码登录族拆出；`verify-scene-live` 的 3.7k 行挂载台拆到 `test/tools/panel-harness.mjs`；测试假对象 / 目录重建 / 断言打点器收成共享实现；注释与 ADR 去掉失效引用与状态台账。用户不可见。

#### 升级注意

- **「主题随壁纸」移除**：旧配置中的该键不再生效；玻璃以独立主题 `wallpaper-glass` 注册，重启后由插件幂等恢复。
- **`application` 类型壁纸不再登记**：本地若还有这类残留，会从清单里消失。
- **外观入口锁定**：浅 / 深色模式下「玻璃圆角」「Beta」不可点；玻璃态下「对话区薄纱」锁定；Beta 开启后「主题模式」整卡封禁。参数都保留，切回对应状态即恢复。
- **思考态动图默认开启**（`thinkingIndicatorEnabled: true`）；助手回复气泡默认关；对话区薄纱默认 0。
- **Beta 依赖较新的 Electron / Chromium**（`color-mix`、`:has`、SVG `<mask>`）；旧宿主可能无法呈现内圆角 / 主题基底效果。

### v1.5.1（纯文案版：更新公告换血成工坊公告 · 插件描述补上创意工坊 · 公告字号缩小，2026-12-02）

> **本版没有功能代码变更**：运行时逻辑与 v1.5.0 逐字节相同，进包的只有更新公告、它的英文词条、公告样式与插件描述（`locale/*.json` / `plugin-detail.*.md`）。发它的原因：v1.5.0 发到 npm 时更新公告没跟上（哨兵仍是 1.4.1 的、正文还是 1.4.1 那版），**创意工坊 / Steam 扫码登录 / 壁纸来源标记三个大功能在公告里一条都没讲** —— 本版把公告补上。

- **改：更新公告换血成工坊公告（PR #452）**。标题改为「🎉 更新：创意工坊下载 · 壁纸可删 · 玻璃可调折角与追光」，六条正文重写：① 创意工坊下载（搜索 / 按类型 / 分级 / 风格筛选，一键下载到本地库）、② 下载的可以删（工坊下载 / 手工拷入 / 自定义上传两次确认后真删，WE 库只读）、③ 玻璃可调（圆角折角 + 鼠标追光 + 镜面高光滑杆，开层期间不再接管直角）、④ 部署与手机端（子路径部署不再全 404、远程 web 壁纸不再黑屏）、⑤ 更省资源（软渲染视频 15fps、Scene 暂停不再每秒拉预览）、⑥ 另修一批。`src/i18n/i18n-copy-ext.js` 的公告词条同步换英文。

- **改：更新公告整体缩小字号**。「条目随版本越来越多，16pt（≈21px）会把面板顶得很高」⇒ callout 从 16pt 降到 **11pt**（≈15px，仍略大于正文）、行高 1.5；正文 12 → 11.5px、标题 14 → 13px、提示 11 → 10.5px、配图说明 12.5 → 12px。pt 是绝对单位，不吃正文缩放也不会被宿主字号二次放大。

- **改：插件描述补上创意工坊**。`plugin-detail.zh.md` / `plugin-detail.en.md` 与 `locale/zh.json` / `locale/en.json` 的 `description` 加上「还能直接从 Steam 创意工坊下载壁纸」/ “plus Steam Workshop downloads”。

- **哨兵 `NOTICE_VERSION` 升到 `"1.5.1"`**（`src/client/update-notice.js`）。v1.5.0 包里的哨兵是 `"1.4.1"`，所以 v1.5.0 的用户点「知道了」写下去的值是 `"1.4.1"` —— 升到本版后新公告**会弹一次**（设计意图）。**以后每次改公告正文都必须再升这个值**，否则点过「知道了」的用户永远看不到新说明。

### v1.5.0（创意工坊浏览与下载 · Steam 扫码登录 · ACL 收紧落错对象（#437 同族）· 保存凭据不再改坏数据目录权限 · 删除壁纸（只删自己的）· 子路径部署与远程 web 壁纸 · 镜面高光强度 · 左栏玻璃不再误刷不透明 · 悬停卡唯一子 div · 深色孪生 · macOS 壁纸库 · 表格可读底 · 视频软渲染降档，2026-12-02）

- **新增：壁纸库能直接浏览并下载 Steam 创意工坊壁纸（#427）**。工坊页支持搜索、按类型（Scene / Video / Web / GIF）、分级、分类、风格筛选（组内并集、组间交集 —— Steam 原生只支持严格 AND，组内 OR 拆成多次查询再合并去重），看详情后一键下载到本地库，与 WE 本地壁纸共用一个库；下载器自动识别本机 DepotDownloader，没有就引导安装（直连 / 国内加速自动探测，装过一次会记住上次的通道）。宿主半边新增 `lib/workshop.js`（浏览页 SSR 抓取 + GetPublishedFileDetails 批量详情）、`lib/depotdl.js`（工具检测 / 安装 / 调用）、`lib/download-manager.js`（任务队列 / 进度 / 取消 / 重试）、`lib/routes/workshop.js`（一族端点，见 `docs/ROUTE-INDEX.md`）；判据 `test/verify-workshop.mjs`。

- **新增：Steam 扫码登录，登录一次之后下载免密（#433 / #436 / #439）**。扫码会话由 DepotDownloader 起、前端轮询状态；二维码生成失败 / 扫码取消 / 登录过期各有兜底，扫不出来可在终端窗口扫。凭据存 `<插件数据目录>/workshop-credentials.json`（POSIX 0600、Windows 走 ACL 只授权当前用户；密码不进子进程命令行，也不回传前端）；登录后账号栏不再同时显示「已登录」与「下载时会再次要求输入」。

- **新增：每条壁纸标出来源（工坊订阅 / 插件下载 / 本地 / 内置），删除只对插件自己的条目开放（#438 / #446）**。工坊下载、手工拷入的 WE 工程、自定义上传带 `own: true`，两次确认后真删（目录形态只接受 `up-dir-<单段名>`、必须是上传目录的直接子项、非符号链接、含 `project.json`）；WE 库里的壁纸只读，点删除只提示去 Wallpaper Engine 处理。判据 `test/verify-upload-remove.mjs`。

- **加固：#437 同族的三种「ACL 收紧落错对象」都被当场拒绝**。① `lockDownDir()` 先 `lstat`：目标若是符号链接 / junction 就直接跳过 —— `icacls` 与 `chmod` 默认作用于**链接目标**，用户把 `depotdl-home` 搬到别的盘时收紧的就是那个目录；② 建目录后再确认它真是目录（同名文件 / 指向文件的路径都会让 icacls 落到错对象）；③ `hardenCredentialFile()` 与 EPERM 自愈那条 `/grant:r` 只接受**普通文件**，路径若是目录就 warn 跳过 —— 不带 `(OI)(CI)` 的 `/inheritance:r` 正是 #437 的配方。判据：`verify-workshop` 新增一张调用点白名单（只允许 `homeDir()`，局部别名指向数据目录同样判红）+ 两条真机行为用例（junction 目标 ACL / 权限位逐字不变、目录被拒绝且 ACL 不变），均带负对照。

- **修：#270 的诊断盲区 —— 玻璃关掉时 `noteLiveStall` 一行都不记，「关玻璃做对照」必然假阴性**。旧实现第一行是 `if (liveGuardIsDisabled() || !liveGuardGlassOn() || !isEffectivelyPlaying()) return;`，于是 `live-guard` 那行诊断只在玻璃开着时出现：报告者拿到的 101 次 ≥1.2s 停顿**全部**是 `glass=on`，没法回答「关掉玻璃还有没有」。玻璃关 ≠ 没有卡顿 —— scene 渲染页与 UI 同线程，这笔账和 `backdrop-filter` 是两笔。现在拆两态：玻璃开 ⇒ 照旧开窗降帧；玻璃关 ⇒ 只记一行 `stall=<ms>ms glass=off`（**不降帧、不写 `liveGuardUntil`**），并按 `LIVE_GUARD_OFF_LOG_MS`（2s）节流、被并掉的用 `(+N)` 带出次数，免一次主线程风暴把诊断环形缓冲刷满（每行都是一个 `/diag` 请求）。判据：`verify-scene-live` 的 #270 两条 —— 一条钉「两态都留证据 + 节流」；一条钉顺序「玻璃关分支必须在 `liveGuardStep` 之前 return」，否则对照组仍会被降帧污染。

- **修：保存 Steam 凭据会把整个插件数据目录的权限改坏，表现为「已下载壁纸消失 + 下载工具未安装」（PR #437 引入，未发版）**。`persistCredentials()` 里调了 `lockDownDir(pluginDataDir())`，它对**数据目录根**执行 `icacls <dir> /inheritance:r /grant:r <user>:F`：根目录被改成「只有当前用户」，而且授权没带 `(OI)(CI)` ⇒ 根下的 `uploads` / `depotdownloader` / `cache` / `thumbs` … 全部失去继承来的访问权。宿主随后读自己的目录得到 `EPERM`：库存里一个 `up-*` 都不剩、下载工具被判「未安装」、上传写不进去 —— **文件本身没丢**。凭据文件本来就由 `hardenCredentialFile()` 做文件级收紧（`inheritance:r` + 仅当前用户），数据目录不需要、也不该被动；`lockDownDir()` 现在只用于 `depotdl-home` 这类专用私有目录，且授权改为 `(OI)(CI)F` 让子项可继承。判据：`verify-workshop` 新增「保存凭据不收紧数据目录 ACL」的行为用例（Windows 上真建子目录再写凭据）+ 源码面负对照。

- **新增：壁纸可以真删了，但只删插件自己的（工坊下载 / 手工拷入的 WE 工程 / 自定义上传）**。壁纸卡片 hover 出「删除」（**设置页壁纸库与侧边栏快捷面板两处都在**：列表行 / 卡片各一枚，工坊「已下载」条目也能就地删；确认/说明行是两处共用的一份标记）：库存里带 `own: true` 的条目（宿主对**存储位置目录**的标记）走两次确认后真删 —— 目录形态由 `POST /remove` 递归删，且只接受 `up-dir-<单段目录名>`、必须是上传目录的直接子项、不是符号链接、含 `project.json`（与 `enumerateUploadsP` 的登记条件同源）；缺一条即 400、盘上不动。**WE 库里的壁纸只读不碰**：点删除只弹一句「请到 Wallpaper Engine 里取消订阅或删除」，一个请求都不发。判据：`test/verify-upload-remove.mjs`（目录真删 / 越界 / 无主 / 缺 project.json / 单文件不回归）+ `verify-client` 的模态框标记 golden 重录（每张卡多一枚 `we-picker__card-del`）。

- **修：开启「左侧栏液态玻璃」后，部分窗口尺寸下左栏变成不透明板、不再透出壁纸**。旧实现按视口宽度兜底：`@media (max-width: 1100px)` 把左栏换成 92% 近不透明底，并顺手把**所有**玻璃底板的模糊显式关掉 —— 依据是「宿主窄窗会把侧栏收成 transform 抽屉」。实测当前桌面壳不是这样：窄视口只是把左栏收成 rail，用户手动展开时它仍是一列普通 grid 列（840px 展开态：列宽 280、祖先链里没有任何 transform / fixed / filter，底板 blur 正常）⇒ 840–1100px 这段窗口里左栏被误刷成不透明板，右侧栏的底板模糊也跟着一起被关掉。现在「近不透明兜底」的门控从**视口宽度**换成**运行时几何证据**：`glass-surfaces` 的 resolver 判出 `unsafe-root-geometry`（真抽屉 / 祖先裁剪 / fixed 覆盖层 —— 根级装饰叶采样不到载体内容）时才给这一列打 `data-we-left-sidebar-solid`，CSS 依此补 92% 可读底（#95 政策不变：文字绝不直接落在壁纸上）；几何恢复安全立刻摘掉标记、玻璃回来。`verify-glass-compositing` G12 改钉「不得再按宽度门控左栏 + 浅/深两主题的兜底都在」（含负对照），`verify-glass-runtime-browser` 改成「任意视口都是真模糊底板 + 几何不安全才出 92% 兜底、恢复即摘」。

- **修：DSH 交给反向代理挂在子路径下时，插件所有接口 404（#409）**。客户端把插件路由基址写死成站点根 `/wallpaper-engine`；反代剥掉前缀再转发后，浏览器发出的请求落到网关的站点根，拿回的是网关的 404 / 405 HTML 页 —— 设置页只说「宿主返回 404」，换成根路径访问又一切正常。现新增 `src/app-mount.js` 在运行时探测挂载前缀：已加载资源名（`<mount>/assets/…`、`<mount>/plugins/…`，全部一致才采信）→ `document.baseURI`（认 `/app/<应用>[/<子路径>]` 两级前缀与目录形态）→ 站点根；`apiUrl()` 统一补前缀且幂等，宿主清单里的 9 个资源 URL 字段（`preview` / `frameUrl` / `media` / `sceneVideo` / `sceneAudio` / `slidesUrl` / `liveFrame` / `propsUrl` / `webLiveSrc`）在入库时一次性归一化，渲染页 iframe、场景载荷基址、转码 URL 一并收口；子包 glass / pet-link 走的是主包注入的 `apiUrl`，随之生效。**探不出就按站点根、不猜** —— 根路径部署逐字节维持现状；探测错或探不到时用 `?we-app-mount=/app/Harness/dsh` 强制指定、`?we-app-mount=0` 强制回到站点根（畸形值一律忽略）。非 2xx 且响应是 HTML 页时，面板不再只说「宿主返回 {status}」，而是「响应不是插件的接口，检查 DSH 是否挂在子路径下」。`verify-api-client` 新增 ②b / ②b' / ②c，均带负对照。

- **修：手机等远程客户端打开 web 壁纸整块黑（#419）**。宿主给的 `webLiveSrc` 是宿主媒体源（独立 loopback 端口）的绝对 URL，非本机客户端打它就是打自己（`ERR_CONNECTION_REFUSED`）：症状是先闪出作者预览图、随后整块黑。场景分支早在 #129 就处理过这件事，web 分支没有。现在远程页面（页面自身在非本机 http(s)）把它剥成相对路径并补挂载前缀，由浏览器按代理 origin 解析回主端口；本机 / `dsh-app://` / 非 loopback 的绝对 URL 一律原样（带宽主路径不变），沙箱未放宽（仍 `allow-scripts` 不透明源）。顺带修两处降级：web 的 `previewUrl` 与场景同走 `?full=1`（不再垫一张糊图），live 不可用时按静态图建层、不再掉进裸 iframe 把封面 PNG 当文档加载。`verify-scene-live` 新增结构判据，并把三个纯函数抠进 vm 做行为用例（含「短路剥离分支 ⇒ 必须判红」的负对照）。

- **整理：删掉 `test/verify-video-canvas-fps.mjs` 里两个死变量（`FPS_CAP` / `FRAME_MS`）**。`no-unused-vars` 基线是 0 ⇒ **main 上的 `verify:static` 本来就是红的**（该门禁不在 `verify:all` 链上，所以 CI 一直绿）。

- **新增：玻璃表面的镜面高光（釉光）可单独调弱或关掉（#404）**。「玻璃 UI」新增「镜面高光」滑杆（`glassSheenStrength`，0–100，默认 100 = 现状）：0 时主块三档 `--we-panel-sheen-*`（左侧栏 / 标题栏 / 各面板）与右侧栏由透明度派生的 `--we-sidebar-sheen` 一起归零，只保留底与霜；100 与接线前逐值相同。滑杆值由 `glass-layer.js` 写成 `--we-sheen-scale`（0–1），`glass-css.js` 的主块三档与 `glass.js` 的侧栏写入点乘同一个系数；旧配置与七套出厂预设缺键时按 100 处理。`verify-glass-surfaces` 新增 ㉘ 组（两条通道 + 负对照）。

- **修：深色主题 + 软件渲染时输入卡与仓库抽屉被刷成 92% 纯白（#398）**。软件光栅回退（`body[data-we-glass-fallback]`）里这两条近不透明配方只写了浅色一支，深色主题下取到 `--we-surface-tint-light`（#ffffff）⇒ 输入卡 `[data-composer-card]::before` 与 `.we-repo-panel` 变成 92% 白板，和周围的深色面板不是一种材质。现按本块既有写法各补一条深色孪生（多一层 `[data-ds-dark-theme]`，只换 `--we-surface-tint-dark`，配方逐字相同）；`verify-softrender` 新增 E6（每条读 `--we-surface-tint-light` 的回退规则必须有同选择器的深色孪生）与 E6b 负对照（删掉输入卡那条孪生必须被判出）。纯 CSS，刷新页面生效。
- **修：悬停卡玻璃不再误涂多子元素对话框的每个直接子 div**。`[role="dialog"] > div` 只应命中宿主 HoverCard 的唯一卡片 div；写成裸 `> div` 时，宿主「本轮用量」面板（`title` / `titleRule` 两个 div）和第三方弹层（标题 / 摘要 / 影响清单等多个 div）会各涂一层底、渐变与霜，出现多条不同色色带。现改为 `> div:only-of-type`，正常档与无霜回退档同步；`verify-glass-surfaces` 新增 ㉗ 组（两条规则 + 负对照）。纯 CSS，刷新页面生效。

- **新增：macOS 上也能选 WallpaperMachine 的壁纸（#394）**。WallpaperMachine 把 Steam 工作坊壁纸下到 `~/Library/Application Support/WallpaperMachine/Library/<id>/`，结构与 Steam 的 `content/431960/<id>/` 同构，所以直接接成额外的扫描根：签名与枚举仍走同一套推导，清单字段形状不变；目录不存在时自动跳过，Windows / Linux 不受影响。`DSH_WE_WALLPAPER_MACHINE_LIBRARY` 可覆盖库路径（多个用逗号或分号分隔，只认绝对路径）。宿主 `/inventory` 新增 `wallpaperMachineRoots`（按磁盘实测的库根数）：**只有本机真的有这个库**时客户端才每 30 秒静默刷新一次清单（不亮 loading、清单没变不重渲染），Steam 用户保持手动刷新；连续失败 3 次退避约 3 分钟。`verify-wallpaper-scan` 新增 W1–W6（含两条负对照）。

- **新增：会话表格的玻璃可读底可以单独关掉（#384）**。「壁纸引擎 → 外观 → 玻璃 UI → 液态玻璃」挡新增「表格可读底」（`tableReadability`，默认开）：关掉后 `[data-chat-flow]` 与 `[data-vcp-rawhtml]` 的表格底面、表头灰带与单元格行线整组让回宿主，壁纸直接透过表格，思考块本身仍保持液态玻璃。门是 body 上的 `data-we-table-readability`（与 `data-we-thinking-glass` 同批挂/摘，`disposeGlassLayer` 一并撤除并登记进 `GLASS_RESIDUE_ATTRS`）；缺这个键的旧配置与出厂七套预设默认仍开启，保留 #348 为复杂壁纸加的那层可读性底面。设置页与侧栏共用同一开关，切挡位或刷新后记住选择；`verify-readability` 新增 F2h 门控判据与负对照，`verify-client` 补开关写回与三挡往返。纯 CSS + 客户端设置，刷新页面生效。

- **修：软件渲染下视频壁纸的 canvas 绘制再压到 15fps，不再让整页跟着卡（#411）**。`edgeCompat` 腿（Edge 默认开）把 `<video>` 藏到屏外、改用 canvas 逐帧 `drawImage` 上屏，这一笔是纹理回读 + CPU 上传；#383 的 30fps 上限在软渲染（SwiftShader / llvmpipe / 无 WebGL）下仍吃满 CPU。现复用 `src/live-layer/probe.js` 的 `liveSoftRenderProbeNow()`（同一套判定、同一个 `?we-softrender=0` 逃生舱），命中时按自己的最小间隔压到 15fps，硬件路径逐值不变；有效帧率随源帧率取整（30 / 60 源 → 15fps，24p 源 → 12fps）。首次降档只打一条 `video-softrender-throttle` 诊断（带渲染器名），事后能确认是不是这一档生效。`verify-video-canvas-fps` 补 A7–A10（含两条负对照）。

- **改：渲染引擎 webwallgl 3.0.1 → 3.1.1（npm lock；本次只动仓库、不发包）**。上游 11-11 / 11-20 / 11-26 / 11-28 连发 3.0.2、3.0.3、3.1.0、3.1.1，运行时相关：严格沙箱下宿主贴图 / 视频帧改走 CORS 模式（上游 #25，对应本仓 #376）、`resolveMountConfig` 透传 `autoQuality` / `webSandbox`（#20 / #21）、`getLayer` 按名未命中改返回 null 并入 miss 预算（#19）、条件变体纹理不再整张作废、单张贴图失败隔离、效果 pass 顶点空间 y 向上与文字层墨水扩边（#22 / #23）、限帧下多条 rAF 同帧公平交付（#27）；渐显预览默认关，不进现有链路。**注意**：additive 效果层逐帧泛白（#413）的修复在上游 3.1.0 之后才并入 main（PR #28，@xiaxianyue233），随 **3.1.1（11-28 发布）** 落地，本次一并升上去 —— 对应本仓 #413「部分 Scene 壁纸右侧大面积泛白」。验证：`verify-package-files` 全绿、`verify-scene-live` 812 条通过（1 条环境跳过）；`compat-harness-live` 属 CI 专用（真实 harness + 网络），本地在隔离 HOME 探针处被沙箱挡住，未进入安装闭包。


### 旧版本（已分卷归档）

> v1.4.x 及更早的版本按 minor 分卷存放；分卷正文文字未改（只搬家，未改写）；相对链接已按分卷目录重定基准，链接目标不变。

- [v1.4.x（v1.4.0 – v1.4.3）](./changelog/v1.4.md)
- [v1.3.x（v1.3.0 – v1.3.3）](./changelog/v1.3.md)
- [v1.2.0](./changelog/v1.2.md)
- [v1.1.0](./changelog/v1.1.md)
- [v1.0.1（里程碑）](./changelog/v1.0.md)
- [v0.x（v0.7.8 及更早）](./changelog/v0.x.md)
