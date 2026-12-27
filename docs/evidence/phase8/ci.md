# CI on the final main commit

GitHub Actions run 52134290626 (`ci`, push on main) finished success on
2026-12-27T16:01:11Z, and the matching pull-request run 52134279487 finished
success. The earlier failures in this log history were test-side stale-snapshot
races found by CI itself (fixed in PRs #8, #11, #12), never a page or engine
failure. The read-only workflow (permissions: contents: read, no secrets)
installed Blood 0.0.25 and Clang, ran `blood test` 14/14, `blood check`,
`blood lint`, rebuilt the wasm and byte-compared it, ran every node check
including the 10,000-link fuzz and the problem/hall-of-fame verifiers, then both
Chromium passes (`e2e` and the extras pass) against a local static server.

Later green runs on main after content-only follow-ups: 52135857939 (PR #15
merge), 52136431364 (PR #17 merge) and 52137101246 (PR #18 merge), each
success, with the matching pull_request runs success as well.

The push run 52137987846 on main failed before any project step: GitHub
returned 503 to the installer download from `raw/HEAD`. The workflow now pins
the installer to the `v0.0.25` tag (same bytes as the copy used for the build)
and passes `--version 0.0.25`, with curl retries, so the toolchain cannot drift
or sit at the mercy of one transient response.
