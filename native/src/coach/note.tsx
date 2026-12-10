import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { loadCoachToday } from '@/app/actions/coach';
import { loadMe } from '~/pitch/api';
import { useAppCoachLocale } from '~/lib/app-language';
import { rpc } from '~/lib/rpc';
import { cacheEpoch } from '~/lib/store';
import { TYPE, usePalette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { coachCopy } from './i18n';

type Coach = NonNullable<Extract<Awaited<ReturnType<typeof loadCoachToday>>, { ok: true }>['coach']>;

/**
 * 트레이닝 운동 화면 위 코치 한 줄(docs/designs/ai-coach.md 10-5 U38) — 유료 · 코치 진행 중일 때만. 운동 목록은 그대로 엔진이 만들고,
 * 코치 운동 날이면 만들기가 코치 시간을 기본으로 쓴다(app/actions/training-setup.ts). 코치가 쉬라고 한 날에 만들면 그날은 내 것이 된다.
 */
/*
 * 마지막으로 받은 값(계정이 바뀌면 버림) — 화면이 붙을 때마다 서버에 다시 물은 뒤에야 띠가 떠 아래 카드 · 단추가 밀렸다(누르려던 단추가 움직임,
 * 2026-12-08 시뮬레이터 점검). 받아 둔 것이 있으면 바로 그리고 새 값으로 바꾼다.
 */
let cached: { epoch: number; coach: Coach | null } | null = null;

export function CoachNote() {
  const c = usePalette();
  const t = coachCopy(useAppCoachLocale());
  const [coach, setCoach] = useState<Coach | null>(() => (cached?.epoch === cacheEpoch() ? cached.coach : null));
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      const epoch = cacheEpoch();
      loadMe()
        .then((me) => (me.coachPaid ? rpc<Awaited<ReturnType<typeof loadCoachToday>>>('coach.loadCoachToday') : null))
        .then(
          (r) => {
            if (epoch !== cacheEpoch()) return;
            cached = { epoch, coach: r?.coach ?? null };
            if (alive) setCoach(cached.coach);
          },
          () => undefined
        );
      return () => {
        alive = false;
      };
    }, [])
  );
  if (!coach) return null;
  /* line 은 서버가 준 칸 글(app/actions/coach.ts loadCoachToday — 지금은 한국어 slotLine) */
  const text = coach.owner === 'user' ? t.noteUserOwned : coach.work ? t.noteWork(coach.line) : t.noteRest(coach.line);
  return (
    <View style={[st.band, { backgroundColor: c.skyTint }]}>
      <Icon name="clipboard-list" size={18} color={c.link} />
      <Text style={[TYPE.sub, { flex: 1, color: c.ink }]}>{text}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  band: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14 },
});
