/* =========================================================================
   三角パズル　タイムアタック — ゲームエンジン（幾何・スナップ・正解判定）
   ・画面（DOM）には触れない純粋な計算だけを置く。Node でもテストできる。
   ・座標は「ます目 1 辺 = 1」の単位。SVG と同じく y は下向き。
   ・回転は 15° きざみの整数 k（0〜23）で持ち、cos/sin は表から引く（誤差をためない）。
     45° ＝ k 3 つ分、60° ＝ 4 つ分、90° ＝ 6 つ分。
   ========================================================================= */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZukeiEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EPS = 1e-7;
  const NROT = 24, ROT_DEG = 15;
  // k * 15° の [cos, sin]。y 下向きなので画面上は時計まわり。
  // 0・±1/2・±√2/2・±√3/2・±1 にぴったりそろえて、まわしても誤差がたまらないようにする
  const EXACT = [0, 0.5, Math.SQRT1_2, Math.sqrt(3) / 2, 1];
  const exact = v => { for (const c of EXACT) { if (Math.abs(v - c) < 1e-12) return c; if (Math.abs(v + c) < 1e-12) return -c; } return v; };
  const ROT = Array.from({ length: NROT }, (_, k) => {
    const a = k * ROT_DEG * Math.PI / 180;
    return [exact(Math.cos(a)), exact(Math.sin(a))];
  });
  const TRI_H = Math.sqrt(3) / 2; // 1辺 1 の正三角形の高さ

  /* ---------- 基本 ---------- */
  function signedArea(p) {
    let a = 0;
    for (let i = 0, n = p.length; i < n; i++) {
      const q = p[i], r = p[(i + 1) % n];
      a += q[0] * r[1] - r[0] * q[1];
    }
    return a / 2;
  }
  const area = p => Math.abs(signedArea(p));
  const orient = p => (signedArea(p) < 0 ? p.slice().reverse() : p);
  function centroid(p) {
    let cx = 0, cy = 0, a = 0;
    for (let i = 0, n = p.length; i < n; i++) {
      const q = p[i], r = p[(i + 1) % n];
      const c = q[0] * r[1] - r[0] * q[1];
      a += c; cx += (q[0] + r[0]) * c; cy += (q[1] + r[1]) * c;
    }
    a /= 2;
    return [cx / (6 * a), cy / (6 * a)];
  }
  const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const sum = arr => arr.reduce((s, v) => s + v, 0);
  function bbox(polys) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of polys) for (const [x, y] of p) {
      if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
    }
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  }
  const boxesTouch = (a, b) => a.x0 < b.x1 - EPS && b.x0 < a.x1 - EPS && a.y0 < b.y1 - EPS && b.y0 < a.y1 - EPS;

  /* ---------- 変形 ---------- */
  // world = R(k) · F(flip) · local + (x, y)。local はピースの重心を原点にした頂点列。
  function transform(local, k, flip, x, y) {
    const [c, s] = ROT[((k % NROT) + NROT) % NROT];
    return local.map(([lx, ly]) => {
      const fx = flip ? -lx : lx;
      return [c * fx - s * ly + x, s * fx + c * ly + y];
    });
  }
  function makeLocal(verts) {
    const c = centroid(verts);
    return verts.map(([x, y]) => [x - c[0], y - c[1]]);
  }

  /* ---------- 凸多角形の共通部分（Sutherland–Hodgman） ---------- */
  function clipConvex(subject, clip) {
    let out = subject;
    for (let i = 0; i < clip.length && out.length; i++) {
      const a = clip[i], b = clip[(i + 1) % clip.length];
      const inp = out; out = [];
      for (let j = 0; j < inp.length; j++) {
        const p = inp[j], q = inp[(j + 1) % inp.length];
        const cp = side(a, b, p), cq = side(a, b, q);
        const pin = cp >= -EPS, qin = cq >= -EPS;
        if (pin) out.push(p);
        if (pin !== qin) {
          const t = cp / (cp - cq);
          out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
        }
      }
    }
    return out;
  }
  function interArea(A, B) {
    const r = clipConvex(orient(A), orient(B));
    return r.length < 3 ? 0 : area(r);
  }

  /* ---------- 凹んだお題も扱うための三角形分割（耳切り） ---------- */
  // 辺の上も「内側」とみなす（対角線の上に頂点がある耳を切ると形がこわれるため）
  function pointInTriStrict(p, a, b, c) {
    return side(a, b, p) > -EPS && side(b, c, p) > -EPS && side(c, a, p) > -EPS;
  }
  function triangulate(poly) {
    let pts = orient(poly).slice();
    const tris = [];
    let guard = 0;
    while (pts.length > 3 && guard++ < 2000) {
      const n = pts.length;
      let cut = false;
      for (let i = 0; i < n; i++) {
        const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
        const cr = side(a, b, c);
        if (Math.abs(cr) < EPS) { pts.splice(i, 1); cut = true; break; } // 一直線上の点
        if (cr < 0) continue; // へこんだ角
        let ok = true;
        for (let j = 0; j < n && ok; j++) {
          const v = pts[j];
          if (v === a || v === b || v === c) continue;
          if (dist2(v, a) < EPS || dist2(v, b) < EPS || dist2(v, c) < EPS) continue;
          if (pointInTriStrict(v, a, b, c)) ok = false;
        }
        if (ok) { tris.push([a, b, c]); pts.splice(i, 1); cut = true; break; }
      }
      if (!cut) break;
    }
    if (pts.length === 3 && area(pts) > EPS) tris.push(pts);
    return tris;
  }

  /* ---------- 正解判定 ----------
     完成 ⇔ ① どのピースもお題の内側にある（ピース∩お題 の面積 = ピースの面積）
            ② どの 2 ピースも重ならない（共通部分の面積 = 0）
            ③ ピースの面積の合計 = お題の面積
            ④ お題のすべての頂点に、どれかのピースの頂点がある
     ①②③ で「お題をすき間なく・はみ出さず・重ならずにしきつめた」ことが言える。
     ④ は念のための確かめ（頂点がずれた配置を拒む）。どのピースをどこに置くかは問わないので、
     正解の並べ方がいくつあってもそのまま正解になる。 */
  function judge(targetPolys, piecePolys, targetTris) {
    const tris = targetTris || targetPolys.flatMap(triangulate);
    const tArea = sum(targetPolys.map(area));
    const tol = 1e-6 * Math.max(1, tArea);
    const pAreas = piecePolys.map(area);
    const tBoxes = tris.map(t => bbox([t]));
    const pBoxes = piecePolys.map(p => bbox([p]));
    const inAreas = piecePolys.map((p, i) =>
      sum(tris.map((t, j) => (boxesTouch(pBoxes[i], tBoxes[j]) ? interArea(p, t) : 0))));
    const inside = piecePolys.map((p, i) => Math.abs(inAreas[i] - pAreas[i]) < tol);
    const overlaps = [];
    let overlapArea = 0;
    for (let i = 0; i < piecePolys.length; i++)
      for (let j = i + 1; j < piecePolys.length; j++) {
        if (!boxesTouch(pBoxes[i], pBoxes[j])) continue;
        const a = interArea(piecePolys[i], piecePolys[j]);
        if (a > tol) { overlaps.push([i, j]); overlapArea += a; }
      }
    const areaMatch = Math.abs(sum(pAreas) - tArea) < tol;
    const pv = piecePolys.flat();
    const vertexOk = targetPolys.flat().every(v => pv.some(w => dist2(v, w) < 1e-8));
    const coverage = Math.max(0, Math.min(1, (sum(inAreas) - overlapArea) / tArea));
    return {
      complete: inside.every(Boolean) && overlaps.length === 0 && areaMatch && vertexOk,
      coverage, inside, overlaps, areaMatch, vertexOk, targetArea: tArea,
    };
  }

  /* ---------- スナップ ----------
     動かしているピースの頂点を、近くの「お題の頂点・ほかのピースの頂点・ます目の点」へ。
     点（頂点・ます目）へのすいつきは位置が 1 つに決まるので、いつも先にためす。
     近くに点がないときだけ、辺の上へすべらせる（TIER をたして後回しにする）。
     ほかのピースと重なる位置は選ばない。 */
  const TIER = 1000;
  function projectOnSeg(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L = dx * dx + dy * dy;
    if (L < EPS) return a;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L));
    return [a[0] + dx * t, a[1] + dy * t];
  }
  // 三角格子（1辺 g の正三角形をしきつめた点）で、いちばん近い点
  // 点 (a, b) の位置 ＝ ((a + b/2)·g, b·√3/2·g)
  function nearestTri(m, g) {
    const bf = m[1] / (TRI_H * g), af = m[0] / g - bf / 2;
    let best = null, bd = Infinity;
    for (const b of [Math.floor(bf), Math.ceil(bf)]) for (const a of [Math.floor(af), Math.ceil(af), Math.round(m[0] / g - b / 2)]) {
      const q = [(a + b / 2) * g, b * TRI_H * g], d = dist2(m, q);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }
  function findSnap(moving, opt) {
    const { anchors = [], edges = [], gridStep = 0, lattice = 'square', thr, isFree = () => true } = opt;
    const cands = [];
    const thr2 = thr * thr;
    for (const m of moving) {
      for (const a of anchors) {
        const d2 = dist2(m, a);
        if (d2 < thr2) cands.push({ dx: a[0] - m[0], dy: a[1] - m[1], score: Math.sqrt(d2), at: a });
      }
      if (gridStep > 0) {
        const g = lattice === 'tri' ? nearestTri(m, gridStep)
          : [Math.round(m[0] / gridStep) * gridStep, Math.round(m[1] / gridStep) * gridStep];
        const d = Math.sqrt(dist2(m, g));
        if (d < thr) cands.push({ dx: g[0] - m[0], dy: g[1] - m[1], score: d + thr * 0.35, at: g });
      }
      for (const [a, b] of edges) {
        const q = projectOnSeg(m, a, b);
        const d = Math.sqrt(dist2(m, q));
        if (d < thr * 0.7) cands.push({ dx: q[0] - m[0], dy: q[1] - m[1], score: TIER + d, at: q });
      }
    }
    // ほかのピースの頂点を、動かしているピースの辺の上へ（辺どうしをそろえる）
    for (let i = 0; i < moving.length; i++) {
      const a = moving[i], b = moving[(i + 1) % moving.length];
      for (const v of anchors) {
        const q = projectOnSeg(v, a, b);
        const d = Math.sqrt(dist2(v, q));
        if (d < thr * 0.7) cands.push({ dx: v[0] - q[0], dy: v[1] - q[1], score: TIER + d, at: v });
      }
    }
    cands.sort((p, q) => p.score - q.score);
    for (const c of cands) if (isFree(c.dx, c.dy)) return c;
    return null;
  }

  /* ---------- データの下ごしらえ ---------- */
  function samePolygon(a, b, eps = 1e-6) {
    if (a.length !== b.length) return false;
    const e2 = eps * eps;
    return a.every(v => b.some(w => dist2(v, w) < e2)) && b.every(v => a.some(w => dist2(v, w) < e2));
  }
  // 置かれた形（頂点列）から、そのピースの k・flip・位置を逆算する
  function placementFromPolygon(local, poly) {
    const c = centroid(orient(poly));
    for (let flip = 0; flip < 2; flip++)
      for (let k = 0; k < NROT; k++) {
        const w = transform(local, k, !!flip, c[0], c[1]);
        if (samePolygon(w, poly)) return { k, flip: !!flip, x: c[0], y: c[1] };
      }
    return null;
  }
  function scalePolys(polys, s) {
    return s === 1 ? polys : polys.map(p => p.map(([x, y]) => [x * s, y * s]));
  }
  function preparePieceTypes(pieceTypes) {
    const out = {};
    for (const [id, t] of Object.entries(pieceTypes)) {
      out[id] = Object.assign({}, t, { id, local: makeLocal(t.verts), area: area(t.verts) });
    }
    return out;
  }
  function preparePuzzle(raw, types) {
    const s = raw.scale || 1;
    const target = scalePolys(raw.target, s);
    const solutions = (raw.solutions || []).map(sol => sol.map(it => ({ t: it.t, p: scalePolys([it.p], s)[0] })));
    const pieces = raw.pieces || (solutions[0] || []).map(it => it.t);
    const start = raw.start ? raw.start.map(it => ({ t: it.t, p: scalePolys([it.p], s)[0] })) : null;
    for (const t of pieces) if (!types[t]) throw new Error(`${raw.id}: ピースの種類 "${t}" がありません`);
    return Object.assign({}, raw, {
      target, solutions, pieces, start,
      targetTris: target.flatMap(triangulate),
      targetArea: sum(target.map(area)),
    });
  }

  // 並べ方を区別する印（同じ種類のピースの入れかえは同じ並べ方とみなす）
  function signature(items) {
    const f = v => (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3);
    return items
      .map(it => it.t + ':' + it.p.map(([x, y]) => f(x) + ',' + f(y)).sort().join(' '))
      .sort().join('|');
  }

  /* ---------- 問題データの確かめ（テスト用） ---------- */
  function validatePuzzle(raw, types) {
    const errors = [];
    let pz;
    try { pz = preparePuzzle(raw, types); } catch (e) { return [e.message]; }
    const pieceArea = sum(pz.pieces.map(t => types[t].area));
    if (Math.abs(pieceArea - pz.targetArea) > 1e-6)
      errors.push(`${raw.id}: ピースの面積の合計 ${pieceArea} とお題の面積 ${pz.targetArea} がちがう`);
    const triArea = sum(pz.targetTris.map(area));
    if (Math.abs(triArea - pz.targetArea) > 1e-6)
      errors.push(`${raw.id}: お題の三角形分割に失敗（${triArea} ≠ ${pz.targetArea}）`);
    if (!pz.solutions.length) errors.push(`${raw.id}: 見本の正解がない`);
    const want = pz.pieces.slice().sort().join(',');
    const seen = new Set();
    pz.solutions.forEach((sol, si) => {
      const got = sol.map(it => it.t).sort().join(',');
      if (got !== want) errors.push(`${raw.id} 正解${si + 1}: ピースの組がちがう（${got}）`);
      for (const it of sol) {
        if (!placementFromPolygon(types[it.t].local, it.p))
          errors.push(`${raw.id} 正解${si + 1}: ${it.t} の形 ${JSON.stringify(it.p)} がピースと合同でない`);
      }
      const r = judge(pz.target, sol.map(it => it.p), pz.targetTris);
      if (!r.complete) errors.push(`${raw.id} 正解${si + 1}: 判定が完成にならない ${JSON.stringify({ inside: r.inside, overlaps: r.overlaps, areaMatch: r.areaMatch, vertexOk: r.vertexOk })}`);
      const sig = signature(sol);
      if (seen.has(sig)) errors.push(`${raw.id} 正解${si + 1}: ほかの正解と同じ並べ方`);
      seen.add(sig);
    });
    if (pz.start) {
      const got = pz.start.map(it => it.t).sort().join(',');
      if (got !== want) errors.push(`${raw.id} start: ピースの組がちがう`);
      for (const it of pz.start)
        if (!placementFromPolygon(types[it.t].local, it.p)) errors.push(`${raw.id} start: ${it.t} が合同でない`);
    }
    return errors;
  }

  // 頂点ごとの角度（度）と、辺の長さ（「しらべる」表示用）
  function corners(poly) {
    const p = orient(poly), n = p.length;
    return p.map((b, i) => {
      const a = p[(i + n - 1) % n], c = p[(i + 1) % n];
      const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
      const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / Math.hypot(...v1) / Math.hypot(...v2);
      return { at: b, a, c, deg: Math.round(Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI) };
    });
  }
  function edgeLengths(poly) {
    return poly.map((a, i) => {
      const b = poly[(i + 1) % poly.length];
      return { a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]) };
    });
  }

  /* ---------- 切る（STAGE 7） ----------
     格子の 点 a・b を 結ぶ 直線で、凸の 多角形を 2つに 切る。切れないとき（辺の 上など）は null */
  const r6 = v => Math.round(v * 1e6) / 1e6;
  function cleanPoly(poly) {
    let q = poly.map(([x, y]) => [r6(x), r6(y)]);
    q = q.filter((v, i) => dist2(v, q[(i + 1) % q.length]) > 1e-10);
    let changed = true;
    while (changed && q.length > 3) { // 一直線に ならんだ 頂点を 消す
      changed = false;
      for (let i = 0; i < q.length; i++) {
        const a = q[(i + q.length - 1) % q.length], b = q[i], c = q[(i + 1) % q.length];
        if (Math.abs(side(a, c, b)) < 1e-9) { q.splice(i, 1); changed = true; break; }
      }
    }
    return q;
  }
  function halfPlane(poly, a, b, sign) {
    const sd = q => sign * side(a, b, q), out = [];
    for (let i = 0; i < poly.length; i++) {
      const c = poly[i], n = poly[(i + 1) % poly.length], dc = sd(c), dn = sd(n);
      if (dc >= -1e-9) out.push(c);
      if ((dc > 1e-9 && dn < -1e-9) || (dc < -1e-9 && dn > 1e-9)) {
        const t = dc / (dc - dn);
        out.push([c[0] + (n[0] - c[0]) * t, c[1] + (n[1] - c[1]) * t]);
      }
    }
    return out;
  }
  function cutPolygon(poly, a, b) {
    if (dist2(a, b) < 1e-10) return null;
    const p1 = cleanPoly(halfPlane(poly, a, b, 1)), p2 = cleanPoly(halfPlane(poly, a, b, -1));
    if (p1.length < 3 || p2.length < 3 || area(p1) < 1e-3 || area(p2) < 1e-3) return null;
    return [p1, p2];
  }
  // 多角形の 辺の 上に ある 格子の 点（ます目 g ごと）
  function latticeOnBoundary(poly, g = 1) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const dx = (b[0] - a[0]) / g, dy = (b[1] - a[1]) / g;
      const ix = Math.round(dx), iy = Math.round(dy);
      const gcd = (m, n) => (n ? gcd(n, m % n) : m);
      const n = Math.abs(ix - dx) < 1e-6 && Math.abs(iy - dy) < 1e-6 ? gcd(Math.abs(ix), Math.abs(iy)) : 1;
      for (let t = 0; t < n; t++) out.push([r6(a[0] + (b[0] - a[0]) * t / n), r6(a[1] + (b[1] - a[1]) * t / n)]);
    }
    return out;
  }
  // 点が 多角形の 中か 辺の 上に あるか
  function pointInOrOn(p, poly) {
    const P = orient(poly);
    return P.every((a, i) => side(a, P[(i + 1) % P.length], p) >= -1e-7) || P.every((a, i) => side(a, P[(i + 1) % P.length], p) <= 1e-7);
  }

  return {
    EPS, ROT, NROT, ROT_DEG, TRI_H, nearestTri, signedArea, area, orient, centroid, bbox, transform, makeLocal,
    clipConvex, interArea, triangulate, judge, findSnap, samePolygon,
    placementFromPolygon, preparePieceTypes, preparePuzzle, signature, validatePuzzle,
    corners, edgeLengths, cutPolygon, latticeOnBoundary, pointInOrOn, cleanPoly,
  };
});
