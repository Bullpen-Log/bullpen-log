/** Scope is one consent-filtered conversation. No persistence or model calls here.
 * Values are opaque tokens, compared only inside one language adapter.
 */
export type Line = { role: 'user' | 'coach'; text: string };
export type Scene = { day: string; order: string; kinds: string[]; results: string[] };
export type Grounding = { scenes: Scene[]; exclusive: string; question: string; brief: boolean };
export type Observation = {
  day: string;
  remove?: string[];
  inheritCorrectionDay?: boolean;
  facts: Omit<Scene, 'day'>[];
};
export interface PitchLanguage {
  question(text: string, recent: string[]): string | null;
  observations(line: string): Iterable<Observation | null>;
  exclusive(question: string, last: string): { day: string; kind: string } | null;
  claims(question: string, brief: boolean, reply: string): Iterable<Scene>;
  includesKind(category: string, kind: string): boolean;
  replySignals(question: string, reply: string): {
    deniesOrder: boolean; order: string; asked: string[]; asksToThrow: boolean;
  };
  painSignals(last: string, question: string, reply: string): {
    current: boolean; previous: boolean; followUp: boolean; resolved: boolean;
    asksWhen: boolean; permission: boolean; assertsOnset: boolean;
  };
  painMessage(when: boolean, casual: boolean): string;
  sceneInstruction(g: Grounding): string;
  sceneFallback(g: Grounding, casual: boolean): string;
  heardOnly(reply: string): string;
  isSceneRead(text: string): boolean;
  sourcePrefix: string;
  rewrite(brief: boolean): string;
}

function collect(language: PitchLanguage, lines: string[]): Scene[] {
  const scenes: Scene[] = [];
  for (const line of lines) {
    let day = '';
    for (const part of language.observations(line)) {
      if (!part) { day = ''; continue; }
      day = part.day || day;
      const removed = part.remove;
      if (removed?.length) {
        const prior = scenes.slice().reverse().find(s => (!day || s.day === day) && s.kinds.some(k => removed.includes(k)));
        if (prior) {
          prior.kinds = prior.kinds.filter(k => !removed.includes(k));
          if (part.inheritCorrectionDay && !day) day = prior.day;
        }
      }
      for (const fact of part.facts) scenes.push({ day, ...fact });
    }
  }
  return scenes;
}

// Independent reports may establish a list of pitches on the same known day.
// A particular result or sequence must come from one observation.
function supports(scenes: Scene[], claim: Scene, language: PitchLanguage): boolean {
  const { day, order, kinds, results } = claim;
  if (!order && !results.length && kinds.length > 1 && scenes.some(s =>
    !!s.day && (!day || s.day === day) && kinds.every(k => scenes.some(t => t.day === s.day && t.kinds.includes(k))))) return true;
  return scenes.some(s => (!day || s.day === day) && (!order || s.order === order) &&
    kinds.every(k => s.kinds.some(t => t === k || language.includesKind(k, t))) &&
    results.every(r => s.results.includes(r)));
}

export function createPitchPolicy(language: PitchLanguage) {
  function pitchGrounding(history: readonly Line[], text: string, brief = false): Grounding | null {
    const user = history.filter(h => h.role === 'user').slice(-8).map(h => h.text);
    const question = language.question(text, user.slice(-2));
    if (question === null) return null;
    const scenes = collect(language, [...user, text]);
    const only = language.exclusive(question, user.at(-1) ?? '');
    const exclusive = only && only.day &&
      scenes.some(s => s.day === only.day && s.kinds.length === 1 && s.kinds[0] === only.kind) &&
      !scenes.some(s => s.day === only.day && s.kinds.some(k => k !== only.kind)) ? only.kind : '';
    return { scenes, exclusive, question, brief };
  }

  function unsupportedScene(g: Grounding | null, reply: string): boolean {
    if (!g) return false;
    const { deniesOrder, order, asked, asksToThrow } = language.replySignals(g.question, reply);
    if (deniesOrder && asked.length && order &&
        g.scenes.some(s => s.order === order && asked.every(r => s.results.includes(r)))) return true;
    if (g.brief && asksToThrow) return true;
    for (const claim of language.claims(g.question, g.brief, reply)) {
      if (!supports(g.scenes, claim, language)) return true;
    }
    return false;
  }

  function pitchPainGuard(history: readonly Line[], question: string, reply: string, replacing: boolean, casual: boolean) {
    const last = history.filter(h => h.role === 'user').at(-1)?.text ?? '';
    const p = language.painSignals(last, question, reply);
    if (p.resolved || !(p.current || (p.previous && p.followUp))) return null;
    if (!replacing && !p.permission && !(p.asksWhen && p.assertsOnset)) return null;
    return language.painMessage(p.asksWhen, casual);
  }

  return { pitchGrounding, unsupportedScene, pitchPainGuard, sceneInstruction: language.sceneInstruction,
    sceneFallback: language.sceneFallback, heardOnly: language.heardOnly, isSceneRead: language.isSceneRead,
    sourcePrefix: language.sourcePrefix, rewrite: language.rewrite };
}
export type PitchPolicy = ReturnType<typeof createPitchPolicy>;
