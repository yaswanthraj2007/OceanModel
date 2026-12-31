// Illustrative land. The uploaded files hold no land elevation or vegetation, so mountains are
// placed along the world's main ranges and deserts in the main dry areas, with noise for detail.
// Heights are approximate and exaggerated. Nothing here is measured data.

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// [height in km, half width in degrees, [lon, lat], [lon, lat], ...]
const RANGES = [
  // Asia
  [7.6, 1.5, [70, 36], [78, 31.5], [84, 28.6], [90, 27.9], [97, 28.6]], [5, 2.6, [80, 33], [98, 33]],
  [4.6, 2.2, [98, 31], [100, 25]], [2.2, 3, [103, 25], [108, 25]], [2, 2.5, [112, 27], [118, 26]],
  [5.2, 1.6, [70, 41], [80, 42], [87, 43.5]], [3.4, 2, [86, 49], [98, 51]], [2.6, 2.5, [115, 56], [135, 57], [145, 63]],
  [3.8, 1.6, [44, 37], [52, 30], [57, 27.8]], [4, 1, [40, 43.3], [47, 41.8]], [2.8, 2, [60, 28], [67, 30]],
  [3.2, 1.2, [42, 20], [44, 14]], [2.1, 0.6, [73.6, 19], [77, 9]], [2.4, 0.7, [94, 24], [94, 18]],
  [2.4, 0.8, [104, 19], [108, 14]], [3.8, 0.5, [121, 24.5], [120.8, 22.8]], [2.8, 0.6, [121, 18], [121, 16]],
  [3, 0.6, [96, 5], [104, -5]], [3, 0.5, [106, -7], [114, -8]], [3, 1.2, [114, 1], [117, 6]],
  [2.6, 0.6, [120, -1], [120.5, -4]], [3, 0.8, [136, 35], [140, 38], [142.5, 43]],
  // Africa
  [3.9, 2.4, [39, 14], [38, 7]], [3.4, 1.8, [36, 3], [37, -3], [34, -9]], [3.3, 1.3, [31, -24], [28, -31]],
  [2.5, 1, [47.5, -16], [46.5, -23]], [3.4, 1.2, [-8, 31], [0, 34], [8, 36]],
  // Oceania
  [5.2, 1, [134, -3.6], [141, -5], [147, -8.5]], [1.8, 1, [145.5, -17], [150, -28], [147, -37]], [3.6, 0.8, [167.5, -45], [172, -42]],
  // Europe
  [4.4, 1, [6.5, 45], [10, 46.5], [14, 47]], [3, 0.7, [-1.5, 43], [2.5, 42.4]], [2.4, 1, [19, 49], [25, 47], [25, 45.5]], [2.2, 1.4, [7, 60], [14, 66], [20, 69]],
  // Americas
  [4.2, 2.6, [-150, 62], [-138, 60], [-125, 53], [-115, 48]], [4, 2.4, [-113, 46], [-107, 39], [-105, 34]], [3.8, 0.9, [-121.5, 47], [-119, 37]],
  [3.2, 1.6, [-107, 28], [-103, 21], [-97, 18.5]], [1.8, 1.4, [-83, 35.5], [-73, 43.5]],
  [5.8, 1.6, [-74, 7], [-78.5, -1], [-76, -10], [-69, -17], [-68, -25], [-70, -33], [-72.5, -46]], [2.2, 1.4, [-44, -20], [-48, -26]],
];
// [lon, lat, half width, half height, strength]
const DESERTS = [
  [10, 23, 28, 8, 1.4], [24, 24, 13, 9, 1.3], [47, 23, 11, 8, 1.3], [59, 32, 9, 6, 1.1], [71, 27, 5, 4, 1], [47, 7, 5, 6, 0.9],
  [62, 41, 9, 5, 1], [84, 39, 8, 3, 1.1], [104, 42, 11, 4, 1], [88, 33, 12, 3.2, 0.7], [20, -25, 5, 7, 1],
  [130, -25, 14, 7, 1.3], [-113, 32, 7, 6, 1], [-70, -23, 2.5, 8, 1], [-68, -44, 4, 6, 0.8],
];

function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(0, 1, x - ix), fy = smooth(0, 1, y - iy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
// `ridged` turns the middle of the noise into sharp crests
function fbm(x, y, octaves, ridged = false) {
  let sum = 0, total = 0, amp = 1;
  for (let i = 0; i < octaves; i++) {
    let n = noise(x + i * 17, y - i * 9);
    if (ridged) n = (1 - Math.abs(2 * n - 1)) ** 2;
    sum += n * amp; total += amp; amp *= 0.5; x *= 2; y *= 2;
  }
  return sum / total;
}

function toSegment(x, y, [x0, y0], [x1, y1]) {
  const vx = x1 - x0, vy = y1 - y0;
  const t = Math.min(1, Math.max(0, ((x - x0) * vx + (y - y0) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(x - x0 - t * vx, y - y0 - t * vy);
}

/** Look of the land at a position: `height` in roughly km, `dry` 0 (green) to 1 (desert). */
export function landAt(lon, lat) {
  const x = ((((lon + 180) % 360) + 360) % 360) - 180;    // files may count 0-360
  const wx = x + (fbm(x * 0.11 + 40, lat * 0.11 + 40, 3) - 0.5) * 2, wy = lat + (fbm(x * 0.11 + 90, lat * 0.11 + 70, 3) - 0.5) * 2;
  let range = 0;
  for (const [h, w, ...line] of RANGES) {
    for (let i = 1; i < line.length; i++) {
      const d = toSegment(wx, wy, line[i - 1], line[i]) / w;
      if (d < 3) range = Math.max(range, h * Math.exp((-d * d) / 1.4));
    }
  }
  const ridge = fbm(x * 0.3 + 200, lat * 0.3 + 200, 5, true), hills = fbm(x * 0.2 + 300, lat * 0.2 + 300, 4);
  let height = range * (0.35 + ridge) + 0.12 + 0.9 * hills * hills + 0.35 * ridge * hills;
  const crag = fbm(x * 0.95 + 100, lat * 0.95 + 100, 3, true) - 0.42;
  height *= 1 + smooth(1.2, 4, height) * crag * 0.45;

  let dry = (fbm(x * 0.24 + 500, lat * 0.24 + 500, 3) - 0.5) * 0.5;
  for (const [cx, cy, rx, ry, s] of DESERTS) dry += s * Math.exp(-(((x - cx) / rx) ** 2) - ((lat - cy) / ry) ** 2);
  return { height, dry: Math.min(1, Math.max(0, dry)), wood: fbm(x * 0.36 + 700, lat * 0.36 + 700, 3) };
}

/** Height in the same units above which snow lies; it reaches sea level near the poles. */
export const snowLine = (lat) => Math.max(0, 5.0 * (1 - smooth(25, 72, Math.abs(lat))));
