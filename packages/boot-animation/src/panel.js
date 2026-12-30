/**
 * 设置面板和快速侧栏走同一张受控卡片。样式顺序同时对应缩略图分行和场景工厂。
 * 只在明确点击预览时播放；变更值复用主包的防抖持久化和 Beta 刷新通知。
 */
const BOOT_STYLES = [
  { id: "ink", ms: 4800, title: () => weT("鲸落成书"), caption: () => weT("蓝墨跃出山水，落笔写下 DSH。") },
  { id: "terminal", ms: 3800, title: () => weT("终端回声"), caption: () => weT("扫描线掠过终端，代码汇成鲸影。") },
  { id: "sunset", ms: 5700, title: () => weT("落日潮汐"), caption: () => weT("蓝鲸跃过落日，余晖铺满海面。") },
  { id: "orbit", ms: 5200, title: () => weT("星轨归航"), caption: () => weT("群星环绕鲸身，沿轨道汇成标志。") },
].map((item, index) => ({ ...item, index }));

function bootStyle(id) {
  return BOOT_STYLES.find((item) => item.id === id) || BOOT_STYLES[0];
}

function BootAnimationCard({ sel, setSetting }) {
  React.useEffect(watchBootRow, []);
  if (!bootRowEnabled) return null;
  const current = bootStyle(sel.bootAnimationStyle);
  const update = (key, value) => {
    bootPlayback?.stop();
    bootPreviewFailed = false;
    setSetting(key, value);
    notifyBootChange();
  };
  return React.createElement("div", { className: "we-picker__section we-beta-card", "data-we-boot-card": current.id },
    React.createElement("div", { className: "we-picker__section-head" },
      React.createElement("span", { className: "we-picker__section-label" }, weT("鲸跃开机动画")),
    ),
    switchRow(weT("启动时播放"), sel.bootAnimationEnabled === true, (value) => update("bootAnimationEnabled", value === true), {
      key: "boot-enabled",
      hint: weT("点击画面或按 Esc 跳过。"),
    }),
    React.createElement("div", { style: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12 } },
      React.createElement("img", {
        src: apiUrl("/boot-animation/previews.webp"), alt: current.title(), loading: "lazy", decoding: "async",
        width: 160, height: 90,
        style: {
          display: "block", width: "clamp(96px, 32%, 160px)", height: "auto", aspectRatio: "16 / 9",
          borderRadius: 8, objectFit: "cover",
          objectPosition: "50% " + current.index * 100 / (BOOT_STYLES.length - 1) + "%",
        },
      }),
      React.createElement("div", { style: { flex: "1 1 136px", minWidth: 0 } },
        React.createElement("div", { style: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8 } },
          React.createElement("select", {
            className: "we-picker__select", "aria-label": weT("动画样式"),
            style: { minWidth: 112, paddingRight: 28, height: 30 },
            value: current.id,
            onChange: (event) => update("bootAnimationStyle", bootStyle(event.target.value).id),
          }, BOOT_STYLES.map((item) => React.createElement("option", { key: item.id, value: item.id }, item.title()))),
          React.createElement("button", {
            className: "we-picker__btn", type: "button", onClick: () => { void playBootAnimation(current, true); },
          }, weT("预览动画"), " · ", weT("{seconds} 秒", { seconds: current.ms / 1000 })),
        ),
        React.createElement("div", { className: "we-picker__ctl-hint", style: { marginTop: 6 } }, current.caption()),
      ),
    ),
    bootPreviewFailed && React.createElement("div", { className: "we-picker__hint", role: "status" },
      weT("无法播放动画，请稍后重试。")),
  );
}
