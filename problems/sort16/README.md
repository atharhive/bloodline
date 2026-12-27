# Sort 16: the open challenge

Sort sixteen values with as few compare-and-swap steps as you can.

- Starting creature: bubble sort on 16 values (120 steps).
- Checker: the prefix check is the same zero-one check over all 65,536 binary
  inputs, 64 at a time.
- Score: number of compare-and-swap steps.
- Known best: 60 steps, but optimality is **not** proven. Bert Dobbelaere's list
  (<https://bertdobbelaere.github.io/sorting_networks.html>, row "16 (60, 10)
  (61, 9)") gives the size bounds 55 to 60. A 59-step (or shorter) creature
  would be a new best known result.

Nobody has to trust the page for this claim: run
`bloodline-cli check sort 16 <base64url>` on your own creature, or open its
share link and the engine on that page checks all 65,536 cases before showing a
valid badge.
