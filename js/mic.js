import { BlowDetector, FRAME } from './blow.js';

/** 麥克風 → 吹氣強度。聲音只在本機分析，不錄音、不上傳。 */
export class Mic {
  static get supported() {
    return !!navigator.mediaDevices?.getUserMedia;
  }

  async open() {
    // 在點擊當下就建立，iOS 才允許啟動
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx.resume();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      await this.ctx.resume();
      this.source = this.ctx.createMediaStreamSource(this.stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = FRAME;
      this.source.connect(this.analyser);
      this.buf = new Float32Array(FRAME);
      this.detector = new BlowDetector(this.ctx.sampleRate);
    } catch (e) {
      this.close();
      throw e;
    }
  }

  #read() {
    this.analyser.getFloatTimeDomainData(this.buf);
    return this.buf;
  }

  calibrate() { this.detector.calibrate(this.#read()); }
  finishCalibration() { this.detector.finishCalibration(); }
  listen(dt) { return this.detector.process(this.#read(), dt); }

  close() {
    this.stream?.getTracks().forEach((t) => t.stop());
    if (this.ctx && this.ctx.state !== 'closed') this.ctx.close();
    this.stream = null;
  }
}
