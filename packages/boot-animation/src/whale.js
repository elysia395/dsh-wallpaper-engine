/**
 * 用官方图集的亮度裁出字符蒙版，边缘水花按半径着色。每次播放只准备一种配色，
 * 多个显示帧落在同一张鲸跃帧上时复用离屏画布，倒影也直接采样这张画布。
 */
// 原始图集的红通道是点半径，绿通道是亮度。只在图集换帧时更新文字蒙版。
const FRAMES = 137,
  FW = 192,
  FH = 108;
function createBreach(img, k) {
  const CELL = 8,
    AW = FW * CELL,
    AH = FH * CELL;
  const matte = surface(FW, FH),
    shadeMask = surface(FW, FH),
    dark = shadeMask.createImageData(FW, FH),
    mask = matte.createImageData(FW, FH),
    whaleInk = surface(AW, AH),
    glyphs = surface(AW, AH);
  const inkColors = [
    ["#003b85", "#002455", "#15448b", "#103779", "#12356a", "#39598d"],
    ["#046256", "#03342e", "#96ffcf", "#e1ffee", "#7bffda", "#24eba9"],
    ["#0e1237", "#121240", "#252354", "#130f3e", "#432252", "#4a2b61"],
    ["#6946f9", "#2f40ac", "#ffe4a3", "#fff6e5", "#b9ccff", "#e795ff"],
  ];
  let painted = -1;
  if (img.naturalWidth !== FW * 12 || img.naturalHeight !== FH * 12) throw new Error("鲸跃图集尺寸不匹配");
  const src = surface(img.naturalWidth, img.naturalHeight);
  src.drawImage(img, 0, 0);
  const pixels = src.getImageData(0, 0, img.naturalWidth, img.naturalHeight).data;
  src.canvas.width = src.canvas.height = 0;
  function fillLetters() {
    const g = glyphs,
      r = rng(205),
      ink = inkColors[k];
    g.clearRect(0, 0, AW, AH);
    const shade = vertical(g, 0, AH, 0, ink[0], 0.46, ink[1], 1, ink[0]);
    g.fillStyle = shade;
    g.globalAlpha = [0.58, 0.29, 0.96, 0.33][k];
    g.fillRect(0, 0, AW, AH);
    g.globalAlpha = 1;
    const size = [11, 14, 11.5, 11][k];
    g.font = "bold " + size + "px Consolas,monospace";
    g.textBaseline = "middle";
    g.fillStyle = across(g, 370, 1220, 0, ink[2], 0.25, ink[3], 0.56, ink[4], 0.97, ink[5]);
    for (let y = 1; y < AH; y += size * 1.04) {
      for (let x = -r() * 120; x < AW;) {
        const str = BOOT_PHRASES[floor(r() * BOOT_PHRASES.length)];
        g.globalAlpha = 0.66 + r() * 0.34;
        g.fillText(str, x, y);
        x += g.measureText(str).width + size * 0.67;
      }
    }
    g.globalAlpha = 1;
  }
  fillLetters();
  function whaleFrame(index) {
    const id = index;
    if (painted === id) return whaleInk.canvas;

    const g = whaleInk,
      offset = ((index % 12) * FW + floor(index / 12) * FH * FW * 12) * 4,
      pitch = FW * 12 * 4;
    g.clearRect(0, 0, AW, AH);
    const factor = [1.72, 1.94, 2.7, 1.55][k];
    for (let y = 0; y < FH; y++) {
      let ptr = offset + y * pitch;
      for (let x = 0; x < FW; x++, ptr += 4) {
        const v = pixels[ptr + 1] / 255,
          water = smooth(54, 80, y);
        const level = v * (factor - water * (factor - 0.83));
        const o = (y * FW + x) * 4;
        mask.data[o + 3] = 255 * level;
        if (k === 3) {
          dark.data[o] = 4;
          dark.data[o + 1] = 12;
          dark.data[o + 2] = 36;
          dark.data[o + 3] = 242 * smooth(0.14, 0.45, v) * (1 - smooth(44, 73, y));
        }
      }
    }
    matte.putImageData(mask, 0, 0);
    if (k === 3) shadeMask.putImageData(dark, 0, 0);
    g.drawImage(glyphs.canvas, 0, 0);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(matte.canvas, 0, 0, AW, AH);
    g.globalCompositeOperation = "source-over";
    const accent = inkColors[k],
      bright = k === 0 ? "#003673" : k === 2 ? "#ffdf9d" : k === 1 ? "#cdffed" : "#fbfcff";
    for (let y = 1; y < FH - 1; y++) {
      let ptr = offset + y * pitch;
      for (let x = 0; x < FW; x++, ptr += 4) {
        const a = pixels[ptr + 1] / 255;
        if (a < 0.03) continue;
        const radius = pixels[ptr] / 255,
          incoming = pixels[ptr - pitch + 1] / 255,
          edge = sat((a - incoming) * 2.3);
        const xx = (x + 0.5) * CELL,
          yy = (y + 0.5) * CELL,
          pick = (x * 173 + y * 71 + x * y * 13) % 101;
        if (k === 1) {
          if (edge > 0.5 && a > 0.38) {
            g.fillStyle = "#c0ffec";
            g.globalAlpha = edge * 0.8;
            g.fillRect(xx - 3, yy - 3, 6, 2);
          }
          continue;
        }
        const splash = (y > 46 && a < 0.42) || (pick % 5 === 0 && a < 0.36);
        g.fillStyle = pick % 4 === 1 ? accent[5] : accent[2];
        g.globalAlpha = sat(a * (splash ? 1.25 : k === 3 ? 1.28 : k === 2 ? 0.39 : 0.55));
        g.beginPath();
        g.arc(xx, yy, CELL * radius * (k === 3 ? 0.81 : 0.71), 0, TAU);
        g.fill();
        if (edge > 0.28 && a > 0.26) {
          g.fillStyle = bright;
          g.globalAlpha = edge * (k === 2 ? 0.95 : 0.89);
          g.beginPath();
          g.arc(xx, yy - 2.2, 1.15 + radius * 3.0, 0, TAU);
          g.fill();
        }
        if (k === 3 && pick < 4 && a > 0.4) {
          g.globalAlpha = 0.93;
          star(g, xx, yy, 6 + 4 * edge, "#fff2b2", 1, 1.3);
        }
      }
    }
    g.globalAlpha = 1;
    painted = id;
    return g.canvas;
  }
  // 所有样式共用一条完整鲸跃轨迹，按各自的片长映射到同一组帧。
  return function breach(s, t, x, water, span, reflection = 0) {
    const { g } = s;
    const f = min(FRAMES - 1, floor(t * FRAMES));
    if (f < 3 || f > 125) return;
    const src = whaleFrame(f),
      step = span / FW,
      y = water - 77 * step,
      h = FH * step,
      left = x - span * 0.5;
    const alpha = pulse(t, 0.02, 0.1, 0.69, 0.84);
    g.save();
    g.globalAlpha *= alpha;
    if (reflection) {
      g.save();
      g.globalAlpha *= reflection;
      g.translate(x, water);
      g.scale(1, -0.36);
      for (let i = 0; i < 76; i += 2) {
        const sy = 75 - i,
          dy = (sy - 77) * step;
        g.drawImage(
          src,
          0,
          sy * CELL,
          AW,
          2 * CELL,
          -span * 0.5 + sin(i * 4.67 + t * 47) * (2 + i * 0.28),
          dy,
          span,
          1.65 * step,
        );
      }
      g.restore();
    }
    if (k === 3) g.drawImage(shadeMask.canvas, left, y, span, h);
    g.drawImage(src, left, y, span, h);
    g.restore();
  };
}
