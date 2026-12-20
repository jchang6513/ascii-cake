// 合成測試聲音。rng 固定種子，結果可重現。
export function rng(seed = 1) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const scaleTo = (x, db) => {
  const rms = Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
  const g = 10 ** (db / 20) / rms;
  return x.map((v) => v * g);
};
/** 低頻為主、音量緩慢起伏的亂流噪音 */
export function blow(sec, db, sr = 48000, cut = 400, seed = 1) {
  const r = rng(seed), a = 1 - Math.exp((-2 * Math.PI * cut) / sr);
  let y = 0;
  const x = new Float32Array(sec * sr).map((_, i) => {
    y += a * (r() * 2 - 1 - y);
    return y * (1 + 0.3 * Math.sin((i / sr) * 2 * Math.PI * 5));
  });
  return scaleTo(x, db);
}
export const room = (sec, db, sr = 48000) => blow(sec, db, sr, 3000, 9);
/** 說話：泛音＋共振峰＋音高起伏，音節之間夾氣音 */
export function speech(sec, db, sr = 48000, f0 = 130) {
  const r = rng(4);
  let ph = 0, prev = 0;
  const x = new Float32Array(sec * sr).map((_, i) => {
    const t = i / sr, syl = (t * 4) % 1, n = r() * 2 - 1;
    const hiss = n - prev; prev = n;
    if (syl > 0.8) return hiss * 0.12;
    ph += (2 * Math.PI * f0 * (1 + 0.12 * Math.sin(t * 5))) / sr;
    let v = 0;
    for (let h = 1; h * f0 < 4000; h++) {
      const f = h * f0;
      v += (Math.sin(ph * h) / h) * (1 + 3 * Math.exp(-(((f - 600) / 200) ** 2)) + 2 * Math.exp(-(((f - 1500) / 300) ** 2)));
    }
    return v * Math.sin((Math.PI * syl) / 0.8) + n * 0.01;
  });
  return scaleTo(x, db);
}
export const hiss = (sec, db, sr = 48000) => {
  const r = rng(6); let p = 0;
  return scaleTo(new Float32Array(sec * sr).map(() => { const n = r() * 2 - 1, v = n - p; p = n; return v; }), db);
};
export const clap = (sec, db, sr = 48000) => {
  const r = rng(7);
  return scaleTo(new Float32Array(sec * sr).map((_, i) => (r() * 2 - 1) * Math.exp(-((i / sr) % 0.5) * 60)), db);
};
