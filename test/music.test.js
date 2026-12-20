import test from 'node:test';
import assert from 'node:assert/strict';
import { MELODY, BEATS } from '../js/music.js';
test('旋律拍數加總正確', () => assert.equal(MELODY.reduce((s, [, d]) => s + d, 0), BEATS));
