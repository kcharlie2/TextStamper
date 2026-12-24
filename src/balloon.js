// Balloon letters: a surface that swells up from flat outlines like a filled foil
// balloon cut in half. It is widest where it sits on the bed.
//
// The height is the square root of a membrane's: solving `laplacian u = -1` with u = 0
// on the outline, sqrt(2u) is exactly half a circle across a straight stroke, and
// blends smoothly where strokes meet, end or change width.
import cdt2d from 'cdt2d';

const U = 1000; // units per mm, as in geometry.js
const RINGS = [12, 24, 36, 48].map(a => 1 - Math.cos(a * Math.PI / 180)); // rows of points near the edge, where it is steepest
const MOST = 14000; // points inside the outlines, about

const lengthOf = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + Math.hypot(a.X - b.X, a.Y - b.Y); }, 0);

// Points along a closed line, `step` apart.
function walk(p, step) {
  const out = [], total = lengthOf(p), n = Math.max(3, Math.round(total / step));
  let i = 0, gone = 0, a = p[0], b = p[1 % p.length], len = Math.hypot(b.X - a.X, b.Y - a.Y);
  for (let k = 0; k < n; k++) {
    const want = total * k / n;
    while (gone + len < want && i < p.length - 1) { gone += len; i++; a = p[i]; b = p[(i + 1) % p.length]; len = Math.hypot(b.X - a.X, b.Y - a.Y); }
    const t = len ? Math.min(1, (want - gone) / len) : 0;
    out.push({ X: a.X + (b.X - a.X) * t, Y: a.Y + (b.Y - a.Y) * t });
  }
  return out;
}

/** Splits long edges, so the rounded sides have points to start from. */
function split(paths, step) {
  return paths.map(p => p.flatMap((a, i) => {
    const b = p[(i + 1) % p.length], n = Math.max(1, Math.round(Math.hypot(b.X - a.X, b.Y - a.Y) / step));
    return Array.from({ length: n }, (_, k) => ({ X: Math.round(a.X + (b.X - a.X) * k / n), Y: Math.round(a.Y + (b.Y - a.Y) * k / n) }));
  }));
}

/**
 * @param paths outlines and holes in whole units
 * @param puff 1 for half a circle across a stroke, less for flatter
 * @param inset (paths, mm) moves outlines inwards
 * @returns {{outline: object[][], points: {X, Y, z}[], triangles: number[][]}} the outline's points come first, at z = 0
 */
export function balloon(paths, puff, inset) {
  const area = paths.reduce((s, p) => s + p.reduce((t, a, i) => { const b = p[(i + 1) % p.length]; return t + (a.X * b.Y - b.X * a.Y) / 2; }, 0), 0);
  const half = area / paths.reduce((s, p) => s + lengthOf(p), 0); // half a typical stroke
  const step = Math.max(half * 0.18, Math.sqrt(area / MOST), 0.1 * U);
  const outline = split(paths, step), points = [], edges = [], seen = new Map();
  const add = (X, Y) => { X = Math.round(X); Y = Math.round(Y); const key = `${X},${Y}`; let i = seen.get(key); if (i === undefined) { i = points.length; seen.set(key, i); points.push({ X, Y, z: 0 }); } return i; };
  for (const p of outline) { const n = p.map(q => add(q.X, q.Y)); n.forEach((a, i) => { const b = n[(i + 1) % n.length]; if (a !== b) edges.push([a, b]); }); }
  const rim = points.length;
  let inside = paths;
  for (const r of RINGS) { inside = inset(paths, Math.max(r * half, 0.015 * U) / U); for (const p of inside) for (const q of walk(p, step)) add(q.X, q.Y); }
  // The rest is an even pattern of points, row by row between the innermost ring's sides.
  inside = inset(paths, (RINGS.at(-1) * half + step * 0.6) / U);
  const ys = inside.flat().map(q => q.Y), low = ys.reduce((a, b) => Math.min(a, b), Infinity), high = ys.reduce((a, b) => Math.max(a, b), -Infinity), rise = step * 0.866;
  for (let row = 0, y = low + rise / 2; y < high; row++, y += rise) {
    const xs = [];
    for (const p of inside) p.forEach((a, i) => { const b = p[(i + 1) % p.length]; if ((a.Y <= y) !== (b.Y <= y)) xs.push(a.X + (b.X - a.X) * (y - a.Y) / (b.Y - a.Y)); });
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) for (let x = (Math.ceil(xs[i] / step - (row % 2) / 2) + (row % 2) / 2) * step; x < xs[i + 1]; x += step) add(x, y);
  }
  const cross = (a, b, c) => (b.X - a.X) * (c.Y - a.Y) - (b.Y - a.Y) * (c.X - a.X);
  const triangles = cdt2d(points.map(q => [q.X, q.Y]), edges, { exterior: false }).map(([a, b, c]) => (cross(points[a], points[b], points[c]) > 0 ? [a, b, c] : [a, c, b]));
  const u = membrane(points, triangles, rim);
  for (let i = rim; i < points.length; i++) points[i].z = Math.max(0.01, puff * Math.sqrt(2 * Math.max(u[i], 0)));
  return { outline, points, triangles };
}

// Linear finite elements on the triangles, solved by conjugate gradients. In mm.
function membrane(points, triangles, rim) {
  const n = points.length, load = new Float64Array(n), diag = new Float64Array(n), links = Array.from({ length: n }, () => new Map());
  for (const t of triangles) {
    const [a, b, c] = t.map(i => points[i]), twice = ((b.X - a.X) * (c.Y - a.Y) - (b.Y - a.Y) * (c.X - a.X));
    if (!(twice > 0)) continue;
    for (let k = 0; k < 3; k++) { // the corner k faces the edge i-j
      const i = t[(k + 1) % 3], j = t[(k + 2) % 3], p = points[t[k]], q = points[i], r = points[j];
      const w = ((q.X - p.X) * (r.X - p.X) + (q.Y - p.Y) * (r.Y - p.Y)) / twice / 2;
      links[i].set(j, (links[i].get(j) || 0) + w); links[j].set(i, (links[j].get(i) || 0) + w);
      diag[i] += w; diag[j] += w; load[t[k]] += twice / 6 / U / U;
    }
  }
  const from = new Int32Array(n + 1); links.forEach((l, i) => { from[i + 1] = from[i] + l.size; });
  const to = new Int32Array(from[n]), weight = new Float64Array(from[n]);
  links.forEach((l, i) => { let k = from[i]; for (const [j, w] of l) { to[k] = j; weight[k++] = w; } });
  const u = new Float64Array(n), r = new Float64Array(n), p = new Float64Array(n), Ap = new Float64Array(n);
  let rz = 0, first = 0;
  for (let i = rim; i < n; i++) { r[i] = load[i]; p[i] = diag[i] > 0 ? r[i] / diag[i] : 0; rz += r[i] * p[i]; }
  first = rz;
  for (let step = 0; step < 2000 && rz > first * 1e-10; step++) {
    let pAp = 0;
    for (let i = rim; i < n; i++) { let s = diag[i] * p[i]; for (let k = from[i]; k < from[i + 1]; k++) s -= weight[k] * p[to[k]]; Ap[i] = s; pAp += s * p[i]; }
    if (!(pAp > 0)) break;
    const alpha = rz / pAp; let next = 0;
    for (let i = rim; i < n; i++) { u[i] += alpha * p[i]; r[i] -= alpha * Ap[i]; if (diag[i] > 0) next += r[i] * r[i] / diag[i]; }
    const beta = next / rz; rz = next;
    for (let i = rim; i < n; i++) p[i] = (diag[i] > 0 ? r[i] / diag[i] : 0) + beta * p[i];
  }
  return u;
}
