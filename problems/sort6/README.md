# Sort 6

Sort six values with as few compare-and-swap steps as you can. It is a small
worked problem added by a fresh contributor from the guide, and a warm-up for
the open Sort 16 challenge.

- Starting creature: bubble sort on 6 values (15 steps).
- Checker: for every one of the 64 binary inputs, the output must be sorted
  (all 0s before all 1s). By the zero-one principle, that is enough for every
  ordered input, not only 0/1.
- Score: number of compare-and-swap steps; fewer is better.
- Known best: 12 steps, optimal (proven); source: Bert Dobbelaere's list
  <https://bertdobbelaere.github.io/sorting_networks.html>, row "6 (12, 5)",
  citing Knuth, TAOCP vol. 3; see `docs/SCIENCE.md` section 2.
