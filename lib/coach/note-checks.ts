import type { NoteSourceId } from '@/lib/coach/notes';

/**
 * 자료 노트의 원문 대조(COACH-V2-5000-R2 14번, 2026-12-16 원문을 열어 숫자 · 나이 · 결론을 맞춰 봄 — 방법과 결과 전체는 docs/coach/knowledge-ledger.md).
 * 노트 본문은 사람이 검토한 글이라 고치지 않는다. 원문과 다르거나 한쪽만 적힌 곳은 여기 적어 노트 밑에 붙이고, 본문과 부딪히면 이 글이 이긴다.
 * 모두 더 조심하는 쪽 · 덜 단정하는 쪽으로만 고친다. 출처 이름은 AI 에 보내지 않는다(sources 는 내부 추적용).
 */
export type NoteCheck = { note: string; checkedOn: string; say: string; sources: readonly NoteSourceId[]; /** 노트 출처 표에 없는 공개 안내를 읽었을 때 — 무엇을 열었나(내부 추적용, AI 에 보내지 않는다) */ read?: string };
const ON = '2026-12-16';
export const NOTE_CHECKS: readonly NoteCheck[] = [
  {
    note: 'P06', checkedOn: ON, sources: ['DL21', 'DL22'],
    say: '무게 공 6주 훈련의 구속 결과는 자료끼리 갈려요. 한 자료에서는 평균이 그대로였고, 13~18세 자료에서는 무게 공 쪽이 더 올랐어요. 다만 그 청소년 자료에서 무게 공 쪽은 17명 중 4명이 다쳤고 보통 공만 던진 쪽은 다친 사람이 없었어요. 구속이 안 오른다고도, 오른다고도 단정하지 말고 청소년에게는 부상을 먼저 말해요. 만 14세 미만의 가죽 무게 공 기준은 원문을 열지 못했어요.',
  },
  {
    note: 'S03', checkedOn: ON, sources: ['TA18', 'TA14'],
    say: '시즌 중 무게는 평소의 85~90%가 원문의 숫자예요. 100%까지라는 근거는 찾지 못했어요.',
  },
  {
    /* 근거는 공식 나이별 투구 안내(2026-12-16 열어 봄). 노트가 적은 출처 DL48 은 빈 쪽이라 읽지 못해 근거로 적지 않는다 */
    note: 'P10', checkedOn: ON, sources: [], read: 'Pitch Smart ages 8 and under, 9–12, 13–14 and 15–18, checked 2026-12-16',
    say: '만 14세 이하는 한 해 동안 던지기를 최소 4개월 쉬고, 그중 적어도 2~3개월은 연속으로 쉽니다. 만 15~18세는 경기 투구를 한 해에 최소 4개월 쉬며, 이 기간 중 적어도 연속 2~3개월은 머리 위로 던지는 모든 동작을 쉽니다. 연속 휴식은 연간 휴식에 포함됩니다.',
  },
  {
    note: 'R10', checkedOn: ON, sources: ['PM21098816', 'PM16452269', 'PM29630388'],
    say: '한 해에 던진 양과 부상은 자료끼리 갈려요. 많이 던진 쪽이 더 다쳤다는 자료가 있고, 체계적 문헌고찰은 한 해 이닝 · 공 수만으로는 결론을 내리지 못했어요. 지친 채 던지는 것은 양쪽 모두에서 위험으로 나와요.',
  },
  {
    note: 'R11', checkedOn: ON, sources: ['AP16', 'PMC5469049'],
    say: '청소년의 크레아틴은 기관마다 말이 달라요. 한쪽은 얻는 게 없어 보인다며 권하지 않고, 다른 쪽은 지도를 받는 진지한 선수가 식사와 정해진 양을 지킬 때는 괜찮다고 해요. 쓰라고 권하지 말고 보호자 · 의사와 먼저 상의하라고 해요.',
  },
  {
    note: 'R03', checkedOn: ON, sources: ['PM33144349'],
    say: '낮잠 20~30분이라는 길이는 열어 본 원문 범위에서 확인하지 못했어요. 낮잠이 도움이 될 수 있다는 정도로만 말해요.',
  },
];
export const noteCheckOf = (id: string): string | null => {
  const c = NOTE_CHECKS.find((x) => x.note === id);
  return c ? `(원문 대조 ${c.checkedOn} — 위 글과 다르면 이쪽을 따른다) ${c.say}` : null;
};
