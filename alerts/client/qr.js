/**
 * Minimal QR code maker, no dependencies, works offline.
 * Byte mode, error correction level L, versions 1 to 9 (up to 230 bytes): enough
 * for a local address such as http://192.168.1.20:5199/community/#C050, or a long
 * hosted address with a room name and a share token.
 *
 *   import { qrSvg } from "./qr.js";
 *   element.innerHTML = qrSvg("http://192.168.1.20:5199/community/");
 */

// Per version (level L): error correction codewords per block, blocks, data codewords per block.
const VERSIONS = [null, [7, 1, 19], [10, 1, 34], [15, 1, 55], [20, 1, 80], [26, 1, 108],
  [18, 2, 68], [20, 2, 78], [24, 2, 97], [30, 2, 116]];
// Alignment pattern centres per version (every pair of these, except where a finder sits).
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];
const MAX_VERSION = 9;   // from version 10, byte mode needs a 16-bit length: not supported here

function gfMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function rsDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) { result[j] ^= result[j + 1]; }
    }
    root = gfMul(root, 2);
  }
  return result;
}

function rsRemainder(data, divisor) {
  const result = new Array(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ result.shift();
    result.push(0);
    divisor.forEach((coef, i) => { result[i] ^= gfMul(coef, factor); });
  }
  return result;
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x, y) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0,
  (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0
];

function penalty(m) {
  const n = m.length;
  let score = 0;
  let dark = 0;
  for (let a = 0; a < n; a++) {
    for (const line of [m[a], m.map((row) => row[a])]) {
      let run = 1;
      for (let i = 1; i <= n; i++) {
        if (i < n && line[i] === line[i - 1]) { run++; continue; }
        if (run >= 5) { score += run - 2; }
        run = 1;
      }
    }
    for (let b = 0; b < n; b++) {
      if (m[a][b]) { dark++; }
      if (a + 1 < n && b + 1 < n && m[a][b] === m[a][b + 1] && m[a][b] === m[a + 1][b] && m[a][b] === m[a + 1][b + 1]) { score += 3; }
    }
  }
  return score + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
}

/**
 * @param {string} text
 * @returns {boolean[][]} rows of modules, true = dark
 */
export function qrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(text));
  const capacity = (v) => VERSIONS[v][1] * VERSIONS[v][2] - 2;   // 4-bit mode + 8-bit length take 2 codewords
  let version = 1;
  while (version <= MAX_VERSION && bytes.length > capacity(version)) { version++; }
  if (version > MAX_VERSION) { throw new Error("Text is too long for this QR maker (" + capacity(MAX_VERSION) + " bytes at most)."); }
  const [ecLen, blockCount, perBlock] = VERSIONS[version];
  const dataLen = blockCount * perBlock;

  // Data codewords: mode 0100, 8-bit length, the bytes, terminator, padding.
  const bits = [];
  const push = (value, length) => { for (let i = length - 1; i >= 0; i--) { bits.push((value >>> i) & 1); } };
  push(4, 4);
  push(bytes.length, 8);
  bytes.forEach((b) => push(b, 8));
  push(0, Math.min(4, dataLen * 8 - bits.length));
  while (bits.length % 8) { bits.push(0); }
  for (let pad = 0xec; bits.length < dataLen * 8; pad ^= 0xec ^ 0x11) { push(pad, 8); }
  const data = [];
  for (let i = 0; i < bits.length; i += 8) { data.push(parseInt(bits.slice(i, i + 8).join(""), 2)); }
  // Split into blocks, add error correction to each, then interleave: data first, then error correction.
  const divisor = rsDivisor(ecLen);
  const blocks = [];
  for (let b = 0; b < blockCount; b++) {
    const d = data.slice(b * perBlock, (b + 1) * perBlock);
    blocks.push({ d, e: rsRemainder(d, divisor) });
  }
  const codewords = [];
  for (let k = 0; k < perBlock; k++) { blocks.forEach((bl) => codewords.push(bl.d[k])); }
  for (let k = 0; k < ecLen; k++) { blocks.forEach((bl) => codewords.push(bl.e[k])); }

  const size = 17 + 4 * version;
  const base = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= size || y >= size) { return; }
    base[y][x] = dark;
    fixed[y][x] = true;
  };

  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }      // timing
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {                        // finders
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, d !== 2 && d !== 4);
      }
    }
  }
  const pos = ALIGN[version];                                                               // alignment
  for (const cy of pos) {
    for (const cx of pos) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) { continue; }
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) { set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
      }
    }
  }
  if (version >= 7) {                                                                       // version information
    let rem = version;
    for (let k = 0; k < 12; k++) { rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25); }
    const info = (version << 12) | rem;
    for (let k = 0; k < 18; k++) {
      const dark = ((info >>> k) & 1) === 1;
      const a = size - 11 + (k % 3), b = Math.floor(k / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }
  const format = (m, mask) => {
    const value = (1 << 3) | mask;                         // level L = 01
    let rem = value;
    for (let i = 0; i < 10; i++) { rem = (rem << 1) ^ ((rem >>> 9) * 0x537); }
    const word = ((value << 10) | rem) ^ 0x5412;
    const bit = (i) => ((word >>> i) & 1) === 1;
    const put = (x, y, dark) => { m[y][x] = dark; fixed[y][x] = true; };
    for (let i = 0; i <= 5; i++) { put(8, i, bit(i)); }
    put(8, 7, bit(6)); put(8, 8, bit(7)); put(7, 8, bit(8));
    for (let i = 9; i < 15; i++) { put(14 - i, 8, bit(i)); }
    for (let i = 0; i < 8; i++) { put(size - 1 - i, 8, bit(i)); }
    for (let i = 8; i < 15; i++) { put(8, size - 15 + i, bit(i)); }
    put(8, size - 8, true);
  };
  format(base, 0);                                          // reserve the format areas

  let i = 0;                                                // zigzag data placement
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) { right = 5; }
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!fixed[y][x] && i < codewords.length * 8) {
          base[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
          i++;
        }
      }
    }
  }

  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    const m = base.map((row, y) => row.map((dark, x) => (fixed[y][x] ? dark : dark !== MASKS[mask](x, y))));
    format(m, mask);
    const score = penalty(m);
    if (!best || score < best.score) { best = { score, m }; }
  }
  return best.m;
}

/**
 * @param {string} text
 * @param {{quiet?: number, dark?: string, light?: string}} [options]
 * @returns {string} an SVG element as a string
 */
export function qrSvg(text, options = {}) {
  const m = qrMatrix(text);
  const quiet = options.quiet == null ? 4 : options.quiet;
  const n = m.length + quiet * 2;
  let path = "";
  m.forEach((row, y) => row.forEach((dark, x) => { if (dark) { path += "M" + (x + quiet) + " " + (y + quiet) + "h1v1h-1z"; } }));
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + " " + n + '" shape-rendering="crispEdges" role="img" aria-label="QR code">' +
    '<rect width="' + n + '" height="' + n + '" fill="' + (options.light || "#fff") + '"/>' +
    '<path d="' + path + '" fill="' + (options.dark || "#000") + '"/></svg>';
}
