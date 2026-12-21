// 기존 검토의 추적 기록. 보정은 notes.ts 본문에 반영했으며 이 파일은 모델에 보내지 않는다.
import type { NoteSourceId } from '@/lib/coach/notes';
export type NoteCheck = { note: string; checkedOn: string; say: string; sources: readonly NoteSourceId[]; /** 노트 출처 표에 없는 공개 안내를 읽었을 때 — 무엇을 열었나(내부 추적용, AI 에 보내지 않는다) */ read?: string };
const ON = '2026-12-21';
export const NOTE_CHECKS: readonly NoteCheck[] = [
  {
    note: 'P06', checkedOn: ON, sources: ['DL21', 'DL22'],
    say: '청소년의 부상 관찰과 엇갈린 구속 결과를 함께 설명하고 안전 용량을 정하지 않음',
  },
  {
    note: 'S03', checkedOn: ON, sources: ['TA18', 'TA14'],
    say: '평소 중량의 85~90%는 같은 반복 범위에서 쓰는 예시',
  },
  {
    /* 근거는 공식 나이별 투구 안내(2026-12-21 열어 봄). 노트가 적은 출처 DL48 은 빈 쪽이라 읽지 못해 근거로 적지 않는다 */
    note: 'P10', checkedOn: ON, sources: [], read: 'Pitch Smart ages 8 and under, 9–12, 13–14 and 15–18, checked 2026-12-21',
    say: '연간 휴식과 연속 휴식 및 경기 투구와 모든 송구 구분',
  },
  {
    note: 'R10', checkedOn: ON, sources: ['PM21098816', 'PM16452269', 'PM29630388'],
    say: '연간 총량만으로 개인 위험을 확정하지 않음',
  },
  {
    note: 'R11', checkedOn: ON, sources: ['AP16', 'PMC5469049'],
    say: '청소년 단기 관찰과 장기 안전성 및 효과를 구분',
  },
  {
    note: 'R03', checkedOn: ON, sources: ['PM33144349'],
    say: '낮잠 시간을 고정하지 않음',
  },
];
export const noteCheckOf = (id: string) => NOTE_CHECKS.find(c => c.note === id)?.say ?? null;
