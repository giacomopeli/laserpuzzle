// Collaudo dei tasselli di partenza: grafo, cornice, kerf e foglio, in processi paralleli.
// Uso: node tests/tasselli.js
const C = require('../src/core.js'), { spawn } = require('child_process'), os = require('os');
if (!process.env.SHARD) {
  const n = Math.max(1, Math.min(6, os.cpus().length - 2)); let left = n, bad = 0, out = '';
  for (let i = 0; i < n; i++) {
    const p = spawn(process.execPath, [__filename, ...process.argv.slice(2)], { env: { ...process.env, SHARD: i + '/' + n } });
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
    p.on('close', c => { if (c) bad++; if (!--left) { process.stdout.write(out); console.log(bad ? 'TASSELLI: COLLAUDO NON SUPERATO' : 'Tasselli: collaudo superato'); process.exit(bad ? 1 : 0); } });
  }
  return;
}
const D = { type: 'classic', w: 200, h: 150, cols: 6, rows: 4, diameter: 200, rings: 3, sectors: 6, hub: 28, hole: 0, adaptive: true, pieces: 30, regular: 50, band: 42, breaks: 15, symmetry: true, engrave: true, hexEdge: 'trim', hexRegular: false, radius: 4, tabStyle: 'classic', tabSize: 20, jitter: 4, seed: 42, wall: 2, frame: true, frameW: 12, base: false, kerfOn: false, kerf: .15, kerfMode: 'single', clearance: .05, spacing: 3, numbers: false, numSize: 5, startTabs: true, stCount: '4', stSide: 'top', stAlign: 'center', stDir: 'out' };
const cases = [], types = [{ type: 'classic' }, { type: 'hex' }, { type: 'hex', hexEdge: 'natural' }, { type: 'circular' }, { type: 'celtic' }, { type: 'voronoi' }];
for (const t of types) for (const stDir of ['out', 'in', 'alt']) for (const stAlign of t.type === 'circular' ? ['center'] : ['start', 'center', 'end']) {
  for (const tabStyle of ['classic', 'dovetail', 'arrow', 'none']) for (const o of [{}, { tabSize: 30, jitter: 13 }, { radius: 0, tabSize: 10 }, { radius: 40, frameW: 25 }]) cases.push({ ...t, stDir, stAlign, tabStyle, ...o });
  for (const o of [{ frameW: 3 }, { frameW: 6, wall: 4 }, { numbers: true, base: true }, t.type === 'celtic' ? { w: 80, h: 200, rows: 10 } : { w: 40, h: 300 }, { seed: 7 }, { seed: 99 }]) cases.push({ ...t, stDir, stAlign, ...o });
}
for (const stSide of ['top', 'right', 'bottom', 'left']) for (const stCount of ['1', '2', '3']) for (const t of types) cases.push({ ...t, stSide, stCount });
for (const [cols, rows] of [[1, 1], [1, 5], [2, 2], [5, 5], [12, 10], [30, 22], [3, 10]]) for (const stDir of ['out', 'in']) for (const stAlign of ['start', 'center', 'end']) cases.push({ cols, rows, stDir, stAlign });
for (const [rings, sectors] of [[1, 3], [2, 3], [1, 4], [5, 6], [4, 24]]) for (const adaptive of [true, false]) for (const stDir of ['out', 'in']) cases.push({ type: 'circular', rings, sectors, adaptive, stDir });
for (const pieces of [2, 5, 80, 300]) for (const regular of [0, 100]) for (const stDir of ['out', 'in']) cases.push({ type: 'voronoi', pieces, regular, stDir, radius: 25 });

const [SH, NS] = process.env.SHARD.split('/').map(Number), shut = q => [...q, q[0]];
// distanza minima fra un punto e una spezzata
const toLine = (q, l) => { let m = Infinity; for (let i = 1; i < l.length; i++) m = Math.min(m, C.ptSeg(q, l[i - 1], l[i])); return m; };
/* Vero se q dista meno di d dalla linea */
const touches = (q, l, d) => {
  const b = l.box || (l.box = C.bbox(l)); if (q[0] < b[0] - d || q[1] < b[1] - d || q[0] > b[2] + d || q[1] > b[3] + d) return false;
  for (let i = 1; i < l.length; i++) if (C.ptSeg(q, l[i - 1], l[i]) < d) return true;
  return false;
};
/* Inizio (0) o fine (1) di un segmento */
const tip = (s, z) => { const a = z ? s.a1 : s.a0; return s.t === 'A' ? [s.c[0] + s.r * Math.cos(a), s.c[1] + s.r * Math.sin(a)] : s.p[z ? s.p.length - 1 : 0]; };
/* Linea senza i primi 2 mm: un taglio può finire anche contro sé stesso */
const tail = l => { let i = 1, a = 0; while (i < l.length && a < 2) a += C.dist(l[i - 1], l[i++]); return l.slice(i - 1); };
/* Le curve diventano spezzate: gli estremi che toccano un arco si accorciano di 0,03 mm */
const trim = l => { const q = l.slice(), cut = (a, b) => { const d = C.dist(a, b); return d > .06 ? [a[0] + (b[0] - a[0]) * .03 / d, a[1] + (b[1] - a[1]) * .03 / d] : b; }; q[0] = cut(q[0], q[1]); const n = q.length - 1; q[n] = cut(q[n], q[n - 1]); return q; };
const missing = {}; let done = 0, fail = 0;
cases.forEach((c, n) => {
  if (n % NS !== SH) return; done++;
  const p = { ...D, engrave: !!c.numbers, ...c }, bad = new Set(), m = C.generate(p), q = m.qa, kind = p.type + (p.hexEdge === 'natural' ? '-nido' : '');
  if (q.crossings) bad.add('incroci nel grafo'); if (q.slits) bad.add('fessure'); if (q.duplicates) bad.add('doppi'); if (q.components !== 1) bad.add('componenti');
  if (q.areaError > 1e-4) bad.add('area'); if (q.expect && q.expect !== m.faces.length) bad.add('pezzi');
  if ((q.tabs || q.start) && q.minGap < m.wall - 1e-6) bad.add('ponte');
  if (q.start < q.startWanted) { const k = kind + (p.frameW < 12 ? ' cornice stretta' : ''); missing[k] = (missing[k] || 0) + 1; if (p.type === 'classic' && p.frameW >= 12 && p.w === 200) bad.add('tassello mancante'); }
  /* Verso: fuori aggiunge area al puzzle, dentro la toglie */
  const st = m.mesh.edges.filter(e => e.start && e.hold), bd = C.flatten(m.border.segs, .005), base = C.flatten(m.outline.segs, .005);
  const extra = Math.abs(C.area2(bd)) - Math.abs(C.area2(base));
  if (st.length && (p.stDir === 'out' && extra <= 0 || p.stDir === 'in' && extra >= 0)) bad.add('verso sbagliato');
  for (const frame of [true, false]) { const g = frame ? m : C.generate({ ...p, frame }); for (const kerf of ['', 'single', 'separate']) {
    const mm = { ...g, p: { ...p, frame, kerfOn: !!kerf, kerfMode: kerf || 'single', kerf: .2 } }, d = C.compose(mm), tag = (frame ? ' cornice ' : ' libero ') + kerf;
    const it = d.items.map(i => { const l = C.flatten(i.segs, .01); return { ...i, l: i.closed && C.dist(l[0], l[l.length - 1]) > 1e-7 ? shut(l) : l }; });
    for (const i of it) {
      const b = C.bbox(i.l); if (b[0] < -.005 || b[1] < -.005 || b[2] > d.W + .005 || b[3] > d.H + .005) bad.add('fuori foglio' + tag);
      i.segs.forEach((s, k) => { if ((i.closed || k < i.segs.length - 1) && C.dist(tip(s, 1), tip(i.segs[(k + 1) % i.segs.length], 0)) > 2e-3) bad.add('tracciato interrotto' + tag); });
    }
    const cut = it.filter(i => i.layer === 'INT' || i.layer === 'EXT'), ext = it.filter(i => i.layer === 'EXT');
    if (C.countCrossings(cut.map(i => i.closed ? i.l : trim(i.l)))) bad.add('incroci nel disegno' + tag);
    if (ext.length !== (frame ? 2 : kerf === 'separate' ? 0 : 1) + (frame && p.base ? 1 : 0)) bad.add('numero di bordi' + tag);
    const bord = ext.find(i => i.role === (frame ? 'inner' : 'outer')), rim = frame && ext.find(i => i.role === 'outer');
    if (rim) for (const v of bord.l) if (touches(v, rim.l, Math.min(p.frameW, m.wall) - .12)) { bad.add('cornice troppo sottile' + tag); break; }
    if (kerf !== 'separate') {                   // ogni taglio interno arriva al bordo o a un altro taglio
      const all = cut.filter(i => i.layer === 'INT');
      for (const i of all) if (!i.closed) for (const v of [i.l[0], i.l[i.l.length - 1]]) if (!touches(v, bord.l, kerf && !frame ? .25 : .02) && !all.some(o => touches(v, o !== i ? o.l : tail(v === i.l[0] ? o.l : o.l.slice().reverse()), .02))) bad.add('taglio che non arriva al bordo' + tag);
    }
    if (kerf && bord) {                          // compensazione: bordo spostato di mezzo kerf anche sui tasselli
      const sh = kerf === 'separate' || !frame ? .1 : 0, ox = C.bbox(bord.l), o = C.bbox(C.flatten(mm.border.segs, .01)), sg = frame ? 1 : -1;
      const dx = ox[0] - o[0] - sg * sh, dy = ox[1] - o[1] - sg * sh, ref = shut(C.flatten(mm.border.segs, .005).map(v => [v[0] + dx, v[1] + dy]));
      for (let z = 0; z < bord.l.length; z += 1 + Math.floor(bord.l.length / 150)) { const e = toLine(bord.l[z], ref); if (Math.abs(e - sh) > .06) { bad.add('kerf del bordo ' + e.toFixed(3) + tag); break; } }
    }
    if (mm.qa.badOffsets) bad.add('contorni separati' + tag);
    if (it.some(i => i.l.some(v => !Number.isFinite(v[0] + v[1])))) bad.add('numeri non validi' + tag);
  } }
  if (bad.size) { fail++; console.log('KO', JSON.stringify(c), [...bad].join('; ')); }
});
console.log(`Tasselli ${SH + 1}/${NS}: ${done} combinazioni, ${fail} con errori` + (process.argv[2] ? ' mancanti ' + JSON.stringify(missing) : ''));
process.exit(fail ? 1 : 0);
