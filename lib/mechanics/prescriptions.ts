/**
 * 처방 드릴 표 — 3D 리포트의 문제(FaultKey)마다 단계별 드릴(묶음 이름, lib/mechanics/drills.ts familyTitle).
 * 2026-12-22 드릴 선별(107 → 49, lib/mechanics/hold.ts) 뒤 남은 드릴로 다시 짰다. 고칠 점(집중)은 두 칸을 다 쓰고, 경계(보조)는 첫째만 쓴다.
 *
 * - 첫 주(기초)는 두 칸이 다 있어야 리포트가 처방을 연다(lib/pitch-3d/v2/report.ts rxOf). 그 뒤 단계는 하나여도 된다(늦은 팔 통합은 호버 하나).
 * - drop.shallow 는 '같은 묶음, 기초 건너뜀'(docs/designs/pitch-3d-report.md 6-1절) — 기초 칸에 연결 드릴을 둔다.
 * - 메카닉 프로그램은 리포트가 넘긴 처방 한 장(ElementRx)의 드릴을 그대로 베껴 쓴다 — 이 표를 다시 읽지 않는다.
 * - 이름이 라이브러리에 다 있는지 · 단계가 맞는지는 npm run mechanics:test 가 본다.
 */
import type { FaultKey } from '@/lib/pitch-3d/v2/report';
import type { DrillStage } from '@/lib/mechanics/program';

export const FAULT_DRILLS: Record<FaultKey, Record<DrillStage, string[]>> = {
  /* 다리를 들 때 몸이 투구판 위에 머묾 — 다리 들며 앞으로 가는 이동 */
  'drift.stuck': {
    기초: ['레그 리프트 드리프트', '레그 리프트 드리프트 → 힌지'],
    연결: ['밴드 저항 레터럴 푸시 투 베이스', '스위치 풋 드롭 힌지 스로우'],
    통합: ['워킹 와인드업', '드롭 스텝 스로우'],
  },
  /* 니업 뒤 안 가라앉음 · 뜸 — 뒷다리 힌지 */
  'drop.float': {
    기초: ['레그 리프트 드리프트 → 힌지', '회전 무릎 슬램'],
    연결: ['스위치 풋 드롭 힌지 스로우', '훅엠 드릴'],
    통합: ['다르빗슈 드릴', '기쿠치 드릴'],
  },
  /* 덜 가라앉음(마운드) — 같은 묶음, 기초 건너뜀 */
  'drop.shallow': {
    기초: ['스위치 풋 드롭 힌지 스로우', '훅엠 드릴'],
    연결: ['스위치 풋 드롭 힌지 스로우', '훅엠 드릴'],
    통합: ['다르빗슈 드릴', '뎁스 드롭 힌지 스로우'],
  },
  /* 앞발이 닿을 때 상체가 이미 열림 — 착지 자세 */
  'sep.openAtPlant': {
    기초: ['스플릿 스탠스 스로우', '힙 스위블'],
    연결: ['롤인 스로우', '로커 스로우'],
    통합: ['Rotational Step Backs', '레그 리프트 드리프트 → 힌지 + 반대회전 → 내회전'],
  },
  /* 착지 뒤 앞무릎이 무너짐 — 버티는 근력 먼저 → 앞다리 위 회전 */
  'block.collapse': {
    기초: ['지지 홀드 TKE', '글러브손 밴드 앞발 블로킹'],
    연결: ['레터럴 힌지 바운드 + 정지', '몸통 밴드 앞발 블로킹 섀도피칭'],
    통합: ['턴 앤 번 스로우', 'Hip-Shoulder Separation V2 (Stop & go)'],
  },
  /* 무너지진 않는데 안 펴짐 — 펴며 도는 쪽 */
  'block.soft': {
    기초: ['핸드홀드 고관절 내회전', '글러브손 밴드 앞발 블로킹'],
    연결: ['몸통 밴드 앞발 블로킹 섀도피칭', '재니터 스로우'],
    통합: ['턴 앤 번 스로우', 'Hip-Shoulder Separation V2 (Stop & go)'],
  },
  /* 공을 놓을 때 몸통이 서 있음 — 앞다리 위에서 찹 · 슬램 */
  'trunk.upright': {
    기초: ['앞다리 찹 스로우', '스플릿 스탠스 슬램'],
    연결: ['피벗 픽오프', '힌지 홉 스로우'],
    통합: ['턴 앤 번 스로우', '드롭 스텝 스로우'],
  },
  /* 앞발이 닿을 때 손이 덜 올라옴 — 팔 길 */
  'arm.late': {
    기초: ['라소 드릴', '무릎 꿇고 짧은 팔 스로우'],
    연결: ['8자 리듬 로커', '피벗 픽오프'],
    통합: ['호버 드릴'],
  },
};

/** 문제 · 단계의 처방 드릴 이름 n 개(표에 없으면 빈 배열 — 부르는 쪽이 요소의 단계 드릴로 채운다) */
export function prescribedTitles(fault: FaultKey, stage: DrillStage, n: number): string[] {
  return (FAULT_DRILLS[fault]?.[stage] ?? []).slice(0, n);
}
