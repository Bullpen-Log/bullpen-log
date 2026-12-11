/**
 * 알림 누름 붙잡기(2026-12-11 COACH-AUDIT-FIX 6) — 순수 상태.
 * 앱이 꺼져 있다가 알림으로 켜지면, 출시 정책(release.ts)을 아직 몰라(모름 = 막힌 쪽) 누른 주소가 '준비 중'으로 막히고 그 응답은 지워져 사라졌다.
 * 이제 정해지기 전 누름은 붙잡았다가(마지막 하나), 정해지면 한 번 넘긴다 — 열 수 있으면 열고, 막혔으면 안내 한 번(여는 쪽 navTo 가 판정).
 * 로그아웃 · 계정 바꾸기면 버린다. 같은 알림의 두 응답(꺼진 앱을 켠 마지막 응답 + 듣개)은 한 번만 연다.
 */
export type TapResult = 'open' | 'held' | 'dup';

export function createTapGate(maxSeen = 50) {
  const seen: string[] = [];
  let held: { href: string; owner: string | null } | null = null;
  return {
    /** 알림을 눌렀다 — decided 는 출시 정책이 정해졌나, owner 는 지금 아는 계정(모르면 null) */
    tap(id: string, href: string, decided: boolean, owner: string | null = null): TapResult {
      if (seen.includes(id)) return 'dup';
      seen.push(id);
      if (seen.length > maxSeen) seen.shift();
      if (decided) return 'open';
      held = { href, owner };
      return 'held';
    },
    /** 정책이 정해졌다 — 붙잡은 주소(한 번만). 누른 때의 믿을 계정과 다르거나 몰랐으면 버린다 */
    resolve(owner: string | null): string | null {
      const h = held;
      held = null;
      if (!h) return null;
      /* 누른 때의 믿을 계정(정책을 알려 준 계정, 몰랐으면 이 폰에 남은 앞 계정)과 같을 때만 — 모르면 새로 로그인한 계정에 넘기지 않는다 */
      if (h.owner === null || h.owner !== owner) return null;
      return h.href;
    },
    /** 로그아웃 · 계정 바꾸기 */
    drop() {
      held = null;
    },
  };
}

/**
 * 푸시 등록 판정(2026-12-11 COACH-AUDIT-FIX 25) — 같은 계정이면 다시 묻지 않던 것을 고쳐, 앱을 다시 볼 때마다 허락 · 토큰을 보고 서버와 맞춘다.
 * 허락을 거뒀으면 서버의 그 토큰을 지운다(서버 계획은 토큰이 있으면 허락으로 봤다). 토큰이 바뀌면 새 것을 등록하고 옛 것은 지운다.
 * 토큰을 못 받았거나(꺼진 망) 서버에 못 보냈으면 그대로 두고 다음에 다시 — 지난 등록(last)은 보낸 것이 성공했을 때만 바꾼다.
 */
export type PushReg = { user: string; token: string };
export type PushPlan = { kind: 'keep' } | { kind: 'register'; token: string; unregisterOld?: string } | { kind: 'unregister'; token: string };

export function pushPlan(a: { user: string; granted: boolean; token: string | null; last: PushReg | null }): PushPlan {
  /* 거둔 허락 — 남긴 등록이 없으면(옛 앱이 기록 전에 등록한 것) 이 기기의 토큰을 지운다. 서버는 이 계정 것일 때만 지운다 */
  if (!a.granted) {
    const t = a.last?.token ?? a.token;
    return t ? { kind: 'unregister', token: t } : { kind: 'keep' };
  }
  if (!a.token) return { kind: 'keep' };
  if (a.last && a.last.user === a.user && a.last.token === a.token) return { kind: 'keep' };
  return a.last && a.last.token !== a.token ? { kind: 'register', token: a.token, unregisterOld: a.last.token } : { kind: 'register', token: a.token };
}

/**
 * 등록 · 지우기 차례(2026-12-11 감사 25 · GPT 검수) — 토큰 받기가 늦는 동안 허락을 거두거나 로그아웃해도, 늦게 끝난 앞 작업이 서버에 등록하지 않게.
 * 작업은 하나씩 차례로 돌고(앞 작업의 서버 부름이 끝난 뒤에 로그아웃의 지우기가 돈다), 새 작업이 들어오면 앞 작업의 stale() 이 참이 되어 보내기 전에 그만둔다.
 */
export function createPushQueue() {
  let gen = 0;
  let tail: Promise<void> = Promise.resolve();
  return {
    run(op: (stale: () => boolean) => Promise<void>): Promise<void> {
      const my = ++gen;
      const stale = () => my !== gen;
      const next = tail.then(() => op(stale)).catch(() => undefined);
      tail = next;
      return next;
    },
  };
}
