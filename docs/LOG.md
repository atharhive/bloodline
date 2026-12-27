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
