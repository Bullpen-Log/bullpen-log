/**
 * 끊긴 답의 끝(COACH-V2-5000-R2 UI-001) — 길이 한도로 잘린 답(제공자의 max_tokens · 앱의 글자 한도)이 '완료율은 87.' 처럼 숫자나 글자 한가운데서 끝난 채
 * 온전한 답으로 저장되던 것을 막는다. 마지막 온전한 문장까지만 남기고, 온전한 문장이 하나도 없으면 null(답하지 못한 것으로 본다). 순수 파일.
 * cut — 제공자가 중간에 멈췄나. max 안이고 멈추지도 않았으면 그대로 돌려준다.
 */
export function wholeReply(text: string, max: number, cut: boolean): string | null {
  if (!cut && text.length <= max) return text;
  const head = text.slice(0, max);
  let end = 0;
  /* 문장 끝 = 마침표류(닫는 따옴표 · 괄호까지) 뒤가 빈칸 · 줄 끝이거나 일본어 마침표, 또는 빈 줄. 숫자 뒤 점이 글의 마지막이면 소수점일 수 있어 세지 않는다 */
  for (const m of head.matchAll(/[.!?…]["'”’)\]]*(?=\s|$)|[。！？][」』）]*|\n(?=\s*\n)/g)) {
    const at = m.index + m[0].length;
    if (at === head.length && /\d\.$/.test(head) && (cut || text.length > max)) continue;
    end = at;
  }
  const kept = head.slice(0, end).trimEnd();
  return kept || null;
}
