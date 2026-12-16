import { LATER_CATEGORY } from '@/lib/categories';
import laterExercises from './shoot/later.json' with { type: 'json' };
import laterDrills from './shoot/later-drills.json' with { type: 'json' };

type Categorized = { id: string; category: string };
type SavedKinds = Readonly<Partial<Record<string, { category: string }>>>;

const exerciseKinds: SavedKinds = laterExercises;
const drillKinds: SavedKinds = laterDrills;

/** Classifications for reference drills added after the filming deferral, based on the linked drill descriptions. */
const referenceDrillKinds: Readonly<Partial<Record<string, string>>> = {
  '40210b71-a43e-4cc2-a149-946f5d48814f': '스로잉 드릴', // 스플릿 스탠스 양손 공 리듬 스로우
  'b7bfe608-ef06-4e55-ad8c-6044a459deec': '스로잉 드릴', // Tracers
  '54452d35-5d46-4fbf-8978-f0b81dc322fc': '스로잉 드릴', // Grab & Go’s
  'db27522d-b4bb-56a3-80f2-3834537ca693': '스로잉 드릴', // 45도 야구공 퀵픽 스로우
  'e75eda1c-c958-45d7-bca4-90fce399b85e': '근력 · 안정 드릴', // Bulgarian Bag Chops
  'ea93a006-021f-4b2a-be92-5b72a533f0c9': '근력 · 안정 드릴', // Flip up to Chop
  '174f9e8c-bb34-4afa-94b7-544e268abebd': '근력 · 안정 드릴', // SS Chops
  'b206f9b5-d7dc-5285-9a68-58c83fd3ac2f': '근력 · 안정 드릴', // 아쿠아백 대각선 머리 위 리프트
  'af401092-6627-4e81-9a74-c88b6bb24829': '무브먼트 패턴 드릴', // Waterpill Counter Rotators
  'fed40745-4fce-434f-bcd1-40b92dd8d3db': '무브먼트 패턴 드릴', // Quick Pick Full Delivery
  '46e023f6-9767-5d6f-bd4c-66a9c70d554a': '무브먼트 패턴 드릴', // 워터백 셔플 턴
  'c38c86c1-4e01-564f-8442-924be59a100a': '무브먼트 패턴 드릴', // 워터백 신호 반응 되감기 회전
  '8fe2d96d-60c3-5ec9-8e1f-0a56bd831866': '무브먼트 패턴 드릴', // 워터백 바운스 후 신호 회전
  '24894efa-703a-5abe-8dab-2c8c54696c55': '무브먼트 패턴 드릴', // 워터백 프런트랙 연속 턴
  'eee708ea-8985-5a24-968a-0852034e9175': '무브먼트 패턴 드릴', // 워터백 레그 리프트 플로우
  '587ecb17-64c2-585b-b6d0-3942d7ad5e19': '무브먼트 패턴 드릴', // 아쿠아백 스텝 프런트랙 회전
  'b9685652-4982-57c1-bc56-d67cd1177507': '무브먼트 패턴 드릴', // 워터백 어깨 걸치고 스플릿 분리 회전
  'cbcd1ee9-19b3-5705-b01b-0a160da38180': '무브먼트 패턴 드릴', // 워터백 세워 지지하며 빈손 투구 모션
  '8f201f41-70a8-5618-ae65-1debfca5f4c4': '무브먼트 패턴 드릴', // 워터백 하이 쓰리쿼터 회전
  'c505227c-834e-5747-92b1-f63ad204d5d8': '무브먼트 패턴 드릴', // 워터백 쓰리쿼터 회전
  'ab89d951-65ea-581c-af3a-91a028497ef6': '무브먼트 패턴 드릴', // 워터백 낮은 쓰리쿼터·사이드암 회전
  'a6b7506c-68a9-5a14-ab1c-aea49bdeef8a': '무브먼트 패턴 드릴', // 워터백 불가리안 스윙·언더핸드 회전
  '2de6d82d-aec9-5d3e-a975-0dc101b5cb67': '무브먼트 패턴 드릴', // 워터백 가슴 받치고 레그 리프트 턴
};

export function drillBrowseKind(drill: Categorized): string | undefined {
  if (drill.category !== LATER_CATEGORY) return drill.category || undefined;
  return drillKinds[drill.id]?.category ?? referenceDrillKinds[drill.id];
}

export function exerciseBrowseKind(exercise: Categorized): string | undefined {
  if (exercise.category !== LATER_CATEGORY) return exercise.category || undefined;
  return exerciseKinds[exercise.id]?.category;
}

export function drillBrowseEquipment(drill: { id: string; equipment: string[] }): string[] {
  if (drill.equipment.length > 0) return drill.equipment;
  return drill.id === 'e75eda1c-c958-45d7-bca4-90fce399b85e' ? ['불가리안백'] : [];
}
