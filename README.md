# Play Designer: basketball plays on your iPhone

Draw a basketball play on a half court, watch it run, and save it as an MP4 video you can keep in Photos or send to your team. It runs as a home-screen app (like Net Worth): add it from Safari and it opens full screen, even offline.

## Features
- **Half court with a grid.** Columns **A–J** go left to right, rows **1–10** go out from the baseline (row 1 is at the basket). The **Grid** button turns it on and off; it starts on.
- **Bench.** Players **1–5** start on a bench under the court. Drag them onto the court for their starting spots, drag again to move them, or drag back to the bench to take them off. Tap a player to give them the ball. While you drag, a bubble shows the grid square (for example **D4**).
- **Steps.** Build the play one step at a time:
  - **Drag a player** to draw where they go. The player with the ball **dribbles** (wavy line). Anyone else **cuts** (arrow), or sets a **screen** (T bar) when **Screen** is picked.
  - **Tap a teammate** to pass (dashed line). **Tap the player with the ball** to shoot.
  - Everyone in a step moves at the same time; the pass or shot happens at the end of the step. Tap **⋯** on a move (or tap its line) to make that player **wait** ¼, ½ or ¾ of the step (like a screener holding until the ball handler goes by), switch cut/screen, or delete it.
  - Add a **note** to any step in your own words. It shows in Play and on the video.
- **Options.** After the last step, tap teammates (passes) or the ball handler (shot) in the order you'd read them. Reorder or delete them in the list.
- **Play.** Animates the whole play smoothly, then each option in turn. **Next** and **Back** go one step at a time. Speed: Slow, Normal, Fast.
- **Make video.** Creates an MP4 (1080 × 1350, with the grid always showing) right on the phone, with the play name, the step and your notes on top. Tap **Save to Photos or send**, then **Save Video**, or pick Messages, Mail or AirDrop.
- **My plays.** Every change saves on the phone by itself. Make new plays, rename, copy, delete. **Back up** saves all plays to a file; **Restore** brings them back.
- **Undo** for every change.
- Comes with the play **Up** already drawn.
- Free: no server, no account, nothing leaves the phone.

## The play "Up"
- Start: **1** at the top of the key with the ball (E7), **5** at the top of the key (F6), **3** in the left short corner (C1), **4** in the right short corner (H1), **2** on the right wing (I5).
- Step 1: 1 dribbles left, down to **D4**, while 5 stays at the top of the key to set the screen.
- Step 2: 1 comes back up off 5's screen to the **right block** (G2). 5 holds until 1 goes by, then dives to the **left block** (D2).
- Options, in order: 1) pass to 5, 2) shoot, 3) pass to 4, 4) pass to 3.

## Put it on your iPhone
1. The site is published by GitHub Pages from the `main` branch (the workflow is `.github/workflows/pages.yml`). Once: in the repo go to **Settings → Pages → Build and deployment → Source: GitHub Actions**. On a free GitHub plan, Pages needs the repository to be **public**. The code is public; your plays are not, because they never leave your phone.
2. On your iPhone, open **https://pannell34.github.io/play-designer/** in **Safari**.
3. Tap **Share → Add to Home Screen → Add**.

Updates arrive by themselves: close the app fully and open it again (twice if needed).

## Files
| File | What it holds |
|---|---|
| `index.html`, `styles.css` | The page and its look |
| `court.js` | Court drawing, the play model (`simulate`), the timeline used by Play and the video, line and player drawing |
| `app.js` | Draw mode (drag and tap), Play mode, saved plays, sheets |
| `video.js` | MP4 export with the phone's built-in H.264 encoder; falls back to recording the canvas |
| `vendor/mp4-muxer.js` | [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) 5.2.2 by Vanilagy, MIT license (`vendor/mp4-muxer.LICENSE`) |
| `sw.js` | Offline support. Bump `CACHE` on every release. |
