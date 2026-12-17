import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { joinOrgApp } from '@/app/actions/app-org';
import { consentDefaults, normalizeInviteCode } from '@/lib/org/rules';
import { Bar, call, useBusy } from '~/community/parts';
import { READABLE } from '~/lib/layout';
import { SPACE, TYPE, usePalette } from '~/lib/ui';
import { showAppAlert } from '~/shell/app-dialog';
import { toast } from '~/shell/toast';
import { ConsentList, GroupTitle, Primary } from '~/org/parts';
import { spaceKeyOf } from '@/lib/org/space-nav';
import { refreshSpaces, setSpace } from '~/org/space-store';

/**
 * 초대 코드로 팀 · 레슨장에 들어가기(앱 화면) — 코드 여섯 글자 + 코치에게 보여 줄 기록(웹 /join 과 같은 lib/org/join.ts).
 * 공유 범위 기본값은 lib/org/rules.ts consentDefaults(투구 · 트레이닝 · 체크인 · 영상 켬, 영양 · 체중 끔). 들어가면 그 공간을 연다.
 */
type Res = Awaited<ReturnType<typeof joinOrgApp>>;

export default function JoinOrgScreen() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState(() => normalizeInviteCode(params.code ?? '') ?? '');
  const [consent, setConsent] = useState(consentDefaults);
  const { busy, error, run } = useBusy();
  const ok = normalizeInviteCode(code) != null;
  const submit = () =>
    run(async () => {
      const r = await call<Res>('app-org.joinOrgApp', code, consent);
      if (!r.ok) return r.error;
      const staff = r.role !== 'PLAYER';
      toast(staff ? '코치로 들어갔어요' : r.outcome === 'already' ? '이미 들어가 있어요' : '들어갔어요');
      /* 들어간 직후 그 공간으로 옮길지 묻는다(U4, 기본 '옮기기') — 내 싱커는 그대로 남는다. 코치 코드면 코치 공간(G01 — 서버가 준 자격대로) */
      await refreshSpaces();
      const key = spaceKeyOf({ orgId: r.orgId, role: r.role });
      showAppAlert(staff ? '코치 공간으로 옮길까요?' : '그 공간으로 옮길까요?', '내 싱커는 그대로 있고, 위의 공간 고르개로 언제든 오가요.', [
        { text: '나중에', style: 'cancel', onPress: () => router.dismissTo('/org' as Href) },
        {
          text: '옮기기',
          isPreferred: true,
          onPress: () => {
            setSpace(key);
            if (router.canDismiss()) router.dismissAll();
          },
        },
      ]);
      return null;
    });
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Bar back="뒤로" title="초대 코드" c={c} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[{ padding: SPACE.side, gap: SPACE.gap, paddingBottom: inset.bottom + 32 }, READABLE]}>
        <View style={{ gap: 6 }}>
          <GroupTitle title="코치에게 받은 코드 여섯 글자" c={c} />
          <TextInput
            value={code}
            onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
            autoCapitalize="characters"
            autoCorrect={false}
            autoFocus={!code}
            maxLength={6}
            placeholder="ABC234"
            placeholderTextColor={c.muted}
            accessibilityLabel="초대 코드"
            style={[TYPE.num, { fontSize: 28, letterSpacing: 6, color: c.ink, backgroundColor: c.card, borderRadius: 12, paddingHorizontal: 16, minHeight: 56 }]}
          />
        </View>
        <View style={{ gap: 6 }}>
          <GroupTitle title="코치에게 보여 줄 기록" c={c} />
          <ConsentList value={consent} onChange={setConsent} c={c} />
          <Text style={[TYPE.sub, { color: c.muted, paddingHorizontal: 4 }]}>언제든 바꿀 수 있어요. 끈 기록은 코치가 볼 수 없어요. 코치 코드면 이 고름은 쓰지 않아요(코치 임명은 기록 공유가 아니에요).</Text>
        </View>
        {error ? <Text style={[TYPE.body, { color: c.danger }]}>{error}</Text> : null}
        <Primary label={busy ? '들어가는 중…' : '들어가기'} onPress={() => void submit()} disabled={!ok || busy} c={c} />
      </ScrollView>
    </View>
  );
}
