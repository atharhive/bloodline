# Bloodline: watch code evolve

A glowing creature whose body is a real sorting program. It evolves in front of
you until it sorts with fewer steps. The evolution engine is written in Blood and
runs entirely in your browser.

**One-line pitch:** I gave bubble sort a body and let it evolve in your browser.
Written in Blood.

## What you are looking at

A creature is a sorting network: a fixed list of compare-and-swap steps. Fewer
steps is a better creature. Bubble sort for 10 values is 45 steps, drawn as 45
ribs. Evolution mutates the step list, checks every mutant against all 1,024
binary inputs (the zero-one principle makes that a real proof for every input),
and keeps anything correct that is no longer than its parent. It reaches the
proven 29-step minimum for 10 values in front of you.

- `Sort 10`: the opening show. 45 ribs become 29.
- `Sort 16`: the open challenge. The best anyone has published is 60; 59 would
  be a new result.
- `Median of 9`: a second problem type on the same engine (choose 9 inputs,
  output the middle one).

## Run it locally

Everything below needs Blood `0.0.25` pinned in `package.blood`, plus Clang 16+
and `wasm-ld` on `PATH`.

```sh
# 1. Engine tests, static check and lints
blood test && blood check && blood lint

# 2. Build the WebAssembly engine (59.5 KB raw, 19.7 KB gzip -9, zero imports)
blood build bloodline.wasm.init --target wasm32-unknown-unknown --emit cdylib \
  -o web/wasm/bloodline.wasm

# 3. Serve the static site
python3 -m http.server 8080 --directory web
# open http://localhost:8080/
```

The command-line engine for long runs:

```sh
blood build bloodline.cli.main --release -o ./bloodline-cli
./bloodline-cli run --n 16 --seed 7 --budget 50000000 --json
./bloodline-cli bench sort 10 10 --budget 5000000
```

Re-check any shared creature (the step list after the `#` in a share link):

```sh
./bloodline-cli check sort 10 <base64url-steps>
./bloodline-cli print sort 10 <base64url-steps>   # prints a Blood file you can test
```

## The claims we make

| Say | Do not say | Why |
|---|---|---|
| Fewer compare steps | Faster than your language's sort | Step count is what is measured, not run time |
| Rediscovered the proven minimum for 10 values | Discovered a new algorithm | The 29-step answer is already known |
| Every 0/1 case checked | Formally verified by Blood | The check is our own exhaustive test |
| Creatures are data, so they cannot run code | Blood makes it impossible to crash | Blood's ownership checker still has known gaps |
| The engine mutates creatures and prints them as Blood | Every mutant is recompiled | Compiling each mutant would be far too slow |

Every number shown on the page has a source in [docs/SCIENCE.md](docs/SCIENCE.md).
What was looked up, run and measured along the way is in [docs/LOG.md](docs/LOG.md).

## Repository layout

| Path | Contents |
|---|---|
| `blood/` | The engine: checker, mutation, selection, events, code printer, wasm exports, CLI |
| `blood/*_tests.blood` | Engine tests, run by `blood test` |
| `web/` | The static site: canvas creature, worker, share links, export |
| `probe/` | Phase 0 toolchain probe (a tiny Blood wasm module called from a web page) |
| `problems/` | One folder per problem, with checker, starting creature and tests |
| `docs/` | Science notes with sources, build log, evidence, design studies |
| `docs/evidence/` | Real command output and screenshots for every gate |
| `.github/workflows/` | CI, GitHub Pages copy, pull-request checks |

## Contributors

Problems live in `problems/<name>/` and are contributed by pull request. See
[CONTRIBUTING.md](CONTRIBUTING.md) and the template in
[`problems/median9/`](problems/median9/), which is the worked example. At launch
problems must use compare-and-swap creatures only, which keeps every
contribution safe and checkable.

Hall of fame: [HALL_OF_FAME.md](HALL_OF_FAME.md), updated by pull request.

## Licence

MIT. See [LICENSE](LICENSE).

Earlier work this stands on: Danny Hillis's co-evolving sorting networks,
Knuth's zero-one principle, and Bert Dobbelaere's list of best known networks.
All of it is credited in [docs/SCIENCE.md](docs/SCIENCE.md).
