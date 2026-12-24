import test from 'node:test';
import assert from 'node:assert/strict';
import { OPTIONS, TYPES, ALIGN, defaultFor } from '../src/index.js';
import { SIZE, GROUPS } from '../web/controls.js';
import { guide, hasPicture } from '../web/guide.js';

test('the website has a control for every setting', () => {
  const shown = Object.assign({}, SIZE, ...GROUPS.map(g => g[1]));
  assert.deepEqual(Object.keys(shown).sort(), Object.keys(OPTIONS).sort());
  for (const [id, [max, step]] of Object.entries(shown)) for (const t of OPTIONS[id].types) assert.ok(max > defaultFor(id, t) && step > 0, id);
});

test('every input has a picture that can be drawn at any setting', () => {
  for (const type of TYPES) {
    const normal = { mirror: false, align: 'center', ...Object.fromEntries(Object.keys(OPTIONS).map(id => [id, defaultFor(id, type)])) };
    assert.ok(guide('', type, normal).svg.length > 400);
    const own = Object.keys(OPTIONS).filter(id => OPTIONS[id].types.includes(type));
    for (const id of [...own, 'mirror', 'align']) {
      assert.ok(hasPicture(id), id);
      for (const v of id === 'align' ? ALIGN : id === 'mirror' ? [true, false] : [defaultFor(id, type), OPTIONS[id].min, 40, 500, NaN, '']) {
        const g = guide(id, type, { ...normal, [id]: v });
        assert.ok(g.title && g.sentence, id);
        assert.doesNotMatch(g.svg + g.sentence, /NaN|Infinity|undefined/, `${type} ${id} ${v}`);
      }
    }
  }
});
