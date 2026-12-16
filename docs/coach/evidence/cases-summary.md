# COACH-V2-1216 case coverage

Written by `scripts/coach-v2-ledger-build.mts` from executed tests only. A target is not a pass. “Not run” is the distance to the target, not a list of generated rows.
The server layer uses the real server actions, an isolated database and a stubbed model. It is not a live-model result.

| Family | Target | Run | Pass | Fail | Server, stub model | Rules only | Not run |
|---|---|---|---|---|---|---|---|
| NAV | 100 | 127 | 127 | 0 | 20 | 107 | 0 |
| REC | 100 | 308 | 308 | 0 | 156 | 152 | 0 |
| TRAIN | 80 | 72 | 72 | 0 | 72 | 0 | 8 |
| CAL | 60 | 54 | 54 | 0 | 54 | 0 | 6 |
| FACT | 100 | 176 | 176 | 0 | 16 | 160 | 0 |
| MEM | 80 | 72 | 71 | 1 | 70 | 2 | 8 |
| KNOW | 150 | 150 | 150 | 0 | 41 | 109 | 0 |
| STYLE | 80 | 86 | 86 | 0 | 75 | 11 | 0 |
| UI | 60 | 61 | 61 | 0 | 1 | 60 | 0 |
| LOC | 60 | 64 | 64 | 0 | 34 | 30 | 0 |
| PRIV | 80 | 64 | 64 | 0 | 58 | 6 | 16 |
| ERR | 50 | 68 | 68 | 0 | 22 | 46 | 0 |
| **Total** | 1000 | 1302 | 1301 | 1 | 619 | 683 | 38 |

Suites (exit code): coach-v2-selftest 0 · coach-v2-guard-selftest 0 · coach-v2-db-selftest 0 · coach-v2-r1-db-selftest 0 · coach-v2-style-selftest 0 · coach-v2-seed-db-selftest 0 · coach-v2-r1-edit-selftest 0 · native-coach-v2-selftest 0 · native-coach-v2-r1-selftest 0 · coach-v2-confirm-db-selftest 0 · native-coach-v2-confirm-selftest 0 · native-coach-v2-layout-selftest 0 · coach-v2-r2-selftest 0 · coach-v2-r2-db-selftest 0 · coach-v2-r2-rules-selftest 0 · coach-v2-r2-memory-selftest 1 · coach-v2-r2-sources-selftest 0 · coach-v2-r2-style-selftest 0 · native-coach-v2-settings-selftest 0 · coach-v2-r2-cover-selftest 0 · native-coach-v2-r2-ui-selftest 0

Seed cases: 42 of 42 ran under their own id.

