'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { nudgeAfterCheckin } from '@/lib/coach/nudge-send';
import type { PainPart } from '@/lib/coach/nudge';
import { prisma } from '@/lib/prisma';
import { appNow } from '@/lib/clock';
import { toDateKey } from '@/lib/pitch-stats';
import { getCurrentUser } from '@/lib/dal';
import { allowFeature } from '@/lib/release-gate';
import {
  CHECKIN_NOTE_MAX,
  CHECKIN_PARTS,
  SLEEP_QUALITY_LEVELS,
  parseArmPain,
  pickCheckinParts,
  sleepLevelFromQuality,
  validateCheckin,
  validateCheckinDate,
  type CheckinPartKey,
} from '@/lib/checkin';
import { armSpotsFromSpots, cleanBodySpots, parseBodySpots, partsFromSpots, spotOf } from '@/lib/body-spots';
import { loadCheckinFlowContext } from '@/lib/checkin-flow-load';
import { withInput, type FormValues } from '@/lib/form-values';

export type CheckinState =
  | {
      error?: string;
      success?: string;
      /** 저장한 날짜(YYYY-MM-DD). 체크인 관문이 이것을 보고 닫힌다. */
      savedDate?: string;
      values?: FormValues;
    }
  | undefined;

/**
 * 오늘의 몸상태 체크인을 저장한다. 이미 있으면 덮어쓴다.
 *
 * 3판(2026-10-13)부터 받는 것은 신호 셋과 메모만(components/checkin-flow/flow.tsx):
 *   condition      1~10
 *   sleepQuality   1~5(없으면 옛 느낌 칸 sleep 만 — '보통')
 *   bodySpots      몸 그림에서 고른 근육(JSON) — 다섯 부위 칸은 여기서 만든다(partsFromSpots)
 *   armPainSpots · armPainLevel   어깨 · 팔꿈치 '통증'일 때 자리 · 정도
 *   note           메모(CHECKIN_NOTE_MAX)
 * 운동 종류 · 부위 · 끼니 · 식욕 · 던지는 일정 · 몸무게 · 팔 피로 · 근육통 · 잔 시간은 더 받지 않는다 — 탭 카드(app/actions/day-cards.ts)로
 * 갔거나 3판에서 뺐다. 옛 화면이 그 칸을 보내도 조용히 무시한다(열은 남아 있어 옛 기록은 읽힌다).
 */
export async function saveCheckin(
  _prev: CheckinState,
  formData: FormData
): Promise<CheckinState> {
  allowFeature('checkin');
  // 오류로 끝나면 고른 것들을 돌려준다.
  return withInput(await trySaveCheckin(formData), formData);
}

async function trySaveCheckin(formData: FormData): Promise<CheckinState> {
  const user = await getCurrentUser();
  if (!user) return { error: '로그인이 필요해요.' };

  // 날짜는 사용자 시간대 기준의 오늘을 폼에서 받는다.
  // 서버(UTC) 기준 자정 근처에 한국은 이미 다음 날이기 때문이다.
  const dateKey = String(formData.get('date') ?? '');
  if (!validateCheckinDate(dateKey)) {
    return { error: '체크인 날짜가 올바르지 않아요. 새로고침한 뒤 다시 해 주세요.' };
  }

  /*
   * 불편한 곳 — 몸 그림에서 고른 근육이 원본(2026-10-12, lib/body-spots.ts). 다섯 부위 칸은 그 부위 근육 가운데 가장 센 값.
   * 화면이 부위 칸도 보내면(흐름은 같은 함수로 계산해 보낸다) 근육이 말하는 것보다 높을 때만 그쪽을 쓴다 — 통증 관문
   * (hasPain)이 어느 쪽으로 골랐든 놓치지 않게. 아무것도 안 보낸 부위는 '정상'.
   */
  const spotsRaw = formData.get('bodySpots');
  const bodySpots = spotsRaw == null ? {} : parseBodySpots(String(spotsRaw));
  const fromSpots = partsFromSpots(bodySpots);
  const RANK: Record<string, number> = { 정상: 0, 뻐근: 1, 통증: 2 };
  const parts = Object.fromEntries(
    CHECKIN_PARTS.map((p) => {
      const sent = String(formData.get(p.key) ?? '').trim() || '정상';
      const spot = fromSpots[p.key];
      return [p.key, (RANK[spot] ?? 0) > (RANK[sent] ?? -1) ? spot : sent];
    })
  );

  const checked = validateCheckin(
    {
      ...parts,
      condition: String(formData.get('condition') ?? ''),
      sleep: String(formData.get('sleep') ?? ''),
    },
    /* 하고 싶은 부위는 3판부터 체크인이 묻지 않는다(트레이닝 탭 카드) — 늘 빈 목록 */
    { raw: [], available: [] }
  );
  if ('error' in checked) return checked;

  /*
   * 수면의 질 1~5 — 화면이 보내면 저장하고, 비울 수 없는 옛 느낌 칸(sleep)은 거기서 맞춘다(sleepLevelFromQuality).
   * 안 보내면 느낌 칸만('보통'). 범위 밖은 화면으로는 못 만든다 — 막는다.
   */
  const sleepQualityRaw = String(formData.get('sleepQuality') ?? '').trim();
  const sleepQuality = sleepQualityRaw === '' ? null : Number(sleepQualityRaw);
  /* 3판 흐름(웹 · 앱)은 잠을 꼭 고른다 — 안 고른 날이 '보통'으로 저장돼 짧은 밤 규칙이 꺼졌다(2026-10-18 사용자: "미리 고르는 건 아니지") */
  if (sleepQuality == null && formData.get('flow') === '3') {
    return { error: '어젯밤 잠을 골라 주세요.' };
  }
  if (
    sleepQuality != null &&
    !(
      Number.isInteger(sleepQuality) &&
      sleepQuality >= 1 &&
      sleepQuality <= SLEEP_QUALITY_LEVELS.length
    )
  ) {
    return { error: '수면의 질을 골라 주세요.' };
  }

  /* 팔 통증 자리 · 정도 — 어깨 · 팔꿈치가 '통증'이 아니면 [] · null 이라 지난 값이 남지 않는다(lib/checkin.ts parseArmPain) */
  const armPain = parseArmPain(
    (name) => formData.getAll(name).map(String),
    checked.value
  );
  /* 어깨 · 팔꿈치가 '통증'이면 정도는 꼭 — 안 고른 날을 '심함'으로 어림하던 것을 없앴다(2026-10-18 사용자: "통증 표시하면 필수로") */
  if (checked.value.shoulder === '통증' || checked.value.elbow === '통증') {
    /* 아픈 자리도 꼭 — 자리가 없으면 '던질 때만'이어도 가벼운 통증 루틴 대신 쉬기가 나왔다(canDoPainRoutine) */
    if (armPain.armPainSpots.length === 0) return { error: '어깨 · 팔꿈치 어디가 아픈지 골라 주세요.' };
    if (armPain.armPainLevel == null) return { error: '어깨 · 팔꿈치가 얼마나 아픈지 골라 주세요.' };
  }

  const note = String(formData.get('note') ?? '').trim();
  if (note.length > CHECKIN_NOTE_MAX) {
    return { error: `메모는 ${CHECKIN_NOTE_MAX}자까지 적을 수 있어요.` };
  }

  const date = new Date(`${dateKey}T00:00:00.000Z`);
  const saved = {
    ...pickCheckinParts(checked.value),
    condition: checked.value.condition,
    sleep:
      sleepQuality != null ? sleepLevelFromQuality(sleepQuality) : checked.value.sleep,
    sleepQuality,
    ...armPain,
    bodySpots,
    note: note || null,
    /*
     * 3판이 묻지 않는 옛 칸 — 같은 날 2판으로 적은 값이 남으면 엔진이 그 값을 오늘 것으로 읽는다(근육통 · 팔 피로가 3판 어림보다
     * 먼저라서, 2026-10-16 통합 검토). 비워 두면 gather.ts 가 몸 그림 · 팔 통증에서 어림한다.
     */
    soreness: null,
    sleepHours: null,
    armFatigue: null,
  };

  await prisma.dailyCheckin.upsert({
    where: { userId_date: { userId: user.id, date } },
    update: saved,
    create: { userId: user.id, date, preferredParts: [], ...saved },
  });

  // 통증·뻐근함 · 수면 · 컨디션은 오늘의 운동 후보 · 암케어 · 영양 조언을 바꾼다.
  revalidatePath('/today');
  revalidatePath('/training');
  revalidatePath('/nutrition');
  /* 체크인 관문은 모든 화면의 틀(레이아웃)에 있다. 거기도 오늘 체크인을 알아야 한다. */
  revalidatePath('/', 'layout');
  /* 어깨 · 팔꿈치 통증이면 코치가 대화에 한마디(lib/coach/nudge-send.ts) — 답을 늦추지 않게 보낸 뒤에 */
  const painParts: PainPart[] = [...(saved.shoulder === '통증' ? ['어깨' as const] : []), ...(saved.elbow === '통증' ? ['팔꿈치' as const] : [])];
  /* 말이 '오늘 체크인에…'라 오늘 것만(어제 · 내일 체크인을 고친 것은 안 보낸다) */
  if (painParts.length && dateKey === toDateKey(appNow())) after(() => nudgeAfterCheckin(user.id, painParts));
  return { success: '오늘 체크인을 저장했어요.', savedDate: dateKey };
}

/**
 * 아이폰 앱 체크인 카드(native/src/app/checkin.tsx)의 둘레 — 웹 흐름이 받는 것(lib/checkin-flow-load.ts)과 같다.
 * 오늘 · 어제는 앱이 제 날짜로 recent 에서 찾는다(웹 흐름처럼 사용자 시간대의 오늘).
 */
export async function loadAppCheckin() {
  allowFeature('checkin');
  const user = await getCurrentUser();
  if (!user) return { ok: false as const, error: '로그인이 필요해요.' };
  return { ok: true as const, ctx: await loadCheckinFlowContext(user) };
}

/**
 * 아이폰 앱 체크인 — 앱은 폼(FormData)을 못 보내 JSON 으로 받아, 웹 흐름(components/checkin-flow/flow.tsx)이
 * 보내는 것과 같은 폼 칸으로 옮겨 같은 저장(trySaveCheckin)을 탄다.
 * bodySpots 가 오면(2026-12-04 체크인 카드) 웹 흐름과 똑같이 그 자리에서 부위 칸 · 팔 통증 자리를 만든다.
 * 안 오면 예전 앱(다섯 부위만 고름)의 길 — 몸 그림 근육은 앱이 그대로 둔 부위 것만 남긴다.
 */
export async function saveAppCheckin(input: {
  date: unknown;
  condition: unknown;
  sleepQuality: unknown;
  parts?: unknown;
  armSpots?: unknown;
  bodySpots?: unknown;
  armLevel: unknown;
  note: unknown;
}): Promise<CheckinState> {
  allowFeature('checkin');
  const fd = new FormData();
  fd.set('flow', '3');
  fd.set('date', String(input?.date ?? ''));
  fd.set('condition', String(input?.condition ?? ''));
  if (input?.sleepQuality != null) fd.set('sleepQuality', String(input.sleepQuality));
  if (input?.bodySpots != null) {
    const spots = cleanBodySpots(input.bodySpots);
    fd.set('bodySpots', JSON.stringify(spots));
    for (const [k, v] of Object.entries(partsFromSpots(spots))) fd.set(k, v);
    fd.set('armpain', '1');
    for (const s of armSpotsFromSpots(spots)) fd.append('armPainSpots', s);
    if (input.armLevel != null) fd.set('armPainLevel', String(input.armLevel));
    fd.set('note', typeof input.note === 'string' ? input.note : '');
    return trySaveCheckin(fd);
  }
  const parts = (input?.parts ?? {}) as Record<string, unknown>;
  for (const p of CHECKIN_PARTS) if (typeof parts[p.key] === 'string') fd.set(p.key, parts[p.key] as string);
  fd.set('armpain', '1');
  if (Array.isArray(input?.armSpots)) for (const s of input.armSpots) fd.append('armPainSpots', String(s));
  if (input?.armLevel != null) fd.set('armPainLevel', String(input.armLevel));
  fd.set('note', typeof input?.note === 'string' ? input.note : '');
  /*
   * 웹 몸 그림으로 고른 근육(bodySpots)을 지키기 — 앱은 다섯 부위만 고르니, 앱이 그대로 둔 부위의 근육은 남기고 바꾼 부위의 근육만
   * 버린다(남기면 그 근육이 부위 칸을 도로 올려 앱에서 '정상'으로 낮춘 것이 안 먹는다). 안 보내면 trySaveCheckin 이 {} 로 덮는다.
   */
  const user = await getCurrentUser();
  const dateKey = String(input?.date ?? '');
  if (user && validateCheckinDate(dateKey)) {
    const row = await prisma.dailyCheckin.findUnique({
      where: { userId_date: { userId: user.id, date: new Date(`${dateKey}T00:00:00.000Z`) } },
    });
    if (row) {
      const stored = pickCheckinParts(row as Partial<Record<CheckinPartKey, string>>);
      const kept = Object.fromEntries(
        Object.entries(cleanBodySpots(row.bodySpots)).filter(([id]) => {
          const part = spotOf(id)?.def.part;
          return part != null && (fd.get(part) ?? '정상') === stored[part];
        })
      );
      fd.set('bodySpots', JSON.stringify(kept));
    }
  }
  return trySaveCheckin(fd);
}
