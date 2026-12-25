/**
 * i18n-copy-ext.js — 英文词表域：扩展页签 · 关于页签 · 更新公告（ext-* · panel-tabs）
 *
 * 本域词条**原样搬自** `src/i18n/i18n-copy.js`（拆分属纯搬移：中文键与英文值一行未改、顺序未动）。
 * 组装点在同族的 `src/i18n/i18n-copy.js`（composer）；域模块必须排在 composer **之前**登记进
 * `scripts/build-client.mjs` 的 INLINE_MODULES —— 构建期内联进同一工厂作用域，顶层读受 TDZ 约束。
 * 只读不写：纯数据，不得有可执行语句。守卫判据见 `test/verify-i18n.mjs`（族读法 test/tools/src-scope.mjs）。
 */
const WE_I18N_EN_EXT = {
  // ── src/panel-tabs.js · 「扩展」页签（模块注册表 + 空态）──
  //    页签标签「扩展」本身在 src/client.js 的 PICKER_TABS 里，键登记在上面的
  //    `// ── src/client.js ──` 段（一张表，两处共用）。
  "扩展模块": "Extension modules",
  "还没有可用的扩展模块": "No extension modules yet",
  "后续新增的功能会以模块形式收在这里，每个模块自带它的控件": "Features added later are collected here as modules, each with its own controls",

  // ── packages/fx/src/ext-fx.js · 「扩展」页签二号模块（点击效果与拖尾效果）──
  //    范围/默认值不在这里写死：真源是 lib/settings-schema.js 的 14 个 `fx*` 键。
  //    最后那几条是**通用档位名**（混合模式与配色档），登记在本段。
  "点击效果与拖尾效果": "Click and trail effects",
  "在壁纸之上叠加随光标响应的点击与拖尾效果：整层在界面之后，不会挡到任何控件": "Overlays click and trail effects that follow the cursor on top of the wallpaper: the whole layer sits behind the interface, so it never blocks a control",
  "启用点击与拖尾效果": "Enable click and trail effects",
  "点击效果": "Click effect",
  "点击样式": "Click style",
  "涟漪": "Ripple",
  "从点击处扩散的圆环": "Rings spreading out from the click",
  "星火": "Sparks",
  "向四周飞散的亮点": "Bright dots flying outward",
  "两者": "Both",
  "圆环与星火一起": "Rings and sparks together",
  "半径": "Radius",
  "点击光晕": "Click glow",
  "拖尾效果": "Trail effect",
  "拖尾样式": "Trail style",
  "彗尾": "Comet",
  "一条渐隐的光带": "A single fading band of light",
  "星尘": "Stardust",
  "留在原地的亮点": "Bright dots left behind in place",
  "拖尾时长": "Trail duration",
  "光标停下后，轨迹在这段时间里淡完": "After the cursor stops, the path fades away over this long",
  "拖尾粗细": "Trail width",
  "拖尾光晕": "Trail glow",
  "效果配色": "Effect colors",
  "用「外观」里选的配色": "Uses the accent color from Appearance",
  "彩虹": "Rainbow",
  "每次效果的色相都不一样": "Every effect gets a different hue",
  "用下面选的那一个颜色": "Uses the single color picked below",
  "自定义颜色": "Custom color",
  "不透明度": "Opacity",
  "混合模式": "Blend mode",
  "滤色": "Screen",
  "正常": "Normal",
  "叠加": "Overlay",
  "正片叠底": "Multiply",
  "变亮": "Lighten",
  "跟随主题色": "Follow theme color",

  // ── packages/parallax/src/ext-parallax.js · 「扩展」页签三号模块（3D 效果）──
  //    范围/默认值不在这里写死：真源是 lib/settings-schema.js 的 11 个 `parallax*` 键
  //    （插件槽位那一档的缺省值是 packages/parallax/src/parallax-layer.js 的 PARALLAX_PLUGIN_DEFAULT）。
  //    这一节刻意不登记 `%`（SliderRow 的单位后缀是代码里的字面量，不进词表），
  //    也没有与另两个模块共用的键 —— 文案都是这一个模块自己的。
  //    距离的口径只有一条：**最大位移 = 屏幕最长对角线的百分比**。
  "3D 效果": "3D effect",
  "启用 3D 效果": "Enable 3D effect",
  "背景": "Background",
  "背景缓动距离": "Background travel",
  "光标贴到屏幕角时，壁纸挪动的距离占屏幕最长对角线的百分比（壁纸会同时放大同样多，免得边上露出底色）": "How far the wallpaper travels, as a percentage of the screen's longest diagonal, when the cursor reaches a screen corner (the wallpaper is scaled up by the same amount, so no base color shows at the edges)",
  "吉祥物跟随": "Mascot follows",
  "原生前端": "Built-in interface",
  "界面元素跟随": "Interface follows",
  "会话文本区距离": "Conversation area travel",
  "长回复所在的整块文本区自己的最大位移：光标贴到屏幕角时它最多挪出屏幕最长对角线的百分之几（0 = 这一组完全不跟）": "Maximum travel of the whole text area that long replies live in, on its own: the percentage of the screen's longest diagonal it can move when the cursor reaches a screen corner (0 = this group does not move at all)",
  "输入卡片距离": "Composer travel",
  "底部输入卡片自己的最大位移：默认比文本区大一点，看着更靠前、纵深更明显（0 = 这一组完全不跟）": "Maximum travel of the composer at the bottom, on its own: by default a little larger than the text area, which reads as the nearest layer and makes the depth clearer (0 = this group does not move at all)",
  "侧栏距离": "Sidebar travel",
  "左侧栏自己的最大位移：它比文本区更靠后，想让它更沉就调小（0 = 这一组完全不跟）": "Maximum travel of the left sidebar, on its own: it sits further back than the text area, so lower values read as more distant (0 = this group does not move at all)",
  "用户气泡距离": "User bubble travel",
  "你的消息气泡在会话文本区之外「再多走」的一份距离：0 = 气泡只跟着文本区一起动，调大就比周围的回复更靠前": "An extra distance your message bubbles add on top of the conversation text area: 0 = bubbles only move with the text area, and higher values put them in front of the replies around them",
  "插件前端": "Plugin interface",
  "第三方插件前端跟随": "Third-party plugin interface follows",
  "下面是运行期认到的、由别的插件注册进来的前端元素组（槽名就是它的身份）：一行一个，0 = 这一组完全不跟。组里出现固定在屏幕上的元素（下拉、浮层一类）时，这一组整组都不跟": "Below are the front-end element groups discovered at runtime that other plugins registered (the slot name is the identity): one row each, 0 = that group does not move at all. If the group contains a fixed-position element (a dropdown or popover, say), the whole group stays still",
  "还没认到别的插件注册的前端元素组：等它们的界面出现后，这里会自动多出对应的行": "No front-end element groups registered by other plugins have been discovered yet: once their interface shows up, the matching rows appear here automatically",
  "这一组自己的最大位移：光标贴到屏幕角时它最多挪出屏幕最长对角线的百分之几（0 = 这一组不缓动）。组里出现固定在屏幕上的元素（下拉、浮层一类）时，这一组整组都不跟": "Maximum travel of this group, on its own: the percentage of the screen's longest diagonal it can move when the cursor reaches a screen corner (0 = this group does not move). If the group contains a fixed-position element (a dropdown or popover, say), the whole group stays still",
  "缓动平滑": "Easing smoothness",
  "0 = 立刻跟手，越大越柔和（跟得越慢、停下后还会飘一小段才归位）": "0 = follows the cursor instantly; higher values are softer (it trails behind and keeps drifting a little after the cursor stops)",

  // ── src/extensions/ext-perf.js · 「扩展」页签四号模块（性能监控）──
  //    四项读数的标签里，`平均帧时间` / `本进程 CPU` 与属性面板共用，登记在
  //    i18n-copy-panel.js 那一段；`视频` / `实时渲染` 也是既有词条。这里只登记新键。
  "性能监控": "Performance monitor",
  "启用性能监控": "Enable performance monitor",
  "显示当前壁纸的渲染帧率、界面帧率与本进程 CPU；每秒采样一次，离开这个页签就停止": "Show the wallpaper's render frame rate, the interface frame rate and this process's CPU; sampled once a second and stopped when you leave this tab",
  "壁纸帧率": "Wallpaper frame rate",
  "界面帧率": "Interface frame rate",
  "网页自身帧率": "Web page's own frame rate",
  "等待画面": "Waiting for the picture",
  "已暂停": "Paused",
  "静态壁纸没有渲染帧": "Still wallpapers have no render frames",
  "等待视频": "Waiting for the video",
  "等待采样": "Waiting for a sample",
  "显示悬浮窗": "Show floating window",
  "关闭悬浮窗": "Close floating window",

  // ── src/extensions/ext-avatar.js · 「扩展」页签**第一个**模块（自定义会话头像）──
  //    范围/默认值不在这里写死：真源是 lib/settings-schema.js 的五个 `avatar*` 键。
  //    与别的模块共用的键（清除那种）**不重复登记** —— 上面已经有的直接复用。
  "自定义会话头像": "Custom session avatars",
  "启用自定义会话头像": "Enable custom session avatars",
  "给会话双方各配一张头像，消息像好友聊天一样": "Give both sides of the conversation their own avatar, like chatting with a friend",
  "图片导入时会缩到 1024px 以内；JPG / PNG / WebP 直接导入，SVG / GIF / BMP / AVIF 会在导入时转成位图。超过 1024×1024 或 4 MB 的图会被拦下，可选择自动压缩后导入。": "Images are scaled down to within 1024px on import; JPG / PNG / WebP import directly, while SVG / GIF / BMP / AVIF are converted to bitmaps on import. Images larger than 1024×1024 or 4 MB are rejected, with an option to auto-compress and import.",
  "「我」的头像": "Your avatar",
  "你的消息在右侧，头像跟着在右侧": "Your messages sit on the right, so your avatar does too",
  "「助手」的头像": "Assistant avatar",
  "助手的消息在左侧，头像跟着在左侧": "The assistant's messages sit on the left, so its avatar does too",
  "导入图片…": "Import image…",
  //    按模型区分助手头像（同一模块里的子节）：DEFAULTS 基线关（该键被预设排除，
  //    新装也取 DEFAULTS），每个模型一张脸。
  "按模型区分助手头像": "Per-model assistant avatar",
  "未单独配置的模型跟随全局助手头像；同一模型在各会话中共用头像。": "Models without an override use the global assistant avatar; the same model uses one avatar across conversations.",
  "已设置专属头像": "Custom avatar configured",
  "跟随全局助手头像": "Uses the global assistant avatar",
  "恢复跟随全局": "Use global avatar",
  "复用已配置头像": "Reuse a configured avatar",
  "当前模型：{model}（当前）": "Current model: {model} (current)",
  "模型：{model}": "Model: {model}",
  "当前选中：{model}": "Selected now: {model}",
  "还没识别到当前模型 —— 打开一个会话后再回来设置。": "No current model detected yet — open a conversation and come back to set this up.",
  "暂时读不到模型列表：下面列出当前识别到的模型和已配置头像的模型。": "The model list is unavailable right now: the detected current model and models with configured avatars are listed below.",
  "添加模型": "Add a model",
  "+ 添加模型…": "+ Add a model…",
  "没有可添加的模型": "No models left to add",
  "已达到模型头像上限（{max}）": "Per-model avatar limit reached ({max})",
  "已达到 {max} 个模型专属头像上限，请先让一个已有模型恢复跟随全局。": "You have reached the {max} per-model avatar limit. Switch an existing model back to the global avatar first.",
  "复用失败：该头像文件已不存在或不可用": "Reuse failed: that avatar file no longer exists or is unavailable",
  "模型头像": "model avatar",
  "导入中…": "Importing…",
  "头像大小": "Avatar size",
  "圆角强度": "Corner roundness",
  "助手头像间隔": "Assistant avatar spacing",
  "条": "rows",
  "每过这么多条可见的思考 / 工具调用 / 回复，就在下一条助手消息前再显示一次头像。1 = 每条都显示，越大越稀。": "Every this many visible thinking / tool-call / reply rows, show the avatar again before the next assistant message. 1 = every message, larger = sparser.",
  "100% = 正圆（默认），50% = 大圆角方块，0% = 直角方形": "100% = a full circle (default), 50% = a rounded square, 0% = sharp corners",

  // ── src/extensions/ext-assistant-bubble.js · 「扩展」页签「助手回复气泡」模块──
  "助手回复气泡": "Assistant reply bubble",
  "开启助手回复气泡": "Enable assistant reply bubble",
  "给助手回复垫一层可调气泡，壁纸上的正文更好读": "Put a tunable bubble behind assistant replies so the text stays readable over a wallpaper",
  "壁纸垫底时，DSH 的助手回复是纯正文、没有卡片底，亮色壁纸下读起来吃力。打开后助手回复会收成一条随内容变宽的气泡（带边框与阴影），只在有壁纸时生效；关闭即逐字节恢复原样。默认关。": "With a wallpaper behind it, DSH's assistant reply is plain body text with no card background, which is hard to read over a bright wallpaper. Once on, each assistant reply shrinks into a bubble that grows with its content (with border and shadow), and only applies while a wallpaper is showing. Turning it off restores the original rendering byte for byte. Off by default.",
  "背景雾化": "Background blur",
  "气泡背后的背景模糊强度。0 = 只垫底色、不模糊（默认，合成开销最低）；长会话滚动卡顿时保持 0。": "How much the background behind the bubble is blurred. 0 = background colour only, no blur (default, lowest compositing cost); keep it at 0 if long conversations stutter.",
  "自定义背景色": "Custom background colour",
  "气泡背景色": "Bubble background colour",
  "气泡背景的底色（与不透明度叠加）；默认白。": "The bubble's base colour (combined with opacity); white by default.",
  "气泡不透明度": "Bubble opacity",
  "气泡底色的不透明度：越大越遮壁纸、正文越清楚；默认 58%。": "Opacity of the bubble fill: higher hides more of the wallpaper and makes the text clearer; 58% by default.",
  "气泡圆角": "Bubble corner radius",
  "四角统一圆角；左下角由下一项单独控制（默认 18px，像一条聊天气泡）。": "Uniform corner radius; the bottom-left corner is controlled separately below (18px by default, like a chat bubble).",
  "左下角圆角": "Bottom-left corner",
  "气泡左下角的圆角（聊天尾巴）。设成与「圆角」相同 = 四角全圆；默认 7px。": "The bubble's bottom-left corner (the chat tail). Set it equal to the corner radius for a fully rounded bubble; 7px by default.",
  "内边距（上下）": "Padding (top/bottom)",
  "气泡内文字与上下边的距离；默认 14px。": "Distance between the text and the bubble's top/bottom edges; 14px by default.",
  "内边距（左右）": "Padding (left/right)",
  "气泡内文字与左右边的距离；默认 18px。": "Distance between the text and the bubble's left/right edges; 18px by default.",
  "气泡最大宽度": "Bubble max width",
  "0 = 跟随内容列（默认，约 680px − 32px）；大于 0 时固定为这个宽度，窄于内容列时仍取 min(100%, 该值)。": "0 = follow the content column (default, about 680px − 32px); above 0 the bubble is capped at that width, still min(100%, value) on narrow panes.",
  "气泡边框": "Bubble border",
  "气泡阴影": "Bubble shadow",

  "仅支持 JPG / PNG / WebP 图片": "Only JPG / PNG / WebP images are supported",
  "仅支持 JPG / PNG / WebP / SVG / GIF / BMP / AVIF 图片": "Only JPG / PNG / WebP / SVG / GIF / BMP / AVIF images are supported",
  "这张图无法直接导入：{why}。": "This image cannot be imported directly: {why}.",
  "原图 {w}×{h}，超过 1024×1024 上限": "the original is {w}x{h}, over the 1024x1024 limit",
  "原图 {mb}，超过 4 MB 上限": "the original is {mb}, over the 4 MB limit",
  "原图 {w}×{h}、{mb}，同时超过 1024×1024 与 4 MB 上限": "the original is {w}x{h} and {mb}, over both the 1024x1024 and 4 MB limits",
  "可以点下面的按钮自动压缩后再导入：等比缩到 1024×1024 以内、优先 PNG 无损编码（只有 PNG 装不下才转视觉无损 WebP），压缩完仍然让你先裁切、可取消。": "Use the button below to compress and then import: scaled to fit 1024x1024, with PNG (lossless) preferred and a fallback to visually lossless WebP only when PNG will not fit. You still get to crop first, and can cancel.",
  "自动压缩后导入": "Compress and import",
  "压缩中…": "Compressing…",
  "压缩失败：{error}": "Compression failed: {error}",
  "导入失败：{error}": "Import failed: {error}",
  "宿主里没有{what}路由：重启 DSH 后再试（改过宿主代码要重挂，刷新页面不够）": "The host has no {what} route: restart DSH and try again (if you changed host code it must be re-mounted; refreshing the page is not enough)",
  "头像": "avatar",
  "立绘": "mascot art",
  "清除失败：{error}": "Clear failed: {error}",

  // ── src/panel-tabs.js · 「关于」页签（简介 / 致谢 / 仓库 / 交流群）──
  //    人名与项目标识不译（oneincase / YV3507 / WebWallGL / media-bridge / scene-gl…）；
  //    中文全角标点只出现在键里 —— 值里一律 ASCII（守卫会把全角标点当"中文"判红）。
  "关于": "About",
  "📖 项目简介": "📖 About the project",
  "🖼️ 壁纸引擎 · 让 DSH 的背后动起来": "🖼️ Wallpaper Engine · bring the space behind DSH to life",
  "把 Wallpaper Engine 的壁纸搬到 DSH 界面后面：视频直接播放，场景（Scene）与网页（Web）壁纸由内置的 WebWallGL 引擎实时渲染，再配上一整套液态玻璃界面改造 —— 你桌面上那张会动的画，现在就在对话背后放着。🎬✨": "Puts your Wallpaper Engine wallpapers behind the DSH interface: videos play directly, Scene and Web wallpapers are rendered live by the bundled WebWallGL engine, and the whole UI gets a liquid-glass makeover — the moving picture from your desktop now hangs behind the chat. 🎬✨",
  "壁纸默认全部来自你自己的机器（本机库 / WE 工程目录 / 手动上传），插件不联网也能用；只有你主动添加图片 URL / Bing 每日一图时才会联网下载，不会上传你的任何文件。🔒": "Wallpapers normally come from your own machine (local library / WE project folders / manual uploads), and the plugin works offline; it only goes online when you explicitly add an image URL / the Bing daily image, and it never uploads your files. 🔒",
  "🙏 贡献者致谢": "🙏 Contributors",
  "这个插件是许多人一起做出来的成果，谢谢他们：❤️": "This plugin is the work of many hands — thank you all: ❤️",
  "🧩 oneincase —— 内置 WebWallGL 实时渲染引擎与 media-bridge 媒体中间件的作者：场景 / 网页壁纸的实时渲染，以及 Windows / macOS / Linux 三平台的原生媒体链路，都建立在它们之上": "🧩 oneincase — author of the bundled WebWallGL live-rendering engine and the media-bridge media middleware: live rendering for Scene / Web wallpapers and the native media pipeline on Windows / macOS / Linux are both built on them",
  "🛠️ YV3507 —— 提交量最大的贡献者：从早期场景渲染器起步，到静态帧系列修复、液态玻璃令牌体系、实时帧链路与多轮大型重构，几乎每个里程碑都有他": "🛠️ YV3507 — the most prolific contributor: from the early scene renderer to the static-frame fixes, the liquid-glass token system, the live-frame pipeline and several large refactors — he is in almost every milestone",
  "🎨 yuxilao —— scene-gl 的 Linux 实时渲染管线（WebGL2 官方 shader 驱动）、轮换交接与 GPU 帧回填": "🎨 yuxilao — the Linux live-rendering pipeline of scene-gl (WebGL2 driven by the official shaders), rotation hand-off and GPU frame back-fill",
  "🐟 Fish-under-sea —— 项目协作者：桌宠联动（pet-link / dsh-pet-dshwe）与一键安装引导、出厂预设与液态玻璃宿主适配，以及侧边栏与设置界面 UI/UX 全面重构": "🐟 Fish-under-sea — project collaborator: desktop pet integration (pet-link / dsh-pet-dshwe) with one-click setup, built-in preset & liquid-glass host adaptation, and the full sidebar & settings UI/UX redesign",
  "🍎 Jerry —— 在三平台原生支持落地之前，macOS 侧的适配与贡献路径由他维护": "🍎 Jerry — before native support landed on all three platforms, he maintained the macOS port and the macOS contribution path",
  "🌟 还有 SiriLee、libiwolve、0-007pro、jujubaoj646-star、xiahou001、wilianyichen、hecoococ、ShamSky88、Rekk0、Y1X1n 等贡献者，以及所有通过 issue 反馈与 PR 参与改进的朋友 —— 谢谢你们！": "🌟 And SiriLee, libiwolve, 0-007pro, jujubaoj646-star, xiahou001, wilianyichen, hecoococ, ShamSky88, Rekk0, Y1X1n and many more, plus everyone who filed an issue or sent a PR — thank you!",
  "也谢谢上游 Wallpaper Engine 生态与 DSH 官方插件的作者们 —— 站在你们的肩膀上。🙇": "Thanks as well to the Wallpaper Engine ecosystem and the authors of the official DSH plugins — we are standing on your shoulders. 🙇",
  "⭐ 开源与支持": "⭐ Open source & support",
  "项目以 MIT 协议开源、完全免费。如果它让你的 DSH 好看了一点点，去仓库点一颗 ⭐ 就是最直接的鼓励～": "The project is MIT-licensed and completely free. If it made your DSH look even a little nicer, a ⭐ on the repo is the most direct way to say thanks!",
  "⭐ 去 GitHub 点亮 Star": "⭐ Star it on GitHub",
  "在浏览器里打开项目仓库": "Open the project repository in your browser",
  // 「重新查看本版更新公告」（关于页「开源与支持」节那枚按钮）：公告是等版本弹一次的
  // 展示面，看过就调不出来 —— 这条给用户一条重看路径（也顺带能再看到配图下的求星入口）。
  "重新查看本版更新公告": "Show this version's update notice again",
  "再弹一次本版更新公告（含配图下方的求星入口）": "Show this version's update notice once more (it carries the star entry under the art)",
  "⭐ 正在获取 star 数…": "⭐ Fetching star count…",
  "⭐ 当前 {count} star": "⭐ {count} stars right now",
  "⭐ 当前 {count} star（{date} 取到）": "⭐ {count} stars (as of {date})",
  "⭐ 暂时取不到 star 数": "⭐ Star count unavailable right now",
  "来自 GitHub API 的实时数据（带缓存；拉不到时显示上一次取到的值）": "Live data from the GitHub API (cached; when GitHub cannot be reached the last known value is shown)",
  "这次没能连上 GitHub，显示的是上一次取到的一次值（不是实时数）": "GitHub could not be reached just now — showing the last value that was fetched (not live data)",
  "🔗 仓库地址（按钮打不开时可手动复制）：": "🔗 Repository URL (copy it manually if the button does nothing):",
  "想要新功能、遇到问题，或者想看看接下来要做什么，都欢迎来仓库提 Issue / PR —— 一起把它做得更好 🧰": "Want a new feature, hit a problem, or curious what is next? File an Issue / PR in the repo — let's make it better together. 🧰",
  "💬 加入交流群": "💬 Join the community",
  "卡住了、想吐槽、或者想第一时间拿到新版本，都欢迎来群里找我们 👋": "Stuck, want to vent, or want new versions the moment they land? Come find us in the groups. 👋",
  "🐧 QQ 群 · DSHWE | LLM 赛博算命群": "🐧 QQ group · DSHWE | LLM fortune-telling",
  "🎵 抖音群 · dsh 交流群": "🎵 Douyin group · dsh community",
  "QQ 群二维码": "QQ group QR code",
  "抖音群二维码": "Douyin group QR code",
  "手机 QQ 扫码加入 · 群里见 👋": "Scan with QQ on your phone to join · see you there 👋",
  "抖音扫码加入 · 群号 252729465001": "Scan in Douyin to join · group ID 252729465001",
  "💌 感谢每一位使用者 —— 换上你喜欢的那张壁纸，这个插件就没白写。": "💌 Thanks to every user — put up a wallpaper you love and this plugin has done its job.",
  // ══ UPDATE NOTICE COPY（begin）══════════════════════════════════════════════
  // 本区段是**纯公告文案词条**：CI 的 `notice` 快通道只在这一段内放行"只改字符串内容"
  // 的提交（判据见 test/tools/ci-routing.mjs 的 judgeNoticeEdit：区块外逐字节一致 +
  // 区块内代码骨架一致）。增删键 = 改结构 ⇒ 骨架变 ⇒ 回落全量验证链。
  "🎄 祝大家圣诞快乐！": "🎄 Merry Christmas, everyone!",
  "这是 DSH Wallpaper Engine 在 GitHub 收获一万颗星后的第一个版本。谢谢每一位一直使用这款插件的朋友！": "This is our first release since DSH Wallpaper Engine reached 10,000 stars on GitHub. Thank you for making this plugin part of your day!",
  "我们把这 124 天的故事做成了一部 3D 公路电影，想邀请你和我们一起重走这段路。": "We turned those 124 days into a 3D road movie. Come along for the ride!",
  "体验《万星之路》 ↗": "Experience the Road to 10K ↗",
  "🎉 更新：DSH 0.4 兼容 · 电池省电三态 · 季节与灵宠 · 工坊下载 · WebWallGL 3.5": "🎉 Update: DSH 0.4 support · battery saver modes · seasons & pets · Workshop downloads · WebWallGL 3.5",
  "DSH 0.4 兼容": "DSH 0.4 support",
  "：安装门禁放行 0.4 并完成实机验证；新装时玻璃主题被宿主拉回深色的竞态也已修复。": ": the install gate now admits 0.4 after live verification, and the fresh-install race that let the host pull the glass theme back to dark is fixed.",
  "老宿主继续支持": "Older hosts stay supported",
  "：DSH 0.1、0.2、0.3 与各自的 React 版本都在支持范围内。": ": DSH 0.1, 0.2 and 0.3 and their React versions remain supported.",
  "电池省电三态": "Three battery modes",
  "：电池供电可选不处理、暂停或省电降档；降档不暂停壁纸，只把场景/网页实时渲染压到 30 fps 以内，接回电源自动恢复。": ": choose do nothing, pause, or power-saver on battery; saver does not pause the wallpaper — it caps live scene/web rendering at 30 fps and restores the user setting when power returns.",
  "季节与灵宠": "Seasons and pets",
  "：新增二十四节气与中西节日氛围、屋檐像素灵宠；聊天吉祥物与右栏壁纸入口也改为默认显示。": ": adds the 24 solar terms and Chinese/Western festival atmosphere, plus roof pixel pets; the chat mascot and right-sidebar wallpaper entry now show by default.",
  "更安静的后台": "Quieter background playback",
  "：新增播放模式，默认背景模式不再注入鼠标指针、也不采集系统音频；「自动暂停」拆成总开关与各个触发条件，并新增实时壁纸时停用右栏模糊的省电开关。": ": the new default Background playback mode stops pointer injection and system-audio capture; Auto-pause is split into a master switch and individual conditions, with a new switch to drop right-sidebar blur while live wallpapers play.",
  "工坊与壁纸库": "Workshop and library",
  "：工坊下载可看排队位次、阶段、速度与停滞提示，支持账密登录与 2FA；壁纸属性可选 WE「您的预设」，单文件上传新增 1/4/16GB 档。": ": Workshop downloads show queue position, stage, speed and stall hints and support password login with 2FA; wallpaper properties can load a WE saved preset, and the single-file limit adds 1/4/16GB tiers.",
  "：场景壁纸可选 FXAA / MSAA 抗锯齿，文字与字号支持热更新，静音时场景 BGM 不再占用音频设备；并带来一批渲染兼容与性能修复。": ": FXAA / MSAA anti-aliasing options for scene wallpapers, live text and font-size updates, and muted scene BGM no longer holds an audio device — plus a batch of rendering compatibility and performance fixes.",
  "本版已发布到 npm，可直接按包名安装。": "This version is published to npm — install it by package name.",
  // ══ UPDATE NOTICE COPY（end）════════════════════════════════════════════════
  // 配图 caption 与提示行不随公告换血（配图与"知道了"是稳定面），住在区块外。
  "两位戴着圣诞帽的角色庆祝 DSH Wallpaper Engine 收获一万颗星，感谢所有贡献者和用户。": "Two characters in Santa hats celebrate 10,000 stars for DSH Wallpaper Engine and thank all contributors and users.",
  // 公告配图下那行（求星入口）的文案与关于页那枚 Star 按钮**同一句** ⇒ 复用其既有词条
  //（上面 "⭐ 去 GitHub 点亮 Star"，151 行那份），此处**不得**再登记一份：
  // 同键重复会被 test/verify-i18n.mjs 的「词表内无重复键」判红（同名键在对象字面量里静默去重，
  // 后写的那份会被吃掉）。
  "升级后建议重启一次 DSH，改动才完整生效；本提示每个新版本只出现一次，点下方按钮关闭后不再弹出，想回顾可到「设置 → 壁纸引擎 → 关于」重看。": "Restart DSH once after upgrading so changes fully apply; this notice shows once per version — after dismissing it you can read it again in Settings → Wallpaper Engine → About.",
};

export { WE_I18N_EN_EXT };
