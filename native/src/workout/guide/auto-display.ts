import { tryLoadJson, trySaveJson } from '~/lib/store';

/** 이 기기의 계정별 선택. 월별 기록이나 운동별 숨김 · 다시 표시 예약과는 별개다. */
export function createAutoDisplay(load = tryLoadJson, save = trySaveJson) {
  const key = (account: string) => `sinker:guide-auto:v1:${account}`;
  const values = new Map<string, boolean>();
  const saving = new Map<string, Promise<boolean>>();
  async function read(account: string): Promise<boolean | null> {
    const pending = saving.get(account);
    if (pending) await pending;
    if (values.has(account)) return values.get(account)!;
    const result = await load(key(account));
    if (values.has(account)) return values.get(account)!;
    if (!result.ok || (result.value !== null && typeof result.value !== 'boolean')) return null;
    const value = result.value ?? true;
    values.set(account, value);
    return value;
  }
  async function set(account: string, enabled: boolean): Promise<boolean> {
    if (!account || saving.has(account)) return false;
    const work = save(key(account), enabled).then((saved) => {
      if (saved) values.set(account, enabled);
      return saved;
    });
    saving.set(account, work);
    try {
      return await work;
    } finally {
      saving.delete(account);
    }
  }
  return { read, set, current: (account: string) => !saving.has(account) && values.get(account) === true };
}

export const guideAutoDisplay = createAutoDisplay();
