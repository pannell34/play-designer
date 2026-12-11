// court.js: the court, the play model and the animation timeline.
// Shared by the editor, Play mode and the video export, so the video
// always looks exactly like the app.
(function () {
  'use strict';
  const PD = (window.PD = window.PD || {});

  // ---------- Court (feet). Basket at the top, half-court line at the bottom.
  const COURT_W = 50, COURT_H = 47;
  const COL_W = 5, ROW_H = 4.7;              // 10 columns (A-J) x 10 rows (1-10)
  const COLS = 'ABCDEFGHIJ';
  const RIM = { x: 25, y: 5.25 }, RIM_R = 0.75;
  const ARC_R = 19.75;                       // high school 3-point line (19' 9")
  const LANE_L = 19, LANE_R = 31, FT_Y = 19, FT_R = 6;
  const PR = 2.3;                            // player radius
  const BALL_R = 0.95;
  const BENCH = { y0: 48.7, y1: 57.0, cy: 53.5, r: 2.6, xs: [5.5, 15.25, 25, 34.75, 44.5] };
  const VIEW = { x0: -2.7, x1: 50.8, y0: -3.1, yPlay: 47.9, yDraw: 57.5 };
  const PLAYERS = ['1', '2', '3', '4', '5'];
  const COLORS = { 1: '#E11D48', 2: '#2563EB', 3: '#059669', 4: '#7C3AED', 5: '#1F2937' };

  Object.assign(PD, { COURT_W, COURT_H, COL_W, ROW_H, COLS, RIM, PR, BENCH, VIEW, PLAYERS, COLORS });

  // ---------- Small helpers
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const copyPos = (o) => { const r = {}; for (const k in o) if (o[k]) r[k] = { x: o[k].x, y: o[k].y }; return r; };
  const easeInOut = (u) => u * u * (3 - 2 * u);
  PD.clamp = clamp; PD.dist = dist;

  function cellOf(p) {
    const c = clamp(Math.floor(p.x / COL_W), 0, 9);
    const r = clamp(Math.floor(p.y / ROW_H), 0, 9);
    return COLS[c] + (r + 1);
  }
  function cellCenter(name) {
    const c = COLS.indexOf(name[0].toUpperCase()), r = parseInt(name.slice(1), 10) - 1;
    return { x: c * COL_W + COL_W / 2, y: r * ROW_H + ROW_H / 2 };
  }
  function clampCourt(p) { return { x: clamp(p.x, 0.6, COURT_W - 0.6), y: clamp(p.y, 0.6, COURT_H - 0.6) }; }
  PD.cellOf = cellOf; PD.cellCenter = cellCenter; PD.clampCourt = clampCourt;

  // Ramer-Douglas-Peucker: turns a finger's wobbly trail into a few clean points.
  function simplify(pts, eps) {
    if (pts.length < 3) return pts.slice();
    const keep = new Array(pts.length).fill(false);
    keep[0] = keep[pts.length - 1] = true;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      let best = -1, bi = -1;
      for (let i = a + 1; i < b; i++) {
        const d = segDist(pts[i], pts[a], pts[b]);
        if (d > best) { best = d; bi = i; }
      }
      if (best > eps) { keep[bi] = true; stack.push([a, bi], [bi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  function segDist(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    if (!L) return dist(p, a);
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L, 0, 1);
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  }
  PD.simplify = simplify; PD.segDist = segDist;

  // Centripetal Catmull-Rom: a smooth curve through the points (no loops or cusps).
  function lerpT(p, q, ta, tb, t) { const u = (t - ta) / (tb - ta); return { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u }; }
  function crSeg(p0, p1, p2, p3, n, out) {
    const k = (a, b) => Math.max(1e-4, Math.sqrt(dist(a, b)));
    const t0 = 0, t1 = t0 + k(p0, p1), t2 = t1 + k(p1, p2), t3 = t2 + k(p2, p3);
    for (let i = 1; i <= n; i++) {
      const t = t1 + (t2 - t1) * i / n;
      const A1 = lerpT(p0, p1, t0, t1, t), A2 = lerpT(p1, p2, t1, t2, t), A3 = lerpT(p2, p3, t2, t3, t);
      const B1 = lerpT(A1, A2, t0, t2, t), B2 = lerpT(A2, A3, t1, t3, t);
      out.push(lerpT(B1, B2, t1, t2, t));
    }
  }

  // A path the animation can walk along at an even speed.
  function makePath(raw) {
    const pts = raw.filter((p, i) => i === 0 || dist(p, raw[i - 1]) > 0.05);
    let dense;
    if (pts.length === 1) dense = [pts[0], { x: pts[0].x, y: pts[0].y }];
    else if (pts.length === 2) dense = pts.slice();
    else {
      dense = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const p1 = pts[i], p2 = pts[i + 1];
        const p0 = i ? pts[i - 1] : { x: 2 * p1.x - p2.x, y: 2 * p1.y - p2.y };
        const p3 = i + 2 < pts.length ? pts[i + 2] : { x: 2 * p2.x - p1.x, y: 2 * p2.y - p1.y };
        crSeg(p0, p1, p2, p3, Math.max(4, Math.ceil(dist(p1, p2) / 0.35)), dense);
      }
    }
    const cum = [0];
    for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + dist(dense[i - 1], dense[i]));
    const len = cum[cum.length - 1];
    function idx(s) {
      let lo = 0, hi = cum.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
      return lo;
    }
    return {
      pts: dense, cum, len,
      at(s) {
        s = clamp(s, 0, len);
        const i = idx(s), a = dense[i], b = dense[Math.min(i + 1, dense.length - 1)];
        const seg = cum[Math.min(i + 1, cum.length - 1)] - cum[i];
        const u = seg > 0 ? (s - cum[i]) / seg : 0;
        return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
      },
      dirAt(s) {
        if (len < 1e-3) return null;
        s = clamp(s, 0, len);
        let i = idx(s);
        if (i >= dense.length - 1) i = dense.length - 2;
        // look a little around s so tiny wiggles don't flip the arrow
        const a = this.at(Math.max(0, s - 0.6)), b = this.at(Math.min(len, s + 0.6));
        const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
      },
    };
  }
  PD.makePath = makePath;

  // ---------- The play model
  // play = { id, name, start: {1:{x,y}|null,...}, ball: '1', steps: [{ moves: {p: {kind:'cut'|'screen', pts:[{x,y}], wait}}, ball: null|{type:'pass',to}|{type:'shot'}, note }], options: [{type:'pass',to}|{type:'shot'}] }
  function blankPlay(name) {
    return { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name || 'New play', updated: Date.now(),
      start: { 1: null, 2: null, 3: null, 4: null, 5: null }, ball: '1', steps: [], options: [] };
  }
  PD.blankPlay = blankPlay;

  // Works out where everyone is before and after every step, and who has the ball.
  function simulate(play) {
    const pos = {};
    PLAYERS.forEach((p) => { if (play.start && play.start[p]) pos[p] = { x: play.start[p].x, y: play.start[p].y }; });
    let holder = play.ball && pos[play.ball] ? play.ball : null;
    const h = holder, startPos = copyPos(pos);
    const steps = [];
    (play.steps || []).forEach((s, i) => {
      const sp = copyPos(pos), h0 = holder, moves = [];
      PLAYERS.forEach((p) => {
        const m = s.moves && s.moves[p];
        if (!m || !pos[p] || !m.pts || !m.pts.length) return;
        const kind = p === h0 ? 'dribble' : m.kind === 'screen' ? 'screen' : 'cut';
        const to = m.pts[m.pts.length - 1];
        moves.push({ p, kind, wait: +m.wait || 0, path: makePath([sp[p]].concat(m.pts)), from: sp[p], to: { x: to.x, y: to.y } });
        pos[p] = { x: to.x, y: to.y };
      });
      let ball = null;
      if (s.ball && h0) {
        if (s.ball.type === 'pass' && s.ball.to !== h0 && pos[s.ball.to]) { ball = { type: 'pass', from: h0, to: s.ball.to }; holder = s.ball.to; }
        else if (s.ball.type === 'shot') { ball = { type: 'shot', from: h0 }; holder = null; }
      }
      steps.push({ i, startPos: sp, endPos: copyPos(pos), h0, h1: holder, moves, ball, note: (s.note || '').trim(), empty: !moves.length && !ball });
    });
    const options = [];
    (play.options || []).forEach((o, j) => {
      if (!holder) return;
      if (o.type === 'shot') options.push({ type: 'shot', from: holder, j });
      else if (o.type === 'pass' && o.to !== holder && pos[o.to]) options.push({ type: 'pass', from: holder, to: o.to, j });
    });
    return { startPos, h, steps, endPos: copyPos(pos), endHolder: holder, options };
  }
  PD.simulate = simulate;

  // ---------- Words for captions
  function moveText(m) {
    const at = cellOf(m.to);
    const wait = m.wait ? 'waits, then ' : '';
    if (m.kind === 'dribble') return `${m.p} ${wait}dribbles to ${at}`;
    if (m.kind === 'screen') return m.path.len < 2.5 ? `${m.p} sets a screen at ${at}` : `${m.p} ${wait}goes to set a screen at ${at}`;
    return `${m.p} ${wait}cuts to ${at}`;
  }
  function ballText(b) {
    if (!b) return '';
    return b.type === 'shot' ? `${b.from} shoots` : `${b.from} passes to ${b.to}`;
  }
  function optionText(o) { return o.type === 'shot' ? `${o.from} shoots` : `Pass to ${o.to}`; }
  function stepText(st) {
    if (st.note) return st.note;
    const parts = st.moves.map(moveText);
    if (st.ball) parts.push(ballText(st.ball));
    return parts.length ? parts.join('. ') + '.' : 'Nothing happens in this step yet.';
  }
  PD.moveText = moveText; PD.ballText = ballText; PD.optionText = optionText; PD.stepText = stepText;

  // ---------- Timeline: every step, then every option, one after another.
  const SPEED = { cut: 11, dribble: 9.5, screen: 7.5 }; // feet per second at Normal
  function ballDur(b, pos, mult) {
    if (b.type === 'shot') return 1.25 / mult;
    return clamp(dist(pos[b.from], pos[b.to]) / 30, 0.5, 1.2) / mult;
  }
  function buildTimeline(sim, mult) {
    mult = mult || 1;
    const segs = [];
    sim.steps.forEach((st) => {
      if (st.empty) return;
      let D = 0;
      const mv = st.moves.map((m) => {
        const t = Math.max(0.6, m.path.len / SPEED[m.kind]) / mult;
        D = Math.max(D, t / (1 - Math.min(0.9, m.wait)));
        return { m, t };
      });
      mv.forEach((o) => { o.t0 = Math.min(0.9, o.m.wait) * D; });
      const db = st.ball ? ballDur(st.ball, st.endPos, mult) : 0;
      const gap = mv.length && db ? 0.15 / mult : 0;
      const hold = 0.55 / mult;
      segs.push({ type: 'step', st, mv, D, gap, db, hold, dur: D + gap + db + hold });
    });
    sim.options.forEach((o, k) => {
      const lead = 0.7 / mult, db = ballDur(o, sim.endPos, mult), hold = 1.1 / mult;
      segs.push({ type: 'option', o, k, lead, db, hold, dur: lead + db + hold });
    });
    const total = segs.reduce((a, s) => a + s.dur, 0);
    return { sim, segs, total, mult };
  }
  PD.buildTimeline = buildTimeline;

  const HAND = { x: 1.95, y: 1.15 }; // where the ball sits next to the player
  function heldBall(p, pos, bounce) {
    const q = pos[p];
    return { x: q.x + HAND.x, y: q.y + HAND.y, scale: bounce ? 0.82 + 0.18 * bounce : 1, alpha: 1, holder: p, dribble: bounce != null };
  }
  // A pass bends around a player standing in its way (e.g. a skip pass over the post).
  function passCtrl(a, b, others) {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (len < 6) return null;
    const n = { x: -dy / len, y: dx / len };
    let best = null;
    (others || []).forEach((o) => {
      const t = ((o.x - a.x) * dx + (o.y - a.y) * dy) / (len * len);
      if (t < 0.12 || t > 0.88) return;
      const ds = (o.x - a.x) * n.x + (o.y - a.y) * n.y;
      const need = PR + 1.2 - Math.abs(ds);
      if (need > 0 && (!best || need > best.need)) best = { t, ds, need };
    });
    if (!best) return null;
    const side = best.ds > 0 ? -1 : 1;
    const t = clamp(best.t, 0.25, 0.75);
    const m = Math.min(len * 0.45, best.need / (2 * t * (1 - t)));
    return { x: (a.x + b.x) / 2 + n.x * side * m, y: (a.y + b.y) / 2 + n.y * side * m };
  }
  const othersOf = (pos, a, b) => Object.keys(pos).filter((k) => k !== a && k !== b).map((k) => pos[k]);
  const quad = (a, c, b, t) => ({ x: (1 - t) * (1 - t) * a.x + 2 * t * (1 - t) * c.x + t * t * b.x, y: (1 - t) * (1 - t) * a.y + 2 * t * (1 - t) * c.y + t * t * b.y });
  PD.passCtrl = passCtrl;

  function flight(b, pos, u) {
    const a = pos[b.from];
    const s = { x: a.x + HAND.x, y: a.y + HAND.y };
    if (b.type === 'shot') {
      const e = easeInOut(u);
      return { x: s.x + (RIM.x - s.x) * e, y: s.y + (RIM.y - s.y) * e, scale: 1 + 0.85 * Math.sin(Math.PI * u), alpha: 1, air: true };
    }
    const t = pos[b.to], e = 1 - (1 - u) * (1 - u);
    const d = { x: t.x + HAND.x * 0.4, y: t.y + HAND.y * 0.4 };
    const c = passCtrl(a, t, othersOf(pos, b.from, b.to));
    const q = c ? quad(s, { x: c.x + HAND.x * 0.7, y: c.y + HAND.y * 0.7 }, d, e) : { x: s.x + (d.x - s.x) * e, y: s.y + (d.y - s.y) * e };
    return { x: q.x, y: q.y, scale: 1 + 0.25 * Math.sin(Math.PI * u), alpha: 1, air: true };
  }
  function afterBall(b, pos, u) {
    if (b.type === 'shot') return { x: RIM.x, y: RIM.y, scale: 0.9 - 0.3 * u, alpha: Math.max(0, 1 - u * 1.6), swish: u };
    return heldBall(b.to, pos);
  }

  // Where everything is at time t into segment k (k = segs.length means "the end").
  function frameAt(tl, k, t) {
    const { segs, sim } = tl;
    if (!segs.length || k >= segs.length) {
      const pos = sim.endPos;
      return { pos, ball: sim.endHolder ? heldBall(sim.endHolder, pos) : null, kind: 'end' };
    }
    const seg = segs[k];
    if (seg.type === 'step') {
      const st = seg.st, pos = copyPos(st.startPos);
      let bounce = null;
      seg.mv.forEach((o) => {
        const u = clamp((t - o.t0) / o.t, 0, 1);
        pos[o.m.p] = o.m.path.at(easeInOut(u) * o.m.path.len);
        if (o.m.p === st.h0 && u > 0 && u < 1) bounce = Math.abs(Math.cos(Math.PI * 2.4 * (t - o.t0)));
      });
      let ball = null;
      const tb = t - seg.D - seg.gap;
      if (st.h0) {
        if (!st.ball || tb <= 0) ball = heldBall(st.h0, pos, bounce);
        else if (tb < seg.db) ball = flight(st.ball, st.endPos, tb / seg.db);
        else ball = afterBall(st.ball, st.endPos, clamp((tb - seg.db) / seg.hold, 0, 1));
      }
      return { pos, ball, kind: 'step', seg };
    }
    const pos = sim.endPos, o = seg.o;
    const tb = t - seg.lead;
    let ball;
    if (tb <= 0) ball = heldBall(o.from, pos);
    else if (tb < seg.db) ball = flight(o, pos, tb / seg.db);
    else ball = afterBall(o, pos, clamp((tb - seg.db) / seg.hold, 0, 1));
    return { pos, ball, kind: 'option', seg };
  }
  PD.frameAt = frameAt;

  // ---------- Lines (what gets drawn for a step or an option)
  // mode 'draw': players stand at the END of their line (ghost at the start).
  // mode 'play': players stand at the START (the line shows where they're going).
  function stepLines(st, mode) {
    const lines = [];
    st.moves.forEach((m) => {
      lines.push({ type: m.kind, p: m.p, color: COLORS[m.p], path: m.path, trimS: PR + 0.15, trimE: mode === 'draw' ? PR + 0.2 : 0.2, wait: m.wait });
    });
    if (st.ball) lines.push(ballLine(st.ball, st.endPos));
    return lines;
  }
  function ballLine(b, pos, num) {
    if (b.type === 'shot') return { type: 'shot', from: pos[b.from], num, p: b.from };
    return { type: 'pass', from: pos[b.from], to: pos[b.to], ctrl: passCtrl(pos[b.from], pos[b.to], othersOf(pos, b.from, b.to)), num, p: b.from, to_p: b.to };
  }
  PD.stepLines = stepLines; PD.ballLine = ballLine;

  // ---------- Drawing (canvas). L = { s: px per foot, ox, oy } maps feet to pixels.
  const X = (L, x) => L.ox + x * L.s, Y = (L, y) => L.oy + y * L.s;

  const courtCache = new Map();
  function courtLayer(L, w, h, grid, dpr) {
    const key = [w, h, grid, L.s.toFixed(3), L.ox.toFixed(1), L.oy.toFixed(1), dpr].join('|');
    let c = courtCache.get(key);
    if (c) return c;
    if (courtCache.size > 6) courtCache.clear();
    c = document.createElement('canvas');
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    paintCourt(ctx, L, w, h, grid);
    courtCache.set(key, c);
    return c;
  }

  function paintCourt(ctx, L, w, h, grid) {
    const s = L.s;
    ctx.fillStyle = '#0D1322';
    ctx.fillRect(0, 0, w, h);
    // hardwood
    const x0 = X(L, 0), y0 = Y(L, 0), cw = COURT_W * s, ch = COURT_H * s;
    const g = ctx.createLinearGradient(x0, y0, x0 + cw, y0 + ch);
    g.addColorStop(0, '#E9C08A'); g.addColorStop(0.5, '#DDAE73'); g.addColorStop(1, '#D29F63');
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, cw, ch);
    for (let i = 0, x = 0; x < COURT_W; i++, x += 1.25) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(120,70,20,0.07)' : i % 3 === 1 ? 'rgba(255,255,255,0.05)' : 'rgba(120,70,20,0.025)';
      ctx.fillRect(X(L, x), y0, 1.25 * s, ch);
    }
    // painted lane and center circle
    const paint = '#1D3D7A';
    ctx.fillStyle = paint;
    ctx.fillRect(X(L, LANE_L), Y(L, 0), (LANE_R - LANE_L) * s, FT_Y * s);
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, y0, cw, ch); ctx.clip();
    ctx.beginPath(); ctx.arc(X(L, 25), Y(L, COURT_H), 6 * s, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // lines
    const lw = Math.max(1.6, 0.2 * s);
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = lw; ctx.lineCap = 'butt';
    ctx.strokeRect(x0, y0, cw, ch);
    ctx.strokeRect(X(L, LANE_L), Y(L, 0), (LANE_R - LANE_L) * s, FT_Y * s);
    // free-throw circle: solid outside the lane, dashed inside
    ctx.beginPath(); ctx.arc(X(L, 25), Y(L, FT_Y), FT_R * s, 0, Math.PI); ctx.stroke();
    ctx.save(); ctx.setLineDash([1.2 * s, 1.0 * s]);
    ctx.beginPath(); ctx.arc(X(L, 25), Y(L, FT_Y), FT_R * s, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.restore();
    // three-point line
    const ax = RIM.x - ARC_R, bx = RIM.x + ARC_R;
    ctx.beginPath();
    ctx.moveTo(X(L, ax), Y(L, 0)); ctx.lineTo(X(L, ax), Y(L, RIM.y));
    ctx.arc(X(L, RIM.x), Y(L, RIM.y), ARC_R * s, Math.PI, 0, true);
    ctx.lineTo(X(L, bx), Y(L, 0));
    ctx.stroke();
    // center circle (half)
    ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, cw, ch); ctx.clip();
    ctx.beginPath(); ctx.arc(X(L, 25), Y(L, COURT_H), 6 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(X(L, 25), Y(L, COURT_H), 2 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    // lane blocks and hash marks
    ctx.fillStyle = '#FFFFFF';
    [[LANE_L, -1], [LANE_R, 1]].forEach(([lx, sgn]) => {
      const bx0 = sgn < 0 ? lx - 0.7 : lx;
      ctx.fillRect(X(L, bx0), Y(L, 7), 0.7 * s, 1 * s);
      [11, 14, 17].forEach((yy) => ctx.fillRect(X(L, bx0), Y(L, yy), 0.7 * s, Math.max(1.5, 0.17 * s)));
    });
    // backboard and rim
    ctx.lineWidth = Math.max(2.5, 0.35 * s);
    ctx.beginPath(); ctx.moveTo(X(L, 22), Y(L, 4)); ctx.lineTo(X(L, 28), Y(L, 4)); ctx.stroke();
    ctx.lineWidth = Math.max(1.5, 0.18 * s);
    ctx.beginPath(); ctx.moveTo(X(L, 25), Y(L, 4)); ctx.lineTo(X(L, 25), Y(L, RIM.y - RIM_R)); ctx.stroke();
    ctx.strokeStyle = '#F97316'; ctx.lineWidth = Math.max(2, 0.24 * s);
    ctx.beginPath(); ctx.arc(X(L, RIM.x), Y(L, RIM.y), RIM_R * s, 0, Math.PI * 2); ctx.stroke();

    if (grid) paintGrid(ctx, L, paint);
  }

  function paintGrid(ctx, L, paint) {
    const s = L.s;
    const path = () => {
      ctx.beginPath();
      for (let c = 1; c < 10; c++) { ctx.moveTo(X(L, c * COL_W), Y(L, 0)); ctx.lineTo(X(L, c * COL_W), Y(L, COURT_H)); }
      for (let r = 1; r < 10; r++) { ctx.moveTo(X(L, 0), Y(L, r * ROW_H)); ctx.lineTo(X(L, COURT_W), Y(L, r * ROW_H)); }
    };
    ctx.save();
    ctx.lineWidth = Math.max(1, 0.1 * s);
    ctx.strokeStyle = 'rgba(25,35,60,0.42)';
    path(); ctx.stroke();
    // lighter lines on the dark paint so the grid shows there too
    ctx.beginPath();
    ctx.rect(X(L, LANE_L), Y(L, 0), (LANE_R - LANE_L) * s, FT_Y * s);
    ctx.arc(X(L, 25), Y(L, COURT_H), 6 * s, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    path(); ctx.stroke();
    ctx.restore();
    // labels: A-J across the top, 1-10 down the side
    const fs = Math.max(11, 1.55 * s);
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `700 ${fs}px -apple-system, system-ui, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let c = 0; c < 10; c++) ctx.fillText(COLS[c], X(L, c * COL_W + COL_W / 2), Y(L, -1.55));
    for (let r = 0; r < 10; r++) ctx.fillText(String(r + 1), X(L, -1.35), Y(L, r * ROW_H + ROW_H / 2));
  }

  function haloStroke(ctx, w) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = w + 2.2;
    ctx.stroke();
    ctx.restore();
  }

  function arrowHead(ctx, L, tip, dir, color, size) {
    const s = L.s, len = size * s, half = size * 0.55 * s;
    const bx = X(L, tip.x) - dir.x * len, by = Y(L, tip.y) - dir.y * len;
    ctx.beginPath();
    ctx.moveTo(X(L, tip.x), Y(L, tip.y));
    ctx.lineTo(bx - dir.y * half, by + dir.x * half);
    ctx.lineTo(bx + dir.y * half, by - dir.x * half);
    ctx.closePath();
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = color; ctx.fill();
    ctx.restore();
  }

  function drawMoveLine(ctx, L, ln, alpha) {
    const s = L.s, path = ln.path, w = Math.max(2.4, 0.34 * s);
    const a = Math.min(ln.trimS, path.len), b = Math.max(a, path.len - ln.trimE);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = ln.color; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const dirEnd = path.dirAt(path.len) || { x: 0, y: -1 };
    if (ln.type === 'screen') {
      if (path.len >= 2.5 && b - a > 0.3) {
        ctx.beginPath();
        for (let t = a; t <= b; t += 0.25) { const p = path.at(t); t === a ? ctx.moveTo(X(L, p.x), Y(L, p.y)) : ctx.lineTo(X(L, p.x), Y(L, p.y)); }
        const pe = path.at(b); ctx.lineTo(X(L, pe.x), Y(L, pe.y));
        haloStroke(ctx, w); ctx.stroke();
      }
      // the screen bar sits just in front of where the screener stands
      const end = path.at(path.len), off = ln.barOff != null ? ln.barOff : PR + 0.55, half = 1.7;
      const c = { x: end.x + dirEnd.x * off, y: end.y + dirEnd.y * off };
      ctx.beginPath();
      ctx.moveTo(X(L, c.x - dirEnd.y * half), Y(L, c.y + dirEnd.x * half));
      ctx.lineTo(X(L, c.x + dirEnd.y * half), Y(L, c.y - dirEnd.x * half));
      ctx.lineWidth = w * 1.5; ctx.lineCap = 'butt';
      haloStroke(ctx, w * 1.5); ctx.stroke();
      ctx.restore();
      return;
    }
    if (b - a < 0.4) { ctx.restore(); return; }
    const headLen = 1.35;
    const end = Math.max(a, b - headLen * 0.85);
    ctx.beginPath();
    if (ln.type === 'dribble') {
      const lam = 2.1, amp = 0.62, straight = 1.0;
      let first = true;
      for (let t = a; t <= end; t += 0.18) {
        const p = path.at(t), d = path.dirAt(t) || dirEnd;
        const taper = Math.min(1, (end - t) / straight, (t - a) / 0.6);
        const o = amp * Math.sin((2 * Math.PI * (t - a)) / lam) * Math.max(0, taper);
        const q = { x: p.x - d.y * o, y: p.y + d.x * o };
        if (first) { ctx.moveTo(X(L, q.x), Y(L, q.y)); first = false; } else ctx.lineTo(X(L, q.x), Y(L, q.y));
      }
      const pe = path.at(end); ctx.lineTo(X(L, pe.x), Y(L, pe.y));
    } else {
      for (let t = a; t <= end; t += 0.25) { const p = path.at(t); t === a ? ctx.moveTo(X(L, p.x), Y(L, p.y)) : ctx.lineTo(X(L, p.x), Y(L, p.y)); }
      const pe = path.at(end); ctx.lineTo(X(L, pe.x), Y(L, pe.y));
    }
    haloStroke(ctx, w); ctx.stroke();
    arrowHead(ctx, L, path.at(b), path.dirAt(b) || dirEnd, ln.color, headLen);
    ctx.restore();
  }

  function drawBallLine(ctx, L, ln, alpha, hl) {
    const s = L.s, w = Math.max(2.2, 0.3 * s);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    const color = ln.color || (ln.num ? (hl ? '#F59E0B' : '#B45309') : ln.type === 'shot' ? '#C2410C' : '#0B1220');
    ctx.strokeStyle = color; ctx.lineWidth = w;
    ctx.setLineDash([1.1 * s, 0.75 * s]);
    let tip, dir, mid;
    if (ln.type === 'pass') {
      const pts = [];
      if (ln.ctrl) for (let i = 0; i <= 24; i++) pts.push(quad(ln.from, ln.ctrl, ln.to, i / 24));
      else pts.push(ln.from, ln.to);
      const path = makePath(pts), a = PR + 0.3, bEnd = Math.max(a, path.len - (PR + 0.3));
      tip = path.at(bEnd);
      dir = path.dirAt(bEnd) || { x: 1, y: 0 };
      const e = Math.max(a, bEnd - 1.1);
      ctx.beginPath();
      for (let t = a; t < e; t += 0.3) { const q = path.at(t); t === a ? ctx.moveTo(X(L, q.x), Y(L, q.y)) : ctx.lineTo(X(L, q.x), Y(L, q.y)); }
      const qe = path.at(e); ctx.lineTo(X(L, qe.x), Y(L, qe.y));
      haloStroke(ctx, w); ctx.stroke();
      mid = path.at(a + (bEnd - a) * 0.62);
    } else {
      const a = ln.from, d = dist(a, RIM) || 1, u = { x: (RIM.x - a.x) / d, y: (RIM.y - a.y) / d };
      const s0 = { x: a.x + u.x * (PR + 0.3), y: a.y + u.y * (PR + 0.3) };
      tip = { x: RIM.x - u.x * 1.0, y: RIM.y - u.y * 1.0 };
      const bend = Math.min(4, d * 0.18), c = { x: (s0.x + tip.x) / 2 - u.y * bend, y: (s0.y + tip.y) / 2 + u.x * bend };
      ctx.beginPath(); ctx.moveTo(X(L, s0.x), Y(L, s0.y)); ctx.quadraticCurveTo(X(L, c.x), Y(L, c.y), X(L, tip.x), Y(L, tip.y));
      haloStroke(ctx, w); ctx.stroke();
      const dd = Math.hypot(tip.x - c.x, tip.y - c.y) || 1;
      dir = { x: (tip.x - c.x) / dd, y: (tip.y - c.y) / dd };
      mid = { x: 0.25 * s0.x + 0.5 * c.x + 0.25 * tip.x, y: 0.25 * s0.y + 0.5 * c.y + 0.25 * tip.y };
    }
    ctx.setLineDash([]);
    arrowHead(ctx, L, tip, dir, color, 1.3);
    if (ln.num) badge(ctx, L, mid, String(ln.num), hl);
    ctx.restore();
  }

  function badge(ctx, L, p, text, hl) {
    const s = L.s, r = 1.35 * s;
    ctx.save();
    ctx.beginPath(); ctx.arc(X(L, p.x), Y(L, p.y), r, 0, Math.PI * 2);
    ctx.fillStyle = hl ? '#FACC15' : '#FDE68A'; ctx.fill();
    ctx.lineWidth = Math.max(1.5, 0.16 * s); ctx.strokeStyle = '#78350F'; ctx.stroke();
    ctx.fillStyle = '#1C1917';
    ctx.font = `800 ${Math.round(1.6 * s)}px -apple-system, system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, X(L, p.x), Y(L, p.y) + 0.08 * s);
    ctx.restore();
  }

  function drawPlayer(ctx, L, pl) {
    const s = L.s, r = (pl.r || PR) * (pl.lift ? 1.14 : 1) * s, cx = X(L, pl.x), cy = Y(L, pl.y);
    ctx.save();
    ctx.globalAlpha = pl.alpha == null ? 1 : pl.alpha;
    if (!pl.ghost) {
      ctx.shadowColor = 'rgba(0,0,0,0.38)'; ctx.shadowBlur = (pl.lift ? 1.4 : 0.6) * s; ctx.shadowOffsetY = (pl.lift ? 0.5 : 0.22) * s;
    }
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = pl.ghost ? 'rgba(255,255,255,0.35)' : COLORS[pl.p]; ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = Math.max(2, 0.3 * s);
    ctx.strokeStyle = pl.ghost ? COLORS[pl.p] : '#FFFFFF';
    if (pl.ghost) ctx.setLineDash([0.6 * s, 0.45 * s]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = pl.ghost ? COLORS[pl.p] : '#FFFFFF';
    ctx.font = `800 ${Math.round(r * 1.22)}px -apple-system, system-ui, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(pl.p, cx, cy + r * 0.06);
    ctx.restore();
  }

  function drawBall(ctx, L, b) {
    if (!b || b.alpha <= 0) return;
    const s = L.s, r = BALL_R * (b.scale || 1) * s, cx = X(L, b.x), cy = Y(L, b.y);
    ctx.save();
    ctx.globalAlpha = b.alpha;
    if (b.air || b.dribble) {
      const lift = b.air ? (b.scale - 1) * 1.6 : (1 - (b.scale - 0.82) / 0.18) * 0.2;
      ctx.beginPath(); ctx.ellipse(cx + lift * s * 0.6, cy + lift * s, r * 0.9, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fill();
    }
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#FDBA74'); g.addColorStop(0.6, '#F97316'); g.addColorStop(1, '#C2410C');
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(1, r * 0.12); ctx.strokeStyle = '#431407'; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r);
    ctx.moveTo(cx - r * 0.62, cy - r * 0.78); ctx.quadraticCurveTo(cx - r * 0.15, cy, cx - r * 0.62, cy + r * 0.78);
    ctx.moveTo(cx + r * 0.62, cy - r * 0.78); ctx.quadraticCurveTo(cx + r * 0.15, cy, cx + r * 0.62, cy + r * 0.78);
    ctx.lineWidth = Math.max(0.8, r * 0.09); ctx.stroke();
    ctx.restore();
    if (b.swish != null && b.swish > 0 && b.swish < 1) {
      ctx.save();
      ctx.strokeStyle = `rgba(250,204,21,${1 - b.swish})`; ctx.lineWidth = Math.max(2, 0.3 * s);
      ctx.beginPath(); ctx.arc(X(L, RIM.x), Y(L, RIM.y), (RIM_R + 0.6 + 2.6 * b.swish) * s, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  PD.roundRect = roundRect;

  function drawBench(ctx, L, bench) {
    const s = L.s;
    ctx.save();
    roundRect(ctx, X(L, 0), Y(L, BENCH.y0), COURT_W * s, (BENCH.y1 - BENCH.y0) * s, 1.4 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = 'rgba(226,232,240,0.75)';
    ctx.font = `700 ${Math.max(10, 1.25 * s)}px -apple-system, system-ui, sans-serif`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(bench.label || 'BENCH', X(L, 1.2), Y(L, BENCH.y0 + 1.25));
    PLAYERS.forEach((p, i) => {
      ctx.beginPath(); ctx.arc(X(L, BENCH.xs[i]), Y(L, BENCH.cy), BENCH.r * s, 0, Math.PI * 2);
      ctx.setLineDash([0.5 * s, 0.45 * s]); ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.setLineDash([]);
    });
    ctx.restore();
    bench.players.forEach((pl) => drawPlayer(ctx, L, pl));
  }

  function drawLegend(ctx, L, text) {
    const s = L.s;
    ctx.save();
    roundRect(ctx, X(L, 0), Y(L, BENCH.y0), COURT_W * s, (BENCH.y1 - BENCH.y0) * s, 1.4 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill();
    const items = [['cut', 'Cut'], ['dribble', 'Dribble'], ['screen', 'Screen'], ['pass', 'Pass']];
    const fs = Math.max(11, 1.4 * s);
    ctx.font = `600 ${fs}px -apple-system, system-ui, sans-serif`;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const y = text ? BENCH.y0 + 2.6 : BENCH.cy;
    items.forEach(([type, label], i) => {
      const x0 = 1.2 + i * 12.5, x1 = x0 + 4.6;
      const color = '#E2E8F0';
      if (type === 'pass') drawBallLine(ctx, L, { type: 'pass', color: '#E2E8F0', from: { x: x0 - PR - 0.3, y }, to: { x: x1 + PR + 0.3, y } }, 1);
      else {
        const path = makePath([{ x: x0, y }, { x: type === 'screen' ? x1 - 0.6 : x1, y }]);
        drawMoveLine(ctx, L, { type, color, path, trimS: 0, trimE: 0, barOff: 0.25 }, 1);
      }
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(label, X(L, x1 + 0.9), Y(L, y));
    });
    if (text) {
      ctx.fillStyle = 'rgba(203,213,225,0.85)';
      ctx.font = `500 ${Math.max(11, 1.3 * s)}px -apple-system, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(text, X(L, 25), Y(L, BENCH.y1 - 2.0));
    }
    ctx.restore();
  }

  function drawBubble(ctx, L, b) {
    const s = L.s;
    const fs = Math.max(15, 2.1 * s);
    ctx.save();
    ctx.font = `800 ${fs}px -apple-system, system-ui, sans-serif`;
    const tw = ctx.measureText(b.text).width, pw = tw + fs * 1.1, ph = fs * 1.6;
    let cx = X(L, b.x), cy = Y(L, b.y) - 5.4 * s;
    cx = clamp(cx, pw / 2 + 4, L.w - pw / 2 - 4);
    cy = Math.max(ph / 2 + 4, cy);
    roundRect(ctx, cx - pw / 2, cy - ph / 2, pw, ph, ph / 2);
    ctx.fillStyle = 'rgba(15,23,42,0.92)'; ctx.fill();
    ctx.strokeStyle = '#FACC15'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(b.text, cx, cy + 1);
    ctx.restore();
  }

  // scene = { grid, players:[{p,x,y,ghost,alpha,lift,r}], ball, lines:[...], lineAlpha, hlNum, bench, legend, bubble, cellHi }
  function drawScene(ctx, L, w, h, scene, dpr) {
    ctx.drawImage(courtLayer(L, w, h, !!scene.grid, dpr || 1), 0, 0, w, h);
    const s = L.s;
    if (scene.cellHi && scene.grid) {
      const c = scene.cellHi;
      const cx = clamp(Math.floor(c.x / COL_W), 0, 9), cy = clamp(Math.floor(c.y / ROW_H), 0, 9);
      ctx.fillStyle = 'rgba(250,204,21,0.32)';
      ctx.fillRect(X(L, cx * COL_W), Y(L, cy * ROW_H), COL_W * s, ROW_H * s);
    }
    if (scene.bench) drawBench(ctx, L, scene.bench);
    if (scene.legend) drawLegend(ctx, L, scene.legendText);
    (scene.ghosts || []).forEach((pl) => drawPlayer(ctx, L, Object.assign({ ghost: true, alpha: 0.85 }, pl)));
    const la = scene.lineAlpha == null ? 1 : scene.lineAlpha;
    (scene.lines || []).forEach((ln) => {
      if (ln.type === 'pass' || ln.type === 'shot') drawBallLine(ctx, L, ln, la, ln.num && ln.num === scene.hlNum);
      else drawMoveLine(ctx, L, ln, la);
    });
    // draw the lifted player last so it's on top
    const pls = (scene.players || []).slice().sort((a, b) => (a.lift ? 1 : 0) - (b.lift ? 1 : 0));
    const ball = scene.ball;
    pls.forEach((pl) => drawPlayer(ctx, L, pl));
    if (ball) drawBall(ctx, L, ball);
    if (scene.bubble) drawBubble(ctx, L, scene.bubble);
  }
  PD.drawScene = drawScene;
  PD.drawBall = drawBall;
})();
