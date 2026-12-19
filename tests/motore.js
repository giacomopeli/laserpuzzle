// Collaudo del motore su 161 combinazioni di parametri, in processi paralleli.
// Uso: node tests/motore.js [varianti per combinazione] [v = mostra tutto]
const C = require('../src/core.js'), { spawn } = require('child_process'), os = require('os');
if (!process.env.SHARD) {
  const n = Math.max(1, Math.min(6, os.cpus().length - 2)); let out = '', left = n, bad = 0;
  for (let i = 0; i < n; i++) {
    const p = spawn(process.execPath, [__filename, ...process.argv.slice(2)], { env: { ...process.env, SHARD: i + '/' + n } });
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
    p.on('close', c => { if (c) bad++; if (!--left) { process.stdout.write(out); console.log(bad ? 'COLLAUDO NON SUPERATO' : 'Collaudo superato'); process.exit(bad ? 1 : 0); } });
  }
  return;
}
const D = { type: 'classic', w: 200, h: 150, cols: 6, rows: 4, diameter: 200, rings: 3, sectors: 6, hub: 28, hole: 0, adaptive: true, pieces: 30, regular: 40, band: 42, breaks: 15, symmetry: true, engrave: true, hexEdge: 'trim', hexRegular: false, radius: 4, tabStyle: 'classic', tabSize: 20, jitter: 4, seed: 1, wall: 2, frame: true, frameW: 12, base: false, kerfOn: false, kerf: 0.15, kerfMode: 'single', clearance: 0.05, spacing: 3, numbers: true, numSize: 5 };
const cases = [];
const add = (type, o = {}) => cases.push([type, o]);
for (const t of ['classic', 'hex', 'circular', 'celtic', 'voronoi']) {
  for (const s of ['classic', 'dovetail', 'arrow', 'none']) add(t, { tabStyle: s });
  add(t, { tabSize: 30, jitter: 13 }); add(t, { tabSize: 10, jitter: 0 }); add(t, { radius: 0 }); add(t, { radius: 40 });
}
for (const [c, r] of [[3, 10], [2, 8], [10, 3], [12, 10], [1, 5], [30, 22], [2, 2]]) for (const s of ['classic', 'dovetail', 'arrow']) { add('classic', { cols: c, rows: r, tabStyle: s, tabSize: 28, jitter: 10 }); add('hex', { cols: c, rows: r, tabStyle: s, tabSize: 28 }); add('hex', { cols: c, rows: r, hexEdge: 'natural', tabStyle: s }); }
for (const [r, s] of [[1, 3], [2, 3], [5, 6], [4, 24], [8, 12], [3, 4]]) for (const a of [true, false]) add('circular', { rings: r, sectors: s, adaptive: a, hole: 8 });
for (const n of [2, 5, 12, 80, 300]) for (const g of [0, 100]) add('voronoi', { pieces: n, regular: g, radius: 25 });
for (const [c, r] of [[2, 2], [3, 3], [5, 4], [8, 6], [4, 8], [12, 3]]) for (const b of [0, 20, 45]) for (const bd of [30, 55]) add('celtic', { cols: c, rows: r, breaks: b, band: bd, symmetry: b !== 20 });
let fail = 0, done = 0;
const SEEDS = +process.argv[2] || 2;
const [SH, NS] = (process.env.SHARD || '0/1').split('/').map(Number);
for (const [ci, [type, o]] of cases.entries()) {
  if (ci % NS !== SH) continue;
  done++;
  let msgs = new Set(), uc = 9, gap = 9, drop = 0, tabs = 0, ms = 0, np = 0, miss = 0, small = 0, lab = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const p = { ...D, type, seed, ...o }, t0 = Date.now(); let m;
    try { m = C.generate(p); } catch (e) { msgs.add('ERR ' + e.stack.split('\n').slice(0, 2).join()); continue; }
    ms = Math.max(ms, Date.now() - t0); const q = m.qa; np = m.faces.length;
    if (q.crossings) msgs.add('incroci'); if (q.slits) msgs.add('fessure'); if (q.duplicates) msgs.add('dup'); if (q.components !== 1) msgs.add('comp' + q.components);
    if (q.areaError > 1e-4) msgs.add('area ' + q.areaError.toExponential(1)); if (q.expect && q.expect !== m.faces.length) msgs.add('pezzi ' + m.faces.length + '/' + q.expect);
    if (q.tabs) { uc = Math.min(uc, q.undercut); gap = Math.min(gap, q.minGap); } drop += q.dropped; tabs += q.tabs;
    if (q.tabs && q.minGap < m.wall - 1e-6) msgs.add('ponte');
    // compensazione kerf: ogni punto del contorno a distanza k/2 dal pezzo
    if (seed <= 4) {
      const d = 0.15; let mx = 0, mn = 9;
      for (const f of m.faces) { const of = C.offsetPolygon(f.poly, d); const st = Math.max(1, Math.floor(of.length / 150));
        for (let i = 0; i < of.length; i += st) { let b = 9; for (let k = 0; k < f.poly.length; k++) b = Math.min(b, C.ptSeg(of[i], f.poly[k], f.poly[(k + 1) % f.poly.length])); mx = Math.max(mx, b); mn = Math.min(mn, b); }
        if (C.area2(of) < f.area) msgs.add('offset area'); }
      if (mn < d * 0.965) msgs.add('offset min ' + mn.toFixed(3)); if (mx > d * 1.6) msgs.add('offset max ' + mx.toFixed(3));
      const dd = C.compose({ ...m, p: { ...p, kerfOn: true, kerfMode: 'separate', base: true } }); if (m.qa.badOffsets) msgs.add('offset incroci');
      for (const i of dd.items) { const b = C.bbox(C.flatten(i.segs)); if (b[0] < -1e-6 || b[1] < -1e-6 || b[2] > dd.W + 1e-3 || b[3] > dd.H + 1e-3) msgs.add('fuori foglio'); }
      const mc = { ...m, p: { ...p, kerfOn: true } }, s1 = C.compose(mc);
      const r = s1.items.filter(i => i.role); const arcs = r.map(i => i.segs.filter(s => s.t === 'A').map(s => s.c.map(v => v.toFixed(6)).join()).join('|'));
      if (arcs.length === 2 && arcs[0] && m.outline.kind !== 'poly' && arcs[0] !== arcs[1]) msgs.add('NON concentrici');
      C.toSVG(s1); C.toDXF(s1);
      const ns = m.faces.map(f => f.num).sort((a, b) => a - b); if (ns.some((v, i) => v !== i + 1)) msgs.add('numeri non consecutivi');
      miss += m.qa.numMissing; small += m.qa.numSmall; lab += m.faces.length;
      for (const f of m.faces) if (f.label) { const pts = f.label.strokes.flatMap(s => C.flatten(s, .05)); for (const q of pts) { if (!C.inPoly(f.poly, q)) { msgs.add('numero fuori'); break; } let d = 9; for (let k = 0; k < f.poly.length; k++) d = Math.min(d, C.ptSeg(q, f.poly[k], f.poly[(k + 1) % f.poly.length])); if (d < .55) { msgs.add('numero vicino al taglio ' + d.toFixed(2)); break; } } }
      const nl = m.faces.filter(f => f.label).flatMap(f => f.label.strokes.map(s => C.flatten(s, .05))), el = mc.engraved.map(s => C.flatten(s, .05));
      if (el.length && nl.length && C.countCrossings([...nl, ...el]) !== C.countCrossings(nl) + C.countCrossings(el)) msgs.add('numero su incisione');
    }
  }
  if (msgs.size) { fail++; }
  if (msgs.size || process.argv[3]) console.log(msgs.size ? 'KO' : 'ok', type, JSON.stringify(o), 'pz', np, 'tab/seed', (tabs / SEEDS).toFixed(0), 'persi', (drop / SEEDS).toFixed(1), 'uc', uc.toFixed(2), 'gap', gap.toFixed(2), ms + 'ms', 'numeri mancanti', miss + '/' + lab, 'ridotti', small, [...msgs].join('; '));
}
console.log(`Gruppo ${SH + 1}/${NS}: ${done} combinazioni, ${fail} con errori`);
process.exit(fail ? 1 : 0);
