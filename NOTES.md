# Working notes

Last updated: Dec 11, 2026. **v1 is live** at https://pannell34.github.io/play-designer/ (repo made public and Pages → Source: GitHub Actions set by the user; every push to `main` redeploys). Next: hear back from the user on a real iPhone, especially Make video and Save Video.

The user's ask (their words): "Build a basketball play designer web app for my iPhone, hosted on GitHub the same way as my Networth app (pannell34/account-dashboard-), in a new repo, so it installs from Safari like my other apps." Half court with a grid on by default (columns A to J left to right, rows 1 to 10 from the baseline) with a toggle; players 1 to 5 on a bench under the court, drag onto the court, drag again anytime; steps: drag = cut, dribble or screen, tap a teammate = pass, tap the ball handler = shoot; options at the end; Play animates smoothly with Next and Back; Make video = MP4 with the grid, save to Photos or send; named plays saved on the phone; the play "Up"; big touch targets, portrait.

## The project
- Plain HTML/CSS/JS, no build step, no dependencies to install. Free: no server, nothing leaves the phone.
- The user isn't technical: plain language, short steps. Their other apps live in `pannell34/account-dashboard-` (Net Worth, Magic Trip in `disney/`, Seed Scout in `minecraft/`).
- No model names in commits or PRs. Don't add anything that costs money without asking.

## Files and landmarks
- `court.js` (`window.PD`): court constants in feet (50 × 47, basket at the top, `RIM` at y 5.25, high school 3-point line 19'9", 12 ft lane), grid (`COL_W` 5, `ROW_H` 4.7, `cellOf`), `makePath` (centripetal Catmull-Rom, walk by distance), `simplify` (RDP), **`simulate(play)`** (positions before/after every step, ball holder; moves first, then the pass/shot), captions (`moveText`, `stepText` = note or automatic), **`buildTimeline(sim, mult)`** (segments: steps, then options; per-move `wait` is a fraction of the step), **`frameAt(tl, k, t)`**, `passCtrl` (passes bend around a player in the way; the ball flies along the same curve), drawing (`drawScene`, court cached in an offscreen canvas).
- Play data: `{ id, name, start: {1..5: {x,y}|null}, ball, steps: [{ moves: {p: {kind:'cut'|'screen', pts, wait}}, ball: null|{type:'pass',to}|{type:'shot'}, note }], options: [...] }`. The ball holder's move is always drawn/animated as a dribble. Passes don't store "from": it's whoever has the ball. Moves for players on the bench are kept but skipped.
- `app.js`: state in `localStorage` `playdesigner.v1` (`{plays, cur, grid, speed, kind, seeded}`); `upPlay()` is added once (`seeded`). Frames: `'start' | step index | 'options'`. Pointer handling `pointerdown/move/up` on the canvas (hit radius `HIT` 3.9 ft). `commit(fn)` = undo snapshot + save + redraw. Play mode state `pb` (`k` segment, `t` seconds, `stopAt` for Next, `tween` for Back). `window.__pd` and `window.__lastVideo` are for tests.
- `video.js`: `PD.makeVideo(play, mult, onProgress, isCancelled)`. WebCodecs `VideoEncoder` (tries avc1.640028 → 4d0028 → 42002a at 1080×1350, then 720×900) + `vendor/mp4-muxer.js` (MIT, 5.2.2). Fallback: `MediaRecorder` on the canvas (real time). Video = 1.6 s on the starting spots, the play, options, 2.4 s end card with all options. Sharing via `navigator.share({files})` → iOS share sheet "Save Video".
- `sw.js`: network first, saved copy after 4 s or offline. **Bump `CACHE` (now `plays-v1`) on every release.**

## Testing
- `python3 -m http.server 8765` in the repo, Playwright Chromium with `devices['iPhone 14 Pro']` and viewport 393×852 (home-screen size). Drag with `page.mouse` (map feet to pixels with `window.__pd.L`).
- Video: Chromium headless supports H.264 WebCodecs on localhost; save `window.__lastVideo.blob` and check with `ffprobe` / pull frames with `ffmpeg`. Up's video: H.264 High, 1080×1350, 30 fps, ~21 s, ~2.3 MB, made in ~5 s.
- Not tested on a real iPhone from here: Safari's encoder, the share sheet and Add to Home Screen.
