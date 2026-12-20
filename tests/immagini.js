// Collaudo dei puzzle da immagine: sagoma, vuoti, pezzi uniti, cornice e disegno inciso.
// Le immagini di prova sono disegnate qui sotto. Uso: node tests/immagini.js
const C = require('../src/core.js'), { spawn } = require('child_process'), os = require('os');
if (!process.env.SHARD) {
  const n = Math.max(1, Math.min(6, os.cpus().length - 2)); let left = n, bad = 0, out = '';
  for (let i = 0; i < n; i++) {
    const p = spawn(process.execPath, [__filename], { env: { ...process.env, SHARD: i + '/' + n } });
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
    p.on('close', c => { if (c) bad++; if (!--left) { process.stdout.write(out); console.log(bad ? 'IMMAGINI: COLLAUDO NON SUPERATO' : 'Immagini: collaudo superato'); process.exit(bad ? 1 : 0); } });
  }
  return;
}
/* f(x, y) in 0..1 -> [grigio, opacità]; quattro campioni per pixel, come un'immagine vera */
function draw(w, h, f) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let g = 0, a = 0; for (const [u, v] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) { const q = f((x + u) / w, (y + v) / h); g += q[0] * q[1]; a += q[1]; }
    const i = 4 * (y * w + x); d[i] = d[i + 1] = d[i + 2] = a ? g / a : 0; d[i + 3] = a * 255 / 4;
  }
  return C.imageFromRGBA(d, w, h);
}
const K = b => [b ? 0 : 255, 1], len = Math.hypot;
const seg = (x, y, a, b, c, d) => { const t = Math.min(1, Math.max(0, ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); return len(x - a - t * (c - a), y - b - t * (d - b)); };
const egg = (x, y) => len((x - .5) / (.36 + .1 * (y - .5)), (y - .5) / .45);
const star = (x, y) => { const a = Math.atan2(y - .5, x - .5), r = len(x - .5, y - .5); return r - (.31 + .13 * Math.cos(5 * a)); };
const limbs = [[.5, .3, .5, .65], [.5, .4, .15, .55], [.5, .4, .85, .55], [.5, .65, .25, .95], [.5, .65, .75, .95]];
const man = (x, y) => Math.min(len(x - .5, y - .18) - .12, ...limbs.map(l => seg(x, y, ...l) - .06));
const IMGS = {
  uovo: draw(300, 400, (x, y) => { const e = egg(x, y); return K(e < 1 && (e > .95 || Math.sin(x * 40) * Math.sin(y * 50) > .5)); }),
  righe: draw(300, 400, (x, y) => { const e = egg(x, y); return K(e < 1 && e > .95 || (Math.abs(y - .94) < .003 && x > .05 && x < .95)); }),
  interrotto: draw(400, 400, (x, y) => { const e = egg(x, y); return K(e < 1 && e > .94 && !(Math.abs(y - .5) < .0025 && x > .5)); }),
  stella: draw(350, 350, (x, y) => K(star(x, y) < 0)),
  omino: draw(320, 420, (x, y) => { const m = man(x, y); return K(m < 0 && m > -.015); }),
  anello: draw(300, 300, (x, y) => { const r = len(x - .5, y - .5); return [120, r < .45 && r > .22 ? 1 : 0]; }),
  finestre: draw(400, 300, (x, y) => K(x > .05 && x < .95 && y > .05 && y < .95 && !(Math.abs(y - .5) < .2 && (Math.abs(x - .3) < .12 || Math.abs(x - .7) < .12)))),
  negativo: draw(300, 300, (x, y) => [star(x, y) < 0 ? 255 : 0, 1]),
  grande: draw(1300, 1000, (x, y) => K(star(x, y) < 0 && Math.sin(x * 90) > -.6)),
  dueparti: draw(400, 200, (x, y) => K(len(x - .25, (y - .5) / 2) < .2 || len(x - .85, (y - .5) / 2) < .08))
};
const D = { type: 'classic', w: 200, h: 200, cols: 6, rows: 6, diameter: 200, rings: 3, sectors: 6, hub: 28, hole: 0, adaptive: true, pieces: 30, regular: 50, band: 42, breaks: 15, symmetry: true, engrave: false, hexEdge: 'trim', hexRegular: false, radius: 4, tabStyle: 'classic', tabSize: 20, jitter: 4, seed: 42, wall: 2, frame: true, frameW: 12, base: false, kerfOn: false, kerf: .15, kerfMode: 'single', clearance: .05, spacing: 3, numbers: false, numSize: 5, startTabs: false, stCount: '4', stSide: 'top', stAlign: 'center', stDir: 'out',
  imgOn: true, imgUse: 'shape', imgArt: true, imgThr: 50, imgInv: false, imgScale: 90, imgMargin: 3, imgGap: 2, imgThin: 2, imgSmooth: 15, imgMin: 35, imgFrame: 'shape', imgVoids: '' };
const cases = [], windows = '0.3,0.5;0.7,0.5';
for (const img of Object.keys(IMGS)) for (const type of ['classic', 'hex', 'voronoi']) {
  const o = { img, type, imgInv: img === 'negativo', ...(img === 'finestre' ? { imgVoids: windows } : {}) };
  for (const v of [{}, { imgFrame: 'rect', tabStyle: 'dovetail', radius: 40 }, { imgMargin: 0, imgSmooth: 0, tabStyle: 'arrow' }, { imgMargin: 10, imgSmooth: 80, numbers: true }, { cols: 10, rows: 12, pieces: 90, seed: 3, tabSize: 28 }, { cols: 2, rows: 2, pieces: 4, imgMin: 0, frameW: 30 }, { w: 80, h: 300, tabStyle: 'none', base: true }]) cases.push({ ...o, ...v });
}
for (let seed = 1; seed <= 10; seed++) for (const type of ['classic', 'voronoi']) for (const img of ['omino', 'finestre']) cases.push({ img, type, seed, jitter: 13, regular: seed * 10, ...(img === 'finestre' ? { imgVoids: windows } : {}) });
/* Tasselli di partenza sul bordo della figura */
for (const img of ['uovo', 'stella', 'omino', 'finestre', 'grande']) for (const type of ['classic', 'hex', 'voronoi']) for (const stDir of ['out', 'in', 'alt']) for (const v of [{}, { stAlign: 'start', tabStyle: 'dovetail', imgFrame: 'rect' }, { stAlign: 'end', stCount: '2', stSide: 'left', tabStyle: 'arrow', tabSize: 28, frameW: 7 }])
  cases.push({ img, type, stDir, startTabs: true, ...v, ...(img === 'finestre' ? { imgVoids: windows } : {}) });
for (const type of ['classic', 'hex', 'circular', 'celtic', 'voronoi']) for (const imgScale of [60, 100, 180]) cases.push({ img: 'uovo', type, imgUse: 'engrave', imgScale, numbers: imgScale === 60 });
cases.push({ img: 'finestre', cols: 1, rows: 1, imgVoids: windows, numbers: true, base: true }, { img: 'finestre', cols: 2, rows: 1, imgVoids: windows });

const [SH, NS] = process.env.SHARD.split('/').map(Number), shut = q => [...q, q[0]];
const dist = (q, l) => { let m = Infinity; for (let i = 1; i < l.length; i++) m = Math.min(m, C.ptSeg(q, l[i - 1], l[i])); return m; };
const touches = (q, l, d) => {
  const b = l.box || (l.box = C.bbox(l)); if (q[0] < b[0] - d || q[1] < b[1] - d || q[0] > b[2] + d || q[1] > b[3] + d) return false;
  for (let i = 1; i < l.length; i++) if (C.ptSeg(q, l[i - 1], l[i]) < d) return true;
  return false;
};
const tail = l => { let i = 1, a = 0; while (i < l.length && a < 2) a += C.dist(l[i - 1], l[i++]); return l.slice(i - 1); };
let done = 0, fail = 0, merged = 0, tabsWanted = 0, tabsMade = 0;
cases.forEach((c, n) => {
  if (n % NS !== SH) return; done++;
  const p = { ...D, ...c }, img = IMGS[c.img], bad = new Set(), shape = p.imgUse === 'shape', m = C.generate(p, img), q = m.qa; merged += q.merged;
  if (shape !== !!m.shape) bad.add('sagoma assente');
  if (q.crossings) bad.add('incroci nel grafo'); if (q.slits) bad.add('fessure'); if (q.duplicates) bad.add('doppi'); if (q.components !== 1) bad.add('componenti ' + q.components);
  if (q.areaError > 1e-4) bad.add('area'); if (q.tabs && q.minGap < m.wall - 1e-6) bad.add('ponte'); if (q.loose) bad.add('pezzi senza incastri ' + q.loose);
  if (shape) {
    const cell = (p.type === 'voronoi' ? Math.abs(C.area2(m.outline.poly)) / p.pieces : m.outline.w * m.outline.h / p.cols / p.rows) * p.imgMin / 100;
    if (m.faces.length > 1 && p.imgMin && m.faces.some(f => f.area < cell * .55)) bad.add('pezzo troppo piccolo'); // gli incastri spostano un po' d'area
    const holes = m.shape.holes.length, want = c.img === 'finestre' ? 2 : c.img === 'anello' ? 1 : 0; if (holes !== want && !(want && p.imgMargin === 10)) bad.add(`vuoti ${holes} invece di ${want}`);
    if (Math.abs(m.outline.w - p.w) > .01 && Math.abs(m.outline.h - p.h) > .01 || m.outline.w > p.w + .01 || m.outline.h > p.h + .01) bad.add('misura');
    if (p.startTabs) {
      if (q.startWanted !== (p.stCount === '2' ? 2 : 4)) bad.add('tasselli richiesti'); tabsWanted += q.startWanted; tabsMade += q.start;
      if (c.img === 'uovo' && p.frameW === 12 && q.start !== q.startWanted) bad.add('tasselli mancanti sull\'uovo');
      const extra = Math.abs(C.area2(C.flatten(m.border.segs, .005))) - Math.abs(C.area2(m.outline.poly)); if (q.start && (p.stDir === 'out' && extra < 1 || p.stDir === 'in' && extra > -1)) bad.add('verso sbagliato');
    }
    if (c.img === 'righe' && p.imgThin && p.w === 200 && m.outline.w / m.outline.h > .85) bad.add('righe sottili nel contorno');
    if (c.img === 'dueparti' && q.parts !== 1) bad.add('parti staccate ' + q.parts);
  }
  for (const frame of [true, false]) for (const kerf of ['', 'single', 'separate']) {
    const mm = { ...m, p: { ...p, frame, kerfOn: !!kerf, kerfMode: kerf || 'single', kerf: .2 } }, d = C.compose(mm), tag = (frame ? ' cornice ' : ' libero ') + kerf;
    const it = d.items.map(i => { const l = C.flatten(i.segs, .01); return { ...i, l: i.closed && C.dist(l[0], l[l.length - 1]) > 1e-7 ? shut(l) : l }; });
    const art = it.filter(i => i.layer === 'ART'), cut = it.filter(i => i.layer === 'INT' || i.layer === 'EXT'), ext = it.filter(i => i.layer === 'EXT');
    for (const i of it) { const b = C.bbox(i.l); if (!b.every(Number.isFinite)) bad.add('numeri non validi' + tag); if (b[0] < -.005 || b[1] < -.005 || b[2] > d.W + .005 || b[3] > d.H + .005) if (i.layer !== 'ART' || b[0] < -.6 || b[1] < -.6 || b[2] > d.W + .6 || b[3] > d.H + .6) bad.add('fuori foglio ' + i.layer + tag); }
    if (shape && C.countCrossings(cut.map(i => i.l))) bad.add('incroci nel disegno' + tag);
    if (mm.qa.badOffsets) bad.add('contorni separati' + tag);
    if (ext.length !== (frame ? 2 : kerf === 'separate' ? 0 : 1) + (frame && p.base ? 1 : 0)) bad.add('numero di bordi' + tag);
    if (shape && frame) {                        // spessore della cornice
      const inn = ext.find(i => i.role === 'inner').l, out = ext.find(i => i.role === 'outer').l, lo = Math.min(...out.filter((_, i) => i % 3 === 0).map(v => dist(v, inn))), want = p.frameW + (kerf === 'separate' ? .2 : kerf ? .1 : 0);
      if (lo < (p.startTabs ? Math.min(p.frameW, m.wall) - .12 : want - .08)) bad.add('cornice sottile ' + lo.toFixed(2) + tag);
      if (p.imgFrame === 'shape' && kerf !== 'separate' && !p.startTabs) { const hi = Math.max(...out.filter((_, i) => i % 3 === 0).map(v => dist(v, inn))); if (hi > want + .08) bad.add('cornice non costante ' + hi.toFixed(2) + tag); }
    }
    if (shape && kerf !== 'separate') {          // ogni taglio arriva a un bordo, a un vuoto o a un altro taglio
      const ints = cut.filter(i => i.layer === 'INT'), bord = ext.find(i => i.role === (frame ? 'inner' : 'outer')).l, eps = kerf ? .25 : .02;
      for (const i of ints) if (!i.closed) for (const v of [i.l[0], i.l[i.l.length - 1]]) if (!touches(v, bord, eps) && !ints.some(o => touches(v, o !== i ? o.l : tail(v === i.l[0] ? o.l : o.l.slice().reverse()), eps))) bad.add('taglio sospeso' + tag);
    }
    if (p.imgArt || !shape) {
      if (!art.length) bad.add('disegno assente' + tag);
      const base = C.flatten(m.outline.segs, .02);
      if (kerf !== 'separate' && art.some(i => i.l.some((v, k) => k % 5 === 0 && !C.inPoly(base, [v[0] - d.ox, v[1] - d.oy]) && dist([v[0] - d.ox, v[1] - d.oy], shut(base)) > .5))) bad.add('disegno fuori dal puzzle' + tag);
      if (kerf === 'separate') for (const i of art) for (let k = 0; k < i.l.length; k += 9) if (!d.pieces.some(z => C.inPoly(z.poly, i.l[k]) || touches(i.l[k], z.shut || (z.shut = shut(z.poly)), 1))) { bad.add('disegno fuori dai pezzi' + tag); break; }
    }
    if (!kerf && frame) {                        // SVG e DXF contengono gli stessi tracciati
      const svg = C.toSVG(d), dxf = C.toDXF(d); if (/NaN|undefined/.test(svg + dxf)) bad.add('file non valido');
      if ((svg.match(/M/g) || []).length < d.items.length || (dxf.match(/\r\nPOLYLINE\r\n/g) || []).length !== d.items.length) bad.add('tracciati mancanti nei file');
    }
  }
  if (bad.size) { fail++; console.log('KO', JSON.stringify(c), [...bad].join('; ')); }
});
if (!SH) {                                       // casi limite: devono rispondere senza errori
  const white = draw(60, 60, () => [255, 1]), m = C.generate(D, white); if (m.shape || !m.qa.imageFailed) { fail++; console.log('KO immagine bianca'); } C.compose(m);
  const none = C.generate(D, null); if (none.shape || none.art) { fail++; console.log('KO senza immagine'); }
  const a = C.toSVG(C.compose(C.generate({ ...D, imgOn: false }, IMGS.uovo))), b = C.toSVG(C.compose(C.generate({ ...D, imgOn: false }))); if (a !== b) { fail++; console.log('KO immagine spenta'); }
  for (const [k, v, want] of [['anello', '', 1], ['anello', '+0.5,0.5', 0], ['finestre', '0.3,0.5', 1], ['finestre', windows, 2], ['finestre', '0.02,0.02', 0]]) { const q = C.generate({ ...D, imgVoids: v }, IMGS[k]); if (q.shape.holes.length !== want || q.qa.crossings || q.qa.components !== 1) { fail++; console.log('KO clic sui vuoti', k, v, q.shape.holes.length); } }
  /* Confronto fra varianti */
  if (!C.better([0, 1, 5], [0, 2, 0]) || C.better([1, 0], [0, 9]) || C.better([1, 1], [1, 1])) { fail++; console.log('KO ordine dei voti'); }
  for (const o of [{ type: 'voronoi', imgOn: false }, { type: 'voronoi', numbers: true }, { type: 'celtic', imgOn: false }]) {
    const marks = []; for (let seed = 1; seed <= 12; seed++) { const m = C.generate({ ...D, ...o, seed }, IMGS.omino); C.compose(m); marks.push(C.score(m)); }
    if (marks.some(v => v.length !== 7 || !v.every(Number.isFinite))) { fail++; console.log('KO voto non valido', JSON.stringify(o)); }
    const top = marks.reduce((a, b) => C.better(b, a) ? b : a); if (marks.some(v => C.better(v, top))) { fail++; console.log('KO scelta della variante'); }
  }
  const s = [1, 2].map(() => C.toSVG(C.compose(C.generate(D, IMGS.omino)))); if (s[0] !== s[1]) { fail++; console.log('KO stesso seme, puzzle diverso'); }
}
console.log(`Immagini ${SH + 1}/${NS}: ${done} combinazioni, ${fail} con errori, tasselli ${tabsMade}/${tabsWanted}`);
process.exit(fail ? 1 : 0);
