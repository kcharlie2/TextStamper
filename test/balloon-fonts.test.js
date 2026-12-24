import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStamp, readFont } from '../src/index.js';
import { FONTS } from '../web/fonts.js';

const texts = ['AMACO', 'Thyme & Sage', 'gjpqy\n@%$#!?', 'é ñ 0123', '"%8B&"'], sizes = [80, 12, 30, 5];
test('every font makes closed balloon letters', () => {
  FONTS.forEach(({ id, url }, i) => {
    const b = readFileSync(new URL(url)), font = readFont(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    for (const j of [i, i + 1]) {
      const text = texts[j % texts.length], m = makeStamp(font, text, { type: 'letters', style: 'balloon', letterSize: sizes[j % sizes.length] });
      assert.equal(m.open, 0); assert.ok(m.volume > 0 && m.overall[2] > 0.1, `${id} ${text}`);
      assert.ok(m.positions.every(Number.isFinite));
    }
  });
});
