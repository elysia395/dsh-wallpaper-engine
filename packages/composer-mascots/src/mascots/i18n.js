/**
 * packages/composer-mascots/src/mascots/i18n.js —— 伴宠子包自包含英汉词表、语言监听与轻量工具。
 */

const MASCOT_I18N_EN = {
  "屋檐像素灵宠": "Composer Roof Mascots",
  "输入框屋檐上的 12 位 AI 形象像素伴宠（默认开启以替代旧版悬挂吉祥物）：单击呼出壁纸侧边栏，右键切换形象/姿态/体型，左右拖拽自由停靠，五连击彩蛋前往 GitHub 点亮 Star，并与季节节气道具双向互动。": "12 HiDPI pixel AI mascots on the composer roof (enabled by default in place of the legacy hanging rope mascot): click to toggle wallpaper sidebar, right-click for quick settings, drag to reposition, 5-tap easter egg to star us on GitHub, and interact with seasonal props.",
  "启用屋檐像素灵宠": "Enable composer roof mascot",
  "开启后在输入框屋檐渲染 12 位可跟随模型的像素伴宠；可与旧版悬挂吉祥物同时开启": "Render 12 model-aware pixel mascots on the composer roof (can coexist with legacy rope mascot)",
  "已关闭": "Disabled",
  "Auto · 跟随模型": "Auto · Follow Model",
  "伴宠形象": "Mascot persona",
  "自动": "Auto",
  "固定": "Pinned",
  "款模型": "models",
  "栖息姿态": "Posture",
  "探头优先": "Peek first",
  "常驻站立": "Always stand",
  "体型尺寸": "Size",
  "节气互动": "Seasonal play",
  "节气互动 · {badge}": "Seasonal · {badge}",
  "开启后灵宠会散步并互动屋檐季节道具": "Let mascot stroll over and interact with seasonal roof props",
  "已开启": "On",
  "派去玩「{prop}」": "Play with {prop}",
  "重置位置": "Reset spot",
  "去休息": "Rest",
  "伴宠设置": "Mascot settings",
  "工作中": "Working",
  "等你回应": "Waiting for you",
  "刚完成": "Done",
  "有点状况": "Needs attention",
  "小憩中": "Resting",
  "正在倾听": "Listening",
  "开心贴贴": "Happy",
  "散步中": "Strolling",
  "玩耍中": "Playing",
  "在屋檐陪你": "Standing by",
  "✨ 求求啦！去 GitHub 点颗小星星 Star 一下吧～": "✨ Star us on GitHub!",
  "单击伴宠切换壁纸侧边栏 · 右键打开快捷菜单 · 拖拽移动位置": "Click mascot to toggle sidebar · Right-click for quick menu · Drag to move",
};

function mascotIsZh() {
  try {
    if (typeof weLocaleId === "function") {
      return String(weLocaleId() || "zh").toLowerCase().startsWith("zh");
    }
  } catch { /* ignore */ }
  return true;
}

function mascotT(zhText, vars) {
  const raw = mascotIsZh()
    ? String(zhText)
    : (Object.prototype.hasOwnProperty.call(MASCOT_I18N_EN, zhText) ? MASCOT_I18N_EN[zhText] : String(zhText));
  if (!vars || typeof vars !== "object") return raw;
  return raw.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}

function mascotUseSyncStore(subscribeFn, getSnapshotFn) {
  if (typeof React !== "undefined" && typeof React.useSyncExternalStore === "function") {
    return React.useSyncExternalStore(subscribeFn, getSnapshotFn, getSnapshotFn);
  }
  const [val, setVal] = React.useState(() => getSnapshotFn());
  React.useEffect(() => {
    setVal(getSnapshotFn());
    return subscribeFn((next) => setVal(next));
  }, [subscribeFn, getSnapshotFn]);
  return val;
}

function mascotIsDarkTheme() {
  if (typeof document === "undefined") return true;
  const body = document.body;
  const bodyMode = body && body.getAttribute ? body.getAttribute("data-we-theme-mode") : "";
  if (bodyMode === "light") return false;
  if (bodyMode === "dark" || bodyMode === "glass") return true;
  return document.documentElement.classList.contains("dark");
}
