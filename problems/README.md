# Problems

Each folder here is one problem for Bloodline. At launch a problem must be a
compare-and-swap creature: a fixed list of steps on two positions, checked
exhaustively by the Blood engine's zero-one checker. That is what keeps every
contribution safe (a creature is data, not code) and checkable.

## Add a problem in one pull request

1. Copy [`_template/`](_template/) to `problems/<your-id>/`.
2. Fill in `problem.json`:

   | Field | Meaning |
   |---|---|
   | `id` | Must equal the folder name: lowercase letters, digits, underscores. |
   | `title` | One short sentence-case title. |
   | `kind` | `sort` or `median`. These are the two kinds the engine checks at launch. |
   | `n` | Number of values. 2 to 16 for `sort`; odd 3 to 9 for `median`. |
   | `start` | `bubble`. The starting creature is bubble sort on `n` values. |
   | `score` | `steps`. Fewer compare-and-swap steps is a better creature. |
   | `reference` | `{ "size": 19, "proven": true, "source": "https://..." }`. `size` must be the known best for that kind and `n`, with a source you read. `proven` is true only when the source says optimality is proven **and** the proof is accepted by the verifier; at launch that list is sort 6, sort 8, sort 10 and median 9, matching `docs/SCIENCE.md`. Size optimality is also proven for other small n (for example sort 12 is in `docs/SCIENCE.md` section 7), but the verifier only accepts the four listed until a later pull request adds a row to `docs/SCIENCE.md` and to the list in `scripts/verify_problem.mjs`. For anything else use `proven: false`. |
   | `tests.valid` | Base64url steps of a creature that passes. |
   | `tests.broken` | Base64url steps of a creature that fails (structure valid, does not sort). |
3. Write `README.md`: what the problem is, why it is interesting, the starting
   creature, the checker in one sentence, the known best with its source.
4. Run the checks:

   ```sh
   node scripts/verify_problem.mjs problems/<your-id>
   ```

5. Open a pull request. CI runs the same script on every `problems/*` folder and
   refuses a wrong checker, a missing source, a `reference.size` that does not
   match the engine's table, or a test creature that does not do what it claims.

`median9/` is the worked example. `sort16/` is the open challenge.

## Hall of fame

Best creatures people send are listed in [`../HALL_OF_FAME.md`](../HALL_OF_FAME.md).
A hall-of-fame pull request adds one row and a creature file under
`hall_of_fame/`. `node scripts/verify_hall_of_fame.mjs` re-runs the engine check
on every verified row, and refuses a creature that does not sort or whose
length does not match the row.
