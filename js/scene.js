// ASCII 蛋糕場景：每個字元格先算好 3D 法線與材質，每一幀再依燭光重新打光。
// 單位：1 = 一格字元的寬度；一列的高度 = ASPECT。

const COLS = 64;
const ASPECT = 1.65;
const RAMP = ' .,:;i1tfLCG08@';
const FLAME = '.:;*oO&#@@';
const SIN = 0.4, COS = Math.sqrt(1 - SIN * SIN);

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

const CREAM = [255, 240, 218], PINK = [255, 96, 130], PLATE = [150, 165, 190], BERRY = [240, 48, 60];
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
    this.rows = Math.max(40, Math.ceil(h / this.ch));
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.g.font = `600 ${this.cw * 1.6}px ui-monospace, Menlo, "Roboto Mono", "DejaVu Sans Mono", monospace`;
    this.g.textAlign = 'center';
    this.g.textBaseline = 'middle';
    const n = COLS * this.rows;
    this.glyph = new Array(n);
    this.rgb = new Float32Array(n * 3);
    this.#bake();
    if (this.sparks) this.#layoutText(true);
  }

  // ── 幾何 ──────────────────────────────────────────────

  #bake() {
    const S = clamp((this.rows - 22) / 40, 0.6, 1.1);
    this.S = S;
    this.baseRow = this.rows - 14 - 7 * S;
    const buf = new Map(); // 可能超出畫面上緣或下緣（平移後才看得到），所以用 Map
    const put = (c, r, depth, cell) => {
      if (c < 0 || c >= COLS) return;
      const k = r * COLS + c, old = buf.get(k);
      if (!old || depth > old.depth) buf.set(k, { ...cell, c, r, depth, n: hash(c, r) });
    };
    const up = (r) => (this.baseRow - r) * ASPECT;

    const cylinder = (cx, cz, R, y0, y1, mat, extra = {}) => {
      const cy = cz * SIN; // 圓心 Z 造成的畫面位移
      const r0 = Math.floor(this.baseRow - (y1 * COS + R * SIN - cy) / ASPECT) - 1;
      const r1 = Math.ceil(this.baseRow - (y0 * COS - R * SIN - cy) / ASPECT) + 1;
      for (let r = r0; r <= r1; r++) {
        for (let c = Math.floor(COLS / 2 + cx - R) - 1; c <= COLS / 2 + cx + R + 1; c++) {
          const X = c + 0.5 - COLS / 2, dx = X - cx, sy = up(r);
          if (Math.abs(dx) >= R) continue;
          const Zt = (y1 * COS - sy) / SIN;
          if (dx * dx + (Zt - cz) ** 2 < R * R) {
            put(c, r, y1 * SIN + Zt * COS, { p: [X, y1, Zt], nrm: [0, 1, 0], mat: `${mat}Top`, u: 0, v: 0, ...extra });
            continue;
          }
          const dz = Math.sqrt(R * R - dx * dx), Z = cz + dz;
          const Y = (sy + Z * SIN) / COS;
          if (Y >= y0 && Y <= y1) {
            put(c, r, Y * SIN + Z * COS, {
              p: [X, Y, Z], nrm: [dx / R, 0, dz / R], mat, u: Math.atan2(dx, dz) * R, v: y1 - Y, ...extra,
            });
          }
        }
      }
    };
    const ball = (x, y, z, rad, mat) => {
      const px = x + COLS / 2, py = y * COS - z * SIN;
      for (let r = Math.floor(this.baseRow - (py + rad) / ASPECT); r <= Math.ceil(this.baseRow - (py - rad) / ASPECT); r++) {
        for (let c = Math.floor(px - rad); c <= px + rad; c++) {
          const dx = c + 0.5 - px, dy = up(r) - py, d2 = rad * rad - dx * dx - dy * dy;
          if (d2 <= 0) continue;
          const d = Math.sqrt(d2);
          const nrm = [dx / rad, (dy * COS + d * SIN) / rad, (d * COS - dy * SIN) / rad];
          put(c, r, y * SIN + z * COS + d, {
            p: [x + nrm[0] * rad, y + nrm[1] * rad, z + nrm[2] * rad], nrm, mat, u: dx, v: dy,
          });
        }
      }
    };

    const R1 = 25 * S, R2 = 17 * S, h1 = 13 * S, h2 = 24 * S;
    cylinder(0, 0, 29 * S, -1.5, 0, 'plate');
    cylinder(0, 0, R1, 0, h1, 'lower');
    cylinder(0, 0, R2, h1, h2, 'upper');
    const ring = (n, R, y, rad, mat, off = 0) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + off) / n) * Math.PI * 2;
        ball(Math.sin(a) * R, y, Math.cos(a) * R, rad, mat);
      }
    };
    ring(26, R1 + 0.6, 1.2, 1.9 * S, 'cream');
    ring(18, R2 + 0.6, h1 + 1, 1.7 * S, 'cream');
    ring(9, (R1 + R2) / 2 + 0.8, h1 + 1.6, 2.3 * S, 'berry', 0.5);

    // 蠟燭：1 根放中間，少於 10 根排一圈，更多排兩圈
    const n = this.count, inner = n > 10 ? Math.round(n * 0.35) : 0;
    const candleH = 10 * S;
    this.candles.forEach((k, i) => {
      const isIn = i < inner;
      const m = isIn ? inner : n - inner, j = isIn ? i : i - inner;
      const rad = n === 1 ? 0 : R2 * (isIn ? 0.36 : n < 4 ? 0.5 : 0.78);
      const a = ((j + (m % 2 ? 0 : 0.5)) / m) * Math.PI * 2;
      const x = Math.round(Math.sin(a) * rad), z = Math.cos(a) * rad;
      cylinder(x, z, 1.05, h2, h2 + candleH, 'candle', { k });
      k.x = x; k.z = z; k.y = h2 + candleH + 1.5;
      k.col = x + COLS / 2;
      k.row = this.baseRow - (k.y * COS - z * SIN) / ASPECT; // 燭芯頂端
      k.depth = z;
      k.dist = Math.hypot(x, z * 0.5);
    });
    this.order = [...this.candles].sort((a, b) => a.depth - b.depth);
    this.cells = [...buf.values()];
    this.topRow = Math.min(...this.candles.map((k) => k.row)) - 6 * S;
  }

  // ── 互動 ──────────────────────────────────────────────

  toGrid(px, py) { return { c: px / this.cw, r: py / this.ch }; }

  /** 手指位置（格）；火柴頭在手指左上方，免得被擋住。回傳新點著的蠟燭。 */
  strike(c, r) {
    const tip = { c: c - 3, r: r - 6 };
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
      const side = k.x === 0 ? (k.i % 2 ? 1 : -1) * 0.4 : Math.sign(k.x) * (0.5 + Math.abs(k.x) / 20);
      const gust = this.blow * (5 * side + 2 * Math.sin(T * 31 + k.seed));
      const idle = this.reduced ? 0 : 0.5 * Math.sin(T * 2.3 + k.seed) + 0.3 * Math.sin(T * 7.1 + k.seed * 2);
      k.lean += (gust + idle - k.lean) * (1 - Math.exp(-dt * 12));
    }
    const heat = this.candles.reduce((s, k) => s + k.heat, 0) / this.count;
    this.level += (Math.sqrt(heat) - this.level) * (1 - Math.exp(-dt * 8));
    this.pan += (this.panTo - this.pan) * (1 - Math.exp(-dt * 2.5));

    for (const s of this.smoke) {
      s.age += dt;
      if (s.age < 0) continue;
      s.r -= dt * (5 - s.age);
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
    const scale = Math.min(1, (this.rows * 0.56) / lines.reduce((s, l) => s + l[1] + 1.5, 0));
    let top = Math.max(3, Math.round(this.rows * 0.07));
    const targets = [];
    lines.forEach(([text, h0], li) => {
      const h = Math.round(h0 * scale);
      targets.push(...rasterise(text, h).map((t) => ({ ...t, r: t.r + top, line: li })));
      top += h + Math.round(1.5 * scale);
    });
    this.panTo = Math.max(0, top + 1 - this.topRow - 5 * this.S);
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
      c: from.col, r: from.row, vc: Math.cos(a) * v, vr: (Math.sin(a) * v) / ASPECT,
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

  #set(c, r, ch, R, G, B) {
    c = Math.floor(c); r = Math.floor(r);
    if (c < 0 || c >= COLS || r < 0 || r >= this.rows) return;
    const i = r * COLS + c;
    this.glyph[i] = ch;
    this.rgb[i * 3] = R; this.rgb[i * 3 + 1] = G; this.rgb[i * 3 + 2] = B;
  }

  draw() {
    this.glyph.fill('');
    this.#drawGlow();
    this.#drawCake();
    if (this.confetti) this.#drawConfetti();
    for (const k of this.order) this.#drawWick(k);
    for (const k of this.order) if (k.heat > 0.04) this.#drawFlame(k.col, k.row + this.pan, k.heat, k.lean, k.seed);
    this.#drawSmoke();
    if (this.match) this.#drawMatch();
    if (this.sparks) this.#drawSparks();
    this.#blit();
  }

  #drawGlow() {
    // 火光在空氣中的光暈：越遠的點越稀疏
    const party = this.sparks ? 0.25 : 0;
    const L = this.level;
    if (L < 0.03 && !party) return;
    const cy = this.candles.reduce((s, k) => s + k.row, 0) / this.count + this.pan - 2;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < COLS; c++) {
        const d = Math.hypot((c - COLS / 2) * 0.8, (r - cy) * ASPECT);
        const v = L * Math.exp(-d / 17) * (1 + 0.06 * Math.sin(this.time * 9));
        if (v > 0.06 + hash(c, r) * 0.4) this.#set(c, r, v > 0.45 ? ':' : '.', 60 + 170 * v, 30 + 90 * v, 22 + 25 * v);
      }
    }
  }

  #drawCake() {
    const lights = this.candles.filter((k) => k.heat > 0.02);
    const gain = 1.5 / Math.sqrt(Math.max(3, this.count));
    const party = this.sparks ? clamp((this.time - (this.partyAt ??= this.time)) / 2) * 0.3 : 0;
    const m = this.match && { x: this.match.c - COLS / 2, y: (this.baseRow - this.match.r) * ASPECT / COS + 8, z: 8 };
    const pan = Math.round(this.pan);
    for (const q of this.cells) {
      const [nx, ny, nz] = q.nrm;
      let w = 0; // 暖光
      const lamp = (x, y, z, e) => {
        const dx = x - q.p[0], dy = y - q.p[1], dz = z - q.p[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        const nl = (dx * nx + dy * ny + dz * nz) / Math.sqrt(d2 + 0.01);
        w += (e * Math.max(0, nl + 0.45)) / (1.45 * (1 + d2 / 260));
      };
      for (const k of lights) lamp(k.x, k.y + 2, k.z, k.heat * gain * (1 + 0.05 * Math.sin(this.time * 11 + k.seed)));
      if (m) lamp(m.x, m.y, m.z, 0.35);
      w += 0.5 * this.level * Math.max(0, nz) * (1 - ny) + party;
      w = 0.82 * (1 - Math.exp(-1.25 * w)); // 壓住亮部，頂面才不會糊成一片
      const moon = 0.16 + 0.2 * Math.max(0, -0.5 * nx + 0.6 * ny + 0.5 * nz); // 冷色月光

      const [base, tex] = this.#material(q);
      const lum = clamp((w + moon) * tex);
      if (lum < 0.035) continue;
      const glyph = RAMP[Math.min(RAMP.length - 1, Math.floor((lum ** 0.75 + (q.n - 0.5) * 0.09) * RAMP.length))] || '.';
      const a = 0.3 + w * 1.05, b = moon * 1.5;
      this.#set(q.c, q.r + pan, glyph === ' ' ? '.' : glyph,
        base[0] * tex * (a * 1.0 + b * 0.35), base[1] * tex * (a * 0.8 + b * 0.5), base[2] * tex * (a * 0.6 + b * 0.95));
    }
  }

  /** 回傳 [底色, 明暗倍率] */
  #material(q) {
    switch (q.mat) {
      case 'lowerTop': case 'upperTop': return [CREAM, 0.92 + q.n * 0.12];
      case 'lower': case 'upper': {
        // 鮮奶油沿著邊緣往下滴
        const drip = (2.6 + 1.5 * Math.sin(q.u * 0.55) + 1.1 * Math.sin(q.u * 1.27 + 2)) * this.S + 0.8;
        if (q.v < drip) return [CREAM, 1.05];
        const s = hash(Math.floor(q.u / 1.6) + 40, Math.floor(q.v / 2.4) + (q.mat === 'upper' ? 9 : 0));
        if (s > 0.87) return [PASTEL[Math.floor(s * 997) % 5], 1.25];
        return [PINK, 0.62];
      }
      case 'cream': return [CREAM, 1.08];
      case 'berry': return hash(q.c, q.r) > 0.82 ? [[255, 215, 130], 1] : [BERRY, 1.05];
      case 'candleTop': return [[255, 250, 235], 1.2];
      case 'candle': return Math.floor((q.v + q.u * 1.2) / 2.6) % 2 ? [[255, 250, 240], 1.15] : [q.k.color, 1.2];
      default: return [PLATE, 0.7];
    }
  }

  #drawWick(k) {
    const ember = !k.lit && k.heat > 0.01;
    this.#set(k.col, k.row + this.pan + 0.4, '|', ...(ember ? [255, 110, 40] : k.lit ? [120, 60, 30] : [150, 135, 125]));
  }

  /** 以 (col,row) 為燭芯頂端的一朵火焰 */
  #drawFlame(col, row, heat, lean, seed, size = 1) {
    const H = 6.2 * heat * size * (0.8 + 0.2 * this.S), W = 2.8 * (0.6 + 0.4 * heat) * size;
    const T = this.reduced ? 0 : this.time;
    const flick = 1 + 0.08 * Math.sin(T * 13 + seed) + 0.06 * Math.sin(T * 23 + seed * 3);
    for (let r = Math.floor(row - H * 1.25); r <= row + 0.5; r++) {
      const t = (row - r) / (H * flick);
      if (t < -0.12 || t > 1.1) continue;
      const mid = col + lean * t * t * 1.1 + Math.sin(T * 9 + seed + t * 5) * 0.35 * t;
      const half = W * Math.sqrt(clamp(t + 0.18)) * (1.12 - t) * 1.25;
      if (half <= 0) continue;
      for (let c = Math.floor(mid - half - 1); c <= mid + half + 1; c++) {
        const e = 1 - Math.abs(c + 0.5 - mid) / (half + 0.35);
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
    for (let i = 0; i <= 6; i++) this.#set(c + i * 0.5, r + i, '\\', 235, 185, 120);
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
    for (const f of this.confetti) {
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
          base[0] * l, base[1] * l + 60 * sweep, base[2] * l + 110 * sweep);
      } else {
        this.#set(s.c, s.r, tw > 0.6 ? '*' : tw > 0.3 ? '+' : '.', 255, 170 + 80 * tw, 70 + 110 * tw);
      }
    }
  }

  #blit() {
    const { g, cw, ch, rgb, glyph } = this;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    let last = -1;
    for (let i = 0; i < glyph.length; i++) {
      if (!glyph[i]) continue;
      // 顏色量化，減少切換 fillStyle
      const q = (v) => Math.min(255, Math.max(0, v)) & 0xf8;
      const key = (q(rgb[i * 3]) << 16) | (q(rgb[i * 3 + 1]) << 8) | q(rgb[i * 3 + 2]);
      if (key !== last) { g.fillStyle = `#${key.toString(16).padStart(6, '0')}`; last = key; }
      g.fillText(glyph[i], ((i % COLS) + 0.5) * cw, (Math.floor(i / COLS) + 0.5) * ch);
    }
  }
}

/** 把一行字轉成字元格座標；h 是列數，寬度自動縮到畫面內。 */
function rasterise(text, h) {
  const px = 6, W = COLS * px, rowPx = px * ASPECT, Hpx = Math.ceil(h * rowPx);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = Hpx;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const font = (s) => `700 ${s}px Arial, "PingFang TC", "Noto Sans TC", system-ui, sans-serif`;
  let size = Hpx * 1.05;
  g.font = font(size);
  const w = g.measureText(text).width, maxW = (COLS - 4) * px;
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
    for (let c = 0; c < COLS; c++) {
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
