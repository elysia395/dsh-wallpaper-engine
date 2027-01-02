/**
 * 四个场景共用的画布原语。全部绘制采用等比坐标，静态背景只在尺寸变化时重绘。
 * 随机种子固定，预览图、重播和实际启动时的粒子位置一致。
 */
const PI = Math.PI,
  TAU = 2 * PI,
  { sin, cos, abs, min, max, floor, pow } = Math;
const sat = (x) => min(1, max(0, x)),
  mix = (a, b, p) => a + (b - a) * p;
function smooth(a, b, x) {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
function pulse(t, a, b, c, d) {
  return smooth(a, b, t) * (1 - smooth(c, d, t));
}
function out(t) {
  return 1 - pow(1 - sat(t), 3);
}
function rng(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
function surface(w, h) {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  return el.getContext("2d");
}
function colorStops(g, pairs) {
  for (let i = 0; i < pairs.length; i += 2) g.addColorStop(pairs[i], pairs[i + 1]);
  return g;
}
const vertical = (g, y1, y2, ...pairs) => colorStops(g.createLinearGradient(0, y1, 0, y2), pairs);
const across = (g, x1, x2, ...pairs) => colorStops(g.createLinearGradient(x1, 0, x2, 0), pairs);
function glow(g, x, y, rx, ry, color, a = 1) {
  if (a <= 0.002 || rx <= 0 || ry <= 0) return;
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  g.globalAlpha *= sat(a);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  grad.addColorStop(0, color);
  grad.addColorStop(1, color.slice(0, 7) + "00");
  g.fillStyle = grad;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}
function line(g, x, y, X, Y, color, width = 1, a = 1) {
  if (a <= 0.001) return;
  const alpha = g.globalAlpha;
  g.globalAlpha *= sat(a);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(X, Y);
  g.stroke();
  g.globalAlpha = alpha;
}
function dot(g, x, y, r, color, a = 1) {
  if (a <= 0.001 || r <= 0) return;
  const alpha = g.globalAlpha;
  g.globalAlpha *= sat(a);
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  g.globalAlpha = alpha;
}
function star(g, x, y, r, col, alpha = 1, axis = 1) {
  if (alpha <= 0 || r < 0.15) return;
  g.save();
  g.translate(x, y);
  g.scale(r, r * axis);
  g.globalAlpha *= sat(alpha);
  g.beginPath();
  g.moveTo(0, -1);
  g.quadraticCurveTo(0, 0, 1, 0);
  g.quadraticCurveTo(0, 0, 0, 1);
  g.quadraticCurveTo(0, 0, -1, 0);
  g.quadraticCurveTo(0, 0, 0, -1);
  g.fillStyle = col;
  g.fill();
  g.restore();
}
function ellipse(g, x, y, w, h, rot, col, weight = 1, alpha = 1, start = 0, end = TAU) {
  if (alpha <= 0 || w < 0 || h < 0) return;
  const old = g.globalAlpha;
  g.globalAlpha *= sat(alpha);
  g.beginPath();
  g.ellipse(x, y, w, h, rot, start, end);
  g.strokeStyle = col;
  g.lineWidth = weight;
  g.stroke();
  g.globalAlpha = old;
}
function text(g, str, x, y, size, color, align = "left", weight = 500) {
  g.save();
  g.textAlign = align;
  g.textBaseline = "middle";
  g.font = weight + " " + size + "px Consolas, 'Courier New',monospace";
  g.fillStyle = color;
  g.fillText(str, x, y);
  g.restore();
}
function createBootLogo() {
  const mark = new Path2D(BOOT_WHALE_MARK);
  const wordPaths = BOOT_WORDMARK.map((d) => new Path2D(d));
  const badgePaths = BOOT_BADGE.map((d) => new Path2D(d));
  function logo(g, cx, cy, width, color, bg, amount = 1) {
    if (amount <= 0) return;
    g.save();
    g.globalAlpha *= sat(amount);
    g.translate(cx, cy);
    g.scale(width / 182, width / 182);
    g.translate(-91, -12);
    g.fillStyle = color;
    g.save();
    g.translate(0.14, 3.52);
    g.fill(mark);
    g.restore();
    for (const p of wordPaths) g.fill(p);
    g.beginPath();
    g.roundRect(129.348, 5.5, 52, 14, 2);
    g.fill();
    g.fillStyle = bg;
    for (const p of badgePaths) g.fill(p);
    g.restore();
  }

  return { mark, logo };
}
function createSpecks() {
  const rand = rng(50803),
    a = [];
  for (let i = 0; i < 780; i++) a.push([rand(), rand(), rand(), rand(), rand(), rand()]);
  return a;
}
let bootNoiseTile = null;
function createNoiseTile() {
  // 噪声只取决于固定种子；一次生成、整个页面复用，避免每次重建静态天空都重算 32k 像素。
  if (bootNoiseTile) return bootNoiseTile;
  const g = surface(180, 180),
    d = g.createImageData(180, 180),
    r = rng(1472);
  for (let i = 0; i < d.data.length; i += 4) {
    const col = r() < 0.5 ? 255 : 0;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = col;
    d.data[i + 3] = r() * 57;
  }
  g.putImageData(d, 0, 0);
  bootNoiseTile = g.canvas;
  return bootNoiseTile;
}
function grain(s, strength) {
  const { g, X, T, B } = s;
  g.save();
  g.globalAlpha = strength;
  g.fillStyle = g.createPattern(createNoiseTile(), "repeat");
  g.fillRect(-X, T, X * 2, B - T);
  g.restore();
}
function sky(s, ...pairs) {
  const { g, X, T, B } = s;
  g.fillStyle = vertical(g, T, B, ...pairs);
  g.fillRect(-X, T, 2 * X, B - T);
}
function staticStars(s, limit, intensity, scale = 1) {
  const { g, X, T } = s,
    rand = rng(90419);
  const n = (limit - T) * X * 0.0035 * intensity;
  for (let i = 0; i < n; i++) {
    const a = rand(),
      x = (2 * rand() - 1) * X,
      y = T + rand() * (limit - T),
      r = (0.28 + 1.15 * a * a * a) * scale;
    dot(g, x, y, r, ["#f7faff", "#7baeff", "#a0efff", "#fbcbff"][i % 4], (0.13 + 0.68 * rand()) * a);
  }
}
function twinkle(s, t, limit, count = 56) {
  const { g, X, T } = s;
  for (let i = 0; i < count; i++) {
    const [a, b, c, d, e, f] = s.specks[i],
      x = (a * 2 - 1) * X,
      y = T + (limit - T) * b - t * d * 13;
    const level = (0.55 + 0.45 * sin(19 * t + c * TAU)) * (0.35 + e * 0.65);
    glow(g, x, y, 6 + f * 8, 6 + f * 8, "#779ffc", level * 0.32);
    star(g, x, y, 1.5 + 4 * d, "#e8faff", level, 1.21);
  }
}
function ripples(s, t, x, y, c, size = 1, weight = 1) {
  const { g } = s;
  for (const [origin, offset] of [
    [0.082, 75],
    [0.448, -187],
  ]) {
    const p = (t - origin) / 0.39;
    if (p < 0 || p > 1.18) continue;
    for (let i = 0; i < 5; i++) {
      const q = p - i * 0.055;
      if (q <= 0 || q > 1) continue;
      const width = (28 + 355 * pow(q, 0.74)) * size;
      const alpha = sin(q * PI) * (0.72 - i * 0.098) * weight;
      ellipse(g, x + offset * size, y + i * 2, width, width * 0.065, 0, c, 1.4, alpha, 0, PI);
      ellipse(g, x + offset * size, y + i * 2, width, width * 0.065, 0, c, 0.8, alpha * 0.35, PI, TAU);
    }
  }
}
function spray(s, t, x, y, col, v = 1, amt = 140) {
  const { g } = s;
  for (let i = 0; i < amt; i++) {
    const [a, b, c, d, e, f] = s.specks[i + 140],
      landing = i % 2 === 0;
    const dt = (t - (landing ? 0.438 : 0.109) - b * 0.09) * 4.5;
    if (dt <= 0 || dt > 1.36) continue;
    const vx = (a - 0.5) * (landing ? 585 : 465),
      vy = (99 + 428 * c) * (1 - abs(a - 0.5) * 0.85);
    const X = x + v * ((landing ? -195 : 115) + (d - 0.5) * 128 + dt * vx),
      Y = y - v * (dt * vy - dt * dt * 390);
    if (Y > y + 6) continue;
    const alpha = sat((y + 7 - Y) / 22) * (0.48 + e * 0.45);
    if (i % 13 === 0) star(g, X, Y, 2 + f * 5, col, alpha);
    else dot(g, X, Y, 0.6 + f * 1.7, col, alpha);
  }
}
function createClouds() {
  const fogSeed = (() => {
    const r = rng(129);
    return Float32Array.from({ length: 65536 }, () => r());
  })();
  function noise(x, y) {
    const i = floor(x),
      j = floor(y),
      a = smooth(0, 1, x - i),
      b = smooth(0, 1, y - j);
    const u = (j & 255) * 256,
      v = ((j + 1) & 255) * 256,
      l = i & 255,
      r = (i + 1) & 255;
    return mix(mix(fogSeed[u + l], fogSeed[u + r], a), mix(fogSeed[v + l], fogSeed[v + r], a), b);
  }
  function cloud(x, y) {
    return (
      noise(x, y) * 0.5 +
      noise(x * 2.07 - 61, y * 2.01) * 0.27 +
      noise(x * 4.12, y * 4.02 + 19) * 0.15 +
      noise(x * 8.11, y * 8.21) * 0.08
    );
  }
  return { noise, cloud };
}
function nebula(s) {
  const { g, X, T, B, cloud } = s;
  const cols = min(540, floor(X)),
    rows = floor((cols * (B - T)) / (2 * X));
  const n = surface(cols, rows),
    data = n.createImageData(cols, rows),
    d = data.data;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = ((i - cols * 0.5) * 2 * X) / cols,
        y = (j * (B - T)) / rows + T;
      const u = x / 275,
        v = (y - 325) / 206,
        f = cloud(u * 0.9 + 25, v + 14);
      const lane = v + 0.47 * u + 0.7 * sin(u * 1.5) + 1.5 * (f - 0.5);
      const wind = cloud(1.6 * u + f * 2, 2.4 * v + f * 2);
      const a = pow(sat(1.8 * wind - 0.3), 2.1) * Math.exp(-lane * lane * 0.82);
      const off = (i + j * cols) * 4;
      d[off] = 97 + 100 * f;
      d[off + 1] = 82 + 27 * f;
      d[off + 2] = 251;
      d[off + 3] = a * 152;
    }
  n.putImageData(data, 0, 0);
  g.save();
  g.globalCompositeOperation = "lighter";
  g.drawImage(n.canvas, -X, T, 2 * X, B - T);
  g.restore();
}
