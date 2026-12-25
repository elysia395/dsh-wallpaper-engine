/**
 * prismux.js — 1:1 对标 Prismux 的视觉语言样式域：
 *   1) 三态天体胶囊（浅色 / 深色 / 玻璃，多层光学物理胶囊）
 *   2) 主题基底（纯净官方 / 星语紫夜 / 翠星漫野 / 樱雪浮岚 / 沧海浮光 / 鎏金织月）全模式底纹与选择器
 *   3) 思考态动图（Thinking Indicator）卡片、预览条、拖拽上传区与 prts-neuron 契约图标样式
 *   4) Beta 功能：1:1 还原 Prismux 单层连续视口 SVG mask 挖孔内圆角玻璃（零接缝 + 1px 连续内框环）
 *   5) 1:1 还原 Prismux 侧边栏（QuickPanel）与设置页卡片、滑动胶囊页签、雕刻 3D 开关、滑杆与底部导入栏
 *
 * 契约：严禁出现裸反引号；严禁在模糊载体及其祖先/后代上声明 mix-blend-mode / isolation:isolate / filter / opacity<1。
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
    --dtp-p: 0.6667;
    --dtp-w-light: 0;
    --dtp-w-dark: 0;
    --dtp-w-outer: 1;
    --dtp-w-inner: 0;
    --dtp-w-glass: 1;
    --dtp-led-deg: 242deg;
    --dtp-led-color: #38bdf8;
    --dtp-sx: 1;
    --dtp-sy: 1;
    --dtp-lift: 0;
    --dtp-boost: 1;
    --dtp-spin-sun: -105deg;
    --dtp-spin-moon: -70deg;
    --dtp-spin-outer: 0deg;
    --dtp-spin-inner: 105deg;
    box-shadow:
      0 1px 2px rgba(255, 255, 255, 0.18),
      0 -1px 2px rgba(0, 0, 0, 0.4),
      0 6px 14px rgba(0, 0, 0, 0.24),
      0 1.5px 4px rgba(0, 0, 0, 0.2);
    transition: box-shadow 0.45s ease;
  }
  .we-theme-pill .dtp-track:active { cursor: grabbing; }
  .we-theme-pill .dtp-track[data-mode="light"] {
    --dtp-p: 0; --dtp-w-light: 1; --dtp-w-dark: 0; --dtp-w-outer: 0; --dtp-w-inner: 0; --dtp-w-glass: 0;
    --dtp-led-deg: 58deg; --dtp-led-color: #ffae2e;
    --dtp-spin-sun: 0deg; --dtp-spin-moon: 70deg; --dtp-spin-outer: 140deg; --dtp-spin-inner: 105deg;
  }
  .we-theme-pill .dtp-track[data-mode="dark"] {
    --dtp-p: 0.3333; --dtp-w-light: 0; --dtp-w-dark: 1; --dtp-w-outer: 0; --dtp-w-inner: 0; --dtp-w-glass: 0;
    --dtp-led-deg: 158deg; --dtp-led-color: #6f86ff;
    --dtp-spin-sun: -105deg; --dtp-spin-moon: 0deg; --dtp-spin-outer: 70deg; --dtp-spin-inner: 105deg;
  }
  .we-theme-pill .dtp-track[data-mode="outer"] {
    --dtp-p: 0.6667; --dtp-w-light: 0; --dtp-w-dark: 0; --dtp-w-outer: 1; --dtp-w-inner: 0; --dtp-w-glass: 1;
    --dtp-led-deg: 242deg; --dtp-led-color: #38bdf8;
    --dtp-spin-sun: -105deg; --dtp-spin-moon: -70deg; --dtp-spin-outer: 0deg; --dtp-spin-inner: 105deg;
  }
  .we-theme-pill .dtp-track[data-mode="inner"] {
    --dtp-p: 1; --dtp-w-light: 0; --dtp-w-dark: 0; --dtp-w-outer: 0; --dtp-w-inner: 1; --dtp-w-glass: 1;
    --dtp-led-deg: 318deg; --dtp-led-color: #c084fc;
    --dtp-spin-sun: -105deg; --dtp-spin-moon: -140deg; --dtp-spin-outer: -70deg; --dtp-spin-inner: 0deg;
  }
  .we-theme-pill .dtp-track.is-physics .dtp-sky,
  .we-theme-pill .dtp-track.is-physics .dtp-rings > i,
  .we-theme-pill .dtp-track.is-physics .dtp-clouds,
  .we-theme-pill .dtp-track.is-physics .dtp-stars,
  .we-theme-pill .dtp-track.is-physics .dtp-glass-fx,
  .we-theme-pill .dtp-track.is-physics .dtp-inner-fx,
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
  .we-theme-pill .dtp-sky-outer {
    opacity: var(--dtp-w-outer, 0);
    background:
      radial-gradient(circle at 22% 30%, rgba(125, 211, 252, 0.72), transparent 46%),
      radial-gradient(circle at 68% 72%, rgba(59, 130, 246, 0.58), transparent 52%),
      linear-gradient(125deg, #0c274d 0%, #155e75 50%, #0e7490 100%);
  }
  .we-theme-pill .dtp-sky-inner {
    opacity: var(--dtp-w-inner, 0);
    background:
      radial-gradient(circle at 20% 24%, rgba(56, 189, 248, 0.68), transparent 44%),
      radial-gradient(circle at 56% 80%, rgba(168, 85, 247, 0.66), transparent 52%),
      radial-gradient(circle at 86% 32%, rgba(244, 114, 182, 0.64), transparent 48%),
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
  .we-theme-pill .dtp-inner-fx {
    position: absolute; inset: 0; z-index: 2; pointer-events: none;
    opacity: var(--dtp-w-inner, 0);
    transition: opacity 0.44s ease;
  }
  .we-theme-pill .dtp-inner-frame {
    position: absolute; inset: 4px; border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.34);
    box-shadow: inset 0 0 10px rgba(192, 132, 252, 0.36);
  }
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
  .we-theme-pill .dtp-face-outer {
    opacity: var(--dtp-w-outer, 0);
    background: radial-gradient(circle at 28% 24%, rgba(255, 255, 255, 0.96) 0%, rgba(186, 230, 253, 0.48) 38%,
      rgba(56, 189, 248, 0.42) 72%, rgba(255, 255, 255, 0.82) 100%);
    box-shadow: inset 0 1.5px 3px rgba(255, 255, 255, 0.96), inset 1.2px 0 2.5px rgba(56, 189, 248, 0.58),
      inset 0 -3px 5px rgba(14, 165, 233, 0.62), inset 0 0 0 1.4px rgba(255, 255, 255, 0.78);
    transform: rotate(var(--dtp-spin-outer, 70deg)) scale(calc(0.86 + var(--dtp-w-outer, 0) * 0.14));
  }
  .we-theme-pill .dtp-outer-bevel {
    position: absolute; inset: 2.5px; border-radius: 50%;
    border: 1.2px solid rgba(255, 255, 255, 0.65);
    box-shadow: inset 0 1px 2px rgba(255, 255, 255, 0.6);
  }
  .we-theme-pill .dtp-face-inner {
    opacity: var(--dtp-w-inner, 0);
    background: radial-gradient(circle at 30% 24%, rgba(255, 255, 255, 0.96) 0%, rgba(233, 213, 255, 0.42) 34%,
      color-mix(in srgb, var(--we-accent, #a855f7) 52%, rgba(244, 114, 182, 0.42)) 70%, rgba(255, 255, 255, 0.82) 100%);
    box-shadow: inset 0 1.5px 3px rgba(255, 255, 255, 0.96), inset 1.2px 0 2.5px rgba(56, 189, 248, 0.52),
      inset -1.2px 0 2.5px rgba(244, 114, 182, 0.56),
      inset 0 -3px 5px rgba(168, 85, 247, 0.62),
      inset 0 0 0 0.8px rgba(255, 255, 255, 0.72);
    transform: rotate(var(--dtp-spin-inner, 105deg)) scale(calc(0.86 + var(--dtp-w-inner, 0) * 0.14));
  }
  .we-theme-pill .dtp-inner-aperture {
    position: absolute; inset: 5.5px; border-radius: 5px;
    border: 1.4px solid rgba(255, 255, 255, 0.88);
    background: linear-gradient(145deg, rgba(15, 23, 42, 0.24), rgba(168, 85, 247, 0.18));
    box-shadow: inset 0 0 4px rgba(255, 255, 255, 0.55), 0 0 4px rgba(192, 132, 252, 0.55);
  }
  .we-theme-pill.is-compact .dtp-inner-aperture {
    inset: 4.5px; border-radius: 4px;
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
    position: absolute; inset: 0; z-index: 6; display: grid; grid-template-columns: repeat(4, 1fr); pointer-events: none;
  }
  .we-theme-pill .dtp-hit {
    margin: 0; padding: 0; border: 0; background: transparent; cursor: inherit; pointer-events: auto;
  }
  .we-theme-pill .dtp-labels {
    position: relative; width: 100%; height: 24px;
  }
  .we-theme-pill .dtp-label-btn {
    position: absolute; top: 0; box-sizing: border-box; display: inline-flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 2px; min-width: var(--dtp-h, 34px);
    padding: 2px 0; border: 0; background: transparent; color: var(--we-pmx-ink-3, var(--we-ui-fg-muted));
    font-size: 12px; font-weight: 500; line-height: 1.3; white-space: nowrap; cursor: pointer;
    transition: transform 0.22s var(--pmx-spring), color 0.2s ease;
  }
  .we-theme-pill .dtp-label-btn[data-theme-stop="light"] { left: 0; }
  .we-theme-pill .dtp-label-btn[data-theme-stop="dark"] { left: calc(var(--dtp-h, 34px) / 2 + (100% - var(--dtp-h, 34px)) * 0.3333); transform: translateX(-50%); }
  .we-theme-pill .dtp-label-btn[data-theme-stop="outer"] { left: calc(var(--dtp-h, 34px) / 2 + (100% - var(--dtp-h, 34px)) * 0.6667); transform: translateX(-50%); }
  .we-theme-pill .dtp-label-btn[data-theme-stop="inner"] { right: 0; }
  .we-theme-pill .dtp-label-btn::after {
    content: ""; width: 20px; height: 2.5px; border-radius: 999px;
    background: var(--we-accent, #4f8cff);
    box-shadow: 0 0 8px color-mix(in srgb, var(--we-accent, #4f8cff) 55%, transparent);
    opacity: 0; transform: scaleX(0.3); transition: opacity 0.26s ease, transform 0.36s var(--pmx-spring);
  }
  .we-theme-pill .dtp-label-btn.on { color: var(--we-pmx-ink, var(--we-ui-fg)); font-weight: 650; }
  .we-theme-pill .dtp-label-btn.on::after { opacity: 1; transform: scaleX(1); }

  /* -- 2. Theme Substrate Picker (.we-theme-base-*) -- */
  .we-theme-base-note {
    font-size: 11.5px; line-height: 1.45; color: var(--we-pmx-ink-3, var(--we-ui-fg-muted)); margin-bottom: 4px;
  }
  .we-theme-base-grid {
    display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; width: 100%;
  }
  .we-theme-base-grid.is-compact { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  @media (max-width: 520px) { .we-theme-base-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .we-theme-base-pill {
    position: relative; display: flex; align-items: center; gap: 7px; width: 100%; min-width: 0;
    padding: 6px 8px; border-radius: 10px; border: 1px solid var(--we-pmx-border, var(--we-ui-border));
    background: var(--we-pmx-surface-1, var(--we-ui-bg)); color: var(--we-pmx-ink, var(--we-ui-fg));
    font: inherit; font-size: 12px; font-weight: 500; text-align: left; cursor: pointer;
    box-sizing: border-box;
    box-shadow: inset 0 1px 0 var(--we-pmx-rim-top, rgba(255, 255, 255, 0.1));
    transition: background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
  }
  .we-theme-base-pill:hover {
    background: var(--we-pmx-surface-2, var(--we-ui-bg));
    border-color: color-mix(in srgb, var(--we-accent, #4f8cff) 46%, var(--we-pmx-border, var(--we-ui-border)));
  }
  .we-theme-base-pill.on {
    border-color: color-mix(in srgb, var(--we-accent, #4f8cff) 78%, var(--we-pmx-border, var(--we-ui-border)));
    background: color-mix(in srgb, var(--we-accent, #4f8cff) 20%, var(--we-pmx-surface-2, var(--we-ui-bg)));
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.2);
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
  .we-theme-base-swatch[data-base="obsidian-violet"] {
    background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 22'%3E%3Cdefs%3E%3ClinearGradient id='ovg' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%23dfd8ff' stop-opacity='0.52'/%3E%3Cstop offset='50%25' stop-color='%239b87f5' stop-opacity='0.22'/%3E%3Cstop offset='100%25' stop-color='%234c3a8a' stop-opacity='0'/%3E%3C/linearGradient%3E%3C/defs%3E%3Cpath d='M-2 17 C9 6 20 14 38 3' fill='none' stroke='url(%23ovg)' stroke-width='2.2'/%3E%3Cpath d='M-2 17 C9 6 20 14 38 3' fill='none' stroke='%23ece8ff' stroke-width='0.55' stroke-opacity='0.65'/%3E%3Cpath d='M25.5 4.2 L26 5.9 L27.7 6.4 L26 6.9 L25.5 8.6 L25 6.9 L23.3 6.4 L25 5.9 Z' fill='%23ede9ff' fill-opacity='0.9'/%3E%3C/svg%3E"),
      radial-gradient(ellipse 85% 65% at 16% 12%, rgba(126, 108, 214, 0.36), transparent 64%),
      radial-gradient(ellipse 80% 60% at 88% 92%, rgba(58, 48, 122, 0.42), transparent 64%),
      linear-gradient(155deg, #07060d 0%, #110d20 52%, #080711 100%);
    box-shadow: inset 0 1px 0 rgba(236, 232, 255, 0.52), inset 0 0 0 1px rgba(176, 158, 245, 0.44), 0 1px 2px rgba(0, 0, 0, 0.4);
  }
  .we-theme-base-swatch[data-base="ice-blue-aurora"] {
    background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 22'%3E%3Cpath d='M10 3.8 L10.7 6.3 L13.2 7 L10.7 7.7 L10 10.2 L9.3 7.7 L6.8 7 L9.3 6.3 Z' fill='%23e0f7ff' fill-opacity='0.94'/%3E%3Cpath d='M25.5 11.5 L26 13.2 L27.7 13.7 L26 14.2 L25.5 15.9 L25 14.2 L23.3 13.7 L25 13.2 Z' fill='%23bae6fd' fill-opacity='0.88'/%3E%3C/svg%3E"),
      linear-gradient(118deg, rgba(186, 244, 255, 0.34) 0%, rgba(125, 226, 255, 0.18) 44%, rgba(165, 243, 252, 0.08) 72%, transparent 90%),
      radial-gradient(ellipse at 82% 14%, rgba(196, 248, 255, 0.42), transparent 56%),
      linear-gradient(148deg, #0b1622 0%, #12293d 52%, #0c1d2e 100%);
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

  /* -- 2b. Theme Substrate Optical Overlays (Strict 1:1 Prismux: Scoped ONLY to Outer Shell Cutout Frame & Standalone Sidebars, NEVER Double-Stacked or Central Stage) -- */
  body[data-we-theme-base] [data-we-shell-backdrop="1"]::before {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    background-image: var(--we-base-overlay-bg, none);
    background-size: var(--we-base-overlay-size, 100% 100%);
    background-repeat: var(--we-base-overlay-repeat, no-repeat);
    box-shadow: inset 0 1px 0 var(--we-base-top-rim, transparent);
  }
  body[data-we-theme-base]:not([data-we-theme-base="pure"]) {
    --we-stage-frame-ring: var(--we-base-rim, rgba(15, 23, 42, 0.16));
  }
  body[data-ds-dark-theme][data-we-theme-base]:not([data-we-theme-base="pure"]) {
    --we-stage-frame-ring: var(--we-base-rim, rgba(255, 255, 255, 0.22));
  }
  body[data-we-theme-base][data-we-glass-page] [data-we-shell-backdrop="1"]::before {
    background-color: var(--we-base-overlay-tint, transparent);
  }
  body[data-we-theme-base]:not([data-we-theme-base="pure"])[data-we-glass-page] [data-we-shell-backdrop="1"]::before {
    background-color: transparent;
  }
  body[data-we-theme-base]:not([data-we-glass-page]) [data-we-shell-backdrop="1"] {
    background-color: var(--we-base-shell-solid, var(--we-panel-color, #fafafa));
  }
  /* Standalone right sidebar texture ONLY when independent or non-cutout (never double-stacked on inherited shell cutout) */
  body[data-we-theme-base]:not([data-we-shell-cutout="1"]) .we-qp,
  body[data-we-theme-base][data-we-right-separate="1"] .we-qp {
    background-image: var(--we-base-overlay-bg, none);
    background-size: var(--we-base-overlay-size, 100% 100%);
    background-repeat: var(--we-base-overlay-repeat, no-repeat);
  }
  body[data-we-theme-base]:not([data-we-shell-cutout="1"]):not([data-we-glass-page]) .we-qp {
    background-color: var(--we-base-shell-solid, var(--we-panel-color, #fafafa));
  }
  /* Non-cutout fallback for left sidebar so theme base still applies cleanly when Beta cutout is OFF */
  body[data-we-theme-base]:not([data-we-shell-cutout="1"]) [data-slot="sidebar"] {
    background-image: var(--we-base-overlay-bg, none);
    background-size: var(--we-base-overlay-size, 100% 100%);
    background-repeat: var(--we-base-overlay-repeat, no-repeat);
  }
  /* Subtle substrate rim & top specular highlight echo on cards (1:1 Prismux) */
  body[data-we-theme-base] .we-qp .we-qp__current,
  body[data-we-theme-base] .we-qp .we-qp__section,
  body[data-we-theme-base] .we-qp .we-qp__library,
  body[data-we-theme-base] .we-qp .we-picker__section,
  body[data-we-theme-base] .we-picker .we-picker__section {
    border-color: var(--we-base-rim, var(--we-pmx-card-border));
    box-shadow: inset 0 1px 0 var(--we-base-top-rim, var(--we-pmx-rim-top));
  }
  /* Subtle active sidebar row glaze + 3px left accent bar (1:1 Prismux) */
  body[data-we-theme-base] [data-slot="sidebar"] :is(
    [aria-selected="true"],
    [aria-current="true"],
    [data-active="true"],
    [data-state="active"]
  ) {
    background-color: var(--we-base-active-row-bg-color);
    background-image: var(--we-base-active-row-bg-image);
    box-shadow: var(--we-base-active-row-shadow);
  }
  /* -- 2c. 固定舞台薄纱已移除（回归用户可调的 chatVeil）-------------------------
     旧实现给浅/深主题写死 rgba(248,250,255,.84)/rgba(14,17,24,.82)，并对同一组
     [data-conversation-scroll] / header 声明 !important —— 正好盖掉 base.js 的
     --we-chat-veil（用户滑杆）。结果：浅/深主题下滑杆完全失效，只有玻璃主题下
     生效，而玻璃恰恰最不需要这层纱。
     现在对话区薄纱只由 base.js 的 --we-chat-veil 控制（0 = 完全透出壁纸），
     颜色取 --we-chat-veil-base（按明暗主题固定的中性底）。
     同时在浅/深非玻璃模式下撤除装饰玻璃底板，并在非 Beta 态保证顶栏与左右侧栏为不透明原生色（零玻璃残留）。 */
  body[data-we-theme-mode="light"] [data-we-surface-root],
  body[data-we-theme-mode="dark"] [data-we-surface-root] {
    display: none !important;
  }
  body[data-we-theme-mode="light"]:not([data-we-shell-cutout="1"]),
  body[data-we-wallpaper][data-we-theme-mode="light"]:not([data-we-shell-cutout="1"]) {
    --dsw-specific-sidebar-fill: #f3f4f6 !important;
  }
  body[data-we-theme-mode="dark"]:not([data-we-shell-cutout="1"]),
  body[data-we-wallpaper][data-we-theme-mode="dark"]:not([data-we-shell-cutout="1"]),
  body[data-ds-dark-theme][data-we-wallpaper][data-we-theme-mode="dark"]:not([data-we-shell-cutout="1"]) {
    --dsw-specific-sidebar-fill: #0c0d11 !important;
  }
  body[data-we-theme-mode="light"]:not([data-we-shell-cutout="1"]) [data-sidebar-right-panel][data-sidebar-right-open],
  body[data-we-theme-mode="light"]:not([data-we-shell-cutout="1"]) .we-qp {
    background-color: #f3f4f6 !important;
    background-image: none !important;
  }
  body[data-we-theme-mode="dark"]:not([data-we-shell-cutout="1"]) [data-sidebar-right-panel][data-sidebar-right-open],
  body[data-we-theme-mode="dark"]:not([data-we-shell-cutout="1"]) .we-qp {
    background-color: #0c0d11 !important;
    background-image: none !important;
  }
  /* 7 Optical Theme Substrates (Light base + Dark override; tuned for clear yet refined presence over wallpaper) */
  /* Substrate 1: starry-violet (Light base + Dark override) */
  body[data-we-theme-base="starry-violet"] {
    --we-base-rim: rgba(147, 112, 219, 0.44);
    --we-base-top-rim: rgba(255, 255, 255, 0.88);
    --we-base-shell-solid: #efe6fc;
    --we-base-overlay-tint: rgba(243, 237, 252, 0.28);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 220 220'%3E%3Cpath d='M174 36 L175.2 41 L180.2 42.2 L175.2 43.4 L174 48.4 L172.8 43.4 L167.8 42.2 L172.8 41 Z' fill='%237c3aed' fill-opacity='0.38'/%3E%3Cpath d='M52 146 L52.9 149.8 L56.7 150.7 L52.9 151.6 L52 155.4 L51.1 151.6 L47.3 150.7 L51.1 149.8 Z' fill='%23a855f7' fill-opacity='0.34'/%3E%3Ccircle cx='38' cy='48' r='1.2' fill='%237c3aed' fill-opacity='0.38'/%3E%3Ccircle cx='116' cy='28' r='0.9' fill='%236366f1' fill-opacity='0.34'/%3E%3Ccircle cx='196' cy='116' r='1.1' fill='%23a855f7' fill-opacity='0.36'/%3E%3Ccircle cx='82' cy='132' r='0.85' fill='%238b5cf6' fill-opacity='0.34'/%3E%3Ccircle cx='30' cy='186' r='1.05' fill='%23c026d3' fill-opacity='0.32'/%3E%3Ccircle cx='152' cy='188' r='0.95' fill='%237c3aed' fill-opacity='0.35'/%3E%3C/svg%3E"),
      radial-gradient(ellipse at 0 0, rgba(168, 142, 229, 0.32), transparent 65%),
      radial-gradient(420px 240px at 14% -4%, rgba(124, 108, 246, 0.28), transparent 64%),
      radial-gradient(340px 200px at 90% 104%, rgba(236, 120, 184, 0.22), transparent 62%),
      repeating-linear-gradient(135deg, transparent 0 34px, rgba(169, 139, 214, 0.16) 34px 35px);
    --we-base-overlay-size: 220px 220px, 100% 100%, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(235, 224, 252, 0.82);
    --we-base-active-row-bg-image:
      radial-gradient(circle at 92% 22%, rgba(168, 142, 229, 0.46) 0 2px, transparent 3px),
      repeating-linear-gradient(125deg, transparent 0 18px, rgba(149, 128, 202, 0.13) 18px 19px),
      linear-gradient(110deg, rgba(168, 142, 229, 0.22), rgba(236, 120, 184, 0.14));
    --we-base-active-row-shadow:
      inset 3px 0 #8b72c8, inset 0 1px 0 rgba(255, 255, 255, 0.9),
      inset 0 0 0 1px rgba(169, 139, 214, 0.4);
  }
  body[data-ds-dark-theme][data-we-theme-base="starry-violet"] {
    --we-base-rim: rgba(196, 166, 250, 0.48);
    --we-base-top-rim: rgba(226, 206, 255, 0.4);
    --we-base-shell-solid: #171228;
    --we-base-overlay-tint: rgba(21, 18, 33, 0.26);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 220 220'%3E%3Cpath d='M174 36 L175.2 41 L180.2 42.2 L175.2 43.4 L174 48.4 L172.8 43.4 L167.8 42.2 L172.8 41 Z' fill='%23f0c5ff' fill-opacity='0.52'/%3E%3Cpath d='M52 146 L52.9 149.8 L56.7 150.7 L52.9 151.6 L52 155.4 L51.1 151.6 L47.3 150.7 L51.1 149.8 Z' fill='%23c4b5fd' fill-opacity='0.44'/%3E%3Ccircle cx='38' cy='48' r='1.15' fill='%23f0c5ff' fill-opacity='0.52'/%3E%3Ccircle cx='116' cy='28' r='0.9' fill='%23c4b5fd' fill-opacity='0.46'/%3E%3Ccircle cx='196' cy='116' r='1.1' fill='%23e9d5ff' fill-opacity='0.44'/%3E%3Ccircle cx='82' cy='132' r='0.85' fill='%23a5b4fc' fill-opacity='0.44'/%3E%3Ccircle cx='30' cy='186' r='1.05' fill='%23f5d0fe' fill-opacity='0.46'/%3E%3Ccircle cx='152' cy='188' r='0.95' fill='%23c4b5fd' fill-opacity='0.48'/%3E%3Ccircle cx='132' cy='96' r='0.8' fill='%23ffffff' fill-opacity='0.36'/%3E%3C/svg%3E"),
      radial-gradient(ellipse at 0 0, rgba(168, 142, 229, 0.34), transparent 64%),
      radial-gradient(420px 240px at 14% -4%, rgba(124, 108, 246, 0.32), transparent 64%),
      radial-gradient(340px 200px at 90% 104%, rgba(236, 120, 184, 0.24), transparent 62%),
      repeating-linear-gradient(135deg, transparent 0 34px, rgba(185, 148, 238, 0.14) 34px 35px);
    --we-base-overlay-size: 220px 220px, 100% 100%, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(78, 60, 102, 0.54);
    --we-base-active-row-bg-image:
      radial-gradient(circle at 92% 22%, #f0c5ff77 0 2px, transparent 3px),
      repeating-linear-gradient(125deg, transparent 0 18px, #b9a2f52c 18px 19px),
      linear-gradient(110deg, #9e8ce53c, #e5b5f426);
    --we-base-active-row-shadow: inset 3px 0 #cfb6ff, inset 0 0 0 1px #bda2f258;
  }
  /* Substrate 2: emerald-stars (Light base + Dark override) */
  body[data-we-theme-base="emerald-stars"] {
    --we-base-rim: rgba(16, 148, 108, 0.44);
    --we-base-top-rim: rgba(255, 255, 255, 0.88);
    --we-base-shell-solid: #e6f5ee;
    --we-base-overlay-tint: rgba(238, 247, 243, 0.28);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 240'%3E%3Cpath d='M52 44 L53.3 49.5 L58.8 50.8 L53.3 52.1 L52 57.6 L50.7 52.1 L45.2 50.8 L50.7 49.5 Z' fill='%23059669' fill-opacity='0.38'/%3E%3Cpath d='M184 152 L185 156.2 L189.2 157.2 L185 158.2 L184 162.4 L183 158.2 L178.8 157.2 L183 156.2 Z' fill='%230d9488' fill-opacity='0.36'/%3E%3Ccircle cx='152' cy='50' r='4.4' fill='%2310b981' fill-opacity='0.14'/%3E%3Ccircle cx='152' cy='50' r='1.2' fill='%23059669' fill-opacity='0.4'/%3E%3Ccircle cx='96' cy='128' r='3.8' fill='%2314b8a6' fill-opacity='0.13'/%3E%3Ccircle cx='96' cy='128' r='1.1' fill='%230d9488' fill-opacity='0.38'/%3E%3Ccircle cx='36' cy='192' r='1.05' fill='%23059669' fill-opacity='0.36'/%3E%3Ccircle cx='208' cy='76' r='0.95' fill='%2310b981' fill-opacity='0.34'/%3E%3Ccircle cx='138' cy='206' r='1' fill='%230d9488' fill-opacity='0.34'/%3E%3C/svg%3E"),
      linear-gradient(128deg, rgba(16, 185, 129, 0.24) 0%, rgba(20, 184, 166, 0.14) 38%, transparent 66%),
      radial-gradient(460px 260px at 10% -2%, rgba(16, 185, 129, 0.28), transparent 64%),
      radial-gradient(380px 220px at 92% 102%, rgba(20, 184, 166, 0.22), transparent 62%),
      repeating-linear-gradient(142deg, transparent 0 40px, rgba(16, 148, 108, 0.14) 40px 41px);
    --we-base-overlay-size: 240px 240px, 100% 100%, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(210, 242, 228, 0.82);
    --we-base-active-row-bg-image:
      radial-gradient(circle at 92% 24%, rgba(13, 148, 104, 0.44) 0 2px, transparent 3px),
      repeating-linear-gradient(130deg, transparent 0 20px, rgba(16, 148, 108, 0.12) 20px 21px),
      linear-gradient(110deg, rgba(16, 185, 129, 0.2), rgba(20, 184, 166, 0.12));
    --we-base-active-row-shadow:
      inset 3px 0 #0d9468, inset 0 1px 0 rgba(255, 255, 255, 0.9),
      inset 0 0 0 1px rgba(16, 148, 108, 0.36);
  }
  body[data-ds-dark-theme][data-we-theme-base="emerald-stars"] {
    --we-base-rim: rgba(74, 222, 168, 0.46);
    --we-base-top-rim: rgba(167, 243, 208, 0.38);
    --we-base-shell-solid: #0d1d1a;
    --we-base-overlay-tint: rgba(13, 25, 23, 0.28);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 240'%3E%3Cpath d='M52 44 L53.3 49.5 L58.8 50.8 L53.3 52.1 L52 57.6 L50.7 52.1 L45.2 50.8 L50.7 49.5 Z' fill='%23a7f3d0' fill-opacity='0.54'/%3E%3Cpath d='M184 152 L185 156.2 L189.2 157.2 L185 158.2 L184 162.4 L183 158.2 L178.8 157.2 L183 156.2 Z' fill='%236ee7b7' fill-opacity='0.46'/%3E%3Ccircle cx='152' cy='50' r='4.4' fill='%2334d399' fill-opacity='0.16'/%3E%3Ccircle cx='152' cy='50' r='1.2' fill='%23a7f3d0' fill-opacity='0.54'/%3E%3Ccircle cx='96' cy='128' r='3.8' fill='%232dd4bf' fill-opacity='0.15'/%3E%3Ccircle cx='96' cy='128' r='1.1' fill='%2399f6e4' fill-opacity='0.48'/%3E%3Ccircle cx='36' cy='192' r='3.4' fill='%2334d399' fill-opacity='0.14'/%3E%3Ccircle cx='36' cy='192' r='1.05' fill='%23a7f3d0' fill-opacity='0.46'/%3E%3Ccircle cx='208' cy='76' r='0.95' fill='%236ee7b7' fill-opacity='0.42'/%3E%3Ccircle cx='138' cy='206' r='1' fill='%235eead4' fill-opacity='0.44'/%3E%3C/svg%3E"),
      linear-gradient(128deg, rgba(16, 185, 129, 0.28) 0%, rgba(45, 212, 191, 0.16) 36%, transparent 64%),
      radial-gradient(460px 260px at 10% -2%, rgba(52, 211, 153, 0.34), transparent 64%),
      radial-gradient(380px 220px at 92% 102%, rgba(20, 184, 166, 0.26), transparent 62%),
      repeating-linear-gradient(142deg, transparent 0 40px, rgba(110, 231, 183, 0.12) 40px 41px);
    --we-base-overlay-size: 240px 240px, 100% 100%, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(20, 72, 58, 0.56);
    --we-base-active-row-bg-image:
      radial-gradient(circle at 92% 24%, rgba(167, 243, 208, 0.62) 0 2px, transparent 3px),
      repeating-linear-gradient(130deg, transparent 0 20px, rgba(110, 231, 183, 0.14) 20px 21px),
      linear-gradient(110deg, rgba(52, 211, 153, 0.28), rgba(45, 212, 191, 0.14));
    --we-base-active-row-shadow: inset 3px 0 #5eead4, inset 0 0 0 1px rgba(74, 222, 168, 0.44);
  }
  /* Substrate 3: sakura-drift (Light base + Dark override) */
  body[data-we-theme-base="sakura-drift"] {
    --we-base-rim: rgba(212, 108, 156, 0.44);
    --we-base-top-rim: rgba(255, 255, 255, 0.88);
    --we-base-shell-solid: #faecf3;
    --we-base-overlay-tint: rgba(251, 241, 245, 0.28);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 240'%3E%3Cpath d='M56 46 C62.5 47.8 63.8 55 56.8 60.2 C51 55.6 50.5 49.2 56 46 Z' fill='%23db2777' fill-opacity='0.27'/%3E%3Cpath d='M180 116 C185.2 117.6 186 123.4 180.5 127.6 C175.8 123.8 175.5 118.6 180 116 Z' fill='%23ec4899' fill-opacity='0.26'/%3E%3Cpath d='M96 186 C100.8 187.4 101.6 192.8 96.6 196.6 C92.4 193.2 92 188.4 96 186 Z' fill='%23e11d48' fill-opacity='0.25'/%3E%3Cpath d='M144 58 L145.1 62.5 L149.6 63.6 L145.1 64.7 L144 69.2 L142.9 64.7 L138.4 63.6 L142.9 62.5 Z' fill='%23be185d' fill-opacity='0.34'/%3E%3Cpath d='M48 148 L48.8 151.6 L52.4 152.4 L48.8 153.2 L48 156.8 L47.2 153.2 L43.6 152.4 L47.2 151.6 Z' fill='%230284c7' fill-opacity='0.28'/%3E%3Ccircle cx='208' cy='46' r='1.05' fill='%23db2777' fill-opacity='0.32'/%3E%3Ccircle cx='118' cy='114' r='0.9' fill='%23ec4899' fill-opacity='0.3'/%3E%3Ccircle cx='202' cy='200' r='1.05' fill='%23db2777' fill-opacity='0.3'/%3E%3C/svg%3E"),
      linear-gradient(132deg, rgba(244, 114, 182, 0.24) 0%, rgba(192, 132, 252, 0.14) 40%, transparent 68%),
      radial-gradient(450px 250px at 12% -4%, rgba(244, 114, 182, 0.28), transparent 64%),
      radial-gradient(360px 210px at 90% 102%, rgba(192, 132, 252, 0.22), transparent 62%),
      repeating-linear-gradient(132deg, transparent 0 38px, rgba(212, 108, 156, 0.14) 38px 39px);
    --we-base-overlay-size: 240px 240px, 100% 100%, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(250, 222, 236, 0.84);
    --we-base-active-row-bg-image:
      radial-gradient(circle at 92% 22%, rgba(199, 75, 134, 0.44) 0 2px, transparent 3px),
      repeating-linear-gradient(125deg, transparent 0 18px, rgba(212, 108, 156, 0.12) 18px 19px),
      linear-gradient(110deg, rgba(244, 114, 182, 0.2), rgba(192, 132, 252, 0.12));
    --we-base-active-row-shadow:
      inset 3px 0 #c74b86, inset 0 1px 0 rgba(255, 255, 255, 0.9),
      inset 0 0 0 1px rgba(212, 108, 156, 0.38);
  }
  body[data-ds-dark-theme][data-we-theme-base="sakura-drift"] {
    --we-base-rim: rgba(244, 165, 206, 0.48);
    --we-base-top-rim: rgba(253, 218, 236, 0.38);
    --we-base-shell-solid: #1e121c;
    --we-base-overlay-tint: rgba(26, 17, 25, 0.28);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 240'%3E%3Cpath d='M56 46 C62.5 47.8 63.8 55 56.8 60.2 C51 55.6 50.5 49.2 56 46 Z' fill='%23f9a8d4' fill-opacity='0.36'/%3E%3Cpath d='M180 116 C185.2 117.6 186 123.4 180.5 127.6 C175.8 123.8 175.5 118.6 180 116 Z' fill='%23fbcfe8' fill-opacity='0.34'/%3E%3Cpath d='M96 186 C100.8 187.4 101.6 192.8 96.6 196.6 C92.4 193.2 92 188.4 96 186 Z' fill='%23f472b6' fill-opacity='0.34'/%3E%3Cpath d='M144 58 L145.1 62.5 L149.6 63.6 L145.1 64.7 L144 69.2 L142.9 64.7 L138.4 63.6 L142.9 62.5 Z' fill='%23fce7f3' fill-opacity='0.48'/%3E%3Cpath d='M48 148 L48.8 151.6 L52.4 152.4 L48.8 153.2 L48 156.8 L47.2 153.2 L43.6 152.4 L47.2 151.6 Z' fill='%23e0f2fe' fill-opacity='0.44'/%3E%3Ccircle cx='208' cy='46' r='1.05' fill='%23fce7f3' fill-opacity='0.46'/%3E%3Ccircle cx='118' cy='114' r='0.9' fill='%23fbcfe8' fill-opacity='0.42'/%3E%3Ccircle cx='202' cy='200' r='1.05' fill='%23f9a8d4' fill-opacity='0.42'/%3E%3C/svg%3E"),
      linear-gradient(132deg, rgba(244, 114, 182, 0.28) 0%, rgba(251, 146, 178, 0.14) 38%, transparent 66%),
      radial-gradient(450px 250px at 12% -4%, rgba(244, 114, 182, 0.34), transparent 64%),
      radial-gradient(360px 210px at 90% 102%, rgba(192, 132, 252, 0.26), transparent 62%),
      repeating-linear-gradient(132deg, transparent 0 38px, rgba(249, 168, 212, 0.12) 38px 39px);
    --we-base-overlay-size: 240px 240px, 100% 100%, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(94, 48, 76, 0.54);
    --we-base-active-row-bg-image:
      radial-gradient(circle at 92% 22%, rgba(253, 230, 243, 0.62) 0 2px, transparent 3px),
      repeating-linear-gradient(125deg, transparent 0 18px, rgba(249, 168, 212, 0.14) 18px 19px),
      linear-gradient(110deg, rgba(244, 114, 182, 0.3), rgba(192, 132, 252, 0.16));
    --we-base-active-row-shadow: inset 3px 0 #f49ac6, inset 0 0 0 1px rgba(244, 165, 206, 0.46);
  }
  /* Substrate 4: ocean-caustics (Light base + Dark override) */
  body[data-we-theme-base="ocean-caustics"] {
    --we-base-rim: rgba(24, 134, 196, 0.44);
    --we-base-top-rim: rgba(255, 255, 255, 0.88);
    --we-base-shell-solid: #e4f3fc;
    --we-base-overlay-tint: rgba(237, 246, 252, 0.28);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 260 260'%3E%3Cpath d='M0 64 C52 30 100 88 156 58 C196 36 230 52 260 64' fill='none' stroke='%230284c7' stroke-width='1' stroke-opacity='0.28'/%3E%3Cpath d='M0 84 C64 112 118 50 178 82 C214 100 240 92 260 84' fill='none' stroke='%230891b2' stroke-width='0.9' stroke-opacity='0.24'/%3E%3Cpath d='M0 192 C56 164 112 214 168 184 C206 164 236 180 260 192' fill='none' stroke='%230ea5e9' stroke-width='0.95' stroke-opacity='0.26'/%3E%3Cpath d='M0 212 C68 234 128 178 192 206 C224 220 244 216 260 212' fill='none' stroke='%230284c7' stroke-width='0.85' stroke-opacity='0.22'/%3E%3Ccircle cx='92' cy='72' r='1.2' fill='%230284c7' fill-opacity='0.36'/%3E%3Ccircle cx='172' cy='66' r='1' fill='%230891b2' fill-opacity='0.34'/%3E%3Ccircle cx='132' cy='194' r='1.15' fill='%230284c7' fill-opacity='0.35'/%3E%3C/svg%3E"),
      linear-gradient(126deg, rgba(56, 189, 248, 0.24) 0%, rgba(6, 182, 212, 0.14) 38%, transparent 66%),
      radial-gradient(460px 260px at 14% -4%, rgba(56, 189, 248, 0.28), transparent 64%),
      radial-gradient(380px 220px at 88% 104%, rgba(6, 182, 212, 0.22), transparent 62%),
      repeating-linear-gradient(136deg, transparent 0 40px, rgba(24, 134, 196, 0.13) 40px 41px);
    --we-base-overlay-size: 260px 260px, 100% 100%, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(212, 238, 252, 0.84);
    --we-base-active-row-bg-image:
      radial-gradient(circle at 92% 22%, rgba(2, 132, 199, 0.44) 0 2px, transparent 3px),
      repeating-linear-gradient(125deg, transparent 0 18px, rgba(24, 134, 196, 0.12) 18px 19px),
      linear-gradient(110deg, rgba(14, 165, 233, 0.2), rgba(6, 182, 212, 0.12));
    --we-base-active-row-shadow:
      inset 3px 0 #0284c7, inset 0 1px 0 rgba(255, 255, 255, 0.9),
      inset 0 0 0 1px rgba(24, 134, 196, 0.38);
  }
  body[data-ds-dark-theme][data-we-theme-base="ocean-caustics"] {
    --we-base-rim: rgba(96, 196, 252, 0.48);
    --we-base-top-rim: rgba(186, 230, 253, 0.38);
    --we-base-shell-solid: #0a192c;
    --we-base-overlay-tint: rgba(12, 23, 36, 0.28);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 260 260'%3E%3Cpath d='M0 64 C52 30 100 88 156 58 C196 36 230 52 260 64' fill='none' stroke='%237dd3fc' stroke-width='1.05' stroke-opacity='0.36'/%3E%3Cpath d='M0 84 C64 112 118 50 178 82 C214 100 240 92 260 84' fill='none' stroke='%2338bdf8' stroke-width='0.9' stroke-opacity='0.3'/%3E%3Cpath d='M0 192 C56 164 112 214 168 184 C206 164 236 180 260 192' fill='none' stroke='%2322d3ee' stroke-width='0.95' stroke-opacity='0.32'/%3E%3Cpath d='M0 212 C68 234 128 178 192 206 C224 220 244 216 260 212' fill='none' stroke='%237dd3fc' stroke-width='0.85' stroke-opacity='0.26'/%3E%3Ccircle cx='92' cy='72' r='1.25' fill='%23e0f2fe' fill-opacity='0.52'/%3E%3Ccircle cx='172' cy='66' r='1' fill='%23bae6fd' fill-opacity='0.46'/%3E%3Ccircle cx='132' cy='194' r='1.2' fill='%23e0f2fe' fill-opacity='0.48'/%3E%3Ccircle cx='220' cy='132' r='0.9' fill='%2367e8f9' fill-opacity='0.44'/%3E%3C/svg%3E"),
      linear-gradient(126deg, rgba(14, 165, 233, 0.3) 0%, rgba(6, 182, 212, 0.16) 36%, transparent 64%),
      radial-gradient(460px 260px at 14% -4%, rgba(56, 189, 248, 0.34), transparent 64%),
      radial-gradient(380px 220px at 88% 104%, rgba(6, 182, 212, 0.28), transparent 62%),
      repeating-linear-gradient(136deg, transparent 0 40px, rgba(125, 211, 252, 0.11) 40px 41px);
    --we-base-overlay-size: 260px 260px, 100% 100%, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(20, 64, 98, 0.56);
    --we-base-active-row-bg-image:
      radial-gradient(circle at 92% 22%, rgba(186, 230, 253, 0.64) 0 2px, transparent 3px),
      repeating-linear-gradient(125deg, transparent 0 18px, rgba(125, 211, 252, 0.14) 18px 19px),
      linear-gradient(110deg, rgba(56, 189, 248, 0.3), rgba(34, 211, 238, 0.16));
    --we-base-active-row-shadow: inset 3px 0 #7dd3fc, inset 0 0 0 1px rgba(125, 211, 252, 0.46);
  }
  /* Substrate 5: gilded-lunar (Light base + Dark override) */
  body[data-we-theme-base="gilded-lunar"] {
    --we-base-rim: rgba(180, 118, 36, 0.44);
    --we-base-top-rim: rgba(255, 255, 255, 0.88);
    --we-base-shell-solid: #f7f0e2;
    --we-base-overlay-tint: rgba(248, 244, 235, 0.28);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 260 260'%3E%3Cpath d='M18 202 A166 166 0 0 1 208 28' fill='none' stroke='%23b45309' stroke-width='0.9' stroke-opacity='0.3'/%3E%3Cpath d='M62 238 A142 142 0 0 1 236 82' fill='none' stroke='%23d97706' stroke-width='0.8' stroke-opacity='0.24' stroke-dasharray='36 12 6 10'/%3E%3Cpath d='M198 42 A5.8 5.8 0 1 0 203.2 51.2 A4.5 4.5 0 1 1 198 42 Z' fill='%23b45309' fill-opacity='0.36'/%3E%3Cpath d='M68 72 L69.1 76.4 L73.5 77.5 L69.1 78.6 L68 83 L66.9 78.6 L62.5 77.5 L66.9 76.4 Z' fill='%23b45309' fill-opacity='0.36'/%3E%3Ccircle cx='138' cy='114' r='1.1' fill='%23b45309' fill-opacity='0.34'/%3E%3Ccircle cx='44' cy='160' r='0.95' fill='%23d97706' fill-opacity='0.32'/%3E%3Ccircle cx='184' cy='192' r='1.15' fill='%23b45309' fill-opacity='0.34'/%3E%3C/svg%3E"),
      radial-gradient(440px 250px at 88% -2%, rgba(245, 180, 76, 0.28), transparent 62%),
      radial-gradient(380px 220px at 10% 104%, rgba(139, 92, 246, 0.16), transparent 64%),
      repeating-linear-gradient(138deg, transparent 0 42px, rgba(180, 118, 36, 0.13) 42px 43px);
    --we-base-overlay-size: 260px 260px, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(246, 232, 204, 0.84);
    --we-base-active-row-bg-image:
      radial-gradient(circle at 92% 22%, rgba(180, 105, 14, 0.44) 0 2px, transparent 3px),
      repeating-linear-gradient(125deg, transparent 0 18px, rgba(180, 118, 36, 0.12) 18px 19px),
      linear-gradient(110deg, rgba(245, 180, 76, 0.22), rgba(139, 92, 246, 0.12));
    --we-base-active-row-shadow:
      inset 3px 0 #b4690e, inset 0 1px 0 rgba(255, 255, 255, 0.9),
      inset 0 0 0 1px rgba(180, 118, 36, 0.38);
  }
  body[data-ds-dark-theme][data-we-theme-base="gilded-lunar"] {
    --we-base-rim: rgba(245, 200, 118, 0.48);
    --we-base-top-rim: rgba(254, 236, 186, 0.38);
    --we-base-shell-solid: #1a1621;
    --we-base-overlay-tint: rgba(23, 20, 29, 0.28);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 260 260'%3E%3Cpath d='M18 202 A166 166 0 0 1 208 28' fill='none' stroke='%23f5c876' stroke-width='0.95' stroke-opacity='0.38'/%3E%3Cpath d='M62 238 A142 142 0 0 1 236 82' fill='none' stroke='%23eab308' stroke-width='0.8' stroke-opacity='0.3' stroke-dasharray='36 12 6 10'/%3E%3Cpath d='M198 42 A5.8 5.8 0 1 0 203.2 51.2 A4.5 4.5 0 1 1 198 42 Z' fill='%23fde68a' fill-opacity='0.46'/%3E%3Cpath d='M68 72 L69.1 76.4 L73.5 77.5 L69.1 78.6 L68 83 L66.9 78.6 L62.5 77.5 L66.9 76.4 Z' fill='%23fef08a' fill-opacity='0.48'/%3E%3Ccircle cx='138' cy='114' r='1.1' fill='%23fde68a' fill-opacity='0.48'/%3E%3Ccircle cx='44' cy='160' r='0.95' fill='%23fcd34d' fill-opacity='0.44'/%3E%3Ccircle cx='184' cy='192' r='1.15' fill='%23fde68a' fill-opacity='0.46'/%3E%3Ccircle cx='226' cy='128' r='0.85' fill='%23fef3c7' fill-opacity='0.42'/%3E%3C/svg%3E"),
      radial-gradient(440px 250px at 88% -2%, rgba(245, 190, 96, 0.32), transparent 62%),
      radial-gradient(380px 220px at 10% 104%, rgba(147, 112, 219, 0.24), transparent 64%),
      repeating-linear-gradient(138deg, transparent 0 42px, rgba(251, 211, 128, 0.11) 42px 43px);
    --we-base-overlay-size: 260px 260px, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(80, 62, 40, 0.56);
    --we-base-active-row-bg-image:
      radial-gradient(circle at 92% 22%, rgba(254, 240, 199, 0.62) 0 2px, transparent 3px),
      repeating-linear-gradient(125deg, transparent 0 18px, rgba(245, 200, 118, 0.14) 18px 19px),
      linear-gradient(110deg, rgba(245, 190, 96, 0.28), rgba(168, 130, 230, 0.15));
    --we-base-active-row-shadow: inset 3px 0 #f2c464, inset 0 0 0 1px rgba(245, 200, 118, 0.44);
  }
  /* Substrate 6: obsidian-violet (Light base + Dark override; Luxury Smoked Obsidian-Amethyst — desaturated ink-obsidian velvet, flowing moonlit silk caustic veil & pearl-silver specular rim, zero neon / zero pink / zero 135-deg lines) */
  body[data-we-theme-base="obsidian-violet"] {
    --we-base-rim: rgba(114, 98, 186, 0.4);
    --we-base-top-rim: rgba(255, 255, 255, 0.94);
    --we-base-shell-solid: #ece9f5;
    --we-base-overlay-tint: rgba(240, 237, 247, 0.3);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 280 420'%3E%3Cdefs%3E%3ClinearGradient id='ovsL' x1='0' y1='0' x2='0.8' y2='1'%3E%3Cstop offset='0%25' stop-color='%23ffffff' stop-opacity='0.52'/%3E%3Cstop offset='42%25' stop-color='%237864c8' stop-opacity='0.14'/%3E%3Cstop offset='100%25' stop-color='%234c3d94' stop-opacity='0'/%3E%3C/linearGradient%3E%3C/defs%3E%3Cpath d='M-24 96 C64 42 152 156 296 74 L296 122 C156 196 66 94 -24 146 Z' fill='url(%23ovsL)'/%3E%3Cpath d='M-24 96 C64 42 152 156 296 74' fill='none' stroke='%236d5ab8' stroke-width='0.75' stroke-opacity='0.22'/%3E%3Cpath d='M206 58 L207 62.2 L211.2 63.2 L207 64.2 L206 68.4 L205 64.2 L200.8 63.2 L205 62.2 Z' fill='%236d5ab8' fill-opacity='0.28'/%3E%3Ccircle cx='58' cy='286' r='0.95' fill='%235b4aa3' fill-opacity='0.24'/%3E%3Ccircle cx='216' cy='342' r='0.8' fill='%236d5ab8' fill-opacity='0.22'/%3E%3C/svg%3E"),
      radial-gradient(480px 300px at 8% -4%, rgba(124, 108, 202, 0.2), transparent 64%),
      radial-gradient(420px 280px at 94% 96%, rgba(86, 76, 162, 0.16), transparent 64%),
      linear-gradient(172deg, rgba(255, 255, 255, 0.24) 0%, transparent 32%, rgba(92, 78, 168, 0.1) 100%);
    --we-base-overlay-size: 280px 420px, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(226, 221, 244, 0.86);
    --we-base-active-row-bg-image:
      linear-gradient(112deg, rgba(124, 108, 202, 0.2), rgba(86, 76, 162, 0.08));
    --we-base-active-row-shadow:
      inset 3px 0 #6b58bd, inset 0 1px 0 rgba(255, 255, 255, 0.94),
      inset 0 0 0 1px rgba(114, 98, 186, 0.36);
  }
  body[data-ds-dark-theme][data-we-theme-base="obsidian-violet"] {
    --we-base-rim: rgba(182, 168, 242, 0.44);
    --we-base-top-rim: rgba(236, 232, 255, 0.38);
    --we-base-shell-solid: #090712;
    --we-base-overlay-tint: rgba(13, 10, 22, 0.34);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 280 420'%3E%3Cdefs%3E%3ClinearGradient id='ovsD' x1='0' y1='0' x2='0.85' y2='1'%3E%3Cstop offset='0%25' stop-color='%23e8e4ff' stop-opacity='0.14'/%3E%3Cstop offset='40%25' stop-color='%239b87f5' stop-opacity='0.11'/%3E%3Cstop offset='100%25' stop-color='%232e2459' stop-opacity='0'/%3E%3C/linearGradient%3E%3ClinearGradient id='ovsD2' x1='1' y1='0' x2='0' y2='1'%3E%3Cstop offset='0%25' stop-color='%23c4b5fd' stop-opacity='0.09'/%3E%3Cstop offset='100%25' stop-color='%231e183b' stop-opacity='0'/%3E%3C/linearGradient%3E%3C/defs%3E%3Cpath d='M-24 92 C66 36 154 152 296 68 L296 134 C156 208 66 102 -24 158 Z' fill='url(%23ovsD)'/%3E%3Cpath d='M-24 92 C66 36 154 152 296 68' fill='none' stroke='%23e6e1ff' stroke-width='0.7' stroke-opacity='0.24'/%3E%3Cpath d='M-24 278 C82 228 176 318 296 254 L296 306 C174 364 80 282 -24 330 Z' fill='url(%23ovsD2)'/%3E%3Cpath d='M206 58 L207 62.2 L211.2 63.2 L207 64.2 L206 68.4 L205 64.2 L200.8 63.2 L205 62.2 Z' fill='%23ede9ff' fill-opacity='0.44'/%3E%3Ccircle cx='58' cy='286' r='1' fill='%23dcd6ff' fill-opacity='0.34'/%3E%3Ccircle cx='216' cy='342' r='0.8' fill='%23b8a6f7' fill-opacity='0.3'/%3E%3C/svg%3E"),
      radial-gradient(500px 300px at 8% -6%, rgba(132, 114, 218, 0.24), transparent 62%),
      radial-gradient(420px 260px at 96% 42%, rgba(68, 56, 138, 0.22), transparent 66%),
      radial-gradient(460px 280px at 82% 106%, rgba(92, 78, 178, 0.22), transparent 64%),
      linear-gradient(172deg, rgba(226, 220, 255, 0.08) 0%, transparent 28%, rgba(36, 28, 72, 0.2) 100%);
    --we-base-overlay-size: 280px 420px, 100% 100%, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(38, 30, 68, 0.64);
    --we-base-active-row-bg-image:
      radial-gradient(circle at 92% 22%, rgba(236, 232, 255, 0.56) 0 1.6px, transparent 3px),
      linear-gradient(112deg, rgba(164, 146, 240, 0.24), rgba(68, 56, 138, 0.14));
    --we-base-active-row-shadow:
      inset 3px 0 #b8a4ff, inset 0 1px 0 rgba(236, 232, 255, 0.22),
      inset 0 0 0 1px rgba(182, 168, 242, 0.4);
  }
  /* Substrate 7: ice-blue-aurora (Light base + Dark override; crisp frost-white & glacial cyan aurora) */
  body[data-we-theme-base="ice-blue-aurora"] {
    --we-base-rim: rgba(56, 174, 224, 0.46);
    --we-base-top-rim: rgba(255, 255, 255, 0.92);
    --we-base-shell-solid: #e4f5fd;
    --we-base-overlay-tint: rgba(237, 248, 253, 0.28);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 240'%3E%3Cpath d='M58 40 L59.4 46.2 L65.6 47.6 L59.4 49 L58 55.2 L56.6 49 L50.4 47.6 L56.6 46.2 Z' fill='%230284c7' fill-opacity='0.38'/%3E%3Cpath d='M186 142 L187.1 146.8 L191.9 147.9 L187.1 149 L186 153.8 L184.9 149 L180.1 147.9 L184.9 146.8 Z' fill='%230891b2' fill-opacity='0.36'/%3E%3Cpath d='M126 84 L126.9 87.8 L130.7 88.7 L126.9 89.6 L126 93.4 L125.1 89.6 L121.3 88.7 L125.1 87.8 Z' fill='%230ea5e9' fill-opacity='0.34'/%3E%3Cpath d='M16 196 L112 148 M128 96 L224 48' stroke='%230891b2' stroke-width='0.75' stroke-opacity='0.22'/%3E%3Ccircle cx='162' cy='38' r='1.1' fill='%230284c7' fill-opacity='0.34'/%3E%3Ccircle cx='88' cy='178' r='1.15' fill='%230891b2' fill-opacity='0.34'/%3E%3Ccircle cx='212' cy='204' r='1' fill='%230284c7' fill-opacity='0.32'/%3E%3C/svg%3E"),
      linear-gradient(116deg, rgba(125, 226, 255, 0.32) 0%, rgba(186, 244, 255, 0.2) 38%, transparent 66%),
      radial-gradient(480px 240px at 84% -6%, rgba(103, 232, 249, 0.32), transparent 62%),
      radial-gradient(380px 220px at 10% 102%, rgba(147, 197, 253, 0.24), transparent 64%);
    --we-base-overlay-size: 240px 240px, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(208, 242, 254, 0.86);
    --we-base-active-row-bg-image:
      radial-gradient(circle at 92% 22%, rgba(14, 165, 233, 0.46) 0 2px, transparent 3px),
      linear-gradient(112deg, rgba(125, 226, 255, 0.28), rgba(165, 243, 252, 0.16));
    --we-base-active-row-shadow:
      inset 3px 0 #0891b2, inset 0 1px 0 rgba(255, 255, 255, 0.96),
      inset 0 0 0 1px rgba(56, 174, 224, 0.4);
  }
  body[data-ds-dark-theme][data-we-theme-base="ice-blue-aurora"] {
    --we-base-rim: rgba(165, 238, 255, 0.52);
    --we-base-top-rim: rgba(224, 249, 255, 0.44);
    --we-base-shell-solid: #0a1a2a;
    --we-base-overlay-tint: rgba(11, 22, 34, 0.28);
    --we-base-overlay-bg:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 240'%3E%3Cpath d='M58 40 L59.4 46.2 L65.6 47.6 L59.4 49 L58 55.2 L56.6 49 L50.4 47.6 L56.6 46.2 Z' fill='%23e0f7ff' fill-opacity='0.54'/%3E%3Cpath d='M186 142 L187.1 146.8 L191.9 147.9 L187.1 149 L186 153.8 L184.9 149 L180.1 147.9 L184.9 146.8 Z' fill='%23bae6fd' fill-opacity='0.48'/%3E%3Cpath d='M126 84 L126.9 87.8 L130.7 88.7 L126.9 89.6 L126 93.4 L125.1 89.6 L121.3 88.7 L125.1 87.8 Z' fill='%23cffafe' fill-opacity='0.46'/%3E%3Cpath d='M16 196 L112 148 M128 96 L224 48' stroke='%23a5f3fc' stroke-width='0.8' stroke-opacity='0.3'/%3E%3Ccircle cx='162' cy='38' r='1.2' fill='%23f0fdff' fill-opacity='0.54'/%3E%3Ccircle cx='88' cy='178' r='1.15' fill='%23a5f3fc' fill-opacity='0.46'/%3E%3Ccircle cx='212' cy='204' r='1' fill='%23e0f7ff' fill-opacity='0.44'/%3E%3C/svg%3E"),
      linear-gradient(116deg, rgba(165, 243, 252, 0.32) 0%, rgba(125, 226, 255, 0.2) 38%, transparent 66%),
      radial-gradient(480px 240px at 84% -6%, rgba(186, 244, 255, 0.34), transparent 62%),
      radial-gradient(380px 220px at 10% 102%, rgba(125, 211, 252, 0.26), transparent 64%);
    --we-base-overlay-size: 240px 240px, 100% 100%, 100% 100%, 100% 100%;
    --we-base-overlay-repeat: repeat, no-repeat, no-repeat, no-repeat;
    --we-base-active-row-bg-color: rgba(24, 74, 102, 0.56);
    --we-base-active-row-bg-image:
      radial-gradient(circle at 92% 22%, rgba(224, 249, 255, 0.68) 0 2px, transparent 3px),
      linear-gradient(112deg, rgba(165, 243, 252, 0.32), rgba(125, 211, 252, 0.18));
    --we-base-active-row-shadow: inset 3px 0 #a5f3fc, inset 0 0 0 1px rgba(165, 238, 255, 0.48);
  }

  /* -- 3. Thinking Indicator Card & prts-neuron Live Icon (.we-thinking-*) -- */
  .we-thinking-preview-wrap {
    display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 10px;
    border: 1px solid var(--we-pmx-border, var(--we-ui-border));
    background: var(--we-pmx-surface-1, var(--we-ui-bg));
    box-shadow: inset 0 1px 0 var(--we-pmx-rim-top, rgba(255, 255, 255, 0.08));
  }
  .we-thinking-preview-row { display: flex; align-items: center; gap: 10px; min-height: 36px; }
  .we-thinking-preview-slot { display: inline-flex; align-items: center; justify-content: center; flex: none; min-width: 32px; }
  .we-thinking-preview-img { display: block; object-fit: contain; border-radius: 6px; }
  .we-thinking-preview-img.is-pixel-crisp,
  .we-thinking-live-icon.is-pixel-crisp { image-rendering: pixelated; }
  .we-thinking-preview-copy { display: inline-flex; align-items: baseline; gap: 6px; font-size: 13px; color: var(--we-pmx-ink, var(--we-ui-fg)); flex: 1 1 auto; min-width: 0; flex-wrap: wrap; }
  .we-thinking-preview-quote { font-weight: 500; color: var(--we-pmx-ink, var(--we-ui-fg)); }
  .we-thinking-next-quote { flex: none; padding: 2px 8px; font-size: 11px; }
  .we-thinking-preview-img.is-default-bob {
    animation: we-thinking-bob 2.2s ease-in-out infinite;
  }
  .we-thinking-live-icon {
    display: inline-block; vertical-align: middle; object-fit: contain;
    transform: scale(var(--we-thinking-scale, 2.25));
    transform-origin: center;
  }
  .we-thinking-live-icon.is-default-bob {
    animation: we-thinking-bob-live 2.2s ease-in-out infinite;
  }
  @keyframes we-thinking-bob {
    0%, 100% { transform: translateY(0) rotate(0deg); }
    25% { transform: translateY(-2.5px) rotate(-3deg); }
    50% { transform: translateY(-1px) rotate(0deg); }
    75% { transform: translateY(-2.5px) rotate(3deg); }
  }
  @keyframes we-thinking-bob-live {
    0%, 100% { transform: scale(var(--we-thinking-scale, 2.25)) translateY(0) rotate(0deg); }
    25% { transform: scale(var(--we-thinking-scale, 2.25)) translateY(-1.2px) rotate(-3deg); }
    50% { transform: scale(var(--we-thinking-scale, 2.25)) translateY(-0.5px) rotate(0deg); }
    75% { transform: scale(var(--we-thinking-scale, 2.25)) translateY(-1.2px) rotate(3deg); }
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
    border: 1px solid var(--we-pmx-border, var(--we-ui-border));
    color: var(--we-pmx-ink-3, var(--we-ui-fg-muted));
  }
  .we-thinking-dropzone {
    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
    padding: 10px 12px; border-radius: 10px;
    border: 1.5px dashed var(--we-pmx-border, var(--we-ui-border));
    background: var(--we-pmx-surface-1, var(--we-ui-bg));
    transition: border-color 150ms ease, background-color 150ms ease;
  }
  .we-thinking-dropzone.is-dragover {
    border-color: var(--we-accent, #4f8cff);
    background: color-mix(in srgb, var(--we-accent, #4f8cff) 14%, var(--we-pmx-surface-1, var(--we-ui-bg)));
  }
  .we-thinking-dropzone-text { display: flex; flex-direction: column; gap: 2px; flex: 1 1 160px; min-width: 0; }
  .we-thinking-dropzone-title { font-size: 12.5px; font-weight: 600; color: var(--we-pmx-ink, var(--we-ui-fg)); }
  .we-thinking-dropzone-hint { font-size: 11.5px; line-height: 1.4; color: var(--we-pmx-ink-3, var(--we-ui-fg-muted)); }
  .we-thinking-footer {
    display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;
    padding-top: 8px; border-top: 1px solid var(--we-pmx-border, var(--we-ui-border));
  }
  body[data-we-thinking-crisp="on"] .we-thinking-live-icon { image-rendering: pixelated; }

  /* -- 4. Beta: 1:1 Prismux Single-Layer Continuous Shell Cutout Inner-Corner Glass -- */
  body {
    --we-inner-stage-radius: 14px;
    --we-stage-frame-ring: color-mix(in srgb, var(--dsw-alias-label-primary, #0f172a) 13%, transparent);
  }
  body[data-ds-dark-theme] {
    --we-stage-frame-ring: rgba(255, 255, 255, 0.14);
  }
  [data-we-shell-backdrop="1"] {
    position: fixed;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    -webkit-app-region: initial !important;
    display: none;
    background-color: var(--we-base-shell-solid, #f3f4f6);
    background-image: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
    -webkit-mask-repeat: no-repeat;
    mask-repeat: no-repeat;
    mask-mode: luminance;
  }
  [data-we-shell-backdrop="1"][data-we-cutout-active="1"] {
    display: block;
  }
  body[data-we-theme-mode="light"] [data-we-shell-backdrop="1"],
  body[data-we-theme-mode="dark"] [data-we-shell-backdrop="1"] {
    display: none !important;
  }
  body[data-ds-dark-theme] [data-we-shell-backdrop="1"] {
    background-color: var(--we-base-shell-solid, #0c0d11);
  }
  body[data-we-glass-page] [data-we-shell-backdrop="1"] {
    background-color: color-mix(in srgb,
      var(--we-readability-base, #ffffff) calc(var(--we-readability-floor, 0.45) * 100%),
      color-mix(in srgb, var(--we-surface-tint-light, #ffffff) calc(var(--we-left-sidebar-alpha) * 100%), transparent) calc((1 - var(--we-readability-floor, 0.45)) * 100%));
    background-image: linear-gradient(180deg,
      rgba(255, 255, 255, var(--we-panel-sheen-a, 0.1)) 0%,
      rgba(255, 255, 255, var(--we-panel-sheen-b, 0.03)) 38%,
      rgba(255, 255, 255, var(--we-panel-sheen-c, 0.05)) 100%);
    background-size: 100% 100%;
    background-repeat: no-repeat;
    -webkit-backdrop-filter: blur(var(--we-left-sidebar-blur)) saturate(var(--we-saturate, 1.3)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
    backdrop-filter: blur(var(--we-left-sidebar-blur)) saturate(var(--we-saturate, 1.3)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01);
  }
  body[data-ds-dark-theme][data-we-glass-page] [data-we-shell-backdrop="1"] {
    background-color: color-mix(in srgb,
      var(--we-readability-base, #0d1524) calc(var(--we-readability-floor, 0.59) * 100%),
      color-mix(in srgb, var(--we-surface-tint-dark, #0d1524) calc(var(--we-left-sidebar-alpha) * 100%), transparent) calc((1 - var(--we-readability-floor, 0.59)) * 100%));
  }
  /* Non-pure Theme Substrate owns the shell glass base color: bypass manual glassColor so the
     substrate hue & optical craft stay crisp, but keep the 玻璃透明度 slider meaningful —
     --we-glass-alpha is 0.25 (slider 0%, most solid) → 0.10 (100%, most transparent); +0.30 gives
     0.55 → 0.40, monotone, floor 0.40 preserved. The old max(--we-left-sidebar-alpha, 0.4) never
     varied (that variable tops out at 0.25). Gated on backdrop-filter support + the no-blur fallback
     so the 92%-opaque fallback still wins on engines without a blur kernel. */
  @supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    body[data-we-glass-page][data-we-theme-base]:not([data-we-theme-base="pure"]):not([data-we-glass-fallback]) [data-we-shell-backdrop="1"] {
      background-color: color-mix(in srgb,
        var(--we-base-shell-solid, #0c0d11) calc((var(--we-glass-alpha, 0.25) + 0.30) * 100%),
        transparent);
    }
  }
  body[data-we-glass-fallback] [data-we-shell-backdrop="1"] {
    background-color: color-mix(in srgb, var(--we-readability-base, #ffffff) 92%, transparent);
    background-image: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
  @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    body[data-we-glass-page] [data-we-shell-backdrop="1"] {
      background-color: color-mix(in srgb, var(--we-readability-base, #ffffff) 92%, transparent);
      background-image: none;
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
    }
  }
  /* Stage frame wrapper: 4 concave inner corners + continuous 1px inner frame ring (Glass Beta ONLY — strictly inactive in Light/Dark)
     ⚠️ 这里**不能**给主画窗挂 overflow: hidden + border-radius（旧写法）：
     它会给整棵大子树（对话区 + 输入区 + 内部 backdrop-filter 气泡）上「圆角裁剪」，
     Chromium 为此要多做一整块 rounded clip —— 实测 GPU Device Utilization 约 +25~30 点
     （外圆 ~52–55% → 内圆 ~80–85%）。圆角的「形」由全视口底板 SVG mask 的洞（rx=14,
     inset 0.5）和 ::after 的 1px 内框环（自带 border-radius）提供，**不需要裁剪**：
     实测去掉 overflow/border-radius 后四角像素与裁剪态逐像素一致。
     禁止把 overflow: hidden / border-radius 加回来（verify 判据有牙）。 */
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-we-stage-frame="1"] {
    position: relative !important;
    /* 宿主自己的 centerCol 带 overflow 隐藏（hash 类名，不可写死）——与旧 border-radius
       合成「圆角裁剪」是内圆的 GPU 大头。这里显式还它 visible，去掉裁剪（实测再降 ~10 点）。 */
    overflow: visible !important;
    margin: 0 8px 8px 0 !important;
    box-sizing: border-box !important;
    border: 0 !important;
    box-shadow: none !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-we-stage-frame="1"][data-we-right-open="1"] {
    margin-right: 0 !important;
  }
  html:not([data-windows-titlebar]) body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-we-stage-frame="1"] {
    margin-top: 8px !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-we-stage-frame="1"]::after {
    content: "";
    position: absolute;
    inset: 0 0 var(--we-stage-bottom-dock, 0px) 0;
    z-index: 25;
    pointer-events: none;
    border-radius: var(--we-inner-stage-radius, 14px);
    /* 宿主给伪元素也套超椭圆；描边须与 SVG 开孔同为正圆，避免四个弧段被裁断。 */
    corner-shape: round;
    box-shadow: inset 0 0 0 1px var(--we-stage-frame-ring);
  }
  /* 内圆 + 右侧栏全屏：全视口外框底板已停止为主画窗挖洞（全页同一块玻璃），
     被全屏右栏盖住的主画窗内框环也必须退场，避免透明右栏里透出一圈旧圆角线。 */
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-rightbar-fullscreen] [data-we-stage-frame="1"]::after {
    content: none !important;
  }
  /* 内圆主题覆盖已认领的设置对话框（用户实测：打开设置页后内圆效果没了）：给 dialog 本体也套上
     画窗的圆角（--we-inner-stage-radius）+ 1px 内框环（与 stage-frame::after 同款）。
     dialog 的圆角原本 28px ⇒ 收到 14px；::after 空闲（实测 content=none）用作 ring。
     ⚠️ 必须带 data-we-surface-runtime="settings-window"：逐面策略「保留原生」会摘掉该标记，
     此时不得再强改圆角/加环，否则原生档被这两条覆盖。 */
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"]) {
    border-radius: var(--we-inner-stage-radius, 14px) !important;
    corner-shape: round !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 30;
    pointer-events: none;
    border-radius: var(--we-inner-stage-radius, 14px);
    corner-shape: round;
    box-shadow: inset 0 0 0 1px var(--we-stage-frame-ring);
  }
  /* Balanced micro bottom status dock tucked into Beta bottom glass bezel (~17px), lifting composer card for clean airy gap */
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"][data-we-beta-status-dock="on"] [data-we-stage-frame="1"][data-we-has-bottom-dock="1"] {
    margin-bottom: 0 !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"][data-we-beta-status-dock="on"] [data-we-stage-frame="1"][data-we-has-bottom-dock="1"] [data-composer-seat],
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"][data-we-beta-status-dock="on"] [data-we-stage-frame="1"][data-we-has-bottom-dock="1"] [data-composer-seat] > div {
    padding-bottom: 0 !important;
    margin-bottom: 0 !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"][data-we-beta-status-dock="on"] [data-we-stage-frame="1"][data-we-has-bottom-dock="1"] [data-composer-card] {
    margin-bottom: 18px !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"][data-we-beta-status-dock="on"] [data-we-stage-frame="1"][data-we-has-bottom-dock="1"] [data-we-beta-status-dock-bar="1"] {
    padding-top: 0 !important;
    padding-bottom: 1px !important;
    margin-top: 4px !important;
    margin-bottom: 0 !important;
    min-height: 0 !important;
    height: 18px !important;
    line-height: 18px !important;
    zoom: 0.9;
    opacity: 0.86;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"][data-we-beta-status-dock="on"] [data-we-stage-frame="1"][data-we-has-bottom-dock="1"] [data-we-beta-status-dock-bar="1"] svg {
    width: 12px !important;
    height: 12px !important;
  }
  /* 内圆底部工作台（dsh-better-sidebar 的 [data-dsh-bottom-panel]，宿主把它绝对定位在视口
     底部、横跨中栏，见其 shell.module.css 的 .bottomPanel）并入单层外壳的底部连续玻璃：
     它自带一层面板底色（读 --dsw-alias-bg-layer-1，被本插件映射成玻璃色）加顶边线，
     在内圆单层外壳里就是「另一块独立的玻璃」。shell-cutout 已按面板顶沿收窄挖孔并把
     --we-stage-bottom-dock 写到主画窗上（面板矩形不在 / 收起时 trim=0、零变化），
     这里只把面板自身与其 pane / 标签条的底色、分隔线摘掉，透出底下的唯一一层外壳玻璃。
     · 只挂内圆 + 单层外壳门；旧版 DSH / 没装 better-sidebar / 面板收起时零命中 ⇒ 正常回退；
     · 只摘面板级 chrome（外框、pane、tab 条）；内容卡片（文件 / 终端等按钮）仍按宿主样式绘制。 */
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-dsh-bottom-panel] {
    background: transparent !important;
    background-color: transparent !important;
    background-image: none !important;
    border-top: 0 !important;
    box-shadow: none !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-dsh-bottom-panel] [data-dsh-pane],
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-dsh-bottom-panel] [data-dsh-pane] > div:has(> [role="tablist"]) {
    background: transparent !important;
    background-color: transparent !important;
    background-image: none !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-dsh-bottom-panel] [data-dsh-pane] > div:has(> [role="tablist"]) {
    border-bottom: 0 !important;
  }
  /* Seamless outer chrome while single-layer shell cutout owns fill + blur (0 seams, 0 double-blur, 0 legacy corner clash) */
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-we-cutout-chrome="left"],
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] :is(div):has(> [data-slot="sidebar"]),
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-slot="sidebar"] > aside,
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-slot="sidebar"] > nav,
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-slot="sidebar"] > div,
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-we-cutout-chrome="titlebar"]::before,
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-we-cutout-chrome="titlebar"]::after {
    background-color: transparent !important;
    background-image: none !important;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
    border-radius: 0 !important;
    border-right: none !important;
    border-bottom: none !important;
    box-shadow: none !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-we-cutout-chrome="plate"],
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-we-surface-plate*="left-sidebar"],
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"]:not([data-we-right-separate="1"]) [data-we-surface-plate*="right-sidebar"] {
    display: none !important;
  }
  /* Beta outer frame clears host frame wrapper so single-layer [data-we-shell-backdrop="1"] owns top/left/right/bottom + theme substrate seamlessly */
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] :has(> [data-shell-overlay]),
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-adapter^="desktop-"][data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] > #root,
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-adapter^="desktop-"][data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] > #root > [class*="_frame"]:not([data-we-surface-preserve]),
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-adapter^="desktop-"][data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] > #root > [data-slot="root"] > [class*="_frame"]:not([data-we-surface-preserve]),
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-adapter^="desktop-"][data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] > #root > [class*="_frame"]:not([data-we-surface-preserve]) > [class*="_root"]:not([data-we-surface-preserve]),
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-adapter^="desktop-"][data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] > #root > [data-slot="root"] > [class*="_frame"]:not([data-we-surface-preserve]) > [class*="_root"]:not([data-we-surface-preserve]) {
    background: transparent !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"]:not([data-we-right-separate="1"]) [data-sidebar-right-panel][data-sidebar-right-open],
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-we-cutout-chrome="right"] {
    --dsw-alias-bg-base: transparent;
    --dsw-alias-bg-layer-1: transparent;
    --dsw-specific-sidebar-fill: transparent;
    background-color: transparent !important;
    background-image: none !important;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
    border-radius: 0 !important;
    border-left: 0 !important;
    border-top: 0 !important;
    box-shadow: none !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"]:not([data-we-right-separate="1"]) [data-sidebar-right-panel][data-sidebar-right-open] :is(
    [data-dockkit-host="dock"],
    [data-dockkit-host="dock"] > *,
    [data-dockkit-host="dock"] > * > *,
    [data-dockkit-pane],
    .we-qp,
    .we-qp__foot
  ),
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"]:not([data-we-right-separate="1"]) [data-sidebar-right-panel][data-sidebar-right-open] [data-dockkit-host="dock"] [role="tablist"]:not(.we-qp *),
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-we-cutout-chrome="right"] :is(
    [data-dockkit-host="dock"],
    [data-dockkit-host="dock"] > *,
    [data-dockkit-host="dock"] > * > *,
    [data-dockkit-pane],
    .we-qp,
    .we-qp__foot
  ),
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"] [data-we-cutout-chrome="right"] [data-dockkit-host="dock"] [role="tablist"]:not(.we-qp *) {
    background-color: transparent !important;
    background-image: none !important;
    border-radius: 0 !important;
    border-left: 0 !important;
    box-shadow: none !important;
  }
  body[data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"])[data-we-inner-corners-beta="on"][data-we-shell-cutout="1"]:not([data-we-right-separate="1"]) [data-dockkit-divider]:not([data-dockkit-pane] *)::before {
    top: 0 !important;
    bottom: 0 !important;
    opacity: 0 !important;
    background: transparent !important;
    border: 0 !important;
  }
  .we-beta-pill {
    display: inline-flex; align-items: center; padding: 1px 7px; margin-left: 6px; border-radius: 999px;
    font-size: 10px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase;
    color: var(--we-pmx-badge-ink, #1d4ed8);
    border: 1px solid var(--we-pmx-badge-border, rgba(79, 140, 255, 0.45));
    background: var(--we-pmx-badge-bg, rgba(79, 140, 255, 0.14));
  }

  /* -- 5. 1:1 Prismux Sidebar (QuickPanel) & Settings Design Language (WCAG AA Dark/Light/Glass) -- */
  .we-qp,
  .we-picker {
    --we-pmx-ink: #0f172a;
    --we-pmx-ink-2: #1e293b;
    --we-pmx-ink-3: #475569;
    --we-pmx-border: rgba(15, 23, 42, 0.14);
    --we-pmx-surface-1: rgba(255, 255, 255, 0.78);
    --we-pmx-surface-2: rgba(248, 250, 252, 0.92);
    --we-pmx-surface-3: #ffffff;
    --we-pmx-rim-top: rgba(255, 255, 255, 0.9);
    --we-pmx-glass-text-shadow: none;
    --we-pmx-card-bg: rgba(255, 255, 255, 0.74);
    --we-pmx-card-border: rgba(15, 23, 42, 0.13);
    --we-pmx-tabs-bg: rgba(15, 23, 42, 0.08);
    --we-pmx-tabs-border: rgba(15, 23, 42, 0.14);
    --we-pmx-pill-bg: color-mix(in srgb, var(--we-accent, #4f8cff) 14%, #ffffff);
    --we-pmx-pill-border: color-mix(in srgb, var(--we-accent, #4f8cff) 66%, rgba(15, 23, 42, 0.22));
    --we-pmx-pill-shadow: 0 1px 4px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.96);
    --we-pmx-pill-ink: #0f172a;
    --we-pmx-tab-ink: #334155;
    --we-pmx-badge-bg: color-mix(in srgb, var(--we-accent, #4f8cff) 14%, rgba(255, 255, 255, 0.92));
    --we-pmx-badge-border: color-mix(in srgb, var(--we-accent, #4f8cff) 48%, rgba(15, 23, 42, 0.18));
    --we-pmx-badge-ink: color-mix(in srgb, var(--we-accent, #4f8cff) 58%, #0f172a);
    --we-pmx-warn-bg: rgba(245, 158, 11, 0.14);
    --we-pmx-warn-border: rgba(217, 119, 6, 0.42);
    --we-pmx-warn-ink: #92400e;
    color: var(--we-pmx-ink);
  }
  body[data-we-theme-mode="light"] .we-qp,
  body[data-we-theme-mode="light"] .we-picker {
    --we-pmx-card-bg: #ffffff;
    --we-pmx-surface-1: #f8fafc;
    --we-pmx-surface-2: #f1f5f9;
    --we-pmx-card-border: rgba(15, 23, 42, 0.12);
    --we-pmx-tabs-bg: #eef2f7;
  }
  body[data-ds-dark-theme] .we-qp,
  body[data-ds-dark-theme] .we-picker {
    --we-pmx-ink: #f8fafc;
    --we-pmx-ink-2: #e2e8f0;
    --we-pmx-ink-3: #cbd5e1;
    --we-pmx-border: rgba(255, 255, 255, 0.16);
    --we-pmx-surface-1: rgba(20, 26, 38, 0.72);
    --we-pmx-surface-2: rgba(30, 38, 56, 0.86);
    --we-pmx-surface-3: rgba(42, 52, 74, 0.94);
    --we-pmx-rim-top: rgba(255, 255, 255, 0.14);
    --we-pmx-glass-text-shadow: 0 1px 2px rgba(0, 0, 0, 0.48);
    --we-pmx-card-bg: rgba(14, 18, 28, 0.64);
    --we-pmx-card-border: rgba(255, 255, 255, 0.15);
    --we-pmx-tabs-bg: rgba(9, 13, 22, 0.74);
    --we-pmx-tabs-border: rgba(255, 255, 255, 0.16);
    --we-pmx-pill-bg: color-mix(in srgb, var(--we-accent, #4f8cff) 32%, rgba(20, 28, 44, 0.94));
    --we-pmx-pill-border: color-mix(in srgb, var(--we-accent, #4f8cff) 76%, rgba(255, 255, 255, 0.32));
    --we-pmx-pill-shadow: 0 2px 8px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.22);
    --we-pmx-pill-ink: #ffffff;
    --we-pmx-tab-ink: #cbd5e1;
    --we-pmx-badge-bg: color-mix(in srgb, var(--we-accent, #4f8cff) 24%, rgba(15, 23, 42, 0.9));
    --we-pmx-badge-border: color-mix(in srgb, var(--we-accent, #4f8cff) 64%, rgba(255, 255, 255, 0.28));
    --we-pmx-badge-ink: color-mix(in srgb, var(--we-accent, #4f8cff) 24%, #ffffff);
    --we-pmx-warn-bg: rgba(245, 158, 11, 0.18);
    --we-pmx-warn-border: rgba(251, 191, 36, 0.45);
    --we-pmx-warn-ink: #fde68a;
  }
  body[data-ds-dark-theme][data-we-theme-mode="dark"] .we-qp,
  body[data-ds-dark-theme][data-we-theme-mode="dark"] .we-picker {
    --we-pmx-card-bg: #161a24;
    --we-pmx-surface-1: #1c2230;
    --we-pmx-surface-2: #242b3d;
    --we-pmx-tabs-bg: #10141e;
  }
  .we-qp .we-picker__section-label,
  .we-picker .we-picker__section-label {
    color: var(--we-pmx-ink);
    font-weight: 650;
  }
  .we-qp .we-picker__ctl-label,
  .we-picker .we-picker__ctl-label {
    color: var(--we-pmx-ink);
  }
  .we-qp .we-picker__hint,
  .we-picker .we-picker__hint {
    color: var(--we-pmx-ink-3);
  }
  /* Remove legacy harsh vertical accent stripe inside 1:1 Prismux Appearance Hub */
  .we-pmx-appearance-hub .we-picker__section-label::before {
    display: none !important;
    content: none !important;
  }
  /* Elevated Frosted Glass Cards across QuickPanel & Settings */
  .we-qp .we-qp__current,
  .we-qp .we-qp__section,
  .we-qp .we-picker__section {
    padding: 11px 12px;
    border-radius: 12px;
    border: 1px solid var(--we-pmx-card-border);
    background: var(--we-pmx-card-bg);
    box-shadow: inset 0 1px 0 var(--we-pmx-rim-top);
    gap: 9px;
  }
  .we-picker .we-picker__section {
    padding: 14px 16px;
    border-radius: 14px;
    border: 1px solid var(--we-pmx-card-border);
    background: var(--we-pmx-card-bg);
    box-shadow: inset 0 1px 0 var(--we-pmx-rim-top);
  }
  body[data-we-glass-page] .we-picker[data-we-settings-cards-clear] .we-picker__section {
    background-color: transparent;
  }
  /* Keep library card elevated & structured like Prismux WallpaperQuickPanel */
  .we-qp .we-qp__library {
    padding: 10px;
    border-radius: 12px;
    border: 1px solid var(--we-pmx-card-border);
    background: var(--we-pmx-card-bg);
    box-shadow: inset 0 1px 0 var(--we-pmx-rim-top);
  }
  /* Current Wallpaper Card — Prismux 40px clip-path spinning vinyl & compact crisp buttons */
  .we-qp .we-qp__current {
    padding: 9px 11px;
    gap: 10px;
  }
  .we-qp .we-qp__thumb {
    width: 40px;
    height: 40px;
    border: 1px solid var(--we-pmx-border);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.28);
  }
  .we-qp .we-qp__title {
    font-size: 13px;
    font-weight: 600;
    color: var(--we-pmx-ink);
  }
  .we-qp .we-qp__meta {
    font-size: 11px;
    color: var(--we-pmx-ink-3);
  }
  /* Sliding-Pill Recessed 3-Tab Bar (Prismux .pmx-wp-tabs) */
  .we-qp .we-tabs,
  .we-picker .we-tabs {
    padding: 3px;
    border-radius: 10px;
    background: var(--we-pmx-tabs-bg);
    border: 1px solid var(--we-pmx-tabs-border);
    box-shadow: inset 0 1px 0 var(--we-pmx-rim-top);
  }
  body[data-we-glass-page] .we-picker .we-tabs {
    background: var(--dsw-alias-bg-layer-1);
  }
  .we-qp .we-tabs__pill,
  .we-picker .we-tabs__pill {
    top: 3px;
    left: 3px;
    bottom: 3px;
    /* 底色 / 描边 / 阴影在子元素 .we-tabs__pill-fill 上（父元素只管平移、形变由子元素承担，
       见 src/styles/settings.js 的同名规则）。 */
    transition: transform 280ms cubic-bezier(0.32, 0.72, 0, 1);
  }
  .we-qp .we-tabs__pill-fill,
  .we-picker .we-tabs__pill-fill {
    border-radius: 8px;
    background: var(--we-pmx-pill-bg);
    border: 1px solid var(--we-pmx-pill-border);
    box-shadow: var(--we-pmx-pill-shadow);
  }
  @media (prefers-reduced-motion: reduce) {
    .we-qp .we-tabs__pill,
    .we-picker .we-tabs__pill { transition: none; }
    .we-qp .we-tabs__pill-fill,
    .we-picker .we-tabs__pill-fill { animation: none; }
  }
  .we-qp .we-tabs__tab,
  .we-picker .we-tabs__tab {
    height: 28px;
    font-size: 12px;
    font-weight: 500;
    color: var(--we-pmx-tab-ink);
  }
  .we-qp .we-tabs__tab--active,
  .we-picker .we-tabs__tab--active {
    color: var(--we-pmx-pill-ink);
    font-weight: 600;
  }
  .we-qp .we-qp__viewtabs {
    background: transparent;
    border: 0;
    box-shadow: none;
  }
  /* High-contrast glass text-shadow inside QuickPanel when glass mode is active */
  body[data-we-glass-page] .we-qp .we-qp__title,
  body[data-we-glass-page] .we-qp .we-qp__meta,
  body[data-we-glass-page] .we-qp .we-picker__section-label,
  body[data-we-glass-page] .we-qp .we-picker__ctl-label,
  body[data-we-glass-page] .we-qp .we-picker__hint,
  body[data-we-glass-page] .we-qp .we-tabs__tab {
    text-shadow: var(--we-pmx-glass-text-shadow, none);
  }
  body[data-we-glass-fallback] .we-qp .we-qp__title,
  body[data-we-glass-fallback] .we-qp .we-qp__meta,
  body[data-we-glass-fallback] .we-qp .we-picker__section-label,
  body[data-we-glass-fallback] .we-qp .we-picker__ctl-label,
  body[data-we-glass-fallback] .we-qp .we-picker__hint,
  body[data-we-glass-fallback] .we-qp .we-tabs__tab {
    text-shadow: none;
  }
  /* Crisp Prismux Buttons, Active Pills & Inputs inside QuickPanel & Picker */
  .we-qp .we-picker__btn,
  .we-picker .we-picker__btn {
    border-color: var(--we-pmx-border);
    background-color: var(--we-pmx-surface-1);
    color: var(--we-pmx-ink);
    box-shadow: inset 0 1px 0 var(--we-pmx-rim-top);
  }
  .we-qp .we-picker__btn:hover:not(:disabled),
  .we-picker .we-picker__btn:hover:not(:disabled) {
    background-color: var(--we-pmx-surface-2);
  }
  .we-qp .we-picker__rate--active,
  .we-picker .we-picker__rate--active {
    background: var(--we-pmx-pill-bg);
    border-color: var(--we-pmx-pill-border);
    color: var(--we-pmx-pill-ink);
    font-weight: 600;
    box-shadow: var(--we-pmx-pill-shadow);
  }
  .we-qp .we-qp__btn-play:not(:disabled) {
    background: var(--we-accent, #4f8cff);
    border-color: transparent;
    color: var(--we-accent-ink, #ffffff);
    box-shadow: 0 2px 8px color-mix(in srgb, var(--we-accent, #4f8cff) 38%, transparent);
  }
  .we-qp .we-picker__text,
  .we-qp select {
    border-color: var(--we-pmx-border);
    background-color: var(--we-pmx-surface-1);
    color: var(--we-pmx-ink);
    box-shadow: inset 0 1px 0 var(--we-pmx-rim-top);
  }
  /* Sculpted 3D Toggle Switch (1:1 Prismux .pmx-wp-switch, zero filter/opacity violations) */
  .we-qp .we-picker__switch-track,
  .we-picker .we-picker__switch-track {
    position: relative;
    width: 36px;
    height: 20px;
    border-radius: 999px;
    background-color: rgba(15, 23, 42, 0.16);
    border: 1px solid rgba(15, 23, 42, 0.2);
    box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.18);
  }
  body[data-ds-dark-theme] .we-qp .we-picker__switch-track,
  body[data-ds-dark-theme] .we-picker .we-picker__switch-track {
    background-color: rgba(255, 255, 255, 0.14);
    border-color: rgba(255, 255, 255, 0.22);
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.36);
  }
  .we-qp .we-picker__switch[aria-checked='true'] .we-picker__switch-track,
  .we-picker .we-picker__switch[aria-checked='true'] .we-picker__switch-track {
    background-color: color-mix(in srgb, var(--we-accent, #4f8cff) 78%, #0b0f17 22%);
    background-image: linear-gradient(180deg, rgba(11, 15, 23, 0.12) 0%, rgba(255, 255, 255, 0.08) 100%);
    border-color: color-mix(in srgb, var(--we-accent, #4f8cff) 55%, rgba(255, 255, 255, 0.34));
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.24), inset 0 0 0 1px color-mix(in srgb, var(--we-accent, #4f8cff) 42%, rgba(255, 255, 255, 0.26));
  }
  .we-qp .we-picker__switch-thumb,
  .we-picker .we-picker__switch-thumb {
    width: 14px;
    height: 14px;
    background-color: #ffffff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.92);
  }
  /* Prismux Slider Value Pill */
  .we-qp .we-picker__value,
  .we-picker .we-picker__value {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 1px;
    padding: 0 7px;
    height: 22px;
    line-height: 1;
    border-radius: 6px;
    background: var(--we-pmx-surface-2);
    color: var(--we-pmx-ink-2);
    font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    box-sizing: border-box;
  }
  .we-qp .we-picker__value-input,
  .we-picker .we-picker__value-input {
    height: 100%;
    line-height: 1;
    vertical-align: middle;
  }
  /* Prismux 16:9 Card Hover Elevation & Glow */
  .we-qp .we-qp__card {
    border-radius: 10px;
    border: 1px solid var(--we-pmx-border);
    transition: transform 150ms cubic-bezier(0.16, 1, 0.3, 1), border-color 150ms ease, box-shadow 150ms ease;
  }
  .we-qp .we-qp__card:hover {
    transform: translateY(-1.5px);
    border-color: color-mix(in srgb, var(--we-accent, #4f8cff) 54%, var(--we-pmx-border));
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.26);
  }
  .we-qp .we-qp__card--current {
    border-color: var(--we-accent, #4f8cff);
    box-shadow: 0 0 0 1.5px var(--we-accent, #4f8cff), 0 4px 14px color-mix(in srgb, var(--we-accent, #4f8cff) 32%, transparent);
  }
  /* Sidebar Footer Custom Wallpaper Import Bar */
  .we-qp__foot {
    flex-direction: column;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--we-pmx-border);
  }
  .we-qp__foot-actions {
    display: flex; align-items: center; gap: 6px; width: 100%;
  }
  .we-qp__importbtn {
    flex: 0 0 auto; white-space: nowrap; font-weight: 600;
  }
  .we-qp__foot-actions .we-qp__settingsbtn {
    flex: 1 1 auto; min-width: 0;
  }

  /* -- 6. 1:1 Prismux 4-Subtab Appearance Hub & Beta Lab -- */
  .we-pmx-appearance-hub {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 100%;
    min-width: 0;
  }
  .we-pmx-subbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    width: 100%;
  }
  .we-pmx-subtabs {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 3px;
    border-radius: 999px;
    background: var(--we-pmx-tabs-bg);
    border: 1px solid var(--we-pmx-tabs-border);
    box-shadow: inset 0 1px 0 var(--we-pmx-rim-top);
    max-width: 100%;
    overflow-x: auto;
  }
  .we-pmx-subbar.is-compact .we-pmx-subtabs {
    /* 列数由**档数**决定（外观 4 / 壁纸 3）：组件把档数写进自定义属性 --we-pmx-subtabs-cols，
       缺省仍 4 列 —— 写死 4 会让三档的 bar 空出半格。 */
    display: grid;
    grid-template-columns: repeat(var(--we-pmx-subtabs-cols, 4), minmax(0, 1fr));
    width: 100%;
    border-radius: 11px;
  }
  .we-pmx-subtab {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    height: 28px;
    padding: 0 12px;
    border: 1px solid transparent;
    border-radius: 999px;
    background: transparent;
    color: var(--we-pmx-tab-ink);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease, box-shadow 160ms ease;
  }
  .we-pmx-subbar.is-compact .we-pmx-subtab {
    padding: 0 4px;
    height: 26px;
    font-size: 11px;
    border-radius: 8px;
  }
  .we-pmx-subbar.is-compact .we-pmx-subtabs[data-cols="5"] .we-pmx-subtab {
    padding: 0 2px;
    gap: 3px;
    font-size: 10.5px;
  }
  .we-pmx-subtab:hover:not(:disabled) {
    color: var(--we-pmx-ink);
    background: var(--we-pmx-surface-1);
  }
  /* 二级菜单选中态 = **底部下划线**（用户口径 2026-12-19）：与一级菜单的胶囊高亮区分。
     box-shadow inset 底部 2px 画线，不用 border-bottom —— 不改元素占位尺寸、不参与盒子模型；
     transparent 时保持 0 视觉，避免每颗 tab 常驻一条线。hover 的浅背景在选中态下保留
     （用户仍能从浅底 + 下划线感知可点），但不再有 pill 边框/阴影。 */
  .we-pmx-subtab.is-active {
    background: var(--we-pmx-surface-1);
    border-color: transparent;
    color: var(--we-accent, #4f8cff);
    font-weight: 650;
    box-shadow: inset 0 -2px 0 var(--we-accent, #4f8cff);
  }
  .we-pmx-subtab.is-locked,
  .we-pmx-subtab:disabled {
    border-color: rgba(220, 38, 38, 0.34);
    background: rgba(239, 68, 68, 0.08);
    color: var(--we-pmx-ink-3);
    opacity: 0.72;
    cursor: not-allowed;
    box-shadow: none;
  }
  body[data-ds-dark-theme] .we-pmx-subtab.is-locked,
  body[data-ds-dark-theme] .we-pmx-subtab:disabled {
    border-color: rgba(239, 68, 68, 0.38);
    background: rgba(239, 68, 68, 0.11);
  }
  .we-pmx-subtab-lock {
    flex: none;
    color: #dc2626;
  }
  body[data-ds-dark-theme] .we-pmx-subtab-lock {
    color: #f87171;
  }
  .we-picker__slider-row.is-locked {
    opacity: 0.72;
    cursor: not-allowed;
  }
  .we-picker__slider-row.is-locked .we-picker__slider {
    cursor: not-allowed;
    pointer-events: none;
    opacity: 0.48;
  }
  .we-picker__slider-row.is-locked .we-picker__value {
    border-color: rgba(220, 38, 38, 0.42);
    background: rgba(239, 68, 68, 0.1);
    color: var(--we-pmx-ink-3);
    cursor: not-allowed;
  }
  .we-picker__slider-row.is-locked .we-picker__value::before {
    content: "×";
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 12px;
    height: 12px;
    margin-right: 4px;
    border-radius: 50%;
    background: #ef4444;
    color: #ffffff;
    font-size: 9px;
    font-weight: 800;
    line-height: 1;
    flex: none;
  }
  .we-picker__slider-row.is-locked .we-picker__value-input {
    color: var(--we-pmx-ink-3);
    cursor: not-allowed;
  }
  /* Beta Glass Enabled: Entire Theme Mode Card Wrapped in Red Border + Red-X Lock */
  .we-theme-mode-card.is-beta-card-locked {
    border-color: rgba(239, 68, 68, 0.56) !important;
    box-shadow: inset 0 0 0 1px rgba(239, 68, 68, 0.18), 0 0 0 1px rgba(239, 68, 68, 0.12) !important;
  }
  .we-theme-mode-card.is-beta-card-locked .we-celestial-wrap {
    opacity: 0.55;
    pointer-events: none;
    cursor: not-allowed;
  }
  .we-pmx-subtab-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #22c55e;
    box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.28);
    flex: none;
  }
  .we-pmx-subbar-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }
  .we-pmx-subbar-btn {
    height: 30px;
    padding: 0 11px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 500;
  }
  .we-pmx-status-pill {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    color: var(--we-pmx-ink-3);
    background: var(--we-pmx-surface-2);
    border: 1px solid var(--we-pmx-border);
    white-space: nowrap;
  }
  .we-pmx-status-pill.is-on {
    color: var(--we-pmx-badge-ink);
    background: var(--we-pmx-badge-bg);
    border-color: var(--we-pmx-badge-border);
  }
  .we-beta-gate-banner {
    padding: 9px 11px;
    border-radius: 10px;
    font-size: 12px;
    line-height: 1.45;
    font-weight: 500;
    color: var(--we-pmx-warn-ink);
    background: var(--we-pmx-warn-bg);
    border: 1px solid var(--we-pmx-warn-border);
  }
  .we-theme-base-grid.is-disabled .we-theme-base-pill {
    cursor: not-allowed;
    color: var(--we-pmx-ink-3);
    background: var(--we-pmx-surface-1);
    border-color: var(--we-pmx-border);
  }

  /* -- 7. 1:1 Prismux Typography & Fonts Tab (Tiered Colors + Live Prompt/Diff/Terminal Previews) -- */
  .we-typo-card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    width: 100%;
  }
  .we-typo-card-titlewrap {
    display: flex;
    flex-direction: column;
    gap: 3px;
    flex: 1 1 200px;
    min-width: 0;
  }
  .we-typo-head-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }
  .we-typo-pol-seg {
    padding: 2px;
    border-radius: 999px;
    background: var(--we-pmx-tabs-bg);
    border: 1px solid var(--we-pmx-tabs-border);
  }
  .we-typo-pol-seg .we-picker__rate {
    border-radius: 999px;
    height: 24px;
    padding: 0 10px;
    font-size: 11.5px;
  }
  .we-typo-color-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
  }
  .we-typo-color-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 0;
    border-top: 1px solid var(--we-pmx-border);
  }
  .we-typo-color-row:first-child {
    border-top: 0;
    padding-top: 2px;
  }
  .we-typo-color-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 auto;
  }
  .we-typo-color-lbl {
    font-size: 13px;
    font-weight: 600;
    color: var(--we-pmx-ink);
    line-height: 1.3;
  }
  .we-typo-color-sub {
    font-size: 11.5px;
    color: var(--we-pmx-ink-3);
    line-height: 1.4;
  }
  .we-typo-color-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }
  .we-typo-pill {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 28px;
    padding: 0 10px;
    border-radius: 999px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-2);
    color: var(--we-pmx-ink);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    user-select: none;
    transition: border-color 140ms ease, background-color 140ms ease;
  }
  .we-typo-pill:hover {
    border-color: var(--we-pmx-pill-border);
    background: var(--we-pmx-surface-3);
  }
  .we-typo-color-input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    cursor: pointer;
    border: 0;
    padding: 0;
    margin: 0;
    visibility: hidden;
  }
  .we-typo-dot {
    width: 13px;
    height: 13px;
    border-radius: 50%;
    border: 1px solid rgba(128, 128, 128, 0.45);
    flex: none;
  }
  .we-typo-hex {
    font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
    font-size: 11.5px;
    color: var(--we-pmx-ink);
  }
  .we-typo-clear {
    height: 28px;
    padding: 0 9px;
    border-radius: 999px;
    font-size: 11.5px;
  }
  .we-typo-clear:disabled {
    color: var(--we-pmx-ink-3);
    cursor: default;
  }
  /* Live Hierarchy Preview Box (Light & Dark independent surfaces) */
  .we-typo-preview {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    border-radius: 12px;
    border: 1px solid rgba(15, 23, 42, 0.14);
    background: #f8fafc;
    color: #0f172a;
  }
  .we-typo-preview[data-preview-polarity="dark"] {
    border-color: rgba(255, 255, 255, 0.14);
    background: #0d121d;
    color: #f8fafc;
  }
  .we-typo-preview-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .we-typo-preview-eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    font-weight: 600;
    color: #64748b;
  }
  .we-typo-preview[data-preview-polarity="dark"] .we-typo-preview-eyebrow {
    color: #94a3b8;
  }
  .we-typo-preview-pill {
    padding: 1px 7px;
    border-radius: 999px;
    font-size: 10.5px;
    background: rgba(15, 23, 42, 0.08);
    color: #334155;
  }
  .we-typo-preview[data-preview-polarity="dark"] .we-typo-preview-pill {
    background: rgba(255, 255, 255, 0.12);
    color: #e2e8f0;
  }
  .we-typo-preview-section {
    font-size: 14px;
    font-weight: 700;
    line-height: 1.35;
  }
  .we-typo-preview-card {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 10px 12px;
    border-radius: 9px;
    border: 1px solid rgba(15, 23, 42, 0.1);
    background: #ffffff;
  }
  .we-typo-preview[data-preview-polarity="dark"] .we-typo-preview-card {
    border-color: rgba(255, 255, 255, 0.1);
    background: rgba(255, 255, 255, 0.04);
  }
  .we-typo-preview-title {
    font-size: 13px;
    font-weight: 600;
    line-height: 1.4;
  }
  .we-typo-preview-desc {
    font-size: 12px;
    line-height: 1.5;
  }
  .we-typo-preview-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding-top: 6px;
    margin-top: 2px;
    border-top: 1px dashed rgba(15, 23, 42, 0.12);
    font-size: 11px;
  }
  .we-typo-preview[data-preview-polarity="dark"] .we-typo-preview-meta {
    border-top-color: rgba(255, 255, 255, 0.12);
  }
  .we-typo-preview-cap { font-weight: 500; }
  .we-typo-preview-dim { font-style: italic; }
  .we-typo-studio-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
  }
  .we-typo-rescan-btn {
    flex: none;
    height: 26px;
    padding: 0 10px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 500;
  }
  /* Prismux-polished DSHWE role & component typography tables */
  .we-pmx-appearance-hub .we-picker__font-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    border: 1px solid var(--we-pmx-border);
    border-radius: 10px;
    overflow: hidden;
    background: var(--we-pmx-surface-1);
    font-size: 12px;
  }
  .we-pmx-appearance-hub .we-picker__font-table th {
    padding: 7px 8px;
    text-align: left;
    font-size: 11px;
    font-weight: 600;
    color: var(--we-pmx-ink-3);
    background: var(--we-pmx-surface-2);
    border-bottom: 1px solid var(--we-pmx-border);
  }
  .we-pmx-appearance-hub .we-picker__font-table td {
    padding: 6px 8px;
    color: var(--we-pmx-ink);
    border-bottom: 1px solid var(--we-pmx-border);
    vertical-align: middle;
  }
  .we-pmx-appearance-hub .we-picker__font-table tr:last-child td {
    border-bottom: 0;
  }
  .we-pmx-appearance-hub .we-picker__font-table input[type="number"],
  .we-pmx-appearance-hub .we-picker__font-table select {
    height: 26px;
    padding: 0 6px;
    border-radius: 7px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-2);
    color: var(--we-pmx-ink);
    font-size: 11.5px;
  }
  /* Typography Studio: Interface Font + Monospace Font + Diff & Terminal Previews */
  .we-typo-block {
    display: flex;
    flex-direction: column;
    gap: 9px;
    padding: 10px 0;
    border-top: 1px solid var(--we-pmx-border);
  }
  .we-typo-block:first-of-type {
    border-top: 0;
    padding-top: 2px;
  }
  .we-typo-block-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  .we-typo-selects {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .we-typo-family-sel {
    min-width: 140px;
    max-width: 190px;
  }
  .we-typo-size-sel {
    min-width: 84px;
  }
  .we-typo-prompt-preview {
    padding: 12px 14px;
    border-radius: 10px;
    border: 1px solid var(--we-pmx-badge-border);
    background: var(--we-pmx-surface-2);
    color: var(--we-pmx-ink);
    line-height: 1.65;
    word-break: break-word;
  }
  .we-typo-token-skill {
    color: #9333ea;
    font-weight: 600;
  }
  body[data-ds-dark-theme] .we-typo-token-skill {
    color: #c084fc;
  }
  .we-typo-token-ts {
    color: #15803d;
    font-weight: 600;
  }
  body[data-ds-dark-theme] .we-typo-token-ts {
    color: #4ade80;
  }
  .we-typo-token-tsx {
    color: #0369a1;
    font-weight: 600;
  }
  body[data-ds-dark-theme] .we-typo-token-tsx {
    color: #38bdf8;
  }
  .we-typo-code-box,
  .we-typo-term-box {
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: #090b10;
    color: #e2e8f0;
    overflow: hidden;
    line-height: 1.6;
  }
  .we-typo-diff-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 7px 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    background: rgba(255, 255, 255, 0.03);
    font-size: 12px;
  }
  .we-typo-diff-file {
    color: #f8fafc;
    font-weight: 600;
  }
  .we-typo-diff-stat .is-del { color: #f87171; font-weight: 600; }
  .we-typo-diff-stat .is-add { color: #4ade80; font-weight: 600; }
  .we-typo-diff-line {
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 2px 12px;
    border-left: 3px solid transparent;
    white-space: pre;
    overflow-x: auto;
  }
  .we-typo-code-box.is-wrap .we-typo-diff-line,
  .we-typo-term-box.is-wrap .we-typo-term-line {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .we-typo-diff-line.is-del {
    background: rgba(239, 68, 68, 0.16);
    border-left-color: #ef4444;
    color: #fecaca;
  }
  .we-typo-diff-line.is-add {
    background: rgba(34, 197, 94, 0.16);
    border-left-color: #22c55e;
    color: #bbf7d0;
  }
  .we-typo-diff-ln {
    min-width: 14px;
    text-align: right;
    color: #64748b;
    user-select: none;
    flex: none;
  }
  .we-typo-diff-code {
    flex: 1 1 auto;
    min-width: 0;
  }
  .we-typo-term-box {
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .we-typo-term-line { white-space: pre; overflow-x: auto; }
  .we-typo-term-line .is-arrow { color: #4ade80; }
  .we-typo-term-line .is-cyan { color: #38bdf8; font-weight: 600; }
  .we-typo-term-line .is-dim { color: #94a3b8; }
  .we-typo-term-line .is-red { color: #f87171; }
  .we-typo-term-line .is-amber { color: #fbbf24; }
  .we-typo-term-line .is-green { color: #4ade80; font-weight: 600; }
  .we-typo-term-line .is-bright { color: #f8fafc; font-weight: 600; }
  .we-typo-term-line .is-link { color: #38bdf8; text-decoration: underline; }
  .we-typo-term-ready {
    display: inline-block;
    padding: 0 6px;
    margin-right: 4px;
    border-radius: 4px;
    background: #16a34a;
    color: #ffffff;
    font-weight: 700;
    font-size: 11px;
  }
  /* Compact Typography Specimen & Single-Row Color Strip (Replaces Oversized Fake Previews) */
  .we-typo-core-rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 6px 0;
    border-top: 1px solid var(--we-pmx-border);
    border-bottom: 1px solid var(--we-pmx-border);
  }
  .we-typo-specimen {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 10px;
    border-radius: 8px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-1);
  }
  .we-typo-specimen-ui {
    color: var(--we-pmx-ink);
    line-height: 1.45;
  }
  .we-typo-specimen-mono {
    color: var(--we-pmx-ink-2);
    line-height: 1.45;
    white-space: pre;
    overflow-x: auto;
  }
  .we-typo-specimen-mono.is-wrap {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .we-typo-color-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    padding: 6px 10px;
    border-radius: 8px;
    border: 1px solid rgba(15, 23, 42, 0.14);
    background: #f8fafc;
    font-size: 12px;
    line-height: 1.3;
  }
  .we-typo-color-strip[data-preview-polarity="dark"] {
    border-color: rgba(255, 255, 255, 0.12);
    background: #0d121d;
  }
  .we-typo-color-sample.is-primary { font-weight: 700; }
  .we-typo-color-sample.is-secondary { font-weight: 600; }
  .we-typo-color-sample.is-tertiary { font-weight: 500; }
  .we-typo-color-sample.is-caption { font-size: 11px; }
  .we-typo-color-sample.is-dimmed { font-size: 11px; font-style: italic; }
  .we-typo-rescan-btn {
    height: 24px !important;
    padding: 0 9px !important;
    border-radius: 7px !important;
    font-size: 11px !important;
  }
  /* Code block auto-wrap toggle effect */
  body[data-we-code-wrap="on"] pre,
  body[data-we-code-wrap="on"] pre code {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  /* -- 8. Unified Prismux Swatch Pill Tray, Flat Subgroups & Live Previews (UI Colors + Liquid Glass) -- */
  .we-pmx-subgroup {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 0 0;
    border: 0;
    border-top: 1px solid var(--we-pmx-border);
    border-radius: 0;
    background: transparent;
  }
  .we-picker__section-head + .we-pmx-subgroup {
    padding-top: 0;
    border-top: 0;
  }
  .we-pmx-subgroup-title {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
    color: var(--we-pmx-ink-3);
    text-transform: uppercase;
    padding-bottom: 2px;
    border-bottom: 0;
  }
  .we-uicolor-rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 6px;
    border-top: 1px solid var(--we-pmx-border);
  }
  /* Unified Swatch Palette Tray: fixes clipped auto/follow/theme circles into crisp Prismux pills */
  .we-pmx-appearance-hub .we-picker__swatches {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    padding: 4px 7px;
    border-radius: 12px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-2);
  }
  /* Unified Prismux Color Row — 1:1 with Typography Role Rows (Left Info | Right Pill + Reset + Compact Presets Popover) */
  .we-pmx-appearance-hub .we-swatch-row {
    display: flex;
    flex-direction: row !important;
    flex-wrap: nowrap !important;
    align-items: center !important;
    justify-content: space-between;
    gap: 10px;
    padding: 9px 2px;
    border-bottom: 1px solid var(--we-pmx-border);
  }
  .we-pmx-appearance-hub .we-swatch-row:last-child,
  .we-pmx-appearance-hub .we-pmx-subgroup > .we-swatch-row:last-of-type {
    border-bottom: 0;
  }
  .we-pmx-appearance-hub .we-swatch-row > .we-picker__ctl-text {
    flex: 1 1 auto;
    min-width: 0;
  }
  .we-pmx-appearance-hub .we-swatch-row > .we-swatch-actions {
    flex: 0 0 auto !important;
    display: inline-flex !important;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    padding: 0 !important;
    border: 0 !important;
    background: transparent !important;
    border-radius: 0 !important;
    flex-wrap: nowrap;
  }
  .we-cp-compat-presets,
  .we-cp-compat-input {
    position: absolute !important;
    width: 0 !important;
    height: 0 !important;
    overflow: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
    margin: 0 !important;
    padding: 0 !important;
    border: 0 !important;
  }
  /* Unified Rounded Liquid-Glass Color Picker Dashboard (Replaces Square Native OS Picker) */
  .we-cp-dashboard {
    position: fixed;
    z-index: 99999;
    width: 264px;
    padding: 12px;
    border-radius: 14px;
    border: 1px solid var(--we-pmx-border, rgba(15, 23, 42, 0.16));
    background: rgba(252, 253, 255, 0.96);
    color: var(--we-pmx-ink, #0f172a);
    box-shadow: 0 18px 44px rgba(15, 23, 42, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.86);
    display: flex;
    flex-direction: column;
    gap: 10px;
    user-select: none;
    box-sizing: border-box;
    /* 自触发 pill 的那一角长出来（模式 f —— 控件打开面板）：原点由 JS 按面板相对 pill 的
       方位写进 transform-origin（默认右上；被挤到上方/左侧时翻面）。
       起点态 = 缩在原点的 0.92 倍 + 透明；is-open 类把它放到终态。
       只动 transform / opacity —— 不碰 width / height / top / left，避免布局重排。 */
    transform: scale(0.92);
    opacity: 0;
    transition:
      transform 230ms cubic-bezier(0.32, 0.72, 0, 1),
      opacity 160ms cubic-bezier(0.32, 0.72, 0, 1);
    /* 过渡期间不接收指针事件：面板还在缩放时点上去会命中错位的控件。 */
    pointer-events: none;
  }
  .we-cp-dashboard.is-open {
    transform: scale(1);
    opacity: 1;
    pointer-events: auto;
  }
  /* 退场态：is-open 已移除 ⇒ 回到上面的起点态（缩回 + 透明），transition 负责播完。
     这里只把「退场期间不接收指针」写实 —— 不重复写 transform / opacity，否则会盖掉
     下面 prefers-reduced-motion 分支里的 transform: none（specificity 更高，不是靠顺序）。 */
  .we-cp-dashboard.is-leaving {
    pointer-events: none;
  }
  /* 减弱动态效果：去掉位移与缩放，只留约 150ms 的淡入淡出（状态切换本身不能丢）。 */
  @media (prefers-reduced-motion: reduce) {
    .we-cp-dashboard {
      transform: none;
      transition: opacity 150ms ease;
    }
    .we-cp-dashboard.is-open { transform: none; }
  }
  body[data-ds-dark-theme] .we-cp-dashboard {
    background: rgba(20, 24, 34, 0.96);
    border-color: rgba(255, 255, 255, 0.16);
    color: #f8fafc;
    box-shadow: 0 20px 48px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.12);
  }
  .we-cp-sv {
    position: relative;
    width: 100%;
    height: 136px;
    border-radius: 10px;
    overflow: hidden;
    cursor: crosshair;
    box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.26);
    touch-action: none;
  }
  .we-cp-sv-white {
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, #ffffff 0%, transparent 100%);
    pointer-events: none;
  }
  .we-cp-sv-black {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, transparent 0%, #000000 100%);
    pointer-events: none;
  }
  .we-cp-sv-cursor {
    position: absolute;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2px solid #ffffff;
    box-shadow: 0 0 0 1.5px rgba(0, 0, 0, 0.45), 0 2px 6px rgba(0, 0, 0, 0.35);
    transform: translate(-50%, -50%);
    pointer-events: none;
  }
  .we-cp-hue-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .we-cp-eye-btn {
    width: 26px;
    height: 26px;
    border-radius: 8px;
    border: 1px solid var(--we-pmx-border, rgba(128, 128, 128, 0.24));
    background: var(--we-pmx-surface-2, rgba(128, 128, 128, 0.12));
    color: var(--we-pmx-ink, inherit);
    font-size: 14px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex: none;
  }
  .we-cp-eye-btn:hover {
    border-color: var(--we-pmx-pill-border, var(--we-accent, #4f8cff));
  }
  .we-cp-live-orb {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 1.5px solid rgba(128, 128, 128, 0.36);
    box-shadow: inset 0 1px 2px rgba(255, 255, 255, 0.3);
    flex: none;
  }
  .we-cp-hue-bar {
    position: relative;
    flex: 1 1 auto;
    height: 11px;
    border-radius: 999px;
    background: linear-gradient(90deg, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%);
    cursor: ew-resize;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.18);
    touch-action: none;
    margin: 0 2px;
  }
  .we-cp-hue-thumb {
    position: absolute;
    top: 50%;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2px solid #ffffff;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
    transform: translate(-50%, -50%);
    pointer-events: none;
  }
  .we-cp-fields {
    display: grid;
    grid-template-columns: 1.55fr 1fr 1fr 1fr;
    gap: 6px;
  }
  .we-cp-field {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
  }
  .we-cp-input {
    width: 100%;
    height: 28px;
    padding: 0 6px;
    border-radius: 8px;
    border: 1px solid var(--we-pmx-border, rgba(128, 128, 128, 0.24));
    background: var(--we-pmx-surface-1, rgba(128, 128, 128, 0.08));
    color: var(--we-pmx-ink, inherit);
    font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
    font-size: 11.5px;
    font-weight: 600;
    text-align: center;
    box-sizing: border-box;
    outline: none;
  }
  .we-cp-input:focus {
    border-color: var(--we-accent, #4f8cff);
  }
  .we-cp-field-lbl {
    font-size: 10px;
    font-weight: 600;
    color: var(--we-pmx-ink-3, #94a3b8);
    letter-spacing: 0.04em;
  }
  .we-cp-presets-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-top: 7px;
    border-top: 1px solid var(--we-pmx-border, rgba(128, 128, 128, 0.18));
  }
  .we-cp-presets {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    flex: 1 1 auto;
    min-width: 0;
  }
  .we-cp-preset-dot {
    width: 18px;
    height: 18px;
    border-radius: 5px;
    border: 1.5px solid rgba(128, 128, 128, 0.34);
    cursor: pointer;
    padding: 0;
    transition: transform 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
  }
  .we-cp-preset-dot:hover {
    transform: scale(1.12);
    border-color: var(--we-pmx-ink, #ffffff);
  }
  .we-cp-preset-dot.is-active {
    border-color: var(--we-accent, #4f8cff);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--we-accent, #4f8cff) 38%, transparent);
  }
  .we-cp-foot-btn {
    height: 24px;
    padding: 0 10px;
    border-radius: 7px;
    border: 1px solid var(--we-pmx-border, rgba(128, 128, 128, 0.24));
    background: var(--we-pmx-surface-2, rgba(128, 128, 128, 0.12));
    color: var(--we-pmx-ink-2, inherit);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    flex: none;
    transition: border-color 120ms ease, background-color 120ms ease, color 120ms ease;
  }
  .we-cp-foot-btn:hover {
    border-color: var(--we-pmx-pill-border, var(--we-accent, #4f8cff));
    color: var(--we-pmx-ink, inherit);
  }
  .we-cp-foot-btn.is-done {
    background: var(--we-pmx-pill-bg, var(--we-accent, #4f8cff));
    border-color: var(--we-pmx-pill-border, var(--we-accent, #4f8cff));
    color: var(--we-pmx-pill-ink, #ffffff);
  }
  .we-pmx-appearance-hub .we-picker__swatch-custom.is-open,
  .we-typo-pill.is-open {
    border-color: var(--we-pmx-pill-border) !important;
    box-shadow: var(--we-pmx-pill-shadow);
  }
  button.we-typo-pill,
  button.we-picker__swatch-custom {
    appearance: none;
    -webkit-appearance: none;
    font: inherit;
    outline: none;
  }
  .we-typo-pill .we-swatch-pill-hex {
    font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--we-pmx-ink);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .we-pmx-appearance-hub .we-picker__swatch {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 1.5px solid rgba(128, 128, 128, 0.34);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.32);
    flex: none;
    transition: transform 140ms ease, box-shadow 140ms ease, border-color 140ms ease;
  }
  .we-pmx-appearance-hub .we-picker__swatch:hover {
    transform: scale(1.12);
    border-color: var(--we-pmx-ink);
  }
  .we-pmx-appearance-hub .we-picker__swatch--active {
    border-color: var(--we-pmx-pill-border);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--we-accent, #4f8cff) 40%, transparent);
    transform: scale(1.08);
  }
  .we-pmx-appearance-hub .we-picker__swatch--auto {
    width: auto !important;
    min-width: 44px;
    height: 28px !important;
    padding: 0 10px !important;
    border-radius: 8px !important;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 11.5px !important;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    background: var(--we-pmx-surface-2) !important;
    color: var(--we-pmx-ink-2) !important;
    border: 1px solid var(--we-pmx-border) !important;
    box-shadow: none;
    transform: none !important;
    cursor: pointer;
    transition: border-color 140ms ease, color 140ms ease, background-color 140ms ease, opacity 140ms ease;
  }
  .we-pmx-appearance-hub .we-picker__swatch--auto:hover:not(:disabled) {
    background: var(--we-pmx-surface-3) !important;
    color: var(--we-pmx-ink) !important;
    border-color: var(--we-pmx-pill-border) !important;
  }
  .we-pmx-appearance-hub .we-picker__swatch--auto:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .we-pmx-appearance-hub .we-picker__swatch-custom {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 28px;
    min-width: 82px;
    padding: 0 11px 0 8px;
    border-radius: 999px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-2);
    color: var(--we-pmx-ink);
    cursor: pointer;
    transition: border-color 140ms ease, background-color 140ms ease;
  }
  .we-pmx-appearance-hub .we-picker__swatch-custom:hover {
    border-color: var(--we-pmx-pill-border);
    background: var(--we-pmx-surface-3);
  }
  .we-pmx-appearance-hub .we-picker__swatch-custom input[type="color"] {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .we-swatch-pill-dot {
    width: 14px;
    height: 14px;
    border-radius: 4px;
    border: 1px solid rgba(128, 128, 128, 0.42);
    flex: none;
    pointer-events: none;
  }
  .we-pmx-appearance-hub .we-picker__swatch-custom .we-swatch-pill-hex {
    font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--we-pmx-ink);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
  .we-swatch-row-disabled {
    opacity: 0.48;
    pointer-events: none;
  }
  .we-qp .we-pmx-appearance-hub .we-swatch-row {
    flex-wrap: wrap !important;
  }
  .we-section-head-meta {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    color: var(--we-pmx-ink-3);
  }
  .we-section-reset-btn {
    width: 24px;
    height: 24px;
    padding: 0;
    border-radius: 7px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-1);
    color: var(--we-pmx-ink-2);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    line-height: 1;
    cursor: pointer;
    transition: border-color 140ms ease, color 140ms ease, background-color 140ms ease;
  }
  .we-section-reset-btn:hover {
    border-color: var(--we-pmx-pill-border);
    color: var(--we-pmx-ink);
    background: var(--we-pmx-surface-3);
  }
  /* Live UI Colors Preview Card (6 elements + caret) */
  .we-uicolor-preview {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 11px 12px;
    border-radius: 12px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-2);
  }
  .we-uicolor-preview-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--we-pmx-border);
  }
  .we-uicolor-preview-eyebrow {
    font-size: 11px;
    font-weight: 650;
    color: var(--we-pmx-ink-3);
  }
  .we-uicolor-preview-tabs {
    display: inline-flex;
    align-items: center;
    gap: 12px;
  }
  .we-uicolor-preview-tab {
    font-size: 12px;
    font-weight: 600;
    color: var(--we-pmx-ink-3);
    padding-bottom: 3px;
    border-bottom: 2px solid transparent;
  }
  .we-uicolor-preview-body {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .we-uicolor-preview-think {
    font-size: 12px;
    font-weight: 600;
  }
  .we-uicolor-preview-line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 12px;
  }
  .we-uicolor-preview-link {
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .we-uicolor-preview-file {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    border-radius: 7px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-1);
    color: var(--we-pmx-ink);
    font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
    font-size: 11.5px;
  }
  .we-uicolor-preview-file-ic {
    font-weight: 700;
  }
  .we-uicolor-preview-composer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 8px 6px 11px;
    border-radius: 10px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-1);
  }
  .we-uicolor-preview-input {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-size: 12px;
    color: var(--we-pmx-ink-2);
  }
  .we-uicolor-preview-caret {
    display: inline-block;
    width: 2px;
    height: 14px;
    border-radius: 1px;
  }
  .we-uicolor-preview-send {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    color: #ffffff;
    font-size: 13px;
    font-weight: 700;
    flex: none;
  }
  /* Live Liquid Glass Material Preview Banner & Responsive Grids */
  .we-glass-preview {
    position: relative;
    padding: 6px;
    border-radius: 10px;
    border: 1px solid var(--we-pmx-border);
    background:
      radial-gradient(circle at 18% 24%, rgba(56, 189, 248, 0.72), transparent 52%),
      radial-gradient(circle at 82% 28%, rgba(168, 85, 247, 0.68), transparent 54%),
      radial-gradient(circle at 52% 88%, rgba(244, 114, 182, 0.56), transparent 54%),
      linear-gradient(135deg, #162238 0%, #261b47 52%, #10383a 100%);
    overflow: hidden;
  }
  .we-glass-preview-pane {
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    padding: 6px 10px;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.24);
    background-color: color-mix(in srgb, var(--we-gp-tint, #ffffff) var(--we-gp-alpha, 32%), transparent);
    background-image: linear-gradient(180deg, rgba(255, 255, 255, var(--we-gp-sheen, 0.2)) 0%, transparent 62%);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.34), 0 3px 10px rgba(0, 0, 0, 0.2);
    -webkit-backdrop-filter: blur(var(--we-gp-blur, 12px)) saturate(1.25);
    backdrop-filter: blur(var(--we-gp-blur, 12px)) saturate(1.25);
  }
  .we-glass-preview-title {
    font-size: 11.5px;
    font-weight: 700;
    color: #ffffff;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.52);
    white-space: nowrap;
  }
  .we-glass-preview-chips {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }
  .we-glass-preview-chip {
    display: inline-flex;
    align-items: center;
    height: 19px;
    padding: 0 7px;
    border-radius: 999px;
    font-size: 10.5px;
    font-weight: 600;
    line-height: 1;
    color: #ffffff;
    background: rgba(15, 23, 42, 0.52);
    border: 1px solid rgba(255, 255, 255, 0.2);
    font-variant-numeric: tabular-nums;
  }
  .we-glass-sliders-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 14px;
    width: 100%;
  }
  .we-glass-sliders-grid.is-compact {
    grid-template-columns: minmax(0, 1fr);
  }
  @media (max-width: 680px) {
    .we-glass-sliders-grid { grid-template-columns: minmax(0, 1fr); }
  }
  .we-glass-switch-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 12px;
    width: 100%;
  }
  .we-glass-switch-grid.is-compact {
    grid-template-columns: minmax(0, 1fr);
  }
  @media (max-width: 680px) {
    .we-glass-switch-grid { grid-template-columns: minmax(0, 1fr); }
  }
  /* 1:1 Prismux Thinking Indicator Conditional Lock UI */
  .we-lock-x {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: #ef4444;
    color: #ffffff;
    font-size: 11px;
    font-weight: 800;
    line-height: 1;
    flex: none;
  }
  .we-thinking-ctl {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .we-thinking-seg {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px;
    border-radius: 999px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-tabs-bg);
  }
  .we-thinking-seg-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 11px;
    border-radius: 999px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--we-pmx-tab-ink);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
  }
  .we-thinking-seg-btn.is-active {
    background: var(--we-pmx-pill-bg);
    border-color: var(--we-pmx-pill-border);
    color: var(--we-pmx-pill-ink);
    box-shadow: var(--we-pmx-pill-shadow);
  }
  .we-thinking-seg-btn.is-locked,
  .we-thinking-reset-btn.is-locked {
    border: 1px solid rgba(239, 68, 68, 0.34) !important;
    background: rgba(239, 68, 68, 0.08) !important;
    color: var(--we-pmx-ink-3) !important;
    cursor: not-allowed !important;
    opacity: 0.78;
  }
  .we-thinking-reset-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border-radius: 999px !important;
  }
  .we-thinking-slider-wrap {
    position: relative;
  }
  .we-thinking-slider-wrap.is-locked .we-picker__slider {
    opacity: 0.42;
    pointer-events: none;
  }
  .we-thinking-slider-wrap.is-locked .we-picker__ctl-label {
    color: var(--we-pmx-ink) !important;
    opacity: 0.92;
  }
  .we-thinking-slider-wrap.is-locked .we-picker__value,
  .we-thinking-slider-wrap.is-locked .we-picker__value-input {
    visibility: hidden;
  }
  .we-thinking-slider-lock {
    position: absolute;
    right: 0;
    top: 50%;
    transform: translateY(-50%);
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    font-weight: 600;
    color: var(--we-pmx-ink-2);
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
  .we-thinking-crisp-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 36px;
  }
  .we-thinking-crisp-row .we-picker__ctl-text {
    flex: 1 1 auto;
    min-width: 0;
  }
  .we-thinking-crisp-row.is-locked .we-picker__hint {
    opacity: 0.85;
  }
  .we-thinking-footer {
    justify-content: flex-end;
  }
  .we-thinking-footer > .we-picker__hint {
    margin-right: auto;
  }
  .we-thinking-reset-btn {
    margin-left: auto;
    height: 30px;
    padding: 0 13px;
    font-size: 12px;
    font-weight: 600;
  }
  .we-thinking-upload-btn,
  .we-thinking-next-quote {
    height: 28px;
    padding: 0 12px;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
  .we-thinking-preview-row.is-official {
    min-height: 34px;
  }
  .we-thinking-official-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--we-accent, #4f8cff);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--we-accent, #4f8cff) 24%, transparent);
    flex: none;
  }
  .we-thinking-official-tag {
    margin-left: auto;
    height: 24px;
    padding: 0 9px;
    border-radius: 999px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-1);
    color: var(--we-pmx-ink-3);
    font-size: 11px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    flex: none;
  }
  /* Global Visual Alignment & Consistent Sizing across QuickPanel & Settings */
  .we-qp .we-picker__section-head,
  .we-picker .we-picker__section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    min-height: 26px;
  }
  .we-qp .we-picker__section-label,
  .we-picker .we-picker__section-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 13.5px;
    line-height: 1.3;
  }
  .we-qp .we-picker__ctl,
  .we-picker .we-picker__ctl {
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .we-pmx-zone-card.is-off {
    opacity: 0.82;
  }
  .we-pmx-zone-dot.is-off {
    background: transparent;
    border: 1.5px solid var(--we-pmx-ink-3);
    opacity: 0.5;
  }
  .we-lock-switch {
    position: relative;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    padding: 0 2px;
    width: 34px;
    height: 18px;
    border-radius: 999px;
    corner-shape: round;
    border: 1px solid rgba(239, 68, 68, 0.46);
    background-color: rgba(239, 68, 68, 0.16);
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.32);
    cursor: not-allowed;
    flex: none;
  }
  .we-lock-switch-knob {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    corner-shape: round;
    background-color: #ffffff;
    color: #dc2626;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 9.5px;
    font-weight: 900;
    line-height: 1;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.92);
    flex: none;
  }
  /* Beta Inner-Corner Locked Legacy Section (100% Same Layout Structure as Unlocked, Uniform Red-X Lock) */
  .we-beta-legacy-status {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 20px;
    padding: 0 8px 0 4px;
    border-radius: 999px;
    border: 1px solid rgba(220, 38, 38, 0.34);
    background: rgba(239, 68, 68, 0.1);
    color: #b91c1c;
    font-size: 10.5px;
    font-weight: 600;
    white-space: nowrap;
  }
  body[data-ds-dark-theme] .we-beta-legacy-status {
    border-color: rgba(239, 68, 68, 0.4);
    background: rgba(239, 68, 68, 0.14);
    color: #fca5a5;
  }
  .we-picker__section.is-beta-locked .we-pmx-subgroup,
  .we-picker__section.is-beta-locked .we-picker__ctl,
  .we-picker__section.is-beta-locked .we-picker__adv-fold,
  .we-picker__section.is-beta-locked .we-pmx-zone-card,
  .we-picker__section.is-beta-locked .we-glass-sliders-grid,
  .we-picker__section.is-beta-locked .we-swatch-row {
    pointer-events: none;
  }
  .we-picker__section.is-beta-locked .we-picker__btn,
  .we-picker__section.is-beta-locked .we-pmx-zone-seg-btn,
  .we-picker__section.is-beta-locked .we-pmx-zone-tab,
  .we-picker__section.is-beta-locked .we-pmx-zones-expand-btn {
    border-color: rgba(239, 68, 68, 0.34) !important;
    background: rgba(239, 68, 68, 0.08) !important;
    color: var(--we-pmx-ink-3) !important;
    box-shadow: none !important;
    cursor: not-allowed !important;
  }
  .we-picker__section.is-beta-locked .we-picker__rate--active::before,
  .we-picker__section.is-beta-locked .we-pmx-zone-seg-btn.is-active::before,
  .we-picker__section.is-beta-locked .we-picker__swatch-custom::before {
    content: "×";
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 12px;
    height: 12px;
    margin-right: 4px;
    border-radius: 50%;
    background: #ef4444;
    color: #ffffff;
    font-size: 9px;
    font-weight: 800;
    line-height: 1;
    flex: none;
  }
  .we-picker__section.is-beta-locked .we-pmx-zone-dot.is-custom {
    background: rgba(239, 68, 68, 0.65);
    box-shadow: none;
  }
  .we-picker__section.is-beta-locked .we-picker__switch-track {
    border-color: rgba(239, 68, 68, 0.44) !important;
    background: rgba(239, 68, 68, 0.14) !important;
  }
  .we-picker__section.is-beta-locked .we-picker__switch-thumb::after {
    content: "×";
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #dc2626;
    font-size: 9.5px;
    font-weight: 900;
    line-height: 1;
  }
  .we-picker__section.is-beta-locked .we-picker__ctl-label,
  .we-picker__section.is-beta-locked .we-pmx-zone-name {
    color: var(--we-pmx-ink-3);
  }
  .we-picker__section.is-beta-locked .we-picker__slider {
    opacity: 0.42;
    pointer-events: none;
  }
  .we-picker__section.is-beta-locked .we-picker__value {
    border: 1px solid rgba(239, 68, 68, 0.36);
    background: rgba(239, 68, 68, 0.1) !important;
    color: var(--we-pmx-ink-3) !important;
  }
  .we-picker__section.is-beta-locked .we-picker__value::before {
    content: "×";
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 12px;
    height: 12px;
    margin-right: 4px;
    border-radius: 50%;
    background: #ef4444;
    color: #ffffff;
    font-size: 9px;
    font-weight: 800;
    line-height: 1;
    flex: none;
  }
  .we-picker__section.is-beta-locked .we-picker__swatch-custom,
  .we-picker__section.is-beta-locked .we-picker__swatch--auto {
    border-color: rgba(239, 68, 68, 0.36) !important;
    background: rgba(239, 68, 68, 0.08) !important;
    color: var(--we-pmx-ink-3) !important;
    pointer-events: none;
  }
  /* Beta New Global Glass Preset Card (1:1 Prismux 5-state bar + Accent & Glass Tint rows) */
  .we-beta-preset-seg {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 3px;
    padding: 3px;
    border-radius: 999px;
    border: 1px solid var(--we-pmx-tabs-border);
    background: var(--we-pmx-tabs-bg);
    box-shadow: inset 0 1px 0 var(--we-pmx-rim-top);
    width: 100%;
    box-sizing: border-box;
  }
  .we-beta-preset-btn {
    height: 24px;
    padding: 0 6px;
    border-radius: 999px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--we-pmx-tab-ink);
    font: inherit;
    font-size: 11.5px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease, box-shadow 140ms ease;
  }
  .we-beta-preset-btn:hover {
    color: var(--we-pmx-ink);
    background: var(--we-pmx-surface-1);
  }
  .we-beta-preset-btn.is-active {
    background: var(--we-pmx-pill-bg);
    border-color: var(--we-pmx-pill-border);
    color: var(--we-pmx-pill-ink);
    font-weight: 650;
    box-shadow: var(--we-pmx-pill-shadow);
  }
  .we-beta-custom-sliders {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 7px 9px;
    border-radius: 9px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-1);
  }
  .we-beta-color-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding-top: 6px;
    border-top: 1px solid var(--we-pmx-border);
  }
  .we-beta-color-row.is-base-locked {
    padding: 6px 8px;
    border-radius: 8px;
    border: 1px solid rgba(239, 68, 68, 0.45);
    background: rgba(239, 68, 68, 0.06);
  }
  .we-beta-color-row.is-base-locked .we-beta-color-controls {
    opacity: 0.42;
    pointer-events: none;
  }
  .we-beta-color-label-wrap {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .we-beta-lock-badge {
    font-size: 11px;
    line-height: 1.2;
    color: #ef4444;
    font-weight: 500;
  }
  .we-beta-color-controls {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .we-beta-accent-dots {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .we-beta-dot-btn {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 1.5px solid rgba(128, 128, 128, 0.36);
    padding: 0;
    cursor: pointer;
    flex: none;
    transition: transform 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
  }
  .we-beta-dot-btn:hover {
    transform: scale(1.12);
    border-color: var(--we-pmx-ink);
  }
  .we-beta-dot-btn.is-active {
    border-color: #ffffff;
    box-shadow: 0 0 0 2px var(--we-accent, #4f8cff);
  }
  .we-beta-sep-btn {
    height: 24px !important;
    min-height: 24px !important;
    padding: 0 9px !important;
    border-radius: 999px !important;
    font-size: 11px !important;
    font-weight: 600;
  }
  .we-beta-sep-btn.is-active {
    background: var(--we-pmx-pill-bg) !important;
    border-color: var(--we-pmx-pill-border) !important;
    color: var(--we-pmx-pill-ink) !important;
  }
  .we-beta-cutout-note {
    padding: 6px 9px;
    border-radius: 8px;
    border: 1px solid var(--we-pmx-badge-border);
    background: var(--we-pmx-badge-bg);
    color: var(--we-pmx-badge-ink);
    font-size: 11px;
    line-height: 1.45;
  }
  /* Flat Compact List for Conversation & Advanced Compatibility Rows */
  .we-pmx-flat-list {
    display: flex;
    flex-direction: column;
    width: 100%;
  }
  .we-pmx-flat-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 5px 2px;
    border-bottom: 0;
  }
  .we-pmx-flat-row:last-child {
    border-bottom: 0;
    padding-bottom: 2px;
  }
  .we-pmx-flat-row.is-stack {
    flex-direction: column;
    align-items: stretch;
    gap: 5px;
  }
  .we-pmx-flat-row > .we-picker__ctl {
    width: 100%;
    min-height: 24px;
  }
  .we-pmx-flat-row > .we-picker__text {
    width: 100%;
    box-sizing: border-box;
  }
  .we-pmx-flat-row > .we-picker__surface-policy {
    width: 100%;
  }
  /* 直接放在扁平高级行里的滑杆与普通 SliderRow 同宽；否则 flex 子项只按固有宽度收缩，
     分段版「设置窗遮罩浓度」会比其他滑杆短一截且不贴齐右缘。 */
  .we-pmx-flat-row > .we-picker__slider-row {
    width: 100%;
    min-width: 0;
  }
  /* 1:1 Prismux Workbench Per-Zone Glass (Default Follow -> Click Custom, Zero Redundant Switches) */
  .we-pmx-zones-wrap {
    gap: 8px;
  }
  .we-pmx-zones-top,
  .we-pmx-zones-more-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .we-pmx-zones-more-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
  }
  .we-pmx-zones-status,
  .we-pmx-zones-expand-btn {
    height: 24px;
    padding: 0 10px;
    border-radius: 999px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-1);
    color: var(--we-pmx-ink-2);
    font-size: 11px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .we-pmx-zones-expand-btn {
    cursor: pointer;
    transition: border-color 140ms ease, color 140ms ease, background-color 140ms ease;
  }
  .we-pmx-zones-expand-btn:hover {
    border-color: var(--we-pmx-pill-border);
    color: var(--we-pmx-ink);
    background: var(--we-pmx-surface-3);
  }
  .we-pmx-zones-status.is-custom {
    border-color: var(--we-pmx-badge-border);
    background: var(--we-pmx-badge-bg);
    color: var(--we-pmx-badge-ink);
  }
  .we-pmx-zones-more-head {
    padding-top: 8px;
    border-top: 1px solid var(--we-pmx-border);
  }
  /* 内圆模式整块隐藏工作台分区后，.we-pmx-zones-more-head 成为外层分组的首个子项：
     它的 border-top 原本只负责分隔上方工作台卡片，此时会与父级 .we-pmx-subgroup 的顶边
     叠成双线。沿用 .we-picker__section-head + .we-pmx-subgroup / typography :first-child 的口径：
     只隐藏首项自己的上边线与上内距，保留父级的分组间分割线。 */
  .we-pmx-subgroup > .we-pmx-zones-more-head:first-child {
    padding-top: 0;
    border-top: 0;
  }
  .we-pmx-zones-more-lbl {
    font-size: 11px;
    font-weight: 650;
    color: var(--we-pmx-ink-3);
  }
  .we-pmx-zones-grid {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
  }
  .we-pmx-zones-grid.is-compact {
    gap: 4px;
  }
  /* 单区导航：一行一个分组 —— 组名靠左、该组的面靠右（对齐用户的“三行”草图）。 */
  .we-pmx-zone-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }
  .we-pmx-zone-row-label {
    flex: 0 0 auto;
    font-size: 11px;
    font-weight: 650;
    color: var(--we-pmx-ink-3);
  }
  .we-pmx-zone-row-tabs {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }
  .we-pmx-zones-grid.is-compact .we-pmx-zone-row-tabs {
    gap: 4px;
  }
  .we-pmx-zone-tab {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 24px;
    padding: 0 9px;
    border-radius: 999px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-1);
    color: var(--we-pmx-ink-2);
    font-size: 11.5px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease, box-shadow 140ms ease;
  }
  .we-pmx-zone-tab:hover {
    background: var(--we-pmx-surface-3);
    color: var(--we-pmx-ink);
  }
  .we-pmx-zone-tab.is-active {
    background: var(--we-pmx-pill-bg);
    border-color: var(--we-pmx-pill-border);
    color: var(--we-pmx-pill-ink);
    font-weight: 600;
    box-shadow: var(--we-pmx-pill-shadow);
  }
  .we-pmx-zone-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 5px 2px;
    border: 0;
    border-bottom: 0;
    border-radius: 0;
    background: transparent;
  }
  .we-pmx-zone-card:last-child {
    border-bottom: 0;
    padding-bottom: 2px;
  }
  .we-pmx-zone-card.is-custom {
    border-bottom: 0;
  }
  .we-pmx-zone-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  .we-pmx-zone-meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 120px;
  }
  .we-pmx-zone-name {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 650;
    color: var(--we-pmx-ink);
  }
  .we-pmx-zone-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--we-pmx-ink-3);
    opacity: 0.55;
    flex: none;
  }
  .we-pmx-zone-dot.is-custom {
    background: var(--we-accent, #4f8cff);
    opacity: 1;
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--we-accent, #4f8cff) 32%, transparent);
  }
  .we-pmx-zone-summary {
    font-size: 11.5px;
    color: var(--we-pmx-ink-3);
    font-variant-numeric: tabular-nums;
  }
  .we-pmx-zone-seg {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 3px;
    border-radius: 999px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-tabs-bg);
    flex: none;
  }
  .we-pmx-zone-seg-btn {
    height: 24px;
    padding: 0 11px;
    border-radius: 999px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--we-pmx-tab-ink);
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
  }
  .we-pmx-zone-seg-btn.is-active {
    background: var(--we-pmx-pill-bg);
    border-color: var(--we-pmx-pill-border);
    color: var(--we-pmx-pill-ink);
    box-shadow: var(--we-pmx-pill-shadow);
  }
  .we-pmx-zone-body {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px;
    border-radius: 8px;
    border: 1px solid var(--we-pmx-border);
    background: var(--we-pmx-surface-1);
  }
  /* Compact Density Tuning — Flatten Cards, Buttons, Pills & Controls Across Panel & Settings */
  .we-qp .we-qp__section,
  .we-qp .we-picker__section {
    padding: 8px 10px;
    border-radius: 10px;
    gap: 6px;
  }
  .we-picker .we-picker__section {
    padding: 10px 12px;
    border-radius: 12px;
    gap: 7px;
  }
  .we-qp .we-picker__section-head,
  .we-picker .we-picker__section-head {
    min-height: 22px;
  }
  .we-qp .we-picker__section-label,
  .we-picker .we-picker__section-label {
    font-size: 12.5px;
  }
  .we-pmx-subtabs {
    padding: 2px;
    border-radius: 9px;
  }
  .we-pmx-subtab {
    height: 26px;
    font-size: 11.5px;
    border-radius: 7px;
  }
  .we-pmx-status-pill {
    height: 20px;
    padding: 0 8px;
    font-size: 10.5px;
  }
  .we-pmx-subgroup {
    padding: 8px 0 0;
    border: 0;
    border-top: 1px solid var(--we-pmx-border);
    border-radius: 0;
    background: transparent;
    gap: 5px;
  }
  .we-picker__section-head + .we-pmx-subgroup {
    padding-top: 0;
    border-top: 0;
  }
  .we-pmx-subgroup-title {
    font-size: 11px;
  }
  .we-pmx-appearance-hub .we-swatch-row {
    padding: 6px 2px;
    gap: 8px;
  }
  .we-pmx-appearance-hub .we-picker__swatch-custom,
  .we-typo-pill {
    height: 24px !important;
    min-width: 72px;
    padding: 0 9px 0 6px !important;
    gap: 5px;
  }
  .we-pmx-appearance-hub .we-picker__swatch--auto,
  .we-typo-clear {
    height: 24px !important;
    min-width: 38px;
    padding: 0 8px !important;
    font-size: 11px !important;
    border-radius: 7px !important;
  }
  .we-swatch-pill-dot,
  .we-typo-dot {
    width: 12px !important;
    height: 12px !important;
    border-radius: 4px !important;
  }
  .we-pmx-appearance-hub .we-picker__swatch-custom .we-swatch-pill-hex,
  .we-typo-pill .we-swatch-pill-hex {
    font-size: 11px;
  }
  .we-thinking-preview-wrap {
    padding: 6px 10px;
    border-radius: 9px;
  }
  .we-thinking-dropzone {
    padding: 7px 10px;
    border-radius: 9px;
    gap: 8px;
  }
  .we-thinking-dropzone-title { font-size: 12px; }
  .we-thinking-dropzone-hint { font-size: 11px; }
  .we-thinking-seg {
    padding: 2px;
    gap: 2px;
  }
  .we-thinking-seg-btn {
    height: 22px;
    padding: 0 9px;
    font-size: 11px;
    gap: 4px;
  }
  .we-thinking-upload-btn,
  .we-thinking-next-quote {
    height: 24px;
    padding: 0 10px;
    border-radius: 7px;
    font-size: 11px;
  }
  .we-lock-x {
    width: 13px;
    height: 13px;
    font-size: 10px;
  }
  .we-thinking-crisp-row {
    min-height: 26px;
  }
  .we-lock-switch {
    width: 34px;
    height: 18px;
    padding: 0 2px;
  }
  .we-lock-switch-knob {
    width: 14px;
    height: 14px;
    font-size: 9.5px;
  }
  .we-pmx-zone-card {
    padding: 5px 2px;
    border-radius: 0;
    gap: 5px;
  }
  .we-pmx-zone-name { font-size: 12px; }
  .we-pmx-zone-summary { font-size: 11px; }
  .we-pmx-zone-tab {
    height: 23px;
    padding: 0 9px;
    border-radius: 999px;
    font-size: 11px;
  }
  .we-pmx-zone-seg {
    padding: 2px;
  }
  .we-pmx-zone-seg-btn {
    height: 21px;
    padding: 0 8px;
    font-size: 11px;
  }
  .we-qp .we-picker__btn,
  .we-picker .we-picker__btn {
    min-height: 24px;
    padding-top: 3px;
    padding-bottom: 3px;
    font-size: 11.5px;
  }
  .we-qp .we-picker__ctl-label,
  .we-picker .we-picker__ctl-label {
    font-size: 12px;
  }
  .we-qp .we-picker__hint,
  .we-picker .we-picker__hint {
    font-size: 11px;
  }
  .we-qp .we-tabs,
  .we-picker .we-tabs {
    padding: 2px;
    border-radius: 9px;
  }
  .we-qp .we-tabs__tab,
  .we-picker .we-tabs__tab {
    height: 25px;
    font-size: 11.5px;
    border-radius: 7px;
  }
  /* Full-App Compactness: Current Bar, Library Toolbar, Switches, Playback Rates, Typography & Footer */
  .we-qp .we-qp__current {
    padding: 7px 9px;
    gap: 8px;
    border-radius: 10px;
  }
  .we-qp .we-qp__thumb {
    width: 34px;
    height: 34px;
  }
  .we-qp .we-qp__title {
    font-size: 12.5px;
    line-height: 1.3;
  }
  .we-qp .we-qp__meta {
    font-size: 11px;
    line-height: 1.3;
  }
  .we-qp .we-qp__current-actions {
    gap: 5px;
  }
  .we-qp .we-qp__current-actions .we-picker__btn {
    height: 24px;
    padding: 0 9px;
    font-size: 11.5px;
    border-radius: 7px;
  }
  .we-qp .we-qp__library {
    padding: 8px;
    border-radius: 10px;
  }
  .we-qp .we-qp__viewbar {
    gap: 6px;
  }
  .we-qp .we-qp__search,
  .we-qp .we-qp__rating-btn,
  .we-qp .we-picker__text,
  .we-qp .we-picker__select,
  .we-picker .we-picker__text,
  .we-picker .we-picker__select {
    height: 26px;
    min-height: 26px;
    padding: 0 8px;
    font-size: 11.5px;
    border-radius: 7px;
  }
  .we-qp .we-picker__rate,
  .we-picker .we-picker__rate {
    height: 24px;
    min-height: 24px;
    padding: 0 8px;
    font-size: 11.5px;
    border-radius: 7px;
  }
  .we-qp .we-picker__seg,
  .we-picker .we-picker__seg {
    gap: 4px;
  }
  .we-qp .we-picker__value,
  .we-picker .we-picker__value {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    height: 22px;
    min-height: 22px;
    line-height: 1;
    padding: 0 7px;
    font-size: 11px;
    border-radius: 6px;
  }
  .we-qp .we-picker__value-input,
  .we-picker .we-picker__value-input {
    height: 100%;
    line-height: 1;
    font-size: 11px;
  }
  .we-qp .we-picker__switch-track,
  .we-picker .we-picker__switch-track {
    width: 34px;
    height: 18px;
  }
  .we-qp .we-picker__switch-thumb,
  .we-picker .we-picker__switch-thumb {
    width: 14px;
    height: 14px;
  }
  .we-qp .we-picker__switch[aria-checked='true'] .we-picker__switch-track .we-picker__switch-thumb,
  .we-picker .we-picker__switch[aria-checked='true'] .we-picker__switch-track .we-picker__switch-thumb {
    transform: translateX(16px);
  }
  .we-qp .we-picker__ctl,
  .we-picker .we-picker__ctl {
    min-height: 26px;
    gap: 8px;
  }
  .we-qp .we-picker__adv-fold,
  .we-picker .we-picker__adv-fold {
    margin-top: 2px;
    padding-top: 6px;
    border: 0 !important;
    border-top: 1px solid var(--we-pmx-border) !important;
    background: transparent !important;
    box-shadow: none !important;
  }
  /* 暂停条件折叠：总开关与「暂停条件」之间不画分割线（默认 adv-fold 的顶部边框在这里摘掉）；
     暂停组与其它条件（降模糊等）的分隔由折叠之后的 .we-picker__subdivider 承担。 */
  .we-qp .we-picker__adv-fold.we-picker__adv-fold--no-topline,
  .we-picker .we-picker__adv-fold.we-picker__adv-fold--no-topline {
    margin-top: 0;
    padding-top: 0;
    border-top: 0 !important;
  }
  .we-qp .we-picker__adv-fold > summary,
  .we-picker .we-picker__adv-fold > summary {
    min-height: 24px;
    padding: 3px 6px;
    font-size: 11.5px;
    font-weight: 600;
    border-radius: 7px;
    border: 0 !important;
    background: transparent !important;
    box-shadow: none !important;
    outline: none;
    color: var(--we-pmx-ink-2);
  }
  .we-qp .we-picker__adv-fold > summary:hover,
  .we-picker .we-picker__adv-fold > summary:hover {
    background: var(--we-pmx-surface-1) !important;
    color: var(--we-pmx-ink);
  }
  .we-qp .we-picker__adv-fold-body,
  .we-picker .we-picker__adv-fold-body {
    gap: 7px;
    padding: 6px 2px 2px;
  }
  .we-uicolor-preview,
  .we-typo-preview {
    padding: 8px 10px;
    border-radius: 10px;
    gap: 6px;
  }
  .we-glass-preview {
    padding: 5px;
    border-radius: 9px;
  }
  .we-typo-color-row {
    padding: 6px 0;
  }
  .we-typo-color-lbl { font-size: 12px; }
  .we-typo-color-sub { font-size: 11px; }
  .we-theme-base-pill {
    padding: 6px 8px;
    border-radius: 9px;
    gap: 7px;
    font-size: 11.5px;
  }
  .we-theme-base-swatch {
    width: 30px;
    height: 18px;
    border-radius: 5px;
  }
  .we-qp .we-qp__foot {
    padding-top: 6px;
  }
  .we-qp .we-qp__foot-actions {
    gap: 6px;
  }
  .we-qp .we-qp__importbtn,
  .we-qp .we-qp__settingsbtn {
    height: 26px;
    min-height: 26px;
    padding: 0 10px;
    font-size: 11.5px;
    border-radius: 8px;
  }
  /* -- 9. 原生「外观」行注记 + 窄红框红叉禁点锁定 --------------------------------
     选择器认结构不认哈希类名：slot outlet [data-slot="settings.general.item"] 下、
     直接含三个 button[aria-pressed] 的那一行就是 AppearanceRow。
     伪元素挂在行根上 ⇒ React 重渲染 / 面板重开都自动保留，无需 MutationObserver；
     文案走 CSS 变量（glass-theme.js 用 weT 写入，语言切换时重写），变量缺席时回退英文。
     三枚原生主题卡统一窄红边框 + 右上角红叉圆标 + pointer-events:none 锁死点击（无 opacity<1 合成违例）。 */
  [data-slot="settings.general.item"] div:has(> div > button[aria-pressed]) {
    position: relative;
  }
  [data-slot="settings.general.item"] div:has(> div > button[aria-pressed])::after {
    content: var(--we-theme-takeover-hint, "Managed by DSH Wallpaper Engine");
    position: absolute;
    top: 16px;
    right: 0;
    max-width: 55%;
    color: var(--dsw-alias-label-tertiary);
    font-size: 12px;
    line-height: 22px;
    text-align: right;
    /* 提示是一行短句：禁止换行，避免末尾单字「改」被挤到第二行压住下方分隔线；
       极端窄面板下按 max-width 省略，而不是折行或压到左侧标题上。 */
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
  }
  [data-slot="settings.general.item"] div:has(> div > button[aria-pressed]) > div:has(> button[aria-pressed]) {
    cursor: not-allowed !important;
  }
  [data-slot="settings.general.item"] div:has(> div > button[aria-pressed]) > div > button[aria-pressed] {
    position: relative !important;
    border: 1px solid rgba(239, 68, 68, 0.56) !important;
    background-color: rgba(239, 68, 68, 0.06) !important;
    color: var(--we-pmx-ink-3, rgba(148, 163, 184, 0.78)) !important;
    box-shadow: inset 0 0 0 1px rgba(239, 68, 68, 0.14) !important;
    pointer-events: none !important;
    cursor: not-allowed !important;
    user-select: none !important;
  }
  [data-slot="settings.general.item"] div:has(> div > button[aria-pressed]) > div > button[aria-pressed]::after {
    content: "×";
    position: absolute;
    top: 7px;
    right: 7px;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: #ef4444;
    color: #ffffff;
    font-size: 11px;
    font-weight: 800;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    pointer-events: none;
  }
  @media (max-width: 560px) {
    [data-slot="settings.general.item"] div:has(> div > button[aria-pressed])::after {
      display: none;
    }
  }
  /* -- 10. Remove UI Color Row Dividers & Keep Minimal ~5px Trim on Sidebar Glass Tab (Scrolling Enabled) -- */
  .we-uicolor-card .we-uicolor-rows {
    border-top: 0;
    padding-top: 0;
    gap: 4px;
  }
  .we-uicolor-card .we-swatch-row {
    border-bottom: 0 !important;
    padding: 5px 2px;
  }
  /* Minimal ~5px vertical trim ONLY on Glass sub-tab in sidebar */
  .we-qp .we-pmx-appearance-hub[data-we-appearance-subtab="glass"] {
    gap: 8px;
  }
  .we-qp .we-pmx-appearance-hub[data-we-appearance-subtab="glass"] .we-picker__section {
    padding: 7px 10px;
  }
`;
