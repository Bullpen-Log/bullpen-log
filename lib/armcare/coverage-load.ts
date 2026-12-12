import 'server-only';

import { prisma } from '@/lib/prisma';
import { type ArmcareAreaKey } from '@/lib/armcare/anatomy';
import { armPainLevelLabel, armPainSpotLabel } from '@/lib/checkin';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { shiftDateKey } from '@/lib/pitch-stats';

export type ArmPainLine = {
  when: '오늘' | '어제';
  spots: { key: ArmcareAreaKey; label: string }[];
  level: number | null;
  levelLabel: string | null;
};

export async function loadArmPain(userId: string, todayKey: string): Promise<{ pain: ArmPainLine | null }> {
  const painRow = await prisma.dailyCheckin.findFirst({
      where: {
        userId,
        date: { gte: dbDate(shiftDateKey(todayKey, -1)) },
        NOT: { armPainSpots: { isEmpty: true } },
      },
      orderBy: { date: 'desc' },
      select: { date: true, armPainSpots: true, armPainLevel: true },
  });
  const painSpots = (painRow?.armPainSpots ?? []).filter(
    (k): k is ArmcareAreaKey => armPainSpotLabel(k) != null
  );
  return {
    pain:
      painRow && painSpots.length > 0
        ? {
            when: keyOfDbDate(painRow.date) === todayKey ? '오늘' : '어제',
            spots: painSpots.map((key) => ({ key, label: armPainSpotLabel(key) ?? key })),
            level: painRow.armPainLevel,
            levelLabel: armPainLevelLabel(painRow.armPainLevel),
          }
        : null,
  };
}
