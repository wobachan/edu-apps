/* =========================================================================
   三角パズル　タイムアタック — 画面と操作
   幾何の計算はすべて engine.js、問題は puzzles.js。ここは「見せる・さわる」だけ。
   ========================================================================= */
(function () {
  'use strict';
  const E = window.ZukeiEngine, D = window.ZUKEI_DATA;
  const TYPES = E.preparePieceTypes(D.pieceTypes);
  // 黒の上で映える あざやかな色（となりどうしが にないように ならべる）
  const PALETTE = ['#FF4D6D', '#FFD60A', '#3A86FF', '#2EE6C5', '#FF9F1C', '#9B5DE5', '#7BE07B', '#F15BB5'];
  const NS = 'http://www.w3.org/2000/svg';
  const STORE = 'sankaku-puzzle-v1';
  const $ = s => document.querySelector(s);
  const svg = $('#board');
  const L = { tray: $('#gTray'), grid: $('#gGrid'), target: $('#gTarget'), hint: $('#gHint'), pieces: $('#gPieces'), over: $('#gOver'), cutHint: $('#gCutHint'), cut: $('#gCut') };

  /* ---------- きろく ---------- */
  function loadSave() {
    try { return Object.assign({ cleared: {}, found: {}, silver: {}, hintSeen: {} }, JSON.parse(localStorage.getItem(STORE) || '{}')); }
    catch (e) { return { cleared: {}, found: {}, silver: {}, hintSeen: {} }; }
  }
  let save = loadSave();
  const writeSave = () => { try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { /* 保存できなくても遊べる */ } };

  /* ---------- 小道具 ---------- */
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rb = s => esc(s || '').replace(/\{([^|}]+)\|([^}]+)\}/g, '<ruby>$1<rt>$2</rt></ruby>');
  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  const pts = poly => poly.map(([x, y]) => `${+x.toFixed(5)},${+y.toFixed(5)}`).join(' ');
  const clear = g => { while (g.firstChild) g.removeChild(g.firstChild); };

  /* ---------- 状態 ---------- */
  const S = {
    si: 0, pi: 0, stage: null, pz: null, pieces: [], sel: null,
    hint: 0, inspect: false, done: false, layout: null, result: null, size: '',
    timer: { on: false, limit: 0, left: 0 }, booming: false,
  };
  const world = p => E.transform(TYPES[p.type].local, p.k, p.flip, p.x, p.y);
  // きろくは モードごとに 分ける（同じ形を つくる モードは 'c:' を 頭に つける）
  const isCopyMode = () => save.mode === 'copy';
  const rk = (id, copy = isCopyMode()) => (copy ? 'c:' + id : id);
  const pk = id => rk(id, !!S.copy); // 問題を 遊んでいる ときの きろくの 名前
  // クリアの しるし：かげ絵で クリア＝fit（王冠）、同じ形で クリア＝copy（ネックレス）。どちらの モードでも 両方 見せる
  // ヒントを 見て クリア＝銀（save.silver）。ヒントなしで クリアし直すと 金に 上がる
  const isSilver = key => !!(save.silver && save.silver[key]);
  const clearCls = id => [save.cleared[rk(id, false)] ? 'fit' + (isSilver(rk(id, false)) ? ' sv1' : '') : '',
    save.cleared[rk(id, true)] ? 'copy' + (isSilver(rk(id, true)) ? ' sv2' : '') : ''].join(' ').trim();

  // ステージ クリアの バッジ：かげ絵で 全部＝金の メダル（王冠）、同じ形で 全部＝ネックレスの メダル
  const stageDone = (st, copy) => st.puzzles.every(p => save.cleared[rk(p.id, copy)]);
  // 全部 ヒントなしなら 金、1問でも 銀が あれば 銀
  const stageMedal = (st, copy) => !stageDone(st, copy) ? '' : st.puzzles.some(p => isSilver(rk(p.id, copy))) ? 'silver' : 'gold';
  function badgeSVG(kind, no, medal = 'gold') {
    // 正三角形を 2まい ずらして 重ねた バッジ（上向きと 下向き）
    const fit = kind === 'fit';
    const c = [24, 25], r = 21;
    const tri = (rot) => [0, 1, 2].map(k => { const a = (rot + k * 120 - 90) * Math.PI / 180; return `${(c[0] + r * Math.cos(a)).toFixed(1)},${(c[1] + r * Math.sin(a)).toFixed(1)}`; }).join(' ');
    const gold = medal !== 'silver';
    const col = gold ? ['#FFC93C', '#FF9F1C', '#A86B00', '#7A4A00'] : ['#EEF1F5', '#B8BFCA', '#5F6774', '#2E333C'];
    let mark = '';
    if (fit) mark = `<g transform="translate(18.6,12.5) scale(.45)"><path d="M2.5 6.5l5 4.5L12 3l4.5 8 5-4.5L19.5 16h-15z" fill="${gold ? '#FFF3C4' : '#FFFFFF'}" stroke="${col[3]}" stroke-width="1.8" stroke-linejoin="round"/><rect x="4.5" y="16.3" width="15" height="2.6" rx="1" fill="${gold ? '#FFF3C4' : '#FFFFFF'}" stroke="${col[3]}" stroke-width="1.6"/></g>`;
    else {
      const beads = gold ? ['#FF5470', '#3A86FF', '#FFFFFF', '#9B5DE5'] : ['#FFFFFF', '#7C8492', '#FFFFFF', '#4A515C'];
      for (let i = 0; i < 12; i++) { const a = Math.PI * 2 * i / 12; mark += `<circle cx="${(c[0] + 10.5 * Math.cos(a)).toFixed(1)}" cy="${(c[1] + 10.5 * Math.sin(a)).toFixed(1)}" r="1.6" fill="${beads[i % 4]}"/>`; }
    }
    return `<svg class="badge" viewBox="0 0 48 50" aria-hidden="true">` +
      `<polygon points="${tri(0)}" fill="${col[0]}" stroke="${col[2]}" stroke-width="1.6" stroke-linejoin="round"/>` +
      `<polygon points="${tri(60)}" fill="${col[1]}" stroke="${col[2]}" stroke-width="1.6" stroke-linejoin="round" opacity=".92"/>` +
      mark + `<text x="24" y="${fit ? 32.5 : 30.5}" text-anchor="middle" font-size="${fit ? 12 : 14}" font-weight="900" fill="${col[3]}">${no}</text></svg>`;
  }

  const badgesHTML = st => [false, true].map(c => { const m = stageMedal(st, c); return m ? badgeSVG(c ? 'copy' : 'fit', st.id, m) : ''; }).join('');

  /* ======================= 地図 ======================= */
  function miniSVG(polys, cls) {
    const b = E.bbox(polys), pad = 0.4;
    return `<svg viewBox="${b.x0 - pad} ${b.y0 - pad} ${b.w + 2 * pad} ${b.h + 2 * pad}" preserveAspectRatio="xMidYMid meet">` +
      polys.map(p => `<polygon points="${pts(p)}" fill="${cls}"/>`).join('') + '</svg>';
  }
  // ステージの絵：見本の正解の ピースを 1まいずつ ちがう色で
  function coverSVG(pz) {
    // 答えを 見せない：かげ（影絵）に 1まいだけ はめて、のこりの 色板は まわりに ちらばらせる
    const sol = pz.solutions[0];
    if (!sol) return miniSVG(pz.target, '#323849');
    const b = E.bbox(pz.target), cx = b.x0 + b.w / 2, cy = b.y0 + b.h / 2;
    // いちばん 小さい 板だけ かげに はめる
    const ar = it => E.area(it.p);
    const keep = sol.reduce((m, it) => (ar(it) < ar(m) ? it : m), sol[0]);
    const rest = sol.filter(it => it !== keep);
    const sz = Math.max(...sol.map(it => { const q = E.bbox([it.p]); return Math.max(q.w, q.h); }));
    const rx = b.w / 2 + sz * 0.75, ry = b.h / 2 + sz * 0.45;
    let x0 = b.x0, y0 = b.y0, x1 = b.x0 + b.w, y1 = b.y0 + b.h;
    const x1g = x1, y1g = y1;
    const scat = rest.map((it, i) => {
      // 左右に 交互に おく（カードは 横長）
      const side = i % 2 ? 1 : -1, row = Math.floor(i / 2), rows = Math.ceil(rest.length / 2);
      const ang = ((row + 0.5) / rows - 0.5) * 2.0 + (side > 0 ? 0 : Math.PI);
      const tx = cx + Math.cos(ang) * rx * (side > 0 ? 1 : 1), ty = cy + Math.sin(ang) * ry;
      const c = E.centroid(E.orient(it.p)), th = ((i * 67 + 25) % 360) * Math.PI / 180;
      let P = it.p.map(([x, y]) => {
        const dx = x - c[0], dy = y - c[1];
        return [tx + dx * Math.cos(th) - dy * Math.sin(th), ty + dx * Math.sin(th) + dy * Math.cos(th)];
      });
      // かげに 重なったら 外へ ずらす
      const ux = tx - cx, uy = ty - cy, ul = Math.hypot(ux, uy) || 1, gap = 0.12;
      for (let n = 0; n < 80; n++) {
        const q = E.bbox([P]);
        if (q.x0 > x1g + gap || q.x0 + q.w < b.x0 - gap || q.y0 > y1g + gap || q.y0 + q.h < b.y0 - gap) break;
        P = P.map(([x, y]) => [x + ux / ul * 0.1, y + uy / ul * 0.1]);
      }
      for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      return P;
    });
    const pad = 0.15, poly = (P, f) => `<polygon points="${pts(P)}" fill="${f}" stroke="#171A21" stroke-width="0.05" stroke-linejoin="round"/>`;
    return `<svg viewBox="${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}" preserveAspectRatio="xMidYMid meet">` +
      pz.target.map(t => `<polygon points="${pts(t)}" fill="#323849"/>`).join('') +
      poly(keep.p, PALETTE[0]) +
      scat.map((P, i) => poly(P, PALETTE[(i + 1) % PALETTE.length])).join('') + '</svg>';
  }

  // タングラムの ステージの絵：1まいの 正方形を 切りわけた 板を 色分けして 見せる
  function artSVG(polys) {
    const b = E.bbox(polys), pad = 0.15 * Math.max(b.w, b.h);
    return `<svg viewBox="${b.x0 - pad * 3} ${b.y0 - pad} ${b.w + pad * 6} ${b.h + 2 * pad}" preserveAspectRatio="xMidYMid meet">` +
      polys.map((P, i) => `<polygon points="${pts(P)}" fill="${PALETTE[i % PALETTE.length]}" stroke="#171A21" stroke-width="${0.02 * b.w}" stroke-linejoin="round"/>`).join('') + '</svg>';
  }

  function showMap() {
    const route = $('#route');
    route.innerHTML = '';
    D.stages.forEach((st, si) => {
      const cover = st.puzzles.find(p => p.id === st.cover) || st.puzzles[0];
      const pz = E.preparePuzzle(cover, TYPES);
      const b = document.createElement('button');
      b.className = 'stagecard';
      const art = st.coverArt ? artSVG(E.preparePuzzle({ id: 'art', target: [[[0, 0], [1, 0], [0, 1]]], scale: st.coverArt.scale, solutions: [st.coverArt.pieces] }, TYPES).solutions[0].map(it => it.p)) : coverSVG(pz);
      b.innerHTML = `<div class="notop"><div class="no">STAGE ${st.id}</div><div class="badges">${badgesHTML(st)}</div></div><h2>${rb(st.title)}</h2>${art}` + // せつめい文は 出さない
        `<div class="dots">${st.puzzles.map(p => `<i class="${clearCls(p.id)}"></i>`).join('')}</div>`;
      b.onclick = () => {
        // れんしゅうは「練習」ボタンを えらんだ ときだけ（はじめてでも 自動では 出さない）
        openStage(si);
      };
      route.appendChild(b);
    });
    // 自由に 作る は、モードの 切りかえの 右の ボタン（#bFree）から
    document.querySelectorAll('#modeSw button').forEach(b => b.classList.toggle('on', (b.dataset.mode === 'copy') === isCopyMode()));
    $('#map').classList.add('on');
    $('#play').classList.remove('on');
    $('#howto').classList.remove('on');
    $('#clear').classList.remove('on'); // 「できた！」の 窓も 閉じる
  }
  // 自由に 作る カードの 絵：いろいろな 色の 三角で 作った 小さな 家と 木
  function freeCoverSVG() {
    const P = [
      [[0, 2], [1, 1], [2, 2]], [[0, 2], [2, 2], [0, 3]], [[2, 2], [2, 3], [0, 3]],
      [[0.5, 1.5], [0.5, 0.7], [1, 1]], [[3, 1], [4, 0], [5, 1]], [[3, 2], [4, 1], [5, 2]],
      [[3.6, 2], [4.4, 2], [4.4, 3], [3.6, 3]], [[5.4, 0.4], [6.2, 0.4], [5.8, 0]],
    ];
    return `<svg viewBox="-0.6 -0.5 7.4 4" preserveAspectRatio="xMidYMid meet">` +
      P.map((q, i) => `<polygon points="${pts(q)}" fill="${PALETTE[i % PALETTE.length]}" stroke="#171A21" stroke-width="0.05" stroke-linejoin="round"/>`).join('') + '</svg>';
  }
  let pendingStage = null;
  function openStage(si) {
    const st = D.stages[si], first = st.puzzles.findIndex(p => !save.cleared[rk(p.id)]);
    openPuzzle(si, first < 0 ? 0 : first);
  }
  const stageAt = si => (si < 0 ? D.tutorial : D.stages[si]);

  /* ======================= 問題をひらく ======================= */
  // opt.free: 時間を計らない（「べつの ならべかた」をさがすとき）
  // opt.keepTime: のこり時間を そのまま（やりなおし）
  function openPuzzle(si, pi, opt = {}) {
    const keep = opt.keepTime && S.si === si && S.pi === pi;
    S.si = si; S.pi = pi;
    S.free = null;
    $('#play').classList.remove('freeplay');
    S.booming = false;
    // 問題ごとの opt（rotStep・grid など）は ステージの 設定より 先に 使う
    S.stage = Object.assign({}, stageAt(si), stageAt(si).puzzles[pi].opt || {});
    S.pz = E.preparePuzzle(S.stage.puzzles[pi], TYPES);
    // 同じ形を つくる：見本（左）の 右に、同じ 向きで 作る。ます目と そろうよう ずらす はばを ます目の 倍数に
    S.copy = null;
    if (isCopyMode() && !S.stage.tutorial && !S.pz.goal) { // かげ絵の ない 問題（goal）は 見本も 出さない
      const tb = E.bbox(S.pz.target), gs = gridStep();
      let dx = tb.w + 1.5;
      if (gs) dx = Math.ceil(dx / gs - 1e-9) * gs;
      S.copy = { dx };
    }
    $('#play').classList.toggle('copymode', !!S.copy);
    S.sel = null; S.done = false;
    S.hint = save.hintSeen && save.hintSeen[pk(S.pz.id)] ? 1 : 0; // 見た ヒントは クリアするまで 覚えて おく（やり直しで 0に しない）
    svg.classList.remove('done');
    $('#map').classList.remove('on');
    $('#play').classList.add('on');
    $('#clear').classList.remove('on');
    $('#stageNo').innerHTML = S.stage.tutorial ? 'TUTORIAL' : `STAGE ${S.stage.id}` + (S.copy ? `<span class="modetag">${rb('{同|おな}じ {形|かたち}')}</span>` : '');
    $('#stageTitle').innerHTML = rb(S.stage.title);
    $('#pTitle').innerHTML = rb(S.stage.tutorial ? S.pz.title : `${S.pz.id}　${S.pz.title}`);
    $('#pDesc').innerHTML = ''; // 問題の 説明は 出さない（答えの 手がかりに なるため）
    renderChips();
    updateTools();
    const meter = $('#meter');
    meter.style.transition = 'none'; meter.style.width = '0';
    void meter.offsetWidth; meter.style.transition = '';
    buildPieces();
    updateTools(); // 切る・もどすの ボタンを 新しい 問題に あわせる
    layout(true);
    updateHelp();
    if (!keep) startTimer(!opt.free && !S.stage.tutorial); // れんしゅうは 時間を 計らない
    guideKey = '';
  }

  /* ======================= 自由に 作る =======================
     おきばの 板（palette）は 出しても へらない。さわると 同じ 板が 1まい 出てくる。
     おきばに もどした 板は 消える。作った 形は「残す」で 作品に なる。 */
  function openFree(setIdx, work) {
    const fs = D.free.sets[setIdx];
    S.si = -2; S.pi = setIdx; S.booming = false;
    S.stage = Object.assign({ id: 'free', title: D.free.title, puzzles: [], shuffle: false }, fs);
    const [bw, bh] = fs.board;
    S.free = { set: setIdx, board: { x0: 0, y0: 0, x1: bw, y1: bh, w: bw, h: bh }, workId: work ? work.id : null, nextI: 0, color: 0 };
    S.pz = { id: 'free', title: fs.title, desc: '', target: [], pieces: fs.pieces, solutions: [], unique: true };
    S.sel = null; S.hint = 0; S.done = false; S.result = null; S.group = null; S.copy = null;
    $('#play').classList.remove('copymode');
    save.freeSet = setIdx; writeSave();
    svg.classList.remove('done');
    $('#map').classList.remove('on');
    $('#play').classList.add('on', 'freeplay');
    $('#clear').classList.remove('on');
    $('#stageNo').textContent = 'FREE';
    $('#stageTitle').innerHTML = rb(D.free.title);
    $('#pTitle').innerHTML = rb(fs.title);
    $('#pDesc').innerHTML = '';
    // おきばの 板（1しゅるい 1まい）。fixed の 組（タングラム）は きまった 板を 1まいずつ だけ
    S.pieces = fs.pieces.map(type => ({ i: S.free.nextI++, type, k: 0, flip: false, x: 0, y: 0, deg: 0, sx: 1,
      color: PALETTE[S.free.nextI % PALETTE.length], inTray: true, palette: !fs.fixed }));
    // 作品を ひらいたときは、その 板を ならべる
    if (work) for (const it of work.pieces) {
      if (!TYPES[it.t]) continue;
      if (fs.fixed) {
        const q = S.pieces.find(o => o.inTray && o.type === it.t);
        if (q) Object.assign(q, { k: it.k, flip: !!it.f, x: it.x, y: it.y, deg: it.k * E.ROT_DEG, sx: it.f ? -1 : 1, color: it.c || q.color, inTray: false });
        continue;
      }
      S.pieces.push({ i: S.free.nextI++, type: it.t, k: it.k, flip: !!it.f, x: it.x, y: it.y, deg: it.k * E.ROT_DEG, sx: it.f ? -1 : 1,
        color: it.c || PALETTE[0], inTray: false });
    }
    S.free.color = S.pieces.length;
    renderChips();
    updateTools();
    layout(true);
    updateHelp();
    startTimer(false);
    guideKey = '';
  }
  // おきばの 板から 新しい 板を 1まい 出す
  function spawnFrom(src) {
    const q = { i: S.free.nextI++, type: src.type, k: src.k, flip: src.flip, x: src.x, y: src.y, deg: src.deg, sx: src.sx,
      color: PALETTE[S.free.color++ % PALETTE.length], inTray: false };
    S.pieces.push(q);
    makePieceEl(q);
    return q;
  }
  // 板が 出て いるか（fixed の 組は おきばに ある 板を 数えない）
  const placedPieces = () => S.pieces.filter(p => !p.palette && !(S.stage.fixed && p.inTray));
  function removePiece(p) {
    if (!p || p.palette) return;
    if (S.stage.fixed) { // きまった 板は 消さずに おきばへ もどす
      Object.assign(p, { k: 0, flip: false, deg: 0, sx: 1, inTray: true });
      select(null); layout(false); updateTools();
      return;
    }
    if (S.sel === p) select(null);
    S.pieces.splice(S.pieces.indexOf(p), 1);
    const g = p.g;
    g.style.transition = 'opacity .18s'; g.style.opacity = '0';
    setTimeout(() => g.remove(), 200);
    updateTools();
  }
  function workPolys(w) {
    return w.pieces.filter(it => TYPES[it.t]).map(it => ({ c: it.c, p: E.transform(TYPES[it.t].local, it.k, !!it.f, it.x, it.y) }));
  }
  function workSVG(w) {
    const ps = workPolys(w);
    if (!ps.length) return '';
    const b = E.bbox(ps.map(o => o.p)), pad = 0.25;
    return `<svg viewBox="${b.x0 - pad} ${b.y0 - pad} ${b.w + 2 * pad} ${b.h + 2 * pad}" preserveAspectRatio="xMidYMid meet">` +
      ps.map(o => `<polygon points="${pts(o.p)}" fill="${o.c}" stroke="#14161C" stroke-width="0.05" stroke-linejoin="round"/>`).join('') + '</svg>';
  }
  /* ---------- 作品の ダウンロード（JPEG・PDF。ライブラリなしで 作る） ---------- */
  function workCanvas(w) {
    const ps = workPolys(w);
    const W = 1600, H = 1131; // A4 よこと 同じ 比
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    if (!ps.length) return cv;
    const b = E.bbox(ps.map(o => o.p)), m = 120;
    const sc = Math.min((W - 2 * m) / b.w, (H - 2 * m) / b.h);
    const ox = (W - b.w * sc) / 2 - b.x0 * sc, oy = (H - b.h * sc) / 2 - b.y0 * sc;
    g.lineJoin = 'round'; g.lineWidth = Math.max(3, sc * 0.04); g.strokeStyle = '#14161C';
    ps.forEach(o => {
      g.beginPath();
      o.p.forEach(([x, y], i) => (i ? g.lineTo : g.moveTo).call(g, ox + x * sc, oy + y * sc));
      g.closePath(); g.fillStyle = o.c; g.fill(); g.stroke();
    });
    return cv;
  }
  function workName(w, ext) {
    const d = new Date(w.at || Date.now()), z = n => String(n).padStart(2, '0');
    return `さくひん_${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}.${ext}`;
  }
  function downloadBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function jpegBytes(cv) {
    const bin = atob(cv.toDataURL('image/jpeg', 0.92).split(',')[1]);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function downloadJPEG(w) {
    downloadBlob(new Blob([jpegBytes(workCanvas(w))], { type: 'image/jpeg' }), workName(w, 'jpg'));
  }
  // A4 よこ 1ページに JPEG を 1まい はる だけの PDF
  function downloadPDF(w) {
    const cv = workCanvas(w), img = jpegBytes(cv);
    const PW = 842, PH = 595, m = 28;
    const sc = Math.min((PW - 2 * m) / cv.width, (PH - 2 * m) / cv.height);
    const iw = +(cv.width * sc).toFixed(2), ih = +(cv.height * sc).toFixed(2);
    const ix = +((PW - iw) / 2).toFixed(2), iy = +((PH - ih) / 2).toFixed(2);
    const content = `q ${iw} 0 0 ${ih} ${ix} ${iy} cm /Im0 Do Q`;
    const enc = t => new TextEncoder().encode(t);
    const parts = [], offs = [];
    let len = 0;
    const push = u => { parts.push(u); len += u.length; };
    push(enc('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'));
    const obj = (n, head, stream) => {
      offs[n] = len;
      if (stream) { push(enc(`${n} 0 obj\n${head}\nstream\n`)); push(stream); push(enc('\nendstream\nendobj\n')); }
      else push(enc(`${n} 0 obj\n${head}\nendobj\n`));
    };
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
    obj(4, `<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>`, img);
    const cs = enc(content);
    obj(5, `<< /Length ${cs.length} >>`, cs);
    const xref = len;
    let x = 'xref\n0 6\n0000000000 65535 f \n';
    for (let n = 1; n <= 5; n++) x += String(offs[n]).padStart(10, '0') + ' 00000 n \n';
    push(enc(x + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
    downloadBlob(new Blob(parts, { type: 'application/pdf' }), workName(w, 'pdf'));
  }
  function saveWork() {
    const ps = placedPieces();
    if (!ps.length) return;
    save.works = save.works || [];
    const w = {
      id: S.free.workId || Date.now().toString(36), set: D.free.sets[S.free.set].key, at: Date.now(),
      pieces: ps.map(p => ({ t: p.type, k: p.k, f: p.flip ? 1 : 0, x: +p.x.toFixed(5), y: +p.y.toFixed(5), c: p.color })),
    };
    const i = save.works.findIndex(o => o.id === w.id);
    if (i >= 0) save.works.splice(i, 1);
    save.works.unshift(w);
    save.works = save.works.slice(0, 60);
    S.free.workId = w.id;
    writeSave();
    updateTools();
    toast('{残|のこ}したよ');
    if (ac) triangleBell(ac.currentTime + 0.01, 0.08);
  }
  let toastT = 0;
  function toast(text) {
    const t = $('#toast');
    t.innerHTML = rb(text);
    t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('on'), 1300);
  }
  function showWorks() {
    const list = save.works || [];
    const g = $('#worksGrid');
    g.innerHTML = '';
    list.forEach(w => {
      const si = D.free.sets.findIndex(s => s.key === w.set);
      const d = document.createElement('div');
      d.className = 'work';
      d.innerHTML = `<button class="wopen">${workSVG(w)}</button><button class="wdel" title="消す">×</button>` +
        `<div class="wdl"><button class="wpdf">PDFで ダウンロード</button><button class="wjpg">JPEGで ダウンロード</button></div>`;
      d.querySelector('.wpdf').onclick = () => downloadPDF(w);
      d.querySelector('.wjpg').onclick = () => downloadJPEG(w);
      d.querySelector('.wopen').onclick = () => { $('#works').classList.remove('on'); openFree(si < 0 ? 0 : si, w); };
      d.querySelector('.wdel').onclick = () => {
        if (!confirm('この さくひんを けしますか？')) return;
        save.works = save.works.filter(o => o.id !== w.id);
        if (S.free && S.free.workId === w.id) S.free.workId = null;
        writeSave(); showWorks(); updateTools();
      };
      g.appendChild(d);
    });
    $('#worksEmpty').style.display = list.length ? 'none' : '';
    $('#works').classList.add('on');
  }

  /* ======================= 制限時間 ======================= */
  // 問題に time（秒）があればそれを、なければ ピースの数から決める
  const timeLimit = pz => pz.time || 20 + 10 * pz.pieces.length;
  function startTimer(on) {
    const limit = timeLimit(S.pz);
    S.timer = { on, limit, left: limit };
    $('#timer').classList.toggle('off', !on);
    drawTimer();
    if (on) say('Start!'); // 時間を 計る 問題の はじめに 英語で
  }
  function drawTimer() {
    const t = S.timer;
    $('#tNum').textContent = Math.ceil(Math.max(0, t.left));
    $('#tBar').style.width = (100 * Math.max(0, t.left) / t.limit).toFixed(2) + '%';
    $('#timer').classList.toggle('low', t.on && t.left <= 10);
  }
  // 地図・できた画面・ほかのタブを見ているあいだは止める
  const timerRunning = () => S.timer.on && !S.done && !S.booming && $('#play').classList.contains('on') &&
    !$('#clear').classList.contains('on') && !document.hidden;
  let lastT = performance.now();
  function tick(now) {
    const dt = Math.min(0.25, (now - lastT) / 1000);
    lastT = now;
    if (timerRunning()) {
      const prev = S.timer.left;
      S.timer.left -= dt;
      drawTimer();
      timeSounds(prev, S.timer.left);
      if (S.timer.left <= 0) boom();
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  /* ---------- 音 ----------
     ・のこり 10秒から、時計の「チチチチ」（1秒に 4回）
     ・のこり 30秒・20秒・10秒で、英語の声（"Thirty seconds left" など）
     ブラウザは さわる前に音を出せないので、はじめて さわったときに 音の じゅんびをする */
  const TICK_FROM = 10, CALLS = [30, 20, 10];
  const WORDS = { 30: 'Thirty seconds left!', 20: 'Twenty seconds left!', 10: 'Ten seconds left!' };
  let ac = null;
  function unlockAudio() {
    if (!ac) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ac = new AC(); }
    if (ac && ac.state === 'suspended') ac.resume();
  }
  ['pointerdown', 'keydown'].forEach(t => window.addEventListener(t, unlockAudio, { capture: true }));
  function tickSound(n) {
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
    o.type = 'square';
    o.frequency.value = n % 2 ? 3200 : 3800;      // チ・チと 高さを 少し かえる
    f.type = 'highpass'; f.frequency.value = 2000;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    o.connect(f); f.connect(g); g.connect(ac.destination);
    o.start(t); o.stop(t + 0.05);
  }
  let enVoice = null;
  function pickVoice() {
    const vs = window.speechSynthesis ? speechSynthesis.getVoices() : [];
    enVoice = vs.find(v => /^en[-_]US/i.test(v.lang) && /Google|Natural|Aria|Jenny|Samantha/i.test(v.name)) ||
      vs.find(v => /^en[-_]US/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null;
  }
  if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  function say(text) {
    if (!window.speechSynthesis) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US'; u.rate = 1.05; u.pitch = 1.05; u.volume = 1;
    if (enVoice) u.voice = enVoice;
    speechSynthesis.speak(u);
  }
  const hush = () => { if (window.speechSynthesis) speechSynthesis.cancel(); };

  /* タイトルの「Time attack!」と 3びょうの BGM
     ・ブラウザは さわる前に 音を 出せないので、タイトル画面で はじめて さわったときに 1回だけ ならす
     ・さわって ほかの 画面に うつったときは ならさない */
  let introDone = false;
  function introBGM() {
    // できたときの音楽と 同じ シンセの 和音（brass）で、B♭ → E♭ → F → B♭ と すすむ 3びょう
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime + 0.05, v = 0.04;
    const Bb = [46, 58, 65, 70], Eb = [51, 63, 67, 70, 75], F = [53, 65, 69, 72], BbTop = [46, 58, 62, 65, 70, 74];
    brass(t, Bb, 0.16, v);           // ジャッ
    brass(t + 0.19, Bb, 0.16, v);    // ジャッ
    brass(t + 0.38, Eb, 0.5, v);     // ジャーン
    brass(t + 0.94, Eb, 0.16, v);    // ジャッ
    brass(t + 1.13, F, 0.16, v);     // ジャッ
    brass(t + 1.31, F, 0.5, v);      // ジャーン
    brass(t + 1.88, F, 0.16, v);     // ジャッ
    brass(t + 2.06, F, 0.13, v);     // ジャッ
    brass(t + 2.25, BbTop, 0.75, v); // ジャーーン（ここで 3びょう）
    triangleBell(t + 2.25, 0.05, [86, 89, 94]); // B♭ の和音の レ・ファ・シ♭
  }
  // ステージクリアの 短い 音楽：タタタ・ターン → E♭ → F → B♭（約2びょう）
  function stageClearMusic(delay = 0) {
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime + 0.05 + delay, v = 0.045;
    const Bb = [46, 58, 65, 70, 74], Eb = [51, 63, 67, 70, 75], F = [53, 65, 69, 72, 77], BbTop = [46, 58, 65, 70, 74, 77];
    brass(t, F, 0.11, v); brass(t + 0.14, F, 0.11, v); brass(t + 0.28, F, 0.11, v); // タタタ
    brass(t + 0.42, Bb, 0.4, v);                                                 // ターン
    brass(t + 0.9, Eb, 0.22, v); brass(t + 1.15, F, 0.22, v);                   // タン・タン
    brass(t + 1.4, BbTop, 0.9, v);                                               // ジャーン
    triangleBell(t + 1.4, 0.05, [86, 89, 94]);
  }
  // 全ステージクリアの 音楽：同じ シンセの 和音で、B♭ → G♭ → A♭ → B♭ と 上がっていく 約5びょうの ファンファーレ
  function allClearMusic(delay = 0) {
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime + 0.05 + delay, v = 0.045;
    const Bb = [46, 58, 65, 70, 74], Gb = [42, 54, 61, 66, 70], Ab = [44, 56, 63, 68, 72], Eb = [51, 63, 67, 70, 75], F = [53, 65, 69, 72, 77];
    const BbTop = [46, 58, 65, 70, 74, 77, 82];
    brass(t, Bb, 0.12, v); brass(t + 0.15, Bb, 0.12, v); brass(t + 0.3, Bb, 0.12, v); // タタタ
    brass(t + 0.45, Bb, 0.55, v);                                                   // ターン
    brass(t + 1.05, Gb, 0.42, v);                                                   // ター
    brass(t + 1.5, Ab, 0.42, v);                                                    // ター
    brass(t + 1.95, Bb, 0.2, v); brass(t + 2.2, Ab, 0.15, v); brass(t + 2.4, Bb, 0.7, v); // タ・タ・ターン
    brass(t + 3.15, Eb, 0.25, v); brass(t + 3.45, F, 0.25, v);                     // タン・タン
    brass(t + 3.75, BbTop, 1.4, v * 1.1);                                           // ジャーーン
    triangleBell(t + 3.75, 0.06, [86, 89, 94]);
    triangleBell(t + 4.25, 0.045, [89, 94, 98]);
  }
  function playIntro() {
    if (introDone || !$('#map').classList.contains('on')) return;
    introDone = true;
    say('Time attack!');
    introBGM();
  }
  // さわった あとで 画面が かわっていないか みてから ならす
  ['pointerup', 'keyup'].forEach(t => window.addEventListener(t, () => setTimeout(playIntro, 0), { capture: true }));

  /* できたときの音楽「パッ・パ・パーン」
     ・金管ふうの和音を 3回（みじかい・みじかい・すこし ながい）。B♭ → E♭（メジャーの和音）の 明るい ひびき
     ・さいごに 楽器の「トライアングル」の チーン（三角パズルなので）
     ほかのゲームと かぶらないよう、音は ここで 作っている（音の ファイルは 使わない） */
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  function brass(t, notes, dur, vol) {
    const out = ac.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    out.gain.setValueAtTime(vol, t + dur * 0.6);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 3;
    lp.frequency.setValueAtTime(700, t);
    lp.frequency.exponentialRampToValueAtTime(4200, t + 0.06);
    lp.frequency.exponentialRampToValueAtTime(1600, t + dur);
    lp.connect(out); out.connect(ac.destination);
    for (const m of notes) for (const det of [-7, 7]) {
      const o = ac.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(t + dur + 0.05);
    }
  }
  function triangleBell(t, vol, ms = [91, 94, 99]) {
    // 和音に とけこむよう、E♭ の和音の G・B♭・E♭ の 高い音で 鳴らす（にごらないように）
    for (const [f, a, d] of [[hz(ms[0]), 1, 0.7], [hz(ms[1]), 0.45, 0.5], [hz(ms[2]), 0.25, 0.35]]) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * a, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(ac.destination);
      o.start(t); o.stop(t + d + 0.05);
    }
  }
  /* 時間切れの「ドーン」（シンセサイザー）
     ・低い音が ドンと 落ちる（150Hz → 38Hz）
     ・ノイズを ザーッと 散らす（高い音から 低い音へ フィルターを 下げる）
     ・最初の 一瞬だけ 明るい「パチッ」で はじける感じを出す */
  // ぱたり（板が たおれる 小さな 音）
  function pata() {
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime + 0.005;
    const len = Math.floor(ac.sampleRate * 0.08), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const n = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    n.buffer = buf; fl.type = 'lowpass'; fl.frequency.value = 1400; g.gain.value = 0.35;
    n.connect(fl); fl.connect(g); g.connect(ac.destination);
    n.start(t);
  }
  // 切る 音：みじかい「チョキ」
  function cutSound() {
    if (!ac || ac.state !== 'running') return;
    [0, 0.07].forEach((dt, n) => {
      const t = ac.currentTime + 0.005 + dt;
      const len = Math.floor(ac.sampleRate * 0.035), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
      const src = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = buf; fl.type = 'highpass'; fl.frequency.value = n ? 2600 : 3400; g.gain.value = 0.3;
      src.connect(fl); fl.connect(g); g.connect(ac.destination);
      src.start(t);
    });
  }
  // 時間切れの 音：やわらかい 下がる 2音（ばくはつの 音は 使わない）
  function boomSound() {
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime + 0.01;
    [[79, 0], [72, 0.28]].forEach(([m, dt]) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle';
      o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.exponentialRampToValueAtTime(0.18, t + dt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.7);
      o.connect(g); g.connect(ac.destination);
      o.start(t + dt); o.stop(t + dt + 0.75);
    });
  }


  function fanfare() {
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime + 0.05;
    const bb = [46, 58, 65, 70];               // B♭ の和音から レを ぬいた 形：低い B♭・B♭・ファ・B♭（パッ・パ）
    const eb = [51, 63, 67, 70, 75];           // E♭：低い E♭・E♭・G・B♭・高い E♭（パーン）
    brass(t, bb, 0.1, 0.05);
    brass(t + 0.13, bb, 0.09, 0.05);
    brass(t + 0.26, eb, 0.65, 0.05);
    triangleBell(t + 0.26, 0.07);
  }
  function timeSounds(prev, left) {
    // 30・20・10 秒を またいだ ときだけ 言う（はじめから その秒数より 短い問題では 言わない）
    for (const c of CALLS) if (prev > c && left <= c && S.timer.limit > c) say(WORDS[c]);
    if (left <= TICK_FROM && left > 0 && Math.floor(prev * 4) !== Math.floor(left * 4)) tickSound(Math.floor(left * 4));
  }

  // 時間切れ：TIME UP の 文字。板が 少しだけ ばらばらに なって、はじめから
  function boom() {
    if (S.cutMode) setCutMode(false);
    S.booming = true;
    hush();
    boomSound();
    S.timer.left = 0; drawTimer();
    if (drag) { drag.p.g.classList.remove('drag'); drag = null; }
    hideGhost();
    select(null);
    clear(L.hint);
    const tb = E.bbox(S.pz.target), c = [(tb.x0 + tb.x1) / 2, (tb.y0 + tb.y1) / 2];
    const vb = S.layout.vb, reach = Math.max(vb.x1 - vb.x0, vb.y1 - vb.y0);
    // 文字（波紋や ゆれは 出さない）
    // 文字は 画面の ばん全体の まん中に、はばに おさまる 大きさで
    const tc = [(vb.x0 + vb.x1) / 2, (vb.y0 + vb.y1) / 2];
    const txt = el('text', { x: tc[0], y: tc[1], class: 'boomtxt', 'font-size': Math.min((vb.x1 - vb.x0) * 0.12, (vb.y1 - vb.y0) * 0.22) }, L.over);
    txt.textContent = 'TIME UP';
    say('Time up!');
    txt.animate([{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1.15)', opacity: 1, offset: 0.25 }, { transform: 'scale(1)', opacity: 1, offset: 0.7 }, { opacity: 0 }],
      { duration: 1800, easing: 'ease-out', fill: 'forwards' });
    txt.style.transformOrigin = `${tc[0]}px ${tc[1]}px`; txt.style.transformBox = 'view-box';
    // 板の うごき：ぜんぶ ぶるぶる ふるえて 少し ずれる → 風で 1まいは ひっくり返り、2まいは めくれて くるくる まわって ぱたりと たおれる
    const D = 3000, wind = Math.random() < 0.5 ? -1 : 1, R = (a, b) => a + Math.random() * (b - a);
    const order = S.pieces.map((p, i) => i).sort(() => Math.random() - 0.5);
    const role = {};
    if (order.length >= 3) { role[order[0]] = 'flip'; role[order[1]] = 'spin'; role[order[2]] = 'spin'; }
    else if (order.length === 2) { role[order[0]] = 'flip'; role[order[1]] = 'spin'; }
    else if (order.length === 1) role[order[0]] = 'spin';
    // とぶ板は ほかの 板の 上に 重なるように、いちばん 前に 出す（ひっくり返る板 → まわる板の 順）
    ['flip', 'spin'].forEach(rr => S.pieces.forEach((p, i) => { if (role[i] === rr && p.g.parentNode) p.g.parentNode.appendChild(p.g); }));
    let spinNo = 0;
    S.pieces.forEach((p, i) => {
      const cw = E.centroid(E.orient(world(p)));
      // o: dx,dy＝ずれ a＝まわる角 kx,ky＝のび（kx が −1 で うら返し）
      const T = o => `translate(${o.dx}px,${o.dy}px) translate(${cw[0]}px,${cw[1]}px) rotate(${o.a}deg) scale(${o.kx},${o.ky}) translate(${-cw[0]}px,${-cw[1]}px) ` +
        `translate(${p.x}px,${p.y}px) rotate(${p.deg}deg) scale(${p.sx},1)`;
      const f = (offset, o, easing = 'ease-in-out') => ({ offset, transform: T(Object.assign({ dx: 0, dy: 0, a: 0, kx: 1, ky: 1 }, o)), easing });
      // ふるえ（0〜0.6秒）。おわりに 少し ずれる
      const sx = R(-0.18, 0.18), sy = R(-0.18, 0.18), sa = R(-6, 6);
      const kf = [f(0, {})];
      for (let j = 1; j <= 7; j++) kf.push(f(j * 0.028, { dx: R(-0.07, 0.07) + sx * j / 8, dy: R(-0.07, 0.07) + sy * j / 8, a: R(-3, 3) + sa * j / 8 }, 'linear'));
      const base = { dx: sx, dy: sy, a: sa };
      kf.push(f(0.22, base));
      const r = role[i];
      if (r === 'flip') {
        // 風で ひっくり返る：うき上がりながら 横に すべって うら返し
        const mx = sx + wind * R(0.5, 0.8), my = sy + R(-0.2, 0.1);
        kf.push(f(0.3, base));
        kf.push(f(0.42, { dx: (sx + mx) / 2, dy: my - 0.25, a: sa + wind * 15, kx: 0.05, ky: 1.12 }, 'ease-in'));
        kf.push(f(0.54, { dx: mx, dy: my, a: sa + wind * 25, kx: -1.05, ky: 1.02 }, 'ease-out'));
        kf.push(f(0.6, { dx: mx, dy: my, a: sa + wind * 25, kx: -1, ky: 1 }));
        kf.push(f(1, { dx: mx, dy: my, a: sa + wind * 25, kx: -1, ky: 1 }));
      } else if (r === 'spin') {
        // めくれて くるくる：うき上がって まわりながら 風に ながされ、ぱたりと たおれる
        const t0 = 0.3 + spinNo++ * 0.07, turn = (Math.random() < 0.5 ? -1 : 1) * R(540, 800);
        const mx = sx + wind * R(0.9, 1.5), my = sy + R(-0.4, 0.4);
        kf.push(f(t0, base));
        kf.push(f(t0 + 0.06, { dx: sx + wind * 0.1, dy: sy - 0.15, a: sa + turn * 0.05, kx: 0.6, ky: 1.15 }, 'ease-out'));
        const steps = 5;
        for (let j = 1; j <= steps; j++) {
          const u = j / steps, t = t0 + 0.06 + u * 0.38;
          kf.push(f(t, { dx: sx + (mx - sx) * u, dy: sy + (my - sy) * u - 0.3 * Math.sin(Math.PI * u), a: sa + turn * (0.05 + 0.95 * u), kx: j % 2 ? -0.5 : 1.1, ky: 1.2 }, 'linear'));
        }
        const te = t0 + 0.44, fin = { dx: mx, dy: my, a: sa + turn };
        kf.push(f(te + 0.05, Object.assign({}, fin, { kx: 0.94, ky: 0.94 }), 'ease-in')); // ぱたり
        kf.push(f(te + 0.09, Object.assign({}, fin, { kx: 1.02, ky: 1.02 }), 'ease-out'));
        kf.push(f(te + 0.12, fin));
        kf.push(f(1, fin));
      } else {
        kf.push(f(1, base));
      }
      p.g.classList.remove('anim', 'burst');
      p.g.animate(kf, { duration: D, fill: 'forwards' });
      if (r === 'spin') setTimeout(() => { if (S.booming) pata(); }, D * (0.3 + (spinNo - 1) * 0.07 + 0.49));
    });
    setTimeout(() => { if (S.booming) openPuzzle(S.si, S.pi); }, D + 500); // ようすを 見せてから やり直し
  }

  function renderChips() {
    const c = $('#chips');
    c.innerHTML = '';
    if (S.free) {
      D.free.sets.forEach((fs, i) => {
        const b = document.createElement('button');
        b.className = 'chip setchip' + (i === S.free.set ? ' cur' : '');
        b.innerHTML = '<span>' + rb(fs.title) + '</span>'; // 1まとまりに（すきまを 消さない）
        b.onclick = () => {
          if (i === S.free.set) return;
          if (placedPieces().length && !confirm('いまの 形は きえます。いいですか？')) return;
          openFree(i);
        };
        c.appendChild(b);
      });
      return;
    }
    S.stage.puzzles.forEach((p, i) => {
      const b = document.createElement('button');
      b.className = 'chip ' + clearCls(p.id) + (i === S.pi ? ' cur' : '');
      b.textContent = i + 1;
      b.title = p.title.replace(/\{([^|}]+)\|[^}]+\}/g, '$1'); // ふりがなの書き方を外す
      b.onclick = () => openPuzzle(S.si, i);
      c.appendChild(b);
    });
  }

  /* ======================= 切る（STAGE 7） =======================
     ピースの 辺の 上の 格子の 点を 2つ えらぶと、その 2点を 結ぶ 直線で 切れる。
     切った ピースの 形は「もとの 形の 座標」で もつ（ヒントの 線を 重ねるため）。 */
  let cutSeq = 0;
  function addCutType(verts) {
    const id = 'cut' + (++cutSeq);
    TYPES[id] = { id, name: '', verts, local: E.makeLocal(verts), area: E.area(verts), dyn: true };
    return id;
  }
  // もとの 形の 座標 → 画面の 座標
  const origToWorld = (p, pts) => { const c = E.centroid(TYPES[p.type].verts); return E.transform(pts.map(([x, y]) => [x - c[0], y - c[1]]), p.k, p.flip, p.x, p.y); };
  function setCutMode(on) {
    S.cutMode = !!on && !!S.pz.cut && !S.done;
    S.cutSel = null;
    $('#play').classList.toggle('cutting', S.cutMode);
    if (S.cutMode) select(null);
    drawCutDots();
    updateTools(); updateHelp();
  }
  function drawCutDots() {
    clear(L.cut);
    if (!S.cutMode) return;
    const g = gridStep() || 1;
    const list = S.cutSel ? [S.cutSel.p] : S.pieces;
    for (const p of list) {
      const pts = E.latticeOnBoundary(TYPES[p.type].verts, g), w = origToWorld(p, pts);
      pts.forEach((o, j) => {
        const on = S.cutSel && E.samePolygon([o], [S.cutSel.o]);
        el('circle', { cx: w[j][0], cy: w[j][1], r: 0.34, class: 'cuthit', 'data-i': p.i, 'data-j': j }, L.cut);
        el('circle', { cx: w[j][0], cy: w[j][1], r: on ? 0.17 : 0.12, class: 'cutdot' + (on ? ' on' : ''), 'data-i': p.i, 'data-j': j }, L.cut);
      });
    }
  }
  function onCutTap(e) {
    const t = e.target.closest && e.target.closest('[data-j]');
    if (!t) { if (S.cutSel) { S.cutSel = null; drawCutDots(); } return; }
    const p = S.pieces.find(q => q.i === +t.dataset.i);
    if (!p) return;
    const o = E.latticeOnBoundary(TYPES[p.type].verts, gridStep() || 1)[+t.dataset.j];
    if (!S.cutSel) { S.cutSel = { p, o }; drawCutDots(); return; }
    if (S.cutSel.p !== p) return;
    if (E.samePolygon([o], [S.cutSel.o])) { S.cutSel = null; drawCutDots(); return; }
    if (!doCut(p, S.cutSel.o, o)) { S.cutSel = { p, o }; drawCutDots(); return; } // 辺の 上どうしは 切れない：その 点から えらびなおし
    setCutMode(false);
  }
  function snapshotPieces() { return S.pieces.map(q => ({ i: q.i, type: q.type, k: q.k, flip: q.flip, x: q.x, y: q.y, deg: q.deg, sx: q.sx, color: q.color, inTray: q.inTray })); }
  function doCut(p, a, b) {
    const parts = E.cutPolygon(TYPES[p.type].verts, a, b);
    if (!parts) return false;
    S.cutHist.push(snapshotPieces());
    const co = E.centroid(TYPES[p.type].verts);
    // 切った 線の むき（画面の 座標）：2まいを 少し はなして、切れた ことが 見えるように
    const [wa, wb] = origToWorld(p, [a, b]);
    let nx = -(wb[1] - wa[1]), ny = wb[0] - wa[0];
    const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
    const pose = { k: p.k, flip: p.flip, x: p.x, y: p.y }; // p を 書きかえる 前の 位置
    const made = parts.map((verts, n) => {
      const cn = E.centroid(verts);
      const w = E.transform([[cn[0] - co[0], cn[1] - co[1]]], pose.k, pose.flip, pose.x, pose.y)[0];
      const q = n === 0 ? p : { i: S.nextI++, k: p.k, flip: p.flip, deg: p.deg, sx: p.sx, inTray: p.inTray,
        color: PALETTE[(S.pieces.length) % PALETTE.length] };
      Object.assign(q, { type: addCutType(verts), x: w[0], y: w[1] });
      const s = Math.sign((w[0] - wa[0]) * nx + (w[1] - wa[1]) * ny) || (n ? -1 : 1);
      q.x += nx * 0.12 * s; q.y += ny * 0.12 * s;
      return q;
    });
    S.pieces.push(made[1]);
    try { cutSound(); } catch (err) { /* 音が 出なくても よい */ }
    S.sel = null;
    drawPieces();
    evaluate(true); // 切っただけで できる 問題（三角形 2つに）も ある
    drawHint();
    return true;
  }
  function uncut() {
    if (!S.cutHist || !S.cutHist.length || S.done) return;
    S.pieces = S.cutHist.pop();
    S.sel = null; S.cutSel = null;
    drawPieces(); evaluate(false); drawHint(); drawCutDots(); updateTools();
  }

  function buildPieces() {
    const pz = S.pz, rs = S.stage.rotStep / E.ROT_DEG, N = E.NROT;
    const pal = S.stage.colors || PALETTE;
    S.cutMode = false; S.cutSel = null; S.cutHist = []; clear(L.cut); $('#play').classList.remove('cutting');
    if (pz.cut) { // 切る 問題：もとの 形を 1まいで 出す（じぶんで 切る）
      const type = addCutType(pz.whole), c = E.centroid(pz.whole);
      S.pieces = [{ i: 0, type, k: 0, flip: false, x: c[0], y: c[1], deg: 0, sx: 1, color: pal[0], inTray: true }];
      S.nextI = 1; S.group = true;
      return;
    }
    S.pieces = pz.pieces.map((type, i) => {
      let k = 0;
      if (S.stage.shuffle) k = (Math.floor(Math.random() * (N / rs)) * rs) % N;
      return { i, type, k, flip: false, x: 0, y: 0, deg: k * E.ROT_DEG, sx: 1, color: pal[i % pal.length], inTray: true };
    });
    // はじめの並べ方が決まっている問題（STAGE 5 など）
    S.group = null;
    if (pz.start) {
      const used = new Set();
      pz.start.forEach(it => {
        const p = S.pieces.find(q => q.type === it.t && !used.has(q.i));
        used.add(p.i);
        const pl = E.placementFromPolygon(TYPES[it.t].local, it.p);
        Object.assign(p, { k: pl.k, flip: pl.flip, x: pl.x, y: pl.y, deg: pl.k * E.ROT_DEG, sx: pl.flip ? -1 : 1 });
      });
      S.group = true;
    }
  }

  /* ======================= レイアウト ======================= */
  function pack(items, maxW, gap) {
    let x = 0, y = 0, rowH = 0, w = 0;
    for (const it of items) {
      if (x > 0 && x + it.w > maxW + 1e-9) { x = 0; y += rowH + gap; rowH = 0; }
      it.ox = x; it.oy = y;
      x += it.w + gap; rowH = Math.max(rowH, it.h); w = Math.max(w, x - gap);
    }
    return { w, h: y + rowH };
  }

  // fresh: ピースを置き場に並べなおすか
  function layout(fresh) {
    const wrap = $('#boardwrap');
    const W = wrap.clientWidth || 800, H = wrap.clientHeight || 500;
    let tb = S.free ? S.free.board : E.bbox(S.pz.target);
    if (S.copy) tb = { x0: tb.x0, y0: tb.y0, x1: tb.x1 + S.copy.dx, y1: tb.y1, w: tb.w + S.copy.dx, h: tb.h };
    const pad = 0.8, gap = 0.45;
    const board = { x0: tb.x0 - pad, y0: tb.y0 - pad, x1: tb.x1 + pad, y1: tb.y1 + pad };
    const bw = board.x1 - board.x0, bh = board.y1 - board.y0;

    const trayPieces = S.free ? S.pieces.filter(p => (S.stage.fixed ? p.inTray : p.palette)) : fresh ? S.pieces : S.pieces.filter(p => p.inTray);
    let items;
    if (S.group && fresh && !S.free) {
      const polys = S.pieces.map(world), b = E.bbox(polys);
      items = [{ w: b.w, h: b.h, b, members: S.pieces }];
    } else {
      items = trayPieces.map(p => { const b = E.bbox([world(p)]); return { w: b.w, h: b.h, b, members: [p] }; });
    }
    const maxItemW = Math.max(1, ...items.map(i => i.w));

    // 置き場を「右」か「下」に置き、はばも変えてためし、ピースがいちばん大きく見える形をえらぶ
    const gapT = 0.35, inner = 0.35, label = 0.5;
    const minW = maxItemW, maxW = Math.max(minW, items.reduce((a, i) => a + i.w + gap, -gap));
    const trayFor = (side, pk) => {
      if (side === 'right') {
        const x0 = board.x1 + gapT;
        return { x0, y0: board.y0, x1: x0 + pk.w + 2 * inner, y1: board.y0 + Math.max(bh, pk.h + label + inner) };
      }
      const w = Math.max(bw, pk.w + 2 * inner), x0 = board.x0 + (bw - w) / 2, y0 = board.y1 + gapT;
      return { x0, y0, x1: x0 + w, y1: y0 + pk.h + label + inner };
    };
    let best = null;
    for (const side of ['right', 'below']) {
      for (let n = 0; n <= 24; n++) {
        const tw = minW + (maxW - minW) * n / 24;
        const pk = pack(items, tw, gap);
        const t = trayFor(side, pk);
        const vw = Math.max(board.x1, t.x1) - Math.min(board.x0, t.x0) + 0.5;
        const vh = Math.max(board.y1, t.y1) - Math.min(board.y0, t.y0) + 0.5;
        const sc = Math.min(W / vw, H / vh);
        if (!best || sc > best.sc + 1e-9) best = { sc, side, tw };
      }
    }
    const packed = pack(items, best.tw, gap);
    const tray = trayFor(best.side, packed);
    // 置き場の中で真ん中にそろえる
    const offX = tray.x0 + (tray.x1 - tray.x0 - packed.w) / 2;
    const offY = tray.y0 + label + Math.max(0, (tray.y1 - tray.y0 - label - inner - packed.h) / 2);
    for (const it of items) for (const p of it.members) {
      p.x += offX + it.ox - it.b.x0;
      p.y += offY + it.oy - it.b.y0;
    }

    const vb = {
      x0: Math.min(board.x0, tray.x0) - 0.25, y0: Math.min(board.y0, tray.y0) - 0.25,
      x1: Math.max(board.x1, tray.x1) + 0.25, y1: Math.max(board.y1, tray.y1) + 0.25,
    };
    S.layout = { board, tray, vb, side: best.side };
    S.size = W + 'x' + H;
    svg.setAttribute('viewBox', `${vb.x0} ${vb.y0} ${vb.x1 - vb.x0} ${vb.y1 - vb.y0}`);
    drawStatic();
    drawPieces();
    evaluate(false);
  }

  function drawStatic() {
    const { board, tray } = S.layout, pz = S.pz;
    clear(L.tray); clear(L.grid); clear(L.target); clear(L.hint); clear(L.over);
    // 置き場
    el('rect', { x: tray.x0, y: tray.y0, width: tray.x1 - tray.x0, height: tray.y1 - tray.y0, rx: 0.3, class: 'tray' }, L.tray);
    const lab = el('text', { x: tray.x0 + 0.25, y: tray.y0 + 0.42, class: 'traylabel' }, L.tray);
    lab.textContent = S.group ? 'もとの かたち' : 'おきば';
    if (S.free) {
      el('rect', { x: board.x0, y: board.y0, width: board.x1 - board.x0, height: board.y1 - board.y0, rx: 0.3, class: 'freeboard' }, L.tray);
    }
    // ます目
    if (S.stage.grid) {
      for (let x = Math.ceil(board.x0); x <= board.x1; x++) el('line', { x1: x, y1: board.y0, x2: x, y2: board.y1, class: 'gridline' }, L.grid);
      for (let y = Math.ceil(board.y0); y <= board.y1; y++) el('line', { x1: board.x0, y1: y, x2: board.x1, y2: y, class: 'gridline' }, L.grid);
    }
    // お題（hidden の問題は形をかくし、circle だけを見せる）
    if (S.copy) { // 作る 場所
      const b = E.bbox(pz.target), m = 0.6; // 形より ひろく（大きさの ヒントに ならないように）
      el('rect', { x: b.x0 + S.copy.dx - m, y: b.y0 - m, width: b.w + 2 * m, height: b.h + 2 * m, rx: 0.2, class: 'freeboard' }, L.tray);
    }
    if (pz.circle && !S.copy) {
      const [cx, cy, r] = pz.circle;
      el('circle', { cx, cy, r, class: 'circle' + (pz.hidden ? '' : ' faint') }, L.target);
      el('circle', { cx, cy, r: 0.05, class: 'center' }, L.target);
    }
    const hide = pz.hidden && !S.copy; // 同じ形モードでは 見本を かくさない
    if (pz.goal) { drawHint(); return; } // かげ絵の ない 問題：形も 線も 出さない
    if (!hide) pz.target.forEach(p => el('polygon', { points: pts(p), class: 'target' }, L.target));
    // 影絵の中には くぎりの線を 引かない（形だけを見せる）
    pz.target.forEach(p => el('polygon', { points: pts(p), class: 'target-line' + (hide ? ' hide' : '') }, L.target));
    drawHint();
  }

  function drawPieces() {
    clear(L.pieces);
    for (const p of S.pieces) makePieceEl(p);
  }
  function makePieceEl(p) {
    {
      const g = el('g', { class: 'piece' + (p.palette ? ' palette' : ''), 'data-i': p.i, tabindex: -1 }, L.pieces);
      const local = TYPES[p.type].local;
      el('polygon', { points: pts(local), fill: p.color }, g);
      // ます目のステージでは、ピースの上にも ます目の線を引く（ます目にそって置けば、外のます目とそろう）
      if (S.stage.grid) {
        const cid = `pc${p.i}`;
        const cp = el('clipPath', { id: cid }, g);
        el('polygon', { points: pts(local) }, cp);
        const lg = el('g', { 'clip-path': `url(#${cid})`, class: 'pgrid' }, g);
        const b = E.bbox([local]), o = local[0];
        const fx = o[0] - Math.floor(o[0] - b.x0), fy = o[1] - Math.floor(o[1] - b.y0);
        for (let x = fx; x <= b.x1 + 1e-9; x++) el('line', { x1: x, y1: b.y0, x2: x, y2: b.y1 }, lg);
        for (let y = fy; y <= b.y1 + 1e-9; y++) el('line', { x1: b.x0, y1: y, x2: b.x1, y2: y }, lg);
      }
      p.g = g;
      place(p);
    }
  }
  function place(p) {
    p.g.style.transform = `translate(${p.x}px,${p.y}px) rotate(${p.deg}deg) scale(${p.sx},1)`;
  }
  function animate(p) {
    p.g.classList.add('anim');
    clearTimeout(p.animT);
    p.animT = setTimeout(() => p.g.classList.remove('anim'), 200);
  }

  /* ======================= 操作 ======================= */
  function toWorld(e) {
    const m = svg.getScreenCTM().inverse();
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const r = pt.matrixTransform(m);
    return [r.x, r.y];
  }
  const pxPerUnit = () => svg.getScreenCTM().a;

  function select(p) {
    if (S.sel && S.sel.g) S.sel.g.classList.remove('sel');
    S.sel = p;
    if (p) p.g.classList.add('sel');
    updateTools();
    drawInspect();
  }
  function bringToFront(p) { L.pieces.appendChild(p.g); }

  function clampPiece(p) {
    const vb = S.layout.vb;
    const b = E.bbox([world(p)]);
    let dx = 0, dy = 0;
    if (b.x0 < vb.x0) dx = vb.x0 - b.x0; else if (b.x1 > vb.x1) dx = vb.x1 - b.x1;
    if (b.y0 < vb.y0) dy = vb.y0 - b.y0; else if (b.y1 > vb.y1) dy = vb.y1 - b.y1;
    p.x += dx; p.y += dy;
  }

  function snapFor(p, thrPx) {
    const thr = Math.min(0.45, Math.max(0.1, thrPx / pxPerUnit()));
    const mine = world(p);
    const mb = E.bbox([mine]);
    const others = S.pieces.filter(q => q !== p && !q.palette).map(q => ({ q, w: world(q) }))
      .map(o => Object.assign(o, { b: E.bbox([o.w]) }))
      .filter(o => o.b.x0 < mb.x1 + 1 && o.b.x1 > mb.x0 - 1 && o.b.y0 < mb.y1 + 1 && o.b.y1 > mb.y0 - 1);
    const anchors = [], edges = [];
    const addPoly = poly => poly.forEach((v, i) => { anchors.push(v); edges.push([v, poly[(i + 1) % poly.length]]); });
    if (!S.pz.hidden && !S.copy) S.pz.target.forEach(addPoly); // 同じ形モードでは 見本に すいつかない // お題をかくす問題では、お題の頂点にはすいつけない
    others.forEach(o => addPoly(o.w));
    const tol = 1e-6;
    const isFree = (dx, dy) => {
      const moved = mine.map(([x, y]) => [x + dx, y + dy]);
      const b = { x0: mb.x0 + dx, y0: mb.y0 + dy, x1: mb.x1 + dx, y1: mb.y1 + dy };
      return others.every(o =>
        o.b.x0 >= b.x1 - tol || b.x0 >= o.b.x1 - tol || o.b.y0 >= b.y1 - tol || b.y0 >= o.b.y1 - tol ||
        E.interArea(moved, o.w) < tol);
    };
    return E.findSnap(mine, { anchors, edges, gridStep: gridStep(), lattice: S.stage.lattice || 'square', thr, isFree });
  }

  // ます目の点へのすいつき。問題に gridSnap があればそれを、なければステージの値を使い、scale 倍する
  function gridStep() {
    const g = S.pz.gridSnap != null ? S.pz.gridSnap : (S.stage.gridSnap || 0);
    return g * (S.pz.scale || 1);
  }

  function ring(at) {
    const c = el('circle', { cx: at[0], cy: at[1], r: 0.12, class: 'ring' }, L.over);
    c.style.transformOrigin = `${at[0]}px ${at[1]}px`;
    setTimeout(() => c.remove(), 500);
  }

  // 動かしたあと：すいつかせて、置き場から出たかを決めて、判定する
  function settle(p, thrPx, withRing) {
    const s = snapFor(p, thrPx);
    if (s) {
      p.x += s.dx; p.y += s.dy;
      if (withRing) ring(s.at);
    }
    clampPiece(p);
    const c = E.centroid(E.orient(world(p)));
    const t = S.layout.tray;
    p.inTray = c[0] > t.x0 && c[0] < t.x1 && c[1] > t.y0 && c[1] < t.y1;
    if (S.free && !p.palette && p.inTray) { removePiece(p); return; } // おきばに もどすと 消える（fixed は おきばに ならべなおす）
    animate(p);
    place(p);
    evaluate(true);
  }

  let drag = null;
  svg.addEventListener('pointerdown', e => {
    if (drag) return; // 2本目の指は使わない
    if (S.cutMode) { e.preventDefault(); onCutTap(e); return; }
    const g = e.target.closest && e.target.closest('.piece');
    if (S.booming) return;
    if (!g || S.done) { if (!g) select(null); return; }
    e.preventDefault();
    let p = S.pieces.find(q => q.i === +g.dataset.i);
    if (!p) return;
    const fromPalette = !!p.palette;
    if (fromPalette) p = spawnFrom(p); // おきばの 板は へらない：同じ 板を 1まい 出して 動かす
    try { svg.setPointerCapture(e.pointerId); } catch (err) { /* 取れなくてもドラッグは続ける */ }
    const w = toWorld(e);
    drag = { p, id: e.pointerId, w0: w, x0: p.x, y0: p.y, cx: e.clientX, cy: e.clientY, moved: false, wasSel: S.sel === p, fromPalette };
    bringToFront(p);
    select(p);
    p.g.classList.remove('anim');
  });
  svg.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = drag.p;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) < 6) return;
      drag.moved = true;
      p.g.classList.add('drag');
      clear(L.over);
    }
    const w = toWorld(e);
    p.x = drag.x0 + w[0] - drag.w0[0];
    p.y = drag.y0 + w[1] - drag.w0[1];
    clampPiece(p);
    place(p);
    showGhost(p);
  });
  function endDrag(e, cancel) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    const p = d.p;
    p.g.classList.remove('drag');
    hideGhost();
    if (!d.moved) {
      if (d.fromPalette) {
        // タップだけなら、ばんの まん中あたりに 置く
        if (cancel) { removePiece(p); return; }
        const b = S.free.board, c = E.centroid(E.orient(world(p)));
        p.x += b.x0 + b.w / 2 - c[0] + (Math.random() - 0.5) * 1.5;
        p.y += b.y0 + b.h / 2 - c[1] + (Math.random() - 0.5) * 1.5;
        settle(p, 24, true);
        return;
      }
      if (d.wasSel && !cancel) rotate(p, 1);
      return;
    }
    settle(p, 24, true);
  }
  svg.addEventListener('pointerup', e => endDrag(e, false));
  svg.addEventListener('pointercancel', e => endDrag(e, true));

  let ghost = null;
  function showGhost(p) {
    const s = snapFor(p, 24);
    if (!s) { hideGhost(); return; }
    const poly = world(p).map(([x, y]) => [x + s.dx, y + s.dy]);
    if (!ghost) {
      ghost = el('g', {}, L.over);
      ghost.poly = el('polygon', { class: 'ghost' }, ghost);
      ghost.dot = el('circle', { r: 0.07, class: 'snapdot' }, ghost);
    }
    ghost.poly.setAttribute('points', pts(poly));
    ghost.dot.setAttribute('cx', s.at[0]); ghost.dot.setAttribute('cy', s.at[1]);
  }
  function hideGhost() { if (ghost) { ghost.remove(); ghost = null; } }

  function rotate(p, dir) {
    if (!p || S.done) return;
    const step = S.stage.rotStep / E.ROT_DEG, N = E.NROT;
    p.k = (((p.k + dir * step) % N) + N) % N;
    p.deg += dir * S.stage.rotStep; // 見た目の角度は k*15 と 360 の倍数ちがい（アニメのため足しつづける）
    settle(p, 14, false);
    drawInspect();
  }
  function flip(p) {
    if (!p || S.done) return;
    p.flip = !p.flip;
    p.sx = p.flip ? -1 : 1;
    settle(p, 14, false);
    drawInspect();
  }

  /* ======================= 判定 ======================= */
  function evaluate(canFinish) {
    if (S.free) return; // 自由に 作る ときは 判定しない
    const polys = S.pieces.map(world);
    const r = S.copy ? copyJudge(polys) : S.pz.goal ? goalJudge(polys) : E.judge(S.pz.target, polys, S.pz.targetTris);
    S.result = r;
    $('#meter').style.width = (r.coverage * 100).toFixed(1) + '%';
    const clash = new Set(r.overlaps.flat());
    S.pieces.forEach((p, i) => p.g && p.g.classList.toggle('clash', clash.has(i)));
    const found = (save.found[pk(S.pz.id)] || []).length;
    $('#found').innerHTML = found && !S.pz.unique ? rb('{見|み}つけた ならべ{方|かた} ') + found : '';
    if (S.pz.cut && S.hint) drawHint();
    if (r.complete && canFinish && !S.done) finish(polys);
  }

  // かげ絵の ない 問題：おきばの 外に 出した 板が 重ならず、ぴったり 三角形に なれば できた
  function goalJudge(polys) {
    const n = polys.length, overlaps = [];
    const out = polys.filter((q, i) => !S.pieces[i].inTray);
    if (S.pz.goal === 'twoTri') { // 切って 三角形 2まいに なれば できた（動かさなくて よい）
      const complete = n === 2 && polys.every(q => E.cleanPoly(q).length === 3);
      return { complete, coverage: complete ? 1 : 0, overlaps, inside: polys.map(() => true) };
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (E.interArea(polys[i], polys[j]) > 1e-6) overlaps.push([i, j]);
    let complete = false;
    if (out.length === n && !overlaps.length) {
      const hull = E.cleanPoly(convexHull(polys.flat()));
      const sum = polys.reduce((a, q) => a + E.area(q), 0);
      complete = hull.length === 3 && Math.abs(E.area(hull) - sum) < 1e-6;
    }
    return { complete, coverage: complete ? 1 : 0, overlaps, inside: polys.map(() => true) };
  }
  function convexHull(pts) {
    const P = pts.map(([x, y]) => [Math.round(x * 1e6) / 1e6, Math.round(y * 1e6) / 1e6]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 1e-9) lo.pop(); lo.push(p); }
    for (const p of P.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 1e-9) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }

  // 同じ形を つくる：おきばから 出した 板の まとまりを、見本と 同じ 向きで くらべる
  function copyJudge(polys) {
    const tb = E.bbox(S.pz.target);
    const out = polys.filter((q, i) => !S.pieces[i].inTray);
    let ox = S.copy.dx, oy = 0;
    if (out.length) { const ub = E.bbox(out); ox = ub.x0 - tb.x0; oy = ub.y0 - tb.y0; }
    const mv = P => P.map(([x, y]) => [x + ox, y + oy]);
    const r = E.judge(S.pz.target.map(mv), polys, S.pz.targetTris.map(mv));
    r.offset = [ox, oy];
    // 見本の 上では なく、右の 作る 場所に 作ったときだけ
    r.complete = r.complete && ox > tb.w * 0.5;
    return r;
  }

  function finish(polys) {
    S.done = true;
    if (S.cutMode) setCutMode(false);
    hush();
    fanfare();
    const timed = S.timer.on, sec = Math.max(1, Math.round(S.timer.limit - S.timer.left));
    select(null);
    svg.classList.add('done');
    const id = pk(S.pz.id);
    // 同じ形モードは 作った 場所が 毎回 ちがうので、見本の 位置に もどしてから くらべる
    const off = S.copy && S.result.offset ? S.result.offset : [0, 0];
    const sig = E.signature(S.pieces.map((p, i) => ({ t: TYPES[p.type].dyn ? 'cut' : p.type, p: polys[i].map(([x, y]) => [x - off[0], y - off[1]]) })));
    const list = save.found[id] || (save.found[id] = []);
    const isNew = !list.includes(sig);
    if (isNew) list.push(sig);
    const realStage = !S.stage.tutorial && !S.free && S.si >= 0 && !!D.stages[S.si]; // S.stage は 写しなので D.stages で 見る
    const wasMedal = realStage ? stageMedal(D.stages[S.si], !!S.copy) : '';
    save.silver = save.silver || {}; save.hintSeen = save.hintSeen || {};
    if (S.hint > 0) { if (!save.cleared[id]) save.silver[id] = true; } // もう 金なら 金の まま
    else delete save.silver[id]; // ヒントなしで クリア → 金
    delete save.hintSeen[id];
    save.cleared[id] = true;
    writeSave();
    renderChips();
    // この 問題で ステージを ぜんぶ クリアしたら バッジ
    const medal = realStage ? stageMedal(D.stages[S.si], !!S.copy) : '';
    const gotBadge = realStage && !!medal && medal !== wasMedal; // はじめて ぜんぶ クリア、または 銀 → 金
    // ぜんぶの ステージを クリアしたら、バッジを ならべて 大きく
    const gotAll = gotBadge && D.stages.every(st => stageDone(st, !!S.copy));
    const kind = S.copy ? 'copy' : 'fit';
    $('#cBadge').classList.toggle('all', !!gotAll);
    $('#cTitle').style.display = gotBadge ? 'none' : ''; // ステージクリア・全ステージクリアの ときは「できた！」を 出さない
    if (gotAll) allClearMusic(1.0); // できたの 音の あとに
    else if (gotBadge) stageClearMusic(1.0);
    $('#cBadge').innerHTML = !gotBadge ? ''
      : gotAll ? `<div class="allrow">${D.stages.map(st => badgeSVG(kind, st.id, stageMedal(st, !!S.copy))).join('')}</div><div class="alltxt">${rb('{全|ぜん}ステージクリア')}<br>おめでとう！</div>`
      : badgeSVG(kind, S.stage.id, medal) + '<div>ステージクリア おめでとう！</div>';
    $('#cBadge').style.display = gotBadge ? '' : 'none';
    evaluate(false);
    sparkle();
    $('#cNew').style.display = isNew && list.length > 1 ? '' : 'none';
    $('#cAgain').style.display = S.pz.unique ? 'none' : '';
    // ほめる ことばは 出さない（問題の メモと、見つけた ならべ方の 数だけ）
    const lines = [];
    if (S.pz.note) lines.push(rb(S.pz.note));
    if (!S.pz.unique) lines.push(rb('{見|み}つけた ならべ{方|かた}：') + list.length);
    $('#cNote').innerHTML = lines.join('<br>');
    $('#cNote').style.display = lines.length ? '' : 'none';
    $('#cCompare').innerHTML = compareSVG();
    // かかった時間と、いちばん速い きろく
    save.best = save.best || {};
    let tHTML = '';
    if (timed) {
      const prev = save.best[id], best = prev ? Math.min(prev, sec) : sec;
      save.best[id] = best;
      writeSave();
      const BYO = rb('{秒|びょう}');
      tHTML = `${sec}${BYO}<small>${prev && sec < prev ? 'ベスト こうしん！' : 'ベスト ' + best + BYO}</small>`;
    }
    $('#cTime').innerHTML = tHTML;
    const last = S.pi === S.stage.puzzles.length - 1;
    if (S.stage.tutorial && last) { save.tutorialDone = true; writeSave(); }
    $('#cNext').innerHTML = rb(S.stage.tutorial
      ? (last ? (pendingStage != null ? 'スタート →' : 'ステージへ もどる') : '{次|つぎ}へ →')
      : last ? (S.si < D.stages.length - 1 ? '{次|つぎ}の ステージへ →' : 'ステージへ もどる') : '{次|つぎ}へ →');
    setTimeout(() => $('#clear').classList.add('on'), 750);
  }

  // 小さい形と大きい形を、同じ ものさしで ならべて見せる（中の三角形の線つき）
  function compareSVG() {
    if (!S.pz.compare) return '';
    const small = S.stage.puzzles.find(p => p.id === S.pz.compare);
    if (!small) return '';
    const a = E.preparePuzzle(small, TYPES), b = S.pz;
    const cells = pz => pz.solutions[0].map(it => it.p);
    const ba = E.bbox(a.target), bb = E.bbox(b.target), gap = 0.8;
    const shiftA = [-ba.x0, bb.y1 - ba.y1 - bb.y0], shiftB = [ba.w + gap - bb.x0, -bb.y0];
    const mv = (poly, s) => poly.map(([x, y]) => [x + s[0], y + s[1]]);
    const W = ba.w + gap + bb.w, H = bb.h, pad = 0.2;
    const draw = (pz, s) => cells(pz).map((c, i) => `<polygon points="${pts(mv(c, s))}" fill="${PALETTE[i % PALETTE.length]}" stroke="#14161C" stroke-width="0.05" stroke-linejoin="round"/>`).join('');
    return `<svg class="compare" viewBox="${-pad} ${-pad} ${W + 2 * pad} ${H + 2 * pad}">` +
      draw(a, shiftA) + draw(b, shiftB) + '</svg>' +
      `<div class="cmpnum"><span>${a.pieces.length}まい</span><span>${b.pieces.length}まい</span></div>`;
  }

  function sparkle() {
    const b0 = E.bbox(S.pz.target), o = S.copy && S.result && S.result.offset ? S.result.offset : [0, 0];
    const b = { x0: b0.x0 + o[0], y0: b0.y0 + o[1], w: b0.w, h: b0.h };
    for (let n = 0; n < 14; n++) {
      const cx = b.x0 + Math.random() * b.w, cy = b.y0 + Math.random() * b.h;
      const c = el('circle', { cx, cy, r: 0.05 + Math.random() * 0.06, class: 'spark' }, L.over);
      c.animate([{ opacity: 0, transform: 'translateY(0)' }, { opacity: 1, offset: 0.3 }, { opacity: 0, transform: 'translateY(-0.6px)' }],
        { duration: 900 + Math.random() * 500, delay: Math.random() * 300, easing: 'ease-out', fill: 'forwards' });
      setTimeout(() => c.remove(), 1900);
    }
  }

  /* ======================= ヒント・しらべる ======================= */
  function drawHint() {
    clear(L.hint);
    if (L.cutHint) clear(L.cutHint);
    if (S.pz && S.pz.cut) {
      if (S.hint < 1 || !S.pz.cuts || !S.pz.cuts.length) { $('#bHint').disabled = S.hint >= 1; return; }
      const [a, b] = S.pz.cuts[0];
      // まだ 切っていない ピース（a・b が 中か 辺の 上）に 線を 重ねる
      const p = S.pieces.find(q => E.pointInOrOn(a, TYPES[q.type].verts) && E.pointInOrOn(b, TYPES[q.type].verts) && E.cutPolygon(TYPES[q.type].verts, a, b));
      if (p) { const [wa, wb] = origToWorld(p, [a, b]); el('line', { x1: wa[0], y1: wa[1], x2: wb[0], y2: wb[1], class: 'hintcut' }, L.cutHint); }
      $('#bHint').disabled = true;
      return;
    }
    const sol = S.pz.solutions[0];
    if (!sol) return;
    sol.slice(0, S.hint).forEach(it => el('polygon', { points: pts(it.p), class: 'hintpoly' }, L.hint));
    $('#bHint').disabled = S.hint >= 1; // ヒントは 1問に 1回（1まいだけ）
  }

  function drawInspect() {
    L.over.querySelectorAll('.insp').forEach(n => n.remove());
    if (!S.inspect || !S.sel) return;
    const g = el('g', { class: 'insp' }, L.over);
    const poly = E.orient(world(S.sel));
    const s = 0.16;
    for (const c of E.corners(poly)) {
      if (c.deg !== 90) continue;
      const u = norm(c.a, c.at), v = norm(c.c, c.at);
      const p1 = [c.at[0] + u[0] * s, c.at[1] + u[1] * s], p3 = [c.at[0] + v[0] * s, c.at[1] + v[1] * s];
      const p2 = [p1[0] + v[0] * s, p1[1] + v[1] * s];
      el('polyline', { points: pts([p1, p2, p3]), class: 'mark' }, g);
    }
    // おなじ長さの辺に、おなじ数のしるし
    const edges = E.edgeLengths(poly);
    const lens = [];
    edges.forEach(e => { if (!lens.some(l => Math.abs(l - e.len) < 1e-6)) lens.push(e.len); });
    lens.sort((a, b) => a - b);
    for (const e of edges) {
      const n = lens.findIndex(l => Math.abs(l - e.len) < 1e-6) + 1;
      const d = norm(e.b, e.a), nrm = [-d[1], d[0]];
      const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
      for (let j = 0; j < n; j++) {
        const off = (j - (n - 1) / 2) * 0.07;
        const c = [m[0] + d[0] * off, m[1] + d[1] * off];
        el('line', { x1: c[0] - nrm[0] * 0.09, y1: c[1] - nrm[1] * 0.09, x2: c[0] + nrm[0] * 0.09, y2: c[1] + nrm[1] * 0.09, class: 'tick' }, g);
      }
    }
  }
  function norm(a, b) { const dx = a[0] - b[0], dy = a[1] - b[1], l = Math.hypot(dx, dy); return [dx / l, dy / l]; }

  /* ======================= ボタン ======================= */
  function updateTools() {
    const has = !!S.sel && !S.done;
    $('#bCw').disabled = !has; $('#bCcw').disabled = !has; $('#bFlip').disabled = !has;
    $('#bFlip').style.display = S.stage && S.stage.flip === false ? 'none' : '';
    $('#bInspect').classList.toggle('on', S.inspect);
    const fr = !!S.free;
    $('#bHint').style.display = fr ? 'none' : '';
    const cut = !fr && S.pz && !!S.pz.cut;
    $('#bCut').style.display = cut ? '' : 'none';
    $('#bUncut').style.display = cut ? '' : 'none';
    if (cut) {
      $('#bCut').classList.toggle('on', !!S.cutMode);
      $('#bCut').disabled = !!S.done;
      $('#bUncut').disabled = !!S.done || !(S.cutHist && S.cutHist.length);
    }
    $('#bSave').style.display = fr ? '' : 'none';
    $('#bWorks').style.display = fr ? '' : 'none';
    $('#bDel').style.display = fr ? '' : 'none';
    if (fr) {
      $('#bSave').disabled = !placedPieces().length;
      $('#bDel').disabled = !S.sel;
      $('#bWorks').disabled = !(save.works || []).length;
    }
  }
  function updateHelp() {
    $('#help').innerHTML = S.inspect
      ? rb('□ は {直角|ちょっかく}。{同|おな}じ {数|かず}の {印|しるし}が ついた {辺|へん}は、{同|おな}じ {長|なが}さ。')
      : S.cutMode ? rb('{辺|へん}の {上|うえ}の {点|てん}を 2つ えらぶと、まっすぐ {切|き}れるよ。')
      : S.free ? rb(S.stage.fixed ? '7まいの {板|いた}で {作|つく}ろう。' : 'おきばから {出|だ}す。おきばに もどすと {消|き}える。')
    : rb('ドラッグで {動|うご}かす。{選|えら}んだ ピースを もう {一度|いちど} タップすると {回|まわ}るよ。');
  }
  $('#bCut').onclick = () => setCutMode(!S.cutMode);
  $('#bUncut').onclick = () => uncut();
  $('#bCw').onclick = () => rotate(S.sel, 1);
  $('#bCcw').onclick = () => rotate(S.sel, -1);
  $('#bFlip').onclick = () => flip(S.sel);
  $('#bHint').onclick = () => {
    if (S.done || S.hint >= 1) return;
    S.hint = 1;
    if (!S.free) { save.hintSeen = save.hintSeen || {}; save.hintSeen[pk(S.pz.id)] = true; writeSave(); }
    drawHint();
  };
  $('#bInspect').onclick = () => { S.inspect = !S.inspect; updateTools(); updateHelp(); drawInspect(); };
  $('#bReset').onclick = () => {
    if (S.free) { if (placedPieces().length && confirm('ならべた いたを ぜんぶ けしますか？')) openFree(S.free.set); return; }
    if (!S.booming) openPuzzle(S.si, S.pi, { keepTime: true });
  };
  $('#bFree').onclick = () => openFree(save.freeSet || 0);
  $('#bSave').onclick = saveWork;
  $('#bWorks').onclick = showWorks;
  $('#bDel').onclick = () => removePiece(S.sel);
  $('#worksClose').onclick = () => $('#works').classList.remove('on');
  $('#toMap').onclick = () => { hush(); pendingStage = null; showMap(); };
  document.querySelectorAll('#modeSw button').forEach(b => {
    b.onclick = () => { save.mode = b.dataset.mode; writeSave(); showMap(); };
  });
  $('#bTutorial').onclick = () => { pendingStage = null; openPuzzle(-1, 0); };
  $('#bHowto').onclick = () => { $('#map').classList.remove('on'); $('#howto').classList.add('on'); $('#howto').scrollTop = 0; };
  $('#howtoBack').onclick = showMap;
  $('#howtoTry').onclick = () => { $('#howto').classList.remove('on'); pendingStage = null; openPuzzle(-1, 0); };
  $('#cAgain').onclick = () => openPuzzle(S.si, S.pi, { free: true });
  $('#cNext').onclick = () => {
    if (S.stage.tutorial && S.pi === S.stage.puzzles.length - 1) {
      const go = pendingStage; pendingStage = null;
      if (go != null) openStage(go); else showMap();
      return;
    }
    if (S.pi < S.stage.puzzles.length - 1) openPuzzle(S.si, S.pi + 1);
    else if (S.si < D.stages.length - 1) openPuzzle(S.si + 1, 0);
    else showMap();
  };
  $('#resetSave').onclick = () => {
    if (confirm('クリアの きろくを ぜんぶ けしますか？')) { save = { cleared: {}, found: {}, silver: {}, hintSeen: {}, best: {}, tutorialDone: save.tutorialDone, works: save.works, freeSet: save.freeSet, mode: save.mode }; writeSave(); showMap(); }
  };

  /* ======================= れんしゅうの 指 =======================
     いま やること（タップ・うら返す・ドラッグ）を、指の アニメで 見せる。文字は 一言だけ。 */
  const handEl = $('#hand'), handLab = $('#handLabel');
  let guideKey = '', guideAnim = null;
  function toScreenPt([x, y]) {
    const m = svg.getScreenCTM();
    return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
  }
  function guideNow() {
    if (!S.stage || !S.stage.tutorial || S.done || S.booming || drag || !$('#play').classList.contains('on') || $('#clear').classList.contains('on')) return null;
    const slots = S.pz.solutions[0];
    const fits = (p, sl) => p.type === sl.t && E.samePolygon(world(p), sl.p, 1e-4);
    const slot = slots.find(sl => !S.pieces.some(p => fits(p, sl)));
    if (!slot) return null;
    const free = S.pieces.filter(p => p.type === slot.t && !slots.some(sl => fits(p, sl)));
    const pl = E.placementFromPolygon(TYPES[slot.t].local, slot.p);
    // 向きが そろっている ピースを 先に えらぶ
    const p = free.find(q => q.flip === pl.flip && q.k === pl.k) || free[0];
    if (!p) return null;
    const at = toScreenPt(E.centroid(E.orient(world(p))));
    if (p.flip !== pl.flip) {
      if (S.sel !== p) return { act: 'tap', at, label: 'タップ' };
      const r = $('#bFlip').getBoundingClientRect();
      return { act: 'tap', at: [r.left + r.width / 2, r.top + r.height / 2], label: 'うら{返|がえ}す' };
    }
    if (p.k !== pl.k) return { act: 'tap', at, label: S.sel === p ? 'タップで {回|まわ}す' : 'タップ' };
    return { act: 'drag', at, to: toScreenPt(E.centroid(E.orient(slot.p))), label: 'ドラッグ' };
  }
  function updateGuide() {
    const g = guideNow();
    const key = g ? [g.act, g.label, ...g.at.map(Math.round), ...(g.to || []).map(Math.round)].join(',') : '';
    if (key === guideKey) return;
    guideKey = key;
    if (guideAnim) { guideAnim.cancel(); guideAnim = null; }
    handEl.classList.toggle('on', !!g);
    if (!g) return;
    handLab.innerHTML = rb(g.label);
    handEl.classList.toggle('up', Math.max(g.at[1], (g.to || g.at)[1]) > innerHeight - 110); // 下の はしでは 文字を 上に
    const T = (pt, sc) => `translate(${pt[0] - 20}px, ${pt[1] - 2}px) scale(${sc})`;
    if (g.act === 'tap') {
      guideAnim = handEl.animate([
        { transform: T(g.at, 1), opacity: 1 },
        { transform: T(g.at, 0.82), offset: 0.35 },
        { transform: T(g.at, 1), offset: 0.6 },
        { transform: T(g.at, 1), opacity: 1 },
      ], { duration: 1000, iterations: Infinity, easing: 'ease-in-out' });
    } else {
      guideAnim = handEl.animate([
        { transform: T(g.at, 1), opacity: 0 },
        { transform: T(g.at, 1), opacity: 1, offset: 0.1 },
        { transform: T(g.at, 0.82), offset: 0.22 },
        { transform: T(g.to, 0.82), offset: 0.7, easing: 'ease-out' },
        { transform: T(g.to, 1), offset: 0.8 },
        { transform: T(g.to, 1), opacity: 0 },
      ], { duration: 2200, iterations: Infinity, easing: 'ease-in-out' });
    }
  }
  setInterval(updateGuide, 200);

  document.addEventListener('keydown', e => {
    if (!$('#play').classList.contains('on') || $('#clear').classList.contains('on') || S.booming) return;
    const p = S.sel, k = e.key.toLowerCase();
    if (k === 'r') rotate(p, 1);
    else if (k === 'e') rotate(p, -1);
    else if (k === 'f' && S.stage.flip !== false) flip(p);
    else if (k === 'h') $('#bHint').click();
    else if (k === 'c' && S.pz && S.pz.cut) $('#bCut').click();
    else if (k === 's') $('#bInspect').click();
    else if (k === 'escape') select(null);
    else if (S.free && (k === 'delete' || k === 'backspace')) { e.preventDefault(); removePiece(p); }
    else if (p && !S.done && k.startsWith('arrow')) {
      e.preventDefault();
      const st = gridStep() || 0.25;
      if (S.stage.lattice === 'tri') { // 三角格子：上下は ななめ（格子の向き）にうごかす
        p.x += k === 'arrowleft' ? -st : k === 'arrowright' ? st : k === 'arrowup' ? -st / 2 : st / 2;
        p.y += k === 'arrowup' ? -st * E.TRI_H : k === 'arrowdown' ? st * E.TRI_H : 0;
      } else {
        p.x += k === 'arrowleft' ? -st : k === 'arrowright' ? st : 0;
        p.y += k === 'arrowup' ? -st : k === 'arrowdown' ? st : 0;
      }
      settle(p, 8, false);
      drawInspect();
    }
  });

  // 画面の大きさが変わったら、置き場のピースだけ並べなおす（はめたピースはそのまま）
  let rT;
  window.addEventListener('resize', () => {
    clearTimeout(rT);
    rT = setTimeout(() => {
      if (!$('#play').classList.contains('on') || !S.pz) return;
      const wrap = $('#boardwrap');
      if (wrap.clientWidth + 'x' + wrap.clientHeight === S.size) return;
      S.group = null;
      const r = S.result;
      if (S.free) { if (!S.stage.fixed) S.pieces.forEach(p => { p.inTray = !!p.palette; }); }
      else if (S.copy || S.pz.goal) { /* 同じ形モード・かげ絵の ない 問題は おきばに あるかを そのまま 使う */ }
      else S.pieces.forEach((p, i) => { p.inTray = !(r && r.inside[i]); });
      layout(false);
      select(S.done ? null : S.sel);
    }, 150);
  });

  // テスト用にのぞき口を出す（遊びには使わない）
  window.__zukei = { S, E, TYPES, setCutMode, doCut, uncut, origToWorld, world, openPuzzle: (a, b, o) => openPuzzle(a, b, o), openFree, saveWork, showWorks, downloadPDF, downloadJPEG, removePiece, guideNow, save: () => save, boom, timeSounds, say, fanfare, introBGM, allClearMusic, stageClearMusic, boomSound, rotate, flip, settle, evaluate };

  updateTools();
  showMap();
})();
