/**
 * packages/composer-mascots/src/mascots/css.js —— 伴宠子包独立样式表（按 `<style data-plugin-css>` 注入）。
 * 严格禁止出现反引号字符！
 */

const CSS_COMPOSER_MASCOTS = `
  @keyframes pmx-mascot-bubble-pop {
    0% { opacity: 0; transform: translateY(5px) scale(0.94); }
    100% { opacity: 1; transform: translateY(0) scale(1); }
  }
  @keyframes pmx-mascot-bubble-pop-center {
    0% { opacity: 0; transform: translate(-50%, 5px) scale(0.94); }
    100% { opacity: 1; transform: translate(-50%, 0) scale(1); }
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
    will-change: transform, left;
  }
  .we-pmx-mascot-anchor.is-animated {
    transition: left 0.7s ease-out;
  }
  .we-pmx-mascot-anchor.is-dragging,
  .we-pmx-mascot-anchor.is-dragging .we-pmx-mascot-btn {
    transition: none !important;
  }
  .we-pmx-mascot-anchor.is-dragging .we-pmx-mascot-btn {
    cursor: grabbing;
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
    cursor: grab;
    touch-action: none;
    user-select: none;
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
  .we-pmx-mascot-bubble.is-center {
    left: 50%;
    transform: translateX(-50%);
    animation-name: pmx-mascot-bubble-pop-center;
  }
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

  @media (prefers-reduced-motion: reduce) {
    .we-pmx-mascot-anchor.is-animated,
    .we-pmx-mascot-btn {
      transition: none !important;
    }
    .we-pmx-mascot-bubble,
    .we-pmx-mascot-tdot {
      animation: none !important;
    }
  }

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

  .we-pmx-mascot-brand-logo {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .we-pmx-mascot-auto-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    border-radius: 999px;
    padding: 4px 10px;
    font-size: 11px;
    border: 1px solid rgba(148, 163, 184, 0.22);
    background: rgba(148, 163, 184, 0.08);
    color: inherit;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
  }
  .we-pmx-mascot-auto-chip:hover {
    background: rgba(148, 163, 184, 0.16);
  }
  .we-pmx-mascot-auto-chip.is-active {
    border-color: color-mix(in srgb, var(--we-accent, #22c55e) 72%, transparent);
    background: color-mix(in srgb, var(--we-accent, #22c55e) 18%, transparent);
    font-weight: 600;
  }

  .we-pmx-mascot-picker-item {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 7px 11px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.11);
    background: rgba(255, 255, 255, 0.04);
    color: rgba(241, 245, 249, 0.78);
    font-size: 12px;
    font-weight: 500;
    line-height: 1.25;
    cursor: pointer;
    text-align: left;
    transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
  }
  .we-pmx-mascot-picker-item:hover {
    background: rgba(255, 255, 255, 0.085);
    border-color: rgba(255, 255, 255, 0.2);
    color: rgba(248, 250, 252, 0.96);
  }
  .we-pmx-mascot-picker-item.is-pinned {
    border-color: color-mix(in srgb, var(--we-accent, #22c55e) 76%, transparent);
    background: color-mix(in srgb, var(--we-accent, #22c55e) 18%, transparent);
    color: #f8fafc;
    font-weight: 600;
  }
  body[data-we-theme-mode="light"] .we-pmx-mascot-picker-item {
    border-color: rgba(15, 23, 42, 0.12);
    background: rgba(15, 23, 42, 0.035);
    color: rgba(15, 23, 42, 0.76);
  }
  body[data-we-theme-mode="light"] .we-pmx-mascot-picker-item:hover {
    background: rgba(15, 23, 42, 0.075);
    border-color: rgba(15, 23, 42, 0.22);
    color: #0f172a;
  }
  body[data-we-theme-mode="light"] .we-pmx-mascot-picker-item.is-pinned {
    border-color: color-mix(in srgb, var(--we-accent, #16a34a) 72%, transparent);
    background: color-mix(in srgb, var(--we-accent, #16a34a) 15%, transparent);
    color: #0f172a;
    font-weight: 600;
  }
  .we-pmx-mascot-picker-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    flex-shrink: 0;
  }
  .we-pmx-mascot-picker-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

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

  .we-pmx-mascot-settings-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
    border-radius: 12px;
    /* Share the Prismux settings-card surface so Beta groups stay visually consistent. */
    border: 1px solid var(--we-pmx-card-border, rgba(148, 163, 184, 0.2));
    background: var(--we-pmx-card-bg, rgba(148, 163, 184, 0.06));
    box-shadow: inset 0 1px 0 var(--we-pmx-rim-top, rgba(255, 255, 255, 0.14));
  }
  body[data-we-glass-page] .we-picker[data-we-settings-cards-clear] .we-pmx-mascot-settings-card { background-color: transparent; }
  .we-pmx-mascot-settings-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
  }
  .we-pmx-mascot-settings-copy { flex: 1; min-width: 0; }
  .we-pmx-mascot-settings-title { font-size: 13.5px; font-weight: 600; margin-bottom: 3px; }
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
  .we-pmx-mascot-settings-block { display: flex; flex-direction: column; gap: 7px; }
  .we-pmx-mascot-settings-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  .we-pmx-mascot-settings-actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .we-pmx-mascot-reset-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .we-pmx-mascot-sync-warning {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 9px;
    border-radius: 8px;
    border: 1px solid rgba(245, 158, 11, 0.42);
    background: rgba(245, 158, 11, 0.12);
    color: #fbbf24;
    font-size: 11px;
    line-height: 1.4;
  }
  body[data-we-theme-mode="light"] .we-pmx-mascot-sync-warning { color: #92400e; }
  .we-pmx-mascot-sync-retry {
    flex-shrink: 0;
    border: 1px solid rgba(245, 158, 11, 0.5);
    border-radius: 999px;
    padding: 2px 8px;
    background: transparent;
    color: inherit;
    font-size: 11px;
    cursor: pointer;
  }
`;
