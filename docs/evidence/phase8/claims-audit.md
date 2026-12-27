# Separate claims review

A reviewer that had not written the page compared every numeric, scientific and
measured claim in the page, README, hall of fame and problems against
`docs/SCIENCE.md`, `docs/LOG.md` and `docs/evidence/`. Problem facts must trace
to SCIENCE.md; measured facts must trace to LOG.md or evidence. The page copy
must obey the say / do-not-say table in README.md.

Four passes were run on the real files. Nothing was edited by the reviewer.

## Pass 1 - failed, 7 findings

Findings included: README said every number was sourced in SCIENCE.md while
measured numbers were not; the "how it works" drawer paragraph hardcoded values
for 10 values on the median and 16 tabs; a recorded-run timing did not match
the README wording. Fixes landed through PRs #5 and #13: README now separates
problem numbers (SCIENCE.md) from measured figures (LOG.md and docs/evidence);
the drawer paragraph lists 1,024 (10), 65,536 (16) and 512 (median 9); README
quotes the recorded run exactly; and where the reviewer pointed at layout wording
in DESIGN.md the numbers were checked against the layout code. The fresh-agent
guide trial in phase 7 separately exposed that sort 6 was missing from
SCIENCE.md; sort 6 is now in the tables and the accepted-proof list.

## Pass 2 - failed on wording

- `web/index.html` still said "Every number on this page has a source in
  docs/SCIENCE.md". It now says every number *about the problem* does, and names
  the engine line as measured or recorded in LOG.md and docs/evidence.
- README named one gzip tool for the wasm size while the budget script prints a
  different zlib figure. Both are now named: 20,015 bytes with GNU gzip, 20,243
  with zlib level 9.

## Pass 3 - failed on two range endpoints

- "37 to 41 fps at 4x" had no 37 fps throttled measurement (39 is in
  `phase5/fps.txt`, 41 in LOG.md).
- "1.1 to 1.5 s" used 1.1 s from the fallback recording only.
- README now cites each recorded figure with its file: 1.07 s recorded, 1.34 s
  and 1.53 s idle, 2.0 s at 4x; 39 and 41 fps, "about 40".

## Pass 4 - PASS

Verbatim result: `Overall: PASS`. Verified README.md:109-110 against
`docs/evidence/phase3/bridge.txt` (1,528 ms, 1,965 ms, 2,922,232 mutants),
`docs/LOG.md:124` (1.34 s) and `web/recorded.js` (`ms`: 1072); the frame-rate row
against `phase5/fps.txt` (39) and `docs/LOG.md:153` (41); the how-it-works
paragraph at `web/index.html:105`; and the remaining README table rows,
including the seed tables in `docs/evidence/phase2`.

## Three pass-1 leftovers, closed in PR #16

Re-reading the full pass-1 report after pass 4 showed three items that the
later passes had not re-flagged: README still called the zero-one check "a real
proof for every input"; the share text in web/app.js said "best anyone has
found for 16 values" instead of "best published result"; and the SCIENCE.md
table gave the best depth for n=16 as 10 while its cited row lists a depth-9
network at 61 steps (depth 10 belongs to the size-optimal 60-step network).
All three are changed; nothing numeric was altered.
