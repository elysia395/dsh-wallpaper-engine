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

  [data-composer-card]:has(> [data-pmx-seasonal-host="1"]),
  [data-composer-card]:has(> [data-pmx-seasonal-frame-host="1"]) {
    overflow: visible !important;
    isolation: isolate;
  }
  [data-composer-card]:has(> [data-pmx-seasonal-frame-host="1"]) > :not([data-pmx-seasonal-frame-host="1"]):not([data-pmx-seasonal-host="1"]):not([data-pmx-mascot-host="1"]):not(.dsh-browser-seat-wrap) {
    position: relative;
    z-index: 1;
  }
  .we-pmx-seasonal-frame-host {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
    border-radius: inherit;
    z-index: 0;
  }
  .we-pmx-seasonal-host-overlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: visible;
    border-radius: inherit;
    z-index: 19;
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

  .we-pmx-seasonal-sidebar-badge-row {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    width: 100%;
    padding: 4px 2px 5px;
    pointer-events: none;
    position: relative;
    z-index: 2;
    box-sizing: border-box;
  }
  [data-sidebar-collapsed="true"] .we-pmx-seasonal-sidebar-badge-row,
  [class*="_collapsed"] .we-pmx-seasonal-sidebar-badge-row {
    justify-content: center;
    padding: 4px 0;
  }
  [data-sidebar-collapsed="true"] .we-pmx-seasonal-sidebar-badge-row .we-pmx-seasonal-status-label,
  [class*="_collapsed"] .we-pmx-seasonal-sidebar-badge-row .we-pmx-seasonal-status-label {
    display: none;
  }
  [data-sidebar-collapsed="true"] .we-pmx-seasonal-sidebar-badge-row .we-pmx-seasonal-status-badge,
  [class*="_collapsed"] .we-pmx-seasonal-sidebar-badge-row .we-pmx-seasonal-status-badge {
    width: 24px;
    padding: 0;
    justify-content: center;
  }
  .we-pmx-seasonal-status-badge {
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 22px;
    padding: 0 9px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.42);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    color: rgba(241, 245, 249, 0.9);
    font-size: 11px;
    font-weight: 500;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
  }
  .we-pmx-seasonal-status-badge:hover {
    background: rgba(15, 23, 42, 0.62);
    border-color: rgba(255, 255, 255, 0.26);
    transform: translateY(-0.5px);
  }
  body[data-we-theme-mode="light"] .we-pmx-seasonal-status-badge {
    border-color: rgba(15, 23, 42, 0.12);
    background: rgba(255, 255, 255, 0.64);
    color: #0f172a;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
  }
  body[data-we-theme-mode="light"] .we-pmx-seasonal-status-badge:hover {
    background: rgba(255, 255, 255, 0.84);
    border-color: rgba(15, 23, 42, 0.22);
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

  /* Roof prop artwork layout & 16-prop animations (pure CSS, zero Tailwind dependency) */
  .we-pmx-sprop-artwork {
    position: relative;
    display: inline-flex;
    user-select: none;
    align-items: flex-end;
    justify-content: center;
    overflow: visible;
  }
  .we-pmx-sprop-shadow {
    pointer-events: none;
    position: absolute;
    bottom: -2px;
    left: 50%;
    z-index: 0;
    transform: translateX(-50%);
    border-radius: 999px;
    filter: blur(2px);
    transition: transform 0.2s ease;
  }
  .we-pmx-seasonal-prop-btn:hover .we-pmx-sprop-shadow {
    transform: translateX(-50%) scaleX(0.95);
  }
  .we-pmx-sprop-aura {
    pointer-events: none;
    position: absolute;
    inset: 4px;
    z-index: 0;
    border-radius: 999px;
    transition: all 0.3s ease;
  }
  .we-pmx-seasonal-prop-btn:hover .we-pmx-sprop-aura {
    transform: scale(1.1);
    opacity: 0.95;
  }
  .we-pmx-sprop-placeholder {
    pointer-events: none;
    position: absolute;
    bottom: 6px;
    left: 50%;
    z-index: 0;
    transform: translateX(-50%);
    border-radius: 999px;
    transition: opacity 0.2s ease;
  }
  .we-pmx-sprop-lift {
    position: relative;
    z-index: 10;
    display: flex;
    width: 100%;
    height: 100%;
    align-items: flex-end;
    justify-content: center;
    transition: transform 0.2s ease-out;
  }
  .we-pmx-seasonal-prop-btn:hover .we-pmx-sprop-lift {
    transform: translateY(-2px) rotate(-2.5deg) scale(1.03);
  }
  .we-pmx-sprop-inner {
    display: flex;
    width: 100%;
    height: 100%;
    align-items: flex-end;
    justify-content: center;
  }
  .we-pmx-sprop-img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.22));
  }
  .we-pmx-sprop-fallback {
    display: inline-flex;
    width: 36px;
    height: 36px;
    align-items: center;
    justify-content: center;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(15, 23, 42, 0.78);
    color: rgba(248, 250, 252, 0.92);
    font-size: 14px;
    font-weight: 600;
  }
  .we-pmx-sprop-burst {
    pointer-events: none;
    position: absolute;
    inset: 0;
    z-index: 20;
    overflow: visible;
  }
  .we-pmx-sprop-burst-svg {
    pointer-events: none;
    position: absolute;
    top: 50%;
    left: 50%;
    margin-top: -7px;
    margin-left: -7px;
    overflow: visible;
  }

  @keyframes pmx-sprop-breathe {
    0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
    50% { transform: translate3d(0, -1.5px, 0) scale(1.02); }
  }
  @keyframes pmx-sprop-sway {
    0%, 100% { transform: rotate(-2.4deg); }
    50% { transform: rotate(2.4deg); }
  }
  @keyframes pmx-sprop-hop {
    0%, 100% { transform: translate3d(0, 0, 0); }
    35% { transform: translate3d(0, -4px, 0) scale(1.04); }
    65% { transform: translate3d(0, 1px, 0) scale(0.98); }
  }
  @keyframes pmx-sprop-aura-pulse {
    0%, 100% { transform: scale(1.1); opacity: 0.72; }
    50% { transform: scale(1.32); opacity: 1; }
  }
  @keyframes pmx-sprop-rx-twinkle {
    0%, 100% { transform: rotate(0deg) scale(1); filter: brightness(1); }
    20% { transform: rotate(-5.5deg) scale(1.06); filter: brightness(1.18); }
    45% { transform: rotate(5.5deg) scale(1.08); filter: brightness(1.24); }
    70% { transform: rotate(-3deg) scale(1.04); filter: brightness(1.12); }
  }
  @keyframes pmx-sprop-rx-snowman {
    0%, 100% { transform: translate3d(0, 0, 0) scale(1, 1); }
    22% { transform: translate3d(0, 2px, 0) scale(1.08, 0.92); }
    50% { transform: translate3d(0, -7px, 0) rotate(-4deg) scale(0.96, 1.08); }
    78% { transform: translate3d(0, 1px, 0) rotate(3deg) scale(1.04, 0.96); }
  }
  @keyframes pmx-sprop-rx-drum {
    0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg); }
    18% { transform: translate3d(-2px, -3px, 0) rotate(-6deg) scale(1.05); }
    36% { transform: translate3d(3px, 0, 0) rotate(5deg) scale(1.02); }
    55% { transform: translate3d(-2px, -3px, 0) rotate(-5deg) scale(1.06); }
    76% { transform: translate3d(2px, 0, 0) rotate(4deg) scale(1.02); }
  }
  @keyframes pmx-sprop-rx-spooky {
    0%, 100% { transform: rotate(0deg) scale(1); filter: brightness(1); }
    16% { transform: rotate(-6deg) translate3d(-1px, -2px, 0) scale(1.06); filter: brightness(1.26) drop-shadow(0 0 8px rgba(249, 115, 22, 0.55)); }
    34% { transform: rotate(5deg) scale(1.02); filter: brightness(0.88); }
    54% { transform: rotate(-4deg) translate3d(1px, -3px, 0) scale(1.07); filter: brightness(1.3) drop-shadow(0 0 10px rgba(168, 85, 247, 0.55)); }
    76% { transform: rotate(3deg) scale(1.03); filter: brightness(1.1); }
  }
  @keyframes pmx-sprop-rx-popper {
    0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg) scale(1); }
    18% { transform: translate3d(-2px, 3px, 0) rotate(-10deg) scale(0.92, 0.9); }
    38% { transform: translate3d(2px, -8px, 0) rotate(8deg) scale(1.12, 1.12); }
    66% { transform: translate3d(0, -2px, 0) rotate(-3deg) scale(1.04); }
  }
  @keyframes pmx-sprop-rx-chime {
    0%, 100% { transform: rotate(0deg); }
    18% { transform: rotate(12deg); }
    40% { transform: rotate(-10deg); }
    62% { transform: rotate(6.5deg); }
    82% { transform: rotate(-3.5deg); }
  }
  @keyframes pmx-sprop-rx-moon {
    0%, 100% { transform: translate3d(0, 0, 0) scale(1); filter: brightness(1); }
    50% { transform: translate3d(0, -4.5px, 0) scale(1.06); filter: brightness(1.18) drop-shadow(0 0 10px rgba(254, 240, 138, 0.55)); }
  }
  @keyframes pmx-sprop-rx-kite {
    0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg); }
    50% { transform: translate3d(2px, -3.5px, 0) rotate(2.6deg); }
  }
  @keyframes pmx-sprop-rx-lantern {
    0%, 100% { transform: rotate(0deg) scale(1); filter: brightness(1); }
    20% { transform: rotate(-11deg) scale(1.05); filter: brightness(1.2); }
    48% { transform: rotate(9.5deg) scale(1.06); filter: brightness(1.15); }
    74% { transform: rotate(-5deg) scale(1.03); }
  }
  @keyframes pmx-sprop-rx-riddle {
    0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg); }
    25% { transform: translate3d(0, -4px, 0) rotate(-7deg); }
    55% { transform: translate3d(0, -2px, 0) rotate(7deg); }
    80% { transform: translate3d(0, -3px, 0) rotate(-3deg); }
  }
  @keyframes pmx-sprop-rx-starlight {
    0%, 100% { transform: translate3d(0, 0, 0) scale(1); filter: brightness(1); }
    50% { transform: translate3d(0, -5px, 0) scale(1.07); filter: brightness(1.22) drop-shadow(0 0 10px rgba(196, 181, 253, 0.6)); }
  }
  @keyframes pmx-sprop-rx-bloom {
    0%, 100% { transform: scale(1) rotate(0deg); }
    40% { transform: scale(1.09, 1.07) rotate(-4deg); }
    72% { transform: scale(1.05) rotate(3deg); }
  }
  @keyframes pmx-sprop-rx-flutter {
    0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg) scale(1); }
    28% { transform: translate3d(0, -5px, 0) rotate(-5.5deg) scale(1.06); }
    62% { transform: translate3d(0, -3px, 0) rotate(5deg) scale(1.05); }
  }
  @keyframes pmx-sprop-rx-egg-hop {
    0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg); }
    24% { transform: translate3d(0, -6px, 0) rotate(-6deg) scale(1.06); }
    48% { transform: translate3d(0, 1px, 0) rotate(4deg) scale(0.97); }
    72% { transform: translate3d(0, -5px, 0) rotate(5deg) scale(1.05); }
  }
  @keyframes pmx-sprop-rx-crunch {
    0%, 100% { transform: scale(1) rotate(0deg); }
    20% { transform: scale(1.1, 0.92) rotate(-5deg); }
    46% { transform: scale(0.95, 1.08) translate3d(0, -4px, 0) rotate(4deg); }
    74% { transform: scale(1.04) rotate(-2deg); }
  }
  @keyframes pmx-sprop-rx-rustle {
    0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg); }
    20% { transform: translate3d(-3px, -2px, 0) rotate(-8deg) scale(1.06); }
    45% { transform: translate3d(3px, -3px, 0) rotate(7deg) scale(1.07); }
    70% { transform: translate3d(-2px, -1px, 0) rotate(-4deg) scale(1.03); }
  }
  @keyframes pmx-sprop-burst-expand {
    0% { opacity: 0; transform: translate3d(0, 4px, 0) scale(0.35) rotate(0deg); }
    18% { opacity: 1; transform: translate3d(calc(var(--pmx-bx, 0px) * 0.45), calc(var(--pmx-by, -20px) * 0.45), 0) scale(var(--pmx-bs, 1)) rotate(calc(var(--pmx-br, 20deg) * 0.45)); }
    72% { opacity: 0.92; transform: translate3d(var(--pmx-bx, 0px), var(--pmx-by, -26px), 0) scale(calc(var(--pmx-bs, 1) * 0.95)) rotate(var(--pmx-br, 20deg)); }
    100% { opacity: 0; transform: translate3d(calc(var(--pmx-bx, 0px) * 1.18), calc(var(--pmx-by, -26px) * 1.12 + 6px), 0) scale(0.3) rotate(calc(var(--pmx-br, 20deg) * 1.35)); }
  }
  @keyframes pmx-sprop-burst-rise {
    0% { opacity: 0; transform: translate3d(0, 6px, 0) scale(0.4) rotate(0deg); }
    22% { opacity: 1; transform: translate3d(calc(var(--pmx-bx, 0px) * 0.5), calc(var(--pmx-by, -30px) * 0.48), 0) scale(var(--pmx-bs, 1)) rotate(calc(var(--pmx-br, 15deg) * 0.4)); }
    100% { opacity: 0; transform: translate3d(calc(var(--pmx-bx, 0px) * 1.05), calc(var(--pmx-by, -34px) * 1.25), 0) scale(0.42) rotate(var(--pmx-br, 15deg)); }
  }
  @keyframes pmx-sprop-burst-breeze {
    0% { opacity: 0; transform: translate3d(0, 2px, 0) scale(0.55) rotate(0deg); }
    30% { opacity: 0.78; }
    100% { opacity: 0; transform: translate3d(calc(var(--pmx-bx, 18px) * 1.15), calc(var(--pmx-by, -20px) * 1.1), 0) scale(0.65) rotate(var(--pmx-br, 12deg)); }
  }
  .pmx-sprop-breathe { animation: pmx-sprop-breathe 4.4s ease-in-out infinite; transform-origin: bottom center; }
  .pmx-sprop-sway { animation: pmx-sprop-sway 4.2s ease-in-out infinite; transform-origin: top center; }
  .pmx-sprop-hop { animation: pmx-sprop-hop 2.6s ease-in-out infinite; transform-origin: bottom center; }
  .pmx-sprop-still { transform-origin: bottom center; }
  .pmx-sprop-aura-pulse { animation: pmx-sprop-aura-pulse 1.15s ease-in-out 2; }
  .pmx-sprop-rx-twinkle { animation: pmx-sprop-rx-twinkle 0.85s ease-in-out 3; transform-origin: bottom center; }
  .pmx-sprop-rx-snowman { animation: pmx-sprop-rx-snowman 0.9s cubic-bezier(0.22, 1, 0.36, 1) 3; transform-origin: bottom center; }
  .pmx-sprop-rx-drum { animation: pmx-sprop-rx-drum 0.88s ease-in-out 3; transform-origin: bottom center; }
  .pmx-sprop-rx-spooky { animation: pmx-sprop-rx-spooky 0.92s ease-in-out 3; transform-origin: bottom center; }
  .pmx-sprop-rx-popper { animation: pmx-sprop-rx-popper 0.9s cubic-bezier(0.22, 1, 0.36, 1) 3; transform-origin: bottom center; }
  .pmx-sprop-rx-chime { animation: pmx-sprop-rx-chime 0.95s ease-in-out 3; transform-origin: top center; }
  .pmx-sprop-rx-moon { animation: pmx-sprop-rx-moon 1.35s ease-in-out 2; transform-origin: bottom center; }
  .pmx-sprop-rx-kite { animation: pmx-sprop-rx-kite 2.6s ease-in-out 1; transform-origin: bottom center; }
  .pmx-sprop-rx-lantern { animation: pmx-sprop-rx-lantern 0.92s ease-in-out 3; transform-origin: top center; }
  .pmx-sprop-rx-riddle { animation: pmx-sprop-rx-riddle 0.9s ease-in-out 3; transform-origin: top center; }
  .pmx-sprop-rx-starlight { animation: pmx-sprop-rx-starlight 1.35s ease-in-out 2; transform-origin: bottom center; }
  .pmx-sprop-rx-bloom { animation: pmx-sprop-rx-bloom 1.15s ease-in-out 2; transform-origin: bottom center; }
  .pmx-sprop-rx-flutter { animation: pmx-sprop-rx-flutter 0.95s ease-in-out 3; transform-origin: bottom center; }
  .pmx-sprop-rx-egg-hop { animation: pmx-sprop-rx-egg-hop 0.9s cubic-bezier(0.22, 1, 0.36, 1) 3; transform-origin: bottom center; }
  .pmx-sprop-rx-crunch { animation: pmx-sprop-rx-crunch 0.86s cubic-bezier(0.22, 1, 0.36, 1) 3; transform-origin: bottom center; }
  .pmx-sprop-rx-rustle { animation: pmx-sprop-rx-rustle 0.88s ease-in-out 3; transform-origin: bottom center; }
  .pmx-sprop-burst-particle { opacity: 0; animation: pmx-sprop-burst-expand 1.35s cubic-bezier(0.18, 0.82, 0.32, 1) 2 both; }
  .pmx-sprop-burst-float-up,
  .pmx-sprop-burst-orbit-float { animation-name: pmx-sprop-burst-rise; animation-duration: 1.45s; }
  .pmx-sprop-burst-breeze { animation-name: pmx-sprop-burst-breeze; animation-duration: 2.2s; animation-iteration-count: 1; }
  @media (prefers-reduced-motion: reduce) {
    .pmx-sprop-breathe, .pmx-sprop-sway, .pmx-sprop-hop, .pmx-sprop-aura-pulse,
    .pmx-sprop-rx-twinkle, .pmx-sprop-rx-snowman, .pmx-sprop-rx-drum, .pmx-sprop-rx-spooky,
    .pmx-sprop-rx-popper, .pmx-sprop-rx-chime, .pmx-sprop-rx-moon, .pmx-sprop-rx-kite,
    .pmx-sprop-rx-lantern, .pmx-sprop-rx-riddle, .pmx-sprop-rx-starlight, .pmx-sprop-rx-bloom,
    .pmx-sprop-rx-flutter, .pmx-sprop-rx-egg-hop, .pmx-sprop-rx-crunch, .pmx-sprop-rx-rustle,
    .pmx-sprop-burst-particle, .pmx-sbuildup-shake, .pmx-pet-bubble-pop {
      animation: none !important;
    }
  }
`;
