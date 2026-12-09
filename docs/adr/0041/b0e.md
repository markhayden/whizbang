<!-- Rows of ADR 0041's route table added by plan mU, task B0e; task S folds them in. -->

| Route | What it does | Task |
|---|---|---|
| `GET /api/runs/{id}/record` (changed) | Each of a loop's attempts gains `painted_share`: the share of the picture its own fill repainted, from 0 to 1, as the last fill run among the runs the attempt made and the runs they called states it in its report `fill.json`; null when no fill of the attempt kept that report | mU B0e |
