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
