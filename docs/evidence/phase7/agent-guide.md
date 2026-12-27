# Phase 7 gate: a fresh agent adds a problem using only the guide

A subagent with no context was given a copy of the repo subset a contributor
needs (`problems/README.md`, the template, the two example problems, the
verifier and the wasm engine) in a scratch folder, and one instruction: follow
`problems/README.md` to add a Sort 6 problem and make the verifier pass.

It created `problems/sort6/problem.json` and `problems/sort6/README.md`
(kind sort, n 6, bubble start, 12 steps from the Dobbelaere list, a valid
15-step bubble creature and a 14-step broken one) and ran the verifier. Real
output:

```
FAIL problems/sort6:
  - reference.proven true is not sourced for sort/6 in docs/SCIENCE.md
PROBLEMS FAILED (1)
```

The gap was in our docs, not in the agent: `sort 6, 12 steps` is proven
optimal (Dobbelaere list row "6 (12, 5)", citing TAOCP vol. 3), but
`docs/SCIENCE.md` had no row for 6 and the verifier only accepted proven=true
for sort 8, 10 and median 9. Fixed by adding sort 6 to `docs/SCIENCE.md`
section 2 and the verifier's accepted set, and by saying so in the guide.
`problems/sort6/` is kept as a third problem, with its README reworded to say
it is an optimal 12-step size (proven). After the fix:

```
PASS problems/median9: reference 19 proven; tests.valid 19 steps valid; tests.broken 18 steps fails; bubble start 36 steps valid
PASS problems/sort16: reference 60 best known; tests.valid 120 steps valid; tests.broken 119 steps fails; bubble start 120 steps valid
PASS problems/sort6: reference 12 proven; tests.valid 15 steps valid; tests.broken 14 steps fails; bubble start 15 steps valid
PROBLEMS OK (3)
```
