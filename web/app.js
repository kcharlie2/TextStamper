import { zipSync } from 'fflate';
import { OPTIONS, TYPES, ALIGN, STYLES, applies, DEFAULT_TYPE, DEFAULT_MIRROR, defaultFor, normalize } from '../src/options.js';
import { layout, splitLines, plain } from '../src/text.js';
import { toStl } from '../src/stl.js';
import { SIZE, GROUPS } from './controls.js';
import { createFontList } from './font-list.js';
import { createEditor } from './editor.js';
import { createPopup } from './popup.js';
import { drawPreview } from './drawing.js';
import { createModelView } from './model.js';

const $ = id => document.getElementById(id);
const STORE = 'clay-text-stamper', MOST = 60; // stamps at once

// ---------- controls ----------
const slider = (id, [max, step]) => {
  const { label, min, unit = 'mm' } = OPTIONS[id];
  return `<div class="field" data-field="${id}"><label for="${id}">${label}</label>
  <input type="range" data-id="${id}" min="${min}" max="${max}" step="${step}" aria-label="${label}, slider">
  <span class="num"><input type="number" id="${id}" min="${min}" step="any" inputmode="decimal"><i>${unit}</i></span></div>`;
};
const sliders = fields => Object.entries(fields).map(([id, kind]) => slider(id, kind)).join('');
$('size').innerHTML = sliders(SIZE);
$('groups').innerHTML = GROUPS.map(([title, fields]) => `<fieldset><legend>${title}</legend>${sliders(fields)}</fieldset>`).join('');

// ---------- state ----------
// Each type keeps its own settings, because their defaults differ.
const fresh = type => ({ align: 'center', style: 'flat', mirror: DEFAULT_MIRROR[type], ...Object.fromEntries(Object.keys(OPTIONS).map(id => [id, defaultFor(id, type) ?? defaultFor(id, DEFAULT_TYPE)])) });
let page = { text: [{ text: "POTTER'S\nCHOICE" }], each: 'all', type: DEFAULT_TYPE, font: '', all: Object.fromEntries(TYPES.map(t => [t, fresh(t)])) };
let font = null; // { regular, b, i, bi }, all but the first where there is one
let stamps = []; // { name, lines }
let models = null; // one for each stamp, once made

function restore() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE));
    if (typeof d.font === 'string') page.font = d.font;
    if (typeof d.text === 'string') page.text = [{ text: d.text }]; // saved before text had bold and italic
    else if (Array.isArray(d.text) && d.text.every(r => typeof r?.text === 'string')) page.text = d.text.map(({ text, b, i, u }) => ({ text, b: !!b, i: !!i, u: !!u }));
    if (TYPES.includes(d.type)) page.type = d.type;
    if (['all', 'line'].includes(d.each)) page.each = d.each;
    for (const t of TYPES) for (const k in page.all[t]) if (typeof d.all[t][k] === typeof page.all[t][k]) page.all[t][k] = d.all[t][k];
    for (const t of TYPES) if (!ALIGN.includes(page.all[t].align)) page.all[t].align = 'center';
    for (const t of TYPES) if (!STYLES.includes(page.all[t].style)) page.all[t].style = 'flat';
  } catch { /* first visit, or storage is off */ }
}
function remember() { try { localStorage.setItem(STORE, JSON.stringify(page)); } catch { /* storage is optional */ } }

// ---------- page ----------
const popup = createPopup($('form'), () => ({ type: page.type, settings: page.all[page.type] }));
const tidy = v => (Number.isFinite(v) ? +v.toFixed(2) : '');
const several = () => page.each === 'line';
function render() {
  const s = page.all[page.type];
  for (const [name, value] of [['type', page.type], ['each', page.each], ['align', s.align], ['style', s.style]]) document.querySelector(`[name=${name}][value=${value}]`).checked = true;
  for (const id in OPTIONS) {
    if ($(id) !== document.activeElement) $(id).value = tidy(s[id]);
    const range = document.querySelector(`[data-id=${id}]`);
    if (range !== document.activeElement) range.value = s[id];
  }
  $('mirror').checked = s.mirror;
  const lines = !several() && plain(page.text).trim().includes('\n');
  for (const f of document.querySelectorAll('[data-field]')) if (OPTIONS[f.dataset.field]) f.hidden = !applies(f.dataset.field, page.type, s.style) || (f.dataset.field === 'lineSpacing' && !lines);
  $('align').hidden = !lines;
  for (const g of $('groups').children) g.hidden = !g.querySelector('[data-field]:not([hidden])');
  $('mirror-hint').textContent = page.type === 'letters'
    ? (s.mirror ? 'On: the letters are backwards, for pressing into clay.' : 'Off: the letters read normally, for signs and lettering.')
    : (s.mirror ? 'On: the pressed clay reads correctly.' : 'Off: the text will come out backwards in the clay.');
  $('save').textContent = several() && stamps.length > 1 ? `Download ${stamps.length} STLs (zip)` : 'Download STL';
  $('front').textContent = page.type === 'stamp' ? 'Stamping side' : 'Front';
  popup.refresh();
}
function problem(text) { $('problem').hidden = !text; $('problem').textContent = text; }

function drawFlat() {
  const { type, all } = page, s = all[type], stamp = type === 'stamp';
  const step = drawPreview($('flat'), stamps.map(t => t.lines), { pad: stamp ? s.basePad : 0, border: stamp && s.lowerExtrude > 0 ? s.lowerBorder : 0, flip: stamp ? !s.mirror : s.mirror });
  $('caption').textContent = step ? `${stamp ? (s.mirror ? 'The back of the stamp, which reads the same as the pressed clay.' : 'The back of the stamp. The clay will read backwards too.') : 'The letters from above.'} Grid squares are ${step} mm.` : '';
}

// ---------- making the model ----------
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const view = createModelView($('stage'));
let turn = 0, busy = false, queued = null, timer = 0, framed = '', side = false;
worker.onmessage = ({ data }) => {
  busy = false;
  if (queued) send(queued); // the settings moved on meanwhile
  else if (data.id === turn) data.error === undefined ? show(data.result) : stop(data.error);
};
worker.onerror = () => stop('This page could not start its model maker. Reload it, or try a newer browser.');
function send(job) { queued = null; busy = true; worker.postMessage(job); }

/** Nothing to make: says why, and keeps the last model faded. */
function stop(why) {
  models = null; problem(why); $('save').disabled = true;
  $('model').classList.add('stale'); $('result').hidden = true;
}

function update() {
  remember();
  const s = page.all[page.type], texts = several() ? splitLines(page.text).filter(t => plain(t).trim()) : plain(page.text).trim() ? [page.text] : [];
  models = null; turn++; queued = null; clearTimeout(timer); stamps = [];
  $('save').disabled = true; $('model').classList.add('stale');
  if (font) try {
    const options = normalize({ ...s, type: page.type }), missing = new Set();
    if (texts.length > MOST) throw Error(`That is ${texts.length} stamps. Make up to ${MOST} at a time.`);
    for (const text of texts) {
      const l = layout(font, text, options);
      l.missing.forEach(c => missing.add(c));
      if (l.lines.length) stamps.push({ name: plain(text), lines: l.lines });
    }
    if (!stamps.length && !missing.size) throw Error('Type some text to make a stamp.');
    problem(missing.size ? `This font has no ${[...missing].join(' ')}` : '');
    if (stamps.length) {
      const job = { id: turn, stamps: stamps.map(t => t.lines), options };
      timer = setTimeout(() => (busy ? (queued = job) : send(job)), 150);
    }
    drawFlat();
  } catch (e) { stop(e.message); if (!stamps.length) drawFlat(); }
  render();
}

const mm = a => a.map(n => +n.toFixed(1)).join(' × ') + ' mm', inches = a => a.map(n => (n / 25.4).toFixed(2)).join(' × ') + ' in';
function show(result) {
  models = result;
  const GAP = 6, w = Math.max(...result.map(m => m.overall[0])), h = result.reduce((n, m) => n + m.overall[1] + GAP, -GAP), z = result[0].overall[2];
  const all = new Float32Array(result.reduce((n, m) => n + m.positions.length, 0));
  let at = 0, y = h / 2;
  for (const { positions: p, overall } of result) { // first at the far end, so the list reads downwards
    const dy = y - overall[1] / 2; y -= overall[1] + GAP;
    for (let i = 0; i < p.length; i += 3) { all[at++] = p[i]; all[at++] = p[i + 1] + dy; all[at++] = p[i + 2]; }
  }
  const many = result.length > 1, notes = [...new Set(result.flatMap(m => m.notes))];
  if (!view) notes.push('This browser has 3D graphics turned off, so the model cannot be shown. The download still works.');
  $('dims').textContent = many ? `${result.length} stamps, ${+z.toFixed(1)} mm tall` : mm(result[0].overall);
  $('state').textContent = many ? `The widest is ${mm([w])}.` : inches(result[0].overall);
  $('notes').replaceChildren(...notes.map(n => Object.assign(document.createElement('li'), { textContent: n })));
  $('result').hidden = false; $('empty').hidden = true; $('save').disabled = false;
  $('model').classList.remove('stale');
  const shape = [page.type, page.all[page.type].style, many, Math.round(Math.log(w) * 4), Math.round(Math.log(h) * 4)].join();
  view?.show(all, [w, h, z], { reframe: shape !== framed, back: side, recess: page.type === 'stamp' ? page.all.stamp.lowerExtrude : 0 }); // keep the angle while only details change
  framed = shape;
}

// ---------- download ----------
const clean = s => s.trim().replace(/['"’“”]/g, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'text';
async function download() {
  if (!models) return;
  const kind = (page.all[page.type].style === 'balloon' ? 'balloon-' : '') + page.type;
  const used = new Set(), files = {};
  models.forEach((m, i) => {
    const base = `${clean(stamps[i].name)}-${kind}-${m.overall.slice(0, 2).map(Math.round).join('x')}mm`; let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base}-${n}`;
    used.add(name.toLowerCase()); files[`${name}.stl`] = toStl(m.positions);
  });
  const names = Object.keys(files), one = names.length === 1;
  const filename = one ? names[0] : `${kind}-${names.length}.zip`, blob = new Blob([one ? files[names[0]] : zipSync(files)], { type: one ? 'model/stl' : 'application/zip' });
  if (window.claude?.use) { // when shown inside Claude, which handles downloads itself
    try {
      const downloads = await window.claude.use('downloads');
      if (!downloads) throw Error();
      await downloads.save({ filename, data: blob });
    } catch { problem('The file was not saved. Try the download again.'); }
    return;
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// ---------- events ----------
$('form').addEventListener('submit', e => { e.preventDefault(); download(); });
$('form').addEventListener('input', ({ target: t }) => {
  const id = t.dataset.id || (t.type === 'radio' ? t.name : t.id), s = page.all[page.type];
  if (['each', 'type'].includes(id)) page[id] = t.value;
  else if (id in s) s[id] = t.type === 'checkbox' ? t.checked : t.type === 'radio' ? t.value : t.value === '' ? NaN : +t.value;
  else return;
  update();
});
$('form').addEventListener('focusout', () => setTimeout(render)); // tidy what was typed
$('reset').addEventListener('click', () => { page.all[page.type] = fresh(page.type); update(); });
$('front').addEventListener('click', () => { side = false; view?.frame(side); });
$('back').addEventListener('click', () => { side = true; view?.frame(side); });
new ResizeObserver(drawFlat).observe($('flat'));

const fonts = createFontList({
  list: $('fonts'), search: $('search'), file: $('file'), local: $('local'), fail: problem,
  pick(id, opened) { page.font = id; font = opened; update(); },
});
let depth = 0;
const drag = on => { depth = on ? depth + 1 : Math.max(0, depth - 1); document.body.classList.toggle('drag', depth > 0); };
addEventListener('dragenter', e => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); drag(true); });
addEventListener('dragleave', () => drag(false));
addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', e => { const f = e.dataTransfer.files[0]; depth = 1; drag(false); if (f) { e.preventDefault(); fonts.add(f); } });

restore(); render();
createEditor($('text'), $('marks'), runs => { page.text = runs; update(); }).write(page.text);
fonts.start(page.font);
