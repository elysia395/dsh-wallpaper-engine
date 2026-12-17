/**
 * packages/composer-mascots/src/mascots/i18n.js —— 伴宠子包自包含英汉词表、语言监听与轻量工具。
 */

const MASCOT_I18N_EN = {
  "屋檐像素灵宠": "Composer Roof Mascots",
  "启用屋檐像素灵宠": "Enable composer roof mascot",
  "已关闭": "Disabled",
  "Auto · 跟随模型": "Auto · Follow Model",
  "伴宠形象": "Mascot persona",
  "栖息姿态": "Posture",
  "探头优先": "Peek first",
  "常驻站立": "Always stand",
  "体型尺寸": "Size",
  "节气互动": "Seasonal play",
  "节气互动 · {badge}": "Seasonal · {badge}",
  "已开启": "On",
  "重置位置": "Reset spot",
  "配置加载失败，正在重试…": "Couldn't load settings. Retrying…",
  "设置保存失败，已保留本地修改": "Couldn't save settings. Local changes are kept.",
  "重试保存": "Retry save",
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
