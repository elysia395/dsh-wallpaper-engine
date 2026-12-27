/**
 * update-notice.js — 更新公告（what's new）组件与哨兵，从 `src/client.js` 按族搬出，函数体逐字未改。
 *
 * 契约：
 *   1) 本文件不 import —— 构建期由 scripts/build-client.mjs 内联在正文之前，与正文同处一个扁平作用域；
 *      函数体引用的 selection / setSetting / setTransient / emit / weT / React 等自由名由正文与其它内联模块提供。
 *   2) 顶层状态只有字面量（若有）：不读正文的 const、不挂监听 ⇒ 无 TDZ 风险。
 */
// ── One-time "what's new" notice ─────────────────────────────────────────────
// The notice carries six user-facing stories (1.5.6):
//   ① skin-theme coexistence — a third-party Skin Center keeps its theme while
//      the plugin yields, then the saved plugin theme resumes when the skin leaves,
//   ② finer Settings scrim control — an off-by-default scrim-blur switch and the
//      renamed, width-aligned scrim-strength slider,
//   ③ WebWallGL 3.5.1 and load-failure recovery — the MDL shadow-shader fix
//      restores live scenes and trust modes, and load failures retry with fresh
//      inventory instead of persisting first-frame timeouts,
//   ④ power-saving controls in the right place — page-occlusion frame lowering
//      moves to Playback & power saving, and inner-shell blur yield defaults off,
//   ⑤ clearer switches and reset — one default source, controlled switches, and
//      the preset-only scope of Reset preset settings,
//   ⑥ compatibility — DSH 0.3 desktop updates no longer trip over the removed peer.
// The accent line below ① explains the intentionally smaller inner-mode workbench.
// The notice art (the no-Santa-hat 10,000-star thank-you poster, shipped as
// lib/about/update-notice.jpg and served by the /about-qr whitelist route — same
// family as the contact QRs, NOT inlined: see src/about-assets.js) thanks users
// without a seasonal greeting.
// The celebration link is available even if the poster cannot load.
// The dismissal version is stored WITH the
// settings (host file, port-independent) so it survives DSH Desktop's random
// --port restarts and never re-shows after being closed. Bump NOTICE_VERSION
// next release to announce something new again (swap the art bytes in
// lib/about/, the path stays put — ETag revalidation picks it up).
//
// ⚠️ 公告**等配图就绪才弹**（art-gate，见 UpdateNotice）：面板 bundle 宿主每次开页
// 都从磁盘现读，而后端路由只在 DSH 重启时换血 —— 更新后未重启的窗口期里，旧后端
// 的 /about-qr 白名单还没有 update-notice.jpg ⇒ 图 404。若照旧立刻弹窗，用户看到
// 裂图，而「知道了」一关整版公告永久退场，配图等于永远没人看到。
// ⚠️ 公告正文与配图是**随版本换血**的：改内容就要升哨兵（否则看过旧公告的用户永远看不到
// 新说明，改了等于没改 ⇒ 重弹一次是设计意图）。求星链接仍与海报一同展示。
// ⚠️ 哨兵只在**用户可见内容变化**时升：纯缺陷修复版不升（为一次 bugfix 重弹同样的六条，
// 是在消费用户的注意力）；正文换血时必须升，否则点过「知道了」的用户永远看不到新说明。
// 哨兵不能停在发版号上：用户写下的是当时的哨兵值，所以下次改公告必须再升。
const NOTICE_VERSION = "1.5.6";
// 配图就绪探针的节奏：HEAD 轮询到新白名单在场（=后端已重启）才弹；旧后端一直
// 不在场超过 WAIT 则降级为**无图**弹出（文案信息完整；求星入口另有「关于」页那枚常驻按钮
// 与它的重看按钮，不靠弹窗这一条命）。探针打在 /about-qr 上是自清洁的：404 响应 no-store、200
// no-cache（packages/about-notice/lib/routes/about-qr.js），怎么轮询都不会污染 Electron 缓存。
const NOTICE_ART_WAIT_MS = 90000;
// 探针的**退避表**（不是固定间隔）：旧后端在场时，1.5s 一拍的固定轮询在一个时限里就是
// 60 个 HEAD，而每个 404 都会在 DevTools 控制台留下一行 —— 用户看到的是"一屏红字"
// （实测：未重启的后端 + 面板多开几次 ≈150 行 404）。
// 请求本身是自清洁的，但刷屏不是。换成 1.5→3→6→12→30（表尾封顶）后，同一时限内
// 总请求数 **≤10**（见 noticeArtSchedule），而"新后端一上线就带图弹"的灵敏度几乎不变
// —— 第一拍仍在挂载瞬间，最坏情况只是晚一拍发现。
const NOTICE_ART_BACKOFF_MS = [1500, 3000, 6000, 12000, 30000];
// 同一次**页面加载**内只探一个结论：面板可反复开关（每次挂载都新建组件、重跑 effect），
// 但"这台机器上这个后端有没有那张图"是页面级事实 —— 缓存下来后多开面板只发一轮请求。
// 空串 = 还没结论；"ready"/"timeout" 是**终态**（不做 TTL：页面刷新即重新探，恰好等价于
// "后端重启后刷新页面就能拿到图"）。用模块级变量而不是 store 字段：纯视图态，进 store
// 会平白多一对瞬态字段要过直写棘轮（与 art 用组件本地 state 同一条理由）。
let noticeArtVerdict = "";
// 「重新查看本版更新公告」的**请求位**（关于页那枚按钮经 `onReopenNotice` 回调写它；消费在
// `UpdateNotice`，清在它的 `dismiss()`）。
// 不变量：① 它是**页面级视图态**（刷新即失效）—— 公告"看过了"的真源始终是 `settings.noticeSeen`，
// 这里只记"刚才有人点过重看"；② 它是**模块级变量而非 store 字段**，与上面的 `noticeArtVerdict`
// 同一条理由（纯视图态进 store 会平白多一个瞬态字段要过直写棘轮）。
let noticeReopenRequest = false;

/**
 * 配图探针的时刻表（**纯函数**：判据在真源码上跑它，见 test/verify-about.mjs ⑤）。
 * @param {number} waits   总时限（ms）—— 到点仍未就绪就降级
 * @param {number[]} backoff 退避表（ms，表尾持续复用 = 封顶）
 * @returns {number[]} 每次请求的相对时刻（ms），首个恒为 0（挂载即探）
 * 末拍允许被时限**截短**（`min(step, left)`）：这样"等满时限"那一拍仍然真的发出，
 * 降级判定紧跟其后（失败回来时看是否超时）。
 */
function noticeArtSchedule(waits, backoff) {
  const out = [0];
  let t = 0;
  let i = 0;
  for (;;) {
    const left = waits - t;
    if (left <= 0) break;
    const step = backoff[Math.min(i, backoff.length - 1)];
    const next = t + Math.min(step, left);
    if (next <= t) break;
    out.push(next);
    t = next;
    i += 1;
  }
  return out;
}

// ❗ 的字体强制：U+2757 在正文字体栈里落到细杆字形（实测渲染成细红竖线）
// —— 单包一层 span 强制走 Segoe UI Emoji，出来的才是胖红感叹号。
const noticeEx = (n) => React.createElement("span",
  { style: { fontFamily: '"Segoe UI Emoji", "Noto Color Emoji", sans-serif' } }, "❗".repeat(n) + " ");

function UpdateNotice() {
  useWeLocale(); // 更新说明是长文案，语言切换后要跟着换（同一棵 RopeDock 子树）
  const sel = useStore();
  // Art-gate 探针：pending（探测中，什么都不弹）→ ready（新后端在场，带图弹）→
  // timeout（等满 WAIT 仍 404，降级为无图弹）。用组件本地 state 而不是共享
  // selection —— 纯视图态，进 store 会平白多一对瞬态字段要过直写棘轮。
  //
  // ⚠️ **手动重看时必须从 pending 起步**，不能拿缓存结论当初始值：`noticeArtVerdict` 是
  // **页面级**缓存，可能停在任何终态（`timeout` = 那次没等到图、按无图降级过）。拿它当初始
  // art 会让重看直接按"无图公告"渲染，而**配图下方那行求星链接与配图同一条门控** ⇒ 那条腿
  // 整条不渲染，用户看到的就是"点了没反应"。从 pending 起步 + 下面 effect 让手动请求重新探
  // 一次，语义才对：手动重看应当现算"这台机器的后端**现在**有没有这张图"。
  const [art, setArt] = React.useState(noticeReopenRequest ? "pending" : (noticeArtVerdict || "pending"));
  // ⚠️ 上面这个初始化式读模块级 `noticeReopenRequest`（模块级 `let`，声明在 `UpdateNotice`
  //    之前）—— 模块求值期不读它，只在组件渲染期读，所以不存在 TDZ 面。
  // Only render once the host settings (source of truth) are applied, so the
  // persisted noticeSeen is final. On a fresh port/restart the localStorage
  // origin is empty (noticeSeen == "") and would briefly flash the notice before
  // the host GET merges the real value — wait for hostLoaded to avoid that.
  const eligible = sel.hostLoaded && sel.noticeSeen !== NOTICE_VERSION;
  // 「重新查看本版更新公告」：关于页那枚按钮把请求位立起来，本组件**随时挂载** ⇒ emit() 一响
  // 这里就重渲染、读到 true ⇒ 即使 noticeSeen 已是本版也照样展示一次（这正是该按钮的用途：
  // 公告是"一等版本弹一次"的展示面，用户想再看时不该只能改设置文件）。
  // 只读、不消费：请求位由 `dismiss()` 清（见那里），这样"知道了"一关就回到正常口径。
  const reopenRequested = noticeReopenRequest;
  // 更新公告整块（含配图那条 `/about-qr/update-notice.jpg` 腿）归 `about-notice` 组件行
  // （ADR-0013 D3②）：那一行关掉 ⇒ 公告**整块不弹**，探针也一个请求都不发（路由整族没了，
  // 探到的是必然的 404）。判据只此一处实现 —— `weComponentVisible`。
  // ⚠️ 手动请求那条支路**仍受这一行约束**（按钮本身也长在这一行的 gate 之内，见
  // `renderAboutTab`）：两者同源，不会出现"重开后无按钮"或"行关了还能弹"的错配。
  const componentOn = weComponentVisible(sel.inventory && sel.inventory.components, "about-notice");
  React.useEffect(() => {
    // 已关过本版公告、且这次也不是手动请求 ⇒ 一个请求都不发（每次开面板都探一遍是纯浪费）。
    if (!eligible && !reopenRequested) return undefined;
    // 组件行（about-notice）不可用 ⇒ 它那一族路由整族没注册，探到的是必然的 404 —— 一个请求
    // 都不发。与上面那句**分开写**：两条门挡的是两件不同的事（用户已关公告 / 组件行关了）。
    if (!componentOn) return undefined;
    // 同一页面已有结论 ⇒ 直接采纳，一个请求都不再发（多开面板 / 来回切页不复探）。
    // ⚠️ **手动重看不吃这条缓存**：用户点「重新查看本版更新公告」的语义是"现在让我再看看"，
    // 要的是"此刻这台机器的后端有没有那张图"的现算结论（他可能刚重启过 DSH）。吃缓存会按旧
    // 结论（可能是 timeout 的无图形态）弹出来，那条求星腿就跟着没了。
    if (noticeArtVerdict && !reopenRequested) { setArt(noticeArtVerdict); return undefined; }
    let alive = true;
    const timers = [];
    const schedule = noticeArtSchedule(NOTICE_ART_WAIT_MS, NOTICE_ART_BACKOFF_MS);
    const probe = (i) => {
      // apiHead 不抛（api-client 契约）：404/断网都是 ok:false —— 落到时刻表的下一拍，
      // 走完最后一拍仍在 404 就降级（timeout = 无图弹出，文案信息完整）。
      apiHead(NOTICE_ART_PATH).then((r) => {
        if (!alive) return;
        if (r.ok) { noticeArtVerdict = "ready"; setArt("ready"); return; }
        if (i + 1 >= schedule.length) { noticeArtVerdict = "timeout"; setArt("timeout"); return; }
        timers.push(setTimeout(() => probe(i + 1), schedule[i + 1] - schedule[i]));
      });
    };
    timers.push(setTimeout(() => probe(0), schedule[0]));
    return () => { alive = false; for (const t of timers) clearTimeout(t); };
  }, [eligible, componentOn, reopenRequested]);
  // 展示条件：正常口径（本版没看过）**或** 用户手动请求重看（关于页那枚按钮）。
  // 两条都受 `componentOn` 约束（组件行关了 ⇒ 公告整族没了）。
  // `reopenRequested` 进依赖数组：请求位在 effect 之外被置起来时（关于页点击 → emit → 本组件
  // 重渲染）要重新评估探针那一段，否则"手动重看却拿不到 art 结论"会卡在 pending 不显示。
  const show = componentOn && (reopenRequested || eligible) && (art === "ready" || art === "timeout");
  const dismiss = () => {
    // Persist the dismissed version through the settings pipeline (localStorage
    // cache + host file). emit() re-renders this component (useStore) to hide it.
    setSetting("noticeSeen", NOTICE_VERSION);
    // 手动请求也要清掉：否则这一次关掉后 `show` 仍为真（请求位还立着）⇒ 关不掉。
    // 命令式写法（不是 setState）—— 与请求位的模块级归属一致：它记的是"请求发生过了"。
    noticeReopenRequest = false;
    emit();
  };
  if (!show) return null;
  // ══ UPDATE NOTICE COPY（begin）══════════════════════════════════════════════
  // 下面到 end 之间的区段是**纯公告文案**：CI 的 `notice` 快通道只在这一段内放行
  // "只改字符串内容"的提交。判据是**内容级**的（见 test/tools/ci-routing.mjs 的
  // judgeNoticeEdit）：① 区块外逐字节完全一致；② 区块内剥掉字符串内容后的**代码骨架**
  // 逐字一致。改结构（增删条目、改 props、加分支）⇒ 骨架变 ⇒ 回落 `npm run verify:all`。
  // ⚠️ 不要在这里写注释以外的逻辑：注释会被骨架判据剥掉（所以写注释是安全的），
  //    任何可执行 token 的增删都会让骨架判据判红。
  return React.createElement("div", { className: "we-update-notice", role: "alert" },
    React.createElement("div", { className: "we-update-notice__title" }, weT("🎉 更新：皮肤主题共存 · 设置窗遮罩更细 · WebWallGL 3.5.1 场景恢复")),
    React.createElement("div", { className: "we-update-notice__body" },
      // 祝福和万星之路不依赖配图，加载超时后仍可访问。两个外链都只在用户点击时打开。
      React.createElement("div", { className: "we-update-notice__celebration" },
        art === "ready" ? React.createElement("img", {
          className: "we-update-notice__art",
          src: apiUrl(NOTICE_ART_PATH),
          alt: weT("两位角色在烟花与星空下庆祝 DSH Wallpaper Engine 收获一万颗星，感谢所有贡献者和用户。"),
          onError: () => setArt("timeout"),
        }) : null,
        React.createElement("div", { className: "we-update-notice__invitation" },
          React.createElement("strong", { className: "we-update-notice__greeting" }, weT("⭐ 一万颗星，谢谢每一位同行的朋友！")),
          React.createElement("p", null, weT("DSH Wallpaper Engine 在 GitHub 收获了一万颗星。谢谢每一位使用者、贡献者和反馈者——这份喜欢，我们会继续用心接住！")),
          React.createElement("p", null, weT("我们把这 124 天的故事做成了一部 3D 公路电影，也欢迎你随时再去看看《万星之路》。")),
          React.createElement("div", { className: "we-update-notice__links" },
            React.createElement("a", {
              className: "we-update-notice__journey we-picker__btn we-picker__btn--primary",
              href: "https://elysia395-github-io.pages.dev/we-10k/",
              target: "_blank",
              rel: "noopener noreferrer",
            }, weT("体验《万星之路》 ↗")),
            art === "ready" ? React.createElement("a", {
              className: "we-update-notice__star we-picker__btn",
              href: ABOUT_REPO_URL,
              target: "_blank",
              rel: "noopener noreferrer",
              title: weT("在浏览器里打开项目仓库"),
            }, weT("⭐ 去 GitHub 点亮 Star")) : null,
          ),
        ),
      ),
      // 行文体例：简洁 + 大字 —— 只讲六件事，
      // 全部走 16pt callout（.we-update-notice__callout），每条一句不加尾巴长文。
      React.createElement("p", { className: "we-update-notice__callout" },
        "① ", noticeEx(2), React.createElement("strong", null, weT("皮肤主题共存")),
        weT("：皮肤中心在台上时不再抢写主题、预设与界面配色，自动退回宿主原来的主题；皮肤离开或关闭「皮肤在台上时不接管主题」后，再按你保存的主题接管。")),
      React.createElement("p", {
        className: "we-update-notice__callout we-update-notice__callout--accent",
        style: { color: "var(--we-accent, #4f8cff)" },
      },
        React.createElement("strong", null, weT("内圆模式做了减法")),
        weT("：工作台分区独立玻璃里的窗口外框 / 右侧栏配置在内圆下无效或妨碍观感，所以内圆只保留「其他区域玻璃」；外圆偏好不改写，需要调整时切回外圆。")),
      React.createElement("p", { className: "we-update-notice__callout" },
        "② ", noticeEx(2), React.createElement("strong", null, weT("设置窗遮罩更细")),
        weT("：新增「设置窗遮罩模糊」开关（默认关），打开时遮罩才跟随全局雾化；遮罩深浅由「弹窗遮罩浓度」单独控制，滑杆已与其他滑杆对齐并补齐提示。模糊、浓度与设置窗自己的雾化互不影响。")),
      React.createElement("p", { className: "we-update-notice__callout" },
        "③ ", noticeEx(2), React.createElement("strong", null, "WebWallGL 3.5.1"),
        weT("：修复 3.5.0 的 MDL 阴影 shader 在 Windows 上导致的场景初始化失败 / 上下文丢失；阴影改为惰性编译，失败时回退无阴影，SceneScript 的完全信任 / 隔离运行 / 关闭三档也恢复可用。加载失败不再被误记为持久首帧超时，重试会刷新库存，切换或重新开启后旧计时器与迟到响应也会作废。")),
      React.createElement("p", { className: "we-update-notice__callout" },
        "④ ", noticeEx(2), React.createElement("strong", null, weT("省电开关更合手")),
        weT("：页面遮挡降帧移到「播放与节能」，不再藏在暂停条件里；新用户的内圆底板降霜默认关，打开设置窗不再默认摘掉雾化（显式开过仍保留）。")),
      React.createElement("p", { className: "we-update-notice__callout" },
        "⑤ ", noticeEx(2), React.createElement("strong", null, weT("开关与重置更清楚")),
        weT("：设置默认值统一到一个来源，受控开关的显示与辅助状态保持一致；全局重置改称「重置预设设置」，只重置随预设导入导出的设置，不碰壁纸、播放模式、电池策略与已导入素材。")),
      React.createElement("p", { className: "we-update-notice__callout" },
        "⑥ ", noticeEx(2), React.createElement("strong", null, weT("兼容与更新")),
        weT("：DSH 0.3 桌面端更新不再被已移除的过时依赖拒绝，DSH 0.1–0.4 的支持范围不变。")),
      React.createElement("p", { className: "we-update-notice__hint" },
        weT("升级后建议重启一次 DSH，改动才完整生效；本提示每个新版本只出现一次，点下方按钮关闭后不再弹出，想回顾可到「设置 → 壁纸引擎 → 关于」重看。"),
        weT("本版已发布到 npm，可直接按包名安装。")),
    ),
    React.createElement("button", { className: "we-update-notice__btn we-picker__btn", type: "button", onClick: dismiss }, weT("知道了")),
  );
  // ══ UPDATE NOTICE COPY（end）════════════════════════════════════════════════
}
