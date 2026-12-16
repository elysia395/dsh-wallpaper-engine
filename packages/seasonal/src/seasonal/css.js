/**
 * packages/seasonal/src/seasonal/css.js —— 季节子包独立样式表（由入口按 `<style data-plugin-css>` 注入）。
 * ⚠️ 严格禁止出现反引号字符！
 */

const CSS_SEASONAL = `
  @keyframes pmx-sbuildup-shake {
    0%, 100% { transform: translateX(0); }
    18% { transform: translateX(-2.5px) rotate(-0.35deg); }
    38% { transform: translateX(2.5px) rotate(0.35deg); }
    58% { transform: translateX(-1.5px); }
    78% { transform: translateX(1.5px); }
  }
  .pmx-sbuildup-shake { animation: pmx-sbuildup-shake 0.42s ease-out both; }

  @keyframes pmx-pet-bubble-pop {
    0% { opacity: 0; transform: translateY(5px) scale(0.94); }
    100% { opacity: 1; transform: translateY(0) scale(1); }
  }
  .pmx-pet-bubble-pop { animation: pmx-pet-bubble-pop 0.22s cubic-bezier(0.22, 1, 0.36, 1) both; }

  .we-pmx-seasonal-host-overlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: visible;
    border-radius: inherit;
    z-index: 18;
  }
  .we-pmx-seasonal-roof {
    pointer-events: none;
    position: absolute;
    left: 4px;
    right: 4px;
    top: -30px;
    height: 46px;
    z-index: 20;
    overflow: visible;
    user-select: none;
  }
  .we-pmx-seasonal-roof-canvas {
    pointer-events: none;
    display: block;
    width: 100%;
    height: 46px;
  }
  .we-pmx-seasonal-frame {
    pointer-events: none;
    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    border-radius: inherit;
    user-select: none;
  }
  .we-pmx-seasonal-rim-canvas {
    pointer-events: none;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .we-pmx-seasonal-corner-tint {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    transition: opacity 0.5s ease;
  }
  .we-pmx-seasonal-prop-stage {
    pointer-events: none;
    position: absolute;
    left: 0;
    right: 0;
    bottom: 100%;
    height: 72px;
    z-index: 19;
    overflow: visible;
    user-select: none;
  }
  .we-pmx-seasonal-ambient-canvas {
    pointer-events: none;
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    height: 112px;
  }
  .we-pmx-seasonal-prop-anchor {
    pointer-events: auto;
    position: absolute;
    bottom: 0;
    transform: translateX(-50%);
  }
  .we-pmx-seasonal-prop-btn {
    position: relative;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding: 2px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    cursor: pointer;
    transition: transform 0.16s ease;
  }
  .we-pmx-seasonal-prop-btn:hover { transform: scale(1.06); }
  .we-pmx-seasonal-prop-btn:active { transform: scale(0.95); }

  .we-pmx-seasonal-bubble {
    pointer-events: none;
    position: absolute;
    right: 0;
    bottom: 100%;
    margin-bottom: 8px;
    z-index: 32;
    width: max-content;
    max-width: 240px;
    padding: 6px 11px;
    border-radius: 14px;
    font-size: 11.5px;
    line-height: 1.4;
    font-weight: 500;
    color: var(--we-ink, #f4f6fb);
    background: var(--we-panel-color, rgba(20, 24, 34, 0.94));
    border: 1px solid var(--we-border, rgba(255, 255, 255, 0.14));
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.36);
    white-space: normal;
  }
  .we-pmx-seasonal-bubble-tail {
    position: absolute;
    right: 22px;
    bottom: -5px;
    width: 8px;
    height: 8px;
    transform: rotate(45deg);
    background: inherit;
    border-right: 1px solid var(--we-border, rgba(255, 255, 255, 0.14));
    border-bottom: 1px solid var(--we-border, rgba(255, 255, 255, 0.14));
  }

  .we-pmx-seasonal-status-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 20px;
    padding: 0 7px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--we-ink-2, rgba(226, 232, 240, 0.84));
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.15s ease;
  }
  .we-pmx-seasonal-status-badge:hover {
    background: rgba(128, 128, 128, 0.14);
  }
  .we-pmx-seasonal-status-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    flex-shrink: 0;
  }
  .we-pmx-seasonal-status-label {
    max-width: 116px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .we-pmx-seasonal-welcome-topper {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    margin-bottom: -6px;
    cursor: pointer;
    user-select: none;
    pointer-events: auto;
  }
  .we-pmx-seasonal-welcome-img {
    width: 94px;
    height: 59px;
    object-fit: contain;
    pointer-events: none;
  }
  .we-pmx-seasonal-welcome-pill {
    font-size: 10.5px;
    font-weight: 600;
    padding: 1px 8px;
    border-radius: 999px;
    border: 1px solid currentColor;
    background: rgba(15, 23, 42, 0.25);
  }

  .we-pmx-seasonal-dialog {
    position: fixed;
    top: 52px;
    right: 20px;
    z-index: 26050;
    width: min(444px, calc(100vw - 28px));
    max-height: calc(100vh - 82px);
    display: flex;
    flex-direction: column;
    border-radius: 16px;
    overflow: hidden;
    color: var(--we-ink, #f4f6fb);
    background: var(--we-panel-color, rgba(18, 22, 32, 0.94));
    border: 1px solid var(--we-border, rgba(255, 255, 255, 0.12));
    box-shadow: 0 22px 54px rgba(0, 0, 0, 0.46);
    backdrop-filter: blur(22px);
    font-size: 12px;
  }
  body[data-we-theme-mode="light"] .we-pmx-seasonal-dialog,
  body[data-we-theme-mode="light"] .we-pmx-seasonal-bubble {
    color: #0f172a;
    background: rgba(255, 255, 255, 0.95);
    border-color: rgba(15, 23, 42, 0.1);
  }
  .we-pmx-seasonal-dialog-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 12px 16px;
    border-bottom: 1px solid rgba(128, 128, 128, 0.16);
  }
  .we-pmx-seasonal-dialog-title-wrap {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .we-pmx-seasonal-dialog-badge-icon {
    width: 28px;
    height: 28px;
    border-radius: 9px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .we-pmx-seasonal-dialog-head-text { min-width: 0; }
  .we-pmx-seasonal-dialog-title-row { display: flex; align-items: center; gap: 7px; }
  .we-pmx-seasonal-dialog-title {
    margin: 0;
    font-size: 13.5px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .we-pmx-seasonal-kbd {
    padding: 1px 6px;
    border-radius: 5px;
    background: rgba(128, 128, 128, 0.16);
    font-family: ui-monospace, SFMono-Regular, monospace;
    font-size: 10px;
    opacity: 0.85;
  }
  .we-pmx-seasonal-dialog-sub {
    margin: 2px 0 0;
    font-size: 11px;
    opacity: 0.72;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .we-pmx-seasonal-icon-btn {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    border: 0;
    background: transparent;
    color: inherit;
    opacity: 0.72;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .we-pmx-seasonal-icon-btn:hover { background: rgba(128, 128, 128, 0.16); opacity: 1; }
  .we-pmx-seasonal-dialog-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding: 9px 16px;
    background: rgba(128, 128, 128, 0.06);
    border-bottom: 1px solid rgba(128, 128, 128, 0.12);
  }
  .we-pmx-seasonal-dialog-bar-left { display: flex; align-items: center; gap: 6px; }
  .we-pmx-seasonal-pill-toggle,
  .we-pmx-seasonal-pill-auto {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 10px;
    border-radius: 999px;
    border: 0;
    font-size: 11px;
    font-weight: 500;
    color: inherit;
    background: rgba(128, 128, 128, 0.12);
    cursor: pointer;
  }
  .we-pmx-seasonal-pill-auto:disabled { opacity: 0.4; cursor: not-allowed; }
  .we-pmx-seasonal-tabs {
    display: inline-flex;
    padding: 2px;
    border-radius: 10px;
    background: rgba(128, 128, 128, 0.14);
  }
  .we-pmx-seasonal-tab {
    border: 0;
    background: transparent;
    color: inherit;
    opacity: 0.72;
    padding: 4px 10px;
    border-radius: 8px;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
  }
  .we-pmx-seasonal-tab.is-active {
    opacity: 1;
    background: rgba(255, 255, 255, 0.14);
  }
  .we-pmx-seasonal-dialog-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 12px 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .we-pmx-seasonal-group { display: flex; flex-direction: column; gap: 6px; }
  .we-pmx-seasonal-group-title {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    font-weight: 600;
    opacity: 0.75;
  }
  .we-pmx-seasonal-grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
  .we-pmx-seasonal-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
  .we-pmx-seasonal-tile {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 7px 9px;
    border-radius: 10px;
    border: 0;
    color: inherit;
    text-align: left;
    background: rgba(128, 128, 128, 0.08);
    box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.14);
    cursor: pointer;
    transition: background-color 0.15s ease;
  }
  .we-pmx-seasonal-tile:hover { background: rgba(128, 128, 128, 0.16); }
  .we-pmx-seasonal-tile-top { display: flex; align-items: center; gap: 5px; width: 100%; min-width: 0; }
  .we-pmx-seasonal-dot { width: 7px; height: 7px; border-radius: 999px; flex-shrink: 0; }
  .we-pmx-seasonal-tile-name { font-size: 11.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .we-pmx-seasonal-tile-motif { font-size: 10px; opacity: 0.68; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 100%; }

  .we-pmx-seasonal-box,
  .we-pmx-seasonal-card {
    display: flex;
    flex-direction: column;
    gap: 9px;
    padding: 10px 12px;
    border-radius: 12px;
    background: rgba(128, 128, 128, 0.07);
    box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.14);
  }
  .we-pmx-seasonal-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
  .we-pmx-seasonal-card-copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .we-pmx-seasonal-card-title { font-size: 12.5px; font-weight: 600; }
  .we-pmx-seasonal-card-desc { font-size: 11px; line-height: 1.45; opacity: 0.72; }
  .we-pmx-seasonal-card-badge {
    flex-shrink: 0;
    padding: 2px 9px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    border: 1px solid rgba(128, 128, 128, 0.28);
    background: rgba(128, 128, 128, 0.1);
  }
  .we-pmx-seasonal-ctl-row,
  .we-pmx-seasonal-box-row,
  .we-pmx-seasonal-preview-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }
  .we-pmx-seasonal-preview-btns { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .we-pmx-seasonal-ctl-label,
  .we-pmx-seasonal-box-label { font-size: 11.5px; font-weight: 500; opacity: 0.88; }
  .we-pmx-seasonal-seg {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 2px;
    padding: 2px;
    border-radius: 9px;
    background: rgba(128, 128, 128, 0.12);
  }
  .we-pmx-seasonal-seg-btn {
    border: 0;
    background: transparent;
    color: inherit;
    opacity: 0.72;
    padding: 3px 8px;
    border-radius: 7px;
    font-size: 11px;
    cursor: pointer;
  }
  .we-pmx-seasonal-seg-btn.is-active {
    opacity: 1;
    font-weight: 600;
    background: rgba(255, 255, 255, 0.14);
  }
  .we-pmx-seasonal-pct-tag {
    font-family: ui-monospace, SFMono-Regular, monospace;
    font-size: 11px;
    font-weight: 600;
  }
  .we-pmx-seasonal-range {
    width: 100%;
    cursor: pointer;
    accent-color: var(--we-accent, #4f8cff);
  }
  .we-pmx-seasonal-actions-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
  .we-pmx-seasonal-act-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 6px 8px;
    border: 0;
    border-radius: 8px;
    color: inherit;
    font-size: 11px;
    font-weight: 500;
    background: rgba(128, 128, 128, 0.14);
    cursor: pointer;
  }
  .we-pmx-seasonal-act-btn:hover { background: rgba(128, 128, 128, 0.24); }
`;
