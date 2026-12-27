# Hall of fame

Best creatures people have sent, one row each. A verified row's creature lives
in `hall_of_fame/<problem>-<steps>.txt`: one base64url step list and nothing
else. Reference rows are records published elsewhere and link to their source.

Every pull request runs `node scripts/verify_hall_of_fame.mjs`, which decodes
each verified creature and re-runs the Blood engine's exhaustive check before
the row is accepted.

| Problem | Steps | Sent by | Status | Creature or source |
|---|---|---|---|---|
| sort 10 | 29 | Bloodline engine, seed 1 | verified | hall_of_fame/sort10-29.txt |
| median 9 | 19 | Smith 1996 (published reference) | reference | https://bertdobbelaere.github.io/median_networks.html |
| sort 16 | 60 | Bert Dobbelaere's list (published reference) | reference | https://bertdobbelaere.github.io/sorting_networks.html |

To add a verified creature: put its base64url steps in
`hall_of_fame/<problem>-<steps>.txt`, add a row, and run
`node scripts/verify_hall_of_fame.mjs`.
