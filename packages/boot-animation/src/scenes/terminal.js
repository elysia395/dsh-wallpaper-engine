// 02 · 线框立方体展开为终端视窗。扫描线读出原图集中的代码，再回到光标。
function terminalSky(s) {
  const { g, X, T, B } = s;
  sky(s, 0, "#030b0e", 0.51, "#031719", 1, "#01090c");
  glow(g, 0, 359, X, 406, "#064131", 0.32);
  const color = "#62efc7";
  for (let x = 0; x < X; x += 48) {
    for (const sign of [-1, 1]) {
      line(g, sign * x, T, sign * x, 468, color, 1, 0.058);
      line(g, sign * x, 468, sign * x * 4.8, B, color, 0.84, 0.125);
    }
  }
  for (let y = 468; y > T; y -= 48) {
    line(g, -X, y, X, y, color, 1, 0.055);
    for (let x = -480; x <= 480; x += 96) {
      line(g, x - 2.8, y, x + 2.8, y, color, 1, 0.18);
      line(g, x, y - 3, x, y + 3, color, 1, 0.18);
    }
  }
  for (let n = 0; n < 14; n++) {
    const y = 468 + pow(n / 14, 2.18) * (B - 468);
    line(g, -X, y, X, y, color, 1, 0.14);
  }
  const r = rng(8522);
  for (let i = 0; i < 162; i++) {
    const x = (i % 2 ? 1 : -1) * (X - 80 - r() * X * 0.49),
      y = T + 76 + r() * (B - T - 254);
    text(
      g,
      r() < 0.73 ? String.fromCharCode(48 + floor(r() * 2)) : ["{", "}", ";", "/", "=", "*"][floor(r() * 6)],
      x,
      y,
      11 + r() * 4,
      "#39ebba24",
      "center",
    );
  }
  line(g, -X, 468, X, 468, "#60ffcd", 1, 0.35);
  grain(s, 0.12);
}
function wireCube(g, x, y, t, q, side) {
  const angle = 1.3 + t * 6.1,
    turn = 0.61 + 0.42 * sin(t * 7),
    pts = [];
  for (let j = 0; j < 8; j++) {
    const i = j & 1 ? 1 : -1,
      b = j & 2 ? 1 : -1,
      d = j & 4 ? 1 : -1;
    const X = i * cos(angle) + d * sin(angle),
      Z = -i * sin(angle) + d * cos(angle);
    const Y = b * cos(turn) - Z * sin(turn),
      z = b * sin(turn) + Z * cos(turn);
    const r = (side * 4.4) / (6.5 - z);
    pts.push([x + X * r, y + Y * r, z]);
  }
  for (let j = 0; j < 8; j++) {
    for (const n of [1, 2, 4])
      if (!(j & n)) {
        const p = pts[j],
          f = pts[j + n],
          far = p[2] + f[2] < 0;
        line(g, p[0], p[1], f[0], f[1], "#75fed4", 1.5, q * (far ? 0.48 : 0.94));
      }
    dot(g, pts[j][0], pts[j][1], 1.9, "#c8fff2", q);
  }
}
function drawTerminal(s, t) {
  const { g, X, T, B } = s,
    open = smooth(0.041, 0.183, t),
    intensity = pulse(t, 0.04, 0.178, 0.595, 0.73);
  const w = mix(47, X - 53, open),
    h = mix(47, min((B - T) * 0.424, 487), open);
  const top = 360 - h,
    bot = 360 + h;
  const box = "#5af9c2",
    lime = "#b1ffe0";
  for (const side of [-1, 1])
    for (const v of [-1, 1]) {
      const y = 360 + h * v;
      line(g, side * w, y, side * (w - 22), y, box, 1.55, 0.85);
      line(g, side * w, y, side * w, y - v * 22, box, 1.55, 0.85);
      line(g, side * (w - 28), y, 0, y, box, 1, 0.15);
      line(g, side * w, y - v * 26, side * w, 360, box, 1, 0.15);
      for (let n = 1; n <= 14; n++) {
        const a = (h * n) / 15;
        line(g, side * w, y - v * a, side * (w - (n % 3 ? 4 : 11)), y - v * a, box, 0.95, 0.42);
      }
    }
  wireCube(g, -(w - 52) * open, 360 - (h - 49) * open, t, 1, 50 - 24 * open);
  g.save();
  g.globalAlpha = smooth(0.39, 0.95, open);
  text(g, "DSH", 93 - w, top + 50, 23, lime, "left", 600);
  text(
    g,
    String(min(137, 1 + floor(t * FRAMES))).padStart(3, "0") + " / 137",
    w - 34,
    top + 46,
    16,
    "#8df2ce",
    "right",
  );
  for (let i = 0; i < 38; i++) {
    const x = w - 171 + i * 3.56;
    line(g, x, top + 62, x, top + 69, box, 1.75, t * 38 > i ? 0.81 : 0.22);
  }
  g.restore();
  const pulseY = 467;
  for (let l = 0; l < 3; l++) {
    g.beginPath();
    for (let x = -X; x <= X; x += 4) {
      const beat = sin(x / 26 - t * 40 + l * 0.5) * sin(x * 0.003 + t * 21);
      const height = 4 + 18 * intensity + 25 * pulse(t, 0.44, 0.51, 0.58, 0.65);
      const y = pulseY + (beat + 0.48 * sin(x / 12 + t * 29)) * (height / 1.5) * (1 + 0.34 * l);
      g.lineTo(x, y);
    }
    g.lineWidth = l === 0 ? 2 : 1;
    g.strokeStyle = ["#78ffcb9c", "#0cfc9884", "#42f9e542"][l];
    g.stroke();
  }
  glow(g, 0, 464, X, 48, "#0effa0", 0.14);
  const phase = sat((t - 0.12) / 0.542),
    cursor = mix(-w + 6, w - 6, phase);
  g.save();
  g.globalAlpha = intensity;
  g.fillStyle = across(g, cursor - 145, cursor, 0, "#15ffbb00", 0.975, "#0effbb25", 1, "#c6ffec59");
  g.fillRect(cursor - 145, top + 2, 145, 2 * h - 4);
  for (let i = 0; i < 142; i++) {
    const [a, b, c, d] = s.specks[200 + i];
    const x = cursor - 10 - floor(a * 32) * 8,
      y = 126 + floor(b * 22) * 15;
    if (x < -w + 24 || abs(x) < 346) continue;
    text(g, ((c * 500 + t * 16) | 0).toString(16).padStart(3, "0"), x, y, 12, d > 0.8 ? "#98ffe6a6" : "#44ffc458");
  }
  line(g, cursor, top + 4, cursor, bot - 4, "#6affcb", 1.5, 0.48);
  g.restore();
  glow(g, 0, 282, 373, 212, "#1bdb91", 0.109 * intensity);
  s.breach(s, t, 0, 480, 1150, 0.32);
  for (let i = 0; i < 127; i++) {
    const [a, b, c, d, f] = s.specks[400 + i],
      land = i % 2 === 0,
      dt = (t - (land ? 0.448 : 0.102) - a * 0.1) * 4.27;
    if (dt <= 0 || dt > 1.3) continue;
    const y = 469 - ((c * 453 + 110) * dt - dt * dt * 398);
    if (y > 459) continue;
    const x = (land ? -166 : 132) + (b - 0.5) * (148 + dt * 517);
    if (f > 0.75) text(g, "{}01<>/"[floor(d * 7)], x, y, 13, "#b6ffe2");
    else {
      g.fillStyle = f > 0.3 ? "#26efbdb3" : "#81ffbf73";
      g.fillRect(x, y, 2 + f * 4, 2 + f * 4);
    }
  }
  const typed = "await runtime.start()";
  const full = typed.slice(0, floor(typed.length * smooth(0.13, 0.39, t)));
  g.font = "500 24px Consolas, 'Courier New',monospace";
  const lineX = -(g.measureText(typed).width + 48) * 0.5,
    baseY = min(bot - 47, 593),
    py = baseY - smooth(0.615, 0.72, t) * (baseY - 362);
  g.save();
  g.globalAlpha = open;
  text(g, ">", lineX, py, 25, box, "left", 600);
  text(g, full, lineX + 32, py, 24, "#b2ffdd", "left", 500);
  if (floor(t * 14) % 2 === 0 || full.length < typed.length) {
    g.fillStyle = "#84ffcc";
    g.fillRect(lineX + 36 + g.measureText(full).width, py - 13, 11, 25);
  }
  g.restore();
  g.fillStyle = "#000f1670";
  for (let y = T; y < B; y += 4) g.fillRect(-X, y, 2 * X, 0.85);
}
