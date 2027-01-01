/**
 * 单次播放独占一组画布和鲸跃缓存。片尾将标志收向左上角并淡出，让真实 DSH 页面接手。
 * 限制后台画布的像素总数，避免超宽屏、高缩放和窗口最小化时产生过大的纹理。
 */
function createBootRenderer(canvas, k, image) {
  const [paintSky, draw] = [
    [paperSky, drawPaper],
    [terminalSky, drawTerminal],
    [duskSky, drawSunset],
    [orbitSky, drawStars],
  ][k];
  const s = {
    canvas,
    k,
    draw,
    specks: createSpecks(),
    breach: createBreach(image, k),
    hand: k === 0 ? createSignature() : null,
    ...createBootLogo(),
    ...(k === 1 ? {} : createClouds()),
  };
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("无法创建开机动画画布");
  function resize() {
    const width = max(1, window.innerWidth),
      height = max(1, window.innerHeight);
    const ratio = min(window.devicePixelRatio || 1, Math.sqrt(2073600 / (width * height)));
    const w = (canvas.width = max(1, Math.round(min(width, height * 4) * ratio)));
    const h = (canvas.height = max(1, Math.round(min(height, width * 3) * ratio)));
    const scale = min(w / 1110, h / 720),
      X = w / (scale * 2),
      Y = h / (scale * 2);
    const bg = surface(w, h);
    bg.setTransform(scale, 0, 0, scale, w / 2, h / 2 - 360 * scale);
    Object.assign(s, { w, h, g: bg, scale, X, T: 360 - Y, B: 360 + Y, bg });
    paintSky(s);
    s.g = context;
  }
  resize();
  return { resize, draw: (t) => renderBootFrame(s, t) };
}
function finish(s, t) {
  if (t < 0.584) return;
  const { g, k, X, T, B } = s;
  const ground = ["#f5f4ee", "#031612", "#21142f", "#100b27"][k];
  const accent = ["#133866", "#8efcc7", "#ffd38c", "#efc6fe"][k];
  const dark = k !== 0,
    ink = dark ? "#f5faff" : "#112a50";
  const release = smooth(0.885, 1, t),
    title = smooth(k === 0 ? 0.735 : 0.67, k === 0 ? 0.819 : 0.78, t);
  const veil = smooth(k === 0 ? 0.68 : 0.595, k === 0 ? 0.791 : 0.759, t);
  g.save();
  g.globalAlpha = veil * [0.99, 0.94, 0.91, 0.83][k];
  g.fillStyle = ground;
  g.fillRect(-X, T, 2 * X, B - T);
  g.restore();
  if (t < 0.984) {
    const flash = pulse(t, 0.625, 0.731, 0.742, 0.89);
    const collect = smooth(0.58, 0.777, t);
    const direction = k === 0 || k === 1 ? 1 : 0;
    for (let i = 0; i < 254; i++) {
      const [a, b, c, d, e, f] = s.specks[i + 488],
        p = sat(collect * 1.25 - a * 0.22);
      const startX = direction ? (b - 0.5) * 510 : k === 3 ? (b - 0.5) * 820 : (b - 0.5) * 720 - 50;
      const x = mix(startX, (e - 0.5) * 405, p) + sin(p * PI) * (c - 0.5) * 85;
      const y =
        mix(
          k === 0 ? mix(578, 366, smooth(0.56, 0.73, t)) : k === 1 ? 452 : k === 3 ? 150 + d * 420 : 458 + d * 62,
          355 + 23 * (a - 0.5),
          p,
        ) -
        sin(p * PI) * d * 148;
      const al = sin(PI * p) * 0.87;
      if (al <= 0) continue;
      if (k === 1) text(g, "01(){}<>"[i % 8], x, y, 10, "#77fff182", "center");
      else if (i % 13 === 2) star(g, x, y, 5 + f * 5, accent, al);
      else dot(g, x, y, 0.61 + f * 1.55, accent, al);
    }
    if (k === 0) {
      for (let i = 0; i < 22; i++) {
        const [a, b, c, d] = s.specks[i + 603],
          p = smooth(0.67, 0.824, t),
          y = 355 + (b - 0.5) * 148 - 74 * p;
        glow(g, (a - 0.5) * 516, y, 56 + p * 86, 19 + p * 52, "#185092", sin(p * PI) * 0.115);
      }
    } else {
      glow(g, 0, 362, 390, 163, accent, flash * 0.137);
      glow(g, 0, 364, 423, 4, accent, flash * 0.59);
    }
  }
  const tx = -X + 108;
  // 透明度只在值变化时写回样式，避免每帧无谓的样式写。
  const opacity = String(1 - release);
  if (s.opacity !== opacity) {
    s.opacity = opacity;
    s.canvas.style.opacity = opacity;
  }
  const width = mix(386 + 56 * (1 - title), 160, release),
    x = tx * release,
    y = mix(359 + 21 * (1 - title), T + 36, release) - sin(release * PI) * 30;
  if (title > 0) {
    g.save();
    if (t < 0.834 && k === 1) {
      g.beginPath();
      g.rect(-260, 280, 70 + 478 * title, 165);
      g.clip();
    }
    s.logo(
      g,
      x,
      y,
      width,
      release > 0.76 ? (dark ? "#f4f5f8" : "#24272c") : ink,
      release > 0.76 ? (dark ? "#1b1c1f" : "#f5f6f8") : ground,
      title,
    );
    g.restore();
  }
  const beam = pulse(t, 0.737, 0.79, 0.838, 0.893);
  if (beam > 0) {
    const end = 233 * smooth(0.733, 0.858, t);
    const sweep = across(g, -249, 249, 0, accent + "00", 0.5, accent, 1, accent + "00");
    line(g, -end, 410, end, 410, sweep, 1.1, 0.74 * beam);
    star(g, end, 410, 6, accent, beam);
    star(g, -end, 410, 6, accent, beam);
  }
}
function renderBootFrame(s, t) {
  const { g, w, h, scale, bg } = s;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  g.drawImage(bg.canvas, 0, 0);
  g.save();
  g.setTransform(scale, 0, 0, scale, w / 2, h / 2 - 360 * scale);
  s.draw(s, t);
  finish(s, t);
  g.restore();
}
