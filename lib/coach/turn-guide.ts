import type { CoachLocale } from '@/lib/coach/locale';
import type { openFeatures } from '@/lib/coach/capabilities';
import type { PitchPolicy, Line } from '@/lib/coach/pitch-grounding';
import { asksChange } from '@/lib/coach/intent';
import { hasHealthWords } from '@/lib/coach/goal';
import { koreanGuide } from '@/lib/coach/dialogue/ko-turn';

export type EvidenceTopic = 'angle' | 'speed' | 'preference' | 'work' | 'load';
export type ShortMode = 'listen' | 'one' | 'concern' | 'noThrow';
type Access = Parameters<typeof openFeatures>[0];

export interface TurnGuide {
  pitch: PitchPolicy;
  shortMode(text: string): ShortMode | undefined;
  needsBriefRewrite(mode: ShortMode, reply: string): boolean;
  singleObservation(mode: ShortMode | undefined, reply: string): string;
  rewriteBrief(mode: ShortMode): string;
  evidenceTopic(text: string, previous?: string): EvidenceTopic | undefined;
  evidenceRule: Record<EvidenceTopic, string>;
  exceedsEvidence(topic: EvidenceTopic, reply: string): boolean;
  rewriteEvidence(topic: EvidenceTopic): string;
  featureHint(text: string, access: Access): string;
  missingRecordHint(text: string): string;
  declinesSuggestion(text: string): boolean;
  mentionsDuration(text: string): boolean;
  mentionsEdit(text: string): boolean;
  mentionsPreference(text: string): boolean;
  messages: Record<'declined' | 'duration' | 'pending' | 'privateHealth' | 'memoryOff', string>;
}

// These are additional dialogue checks. A missing adapter preserves the existing
// model flow, including the independent multilingual safety and consent guards.
const guides: Record<CoachLocale, TurnGuide | null> = { ko: koreanGuide, en: null, ja: null };
export function turnGuide(locale: CoachLocale): TurnGuide | null {
  return guides[locale];
}

export async function turnHints(guide: TurnGuide, text: string, history: readonly Line[], context: {
  access: Access;
  anyRecord: boolean;
  rememberRequested: boolean;
  hasPendingEdit(): Promise<boolean>;
  memoryEnabled(): Promise<boolean>;
}) {
  const previous = history.at(-2);
  const changing = asksChange(text);
  const health = hasHealthWords(text);
  const topic = !changing && !health ? guide.evidenceTopic(text, previous?.role === 'user' ? previous.text : undefined) : undefined;
  const m = guide.messages;
  // Preserve precedence, prompt order and lazy reads. A request to remember health
  // information must never trigger a prompt to enable memory.
  const hints = [
    topic ? guide.evidenceRule[topic] : '',
    guide.featureHint(text, context.access),
    !context.anyRecord ? guide.missingRecordHint(text) : '',
    guide.declinesSuggestion(text) ? m.declined : '',
    topic !== 'preference' && guide.mentionsDuration(text) ? m.duration : '',
    !changing && guide.mentionsEdit(text) && await context.hasPendingEdit() ? m.pending : '',
    context.rememberRequested && health ? m.privateHealth
      : (topic === 'preference' || guide.mentionsPreference(text)) && context.access.caps.has('memory') &&
        !await context.memoryEnabled() ? m.memoryOff : '',
  ].filter(Boolean);
  return { topic, hints };
}
