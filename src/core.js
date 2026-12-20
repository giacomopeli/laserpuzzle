/* =====================================================================
   MOTORE GEOMETRICO
   Ogni puzzle è un grafo planare: nodi + bordi condivisi (ognuno esiste
   una volta sola). Da questo unico modello derivano anteprima, SVG, DXF,
   pezzi e controlli. Unità: millimetri, asse Y verso il basso.

   Segmenti:  {t:'L',p:[p0,p1]}  {t:'C',p:[p0,c1,c2,p1]}
              {t:'A',c:[x,y],r,a0,a1}   (angoli in radianti)
   ===================================================================== */
const Core = (() => {
  'use strict';
  const TAU = Math.PI * 2;
  const hyp = Math.hypot;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const dist = (a, b) => hyp(a[0] - b[0], a[1] - b[1]);
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  function makeRng(seed) {                       // Mulberry32
    let a = seed >>> 0;
    const f = () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.uni = (lo, hi) => lo + f() * (hi - lo);
    f.bool = () => f() > 0.5;
    return f;
  }

  /* ---------- Segmenti ---------- */
  const polar = (c, r, a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
  const L = (a, b) => ({ t: 'L', p: [a, b] });
  const C = (a, b, c, d) => ({ t: 'C', p: [a, b, c, d] });
  const A = (c, r, a0, a1) => ({ t: 'A', c, r, a0, a1 });
  const segStart = s => s.t === 'A' ? polar(s.c, s.r, s.a0) : s.p[0];
  const segEnd = s => s.t === 'A' ? polar(s.c, s.r, s.a1) : s.p[s.p.length - 1];
  const segRev = s => s.t === 'A' ? A(s.c, s.r, s.a1, s.a0) : { t: s.t, p: s.p.slice().reverse() };
  const segMove = (s, dx, dy) => {
    const m = q => [q[0] + dx, q[1] + dy];
    return s.t === 'A' ? A(m(s.c), s.r, s.a0, s.a1) : { t: s.t, p: s.p.map(m) };
  };
  const moveAll = (l, dx, dy) => l.map(s => segMove(s, dx, dy));
  const revSegs = segs => segs.slice().reverse().map(segRev);
  const bez = (p, t) => {
    const m = 1 - t, a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, d = t * t * t;
    return [a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0],
            a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1]];
  };
  const bezD = (p, t) => {
    const m = 1 - t, a = 3 * m * m, b = 6 * m * t, c = 3 * t * t;
    return [0, 1].map(k => a * (p[1][k] - p[0][k]) + b * (p[2][k] - p[1][k]) + c * (p[3][k] - p[2][k]));
  };

  /* Da curve a spezzata, con errore massimo tol */
  function flatten(segs, tol = 0.02) {
    const out = [];
    const push = q => { const l = out[out.length - 1]; if (!l || dist(l, q) > 1e-7) out.push(q); };
    for (const s of segs) {
      push(segStart(s));
      if (s.t === 'L') push(s.p[1]);
      else if (s.t === 'A') {
        const sw = s.a1 - s.a0;
        const st = 2 * Math.acos(clamp(1 - tol / Math.max(s.r, tol * 2), -1, 1));
        const n = Math.max(2, Math.ceil(Math.abs(sw) / st));
        for (let i = 1; i <= n; i++) push(polar(s.c, s.r, s.a0 + sw * i / n));
      } else {
        const [a, b, c, d] = s.p;                // limite sulla derivata seconda
        const dd = 6 * Math.max(hyp(a[0] - 2 * b[0] + c[0], a[1] - 2 * b[1] + c[1]),
                                hyp(b[0] - 2 * c[0] + d[0], b[1] - 2 * c[1] + d[1]));
        const n = clamp(Math.ceil(Math.sqrt(dd / (8 * tol))), 1, 200);
        for (let i = 1; i <= n; i++) push(i === n ? d : bez(s.p, i / n));
      }
    }
    return out;
  }
  const polyLen = p => { let s = 0; for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]); return s; };
  const area2 = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
  const bbox = p => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const q of p) { if (q[0] < a) a = q[0]; if (q[1] < b) b = q[1]; if (q[0] > c) c = q[0]; if (q[1] > d) d = q[1]; }
    return [a, b, c, d];
  };
  function inPoly(poly, q) {
    let r = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) r = !r;
    }
    return r;
  }

  /* ---------- Distanze e intersezioni ---------- */
  const orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  function crosses(a, b, c, d) {                 // intersezione propria
    const e = 1e-6, A1 = orient(a, b, c), B1 = orient(a, b, d);
    if (!((A1 > e && B1 < -e) || (A1 < -e && B1 > e))) return false;
    const C1 = orient(c, d, a), D1 = orient(c, d, b);
    return (C1 > e && D1 < -e) || (C1 < -e && D1 > e);
  }
  function hit(a, b, c, d) {
    const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
    const den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-14) return null;
    const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
    return [a[0] + r[0] * t, a[1] + r[1] * t];
  }
  function ptSeg(q, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    const t = l ? clamp(((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l, 0, 1) : 0;
    return hyp(q[0] - a[0] - dx * t, q[1] - a[1] - dy * t);
  }
  const segSeg = (a, b, c, d) => crosses(a, b, c, d) ? 0 :
    Math.min(ptSeg(a, c, d), ptSeg(b, c, d), ptSeg(c, a, b), ptSeg(d, a, b));

  class SegHash {
    constructor(cell) { this.c = cell; this.m = new Map(); this.s = []; this.mark = []; this.q = 0; }
    cells(a, b, pad, fn) {
      const c = this.c;
      const x0 = Math.floor((Math.min(a[0], b[0]) - pad) / c), x1 = Math.floor((Math.max(a[0], b[0]) + pad) / c);
      const y0 = Math.floor((Math.min(a[1], b[1]) - pad) / c), y1 = Math.floor((Math.max(a[1], b[1]) + pad) / c);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) fn((x + 5000) * 100003 + y);
    }
    add(a, b, id, k) {
      const i = this.s.push({ a, b, id, k }) - 1; this.mark.push(0);
      this.cells(a, b, 0, key => { const l = this.m.get(key); if (l) l.push(i); else this.m.set(key, [i]); });
    }
    near(a, b, pad, fn) {
      const q = ++this.q;
      this.cells(a, b, pad, key => {
        const l = this.m.get(key); if (!l) return;
        for (const i of l) if (this.mark[i] !== q) { this.mark[i] = q; fn(this.s[i]); }
      });
    }
  }
  const hashPolys = polys => {
    let n = 0, len = 0;
    for (const p of polys) { n += p.length; len += polyLen(p); }
    const h = new SegHash(Math.max(0.5, 2.5 * len / Math.max(1, n)));
    polys.forEach((p, id) => { for (let i = 1; i < p.length; i++) h.add(p[i - 1], p[i], id, i); });
    return h;
  };
  function countCrossings(polys) {
    const h = hashPolys(polys), seen = new Set();
    for (const s of h.s) h.near(s.a, s.b, 0, o => {
      if (o.id < s.id || (o.id === s.id && o.k <= s.k + 1)) return;
      if (crosses(s.a, s.b, o.a, o.b)) seen.add(s.id + '_' + o.id);
    });
    return seen.size;
  }

  /* ---------- Contorno del puzzle ---------- */
  function rectSegs(x, y, w, h, r) {
    r = clamp(r, 0, Math.min(w, h) / 2);
    if (r < 1e-6) return [L([x, y], [x + w, y]), L([x + w, y], [x + w, y + h]), L([x + w, y + h], [x, y + h]), L([x, y + h], [x, y])];
    const H = Math.PI / 2, s = [];
    const ln = (a, b) => { if (dist(a, b) > 1e-7) s.push(L(a, b)); };
    ln([x + r, y], [x + w - r, y]); s.push(A([x + w - r, y + r], r, -H, 0));
    ln([x + w, y + r], [x + w, y + h - r]); s.push(A([x + w - r, y + h - r], r, 0, H));
    ln([x + w - r, y + h], [x + r, y + h]); s.push(A([x + r, y + h - r], r, H, 2 * H));
    ln([x, y + h - r], [x, y + r]); s.push(A([x + r, y + r], r, 2 * H, 3 * H));
    return s;
  }
  const circleSegs = (c, r) => [A(c, r, 0, Math.PI), A(c, r, Math.PI, TAU)];
  /* Foro tondo o sagomato, ristretto di d */
  const closedSegs = q => q.map((a, i) => L(a, q[(i + 1) % q.length]));
  const holeSegs = (h, d) => h.poly ? closedSegs(d ? offsetPolygon(h.poly, -d) : h.poly) : circleSegs(h.c, h.r - d);

  class Outline {
    constructor(kind, o) { Object.assign(this, o); this.kind = kind; this.segs = this.offset(0); }
    /* Contorno parallelo a distanza d: stessi centri, raggio r + d */
    offset(d) {
      if (this.kind === 'rect') {
        // spigolo vivo: verso l'esterno l'arco è centrato sullo spigolo
        return rectSegs(-d, -d, this.w + 2 * d, this.h + 2 * d, this.r + d > 1e-6 && (this.r > 0 || d > 0) ? this.r + d : 0);
      }
      if (this.kind === 'circle') return circleSegs([this.R, this.R], this.R + d);
      const p = Math.abs(d) < 1e-9 ? this.poly : offsetPolygon(this.poly, d, true);
      return p.map((a, i) => L(a, p[(i + 1) % p.length]));
    }
    segLen(s) { return s.t === 'A' ? Math.abs(s.a1 - s.a0) * s.r : dist(s.p[0], s.p[1]); }
    locate(q) {                                  // ascissa curvilinea + distanza
      let best = [Infinity, 0], acc = 0;
      for (const s of this.segs) {
        const len = this.segLen(s); let d, u;
        if (s.t === 'L') {
          const [a, b] = s.p;
          u = clamp(((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / (len * len), 0, 1);
          d = dist(q, lerp(a, b, u));
        } else {
          let an = Math.atan2(q[1] - s.c[1], q[0] - s.c[0]) - s.a0;
          an = ((an % TAU) + TAU) % TAU; const sw = s.a1 - s.a0;
          if (an > sw) an = an - sw < TAU - an ? sw : 0;
          u = an / sw; d = dist(q, polar(s.c, s.r, s.a0 + an));
        }
        if (d < best[0] - 1e-9) best = [d, acc + u * len];
        acc += len;
      }
      this.total = acc;
      return { d: best[0], s: best[1] };
    }
    slice(s0, s1) {                              // tratto fra due ascisse
      const out = []; let acc = 0;
      if (s1 <= s0 + 1e-9) return [...(s0 < this.total - 1e-7 ? this.slice(s0, this.total) : []), ...(s1 > 1e-7 ? this.slice(0, s1) : [])];
      for (const s of this.segs) {
        const len = this.segLen(s), a = Math.max(s0 - acc, 0), b = Math.min(s1 - acc, len);
        if (b - a > 1e-7) out.push(s.t === 'A'
          ? A(s.c, s.r, s.a0 + (s.a1 - s.a0) * a / len, s.a0 + (s.a1 - s.a0) * b / len)
          : L(lerp(s.p[0], s.p[1], a / len), lerp(s.p[0], s.p[1], b / len)));
        acc += len;
      }
      return out;
    }
    inside(q) {
      if (this.kind === 'circle') return dist(q, [this.R, this.R]) <= this.R + 1e-7;
      const { w, h, r } = this, e = 1e-7;
      if (q[0] < -e || q[1] < -e || q[0] > w + e || q[1] > h + e) return false;
      const dx = Math.max(r - q[0], q[0] - w + r, 0), dy = Math.max(r - q[1], q[1] - h + r, 0);
      return !(dx > 0 && dy > 0) || hyp(dx, dy) <= r + e;
    }
  }

  /* ---------- Offset di un poligono chiuso (compensazione kerf) ---------- */
  function offsetPolygon(poly, d, keepMiter) {
    let p = poly.filter((q, i) => dist(q, poly[(i + 1) % poly.length]) > 1e-5);
    if (Math.abs(d) < 1e-9) return p;
    const sg = area2(p) > 0 ? 1 : -1, n = p.length, raw = [];
    const N = [], LEN = [];
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n], l = dist(a, b);
      LEN.push(l); N.push([(b[1] - a[1]) / l * sg, -(b[0] - a[0]) / l * sg]);
    }
    for (let i = 0; i < n; i++) {
      const n0 = N[(i + n - 1) % n], n1 = N[i], q = p[i];
      const dot = n0[0] * n1[0] + n0[1] * n1[1];
      const turn = (n0[0] * n1[1] - n0[1] * n1[0]) * sg * Math.sign(d);
      const mit = () => { const k = d / (1 + dot); return [q[0] + (n0[0] + n1[0]) * k, q[1] + (n0[1] + n1[1]) * k]; };
      if (dot > 0.985) raw.push(mit());
      else if (turn > 0) {                       // spigolo che si apre
        if (keepMiter || dot > -0.2) raw.push(mit());
        else {
          const a0 = Math.atan2(n0[1] * d, n0[0] * d); let a1 = Math.atan2(n1[1] * d, n1[0] * d);
          let sw = a1 - a0; while (sw > Math.PI) sw -= TAU; while (sw < -Math.PI) sw += TAU;
          for (let k = 0; k <= 8; k++) raw.push(polar(q, Math.abs(d), a0 + sw * k / 8));
        }
      } else {                                   // spigolo che si chiude
        const trim = Math.abs(d) * Math.sqrt(Math.max(0, 1 - dot) / Math.max(1e-9, 1 + dot));
        if (trim < LEN[i] * 0.5 && trim < LEN[(i + n - 1) % n] * 0.5) raw.push(mit());
        else raw.push([q[0] + n0[0] * d, q[1] + n0[1] * d], [q[0] + n1[0] * d, q[1] + n1[1] * d]);
      }
    }
    let res = dropLoops(raw, Math.abs(d) * 40 + 2);
    /* Punti rimasti più vicini di d (raccordi più stretti del fascio): via */
    const h = hashPolys([[...p, p[0]]]), D = Math.abs(d), m = D * 0.97;
    const ok = res.filter(q => { let b = D; h.near(q, q, D, g => { b = Math.min(b, ptSeg(q, g.a, g.b)); }); return b >= m; });
    if (ok.length !== res.length && ok.length > 2) res = dropLoops(ok, D * 40 + 2);
    return res;
  }
  /* Elimina i piccoli cappi creati dall'offset negli angoli concavi */
  function dropLoops(p, maxLoop) {
    for (let guard = 0; guard < 400; guard++) {
      const n = p.length; let cut = null;
      const h = hashPolys([[...p, p[0]]]);
      for (const s of h.s) {
        h.near(s.a, s.b, 0, o => {
          if (cut || o.k <= s.k + 1 || (s.k === 1 && o.k === n)) return;
          if (crosses(s.a, s.b, o.a, o.b)) cut = [s.k, o.k, hit(s.a, s.b, o.a, o.b)];
        });
        if (cut) break;
      }
      if (!cut) return p;
      const [i, j, x] = cut;                     // segmento k: p[k-1] -> p[k % n]
      const inner = p.slice(i, j), outer = [...p.slice(j % n === 0 ? n : j), ...p.slice(0, i)];
      const li = polyLen([x, ...inner, x]), lo = polyLen([x, ...outer, x]);
      if (Math.min(li, lo) > maxLoop) return p;
      p = li < lo ? [x, ...outer] : [x, ...inner];
    }
    return p;
  }

  /* ---------- Incastri ----------
     Profilo in coordinate locali: l lungo il lato (0..len), w perpendicolare.
     s è il lato di riferimento dell'incastro, così i pezzi allungati non
     generano linguette più alte del pezzo. */
  function roundPoly(pts, r) {
    const out = []; let cur = pts[0];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1], la = dist(a, b), lc = dist(b, c);
      const k = Math.min(r, la * 0.42, lc * 0.42), p = lerp(b, a, k / la), q = lerp(b, c, k / lc);
      out.push(L(cur, p), C(p, lerp(p, b, 0.6), lerp(q, b, 0.6), q)); cur = q;
    }
    out.push(L(cur, pts[pts.length - 1]));
    return out;
  }
  function tabProfile(style, len, s, t, j, flip) {
    const { a, b, e } = j, m = len / 2, lim = 0.35 * t, c = clamp(j.c, -lim, lim), d = clamp(j.d, -lim, lim);
    let segs;
    if (style === 'classic') {
      // Curva a tre Bézier del generatore di Draradech (github.com/Draradech/jigsaw)
      const P = [[0, 0], [0.2 * len, a * s], [m + (b + d) * s, (-t + c) * s], [m + (b - t) * s, (t + c) * s],
        [m + (b - 2 * t - d) * s, (3 * t + c) * s], [m + (b + 2 * t - d) * s, (3 * t + c) * s], [m + (b + t) * s, (t + c) * s],
        [m + (b + d) * s, (-t + c) * s], [0.8 * len, e * s], [len, 0]];
      segs = [C(P[0], P[1], P[2], P[3]), C(P[3], P[4], P[5], P[6]), C(P[6], P[7], P[8], P[9])];
    } else {
      const k = t * s * (1 + 2.5 * c), x = m + b * s;
      const pts = style === 'dovetail'
        ? [[0, 0], [x - k, 0], [x - 1.75 * k, 2.4 * k], [x + 1.75 * k, 2.4 * k], [x + k, 0], [len, 0]]
        : [[0, 0], [x - 0.8 * k, 0], [x - 0.8 * k, 0.9 * k], [x - 1.9 * k, 0.9 * k], [x, 3.2 * k],
           [x + 1.9 * k, 0.9 * k], [x + 0.8 * k, 0.9 * k], [x + 0.8 * k, 0], [len, 0]];
      segs = roundPoly(pts, (style === 'dovetail' ? 0.45 : 0.28) * k);
    }
    if (flip) segs = segs.map(g => ({ t: g.t, p: g.p.map(q => [q[0], -q[1]]) }));
    return segs;
  }
  /* Collo, testa e sottosquadro (quanto la testa sporge dal collo per lato) */
  function tabHold(segs, s) {
    const p = flatten(segs, Math.max(0.002, s * 0.0005)).map(q => [q[0], Math.abs(q[1])]);
    let top = 0; p.forEach((q, i) => { if (q[1] > p[top][1]) top = i; });
    const side = (pts, sg) => {
      let run = -Infinity, best = 0, at = 0, ext = Infinity;
      for (const q of pts) { const x = q[0] * sg; if (x > run) run = x; if (run - x > best) { best = run - x; at = run; ext = x; } }
      return { u: best, neck: at * sg, head: ext * sg };
    };
    const l = side(p.slice(0, top + 1), 1), r = side(p.slice(top).reverse(), -1);
    const neck = r.neck - l.neck, head = r.head - l.head;
    return { undercut: Math.max(0, (head - neck) / 2), neck, head, height: p[top][1] };
  }

  /* Trasporta il profilo locale sul lato reale (retto o ad arco) */
  function placeProfile(segs, base) {
    if (base.t === 'L') {
      const [A0, B0] = base.p, len = dist(A0, B0), u = [(B0[0] - A0[0]) / len, (B0[1] - A0[1]) / len];
      const f = q => [A0[0] + u[0] * q[0] - u[1] * q[1], A0[1] + u[1] * q[0] + u[0] * q[1]];
      return segs.map(g => ({ t: g.t, p: g.p.map(f) }));
    }
    const { c, r, a0, a1 } = base, sg = Math.sign(a1 - a0);
    const f = q => polar(c, r + q[1], a0 + sg * q[0] / r);
    const J = (q, v) => {                        // derivata esatta della mappa polare
      const an = a0 + sg * q[0] / r, R = r + q[1], da = sg * v[0] / r;
      return [v[1] * Math.cos(an) - R * Math.sin(an) * da, v[1] * Math.sin(an) + R * Math.cos(an) * da];
    };
    const out = [];
    for (const g of segs) {
      const p = g.t === 'L' ? [g.p[0], lerp(g.p[0], g.p[1], 1 / 3), lerp(g.p[0], g.p[1], 2 / 3), g.p[1]] : g.p;
      const n = clamp(Math.ceil(dist(p[0], p[3]) / r / 0.25), 2, 12);
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n, q0 = bez(p, t0), q1 = bez(p, t1);
        const d0 = J(q0, bezD(p, t0)), d1 = J(q1, bezD(p, t1)), P0 = f(q0), P1 = f(q1), k = 1 / (3 * n);
        out.push(C(P0, [P0[0] + d0[0] * k, P0[1] + d0[1] * k], [P1[0] - d1[0] * k, P1[1] - d1[1] * k], P1));
      }
    }
    return out;
  }

  /* ---------- Grafo ---------- */
  class Mesh {
    constructor() { this.nodes = []; this.edges = []; this.grid = new Map(); }
    node(q, tol = 1e-4) {
      const c = 0.01, x = Math.floor(q[0] / c), y = Math.floor(q[1] / c);
      for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++)
        for (const k of this.grid.get(i + ',' + j) || []) if (dist(this.nodes[k], q) < tol) return k;
      const id = this.nodes.push(q) - 1, key = x + ',' + y;
      if (this.grid.has(key)) this.grid.get(key).push(id); else this.grid.set(key, [id]);
      return id;
    }
    /* base: segmento su cui può nascere un incastro; oppure segs già pronti */
    edge(a, b, o) { const e = { a, b, kind: 'int', ...o }; this.edges.push(e); return e; }
  }

  function addOutline(mesh, outline) {
    const on = [];
    mesh.nodes.forEach((q, i) => { const l = outline.locate(q); if (l.d < 2e-3) on.push({ i, s: l.s }); });
    if (!on.length) { const s = outline.segs; const a = mesh.node(segStart(s[0])); mesh.edge(a, a, { kind: 'ext', segs: s }); return; }
    on.sort((a, b) => a.s - b.s);
    on.forEach((n, k) => {
      const m = on[(k + 1) % on.length];
      const segs = on.length === 1 ? [...outline.slice(n.s, outline.total), ...outline.slice(0, n.s)] : outline.slice(n.s, m.s);
      if (segs.length) mesh.edge(n.i, m.i, { kind: 'ext', segs });
    });
  }

  /* ---------- Tasselli di partenza ----------
     Linguette o incavi sul contorno. Il lato esterno di un pezzo viene diviso
     in modo che l'incastro stia tutto fra due nodi: nessun taglio interno può
     finirci sopra, e la correzione automatica lo tratta come gli altri. */
  /* Lati scelti (0 alto, 1 destra, 2 basso, 3 sinistra) e verso di ognuno */
  function tabPlan(p) {
    const main = Math.max(0, ['top', 'right', 'bottom', 'left'].indexOf(p.stSide)), turns = { 1: [0], 2: [0, 2], 3: [0, 1, 3] }[p.stCount] || [0, 1, 2, 3];
    return { sides: turns.map(k => (main + k) % 4).sort((a, b) => a - b), out: n => p.stDir === 'out' || (p.stDir === 'alt' && n % 2 === 0) };
  }
  function addStartTabs(mesh, outline, p, ref, room) {
    if (outline.kind === 'free') return addShapeTabs(mesh, outline, p, ref, room);
    const plan = tabPlan(p), { sides } = plan, round = outline.kind === 'circle';
    const near = (a, b) => Math.abs(a - b) < 1e-3;
    sides.forEach((side, n) => {
      const len = side % 2 ? outline.h : outline.w, goal = round ? 0 : { start: 0, end: len }[p.stAlign] ?? len / 2;
      const list = [];
      mesh.edges.forEach((e, i) => {
        if (e.kind !== 'ext' || e.start || (round && e.part)) return;
        const segs = [];                         // archi contigui riuniti: il cerchio è fatto di due metà
        for (const s of e.segs) {
          const l = segs[segs.length - 1];
          if (l && l.t === 'A' && s.t === 'A' && dist(l.c, s.c) < 1e-9 && Math.abs(l.r - s.r) < 1e-9) segs[segs.length - 1] = A(l.c, l.r, l.a0, l.a1 + s.a1 - s.a0);
          else segs.push(s);
        }
        segs.forEach((s, k) => {
          if (round) {                           // ascissa misurata dal centro del lato
            const l = (s.a1 - s.a0) * s.r, mid = (((s.a0 + s.a1) / 2 - (side - 1) * Math.PI / 2) % TAU + TAU) % TAU;
            list.push({ i, segs, k, l, from: (mid > Math.PI ? mid - TAU : mid) * s.r - l / 2 }); return;
          }
          if (s.t !== 'L') return;
          const ax = side % 2, edge = side === 1 ? outline.w : side === 2 ? outline.h : 0, [a, b] = s.p;
          if (near(a[1 - ax], edge) && near(b[1 - ax], edge)) list.push({ i, segs, k, l: dist(a, b), from: Math.min(a[ax], b[ax]) });
        });
      });
      const longest = Math.max(0, ...list.map(c => c.l)); let best = null;
      for (const c of list) {
        if (c.l < 0.6 * Math.min(ref, longest)) continue;
        const w = Math.min(c.l, ref), free = c.l - w;
        // al centro del pezzo; sui lati molto lunghi segue la posizione chiesta
        c.w = w; c.at = c.l > 2 * ref ? clamp(goal - w / 2, c.from, c.from + free) : c.from + free / 2;
        c.d = Math.abs(c.at + w / 2 - goal);
        if (round ? c.at + w / 2 < -1e-6 : c.at + w / 2 > goal + 1e-6) c.d += 1e-4; // a pari distanza, scelta stabile
        if (!best || c.d < best.d - 1e-6) best = c;
      }
      if (!best || (round && best.d > outline.R * Math.PI / 3)) return;
      const { i, segs, k, l, w } = best, s = segs[k], e = mesh.edges[i];
      let f0 = (best.at - best.from) / l, f1 = f0 + w / l;
      if (!round && side > 1) [f0, f1] = [1 - f1, 1 - f0]; // sotto e a sinistra il contorno va all'indietro
      const cut = (u, v) => s.t === 'A' ? A(s.c, s.r, s.a0 + (s.a1 - s.a0) * u, s.a0 + (s.a1 - s.a0) * v) : L(lerp(...s.p, u), lerp(...s.p, v));
      const pre = segs.slice(0, k), post = segs.slice(k + 1), eps = 1e-6;
      if (f0 * l > eps) pre.push(cut(0, f0)); if ((1 - f1) * l > eps) post.unshift(cut(f1, 1));
      const base = cut(f0 * l > eps ? f0 : 0, (1 - f1) * l > eps ? f1 : 1);
      const a = pre.length ? mesh.node(segStart(base)) : e.a, b = post.length ? mesh.node(segEnd(base)) : e.b;
      const out = plan.out(n);
      mesh.edges.splice(i, 1, ...(pre.length ? [{ a: e.a, b: a, kind: 'ext', segs: pre, part: true }] : []),
        { a, b, kind: 'ext', start: true, base, ref: w, j: { a: 0, b: 0, c: 0, d: 0, e: 0 }, flip: out !== round, maxH: out ? room : Infinity },
        ...(post.length ? [{ a: b, b: e.b, kind: 'ext', segs: post, part: true }] : []));
    });
    return sides.length;
  }
  /* Arco (o retta) per tre punti: i tasselli delle sagome seguono la curva del bordo */
  function arcThrough(a, m, b) {
    const ux = b[0] - a[0], uy = b[1] - a[1], c = hyp(ux, uy), sag = orient(a, b, m) / c;
    if (Math.abs(sag) < 0.02) return L(a, b);
    const d = 2 * orient(a, m, b), q = v => v[0] * v[0] + v[1] * v[1];
    const o = [(q(a) * (m[1] - b[1]) + q(m) * (b[1] - a[1]) + q(b) * (a[1] - m[1])) / d, (q(a) * (b[0] - m[0]) + q(m) * (a[0] - b[0]) + q(b) * (m[0] - a[0])) / d];
    const r = dist(o, a), at = v => Math.atan2(v[1] - o[1], v[0] - o[0]), a0 = at(a), up = v => ((v - a0) % TAU + TAU) % TAU, sm = up(at(m)), sb = up(at(b));
    return A(o, r, a0, sm < sb ? a0 + sb : a0 + sb - TAU);
  }
  /* Tasselli su una sagoma qualsiasi. Per ogni lato si cerca, lungo i pezzi di bordo,
     il tratto che guarda da quella parte, più vicino al punto chiesto e abbastanza
     regolare da essere sostituito da un arco. */
  function addShapeTabs(mesh, outline, p, ref, room) {
    const { sides, out } = tabPlan(p), { w, h } = outline, dir = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    sides.forEach((side, n) => {
      const ax = side % 2, span = ax ? h : w, goal = { start: 0, end: span }[p.stAlign] ?? span / 2; let best = null;
      for (let W = ref; W >= ref * 0.5 && !best; W *= 0.85) mesh.edges.forEach((e, i) => {
        if (e.loop !== 0 || e.start || e.part) return;
        const pts = [e.segs[0].p[0], ...e.segs.map(s => s.p[1])], acc = [0]; for (let k = 1; k < pts.length; k++) acc.push(acc[k - 1] + dist(pts[k - 1], pts[k]));
        const len = acc[acc.length - 1]; if (len < W) return;
        const at = v => { let a = 0, b = acc.length - 1; while (b - a > 1) { const c = (a + b) >> 1; if (acc[c] <= v) a = c; else b = c; } return lerp(pts[a], pts[b], clamp((v - acc[a]) / (acc[b] - acc[a]), 0, 1)); };
        const steps = Math.max(1, Math.ceil((len - W) / 1.5));
        for (let z = 0; z <= steps; z++) {
          const s0 = (len - W) * z / steps, A0 = at(s0), B0 = at(s0 + W), M = at(s0 + W / 2), c = dist(A0, B0); if (c < W * 0.9) continue;
          const nx = (B0[1] - A0[1]) / c, ny = -(B0[0] - A0[0]) / c, face = nx * dir[side][0] + ny * dir[side][1]; if (face < 0.75) continue;
          const deep = [M[1], w - M[0], h - M[1], M[0]][side], cost = Math.abs((ax ? M[1] : M[0]) - goal) + 0.6 * deep + (1 - face) * span * 0.3 + Math.abs(s0 + W / 2 - len / 2) * 0.15;
          if (best && cost >= best.cost) continue;
          const base = arcThrough(A0, M, B0); if (base.t === 'A' && base.r < W * 0.9) continue;
          const off = v => base.t === 'A' ? Math.abs(dist(v, base.c) - base.r) : ptSeg(v, A0, B0); let dev = 0;
          for (let k = 1; k < 24; k++) dev = Math.max(dev, off(at(s0 + W * k / 24)));
          if (dev <= 0.5) best = { cost, i, s0, W, len, base, pts, acc, at };
        }
      });
      if (!best) return;
      const { i, s0, W, len, base, pts, acc, at } = best, e = mesh.edges[i], round = base.t === 'A' && base.a1 > base.a0;
      const part = (u, v) => { const q = [at(u), ...pts.filter((_, k) => acc[k] > u + 1e-4 && acc[k] < v - 1e-4), at(v)]; return q.slice(1).map((b, k) => L(q[k], b)); };
      const pre = s0 > 1e-3, post = len - s0 - W > 1e-3, a = pre ? mesh.node(at(s0)) : e.a, b = post ? mesh.node(at(s0 + W)) : e.b;
      mesh.edges.splice(i, 1, ...(pre ? [{ a: e.a, b: a, kind: 'ext', loop: 0, part: true, segs: part(0, s0) }] : []),
        { a, b, kind: 'ext', loop: 0, start: true, base, span: W, ref: W, j: { a: 0, b: 0, c: 0, d: 0, e: 0 }, flip: out(n) !== round, maxH: out(n) ? room : Infinity },
        ...(post ? [{ a: b, b: e.b, kind: 'ext', loop: 0, part: true, segs: part(s0 + W, len) }] : []));
    });
    return sides.length;
  }
  /* Contorno con i tasselli: stessi segmenti del grafo, da fuori resta un solo tracciato */
  function makeBorder(mesh, outline) {
    const tabs = mesh.edges.filter(e => e.start && (e.hold || e.span));
    if (!tabs.length) return { segs: outline.segs, offset: d => outline.offset(d) };
    const total = (outline.locate([0, 0]), outline.total), mod = v => ((v % total) + total) % total;
    const l = tabs.map(e => { const s = mod(outline.locate(mesh.nodes[e.a]).s + 1e-7) - 1e-7; return { e, s, z: s + (e.span ?? e.len) }; }).sort((x, y) => x.s - y.s);
    const segs = [], last = l[l.length - 1].z, gap = (a, b) => { if (b - a > 1e-5) segs.push(...outline.slice(a, b)); };
    let at = last > total + 1e-5 ? last - total : 0;
    for (const { e, s, z } of l) { gap(at, s); segs.push(...e.segs); at = z; }
    gap(at, total);
    const p = flatten(segs, 0.005); if (dist(p[0], p[p.length - 1]) < 1e-4) p.pop();
    return { segs, offset: d => Math.abs(d) < 1e-9 ? segs : offsetPolygon(p, d).map((a, i, q) => L(a, q[(i + 1) % q.length])) };
  }

  function traceFaces(mesh) {
    const out = mesh.nodes.map(() => []), half = [];
    mesh.edges.forEach((e, i) => {
      const pts = e.poly, len = polyLen(pts), want = Math.min(len * 0.03, 0.4);
      const dir = ps => {
        let acc = 0;
        for (let k = 1; k < ps.length; k++) {
          const l = dist(ps[k - 1], ps[k]);
          if (acc + l >= want) { const q = lerp(ps[k - 1], ps[k], (want - acc) / l); return Math.atan2(q[1] - ps[0][1], q[0] - ps[0][0]); }
          acc += l;
        }
        return 0;
      };
      half.push({ e: i, from: e.a, to: e.b, fwd: true, ang: dir(pts) },
                { e: i, from: e.b, to: e.a, fwd: false, ang: dir(pts.slice().reverse()) });
      out[e.a].push(2 * i); out[e.b].push(2 * i + 1);
    });
    const pos = new Array(half.length);
    for (const l of out) { l.sort((x, y) => half[x].ang - half[y].ang); l.forEach((h, k) => pos[h] = k); }
    const used = new Uint8Array(half.length), faces = [];
    for (let h0 = 0; h0 < half.length; h0++) {
      if (used[h0]) continue;
      const hs = []; let h = h0;
      while (!used[h]) {
        used[h] = 1; hs.push(h);
        const tw = h ^ 1, l = out[half[h].to];
        h = l[(pos[tw] + l.length - 1) % l.length];
      }
      const poly = [];
      for (const k of hs) { const ps = mesh.edges[half[k].e].poly, q = half[k].fwd ? ps : ps.slice().reverse(); for (let i = 0; i < q.length - 1; i++) poly.push(q[i]); }
      const ar = area2(poly);
      if (ar > 1e-6) faces.push({ poly, area: ar, edges: hs.map(k => half[k].e) });
    }
    return faces;
  }

  const components = mesh => {
    const p = mesh.nodes.map((_, i) => i), f = i => { while (p[i] !== i) i = p[i] = p[p[i]]; return i; };
    const used = new Set();
    for (const e of mesh.edges) { p[f(e.a)] = f(e.b); used.add(e.a); used.add(e.b); }
    return new Set([...used].map(f)).size;
  };

  /* ---------- Applicazione incastri con correzione automatica ---------- */
  function applyTabs(mesh, p, rng, wall) {
    const t = p.tabSize / 200 * (p.type === 'celtic' ? 1.3 : 1), J = p.jitter / 100, on = p.tabStyle !== 'none';
    const style = e => e.start && !on ? 'classic' : p.tabStyle; // i tasselli servono anche con i tagli dritti
    const build = e => {
      if (e.s > 0) {
        const shape = () => { e.local = tabProfile(style(e), e.len, e.s, t, e.j, e.flip); e.hold = tabHold(e.local, e.s); };
        shape();
        if (e.hold.height > e.maxH) { e.s *= Math.max(0, e.maxH) / e.hold.height * 0.999; if (e.s > 0) shape(); } // spazio nella cornice
        if (e.hold.neck < Math.max(0.8, wall * 0.5)) { e.s = 0; e.dropped = true; }
      }
      if (!(e.s > 0)) { e.hold = null; e.segs = [e.base]; }
      else e.segs = placeProfile(e.local, e.base);
      e.poly = flatten(e.segs, 0.03);
      e.head = e.hold ? e.hold.height * 0.3 : 0;
    };
    for (const e of mesh.edges) {
      if (!e.base) { e.poly = flatten(e.segs, 0.03); continue; }
      e.len = e.base.t === 'A' ? Math.abs(e.base.a1 - e.base.a0) * e.base.r : dist(...e.base.p);
      const u = k => rng.uni(-J, J) * k;
      if (!e.j) e.j = { a: u(0.5), b: u(1), c: u(1), d: u(1), e: u(0.5) };
      if (e.flip === undefined) e.flip = rng.bool();
      e.s0 = e.s = (on || e.start) && e.tab !== false ? Math.min(e.len, e.ref || e.len) : 0;
      build(e);
    }
    /* Ogni linguetta troppo vicina a un altro taglio viene ridotta finché
       il ponte di materiale non raggiunge lo spessore minimo. */
    let minGap = Infinity;
    const check = () => {
      const h = hashPolys([...mesh.edges.map(e => e.poly), ...(mesh.obstacles || [])]), bad = new Set(); minGap = Infinity;
      mesh.edges.forEach((e, id) => {
        if (!(e.s > 0)) return;
        const flat0 = e.base.t === 'L' ? q => Math.abs(orient(e.base.p[0], e.base.p[1], q)) / e.len : q => Math.abs(dist(q, e.base.c) - e.base.r);
        for (let i = 1; i < e.poly.length; i++) {
          const a = e.poly[i - 1], b = e.poly[i], head = flat0(a) > e.head && flat0(b) > e.head;
          h.near(a, b, head ? wall : 0, o => {
            if (o.id === id) return;
            if (head) { const d = segSeg(a, b, o.a, o.b); if (d < minGap) minGap = d; if (d < wall) bad.add(e); }
            else if (crosses(a, b, o.a, o.b)) { bad.add(e); const f = mesh.edges[o.id]; if (f && f.s > 0) bad.add(f); }
          });
        }
      });
      return bad;
    };
    for (let it = 0; it < 24; it++) {
      const bad = check(); if (!bad.size) break;
      for (const e of bad) { e.s *= 0.87; if (it > 20 || e.s < e.s0 * 0.2) { e.s = 0; e.dropped = true; } build(e); }
    }
    return { minGap };
  }

  /* =================== GENERATORI =================== */
  function genClassic(p, rng) {
    const { w, h, cols: nx, rows: ny } = p, cw = w / nx, ch = h / ny, m = new Mesh(), J = p.jitter / 100;
    const r = Math.min(p.radius, 0.85 * Math.min(cw, ch)), ref = Math.min(cw, ch);
    const line = (n, pt) => {                    // continuità del taglio ai nodi, come Draradech
      let e = rng.uni(-J, J), flip = rng.bool();
      for (let i = 0; i < n; i++) {
        const f = rng.bool(), a = f === flip ? -e : e; flip = f;
        const j = { a, b: rng.uni(-J, J), c: rng.uni(-J, J), d: rng.uni(-J, J), e: (e = rng.uni(-J, J)) };
        const A0 = pt(i), B0 = pt(i + 1);
        m.edge(m.node(A0), m.node(B0), { base: L(A0, B0), ref, j, flip });
      }
    };
    for (let y = 1; y < ny; y++) line(nx, i => [i * cw, y * ch]);
    for (let x = 1; x < nx; x++) line(ny, i => [x * cw, i * ch]);
    return { mesh: m, outline: new Outline('rect', { w, h, r }), expect: nx * ny, ref };
  }

  function clipPoly(poly, nx, ny, c) {           // tiene il semipiano n·p <= c
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const da = a[0] * nx + a[1] * ny - c, db = b[0] * nx + b[1] * ny - c;
      if (da <= 0) out.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) out.push(lerp(a, b, da / (da - db)));
    }
    return out;
  }
  const clipBox = (q, w, h) => clipPoly(clipPoly(clipPoly(clipPoly(q, -1, 0, 0), 1, 0, w), 0, -1, 0), 0, 1, h);

  function genHex(p) {
    const { cols, rows } = p, H = Math.sqrt(3), trim = p.hexEdge === 'trim', m = new Mesh();
    const ux = trim ? (cols - 1) * 1.5 + 1 : cols * 1.5 + 0.5;
    const uy = trim ? rows * H : (rows + (cols > 1 ? 0.5 : 0)) * H;
    let kx = p.w / ux, ky = p.h / uy;
    if (p.hexRegular) kx = ky = Math.min(kx, ky);
    const w = ux * kx, h = uy * ky, cells = [];
    for (let c = 0; c < cols; c++) {
      const odd = c % 2, n = trim && odd ? rows + 1 : rows;
      for (let r = 0; r < n; r++) {
        const cx = 1.5 * c + (trim ? 0.5 : 1), cy = trim ? (odd ? r : r + 0.5) * H : (r + 0.5 + (odd ? 0.5 : 0)) * H;
        let q = []; for (let i = 0; i < 6; i++) q.push([(cx + Math.cos(i * Math.PI / 3)) * kx, (cy + Math.sin(i * Math.PI / 3)) * ky]);
        if (trim) q = clipBox(q, w, h);
        cells.push(q);
      }
    }
    const map = new Map();
    for (const q of cells) {
      const ids = q.map(v => m.node(v, 1e-3)).filter((v, i, l) => v !== l[(i + 1) % l.length]);
      ids.forEach((a, i) => { const b = ids[(i + 1) % ids.length], k = a < b ? a + '_' + b : b + '_' + a, e = map.get(k); if (e) e.n++; else map.set(k, { a, b, n: 1 }); });
    }
    const ext = new Map();
    for (const e of map.values()) {
      const A0 = m.nodes[e.a], B0 = m.nodes[e.b];
      if (e.n === 2) m.edge(e.a, e.b, { base: L(A0, B0), ref: Math.min(dist(A0, B0), Math.min(kx, ky) * 1.1) });
      else ext.set(e.a, e.b);
    }
    let outline;
    if (trim) outline = new Outline('rect', { w, h, r: Math.min(p.radius, 0.8 * Math.min(ky * H / 2, kx)) });
    else {
      const start = ext.keys().next().value, poly = []; let k = start;
      do { poly.push(m.nodes[k]); k = ext.get(k); } while (k !== start && poly.length < 1e5);
      outline = new Outline('poly', { poly, w, h, r: p.radius });
    }
    return { mesh: m, outline, expect: cells.length };
  }

  function genCircular(p) {
    const R = p.diameter / 2, c = [R, R], rings = p.rings, r0 = R * p.hub / 100, dr = (R - r0) / rings, m = new Mesh();
    const counts = [p.sectors];
    for (let k = 1; k < rings; k++) {
      const n = counts[k - 1], mid = r0 + dr * (k + 0.5);
      counts.push(p.adaptive && TAU * mid / n > 1.75 * dr ? n * 2 : n);
    }
    const at = (r, a) => m.node(polar(c, r, a));
    for (let k = 0; k < rings; k++) {
      const n = counts[k], ri = r0 + dr * k, ro = ri + dr, st = TAU / n, a0 = -Math.PI / 2;
      for (let s = 0; s < n; s++) {
        const a = a0 + s * st, inner = k ? Math.min(dr, dr) : r0 * 1.1;
        m.edge(at(ri, a), at(ri, a + st), { base: A(c, ri, a, a + st), ref: Math.min(dr, inner, ri * st) });
        const P = polar(c, ri, a), Q = polar(c, ro, a);
        m.edge(at(ri, a), at(ro, a), { base: L(P, Q), ref: Math.min(dr, (ri + dr / 2) * st) });
      }
    }
    const holes = p.hole > 0 ? [{ c, r: Math.min(p.hole / 2, r0 * 0.6) }] : [];
    return { mesh: m, outline: new Outline('circle', { R, w: 2 * R, h: 2 * R, r: R }), holes, expect: 1 + counts.reduce((a, b) => a + b, 0) };
  }

  /* ---- Voronoi ---- */
  function voronoiCells(sites, w, h) {
    const g = Math.max(1, Math.floor(Math.sqrt(sites.length / 2))), bx = w / g, by = h / g;
    const B = Array.from({ length: g * g }, () => []);
    const ix = s => clamp(Math.floor(s[0] / bx), 0, g - 1), iy = s => clamp(Math.floor(s[1] / by), 0, g - 1);
    sites.forEach((s, i) => B[iy(s) * g + ix(s)].push(i));
    return sites.map((s, i) => {
      let q = [[0, 0], [w, 0], [w, h], [0, h]]; const cx = ix(s), cy = iy(s);
      for (let ring = 0; ring < g; ring++) {
        if (ring > 1) { let far = 0; for (const v of q) far = Math.max(far, dist(v, s)); if ((ring - 1) * Math.min(bx, by) > 2 * far) break; }
        for (let y = cy - ring; y <= cy + ring; y++) for (let x = cx - ring; x <= cx + ring; x++) {
          if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== ring || x < 0 || y < 0 || x >= g || y >= g) continue;
          for (const j of B[y * g + x]) if (j !== i) {
            const o = sites[j], nx = o[0] - s[0], ny = o[1] - s[1];
            q = clipPoly(q, nx, ny, (nx * (s[0] + o[0]) + ny * (s[1] + o[1])) / 2);
          }
        }
      }
      return q;
    });
  }
  function genVoronoi(p, rng) {
    const { w, h } = p, N = p.pieces, side = Math.sqrt(w * h / N);
    const outline = new Outline('rect', { w, h, r: Math.min(p.radius, Math.min(w, h) / 3) });
    const inset = side * 0.12; let sites = [];
    while (sites.length < N) {                   // campionamento "miglior candidato"
      let best = null, bd = -1;
      for (let k = 0; k < 8; k++) {
        const q = [rng.uni(inset, w - inset), rng.uni(inset, h - inset)];
        if (!outline.inside(q)) continue;
        let d = Infinity; for (const s of sites) d = Math.min(d, dist(s, q));
        if (d > bd) { bd = d; best = q; }
      }
      if (best) sites.push(best);
    }
    const it = Math.round(p.regular / 10);
    for (let k = 0; k < it; k++) sites = voronoiCells(sites, w, h).map((q, i) => {
      let a = 0, x = 0, y = 0;
      q.forEach((u, n) => { const v = q[(n + 1) % q.length], c = u[0] * v[1] - v[0] * u[1]; a += c; x += (u[0] + v[0]) * c; y += (u[1] + v[1]) * c; });
      const g = [x / (3 * a), y / (3 * a)]; return outline.inside(g) ? g : sites[i];
    });
    const tmp = new Mesh(), map = new Map();
    voronoiCells(sites, w, h).forEach((q, cell) => {
      const ids = q.map(v => tmp.node(v, 1e-3)).filter((v, i, l) => v !== l[(i + 1) % l.length]);
      ids.forEach((a, i) => { const b = ids[(i + 1) % ids.length], k = a < b ? a + '_' + b : b + '_' + a, e = map.get(k); if (e) e.cells.push(cell); else map.set(k, { a, b, cells: [cell] }); });
    });
    /* Ritaglio sul contorno arrotondato */
    const bis = (a, b) => { for (let i = 0; i < 60; i++) { const c = lerp(a, b, 0.5); if (outline.inside(c)) a = c; else b = c; } return segStart(outline.slice(outline.locate(a).s, outline.total)[0] || outline.segs[0]); };
    const nodes = [], idx = new Map(), edges = [];
    const add = (q, key, bnd) => {
      if (key !== null && idx.has(key)) return idx.get(key);
      const id = nodes.push({ q, bnd }) - 1; if (key !== null) idx.set(key, id); return id;
    };
    for (const e of map.values()) {
      if (e.cells.length !== 2) continue;
      const a = tmp.nodes[e.a], b = tmp.nodes[e.b], ia = outline.inside(a), ib = outline.inside(b);
      const onB = q => outline.locate(q).d < 1e-3;
      if (ia && ib) { edges.push({ a: add(a, e.a, onB(a)), b: add(b, e.b, onB(b)), cells: e.cells }); continue; }
      if (ia || ib) {
        const [i, o, k] = ia ? [a, b, e.a] : [b, a, e.b];
        edges.push({ a: add(i, k, onB(i)), b: add(bis(i, o), null, true), cells: e.cells }); continue;
      }
      for (let k = 1; k < 64; k++) { const c = lerp(a, b, k / 64); if (outline.inside(c)) { edges.push({ a: add(bis(c, a), null, true), b: add(bis(c, b), null, true), cells: e.cells }); break; } }
    }
    /* I lati troppo corti si fondono in un nodo: nessun taglio mancante */
    const sides = new Array(N).fill(0);
    for (const e of edges) for (const c of e.cells) { sides[c]++; e.n = 1; }
    const touch = new Set(); for (const e of edges) if (nodes[e.a].bnd || nodes[e.b].bnd) e.cells.forEach(c => touch.add(c));
    touch.forEach(c => sides[c]++);
    const min = Math.max(1.2, side * 0.16);
    for (;;) {
      let pick = null, pl = min;
      for (const e of edges) {
        if (e.dead || (nodes[e.a].bnd && nodes[e.b].bnd) || e.cells.some(c => sides[c] <= 3)) continue;
        const l = dist(nodes[e.a].q, nodes[e.b].q); if (l < pl) { pl = l; pick = e; }
      }
      if (!pick) break;
      const [keep, gone] = nodes[pick.b].bnd ? [pick.b, pick.a] : [pick.a, pick.b];
      if (!nodes[keep].bnd) nodes[keep].q = lerp(nodes[keep].q, nodes[gone].q, 0.5);
      pick.dead = true; pick.cells.forEach(c => sides[c]--);
      for (const e of edges) { if (e.a === gone) e.a = keep; if (e.b === gone) e.b = keep; }
    }
    const m = new Mesh();
    for (const e of edges) if (!e.dead) {
      const A0 = nodes[e.a].q, B0 = nodes[e.b].q;
      m.edge(m.node(A0), m.node(B0), { base: L(A0, B0), ref: side * 0.72 });
    }
    return { mesh: m, outline, expect: N };
  }

  /* ---- Nodo celtico ----
     Reticolo di punti (i,j) con i+j dispari: in ognuno due nastri si incrociano
     (sopra/sotto alternati) oppure rimbalzano su un "muro" H o V. Si tagliano i
     due bordi del nastro; quello che passa sotto si ferma contro quello sopra. */
  function genCeltic(p, rng) {
    const { w, h, cols, rows } = p, I = 2 * cols, Jn = 2 * rows, sx = w / I, sy = h / Jn;
    const mn = Math.min(sx, sy), mx = Math.max(sx, sy), D = hyp(sx, sy);
    let bw = Math.min(p.band / 100 * 2 * sx * sy / D, 0.78 * mn), hb, gap, del, hc, q0;
    for (;;) {                                   // nastro più largo che lascia curve regolari
      hb = bw / 2; gap = Math.max(0.1 * mn, Math.min(0.16 * mn, 0.5 * mn - hb)); del = hb + gap;
      hc = hb / (2 * sx * sy / (D * D)); q0 = hc * 2 * mx * mx / (D * D) + 0.02 * mn;
      const run = 1 - q0 / D; if (run > 0.3 && (run - del / mn) / run > 0.34) break;
      bw *= 0.97;
    }
    const key = (i, j) => j * (I + 1) + i, wall = new Map();
    for (let i = 1; i < I; i += 2) { wall.set(key(i, 0), 'H'); wall.set(key(i, Jn), 'H'); }
    for (let j = 1; j < Jn; j += 2) { wall.set(key(0, j), 'V'); wall.set(key(I, j), 'V'); }
    /* Percorso: dal punto (i,j) con direzione (dx,dy) al punto successivo */
    const bounce = (i, j, dx, dy) => { const t = wall.get(key(i, j)); return t === 'H' ? [dx, -dy] : t === 'V' ? [-dx, dy] : [dx, dy]; };
    const valid = () => {                        // un solo corpo, ogni nastro con almeno 2 incroci
      const seen = new Set(), par = new Map();
      const f = x => { while (par.has(x) && par.get(x) !== x) x = par.get(x); return x; };
      let strand = 0;
      for (let j = 0; j < Jn; j++) for (let i = 0; i < I; i++) {
        const st = (i + j) % 2 ? [i, j, 1, 1] : [i + 1, j, -1, 1];
        const id = j * I + i; if (seen.has(id)) continue;
        let [a, b, dx, dy] = st, x = 0, out = false, first = -1, last = -1, curl = false; strand++; const me = 's' + strand; par.set(me, me);
        for (let g = 0; g < 1e5; g++) {
          const cell = (dy > 0 ? b : b - 1) * I + (dx > 0 ? a : a - 1);
          if (seen.has(cell)) break;
          seen.add(cell); a += dx; b += dy;
          const t = wall.get(key(a, b));
          if (!t) { x++; const kk = key(a, b); if (kk === last) curl = true; last = kk; if (first < 0) first = kk; const c = 'c' + key(a, b); if (!par.has(c)) par.set(c, c); par.set(f(c), f(me)); }
          else if (a === 0 || b === 0 || a === I || b === Jn) out = true;
          [dx, dy] = bounce(a, b, dx, dy);
        }
        if (out) { if (!par.has('o')) par.set('o', 'o'); par.set(f('o'), f(me)); }
        if (x < 2 || curl || first === last) return false;
      }
      const r = new Set(); for (const k of par.keys()) r.add(f(k)); return r.size === 1;
    };
    const groups = [], done = new Set();
    for (let j = 1; j < Jn; j++) for (let i = 1; i < I; i++) if ((i + j) % 2 && !done.has(key(i, j))) {
      const g = p.symmetry ? [[i, j], [I - i, j], [i, Jn - j], [I - i, Jn - j]] : [[i, j]];
      const ks = [...new Set(g.map(q => key(...q)))]; ks.forEach(k => done.add(k)); groups.push(ks);
    }
    for (let i = groups.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [groups[i], groups[j]] = [groups[j], groups[i]]; }
    let left = Math.round(p.breaks / 100 * done.size);
    for (const g of groups) {
      const t = rng.bool() ? 'H' : 'V'; if (left < g.length) continue;
      g.forEach(k => wall.set(k, t));
      if (valid()) left -= g.length; else g.forEach(k => wall.delete(k));
    }
    const m = new Mesh(), engr = [];
    const P = (i, j) => [i * sx, j * sy];
    const corner = (i, j, su, sv) => {           // su lungo "\", sv lungo "/"
      const c = P(i, j); return [c[0] + hc * (su * sx + sv * sx) / D, c[1] + hc * (su * sy - sv * sy) / D];
    };
    const over = (i, j, back) => back === (i % 2 === 0); // back: direzione "\"
    /* Un tratto per ogni casella: da (a) a (b) lungo la diagonale */
    for (let j = 0; j < Jn; j++) for (let i = 0; i < I; i++) {
      const back = (i + j) % 2 === 1, a = back ? [i, j] : [i, j + 1], b = [i + 1, back ? j + 1 : j];
      const dx = 1, dy = back ? 1 : -1, u = [dx * sx / D, dy * sy / D];
      const end = (q, sg) => {                   // sg=+1 partenza, -1 arrivo
        const t = wall.get(key(...q)), c = P(...q);
        if (!t) return { x: true, q, p: [c[0] + u[0] * q0 * sg, c[1] + u[1] * q0 * sg], d: u };
        return t === 'H' ? { p: [c[0], c[1] + dy * del * sg], d: [1, 0] } : { p: [c[0] + del * sg, c[1]], d: [0, dy] };
      };
      const ea = end(a, 1), eb = end(b, -1), ch = dist(ea.p, eb.p);
      const turn = Math.acos(clamp(ea.d[0] * eb.d[0] + ea.d[1] * eb.d[1], -1, 1)), k = ch * (0.335 + 0.035 * turn);
      const cen = [ea.p, [ea.p[0] + ea.d[0] * k, ea.p[1] + ea.d[1] * k], [eb.p[0] - eb.d[0] * k, eb.p[1] - eb.d[1] * k], eb.p];
      const straight = ea.x && eb.x;
      const side = off => {                      // curva parallela, tangenti esatte
        if (straight) return [];
        const n = 6, at = t => {
          const q = bez(cen, t), d = bezD(cen, t), v = hyp(d[0], d[1]), m1 = 1 - t;
          const dd = [0, 1].map(z => 6 * m1 * (cen[2][z] - 2 * cen[1][z] + cen[0][z]) + 6 * t * (cen[3][z] - 2 * cen[2][z] + cen[1][z]));
          const kap = (d[0] * dd[1] - d[1] * dd[0]) / (v * v * v), f = 1 - kap * off;
          return { q: [q[0] - d[1] / v * off, q[1] + d[0] / v * off], d: [d[0] * f, d[1] * f] };
        };
        const out = [];
        for (let z = 0; z < n; z++) { const s = at(z / n), e = at((z + 1) / n), f = 1 / (3 * n); out.push(C(s.q, [s.q[0] + s.d[0] * f, s.q[1] + s.d[1] * f], [e.q[0] - e.d[0] * f, e.q[1] - e.d[1] * f], e.q)); }
        return out;
      };
      for (const off of [1, -1]) {               // off=+1: normale (-uy, ux)
        const cor = (e, sg) => {
          const sv = back ? -off : off;          // lato rispetto all'altro nastro
          return back ? corner(e.q[0], e.q[1], sg, sv) : corner(e.q[0], e.q[1], sv, sg);
        };
        const mid = side(off * hb), segs = [];
        const s = ea.x ? cor(ea, 1) : segStart(mid[0]), e = eb.x ? cor(eb, -1) : segEnd(mid[mid.length - 1]);
        if (straight) segs.push(L(s, e));
        else { if (ea.x) segs.push(L(s, segStart(mid[0]))); segs.push(...mid); if (eb.x) segs.push(L(segEnd(mid[mid.length - 1]), e)); }
        m.edge(m.node(s, 1e-3), m.node(e, 1e-3), { segs });
        if (p.engrave) {
          const o2 = off * hb * 0.55, mid2 = side(o2), n = [-u[1] * o2, u[0] * o2], es = [];
          const pt = (e0, sg) => {
            const c = P(...e0.q), l = over(e0.q[0], e0.q[1], back) ? 0 : q0 + 0.06 * mn;
            return [c[0] + u[0] * l * sg + n[0], c[1] + u[1] * l * sg + n[1]];
          };
          if (straight) es.push(L(pt(ea, 1), pt(eb, -1)));
          else {
            const cut = (e0, sg) => over(e0.q[0], e0.q[1], back) ? pt(e0, sg) : null;
            const x0 = ea.x && cut(ea, 1), x1 = eb.x && cut(eb, -1);
            if (x0) es.push(L(x0, segStart(mid2[0]))); es.push(...mid2); if (x1) es.push(L(segEnd(mid2[mid2.length - 1]), x1));
          }
          engr.push(es);
        }
      }
    }
    for (let j = 0; j <= Jn; j++) for (let i = 0; i <= I; i++) if ((i + j) % 2) {
      const t = wall.get(key(i, j)), c = P(i, j);
      if (!t) for (const s of [1, -1]) {         // bordo continuo del nastro che passa sopra
        const bk = over(i, j, true), A0 = bk ? corner(i, j, -1, s) : corner(i, j, s, -1), B0 = bk ? corner(i, j, 1, s) : corner(i, j, s, 1);
        // l'incastro del nastro sotto entra in quello sopra
        const side = orient(A0, B0, c) > 0;
        m.edge(m.node(A0, 1e-3), m.node(B0, 1e-3), { base: L(A0, B0), ref: Math.min(dist(A0, B0), bw), flip: !side });
      } else if (i === 0 || j === 0 || i === I || j === Jn) {
        const n = i === 0 ? [1, 0] : i === I ? [-1, 0] : j === 0 ? [0, 1] : [0, -1];
        const q = [c[0] + n[0] * gap, c[1] + n[1] * gap];
        m.edge(m.node(c), m.node(q, 1e-3), { segs: [L(c, q)] });
      }
    }
    return { mesh: m, outline: new Outline('rect', { w, h, r: Math.min(p.radius, 0.9 * mn) }), engrave: joinPaths(engr), expect: null, band: bw };
  }

  /* ---------- Unione dei tratti in tracciati continui ---------- */
  function joinPaths(list) {                     // unisce liste di segmenti che si toccano
    const m = new Mesh();
    list.forEach(s => m.edge(m.node(segStart(s[0]), 1e-3), m.node(segEnd(s[s.length - 1]), 1e-3), { segs: s }));
    return chain(m, m.edges).map(c => c.segs);
  }
  function chain(mesh, edges) {
    const inc = new Map();
    const tan = (e, end) => {
      const s = end ? segRev(e.segs[e.segs.length - 1]) : e.segs[0], p = flatten([s], 0.05);
      const d = [p[1][0] - p[0][0], p[1][1] - p[0][1]], l = hyp(...d); return [d[0] / l, d[1] / l];
    };
    edges.forEach((e, i) => [[e.a, 0], [e.b, 1]].forEach(([n, end]) => { if (!inc.has(n)) inc.set(n, []); inc.get(n).push({ i, end, d: tan(e, end) }); }));
    const link = edges.map(() => [null, null]);
    for (const l of inc.values()) {              // coppie più allineate in ogni nodo
      const pairs = [];
      for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) pairs.push([l[a].d[0] * l[b].d[0] + l[a].d[1] * l[b].d[1], l[a], l[b]]);
      pairs.sort((x, y) => x[0] - y[0]);
      for (const [dot, a, b] of pairs) if (dot < -0.3 && !link[a.i][a.end] && !link[b.i][b.end]) { link[a.i][a.end] = b; link[b.i][b.end] = a; }
    }
    const used = new Uint8Array(edges.length), out = [];
    const run = (i, end) => {                    // end: estremo da cui si entra
      const segs = [], first = i, fe = end;
      for (;;) {
        used[i] = 1; segs.push(...(end ? revSegs(edges[i].segs) : edges[i].segs));
        const n = link[i][1 - end];
        if (!n) return { segs, closed: false };
        if (n.i === first && n.end === fe) return { segs, closed: true };
        if (used[n.i]) return { segs, closed: false };
        i = n.i; end = n.end;
      }
    };
    edges.forEach((_, i) => { if (!used[i]) { if (!link[i][0]) out.push(run(i, 0)); else if (!link[i][1]) out.push(run(i, 1)); } });
    edges.forEach((_, i) => { if (!used[i]) out.push(run(i, 0)); });
    return out;
  }
  /* Ordine di taglio: sempre il tracciato più vicino, per ridurre gli spostamenti a vuoto */
  function orderPaths(items) {
    const left = items.slice(), out = []; let at = [0, 0];
    while (left.length) {
      let b = 0, bd = Infinity, rev = false;
      for (let i = 0; i < left.length; i++) {
        const s = left[i].segs, d0 = dist(at, segStart(s[0])), d1 = left[i].closed ? Infinity : dist(at, segEnd(s[s.length - 1]));
        if (d0 < bd) { bd = d0; b = i; rev = false; } if (d1 < bd) { bd = d1; b = i; rev = true; }
      }
      const it = left.splice(b, 1)[0], o = rev ? { ...it, segs: revSegs(it.segs) } : it;
      at = segEnd(o.segs[o.segs.length - 1]); out.push(o);
    }
    return out;
  }

  /* =================== IMMAGINI ===================
     img = { w, h, g: luminosità 0..255 su fondo bianco, a: opacità oppure null }
     Le curve si ricavano da campi continui (luminosità, distanza), non dai
     pixel: i contorni risultano lisci anche con immagini piccole. */
  function imageFromRGBA(data, w, h) {
    const g = new Uint8Array(w * h), a = new Uint8Array(w * h); let clear = 0;
    for (let i = 0; i < g.length; i++) {
      const o = data[4 * i + 3] / 255; a[i] = data[4 * i + 3]; if (o < 0.5) clear++;
      g[i] = Math.round((0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2]) * o + 255 * (1 - o));
    }
    return { w, h, g, a: clear > g.length * 0.01 ? a : null };
  }
  /* Distanza euclidea esatta da ogni casella alla più vicina con m[i] = 1 (Felzenszwalb) */
  function distanceTo(m, w, h) {
    const INF = 1e12, d = new Float64Array(w * h), n = Math.max(w, h), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let i = 0; i < d.length; i++) d[i] = m[i] ? 0 : INF;
    const pass = (start, step, len) => {
      let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
      for (let q = 0; q < len; q++) f[q] = d[start + q * step];
      for (let q = 1; q < len; q++) {
        let s;
        for (;;) { const r = v[k]; s = ((f[q] + q * q) - (f[r] + r * r)) / (2 * (q - r)); if (s > z[k] || k === 0) break; k--; }
        k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
      }
      k = 0;
      for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; const r = v[k]; d[start + q * step] = (q - r) * (q - r) + f[r]; }
    };
    for (let x = 0; x < w; x++) pass(x, w, h);
    for (let y = 0; y < h; y++) pass(y * w, 1, w);
    for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i]);
    return d;
  }
  function blur(src, w, h, sigma) {
    if (sigma < 0.2) return Float32Array.from(src);
    const r = Math.ceil(sigma * 2.5), k = []; let sum = 0;
    for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / (2 * sigma * sigma)); k.push(v); sum += v; }
    const a = new Float32Array(w * h), b = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) s += k[i + r] * src[y * w + clamp(x + i, 0, w - 1)]; a[y * w + x] = s / sum; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) s += k[i + r] * a[clamp(y + i, 0, h - 1) * w + x]; b[y * w + x] = s / sum; }
    return b;
  }
  /* Curve chiuse dove f passa per level; dentro = f < level. In senso orario le
     esterne (area positiva), antiorario i buchi. Il bordo del campo deve essere fuori. */
  function contours(f, w, h, level) {
    const N = w * h, next = new Int32Array(2 * N).fill(-1);
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const i = y * w + x, a = f[i], b = f[i + 1], c = f[i + w + 1], d = f[i + w];
      const k = (a < level ? 8 : 0) | (b < level ? 4 : 0) | (c < level ? 2 : 0) | (d < level ? 1 : 0);
      if (k === 0 || k === 15) continue;
      const T = i, R = N + i + 1, B = i + w, Q = N + i, mid = (k === 10 || k === 5) && (a + b + c + d) / 4 < level;
      switch (k) {
        case 8: next[T] = Q; break; case 4: next[R] = T; break; case 2: next[B] = R; break; case 1: next[Q] = B; break;
        case 7: next[Q] = T; break; case 11: next[T] = R; break; case 13: next[R] = B; break; case 14: next[B] = Q; break;
        case 12: next[R] = Q; break; case 3: next[Q] = R; break; case 9: next[T] = B; break; case 6: next[B] = T; break;
        case 10: if (mid) { next[T] = R; next[B] = Q; } else { next[T] = Q; next[B] = R; } break;
        case 5: if (mid) { next[R] = B; next[Q] = T; } else { next[R] = T; next[Q] = B; } break;
      }
    }
    const at = e => {
      const v = e >= N, i = v ? e - N : e, j = v ? i + w : i + 1, t = clamp((level - f[i]) / (f[j] - f[i]), 0.001, 0.999), x = i % w, y = (i - x) / w;
      return v ? [x, y + t] : [x + t, y];
    };
    const out = [];
    for (let s = 0; s < 2 * N; s++) {
      if (next[s] < 0) continue;
      const p = []; let e = s; while (next[e] >= 0) { p.push(at(e)); const n = next[e]; next[e] = -1; e = n; }
      if (e === s && p.length > 2) out.push(p);
    }
    return out;
  }
  /* Douglas-Peucker su curva chiusa */
  function simplify(p, tol) {
    if (p.length < 5) return p;
    let far = 0, fd = -1; p.forEach((q, i) => { const d = dist(q, p[0]); if (d > fd) { fd = d; far = i; } });
    const n = p.length, keep = new Uint8Array(n + 1), st = [[0, far], [far, n]], at = i => p[i % n]; keep[0] = keep[far] = 1;
    while (st.length) {
      const [a, b] = st.pop(); let m = -1, md = tol;
      for (let i = a + 1; i < b; i++) { const d = ptSeg(at(i), at(a), at(b)); if (d > md) { md = d; m = i; } }
      if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]); }
    }
    return p.filter((_, i) => keep[i]);
  }
  /* Riempie i poligoni (pari-dispari) su una griglia; to: mm -> caselle */
  function raster(polys, w, h, to) {
    const m = new Uint8Array(w * h), rows = Array.from({ length: h }, () => []);
    for (const p of polys) for (let i = 0; i < p.length; i++) {
      const a = to(p[i]), b = to(p[(i + 1) % p.length]); if (a[1] === b[1]) continue;
      const [u, v] = a[1] < b[1] ? [a, b] : [b, a];
      for (let y = Math.max(0, Math.ceil(u[1])); y < v[1] && y < h; y++) rows[y].push(u[0] + (v[0] - u[0]) * (y - u[1]) / (v[1] - u[1]));
    }
    rows.forEach((l, y) => { l.sort((a, b) => a - b); for (let i = 0; i + 1 < l.length; i += 2) for (let x = Math.max(0, Math.ceil(l[i])); x <= l[i + 1] && x < w; x++) m[y * w + x] = 1; });
    return m;
  }

  /* ---------- Dall'immagine alla sagoma ---------- */
  function flood(seeds, ok, w, h) {
    const m = new Uint8Array(w * h), st = []; for (const i of seeds) if (ok(i) && !m[i]) { m[i] = 1; st.push(i); }
    while (st.length) {
      const i = st.pop(), x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < m.length && !m[j] && ok(j)) { m[j] = 1; st.push(j); }
    }
    return m;
  }
  /* Clic dell'utente, in frazioni dell'immagine: "x,y" svuota una zona, "+x,y" la riempie */
  const parseVoids = (s, plus) => String(s || '').split(';').filter(v => v && (v[0] === '+') === !!plus).map(q => q.split(',').map(Number)).filter(q => q.length === 2 && q.every(Number.isFinite));
  const tone = (img, i, inv) => img.a && img.a[i] < 128 ? 255 : inv ? 255 - img.g[i] : img.g[i];
  /* Restituisce contorno e buchi in mm, e la posizione dell'immagine sul puzzle */
  function imageShape(img, p) {
    const k = Math.max(1, Math.ceil(Math.max(img.w, img.h) / 700)), iw = Math.ceil(img.w / k), ih = Math.ceil(img.h / k), level = p.imgThr * 2.55;
    const dark = new Uint8Array(iw * ih), full = new Uint8Array(iw * ih);
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
      const i = y * img.w + x, j = Math.floor(y / k) * iw + Math.floor(x / k);
      if (tone(img, i, p.imgInv) < level) dark[j] = 1; if (img.a && img.a[i] >= 128) full[j] = 1;
    }
    const src = img.a ? full : dark; let x0 = iw, y0 = ih, x1 = -1, y1 = -1;
    for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) if (src[y * iw + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 < 0) return null;
    const M = Math.min(p.imgMargin, 0.2 * Math.min(p.w, p.h)), s = Math.min((p.w - 2 * M) / (x1 - x0 + 1), (p.h - 2 * M) / (y1 - y0 + 1)); // mm per casella
    const sg = clamp((0.25 + p.imgSmooth / 100 * 4) / s, 1.2, 40), gap = p.imgGap / 2 / s, thin = p.imgThin / 2 / s, pad = Math.ceil(M / s + 3 * sg + gap) + 5;
    const w = iw + 2 * pad, h = ih + 2 * pad, N = w * h, ink = new Uint8Array(N), body = new Uint8Array(N);
    for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) { const i = (y + pad) * w + x + pad, j = y * iw + x; ink[i] = dark[j]; body[i] = full[j]; }
    /* Sfondo: quello che si raggiunge dall'esterno. Se il contorno ha delle
       interruzioni, quelle più strette di gap contano come chiuse. */
    const solidD = distanceTo(img.a ? body : ink, w, h), sum = m => m.reduce((a, v) => a + v, 0);
    const spread = m => { const d = distanceTo(m, w, h), r = new Uint8Array(N); for (let i = 0; i < N; i++) if (d[i] <= gap + 0.5 && solidD[i] > 0) r[i] = 1; return r; };
    const behind = wide => { const out = flood([0], i => solidD[i] > (wide ? gap : 0), w, h); if (img.a) for (let i = 0; i < N; i++) if (solidD[i] > 0) out[i] = 1; return wide ? spread(out) : out; };
    const tight = behind(false), loose = gap > 0 && !img.a ? behind(true) : tight, empty = new Uint8Array(N);
    for (const [u, v] of parseVoids(p.imgVoids)) { // zone bianche chiuse indicate con un clic
      const cx = Math.round(u * iw - 0.5) + pad, cy = Math.round(v * ih - 0.5) + pad, free = i => !ink[i] && !loose[i] && solidD[i] > gap; let seed = -1, best = 2 * gap + 3;
      const R = Math.ceil(best);
      for (let y = Math.max(0, cy - R); y <= Math.min(h - 1, cy + R); y++) for (let x = Math.max(0, cx - R); x <= Math.min(w - 1, cx + R); x++) { const d = hyp(x - cx, y - cy), i = y * w + x; if (d < best && free(i)) { best = d; seed = i; } }
      if (seed < 0) continue;
      const a = flood([seed], free, w, h), b = gap > 0 ? spread(a) : a; for (let i = 0; i < N; i++) if (b[i]) empty[i] = 1;
    }
    /* Le parti più sottili di thin spariscono (righe, trattini) */
    const open = m => {
      if (thin <= 0.5) return m;
      const d = distanceTo(m.map(v => 1 - v), w, h), core = d.map(v => v > thin ? 1 : 0); if (!core.some(v => v)) return m;
      const e = distanceTo(core, w, h); return m.map((v, i) => v && e[i] <= thin + 0.5 ? 1 : 0);
    };
    const fill = back => open(back.map((v, i) => v || empty[i] ? 0 : 1)), wide = fill(loose); let solid = fill(tight);
    if (sum(solid) < 0.85 * sum(wide)) solid = wide; // contorno aperto
    else if (gap > 0) {                          // contorno chiuso: prima via le righe sottili, poi si chiudono le fessure
      const d = distanceTo(solid, w, h), e = distanceTo(d.map(v => v > gap ? 1 : 0), w, h); solid = solid.map((v, i) => v || (e[i] > gap && !empty[i]) ? 1 : 0);
    }
    const o = distanceTo(solid, w, h), n = distanceTo(solid.map(v => 1 - v), w, h), sd = new Float32Array(N);
    for (let i = 0; i < N; i++) sd[i] = o[i] > 0 ? o[i] - 0.5 : 0.5 - n[i];
    const loops = contours(blur(sd, w, h, sg), w, h, M / s).map(q => ({ q, a: area2(q) })).sort((a, b) => b.a - a.a);
    if (!loops.length || loops[0].a <= 0) return null;
    const main = loops[0], bb = bbox(main.q), S = Math.min(p.w / (bb[2] - bb[0]), p.h / (bb[3] - bb[1]));
    const trace = q => simplify(q.map(v => [(v[0] - bb[0]) * S, (v[1] - bb[1]) * S]), 0.03);
    const gone = parseVoids(p.imgVoids, true).map(([u, v]) => [u * iw - 0.5 + pad, v * ih - 0.5 + pad]), inner = loops.filter(l => l.a < 0 && -l.a * S * S > 25 && inPoly(main.q, l.q[0]));
    const isFilled = l => gone.some(q => inPoly(l.q, q)), holes = inner.filter(l => !isFilled(l)).map(l => trace(l.q).reverse()), filled = inner.filter(isFilled).map(l => trace(l.q).reverse());
    const lim = Math.max(2, thin + 1), near = o.map(v => v <= lim ? 1 : 0);
    return {
      poly: trace(main.q), holes, filled, w: (bb[2] - bb[0]) * S, h: (bb[3] - bb[1]) * S,
      parts: loops.filter(l => l !== main && l.a > main.a * 0.01 && !inPoly(main.q, l.q[0])).length,
      // centro del pixel (0,0) dell'immagine originale, e mm per pixel
      place: { s: S / k, x: (0.5 / k - 0.5 + pad - bb[0]) * S, y: (0.5 / k - 0.5 + pad - bb[1]) * S },
      keep: (x, y) => near[(Math.floor(y / k) + pad) * w + Math.floor(x / k) + pad] === 1
    };
  }
  const shapeMemo = new WeakMap();
  function cachedShape(img, p) {
    const key = [p.w, p.h, p.imgThr, p.imgInv, p.imgMargin, p.imgGap, p.imgThin, p.imgSmooth, p.imgVoids].join('|'), m = shapeMemo.get(img);
    if (m && m.key === key) return m.val;
    const val = imageShape(img, p); shapeMemo.set(img, { key, val }); return val;
  }
  /* Contorno a distanza d da una sagoma qualsiasi: le insenature strette si chiudono da sole */
  function grow(poly, d) {
    const b = bbox(poly), px = Math.max(b[2] - b[0], b[3] - b[1], 4 * d) / 600, pad = Math.ceil(d / px) + 4, w = Math.ceil((b[2] - b[0]) / px) + 2 * pad, h = Math.ceil((b[3] - b[1]) / px) + 2 * pad;
    const m = raster([poly], w, h, q => [(q[0] - b[0]) / px + pad, (q[1] - b[1]) / px + pad]);
    const l = contours(distanceTo(m, w, h), w, h, d / px).sort((a, c) => area2(c) - area2(a))[0], near = hashPolys([[...poly, poly[0]]]);
    const nearest = v => {
      let best = null, bd = Infinity;
      near.near(v, v, d + 3 * px, s => {
        const x = s.b[0] - s.a[0], y = s.b[1] - s.a[1], t = clamp(((v[0] - s.a[0]) * x + (v[1] - s.a[1]) * y) / (x * x + y * y), 0, 1), c = [s.a[0] + x * t, s.a[1] + y * t], r = dist(c, v);
        if (r < bd) { bd = r; best = c; }
      });
      return { c: best, d: bd };
    };
    /* Ogni punto va alla distanza esatta; nelle rientranze strette quelli che finirebbero
       troppo vicini all'altro lato si tolgono */
    const exact = l.map(q => { const v = [(q[0] - pad) * px + b[0], (q[1] - pad) * px + b[1]], n = nearest(v); return n.c && n.d > 1e-9 ? lerp(n.c, v, d / n.d) : v; }).filter(v => nearest(v).d > d - 0.005);
    return simplify(dropLoops(exact, 8 * px), 0.02);
  }

  /* ---------- Puzzle dentro una sagoma ----------
     Le linee dello schema scelto si ritagliano sulla sagoma; i ritagli troppo
     piccoli si uniscono al vicino togliendo il taglio che li separa. */
  function shapeCuts(p, rng, shp) {
    const { w, h, poly, holes } = shp, loops = [poly, ...holes], q0 = { ...p, w, h, radius: 0, hexEdge: 'trim', hexRegular: false };
    const inside = q => inPoly(poly, q) && !holes.some(l => inPoly(l, q)), area = Math.abs(area2(poly)) - holes.reduce((s, l) => s + Math.abs(area2(l)), 0);
    let raw, cell;
    if (p.type === 'voronoi') {
      const N = Math.max(2, p.pieces), side = Math.sqrt(area / N), pts = []; cell = area / N;
      while (pts.length < Math.max(600, N * 40)) { const q = [rng.uni(0, w), rng.uni(0, h)]; if (inside(q)) pts.push(q); }
      let sites = [];                            // miglior candidato, poi baricentri dei punti interni
      while (sites.length < N) {
        let b = null, bd = -1;
        for (let k = 0; k < 8; k++) { const q = pts[Math.floor(rng() * pts.length)]; let d = Infinity; for (const s of sites) d = Math.min(d, dist(s, q)); if (d > bd) { bd = d; b = q; } }
        sites.push([b[0] + rng.uni(-1e-3, 1e-3), b[1]]);
      }
      for (let it = 0; it < Math.round(p.regular / 10); it++) {
        const c = sites.map(() => [0, 0, 0]);
        for (const q of pts) { let b = 0, bd = Infinity; for (let i = 0; i < N; i++) { const x = q[0] - sites[i][0], y = q[1] - sites[i][1], d = x * x + y * y; if (d < bd) { bd = d; b = i; } } c[b][0] += q[0]; c[b][1] += q[1]; c[b][2]++; }
        sites = sites.map((s, i) => c[i][2] ? [c[i][0] / c[i][2], c[i][1] / c[i][2]] : s);
      }
      const t = new Mesh(), map = new Map(), sides = new Array(N).fill(0);
      voronoiCells(sites, w, h).forEach((q, c) => {
        const ids = q.map(v => t.node(v, 1e-3)).filter((v, i, l) => v !== l[(i + 1) % l.length]); sides[c] = ids.length;
        ids.forEach((a, i) => { const b = ids[(i + 1) % ids.length], k = a < b ? a + '_' + b : b + '_' + a, e = map.get(k); if (e) e.cells.push(c); else map.set(k, { a, b, cells: [c] }); });
      });
      const es = [...map.values()].filter(e => e.cells.length === 2), rim = q => q[0] < 1e-6 || q[1] < 1e-6 || q[0] > w - 1e-6 || q[1] > h - 1e-6, min = Math.max(1.2, side * 0.16);
      for (;;) {                                 // lati cortissimi: i due nodi diventano uno
        const e = es.find(e => !e.dead && e.a !== e.b && dist(t.nodes[e.a], t.nodes[e.b]) < min && !rim(t.nodes[e.a]) && !rim(t.nodes[e.b]) && e.cells.every(c => sides[c] > 3));
        if (!e) break;
        const { a, b } = e; t.nodes[a] = lerp(t.nodes[a], t.nodes[b], 0.5); e.dead = true; e.cells.forEach(c => sides[c]--);
        for (const o of es) { if (o.a === b) o.a = a; if (o.b === b) o.b = a; }
      }
      raw = es.filter(e => !e.dead && e.a !== e.b).map(e => ({ base: L(t.nodes[e.a], t.nodes[e.b]), ref: side * 0.72 }));
    } else {
      raw = (p.type === 'hex' ? genHex(q0) : genClassic(q0, rng)).mesh.edges.filter(e => e.base); cell = w * h / (p.cols * p.rows);
    }
    /* Ritaglio */
    const cuts = [], lines = hashPolys(loops.map(l => [...l, l[0]]));
    for (const e of raw) {
      const [a, b] = e.base.p, ts = [0, 1], r = [b[0] - a[0], b[1] - a[1]];
      lines.near(a, b, 0.01, o => {
        const s = [o.b[0] - o.a[0], o.b[1] - o.a[1]], den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-12) return;
        const t = ((o.a[0] - a[0]) * s[1] - (o.a[1] - a[1]) * s[0]) / den, u = ((o.a[0] - a[0]) * r[1] - (o.a[1] - a[1]) * r[0]) / den;
        if (t > 0 && t < 1 && u >= -1e-9 && u <= 1 + 1e-9) ts.push(t);
      });
      ts.sort((x, y) => x - y); let from = null, to = 0;
      const close = () => { if (from !== null) { const A0 = lerp(a, b, from), B0 = lerp(a, b, to); if (dist(A0, B0) > 1e-3) cuts.push({ base: L(A0, B0), ref: e.ref, j: e.j, flip: e.flip }); } from = null; };
      for (let i = 1; i < ts.length; i++) {
        if (ts[i] - ts[i - 1] < 1e-9) continue;
        if (inside(lerp(a, b, (ts[i] + ts[i - 1]) / 2))) { if (from === null) from = ts[i - 1]; to = ts[i]; } else close();
      }
      close();
    }
    return { cuts, cell, loops };
  }
  /* Grafo dai tagli rimasti: contorno, buchi toccati dai tagli e buchi isolati */
  function shapeMesh(cuts, loops, shp) {
    const mesh = new Mesh(), free = [], attached = []; let outline;
    cuts.forEach((c, i) => {
      if (c.off) return;
      const e = { base: c.base, ref: c.ref, src: i }; if (c.j) e.j = { ...c.j }; if (c.flip !== undefined) e.flip = c.flip;
      mesh.edge(mesh.node(c.base.p[0], 1e-3), mesh.node(c.base.p[1], 1e-3), e);
    });
    loops.forEach((poly, i) => {
      const o = new Outline('free', { poly, w: shp.w, h: shp.h, r: 0 }); o.locate([0, 0]);
      if (!i) outline = o; else if (mesh.nodes.some(q => o.locate(q).d < 2e-3)) attached.push(o); else { free.push({ c: poly[0], poly }); return; }
      const n = mesh.edges.length; addOutline(mesh, o); for (let k = n; k < mesh.edges.length; k++) mesh.edges[k].loop = i;
    });
    mesh.obstacles = free.map(h => [...h.poly, h.poly[0]]); // gli incastri devono starne lontani
    return { mesh, outline, holes: free, attached };
  }
  /* Le facce senza quelle che sono buchi della sagoma */
  const realFaces = mesh => traceFaces(mesh).filter(f => !f.edges.every(e => mesh.edges[e].loop > 0));
  /* Un taglio deve restare collegato al contorno, altrimenti un pezzo ne circonderebbe un altro */
  function connected(mesh, off) {
    const par = mesh.nodes.map((_, i) => i), f = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    for (const e of mesh.edges) if (e.loop !== undefined || !off.has(e.src)) par[f(e.a)] = f(e.b);
    const first = mesh.edges.find(e => e.loop === 0), root = f(first.a);
    return mesh.edges.every(e => e.loop !== undefined || off.has(e.src) || f(e.a) === root);
  }
  /* loose: punti interni ai pezzi da unire; altrimenti tutti quelli sotto limit */
  function mergeSmall(cuts, loops, shp, limit, loose) {
    const { mesh } = shapeMesh(cuts, loops, shp); mesh.edges.forEach(e => e.poly = e.base ? e.base.p : flatten(e.segs));
    const faces = realFaces(mesh), n = faces.length, par = faces.map((_, i) => i), f = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    const sides = new Map(); faces.forEach((c, i) => c.edges.forEach(e => { if (mesh.edges[e].base) { if (!sides.has(e)) sides.set(e, []); sides.get(e).push(i); } }));
    const area = faces.map(c => c.area), off = new Set(), stuck = new Set(), want = new Set(); let merged = 0;
    for (const [e, l] of sides) if (l.length < 2 || l[0] === l[1]) off.add(mesh.edges[e].src); // taglio che non separa niente
    if (loose) faces.forEach((c, i) => { if (loose.some(q => inPoly(c.poly, q))) want.add(i); });
    for (;;) {
      let pick = -1; for (let i = 0; i < n; i++) if (f(i) === i && !stuck.has(i) && (loose ? want.has(i) : area[i] < limit) && (pick < 0 || area[i] < area[pick])) pick = i;
      if (pick < 0) break;
      const nb = new Map();
      for (const [e, l] of sides) {
        if (l.length < 2) continue; const a = f(l[0]), b = f(l[1]); if (a === b || (a !== pick && b !== pick)) continue;
        const o = a === pick ? b : a, r = nb.get(o) || { len: 0, es: [] }; r.len += dist(...mesh.edges[e].base.p); r.es.push(mesh.edges[e].src); nb.set(o, r);
      }
      const rate = ([i, r]) => r.len / Math.sqrt(area[i] + limit + 1); // lato lungo in comune, senza creare pezzi enormi
      const best = [...nb].sort((a, b) => rate(b) - rate(a)).find(([, r]) => connected(mesh, new Set([...off, ...r.es])));
      if (!best) { stuck.add(pick); continue; }
      best[1].es.forEach(s => off.add(s)); par[pick] = best[0]; area[best[0]] += area[pick]; want.delete(pick); want.delete(best[0]); merged++;
    }
    cuts.forEach((c, i) => { if (off.has(i)) c.off = true; });
    return merged;
  }

  /* ---------- Disegno inciso ---------- */
  function imageArt(img, p, outline, shp) {
    let pl, keep = null;
    if (shp) { pl = shp.place; keep = shp.keep; }
    else {
      let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1; const level = p.imgThr * 2.55; // conta il disegno, non il bianco attorno
      for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (tone(img, y * img.w + x, p.imgInv) < level) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) return null;
      const s = Math.min(outline.w / (x1 - x0 + 1), outline.h / (y1 - y0 + 1)) * p.imgScale / 100;
      pl = { s, x: outline.w / 2 - (x0 + x1) / 2 * s, y: outline.h / 2 - (y0 + y1) / 2 * s };
    }
    let w = img.w + 2, h = img.h + 2, g = new Float32Array(w * h).fill(255);
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (!keep || keep(x, y)) g[(y + 1) * w + x + 1] = tone(img, y * img.w + x, p.imgInv);
    /* Immagini con pixel grandi: griglia più fitta, curve più lisce */
    const z = clamp(Math.ceil(pl.s / 0.3), 1, Math.max(1, Math.floor(Math.sqrt(4e6 / (img.w * img.h)))));
    if (z > 1) {
      const W = img.w * z + 2, H = img.h * z + 2, b = new Float32Array(W * H).fill(255);
      for (let y = 0; y < H - 2; y++) for (let x = 0; x < W - 2; x++) {
        const u = clamp((x + 0.5) / z + 0.5, 0, w - 1.001), v = clamp((y + 0.5) / z + 0.5, 0, h - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, c = v - j, o = j * w + i;
        b[(y + 1) * W + x + 1] = (g[o] * (1 - a) + g[o + 1] * a) * (1 - c) + (g[o + w] * (1 - a) + g[o + w + 1] * a) * c;
      }
      pl = { s: pl.s / z, x: pl.x + (0.5 / z - 0.5) * pl.s, y: pl.y + (0.5 / z - 0.5) * pl.s }; g = b; w = W; h = H;
    }
    const to = q => [(q[0] - pl.x) / pl.s + 1, (q[1] - pl.y) / pl.s + 1], mm = q => [(q[0] - 1) * pl.s + pl.x, (q[1] - 1) * pl.s + pl.y];
    const soft = blur(g, w, h, 0.6), cov = blur(raster([flatten(outline.segs, 0.02), ...(shp ? shp.holes : [])], w, h, to), w, h, 0.7);
    for (let i = 0; i < soft.length; i++) { const x = i % w, y = (i - x) / w; soft[i] = x && y && x < w - 1 && y < h - 1 ? 255 - (255 - soft[i]) * cov[i] : 255; }
    return { f: soft, w, h, to, mm, s: pl.s, level: p.imgThr * 2.55 };
  }
  /* Aree nere come curve chiuse; attorno ai numeri resta libero. piece limita a un pezzo */
  function artLoops(art, boxes, piece) {
    const { f, w, h, to, mm, level, s } = art; let a = f, aw = w, ah = h, x0 = 0, y0 = 0;
    if (piece) {
      const b = bbox(piece), u = to([b[0], b[1]]), v = to([b[2], b[3]]);
      x0 = Math.max(0, Math.floor(u[0]) - 1); y0 = Math.max(0, Math.floor(u[1]) - 1); aw = Math.min(w - 1, Math.ceil(v[0]) + 1) - x0 + 1; ah = Math.min(h - 1, Math.ceil(v[1]) + 1) - y0 + 1;
      if (aw < 3 || ah < 3) return [];
      const m = raster([piece], aw, ah, q => { const z = to(q); return [z[0] - x0, z[1] - y0]; }); a = new Float32Array(aw * ah).fill(255);
      for (let y = 1; y < ah - 1; y++) for (let x = 1; x < aw - 1; x++) if (m[y * aw + x]) a[y * aw + x] = f[(y + y0) * w + x + x0];
    } else if (boxes.length) a = f.slice();
    for (const b of boxes) {
      const u = to([b[0], b[1]]), v = to([b[2], b[3]]);
      for (let y = Math.max(0, Math.ceil(u[1]) - y0); y <= v[1] - y0 && y < ah; y++) for (let x = Math.max(0, Math.ceil(u[0]) - x0); x <= v[0] - x0 && x < aw; x++) a[y * aw + x] = 255;
    }
    return contours(a, aw, ah, level).map(l => simplify(l.map(q => mm([q[0] + x0, q[1] + y0])), Math.min(0.03, s * 0.2))).filter(l => l.length > 2 && Math.abs(area2(l)) > 0.08);
  }

  /* =================== MODELLO E FOGLIO =================== */
  const shapeTypes = ['classic', 'hex', 'voronoi'];
  function generate(p, img = null) {
    const rng = makeRng(p.seed), useImg = !!(p.imgOn && img), wantShape = useImg && p.imgUse === 'shape' && shapeTypes.includes(p.type);
    const shp = wantShape ? cachedShape(img, p) : null;
    if (shp) return generateShape(p, rng, img, shp);
    const g = { classic: genClassic, hex: genHex, circular: genCircular, celtic: genCeltic, voronoi: genVoronoi }[p.type](p, rng);
    const { mesh, outline } = g;
    if (outline.kind === 'poly') {
      outline.segs.forEach(s => mesh.edge(mesh.node(s.p[0], 1e-3), mesh.node(s.p[1], 1e-3), { kind: 'ext', segs: [s] }));
      outline.total = 0;
    } else { outline.locate([0, 0]); addOutline(mesh, outline); }
    const meanA = outline.kind === 'circle' ? Math.PI * outline.R ** 2 : outline.w * outline.h;
    const base = g.expect || mesh.edges.length / 2.2, wall = Math.min(p.wall, 0.1 * Math.sqrt(meanA / base));
    const want = p.startTabs ? addStartTabs(mesh, outline, p, g.ref || 0.8 * Math.sqrt(meanA / base), p.frame ? p.frameW - wall : Infinity) : 0;
    const { minGap } = applyTabs(mesh, p, rng, wall), border = makeBorder(mesh, outline), start = mesh.edges.filter(e => e.start && e.hold);
    return finish({ p, g, mesh, outline, border, start, want, wall, minGap, holes: g.holes || [], expect: g.expect, art: useImg ? imageArt(img, p, outline, null) : null, imageFailed: wantShape });
  }
  function generateShape(p, rng, img, shp) {
    const { cuts, cell, loops } = shapeCuts(p, rng, shp), seed = Math.floor(rng() * 1e9), limit = cell * p.imgMin / 100;
    let merged = mergeSmall(cuts, loops, shp, limit), g, minGap, wall, want = 0;
    for (let it = 0; ; it++) {                   // un pezzo rimasto senza incastri si unisce al vicino
      g = shapeMesh(cuts, loops, shp); const { mesh } = g, n = Math.max(1, mesh.edges.length - mesh.nodes.length + 1);
      wall = Math.min(p.wall, 0.1 * Math.sqrt(Math.abs(area2(shp.poly)) / n));
      const size = p.type === 'classic' ? Math.min(shp.w / p.cols, shp.h / p.rows) : 0.8 * Math.sqrt(cell);
      if (p.startTabs) want = addStartTabs(mesh, g.outline, p, Math.min(size, 0.5 * Math.min(shp.w, shp.h)), p.frame ? p.frameW - wall : Infinity);
      minGap = applyTabs(mesh, p, makeRng(seed), wall).minGap;
      if (p.tabStyle === 'none' || it > 7) break;
      for (const e of mesh.edges) e.poly = flatten(e.segs, 0.02);
      const faces = realFaces(mesh), alone = faces.filter(f => !f.edges.some(e => mesh.edges[e].hold && !mesh.edges[e].start));
      if (!alone.length || faces.length < 2) break;
      const m = mergeSmall(cuts, loops, shp, limit, alone.map(f => innerPoint(f.poly))); if (!m) break; merged += m;
    }
    return finish({ p, g, mesh: g.mesh, outline: g.outline, border: makeBorder(g.mesh, g.outline), start: g.mesh.edges.filter(e => e.start && e.hold), want, wall, minGap, holes: g.holes, attached: g.attached, expect: null, merged, shape: shp, art: p.imgArt ? imageArt(img, p, g.outline, shp) : null });
  }
  /* Un punto ben dentro un poligono */
  function innerPoint(poly) {
    const b = bbox(poly); let best = poly[0], bd = -1;
    for (let i = 1; i < 14; i++) for (let j = 1; j < 14; j++) {
      const q = [b[0] + (b[2] - b[0]) * i / 14, b[1] + (b[3] - b[1]) * j / 14]; if (!inPoly(poly, q)) continue;
      let d = Infinity; for (let k = 0; k < poly.length; k++) d = Math.min(d, ptSeg(q, poly[k], poly[(k + 1) % poly.length])); if (d > bd) { bd = d; best = q; }
    }
    return best;
  }
  /* Pezzi, colori e controlli: uguale per tutti i puzzle */
  function finish({ p, g, mesh, outline, border, start, want, wall, minGap, holes, attached = [], expect, merged = 0, shape = null, art = null, imageFailed = false }) {
    for (const e of mesh.edges) e.poly = flatten(e.segs, 0.01);
    const faces = realFaces(mesh), slits = faces.reduce((n, f) => n + f.edges.length - new Set(f.edges).size, 0), tabs = mesh.edges.filter(e => e.hold && !e.start);
    /* Colore anteprima: pezzi confinanti sempre diversi */
    const byEdge = new Map(); faces.forEach((f, i) => f.edges.forEach(e => { if (!byEdge.has(e)) byEdge.set(e, []); byEdge.get(e).push(i); }));
    faces.forEach((f, i) => {
      const no = new Set(); f.edges.forEach(e => byEdge.get(e).forEach(j => { if (j !== i && faces[j].tone !== undefined) no.add(faces[j].tone); }));
      f.tone = (i * 5 + (i >> 2)) % 7; for (let k = 0; k < 7 && no.has(f.tone); k++) f.tone = (f.tone + 1) % 7;
    });
    const keys = new Map(); let dup = 0;         // lati con stessi estremi e stesso punto medio
    for (const e of mesh.edges) {
      const len = polyLen(e.poly); let acc = 0, mid = e.poly[0];
      for (let i = 1; i < e.poly.length; i++) { const l = dist(e.poly[i - 1], e.poly[i]); if (acc + l >= len / 2) { mid = lerp(e.poly[i - 1], e.poly[i], (len / 2 - acc) / l); break; } acc += l; }
      const k = Math.min(e.a, e.b) + '_' + Math.max(e.a, e.b), l = keys.get(k) || []; if (l.some(q => dist(q, mid) < 0.05)) dup++; l.push(mid); keys.set(k, l);
    }
    const sumA = faces.reduce((s, f) => s + f.area, 0), ref = Math.abs(area2(flatten(border.segs, 0.005))) - attached.reduce((s, o) => s + Math.abs(area2(o.poly)), 0);
    for (const h of holes) if (h.poly) { const f = faces.find(f => inPoly(f.poly, h.c)); if (f) f.area -= Math.abs(area2(h.poly)); }
    return {
      p, mesh, outline, border, faces, holes, cutouts: attached.map(o => ({ c: o.poly[0], poly: o.poly })), shape, art, engrave: g.engrave || [], band: g.band, wall,
      qa: {
        crossings: countCrossings([...mesh.edges.map(e => e.poly), ...(mesh.obstacles || [])]), duplicates: dup, components: components(mesh), slits,
        areaError: Math.abs(sumA - ref) / ref, expect, merged, parts: shape ? shape.parts : 0, imageFailed,
        loose: shape && p.tabStyle !== 'none' && faces.length > 1 ? faces.filter(f => !f.edges.some(e => mesh.edges[e].hold && !mesh.edges[e].start)).length : 0, minGap,
        tabs: tabs.length, undercut: tabs.length ? Math.min(...tabs.map(e => e.hold.undercut)) : 0,
        neck: tabs.length ? Math.min(...tabs.map(e => e.hold.neck)) : 0,
        reduced: tabs.filter(e => e.s < e.s0 * 0.99).length, dropped: mesh.edges.filter(e => e.dropped && !e.start).length,
        startWanted: want, start: start.length, startUndercut: start.length ? Math.min(...start.map(e => e.hold.undercut)) : 0,
        radiusLimited: outline.kind === 'rect' && outline.r < p.radius - 1e-6 ? outline.r : null
      }
    };
  }

  /* =================== NUMERAZIONE ===================
     Cifre a tratto singolo, altezza 1, origine in alto a sinistra. */
  const PI = Math.PI;
  const GLYPH = {
    0: [.6, [[A([.3, .3], .3, PI, TAU), L([.6, .3], [.6, .7]), A([.3, .7], .3, 0, PI), L([0, .7], [0, .3])]]],
    1: [.3, [[L([0, .24], [.3, 0]), L([.3, 0], [.3, 1])]]],
    2: [.6, [[A([.3, .3], .3, PI, TAU + .6), L(polar([.3, .3], .3, .6), [0, 1]), L([0, 1], [.6, 1])]]],
    3: [.55, [[A([.3, .25], .25, -.85 * PI, PI / 2), A([.3, .75], .25, -PI / 2, .85 * PI)]]],
    4: [.6, [[L([.44, 1], [.44, 0]), L([.44, 0], [0, .68]), L([0, .68], [.6, .68])]]],
    5: [.59, [[L([.54, 0], [.1, 0]), L([.1, 0], polar([.28, .69], .31, -2.2)), A([.28, .69], .31, -2.2, 2.5)]]],
    6: [.6, [[C([.46, 0], [.18, .1], [0, .35], [0, .7]), A([.3, .7], .3, PI, TAU), A([.3, .7], .3, 0, PI)]]],
    7: [.6, [[L([0, 0], [.6, 0]), L([.6, 0], [.2, 1])]]],
    8: [.56, [[A([.28, .24], .24, PI / 2, 1.5 * PI), A([.28, .24], .24, -PI / 2, PI / 2)], [A([.28, .74], .26, -PI / 2, PI / 2), A([.28, .74], .26, PI / 2, 1.5 * PI)]]],
    9: [.6, [[C([.14, 1], [.42, .9], [.6, .65], [.6, .3]), A([.3, .3], .3, 0, PI), A([.3, .3], .3, PI, TAU)]]]
  };
  function numberShape(n) {
    const s = String(n), strokes = []; let x = 0;
    for (const ch of s) {
      const [w, ps] = GLYPH[ch]; ps.forEach(q => strokes.push(q.map(g => segMove(g, x, 0)))); x += w + .24;
    }
    const w = x - .24, rot = [...s].reverse().map(c => ({ 0: '0', 6: '9', 8: '8', 9: '6' })[c]);
    const mark = rot.every(Boolean) && rot.join('') !== s; // capovolto sarebbe un altro numero: 6 e 9
    if (mark) strokes.push([L([0, 1.22], [w, 1.22])]);
    return { strokes, w, h: mark ? 1.22 : 1 };
  }
  const segScale = (s, k) => s.t === 'A' ? A([s.c[0] * k, s.c[1] * k], s.r * k, s.a0, s.a1) : { t: s.t, p: s.p.map(q => [q[0] * k, q[1] * k]) };
  /* Numeri in ordine di lettura (per anelli nel circolare), lontani da tagli, incisioni e fori */
  function numberPieces(model) {
    const { p, faces, outline, holes } = model, side = Math.sqrt(outline.w * outline.h / faces.length);
    const info = faces.map(f => {
      let a = 0, x = 0, y = 0; const q = f.poly;
      for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const c = q[j][0] * q[i][1] - q[i][0] * q[j][1]; a += c; x += (q[j][0] + q[i][0]) * c; y += (q[j][1] + q[i][1]) * c; }
      return { f, c: [x / (3 * a), y / (3 * a)] };
    });
    const band = p.type === 'classic' ? outline.h / p.rows : p.type === 'hex' ? outline.h / (p.rows + .5) : side;
    for (const i of info) {
      if (outline.kind === 'circle') {
        const d = [i.c[0] - outline.R, i.c[1] - outline.R], r = hyp(...d), r0 = outline.R * p.hub / 100, dr = (outline.R - r0) / p.rings;
        i.row = r < r0 * .5 ? 0 : 1 + Math.floor((r - r0) / dr); i.col = (Math.atan2(d[0], -d[1]) + TAU) % TAU;
      } else { i.row = Math.floor(i.c[1] / band); i.col = i.c[0]; }
    }
    info.sort((a, b) => a.row - b.row || a.col - b.col);
    let small = 0, missing = 0; const gap = .65, boxes = [];
    info.forEach((i, k) => {
      const f = i.f, bb = bbox(f.poly), X = [];
      const put = q => { for (let z = 0; z < q.length; z++) { const u = q[z], v = q[(z + 1) % q.length], n = Math.ceil(dist(u, v) / .15); for (let j = 0; j < n; j++) X.push(lerp(u, v, j / n)); } };
      put(f.poly);
      for (const h of holes) if (inPoly(f.poly, h.c)) put(flatten(holeSegs(h, 0), .05));
      f.num = k + 1;
      const g = numberShape(f.num), hw = g.w / 2, hh = g.h / 2;
      const room = q => {                        // altezza massima delle cifre centrate in q
        if (!inPoly(f.poly, q)) return -1; let m = Infinity;
        for (const o of X) { const r = Math.max((Math.abs(o[0] - q[0]) - gap) / hw, (Math.abs(o[1] - q[1]) - gap) / hh); if (r < m) m = r; }
        return m;
      };
      let at = i.c, r = room(at);
      if (r < p.numSize) {                       // non basta il centro: cerca il punto più libero
        const st0 = Math.max(bb[2] - bb[0], bb[3] - bb[1]) / 14; let st = st0;
        for (let x = bb[0] + st / 2; x < bb[2]; x += st) for (let y = bb[1] + st / 2; y < bb[3]; y += st) { const d = room([x, y]); if (d > r) { r = d; at = [x, y]; } }
        for (let z = 0; z < 7; z++) {
          st /= 2; const o = at;
          for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const q = [o[0] + u * st, o[1] + v * st], d = room(q); if (d > r) { r = d; at = q; } }
        }
      }
      const size = Math.min(p.numSize, r);
      if (size < 1.2) { f.label = null; missing++; return; }
      if (size < p.numSize * .99) small++;
      f.label = { at, size, strokes: g.strokes.map(s => s.map(q => segMove(segScale(q, size), at[0] - hw * size, at[1] - hh * size))) };
      boxes.push([at[0] - hw * size - gap, at[1] - hh * size - gap, at[0] + hw * size + gap, at[1] + hh * size + gap]);
    });
    /* I filetti decorativi si interrompono attorno al numero */
    model.engraved = model.engrave.flatMap(s => {
      const q = flatten(s, .01), e = bbox(q), near = boxes.filter(b => b[0] < e[2] && b[2] > e[0] && b[1] < e[3] && b[3] > e[1]);
      if (!near.length) return [s];
      const out = []; let cur = [], cut = false;
      const flush = () => { if (cur.length > 1 && polyLen(cur) > 1) out.push(cur.slice(1).map((v, i) => L(cur[i], v))); cur = []; };
      const add = v => { if (near.some(b => v[0] > b[0] && v[0] < b[2] && v[1] > b[1] && v[1] < b[3])) { cut = true; flush(); } else cur.push(v); };
      q.forEach((v, i) => { if (i) { const n = Math.ceil(dist(q[i - 1], v) / .3); for (let j = 1; j <= n; j++) add(lerp(q[i - 1], v, j / n)); } else add(v); });
      flush(); return cut ? out : [s];
    });
    model.boxes = boxes; Object.assign(model.qa, { numSmall: small, numMissing: missing });
  }

  function compose(model) {
    if (model.p.numbers) numberPieces(model);
    const engrave = model.p.numbers ? model.engraved : model.engrave;
    const { p, mesh, outline, border, holes } = model, k = p.kerfOn ? p.kerf : 0, sep = p.kerfOn && p.kerfMode === 'separate';
    const M = p.frame ? p.frameW : 0, off = k / 2, SP = p.spacing, items = [], pieces = [];
    const put = (layer, segs, dx, dy, closed, o) => items.push({ layer, segs: segs.map(s => segMove(s, dx, dy)), closed, ...o });
    const bw = outline.w, bh = outline.h, o0 = M + off;
    const free = outline.kind === 'free', noRadius = outline.kind === 'poly' || free;
    /* Cornice rettangolare attorno a una figura: il raccordo non deve assottigliarla negli angoli */
    let rr = p.radius + M;
    if (free && M) for (const ok = () => outline.poly.every(q => { const x = Math.max(rr - M - Math.min(q[0], bw - q[0]), 0), y = Math.max(rr - M - Math.min(q[1], bh - q[1]), 0); return !(x && y) || rr - hyp(x, y) >= M - 1e-6; }); rr > 0 && !ok();) rr = Math.max(0, rr - 0.25);
    const outer = d => free && p.imgFrame === 'shape' ? closedSegs(grow(outline.poly, d)) : noRadius ? rectSegs(-d, -d, bw + 2 * d, bh + 2 * d, rr - M + d) : outline.offset(d);
    /* Senza cornice i tasselli sporgono dal puzzle: il foglio si allarga */
    const edge = p.frame ? (free ? outer(o0) : null) : border.offset(off), [bx0, by0, bx1, by1] = edge ? bbox(flatten(edge, 0.002)) : [0, 0, bw, bh];
    const ox = Math.max(o0, -bx0), oy = Math.max(o0, -by0);
    let W = ox + Math.max(bw + o0, bx1), H = oy + Math.max(bh + o0, by1);
    const rim = edge || outer(o0), base = (x, y) => put('EXT', rim, x + ox, y + oy, true, { role: 'base' });

    const boxes = p.numbers ? model.boxes : [], artItems = (loops, dx, dy) => loops.forEach(l => put('ART', closedSegs(l), dx, dy, true));
    if (!sep) {
      if (model.art) artItems(artLoops(model.art, boxes), ox, oy);
      engrave.forEach(s => put('ENG', s, ox, oy, false));
      if (p.numbers) model.faces.slice().sort((a, b) => a.num - b.num).forEach(f => f.label && f.label.strokes.forEach(s => put('NUM', s, ox, oy, false)));
      [...holes, ...model.cutouts].forEach(h => put('INT', holeSegs(h, off), ox, oy, true));
      orderPaths(chain(mesh, mesh.edges.filter(e => e.kind === 'int'))).forEach(c => put('INT', c.segs, ox, oy, c.closed));
      if (p.frame) { put('EXT', border.segs, ox, oy, true, { role: 'inner' }); put('EXT', rim, ox, oy, true, { role: 'outer' }); }
      else put('EXT', edge, ox, oy, true, { role: 'outer' });
      model.faces.forEach(f => pieces.push({ poly: f.poly.map(q => [q[0] + ox, q[1] + oy]), area: f.area, tone: f.tone, num: f.num, holes: holes.filter(h => inPoly(f.poly, h.c)).map(h => moveAll(holeSegs(h, 0), ox, oy)) }));
      if (p.frame && p.base) { base(W + SP, 0); W = 2 * W + SP; }
    } else {
      let y0 = 0, sheet = 0;
      if (p.frame) {
        put('EXT', border.offset(-off), ox, oy, true, { role: 'inner' }); put('EXT', rim, ox, oy, true, { role: 'outer' });
        y0 = H + SP; sheet = W;
        if (p.base) { base(W + SP, 0); sheet = 2 * W + SP; }
      }
      const d = (k - p.clearance) / 2;
      const list = model.faces.map(f => {
        const q = offsetPolygon(f.poly, d), b = bbox(q);
        return { f, q, b, w: b[2] - b[0], h: b[3] - b[1], holes: holes.filter(h => inPoly(f.poly, h.c)) };
      }).sort((a, b) => b.h - a.h);
      const tot = list.reduce((s, l) => s + (l.w + SP) * (l.h + SP), 0);
      sheet = Math.max(sheet, Math.sqrt(tot * 1.35), ...list.map(l => l.w));
      const B = model.art ? 0.6 : 0;             // margine del foglio per il disegno che sborda
      let x = 0, y = y0, row = 0, mx = p.frame ? (p.base ? 2 * W + SP : W) : 0;
      for (const l of list) {                    // disposizione a ripiani
        if (x > 0 && x + l.w > sheet) { x = 0; y += row + SP; row = 0; }
        const dx = x - l.b[0] + B, dy = y - l.b[1] + B;
        for (const s of engrave) {               // solo la parte che cade sul pezzo
          let cur = []; const flush = () => { if (cur.length > 1) put('ENG', cur.slice(1).map((q, i) => L(cur[i], q)), dx, dy, false); cur = []; };
          const bb = bbox(l.f.poly), fl = flatten(s, 0.02), fine = [];
          fl.forEach((q, i) => { if (i) { const n = Math.ceil(dist(fl[i - 1], q) / 0.5); for (let z = 1; z <= n; z++) fine.push(lerp(fl[i - 1], q, z / n)); } else fine.push(q); });
          for (const q of fine) if (q[0] > bb[0] && q[0] < bb[2] && q[1] > bb[1] && q[1] < bb[3] && inPoly(l.f.poly, q)) cur.push(q); else flush();
          flush();
        }
        // il disegno sborda di 0,3 mm oltre il taglio, così arriva fino al bordo del pezzo
        if (model.art) artItems(artLoops(model.art, boxes, offsetPolygon(l.f.poly, d + 0.3)), dx, dy);
        if (p.numbers && l.f.label) l.f.label.strokes.forEach(s => put('NUM', s, dx, dy, false));
        l.holes.forEach(h => put('INT', holeSegs(h, off), dx, dy, true));
        put('INT', closedSegs(l.q), dx, dy, true);
        pieces.push({ poly: l.q.map(q => [q[0] + dx, q[1] + dy]), area: l.f.area, tone: l.f.tone, num: l.f.num, holes: l.holes.map(h => moveAll(holeSegs(h, 0), dx, dy)) });
        x += l.w + SP; row = Math.max(row, l.h); mx = Math.max(mx, x - SP);
      }
      W = mx + 2 * B; H = y + row + 2 * B;
      model.qa.badOffsets = list.reduce((n, l) => n + countCrossings([[...l.q, l.q[0]]]), 0);
    }
    let cut = 0, eng = 0;
    for (const i of items) { i.len = polyLen(flatten(i.segs, 0.02)); if (i.layer === 'ENG' || i.layer === 'NUM') eng += i.len; else if (i.layer !== 'ART') cut += i.len; }
    const rank = { ART: 0, ENG: 1, NUM: 2, INT: 3, EXT: 4 };
    items.sort((a, b) => rank[a.layer] - rank[b.layer]);
    return { W, H, ox, oy, items, pieces, cut, eng, frame: p.frame ? { inner: noRadius ? null : outline.r, outer: noRadius ? rr : outline.r + M, circle: outline.kind === 'circle', free, follows: free && p.imgFrame === 'shape' } : null };
  }

  /* =================== CONFRONTO FRA VARIANTI ===================
     Voti in ordine di importanza, più bassi sono meglio: prima gli errori,
     poi gli avvisi, infine la tenuta. Servono i dati di compose per numeri e pezzi separati. */
  function score(model) {
    const { qa: q, p } = model, play = p.kerfOn && p.kerfMode === 'separate' ? p.clearance : p.kerf, grip = [...(q.tabs ? [q.undercut] : []), ...(q.start ? [q.startUndercut] : [])];
    const hold = grip.length ? Math.min(...grip) : 0;
    return [
      q.crossings + (q.badOffsets || 0) + q.duplicates + q.slits + (q.components !== 1) + (q.areaError > 1e-4) + !!(q.expect && q.expect !== model.faces.length) + !!q.imageFailed,
      q.loose + (q.startWanted - q.start), q.dropped + (q.numMissing || 0), +(grip.length > 0 && hold <= play), q.merged, q.reduced + (q.numSmall || 0), -Math.round(hold * 100)
    ];
  }
  const better = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };

  /* =================== ESPORTAZIONE =================== */
  const F = n => { const s = n.toFixed(4).replace(/\.?0+$/, ''); return s === '-0' ? '0' : s; };
  function pathData(it) {
    const s0 = segStart(it.segs[0]); let d = `M${F(s0[0])} ${F(s0[1])}`;
    it.segs.forEach((s, i) => {
      const e = segEnd(s);
      if (s.t === 'L') { if (!(it.closed && i === it.segs.length - 1 && dist(e, s0) < 1e-6)) d += `L${F(e[0])} ${F(e[1])}`; }
      else if (s.t === 'C') d += 'C' + s.p.slice(1).map(q => `${F(q[0])} ${F(q[1])}`).join(' ');
      else d += `A${F(s.r)} ${F(s.r)} 0 ${Math.abs(s.a1 - s.a0) > Math.PI + 1e-9 ? 1 : 0} ${s.a1 > s.a0 ? 1 : 0} ${F(e[0])} ${F(e[1])}`;
    });
    return d + (it.closed ? 'Z' : '');
  }
  const LAYERS = { ART: { name: 'DISEGNO', color: '#FF8000', aci: 30 }, ENG: { name: 'INCISIONE', color: '#000000', aci: 7 }, NUM: { name: 'NUMERAZIONE', color: '#00E000', aci: 3 }, INT: { name: 'TAGLIO_INTERNO', color: '#FF0000', aci: 1 }, EXT: { name: 'TAGLIO_ESTERNO', color: '#0000FF', aci: 5 } };

  function toSVG(doc, show = { ART: 1, ENG: 1, NUM: 1, INT: 1, EXT: 1 }, note = '', names = {}) {
    const g = Object.keys(LAYERS).map(l => {
      const it = doc.items.filter(i => i.layer === l); if (!it.length || !show[l]) return '';
      if (l === 'ART') return `  <g id="${names[l] || LAYERS[l].name}" inkscape:groupmode="layer" inkscape:label="${names[l] || LAYERS[l].name}" fill="${LAYERS[l].color}" fill-rule="evenodd" stroke="${LAYERS[l].color}" stroke-width="0.01">\n    <path d="${it.map(pathData).join('')}"/>\n  </g>\n`;
      return `  <g id="${names[l] || LAYERS[l].name}" inkscape:groupmode="layer" inkscape:label="${names[l] || LAYERS[l].name}" fill="none" stroke="${LAYERS[l].color}" stroke-width="0.01">\n` +
        it.map(i => `    <path d="${pathData(i)}"/>`).join('\n') + '\n  </g>\n';
    }).join('');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" version="1.1" width="${F(doc.W)}mm" height="${F(doc.H)}mm" viewBox="0 0 ${F(doc.W)} ${F(doc.H)}">\n` +
      (note ? `  <desc>${note.replace(/[<&>]/g, '')}</desc>\n` : '') + g + '</svg>\n';
  }
  /* DXF R12: POLYLINE, archi veri tramite bulge, Bézier in spezzate da 0,01 mm */
  function toDXF(doc, show = { ART: 1, ENG: 1, NUM: 1, INT: 1, EXT: 1 }, names = {}) {
    const o = [], w = (...a) => { for (let i = 0; i < a.length; i += 2) o.push(String(a[i]), String(a[i + 1])); };
    const Y = y => doc.H - y, n = v => v.toFixed(5), used = Object.keys(LAYERS).filter(l => l !== 'ART' || doc.items.some(i => i.layer === l));
    w(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 9, '$EXTMIN', 10, '0.0', 20, '0.0', 30, '0.0',
      9, '$EXTMAX', 10, n(doc.W), 20, n(doc.H), 30, '0.0', 0, 'ENDSEC', 0, 'SECTION', 2, 'TABLES',
      0, 'TABLE', 2, 'LTYPE', 70, 1, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, '0.0', 0, 'ENDTAB',
      0, 'TABLE', 2, 'LAYER', 70, used.length + 1, 0, 'LAYER', 2, '0', 70, 0, 62, 7, 6, 'CONTINUOUS');
    for (const l of used) w(0, 'LAYER', 2, names[l] || LAYERS[l].name, 70, 0, 62, LAYERS[l].aci, 6, 'CONTINUOUS');
    w(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
    for (const it of doc.items) {
      if (!show[it.layer]) continue;
      const ly = names[it.layer] || LAYERS[it.layer].name, v = [];
      for (const s of it.segs) {
        if (s.t === 'A') v.push([segStart(s), -Math.tan((s.a1 - s.a0) / 4)]);
        else flatten([s], 0.01).slice(0, -1).forEach(q => v.push([q, 0]));
      }
      if (!it.closed) v.push([segEnd(it.segs[it.segs.length - 1]), 0]);
      w(0, 'POLYLINE', 8, ly, 66, 1, 10, '0.0', 20, '0.0', 30, '0.0', 70, it.closed ? 1 : 0);
      for (const [q, b] of v) { w(0, 'VERTEX', 8, ly, 10, n(q[0]), 20, n(Y(q[1])), 30, '0.0'); if (b) w(42, b.toFixed(8)); }
      w(0, 'SEQEND', 8, ly);
    }
    w(0, 'ENDSEC', 0, 'EOF');
    return o.join('\r\n') + '\r\n';
  }

  return { generate, compose, score, better, imageFromRGBA, grow, toSVG, toDXF, pathData, flatten, bbox, inPoly, dist, ptSeg, offsetPolygon, area2, countCrossings, LAYERS };
})();
if (typeof module !== 'undefined') module.exports = Core;
