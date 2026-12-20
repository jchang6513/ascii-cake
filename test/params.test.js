import test from 'node:test';
import assert from 'node:assert/strict';
import { readParams, shareUrl } from '../js/params.js';
test('分享連結可以原樣讀回', () => {
  const v = { name: '小明 & Amy', candles: 7 };
  assert.deepEqual(readParams(new URL(shareUrl('https://x.io/cake/?a=1#b', v)).search), v);
});
test('不合理的參數會被修正', () => {
  assert.deepEqual(readParams('?candles=999&name=' + '🎂'.repeat(20)), { name: '🎂'.repeat(12), candles: 20 });
  assert.deepEqual(readParams('?candles=abc'), { name: '', candles: 5 });
  assert.equal(readParams('?candles=-3').candles, 1);
});
