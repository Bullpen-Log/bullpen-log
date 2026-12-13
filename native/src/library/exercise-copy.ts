import { exerciseEdits } from './exercise-copy-data.ts';

// 운동영상과 암케어 전용. 번호, 줄바꿈, 소개·주의사항과 서버의 편집 원문은 그대로 둔다.
export function exerciseCopy(id: string, text: string): string {
  const edits = exerciseEdits[id];
  if (!Array.isArray(edits)) return text;
  const lines = text.split('\n');
  const start = lines.findIndex(line => line.trim() === '■ 이렇게 하세요');
  if (start < 0) return text;

  let step = 0;
  let applied = 0;
  for (let i = start + 1; i < lines.length && applied < edits.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (/^(?:■|#|\*\*|Instagram 참고 영상 )/.test(line)) break;
    const [index, before, after] = edits[applied];
    if (step++ !== index) continue;
    // 교정할 단계의 문구나 위치가 달라지면 해당 운동 전체를 새 원문으로 표시한다.
    if (line.replace(/^(?:\d{1,2}[.)]|[·•-])\s+/, '') !== before) return text;
    lines[i] = lines[i].replace(before, after);
    applied++;
  }
  return applied === edits.length ? lines.join('\n') : text;
}
