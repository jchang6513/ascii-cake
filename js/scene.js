// ASCII 蛋糕場景：單層圓蛋糕。每種材質固定用一種字元，輪廓才清楚；
// 幾何先算好，每一幀再依燭光重新打光。
// 單位：1 = 一格字元的寬度；一列的高度 = ASPECT。

const COLS = 46;
const TEXT_COLS = 64;            // 結尾文字用較細的格子，英文才讀得清楚
const TEXT = TEXT_COLS / COLS;
const ASPECT = 1.65;
const FLAME = '.:*oO&@@';
const TILT = 0.32;               // 俯視程度：橢圓的高寬比
const PANEL_PX = 136;            // 下方文字與按鈕的高度

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

const CREAM = [255, 241, 220], PINK = [255, 105, 140], PLATE = [150, 170, 205];
const PASTEL = [[255, 130, 150], [120, 205, 235], [255, 205, 95], [150, 220, 150], [200, 160, 240]];

export class Scene {
  constructor(canvas, { candles = 5, name = '', reduced = false } = {}) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.count = candles;
    this.name = name;
    this.reduced = reduced;
    this.time = 0;
    this.blow = 0;
    this.level = 0;      // 整體火光 0–1，用來平滑明暗
    this.pan = 0;        // 慶祝時蛋糕往下讓出空間（列）
    this.panTo = 0;
    this.match = null;   // 火柴頭位置（格）
    this.smoke = [];
    this.sparks = null;
    this.candles = Array.from({ length: candles }, (_, i) => ({
      i, lit: false, hp: 1, heat: 0, lean: 0, seed: i * 7.3 + 1, tough: 0.8 + hash(i, 3) * 0.9,
      color: PASTEL[i % PASTEL.length],
    }));
    this.resize();
  }

  get litCount() { return this.candles.filter((c) => c.lit).length; }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.cw = w / COLS;
    this.ch = this.cw * ASPECT;
    this.rows = Math.max(30, Math.ceil(h / this.ch));
    this.textRows = Math.ceil(this.rows * TEXT);
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.g.textAlign = 'center';
    this.g.textBaseline = 'middle';
    this.main = layer(COLS, this.rows);
    this.text = layer(TEXT_COLS, this.textRows);
    this.#bake();
    if (this.sparks) this.#layoutText(true);
  }

  // ── 幾何 ──────────────────────────────────────────────

  #bake() {
    const free = this.rows - PANEL_PX / this.ch;
    const S = clamp(free / 31, 0.66, 1);
    this.S = S;
    // 畫面較高時，蛋糕稍微往上移
    this.baseRow = free - 5 * S - Math.max(0, free - 33 * S) * 0.35;
    const R = 18.5 * S, plate = 22 * S, top = 15 * S, cx = COLS / 2;
    const cells = new Map();
    const put = (c, r, glyph, color, k) => cells.set(r * COLS + c, { c, r, glyph, color, k });

    const r0 = Math.floor(this.baseRow - (top + R * TILT) / ASPECT) - 1;
    const r1 = Math.ceil(this.baseRow + (plate * TILT + 1) / ASPECT) + 1;
    for (let r = r0; r <= r1; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = c + 0.5 - cx, y = (this.baseRow - r) * ASPECT;
        const onPlate = Math.hypot(x / plate, (y + 1) / (plate * TILT));
        if (onPlate < 1) put(c, r, onPlate > 0.9 ? '=' : '.', PLATE, onPlate > 0.9 ? 0.85 : 0.4);
        if (Math.abs(x) >= R) continue;

        const rr = Math.hypot(x, (top - y) / TILT) / R;
        if (rr < 1) { // 頂面：外圈一道奶油邊
          const rim = rr > 0.87;
          put(c, r, rim ? '@' : hash(c, r) > 0.5 ? '=' : '-', CREAM, rim ? 1 : 0.74);
          continue;
        }
        const z = Math.sqrt(R * R - x * x), Y = y + TILT * z;
        if (Y < 0 || Y > top) continue;
        const u = (Math.atan2(x, z) * R) / S, v = (top - Y) / S;
        const edge = 1 - 0.5 * (Math.abs(x) / R) ** 3;
        const drip = 3.2 + 2 * Math.sin(u * 0.62) + 1.1 * Math.sin(u * 1.3 + 1);
        const dot = hash(Math.floor(u / 2) + 30, Math.floor(v / 2.5));
        if (v < drip) put(c, r, '@', CREAM, edge);
        else if (Y < 2.6 * S) put(c, r, Math.floor(u / 1.5) % 2 ? '(' : 'O', CREAM, edge * 0.95);
        else if (dot > 0.9) put(c, r, '*', PASTEL[Math.floor(dot * 997) % 5], edge * 1.2);
        else put(c, r, ':', PINK, edge * 0.85);
      }
    }
    this.cells = [...cells.values()];

    // 蠟燭：1 根放中間，10 根以內排一圈，更多排兩圈
    const n = this.count, inner = n > 10 ? Math.round(n * 0.35) : 0;
    this.candleH = Math.max(3, Math.round(5 * S));
    this.candles.forEach((k, i) => {
      const isIn = i < inner;
      const m = isIn ? inner : n - inner, j = isIn ? i : i - inner;
      const rad = n === 1 ? 0 : R * (isIn ? 0.34 : n < 4 ? 0.46 : 0.68);
      const a = ((j + (m % 2 ? 0 : 0.5)) / m) * Math.PI * 2;
      k.x = Math.round(Math.sin(a) * rad);
      k.depth = Math.cos(a) * rad * 0.8;
      k.col = cx + k.x;
      k.foot = this.baseRow - (top - k.depth * TILT) / ASPECT;
      k.row = k.foot - this.candleH; // 燭芯
      k.dist = Math.hypot(k.x, k.depth * 0.5);
    });
    this.order = [...this.candles].sort((a, b) => a.depth - b.depth);
    this.topRow = Math.min(...this.candles.map((k) => k.row));
  }

  // ── 互動 ──────────────────────────────────────────────

  toGrid(px, py) { return { c: px / this.cw, r: py / this.ch }; }

  /** 手指位置（格）；火柴頭在手指左上方，免得被擋住。回傳新點著的蠟燭。 */
  strike(c, r) {
    const tip = { c: c - 3, r: r - 4.5 };
    this.match = tip;
    const lit = [];
    for (const k of this.candles) {
      if (k.lit) continue;
      const near = (q) => Math.abs(q.c - k.col) < 2.2 && Math.abs(q.r - k.row) < 3;
      if (near(tip) || near({ c, r })) { this.light(k); lit.push(k); }
    }
    return lit;
  }

  light(k) { k.lit = true; k.hp = 1; }

  // ── 更新 ──────────────────────────────────────────────

  /** 回傳這一幀被吹熄的蠟燭數。 */
  update(dt) {
    this.time += dt;
    const T = this.time;
    let out = 0;
    const alive = this.candles.filter((k) => k.lit).sort((a, b) => a.dist - b.dist);
    alive.forEach((k, idx) => {
      if (this.blow > 0.2) {
        // 靠中間的先熄，旁邊的要多吹一下
        const exposed = 1 / (1 + idx * 0.45);
        k.hp -= (dt * this.blow * 2.1 * exposed) / k.tough;
      } else {
        k.hp = Math.min(1, k.hp + dt * 0.6);
      }
      if (k.hp <= 0) { k.lit = false; out++; this.#puff(k); }
    });
    for (const k of this.candles) {
      const size = k.lit ? 0.35 + 0.65 * k.hp : 0;
      k.heat += (size * (1 - this.blow * 0.35) - k.heat) * (1 - Math.exp(-dt * (k.lit ? 9 : 16)));
      const side = k.x === 0 ? (k.i % 2 ? 1 : -1) * 0.4 : Math.sign(k.x) * (0.5 + Math.abs(k.x) / 15);
      const gust = this.blow * (3.8 * side + 1.5 * Math.sin(T * 31 + k.seed));
      const idle = this.reduced ? 0 : 0.5 * Math.sin(T * 2.3 + k.seed) + 0.3 * Math.sin(T * 7.1 + k.seed * 2);
      k.lean += (gust + idle - k.lean) * (1 - Math.exp(-dt * 12));
    }
    const heat = this.candles.reduce((s, k) => s + k.heat, 0) / this.count;
    this.level += (Math.sqrt(heat) - this.level) * (1 - Math.exp(-dt * 8));
    this.pan += (this.panTo - this.pan) * (1 - Math.exp(-dt * 2.5));

    for (const s of this.smoke) {
      s.age += dt;
      if (s.age < 0) continue;
      s.r -= dt * (3.8 - s.age * 0.8);
      s.c += dt * (Math.sin(s.age * 2.6 + s.seed) * 2.2 + s.vx);
    }
    this.smoke = this.smoke.filter((s) => s.age < s.life);
    if (this.sparks) this.#updateSparks(dt);
    return out;
  }

  #puff(k) {
    const n = this.reduced ? 6 : Math.max(9, Math.round(90 / this.count));
    for (let i = 0; i < Math.min(n, 26); i++) {
      this.smoke.push({ c: k.col, r: k.row, age: -i * 0.075, life: 2 + Math.random(), seed: k.seed + i * 0.12, vx: (Math.random() - 0.5) * 1.2 });
    }
  }

  // ── 結尾：火花聚成文字 ────────────────────────────────

  celebrate() {
    this.sparks = [];
    this.#layoutText(false);
  }

  #layoutText(settled) {
    const lines = [['HAPPY', 9], ['BIRTHDAY', 9]];
    const cjk = /[^\x00-\u024f]/.test(this.name);
    if (this.name) lines.push([this.name, cjk ? 13 : 9]);
    const scale = Math.min(1, (this.textRows * 0.56) / lines.reduce((s, l) => s + l[1] + 1.5, 0));
    let top = Math.max(3, Math.round(this.textRows * 0.07));
    const targets = [];
    lines.forEach(([text, h0], li) => {
      const h = Math.round(h0 * scale);
      targets.push(...rasterise(text, h).map((t) => ({ ...t, r: t.r + top, line: li })));
      top += h + Math.round(1.5 * scale);
    });
    this.panTo = Math.max(0, top / TEXT + 1 - this.topRow);
    if (settled || this.reduced) {
      this.sparks = targets.map((t) => ({ ...this.#spark(t), c: t.c, r: t.r, age: 9 }));
    } else {
      this.sparks = targets.map((t) => this.#spark(t));
    }
    this.confetti = this.reduced ? [] : Array.from({ length: 46 }, (_, i) => ({
      c: Math.random() * COLS, r: -Math.random() * this.rows, v: 4 + Math.random() * 6, seed: i, color: PASTEL[i % 5],
    }));
  }

  #spark(t) {
    const from = this.candles[Math.floor(Math.random() * this.count)];
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2;
    const v = 25 + Math.random() * 45;
    return {
      tc: t.c, tr: t.r, cov: t.cov, line: t.line,
      c: from.col * TEXT, r: from.row * TEXT, vc: Math.cos(a) * v, vr: (Math.sin(a) * v) / ASPECT,
      age: -t.line * 0.9 - Math.random() * 0.35, seed: Math.random() * 50,
    };
  }

  #updateSparks(dt) {
    for (const s of this.sparks) {
      s.age += dt;
      if (s.age < 0) continue;
      if (s.age < 0.7) {
        s.vr += 22 * dt;
        s.vc *= 1 - dt; s.c += s.vc * dt; s.r += s.vr * dt;
      } else {
        const k = 1 - Math.exp(-dt * Math.min(9, (s.age - 0.7) * 9));
        s.c += (s.tc - s.c) * k;
        s.r += (s.tr - s.r) * k;
      }
    }
    for (const f of this.confetti) {
      f.r += f.v * dt;
      f.c += Math.sin(this.time * 2 + f.seed) * dt * 4;
      if (f.r > this.rows) { f.r = -1; f.c = Math.random() * COLS; }
    }
  }

  // ── 繪製 ──────────────────────────────────────────────

  #set(c, r, ch, R, G, B, L = this.main) {
    c = Math.floor(c); r = Math.floor(r);
    if (c < 0 || c >= L.cols || r < 0 || r >= L.rows) return;
    const i = r * L.cols + c;
    L.glyph[i] = ch;
    L.rgb[i * 3] = R; L.rgb[i * 3 + 1] = G; L.rgb[i * 3 + 2] = B;
  }

  draw() {
    this.main.glyph.fill('');
    this.text.glyph.fill('');
    this.#drawGlow();
    this.#drawCake();
    for (const k of this.order) {
      this.#drawCandle(k);
      if (k.heat > 0.04) this.#drawFlame(k.col, k.row + this.pan - 0.5, k.heat, k.lean, k.seed);
    }
    this.#drawSmoke();
    if (this.match) this.#drawMatch();
    if (this.sparks) { this.#drawSparks(); this.#drawConfetti(); }
    this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.#blit(this.main);
    if (this.sparks) this.#blit(this.text);
  }

  #drawGlow() {
    // 火光在空氣中的光暈：越遠的點越稀疏
    const L = this.level;
    if (L < 0.03) return;
    const cy = this.candles.reduce((s, k) => s + k.row, 0) / this.count + this.pan - 2;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < COLS; c++) {
        const v = L * Math.exp(-Math.hypot(c - COLS / 2, (r - cy) * ASPECT) / 15);
        if (v > 0.12 + hash(c, r) * 0.5) this.#set(c, r, '.', 60 + 150 * v, 30 + 70 * v, 30 + 20 * v);
      }
    }
  }

  /** 受光後的顏色：燭光偏暖，沒點燃時只剩冷色月光。(c, r) 是平移前的位置。 */
  #shade(color, k, c, r) {
    let near = 0;
    for (const q of this.candles) {
      if (q.heat > 0.02) near += q.heat * Math.exp(-Math.hypot(c - q.col, (r - q.foot) * ASPECT) / 9);
    }
    const m = this.match;
    const spark = m ? 0.45 * Math.exp(-Math.hypot(c - m.c, (r - m.r - 4) * ASPECT) / 9) : 0;
    const flick = this.reduced ? 1 : 1 + 0.03 * Math.sin(this.time * 9);
    const w = Math.min(1.12, (0.6 * this.level + 0.5 * Math.min(1, near) + spark) * flick + this.party);
    const moon = 0.54 * (1 - Math.min(1, w));
    return [color[0] * k * (w + moon * 0.8), color[1] * k * (w * 0.96 + moon * 0.9), color[2] * k * (w * 0.9 + moon * 1.35)];
  }

  #drawCake() {
    this.party = this.sparks ? clamp((this.time - (this.partyAt ??= this.time)) / 2) * 0.75 : 0;
    const pan = Math.round(this.pan);
    for (const q of this.cells) this.#set(q.c, q.r + pan, q.glyph, ...this.#shade(q.color, q.k, q.c, q.r));
  }

  #drawCandle(k) {
    const foot = k.foot + Math.round(this.pan);
    for (let y = 0; y < this.candleH; y++) {
      const color = (y + k.i) % 2 ? [255, 250, 240] : k.color;
      this.#set(k.col - 1, foot - y, '|', ...this.#shade(color, 1.15, k.col, k.foot - y));
      this.#set(k.col, foot - y, '|', ...this.#shade(color, 0.9, k.col, k.foot - y));
    }
    const ember = !k.lit && k.heat > 0.01;
    this.#set(k.col - 0.5, foot - this.candleH, 'i', ...(ember ? [255, 110, 40] : k.lit ? [120, 70, 40] : [170, 150, 150]));
  }

  /** 以 (col,row) 為燭芯頂端的一朵火焰 */
  #drawFlame(col, row, heat, lean, seed, size = 1) {
    const H = 5.4 * heat * size * this.S, W = 2 * (0.6 + 0.4 * heat) * size;
    const T = this.reduced ? 0 : this.time;
    const flick = 1 + 0.08 * Math.sin(T * 13 + seed) + 0.06 * Math.sin(T * 23 + seed * 3);
    for (let r = Math.floor(row - H * 1.25); r <= row; r++) {
      const t = (row - r) / (H * flick);
      if (t < -0.12 || t > 1.1) continue;
      const mid = col + lean * t * t * 1.1 + Math.sin(T * 9 + seed + t * 5) * 0.35 * t;
      const half = W * Math.sqrt(clamp(t + 0.2)) * (1.15 - t);
      if (half <= 0) continue;
      for (let c = Math.floor(mid - half - 1); c <= mid + half + 1; c++) {
        const e = 1 - Math.abs(c + 0.5 - mid) / (half + 0.4);
        if (e <= 0) continue;
        const v = clamp(e * 1.25 * (1.1 - t * 0.6));
        const g = FLAME[Math.min(FLAME.length - 1, Math.floor(v * FLAME.length))];
        if (t < 0.1 && e < 0.75) this.#set(c, r, g, 90, 130, 255);
        else this.#set(c, r, g, 255, mix(95, 248, v), mix(20, 190, v ** 2.2));
      }
    }
  }

  #drawMatch() {
    const { c, r } = this.match;
    for (let i = 0; i <= 4; i++) this.#set(c + i * 0.65, r + i, '\\', 235, 185, 120);
    this.#set(c, r, '@', 255, 90, 50);
    this.#drawFlame(c, r - 0.5, 0.75, 0.4 * Math.sin(this.time * 4), 3);
  }

  #drawSmoke() {
    for (const s of this.smoke) {
      if (s.age < 0) continue;
      const a = 1 - s.age / s.life;
      const v = 55 + 130 * a;
      this.#set(s.c, s.r + this.pan, a > 0.75 ? '§' : a > 0.5 ? '~' : a > 0.25 ? '°' : '.', v, v, v * 1.08);
    }
  }

  #drawConfetti() {
    const { glyph, cols } = this.text;
    for (const f of this.confetti) {
      // 彩花從字的後面飄過，不蓋住字
      const at = Math.floor((Math.floor(f.r) + 0.5) * TEXT) * cols + Math.floor((Math.floor(f.c) + 0.5) * TEXT);
      if (glyph[at] || glyph[at - 1] || glyph[at + 1]) continue;
      const g = '*+o~'[Math.floor(this.time * 3 + f.seed) % 4];
      this.#set(f.c, f.r, g, f.color[0] * 0.75, f.color[1] * 0.75, f.color[2] * 0.75);
    }
  }

  #drawSparks() {
    for (const s of this.sparks) {
      if (s.age < 0) continue;
      const home = clamp((s.age - 1.1) / 0.5);
      const tw = 0.5 + 0.5 * Math.sin(this.time * 5 + s.seed);
      if (home >= 1) {
        const sweep = Math.exp(-(((this.time * 26 - s.tc - s.tr) % 110 + 110) % 110) / 5);
        const l = 0.78 + 0.12 * tw + 0.4 * sweep;
        const base = s.line === 2 ? [255, 150, 175] : [255, 205, 100];
        this.#set(s.tc, s.tr, s.cov > 0.66 ? '#' : '+',
          base[0] * l, base[1] * l + 60 * sweep, base[2] * l + 110 * sweep, this.text);
      } else {
        this.#set(s.c, s.r, tw > 0.6 ? '*' : tw > 0.3 ? '+' : '.', 255, 170 + 80 * tw, 70 + 110 * tw, this.text);
      }
    }
  }

  #blit({ cols, glyph, rgb }) {
    const { g } = this;
    const cw = (this.cw * COLS) / cols, ch = cw * ASPECT;
    g.font = `700 ${cw * 1.62}px ui-monospace, Menlo, "Roboto Mono", "DejaVu Sans Mono", monospace`;
    let last = -1;
    for (let i = 0; i < glyph.length; i++) {
      if (!glyph[i]) continue;
      // 顏色量化，減少切換 fillStyle
      const q = (v) => Math.min(255, Math.max(0, v)) & 0xf8;
      const key = (q(rgb[i * 3]) << 16) | (q(rgb[i * 3 + 1]) << 8) | q(rgb[i * 3 + 2]);
      if (key !== last) { g.fillStyle = `#${key.toString(16).padStart(6, '0')}`; last = key; }
      g.fillText(glyph[i], ((i % cols) + 0.5) * cw, (Math.floor(i / cols) + 0.5) * ch);
    }
  }
}

function layer(cols, rows) {
  return { cols, rows, glyph: new Array(cols * rows).fill(''), rgb: new Float32Array(cols * rows * 3) };
}

/** 把一行字轉成字元格座標；h 是列數，寬度自動縮到畫面內。 */
function rasterise(text, h) {
  const px = 6, W = TEXT_COLS * px, rowPx = px * ASPECT, Hpx = Math.ceil(h * rowPx);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = Hpx;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const font = (s) => `700 ${s}px Arial, "PingFang TC", "Noto Sans TC", system-ui, sans-serif`;
  let size = Hpx * 1.05;
  g.font = font(size);
  const w = g.measureText(text).width, maxW = (TEXT_COLS - 4) * px;
  // 英文字形偏寬時只壓寬度，保留高度；壓太多才縮小
  let sx = Math.min(1, maxW / w);
  if (sx < 0.7) { size *= sx / 0.7; sx = 0.7; }
  g.font = font(size);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  const b = g.measureText(text);
  g.translate(W / 2, (Hpx + b.actualBoundingBoxAscent - b.actualBoundingBoxDescent) / 2);
  g.scale(sx, 1);
  g.fillText(text, 0, 0);
  const d = g.getImageData(0, 0, W, Hpx).data, out = [];
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < TEXT_COLS; c++) {
      let sum = 0, n = 0;
      for (let y = Math.floor(r * rowPx); y < Math.min(Hpx, (r + 1) * rowPx); y++) {
        for (let x = c * px; x < (c + 1) * px; x++) { sum += d[(y * W + x) * 4 + 3]; n++; }
      }
      const cov = sum / n / 255;
      if (cov > 0.42) out.push({ c, r, cov });
    }
  }
  return out;
}
