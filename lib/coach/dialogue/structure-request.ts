type Row = { id: string; title: string };
export type Structure = {
  insert: { id: string; from?: string }[];
  moves: { id: string; anchor: string; position: 'before' | 'after' | 'swap' }[];
};
export const structureWords = /추가|넣|대신|교체|순서|옮|배치|이동|앞으로|뒤로|다음에|바꿔|바꾸|변경/;
type Span = { start: number; end: number; row?: Row };
export function touchesStructure(text: string, spans: Span[]) {
  const explicit = /추가|넣|대신|교체|순서|옮|배치|이동|앞으로|뒤로|다음에/.test(text);
  return (
    structureWords.test(text) &&
    (explicit || spans.some((s, i) => i > 0 && /^(으)?로(?:바[꿔꾸]|변경)/.test(text.slice(s.end))))
  );
}

// Replace resolved titles with local tokens. Only complete grammatical units
// are consumed. Everything else passes through the strict target/time parser.
export function extractStructure(text: string, spans: Span[], current: readonly Row[]) {
  if (!spans.length || spans.some((s) => !s.row) || /[{}]/.test(text)) return;
  const ids = new Set(current.map((r) => r.id));
  const row = (i: string) => spans[Number(i)].row!;
  const label = (i: string) => text.slice(spans[Number(i)].start, spans[Number(i)].end);
  let source = text;
  for (let i = spans.length - 1; i >= 0; i--) {
    const { start, end } = spans[i];
    source = source.slice(0, start) + '{' + i + '}' + source.slice(end);
  }
  const insert: Structure['insert'] = [],
    moves: Structure['moves'] = [];
  const move = (a: string, b: string, p: string) => {
    moves.push({
      id: row(a).id,
      anchor: row(b).id,
      position: p === 'swap' ? 'swap' : p === '앞' ? 'before' : 'after',
    });
    return '';
  };
  const put = (b: string, a?: string, value?: string) => {
    insert.push({ id: row(b).id, ...(a != null ? { from: row(a).id } : {}) });
    return value ? '{' + b + '}' + value + ',' : '';
  };
  const place = (a: string, b: string, p: string, v: string, value?: string) => {
    move(a, b, p);
    const incoming = !ids.has(row(a).id) && !spans.some((s, i) => i !== Number(a) && s.row?.id === row(a).id);
    if (incoming && /추가|넣/.test(v)) return put(a, undefined, value);
    return value ? '{' + a + '}' + value + ',' : '';
  };
  source = source
    .replace(/\{(\d+)\}(?:이랑|랑|과|와)\{(\d+)\}[을를]?(?:둘다|모두)?추가/g, (_, a, b) => put(a) + put(b))
    .replace(
      /\{(\d+)\}(?:이랑|랑|과|와)\{(\d+)\}(?:의)?순서(?:를|만)?(?:서로)?(?:바꾸|바꿔|교체|변경|맞바꿔)/g,
      (_, a, b) => move(a, b, 'swap')
    )
    .replace(
      /\{(\d+)\}[을를은는도]?\{(\d+)\}(?:의)?(?:바로)?(앞|뒤|다음)(?:으로|로|에)(옮겨|옮기|배치|이동|추가|넣어|넣기|넣|두기|두|둬)?/g,
      (_, a, b, p, v) => place(a, b, p, v)
    )
    .replace(
      /\{(\d+)\}(?:의)?(?:바로)?(앞|뒤|다음)에\{(\d+)\}[을를은는도]?((?:\d+(?:\.\d+)?(?:세트|회|개|kg|초))+(?:으로|로)?)?(추가|넣어|넣|옮겨|옮기|배치|이동|두|둬)/g,
      (_, b, p, a, value, v) => place(a, b, p, v, value)
    )
    .replace(
      /\{(\d+)\}[을를은는]?대신에?\{(\d+)\}[을를도]?((?:\d+(?:\.\d+)?(?:세트|회|개|kg|초))+(?:으로|로)?)(?:교체|변경|추가|넣어|넣|바꾸|바꿔)?/g,
      (_, a, b, v) => put(b, a, v)
    )
    .replace(
      /\{(\d+)\}[을를은는]?대신에?\{(\d+)\}[을를도]?(?:으로|로)?(?:교체|변경|추가|넣어|넣|바꾸|바꿔)?/g,
      (_, a, b) => put(b, a)
    )
    .replace(/\{(\d+)\}[을를은는]?\{(\d+)\}(?:으로|로)(?:교체|변경|바꾸|바꿔)/g, (_, a, b) => put(b, a))
    .replace(
      /\{(\d+)\}[을를은는도]?((?:\d+(?:\.\d+)?(?:세트|회|개|kg|초))+(?:으로|로)?)?(?:추가|넣어|넣)/g,
      (_, b, v) => put(b, undefined, v)
    );
  if (!insert.length && !moves.length) return;
  // A pure removal plus a replacement must not accidentally count as two swaps.
  if (/추가|교체|넣|옮|순서|배치|대신/.test(source)) return;
  if (insert.length > 8 || moves.length > 8) return;
  const incoming = new Set(insert.map((x) => x.id));
  const outgoing = new Set(insert.flatMap((x) => (x.from ? [x.from] : [])));
  if (
    incoming.size !== insert.length ||
    outgoing.size !== insert.filter((x) => x.from).length ||
    insert.some((x) => ids.has(x.id) || (x.from && !ids.has(x.from)))
  )
    return;
  const active = (id: string) => (ids.has(id) && !outgoing.has(id)) || incoming.has(id);
  if (moves.some((m) => !active(m.id) || !active(m.anchor) || m.id === m.anchor)) return;
  if ([...source.matchAll(/\{(\d+)\}/g)].some((m) => !active(row(m[1]).id))) return;
  return { structure: { insert, moves }, rest: source.replace(/\{(\d+)\}/g, (_, i) => label(i)) };
}
