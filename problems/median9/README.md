# Median of 9

Find the middle value of nine inputs. A median filter is a common way to take
noise out of a photo, and median selection is the second problem type the same
Blood engine was built for. Unlike sorting, the other eight outputs are allowed
to be anything: only the middle wire has to hold the median.

- Starting creature: bubble sort on 9 values (36 steps).
- Checker: for every one of the 512 binary inputs, the middle output wire must
  hold 1 exactly when at least five inputs are 1. By the zero-one principle for
  selection, that is enough for every ordered input, not only 0/1.
- Score: number of compare-and-swap steps; fewer is better.
- Known best: 19 steps, proven optimal (Smith 1996, as cited by Bert
  Dobbelaere's list of median selection networks:
  <https://bertdobbelaere.github.io/median_networks.html>, row "9 (19, 7)").

The engine prints a median creature as a Blood function that returns `xs[4]`
and tests all 512 binary inputs. The page's `median 9` tab runs the same engine
with problem kind 1.
