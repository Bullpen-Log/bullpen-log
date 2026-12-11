import 'server-only';
import { revalidatePath } from 'next/cache';
import { readOwnedEquipment, readTrainingProfile } from '@/lib/report/personalize';
import type { TxOp } from '@/lib/tx-op';

/**
 * 앱 트레이닝 설정의 저장(경력 · 가진 장비)을 쓰기 하나로(2026-12-11 COACH-AUDIT-FIX 11) — 앱 설정 화면(app/actions/training-setup.ts)과
 * 코치 카드(lib/coach/assist.ts)가 같은 거름(readTrainingProfile · readOwnedEquipment) · 같은 쓰기를 쓴다. 쓰기는 받은 tx 로만, 화면 다시 그리기는 커밋 뒤.
 */
export type AppSettingsResult = { ok: true } | { ok: false; error: string };

/** 트레이닝 설정을 저장한 뒤 — 홈 · 트레이닝을 다시 그린다 */
export async function afterTrainingSettings(): Promise<void> {
  revalidatePath('/today');
  revalidatePath('/training');
}

/** 경력 — 목록 밖이면 '경력을 골라 주세요.'(쓰지 않는다) */
export function prepareTrainingLevel(userId: string, level: unknown): TxOp<AppSettingsResult> | { ok: false; error: string } {
  const fd = new FormData();
  fd.set('trainingLevel', typeof level === 'string' ? level : '');
  const data = readTrainingProfile(fd);
  if (!data.trainingLevel) return { ok: false, error: '경력을 골라 주세요.' };
  return {
    write: async (tx) => {
      await tx.user.update({ where: { id: userId }, data });
      return { ok: true };
    },
    after: afterTrainingSettings,
  };
}

/** 가진 장비 — 고른 목록 전체를 같은 거름으로(맨몸은 늘 들어간다) */
export function ownedEquipmentOp(userId: string, names: unknown): TxOp<AppSettingsResult> {
  const fd = new FormData();
  if (Array.isArray(names)) for (const n of names) if (typeof n === 'string') fd.append('ownedEquipment', n);
  const data = readOwnedEquipment(fd);
  return {
    write: async (tx) => {
      await tx.user.update({ where: { id: userId }, data });
      return { ok: true };
    },
    after: afterTrainingSettings,
  };
}
