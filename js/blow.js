// 吹氣判斷：純運算，不碰瀏覽器 API，方便用合成聲音測試。
// 吹氣＝夠大聲、低頻為主、沒有音高（倒頻譜沒有明顯尖峰）、而且持續一段時間。

const N = 4096;
const HANN = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const a = (-2 * Math.PI) / len;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(a * k), s = Math.sin(a * k);
      for (let i = k; i < n; i += len) {
        const j = i + half;
        const xr = re[j] * c - im[j] * s, xi = re[j] * s + im[j] * c;
        re[j] = re[i] - xr; im[j] = im[i] - xi;
        re[i] += xr; im[i] += xi;
      }
    }
  }
}

/** 分析一格聲音（4096 個取樣）：音量 dB、低頻比例 0–1、音高明顯程度。 */
export function analyse(samples, sampleRate) {
  const re = new Float32Array(N), im = new Float32Array(N);
  let sum = 0;
  for (let i = 0; i < N; i++) {
    sum += samples[i] * samples[i];
    re[i] = samples[i] * HANN[i];
  }
  const db = 10 * Math.log10(sum / N + 1e-10);
  fft(re, im);

  const hz = sampleRate / N;
  let low = 0, all = 1e-12;
  const top = Math.min(N / 2, Math.floor(10000 / hz));
  for (let i = Math.ceil(30 / hz); i < top; i++) {
    const p = re[i] * re[i] + im[i] * im[i];
    all += p;
    if (i * hz < 1200) low += p;
  }

  // 80–4000 Hz 的對數頻譜 → 扣掉平滑包絡 → 再轉換一次，人聲的等距泛音會變成尖峰
  const i0 = Math.ceil(80 / hz), m = Math.floor(4000 / hz) - i0;
  const logs = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    logs[i] = 0.5 * Math.log(re[i + i0] ** 2 + im[i + i0] ** 2 + 1e-9);
  }
  const prefix = new Float32Array(m + 1);
  for (let i = 0; i < m; i++) prefix[i + 1] = prefix[i] + logs[i];
  const R = Math.round(260 / hz);
  const cr = new Float32Array(2048), ci = new Float32Array(2048);
  for (let i = 0; i < m; i++) {
    const a = Math.max(0, i - R), b = Math.min(m, i + R + 1);
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / m);
    cr[i] = (logs[i] - (prefix[b] - prefix[a]) / (b - a)) * w;
  }
  fft(cr, ci);
  let peak = 0;
  // 音高 80–450 Hz 對應的位置
  const q0 = Math.floor((2048 * hz) / 450), q1 = Math.ceil((2048 * hz) / 80);
  for (let q = q0; q <= q1; q++) peak = Math.max(peak, Math.hypot(cr[q], ci[q]));
  return { db, low: low / all, pitch: (4 * peak) / m };
}

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export class BlowDetector {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.floor = -60;
    this.calib = [];
    this.run = 0;       // 已持續多久像吹氣（秒）
    this.voice = 0;     // 聽到人聲後的冷卻時間（秒）
    this.strength = 0;
  }

  /** 校正期間每格呼叫一次，最後呼叫 finishCalibration()。 */
  calibrate(samples) {
    this.calib.push(analyse(samples, this.sampleRate).db);
  }

  finishCalibration() {
    if (!this.calib.length) return;
    const s = this.calib.sort((a, b) => a - b);
    // 校正時若有人在講話，噪音底不能被墊得太高，否則怎麼吹都不會過
    this.floor = clamp(s[s.length >> 1], -75, -38);
  }

  /** 回傳 { strength: 0–1, heard: 有聲音但不是吹氣 } */
  process(samples, dt) {
    const f = analyse(samples, this.sampleRate);
    const gate = Math.max(this.floor + 10, -46);
    const loud = f.db > gate;
    const pitched = f.pitch > PITCH_MAX;
    if (loud && pitched) this.voice = 0.25;
    else this.voice = Math.max(0, this.voice - dt);

    const blowing = loud && !pitched && this.voice === 0 && f.low > 0.4;
    this.run = blowing ? this.run + dt : Math.max(0, this.run - dt * 3);

    let target = 0;
    if (blowing && this.run > 0.15) target = clamp(0.3 + (0.7 * (f.db - gate)) / 20);
    const k = target > this.strength ? 12 : 7;
    this.strength += (target - this.strength) * (1 - Math.exp(-k * dt));
    if (this.strength < 0.01) this.strength = 0;
    return { strength: this.strength, heard: loud && !blowing, ...f };
  }
}

export const PITCH_MAX = 0.42;
export const FRAME = N;
