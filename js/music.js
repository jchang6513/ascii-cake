// 〈Happy Birthday to You〉（旋律屬公有領域），用 Web Audio 即時合成，不需要音檔。

const C4 = 60;
// [MIDI 音高, 拍數]，3/4 拍，第一小節前有一拍弱起
export const MELODY = [
  [60, .75], [60, .25], [62, 1], [60, 1], [65, 1], [64, 2],
  [60, .75], [60, .25], [62, 1], [60, 1], [67, 1], [65, 2],
  [60, .75], [60, .25], [72, 1], [69, 1], [65, 1], [64, 1], [62, 1],
  [70, .75], [70, .25], [69, 1], [65, 1], [67, 1], [65, 2],
];
// 每小節的低音與和弦，從第 1 拍（弱起之後）開始
const F = [41, [57, 60, 65]], C7 = [36, [58, 60, 64]], Bb = [46, [58, 62, 65]];
const BARS = [F, C7, C7, F, F, Bb, F, F];
export const BEATS = 24;

const freq = (m) => 440 * 2 ** ((m - 69) / 12);

export class Music {
  muted = false;
  mode = null;

  /** 必須在使用者手勢中呼叫，瀏覽器才准出聲。 */
  unlock() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 1;
      const comp = this.ctx.createDynamicsCompressor();
      this.out.connect(comp).connect(this.ctx.destination);
      // 一點點回音，讓音色不會太乾
      const delay = this.ctx.createDelay();
      delay.delayTime.value = 0.23;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.22;
      this.out.connect(delay).connect(wet).connect(comp);
      wet.connect(delay);
    }
    if (this.ctx.state !== 'running') this.ctx.resume();
  }

  /** iOS：播放時不受靜音鍵影響；收音時要切換類型。 */
  session(type) {
    try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* 不支援就算了 */ }
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
  }

  #note(bus, midi, t, len, type, vol) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq(midi);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  #bell(bus, midi, t, vol) {
    this.#note(bus, midi, t, 1.5, 'sine', vol);
    this.#note(bus, midi + 12, t, 0.7, 'sine', vol * 0.35);
    this.#note(bus, midi + 28, t, 0.25, 'sine', vol * 0.14);
  }

  /** 點亮蠟燭的叮一聲。 */
  chime(i) {
    if (this.ctx?.state !== 'running') return;
    const scale = [0, 2, 4, 7, 9];
    this.#bell(this.out, C4 + 24 + scale[i % 5], this.ctx.currentTime, 0.12);
  }

  /** mode：'box' 輕柔音樂盒；'party' 有伴奏的完整版。會循環到 stop() 為止。 */
  play(mode) {
    this.stop(0.1);
    this.mode = mode;
    const bus = this.ctx.createGain();
    bus.connect(this.out);
    this.bus = bus;
    const party = mode === 'party';
    const beat = party ? 0.42 : 0.6;

    const verse = (t0) => {
      if (this.bus !== bus) return;
      let t = t0;
      for (const [m, d] of MELODY) {
        this.#bell(bus, m + 12, t, party ? 0.26 : 0.13);
        if (party) this.#note(bus, m, t, d * beat + 0.25, 'triangle', 0.16);
        t += d * beat;
      }
      BARS.forEach(([bass, chord], i) => {
        const b = t0 + (1 + i * 3) * beat;
        if (party) {
          this.#note(bus, bass, b, 0.7, 'triangle', 0.26);
          for (const k of [1, 2]) {
            if (i === BARS.length - 1 && k === 2) continue;
            for (const c of chord) this.#note(bus, c, b + k * beat, 0.28, 'triangle', 0.06);
          }
        } else {
          this.#note(bus, chord[0], b, 1.6, 'sine', 0.05);
        }
      });
      const next = t0 + BEATS * beat + (party ? 0.4 : 1.6);
      this.timer = setTimeout(() => verse(Math.max(next, this.ctx.currentTime + 0.05)),
        Math.max(0, (next - this.ctx.currentTime - 0.3) * 1000));
    };
    // resume 完成後才排音符，否則時間軸還停在 0
    this.ctx.resume().then(() => verse(this.ctx.currentTime + 0.08));
  }

  stop(fade = 0.4) {
    clearTimeout(this.timer);
    this.mode = null;
    const bus = this.bus;
    this.bus = null;
    if (!bus) return;
    bus.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 4);
    setTimeout(() => bus.disconnect(), fade * 1000 + 100);
  }
}
