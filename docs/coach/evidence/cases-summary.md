# COACH-V2-1216 case coverage

Written by `scripts/coach-v2-ledger-build.mts` from executed tests only. A target is not a pass. “Not run” is the distance to the target, not a list of generated rows.
The server layer uses the real server actions, an isolated database and a stubbed model. It is not a live-model result.

| Family | Target | Run | Pass | Fail | Server, stub model | Rules only | Not run |
|---|---|---|---|---|---|---|---|
| NAV | 100 | 128 | 128 | 0 | 20 | 108 | 0 |
| REC | 100 | 309 | 309 | 0 | 156 | 153 | 0 |
| TRAIN | 80 | 80 | 80 | 0 | 80 | 0 | 0 |
| CAL | 60 | 60 | 60 | 0 | 60 | 0 | 0 |
| FACT | 100 | 180 | 180 | 0 | 16 | 164 | 0 |
| MEM | 80 | 81 | 81 | 0 | 79 | 2 | 0 |
| KNOW | 150 | 151 | 151 | 0 | 41 | 110 | 0 |
| STYLE | 80 | 86 | 86 | 0 | 75 | 11 | 0 |
| UI | 60 | 78 | 78 | 0 | 7 | 71 | 0 |
| LOC | 60 | 66 | 66 | 0 | 34 | 32 | 0 |
| PRIV | 80 | 100 | 100 | 0 | 89 | 11 | 0 |
| ERR | 50 | 69 | 69 | 0 | 22 | 47 | 0 |
| **Total** | 1000 | 1388 | 1388 | 0 | 679 | 709 | 0 |

Suites (exit code): coach-v2-selftest 0 · coach-v2-guard-selftest 0 · coach-v2-db-selftest 0 · coach-v2-r1-db-selftest 0 · coach-v2-style-selftest 0 · coach-v2-seed-db-selftest 0 · coach-v2-r1-edit-selftest 0 · native-coach-v2-selftest 0 · native-coach-v2-r1-selftest 0 · coach-v2-confirm-db-selftest 0 · native-coach-v2-confirm-selftest 0 · native-coach-v2-layout-selftest 0 · coach-v2-r2-selftest 0 · coach-v2-r2-db-selftest 0 · coach-v2-r2-rules-selftest 0 · coach-v2-r2-memory-selftest 0 · coach-v2-r2-sources-selftest 0 · coach-v2-r2-style-selftest 0 · native-coach-v2-settings-selftest 0 · coach-v2-r2-cover-selftest 0 · native-coach-v2-r2-ui-selftest 0

Seed cases: 42 of 42 ran under their own id.
