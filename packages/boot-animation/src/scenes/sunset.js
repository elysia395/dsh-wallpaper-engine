// 03 · 八道光在落日与水面之间交接。远岛、云层、海鸟和近处波纹分层运动。
const seaLine = 463;
function duskSky(s) {
  const { g, X, T, B } = s;
  const c = seaLine;
  g.fillStyle = vertical(
    g,
    T,
    c,
    0,
    "#1a1742",
    0.22,
    "#4d3380",
    0.46,
    "#ae527e",
    0.67,
    "#f27b70",
    0.89,
    "#ffad70",
    1,
    "#ffe3a0",
  );
  g.fillRect(-X, T, X * 2, c - T + 1);
  glow(g, 0, c - 118, 826, 445, "#ff933e", 0.61);
  glow(g, 0, c - 69, 579, 440, "#ffc461", 0.45);
  staticStars(s, 174, 0.3, 0.8);
  const r = rng(3511);
  for (let i = 0; i < 60; i++) {
    const x = (r() * 2 - 1) * X,
      y = T + (c - T) * (0.1 + 0.79 * r()),
      w = 18 + r() * (22 + abs(x) * 0.35),
      m = 0.8 + r() * 2.6;
    if (abs(x) < 165) continue;
    for (let j = 0; j < 6; j++) {
      const shade = vertical(g, y - 6, y + 10, 0, "#ffb385", 0.8, "#ffa970", 1, "#fff3a5");
      line(g, x - w * r(), y + j * m, x + w * r(), y + j * m - 1, shade, r() * 2 + 1, 0.08 + 0.22 * r());
    }
  }
  g.fillStyle = vertical(g, c, B, 0, "#cb5a73", 0.14, "#8d3967", 0.41, "#522d64", 0.71, "#281d48", 1, "#141531");
  g.fillRect(-X, c, 2 * X, B - c);
  glow(g, 0, c, 306, 344, "#ff8c40", 0.68);
  for (let i = 0; i < 3650; i++) {
    const x = (2 * r() - 1) * X,
      p = r() ** 1.87,
      y = c + (B - c) * p,
      a = r();
    line(
      g,
      x,
      y,
      x + (3 + (1 - p) * 31) * r() + p * 57,
      y + (r() - 0.5) * 1.3,
      a < 0.24 ? "#fc99a3" : a < 0.52 ? "#ff925e" : "#211240",
      0.55 + p * 1.7,
      0.12 + 0.28 * r(),
    );
  }
  grain(s, 0.2);
}
function coast(s, side, n, t) {
  const { g, X } = s,
    dist = 136 + 117 * n + (side < 0 ? 53 : 0),
    base = seaLine + 3 + n * 12;
  if (X <= dist) return;
  g.save();
  g.scale(side, 1);
  g.beginPath();
  g.moveTo(dist, base);
  for (let x = dist; x < X + 13; x += 4) {
    const dx = x + t * (n + 1) * 8;
    const v = s.cloud((dx + 75 * n) * 0.007, 17 + side + n * 7);
    const h = smooth(dist, dist + 450, x) * (v * 178 - 26) * (1.33 - 0.29 * n);
    g.lineTo(x, base - h - 2.1 * s.noise(x * 0.2, side + 21));
  }
  g.lineTo(X + 13, base);
  g.closePath();
  g.fillStyle = ["#ad4d6bb0", "#512457d4", "#24183e"][n];
  g.fill();
  for (let j = 0; j < 18; j++) {
    const [a, b, c] = s.specks[j + 18 * n + 45];
    line(g, dist + a * 189, base + b * 18, X, base + b * 18, "#38204b", 1.3 + c * 1.2, 0.14 + 0.16 * n);
  }
  g.restore();
}
function drawSunset(s, t) {
  const { g, X, B } = s,
    wl = seaLine,
    close = smooth(0.49, 0.76, t);
  const ySun = 318 + 104 * (1 - out(t / 0.243)) + 80 * close,
    radius = 242 - 32 * close;
  const h = 1 - smooth(0.596, 0.77, t) * 0.984;
  g.save();
  g.beginPath();
  g.rect(-X, s.T, 2 * X, wl - s.T);
  g.clip();
  glow(g, 0, ySun, 504, 441, "#ff974a", 0.78);
  glow(g, 0, ySun, 351, 336, "#ffd895", 0.88);
  g.translate(0, ySun);
  g.scale(1, h);
  g.beginPath();
  g.arc(0, 0, radius, 0, TAU);
  g.clip();
  const solar = vertical(
    g,
    -radius,
    radius,
    0,
    "#fffadc",
    0.25,
    "#fff3b2",
    0.51,
    "#ffd26f",
    0.72,
    "#ff9857",
    1,
    "#ff7261",
  );
  g.fillStyle = solar;
  g.fillRect(-radius, -radius, radius * 2, radius - 47);
  let start = -47;
  for (let j = 0; j < 8; j++) {
    const stripe = 32 - j * 1.14,
      gap = 2 + j * 1.6;
    g.fillStyle = solar;
    g.fillRect(-radius, start + gap, 2 * radius, stripe);
    start += gap + stripe;
  }
  g.restore();
  for (const side of [1, -1]) for (let n = 0; n < 3; n++) coast(s, side, n, t);
  for (let i = 0; i < 333; i++) {
    const [a, b, c, d, e, f] = s.specks[i],
      y = wl + 2 + (B - wl) * b * b,
      pathW = 91 + 87 * b + 134 * pow(1 - b, 6);
    const x = (2 * a - 1) * pathW + (d - 0.5) * 50 + sin(17 * t + c * 35) * 10 * b;
    const li = (1 - 0.63 * b) * (0.7 + 0.3 * cos(19 * t + f * 27)) * (1 - close * 0.36);
    line(
      g,
      x,
      y,
      x + 3 + e * (9 + b * 38),
      y,
      ["#fff6b3", "#ffa456", "#ffdd84", "#ffe596"][i % 4],
      0.75 + b * 1.85,
      li,
    );
    if (i % 21 === 0) star(g, x, y, 5 + f * 5, "#fff7ce", li);
  }
  for (let i = 0; i < 9; i++) {
    const [a, b, c, d] = s.specks[i + 225],
      x = -X * 0.75 + 230 * a + 124 * t,
      y = 124 + b * 123 + t * 33 + sin(t * 6 + c * 8) * 7;
    const r = 4.5 + d * 5.2,
      v = (0.21 + sin(23 * t + c * 48) * 0.39) * r;
    g.beginPath();
    g.moveTo(x - r, y - v);
    g.quadraticCurveTo(x - r * 0.43, y - r * 0.54, x, y);
    g.quadraticCurveTo(x + 0.45 * r, y - r * 0.55, x + r, y - v);
    g.strokeStyle = "#291742da";
    g.lineWidth = 1.49;
    g.stroke();
  }
  const al = pulse(t, 0.014, 0.17, 0.62, 0.76);
  line(
    g,
    -min(X, 665),
    wl,
    min(X, 665),
    wl,
    across(g, -X, X, 0, "#ffde9900", 0.47, "#fff6c6", 1, "#ffe39100"),
    2.1,
    al,
  );
  glow(g, 0, wl, 370, 17, "#ffe68e", 0.79);
  ripples(s, t, 10, wl + 14, "#fff9bc", 1.1, 0.89);
  s.breach(s, t, -2, wl + 9, 1085, 0.6);
  spray(s, t, -4, wl + 6, "#ffe299", 1.07, 225);
  const flash = pulse(t, 0.525, 0.635, 0.67, 0.841);
  glow(g, 0, wl, 670, 100, "#ffc16a", flash * 0.51);
  for (let j = 0; j < 8; j++) {
    const p = smooth(0.49 + j * 0.015, 0.69 + j * 0.008, t),
      y = mix(388 - 34 * j, wl, p);
    line(g, -X * p, y, X * p, y, across(g, -X, X, 0, "#ffd28000", 0.52, "#fff7b8", 1, "#ffc97700"), 1.2, p * flash);
  }
}
