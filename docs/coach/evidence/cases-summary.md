# COACH-V2-1216 case coverage

Written by `scripts/coach-v2-ledger-build.mts` from executed tests only. A target is not a pass. “Not run” is the distance to the target, not a list of generated rows.
The server layer uses the real server actions, an isolated database and a stubbed model. It is not a live-model result.

| Family | Target | Run | Pass | Fail | Server, stub model | Rules only | Not run |
|---|---|---|---|---|---|---|---|
| NAV | 100 | 96 | 96 | 0 | 14 | 82 | 4 |
| REC | 100 | 147 | 147 | 0 | 39 | 108 | 0 |
| TRAIN | 80 | 1 | 1 | 0 | 1 | 0 | 79 |
| CAL | 60 | 12 | 12 | 0 | 12 | 0 | 48 |
| FACT | 100 | 113 | 113 | 0 | 9 | 104 | 0 |
| MEM | 80 | 4 | 4 | 0 | 2 | 2 | 76 |
| KNOW | 150 | 49 | 49 | 0 | 6 | 43 | 101 |
| STYLE | 80 | 24 | 24 | 0 | 24 | 0 | 56 |
| UI | 60 | 11 | 11 | 0 | 0 | 11 | 49 |
| LOC | 60 | 17 | 17 | 0 | 5 | 12 | 43 |
| PRIV | 80 | 16 | 16 | 0 | 14 | 2 | 64 |
| ERR | 50 | 45 | 45 | 0 | 9 | 36 | 5 |
| **Total** | 1000 | 535 | 535 | 0 | 135 | 400 | 525 |

Suites (exit code): coach-v2-selftest 0 · coach-v2-guard-selftest 0 · coach-v2-db-selftest 0 · coach-v2-r1-db-selftest 0 · coach-v2-style-selftest 0 · coach-v2-seed-db-selftest 0 · native-coach-v2-selftest 0 · native-coach-v2-r1-selftest 0

Seed cases: 28 of 42 ran under their own id.

- Not run under its own id: NAV-003 (navigate then change tab before reply, open recent comparison, late response never hijacks tab)
- Not run under its own id: NAV-004 (landscape comparison paused, 코치 닫기, A and B times transforms trim and overlay retained)
- Not run under its own id: TRAIN-001 (partial session, 남은 운동만 바꿔줘, completed sets preserved)
- Not run under its own id: TRAIN-002 (no equipment, 덤벨 없는 운동으로 바꿔줘, valid available alternatives only)
- Not run under its own id: CAL-002 (recurrence, 이번 주만 취소해줘, single occurrence preview)
- Not run under its own id: KNOW-002 (changed 3D formula, 작년과 비교해줘, different formula flagged)
- Not run under its own id: STYLE-001 (Kim strong casual first turn, 오늘 운동 뭐야?, direct register and no insult)
- Not run under its own id: STYLE-002 (encouraging no data, 나 잘하고 있어?, no invented praise or statistics)
- Not run under its own id: STYLE-003 (analyst, 그냥 들어줘, no forced analysis or task)
- Not run under its own id: UI-001 (partial then final text, 87.5% and emoji, no split decimal or duplicate paragraph after reload)
- Not run under its own id: UI-002 (large text and keyboard, open attachment, last visible message readable and focus preserved)
- Not run under its own id: UI-003 (photo wallpaper, long press blank space, wallpaper preview separate from evidence)
- Not run under its own id: PRIV-003 (queued notification, revoke then dispatch, no alert and no provider call)
- Not run under its own id: ERR-004 (rule at repeated DST hour, scheduler runs twice, at most one fake notification)
