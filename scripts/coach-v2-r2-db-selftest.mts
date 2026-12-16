/**
 * COACH-V2-5000-R2 — P1 · P2 서버 시험. 실제 서버 동작 · 격리 DB · 가짜 제공자(모델 검증 아님).
 */
import * as H from './coach-v2-harness.mts';
import { makeLedger } from './coach-v2-ledger.mts';
const { cardsOf, closeDb, day, log, provider, realPg, replyOf, say, seedA, sendTo, tool } = H;
const { scenario, check, finish } = makeLedger('coach-v2-r2-db-selftest', 'server-stub-model');
const md = (back: number) => `${Number(day(back).slice(5, 7))}월 ${Number(day(back).slice(8, 10))}일`;

/* ── 날별 내역 ── */
const totals = (o: object = {}) => tool('pitch_totals', { period: 'last7', from: null, to: null, type: null, compare: false, ...o });
for (const [id, text, keep] of [
  ['FACT-640', () => `최근 7일 70구예요. ${md(5)} 28구, ${md(3)} 12구, ${md(1)} 30구였어요.`, true],
  ['FACT-641', () => `최근 7일 70구예요. ${md(5)} 30구, ${md(3)} 12구, ${md(1)} 28구였어요.`, false],
  ['FACT-642', () => `최근 7일 70구예요. ${md(5)} 33구, ${md(3)} 7구, ${md(1)} 30구였어요.`, false],
] as const)
  await scenario({ id, family: 'FACT', fixture: 'three sessions in the last seven days', locale: 'ko', trigger: keep ? 'the model lists each day correctly' : id === 'FACT-641' ? 'the model swaps two days' : 'the model invents two days that still add up', expected: keep ? 'shown as written' : 'the app’s own total sentence', writes: 0 }, async () => {
    const u = await H.seedAthlete();
    await log(u, 1, '불펜', 30);
    await log(u, 3, '캐치볼', 12);
    await log(u, 5, '불펜', 28);
    const main = await H.mainOf();
    provider.reset();
    provider.queue(totals(), say(text()));
    const r = await sendTo(main, '최근 7일 날마다 몇 구 던졌어?');
    const got = replyOf(r) ?? '';
    return { ok: (got === text()) === keep && got.includes('70구'), actual: got };
  });
check(typeof cardsOf === 'function' && typeof seedA === 'function', 'harness');
await closeDb();
finish(`${realPg ? 'isolated PostgreSQL' : 'isolated PGlite'} + mock provider — not model verification`);
