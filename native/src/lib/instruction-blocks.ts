export type InstructionLine = { kind: 'paragraph' | 'step' | 'bullet'; text: string; marker?: string };
export type InstructionSection = { title: string | null; caution: boolean; lines: InstructionLine[] };

export const METHOD_TITLE = '수행 방법';
const INSTAGRAM_LINE = 'Instagram 참고 영상 ';
const methodTitles = new Set(['이렇게 하세요', METHOD_TITLE, '하는 법', '운동 방법', '드릴 방법', '동작 순서', '수행 순서', '진행 방법']);
const otherTitles = new Set(['어떤 운동인가', '무슨 운동인지', '왜 필요한가', '투수에게 왜 필요한가', '강도', '주의사항', '주의점', '중단 기준']);

export function instructionMethod(text: string): InstructionLine[] {
  const sections = instructionSections(text);
  if (sections.length === 1 && sections[0].title === null) return sections[0].lines;
  return sections
    .filter(({ title }) => title && methodTitles.has(title.replace(/[.!:：]+$/, '').trim()))
    .flatMap(({ lines }) => lines);
}

/** 기존 설명의 제목·순서만 구분한다. 원문 내용이나 주의사항은 생략하지 않는다. */
export function instructionSections(text: string): InstructionSection[] {
  const sections: InstructionSection[] = [];
  let section: InstructionSection = { title: null, caution: false, lines: [] };
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) section.lines.push({ kind: 'paragraph', text: paragraph.join('\n') });
    paragraph = [];
  };
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    /* 인스타그램 참고 영상 줄(lib/mechanics/reference-draft.ts) — 글이 아니라 영상 자리의 단추로 보인다 */
    if (line.startsWith(INSTAGRAM_LINE)) continue;
    const heading = line.match(/^(?:■\s*|#{1,3}\s+)(\S.*)$/)?.[1] ?? line.match(/^\*\*(.+)\*\*$/)?.[1];
    const [, label, tail] = line.match(/^([^:：]+?)(?:[:：]\s*(.*))?$/) ?? [];
    const title = heading ?? (label && (methodTitles.has(label) || otherTitles.has(label)) ? label : null);
    if (title) {
      flush();
      if (section.title || section.lines.length) sections.push(section);
      section = { title, caution: /주의|멈출|중단|금기/.test(title), lines: [] };
      if (!heading && tail) paragraph.push(tail);
    } else if (!line) {
      flush();
    } else {
      const step = line.match(/^(\d{1,2}[.)])\s+(.+)$/);
      const bullet = line.match(/^([·•\-])\s+(.+)$/);
      if (step || bullet) {
        flush();
        const match = step ?? bullet!;
        section.lines.push({ kind: step ? 'step' : 'bullet', marker: match[1], text: match[2] });
      } else paragraph.push(raw.trimEnd());
    }
  }
  flush();
  if (section.title || section.lines.length) sections.push(section);
  return sections;
}
