() => {
  let cv = document.createElement("canvas"),
    c = cv.getContext("2d");
  cv.width = 1080;
  cv.height = 1152;
  c.scale(3, 3);
  c.lineCap = c.lineJoin = "round";
  let ink = "#16151a",
    navy = "#143879",
    green = "#78ad39",
    yellow = "#ffd32b",
    blue = "#428efa";
  let seed = 31,
    r = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  function line(p, col = ink, w = 2) {
    c.strokeStyle = col;
    c.lineWidth = w;
    let [x, y] = p;
    c.beginPath();
    c.moveTo(x, y);
    for (let i = 2; i < p.length; i += 2) {
      let a = p[i],
        b = p[i + 1],
        n = Math.ceil(Math.hypot(a - x, b - y) / 4);
      for (let j = 1; j <= n; j++)
        c.lineTo(x + ((a - x) * j) / n + r(), y + ((b - y) * j) / n + r());
      x = a;
      y = b;
    }
    c.stroke();
  }
  function shape(p, col, w = 2.5) {
    if (col === navy || col === "#fff3ce" || (col === ink && p.length < 50)) {
      for (let pass = 0; pass < 2; pass++) {
        const curve = [];
        for (let i = 0; i < p.length; i += 2) {
          for (let t of [0.22, 0.78])
            for (let k of [0, 1])
              curve.push((1 - t) * p[i + k] + t * p[(i + k + 2) % p.length]);
        }
        p = curve;
      }
    }
    p = p.concat(p.slice(0, 2));
    line(p);
    c.fillStyle = "white";
    c.fill();
    if (col) {
      c.save();
      c.clip();
      let x = p.filter((_, i) => !(i % 2)),
        y = p.filter((_, i) => i % 2),
        lo = Math.min(...y),
        hi = Math.max(...y);
      for (let i = Math.min(...x) - 5; i < Math.max(...x) + 50; i += 2.7)
        for (let j = lo - 7; j < hi; j += 30)
          line(
            [
              i + 23 + r() * 9,
              j + r() * 13,
              i + r() * 5,
              j + 34 + r() * 8,
              i + 20,
              j + r() * 10,
            ],
            col,
            1.35 + r(),
          );
      c.restore();
    }
    line(p, ink, w);
  }
  function oval(x, y, a, b, col, w) {
    let p = [];
    for (let t = 0; t < 6.28; t += 0.12)
      p.push(x + a * Math.cos(t) + r(), y + b * Math.sin(t) + r());
    shape(p, col, w);
  }
  function face(x, y, angle, girl) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    if (girl)
      for (let side of [-1, 1])
        for (let i = 0; i < 10; i++)
          oval(side * (46 + i * 1.4) + r() * 6, 20 + i * 9, 7, 9, ink, 2);
    oval(-50, 9, 9, 10);
    oval(50, 10, 8, 9);
    oval(0, 1, 49, 49);
    shape(
      [
        -52, 5, -56, -19, -48, -39, -29, -50, -13, -54, -8, -59, 6, -54, 14,
        -56, 31, -48, 48, -34, 54, -18, 51, 6, 38, -14, 36, -7, 19, -24, 22,
        -16, 5, -33, -7, -25, -3, -32, -31, -12, -29, -20, -42, -9, -46, 4,
      ],
      ink,
    );
    for (let i = -46; i <= 45; i += 3) {
      let root = -49 + Math.abs(i) * 0.38 + r() * 8;
      let tip = -28 + Math.abs(i) * 0.5 + r() * 15;
      let d = i < 0 ? -1 : 1;
      line(
        [i * 0.74, root, i, tip - 9, i + d * 4, tip, i + d, tip - 13],
        ink,
        1.45,
      );
    }
    for (let s of [-1, 1]) {
      c.beginPath();
      c.arc(s * 18, 6, 2.7, 0, 7);
      c.fillStyle = ink;
      c.fill();
      for (let i = 0; i < 3; i++)
        line(
          [s * 32 - 5 + i * 4, 20, s * 32 + i * 4, 14 + r() * 4],
          "#ff929e",
          2,
        );
    }
    line([-10, 20, 11, 20], ink, 2.8);
    c.restore();
  }
  function rose(x, y) {
    line([x, y, x + 6, y + 29, x - 1, y + 67, x + 5, y + 110]);
    for (let i = 0; i < 5; i++) {
      let d = i % 2 ? 1 : -1,
        h = y + 23 + i * 17;
      line([x + 3, h, x + d * 14, h - 12]);
      oval(x + d * 15, h - 14, 5, 7, green, 1.6);
    }
    oval(x, y, 11, 10, "#ff4256");
    line(
      [x - 9, y - 3, x + 2, y + 6, x + 5, y - 4, x - 3, y - 3, x, y],
      ink,
      1.6,
    );
  }
  c.fillStyle = "white";
  c.fillRect(0, 0, 360, 384);
  shape(
    [
      56, 10, 49, 18, 49, 29, 56, 37, 69, 38, 61, 44, 48, 44, 38, 36, 36, 24,
      43, 14,
    ],
    yellow,
    2,
  );
  for (let [x, y] of [
    [130, 40],
    [212, 65],
  ])
    line(
      [
        x,
        y - 10,
        x - 6,
        y + 8,
        x + 9,
        y - 4,
        x - 10,
        y - 2,
        x + 6,
        y + 6,
        x,
        y - 10,
      ],
      yellow,
      2,
    );
  for (let [x, y] of [
    [16, 100],
    [209, 98],
    [281, 74],
  ]) {
    line([
      x,
      140,
      x,
      y,
      x + 12,
      y,
      x + 11,
      y - 8,
      x + 35,
      y - 7,
      x + 36,
      y,
      x + 48,
      y + 1,
      x + 48,
      134,
    ]);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        line(
          [x + 9 + i * 14, y + 8 + j * 11, x + 10 + i * 14, y + 11 + j * 11],
          r() > 0 ? blue : yellow,
          4,
        );
  }
  line([6, 145, 123, 137, 346, 130]);
  line([8, 158, 223, 145, 349, 143]);
  for (let i = 16; i < 345; i += 28)
    line([i, 158 - i * 0.04, i + 2, 208 + r() * 28], ink, 1.6);
  rose(83, 87);
  rose(32, 211);
  rose(311, 175);
  shape(
    [
      -5, 390, 0, 282, 18, 257, 41, 251, 45, 233, 76, 226, 120, 241, 162, 229,
      183, 240, 196, 264, 207, 388,
    ],
    navy,
  );
  shape([87, 203, 142, 203, 137, 243, 119, 269, 87, 245]);
  line([15, 261, 45, 254, 115, 274, 177, 239]);
  line([38, 385, 58, 329]);
  line([119, 274, 122, 384]);
  for (let i of [95, 138]) line([i, 275, i - 7, 357], "white", 5);
  shape(
    [
      176, 389, 168, 315, 179, 283, 205, 270, 284, 262, 306, 250, 326, 258, 332,
      276, 352, 292, 371, 389,
    ],
    "#fff3ce",
  );
  line([180, 281, 246, 314, 305, 269, 331, 276]);
  line([239, 310, 250, 385]);
  line([319, 384, 315, 338]);
  face(117, 183, 0.21, false);
  face(229, 231, -0.46, true);
  return cv.toDataURL();
};
