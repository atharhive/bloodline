# Science: every number on the page has a source

Checked 2026-12-27. Page claims are collected in the table at the end; each one
points at a section below. Nothing on the page is allowed to state a number
that is not in this file.

## 1. Zero-one principle

> If a comparator network sorts every input made of 0s and 1s, it sorts every
> input of any ordered values.

- Knuth, *The Art of Computer Programming*, Vol. 3, Section 5.3.4, Theorem Z
  (the zero-one principle), first ed. 1973; the proof is by induction on the
  network depth. Section text: <https://seriouscomputerist.atariverse.com/media/pdf/book/Art%20of%20Computer%20Programming%20-%20Volume%203%20(Sorting%20&%20Searching).pdf>
- Wikipedia, "Sorting network", section "Zero-one principle":
  <https://en.wikipedia.org/wiki/Sorting_network#Zero-one_principle>
- The same argument applies to selection: an output wire carries the median of
  nine input values for all inputs iff, for every 0/1 input, it carries 1
  exactly when at least five of the nine inputs are 1. This is the
  "zero-one principle for selection" used by Bert Dobbelaere's median list and
  by the median-of-9 network literature (see 4).

Consequence for the page: for 10 values there are `2^10 = 1,024` binary inputs
and for 16 values `2^16 = 65,536`; for median of 9 there are `2^9 = 512`
cases. The counter "1,024 of 1,024 cases sorted" means the engine ran all 1,024
inputs against the champion, not that Blood proved anything formally.

## 2. Best known sorting-network sizes

Source A: Bert Dobbelaere, "List of sorting networks", small list (n <= 32):
<https://bertdobbelaere.github.io/sorting_networks.html>, fetched 2026-12-27.

| n | best size (CEs) | best depth | what the page says | source |
|---|---|---|---|---|
| 6 | 12 | 5 | optimal, from [TAOCPv3] | list row "6 (12, 5)" |
| 8 | 19 | 6 | optimal size proven in [CCFS16] | list row "8 (19, 6)" |
| 10 | 29 | 7 | optimal size proven in [CCFS16] | list row "10 (29, 8) (31, 7)" |
| 16 | 60 | 9 | best known size; size bounds 55...60; a 61-step, depth-9 network is also published | row "16 (60, 10) (61, 9) 55...60" |

Source B (independent): Wikipedia "Sorting network" gives the same minima for
small n and cites the same optimality paper. The optimality result itself is:

- M. Codish, L. Cruz-Filipe, M. Frank, P. Schneider-Kamp, "Twenty-Five
  Comparators Is Optimal When Sorting Nine Inputs (and Twenty-Nine for Ten)",
  2014 IEEE 26th International Conference on Tools with Artificial Intelligence
  (ICTAI), DOI 10.1109/ICTAI.2014.61; journal version "Sorting nine inputs
  requires twenty-five comparisons", *Journal of Computer and System Sciences*,
  2016, DOI 10.1016/j.jcss.2015.11.014.
  <https://ieeexplore.ieee.org/document/6984472> and
  <https://dl.acm.org/doi/10.1016/j.jcss.2015.11.014>
- [Harder20] T. Harder, "An Answer to the Bose-Nelson Sorting Problem for 11
  and 12 Channels", arXiv:2012.04400, 2020.
  <https://arxiv.org/abs/2012.04400>. Proves that 11 channels need at least 35
  and 12 channels at least 39 comparators, with a certificate checked in
  Isabelle/HOL.

### Engine target sizes

The engine stops a run when a creature reaches the size in `target_for` in
`blood/engine.blood`. Those values are published sizes; their proof status:

| kind | n | target | status | source |
|---|---|---|---|---|
| sort | 2, 3, 4, 5, 7 | 1, 3, 5, 9, 16 | proven minima (classical) | [TAOCPv3] |
| sort | 6 | 12 | proven | [TAOCPv3] |
| sort | 8, 9, 10 | 19, 25, 29 | proven | [CCFS16] |
| sort | 11, 12 | 35, 39 | proven | [Harder20] |
| sort | 13, 14, 15, 16 | 45, 51, 56, 60 | best known, not proven (13 has bounds 43...45) | Source A list |
| median | 3, 5, 7 | 3, 7, 13 | published best known | Source A median list |
| median | 9 | 19 | proven | [Smith96] |

Size optimality is proven for n <= 12 (classical for the smallest n,
[CCFS16] for 9 and 10, [Harder20] for 11 and 12). The engine targets for n >= 13
and the median targets below 9 are best known values, not proven minima.

The 16-input list row carries the bounds 55...60, so 56 to 59 are unresolved:
a 59-step (or shorter) creature would be a new best known result. We do not
claim it is impossible. The page says so plainly.

## 3. Bubble sort step counts

Bubble sort on n values uses `n(n-1)/2` adjacent compare-and-swaps:

| n | bubble steps | proven minimum | ratio |
|---|---|---|---|
| 6 | 15 | 12 | 1.25x |
| 8 | 28 | 19 | 1.47x |
| 10 | 45 | 29 | 1.55x |
| 16 | 120 | 60 (best known) | 2.0x |

These are arithmetic from the network itself; the engine's `bubble_network(n)`
is tested against `n*(n-1)/2`.

## 4. Median of 9

- Bert Dobbelaere, "List of median selection networks":
  <https://bertdobbelaere.github.io/median_networks.html>, row "9 (19, 7)"
  with comment "Optimality from [Smith96]". Fetched 2026-12-27.
- J. I. Smith, "Implementing Median Filters in XC4000E FPGAs", Xcell 23,
  Xilinx, 1996 (as cited by the list): a 19-comparator median-of-9 network.
- T. H. Cormen et al. treat median networks as selection networks; the
  zero-one reduction for selection is the same as in section 1.

So 19 is proven optimal for median of 9; 512 cases cover every input.

## 5. Earlier work (credit)

- W. D. Hillis, "Co-evolving parasites improve simulated evolution as an
  optimization procedure", *Physica D* 42 (1990) 228-234,
  <https://www.cse.unr.edu/~sushil/class/gas/papers/DannyHillisCoevolution.pdf>.
  The paper applies the system to generating minimal sorting networks; a
  16-input, 61-comparator network was evolved.
- V. K. Valsalam, R. Miikkulainen, "Using Symmetry and Evolutionary Search to
  Minimize Sorting Networks", *Journal of Machine Learning Research* 14 (2013)
  153-189, <https://jmlr.org/papers/volume14/valsalam13a/valsalam13a.pdf>:
  symmetry-based evolutionary search for minimal sorting networks, improving
  several best known sizes.
- C. W. Reynolds-style boid flocking is the reference for the creature's
  drift; the PRD's own research note says "deep-sea animals and scientific
  plates" for its visual reference.

What is new here is the live, in-browser creature whose body is the program and
whose engine is written in Blood, not the existence of sorting networks or
their evolution.

## 6. Name and address availability

Checked 2026-12-27 with the GitHub API, the npm registry, RDAP and plain HTTP:

| Namespace | Result |
|---|---|
| GitHub `atharhive/bloodline` | created 2026-12-27 (was free) |
| GitHub search `bloodline in:name` | 998 repositories (the word is not unique) |
| npm `bloodline` | taken, version 1.0.1, "Proper inheritance in JavaScript" |
| `bloodline.pages.dev` | taken (a family-tree site answers) |
| `bloodline.dev` / `bloodline.app` / `bloodline.io` / `bloodline.xyz` | all answer on HTTP, all appear registered; none confirmed free |
| Custom domain | not bought (PRD rule 10: ask before buying) |

Consequence: the Cloudflare Pages project must not be called `bloodline`; the
deploy uses a project slug such as `bloodline-evolve` and the GitHub Pages copy
lives at `https://atharhive.github.io/bloodline/`.

## 7. Prototype timings from the PRD (pre-Blood)

Measured 2026-12-27 on a small two-core cloud machine, JavaScript/C prototype:

| Problem | Bubble | Best known | Prototype result | Time |
|---|---|---|---|---|
| Sort 6 | 15 | 12, proven | 12 in 10 of 10 runs | under 13 ms (JS) |
| Sort 8 | 28 | 19, proven | 19 in 10 of 10 runs | 1 to 13 ms (JS) |
| Sort 10 | 45 | 29, proven | 29 in 3 of 3 runs | 0.25 to 0.38 s (JS) |
| Sort 12 | 66 | 39, proven [Harder20] | 39 in 1 of 1 run | about 0.1 s (C) |
| Sort 16 | 120 | 60, not proven | 61 and 62 in two runs | 90 s each (C) |
| Median of 9 | 36 | 19, proven | 19 in 3 of 3 runs | under 0.1 s (C) |

No Blood code has been timed yet. The Blood numbers in `docs/LOG.md` and in
`docs/evidence/phase2/` replace nothing here; they are separate measurements on
the pinned compiler.

## 8. Claims the page may make

| Claim on the page | Source |
|---|---|
| 45 ribs for bubble sort on 10 values | section 3 |
| 29 is the proven minimum for 10 values | section 2 |
| 19 is the proven minimum for 8 values | section 2 |
| 60 is the best anyone has published for 16 values | section 2 |
| 1,024 of 1,024 cases sorted (10 values) | section 1 |
| 65,536 of 65,536 cases sorted (16 values) | section 1 |
| 512 of 512 cases tested (median of 9) | section 4 |
| 19 is the proven minimum for median of 9 | section 4 |
| "Rediscovered" (not "discovered") the 29-step network | section 2 |
| "Every 0/1 case checked", not "formally verified by Blood" | section 1 |
| "Fewer compare steps", not "faster than your language's sort" | PRD claims table |
| "Creatures are data, so they cannot run code", not "impossible to crash" | PRD claims table |
