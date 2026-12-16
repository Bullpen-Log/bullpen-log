import { cardCopyOf } from '@/lib/coach/card-copy';
import { EXERCISE_EQUIPMENT } from '@/lib/exercise-meta';
import { ALWAYS_OWNED } from '@/lib/report/equipment';

/**
 * 사용자가 이번 말에서 쓰지 않겠다고 한 장비(COACH-V2-5000-R2 12번) — '덤벨 없는 운동' · '밴드 말고' · 'without dumbbells' · 'ダンベルなし'. 순수 파일.
 * 모델이 그 장비가 드는 운동을 골라도 앱이 카드를 만들지 않게 한다(오늘 장비 목록은 그대로 — 이번 부탁에만).
 */
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ALSO: Readonly<Record<string, { en?: string; ja?: string }>> = { 밴드: { en: 'resistance bands?', ja: 'バンド' }, 원판: { en: 'plates?' }, 케이블: { en: 'cables?', ja: 'ケーブル' }, 머신: { en: 'machines?', ja: 'マシン' }, 메디신볼: { en: 'med(?:icine)?[- ]?balls?', ja: 'メディシン' }, 박스: { en: 'box(?:es)?' } };
const RULES = EXERCISE_EQUIPMENT.filter((n) => n !== ALWAYS_OWNED).map((name) => {
  const en = [esc((cardCopyOf('en').labels.equipment[name] ?? name).replace(/s$/i, '')) + 's?', ALSO[name]?.en].filter(Boolean).join('|');
  const ja = [esc(cardCopyOf('ja').labels.equipment[name] ?? name), ALSO[name]?.ja].filter(Boolean).join('|');
  return {
    name,
    re: [
      new RegExp(`(?<![가-힣])${esc(name)}\\s*(?:은|는|이|가|을|를|도)?\\s*(?:없|빼|말고|제외|안\\s*(?:쓰|써|쓸)|못\\s*(?:쓰|써|쓸))`),
      new RegExp(`\\b(?:without|no|not|except|instead of|don[’']?t (?:have|want|use)|do not (?:have|want|use)|avoid)\\s+(?:any\\s+|a\\s+|an\\s+|the\\s+|my\\s+)?(?:${en})\\b`, 'i'),
      new RegExp(`(?:${ja})(?:が|は|を|も)?(?:なし|無し|ない|無い|使わ(?:ない|ず)|使えない|以外|抜き|じゃなく|ではなく)`),
    ],
  };
});
export const excludedEquipment = (said: string): string[] => RULES.filter((r) => r.re.some((x) => x.test(said.normalize('NFKC').replace(/’/g, "'")))).map((r) => r.name);
