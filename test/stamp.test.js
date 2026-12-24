import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStamp, readFont, layout, normalize, toStl } from '../src/index.js';
import { FONTS } from '../web/fonts.js';

const open = url => { const b = readFileSync(new URL(url)); return readFont(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const fonts = Object.fromEntries(FONTS.map(f => [f.id, open(f.url)]));
const arimo = fonts.arimo;
const near = (a, b, by = 0.02) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
/** Heights at which the solid is crossed on the way up through (x, y). */
function crossings(pos, x, y) {
  const out = [];
  for (let i = 0; i < pos.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = pos.subarray(i, i + 9), d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(d) < 1e-9) continue;
    const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / d, w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / d;
    if (u >= 0 && w >= 0 && u + w <= 1) out.push(+(az + u * (bz - az) + w * (cz - az)).toFixed(3));
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

test('a stamp has the layers of the FreeCAD script', () => {
  const m = makeStamp(arimo, 'I', {});
  assert.equal(m.open, 0);
  near(m.overall[0], m.text[0] + 4); near(m.overall[1], m.text[1] + 4); assert.equal(m.overall[2], 9);
  const x = m.overall[0] / 2, y = 0.123;
  assert.deepEqual(crossings(m.positions, 0.05, y), [0, 9]); // the letter runs right through
  assert.deepEqual(crossings(m.positions, x - 0.5, y), [0, 3]); // border and plate
  assert.deepEqual(crossings(m.positions, x - 1.5, y), [1, 3]); // plate only, with a recessed back
});

test('letter height is the span of all capitals', () => {
  const all = makeStamp(arimo, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', { letterSize: 25 });
  near(all.text[1], 25, 0.05);
});

test('mirroring flips the text left to right', () => {
  const side = o => { const { positions: p } = makeStamp(arimo, 'L', { type: 'letters', letterSize: 20, ...o }); return crossings(p, -p.reduce((m, v, i) => (i % 3 ? m : Math.max(m, v)), 0) + 0.5, 5).length > 0; };
  assert.equal(side({}), true); // the upright of an L is on the left
  assert.equal(side({ mirror: true }), false);
});

test('letters only is just the text', () => {
  const m = makeStamp(arimo, 'AMACO', { type: 'letters' });
  assert.deepEqual(crossings(m.positions, m.overall[0], 0), []);
  near(m.overall[2], 6.3); assert.deepEqual(m.overall.slice(0, 2), m.text);
});

test('lines are centered, and typed spaces at the start push a line over', () => {
  const span = l => { const xs = l.flat().map(p => p[0]); return [Math.min(...xs), Math.max(...xs)]; };
  const o = normalize({});
  const [a, b] = layout(arimo, "POTTER'S\nCHOICE", o).lines.map(span);
  near(a[0] + a[1], b[0] + b[1]);
  const [, c] = layout(arimo, "POTTER'S\n  CHOICE", o).lines.map(span);
  assert.ok(c[0] > b[0]);
  const left = layout(arimo, 'AB\n\nC', { ...o, align: 'left' }).lines.map(span);
  assert.equal(left.length, 2); near(left[0][0], 0); near(left[1][0], 0);
});

test('every font makes closed solids at every kind of setting', () => {
  const texts = ['POTTER\'S\nCHOICE', 'Thyme & Sage', 'gjpqy\n@%$#!?', 'é ñ ü 0123456789', '"%8B&"'];
  const settings = [{}, { type: 'letters' }, { lowerExtrude: 0 }, { lowerBorder: 0 }, { lowerBorder: 9 }, { lowerBorder: 3.3 }, { lowerBorder: 2 }, { lineSpacing: 0.7 }, { letterSize: 4 }, { lowerExtrude: 5, basePad: 0.5 }, { style: 'balloon' }, { style: 'balloon', lowerBorder: 2, puff: 200, letterSize: 25 }];
  // Each font meets each setting, with a different text every time.
  Object.entries(fonts).forEach(([id, font], i) => settings.forEach((s, j) => {
    const t = texts[(i + j) % texts.length];
    const m = makeStamp(font, t, s);
    assert.equal(m.open, 0); assert.ok(m.volume > 0, `${id} ${t} ${JSON.stringify(s)}`);
  }));
});

test('balloon letters are half round across a stroke, and flat underneath', () => {
  const stroke = o => makeStamp(arimo, 'I', { type: 'letters', style: 'balloon', letterSize: 60, ...o });
  const m = stroke({}), half = m.overall[0] / 2;
  assert.equal(m.open, 0);
  near(m.overall[2], half, half * 0.03); // an upright stroke is half a circle
  for (const x of [0.3, 0.6, 0.85]) { const [low, high] = crossings(m.positions, x * half + 0.001, 0.123); assert.equal(low, 0); near(high, half * Math.sqrt(1 - x * x), half * 0.04); }
  near(stroke({ puff: 50 }).overall[2], m.overall[2] / 2, 0.01);
  assert.deepEqual(m.overall.slice(0, 2), makeStamp(arimo, 'I', { type: 'letters', letterSize: 60 }).overall.slice(0, 2)); // same outline as flat letters
});

test('a balloon stamp keeps its depth, plate and back, with rounded tops', () => {
  const o = { style: 'balloon', letterSize: 20 }, m = makeStamp(arimo, 'I', o), half = m.text[0] / 2, y = 0.123;
  assert.equal(m.open, 0); near(m.overall[2], 9);
  const [low, high] = crossings(m.positions, half * 0.85, y);
  assert.equal(low, 0); near(high, 9 - half * (1 - Math.sqrt(1 - 0.85 ** 2)), half * 0.05);
  assert.deepEqual(crossings(m.positions, m.overall[0] / 2 - 1.5, y), [1, 3]);
  const tall = makeStamp(arimo, 'I', { ...o, extrudeHeight: 0.5 });
  assert.equal(tall.open, 0); near(tall.overall[2], 3 + half, half * 0.05); // taller than the depth: straight on the plate
});

test('missing characters and unusable input are reported', () => {
  assert.deepEqual(layout(arimo, 'a漢', normalize({})).missing, ['漢']);
  assert.throws(() => makeStamp(arimo, '  \n ', {}), /Type some text/);
  assert.throws(() => makeStamp(arimo, 'a', { letterSize: NaN }), /Letter height/);
  assert.throws(() => makeStamp(arimo, 'a', { basePad: 0 }), /0\.5 or more/);
  assert.throws(() => readFont(new TextEncoder().encode('not a font at all').buffer), /could not be read/);
});

test('the STL holds every triangle', () => {
  const m = makeStamp(arimo, 'Hi', {}), stl = toStl(m.positions);
  assert.equal(stl.length, 84 + 50 * m.positions.length / 9);
});
