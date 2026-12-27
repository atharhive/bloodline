# Build log

What was looked up, where, what was run, and the real output. One entry per
working step. Evidence files live in `docs/evidence/`.

## 2026-12-27

### Toolchain research (phase 0)

- Read `https://github.com/anomalyco/blood` (README, fetched 2026-12-27) and
  `https://blood-lang.org/`: Blood is MIT, early pre-alpha, compiles to native
  and WebAssembly, compiler is self-hosting.
- Read the repo's agent skill: `skills/blood/SKILL.md` (branch `dev`, read
  2026-12-27) and its bundled copy at
  `~/.blood/toolchains/v0.0.25/share/skill/SKILL.md`. The bundled copy matches
  the installed compiler; the dev one still said `v0.0.23`.
- Read `docs/guide/ffi.md` (branch `dev`) and `bench/wasm/README.md` for the
  `wasm32-unknown-unknown` recipe: `blood build ENTRY --target
  wasm32-unknown-unknown --emit cdylib --export-memory -o out.wasm`.
- Checked releases: latest is `v0.0.25` (GitHub API, 2026-12-27). Pinned
  `toolchain: "0.0.25"` in `package.blood`; the compiler stays at 0.0.25 for
  this build.
- Machine: Linux x86-64, 2 cores, 1.9 GiB RAM, glibc 2.39. Clang 18.1.3 and
  LLD 18.1.3 installed from Ubuntu 24.04 packages (`clang`, `lld`).
- Installed Blood 0.0.25 with the official installer (`tools/install/install.sh`
  read first). Output: `Installed blood 0.0.25 to
  /home/ubuntu/.blood/toolchains/v0.0.25`; `blood 0.0.25 (store vintage
  #e480e909)`.

### Phase 0 gate

- Built `probe/probe.blood` (exports `pr_add`, `pr_fill`, anchor `pr_root`) for
  `wasm32-unknown-unknown` with `blood build probe.hello.root --target
  wasm32-unknown-unknown --emit cdylib -o probe.wasm`. `blood test` in `probe/`
  passes 1/1. Output in `docs/evidence/phase0/toolchain.txt`.
- The module is 3,493 bytes, has zero imports, and exports `memory`,
  `__wasm_call_ctors`, `blood_alloc`, `blood_free`,
  `__blood_last_trap_ptr` and the three `pr_*` functions.
- Called from a web page (`probe/index.html`): `pr_add(2.5, 4.0) = 6.5`,
  `pr_fill` wrote `1,4,7,10,13,16,19,22`, page title `PROBE OK`. Recorded in
  `docs/evidence/phase0/browser.txt`.
- Surprise: `--export-memory` is not a `blood build` flag in 0.0.25 and a
  wasm-only `ld_flag` breaks native tests; the cdylib target already exports
  `memory`, so no flag is needed. `sfi`: probe needs no ffi `ld_flags` at all.
- Still uncertain: Firefox and Safari were not exercised yet (only the harness
  Chromium is installed here). Phase 3 retests the real engine in whatever
  browsers this machine can run, and the limit is recorded there.

### Phase 1 research (science)

- Zero-one principle: Knuth TAOCP Vol. 3 section 5.3.4 Theorem Z; Wikipedia
  "Sorting network" states the same theorem and proof sketch. Read both.
- Sorting-network sizes read from Bert Dobbelaere's list
  (bertdobbelaere.github.io/sorting_networks.html, fetched 2026-12-27):
  8 -> 19 CEs / 6 layers, 10 -> 29 CEs / optimal size, 16 -> 60 CEs with size
  bounds 55...60. Optimality for 9 and 10 is Codish, Cruz-Filipe, Frank,
  Schneider-Kamp (ICTAI 2014, JCSS 2016).
- Median of 9: Dobbelaere's median list row "9 (19, 7)", optimality from
  Smith 1996 ("Implementing Median Filters in XC4000E FPGAs", Xcell 23).
- Hillis 1990 (Physica D 42, 228-234) for co-evolving sorting networks;
  Valsalam and Miikkulainen 2013 JMLR for later symmetry-based search.
- Name: GitHub `atharhive/bloodline` was free (created), 998 GitHub repos
  contain "bloodline"; npm `bloodline` is taken (1.0.1); bloodline.pages.dev
  is taken by a family-tree page; .dev/.app/.io/.xyz all answer over HTTP.
- Copied the published 19-step 8-input network into a throwaway JS checker
  (`docs/evidence/phase1/check_net8.mjs`): passes all 256 cases and fails if
  any single step is removed. Output in `docs/evidence/phase1/check_net8.txt`.
- Gate: docs/SCIENCE.md has a source beside every number the page will show.

### Phase 2: the engine

- Wrote `blood/engine.blood` (checker, mutation, selection, events, targets),
  `blood/b64.blood`, `blood/print.blood`, `blood/wasm.blood` and `blood/cli.blood`.
  Pinned Blood 0.0.25 everywhere (`package.blood`, `toolchain: "0.0.25"`).
- The zero-one checker tests 64 cases per u64 word, one bit per case; a step on
  (i, j) replaces the two words with (a AND b, a OR b). Words are initialised
  arithmetically (`layer_word`), so a check needs no scratch memory at all.
- Cross-checked against an independent slow checker on 10,010 random valid
  networks, n = 2..8, inside `blood test`; both agree on validity and on the
  smallest failing case. Known networks pass and every single-step removal
  fails: 19-step 8-input, 29-step 10-input, 19-step median-9.
- Median expectation word comes from a 7-entry table of 64-bit lane masks, not
  a per-case loop. A median network is correctly rejected by the sort checker.
- Mutation rule change, measured: `random_step` now picks a uniform pair from
  n(n-1)/2 (the first version biased towards small i and reached 29 on 7 of 10
  seeds); after the change sort 10 reached 29 on 9 of 10 seeds, sort 8 on 9 of
  10 and median 9 on 10 of 10, all within 5M mutants. Evidence:
  `docs/evidence/phase2/seeds.txt`.
- Surprises: seeds 5 for sort 8 (stuck at 20) and seeds 5 for sort 10 (stuck at
  30) spend the whole 5M budget; `Evolve again` will therefore show the real
  stop when target is missed rather than pretend.
- Engine state is a 224-byte `@repr(C)` Copy struct passed by address; JS gets
  its size from `bl_state_size`. Events are 176 bytes each (8 mutants, 4 length,
  4 pad, 160 steps) written fresh on every `bl_step` call; the caller copies
  them out before the next slice.
- Built the freestanding module: `blood build bloodline.wasm.init --target
  wasm32-unknown-unknown --emit cdylib -o web/wasm/bloodline.wasm`. 59,522 bytes
  raw, 19,717 bytes gzip -9, zero imports, sha256
  `bfcdd1484683a800c5766d9f2f3ef20f9829cd9a70d6d6be4299dcfc8297ad09`.
  (Superseded: this was before the base64 and printer fixes. The shipped file,
  rebuilt with the same command, is `web/wasm/bloodline-5a314a66.wasm`: 60,389
  raw, 20,243 gzip at zlib level 9, sha256
  `5a314a66068a1e66b4a608624b8f509f1363726ffda8b6676a4a3c6b5cc56d16`; see
  `docs/evidence/phase8/size.txt`.)
- Bridge check (`tests/wasm_bridge.mjs`): wasm and CLI produce the same
  champion for sort 10 seed 1 (`E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1Y`),
  same seed twice gives the same run, malformed and non-sorting creatures are
  refused.
- Printed Blood code for the sort-10 and median-9 champions compiles and
  passes `blood test` in a throwaway package (`docs/evidence/phase2/printed.txt`).
- 100,000 random lists with duplicates and negatives: 0 failures for the
  29-step champion; median-9 verified on 20,000 random lists.
- `blood check` clean, `blood lint` 0 findings (one allowed advice:
  `large_copy_struct` for the 224-byte state, which is intentionally copied).
- Still uncertain: wasm speed under a browser worker, and memory growth over a
  ten-minute run: phase 3 measures both.

### Phase 3: the browser

- `web/engine.js` is the bridge: it checks ABI 1, allocates 224 bytes of state
  plus fixed event and output buffers with `blood_alloc`, decodes the 176-byte
  event records, and refuses to load a module with any import.
- `web/worker.js` runs `bl_step` in slices. The budget starts at 4,000 mutants
  and is multiplied or halved from the measured slice time to stay under 50 ms.
  Sort 10 and median 9 stop at a 5,000,000 mutant ceiling; sort 16 has no
  ceiling and has a visible Stop button. A hidden tab pauses a live run.
- `web/bridge.html` is the plain test page. In the harness Chromium build,
  sort 10 seed 1 produced the same champion as the CLI
  (`E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1Y`), 2,922,232 mutants, 1.34 s at
  full speed on an idle machine, 2.0 s with CDP CPU throttling at 4x. Under
  4x slowdown it measured 1.54M mutants/s, so sort 10 still finishes under the
  10-second phone gate. The harness runs on a 2-core VM, so wall times here are
  noisy: a later run sharing a core with a soak measured 2.99 s and 3.99 s at
  4x. Evidence: `docs/evidence/phase3/bridge.txt`.
- A silent worker is caught by a 2.5 s watchdog in `app.js`, which offers a
  Restart button and reloads the current creature through `bl_set`.
- Surprises: `bl_set` had to be added to the engine so a shared creature or a
  restarted worker could reload the exact state without replaying evolution; the
  event buffer is written afresh on every `bl_step` call (the page copies
  events out before the next slice), and the worker `stats` reply initially
  forgot its request id, which hung the soak run until fixed.
- Still uncertain: Firefox and Safari are not installed here; all browser
  results are Chromium.

### Phase 4: design studies

- Read how sorting networks are normally drawn (horizontal wires, vertical
  comparator bars, left-to-right step order) and Haeckel-era plate conventions.
  Three directions were drawn in `web/studies.html` through
  `web/creature.js`: plate (organic, glowing), engraving (straight wires,
  plate frame), sonar (mono, dotted threads). Six 1400x900 stills are in
  `docs/evidence/phase4/`.
- Automated description passes on the stills said plate reads as a glowing
  deep-sea creature, engraving reads as a scientific plate, sonar was weakest
  on legibility. Bead numerals were too small in the first pass, so the radius
  went to 9.6 px and numerals are baked into sprites at 500 weight.
- Canvas 2D holds the frame budget with 16 threads and 120 ribs: 60 fps
  desktop, 39 fps at 4x CPU slowdown in the recorded run (41 in an earlier run;
  before the sprites and cached background it was 11 fps at 4x). No WebGL
  context is created.
- Gate: the owner pick among the three directions is still open. The app ships
  the plate direction; switching is one constant in `web/app.js`. Recorded in
  `docs/DESIGN.md`.

### Phase 5: the show

- `web/app.js` implements the 25-second opening: 0-2 s creature with 45 ribs
  and the line "This is bubble sort."; 2-4 s beads flow; 4-19.3 s recorded
  improvements play back on a power curve so early drops come quickly and later
  ones slower; 20 s count locks; 20.4-22 s case counter fills to "1,024 of 1,024
  cases sorted"; 23 s closing line "Nobody told it how. Can you beat it at 16?".
  The engine line shows "playback slowed Nx" with the real run time. All events
  come from the real engine run; none are invented.
- Ribs on screen equal the engine's step count: `window.__ribsDrawn` is the
  drawn array length and `window.__bloodline.engineLen` is the engine's best
  length; the e2e pass samples a live run every 60 ms and found 29-42 samples
  where they agree. The drawn rib count is the step list length by construction.
- Beads are derived from the real network: `buildBeadPaths` swaps two beads
  only when their values compare out of order at that rib; `tests/beads.mjs`
  checks 200 random inputs against `sortByNetwork` output and head order.
- Reduced motion (`prefers-reduced-motion`): the page skips the timeline, jumps
  to the finished 29-rib state with no snap animations, full counter and the
  closing line; e2e checks snaps == 0.
- 360 px phone viewport: no horizontal overflow, every visible control at least
  40 px tall, drawer fits (338 px). Screenshots: `docs/evidence/phase5/`.
- Frame rate: 60 fps desktop, 39 fps at 4x CPU throttle in the recorded run
  (41 in an earlier run; mid-range phone stand-in, not a phone).
  `docs/evidence/phase5/fps.txt`.
- Surprises: a fixed-position readout overlapped the control row at 800 px
  tall; it is now anchored above the controls. The drawer overflowed a 360 px
  scroll width until it was put inside an overflow-hidden wrapper.
- Gate: the owner watches the opening on a phone and approves it. Not possible
  on this machine; Chromium at 360 px plus the 4x throttle numbers stand in.

### Phase 6: Beat it, Break it, Share

- Break it: tries removing ribs (even indices first, then odd) and asks the
  engine's checker; the first rib whose removal fails snaps off and the page
  shows the failing case with its 10 input bits. Put it back restores the rib.
- Beat it: editor with thread selects and Add rib (keyboard path: Tab reaches
  the selects and Enter activates Add rib), rib chips as buttons, and pointer
  drag between two threads to add a rib at that x position or tap a rib to
  remove it. Every edit is re-checked by the engine before the verdict line
  changes.
- Share: `#v1/s/10/1/<base64url>` built by `web/shares.js`. Parsing is strict
  (shape, version, n, seed, canonical base64url, each nibble i<j<n, length
  <= 160) and never throws. `tests/share_fuzz.mjs` fed 10,000 random, damaged
  and crafted links: 0 throws, every structurally accepted creature was run
  through the engine check, and an HTML payload link was rejected before any
  DOM use. A structurally valid fake 60-step creature is refused by the engine
  check (`bl_set` returns 0) and the page falls back to the real opening.
- Export: image is a 1200x675 PNG; clip is a WebM recorded from a canvas
  captureStream (VP8/VP9), verified to carry the EBML header, 989 KB in the
  e2e run. Browsers without MediaRecorder only see the image button.
- Opened a shared link in a fresh browser context: same 29 ribs, engine re-ran
  all 1,024 cases, page says it came from a link.
- Not verified here: the PRD's "plays after a real upload to X as a draft".
  There is no X account on this machine; the clip container is valid WebM and
  plays in Chromium.

### Phase 7: contributors

- Added `problems/` with a guide, a template, `median9` (worked example) and
  `sort16` (open challenge); `HALL_OF_FAME.md` and `hall_of_fame/`; and two
  verifiers, `scripts/verify_problem.mjs` and `scripts/verify_hall_of_fame.mjs`.
- `tests/problems_checks.mjs` passes the two real problems and the real hall of
  fame, then shows the checks reject: a wrong reference size, swapped
  valid/broken creatures, an unsourced "proven" claim for sort 16, a missing
  README, an even-sized median problem, malformed step text, a hall-of-fame row
  whose length disagrees with its creature, a creature that does not sort, a
  duplicate row, a reference without a URL, a row below the proven minimum and
  a malformed problem cell.
- Fresh-agent check: a subagent with no context was pointed only at
  `problems/README.md` and the examples and asked to add `problems/sort6`.
  Result and any guide gaps are recorded at the top of `docs/evidence/phase7/`.

### Phase 8: ready for the spike

- `web/_headers` (Cloudflare Pages): strict CSP, `frame-ancestors 'none'`,
  nosniff, no-referrer, immutable caching for `wasm/bloodline-*.wasm` and
  fonts, no-cache for `index.html`. A matching CSP meta tag is in
  `index.html` because GitHub Pages cannot serve custom headers.
- `.github/workflows/pages.yml` deploys `web/` to GitHub Pages on main;
  `.github/workflows/cloudflare.yml` is manual and needs CF secrets.
  `bloodline.pages.dev` is taken by another site, so the project slug is
  `bloodline-evolve`.
- First load: `node scripts/check_budget.mjs` totals about 102 KB gzip against
  the 300 KB target (wasm 20.2 KB gzip, fonts 50.7 KB, app.js 15.2 KB).
- Network: `tests/e2e-extras.mjs` recorded every request of a full session;
  all are same-origin static files (html, css, js, wasm, fonts). No API, no
  analytics.
- Blocked WebAssembly: the page explains the problem and draws the recorded
  29-rib creature with a "recorded run, not live" label.
- Claims audit: the page's numbers (45, 29, 19, 60, 1,024, 512, 59 pending)
  were compared against `docs/SCIENCE.md`; every one appears there with its
  source. README claims were checked the same way.
- GitHub Pages was not enabled on the repository during the build. A push on
  main tried the pages workflow and failed at configure-pages ("Get Pages site
  failed ... repository has Pages enabled"): exactly the owner gate. The
  workflow was changed to workflow_dispatch only; enabling Pages and running it
  is the first step after the owner says go.
- Rollback: not practised on the real host because nothing is deployed yet
  (PRD rule 10: ask before deploying publicly). On Cloudflare Pages, rollback
  is re-promoting the previous deployment; on GitHub Pages, `git revert` of the
  merge commit and the pages workflow republishes. This must be practised once
  right after the first deploy.

- 10-minute soak (`tests/soak.mjs`, Chromium): sort 16 ran 604 s. Wasm memory
  was 1,114,112 bytes at every one of 60 samples (first = last = max). 58,028,381
  mutants tried, best 120 -> 61 ribs. The lowest frame count in any 10 s sample
  was 260 (26 fps average during a dip, usually 550+); no page or console
  errors. Summary: `docs/evidence/phase8/soak.json`.

- CI: the read-only pull request workflow went green on main (run
  52134290626, success) after three test-only fixes for stale snapshot races
  the CI runner found (PRs #8, #11, #12). Evidence: `docs/evidence/phase8/ci.md`.
- Claims review: the separate reviewer pass failed twice on wording, not
  numbers. Fixed: README said every number was sourced in SCIENCE.md while
  measured figures live in LOG/evidence; the drawer paragraph hardcoded 10
  values on other tabs; the page's own "every number on this page" line
  overclaimed the same way; the two gzip tools differ by 228 bytes (20,015
  GNU gzip vs 20,243 zlib level 9) and are now both named. See
  `docs/evidence/phase8/claims-audit.md`.

### Phase 8 research addendum

- Cloudflare Pages free plan limits, read from
  <https://developers.cloudflare.com/pages/platform/limits/> (2026-12-27):
  up to 20,000 files per site, 25 MiB per file, unlimited static requests and
  bandwidth, 500 builds a month. Our site is ~40 files and every file is far
  below 25 MiB: the wasm is 60 KB raw. Caching rules: `_headers` sets
  `Cache-Control` per path; versioned wasm and fonts are immutable for a year,
  `index.html` is no-cache.
