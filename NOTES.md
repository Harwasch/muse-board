# Muse Board working notes
- Sources in src/ (01-core … 09-boot, shell.html). Build: `node build.mjs` writes muse-board.html (single file).
- Keys (Anthropic, fal.ai) live only in the browser's localStorage (prefix muse:). Nothing secret in the code.
- Tested 2026-12-01 in headless Chromium 143 with network blocked: tools, undo/redo, text, drag, Claude action ops, streamed AI run (mocked), applet bridge, inpaint UI, fal queue client (mocked), live/search panels, right-click menu, ridge/gaze calibration (synthetic), pinch-drag gesture (synthetic), export, reload persistence. All pass.
- Fixed in testing: text tool lost focus on create (04-tools startEdit/down).
- Not verified: real Claude/fal.ai calls, Openverse/Wikimedia responses, fal fill mask convention (white = fill, assumed), real camera gaze accuracy, Web Speech on hosted page.
- Open: Harrison to pick hosting (GitHub Pages recommended vs HWGeekom). No public repo until he says yes.

## 2026-12-01 update
- Gaze is now a geometric model (08-vision.js): head pose from the face matrix, iris offset solved in the head frame (with iris protrusion p to cancel head-turn parallax), ray cut with a tilted screen plane through the camera, affine plane→screen. Fit = Levenberg–Marquardt on [kx, ky, per-eye zero x2, tilt, p] with the affine solved inside. Stored in LS key gazeModel3d (old gazeModel ignored).
- Calibration: 13 dots, then 3 dots while moving the head (2.6 s each).
- Synthetic test (scratchpad t7b.cjs, realistic landmark + pose noise, 10-frame averaging): new 41–84 px across moved/turned poses vs old regression 52–283 px.
- Hands: Guide panel (#gguide) lists gestures, highlights the pose read, shows hold progress; cursor ring fills for held poses and labels the action.
- Selection actions moved to #selbar, floating above (or below) the selection; left style panel only for styleable shapes.
- Camera: one start at a time, stop() cancels starts in flight, tracks and video srcObject released, 15 s camera timeout.
- Tests: scratchpad t/t2.cjs (17 core), t/t7b.cjs (gaze vs head pose), t/t8.cjs (selbar, guide, calibration flow, camera on/off/on).

## 2026-12-01 update 2 (gaze lab, fixation filter, look context)
- New src/08-xgaze.js: GazeFilter (fixation averaging, tau 0.6 s, jump = max(90, 3σ) confirmed by 2 frames, small-jump detector), Look (likely target scoring, 150 ms hysteresis, soft glow overlay, 60 s attention segments, context() for Claude), Iris (edge fit on full-res pixels, left/right rays ±50°, weighted circle fit), Lab (Settings → Tracking lab: one 720p feed, A=640-wide copy, B=720p, C=720p+iris fit; same calibration + 9 test dots; accuracy/jitter table; "Use iris fit" → Vision.setHQ).
- Vision: hq flag (LS gazeHQ) → 1280×720 + Iris.apply; model.hq must match or recalibrate; nudge now only on clicks during a ≥200 ms fixation within max(110, 2.5×medPx).
- AI context: gaze.on/confidence/recent from Look.context(); prompt explains deixis with gaze.
- Synthetic: filter 37→11 px settled error at 45 px noise; iris fit (clean synthetic eyes) 0.75→0.20 mm at 640, →0.08 mm at 720p. Real eyes unmeasured: the lab is for that.
- Tests: t9 (iris/filter/look), t10 (lab end-to-end with stub face), t2, t8 all pass.

## 2026-12-01 update 3 (calibration v3, meeting mode, drafts + nod, research, time travel)
- Calibration (08-vision.js): 8 s moving dot (Lissajous, eye lag picked by bestLag), 5 still dots, 2 head-move dots, 4 held-out test dots. Two fits (with/without moving-dot samples); lower held-out median wins; then refit with test samples. Toast shows tested px and degrees. Quick touch-up: 5 dots, refits only tilt q[6] + affine A, eye params kept.
- New src/08-yplus.js:
  - Drafts: shapes with draft:true draw at half opacity with dashed orange outline; Keep/Drop on selbar; #draftbar Keep all / Drop all.
  - Nod: yaw/pitch from face matrix, 1.4 s window, >7° range, ≥2 swings; nod keeps, shake drops; target = looked-at draft, else newest draft group <30 s (not during meetings).
  - Research: selbar globe button; Claude + web_search (5 uses) → findings tool → blue draft stickies right of the source with arrows; https URLs only.
  - Meeting: Deepgram nova-3 streaming with diarization if a Deepgram key is set (Settings), else Web Speech (no speakers). Frame with Ideas/Decisions/To-dos/Questions; Claude builds draft cards every ≥25 words/25 s; "Claude, …" lines run as asks; end writes transcript + summary into the frame.
  - Time travel: IndexedDB snapshots every ≤2 min on change + on hide; thinned (all <1 day, hourly after, max 500); clock button opens slider with gone/changed/new overlay, "What changed?", Restore (undoable). Claude gets board_history tool.
- Tests (scratchpad t/): t11 calibration with 110 ms eye lag: 69 px tested, after 2 cm screen move up to 164 px, touch-up 7 s back to ~42 px. t12 drafts/nod/research/meeting/time travel 12/12 pass. t8 calibration 36 px. t13 meeting screenshot (meeting-mode-preview.png).
- Not verified: Deepgram live (needs his key, ~$0.46/hr), real-eye accuracy, nod on real faces.
- Hosting: private repo Harwasch/muse-board created and pushed (index.html + src + build.mjs + README + .nojekyll). Pages API and public repo creation are refused from this session, so Harrison makes it public and turns on Pages (main, root). Site will be https://harwasch.github.io/muse-board/. build.mjs now writes index.html too.
- 2026-12-01 12:22 PT: Harrison made the repo public and turned on Pages; deploy succeeded. Live at https://harwasch.github.io/muse-board/. To update: rebuild, copy index.html/src/build.mjs into /home/claude/muse-board (re-clone if gone), push to main.

## Update 4 (Dec 1)
- Pinch release: lets go when the fingers open 0.1 (pinch distance / palm) past the tightest point, or pass 0.42, for 2 frames in a row. About 3x faster than the old 0.55 threshold; one noisy frame doesn't drop a drag.
- Iris fit (orange): per-eye correction is smoothed and gated (needs 14+ edge points, under 0.4 iris radius, jumps must repeat 3 frames); falls back to the plain iris centre when unsure.
- Gaze recorder: Settings > Record gaze (or Tracking lab > Record for tuning). About 90 s: 13 still dots, moving dot, 6 head-pose blocks, 9 free dots. Saves muse-gaze-YYYYMMDD-HHMM.json.gz (58 landmarks, head matrix, eye blendshapes, 60x36 eye crops every 2nd frame). Waiting on Harrison's file to fit models offline.
- Pages (src/08-zpages.js): tree of pages with child pages. Storage: 'pages' = {list:[{id,name,parent,open}], cur}; page 'main' keeps the old 'doc' key, others 'page:<id>'; time-travel keys per page (tt:<id>:<t>). URL hash #p=<id> (back/forward work). Sidebar: pages button top left; drag to reorder or nest; drag a page onto the canvas for a link card; double-click a card to open it. Menu: New page, Clear this page. Save file now holds every page (v2); opening a file adds its pages, never replaces. Claude ops: page, open_page.
- Tests: t14 (pages, pinch release, recorder). t2 "persists after reload" fails only because its test applet adds a sticky each time it loads (not a bug). t12 made deterministic.

## Update 5 (Dec 1, commit 579bbbb)
- Style panel: right-edge strip of group buttons (05-ui stylePanel/stylePop), popover tiles; bottom row on mobile.
- Meeting: diarize=true (diarize_model param broke multi-speaker); Claude names speakers via notes tool `names`.
- AI omnipotence (08-zomni): ops duplicate/lock/arrange/camera/default_style/ui/export/clear_page/meeting/live_render/inpaint/page ops/script (sandboxed worker), inspect tool.
- Quality tiers (07-tiers): Fast/Standard/Best toolbar button + Models modal per task; Fal.build adapts inputs per model family; Fal.go retries minimal input on 422.
- Smart animate: Motion.ideas (Haiku vision) prefills prompt + 4 one/two-word idea chips; AI animate uses auto prompt.
- Tests: t15 (11 checks).

## Update 6 (Dec 1): meetings as a living map
- src/08-yzmeet.js overrides Meeting: no template columns; topic clusters (masonry, tweened), link arrows, sketches (fal fast gen), Lookup queue (web answers for questions, fact checks for claims; red card when wrong), debates as side-by-side option cards with the decided one marked, per-card `at` + continuous recording saved to IndexedDB (`audio:<frameId>`), Replay bar (Play on any card / Replay on the frame), wrap-up blocks (recap, who does what, follow-up email with Copy/Email, next agenda), MeetMem (LS meetMem) brings last meeting's open items back as a "Last time" cluster and lets the model resolve them, talk-time shading on speaker chips.
- Test: scratchpad t16.cjs (23 checks).
- Research Dec 1: AA image board (GPT Image 2.6 1266 not on fal; GPT Image 2.5 Sunburst 1230 on fal; Nano Banana 2.1 1174 ~$0.04 on fal as google/nano-banana-2.1(+/edit)); video edit: Kling 4 edit $0.094/s (API soon), Grok Imagine edit $0.08/s, Happy Horse edit, Kling O3 Pro edit $0.168/s; realtime Lucy 2.5 on fal $0.04/s; world models LingBot-World (open, cam variant), Odyssey-2 Pro (hosted), Oasis 3 ($0.02/s).
- Video director: plan posted, waiting on his picks; not built.

## Update 7 (Dec 1): video director, Replicate, model search
- Tiers: Standard = google/nano-banana-2.1 (1K/2K, never 0.5K), Best = openai/gpt-image-2.5/sunburst (quality high).
- New tasks: v2v (default Kling O3 Pro video edit; also Happy Horse, Grok edit) and kf (Kling O3 Pro start+end frame; also Seedance 2.5).
- Director (08-ydirector.js): Direct button on a selected video. Full-screen player, arrows = 1 frame (Shift 1 s), Up/Down = branch, Space play.
  Look notes: frame edited by the Edit model, iterate, Enter = carry through the shot with v2v using the edited frame as reference.
  Flow notes: new take from the frame (i2v, or kf to rejoin the old shot). Each result is a branch; tree lives on shape.dir; all takes saved.
- Fal.upload: fal CDN initiate+PUT, data-URL fallback.
- Replicate (07-rep.js): ids "replicate:owner/name". Needs a relay (proxy/modal_relay.py or proxy/worker.js); token passes through, nothing stored.
  Inputs mapped from the model's OpenAPI schema (mapInput); outputs fetched through the relay as data URLs.
- Models modal: "Search…" opens search across fal (api.fal.ai/v1/models) and Replicate (/v1/search); schemas cached for unknown models.
- Tests: t17 (director, Replicate, search) 23/23; t15 11/11; t16 23/23; t8 clean. Commit 41cb30e.

## Update 8 (Dec 2): gaze models fit on Harrison's recording
Recording panno-gaze-20261201-1631 (93 s, 2695 frames). Held-out free-look dots, median px (1440×765 screen; ~0.021 cm/px):
- 3D geometric model (shipping before): 316 in app, 308 in JS replay with the app's ~25 s calibration.
- Linear ridge pair (head-frame iris offsets + head pose; physical terms + eye blendshapes), averaged: 165 with lots of head movement in calibration, 587 with the current short one. Eye-crop PCA ridge 209, kernel ridge 229, blendshapes alone 219: no better.
- Calibration with 5 still + 12 head-move dots: linear 193. 13 still + 6 head-move: 265.
- Shared-offset click nudge made free-look error worse (error is head-pose driven); replaced.
Shipped: clicks during a settled fixation (≤ max(220, 2.5× tested error) away) store the last ~4 frames as labels (40 kept, 14 days) and refit the 3D model (clicks weighted 3×); the linear half joins (mix .5 or 1) only when it beats the 3D model by 10% on held-out data (the 4 test dots at calibration, the last 3 clicks after ≥ 10). Calibration samples (≤ 300) persist in panno:gazeData. Test: scratchpad t18 replays the recording through the shipped code.
