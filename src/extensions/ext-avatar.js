/**
 * ext-avatar.js — 「扩展」页签**第一个模块**（自定义会话头像）的扩展岛。
 *
 * ══ 它是什么 ══════════════════════════════════════════════════════════════════
 * 一个**模块描述符**（形状 `{ id, title, desc?, render? }`，契约写在 src/panel-tabs.js 的
 * `extensionModules()` 上方）：panel-tabs 只负责把它排在「扩展」页签里（**第一个**），
 * 具体的控件与文案全在本文件。装饰本体在 `src/extensions/avatar-layer.js`（会话界面上的 DOM 补丁），
 * 设置项的真源在 `lib/settings-schema.js` 的五个 `avatar*` 键，图片本体在宿主的
 * `~/.dsh-wallpaper-engine/avatars/`（经 `packages/mascot-avatar/lib/routes/avatar.js` 读写）。
 *
 * 契约：
 *   需要的外界：`ctx`（由 `src/client.js` 在 `renderExtensionsTab({...})` 的调用点组装）——
 *     `sel` + 四枚具名处理器（总开关 / 大小 / 圆角强度 / 导入 / 清除）；扁平可用的渲染助手
 *     `React` / `weT` / `switchRow` / `SliderRow` / `ctlText`。
 *   ⚠️ **没有自定义名字行**（用户口径："加了它太丑了"）—— 不要加回来：这一页只剩图片与两个滑块。
 *   对外提供：`AVATAR_EXTENSION_MODULE`（注册表项）+ `renderAvatarIsland(ctx)`。
 *
 * 不变量：
 *   · **模块不得自己写设置 / 发通知 / 持有状态**（panel-tabs 的注册表契约）：本文件里
 *     没有任何写设置的调用、没有重渲染通知、没有 `selection` 读取，一个动作一个
 *     `on*` 处理器 —— 文件选择器的 input 也**不在**这里造（那是一次性的 DOM 副作用，
 *     归 client.js 的 `onAvatarPick`）。
 *   · **只从一个参数取外界**：`renderAvatarIsland(ctx)`，函数体第一行解构。
 *   · **范围不在这里写死**：两个滑块的 min/max 直接读 `lib/settings-schema.js` 的
 *     `AVATAR_SIZE_MIN/MAX` 与 `AVATAR_RADIUS_MIN/MAX`（唯一真源；它们在产物里是同作用域常量）。
 *   · **预览必须说真话**：形状与大小按 `sel` 现算内联写（不进 CSS 变量、不依赖开关态），
 *     图与默认头像走 `src/extensions/avatar-layer.js` 的同一条 URL / 同一张零件表 ——
 *     面板里看到的就是会话里会出现的那一张。
 *   · 关掉总开关时**只画总开关 + 一句说明**（参数跟着收起来，与别的模块同口径）。
 */

/** 可见面判据的本地包装（同 avatar-layer / panel-tabs 的口径）：本模块可被独立求值，
 *  不裸引用拼接作用域里的 weComponentVisible；缺省 true = 按可用渲染（D3③ 安全方向）。 */
function extAvatarComponentVisible(components, name) {
  const f = globalThis.__weComponentVisible;
  return typeof f === 'function' ? f(components, name) : true;
}

/** 两方在界面上的名字与说明（`id` 与宿主路由的路径段一致，见 lib/media/media-dirs.js 的 AVATAR_SIDES）。 */
const AVATAR_SIDE_ROWS = [
  {
    id: 'user',
    get label() { return weT("「我」的头像"); },
    get hint() { return weT("你的消息在右侧，头像跟着在右侧"); },
  },
  {
    id: 'ai',
    get label() { return weT("「助手」的头像"); },
    get hint() { return weT("助手的消息在左侧，头像跟着在左侧"); },
  },
];

/** 预览框的固定边长（px）：比最大档（72）再留一点余量，于是任何一档都不被裁。
 *  固定不外扩的理由：这个框是**唯一**受"大小"影响的东西 —— 让它跟着变会让整页在拖动时抖。 */
const AVATAR_PREVIEW_BOX = 80;
/** 预览的兜底值（=lib/settings-schema.js 的 DEFAULTS.avatarSize / avatarRadius）。
 *  只在设置值是坏的（NaN / 缺键）时用得上 —— 正常情况下 schema 已经把值钳好了。 */
const AVATAR_PREVIEW_SIZE_FALLBACK = 40;
const AVATAR_PREVIEW_ROUND_FALLBACK = 100;

/**
 * 两侧和模型行共用的头像预览；边长、圆角和默认图均沿用既有口径。
 * @param {string} side user / ai
 * @param {object} sel 设置
 * @param {string} url 图片地址；空串显示内置头像
 */
function avatarPreviewFace(side, sel, url) {
  const size = avatarPreviewSize(sel);
  const round = avatarPreviewRound(sel);
  // 全局和模型行共用同一预览；按 URL 重建图片，换图后不会残留上一次加载失败的隐藏状态。
  return React.createElement("span", {
      className: "we-avatar-preview",
      style: { width: AVATAR_PREVIEW_BOX + "px", height: AVATAR_PREVIEW_BOX + "px" },
    },
      React.createElement("span", {
        className: "we-avatar-preview__face",
        style: {
          width: size + "px",
          height: size + "px",
          borderRadius: (round / 2) + "%",
        },
      },
        url
          ? React.createElement(React.Fragment, { key: url },
              // D3③ 的 `<img>` 兜底：垫一张内置头像（默认藏着），图加载失败（导入的图被删 /
              // 路由那次没起来）就地露出它 —— 预览里不留"破图 + 空值"。错误回调里**不建 DOM**
              // （本模块被 test/verify-scene-live.mjs 钉着"零 DOM 构造"那条判据）。
              React.createElement("span", {
                className: "we-avatar-preview__glyph", style: { display: "none" },
              }, renderAvatarGlyph(side, AVATAR_PREVIEW_BOX)),
              React.createElement("img", {
                key: url, className: "we-avatar-preview__img", src: url, alt: "", draggable: false,
                onError: (e) => {
                  const img = e.currentTarget;
                  const glyph = img && img.previousElementSibling;
                  if (img) img.style.display = "none";
                  if (glyph) glyph.style.display = "flex";
                },
              }))
          : React.createElement("span", { className: "we-avatar-preview__glyph" },
              renderAvatarGlyph(side, AVATAR_PREVIEW_BOX)),
      ),
    );
}

/** 全局两侧头像使用固定入口，模型覆盖不改变这里的预览。 */
function avatarSideRow(side, sel, acts) {
  const set = Boolean(side.id === 'user' ? sel.avatarUserImage : sel.avatarAiImage);
  const busy = Boolean(sel.avatarBusy);
  const importing = sel.avatarBusy === side.id;
  const url = avatarImageUrl(side.id, sel);
  return React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap", key: "avatar-row-" + side.id },
    avatarPreviewFace(side.id, sel, url),
    ctlText(side.label, side.hint),
    React.createElement("button", {
      className: "we-picker__btn",
      type: "button",
      disabled: busy,
      onClick: () => acts.onPick(side.id),
    }, importing ? weT("导入中…") : (set ? weT("替换图片…") : weT("导入图片…"))),
    set && React.createElement("button", {
      className: "we-picker__btn",
      type: "button",
      disabled: busy,
      onClick: () => acts.onClear(side.id),
    }, weT("清除")),
  );
}

/** 预览用的边长（钳到真源的范围里；与 avatar-layer 的画前钳位同一对常量）。 */
function avatarPreviewSize(sel) {
  const n = Number(sel && sel.avatarSize);
  if (!isFinite(n)) return AVATAR_PREVIEW_SIZE_FALLBACK;
  return Math.min(AVATAR_SIZE_MAX, Math.max(AVATAR_SIZE_MIN, Math.round(n)));
}
/** 预览用的圆角强度（%）。 */
function avatarPreviewRound(sel) {
  const n = Number(sel && sel.avatarRadius);
  if (!isFinite(n)) return AVATAR_PREVIEW_ROUND_FALLBACK;
  return Math.min(AVATAR_RADIUS_MAX, Math.max(AVATAR_RADIUS_MIN, Math.round(n)));
}

/**
 * 上传裁切弹窗：居中模态 + 方形取景框。
 *
 * 交互：**拖拽平移** + **滚轮 / 滑块缩放**；框里那张图按 `zoom = 1 短边铺满` 起算
 * （再小就会露白），平移的边界是"图不能露出空白"。
 * 几何全在 client.js 的 `avatarCropGeometry`（唯一实现）—— 这一侧只读它算出的绘制值，
 * 不自己再算一遍（两处算法必然漂）。
 */
function renderAvatarCropModal(ctx) {
  const { sel, onAvatarCropZoom, onAvatarCropDrag, onAvatarCropWheel, onAvatarCropConfirm, onAvatarCropCancel } = ctx;
  if (!sel.avatarCropSide) return null;
  // 几何由 ctx 传进来（client.js 现算）：渲染器不引 avatarCropGeometry 这个裸标识符 ——
  // 它是"只读 ctx"契约的一部分（见文件头不变量）。
  const geo = ctx.avatarCropGeo || { dw: 0, dh: 0, dx: 0, dy: 0 };
  const view = ctx.avatarCropView || 260;
  return React.createElement("div", { className: "we-crop" },
    React.createElement("div", { className: "we-crop__card" },
      React.createElement("div", { className: "we-crop__title" }, weT("裁切头像")),
      React.createElement("span", { className: "we-picker__hint" },
        weT("拖动调整位置、滚轮或滑块缩放；框内这一块会作为头像（方形）。")),
      React.createElement("div", {
        className: "we-crop__view",
        style: { width: view + "px", height: view + "px" },
        onPointerDown: (e) => {
          // 传**增量**而不是"相对按下点的总位移"：处理器每次都在已更新的 x/y 上继续累加，
          // 传总位移会让拖动越拖越快（第一次 10px 挪 10px、第二次 20px 又挪 20px…）。
          let lastX = e.clientX;
          let lastY = e.clientY;
          const move = (ev) => {
            const dx = ev.clientX - lastX;
            const dy = ev.clientY - lastY;
            lastX = ev.clientX;
            lastY = ev.clientY;
            if (dx || dy) onAvatarCropDrag(dx, dy);
          };
          const up = () => {
            try {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", up);
              window.removeEventListener("pointercancel", up);
            } catch { /* ignore */ }
          };
          try {
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", up);
            window.addEventListener("pointercancel", up);
          } catch { /* ignore */ }
          if (e.preventDefault) e.preventDefault();
        },
        onWheel: (e) => {
          // 增量交给 client 从 selection 现读当前值累加（live 档不重渲染，sel 里的值是旧的）。
          onAvatarCropWheel((e.deltaY || 0) > 0 ? -0.1 : 0.1);
          if (e.preventDefault) e.preventDefault();
        },
      },
        React.createElement("img", {
          className: "we-crop__img",
          src: sel.avatarCropUrl,
          alt: "",
          draggable: false,
          style: {
            width: geo.dw + "px",
            height: geo.dh + "px",
            left: (view - geo.dw) / 2 + geo.dx + "px",
            top: (view - geo.dh) / 2 + geo.dy + "px",
          },
        }),
        React.createElement("span", { className: "we-crop__frame", "aria-hidden": "true" }),
      ),
      SliderRow(weT("缩放"), 100, 400, 5, Math.round((Number(sel.avatarCropZoom) || 1) * 100),
        (v, live) => onAvatarCropZoom(v / 100, live), "%", "avatar-crop-zoom"),
      React.createElement("div", { className: "we-crop__actions" },
        React.createElement("button", {
          className: "we-picker__btn", type: "button", onClick: onAvatarCropCancel,
          disabled: Boolean(sel.avatarBusy),
        }, weT("取消")),
        React.createElement("button", {
          className: "we-picker__btn we-picker__btn--primary", type: "button",
          disabled: sel.avatarBusy === sel.avatarCropSide,
          onClick: onAvatarCropConfirm,
        }, sel.avatarBusy === sel.avatarCropSide ? weT("导入中…") : weT("确认并导入")),
      ),
    ),
  );
}

/**
 * 超限提示行（后续）：原图过了两道闸就被拦在这里 ——
 * 一句话说清**哪一条超了、实测多少**，再给一枚「自动压缩后导入」作为出路。
 *
 * 为什么不是直接拒绝：用户口径是"提示无法导入**或**选择启用自动压缩"。只有拒绝没有出路，
 * 用户就得自己去找工具压图；只有压缩不问一声，用户又不知道原图被处理过 —— 两者都要给。
 *
 * 文案分三支：只超体积 / 只超边长 / 两者都超。压缩后仍可能装不下的情况（超大图压到 1024
 * 仍 > 4 MiB）在提示里预先说明，免得压完发现白压。
 */
function avatarOverflowRow(sel, acts) {
  const info = sel.avatarOverflow;
  if (!info) return null;
  // ⚠️ 三个占位符**必须在这里就插值**：`weT` 只在收到第二个实参时才替换，
  // 漏了它屏上就会原样显示 "{w}×{h}"（判据只对账占位符集合，看不出这个）。
  const dims = { w: info.width, h: info.height, mb: humanMb(info.bytes) };
  const why = info.overBytes && info.overEdge
    ? weT("原图 {w}×{h}、{mb}，同时超过 1024×1024 与 4 MB 上限", dims)
    : info.overEdge
      ? weT("原图 {w}×{h}，超过 1024×1024 上限", dims)
      : weT("原图 {mb}，超过 4 MB 上限", dims);
  const busy = sel.avatarCompressing === true;
  return React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap we-avatar-overflow", key: "avatar-overflow" },
    React.createElement("span", { className: "we-picker__hint we-avatar-error" },
      weT("这张图无法直接导入：{why}。", { why: why })),
    React.createElement("span", { className: "we-picker__hint" },
      weT("可以点下面的按钮自动压缩后再导入：等比缩到 1024×1024 以内、优先 PNG 无损编码（只有 PNG 装不下才转视觉无损 WebP），压缩完仍然让你先裁切、可取消。")),
    React.createElement("button", {
      className: "we-picker__btn we-picker__btn--primary",
      type: "button",
      disabled: busy,
      onClick: () => acts.onAutoCompress(),
    }, busy ? weT("压缩中…") : weT("自动压缩后导入")),
  );
}

/**
 * 一个自绘下拉：触发钮 + 候选按钮行，点一行即执行动作并收起。
 *
 * 外壳借壁纸库筛选行「文件夹」下拉的那五个类名（那一档摘要最宽，容得下「复用已配置头像」
 * 七个字）：定位、限宽、圆角、阴影与 ▾ 都由它给。候选行是本模块自己的纯按钮（用户口径：不要
 * 前面的单选圆点），候选框的底色与候选行的样式在 src/styles/ext.js 本模块那一小段里。
 *
 * 触发钮额外挂 `we-picker__btn`：只挂「文件夹」那一档时，摘要用的是弹层行的不透明底与描边，
 * 在玻璃面板上是一块黑，与本节其它按钮（导入图片… / 移除 / 恢复跟随全局）割裂。挂上这一枚之后
 * 描边、底色、墨色、悬停与按压反馈都跟面板按钮走（宽度与 ▾ 仍由「文件夹」那一档给）。
 *
 * 为什么不用原生 `<select>`：它的弹层是 Chromium 的独立文档，画布、圆角、阴影与悬停态都够不着，
 * 占位项还会被当成选中行涂成 accent 底（用户截图里的样子）。
 *
 * @param {string} label 触发钮的无障碍名
 * @param {string} text  触发钮上显示的字
 * @param {{key:string,value:string,label:string}[]} items 候选行
 * @param {boolean} busy 导入在途时候选行不可点
 * @param {(value:string)=>void} onPick 选中某一行
 */
function avatarModelMenu(label, text, items, busy, onPick) {
  return React.createElement("details", { className: "we-picker__folder-menu we-avatar-model__menu" },
    React.createElement("summary", { className: "we-picker__btn we-picker__folder-btn", "aria-label": label },
      React.createElement("span", { className: "we-picker__folder-text" }, text),
      React.createElement("span", { className: "we-picker__folder-caret", "aria-hidden": "true" }, "▾"),
    ),
    React.createElement("div", { className: "we-picker__folder-list" },
      items.map((item) => React.createElement("button", {
        key: item.key, type: "button", className: "we-avatar-model__option",
        value: item.value, title: item.label, disabled: busy,
        onClick: (e) => {
          // 先抓住 details 再执行：动作会触发整棵面板重渲染，节点可能已被换掉。
          const details = e && e.currentTarget && typeof e.currentTarget.closest === "function"
            ? e.currentTarget.closest("details") : null;
          onPick(item.value);
          // 点完即收（与「侧边栏圆角」曲率下拉同一句）。
          if (details) details.open = false;
        },
      }, item.label))),
  );
}

/**
 * 「按模型区分助手头像」这一节（DEFAULTS 基线关；`avatarModelEnabled` 在 PRESET_EXCLUDED_KEYS 里，
 * 不进作者预设，新装也取 DEFAULTS）。
 *
 * 全局助手头像是默认值；每个模型可单独覆盖，清除覆盖后恢复跟随全局。
 * 这一节沿用已有头像行和图片处理，不增加独立管理页。
 *
 * 三个数据来源分工明确：
 *   · 当前在配哪个模型 ← `resolveModelKey()`（DOM 两段属性优先、缺席回落最近观测值）；
 *   · 有哪些模型可配   ← `ctx.modelOptions`（由 client.js 从宿主 llm 目录取；不可用时是空表）；
 *   · 某个模型配了什么 ← `sel.avatarModelImages`（设置真源）。
 *
 * ⚠️ 目录不可用时**不画加号**（没有可给的选项），但当前模型与已配置过的模型照常列出：用户配好的
 * 东西必须还能看见、能改、能删，"整段消失"等于让他无法撤销。
 *
 * **只列三类模型**（用户口径）：当前模型、本次面板里用加号添加的（`sel.avatarModelAdded`，瞬态）、
 * 已配置过的。目录里其余的模型**不自动列** —— 要配就点下面的加号。所以这一节没有搜索框、没有
 * 计数、也没有自滚动容器：列表通常一两行，跟着设置页一起滚。
 *
 * 加号与「复用已配置头像」都是**自绘 `<details>` 菜单**（见 `avatarModelMenu`）：模型键必须来自
 * 宿主目录（运行期按 DOM 的 `data-provider-id` / `data-model-id` 精确匹配，手输必错），所以只给
 * 目录里的选项、不提供手输。目录不可用（空表）时不画加号 —— 没有可给的选项。
 */
function avatarModelSection(sel, acts) {
  if (acts.componentVisible === false) return null;
  const on = sel.avatarModelEnabled === true;
  const toggle = switchRow(weT("按模型区分助手头像"), on, acts.onModelEnabled,
    { key: "avatar-model-on", hint: weT("未单独配置的模型跟随全局助手头像；同一模型在各会话中共用头像。") });
  if (!on) return React.createElement(React.Fragment, { key: "avatar-model" }, toggle);
  const key = typeof resolveModelKey === "function" ? resolveModelKey() : "";
  const table = (sel.avatarModelImages && typeof sel.avatarModelImages === "object"
    && !Array.isArray(sel.avatarModelImages)) ? sel.avatarModelImages : {};
  const options = Array.isArray(acts.modelOptions) ? acts.modelOptions : [];
  const added = Array.isArray(sel.avatarModelAdded) ? sel.avatarModelAdded : [];
  const busy = Boolean(sel.avatarBusy);
  const atCapacity = Object.keys(table).length >= AVATAR_MODEL_MAX;
  // 行 = 当前模型 ∪ 本次添加的 ∪ 已配置过的（按这个次序去重；后两者保证配好的东西仍可改、可删）。
  const keys = new Set([key, ...added, ...Object.keys(table)].filter(Boolean));
  // 按模型键索引显示名，每个文件只保留第一次出现的模型，避免每行重复遍历整个目录。
  const labels = new Map();
  for (const o of options) {
    if (!o || !o.key || labels.has(o.key)) continue;
    labels.set(o.key, o.label ? o.label + " · " + o.key.split("/")[0] : o.key);
  }
  const labelOf = (k) => labels.get(k) || k;
  const files = new Map();
  for (const k of keys) {
    const name = table[k];
    if (name && !files.has(name)) files.set(name, { key: k, value: name, label: labelOf(k) });
  }
  const shared = Array.from(files.values());
  const rows = Array.from(keys, (k) => {
    const name = table[k];
    const url = name ? apiUrl("/avatar-model/" + encodeURIComponent(name)) : avatarImageUrl("ai", sel);
    const reusable = name ? shared.filter((item) => item.value !== name) : shared;
    return React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap", key: "avatar-model-" + k },
      avatarPreviewFace("ai", sel, url),
      ctlText(k === key ? weT("当前模型：{model}（当前）", { model: labelOf(k) })
        : weT("模型：{model}", { model: labelOf(k) }),
      name ? weT("已设置专属头像") : weT("跟随全局助手头像")),
      React.createElement("button", {
        className: "we-picker__btn", type: "button", disabled: busy,
        onClick: () => acts.onModelPick(k),
      }, sel.avatarBusy === k ? weT("导入中…") : (name ? weT("替换图片…") : weT("导入图片…"))),
      name
        ? React.createElement("button", {
          className: "we-picker__btn", type: "button", disabled: busy,
          onClick: () => acts.onModelClear(k),
        }, weT("恢复跟随全局"))
        // 还没导入头像的添加项：只能从本次列表里拿掉（当前模型那一行永远在，不给「移除」）。
        : (k !== key && added.includes(k)) && React.createElement("button", {
          className: "we-picker__btn", type: "button", disabled: busy,
          onClick: () => acts.onModelRemove(k),
        }, weT("移除")),
      reusable.length > 0 && avatarModelMenu(weT("复用已配置头像"), weT("复用已配置头像"),
        reusable,
        busy, (value) => acts.onModelReuse(k, value)),
    );
  });
  // 加号：目录里还没列出的模型（目录不可用时不画 —— 没有可给的选项）。
  const candidates = options.filter((o) => o && o.key && !keys.has(o.key));
  const addRow = options.length > 0 && React.createElement("div", {
    className: "we-picker__ctl we-picker__ctl--wrap", key: "model-add",
  },
    atCapacity
      ? React.createElement("button", { className: "we-picker__btn", type: "button", disabled: true },
        weT("已达到模型头像上限（{max}）", { max: AVATAR_MODEL_MAX }))
      : candidates.length
      ? avatarModelMenu(weT("添加模型"), weT("+ 添加模型…"),
        candidates.map((o) => ({ key: o.key, value: o.key, label: labelOf(o.key) })),
        busy, (value) => acts.onModelAdd(value))
      // 一个都没有时不画空下拉（项目惯例：空表整块不渲染），只留一枚禁用的说明按钮。
      : React.createElement("button", { className: "we-picker__btn", type: "button", disabled: true },
        weT("没有可添加的模型")));
  return React.createElement(React.Fragment, { key: "avatar-model" },
    toggle,
    React.createElement("span", { className: "we-picker__hint", key: "avatar-model-what" },
      key
        ? weT("当前选中：{model}", { model: labelOf(key) })
        : weT("还没识别到当前模型 —— 打开一个会话后再回来设置。")),
    !options.length && React.createElement("span", { className: "we-picker__hint", key: "avatar-model-noopts" },
      weT("暂时读不到模型列表：下面列出当前识别到的模型和已配置头像的模型。")),
    rows,
    addRow,
  );
}

/**
 * 扩展岛：总开关 → 两方各自的头像行 → 大小 → 圆角强度 → （按模型区分助手头像）。
 * @param {{sel:object}} ctx 见文件头契约
 */
function renderAvatarIsland(ctx) {
  const { sel, onAvatarEnabled, onAvatarSize, onAvatarRadius, onAvatarAiRepeatRows, onAvatarPick, onAvatarClear } = ctx;
  // 组件行（mascot-avatar 子包）被关掉 ⇒ 只藏这一个模块；别的模块照常显示。
  if (!extAvatarComponentVisible(sel && sel.inventory && sel.inventory.components, 'mascot-avatar')) return null;
  const on = sel.avatarEnabled === true;
  return React.createElement(React.Fragment, null,
    switchRow(weT("启用自定义会话头像"), on, onAvatarEnabled,
      { key: "avatar-on", hint: weT("给会话双方各配一张头像，消息像好友聊天一样") }),
    React.createElement("span", { className: "we-picker__hint", key: "avatar-what" },
      weT("图片导入时会缩到 1024px 以内；JPG / PNG / WebP 直接导入，SVG / GIF / BMP / AVIF 会在导入时转成位图。超过 1024×1024 或 4 MB 的图会被拦下，可选择自动压缩后导入。")),
    on && AVATAR_SIDE_ROWS.map((side) => avatarSideRow(side, sel, {
      onPick: onAvatarPick,
      onClear: onAvatarClear,
    })),
    on && SliderRow(weT("头像大小"), AVATAR_SIZE_MIN, AVATAR_SIZE_MAX, 1, sel.avatarSize, onAvatarSize, "px", "avatar-size"),
    on && SliderRow(weT("圆角强度"), AVATAR_RADIUS_MIN, AVATAR_RADIUS_MAX, 1, sel.avatarRadius, onAvatarRadius, "%", "avatar-radius",
      { tooltip: weT("100% = 正圆（默认），50% = 大圆角方块，0% = 直角方形") }),
    // 助手头像的**出现间隔**（第二轮的观感旋钮）：每过多少条可见流条目
    // （思考 / 工具调用 / 回复都算）在下一条可见助手行上再露一次脸。
    // 1 = 每条助手行都露脸（最密）；越大越稀。语义真源 = src/extensions/avatar-layer.js 的读取处。
    on && SliderRow(weT("助手头像间隔"), AVATAR_AI_REPEAT_MIN, AVATAR_AI_REPEAT_MAX, 1,
      sel.avatarAiRepeatRows, onAvatarAiRepeatRows, weT("条"), "avatar-ai-repeat",
      { tooltip: weT("每过这么多条可见的思考 / 工具调用 / 回复，就在下一条助手消息前再显示一次头像。1 = 每条都显示，越大越稀。") }),
    on && avatarOverflowRow(sel, { onAutoCompress: ctx.onAvatarAutoCompress }),
    // 按模型区分助手头像：只在总开关开着时有意义（关着时整页只剩总开关，与别的模块同口径）。
    on && avatarModelSection(sel, {
      componentVisible: true,
      modelOptions: ctx.modelOptions,
      onModelEnabled: ctx.onAvatarModelEnabled,
      onModelAdd: ctx.onAvatarModelAdd,
      onModelRemove: ctx.onAvatarModelRemove,
      onModelPick: ctx.onAvatarModelPick,
      onModelClear: ctx.onAvatarModelClear,
      onModelReuse: ctx.onAvatarModelReuse,
    }),
    on && sel.avatarError
      && React.createElement("div", { className: "we-picker__hint we-avatar-error", key: "avatar-err" }, sel.avatarError),
    // 裁切弹窗：只在"已选好图、还没确认"时画。
    renderAvatarCropModal(ctx),
  );
}

/** 「扩展」页签的第一个模块（注册表项；`id` 是 React key，改它会让面板重挂一次）。
 *  `title` / `desc` 与别的模块同一条理由写成 getter（见 src/panel-tabs.js 的注册表契约）。 */
const AVATAR_EXTENSION_MODULE = {
  id: 'avatar',
  // 屏上顺序（P-A 起由描述符声明，不再靠数组序 —— 三份 bundle 的求值顺序不保证）：
  // 头像必须在**第一**（用户口径），两项子包模块各自声明 2 / 3。
  // 排序 = (order, 注册序)，唯一实现在 src/extensions/extension-registry.js。
  order: 1,
  // 模块级重置的分组名：键集住在 lib/settings-schema.js 的 RESET_MODULES，
  // 这一侧只报"我是哪一组" —— 键表不在渲染器里手抄第二份。
  resetGroup: 'avatar',
  get title() { return weT("自定义会话头像"); },
  render: renderAvatarIsland,
};

// `renderAvatarCropModal` 只在文件内被 `renderAvatarIsland` 调用（顺带把它导了
// 出来，本地线没有任何跨文件消费者）⇒ 按本仓导出面口径不导出。
export { AVATAR_EXTENSION_MODULE, renderAvatarIsland };
