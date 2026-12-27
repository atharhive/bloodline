# Creature design: phase 4 studies

Three directions were drawn, each at 45 ribs (bubble sort on 10 values) and at
29 ribs (the proven minimum). Stills are in `docs/evidence/phase4/`.

## What was looked up

- How sorting networks are normally drawn: n horizontal wires, vertical
  comparator bars joining two wires, left-to-right order is the step order
  (Knuth, TAOCP vol. 3, 5.3.4; Wikipedia "Sorting network"). The creature keeps
  that reading: x is step order, each rib joins the two threads of its step.
  What changes is that threads curve, taper at tail and head, and drift.
- Deep-sea references: translucent drifting bodies and glowing lures of
  siphonophores and comb jellies; 19th-century scientific plates for the idea of
  a specimen drawn on a dark field with a figure caption (Ernst Haeckel,
  *Kunstformen der Natur*, 1904, radiolarian and siphonophore plates).
- Canvas 2D against WebGL for 16 threads, 120 ribs and 16 moving beads: Canvas 2D
  was kept because it holds the frame budget on its own. Measured in Chromium on
  the 2-core build machine at 1280x800: 60 fps settled on desktop, 39 fps with
  CDP CPU throttling at 4x in the recorded run, 41 in an earlier run
  (`docs/evidence/phase5/fps.txt`). Bead glow, bell and
  numeral are baked into sprites and the background into one cached image; no
  per-frame radial gradients. No WebGL context is created, so there is no shader
  or context-loss code to maintain.

## The three directions

| Study | Idea | Reads as |
|---|---|---|
| **A: plate** (`studies/study-plate-*.png`) | Organic curved threads with a widening body, bowed ribs, glowing numbered beads, serif count | A glowing deep-sea animal that tightens as ribs drop |
| **B: engraving** (`studies/study-engraving-*.png`) | Straight wires, double-stroked vertical ribs, bone ink on black, plate frame and "Fig. 1" caption | A scientific plate of a sorting network |
| **C: sonar** (`studies/study-sonar-*.png`) | Monospace type, dotted threads, thin red ribs, grid, scanned labels | An instrument read-out |

The stills were reviewed by eye (including automated description passes). A and
B both read clearly; C had weaker legibility (dim fine type, less obvious
meaning), so it is not a candidate. A fits the product's feeling best ("wait, it
found that by itself?"), and B is kept as a documented alternative.

**Owner gate:** the PRD asks the owner to pick one direction. That pick is still
open. The app ships direction **A** (`STYLE = "plate"` in `web/app.js`); the
renderer and both stills for B exist, so switching is a one-line change plus a
re-run of the visual checks.

## What changed after looking at the stills

- Bead numerals were too small and bloomed: radius raised (9.6 px desktop,
  7.6 px phone), numerals set in 500 weight at 1.1x radius, baked into sprites.
- Thread contrast raised (`threadAlpha` 0.5 to 0.6) after the first plate review.
- Vertical rhythm fixed for 800 px tall windows: the readout is anchored above
  the controls instead of at a fixed top offset, so the meta and engine lines
  cannot collide with the control row.
- The body tightens as ribs drop: with 29 of 45 ribs the drawn body is about
  7% shorter and rib spacing is 1.55x wider, so the 45-rib and 29-rib bodies
  read differently at 360 px thumbnail size (checked with the stills).

## Not done

- Safari could not be run on the build machine (Linux). WebKit was not
  available either; the checks are Chromium only, stated as such everywhere.
- A phone was not available: the 4x CPU throttle figure is a stand-in, not a
  device measurement.
