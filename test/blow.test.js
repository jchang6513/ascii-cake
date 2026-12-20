import test from 'node:test';
import assert from 'node:assert/strict';
import { BlowDetector, FRAME } from '../js/blow.js';
import { blow, speech, room, hiss, clap } from './sounds.js';

function feed(x, sr = 48000, calib = room(1.5, -62, sr)) {
  const d = new BlowDetector(sr), hop = Math.round(sr / 30), out = [];
  for (let i = 0; i + FRAME <= calib.length; i += hop) d.calibrate(calib.subarray(i, i + FRAME));
  d.finishCalibration();
  for (let i = 0; i + FRAME <= x.length; i += hop) out.push(d.process(x.subarray(i, i + FRAME), 1 / 30));
  const s = out.map((o) => o.strength);
  return { max: Math.max(...s), mean: s.reduce((a, b) => a + b, 0) / s.length, pitch: out.map((o) => o.pitch) };
}

for (const sr of [44100, 48000]) {
  for (const cut of [120, 400, 900]) {
    test(`吹氣會被偵測到（${sr} Hz，低通 ${cut}）`, () => {
      assert.ok(feed(blow(2, -20, sr, cut), sr).mean > 0.5);
    });
  }
  for (const f0 of [100, 130, 220, 300]) {
    test(`說話不會誤觸（${sr} Hz，音高 ${f0}）`, () => {
      assert.ok(feed(speech(4, -18, sr, f0), sr).max < 0.15);
    });
  }
}
test('輕輕吹比用力吹弱', () => assert.ok(feed(blow(2, -38)).mean < feed(blow(2, -16)).mean - 0.2));
test('環境噪音不會誤觸', () => assert.equal(feed(room(3, -60)).max, 0));
test('嘶聲不會誤觸', () => assert.ok(feed(hiss(3, -20)).max < 0.05));
test('拍手不會誤觸', () => assert.ok(feed(clap(3, -25)).max < 0.25));
test('校正時有人講話，之後仍吹得熄', () => assert.ok(feed(blow(2, -18), 48000, speech(1.5, -15)).mean > 0.5));
