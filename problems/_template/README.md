# Your problem

One paragraph: what the creature must produce from `n` values, and why anyone
should care.

- Starting creature: bubble sort on `n` values (`n * (n - 1) / 2` steps).
- Checker: `kind` = `...` over all `2^n` binary inputs (zero-one principle).
- Score: number of compare-and-swap steps; fewer is better.
- Known best: `...` steps, proven/not proven, source: `...`

Delete this template text and keep the headings. `node scripts/verify_problem.mjs problems/yourslug`
must pass before you open a pull request.
