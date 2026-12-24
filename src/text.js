// Turns text and a font into outlines in mm, y up, reading left to right.
import * as opentype from 'opentype.js/dist/opentype.mjs';

/** Reads a TTF, OTF or WOFF file. */
export function readFont(buffer) {
  const tag = String.fromCharCode(...new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength)));
  if (tag === 'wOF2') throw Error('WOFF2 fonts are not supported. Use the TTF or OTF file of this font.');
  if (tag === 'ttcf') throw Error('This file is a collection of several fonts. Use a single TTF or OTF file.');
  let font;
  try { font = opentype.parse(buffer); } catch { throw Error('This file could not be read as a font. Use a TTF, OTF or WOFF file.'); }
  return font;
}

const has = (font, c) => font.charToGlyphIndex(c) > 0;
function extent(font, chars) {
  let y0 = Infinity, y1 = -Infinity;
  for (const c of chars) if (has(font, c)) { const b = font.charToGlyph(c).getBoundingBox(); if (b.y2 > b.y1) { y0 = Math.min(y0, b.y1); y1 = Math.max(y1, b.y2); } }
  return { y0, y1 };
}
/** Heights in font units: `all` spans every capital from the lowest point to the highest, `cap` is a capital M. */
export function capitals(font) {
  let { y0, y1 } = extent(font, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  if (!(y1 > y0)) ({ y0, y1 } = { y0: 0, y1: font.unitsPerEm * 0.7 }); // a font without capitals
  const m = extent(font, 'M').y1;
  return { all: y1 - y0, cap: m > 0 && Number.isFinite(m) ? m : y1 - y0 };
}

// A glyph's curves as closed loops of points. `k` is mm per font unit.
const TOL = 0.015; // mm
function loops(commands, k, dx, dy) {
  const out = []; let cur = [], x = 0, y = 0;
  const put = (px, py) => { cur.push([px * k + dx, py * k + dy]); x = px; y = py; };
  const end = () => { if (cur.length > 2) out.push(cur); cur = []; };
  const count = (...d) => Math.min(60, Math.max(1, Math.ceil(Math.sqrt(Math.max(...d) * k / TOL / 4))));
  for (const c of commands) {
    if (c.type === 'M') { end(); put(c.x, c.y); }
    else if (c.type === 'L') put(c.x, c.y);
    else if (c.type === 'Q') {
      const [a, b] = [x, y], n = count(Math.hypot(a - 2 * c.x1 + c.x, b - 2 * c.y1 + c.y));
      for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; put(u * u * a + 2 * u * t * c.x1 + t * t * c.x, u * u * b + 2 * u * t * c.y1 + t * t * c.y); }
    } else if (c.type === 'C') {
      const [a, b] = [x, y], n = count(3 * Math.hypot(a - 2 * c.x1 + c.x2, b - 2 * c.y1 + c.y2), 3 * Math.hypot(c.x1 - 2 * c.x2 + c.x, c.y1 - 2 * c.y2 + c.y));
      for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; put(u ** 3 * a + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t ** 3 * c.x, u ** 3 * b + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t ** 3 * c.y); }
    } else if (c.type === 'Z') end();
  }
  end();
  return out;
}

/**
 * Lays out one stamp's text.
 * @returns {{lines: number[][][][], missing: string[]}} the loops of each line, and characters the font lacks
 */
export function layout(font, text, { letterSize, lineSpacing, align }) {
  const { all, cap } = capitals(font), k = letterSize / all, pitch = lineSpacing * cap * k;
  const missing = new Set(), rows = [];
  text.replace(/\r/g, '').replace(/\t/g, '    ').split('\n').forEach((line, row) => {
    const chars = [...line.normalize('NFC')], shapes = []; let x = 0, before = null;
    const space = font.charToGlyph(' ').advanceWidth || font.unitsPerEm / 4;
    for (const c of chars) {
      if (/\s/.test(c)) { x += space; before = null; continue; }
      if (!has(font, c)) { missing.add(c); before = null; continue; }
      const g = font.charToGlyph(c);
      if (before) x += font.getKerningValue(before, g) || 0;
      shapes.push(...loops(g.path.commands, k, x * k, -row * pitch));
      x += g.advanceWidth; before = g;
    }
    if (!shapes.length) return;
    // The line reaches from its first ink to its last, plus any spaces typed at either end.
    const xs = shapes.flat().map(p => p[0]), at = s => s.length * space * k;
    rows.push({ shapes, x0: xs.reduce((a, b) => Math.min(a, b)) - at(line.match(/^\s*/)[0]), x1: xs.reduce((a, b) => Math.max(a, b)) + at(line.match(/\s*$/)[0]) });
  });
  const place = { left: r => -r.x0, center: r => -(r.x0 + r.x1) / 2, right: r => -r.x1 }[align];
  return { lines: rows.map(r => { const dx = place(r); return r.shapes.map(s => s.map(([x, y]) => [x + dx, y])); }), missing: [...missing] };
}
