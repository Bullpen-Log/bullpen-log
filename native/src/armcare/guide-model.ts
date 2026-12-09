import { ARMCARE_MUSCLES, areasOf, primaryArea, type ArmcareAreaKey } from '@/lib/armcare/anatomy';
import type { ArmcareExerciseView } from '@/app/(app)/training/armcare-media';
export const AREA_SHORT: Record<ArmcareAreaKey, string> = { 'shoulder-back': '뒤쪽', 'shoulder-front': '앞쪽', 'shoulder-top': '위쪽', scapula: '견갑', 'elbow-inner': '안쪽', 'elbow-outer': '바깥쪽', 'elbow-back': '뒤쪽', 'elbow-front': '앞쪽' };
export const uniqueExercises = (list: readonly ArmcareExerciseView[]) => [...new Map(list.map((e) => [e.id, e])).values()];
export const inArea = (list: readonly ArmcareExerciseView[], area: ArmcareAreaKey | null) => uniqueExercises(list).filter((e) => !area || areasOf(e.targetMuscles).some((a) => a.key === area));
const norm = (s: string) => s.normalize('NFC').trim().toLowerCase();
export function filterGuide(list: readonly ArmcareExerciseView[], q: string, gear: string | null, muscle: string | null = null) {
  const tokens = norm(q).split(/\s+/).filter(Boolean);
  return list.filter((e) => (!muscle || e.targetMuscles.includes(muscle)) && (!gear || e.equipment.some((g) => norm(g) === norm(gear))) && tokens.every((t) => norm([e.title, ...e.targetMuscles, ...e.equipment].join(' ')).includes(t)));
}
/** 그 부위의 근육 가운데 목록의 운동이 하나라도 키우는 것 — 근육 표(ARMCARE_MUSCLES)의 차례로(2026-12-09 김민: 부위 안에서 근육별로) */
export const musclesIn = (list: readonly ArmcareExerciseView[], area: ArmcareAreaKey) =>
  ARMCARE_MUSCLES.filter((m) => m.area === area && list.some((e) => e.targetMuscles.includes(m.name))).map((m) => m.name);
export const isPrimary = (e: ArmcareExerciseView, area: ArmcareAreaKey) => primaryArea(e.targetMuscles)?.key === area;
