// app.js: the editor (Draw), Play mode, saved plays and sheets.
(function () {
  'use strict';
  const PD = window.PD;
  const KEY = 'playdesigner.v1';
  const SPEEDS = { slow: 0.6, normal: 1, fast: 1.5 };
  const HIT = 3.9;                      // touch radius around a player, in feet
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r2 = (p) => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 });
  const canvas = $('court'), ctx = canvas.getContext('2d');

  // ---------- The built-in play "Up"
  function upPlay() {
    return {
      id: 'up', name: 'Up', updated: Date.now(),
      start: { 1: { x: 24.4, y: 29.4 }, 2: { x: 42.5, y: 20.6 }, 3: { x: 11.5, y: 3.6 }, 4: { x: 38.5, y: 3.6 }, 5: { x: 26.6, y: 24.6 } },
      ball: '1',
      steps: [
        {
          moves: {
            1: { kind: 'cut', pts: [{ x: 20.8, y: 23.2 }, { x: 17.5, y: 16.45 }], wait: 0 },
            5: { kind: 'screen', pts: [{ x: 25.7, y: 23.8 }], wait: 0 },
          },
          ball: null,
          note: '1 dribbles left, down to D4, while 5 stays at the top of the key to set the screen.',
        },
        {
          moves: {
            1: { kind: 'cut', pts: [{ x: 20.6, y: 22.4 }, { x: 22.6, y: 27.8 }, { x: 25.8, y: 29.2 }, { x: 29.2, y: 27.6 }, { x: 31.8, y: 21.4 }, { x: 32.7, y: 13.5 }, { x: 32.5, y: 7.05 }], wait: 0 },
            5: { kind: 'cut', pts: [{ x: 17.5, y: 7.05 }], wait: 0.5 },
          },
          ball: null,
          note: "1 comes back up off 5's screen to the right block. 5 holds until 1 goes by, then dives to the left block.",
        },
      ],
      options: [{ type: 'pass', to: '5' }, { type: 'shot' }, { type: 'pass', to: '4' }, { type: 'pass', to: '3' }],
    };
  }

  // ---------- Saved data
  function load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { s = null; }
    if (!s || !Array.isArray(s.plays)) s = { v: 1, plays: [], grid: true, speed: 'normal', kind: 'cut' };
    if (!s.seeded) { s.plays.unshift(upPlay()); s.seeded = true; }
    if (!s.plays.length) s.plays.push(PD.blankPlay('New play'));
    s.plays.forEach(fixPlay);
    if (!s.plays.some((p) => p.id === s.cur)) s.cur = s.plays[0].id;
    if (s.grid == null) s.grid = true;
    if (!SPEEDS[s.speed]) s.speed = 'normal';
    if (s.kind !== 'screen') s.kind = 'cut';
    return s;
  }
  function fixPlay(p) {
    p.start = p.start || {};
    PD.PLAYERS.forEach((k) => { if (!p.start[k]) p.start[k] = null; });
    p.steps = Array.isArray(p.steps) ? p.steps : [];
    p.steps.forEach((s) => { s.moves = s.moves || {}; s.ball = s.ball || null; s.note = s.note || ''; });
    p.options = Array.isArray(p.options) ? p.options : [];
    if (!p.name) p.name = 'Play';
    return p;
  }
  let S = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { toast('Couldn\'t save. The phone\'s storage may be full.'); }
  }
  const cur = () => S.plays.find((p) => p.id === S.cur) || S.plays[0];

  // ---------- UI state
  let mode = 'draw';
  let frame = 'start';            // 'start' | step index | 'options'
  let drag = null;
  const undo = {};
  let L = null, CW = 0, CH = 0, DPR = 1;

  function commit(fn) {
    const play = cur();
    const st = (undo[play.id] = undo[play.id] || []);
    st.push(JSON.stringify(play));
    if (st.length > 100) st.shift();
    fn(play);
    play.updated = Date.now();
    save();
    refresh();
  }
  function doUndo() {
    const play = cur(), st = undo[play.id];
    if (!st || !st.length) { toast('Nothing to undo'); return; }
    const prev = fixPlay(JSON.parse(st.pop()));
    S.plays[S.plays.indexOf(play)] = prev;
    save();
    refresh();
  }

  // ---------- Layout
  function layout() {
    const V = PD.VIEW;
    const vw = V.x1 - V.x0, vh = (mode === 'draw' ? V.yDraw : V.yPlay) - V.y0;
    const vpw = window.innerWidth || document.documentElement.clientWidth || 0;
    const maxW = Math.min(Math.max(vpw, 300) - 4, 620);
    const used = document.querySelector('.top').offsetHeight + document.querySelector('.modes').offsetHeight + 14;
    const maxH = Math.max(280, (window.innerHeight || 700) - used - (mode === 'draw' ? 150 : 250));
    let w = maxW, h = (w * vh) / vw;
    if (h > maxH) { h = maxH; w = (h * vw) / vh; }
    w = Math.floor(w); h = Math.floor(h);
    DPR = Math.min(3, window.devicePixelRatio || 1);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    canvas.width = Math.round(w * DPR); canvas.height = Math.round(h * DPR);
    const s = w / vw;
    L = { s, ox: -V.x0 * s, oy: -V.y0 * s, w, h };
    CW = w; CH = h;
  }

  let pending = false;
  function requestRender() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; render(); });
  }
  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const scene = mode === 'draw' ? drawScene() : playScene();
    scene.grid = S.grid;
    PD.drawScene(ctx, L, CW, CH, scene, DPR);
  }

  // ---------- Draw mode: what's on the court
  function stepIndex() { return typeof frame === 'number' ? frame : -1; }

  // The play as it would be if the finger let go right now.
  function workingPlay() {
    const play = cur();
    if (!drag || !drag.moved || drag.line || typeof drag.frame !== 'number') return play;
    const tmp = JSON.parse(JSON.stringify(play));
    applyMove(tmp.steps[drag.frame], drag.p, drag.pts.concat([drag.cur]), false);
    return tmp;
  }
  function applyMove(step, p, pts, simple) {
    if (!pts.length) return;
    const m = step.moves[p];
    if (m) m.pts = m.pts.concat(pts);
    else step.moves[p] = { kind: S.kind, pts, wait: 0 };
  }

  function heldBall(p, pos) { return { x: pos.x + 1.95, y: pos.y + 1.15, scale: 1, alpha: 1 }; }

  function drawScene() {
    const play = workingPlay();
    const sim = PD.simulate(play);
    const sc = { players: [], lines: [], ghosts: [] };
    const dragging = drag && drag.moved && !drag.line ? drag.p : null;
    if (dragging) {
      sc.bubble = { x: drag.cur.x, y: drag.cur.y, text: drag.overBench ? 'Bench' : PD.cellOf(drag.cur) };
      if (!drag.overBench) sc.cellHi = drag.cur;
    }
    if (frame === 'start') {
      const benchPl = [];
      PD.PLAYERS.forEach((p, i) => {
        if (p === dragging) return;
        if (play.start[p]) sc.players.push({ p, x: play.start[p].x, y: play.start[p].y });
        else benchPl.push({ p, x: PD.BENCH.xs[i], y: PD.BENCH.cy, r: PD.BENCH.r });
      });
      const onBench = PD.PLAYERS.filter((p) => !play.start[p]).length;
      sc.bench = { players: benchPl, label: onBench ? 'BENCH · drag players onto the court' : 'BENCH · drag a player here to take them off' };
      if (dragging) sc.players.push({ p: dragging, x: drag.cur.x, y: drag.cur.y, lift: true });
      const bp = play.ball && (dragging === play.ball ? drag.cur : play.start[play.ball]);
      if (bp) sc.ball = heldBall(play.ball, bp);
      return sc;
    }
    if (frame === 'options') {
      Object.keys(sim.endPos).forEach((p) => sc.players.push({ p, x: sim.endPos[p].x, y: sim.endPos[p].y }));
      if (sim.endHolder) sc.ball = heldBall(sim.endHolder, sim.endPos[sim.endHolder]);
      sc.lines = sim.options.map((o, i) => PD.ballLine(o, sim.endPos, i + 1));
      sc.legend = true;
      sc.legendText = sim.endHolder ? `Tap a teammate = pass option · tap ${sim.endHolder} = shot option` : 'The play ends with a shot';
      return sc;
    }
    const st = sim.steps[frame];
    if (!st) return sc;
    st.moves.forEach((m) => { if (m.path.len >= 2.5) sc.ghosts.push({ p: m.p, x: m.from.x, y: m.from.y }); });
    Object.keys(st.endPos).forEach((p) => {
      const pos = p === dragging ? drag.cur : st.endPos[p];
      sc.players.push({ p, x: pos.x, y: pos.y, lift: p === dragging });
    });
    sc.lines = PD.stepLines(st, 'draw');
    if (st.h0) sc.ball = heldBall(st.h0, p0(st, st.h0));
    sc.legend = true;
    const benched = PD.PLAYERS.filter((p) => !play.start[p]).length;
    if (benched) sc.legendText = `${benched} still on the bench · place them in Start`;
    return sc;
    function p0(st, p) { return p === dragging ? drag.cur : st.endPos[p]; }
  }

  // ---------- Touch: drag players, tap to pass / shoot
  function toWorld(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - L.ox) / L.s, y: (e.clientY - r.top - L.oy) / L.s };
  }
  function candidates() {
    const play = cur();
    const out = [];
    if (frame === 'start') {
      PD.PLAYERS.forEach((p, i) => {
        if (play.start[p]) out.push({ p, x: play.start[p].x, y: play.start[p].y, from: 'court' });
        else out.push({ p, x: PD.BENCH.xs[i], y: PD.BENCH.cy, from: 'bench' });
      });
      return out;
    }
    const sim = PD.simulate(play);
    const pos = frame === 'options' ? sim.endPos : sim.steps[frame] ? sim.steps[frame].endPos : {};
    Object.keys(pos).forEach((p) => out.push({ p, x: pos[p].x, y: pos[p].y, from: 'court' }));
    return out;
  }
  function hitPlayer(w) {
    let best = null, bd = HIT;
    candidates().forEach((c) => {
      const d = PD.dist(c, w);
      if (d < bd) { bd = d; best = c; }
    });
    return best;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'draw' || drag) return;
    e.preventDefault();
    const w = toWorld(e);
    const hit = hitPlayer(w);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
    if (!hit) { drag = { line: true, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, w }; return; }
    drag = {
      p: hit.p, from: hit.from, frame, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false,
      base: { x: hit.x, y: hit.y }, cur: { x: hit.x, y: hit.y }, off: { x: hit.x - w.x, y: hit.y - w.y }, pts: [],
    };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 9) return;
    drag.moved = true;
    if (drag.line || drag.frame === 'options') return;
    const w = toWorld(e);
    let c = { x: w.x + drag.off.x, y: w.y + drag.off.y };
    if (drag.frame === 'start') {
      c = { x: PD.clamp(c.x, 0.6, PD.COURT_W - 0.6), y: PD.clamp(c.y, 0.6, PD.BENCH.y1 - 1) };
      drag.overBench = c.y > PD.COURT_H + 0.4;
    } else {
      c = PD.clampCourt(c);
      const last = drag.pts.length ? drag.pts[drag.pts.length - 1] : drag.base;
      if (PD.dist(last, c) >= 0.3) drag.pts.push(c);
    }
    drag.cur = c;
    requestRender();
  });
  function endDrag(e, cancelled) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag;
    drag = null;
    if (cancelled) { requestRender(); return; }
    if (d.line) { if (!d.moved) tapEmpty(d.w); requestRender(); return; }
    if (d.frame === 'start') { d.moved ? dropStart(d) : tapStart(d); }
    else if (d.frame === 'options') { if (!d.moved) tapOption(d.p); }
    else if (typeof d.frame === 'number') {
      const raw = [d.base].concat(d.pts);
      if (PD.dist(raw[raw.length - 1], d.cur) > 0.05) raw.push(d.cur);
      let len = 0;
      for (let i = 1; i < raw.length; i++) len += PD.dist(raw[i - 1], raw[i]);
      if (d.moved && len >= 1.0) addMove(d, raw);
      else if (!d.moved) tapStep(d.p);
    }
    requestRender();
  }
  canvas.addEventListener('pointerup', (e) => endDrag(e, false));
  canvas.addEventListener('pointercancel', (e) => endDrag(e, true));

  function tapStart(d) {
    if (d.from === 'bench') { toast(`Drag ${d.p} onto the court`); return; }
    commit((play) => { play.ball = d.p; });
    toast(`${d.p} has the ball`);
  }
  function dropStart(d) {
    const play = cur();
    if (d.overBench) {
      if (!play.start[d.p]) return;
      const used = play.steps.some((s) => s.moves[d.p] || (s.ball && s.ball.to === d.p));
      commit((pl) => { pl.start[d.p] = null; });
      toast(used ? `${d.p} is on the bench. ${d.p}'s moves come back if you put ${d.p} on the court again.` : `${d.p} is on the bench`);
      return;
    }
    commit((pl) => { pl.start[d.p] = r2(PD.clampCourt(d.cur)); });
  }
  function addMove(d, raw) {
    const pts = PD.simplify(raw, 0.45).slice(1).map(r2);
    if (!pts.length) return;
    commit((play) => applyMove(play.steps[d.frame], d.p, pts));
  }
  function tapStep(p) {
    const play = cur(), sim = PD.simulate(play), st = sim.steps[frame];
    if (!st) return;
    if (st.ball) {
      // this step already has its pass or shot: the next one goes in a new step
      const h = st.h1;
      if (!h) { toast('No one has the ball. It was shot.'); return; }
      const action = p === h ? { type: 'shot' } : { type: 'pass', to: p };
      const at = frame + 1;
      commit((pl) => pl.steps.splice(at, 0, { moves: {}, ball: action, note: '' }));
      frame = at;
      refresh();
      toast(`New step ${at + 1}: ` + (action.type === 'shot' ? `${h} shoots` : `${h} passes to ${p}`));
      return;
    }
    const h = st.h0;
    if (!h) { toast('No one has the ball in this step.'); return; }
    if (p === h) { commit((pl) => { pl.steps[frame].ball = { type: 'shot' }; }); toast(`${h} shoots`); }
    else { commit((pl) => { pl.steps[frame].ball = { type: 'pass', to: p }; }); toast(`${h} passes to ${p}`); }
  }
  function tapOption(p) {
    const play = cur(), sim = PD.simulate(play), h = sim.endHolder;
    if (!h) { toast('The play ends with a shot, so there\'s no ball for options.'); return; }
    const o = p === h ? { type: 'shot' } : { type: 'pass', to: p };
    const i = sim.options.findIndex((x) => x.type === o.type && (o.type === 'shot' || x.to === o.to));
    if (i >= 0) { toast(`That's already option ${i + 1}`); return; }
    commit((pl) => pl.options.push(o));
    toast(`Option ${sim.options.length + 1}: ` + (o.type === 'shot' ? `${h} shoots` : `pass to ${p}`));
  }
  function tapEmpty(w) {
    const play = cur(), sim = PD.simulate(play);
    if (typeof frame === 'number') {
      const st = sim.steps[frame];
      if (!st) return;
      let best = null, bd = 2.2;
      st.moves.forEach((m) => {
        const pts = m.path.pts;
        for (let i = 1; i < pts.length; i++) {
          const d = PD.segDist(w, pts[i - 1], pts[i]);
          if (d < bd) { bd = d; best = { move: m.p }; }
        }
      });
      if (st.ball) {
        const a = st.endPos[st.ball.from], b = st.ball.type === 'shot' ? PD.RIM : st.endPos[st.ball.to];
        const d = PD.segDist(w, a, b);
        if (d < bd) { bd = d; best = { ball: true }; }
      }
      if (best && best.move) moveSheet(best.move);
      else if (best) ballSheet();
    } else if (frame === 'options') {
      let best = -1, bd = 2.2;
      sim.options.forEach((o, i) => {
        const a = sim.endPos[o.from], b = o.type === 'shot' ? PD.RIM : sim.endPos[o.to];
        const d = PD.segDist(w, a, b);
        if (d < bd) { bd = d; best = i; }
      });
      if (best >= 0) optionSheet(best);
    }
  }

  // ---------- Draw panel
  function renderFrames() {
    const play = cur();
    let h = `<button data-f="start" class="${frame === 'start' ? 'on' : ''}">Start</button>`;
    play.steps.forEach((s, i) => { h += `<button data-f="${i}" class="${frame === i ? 'on' : ''}">${frame === i ? 'Step ' + (i + 1) : i + 1}</button>`; });
    h += '<button data-f="add" class="add">+ Step</button>';
    h += `<button data-f="options" class="opt ${frame === 'options' ? 'on' : ''}">Options${play.options.length ? ' · ' + PD.simulate(play).options.length : ''}</button>`;
    const el = $('frames');
    el.innerHTML = h;
    const on = el.querySelector('.on');
    if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  $('frames').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const f = b.dataset.f;
    if (f === 'add') addStep();
    else if (f === 'start' || f === 'options') frame = f;
    else frame = +f;
    refresh();
  });
  function addStep() {
    const play = cur();
    const i = stepIndex();
    if (i >= 0) {
      const s = play.steps[i];
      if (!Object.keys(s.moves).length && !s.ball) { toast('Draw something in this step first'); return; }
    }
    const at = i >= 0 ? i + 1 : play.steps.length;
    if (at === play.steps.length && play.steps.length) {
      const last = play.steps[play.steps.length - 1];
      if (!Object.keys(last.moves).length && !last.ball) { frame = play.steps.length - 1; refresh(); return; }
    }
    commit((pl) => pl.steps.splice(at, 0, { moves: {}, ball: null, note: '' }));
    frame = at;
    refresh();
  }

  function renderDrawPanel() {
    const play = cur();
    if (typeof frame === 'number' && frame >= play.steps.length) frame = play.steps.length ? play.steps.length - 1 : 'start';
    renderFrames();
    const sim = PD.simulate(play);
    const hint = $('hint'), tools = $('drawTools');
    if (frame === 'start') {
      const on = PD.PLAYERS.filter((p) => play.start[p]);
      hint.innerHTML = on.length < 5
        ? 'Drag players from the <b>bench</b> onto the court for their starting spots. Tap a player on the court to give them the ball.'
        : 'Drag a player to move their starting spot. Tap a player to give them the ball. Then tap <b>+ Step</b>.';
      const spots = on.length ? on.map((p) => `<b>${p}</b> ${PD.cellOf(play.start[p])}${play.ball === p ? ' 🏀' : ''}`).join(' &nbsp;·&nbsp; ') : 'No one on the court yet';
      tools.innerHTML = `<div class="note has" style="border-style:dashed">${spots}</div>
        <div class="row"><button class="bigbtn" data-act="undo">↶ Undo</button><button class="bigbtn primary" data-act="next">${play.steps.length ? 'Step 1 ➜' : '+ Add step 1'}</button></div>`;
      return;
    }
    if (frame === 'options') {
      const h = sim.endHolder;
      hint.innerHTML = h
        ? `These are the reads at the end of the play, in order. Tap a teammate to add a <b>pass</b>, or tap <b>${h}</b> (the ball) to add a <b>shot</b>.`
        : 'The last step ends with a shot, so there\'s no ball left for options.';
      let list = sim.options.map((o, i) => `<div class="item"><span class="dot num">${i + 1}</span><span class="txt">${o.type === 'shot' ? esc(o.from) + ' shoots' : 'Pass to ' + esc(o.to)}</span>
        <button class="mini" data-act="oup" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Move up">↑</button>
        <button class="mini" data-act="odown" data-i="${i}" ${i < sim.options.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>
        <button class="mini" data-act="odel" data-i="${i}" aria-label="Delete">✕</button></div>`).join('');
      if (!list) list = '<div class="empty">No options yet.</div>';
      tools.innerHTML = `<div class="list">${list}</div><div class="row"><button class="bigbtn" data-act="undo">↶ Undo</button><button class="bigbtn primary" data-act="toplay">▶︎ Watch it</button></div>`;
      return;
    }
    const st = sim.steps[frame], raw = play.steps[frame];
    const h = st ? st.h0 : null;
    hint.innerHTML = h
      ? `Drag a player to draw where they go (<b>${h}</b> has the ball, so ${h} dribbles). Tap a teammate to pass. Tap <b>${h}</b> to shoot.`
      : 'Drag a player to draw where they go. No one has the ball in this step.';
    let rows = '';
    (st ? st.moves : []).forEach((m) => {
      const wait = m.wait ? `<small>Waits ${fracName(m.wait)} of the step, then goes</small>` : `<small>${m.kind === 'dribble' ? 'Dribble' : m.kind === 'screen' ? 'Screen' : 'Cut'} · tap ⋯ to change</small>`;
      rows += `<div class="item"><span class="dot" style="background:${PD.COLORS[m.p]}">${m.p}</span><span class="txt">${esc(PD.moveText(m))}${wait}</span><button class="mini" data-act="move" data-p="${m.p}" aria-label="Change">⋯</button></div>`;
    });
    if (st && st.ball) rows += `<div class="item"><span class="dot" style="background:#F97316">🏀</span><span class="txt">${esc(PD.ballText(st.ball))}<small>${st.ball.type === 'pass' ? 'Pass' : 'Shot'} at the end of the step</small></span><button class="mini" data-act="delball" aria-label="Delete">✕</button></div>`;
    if (!rows) rows = '<div class="empty">Nothing in this step yet.</div>';
    const note = raw && raw.note ? `<button class="note has" data-act="note">📝 ${esc(raw.note)}</button>` : '<button class="note" data-act="note">📝 Add a note for this step (shows in Play and the video)</button>';
    const isLast = frame === play.steps.length - 1;
    tools.innerHTML = `<div class="seglabel">Dragging a player without the ball draws a</div>
      <div class="seg kind"><button data-kind="cut" class="${S.kind === 'cut' ? 'on' : ''}">➜ Cut</button><button data-kind="screen" class="${S.kind === 'screen' ? 'on' : ''}">⊥ Screen</button></div>
      <div class="list">${rows}</div>${note}
      <div class="row"><button class="bigbtn" data-act="undo">↶ Undo</button><button class="bigbtn danger" data-act="delstep">🗑 Delete step</button></div>
      <button class="bigbtn primary" data-act="next">${isLast ? '+ Add step ' + (frame + 2) : 'Step ' + (frame + 2) + ' ➜'}</button>`;
  }
  const fracName = (w) => (w >= 0.74 ? '¾' : w >= 0.49 ? '½' : '¼');

  $('drawTools').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.kind) { S.kind = b.dataset.kind; save(); renderDrawPanel(); return; }
    const act = b.dataset.act, play = cur();
    if (act === 'undo') doUndo();
    else if (act === 'next') {
      if (frame === 'start') { if (play.steps.length) { frame = 0; refresh(); } else addStep(); }
      else if (frame === play.steps.length - 1) addStep();
      else { frame += 1; refresh(); }
    }
    else if (act === 'toplay') setMode('play');
    else if (act === 'move') moveSheet(b.dataset.p);
    else if (act === 'delball') { commit((pl) => { pl.steps[frame].ball = null; }); }
    else if (act === 'note') noteSheet();
    else if (act === 'delstep') deleteStepSheet();
    else if (act === 'oup' || act === 'odown' || act === 'odel') {
      const sim = PD.simulate(play), i = +b.dataset.i, j = sim.options[i].j;
      if (act === 'odel') commit((pl) => pl.options.splice(j, 1));
      else {
        const other = sim.options[act === 'oup' ? i - 1 : i + 1];
        if (!other) return;
        commit((pl) => { const t = pl.options[j]; pl.options[j] = pl.options[other.j]; pl.options[other.j] = t; });
      }
    }
  });

  // ---------- Sheets
  let sheetCleanup = null;
  function openSheet(title, html, onMount) {
    if (sheetCleanup) { const f = sheetCleanup; sheetCleanup = null; f(); }
    $('sheetTitle').textContent = title;
    const body = $('sheetBody');
    body.innerHTML = html;
    body.onclick = null;
    $('sheet').hidden = false;
    if (onMount) onMount(body);
  }
  function closeSheet() {
    $('sheet').hidden = true;
    $('sheetBody').innerHTML = '';
    $('sheetBody').onclick = null;
    if (sheetCleanup) { const f = sheetCleanup; sheetCleanup = null; f(); }
  }
  $('sheet').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });

  function moveSheet(p) {
    const play = cur(), sim = PD.simulate(play), st = sim.steps[frame];
    const m = st && st.moves.find((x) => x.p === p);
    if (!m) return;
    const raw = play.steps[frame].moves[p];
    const waitBtns = [[0, 'Right away'], [0.25, '¼'], [0.5, '½'], [0.75, '¾']]
      .map(([v, t]) => `<button data-wait="${v}" class="${Math.abs((raw.wait || 0) - v) < 0.01 ? 'on' : ''}">${t}</button>`).join('');
    const kind = m.kind === 'dribble'
      ? `<p><b>${p}</b> has the ball, so this line is a <b>dribble</b>.</p>`
      : `<div class="seglabel">Type</div><div class="seg"><button data-k="cut" class="${raw.kind !== 'screen' ? 'on' : ''}">➜ Cut</button><button data-k="screen" class="${raw.kind === 'screen' ? 'on' : ''}">⊥ Screen</button></div>`;
    openSheet(`${p}'s move · step ${frame + 1}`, `${kind}
      <div class="seglabel">When does ${p} start moving?</div>
      <div class="seg">${waitBtns}</div>
      <p>Pick ½ to make ${p} wait half the step first, like a screener holding until the ball handler goes by.</p>
      <button class="bigbtn danger" data-act="del">🗑 Delete this move</button>`, (body) => {
      body.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.k) { commit((pl) => { pl.steps[frame].moves[p].kind = b.dataset.k; }); moveSheet(p); }
        else if (b.dataset.wait != null) { commit((pl) => { pl.steps[frame].moves[p].wait = +b.dataset.wait; }); moveSheet(p); }
        else if (b.dataset.act === 'del') { commit((pl) => { delete pl.steps[frame].moves[p]; }); closeSheet(); }
      };
    });
  }
  function ballSheet() {
    const st = PD.simulate(cur()).steps[frame];
    if (!st || !st.ball) return;
    openSheet(`Step ${frame + 1}`, `<p>${esc(PD.ballText(st.ball))}.</p><button class="bigbtn danger" data-act="del">🗑 Delete this ${st.ball.type === 'shot' ? 'shot' : 'pass'}</button>`, (body) => {
      body.onclick = (e) => { if (e.target.closest('[data-act=del]')) { commit((pl) => { pl.steps[frame].ball = null; }); closeSheet(); } };
    });
  }
  function optionSheet(i) {
    const sim = PD.simulate(cur()), o = sim.options[i];
    openSheet(`Option ${i + 1}`, `<p>${esc(PD.optionText(o))}.</p>
      <div class="row"><button class="bigbtn" data-act="up" ${i ? '' : 'disabled'}>↑ Earlier</button><button class="bigbtn" data-act="down" ${i < sim.options.length - 1 ? '' : 'disabled'}>↓ Later</button></div>
      <button class="bigbtn danger" data-act="del">🗑 Delete this option</button>`, (body) => {
      body.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b || !b.dataset.act) return;
        if (b.dataset.act === 'del') commit((pl) => pl.options.splice(o.j, 1));
        else {
          const other = sim.options[b.dataset.act === 'up' ? i - 1 : i + 1];
          commit((pl) => { const t = pl.options[o.j]; pl.options[o.j] = pl.options[other.j]; pl.options[other.j] = t; });
        }
        closeSheet();
      };
    });
  }
  function noteSheet() {
    const raw = cur().steps[frame];
    openSheet(`Note for step ${frame + 1}`, `<p>Say what happens in your own words. It shows under the court in Play and on the video.</p>
      <textarea id="noteText" maxlength="240" placeholder="e.g. 5 holds until 1 goes by, then dives to the left block."></textarea>
      <div class="row"><button class="bigbtn" data-act="clear">Clear</button><button class="bigbtn primary" data-act="save">Save</button></div>`, (body) => {
      const ta = body.querySelector('#noteText');
      ta.value = raw.note || '';
      ta.focus();
      body.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const v = b.dataset.act === 'clear' ? '' : ta.value.trim();
        commit((pl) => { pl.steps[frame].note = v; });
        closeSheet();
      };
    });
  }
  function deleteStepSheet() {
    openSheet(`Delete step ${frame + 1}?`, '<p>Its moves, pass or shot and note go away. You can tap Undo afterwards.</p><button class="bigbtn danger" data-act="del">🗑 Delete step</button>', (body) => {
      body.onclick = (e) => {
        if (!e.target.closest('[data-act=del]')) return;
        const at = frame;
        commit((pl) => pl.steps.splice(at, 1));
        frame = at > 0 ? at - 1 : cur().steps.length ? 0 : 'start';
        closeSheet();
        refresh();
      };
    });
  }

  function nameSheet(title, value, onSave) {
    openSheet(title, `<input id="nameIn" type="text" maxlength="40" autocomplete="off" enterkeyhint="done" placeholder="Play name">
      <button class="bigbtn primary" data-act="save">Save</button>`, (body) => {
      const inp = body.querySelector('#nameIn');
      inp.value = value || '';
      inp.focus();
      inp.select();
      const go = () => { const v = inp.value.trim(); if (!v) { toast('Type a name'); return; } closeSheet(); onSave(v); };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      body.onclick = (e) => { if (e.target.closest('[data-act=save]')) go(); };
    });
  }

  function playsSheet() {
    const rows = S.plays.map((p) => {
      const n = p.steps.length, o = p.options.length;
      return `<div class="item ${p.id === S.cur ? 'cur' : ''}"><button class="txt" data-act="open" data-id="${p.id}">${esc(p.name)}<small>${n} step${n === 1 ? '' : 's'} · ${o} option${o === 1 ? '' : 's'}</small></button>
        <button class="mini" data-act="more" data-id="${p.id}" aria-label="More">⋯</button></div>`;
    }).join('');
    openSheet('My plays', `<button class="bigbtn primary" data-act="new">＋ New play</button>
      <div class="list">${rows}</div>
      <h3>Keep them safe</h3>
      <p>Plays are saved on this phone. Make a backup file now and then (save it to Files), so you can bring them back on a new phone.</p>
      <div class="row"><button class="bigbtn" data-act="backup">⬆︎ Back up</button><button class="bigbtn" data-act="restore">⬇︎ Restore</button></div>
      <input id="restoreIn" type="file" accept=".json,application/json" hidden>`, (body) => {
      body.querySelector('#restoreIn').addEventListener('change', restoreFile);
      body.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const id = b.dataset.id;
        if (b.dataset.act === 'open') openPlay(id);
        else if (b.dataset.act === 'more') playMenu(id);
        else if (b.dataset.act === 'new') nameSheet('Name your new play', '', (name) => {
          const p = PD.blankPlay(name);
          S.plays.unshift(p);
          openPlay(p.id);
          toast('Drag players from the bench onto the court');
        });
        else if (b.dataset.act === 'backup') backup();
        else if (b.dataset.act === 'restore') body.querySelector('#restoreIn').click();
      };
    });
  }
  function openPlay(id) {
    S.cur = id;
    save();
    frame = 'start';
    closeSheet();
    if (mode === 'play') enterPlay(); else refresh();
  }
  function playMenu(id) {
    const p = S.plays.find((x) => x.id === id);
    if (!p) return;
    openSheet(p.name, `<button class="bigbtn" data-act="rename">✎ Rename</button>
      <button class="bigbtn" data-act="dup">⧉ Make a copy</button>
      <button class="bigbtn danger" data-act="del">🗑 Delete</button>
      <button class="bigbtn" data-act="back">← My plays</button>`, (body) => {
      body.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const a = b.dataset.act;
        if (a === 'rename') nameSheet('Rename play', p.name, (v) => { p.name = v; p.updated = Date.now(); save(); refresh(); playsSheet(); });
        else if (a === 'dup') {
          const c = fixPlay(JSON.parse(JSON.stringify(p)));
          c.id = PD.blankPlay().id; c.name = p.name + ' copy'; c.updated = Date.now();
          S.plays.splice(S.plays.indexOf(p) + 1, 0, c);
          save(); playsSheet(); toast('Copy made');
        }
        else if (a === 'del') openSheet(`Delete "${p.name}"?`, '<p>This can\'t be undone (unless you have a backup).</p><button class="bigbtn danger" data-act="yes">🗑 Delete play</button><button class="bigbtn" data-act="no">Keep it</button>', (bd) => {
          bd.onclick = (ev) => {
            const bb = ev.target.closest('button');
            if (!bb) return;
            if (bb.dataset.act === 'yes') {
              S.plays = S.plays.filter((x) => x !== p);
              if (!S.plays.length) S.plays.push(PD.blankPlay('New play'));
              if (S.cur === p.id) { S.cur = S.plays[0].id; frame = 'start'; }
              save(); refresh(); if (mode === 'play') enterPlay();
            }
            playsSheet();
          };
        });
        else if (a === 'back') playsSheet();
      };
    });
  }
  async function shareOrDownload(file) {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: file.name }); return true; }
      catch (e) { if (e && e.name === 'AbortError') return false; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    return true;
  }
  function backup() {
    const d = new Date();
    const data = JSON.stringify({ app: 'play-designer', v: 1, saved: d.toISOString(), plays: S.plays }, null, 1);
    const name = `plays-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
    shareOrDownload(new File([data], name, { type: 'application/json' }));
  }
  function restoreFile(e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    f.text().then((t) => {
      const d = JSON.parse(t);
      const list = Array.isArray(d) ? d : d.plays;
      if (!Array.isArray(list)) throw new Error('bad file');
      let n = 0;
      list.forEach((p) => {
        if (!p || !p.id || !p.start) return;
        fixPlay(p);
        const i = S.plays.findIndex((x) => x.id === p.id);
        if (i >= 0) S.plays[i] = p; else S.plays.push(p);
        n++;
      });
      save(); refresh(); playsSheet();
      toast(`Brought back ${n} play${n === 1 ? '' : 's'}`);
    }).catch(() => toast('That file isn\'t a plays backup'));
  }

  function helpSheet() {
    openSheet('How it works', `<div class="help">
      <h3>1 · Start</h3><ul>
        <li>Drag players <b>1–5</b> from the <b>bench</b> onto the court. Drag again to move them, or back to the bench to take them off.</li>
        <li><b>Tap</b> a player to give them the ball.</li></ul>
      <h3>2 · Steps</h3><ul>
        <li>Tap <b>+ Step</b>, then <b>drag a player</b> to draw where they go. The player with the ball <b>dribbles</b>; anyone else <b>cuts</b>, or sets a <b>screen</b> when Screen is picked.</li>
        <li><b>Tap a teammate</b> to pass. <b>Tap the player with the ball</b> to shoot. Passes and shots happen after the moves in that step.</li>
        <li>Everyone in a step moves at the same time. Tap ⋯ on a move to make that player <b>wait</b> (like a screener holding until the ball handler goes by), change it, or delete it.</li>
        <li>Drag the same player again in the same step to keep drawing their line.</li></ul>
      <h3>3 · Options</h3><ul><li>Tap <b>Options</b>, then tap teammates (passes) or the ball handler (shot) in the order you'd read them.</li></ul>
      <h3>4 · Play &amp; video</h3><ul>
        <li><b>Play</b> runs the whole play. <b>Next</b> and <b>Back</b> go one step at a time.</li>
        <li><b>Make video</b> creates an MP4 with the grid. Tap <b>Save to Photos or send</b>, then <b>Save Video</b>, or pick Messages, Mail or AirDrop.</li></ul>
      <h3>Grid</h3><ul><li>Columns <b>A–J</b> go left to right, rows <b>1–10</b> go out from the baseline. The <b>Grid</b> button turns it on and off.</li></ul>
      <h3>Saving</h3><ul><li>Every change saves by itself. The ☰ button opens <b>My plays</b>: new, rename, copy, delete and backups.</li></ul>
    </div>`);
  }

  // ---------- Play mode
  const pb = { tl: null, k: 0, t: 0, playing: false, stopAt: null, tween: null, raf: 0, last: 0, capK: -1 };
  function buildTL() {
    pb.tl = PD.buildTimeline(PD.simulate(cur()), SPEEDS[S.speed]);
    pb.k = Math.min(pb.k, pb.tl.segs.length);
    pb.t = 0;
  }
  function enterPlay() {
    pb.k = 0; pb.t = 0; pb.playing = false; pb.tween = null; pb.capK = -1;
    buildTL();
    refresh();
  }
  function snapshot() {
    const f = PD.frameAt(pb.tl, pb.k, pb.t);
    const pos = {};
    Object.keys(f.pos).forEach((p) => { pos[p] = { x: f.pos[p].x, y: f.pos[p].y }; });
    return { pos, ball: f.ball ? Object.assign({}, f.ball) : null };
  }
  function loop(ts) {
    const dt = pb.last ? Math.min(0.05, (ts - pb.last) / 1000) : 0;
    pb.last = ts;
    const n = pb.tl.segs.length;
    if (pb.tween) {
      pb.tween.u += dt / 0.4;
      if (pb.tween.u >= 1) pb.tween = null;
    } else if (pb.playing) {
      pb.t += dt;
      while (pb.k < n && pb.t >= pb.tl.segs[pb.k].dur) {
        pb.t -= pb.tl.segs[pb.k].dur;
        pb.k++;
        if (pb.stopAt != null && pb.k >= pb.stopAt) { pb.t = 0; pb.playing = false; break; }
      }
      if (pb.k >= n) { pb.k = n; pb.t = 0; pb.playing = false; }
    }
    render();
    updateCaption();
    if (pb.playing || pb.tween) pb.raf = requestAnimationFrame(loop);
    else { pb.raf = 0; pb.last = 0; updateTransport(); }
  }
  function startLoop() {
    updateTransport();
    if (!pb.raf) { pb.last = 0; pb.raf = requestAnimationFrame(loop); }
  }
  function stopLoop() {
    if (pb.raf) cancelAnimationFrame(pb.raf);
    pb.raf = 0; pb.last = 0; pb.playing = false; pb.tween = null;
  }
  function playScene() {
    const tl = pb.tl, f = PD.frameAt(tl, pb.k, pb.t);
    let pos = f.pos, ball = f.ball;
    if (pb.tween) {
      const u = pb.tween.u, e = u * u * (3 - 2 * u), from = pb.tween.from;
      const ip = {};
      Object.keys(pos).forEach((p) => {
        const a = from.pos[p] || pos[p], b = pos[p];
        ip[p] = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
      });
      pos = ip;
      if (ball && from.ball && from.ball.alpha > 0) ball = Object.assign({}, ball, { x: from.ball.x + (ball.x - from.ball.x) * e, y: from.ball.y + (ball.y - from.ball.y) * e });
    }
    const sc = { players: Object.keys(pos).map((p) => ({ p, x: pos[p].x, y: pos[p].y })), ball, lineAlpha: 0.92 };
    const segs = tl.segs;
    if (pb.k >= segs.length) sc.lines = tl.sim.options.map((o, i) => PD.ballLine(o, tl.sim.endPos, i + 1));
    else {
      const seg = segs[pb.k];
      if (seg.type === 'step') sc.lines = PD.stepLines(seg.st, 'play');
      else { sc.lines = [PD.ballLine(seg.o, tl.sim.endPos, seg.k + 1)]; sc.hlNum = seg.k + 1; }
    }
    return sc;
  }
  function capFor(k) {
    const segs = pb.tl.segs, sim = pb.tl.sim;
    if (!segs.length) return { label: 'NO STEPS YET', cls: '', text: 'Switch to Draw and add a step to see this play move.' };
    if (k >= segs.length) {
      return { label: 'END', cls: 'end', text: sim.options.length ? 'Options: ' + sim.options.map((o, i) => `${i + 1}) ${PD.optionText(o)}`).join(' · ') : 'End of the play.' };
    }
    const seg = segs[k];
    if (seg.type === 'step') {
      const nSteps = segs.filter((s) => s.type === 'step').length;
      const no = segs.slice(0, k + 1).filter((s) => s.type === 'step').length;
      return { label: `STEP ${no} OF ${nSteps}`, cls: '', text: PD.stepText(seg.st) };
    }
    return { label: `OPTION ${seg.k + 1} OF ${sim.options.length}`, cls: 'opt', text: PD.optionText(seg.o) };
  }
  function updateCaption() {
    if (pb.capK === pb.k) return;
    pb.capK = pb.k;
    const c = capFor(pb.k);
    $('capLabel').textContent = c.label;
    $('capLabel').className = 'caplabel ' + c.cls;
    $('capText').textContent = c.text;
  }
  function updateTransport() {
    const n = pb.tl ? pb.tl.segs.length : 0;
    const atEnd = pb.k >= n;
    $('btnBack').disabled = pb.k === 0 && pb.t === 0 && !pb.playing;
    $('btnNext').disabled = atEnd || !n;
    $('btnPlay').disabled = !n;
    $('playIco').textContent = pb.playing && pb.stopAt == null ? '❚❚' : atEnd ? '↻' : '▶︎';
    $('playLbl').textContent = pb.playing && pb.stopAt == null ? 'Pause' : atEnd ? 'Replay' : 'Play';
    document.querySelectorAll('#speed button').forEach((b) => b.classList.toggle('on', b.dataset.speed === S.speed));
  }
  $('btnPlay').addEventListener('click', () => {
    const n = pb.tl.segs.length;
    if (!n) return;
    if (pb.playing && pb.stopAt == null) { pb.playing = false; updateTransport(); return; }
    pb.tween = null;
    if (pb.k >= n) { pb.k = 0; pb.t = 0; pb.capK = -1; }
    pb.playing = true; pb.stopAt = null;
    startLoop();
  });
  $('btnNext').addEventListener('click', () => {
    const n = pb.tl.segs.length;
    if (pb.k >= n) return;
    pb.tween = null;
    if (pb.playing) { pb.k += 1; pb.t = 0; pb.playing = false; render(); updateCaption(); updateTransport(); return; }
    pb.stopAt = pb.k + 1; pb.playing = true;
    startLoop();
  });
  $('btnBack').addEventListener('click', () => {
    const from = snapshot();
    let target = pb.t > 0.25 || (pb.playing && pb.t > 0) ? pb.k : pb.k - 1;
    if (pb.k >= pb.tl.segs.length) target = pb.tl.segs.length - 1;
    target = Math.max(0, target);
    pb.playing = false; pb.k = target; pb.t = 0;
    pb.tween = { from, u: 0 };
    startLoop();
  });
  $('speed').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    S.speed = b.dataset.speed; save();
    const k = pb.k;
    stopLoop();
    buildTL(); pb.k = Math.min(k, pb.tl.segs.length); pb.capK = -1;
    render(); updateCaption(); updateTransport();
  });

  // ---------- Video
  $('btnVideo').addEventListener('click', () => {
    const play = cur();
    if (!pb.tl || !pb.tl.segs.length) { toast('Add a step first'); return; }
    pb.playing = false;
    let cancelled = false, url = null;
    openSheet('Make video', `<p>Making a video of <b>${esc(play.name)}</b>. Keep the app open, it takes a few seconds.</p>
      <div class="progress"><i id="vbar"></i></div><p id="vpct">Starting…</p>`);
    sheetCleanup = () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
    const body = $('sheetBody');
    PD.makeVideo(play, SPEEDS[S.speed], (u) => {
      const bar = document.getElementById('vbar'), pct = document.getElementById('vpct');
      if (bar) bar.style.width = Math.round(u * 100) + '%';
      if (pct) pct.textContent = Math.round(u * 100) + '%';
    }, () => cancelled).then((res) => {
      if (!res || cancelled) return;
      const safe = (play.name || 'play').replace(/[^\w\- ]+/g, '').trim() || 'play';
      const file = new File([res.blob], `${safe}.${res.ext}`, { type: res.blob.type });
      url = URL.createObjectURL(res.blob);
      const mb = (res.blob.size / 1048576).toFixed(1);
      body.innerHTML = `<video src="${url}" controls playsinline muted autoplay loop></video>
        <button class="bigbtn primary" data-act="share">⬆︎ Save to Photos or send</button>
        <p>In the menu that opens, tap <b>Save Video</b> to put it in Photos, or pick Messages, Mail or AirDrop to send it. (${Math.round(res.seconds)} seconds, ${mb} MB)</p>`;
      body.onclick = (e) => { if (e.target.closest('[data-act=share]')) shareOrDownload(file); };
      window.__lastVideo = res; // for testing
    }).catch((err) => {
      if (cancelled) return;
      body.innerHTML = `<p>Sorry, the video couldn't be made on this phone.</p><p>${esc(err && err.message ? err.message : String(err))}</p>`;
    });
  });

  // ---------- Top bar, modes
  function renderTop() {
    $('playName').textContent = cur().name;
    const g = $('btnGrid');
    g.classList.toggle('on', !!S.grid);
    g.setAttribute('aria-pressed', S.grid ? 'true' : 'false');
  }
  function refresh() {
    renderTop();
    if (mode === 'draw') renderDrawPanel();
    else {
      stopLoop();
      const k = pb.k;
      buildTL();
      pb.k = Math.min(k, pb.tl.segs.length); pb.capK = -1;
      updateCaption(); updateTransport();
    }
    requestRender();
  }
  function setMode(m) {
    if (m === mode) return;
    mode = m;
    document.querySelectorAll('.modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
    $('drawPanel').hidden = m !== 'draw';
    $('playPanel').hidden = m !== 'play';
    stopLoop();
    layout();
    if (m === 'play') enterPlay(); else refresh();
    window.scrollTo(0, 0);
  }
  document.querySelector('.modes').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) setMode(b.dataset.mode);
  });
  $('btnGrid').addEventListener('click', () => { S.grid = !S.grid; save(); renderTop(); requestRender(); toast(S.grid ? 'Grid on' : 'Grid off'); });
  $('btnPlays').addEventListener('click', playsSheet);
  $('btnHelp').addEventListener('click', helpSheet);
  $('btnName').addEventListener('click', () => nameSheet('Rename play', cur().name, (v) => { cur().name = v; cur().updated = Date.now(); save(); renderTop(); }));

  let toastTimer = 0;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
  }

  window.addEventListener('resize', () => { layout(); requestRender(); });
  window.addEventListener('load', () => { layout(); requestRender(); });
  layout();
  refresh();
  save();

  // for automated tests
  window.__pd = { get S() { return S; }, get frame() { return frame; }, get mode() { return mode; }, get L() { return L; }, pb, setMode, upPlay };
})();
