/** 가짜 제공자에 간 도구 결과 글만 차례로(앱이 모델에 돌려준 사실) */
export function resultsOf(requests: readonly { body: unknown }[]): string[] {
  const last = requests.at(-1)?.body as { messages?: { role: string; content: unknown }[] } | undefined;
  return (last?.messages ?? []).flatMap((m) =>
    Array.isArray(m.content) ? (m.content as { type?: string; content?: unknown }[]).filter((c) => c.type === 'tool_result').map((c) => (typeof c.content === 'string' ? c.content : JSON.stringify(c.content))) : []
  );
}
