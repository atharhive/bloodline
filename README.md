# Bloodline: watch code evolve

A glowing creature whose body is a real sorting program. It evolves in front of
you until it sorts with fewer steps. The evolution engine is written in Blood and
runs entirely in your browser.

**One-line pitch:** I gave bubble sort a body and let it evolve in your browser.
Written in Blood.

## What you see

A creature is a sorting network: a fixed list of compare-and-swap steps. Fewer
steps is a better creature. Bubble sort for 10 values is 45 steps, drawn as 45
ribs. Evolution mutates the step list, checks every mutant against all 1,024
binary inputs (the zero-one principle turns that check into a check of every possible input),
and keeps anything correct that is no longer than its parent. It reaches the
proven 29-step minimum for 10 values in front of you, played back slowly
across a 25-second opening because the real run takes about a second.

- `Sort 10`: the opening show. 45 ribs become 29, the proven minimum.
- `Sort 16`: the open challenge. The best anyone has published is 60; 59 would
  be a new best known result. It has a visible Stop button and pauses when the
  tab is hidden.
- `Median of 9`: a second problem type on the same engine. The middle bead has
  to come out right for all 512 cases.

Four controls: **Evolve again**, **Break it**, **Beat it**, **Share**.
**Beat it** lets you drag between two threads to add a rib, or tap a rib to take
it out, and says instantly whether the creature sorts everything or which input
it fails. **Share** copies a link that carries the creature in the `#` part of
the address, or saves an image or a short WebM clip.

The drawer (Blood code, family tree, how it works) shows the champion as a
Blood function with its own exhaustive test, the improvement history, and the
engine line: Blood version, WebAssembly size, and live mutants per second.

## Quick start

Needs Blood `0.0.25` (pinned in `package.blood`), Clang 16+, `wasm-ld` on
`PATH`, Node 22 or newer (tests only). Install Blood with the official
installer, then:

```sh
export PATH="$HOME/.blood/bin:$PATH"
make engine        # blood test, check, lint; build web/wasm/bloodline-<hash>.wasm
make test-node     # bridge, beads, share fuzz, problems, hall of fame, budget
python3 -m http.server 8088 --directory web &
open http://localhost:8088/
```

Browser checks (Playwright + Chromium):

```sh
npm ci && npx playwright install chromium
BASE=http://localhost:8088 node tests/e2e.mjs
BASE=http://localhost:8088 node tests/e2e-extras.mjs
```

Long runs on the command line:

```sh
blood build bloodline.cli.main --release -o ./bloodline-cli
./bloodline-cli run --n 16 --seed 7 --budget 50000000 --json
./bloodline-cli bench sort 10 10 --budget 5000000
./bloodline-cli check sort 10 <base64url-steps>
./bloodline-cli print sort 16 <base64url-steps>   # a Blood file you can test
```

## The engine

Everything that decides anything is in `blood/` and compiled to freestanding
`wasm32-unknown-unknown`. The JavaScript draws and routes clicks; it does not
compute a step count, a case count, or an improvement on its own.

| Export | Does |
|---|---|
| `bl_init(state, problem, n, seed)` | reset to bubble sort for that n, seed the RNG |
| `bl_step(state, budget, events)` | try up to `budget` mutants; append improvement events |
| `bl_best(state, out)` | copy the current creature (bytes, one per step) |
| `bl_set(state, problem, n, seed, steps)` | load a checked creature (share links, restart) |
| `bl_check(n, problem, steps)` | 0 valid, failing case + 1 invalid, 0xFFFFFFFF malformed |
| `bl_print(n, problem, steps, out)` | the creature as Blood source with its test |
| `bl_tried`, `bl_accepted`, `bl_stopped`, `bl_best_len`, `bl_target`, `bl_state_size` | state |

One generation, exactly as in the PRD: copy the parent; apply 1 to 3 edits
chosen equally (30% remove, 30% replace, 30% move, 10% insert, random pairs
uniform over all n(n-1)/2); reject anything longer than the parent; check it;
a correct child becomes the parent even at equal length (sideways moves); a
shorter one is recorded as an event with its mutant number. The same seed,
problem and engine version always give the same run.

The check tests 64 cases at once: one bit per case in a u64; a step on (i, j)
replaces the two words with (a AND b, a OR b); sorted means no position holds 1
while the next holds 0. It stops at the first failing word and returns the
smallest failing case. A creature is a byte list with a fixed 160-step maximum,
no loops, no memory access: data, not code. Every shared link is re-checked by
the engine before the page shows a valid badge.

Measured on the pinned compiler and the 2-core build machine:

| Check | Result |
|---|---|
| wasm module | 60,389 bytes raw, about 20 KB gzip -9 (20,015 bytes with GNU gzip, 20,243 with zlib level 9 as used by `check_budget.mjs`), zero imports, reproducible sha256 |
| first load, everything | about 100 KB gzip (limit 300 KB), no external requests |
| `blood test` | see `docs/evidence/phase2` (checker cross-test, known networks, seeds) |
| sort 8, 10 seeds | reached 19 on 9 of 10 seeds within 5M mutants |
| sort 10, 10 seeds | reached 29 on 9 of 10 seeds within 5M mutants |
| median 9, 10 seeds | reached 19 on 10 of 10 seeds |
| sort 10, real run (Chromium, this build machine) | 2,922,232 mutants; 1.07 s in the recorded run (`web/recorded.js`), 1.34 s and 1.53 s in two idle runs (`docs/LOG.md`, `docs/evidence/phase3/bridge.txt`); 2.0 s at 4x CPU slowdown |
| frame rate (Chromium) | 60 fps desktop; about 40 fps with 4x CPU slowdown (39 recorded in `docs/evidence/phase5/fps.txt`, 41 in an earlier run in `docs/LOG.md`) |
| 10-minute sort 16 soak (Chromium) | wasm memory flat at 1,114,112 bytes, 58,028,381 mutants tried, 120 ribs down to 61, never fewer than 260 frames per 10 s sample |

## The claims we make

| Say | Do not say | Why |
|---|---|---|
| Fewer compare steps | Faster than your language's sort | Step count is what is measured, not run time |
| Rediscovered the proven minimum for 10 values | Discovered a new algorithm | The 29-step answer is already known |
| Every 0/1 case checked | Formally verified by Blood | The check is our own exhaustive test |
| Creatures are data, so they cannot run code | Blood makes it impossible to crash | Blood's ownership checker still has known gaps |
| The engine mutates creatures and prints them as Blood | Every mutant is recompiled | Compiling each mutant would be far too slow |

Every number the page shows about the problem has a source in
[docs/SCIENCE.md](docs/SCIENCE.md). Measured numbers about the engine, the
browser and the file sizes are not scientific claims; each is recorded in
[docs/LOG.md](docs/LOG.md) and `docs/evidence/`, with the command that produced
it where one is noted and raw outputs or screenshots otherwise.

## Hosting

Static files only. No server code, database, API key or VPS.

- **Cloudflare Pages**: publish the `web/` folder. The project slug must not be
  `bloodline` (that pages.dev subdomain is taken by another site); use
  `bloodline-evolve`, which gives `https://bloodline-evolve.pages.dev`.
  `web/_headers` sets a strict CSP, long-lived caching for the versioned wasm
  and fonts, and no-cache for `index.html`. `.github/workflows/cloudflare.yml`
  is manual and needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
- **GitHub Pages**: `.github/workflows/pages.yml` is manual (workflow_dispatch),
  so nothing is published until the owner says go. One-time setup: Settings ->
  Pages -> Source: GitHub Actions; then run the workflow. It publishes `web/`
  to `https://atharhive.github.io/bloodline/`, the same files, second copy.
- **Rollback**: Cloudflare keeps every deployment; re-promote the previous one
  in the dashboard, or `git revert` the commit and let both workflows publish
  again. Practice this before a launch spike.
- No custom domain has been bought; the name question is still the owner's.

## Repository layout

| Path | Contents |
|---|---|
| `blood/` | Engine: checker, mutation, selection, events, printer, wasm exports, CLI |
| `web/` | Static site: page, renderer, worker, share links, export, fonts, og image |
| `probe/` | Phase 0 toolchain probe (a tiny Blood wasm module called from a web page) |
| `problems/` | Problem folders, template, median 9 worked example, sort 16 challenge |
| `scripts/` | Problem, hall-of-fame and size-budget verifiers used by CI |
| `tests/` | Blood-external checks: bridge, beads, fuzz, browser passes, soak |
| `docs/` | SCIENCE, LOG, DESIGN, evidence for every gate |
| `.github/workflows/` | CI on every pull request, GitHub Pages, manual Cloudflare deploy |

## Contributors

Problems live in `problems/<name>/` and are contributed by pull request; the
guide and template are in [problems/README.md](problems/README.md) and
[`problems/median9/`](problems/median9/) is the worked example. Hall of fame:
[HALL_OF_FAME.md](HALL_OF_FAME.md), updated by pull request and re-checked by
`node scripts/verify_hall_of_fame.mjs`. Pull requests from strangers run with
read-only permissions and no secrets. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

MIT for the code. Fonts are under the SIL Open Font License; see
[LICENSE-FONTS.md](LICENSE-FONTS.md).

Earlier work this stands on: Danny Hillis's co-evolving sorting networks
(1990), Knuth's zero-one principle (TAOCP vol. 3, 5.3.4), Codish, Cruz-Filipe,
Frank and Schneider-Kamp on the proven 8- and 10-input minima, Smith's median-9
network, Valsalam and Miikkulainen's evolutionary search, and Bert Dobbelaere's
lists of best known networks. All of it is credited in
[docs/SCIENCE.md](docs/SCIENCE.md).
