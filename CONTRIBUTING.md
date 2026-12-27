# Contributing

Bloodline is small on purpose: one page, one engine, one creature. There are
four useful pull requests.

## 1. Send a better creature (Hall of Fame)

Open a pull request that adds `hall_of_fame/<problem>-<steps>.txt` (one
base64url step list and nothing else) and a row in
[`HALL_OF_FAME.md`](HALL_OF_FAME.md). Run:

```sh
node scripts/verify_hall_of_fame.mjs
```

The script decodes the creature and asks the Blood engine to check every 0/1
case. A creature that does not sort, or whose length does not match the row, is
refused before a maintainer looks at it. A 59-step sort 16 creature would be a
new best known: open an issue first so three independent checkers can confirm it.

## 2. Add a problem

Copy `problems/_template/` to `problems/<your-id>/`, fill in `problem.json` and
`README.md`, then run `node scripts/verify_problem.mjs problems/<your-id>`. At
launch every problem must be a compare-and-swap creature (kind `sort` or
`median`), with a real source for its known best and one working `valid` and one
`broken` test creature. The guide is in [`problems/README.md`](problems/README.md).

## 3. Fix the engine or the CLI (Blood)

The engine lives in `blood/`. Needs Blood 0.0.25 (pinned in `package.blood`),
Clang 16+ and `wasm-ld`.

```sh
blood test && blood check && blood lint
blood build bloodline.wasm.init --target wasm32-unknown-unknown --emit cdylib \
  -o web/wasm/bloodline.wasm
```

If the built bytes change, the hash changes too: copy to
`web/wasm/bloodline-<first 8 hex>.wasm` and update `ENGINE_FILE` in
`web/engine.js` and the name in `scripts/check_budget.mjs` and
`.github/workflows/ci.yml`. The engine must stay dependency-free: zero wasm
imports, no clock, no random source, no file or network access.

## 4. Fix the page

```sh
npm ci
npx playwright install chromium
python3 -m http.server 8088 --directory web &
BASE=http://localhost:8088 node tests/e2e.mjs
BASE=http://localhost:8088 node tests/e2e-extras.mjs
node scripts/check_budget.mjs
```

The page may not promise more than [docs/SCIENCE.md](docs/SCIENCE.md) can
source. Read the claims table in the README before changing any sentence near a
number. First load must stay under 300 KB compressed; there are no servers, no
API keys and no trackers.

## What CI runs on your pull request

`ci.yml` runs with `permissions: contents: read` and no repository secrets:
Blood tests, check and lint; a rebuild that must byte-match the committed wasm;
the wasm bridge, bead derivation, 100,000 random lists, 10,000 share-link fuzz;
the problem and hall-of-fame verifiers; the size budget; and both Playwright
passes in Chromium.

## Pull request style

- Title: `type(scope): lowercase summary` (`feat`, `fix`, `docs`, `test`,
  `chore`), no emoji, no em dashes.
- One working step per commit, with the commands you ran and their real output
  in the description.
- Say what you measured, not what you hope. If a number is a prototype figure,
  say so.
