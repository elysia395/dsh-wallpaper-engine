/**
 * prismux.js — 1:1 对标 Prismux 的视觉语言样式域：
 *   1) 三态天体胶囊（浅色 / 深色 / 玻璃，11 层光学物理胶囊）
 *   2) 六大主题基底（纯净官方 / 星语紫夜 / 翠星漫野 / 樱雪浮岚 / 沧海浮光 / 鎏金织月）全模式底纹与选择器
 *   3) 思考态动图（Thinking Indicator）卡片、预览条、拖拽上传区与运行时注入样式
 *   4) Beta 功能：玻璃圆角态切换（Prismux 内圆角画窗设计语言）
 *   5) 侧边栏与设置页 Prismux 风格卡片层级与底部自定义导入壁纸栏
 *
 * 契约：严禁出现裸反引号；严禁在模糊载体内部声明 mix-blend-mode / isolation:isolate / filter。
 */
const CSS_PRISMUX = `
  /* -- 1. Celestial 3-State Theme Capsule (.we-theme-pill) -- */
  .we-theme-pill {
    --pmx-spring: cubic-bezier(0.3, 1.45, 0.5, 1);
    --dtp-h: 34px;
    --dtp-pad: 4px;
    --dtp-orb: 26px;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 5px;
    width: 100%;
    box-sizing: border-box;
  }
  .we-theme-pill.is-compact {
    --dtp-h: 28px;
    --dtp-pad: 3px;
    --dtp-orb: 22px;
  }
  .we-theme-pill.is-disabled .dtp-track { cursor: not-allowed; }
  .we-theme-pill .dtp-track {
    position: relative;
    width: 100%;
    height: var(--dtp-h, 34px);
    border-radius: 999px;
    overflow: hidden;
    user-select: none;
    touch-action: none;
    cursor: grab;
    background: #1a1f2b;
    --dtp-p: 1;
    --dtp-w-light: 0;
    --dtp-w-dark: 0;
    --dtp-w-glass: 1;
    --dtp-led-deg: 302deg;
    --dtp-led-color: #5cd4ff;
    --dtp-sx: 1;
    --dtp-sy: 1;
    --dtp-lift: 0;
    --dtp-boost: 1;
    --dtp-spin-sun: -105deg;
    --dtp-spin-moon: -105deg;
    --dtp-spin-glass: 0deg;
    box-shadow:
      0 1px 2px rgba(255, 255, 255, 0.18),
      0 -1px 2px rgba(0, 0, 0, 0.4),
      0 6px 14px rgba(0, 0, 0, 0.24),
      0 1.5px 4px rgba(0, 0, 0, 0.2);
    transition: box-shadow 0.45s ease;
  }
  .we-theme-pill .dtp-track:active { cursor: grabbing; }
  .we-theme-pill .dtp-track[data-mode="light"] {
    --dtp-p: 0; --dtp-w-light: 1; --dtp-w-dark: 0; --dtp-w-glass: 0;
    --dtp-led-deg: 58deg; --dtp-led-color: #ffae2e;
    --dtp-spin-sun: 0deg; --dtp-spin-moon: 105deg; --dtp-spin-glass: 105deg;
  }
  .we-theme-pill .dtp-track[data-mode="dark"] {
    --dtp-p: 0.5; --dtp-w-light: 0; --dtp-w-dark: 1; --dtp-w-glass: 0;
    --dtp-led-deg: 180deg; --dtp-led-color: #6f86ff;
    --dtp-spin-sun: -105deg; --dtp-spin-moon: 0deg; --dtp-spin-glass: 105deg;
  }
  .we-theme-pill .dtp-track[data-mode="glass"] {
    --dtp-p: 1; --dtp-w-light: 0; --dtp-w-dark: 0; --dtp-w-glass: 1;
    --dtp-led-deg: 302deg; --dtp-led-color: #5cd4ff;
    --dtp-spin-sun: -105deg; --dtp-spin-moon: -105deg; --dtp-spin-glass: 0deg;
  }
  .we-theme-pill .dtp-track.is-physics .dtp-sky,
  .we-theme-pill .dtp-track.is-physics .dtp-rings > i,
  .we-theme-pill .dtp-track.is-physics .dtp-clouds,
  .we-theme-pill .dtp-track.is-physics .dtp-stars,
  .we-theme-pill .dtp-track.is-physics .dtp-glass-fx,
  .we-theme-pill .dtp-track.is-physics .dtp-glass-ribbon,
  .we-theme-pill .dtp-track.is-physics .dtp-wash,
  .we-theme-pill .dtp-track.is-physics .dtp-wash > i,
  .we-theme-pill .dtp-track.is-physics .dtp-led-wrap,
  .we-theme-pill .dtp-track.is-physics .dtp-led-halo,
  .we-theme-pill .dtp-track.is-physics .dtp-led-core,
  .we-theme-pill .dtp-track.is-physics .dtp-orb,
  .we-theme-pill .dtp-track.is-physics .dtp-face,
  .we-theme-pill .dtp-track.is-physics .dtp-orb-tir {
    transition: none !important;
  }
  .we-theme-pill .dtp-sky {
    position: absolute; inset: 0; pointer-events: none; transition: opacity 0.55s ease;
  }
  .we-theme-pill .dtp-sky-light {
    opacity: var(--dtp-w-light, 0);
    background:
      radial-gradient(circle at 10% 48%, rgba(255, 244, 184, 0.44), transparent 36%),
      linear-gradient(180deg, #1d72c6 0%, #449ee4 52%, #7ccaf8 100%);
  }
  .we-theme-pill .dtp-sky-dark {
    opacity: var(--dtp-w-dark, 0);
    background:
      radial-gradient(circle at 50% 50%, rgba(74, 88, 120, 0.24), transparent 58%),
      linear-gradient(180deg, #161a24 0%, #202634 56%, #2c3345 100%);
  }
  .we-theme-pill .dtp-sky-glass {
    opacity: var(--dtp-w-glass, 0);
    background:
      radial-gradient(circle at 18% 24%, rgba(56, 189, 248, 0.72), transparent 46%),
      radial-gradient(circle at 54% 82%, rgba(168, 85, 247, 0.56), transparent 52%),
      radial-gradient(circle at 86% 32%, rgba(244, 114, 182, 0.58), transparent 48%),
      linear-gradient(125deg, color-mix(in srgb, var(--we-accent, #4f8cff) 56%, #13224a) 0%, #3b1c7a 48%, #0e6f68 100%);
  }
  .we-theme-pill .dtp-rings { position: absolute; inset: 0; pointer-events: none; z-index: 1; }
  .we-theme-pill .dtp-rings > i {
    position: absolute;
    top: var(--dtp-pad, 4px);
    left: calc(var(--dtp-pad, 4px) + (100% - var(--dtp-h, 34px)) * var(--dtp-p, 1));
    width: var(--dtp-orb, 26px);
    height: var(--dtp-orb, 26px);
    border-radius: 50%;
    background: transparent;
    box-shadow:
      0 0 0 16px rgba(255, 255, 255, 0.13),
      0 0 0 42px rgba(255, 255, 255, 0.09),
      0 0 0 76px rgba(255, 255, 255, 0.055),
      0 0 0 116px rgba(255, 255, 255, 0.032);
    transition: left 0.3s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.42s ease;
  }
  .we-theme-pill .dtp-clouds {
    position: absolute; inset: 0; z-index: 2; pointer-events: none;
    opacity: var(--dtp-w-light, 0);
    transform: translateY(calc((1 - var(--dtp-w-light, 0)) * 30px));
    transition: transform 0.62s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.44s ease;
  }
  .we-theme-pill .dtp-cloud-back {
    position: absolute; right: 18px; bottom: -10px; width: 26px; height: 26px; border-radius: 50%;
    background: rgba(218, 240, 255, 0.66);
    box-shadow: 18px -6px 0 3px rgba(218, 240, 255, 0.66), -24px 3px 0 -1.5px rgba(218, 240, 255, 0.64),
      -52px 7px 0 -2px rgba(218, 240, 255, 0.6), -82px 5px 0 -1px rgba(218, 240, 255, 0.56),
      -116px 9px 0 -3px rgba(218, 240, 255, 0.52), -152px 10px 0 -3.5px rgba(218, 240, 255, 0.48),
      -190px 12px 0 -4.5px rgba(218, 240, 255, 0.44), -230px 13px 0 -5.5px rgba(218, 240, 255, 0.38);
  }
  .we-theme-pill .dtp-cloud-front {
    position: absolute; right: 4px; bottom: -13px; width: 24px; height: 24px; border-radius: 50%;
    background: #ffffff;
    box-shadow: 15px -7px 0 4px #ffffff, -22px 2.5px 0 -1px #ffffff, -48px 5px 0 -1.5px #ffffff,
      -76px 7px 0 -2px #ffffff, -108px 6px 0 -1px #ffffff, -140px 9px 0 -2.5px #ffffff,
      -176px 10px 0 -3.5px #ffffff, -212px 12px 0 -4.5px rgba(255, 255, 255, 0.96),
      0 -2px 8px rgba(255, 255, 255, 0.48);
  }
  .we-theme-pill .dtp-stars {
    position: absolute; inset: 0; z-index: 2; pointer-events: none;
    opacity: var(--dtp-w-dark, 0);
    transform: translateY(calc((1 - var(--dtp-w-dark, 0)) * -28px));
    transition: transform 0.62s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.44s ease;
  }
  .we-theme-pill .dtp-star-a {
    position: absolute; top: 8px; left: 20%; width: 5.5px; height: 5.5px; border-radius: 50%; background: #ffffff;
    box-shadow: -44px 4px 0 -1.8px rgba(255, 255, 255, 0.88), -20px 16px 0 -1px #ffffff,
      22px -2px 0 -1.4px #ffffff, 38px 15px 0 -0.8px #ffffff, 54px 5px 0 -2px rgba(255, 255, 255, 0.78);
  }
  .we-theme-pill .dtp-star-d {
    position: absolute; top: 9px; right: 19%; width: 5px; height: 5px; border-radius: 50%; background: #ffffff;
    box-shadow: -50px -3px 0 -0.8px #ffffff, -20px 15px 0 -1.2px rgba(255, 255, 255, 0.92),
      24px -3px 0 -1.5px rgba(255, 255, 255, 0.88), 20px 14px 0 -0.8px #ffffff;
  }
  .we-theme-pill .dtp-star-b,
  .we-theme-pill .dtp-star-c {
    position: absolute; background: #ffffff;
    clip-path: polygon(50% 0%, 63% 37%, 100% 50%, 63% 63%, 50% 100%, 37% 63%, 0% 50%, 37% 37%);
  }
  .we-theme-pill .dtp-star-b { top: 12px; left: 7%; width: 8px; height: 8px; }
  .we-theme-pill .dtp-star-c { top: 7px; right: 8%; width: 8px; height: 8px; }
  .we-theme-pill .dtp-glass-fx {
    position: absolute; inset: 0; z-index: 2; pointer-events: none;
    opacity: var(--dtp-w-glass, 0);
    transform: translateY(calc((1 - var(--dtp-w-glass, 0)) * 22px)) scale(calc(0.94 + var(--dtp-w-glass, 0) * 0.06));
    transition: transform 0.62s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.44s ease;
  }
  .we-theme-pill .dtp-glass-ribbon {
    position: absolute; inset: -50% -50%;
    background: linear-gradient(112deg, transparent 34%, rgba(255, 255, 255, 0.14) 44%, rgba(255, 255, 255, 0.44) 50%, rgba(255, 255, 255, 0.14) 56%, transparent 66%);
    transform: translateX(calc(-58% + var(--dtp-w-glass, 0) * 74%)) rotate(12deg);
    transition: transform 0.9s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .we-theme-pill .dtp-gb {
    position: absolute; display: block; border-radius: 50%;
    background: radial-gradient(circle at 30% 28%, rgba(255, 255, 255, 0.96) 0%, rgba(255, 255, 255, 0.3) 48%, rgba(255, 255, 255, 0.56) 100%);
    box-shadow: inset 0 1px 1.2px rgba(255, 255, 255, 0.96), inset 0 -1px 2px rgba(56, 189, 248, 0.48), 0 1.5px 4px rgba(0, 0, 0, 0.24), 0 0 0 0.6px rgba(255, 255, 255, 0.48);
  }
  .we-theme-pill .dtp-gb.b1 { top: 6px; left: 7%; width: 10px; height: 10px; }
  .we-theme-pill .dtp-gb.b2 { top: 19px; left: 19%; width: 7px; height: 7px; }
  .we-theme-pill .dtp-gb.b3 { top: 7px; left: 32%; width: 8.5px; height: 8.5px; }
  .we-theme-pill .dtp-gb.b4 { top: 18px; left: 47%; width: 9.5px; height: 9.5px; }
  .we-theme-pill .dtp-gb.b5 { top: 7px; left: 62%; width: 7px; height: 7px; }
  .we-theme-pill .dtp-gb.b6 { top: 17px; left: 76%; width: 8.5px; height: 8.5px; }
  .we-theme-pill.is-compact .dtp-gb.b1 { top: 4px; width: 8px; height: 8px; }
  .we-theme-pill.is-compact .dtp-gb.b2 { top: 15px; width: 6px; height: 6px; }
  .we-theme-pill.is-compact .dtp-gb.b3 { top: 5px; width: 7px; height: 7px; }
  .we-theme-pill.is-compact .dtp-gb.b4 { top: 15px; width: 7.5px; height: 7.5px; }
  .we-theme-pill.is-compact .dtp-gb.b5 { top: 5px; width: 6px; height: 6px; }
  .we-theme-pill.is-compact .dtp-gb.b6 { top: 14px; width: 7px; height: 7px; }
  .we-theme-pill .dtp-wash {
    position: absolute; top: var(--dtp-pad, 4px);
    left: calc(var(--dtp-pad, 4px) + (100% - var(--dtp-h, 34px)) * var(--dtp-p, 1));
    width: var(--dtp-orb, 26px); height: var(--dtp-orb, 26px); z-index: 3; pointer-events: none;
    transition: left 0.3s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .we-theme-pill .dtp-wash > i {
    position: absolute; left: -24px; top: -24px; width: 74px; height: 74px; border-radius: 50%;
    background: radial-gradient(circle at 50% 24%, color-mix(in srgb, var(--dtp-led-color, #5cd4ff) 64%, transparent) 0%, color-mix(in srgb, var(--dtp-led-color, #5cd4ff) 20%, transparent) 44%, transparent 72%);
    transform: rotate(var(--dtp-led-deg, 302deg));
    transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .we-theme-pill .dtp-led-wrap {
    position: absolute; top: 1px;
    left: calc(1px + (100% - var(--dtp-h, 34px)) * var(--dtp-p, 1));
    width: calc(var(--dtp-h, 34px) - 2px); height: calc(var(--dtp-h, 34px) - 2px);
    z-index: 5; pointer-events: none;
    transform: translateY(calc(var(--dtp-lift, 0) * -0.8px)) scale(var(--dtp-sx, 1), var(--dtp-sy, 1));
    transition: left 0.3s cubic-bezier(0.22, 1, 0.36, 1), transform 0.24s var(--pmx-spring);
  }
  .we-theme-pill .dtp-led-halo,
  .we-theme-pill .dtp-led-core {
    position: absolute; inset: 0; border-radius: 50%;
    transform: rotate(var(--dtp-led-deg, 302deg));
    transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .we-theme-pill .dtp-led-core {
    background: conic-gradient(from -46deg, transparent 0deg, var(--dtp-led-color, #5cd4ff) 14deg, color-mix(in srgb, var(--dtp-led-color, #5cd4ff) 22%, #ffffff) 34deg, #ffffff 46deg, color-mix(in srgb, var(--dtp-led-color, #5cd4ff) 22%, #ffffff) 58deg, var(--dtp-led-color, #5cd4ff) 78deg, transparent 92deg);
    -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 2.4px), #000 calc(100% - 1.2px), #000 100%);
    mask: radial-gradient(farthest-side, transparent calc(100% - 2.4px), #000 calc(100% - 1.2px), #000 100%);
  }
  .we-theme-pill .dtp-orb {
    position: absolute; top: var(--dtp-pad, 4px);
    left: calc(var(--dtp-pad, 4px) + (100% - var(--dtp-h, 34px)) * var(--dtp-p, 1));
    width: var(--dtp-orb, 26px); height: var(--dtp-orb, 26px);
    border-radius: 50%; z-index: 4; overflow: hidden; pointer-events: none;
    transform: translateY(calc(var(--dtp-lift, 0) * -0.8px)) scale(var(--dtp-sx, 1), var(--dtp-sy, 1));
    box-shadow: 0 calc(2.5px + var(--dtp-lift, 0) * 2px) calc(8px + var(--dtp-lift, 0) * 4px) rgba(0, 0, 0, 0.44),
      0 1px 3px rgba(0, 0, 0, 0.28),
      0 0 calc(9px * var(--dtp-boost, 1)) color-mix(in srgb, var(--dtp-led-color, #5cd4ff) 32%, transparent);
    transition: left 0.3s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.32s ease, transform 0.24s var(--pmx-spring);
  }
  .we-theme-pill .dtp-face {
    position: absolute; inset: 0; border-radius: 50%;
    transition: opacity 0.44s ease, transform 0.66s cubic-bezier(0.34, 1.28, 0.44, 1);
  }
  .we-theme-pill .dtp-face-sun {
    opacity: var(--dtp-w-light, 0);
    background: radial-gradient(circle at 32% 28%, #fff8c4 0%, #facc15 48%, #e29d00 100%);
    box-shadow: inset 1.2px 2px 3px rgba(255, 255, 255, 0.84), inset -2px -2.5px 4px rgba(176, 98, 0, 0.44);
    transform: rotate(var(--dtp-spin-sun, -105deg)) scale(calc(0.86 + var(--dtp-w-light, 0) * 0.14));
  }
  .we-theme-pill .dtp-face-moon {
    opacity: var(--dtp-w-dark, 0);
    background: radial-gradient(circle at 30% 26%, #f5f7fb 0%, #d1d7e2 58%, #aab3c4 100%);
    box-shadow: inset 1.2px 2px 3px rgba(255, 255, 255, 0.94), inset -2px -2.5px 4px rgba(66, 74, 90, 0.46);
    transform: rotate(var(--dtp-spin-moon, 0deg)) scale(calc(0.86 + var(--dtp-w-dark, 0) * 0.14));
  }
  .we-theme-pill .dtp-crater {
    position: absolute; display: block; border-radius: 50%; background: #9aa3b4;
    box-shadow: inset 0.8px 1px 1.5px rgba(62, 70, 86, 0.52), 0 0.6px 0 rgba(255, 255, 255, 0.58);
  }
  .we-theme-pill .dtp-crater.c1 { left: 4.5px; bottom: 4.5px; width: 8.5px; height: 8.5px; }
  .we-theme-pill .dtp-crater.c2 { left: 11px; top: 3.5px; width: 5.5px; height: 5.5px; }
  .we-theme-pill .dtp-crater.c3 { right: 3.5px; bottom: 4px; width: 6.5px; height: 6.5px; }
  .we-theme-pill.is-compact .dtp-crater.c1 { left: 3.5px; bottom: 3.5px; width: 7px; height: 7px; }
  .we-theme-pill.is-compact .dtp-crater.c2 { left: 9px; top: 3px; width: 4.5px; height: 4.5px; }
  .we-theme-pill.is-compact .dtp-crater.c3 { right: 3px; bottom: 3px; width: 5.5px; height: 5.5px; }
  .we-theme-pill .dtp-face-glass {
    opacity: var(--dtp-w-glass, 0);
    background: radial-gradient(circle at 28% 24%, rgba(255, 255, 255, 0.96) 0%, rgba(255, 255, 255, 0.36) 34%,
      color-mix(in srgb, var(--we-accent, #5e9bff) 48%, rgba(139, 92, 246, 0.34)) 68%, rgba(255, 255, 255, 0.78) 100%);
    box-shadow: inset 0 1.5px 3px rgba(255, 255, 255, 0.96), inset 1.2px 0 2.5px rgba(56, 189, 248, 0.52),
      inset -1.2px 0 2.5px rgba(244, 114, 182, 0.48),
      inset 0 -3px 5px color-mix(in srgb, var(--we-accent, #38bdf8) 68%, rgba(168, 85, 247, 0.45)),
      inset 0 0 0 0.8px rgba(255, 255, 255, 0.64);
    transform: rotate(var(--dtp-spin-glass, 105deg)) scale(calc(0.86 + var(--dtp-w-glass, 0) * 0.14));
  }
  .we-theme-pill .dtp-glass-glint {
    position: absolute; top: 3.5px; left: 5px; width: 10px; height: 5px; border-radius: 50%;
    background: linear-gradient(180deg, rgba(255, 255, 255, 0.96), rgba(255, 255, 255, 0.08));
    transform: rotate(-28deg);
  }
  .we-theme-pill .dtp-glass-caustic {
    position: absolute; right: 3.5px; bottom: 3.5px; width: 8px; height: 5px; border-radius: 50%;
    background: radial-gradient(circle, rgba(255, 255, 255, 0.8), transparent 72%);
    transform: rotate(-22deg);
  }
  .we-theme-pill .dtp-orb-rim {
    position: absolute; inset: 0; border-radius: 50%; pointer-events: none;
    box-shadow: inset 1px 1.5px 1.5px rgba(255, 255, 255, 0.78), inset -1px -1.5px 2px rgba(0, 0, 0, 0.24);
  }
  .we-theme-pill .dtp-bevel {
    position: absolute; inset: 0; border-radius: 999px; z-index: 5; pointer-events: none;
    box-shadow: inset 0 6px 14px rgba(0, 0, 0, 0.5), inset 0 -1.5px 1.5px rgba(255, 255, 255, 0.3),
      inset 0 -3px 8px rgba(0, 0, 0, 0.18), inset 0 0 0 1px rgba(255, 255, 255, 0.16);
  }
  .we-theme-pill .dtp-hits {
    position: absolute; inset: 0; z-index: 6; display: grid; grid-template-columns: repeat(3, 1fr); pointer-events: none;
  }
  .we-theme-pill .dtp-hit {
    margin: 0; padding: 0; border: 0; background: transparent; cursor: inherit; pointer-events: auto;
  }
  .we-theme-pill .dtp-labels {
    display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: start; gap: 4px; width: 100%;
  }
  .we-theme-pill .dtp-label-btn {
    position: relative; box-sizing: border-box; display: inline-flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 2px; min-width: var(--dtp-h, 34px);
    padding: 2px 0; border: 0; background: transparent; color: var(--we-ui-fg-muted);
    font-size: 12px; font-weight: 500; line-height: 1.3; white-space: nowrap; cursor: pointer;
    transition: transform 0.22s var(--pmx-spring), color 0.2s ease;
  }
  .we-theme-pill .dtp-label-btn:first-child { justify-self: start; }
  .we-theme-pill .dtp-label-btn:nth-child(2) { justify-self: center; }
  .we-theme-pill .dtp-label-btn:last-child { justify-self: end; }
  .we-theme-pill .dtp-label-btn::after {
    content: ""; width: 20px; height: 2.5px; border-radius: 999px;
    background: var(--we-accent, #4f8cff);
    box-shadow: 0 0 8px color-mix(in srgb, var(--we-accent, #4f8cff) 55%, transparent);
    opacity: 0; transform: scaleX(0.3); transition: opacity 0.26s ease, transform 0.36s var(--pmx-spring);
  }
  .we-theme-pill .dtp-label-btn.on { color: var(--we-ui-fg); font-weight: 650; }
  .we-theme-pill .dtp-label-btn.on::after { opacity: 1; transform: scaleX(1); }

  /* -- 2. Theme Substrate Picker (.we-theme-base-*) -- */
  .we-theme-base-note {
    font-size: 11.5px; line-height: 1.45; color: var(--we-ui-fg-muted); margin-bottom: 6px;
  }
  .we-theme-base-grid {
    display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; width: 100%;
  }
  .we-theme-base-grid.is-compact { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  @media (max-width: 520px) { .we-theme-base-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .we-theme-base-pill {
    position: relative; display: flex; align-items: center; gap: 7px; width: 100%; min-width: 0;
    padding: 6px 8px; border-radius: 10px; border: 1px solid var(--we-ui-border);
    background: var(--we-ui-bg); color: var(--we-ui-fg);
    font: inherit; font-size: 12px; font-weight: 500; text-align: left; cursor: pointer;
    box-sizing: border-box; transition: background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
  }
  .we-theme-base-pill:hover { border-color: color-mix(in srgb, var(--we-accent, #4f8cff) 42%, var(--we-ui-border)); }
  .we-theme-base-pill.on {
    border-color: color-mix(in srgb, var(--we-accent, #4f8cff) 76%, var(--we-ui-border));
    background: color-mix(in srgb, var(--we-accent, #4f8cff) 16%, var(--we-ui-bg));
    font-weight: 600;
  }
  .we-theme-base-swatch {
    flex: none; display: inline-block; width: 28px; height: 18px; border-radius: 5px;
    background-size: cover; background-position: center; background-repeat: no-repeat;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.34), inset 0 0 0 1px rgba(255, 255, 255, 0.2), 0 1px 2px rgba(0, 0, 0, 0.28);
  }
  .we-theme-base-swatch[data-base="pure"] {
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.34) 0%, rgba(148, 163, 184, 0.14) 50%, rgba(255, 255, 255, 0.22) 100%), linear-gradient(180deg, #273040 0%, #181e2c 100%);
  }
  .we-theme-base-swatch[data-base="starry-violet"] {
    background: radial-gradient(circle at 82% 24%, rgba(240, 197, 255, 0.92) 0 1px, transparent 2px),
      radial-gradient(circle at 24% 72%, rgba(196, 181, 253, 0.78) 0 0.85px, transparent 1.8px),
      repeating-linear-gradient(135deg, transparent 0 6px, rgba(185, 148, 238, 0.22) 6px 6.8px),
      radial-gradient(ellipse at 12% 8%, rgba(168, 142, 229, 0.62), transparent 64%),
      radial-gradient(ellipse at 90% 96%, rgba(236, 120, 184, 0.36), transparent 62%),
      linear-gradient(145deg, #151221 0%, #201936 52%, #120f1c 100%);
  }
  .we-theme-base-swatch[data-base="emerald-stars"] {
    background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 22'%3E%3Cpath d='M11 4.2 L11.55 6.45 L13.8 7 L11.55 7.55 L11 9.8 L10.45 7.55 L8.2 7 L10.45 6.45 Z' fill='%23a7f3d0' fill-opacity='0.92'/%3E%3Ccircle cx='25' cy='8.5' r='0.9' fill='%23a7f3d0' fill-opacity='0.95'/%3E%3Ccircle cx='18.5' cy='15.2' r='0.75' fill='%236ee7b7' fill-opacity='0.85'/%3E%3C/svg%3E"),
      linear-gradient(128deg, rgba(16, 185, 129, 0.38) 0%, rgba(45, 212, 191, 0.14) 45%, transparent 72%),
      radial-gradient(ellipse at 16% 18%, rgba(52, 211, 153, 0.44), transparent 62%),
      linear-gradient(145deg, #0a1412 0%, #112822 52%, #0c1b19 100%);
  }
  .we-theme-base-swatch[data-base="sakura-drift"] {
    background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 22'%3E%3Cpath d='M12.2 5.4 C14.6 5.9 15.2 8.9 12.6 11.4 C10.4 9.5 10.1 6.7 12.2 5.4 Z' fill='%23f9a8d4' fill-opacity='0.86'/%3E%3Cpath d='M26.5 4.4 L26.9 6.1 L28.6 6.5 L26.9 6.9 L26.5 8.6 L26.1 6.9 L24.4 6.5 L26.1 6.1 Z' fill='%23fce7f3' fill-opacity='0.92'/%3E%3C/svg%3E"),
      linear-gradient(132deg, rgba(244, 114, 182, 0.36) 0%, rgba(192, 132, 252, 0.14) 50%, transparent 74%),
      radial-gradient(ellipse at 16% 18%, rgba(244, 114, 182, 0.46), transparent 62%),
      linear-gradient(145deg, #160e18 0%, #2a1627 52%, #191224 100%);
  }
  .we-theme-base-swatch[data-base="ocean-caustics"] {
    background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 22'%3E%3Cpath d='M-2 15.5 C7 7.5 16 14.5 25 9.5 C29.5 7 33.5 8 38 11' fill='none' stroke='%237dd3fc' stroke-width='0.95' stroke-opacity='0.82'/%3E%3Ccircle cx='13.2' cy='11.2' r='0.85' fill='%23e0f2fe' fill-opacity='0.92'/%3E%3C/svg%3E"),
      linear-gradient(126deg, rgba(56, 189, 248, 0.36) 0%, rgba(34, 211, 238, 0.16) 46%, transparent 72%),
      linear-gradient(145deg, #09121d 0%, #0e243a 52%, #0a1b2b 100%);
  }
  .we-theme-base-swatch[data-base="gilded-lunar"] {
    background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 22'%3E%3Cpath d='M-2 20.5 A25 25 0 0 1 28.5 2' fill='none' stroke='%23f5c876' stroke-width='0.75' stroke-opacity='0.76'/%3E%3Cpath d='M26.2 5 A3.6 3.6 0 1 0 28.9 10.8 A2.8 2.8 0 1 1 26.2 5 Z' fill='%23fde68a' fill-opacity='0.94'/%3E%3C/svg%3E"),
      radial-gradient(ellipse at 84% 18%, rgba(245, 190, 96, 0.44), transparent 58%),
      linear-gradient(145deg, #121018 0%, #211a26 52%, #17131e 100%);
  }
  .we-theme-base-label {
    flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.25;
  }
  .we-theme-base-dot {
    flex: none; width: 6px; height: 6px; border-radius: 50%; background: transparent;
  }
  .we-theme-base-pill.on .we-theme-base-dot {
    background: var(--we-accent, #4f8cff);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--we-accent, #4f8cff) 30%, transparent);
  }

  /* -- 2b. Theme Substrate Global Optical Overlays -- */
  body[data-we-theme-base]::after {
    content: "";
    position: fixed;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    background-image: var(--we-base-overlay-bg, none);
    background-size: var(--we-base-overlay-size, 320px 320px, 100% 100%, 100% 100%, 100% 100%);
    background-repeat: var(--we-base-overlay-repeat, repeat, no-repeat, no-repeat, no-repeat);
  }
  body[data-ds-dark-theme][data-we-theme-base="starry-violet"] {
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 280 280'%3E%3Cpath d='M224 44 L225 48.2 L229.2 49.2 L225 50.2 L224 54.4 L223 50.2 L218.8 49.2 L223 48.2 Z' fill='%23f0c5ff' fill-opacity='0.26'/%3E%3Ccircle cx='46' cy='58' r='0.9' fill='%23f0c5ff' fill-opacity='0.28'/%3E%3Ccircle cx='142' cy='32' r='0.65' fill='%23c4b5fd' fill-opacity='0.24'/%3E%3Ccircle cx='252' cy='142' r='0.85' fill='%23e9d5ff' fill-opacity='0.22'/%3E%3Ccircle cx='34' cy='228' r='0.8' fill='%23f5d0fe' fill-opacity='0.24'/%3E%3C/svg%3E"),
      radial-gradient(480px 280px at 14% -4%, rgba(124, 108, 246, 0.18), transparent 64%),
      radial-gradient(400px 240px at 90% 104%, rgba(236, 120, 184, 0.11), transparent 62%),
      repeating-linear-gradient(135deg, transparent 0 38px, rgba(185, 148, 238, 0.045) 38px 39px);
    --we-base-overlay-size: 280px 280px, 100% 100%, 100% 100%, 100% 100%;
  }
  body:not([data-ds-dark-theme])[data-we-theme-base="starry-violet"] {
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 280 280'%3E%3Cpath d='M224 44 L225 48.2 L229.2 49.2 L225 50.2 L224 54.4 L223 50.2 L218.8 49.2 L223 48.2 Z' fill='%238b5cf6' fill-opacity='0.18'/%3E%3Ccircle cx='46' cy='58' r='0.9' fill='%237c3aed' fill-opacity='0.18'/%3E%3Ccircle cx='252' cy='142' r='0.85' fill='%23a855f7' fill-opacity='0.16'/%3E%3C/svg%3E"),
      radial-gradient(480px 280px at 14% -4%, rgba(124, 108, 246, 0.12), transparent 64%),
      radial-gradient(400px 240px at 90% 104%, rgba(236, 120, 184, 0.08), transparent 62%),
      repeating-linear-gradient(135deg, transparent 0 38px, rgba(169, 139, 214, 0.065) 38px 39px);
    --we-base-overlay-size: 280px 280px, 100% 100%, 100% 100%, 100% 100%;
  }
  body[data-ds-dark-theme][data-we-theme-base="emerald-stars"] {
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 320'%3E%3Cpath d='M68 54 L69.1 58.9 L74 60 L69.1 61.1 L68 66 L66.9 61.1 L62 60 L66.9 58.9 Z' fill='%23a7f3d0' fill-opacity='0.28'/%3E%3Ccircle cx='196' cy='62' r='1' fill='%23a7f3d0' fill-opacity='0.32'/%3E%3Ccircle cx='126' cy='164' r='0.9' fill='%2399f6e4' fill-opacity='0.28'/%3E%3Ccircle cx='44' cy='248' r='0.85' fill='%23a7f3d0' fill-opacity='0.26'/%3E%3C/svg%3E"),
      radial-gradient(500px 280px at 12% -2%, rgba(52, 211, 153, 0.16), transparent 64%),
      radial-gradient(420px 240px at 90% 102%, rgba(20, 184, 166, 0.12), transparent 62%),
      repeating-linear-gradient(142deg, transparent 0 46px, rgba(110, 231, 183, 0.036) 46px 47px);
    --we-base-overlay-size: 320px 320px, 100% 100%, 100% 100%, 100% 100%;
  }
  body:not([data-ds-dark-theme])[data-we-theme-base="emerald-stars"] {
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 320'%3E%3Cpath d='M68 54 L69.1 58.9 L74 60 L69.1 61.1 L68 66 L66.9 61.1 L62 60 L66.9 58.9 Z' fill='%23059669' fill-opacity='0.18'/%3E%3Ccircle cx='196' cy='62' r='0.95' fill='%23059669' fill-opacity='0.2'/%3E%3C/svg%3E"),
      radial-gradient(500px 280px at 12% -2%, rgba(16, 185, 129, 0.12), transparent 64%),
      radial-gradient(420px 240px at 90% 102%, rgba(20, 184, 166, 0.09), transparent 62%),
      repeating-linear-gradient(142deg, transparent 0 46px, rgba(16, 148, 108, 0.055) 46px 47px);
    --we-base-overlay-size: 320px 320px, 100% 100%, 100% 100%, 100% 100%;
  }
  body[data-ds-dark-theme][data-we-theme-base="sakura-drift"] {
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 340 340'%3E%3Cpath d='M76 62 C81.5 63.5 82.6 69.8 76.6 74.2 C71.6 70.3 71.2 64.8 76 62 Z' fill='%23f9a8d4' fill-opacity='0.18'/%3E%3Cpath d='M192 78 L192.9 81.9 L196.8 82.8 L192.9 83.7 L192 87.6 L191.1 83.7 L187.2 82.8 L191.1 81.9 Z' fill='%23fce7f3' fill-opacity='0.28'/%3E%3C/svg%3E"),
      radial-gradient(490px 280px at 12% -4%, rgba(244, 114, 182, 0.16), transparent 64%),
      radial-gradient(410px 240px at 90% 102%, rgba(192, 132, 252, 0.12), transparent 62%),
      repeating-linear-gradient(132deg, transparent 0 42px, rgba(249, 168, 212, 0.036) 42px 43px);
    --we-base-overlay-size: 340px 340px, 100% 100%, 100% 100%, 100% 100%;
  }
  body:not([data-ds-dark-theme])[data-we-theme-base="sakura-drift"] {
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 340 340'%3E%3Cpath d='M76 62 C81.5 63.5 82.6 69.8 76.6 74.2 C71.6 70.3 71.2 64.8 76 62 Z' fill='%23db2777' fill-opacity='0.12'/%3E%3Cpath d='M192 78 L192.9 81.9 L196.8 82.8 L192.9 83.7 L192 87.6 L191.1 83.7 L187.2 82.8 L191.1 81.9 Z' fill='%23be185d' fill-opacity='0.16'/%3E%3C/svg%3E"),
      radial-gradient(490px 280px at 12% -4%, rgba(244, 114, 182, 0.12), transparent 64%),
      radial-gradient(410px 240px at 90% 102%, rgba(192, 132, 252, 0.08), transparent 62%),
      repeating-linear-gradient(132deg, transparent 0 42px, rgba(212, 108, 156, 0.055) 42px 43px);
    --we-base-overlay-size: 340px 340px, 100% 100%, 100% 100%, 100% 100%;
  }
  body[data-ds-dark-theme][data-we-theme-base="ocean-caustics"] {
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 360 360'%3E%3Cpath d='M0 84 C72 42 138 118 214 78 C270 48 318 68 360 84' fill='none' stroke='%237dd3fc' stroke-width='0.75' stroke-opacity='0.16'/%3E%3Cpath d='M0 264 C76 226 154 294 232 252 C284 224 326 248 360 264' fill='none' stroke='%2322d3ee' stroke-width='0.7' stroke-opacity='0.13'/%3E%3C/svg%3E"),
      radial-gradient(500px 280px at 14% -4%, rgba(56, 189, 248, 0.16), transparent 64%),
      radial-gradient(420px 240px at 88% 104%, rgba(6, 182, 212, 0.13), transparent 62%),
      repeating-linear-gradient(136deg, transparent 0 44px, rgba(125, 211, 252, 0.036) 44px 45px);
    --we-base-overlay-size: 360px 360px, 100% 100%, 100% 100%, 100% 100%;
  }
  body:not([data-ds-dark-theme])[data-we-theme-base="ocean-caustics"] {
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 360 360'%3E%3Cpath d='M0 84 C72 42 138 118 214 78 C270 48 318 68 360 84' fill='none' stroke='%230284c7' stroke-width='0.75' stroke-opacity='0.12'/%3E%3C/svg%3E"),
      radial-gradient(500px 280px at 14% -4%, rgba(56, 189, 248, 0.11), transparent 64%),
      radial-gradient(420px 240px at 88% 104%, rgba(6, 182, 212, 0.085), transparent 62%),
      repeating-linear-gradient(136deg, transparent 0 44px, rgba(24, 134, 196, 0.055) 44px 45px);
    --we-base-overlay-size: 360px 360px, 100% 100%, 100% 100%, 100% 100%;
  }
  body[data-ds-dark-theme][data-we-theme-base="gilded-lunar"] {
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 360 360'%3E%3Cpath d='M24 278 A230 230 0 0 1 286 38' fill='none' stroke='%23f5c876' stroke-width='0.65' stroke-opacity='0.16'/%3E%3Cpath d='M274 58 A6.2 6.2 0 1 0 279.6 67.8 A4.8 4.8 0 1 1 274 58 Z' fill='%23fde68a' fill-opacity='0.24'/%3E%3C/svg%3E"),
      radial-gradient(460px 260px at 88% -2%, rgba(245, 190, 96, 0.15), transparent 62%),
      radial-gradient(380px 220px at 10% 104%, rgba(147, 112, 219, 0.11), transparent 64%),
      repeating-linear-gradient(138deg, transparent 0 46px, rgba(251, 211, 128, 0.036) 46px 47px);
    --we-base-overlay-size: 360px 360px, 100% 100%, 100% 100%, 100% 100%;
  }
  body:not([data-ds-dark-theme])[data-we-theme-base="gilded-lunar"] {
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 360 360'%3E%3Cpath d='M24 278 A230 230 0 0 1 286 38' fill='none' stroke='%23b45309' stroke-width='0.65' stroke-opacity='0.12'/%3E%3Cpath d='M274 58 A6.2 6.2 0 1 0 279.6 67.8 A4.8 4.8 0 1 1 274 58 Z' fill='%23d97706' fill-opacity='0.18'/%3E%3C/svg%3E"),
      radial-gradient(460px 260px at 88% -2%, rgba(245, 190, 96, 0.11), transparent 62%),
      radial-gradient(380px 220px at 10% 104%, rgba(147, 112, 219, 0.08), transparent 64%),
      repeating-linear-gradient(138deg, transparent 0 46px, rgba(180, 120, 40, 0.05) 46px 47px);
    --we-base-overlay-size: 360px 360px, 100% 100%, 100% 100%, 100% 100%;
  }

  /* -- 3. Thinking Indicator Card (.we-thinking-*) -- */
  .we-thinking-preview-wrap {
    display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 10px;
    border: 1px solid var(--we-ui-border); background: var(--we-ui-bg);
  }
  .we-thinking-preview-row { display: flex; align-items: center; gap: 10px; min-height: 36px; }
  .we-thinking-preview-slot { display: inline-flex; align-items: center; justify-content: center; flex: none; min-width: 32px; }
  .we-thinking-preview-img { display: block; object-fit: contain; border-radius: 6px; }
  .we-thinking-preview-img.is-pixel-crisp { image-rendering: pixelated; }
  .we-thinking-preview-copy { display: inline-flex; align-items: baseline; gap: 6px; font-size: 13px; color: var(--we-ui-fg); flex: 1 1 auto; min-width: 0; flex-wrap: wrap; }
  .we-thinking-preview-quote { font-weight: 500; color: var(--we-ui-fg); }
  .we-thinking-next-quote { flex: none; padding: 2px 8px; font-size: 11px; }
  .we-thinking-preview-img.is-default-bob,
  .we-thinking-live-icon.is-default-bob {
    animation: we-thinking-bob 2.2s ease-in-out infinite;
  }
  @keyframes we-thinking-bob {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-2.5px); }
  }
  .we-thinking-live-quote {
    display: inline-block; margin-left: 8px; padding: 1px 8px; border-radius: 999px;
    font-size: 11.5px; font-weight: 500; color: var(--we-accent, #4f8cff);
    border: 1px solid color-mix(in srgb, var(--we-accent, #4f8cff) 32%, transparent);
    background: color-mix(in srgb, var(--we-accent, #4f8cff) 10%, transparent);
    vertical-align: middle;
  }
  @media (prefers-reduced-motion: reduce) {
    .we-thinking-preview-img.is-default-bob,
    .we-thinking-live-icon.is-default-bob { animation: none !important; }
  }
  .we-thinking-preview-sec { font-weight: 600; color: var(--we-accent, #4f8cff); }
  .we-thinking-stats-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .we-thinking-stats-badge,
  .we-thinking-crisp-tag {
    font-size: 11px; padding: 2px 7px; border-radius: 999px;
    border: 1px solid var(--we-ui-border); color: var(--we-ui-fg-muted);
  }
  .we-thinking-dropzone {
    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
    padding: 10px 12px; border-radius: 10px; border: 1.5px dashed var(--we-ui-border);
    background: var(--we-ui-bg); transition: border-color 150ms ease, background-color 150ms ease;
  }
  .we-thinking-dropzone.is-dragover {
    border-color: var(--we-accent, #4f8cff);
    background: color-mix(in srgb, var(--we-accent, #4f8cff) 12%, var(--we-ui-bg));
  }
  .we-thinking-dropzone-text { display: flex; flex-direction: column; gap: 2px; flex: 1 1 160px; min-width: 0; }
  .we-thinking-dropzone-title { font-size: 12.5px; font-weight: 600; color: var(--we-ui-fg); }
  .we-thinking-dropzone-hint { font-size: 11.5px; line-height: 1.4; color: var(--we-ui-fg-muted); }
  .we-thinking-disabled-banner {
    display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 9px;
    border: 1px solid rgba(239, 68, 68, 0.34); background: rgba(239, 68, 68, 0.08);
    color: var(--we-ui-fg); font-size: 11.5px; line-height: 1.4;
  }
  .we-thinking-footer {
    display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;
    padding-top: 8px; border-top: 1px solid var(--we-ui-border);
  }
  .we-thinking-live-icon {
    display: inline-block; vertical-align: middle; object-fit: contain; margin-right: 6px;
    height: var(--we-thinking-size, 36px); width: auto; max-width: calc(var(--we-thinking-size, 36px) * 1.65);
  }
  body[data-we-thinking-crisp="on"] .we-thinking-live-icon { image-rendering: pixelated; }

  /* -- 4. Beta: Prismux Inner-Corner Design Language -- */
  body[data-we-inner-corners-beta="on"] [data-chat-flow],
  body[data-we-inner-corners-beta="on"] [data-slot="main.content"] {
    border-radius: 14px !important;
    margin: 6px 8px 8px 6px !important;
    overflow: hidden !important;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--we-accent, #4f8cff) 24%, rgba(255, 255, 255, 0.16)) !important;
  }
  body:not([data-ds-dark-theme])[data-we-inner-corners-beta="on"] [data-chat-flow],
  body:not([data-ds-dark-theme])[data-we-inner-corners-beta="on"] [data-slot="main.content"] {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--we-accent, #4f8cff) 22%, rgba(15, 23, 42, 0.14)) !important;
  }
  .we-beta-pill {
    display: inline-flex; align-items: center; padding: 1px 6px; margin-left: 6px; border-radius: 999px;
    font-size: 10px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase;
    color: var(--we-accent, #4f8cff);
    border: 1px solid color-mix(in srgb, var(--we-accent, #4f8cff) 45%, transparent);
    background: color-mix(in srgb, var(--we-accent, #4f8cff) 14%, transparent);
  }

  /* -- 5. Sidebar Footer Custom Wallpaper Import Bar -- */
  .we-qp__foot-actions {
    display: flex; align-items: center; gap: 6px; width: 100%;
  }
  .we-qp__importbtn {
    flex: 0 0 auto; white-space: nowrap;
  }
  .we-qp__foot-actions .we-qp__settingsbtn {
    flex: 1 1 auto; min-width: 0;
  }
`;
