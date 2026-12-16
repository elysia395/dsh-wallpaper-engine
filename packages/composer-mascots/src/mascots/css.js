/**
 * packages/composer-mascots/src/mascots/css.js —— 伴宠子包独立样式表（按 `<style data-plugin-css>` 注入）。
 * 严格禁止出现反引号字符！
 */

const CSS_COMPOSER_MASCOTS = `
  @keyframes pmx-mascot-bubble-pop {
    0% { opacity: 0; transform: translateY(5px) scale(0.94); }
    100% { opacity: 1; transform: translateY(0) scale(1); }
  }
  @keyframes pmx-mascot-pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.45; transform: scale(0.84); }
  }

  [data-composer-card]:has(> [data-pmx-mascot-host="1"]) {
    overflow: visible !important;
  }
  .we-pmx-mascot-host-overlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: visible;
    border-radius: inherit;
    z-index: 22;
  }
  .we-pmx-mascot-stage {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 100%;
    pointer-events: none;
    user-select: none;
    transition: opacity 0.2s ease;
    z-index: 22;
  }
  .we-pmx-mascot-stage.is-hidden {
    opacity: 0;
  }
  .we-pmx-mascot-anchor {
    position: absolute;
    bottom: 0;
  }
  .we-pmx-mascot-anchor.is-animated {
    transition: left 0.7s ease-out;
  }
  .we-pmx-mascot-clip {
    width: 100%;
    height: 100%;
    overflow: hidden;
  }
  .we-pmx-mascot-btn {
    pointer-events: auto;
    display: block;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
    transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
  }
  .we-pmx-mascot-btn:active {
    cursor: grabbing;
  }
  .we-pmx-mascot-canvas {
    display: block;
    width: 100%;
    height: 100%;
    image-rendering: pixelated;
  }

  .we-pmx-mascot-status-pill {
    pointer-events: none;
    position: absolute;
    bottom: 100%;
    left: 50%;
    transform: translateX(-50%);
    margin-bottom: 4px;
    white-space: nowrap;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(15, 23, 42, 0.88);
    color: #f8fafc;
    padding: 3px 10px;
    font-size: 11px;
    font-weight: 500;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
    backdrop-filter: blur(8px);
  }
  .we-pmx-mascot-status-pill.is-light {
    border-color: rgba(15, 23, 42, 0.12);
    background: rgba(255, 255, 255, 0.94);
    color: #0f172a;
  }
  .we-pmx-mascot-status-pill.is-easter {
    border-color: rgba(250, 204, 21, 0.65);
    background: rgba(30, 27, 75, 0.92);
    color: #fef08a;
  }
  .we-pmx-mascot-status-pill.is-easter.is-light {
    background: rgba(254, 249, 195, 0.96);
    color: #854d0e;
  }

  .we-pmx-mascot-bubble {
    pointer-events: none;
    position: absolute;
    bottom: 100%;
    margin-bottom: 8px;
    width: max-content;
    max-width: 230px;
    white-space: normal;
    border-radius: 14px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(17, 24, 39, 0.92);
    color: #f1f5f9;
    padding: 6px 11px;
    font-size: 11px;
    line-height: 1.38;
    font-weight: 500;
    backdrop-filter: blur(14px);
    box-shadow: 0 8px 22px -6px rgba(15, 23, 42, 0.35);
    animation: pmx-mascot-bubble-pop 0.22s cubic-bezier(0.22, 1, 0.36, 1) both;
    z-index: 30;
  }
  .we-pmx-mascot-bubble.is-light {
    background: rgba(255, 255, 255, 0.95);
    color: #0f172a;
    border-color: rgba(15, 23, 42, 0.14);
  }
  .we-pmx-mascot-bubble.is-left { left: 0; }
  .we-pmx-mascot-bubble.is-right { right: -8px; }
  .we-pmx-mascot-bubble.is-center { left: 50%; transform: translateX(-50%); }
  .we-pmx-mascot-bubble-row { display: flex; align-items: flex-start; gap: 6px; }
  .we-pmx-mascot-bubble-dot { margin-top: 5px; width: 6px; height: 6px; flex-shrink: 0; border-radius: 999px; }
  .we-pmx-mascot-bubble-content { min-width: 0; flex: 1; }
  .we-pmx-mascot-bubble-action { font-size: 10px; font-weight: 600; margin-bottom: 2px; opacity: 0.9; }
  .we-pmx-mascot-bubble-msg { word-break: break-word; }
  .we-pmx-mascot-bubble-pointer {
    position: absolute;
    bottom: -5px;
    width: 8px;
    height: 8px;
    transform: rotate(45deg);
    border-right: 1px solid rgba(255, 255, 255, 0.2);
    border-bottom: 1px solid rgba(255, 255, 255, 0.2);
    background: inherit;
  }
  .we-pmx-mascot-bubble-pointer.is-left { left: 24px; }
  .we-pmx-mascot-bubble-pointer.is-right { right: 28px; }
  .we-pmx-mascot-bubble-pointer.is-center { left: 50%; margin-left: -4px; }

  .we-pmx-mascot-typing-dots {
    pointer-events: none;
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 3px;
    padding: 2px 6px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(15, 23, 42, 0.85);
    backdrop-filter: blur(6px);
  }
  .we-pmx-mascot-tdot {
    width: 4px;
    height: 4px;
    border-radius: 999px;
    background: #60a5fa;
    animation: pmx-mascot-pulse 1.1s ease-in-out infinite;
  }
  .we-pmx-mascot-tdot.is-d2 { animation-delay: 0.14s; opacity: 0.8; }
  .we-pmx-mascot-tdot.is-d3 { animation-delay: 0.28s; opacity: 0.6; }

  .we-pmx-mascot-sleep-zzz {
    pointer-events: none;
    position: absolute;
    right: 0;
    bottom: 86%;
    font-family: ui-monospace, monospace;
    font-size: 10px;
    font-weight: 700;
    color: rgba(226, 232, 240, 0.85);
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.45);
  }

  .we-pmx-mascot-menu {
    pointer-events: auto;
    position: absolute;
    bottom: 100%;
    margin-bottom: 8px;
    width: 316px;
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(20, 24, 33, 0.96);
    color: #f8fafc;
    padding: 12px;
    font-size: 12px;
    box-shadow: 0 20px 48px rgba(0, 0, 0, 0.45);
    backdrop-filter: blur(18px);
    z-index: 35;
  }
  .we-pmx-mascot-menu.is-light {
    border-color: rgba(15, 23, 42, 0.1);
    background: rgba(255, 255, 255, 0.97);
    color: #0f172a;
    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.16);
  }
  .we-pmx-mascot-menu.is-align-right { right: 0; }
  .we-pmx-mascot-menu.is-align-left { left: 0; }
  .we-pmx-mascot-menu-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 9px;
    margin-bottom: 10px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.18);
  }
  .we-pmx-mascot-menu-title-group { display: flex; align-items: center; gap: 7px; min-width: 0; }
  .we-pmx-mascot-menu-title { font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .we-pmx-mascot-menu-pill {
    font-size: 10px;
    padding: 2px 6px;
    border-radius: 999px;
    background: rgba(148, 163, 184, 0.16);
    color: inherit;
    opacity: 0.85;
  }
  .we-pmx-mascot-menu-pill.is-pinned {
    background: rgba(59, 130, 246, 0.18);
    color: #60a5fa;
    opacity: 1;
  }
  .we-pmx-mascot-menu-count { font-size: 10.5px; opacity: 0.68; font-variant-numeric: tabular-nums; }
  .we-pmx-mascot-menu-body { display: flex; flex-direction: column; gap: 10px; }

  .we-pmx-mascot-brand-dot {
    display: inline-block;
    flex-shrink: 0;
    border-radius: 999px;
  }
  .we-pmx-mascot-auto-btn {
    display: flex;
    width: 100%;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.18);
    background: rgba(148, 163, 184, 0.08);
    color: inherit;
    font-size: 11.5px;
    cursor: pointer;
  }
  .we-pmx-mascot-auto-btn.is-active {
    border-color: rgba(59, 130, 246, 0.5);
    background: rgba(59, 130, 246, 0.16);
  }
  .we-pmx-mascot-auto-left, .we-pmx-mascot-auto-right {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .we-pmx-mascot-auto-right { font-size: 10.5px; opacity: 0.9; }

  .we-pmx-mascot-picker-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    max-height: 176px;
    overflow-y: auto;
  }
  .we-pmx-mascot-picker-item {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding: 6px 7px;
    border-radius: 9px;
    border: 1px solid rgba(148, 163, 184, 0.16);
    background: rgba(148, 163, 184, 0.07);
    color: inherit;
    font-size: 11px;
    cursor: pointer;
    text-align: left;
  }
  .we-pmx-mascot-picker-item:hover { background: rgba(148, 163, 184, 0.16); }
  .we-pmx-mascot-picker-item.is-pinned {
    border-color: rgba(59, 130, 246, 0.55);
    background: rgba(59, 130, 246, 0.18);
    font-weight: 600;
  }
  .we-pmx-mascot-picker-item.is-auto-match {
    border-color: rgba(59, 130, 246, 0.35);
    background: rgba(59, 130, 246, 0.1);
  }
  .we-pmx-mascot-picker-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .we-pmx-mascot-menu-box {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.14);
    background: rgba(148, 163, 184, 0.06);
  }
  .we-pmx-mascot-ctl-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .we-pmx-mascot-ctl-label { font-size: 11px; opacity: 0.78; }
  .we-pmx-mascot-seg {
    display: grid;
    gap: 3px;
    padding: 2px;
    border-radius: 8px;
    background: rgba(148, 163, 184, 0.14);
  }
  .we-pmx-mascot-seg-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); min-width: 170px; }
  .we-pmx-mascot-seg-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); min-width: 170px; }
  .we-pmx-mascot-seg-btn {
    border: 0;
    border-radius: 6px;
    padding: 4px 8px;
    background: transparent;
    color: inherit;
    font-size: 11px;
    cursor: pointer;
    opacity: 0.78;
  }
  .we-pmx-mascot-seg-btn.is-active {
    background: rgba(59, 130, 246, 0.22);
    opacity: 1;
    font-weight: 600;
  }

  .we-pmx-mascot-menu-seasonal {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid rgba(148, 163, 184, 0.18);
  }
  .we-pmx-mascot-toggle-pill {
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 999px;
    padding: 2px 9px;
    font-size: 10.5px;
    background: rgba(148, 163, 184, 0.12);
    color: inherit;
    cursor: pointer;
  }
  .we-pmx-mascot-toggle-pill.is-on {
    border-color: rgba(59, 130, 246, 0.5);
    background: rgba(59, 130, 246, 0.18);
  }
  .we-pmx-mascot-play-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 6px 10px;
    border-radius: 10px;
    border: 1px solid rgba(59, 130, 246, 0.4);
    background: rgba(59, 130, 246, 0.14);
    color: inherit;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
  }
  .we-pmx-mascot-menu-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 7px;
    border-top: 1px solid rgba(148, 163, 184, 0.18);
  }
  .we-pmx-mascot-foot-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 8px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: inherit;
    font-size: 11px;
    opacity: 0.82;
    cursor: pointer;
  }
  .we-pmx-mascot-foot-btn:hover { background: rgba(148, 163, 184, 0.14); opacity: 1; }

  .we-pmx-mascot-settings-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
    border-radius: 12px;
    border: 1px solid var(--we-card-border, rgba(148, 163, 184, 0.2));
    background: var(--we-card-bg, rgba(148, 163, 184, 0.06));
  }
  .we-pmx-mascot-settings-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
  }
  .we-pmx-mascot-settings-copy { flex: 1; min-width: 0; }
  .we-pmx-mascot-settings-title { font-size: 13.5px; font-weight: 600; margin-bottom: 3px; }
  .we-pmx-mascot-settings-desc { font-size: 11.5px; opacity: 0.78; line-height: 1.45; }
  .we-pmx-mascot-settings-badge {
    flex-shrink: 0;
    font-size: 11px;
    padding: 2px 9px;
    border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    opacity: 0.85;
  }
  .we-pmx-mascot-settings-badge.is-on {
    border-color: rgba(34, 197, 94, 0.5);
    background: rgba(34, 197, 94, 0.14);
    color: #22c55e;
    opacity: 1;
  }
  .we-pmx-mascot-settings-hint {
    font-size: 11px;
    opacity: 0.72;
    padding: 4px 8px;
    border-radius: 7px;
    background: rgba(148, 163, 184, 0.08);
  }
  .we-pmx-mascot-settings-block { display: flex; flex-direction: column; gap: 7px; }
  .we-pmx-mascot-settings-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
  }
  .we-pmx-mascot-settings-actions { display: flex; gap: 8px; flex-wrap: wrap; }
`;
