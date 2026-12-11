// video.js: turns a play into an MP4 (with the grid) on the phone itself.
// Uses the phone's built-in H.264 encoder (WebCodecs) and a small MP4 writer
// (vendor/mp4-muxer.js, MIT). Falls back to recording the canvas in real time.
(function () {
  'use strict';
  const PD = (window.PD = window.PD || {});
  const VW = 1080, VH = 1350, FPS = 30;
  const INTRO = 1.6, OUTRO = 2.4;

  function videoLayout(w, h) {
    const V = PD.VIEW;
    const s = w / (V.x1 - V.x0);
    const courtH = (V.yPlay - V.y0) * s;
    return { s, ox: -V.x0 * s, oy: h - courtH - V.y0 * s, w, h, headH: h - courtH };
  }

  // Timeline for the video: a short look at the starting spots, the play, then all options together.
  function videoPlan(play, mult) {
    const sim = PD.simulate(play);
    const tl = PD.buildTimeline(sim, mult);
    const total = INTRO + tl.total + OUTRO;
    return { sim, tl, total, frames: Math.ceil(total * FPS) };
  }

  function sceneAt(play, plan, T) {
    const { tl, sim } = plan;
    let k = 0, t = 0, phase = 'play';
    if (T < INTRO) { phase = 'intro'; }
    else {
      let r = T - INTRO;
      k = 0;
      while (k < tl.segs.length && r >= tl.segs[k].dur) { r -= tl.segs[k].dur; k++; }
      t = r;
      if (k >= tl.segs.length) phase = 'end';
    }
    const f = PD.frameAt(tl, k, t);
    const players = Object.keys(f.pos).map((p) => ({ p, x: f.pos[p].x, y: f.pos[p].y }));
    let lines = [], hlNum = null, label, caption;
    const nSteps = tl.segs.filter((s) => s.type === 'step').length;
    const nOpts = sim.options.length;
    if (phase === 'end' || (!tl.segs.length)) {
      lines = sim.options.map((o, i) => PD.ballLine(o, sim.endPos, i + 1));
      label = 'END';
      caption = nOpts ? 'Options: ' + sim.options.map((o, i) => `${i + 1}) ${PD.optionText(o)}`).join('  ·  ') : 'End of the play.';
    } else {
      const seg = tl.segs[k];
      if (seg.type === 'step') {
        lines = PD.stepLines(seg.st, 'play');
        if (phase === 'intro') {
          label = 'START';
          caption = 'Starting spots: ' + Object.keys(sim.startPos).sort().map((p) => `${p} ${PD.cellOf(sim.startPos[p])}`).join('  ·  ');
        } else {
          label = `STEP ${seg.st.i + 1} OF ${nSteps}`;
          caption = PD.stepText(seg.st);
        }
      } else {
        lines = [PD.ballLine(seg.o, sim.endPos, seg.k + 1)];
        hlNum = seg.k + 1;
        label = `OPTION ${seg.k + 1} OF ${nOpts}`;
        caption = PD.optionText(seg.o);
      }
    }
    return { players, ball: f.ball, lines, hlNum, label, caption };
  }

  function wrap(ctx, text, maxW) {
    const words = String(text).split(/\s+/), lines = [];
    let cur = '';
    words.forEach((w) => {
      const t = cur ? cur + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
    });
    if (cur) lines.push(cur);
    return lines;
  }

  function drawVideoFrame(ctx, play, plan, T, L) {
    const sc = sceneAt(play, plan, T);
    PD.drawScene(ctx, L, L.w, L.h, { grid: true, players: sc.players, ball: sc.ball, lines: sc.lines, hlNum: sc.hlNum, lineAlpha: 0.95 }, 1);
    // header
    const hh = L.headH;
    const g = ctx.createLinearGradient(0, 0, 0, hh);
    g.addColorStop(0, '#0B1020'); g.addColorStop(1, '#0D1322');
    ctx.fillStyle = g; ctx.fillRect(0, 0, L.w, hh);
    const pad = 44;
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 62px -apple-system, system-ui, "Segoe UI", Roboto, sans-serif';
    let name = play.name || 'Play';
    while (ctx.measureText(name).width > L.w - pad * 2 - 20 && name.length > 3) name = name.slice(0, -2);
    if (name !== (play.name || 'Play')) name += '…';
    ctx.fillText(name, pad, 82);
    // pill
    ctx.font = '800 30px -apple-system, system-ui, sans-serif';
    const pw = ctx.measureText(sc.label).width + 36;
    PD.roundRect(ctx, pad, 106, pw, 48, 24);
    ctx.fillStyle = sc.label.startsWith('OPTION') ? '#FACC15' : sc.label === 'END' ? '#22C55E' : '#F97316';
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.fillText(sc.label, pad + 18, 141);
    // progress
    const prog = Math.min(1, T / plan.total);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; PD.roundRect(ctx, pad + pw + 20, 126, L.w - pad * 2 - pw - 20, 8, 4); ctx.fill();
    ctx.fillStyle = '#F97316'; PD.roundRect(ctx, pad + pw + 20, 126, Math.max(8, (L.w - pad * 2 - pw - 20) * prog), 8, 4); ctx.fill();
    // caption
    let fs = 38, lines;
    for (;;) {
      ctx.font = `600 ${fs}px -apple-system, system-ui, sans-serif`;
      lines = wrap(ctx, sc.caption, L.w - pad * 2);
      if (lines.length * fs * 1.22 <= hh - 182 || fs <= 24) break;
      fs -= 2;
    }
    ctx.fillStyle = '#E2E8F0';
    const maxLines = Math.max(1, Math.floor((hh - 182) / (fs * 1.22)));
    lines.slice(0, maxLines).forEach((ln, i) => {
      let t = ln;
      if (i === maxLines - 1 && lines.length > maxLines) t = ln.replace(/\s*\S*$/, '') + '…';
      ctx.fillText(t, pad, 206 + i * fs * 1.22);
    });
  }

  async function pickConfig() {
    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
    const tries = [
      ['avc1.640028', VW, VH], ['avc1.4d0028', VW, VH], ['avc1.42002a', VW, VH],
      ['avc1.640020', 720, 900], ['avc1.42001f', 720, 900],
    ];
    for (const [codec, width, height] of tries) {
      const cfg = { codec, width, height, bitrate: width > 800 ? 6_000_000 : 3_500_000, framerate: FPS, avc: { format: 'avc' } };
      try {
        const r = await VideoEncoder.isConfigSupported(cfg);
        if (r && r.supported) return cfg;
      } catch (e) { /* try the next one */ }
    }
    return null;
  }

  async function encodeWebCodecs(play, mult, onProgress, cfg, isCancelled) {
    const plan = videoPlan(play, mult);
    const canvas = document.createElement('canvas');
    canvas.width = cfg.width; canvas.height = cfg.height;
    const ctx = canvas.getContext('2d');
    const L = videoLayout(cfg.width, cfg.height);
    if (cfg.width !== VW) { ctx.scale(cfg.width / VW, cfg.height / VH); Object.assign(L, videoLayout(VW, VH)); }
    const muxer = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: { codec: 'avc', width: cfg.width, height: cfg.height, frameRate: FPS },
      fastStart: 'in-memory',
    });
    let failure = null;
    const enc = new VideoEncoder({
      output: (chunk, meta) => { try { muxer.addVideoChunk(chunk, meta); } catch (e) { failure = e; } },
      error: (e) => { failure = e; },
    });
    enc.configure(cfg);
    const dur = Math.round(1e6 / FPS);
    for (let i = 0; i < plan.frames; i++) {
      if (failure) throw failure;
      if (isCancelled && isCancelled()) { try { enc.close(); } catch (e) {} return null; }
      drawVideoFrame(ctx, play, plan, i / FPS, L);
      const frame = new VideoFrame(canvas, { timestamp: i * dur, duration: dur });
      enc.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 4));
      if (i % 6 === 0) { onProgress && onProgress(i / plan.frames); await new Promise((r) => setTimeout(r, 0)); }
    }
    await enc.flush();
    if (failure) throw failure;
    enc.close();
    muxer.finalize();
    if (failure) throw failure;
    const buf = muxer.target.buffer;
    if (!buf || buf.byteLength < 2000) throw new Error('The video came out empty.');
    onProgress && onProgress(1);
    return { blob: new Blob([buf], { type: 'video/mp4' }), ext: 'mp4', seconds: plan.total };
  }

  // Older phones: record the canvas while the play runs (takes as long as the video).
  async function encodeRecorder(play, mult, onProgress, isCancelled) {
    if (typeof MediaRecorder === 'undefined') throw new Error('This phone can\'t make videos. Update iOS and try again.');
    const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    const type = types.find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) throw new Error('This phone can\'t make videos. Update iOS and try again.');
    const plan = videoPlan(play, mult);
    const W = 720, H = 900;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    // keep it in the page (out of sight) so the phone keeps drawing it while recording
    canvas.style.cssText = 'position:fixed;left:-10000px;top:0;width:72px;height:90px;pointer-events:none';
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    ctx.scale(W / VW, H / VH);
    const L = videoLayout(VW, VH);
    drawVideoFrame(ctx, play, plan, 0, L);
    const stream = canvas.captureStream(FPS);
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 3_500_000 });
    const parts = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
    const done = new Promise((r) => { rec.onstop = r; });
    rec.start(250);
    const t0 = performance.now();
    await new Promise((resolve) => {
      function tick() {
        const T = (performance.now() - t0) / 1000;
        if (T >= plan.total || (isCancelled && isCancelled())) { resolve(); return; }
        drawVideoFrame(ctx, play, plan, T, L);
        onProgress && onProgress(T / plan.total);
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    rec.stop();
    await done;
    canvas.remove();
    if (isCancelled && isCancelled()) return null;
    const mp4 = type.startsWith('video/mp4');
    return { blob: new Blob(parts, { type: mp4 ? 'video/mp4' : 'video/webm' }), ext: mp4 ? 'mp4' : 'webm', seconds: plan.total };
  }

  PD.makeVideo = async function (play, mult, onProgress, isCancelled) {
    const cfg = await pickConfig();
    if (cfg && window.Mp4Muxer) {
      try { return await encodeWebCodecs(play, mult, onProgress, cfg, isCancelled); }
      catch (e) { console.warn('WebCodecs export failed, recording instead', e); }
    }
    return encodeRecorder(play, mult, onProgress, isCancelled);
  };
  PD.videoPlan = videoPlan;
  PD.drawVideoFrame = drawVideoFrame;
  PD.videoLayout = videoLayout;
  PD.VIDEO = { W: VW, H: VH, FPS };
})();
