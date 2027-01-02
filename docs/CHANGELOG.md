# 变更记录（Changelog）

> **English**: [`en/CHANGELOG.md`](./en/CHANGELOG.md)（与本文同源：改一处请同步另一处）
>
> 本文件承接原先堆在 README 首页的**版本公告与功能清单**。门面（`../README.md` / `../README.en.md`）
> 只保留与版本无关的亮点；带版本号、issue 号、性能数字的内容一律记在这里。
>
> **当前发布版本：`v1.5.6`**（2026-12-26；v1.4.x 已归档为分卷）。
> **历史版本已分卷**：v1.4.x 及更早（v1.4.0 – v1.4.3、v1.3.0 – v1.3.3、v1.2.0、v1.1.0、v1.0.1、v0.x）已按
> minor 迁到 [`changelog/`](./changelog/)，索引见文末「旧版本（已分卷归档）」；本文件只保留 **v1.5.x**。
>
> **归档说明**：本仓库从 **v0.6.8** 起才有 git tag，更早的版本没有独立标签。早于 v0.6.8 的条目
> 按**原 README 原文的版本标注**归档；原文未标注小版本的条目放进区间桶，不臆造版本号。
> 完整逐提交历史见 GitHub Commits / Releases；升级前置条件见 [`UPGRADING.md`](./UPGRADING.md)。
> `test/verify-scene-live.mjs` 这一类判据条数**只记该条写作当时的实测总数**（如 466 / 465），不是现在的总数；当前总数以脚本输出为准，旧条目照原文保留，好让它与当次提交对得上。

### 未发布

- 新增「鲸跃开机动画」（设置 / 侧栏「扩展 → 鲸跃开机动画」）：启动时以四款 Canvas 样式之一播放 DSH 蓝鲸跃起动画，支持缩略图、预览、切换样式，点击画面或按 Esc 跳过。**默认关闭（显式 opt-in）**：升级用户与缺少新键的旧存档不会被自动开启，打开开关后才在启动时播放；该偏好不随外观或整机预设导入/导出。关闭「启动时播放」时不再自动播放，样式、缩略图与预览按钮一并隐藏，重新开启后恢复；停用 `wallpaper-engine-boot-animation` 行或卸载后播放层、设置卡片与素材路由一并撤销。
- 修复季节、灵宠和玻璃在登录失效后反复请求登录页的问题（#654）。限流时遵守 `Retry-After`，临时故障时逐步延长重试间隔。DSH NEXT 配合本地网关实测，三个接口遇到登录重定向后均停止轮询，没有追加登录页请求。
- 修复「环境」会话面板只有半透明底色、缺少背景模糊的问题（#651、#657）。在 DSH NEXT 中验证了悬浮和停靠两种布局，面板投影和定位保持不变。
- 大肥鱼思考语录随元旦、春节氛围切换（#653）。Windows 空闲探测改为主动授权，关闭后立即退出常驻 PowerShell（#650、#655）。已在 DSH NEXT 验证节日切换、计时后缀和探针启停，完整守卫通过。

### v1.5.6（皮肤主题共存 · 设置窗遮罩细控 · WebWallGL 3.5.1 与场景加载失败恢复 · 设置体验整理，2026-12-26）

> 本版收口 1.5.5 之后的修复与体验整理：第三方皮肤在台上时不再争抢主题，设置窗遮罩可单独控制模糊，升级 WebWallGL 3.5.1 修复场景渲染，并让加载失败改为自动重试而不落盘成持久超时；同时统一设置开关、默认值与内圆工作台的口径。需要知道的行为变化见 [`UPGRADING.md`](./UPGRADING.md) 的 1.5.6 一节。

- **更新公告**：哨兵升到 `1.5.6`，公告换成本版重点；万星致谢海报换回无圣诞帽版本，移除节日祝福与“首个版本”措辞，保留《万星之路》与 GitHub 求星入口。配图由 `assets/about/update-notice-10k-941x1671.png` 重新派生，随包路径不变。
- **皮肤主题共存（#632，默认开）**：第三方皮肤中心在台上时暂停本插件的主题模式、主题预设、主题基底与全局 UI 配色写入，退回接管前的宿主主题；皮肤离场或关闭「皮肤在台上时不接管主题」后按保存的选择恢复。暂停期「玻璃圆角」页签保持可达，用户 / 皮肤中心在暂停期间新选的主题不会被恢复操作覆盖。
- **设置窗遮罩独立控制（#629）**：新增「设置窗遮罩模糊」（默认关），显式开启后设置窗宿主遮罩才跟随全局雾化；原「遮罩浓度」更名「设置窗遮罩浓度」，两路滑杆宽度与提示统一。页面遮挡降帧移到「播放与节能」；内圆工作台有意只保留「其他区域玻璃」及统一外框门。
- **WebWallGL 3.5.1（#633）**：修复 3.5.0 的 MDL 阴影 shader 在 Windows 上导致的 Puppet 场景初始化失败 / 上下文丢失；阴影改为惰性编译并在失败时回退无阴影，恢复 SceneScript 的完全信任 / 隔离运行 / 关闭三档。真实 Windows DSH 重载后场景首帧已恢复。
- **场景加载失败自动恢复（#631）**：渲染页的装配 / 加载失败不再被误记成持久首帧超时；重试前会刷新库存，媒体源换端口后能重建到新地址，切壁纸、重开开关或新一轮调度会让旧计时器与迟到响应失效，DSH 重启后不再被旧失败记忆压住。
- **默认值、开关与重置**：`liveShellBlurYield` 新用户默认改为关（显式存 `true` 保留）；布尔设置默认值统一到一个来源，开关对齐受控 `role=switch`；全局重置明确为「重置预设设置」，只重置随预设导入导出的设置。
- **设置窗透明项解耦并归位**：「透明设置窗底色」只去掉设置窗自身的玻璃底色，不再把宿主遮罩清零。原「设置窗遮罩浓度」更名「弹窗遮罩浓度」并补副标题「弹出如设置窗等弹窗时的背后黑灰色遮罩」，仍留在「高级与兼容」，且实际控制所有宿主弹窗遮罩。「透明设置卡片」「透明设置窗底色」「设置窗遮罩模糊」迁入「外观 → 玻璃圆角 → 区域玻璃 → 其他区域玻璃 → 设置窗」：跟随与自定义都显示，自定义态再叠加设置窗自己的透明度 / 雾化；关闭态隐藏「透明设置窗底色」，仍独立生效的「透明设置卡片」「设置窗遮罩模糊」继续显示；侧边栏单区也完整接线。设置键、默认值与旧配置保持兼容。此前开启过该开关的用户会重新看到宿主遮罩；如需遮罩也透明，请把「弹窗遮罩浓度」调到 0 并保持「设置窗遮罩模糊」关闭。
- **兼容与版本**：`webwallgl` 精确锁定 `3.5.1`；移除过时的 `@deepseek-ai/dsh-client-runtime` peer 声明，修复 DSH 0.3 桌面端更新被拒；根包与 9 个子包锁步到 `1.5.6`。

#### 修复：完全信任下 SceneScript 未执行时不再误称「已关闭未执行」（2026-12-26）

- **原因**：WebWallGL 的 `scripts disabled: skipped N` 汇总的是未装载 / 未执行的脚本段数；`trust=trusted` 下脚本解析失败（现场：`object script 'myLayer.visible' 失败: scene is not defined @line 2`）或引擎暂不支持同样会计入。此前 `liveScriptNoticeText` 只看 `skipped > 0`，一律提示去改「完全信任 / 隔离运行」，与用户已选的信任档矛盾。
- **修复**：提示按 `__wpStats.script().trust` 分支：`off` 保留原指路；`trusted` 说明当前已是完全信任、不是信任档关闭导致，可能是解析失败或引擎暂不支持并查看诊断；`isolated` 说明隔离运行仍有限制，只在来源可信时建议改用完全信任；未知档提示确认信任档。
- **验证**：`verify-scene-live` 用渲染页真实诊断序列 `script trust: trusted` + 脚本失败 + `scripts disabled: skipped 1` 驱动 `__wpStats.script()`，断言不再是“已关闭未执行”；同时覆盖 `off / isolated / 未知信任档` 与 `skipped=0` 负例。中英文词条同步。

#### 修复：手动重试、皮肤主题恢复与右滑抽屉标题（#631 / #634 / #635，2026-12-26）

- 场景或网页壁纸加载失败后，切走再选回来即可重试。过期的库存响应不会再覆盖新地址或重建已恢复的画面。
- 皮肤接管期间，系统自动切换明暗会保留原先的玻璃主题选择。用户主动改选的主题仍会生效。使用浅色或深色时，关闭共存后也能从「玻璃圆角」重新开启。
- 右滑抽屉将名称和播放状态放在居中首行，长标题自动省略。轮播、主题与设置交互回归通过，Chrome 端到端测试同时验证了抽屉、官方侧栏和设置页布局。
- 兼容测试已适配 Windows 新建用户目录和新版 DSH 的组件样式路径，修正了侧栏与设置窗口玻璃效果的误报。发布包在 DSH 0.3.0-rc.4、0.4.0-alpha.1 上均通过安装与启动验证，两个版本的页面检查在正常和回退模式下均通过。

#### 优化：统一设置窗遮罩浓度滑杆的宽度与提示（#629，2026-12-25）

- **布局**：分段模式「高级与兼容」里的「设置窗遮罩浓度」直接挂在 `.we-pmx-flat-row` 下，之前没有宽度规则，滑杆只按固有宽度缩短、未与其他滑杆对齐；现在该行里的直接 `SliderRow` 统一 `width: 100%; min-width: 0` 撑满整行，轨道与右侧数值胶囊同普通滑杆一致。旧完整路径和非分段外观页不受影响。
- **提示**：分段版补齐与旧路径相同的 tooltip，说明 100 = 宿主原值、0 = 完全不遮，只改遮罩深浅，不影响玻璃模糊。
- **回归**：`verify-settings-yield` 锁定扁平高级行滑杆的撑满 / 可收缩规则，并检查两路渲染都保留同一个浓度 / 模糊范围提示。

#### 修复：皮肤共存开关可达性、暂停期主题选择保留与设置窗遮罩优先级（#632 / #629 审阅修订，2026-12-25）

- **开关可达性**：皮肤在台上且 `skinThemeCoexist` 开启时，「玻璃圆角」页签不再因宿主已退回浅/深色或保存的 `themeMode` 为浅/深色而锁定，用户可进入「高级与兼容」关闭共存开关；非暂停状态仍按原规则锁定。
- **暂停期外部选择**：主题层记录暂停后宿主活动主题基线，区分本插件 release 自己写的回退与用户 / 皮肤中心真正新选的 `light` / `dark`。暂停期真实外部切换会追平 `themeMode` 并取消“离场后强制恢复旧主题”；之后设置回显或皮肤离场不会再把用户选择抢回插件保存值。
- **设置窗遮罩优先级**：旧 `liveShellBlurYield` 的遮罩降霜规则排除 `settingsMaskBlur=on`，两个开关同时开启时显式的「设置窗遮罩模糊」优先并沿用全局雾化；旧性能开关仍摘底板与设置窗自身 `::before` 模糊，其他降霜行为不变。
- **回归**：`verify-glass-theme` 增加暂停期外部主题选择 / 设置回显 / 离场恢复动态场景；`verify-client` 的共存检查补充暂停时页签可达（含宿主快照与保存值均为浅/深色的情况）；`verify-settings-yield` / `verify-glass-runtime` 更新遮罩规则断言并锁定两项同时开启时的优先级。

#### 新增：皮肤在台上时不接管主题，可与皮肤中心共存（#632，2026-12-25）

- **开关**：外观 → 玻璃圆角 → 区域玻璃 → 高级与兼容新增「皮肤在台上时不接管主题」（`skinThemeCoexist`，**默认开**；提示「与dsh-client-ui-skin-center共存，其设置为无皮肤时保持原样」；8 套出厂预设同值，进外观命名空间 / 主题模块重置 / 外观页重置）。
- **行为**：检测到第三方皮肤中心的 `html[data-dsh-skin]`（或既有皮肤让路态）且开关开着时，暂停渲染与写入主题模式、主题预设、主题基底和全局 UI 配色；主动撤掉 `data-we-theme-mode`、`data-we-ui-color`、`--we-accent*`、`--we-ui-*` 及接管提示，并停止调用宿主 `theme` 服务。若本插件此前接管了宿主主题，退回接管前的内建偏好（light / dark / system）；皮肤离场或关闭开关后按用户保存的主题选择重新接管。暂停期不写 `setTheme`、不跑主题自愈，也保留已保存的设置值。
- **边界**：只在皮肤标记在台上或让路态期间生效；无第三方皮肤时开关默认开也完全走原来的主题写入路径，不改变外观。既有皮肤让路仍会清壁纸层、摘玻璃门控；本开关只让主题层共存，不改壁纸与玻璃让路、字体、音轨或其它设置。
- **验证**：`verify-glass-theme` 用假宿主主题服务覆盖暂停退回原偏好 / 不显式写入 / 关开关与皮肤离场恢复；`verify-client` 动态验证无皮肤原样、皮肤在台上隐藏三个主题入口并清旧令牌、关闭开关恢复和皮肤离场恢复，并检查默认值、命名空间与全部出厂预设；设置 golden 只重录 `host.skinThemeCoexist` / `client.skinThemeCoexist`。

#### 修复：升级 WebWallGL 3.5.1，修复 MDL 阴影 shader 崩溃并恢复 SceneScript 信任档（#633，2026-12-25）

- **原因**：`webwallgl 3.5.0` 把无条件编译的阴影采样（`sampler2DShadow` + 9-tap PCF）编进了基础 MDL 片元 shader。当前 Windows 运行实例的 1.5.5 场景 `3655429099` 在旧版可 1 秒出首帧，升级后却在 Puppet 初始化时报 `MDL 着色器链接失败（骨数已降到 24）` → WebGL context lost，随后旧看护才记成首帧超时。已向上游提交 [oneincase/webwallgl#39](https://github.com/oneincase/webwallgl/issues/39)。
- **上游修复**：`3.5.1`（`e26f8cf`）将 `MDL_FRAG` 还原为 3.4.0 的无阴影基准，新增仅在阴影实际活跃时惰性编译的 `MDL_SHADOW_FRAG`（highp + 3×3 循环、后置 discard）；阴影 shader 失败时熔断回退无阴影 `MDL_FRAG`，上下文丢失后的受控恢复自动降级 `shadows: "off"`。同时保留真实 GLSL 阶段 / infoLog / contextLost，不再把片元失败误报成骨数 / 顶点 uniform 不足并机械减半。
- **本仓更新**：根 `package.json` 与 `package-lock.json` 从临时回退的精确 `3.4.0` 升级为精确 `3.5.1`（取代此前回退改动）；恢复「SceneScript 脚本」的完全信任 / 隔离运行 / 关闭三档控件，移除回退期的禁用逻辑和文案。渲染页保留 `scriptTrust` 接线与引擎 `ScriptTrustMode` 白名单对账。
- **验证**：`verify-scene-live` 检查依赖精确锁定 `3.5.1`、面板信任档重新启用、渲染页白名单与引擎 `ScriptTrustMode` 值域一致；另对 3.5.1 包内 `MDL_FRAG`（与工作版 3.4.0 的 4295 字节 shader 逐字节一致）、`MDL_SHADOW_FRAG` / `shaderStage` / `recoverDisableShadows` 等修复标记做了发布包核验；其余构建与文档契约按升级后依赖重跑。Windows 本机 DSH 重载到 3.5.1 后，场景 `3655429099` 于 2026-12-25 21:18:30 输出 `renderer started: 43 layers`、21:18:31 `first-frame-ok 1009ms`，随后多次 beat 为 `first=1 held=0 stall=0 fails=0`，该窗口内无 MDL 链接失败 / 上下文丢失 / 装配失败。其它 #633 场景与强制阴影失败回退分支尚未逐一实机复现。

#### 新增与优化：设置窗遮罩开关、播放性能项与内圆工作台整理（#629，2026-12-25）

- **设置窗遮罩模糊**：「玻璃圆角 → 区域玻璃 → 其他区域玻璃 → 高级与兼容」新增「设置窗遮罩模糊」开关（`settingsMaskBlur`，默认关）。关闭（默认）只摘设置窗打开期间的宿主遮罩模糊；显式打开后该遮罩跟随全局「雾化」。两种状态都不改全局 `--we-blur`、遮罩深浅或设置窗自己的独立雾化；关窗后其他宿主浮层照旧使用全局雾化。
- **同名相邻控件**：原「遮罩浓度」改名为「设置窗遮罩浓度」，明确它调的是设置窗遮罩深浅；两路「高级与兼容」均排在「设置窗遮罩模糊」之后。
- **播放与节能**：「按页面遮挡自动降低场景帧率」不再属于暂停条件，从「暂停条件」折叠内提取到「播放与节能」父卡的分隔线之后，与右栏 / 底板降模糊等性能开关同级；运行时仍受自动暂停总开关管辖。
- **内圆工作台**：内圆模式整块不再显示「工作台分区独立玻璃」，其下属的「全部跟随全局」、「窗口外框」和「右侧栏」一并隐藏；只保留「其他区域玻璃」的通用分区卡。此时「其他区域玻璃」标题成为分组首项，隐藏它原本用于分隔上方工作台卡片的上边线与上内距，保留父级分组的顶部分割线，避免两条线叠在一起。窗口外框仍按统一开关处理：内圆下左右两侧（`leftSidebarGlass` 与 `titlebarGlass`）都开启才算开启；从外圆继承的“仅左侧栏开、标题栏关”混合态按默认关闭，不改写外圆偏好。
- **接线**：玻璃层按显式 `true` 写/摘稳定的 `body[data-we-settings-mask-blur="on"]` 门（没有门即默认不模糊），浅 / 深色非玻璃态、开屏扣留、皮肤让路与组件 dispose 都不残留；CSS 在设置窗让路态且无偏好门时把 `--dsw-mask-blur` 设为 `none`，不依赖宿主构建哈希类名。设置键登记进 `DEFAULTS` / `KINDS` / 玻璃模块复位 / 外观页签复位 / 外观命名空间，8 套出厂预设同步默认值。
- **验证**：`verify-settings-yield` 覆盖 schema、CSS 默认摘模糊与显式门、运行时清理、两路面板接线、顺序与内圆只渲染其他区域玻璃；`verify-glass-surfaces` 执行真实玻璃层验证默认关闭 / 显式模糊偏好与内圆窗口外框双侧门，并有意重录 `beta-corners` 行为快照（内圆混合态少挂 `data-we-left-sidebar` / `-follow`）；`verify-client` 实际渲染并操作遮罩开关、检查标签顺序，并确认内圆模式无工作台标题、全部跟随全局、窗口外框、右侧栏且仍有其他区域玻璃；`verify-auto-pause-policy` 钉住页面遮挡降帧不在暂停条件折叠内。设置 golden 只重录 `host.settingsMaskBlur` / `client.settingsMaskBlur`，`TOKEN-CONTRACT.md` 按生成器重算。

#### 修复：实时渲染把加载失败误记成首帧超时，DSH 重启后仍被旧失败记忆压住（2026-12-25）

- **问题**：现场里设置变更触发 live 层重建后，渲染页在 18:06:21 已明确报 `scene.pkg 加载失败（Failed to fetch）`，但场景看护只认网页的加载错误，拖到 18:07:09 才判 `timeout`；累计载荷账本里的历史完成量又让它落进持久失败记忆。旧层当时还拿着 `127.0.0.1:54654`，媒体源已随宿主切换端口。重启 DSH 后失败记忆仍在，live 继续被禁；重开「场景实时渲染」清掉记忆、用新端口才恢复，并出现过加载失败后的 WebWallGL 时钟兜底页。
- **修复**：渲染页把装配错误暴露到 `getState().loadError`（成功换源即清），场景与网页看护都在下一拍读取；显式 `load` 失败只记会话内软失败并走有上限的自动重试，不再落盘成 `timeout`。每次软失败重试前等待 `loadInventory({silent:true})` 刷新库存，且 `inventorySignature` 纳入 `sceneMediaBase`，宿主媒体源换端口后能真正重建到新地址。重试计时器带 `wid` 归属：软失败壁纸切走后，当前壁纸的新失败会取消旧计时器并重排自己的 45s。库存刷新最多等 10s；挂起、报错或被更新的请求抢占时保留软失败、不消耗重试额度，再排下一轮。每轮重试与库存等待还带 generation：显式重开开关或新一轮调度会作废旧 10s 超时与迟到 Promise，旧响应不能把同一壁纸的新软失败误当自己的而提前清掉重建。轮换准备链的 staging 渲染页同样读 `loadError`，立即回退并刷新库存、不记准备期超时。首帧超时文案不再写死“15 秒”（实际预算按包体放大）；诊断构建号升到 `d9`，首次加载会一次性作废旧 `d8` 断言下的失败记忆。
- **验证**：`rotation-prepared-leak-smoke` 新增 D2–D6 行为场景（下一拍降级且不落盘；切壁纸后 45s 计时器归当前壁纸；库存等待超时/报错/晚到与最终成功；轮换准备期立即回退并刷新媒体源；重开开关后同壁纸再失败，旧库存响应不得清新失败或提前重建）；`verify-scene-live` 扩充渲染页 `loadError` 生命周期与场景看护接线判据。

#### 重构：分清新装作者预设、设置回退基线与受控开关（2026-12-25）

- **默认值真源**：布尔键统一为 `bool`，缺键 / 非布尔输入只回退 `DEFAULTS`；`KINDS` 不再用 `boolTrue` / `boolFalse` 暗存第二份默认。消费端改为只读规范化后的显式布尔值，移除面板 / 运行时里“缺键默认开”的 `!== false` 回退。
- **UI 开关**：设置开关对齐 DSH 上游 `Switch` 的受控语义，改为 `button[type=button][role=switch][aria-checked]`，回调直接传下一态 boolean，视觉状态与辅助技术共读 `aria-checked`。多选筛选与壁纸属性里的原生 checkbox 保持不变。
- **首装主题补写**：`applyPreset()` 透传预设声明的 `assets.theme.preference`；主题服务未就绪时首装只补写这个值，不再在首装代码里硬编码 `dark`，也不会在套用失败时提前改宿主主题。
- **口径与文档**：全局重置的按钮、提示与确认改为“重置预设设置”，明确只重置随预设导入导出的设置，不会重新套用新装作者预设，也不会改动壁纸选择、播放模式、电池策略、工坊下载设置及导入的图片与字体集；新增 ADR-0019，写清预设 settings 段键的新装值来自作者预设、预设排除键新装仍取 `DEFAULTS`，以及缺键回退 / 重置基线与消费端显式布尔的边界；开发指南补充新键是否进预设的判定步骤。同步修正左栏开关、内容分级、`liveShellBlurYield` 的旧默认文案与“主题随壁纸”下线后的文档 / 注释残留，并逐处清理设置、玻璃、视差、字体与扩展源码里与 `DEFAULTS` / 作者预设不符的默认值注释。

#### 修复：`liveShellBlurYield` 改为新用户默认关，避免打开设置窗时默认摘掉雾化（#625，2026-12-25）

- **默认值**：`liveShellBlurYield` 的 `DEFAULTS` 从开改为关，8 套出厂预设同步；新装用户打开设置窗时不再默认摘掉遮罩 / 设置窗磨砂，内圆实时播放也保持原磨砂；用户在「播放 → 播放与节能」显式打开后仍可按在播态降霜省 GPU。显式存过 `true` 的老配置保持 true，不迁移；缺键的旧存档按 `DEFAULTS=false` 回退。
- **接线与预设**：播放页开关读 `sel.liveShellBlurYield === true`；玻璃层的 `weShellBlurYields` 与 `settingsYieldBlur` 都只在显式 true 时挂 `data-we-shell-blur-yield` 门。8 套出厂预设（含首装 `firstRunAdopt` 套用的 `factory-author`）同步改为 false，避免新用户被首装预设设回 true。
- **验证**：`verify-glass-runtime` / `verify-glass-surfaces` / `verify-settings-yield` 的默认断言同步改为“缺省在播也不摘门，显式 true 才摘”；设置 golden 只重录 `host.liveShellBlurYield` / `client.liveShellBlurYield`（host 15 / client 18 用例）。

#### 修复：DSH 0.3 桌面端更新不再被已移除的 `dsh-client-runtime` peer 拒绝（#627，2026-12-25）

- **问题**：根 `package.json` 仍把 DSH 0.3 起已不再提供的 `@deepseek-ai/dsh-client-runtime` 声明为 peer（虽然标了 optional）；桌面端插件管理器的安装前检查不读 optional，更新被 `incompatible-missing-packages` 拒绝。
- **修复**：从根 `peerDependencies` / `peerDependenciesMeta` 与 lockfile 移除该过时声明；运行期不使用该包，`engines.dsh` 和 `dsh.client.inject` 均不变。同步更新 peer 基线守卫与中英文排障文档。

### v1.5.5（DSH 0.4 兼容 · 电池省电三态 · 季节氛围与屋檐灵宠 · 工坊下载增强 · WebWallGL 3.5，2026-12-24）

> 本版收口 1.5.4 之后的合并改动：兼容最新 DSH 0.4，补上电池省电降档，新增季节氛围与屋檐像素灵宠，重整播放 / 自动暂停 / 设置页的省电与默认值，并把 WebWallGL 引擎升级到 3.5.0。需要知道的行为变化见 [`UPGRADING.md`](./UPGRADING.md) 的 1.5.5 一节。

- **更新公告**：在项目收获一万颗 GitHub 星标后的首个版本，送上圣诞海报和感谢，邀请大家[体验《万星之路》](https://elysia395-github-io.pages.dev/we-10k/)。已验证配图、外链与中英文布局。

**完整更新蓝图（v1.5.4 → v1.5.5，48 个已合入 PR）**

- **平台与兼容（#558 / #559 / #611）**：新纳入 DSH 0.1 线（自 `0.1.0-rc.2` 起；抽查到 `0.1.7-rc.2`，`0.1.3-alpha.2` 的 `fs-ext` 构建未验成）与 DSH 0.4（`^0.4.0-alpha.1`）；Cordis peer 接受 `4.2.2-alpha.3`，0.5 仍拒绝。最终支持 0.1–0.4 各线及各自 React 版本。0.4 上修复首装 `ThemeRuntime.adopt()` 回拉玻璃主题耗尽自愈预算的问题；0.4 真机 surfaces 16/16、live tarball 38/38、pages 29/29。
- **WebWallGL 与场景画面（#567 / #563 / #601）**：`webwallgl` 从 1.5.4 的 `^3.2.0` 经 3.3.0 升到 **3.5.0**。3.3.0 让文字内容 / 字号热更新生效；3.4.0 带透视相机弧度与滚转修复、默认关闭的 FSR 3.1 Beta、动画末帧 / 脚本大小写 / HLSL / 向量 `pow` 修复；3.5.0 修静音场景 BGM 占用音频设备，并带脚本信任 Worker 沙箱、阴影图集与 3D 合成贴图等上游改动。本仓适配 3.5 的 ESM 拆包：shim 沿包内静态相对 import/export 找 `chunks/`，限制在包目录内。新增 `sceneAntiAliasing`（off / fxaa / msaa2 / msaa4，默认 off；`__wp.setAntiAliasing` 热更不重建场景、保留自动画质结果；HDR 或驱动不支持 MSAA 时回退 FXAA 并回报 requested/effective/fallback）；Web 壁纸 iframe 隐藏原生滚动条。3.5.0 同时把公共入口的 `scriptTrust` 默认值改为 `off`；本插件兼容优先：新增每壁纸 `sceneScriptTrust`（缺键 = trusted；可按壁纸显式覆盖为 isolated 或 off）并在建场时显式传 `scriptTrust`，升级后的脚本行为与旧版一致（详见下节与 UPGRADING）。
- **播放模式与显式自动暂停（#583 / #597）**：新增 `playbackMode`（`background` 默认 / `interactive`）；默认背景模式不挂窗口鼠标监听、不注入 `pushPointer`、不轮询 `/audio-spectrum`、不启系统音频采集，内置 BGM / 模拟频谱 / Now Playing（1Hz）保留；交互模式恢复鼠标与音频反应，热切并通知宿主重启采集后端。自动暂停新增 `autoPauseEnabled` 总开关与 `pauseOnIdle` / `pauseOnSettings` / `pauseOnCovered` 条件（默认全开，另保留 `pauseOnHidden` 1200ms 防抖与 `pauseOnBlur` 能力门控）；总开关关闭后所有自动暂停失效，手动暂停与启动暂停仍生效。BGM、软渲染暂停与 Linux 遮挡投递统一跟随；`pauseOnBattery=pause` 仍受总门控，`saver` 不受。同时修复玻璃底色取色 pill 未接线并精简外观 / 字体 / 扩展页长说明。
- **页面遮挡、设置热路径与按模型头像（#616 / #617 / #618 / #621 / #619）**：#616 收口内圆玻璃四角与插件页主画窗，并合并过渡期重复测量；#617 降低设置页、库存、帧缓存空目录回收、库虚拟滚动与头像批处理的重复开销。新增默认关闭的 `pageOcclusionEnabled` 可选性能开关：只在显式开启后采集页面内不透明侧栏、底栏、对话框，按遮挡面积降低场景实时渲染帧率，几乎全屏遮挡时暂停；与 Linux X11 的 `pauseOnCovered` 独立、同受 `autoPauseEnabled` 总管辖，默认不扫描页面、不挂面板观察器；#621 让仅启用页面遮挡时不再依赖桌面窗口快照接口。按模型区分助手头像（#619）同样默认关闭：在扩展页按需读取模型目录，同一 `<provider>/<model>` 跨会话共用图片，新消息首次识别模型时固定头像，旧消息保持原头像；支持导入裁切、替换、复用、恢复全局与按当前引用集合回收，模型键不限制为路径字符集，兼容 DSH 0.4 的 `remote.models.catalog()`。
- **电源、能耗与视频可靠性（#566 / #586 / #588 / #600 / #612 / #572 / #610）**：新增两个降负载开关：`liveGlassBlurYield`（默认关，仅外圆右侧栏装饰叶在真实播放时摘霜）与 `liveShellBlurYield`（默认开，内圆实时播放与设置窗让路时摘到底板 / 遮罩 / 设置窗模糊）；`#588` 把设置窗降霜从内圆门分出。`/idle` 分别读取 AC / DC 熄屏阈值，当前供电为「永不」时不再误用电池 240s；空闲唤醒立刻清状态并作废在途响应，第一下点击不再被翻成用户暂停。`pauseOnBattery` 扩为 off / pause / saver 三态：旧布尔迁移，`saver` 只把 live 目标热压到 ≤30 fps，不暂停、不改持久化帧率、不转码，双路降帧取 min，保活 iframe 也按 `__wp` 记账恢复。视频看门狗（#572）在连续 3s 无进展时 `load()` 同管线恢复播放位置，5s / 15s 退避、最多 3 次、稳定 15s 清零；耗尽后（#610）回写未播放并在提示位给出原因，点播放重开一轮，同时把 `currentTime` 进展门槛收紧到 50ms、`NETWORK_IDLE` 贴缓冲末端也交给看门狗。
- **壁纸库、属性与上传（#549 / #568 / #573）**：壁纸属性面板新增「从 WE 预设加载」下拉，只读读取 WE `config.json` 的命名预设并写入插件自己的 `userProps`（重名区分、多配置回退、文本输入刷新；无预设或换壁纸途中不渲染）。单文件上限新增 512MB（默认）/ 1GB / 4GB / 16GB 四档，超限库存不再可播 / 可选但不删文件；大文件档停用整片抽帧转码并撤销在途转码、`fpsCap` 保留待切回恢复。壁纸库性能：未测量先补占位、离屏只画骨架、缩略图缓存与库存对齐并默认全库预热、动画事件 500ms 合并并按玻璃面过滤、watch tick 日志改为变化 + 5s 聚合、inventory 签名命中即短路。
- **创意工坊下载、登录与封面（#579 / #580 / #584 / #596 / #606 / #607）**：下载队列修并发槽泄漏（宽限 7s 归还）、新增 20min 总时长（Guard 顺延）、跨 chunk 行缓冲、瞬态失败重试 2 次、活跃同 item 去重、原子 staging / backup 安装与 EBUSY 重试回滚、同卷 rename / 跨卷 copy；新增清空终态路由，侧栏也能管理任务并滚动，终态清除不改本地壁纸，轮询补去重 / 序号 / 8s 超时 / 失败提示。新增下载排队位次、阶段、耗时、已下字节 / 估算速率（DD 进度行 + 有界扫描）、停滞与重试计数、running/maxConcurrent；Windows 环境变量补全；高级设置增并发 1–4（默认 2）、最多下载 0/4/8/12/16（默认 0）、cellId 与隐藏任务列表开关，并提供 WinINET 代理提示。新增账密登录（密码只走 stdin，支持邮箱 / 手机 / 验证码 Guard 2FA，与扫码互斥，登录路径统一唯一 loginid）并修复侧栏重开不刷新。封面：官方 `images.steamusercontent.com` 仍做 DNS 解析但允许本地代理的回环 / RFC1918 / IPv6 ULA，link-local 等仍拒；修复 HTML 实体解码、凭据覆盖后孤儿清理顺序；卡片显示 `subscriptions` 订阅数并加无障碍标签；目录扫描扩到 16 层 / 20000 项、截断放弃估算，停滞提示阈值 45s。
- **外观、玻璃与对话界面（#544 / #552 / #561 / #566 / #569 / #575 / #581 / #582 / #586 / #587 / #588 / #589 / #590 / #591 / #592 / #593 / #594 / #608）**：#569 把外观子页统一为主题配色 → 字体排版 → 玻璃圆角 → Beta，主题改为浅色 / 深色 / 外圆 / 内圆四态，内外圆共用玻璃圆角页，Beta 收纳灵宠 / 季节 / 透镜，思考态动图解锁尺寸并折叠高级项。#544 把消息热路径 `:has()` 全部换成运行时 `data-we-*` 镜像，最新 CSS 规则从 16 条降到 0；#552 侧栏圆角改三栏示意图与四角热点；#561 把底部硬裁切改为在输入框顶沿按元素 `mask-image` 渐隐、保住上方气泡 `backdrop-filter`、随消息变更并在滚动 / emit 时仅排 rAF，新增默认开启的 `chatBottomClip` 开关；#608 只开玻璃无壁纸也挂裁切；#587 设置窗打开时暂停裁切。#566 修壁纸与 Catppuccin 等外部主题互抢死循环（外部主题视为接管，仅对宿主内建 light/dark 自愈且 10s 最多3次）；#575 透明设置窗切到其它设置页仍生效；#581 顶部任务横幅与输入框「+」跟随玻璃并入软件回退门；#582 右侧栏二级菜单改底部 2px 下划线；#586 去掉内圆主画窗圆角裁剪、补非工作区主列兜底、内圆设置窗与设置页也生效；#589 内圆主题基底纹路（花瓣 / 渐变 / 斜纹）也铺进设置对话框 `::before`；#590 外圆「跟随」侧栏复用主对话框底色与釉光，并豁免 root `isolation:isolate`；#591 左栏边框改内阴影沿圆角走；#592 全透明偏好仅在壁纸激活时生效、内圆右栏全屏零挖孔、无主画窗页面仍保留外壳玻璃；#593 最终把 `ropeShown` / `sidebarUiEnabled` 默认改为 true（覆盖 #574 的临时默认 false），作者预设遮罩 0.5→0.4、亮度 85→90；#594 内圆底部工作台并入单层玻璃并逐帧跟随开合；#569/#574 同时把聊天吉祥物迁入扩展页首、存储位置归到系统「存储与资源路径」、季节摆件改左键双击。
- **季节、屋檐灵宠与发布包变化（#569 / #593 / #574）**：新增两个独立子包 `composer-mascots`（12 位 AI 品牌像素伴宠、品牌矢量 SVG、3 列选择器、10 态 FSM、基础 / 季节双图集、HiDPI Canvas，跟随当前模型与工作中 / 等待审阅 / 输入 / 空闲状态；左键摸头与 GitHub Star 五连击，右键 / Shift+F10 打开右侧栏）与 `seasonal`（按东 / 西时区与南北半球识别二十四节气、农历、中西节日；屋檐粒子堆积 / 压缩爆发 / 低功耗遮挡暂停；ContextMeter 真实占用驱动堆料与试看；角霜、冰针、积雪、节日角花、可交互道具；与灵宠双向协作并按需加载释放）。发布包集合由 v1.5.4 的 8 个子包变为 9 个：**移除旧 `pet-link`**，新增 `composer-mascots` / `seasonal`；主包与 9 个子包共 10 个 tarball。
- **安全、诊断与内务（#547 / #572 / #584 / #576 / #548 / #559）**：#572 把全仓审计确认的 103 条 High 与 21 条 Medium 问题实质修入（宿主下载隔离、token secret、路径围栏、子进程 / 转码、字体迁移、媒体桥生命周期、客户端竞态和门禁等），并新增上述原生视频看门狗；#584 补软件回退排除、凭据孤儿清理时序、官方封面主机 DNS 边界和订阅数语义。#547 为视频 / 静态壁纸等所有类型补 60s `beat` 沉默通道（90s–10min，hidden=0），整段沉默只记一次并区分 tab-hidden，`client-silent` 加 `via=beat|live-fps`，`tools/trace-freeze.mjs` 随 npm 包发布。其余为文档 / 可维护性：#548 插件详情改双内核口径、#559 校准 DSH 0.1 前置与实测范围、#558 清掉源码注释与文档里过时的 issue / 日期 / 迁移叙述并适配 0.1、#576 抽出设置页共享 UI 原语并把 12 段验证迁到 `test/tools/*`（零行为变化）。

#### 修复：WebWallGL 3.5 的 SceneScript 默认关闭导致动态内容停更——兼容优先默认 trusted（#615 评审 / 维护者决定，2026-12-24）

- **问题**：WebWallGL 3.5.0 的公共入口把 `scriptTrust` 默认值改为 `off`。本仓此前建场未传该参数，升级后依赖脚本的动态文字 / 交互退回静态快照，首帧与帧率正常、CI 也未拦住。
- **策略（兼容优先）**：新增每壁纸 `sceneScriptTrust: { [wallpaperId]: 'off' | 'isolated' | 'trusted' }`，**缺键 = `trusted`** —— WebWallGL 3.5 的引擎默认是 off，本插件建场时显式传 `trusted`，升级后动态文字 / 交互与旧版一致（维护者在 #615 评审后决定兼容优先；若再出现安全问题就直接禁用脚本）。用户仍可在「播放 → 实时渲染 → 渲染高级参数 → SceneScript 脚本」按壁纸覆盖：**完全信任（兼容优先，默认）** 主线程执行、与 WE 一致，但脚本拥有与渲染页相同的权限，只对来源可信的壁纸开启；**隔离运行（实验）** 为受限 Worker 沙箱（当前有兼容性缺口：动态文字字号、指针状态、`thisScene.getLayer` / `registerAudioBuffers` 等）；**关闭（仅静态画面）** 不执行脚本。任何模式失败时引擎保留已渲染的静态画面，并在诊断与面板提示（跳过 N 段 / 隔离失败）。该键不随外观 / 整机预设导入导出。
- **接线与重置**：渲染页 URL 对场景**总是**追加 `scriptTrust=`（默认 trusted / 可选 isolated / off），渲染页按白名单解析并把 `scriptTrust` 显式传给 `createScene`（缺省 / 未知回落 `trusted`，与旧版一致）；该档进 `layerWantKey`（createScene 只在建场读一次，切换需重建该壁纸的渲染页），探测 / 预热的 selection 副本同带 `sceneScriptTrust`，避免领养后按引擎默认 off 跑。该键归 `core` 命名空间，列入 `PRESET_EXCLUDED_KEYS` 与 `RESET_TABS_EXCLUDED`（按壁纸选择，不是全局参数）。
- **验证**：`verify-scene-live` 新增 #615 判据：缺省显式传 `trusted`、三档 / 未知值的行为与引擎 `ScriptTrustMode` 值域现算对账、每壁纸查找（缺键 = trusted）、URL / wantKey / 预热副本接线、逐条消毒（含显式 off）与默认空表、脚本诊断 → 面板提示；设置规范化 golden 重录 `host.sceneScriptTrust` / `client.sceneScriptTrust`（默认 `{}`），`panel-harness` 补「SceneScript 脚本」控件标签。升级须知、双语 CHANGELOG 与 UI 词表同步。

#### 修复：SceneScript 信任映射超过 512 条时被静默截断（#622，2026-12-24）

- **问题**：`readScriptTrustMap` 的 512 条独立上限会在保存成功（HTTP 200 / `ok: true`）后静默丢掉枚举末尾的记录；缺键按兼容优先回落 `trusted`，被丢掉的显式 `off` / `isolated` 就变成完全信任，界面与实际建场档位也会不一致。
- **修复**：移除这条独立条数上限（逐条合法性 / 键长校验保留）。映射条数只受设置写入体的 64 KiB 硬上限约束；超限由 `PUT /settings*` 返回 `413 { error: 'settings payload too large' }`，不再 200 后截断。
- **验证**：`verify-settings-namespaces` 新增 ⑫，走真实 `/settings/core` 路由覆盖 511 / 512 / 513 条的 PUT → GET 读回 → 重启路径再消毒（枚举末尾数字 ID 的显式档保留），以及修改已有记录、删旧增新、32 位数字 ID 枚举顺序与插入顺序不一致的场景。

#### 修复：补齐创意工坊直连下载可观测性、诊断落盘与网络参数配置（Issue #595；PR #596 / #606 / #607，2026-12-20–22）

- **P1 可观测性与诊断**：`lib/download-manager.js` 任务快照新增 `queuePos`、`stage`、`stageStartedAt`、`elapsedMs`、`downloadedBytes`、`speedBytesPerSec`、`stalled`、`retryCount`；「已下字节」按 DD stdout 的累计进度行（`{pct}%`，未压缩口径）换算为 workdir 文件总大小（一次性有界扫描，跳过 `.DepotDownloader`；DD 预分配后原地写入、目录体积不增长，故不做体积增量采样），`Depot … - Downloaded N bytes (M bytes uncompressed)` 收尾行取未压缩精确值，估算速率由相邻进度报告差分并在 3s 无新报告后归零，超过停滞阈值且不在 Guard 等待期时置位 `stalled`；新增 `meta()` 返回 `{ running, maxConcurrent, queued }`，`GET /workshop/downloads` 一并返回 `running` / `maxConcurrent`；`lib/routes/workshop.js` 与 `lib/index.js` 接入 `appendDiagLine`，落盘脱敏的 `/workshop/*` 请求耗时（高频轮询 10s 节流，正常 `/preview` 跳过）与任务状态/阶段迁移事件（不记录账号、密码或验证码）。
- **P2 Windows 环境与高级设置**：`isolatedEnv()` 补回 `SystemRoot`、`WINDIR`、`TEMP`、`TMP`；`lib/settings-schema.js` 新增不随外观预设导入导出的 `workshopMaxConcurrent`（1–4，默认 2）、`workshopMaxDownloads`（0/4/8/12/16，默认 0）、`workshopCellId`（留空自动），归 `core` 命名空间与壁纸库页签重置；`downloadManager` 经 `getOptions` 动态读取并在 `buildArgs()` 透传 `-max-downloads` / `-cellid`；`src/picker/workshop-view.js` 顶部账号条内新增默认折叠的「下载高级设置」与 WinINET 系统代理不生效提示，任务面板展示 `运行 r/m`、排队位次、细粒度阶段、耗时、字节数、估算速率与停滞警示。
- **侧栏创意工坊水合**：子档持久化在 localStorage 时，重新打开侧栏（或切回壁纸页）不会经过 `switchQpWallpaperSub` 点击路径；现在档位 effect 在工坊档真正可见时也走 `onEnterWorkshopView("quick")` 完整刷新工具/凭据状态、首屏搜索并可恢复轮询（点击路径不重复进入），不再停在「正在检查下载工具… / 未登录 Steam / 没有结果」。
- **账密登录 2FA 与任务面板开关（取自 #603 独有部分）**：新增账密登录会话 `POST /workshop/login/password/start|guard|cancel`、`GET /workshop/login/password/status`——密码只写 DD stdin 不进 argv，识别密码错/限流/订阅权限与 Steam Guard 验证码/邮箱码/手机确认，成功按当前 `passwordPolicy()` 保存凭据；与扫码会话互斥，账密/扫码/控制台三条 DD 登录路径补随机唯一 `-loginid`；登录面板「账号密码」页支持连接/验证中/手机确认/验证码回填/取消。`lib/settings-schema.js` 新增 `workshopShowTasks`（默认显示）：在「下载高级设置」内可关闭创意工坊「下载任务」面板回到旧版界面，关闭后只隐藏任务列表，Steam Guard 验证码输入区与手机确认提示保留、卡片进度不受影响。
- **验证**：`test/verify-workshop.mjs` 补回此前未 `await` 的下载源 `checkAsync` 并新增 P1/P2 宿主、路由诊断、DD 进度折算/速率与前端模型判据；`test/verify-scene-live.mjs` 同步侧栏夹具自由变量并新增「工坊档在屏上 ⇒ effect 触发完整水合」的正反判据；`test/fixtures/settings-sanitize-golden.json` 与 `docs/ROUTE-INDEX.md` 已同步。
- **巡检收尾**：`lib/download-manager.js` 将 `dirBytesBounded` 上限提高到 16 层 / 20000 条并在超限或读失败时返回 `null` 放弃折算（不以残缺总量造假速率，收尾精确字节仍生效，同轮次不重复扫盘），默认 `STALL_WARN_MS` 从 20s 放宽到 45s 降低非 TTY 单大文件静默期误提示，并清理 `resetAttemptState` 行尾注释排版；`test/verify-workshop.mjs` 补充超限截断回归用例。

#### 性能：新增播放模式，默认背景模式关闭指针注入与系统音频反应（PR #583 / Fixes #578，2026-12-19）

- **新设置与默认值**：「画面 → 播放与节能」新增「播放模式」（`playbackMode`，`background` / `interactive` 枚举，默认 `background`，归 `core` 命名空间与播放页签重置）。`background`（推荐）下客户端不挂窗口级鼠标监听、不向渲染页注入 `pushPointer`（视差 / 点击交互 / 跟随光标脚本静默），宿主也不采集系统音频：`/audio-spectrum` 恒 `running: false`、客户端不装音频桥、不启动采集子进程也不申请音频权限；场景 / 网页壁纸包内 BGM 与模拟频谱照常。切到 `interactive` 恢复指针注入与系统音频反应；Now Playing 元数据在背景模式下仍按 1Hz 轮询。
- **热切换与后端**：设置里切换立即生效（客户端装卸监听、重算媒体同步；`onPlaybackMode` 归一化非法值并 `syncLayers`，切回背景模式时等设置落盘后主动通知宿主 `/media-status`，即使暂停 / 隐藏也会停止采集）。宿主路由将播放模式与 `audioSource` / `mediaIntegration` / `DSH_WE_MEDIA_NO_AUDIO=1` 统一收进纯函数 `resolveMediaPolicy`；已有后端由门面 `setAudio` 透传 —— `supervisor.setAudio` 真正重启子进程（`--no-audio` + 不订阅 `spectrum`），`legacy.setAudio` 停 / 启采集进程并作废旧代次，均不影响 Now Playing。
- **预设与兼容**：`playbackMode` 不进 `PROFILE_PRESET_KEYS`（外观预设导入导出不带它），旧配置缺键或非法值一律按 `background`，不改 `SETTINGS_VERSION`，无配置迁移。
- **测试与文档**：`verify-scene-live` 增加背景 / 交互 / 动态切换的媒体同步行为、指针注入 VM 行为（含暂停 / 换帧 / 防误清 `liveFrameBytes` / 卸载）、`resolveMediaPolicy`、监督者与 legacy 假采集进程热切换、设置 schema 校验、预设不覆盖 `playbackMode`（正反判据）与 `onPlaybackMode` 接线检查；设置规范化 golden 重录 `host.playbackMode` / `client.playbackMode`（默认 `background`）；`panel-harness` 画面页签标签加入「播放模式」；中英文案、README 与 HOW-IT-WORKS 同步。

#### 修复：透明设置窗底色覆盖整个 DSH 设置窗（PR #575，2026-12-18）

- **问题与修复**：`glassSettingsWindowClear` 原先把效果绑在 `.we-picker[data-we-settings-window-clear]` 上（`[role="dialog"]:has(...)`），切到 DSH 其它设置页时 `.we-picker` 卸载，`data-we-settings-window-mask-clear` 镜像被清掉，透明底色与遮罩清零随即失灵。现在 `glass-hot-dom.js` 直接按 `selection.glassSettingsWindowClear` + 设置窗 `[data-slot="settings.section"]` DOM 现算 body 镜像标记；设置窗在壁纸引擎或任意其它设置页都保持透明，关闭设置窗或关闭开关才恢复。设置窗里 `.we-picker` 不再挂 `data-we-settings-window-clear`。
- **生命周期与验证**：设置窗开合走 childList 观察并定点重判 body；开关翻转走正常 `emit → syncGlassHotDom` 现算（不再需要观察 picker 属性）。`verify-glass-hot-path` 覆盖「`.we-picker` 卸载后标记保留 / 其它设置页无 picker 重开也恢复 / 关窗或关开关即撤」，`verify-client` 的设置窗规则静态契约同步去掉 `.we-picker` 门控；设置页提示文案改为「对整个设置窗生效（切到其它设置页仍保持）」。

#### 设置页归类：聊天吉祥物从「系统」迁入「扩展」模块（PR #574，2026-12-18）

- **位置**：聊天吉祥物不再由「系统」页直接渲染，改由扩展模块注册表登记为模块 `chat-mascot`，以 `order: 0` 排在扩展页最上方——它的转盘与立绘界面天然更大，放最下方会显得头轻脚重。渲染器去掉自带的分区外壳与重复标题，沿用扩展页统一的模块卡（标题 / 模块级 ↺）；显隐、自定义立绘、大小与主页面的挂件行为不变。
- **接线**：扩展页的 ctx 转交吉祥物动作与实测 `paneWidth`，3D 环的宽度测量 effect 仍按 `activeTab` 重跑（现在指向 `extensions`）；宽度改量 `.we-ext__module` 的 `offsetWidth`（模块卡 border-box，等于旧顶层分组的可用宽），不再量被模块内边距压窄 30px 的 `carousel.clientWidth`，也不使用会受宿主入场 `scale` 影响的 `getBoundingClientRect`。旧本地记忆 `mascot` 迁到 `extensions`，已存的 `system` 不改写。
- **重置归属**：新增 `RESET_MODULES.mascot`；`ropeShown` / `ropeForm` / `ropeScale` / `mascotImage` / `mascotImageBox` 从 `RESET_TABS.system` 移入 `RESET_TABS.extensions`。持久化键名与 `SETTINGS_NAMESPACES.mascot` 不变，无配置迁移。
- **测试与文档**：`verify-client`（扩展六张卡、排序、系统页负断言、paneWidth 接线）、`verify-scene-live` / `panel-harness`（扩展 id 并集、order、模块分组数量、纯内容渲染器无嵌套 section）与中英文案同步更新。

#### 设置页归类：「存储位置」「官方资源路径」迁入系统「存储与资源路径」（PR #574，2026-12-18）

- **位置与分组**：「系统 → 缓存位置」一张卡改为「存储与资源路径」，内部三组各守语义：**缓存位置**（可再生，可迁移可删）、**自定义壁纸存储位置**（`uploadDir`，用户上传/自有壁纸，不是缓存；保存默认迁移已有文件、需备份）、**官方资源路径**（`weAssetsDir`，只读引用 WE 安装目录或其拷贝，自动探测可标注，不复制不迁移）。「壁纸库 → 自定义壁纸」只保留上传 / URL / Bing / 移除列表，不再出现两项目录控件。
- **实现归属**：两段渲染从 `packages/media-bridge/src/wallpaper-uploads-section.js` 迁回主包 `src/panel-tabs/advanced.js`；`picker-component` 把草稿 / 开始编辑 / 取消等回调从壁纸库 ctx 改传给系统页 ctx。动作体 `changeUploadDir` / `changeWeAssetsDir` 仍在主包，宿主路由与配置文件字段不变，无设置迁移。
- **错误隔离**：新增瞬态 `uploadDirError` 专用于改目录失败；原 `uploadError` 继续只显示上传 / 移除 / 批量导入失败。这样在系统页改存储位置失败只在本组提示，不借用上传错误，也不会把旧上传错误串进路径区。
- **跨包契约**：`src/core/host-bridge.js` 移除 media-bridge 不再消费的 `changeUploadDir` / `changeWeAssetsDir`；该子包浏览器半边只保留上传、移除等自有动作，构建期派生的 host 必填键表同步缩减。
- **清理冗余告警**：删掉壁纸库自定义壁纸区的「现有 n 个视频超过当前上限，已禁止选择（不会删除文件）；可在『播放 → 实时渲染 → 渲染高级参数』调整」整库汇总提示和对应 i18n 词条；逐项超限标记与选择 / 上传拦截继续保留。
- **测试**：`verify-client` 断言系统路径区三组都在、扩展页不串入、处理器的去向；`panel-harness` 更新系统分节名并开放两组编辑器/错误态，验证壁纸库不再画路径控件；`verify-picker-upload` 切到系统页覆盖存储位置保存（`migrate:true`）、官方资源路径保存/失败、错误隔离与 inventory 刷新；双语词表与入门说明同步。

#### 设置页开关：侧边栏 UI 可关闭，关闭时撤下开始页入口（PR #574 / #593，2026-12-18–20）

- **新设置与默认值**：系统 → 界面与兼容新增「启用侧边栏 UI」（`sidebarUiEnabled`，`boolTrue`，归 `core` 命名空间与系统页签重置）。该键从未发布到用户配置，不存在需要兼容的旧值，无需迁移、不改 `SETTINGS_VERSION`；显式存过的 true / false 原样保留。发布前经 #593 调整，默认值与八套出厂预设最终都保持开启（避免新装默认看不到吉祥物与右栏入口），`ropeShown` 的旧档迁移改写同步撤除；设置规范化 golden 与双语词条同步。
- **关闭后的真实语义**：官方右侧栏的 **tab 类型与正文继续注册**，拉绳、屋檐宠物、季节摆件仍通过 `sidebarRight.openTab("wallpaper-library")` 呼出真正的侧栏壁纸面板；只把该 tab 的 `guide` 贡献撤下，所以右侧栏「开始」页不再出现截图中的「壁纸引擎」卡片。已有打开的壁纸 tab 不会被强关；重新开启时恢复 guide 入口。旧宿主抽屉被开关禁止注册/挂载，此时这些交互回退打开完整设置页；快捷键则随开关动态注销/重注册，不再吞键。
- **季节摆件防误触**：屋檐摆件激活从单击 `onClick` 改为左键 `onDoubleClick`（`button===0`），右键/其它键双击忽略；保留 Enter / Space 键盘激活，tooltip 改为「双击切换壁纸侧边栏」。拉绳的点击、拖动与屋檐宠物左键摸头 / 右键打开外观 Beta 的既有行为保留。
- **验证**：`verify-pet-rope-entry` 增加纯行为挂载台，覆盖开关开启态、关闭只换 guide、正文不重挂、当前侧栏不被收起、拉绳仍可开合官方侧栏、快捷键注销/恢复、启动即关闭及屋檐宠物深链；`verify-settings-namespaces` 覆盖默认 true、旧档缺键也走 true、显式 true / false 保留；`verify-seasonal-package` 覆盖单击无动作、非左键双击忽略、左键双击与键盘激活；`verify-client` / `panel-harness` / `verify-scene-live` 同步开关默认值、文案与动态快捷键源码契约。

#### 按模型配置助手头像（关联 #410）

- 在「壁纸引擎 → 扩展」中启用自定义会话头像后，可以打开「按模型区分助手头像」。此选项默认关闭，不影响用户头像。未单独设置的模型沿用全局助手头像。
- 选择「+ 添加模型…」即可导入和裁切图片，也可以复用已有头像。同一供应商下的同一模型在不同会话中共用设置。模型目录暂时不可用时，仍可管理已配置的头像。
- 消息首次显示时会记下当时选中的模型。切换模型时，屏幕上已有的消息保留原头像。重新加载会话时，插件无法还原每条历史消息实际使用的模型。
- 清除某个模型的绑定后，其他模型共用的图片会保留。刚上传的图片和复用前向宿主认领过的图片都有一段保护期，避免设置保存前被清扫；每个模型都要单独设置或复用，达到 50 个时客户端会提示上限。模型键只进入设置表，不用作文件路径，因此 `@cf/…`、`~…`、含斜杠或空格的合法模型 ID 都可配置。

#### 长视频：单文件上传 512MB / 1GB / 4GB / 16GB 固定档位（PR #568，2026-12-16）

- **固定档位**：低频设置「单文件上限」放在「播放 → 实时渲染 → 渲染高级参数」（仅设置页；当前未启用壁纸时的播放页空态也保留入口，侧栏快捷面板不显示），只提供 512MB（默认）/ 1GB / 4GB / 16GB 四档，不存任意数值；旧配置缺键或非法值回落 512MB。客户端选文件先按 `file.size` 拦截；服务端每次上传现读设置并校验，有 `Content-Length` 时在读第一个字节前拒绝，分块上传仍逐块计数。写入前固定预留 256MiB 的磁盘余量，空间不足回 507。
- **已有壁纸同样受限**：库存视频带真实 `sizeBytes`，超过当前档位的既有壁纸不再进入可播放/可编辑/轮播/下一张候选，正在播放的超限视频切档后自动退出；只禁止选择，不删除磁盘文件。切回 512MB 后按大小重新放行。
- **大文件档停用抽帧转码**：非默认档时帧率上限控件禁用并说明原因，中止在途 ffmpeg、撤回转码源回原片（不删旧缓存）；`fpsCap` 原值不动，切回 512MB 后按原值自动恢复。控件归播放页签，页签重置也按播放页默认值一起恢复。宿主 `/transcoded` 与 `/media-info` 的转码读取也按同一设置门控，不靠客户端自律；下拉切档、页签重置、套用预设三条路径都等设置 PUT 落盘后再重走选择与转码探测，避免抢跑旧档位的 409。
- **验证**：`verify-upload-remove`（真实上传路由动态界限/文案）、`verify-picker-upload`（预检与四档 UI）、`verify-picker-model`/`verify-wallpaper-scan`（库存大小闸门）、`verify-transcode-state`（停用/恢复/在途中止）与 `npm run verify:all` 全通过；设置黄金夹具、八套出厂预设与双语词表已同步。

#### 引擎升级：WebWallGL 3.2.0 → 3.5.0（PR #567 + 本次同步，2026-12-16 / 24）

- **依赖**：从 v1.5.4 的 `^3.2.0` 经 #567 升到 `^3.3.0`，本版再升到 `^3.5.0`（lock 解析到 **3.5.0**）。本仓不复制或修改引擎本体。
- **3.3.0（[release](https://github.com/oneincase/webwallgl/releases/tag/3.3.0) / [PR #34](https://github.com/oneincase/webwallgl/pull/34)）**：`applyLiveProps()` 补上 `text` / `pointsize` 绑定的热写回（对应上游 #33、本仓 #524）；文字内容与字号会实时生效，字号改变触发布局重排，但文字包围盒的 `boxW` / `boxH` 仍在挂载时由 `layer.size` 固定、不随热改字号重推（上游已知限制）。
- **3.4.0**：修复透视相机实体的弧度与滚转（上游 #36）；加入默认关闭的 FSR 3.1 场景超分（Beta）；带进场景制作工具、动画末帧回卷 / 脚本大小写 / HLSL `log10` / 向量 `pow` 等修复与渲染器内部整理。
- **3.5.0（[release](https://github.com/oneincase/webwallgl/releases/tag/3.5.0) / [PR #38](https://github.com/oneincase/webwallgl/pull/38)）**：修复场景壁纸静音时背景音乐仍占用音频设备（静音期延迟建图并挂起空闲输出）；同时包含脚本信任策略与隔离 Worker 沙箱、渲染核心模块化与阴影图集 / 3D 合成贴图、频谱包络与 16kHz 低音槽、伪 TEXS / 填充裁剪、ropetrail 与粒子默认值等上游改动。
- **本仓适配**：3.5.0 把 ESM 拆成 `webwallgl.mjs` 门面 + `chunks/*.mjs`，而网页壁纸 shim 正文仍只以 `shimSource` 模板字面量嵌在实现里。`lib/shim-seed.js` 的 `readWebShim` 改为沿包内静态相对 `import` / `export` 递归寻找（只允许相对路径且必须留在包目录内，不跟裸包依赖）；根入口直接带字面量的旧包仍走原路径。`verify-lazy-engine-dir` 增加拆包发现与越界拒绝正反用例；`verify-scene-live` 直接读宿主的真实取源并确认 3.5.0 的 shim 仍带幂等守卫、`__weSiteRoot` 与重写识别。
- **验证**：依赖树解析为 `webwallgl@3.5.0`；在 3.5.0 上 `verify-scene-live` 1023 条通过（2 条既有环境跳过）、`verify-lazy-engine-dir` 9 条通过；后续全链验证见本版发布前记录。

#### 电池供电策略三态：电池下降帧不暂停（#612，2026-12-24）

- **三态设置**：「播放与节能」的「电池供电策略」改为常驻下拉 `pauseOnBattery`（`off` / `pause` / `saver`，默认 `off`）；旧布尔值在 host、client 与预设消毒三个入口兼容（`true`→`pause`、`false`→`off`），不改 `SETTINGS_VERSION`。`pause` 仍受「自动暂停」总开关管辖；`saver` 只限实时渲染帧率，不受总开关影响。该键移出外观预设，八套出厂预设不再携带。
- **只压实时渲染帧率**：`saver` 在未接电源时只把场景 / 网页 live 的 `__wp.setSceneFps` 目标压到 30 fps 以内（用户本来就选 15 fps 时不拉高），不与持久化的 `sceneLiveFps` 混用、不改设置、不进 `layerWantKey`、不重编码视频；与 UI 停顿降帧同时命中取更小值，任一路恢复不会顶掉另一路。接回电源自动恢复用户原档。
- **保活动画重新领养**：实际下发值按 `__wp` 记在 `WeakMap` 里；`stopLiveWatch()` / `disarmLiveGuard()` 清当前镜像后，同一 iframe 被重新领养并接回电源仍会真的写回用户档，不再被误当成 URL 基准仍在的新文档而卡在 30 fps。目标相同时同步来源标记且不白调 `setSceneFps`。
- **测试**：`verify-battery-policy` 覆盖三态与旧布尔迁移、预设排除、热切序列与取 min、保活文档恢复、同目标来源切换、单写入点、零重挂与 UI 接线（17 条）；`verify-auto-pause-policy` 覆盖 `pause` / `saver` / `off` 与自动暂停总开关的边界。

#### DSH 0.4 兼容与全新安装的玻璃主题回拉修复（#611，2026-12-23）

- **放行并验证 0.4**：`engines.dsh` 追加 `^0.4.0-alpha.1`，Cordis peer 接受 0.4 依赖的 `4.2.2-alpha.3`；README、插件详情与升级说明同步。真实 DSH 0.4.0-alpha.1 上 surfaces 16/16、tarball live 38/38、pages 29/29；DSH 0.1 至 0.3 继续支持，0.5 仍被门禁拒绝。
- **新装主题竞态**：0.4 的 `ThemeRuntime.setTheme()` 异步写盘完成后的 `adopt()` 会把已切到的玻璃主题拉回存储的 `dark`。首装作者预设连续写主题时，这会耗尽 3 次自愈预算，`themeMode` 被追平为 `dark`、整层玻璃不生效。现在插件自写宿主偏好时重算自愈预算，玻璃主题稳定生效 1 秒后清零预算；立即抢回内建主题的第三方仍受 3 次上限约束。
- **测试适配**：surfaces 适配 0.4 编译后的模板串 CSS Modules 与槽调用并登记新增 UI 面；pages 改用 `install-source` 装齐主包与子包；live / pages 支持 `--dsh-cli`。

#### 视频自动恢复耗尽后的提示与手动重试（#610，2026-12-23）

- **耗尽态可见、可恢复**：视频看门狗自动重载次数用完后，播放态改回未播放并在现有提示位显示可操作原因；用户点「播放」会清空该轮恢复额度与观察窗、重新 `play()`。同时收紧 `currentTime` 微抖的进展判据，并把 `networkState=IDLE` 且贴着缓冲末端的情况交给看门狗。
- **测试**：`verify-video-stall-watchdog` 补看门狗状态机、播放态回写与耗尽后重试分支。

#### 场景抗锯齿：FXAA / MSAA（#563，2026-12-16）

- **四档**：「播放 → 实时渲染 → 高级参数」新增 `sceneAntiAliasing`（`off` 默认 / `fxaa` / `msaa2` / `msaa4`）。`off` 不向渲染页 URL 追加 `aa`，老画面不变；切换档位重建场景渲染页，引擎按 `quality.antiAliasing` 生效，面板给出 FXAA 与 MSAA 的边界说明。后续 #566 同时修了 HDR 场景选 MSAA 实际不出抗锯齿，并改为热切换。

#### 季节氛围与屋檐像素灵宠（#569，2026-12-17）

- **独立子包**：新增 `dsh-plugin-wallpaper-engine-seasonal`（二十四节气与中西节日氛围、HiDPI 屋檐积雪、环境粒子、可交互摆件、欢迎胶囊、场景桥）与 `dsh-plugin-wallpaper-engine-composer-mascots`（输入框屋檐像素灵宠：12 个角色、10 态 FSM、HiDPI 图集、横向巡游、左键摸头 / GitHub Star 连点彩蛋、右键打开扩展与季节联动）。两包与主包同号锁步发布，随完整发布集安装。
- **外观与默认项**：四态主题入口（浅色 / 深色 / 外圆玻璃 / 内圆玻璃）与 Beta 分区整合；聊天吉祥物与右侧栏壁纸入口默认显示（#593）；屋檐摆件改为左键双击切换侧栏并防误触（#574）。

#### 其它合并改动

- **玻璃、对话与设置界面**：#544 移除消息热路径的 `:has()` 选择器；#552 侧栏四角改为三栏示意图；#566 修复壁纸与 Catppuccin 主题互抢、省电设置归位并增加实时壁纸降右栏模糊开关；#575 透明设置窗跨页保持；#581 任务横幅与输入框加号跟随玻璃；#582 右侧栏二级菜单改底部下划线；#586 内圆实时壁纸 GPU 收口；#587 设置窗打开时暂停对话底部裁切；#588–#592 外圆设置窗让路、内圆设置窗底纹、侧栏跟随玻璃、左栏圆角边框与多页兼容；#594 内圆底部工作台玻璃；#608 仅开液态玻璃未选壁纸时对话底部不再透出。
- **壁纸库、播放与稳定性**：#549 壁纸属性可直接加载 WE「您的预设」（含重名区分、多配置回退与文本输入刷新）；#561 对话消息改在输入框顶沿渐隐并加可关闭开关；#572 / #584 收紧壁纸、资产、缓存与凭据的数据边界并补回归；#573 收敛壁纸库与玻璃界面挂机变卡的重复扫描 / 布局；#600 `/idle` 按当前交流 / 直流供电选择熄屏阈值；#601 Web 壁纸 iframe 隐藏原生滚动条。
- **工坊与资料**：#579 修复代理环境工坊封面加载、预览图实体解码与凭据孤儿；#580 列表卡片显示 Steam 订阅数；#596 修下载排队卡住、大包 EBUSY 与侧栏任务不可控；#606 补下载观测、网络选项、侧栏重开刷新、账密登录 2FA 与任务面板开关；#607 扩大目录扫描并放宽静默停滞阈值；#595 的下载阶段 / 字节 / 速度 / 停滞观测见下。资料侧 #548 / #559 补齐 DSH 对应说明，#558 清理源码与文档里的历史债；#576 拆出设置页共享 UI 原语。

### v1.5.4（DSH 0.3 兼容 · 安全加固 · 卡顿与 CPU 收口 · 人离开让路 · 网页壁纸补全 · 对话区裁切，2026-12-13）

> 本版把 DSH 0.3 兼容、网页壁纸首帧与自身状态持久化、壁纸 token 安全加固、一轮卡顿与后台轮询收口、桌面壳「人离开」让路，以及对话区底部裁切一起收口。DSH 0.2 老宿主继续支持；需要知道的行为变化见 [`UPGRADING.md`](./UPGRADING.md) 的 1.5.4 一节。

**本版重点**

- **DSH 0.3 兼容**：放宽并收紧 `engines.dsh` 为 0.2/0.3 两支；React peer 同时接受 18/19；运行时优先从 `react-dom/client` 取 `createRoot`，修复拉绳与性能悬浮窗在 0.3 下被静默跳过的问题（#536 / PR #539）。
- **安全：壁纸地址不再可猜**：`/scene-files` 的 token 从 `base64url(路径)` 改成安装级 secret 的 HMAC，任意网页不再能枚举 / 读 / 写本机壁纸；升级时一次性迁移，解不出的旧键保留不删（#533）。
- **网页壁纸补全**：冷启动不再先黑屏（首帧缓存），自身布局 / 收藏等 `localStorage` 状态跨重启保留，出图面板与场景并齐（#429 / #528 / #530）。
- **卡顿与 CPU 收口**：缩略图生成闸默认 1、卡片缩略图异步解码、三条后台轮询隐藏即停、缩略图失败不再回落到 43MP 原图；对话区裁切的测量也移出了 `emit` 链（#532 / #541）。
- **桌面壳「人离开」让路**：新增 `GET /idle`，空闲到熄屏阈值或锁屏时停实时渲染、视频与场景 BGM，回来立刻恢复（#525）。
- **外观**：玻璃每个面的配置收进描述符表，「关闭」回原生、「自定义」不再跳变（#527）。
- **回归**：DSH 0.2.0-rc.1 与 0.3.0-rc.1 的 tarball 安装、页面、槽位与玻璃回归均为全绿；0.3 真机基线已记录。

#### 网页壁纸首帧缓存与出图面板（#429，2026-12-12）

- **新增：网页壁纸也能缓存真正的首帧**。此前 `/live-frame` 这条链从来没写入过文件 —— 网页画面在 `sandbox` iframe 里，渲染页读不到它的 canvas，`__wp.capture()` 恒返回 `null`：每次冷启动先黑屏，`themeFollowOnFrameImage` 也永不执行。上游 `webwallgl` **3.2.0**（[#30](https://github.com/oneincase/webwallgl/pull/30)）把抓帧搬进 iframe 内的 shim，在「作者刚画完那一拍」取可见面积最大的画布，回传 JPEG dataURL。
- **依赖**：`webwallgl` `^3.1.1` → `^3.2.0`（lock 同步）。
- **适配层**（`lib/webwallgl/renderer.js` `capture`）：优先 `inst.captureAsync(maxWidth)`；旧引擎没有这个方法时回落原来只认场景画布的路径。两条路径统一兑现 Promise。
- **调用方**（`src/live-layer/pointer.js` `maybeCaptureLiveFrame`）：异步落地后**再判一次身份**（切走了就不回填）；`null` 当正常边界（保持作者预览图，不上报失败）；**暂停时不抓** —— 引擎按「作者画完那一拍」取像，暂停时抓到的是黑帧。
- **覆盖边界**（产品语义，不是 bug）：纯 DOM / CSS 排版页没有位图可取、多画布只取可见面积最大的那张、画布被跨源内容污染 ⇒ 一律 `null`，继续用作者预览图；`/live-frame` 路由与 `mtime` 新鲜度判据不变。
- **判据**：`verify-scene-live` 新增 6 条（异步优先 / Promise 兑现 / 暂停不抓 / 落地先判空 / 落地再判身份 / 负对照）。
- **修复（审计）**：「清除实时帧」被在途抓帧写回 —— 每张壁纸一个单调 epoch：抓帧开始时记下、取像落地前比对；清除时 epoch +1 并取消已排的 3s 自动回填；POST **途中**才被清除的补删一次。主题取色挪到 POST 成功之后（被作废的帧不再改主题色）。
- **修复（审计）**：网页壁纸的「出图来源」不再被 `liveFrame` 挡住 —— 自定义画面与「切回实时档」都不依赖实时帧，缺它时档 0 回作者预览图，多这道门只会留下点了没反应的按钮。
- **按 PR 审计（@Fish-under-sea）返工**：① 自定义画面地址改经 `apiUrl`（裸路径在 `${BASE}` + 反代挂载前缀下必 404）；② web 在 live 不可用时改走 `buildLivePoster`，不再把入口 HTML 塞进 `<img src>`；③ `layerWantKey` 纳入网页档位与自定义画面，切档才会重建层；④ 预览 `<img>` 的 `key` 跟地址走（`onError` 写的 `display:none` 不再粘住）；⑤ 抓帧两跳都判 `r.ok`，失败按原因（无画布 / 被清除作废 / 宿主状态码）分别提示；⑥ 换/清自定义画面释放对应内存字节与预览戳；⑦ `DELETE /live-frame` 只对 `ENOENT` 幂等，其它失败回 500；⑧ 关掉实时渲染时的副标题与「重新截」前置判空；⑨ 暂停跳过时复位自动抓帧标记，档 4 下抓帧不再覆盖自定义画面海报。
- **新增：网页壁纸与场景壁纸共用同一份「出图与抓帧」界面**（实时帧预览 / 重新截 / 清除 / 出图来源 / 自定义画面）。网页侧的动作分别落到 `live-frame`（新增 `DELETE` 清缓存）与共用的 `overrides` 自定义画面存储；`inventory` 现在对网页壁纸也报 `hasCustomFrame`，`buildLivePoster` 认「档 4 = 自定义画面」，与场景的档位语义对齐。纯 DOM / CSS 排版页点「重新截」会明确提示抓不到（正常边界），不再是一个点了没反应的按钮。

#### DSH 0.3 兼容与 React 19 入口迁移（#536 / PR #539）

- **修复：DSH 0.3.0-rc.1 安装被版本门禁拒绝**。1.5.3 的 `engines.dsh` 为 `^0.2.0-rc.1`，0.3 在安装前即被判为不兼容。现改为 `^0.2.0-rc.1 || ^0.3.0-rc.1`，只接受已验证的 0.2/0.3 两支，不再无意放行 0.4/1.0。
- **React peer 同时接受 18/19**：`^18.2.0 || ^19.3.1`。DSH 0.2.0-rc.1 实际锁 React 18.3.1，0.2.3-alpha.3 起与 0.3 使用 React 19；原 PR #537 只写 `^19.3.1` 会误伤老 0.2。
- **修复：DSH 0.3 下拉绳与性能悬浮窗不显示**。0.3 把 `createRoot` 从共享 `react-dom` 入口移到 `react-dom/client`；插件现优先加载新入口，旧宿主回退 `react-dom`，壁纸层、玻璃、拉绳和悬浮窗均恢复。
- **测试适配**：真机 tarball 安装新增 semver 门禁与 React peer 断言；诊断探针适配 0.3 的会话 Cookie 鉴权；页面测试适配账号菜单中的设置入口、右栏 tab 槽位与独立隔离 profile。
- **验证**：`npm run verify:all` 137/137；DSH 0.3.0-rc.1 tarball 31/31 + 页面 29/29；DSH 0.2.0-rc.1 tarball 31/31 + 页面 29/29；0.3 基线记录于 `.github/harness-baseline.json`。
- **更新公告**：哨兵升到 `1.5.4`，六条换成本版的 DSH 0.3 兼容、安全加固、更省 CPU、人离开让路、网页壁纸补全与对话区裁切（强调行保留「0.2 继续支持」）。

#### 安全：壁纸 token 改为安装级 secret 的 HMAC（#533，2026-12-12）

- **修复**：`/scene-files` 的 token 此前是 `base64url(入口绝对路径)` —— 默认 Steam 路径固定、工坊 id 是纯数字、入口名常见为 `index.html`，浏览器里的**任意站点**都能把它算出来：按 `200/404` 枚举用户装了哪些壁纸、跨源读走 HTML（响应整体带 `ACAO: *`，含注入的 `userProps` 种子与 #530 的 Web Storage 快照），并经 `POST …/__we-storage` 跨源写壁纸自身的持久状态。现在 token = `v2_` + `HMAC-SHA256(secret, absPath)` 的前 32 个 base64url 字符，secret 落在 `<插件数据目录>/secret`（32 字节，随数据目录一起备份），外部算不出 ⇒ 枚举 / 读 / 写三条一起关掉。
- **迁移（一次性，不留双读）**：启动时把 `settings.userProps` 与 `web-storage/<token>.json` 的旧键按「旧 token → 路径 → 新 token」重键；反解失败 / 解出来不像绝对路径的键**原样保留不删**（宁可留一条死键，也不丢用户数据）；迁移幂等（第二次零改动）。迁移完成后旧形态的键不再被任何路由接受 —— 它们本来也只是 `mediaMap` 查不到的死键。
- **secret 损坏**：文件不是 32 字节 ⇒ 重建并在宿主日志记一条 warn（属性值本身不删，重建后仍按路径重新对上）；并发首次启动以**落盘的那份**为准，不会两个进程各用一份、互相把对方的 token 作废。
- **判据**：`verify-token-domain` 新增 9 条（铸造面改为 `mintToken` 且无 `base64url` 直出 / secret 跨调用稳定 / token 定长与前缀 / 同路径恒等、换 secret 必变 / 不再是路径的 base64url / 旧 token 反解与三类拒绝 / 迁移改键且保留死键 / web-storage 改名不残留 / 迁移幂等）。
- **边界**：token 仍是 `[A-Za-z0-9_-]`，路由、缓存键、客户端 URL 拼接零回归；`mediaMap` 仍是唯一的「铸造 → 消费」账本（`tokenFor` / 六族 `mediaMap.get` 的单实例判据不变）。
- **按评审（@Fish-under-sea）返工**：① 只读目录（`ephemeral` secret，重启即失效）**跳过迁移**，避免把持久化的 `userProps` 改成一批作废键；② 迁移的铸造改用**纯 mint**，不再走会写 `mediaMap` 的 `tokenFor`（否则已卸载 / 未过扫描的旧路径也会被塞进可访问路径表）；③ `web-storage` 的同步改名挪到 `await mergeSettings` **之前**，升级后首屏不会按新 token 读到尚未改名的空快照。

#### 性能：壁纸库与后台轮询的四笔残余开销（#532，2026-12-12）

> 这一批是 nonentity303 在 #532 里按发布物逐行定位的四笔开销，先做成本最低、观感零变化的两笔加两条闸，其余（首帧全量渲染、动画事件合并、inventory 指纹、右栏玻璃 plate）留待后续。

- **缩略图并发生成闸默认 2 → 1**（S1-1）：同一份注释里早写着「双并发才是 90% CPU 尖峰的来源」，而 #469 的验收线是「冷缓存滚动 CPU 峰值 < 50%」；代价只有冷缓存首批略慢，`DSH_WE_PREVIEW_CONCURRENCY` 仍可放大（clamp 1–8）。
- **卡片缩略图改异步解码**（S1-3）：壁纸库 / 选择器 / 创意工坊的 7 处卡片 `<img>` 加 `decoding="async"`，「当前壁纸」那张保留默认，避免首屏反而被推迟。
- **三条高频后台轮询在页面隐藏时停手**（S3-2）：60s 心跳、scene 每秒 tick、3s 遮挡复核都补 `document.hidden` 闸 —— 后台标签页不再每小时发几千次 `/diag` 像素请求，看护逻辑与回前台的补判不变。
- **缩略图生成失败不再回落原图**（S4-1）：`/preview` 失败时默认回 404（`no-store`），客户端收掉图片、卡片保留占位；不再为一张卡片解码 8064×5376（≈173MB RGBA）的原图。想回到旧的「慢一点但可用」设 `DSH_WE_PREVIEW_FALLBACK_ORIGINAL=1`。
- **判据**：`verify-image-preview-warm` 的两条负对照补「同时把闸放大」的变异；`verify-logging` 新增 R7 三条 + 两条负对照；`verify-avatar-interval-and-rotation` 的预览矩阵把「缺 ffmpeg 回原图」拆成「默认 404」与「开关下 200」两条判据。

#### 桌面壳下的「人离开」让路：空闲 / 锁屏时停壁纸与声音（#525，2026-12-13）

- **问题**：桌面壳里 `blurPause` 恒为 false（失焦不暂停），`pauseOnHidden` 只认最小化 / 切页，遮挡复核只看「窗口被盖住」——「人离开但窗口还在前台」没有任何暂停判据。而 1.5.0 起的 Edge 兼容模式刻意把 `<video>` 留在 DOM 里当解码器、场景 BGM 也是常驻 `<audio>`：只要有正在播放的媒体元素，Chromium 就挂 `PowerSaveBlocker`（Windows 侧 `SetThreadExecutionState(ES_DISPLAY_REQUIRED)`，隐含 `ES_SYSTEM_REQUIRED`），系统空闲计时器被持续重置 ⇒ **整机不睡**。网页侧拿不到「最后一次输入距今多久」，只有宿主能取。
- **宿主**：`GET /wallpaper-engine/idle` → `{ supported, platform, idleSec, offSec, locked, ts }`。Windows 走 `GetLastInputInfo`（`-EncodedCommand` 传 P/Invoke 外壳，不随包发脚本）+ `powercfg /q … VIDEOIDLE` 的十六进制索引（不依赖系统语言）；`powerMonitor` 取得到就优先用；非 Windows 明确 `supported:false`；取不到一律 `-1` / `false`，绝不 500。只注册带前缀那条（根 `/idle` 会和别的插件撞车）。
- **客户端**：每 15s 打一次 `/idle`（页面隐藏不拍、宿主说不支持一次即停）；「空闲 ≥ 关闭显示器阈值」或「锁屏」⇒ `occlusionReason()` 给出「人离开(空闲)」，**复用既有遮挡链**：实时渲染退回静态帧、视频真的 `pause()`、场景 BGM 停播，回来立刻恢复。不改默认值、不加设置项，阈值跟随电源计划。
- **判据**：`verify-idle-route`（形状 / 405 / 非 win32 / 注册期零 spawn / 负对照）+ `verify-logging` R8 六条（含两条「摘掉闸必须判红」）。
- **按评审（@Fish-under-sea）返工**：空闲探针改成**一条长驻 PowerShell**（`Add-Type` 只编一次，之后按行读 stdin/stdout），不再每 15s 现起 powershell + `csc.exe` 编译（那会跟 #532 的降 CPU 尖峰打架）；熄屏阈值同时取交流 / 直流两支（0 = 永不熄屏的那支不参与，笔记本电池常比交流短）；人回来时（可见性 / 焦点 / 键鼠）立即复查一拍，不必干等 15s；fiber 注销时把模块级 `idleAwayActive` 一并复位；`locked` 在独立 Node 宿主下恒为 `false` 这条边界写进注释。
- **边界**：非 Windows 不启用这条判据（不猜、不伪造空闲秒数）；`/idle` 取不到只是这一拍不可用，不影响壁纸本身。

#### 网页壁纸自身状态跨重启（#528 / #530，2026-12-11）

- **新增**：网页壁纸的 `localStorage`（布局、收藏、沉浸状态等）由宿主受控持久化 —— 按壁纸 token 落在 `<数据目录>/web-storage/<token>.json`，HTML 注入时**同步**装配快照（首帧即命中，不会先读空再跳变）；写入经同源 `POST …/__we-storage`（200ms 合并 + `pagehide` 冲刷）。
- **边界**：严格沙箱不变（仍 `sandbox="allow-scripts"`，**不加** `allow-same-origin`）；只持久化 `localStorage`，`sessionStorage` 仍按会话；64 键 / 键 ≤128 / 值 ≤8192 / 合计 32 KiB，超限**整份拒写**；写失败控制台告警一次（静默失败会让作者以为"重启后又没了"）。
- **与 #533 的关系**：这条写通道落地后暴露了「token 可猜 ⇒ 任意网页可跨源写」的问题，本版一并把 token 改成 HMAC，并让迁移把 `web-storage` 的旧键按「旧 token → 路径 → 新 token」重键（见上节）。

#### 对话消息底部裁切到输入框之上（#541，2026-12-13）

- **问题**：宿主把输入座位 `[data-composer-seat]`（输入卡 + 底栏状态条）做成 `position: sticky`，靠底座渐变遮住滚到输入框背后的消息；壁纸开启后 `--dsw-alias-bg-base` 被置成 transparent，渐变失效 ⇒ 历史消息会穿到输入卡背后，甚至压住底栏状态条。
- **做法**：按宿主语义锚点（`[data-conversation-overscroll]` / `[data-chat-flow]` / `[data-conversation-composer-overlay]`）定位消息流，用 `clip-path: inset(-9999px -9999px <cut>px -9999px)` 把底沿精确裁到 `[data-composer-seat]` 顶沿。**不用 `mask-image`**：那会引入 Backdrop Root，破坏消息气泡 / 代码块的 `backdrop-filter`。滚到底、hero / settling 空态、关壁纸与卸载时自动无痕还原；流外的回到底部按钮与 TurnNavigator 不受影响。
- **按评审返工**：初版在 `emit` 链上同步测量（正是 #485 / #487 修过的那类重排），且选目标只查了单侧包含关系。现改为「状态变化才测 + 滚动路径 rAF 合并」，并补双向 `contains` 守卫与对应单测。

#### 玻璃「区域配置」收进一张描述符表（#527，2026-12-12）

- **重构**：每个玻璃面收进一条描述符（id / 键 / writer / CSS 消费 / 面板入口 / 门控，六向对账），新增一个面从「7 个文件约 340 行」降到「1 条描述符 + 一条 CSS」；仍是 body 上的 CSS 变量 + `data-we-*` 门控，没有新运行时机制。
- **行为**：「关闭」变成**真原生**（浮层 / 触发回执 / 胶囊在 off 档挂 `data-we-off-*`，整组规则不匹配，不再只是变半透明）；「自定义」首次从当前跟随的有效值 seed，8 个面 seed 后与跟随逐字节相同；胶囊并入三态；「其他区域玻璃」按工作台 / 对话与正文 / 浮层与卡片三行分组、按钮等宽；卡片滑杆走 live 通道，不再每格全量重渲染。
- **迁移**：`glassMode` 第三态 `off`（关闭可逆、参数保留），`settingsVersion` 仍为 v10（迁移并入 v9→v10）。

### v1.5.3（浅色玻璃与「浅色壁纸专用」预设 · 主题基底扩到八套 · 追光可调 · 卡顿与冻结大修 · 批量导入 · 侧栏分段导航 · 原始画质 · 卡顿诊断，2026-12-10）

> 本版是 1.5.2 外观重构之后的**收口版**：把玻璃从「只能深色」放开成三档明暗、补上一份浅色出厂样本，同时集中修掉一轮长会话冻结 / 设置页卡死 / 资源只涨不降的问题。默认值仍然全部站在「升级后观感不变」这一侧。

**本版重点**

- **外观与玻璃**：玻璃主题可切浅色档（跟随外观 / 深色 / 浅色，收在「主题模式 → 高级」里，默认仍是深色）；出厂预设「浅色壁纸专用」顶替重复的「可读优先」（#522）；主题基底扩到八套（新增玄紫夜阑、冰蓝极光，#490）并在启用时自动接管玻璃底色（#491）；追光可调形状 / 大小 / 亮度（#482）；设置卡片（#505）与设置窗底色（#513）可单独关掉；Beta 底栏状态数据条可纳入底部连续玻璃外框（#493）；代码块贴顶标题条可退回原生底板或取消吸顶（#474）。
- **新功能**：图片与 MP4 壁纸支持多选批量导入、设置页补滚动提示、卡片角标改横向排布（#509）；侧栏「壁纸」页补上壁纸库 / 创意工坊 / 壁纸属性三档分段导航（#504 / #503）；场景实时渲染可选原始画质与渲染 DPR 上限（#484 / #250）。
- **卡顿、冻结与资源**：长会话切回标签页不再冻结 1.5–3.5 秒（#487、#497 / #485）；「设置 → 外观」不再整窗冻死（#502 / #496 的字体探测根因）；卡死过的页签下次启动自动回到壁纸库（#501 / #496）；打开设置窗时视频壁纸让路（#498 / #476）；工坊下载与登录态不再卡住宿主、帧缓存旧产物自动回收（#495）；面板打开时壁纸降到 15fps 且缩略图闲时预热（#473 / #469）；日常卡顿与长跑泄漏（#499）、后台轮询与重复 I/O（#523）一并收敛。
- **修复**：老预设与老存档不再被强制套成深色玻璃（#521 / #520）；手机输入框整块消失、桌面 App 拉绳点不动（#481 / #480 / #471）；网页壁纸的分层立绘 / 视差不再退回静态帧（#488 / #475）；新会话空态下 Beta 内圆角玻璃与主题基底一起消失（#489 / #478）；壁纸诊断不再把日志丢给占用根 `/diag` 的别的插件（#510 / #507）。
- **诊断**：整页卡死时也能从外部录 trace；`live-guard` 的 stall 行带 `via=` / `attr=` 归因、现场切片与三代轮转（#486、#516 / #270）。
- **更新公告**：哨兵升到 `1.5.3`，六条换成本版的浅色玻璃 / 卡顿大修 / 批量导入 / 侧栏分段导航 / 老预设修复；第 ① 条「外观更自由」下面那条**不编号的缩进强调行**改成指路「浅色壁纸专用」出厂预设（结构与 1.5.2 同形：6 条 callout + 1 条强调行）。

#### 出厂预设换血：「浅色壁纸专用」顶替「可读优先」（#522 / #470）

- **新增：出厂预设「浅色壁纸专用」**（文件 id `factory-light-wallpaper`，顶替「可读优先」的位置，出厂仍是 8 套）。出厂预设里此前没有一份显式的浅色档：想要「浅色壁纸 + 浅色玻璃」只能自己存一份快照。这份从当前浅色玻璃配置烘焙出 **174 键完整快照**（与其余 8 套键集逐键相同），显式携带 `themeMode: "glass"` 与 `glassScheme: "light"` —— 套用即钉住浅色档，不参与 #520 的 `auto` 迁移；奶油白玻璃 `#fffdf8` + 暖棕主色 `#551200`，吉祥物指向内置 `deepseek`，不携带头像与 `theme` 段。
- **观感与排版**：壁纸填充一律 `cover`（`contain` 在宽高比不一致时会在上下留出空白带 —— 初版快照正是带进了本机的 `contain`）；壁纸模糊 0、玻璃雾化 5px、玻璃透明度 60%（奶油底更实、壁纸不发虚、几乎没有磨砂感）。排版是**第一套带具体值**的出厂预设：`themeSize.markdown-base: 15`（正文 14 → 15px）、`componentFonts` 正文 / 表格 / 代码块字重 600、代码块与终端 13px —— 其余 7 套这两个段都是 `{}`，所以这是它新增的一层用户可感知行为。
- **文字色按 #276 的 AA 门槛分两侧给**：浅色档把 tertiary / caption / dimmed 从 `#8c7a6b` / `#a0907f` / `#bfb2a2`（对奶油白玻璃 2.04–4.04:1）调深为 `#75614f` / `#7a6656` / `#7e6a59`（5.05–5.77:1）；深色档另给一组浅暖色 `#f3e8da` / `#d6c6b4` / `#c2b1a0` / `#bba998` / `#b0a091`（对深色面板 7.1–15.0:1）。`themeColors` 是**成对**注册给宿主 `overrideTokens({ light, dark })` 的（`themeDarkSeparate` 只决定面板能否单独编辑深色列），两侧同值会让「切回深色 / 跟随外观」后深字压在深底上（primary 实测 1.15–1.24:1）—— 那是 #520「浅字压奶油白」的反向。
- **删：「可读优先」**（`factory-readable`）。它和「重磨砂」是同一块白玻璃的两个档位 —— 184 个键里只差 12 个：`blur` 36 vs 24、`glassAlpha` 45 vs 40，以及设置窗 / 浮窗 / 左栏的透明度 55 vs 100、模糊 32 vs 60；玻璃色、保真度、强调色完全相同。而「可读优先」这个**目标名**所承诺的事，已被 #276 的全局可读性地板（AA 4.5:1）替所有预设兜住，它自身没有任何额外开关 —— 于是保留差异更大的一端（重磨砂 = 最重雾化），删掉中间档。用户侧：套过它的人设置不变；隐藏 / 删除过它的人只留一个墓碑文件，不影响其它预设。
- **改名：「翠色晨纱(beta新外观)」→「翠色晨纱」**。它早已不是 beta，括注只在 1.5.2 的更新公告里还有意义（那是发布记录，不改；下一版公告会重写）。预设文件的 `name`、面板词表与英文词条同步。
- **落地**：`FACTORY_PRESET_ORDER` 第 7 位由 `factory-readable` 换成 `factory-light-wallpaper`（`PRESET_RETURN_MAX` 由它的长度派生，无需手改）、面板中文词表、英文词条、`verify-perf-metrics` 的预设清单与 `verify-presets` 的顺序 / 吉祥物指向 / 类型档断言同步；**出厂套数仍是 8 套，清单行数仍是 16**。
- **判据**：`verify-readability` 的 F11 从「只判 light」扩成 **light / dark 两侧都判 4.5:1**（深色面板 `#14161a`，附负对照），把「浅色档预设忘了写深色列」这类漂移钉在 CI 上；`verify-presets` 另加一条「出厂预设填充一律钉 `cover`」的钉子与负对照（8 套全 `cover`，喂一个 `contain` 必须判红）。

#### 旧预设与旧存档不再被钉成深色玻璃（#520 / #521）

- **修复：1.5.2 之前导出的预设被新版强制套成深色玻璃**。1.4.x 的玻璃只是叠在宿主浅/深令牌上的 CSS 层，预设本身不存主题；1.5.2 引入三态主题（默认 `glass`）后，旧预设缺 `themeMode` / `glassScheme`，被消毒通道补成「玻璃 + 深色」⇒ 浅色设计的预设变成**浅字压奶油白玻璃**，发白发灰，且发布版里没有恢复入口。复现与数据见 [#520](https://github.com/elysia395/dsh-wallpaper-engine/issues/520)。
- **机制**：`glassScheme` 扩为 `auto | dark | light`，`DEFAULTS.glassScheme` **仍是 `dark`**（现有用户与「重置」口径逐字节不变）。两条通道把「缺键」读作 `auto`：**v8 及更早、带版本号的存档**（`migrateSettings`，把 1.5.1 时期实际用过的浅色玻璃还回来）与**1.5.2 之前的预设**（`sanitizePresetValues`）；显式写过 dark / light 的一律不动，**没有存档 / 空壳档 ⇒ 保持 dark**（新用户仍是深色玻璃）。旧的完整快照语义（ADR-0011「整套采用或整套不动」）不变。
- **口径变化（取代 #514 的一半）**：本版起玻璃**允许跟随**——`auto` 读宿主内建偏好，宿主偏好是「跟随系统」时按系统外观，并由插件自己挂 `prefers-color-scheme` 媒体查询（宿主在 `preference` 是自定义 id 时不会 publish，这正是 #514 当时把「跟随系统」留作后续的原因）。#514 的**另一半**（「不建议用户主动搓浅色玻璃」）保留：控件不摆到台面，收进「外观 → 主题模式 → 高级」折叠并带可读性警示。
- **入口**：明暗档从「液态玻璃与圆角 → 高级与兼容」移到**外观 → 主题模式**卡内的「高级」折叠，三档为跟随外观 / 深色 / 浅色。原位置的「浅色玻璃（实验）」开关撤掉 —— 开关表达不了三种状态，而且「关」会被读成 dark。切档时文字阴影仍按「旧档记忆 → 新档默认/记忆」搬一次，搬家动作收进 `glassThemeApply`（只在真的换档时做）。
- **判据**：`verify-presets` 新增一条（缺键 ⇒ auto、显式档位原样、`DEFAULTS` 仍是 dark）；`verify-glass-theme` 新增两条 auto（宿主深色偏好 ⇒ 深色 id、浅色偏好 ⇒ 浅色 id）；`verify-settings-namespaces` 新增 v8 → v9 迁移判据；`test/tools/panel-harness.mjs` 的控件标签 golden 补「高级 / 玻璃明暗」。

#### 玻璃主题浅色档（#514 / #521）

- **新增：玻璃主题可以切浅色档（隐藏高级项，默认关）**。壁纸在台时，玻璃主题此前固定为「深色底 + 浅色字」（v1.5.2 的外观重构就是为了保证壁纸上的可读性），浅色玻璃没有入口。现在入口在 设置 → 外观 → 液态玻璃与圆角 → 高级与兼容 →「浅色玻璃（实验）」；浅 / 深主题下该页签本来就被锁，这一行还按 `themeMode === "glass"` 与主题服务是否可用再 gate 一次（非分段渲染路径与侧栏同样隐藏）。切到浅 / 深主题时这一行隐藏、取值保留，回到玻璃主题按原档恢复。
- **机制**：玻璃主题现在向宿主 `theme` 服务注册**两个** id —— `wallpaper-glass`（`colorScheme: dark`，历史默认）与 `wallpaper-glass-light`（`light`）；`glassScheme` 只回答「当前 setTheme 该落到哪个 id」。`register()` 同 id 二次注册会抛，所以两个 id 在 attach 时一次注册完、且必须早于 `theme/change` 订阅（register 自己会 publish 一次）。浅色档不是第三套配色：宿主按 `colorScheme` 摘掉 `body[data-ds-dark-theme]` 并换浅色令牌，样式表里既有的浅色基底与深色孪生自动接管 ⇒ **零 CSS 改动**。
- **文字阴影**：深 / 浅**分档记忆**（localStorage 键后缀 `:light`）。浅色玻璃是深字，首次进入默认关（深字叠黑色阴影会糊）；切档时把旧档的选择记下、按新档的默认 / 记忆恢复一次，避免从深色玻璃带着黑阴影切过去。
- **自愈**：`glassThemeReassert` 不再只看「模式是不是 glass」，还看「活动 id 是不是当前档的目标 id」⇒ 设置切了浅色、宿主还停在深色 id 时会拉回；`theme/change` 里「外部接管」的判据也从模式串改成**活动 id**（原写法 `"glass" !== "wallpaper-glass"` 恒成立，双 id 之后会把自己的一次切换误判成外部接管、多写一遍设置）。
- **兜底**：老配置缺 `glassScheme` ⇒ 默认 `dark`，观感逐字节不变；宿主没有 theme 服务（旧版宿主）时整行隐藏，不会给出一个点了没反应的开关。
- **本版不含「跟随系统」**：宿主在 `preference` 是自定义主题 id 时不会响应系统明暗切换（它的 `prefers-color-scheme` 监听只在 `preference === "system"` 时 publish），自动跟随需要插件自己挂媒体查询再切 id，留作后续。
- **落地**：`glassScheme` 进设置真源（`KINDS` / `DEFAULTS` / `RESET_MODULES.glass` / `RESET_TABS.appearance` / `SETTINGS_NAMESPACES.appearance`），8 套出厂预设各补 `"glassScheme": "dark"`，设置夹具按 `--intend host:glassScheme --intend client:glassScheme` 重录；`verify-glass-theme` 改成双 id 断言（注册两次 / 浅档 setTheme / dispose 两次），`verify-scene-live` 的侧栏自由变量表补 `onGlassScheme`。

#### 主题基底：两套冷色 + 自动接管玻璃底色（#490 / #491）

- **新增「玄紫夜阑」（`obsidian-violet`）与「冰蓝极光」（`ice-blue-aurora`）**：前者是近黑深紫纯色沉底 + 克制冷紫轮廓边（刻意不带「星语紫夜」的粉色薄雾与 135° 斜向星轨纹），后者是高纬冷青冰白极光幔带 + 霜晶微芒，与既有的深海蓝「沧海浮光」清晰区隔。基底由 6 套扩到 8 套，只扩 `GLASS_THEME_BASE_VALUES` 的枚举、**不新增设置键** ⇒ 出厂预设与历史配置零破坏；面板色块、中英词条、令牌契约与 `#477` 回归判据同步。
- **非「纯净官方」基底自动接管玻璃底色**：`[data-we-shell-backdrop="1"]` 绕开手动 `glassColor`，以基底专属的 `--we-base-shell-solid` 按用户当前透明度（下限 `0.40`）混色透出壁纸，再单层叠光学纹路与冷暖光晕（去掉双重叠底发灰）。同时「玻璃底色」行显示红框 `×` 禁用态并标注「已由主题基底接管」—— **已保存的参数一个都不改**，切回「纯净官方」即刻恢复自定义。
- **层次微调**：14px 内圆角画窗的 1px 框线（`--we-stage-frame-ring`）与顶部边缘高光跟随基底主色；SVG 纹理平铺单元收到 `220–280px`（契合 260px 侧栏宽度）；「玄紫夜阑」改用低饱和墨黑曜紫 `#090712` + 纵向丝缎折光幔带 + 珍珠月银描边。

#### 追光可调与设置窗静态高光（#482 / #479）

- **设置窗不再跟鼠标画追光**：玻璃光学运行时把设置窗（以及它内部的 `.we-picker` 面板）标成「静态高光」，不再写 `--we-optics-x/y`，光圈停在 CSS 兜底的 `-1000px`；折射滤镜与固定边缘高光照旧。
- **追光三档**（外观 → Beta →「透镜折射与追光」）：形状 = 横向椭圆（默认，与接线前逐像素一致）/ 正圆 / 竖向椭圆；大小 40–200%；亮度 0–100%。亮度 0% 时 `pointermove` 直接早退（不写坐标、不排 rAF），这一档就是性能开关。几何由纯函数 `glassGlareGeometry()` 算，缺变量时 CSS 兜底值仍是原数字 ⇒ 老配置升级后观感不变。
- **设置页标题条**：`.we-picker__card-head` 从「一条 1px 底边线」改成透明底 + 12px 圆角整圈描边，与下面同样圆角的分组卡片对齐。
- **默认值没动**：`glassOptics` 仍是 `false`，Beta 仍是 Beta —— 按 #378 的 A/B（Arc B580，滚动相邻绘制间隔中位数 ~43ms 开 vs ~16ms 关），这块成本是实打实的，本版只把它拆成可关闭 / 可调。

#### 透明设置卡片与透明设置窗（#505 / #494、#513 / #508）

- **透明设置卡片**（`glassSettingsCardsClear`，默认关）：外观 → 主题与配色新增开关，开启后去掉分组卡片自带底色、透出设置窗玻璃；边框、圆角、模糊与折射照常保留。
- **透明设置窗底色**（`glassSettingsWindowClear`，默认关）：把壁纸引擎设置窗的玻璃底色与宿主 Modal 遮罩一起去掉，调壁纸与玻璃参数时能看清后方画面；`backdrop-filter` 雾化、折射滤镜、轮廓阴影与卡片底色都保留（卡片底色由上一个开关独立控制）。切回 DSH 通用设置页时 `.we-picker` 卸载，`:has()` 自动停止匹配，效果立即恢复。
- **边界（都写进判据）**：逐面策略为「保留原生」时该行不渲染；文案补一句「壁纸较亮时文字对比度可能下降」；遮罩令牌只能挂 `body`，开关期间从设置页弹出的其它 `role="dialog"` 会继承透明遮罩。

#### Beta 底栏状态数据条纳入玻璃（#493）

- 新增子开关 `glassBetaStatusDock`（**默认开**，仅 Beta 内圆角开启时展开）：把输入框下方的状态统计条（轮次 / 速率 / token / 上下文占用环）按顶沿收进主画窗的 SVG 挖孔，1px 内圆角框线贴着状态条上方走，状态条本身收紧为 18px 精巧底栏（`zoom: 0.9`），并给输入卡留 18px 底部间距。零额外模糊层；关 Beta 或关子开关时干净摘除。

#### 代码块贴顶标题条两个开关（#474）

- 设置 → 外观 → 玻璃 UI → 对话区（侧栏快调面板同一处）新增两个**默认关**的开关：「代码块标题条原生实底」（`codeBannerNative`：宿主不透明底 + 摘霜 + 停掉滚动裁切动画）与「代码块标题条不吸顶」（`codeBannerUnstick`：把 `sticky` 按回 `static`）。两挡互相独立、可同时开，默认关 = 与改动前逐值一致；只作用于标题条，不动代码块正文、行内代码与表格。
- 顺手修掉一个真问题：首版处理器只接到设置页的 ctx，侧栏快调面板漏传 ⇒ `Toggle` 的 `onChange` 是 `undefined`，开关点不动也不报错。现在两个 ctx 都必须提供处理器，并由守卫钉住。

#### 新增：批量导入、滚动提示与卡片角标（#509 / #500 / #506）

- **多选批量导入**：图片与 MP4 壁纸的 `<input type="file">` 打开 `multiple`，设置页与侧栏两个入口都支持；按顺序流式上传、逐个进度提示，末尾给新增 / 去重 / 失败汇总并只刷新一次目录。
- **设置页滚动提示**：滚动容器补细滚动条（`scrollbar-width: thin` + `scrollbar-gutter: stable`），底部还有内容时出现粘底引导条，点击平滑下滚 —— 「启动时暂停」这类沉在下面的分组不再找不到。
- **卡片角标横向排布**：类型与来源并排靠左、直播 / 当前使用靠右，统一 17px 高 / 9.5px 字号；「场景」标签补深色半透明底（`rgba(18, 22, 30, 0.84)`），纯黑封面上不再与「WE 内置」纵向错位；悬停或聚焦卡片时自动隐藏角标，避免遮挡右上角操作按钮。
- **字体探测暂停**：批大小从 8 降到 4、离屏容器启用 `contain: strict`、重批超过 40ms 让出 16ms 帧预算，并按列表哈希 + UA 持久化探测结果；面板关闭时保留断点并暂停后台探测，重新打开从断点续扫（与下一节的 #502 一起看）。

#### 新增：侧栏壁纸页分段导航（#504 / #503）

- 侧栏「壁纸」页从「两个按钮争一个内容区」改成三档分段 bar：**壁纸库 / 创意工坊 / 壁纸属性**，与「外观与玻璃」页同一套 `wePmxSubBar` 构件、同一套观感。Steam 与创意工坊设置现在进档就能看到，不用再点「创意工坊」按钮。
- 档位记忆走 localStorage（`qp-wallpaper-subtab`，纯 UI 状态、不进 `config.json`）；升级前「属性面板开着」的用户落到「壁纸属性」档，其余落库档。属性档在「这张壁纸没有作者属性」与「正在读取这张壁纸的属性…」时都有说明文案，内容区永远有东西。

#### 新增：场景实时渲染可选原始画质（#484 / #250）

- 软件渲染（Hyper-V / 远程桌面 / 无 GPU 加速）下，引擎会主动把贴图压到 0.6 省电档、画布 DPR 封顶 0.5，4K 场景壁纸被降采样后明显发糊。现在「播放 → 实时渲染 → 渲染高级参数」新增 `sceneRenderQuality`（`auto` 默认 / `native` 原始画质）与 `sceneRenderDpr`（DPR 上限 0.75 / 1 / 1.5，默认 1）。
- **不改引擎**：`native` 只是给渲染页 URL 追加引擎已内建的 `resources=native` 与 `renderDpr=<n>` 两个覆盖，并把该键并入 `layerWantKey`（不改 key 就不会重建渲染页，开关会静默失效）。默认 `auto` 时 URL 不追加任何参数 ⇒ 升级后逐字节一致；检测到软件渲染时画质行会说明自动档压了什么、原始档的代价（提报人 4K 实测约 14fps）。

#### 卡顿、冻结与资源

- **长会话切回标签页冻结 1.5–3.5 秒（#485 / #487 / #497）**：两刀。第一刀去掉 `weSurfaceCandidates()` 里用 `getClientRects()` 判「面板是否在布局里」的写法（每个面板一次全文档强制重排），根叶矩形每轮只读一次，emit 链上的刷新在「刚回到可见的头 1.5s」按帧合并，>20k 节点 DOM 静止时 refresh 间隔 ≥300ms。第二刀更彻底：**隐藏时不再动 DOM**（旧写法摘 18 个面的运行时标记、`remove()` 装饰根、断开 ResizeObserver，这些写让 52k 节点文档在回到前台时必须补一次布局），回到可见后的五条入口共用一轮并延后到 `requestIdleCallback`，干净时整轮跳过（零几何读、零 DOM 写）。实测「回到可见 → 第一帧」从 4478–4777ms 降到 122–138ms，>120ms 的几何读从 4 次降到 0 次。
- **「设置 → 外观」整窗冻死（#496 / #501 / #502）**：根因是本机字体的可用性检查在 **React 渲染期同步**跑 —— 257 个字体族塞进同一行（盒子宽 217,643px），一次全文档强制布局 2,092ms。现在 `filterUsableSystemFonts()` 变成只读缓存（渲染期一个 rect 都不读），探测分批在后台跑（每批 8 族、每族一行、读完即摘、批间 `setTimeout(0)` 让出主线程），状态行写「正在校验本机字体…」。另一半是**页签看门狗**：卡死过的页签下次启动不再自动恢复，回落到壁纸库并改写记忆，用户手动点仍可进；`picker-mount-slow` 与 `picker-mount-guard` 两条 diag 把「慢」和「死」分开记。
- **打开设置窗时 4K 视频壁纸让路（#476 / #498）**：设置窗那层全屏遮罩带 `backdrop-filter`，背后持续供帧的视频壁纸每帧都要整屏重新采样一次深霜（issue 实测 GPU 51.8% → 92.3%）。现在设置窗在场时把视频壁纸停在末帧、关窗立即恢复；万一壁纸还在动（图片 / 网页 / 场景），遮罩降到 `blur(2px)`。实测打开设置窗的绝对开销 131.6% → 1.0%。
- **面板打开时壁纸降到 15fps + 缩略图闲时预热（#469 / #473）**：面板可见时壁纸绘制降到 15fps（收起立即回 30fps），可见性用几何真相判定（`getBoundingClientRect` ∩ 视口 + `checkVisibility`），动画事件只当触发器；缩略图改后台串行预热，用户真实请求永远插队。隔离引擎实测：面板可见 ≈11fps、收起 ≈27fps；冷缓存预热 385 张、热缓存零空转。
- **日常卡顿与长跑泄漏（#499）**：思考态流式输出不再反复整页扫描；设置页 / 侧栏 / 壁纸库的 O(库存) 派生函数改单槽缓存；宠物鼠标指针的 4 条 window 监听成对摘除、旧渲染页不再被闭包钉住；宠物气泡配图从「开页无条件预取 ~6.9MB」改为首次使用按需拉；`/inventory` 序列化按引用缓存（8.4ms → ~0.02ms/请求）、`readConfig()` 按 mtime + size 缓存。
- **工坊卡住宿主与帧缓存只涨不降（#495）**：`/credentials` 轮询改异步遍历（2 万条目：原来卡 167ms 且界面完全不动，现在总时长 364ms 但事件循环照常转）；工坊下载不再一口气同步拷完；帧缓存新增回收 —— 启动 3 秒后按「现算缓存键、只删再也命中不了的产物」清理（本机实测 41.8MB 里 22.5MB 是死键），读不到任何一个源就整轮不删；设了「永不保存密码」后下载不再去解密盘上的旧密码。
- **全量性能审计（#523）**：P1 13/13、P2 21/23、P3 4 项。侧栏进过工坊后轮询不再永久运行（按面板可见性与档位启停，owner 区分侧栏档与设置页档）；玻璃行状态探测停用档退到 30s；滚动改为 150ms trailing 节流；`body.style` 与四个门控属性「值没变就不写」；ffmpeg 校验按 `path + size + mtime` 记忆化（不再每张缩略图重算 70–130MB 的 sha256）；场景音频只读 PKG 索引头 + 命中条目；`/scene-files` 每子资源少一次 `stat`；MP4 探测命中 moov 后不再分配 / 读取尾部 8MB；工坊已完成下载任务只保留最近 50 条。

#### 修复

- **手机输入框整块消失 / 桌面 App 拉绳点不动（#480 / #471 / #481）**：dsh-mobile 的移动布局不重组 composer DOM，玻璃配方里「霜层搬 `::before` 且 `z-index:-1`」的前提不成立，霜层沉到不透明面板背后 ⇒ 输入框整块不可见；现在检测到 dsh-mobile 的公开标记（`data-dsh-mobile-center` / `data-dsh-mobile` / `.dshm-main`）就把 composer 走「输入框原生实底」同一条 CSS 通道退回原生，**不改写用户设置值**（dsh-mobile 可能晚挂载，加一次 600ms 起、最多三次的复查）。拉绳的停靠位正好落在桌面壳顶栏的 `-webkit-app-region: drag` 拖拽区里，Electron 对 drag 是几何挖除 ⇒ 给 `.we-rope` 补 `no-drag`。
- **网页壁纸的分层立绘 / 视差退回静态帧（#475 / #488）**：入口 HTML 里写死在标签上的 `<img>` / `<video>` 没有 `crossorigin`，浏览器按 no-cors 取图 ⇒ 响应 opaque ⇒ 画布 taint ⇒ 当 WebGL 纹理上传时 `texImage2D` 抛 `SecurityError`。现在 `injectEntryHtml()` 先做一次标签级重写，只给**相对入口目录**、且本来没有 `crossorigin` 的媒体标签补 `crossorigin="anonymous"`；带 scheme、协议相对、根相对、混合 `srcset`、别处 `<base href>` 一律跳过（补了反而会让图片直接加载失败）；改写排在 shim 早退之前，幂等，任一步抛错回退原 HTML。
- **新会话空态下 Beta 内圆角玻璃与主题基底一起消失（#478 / #489）**：`findWeStageFrameElement()` 只查 4 个活跃对话锚点，新会话空态一个都不存在 ⇒ `stageRects` 为空 ⇒ 摘掉 `body[data-we-shell-cutout]`。现在加一级回退锚点（`[data-slot="main.conversation"]` / `[data-conversation-region]` / `[data-composer-seat]`），复用既有的向上回溯与 `>= 220x180` 判定，活跃会话行为零变化。
- **壁纸诊断把日志丢给别的插件（#507 / #510）**：应用源根 `/diag` 被别的插件先注册时，注册面容错把撞名当成「1.3.3 残留」吞掉，渲染页与客户端上报于是悄悄落到对方处理器里。现在两条上报都改走本插件自己的 `${BASE}/diag`，应用源不再注册根路径（媒体源上的根 `/diag` 保留为升级兼容落点）。

#### 内部：预设顺序、数据目录与守卫覆盖（#470 / #512 / #511）

- **出厂预设顺序固定（#470）**：新增 `FACTORY_PRESET_ORDER` 作为唯一顺序来源（「紫色心情」此前按文件名排序落在最后，现在固定到第四位）；`PRESET_RETURN_MAX` 由清单长度派生，`GET /glass-presets` 增加 `userMax`，面板的槽位 / 保存禁用 / 上限提示 / 套用文案都读它 ⇒ 以后增删预设只需改清单与 JSON。另把「黑客绿(Fish)」改名「黑客绿」（面板词表与中英词条同步）。
- **数据目录声明（#512 / #442）**：`package.json` 补 `dsh.dataDirs` v1（嵌套 `children`）—— `.dsh-wallpaper-engine` 为 `config`（`include` 只收 `config.json`，支持 `allowOutsideHome` 整体搬出主目录），`fontsets` / `glass-presets` / `avatars` / `mascot` / `overrides` / `live-frames` / `thinking` 为 `assets`，`uploads` 为可选 `assets`（默认不勾选），`cache` 为 `cache`。当前 dcm 0.13.0 只认扁平条目，这条声明要等它下次发版才真正生效。
- **守卫覆盖表（#511）**：`GUARD-MAP` 重算，补上 #509 合并后新增的两处守卫覆盖。

#### 诊断：停顿归因、现场切片、多代轮转（#486 / #516 / #270）

- **新增：`live-guard` 的 stall 行带 `via=` 与 `attr=`，把「主线程被占」拆成可归因的两半（#270）**。`longtask` 的 `attribution[].containerType` 以前只取了 `duration` 就扔掉 —— 现在 `attr=iframe` 表示长任务落在场景 / 网页渲染页（帧循环被饿死），`attr=window` 表示落在宿主窗口（DOM / 玻璃 / React 提交），`via=heartbeat` 表示只有心跳迟到、没有 longtask 记录，`via=loaf` 表示来自 LoAF。45 天来这条 issue 卡的就是这一格：没有它，1.2 s+ 的停顿只能停在「共享渲染线程」这个定位上，分不出该往哪一侧修。
- **新增：LoAF（`long-animation-frame`）观察器**。比录 trace 省事：entry 直接给「哪个脚本 / 函数」（`fn=`）、`invoker` 与 style+layout 时长（`sl=`），不用装工具、不用开调试端口。与 longtask 在 1 s 内去重 —— 同一次停顿不会在档案里变两行。
- **改：页面隐藏 / 壁纸未播放时的停顿改为 record-only**（`stall=…ms record-only hidden=0 playing=1 glass=on`）。旧实现第一行就 `return`，仪表恰好在最该记的那一刻缺席（报告人 2026-12-01 指出）。只留证据：不降帧、不写 `liveGuardUntil`，节流与玻璃关同规格但计数分开。
- **改：诊断轮转从 1 代改为 3 代**（`http.jsonl` + `.1` + `.2`，目录硬上界 24 MB）。单代 8 MB 几小时就翻，冻结前后那几分钟会被下一批 `live-fps` 采样直接冲掉。
- **新增：进入一次 stall 时另存现场切片** `~/.dsh-wallpaper-engine/diag/stall-<ts>.jsonl`。写的是宿主环形缓冲里最近 400 行（含请求记录、渲染页告警、客户端上报），10 s 节流、最多保留 10 份 —— 冻结那一刻主线程什么都写不出来，能保住的是它倒下之前的上下文。同一毫秒撞名时文件名追加 `-<n>`，绝不覆盖前一份现场。
- **新增：宿主侧「客户端心跳沉默」检测**。整页冻结在档案里的形状是「什么都没写」，所以只能反过来记：`live-fps` 心跳若在上一条指示 `playing=1` 之后断流 ≥15 s（且 ≤5 min），下一条到达时先补一行 `client-silent gap=<ms>`。超过 5 分钟按关页 / 休眠 / 换壁纸处理，**不记** —— 宁愿漏也不要制造假现场。窗口门控在纯函数 `clientSilenceGap()` 里，判据可直接喂边界值。
- **判据**：`verify-host-diag` 新增 S1–S4（触发 / 节流 / 只认 stall 行 / 份数上界，各配一个变异体）与 B5（多代轮转，`.2` 丢弃、`.1`→`.2`、base→`.1`）；`verify-scene-live` 新增三条（`via=`/`attr=`、record-only 在降帧之前、LoAF）；`verify-logging` 新增 R6（沉默窗口的 15 s / 5 min 边界 + 两条负对照）。



#### 升级注意

- **玻璃明暗默认仍是深色**：`DEFAULTS.glassScheme` 没动。v8 及更早、带版本号的存档与 1.5.2 之前导出的预设缺这个键 ⇒ 按 `auto`（跟随宿主当前明暗）处理；显式写过 `dark` / `light` 的一个都不动；新用户仍是深色玻璃。三档入口在「外观 → 主题模式 → 高级」。
- **出厂预设换了一套**：「可读优先」被「浅色壁纸专用」顶替（出厂仍是 8 套）。套过「可读优先」的人设置不变；隐藏 / 删除过它的人只留一个墓碑文件，不影响其它预设。「翠色晨纱(beta新外观)」改名「翠色晨纱」。
- **出厂预设顺序固定**：「紫色心情」从最后一位固定到第四位。
- **卡死过的设置页签不再自动恢复**：下次启动回落到壁纸库并改写记忆；手动点它仍然进得去。
- **打开设置窗时视频壁纸暂停**：关窗立即恢复播放；图片 / 网页 / 场景壁纸不暂停，但全屏遮罩降到 `blur(2px)`。
- **工坊下载历史只保留最近 50 条**已完成 / 失败任务，更早的会被淘汰（进行中 / 排队中不动）。
- **主题基底接管玻璃底色**：启用非「纯净官方」基底时「玻璃底色」行变为禁用态，已保存的参数不改，切回「纯净官方」即刻恢复。
- **透明设置卡片（`glassSettingsCardsClear`）与透明设置窗底色（`glassSettingsWindowClear`）默认关**；Beta 底栏状态数据条（`glassBetaStatusDock`）默认开，仅在 Beta 内圆角下生效。
- **诊断日志目录硬上界 24 MB**（`http.jsonl` 三代轮转），现场切片最多 10 份、每份是最近 400 行。

### v1.5.2（外观与玻璃重构 · 安全加固 · 助手回复气泡 · 对话区薄纱 · 第 8 套预设，2026-12-04）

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
