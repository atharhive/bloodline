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
