import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { instagramReferenceLabel, splitInstagramReference } from '@/lib/mechanics/reference-draft';
import { TYPE, type Palette } from '~/lib/ui';
import { DetailMedia } from '~/library/detail';
import { DRILL_LIST, type Drill } from '~/library/parts';
import { InstructionText } from '~/shell/instruction-text';
import { useScreenData } from '~/training/screen';
import { Sheet } from '~/workout/sheets';

/** 처방 드릴 한 줄 — 리포트가 아는 것(이름 · 단계 · 처방 양)만. 영상 · 방법은 라이브러리에서 이름으로 찾는다 */
export type RxDrillPick = { title: string; stage: string; dose: string };

/**
 * 드릴 칸에서 드릴을 누르면 그 자리에 뜨는 창(2026-12-05 김민: "드릴은 클릭하면 그 자리에서 창으로") — 영상 · 단계 · 양 · 준비물 · 드릴 방법.
 * 드릴 목록은 창을 열 때 받는다(라이브러리와 같은 열쇠라 받아 둔 게 있으면 바로). 닫히는 동안 내용이 남게 마지막 드릴을 붙들어 둔다.
 */
export function DrillSheet({ c, drill, onClose }: { c: Palette; drill: RxDrillPick | null; onClose: () => void }) {
  const [shown, setShown] = useState(drill);
  if (drill && drill !== shown) setShown(drill);
  const d = drill ?? shown;
  return (
    <Sheet fit open={drill != null} onClose={onClose} title={d?.title ?? ''} c={c}>
      {d ? <Body c={c} pick={d} /> : null}
    </Sheet>
  );
}

function Body({ c, pick }: { c: Palette; pick: RxDrillPick }) {
  const state = useScreenData<{ drills: Drill[] }>(DRILL_LIST, '', 'library:drills');
  const item = state.data?.drills.find((g) => g.title === pick.title) ?? null;
  const reference = item ? splitInstagramReference(item.description) : null;
  const instagram = item && !item.videoPath && !item.referenceVideoId ? reference?.url ?? null : null;
  return (
    <View style={{ gap: 16 }}>
      <Text style={[TYPE.body, { color: c.muted }]}>
        {pick.stage} · {pick.dose}
        {item && item.equipment.length > 0 ? ` · ${item.equipment.join(' · ')}` : ''}
      </Text>
      {item ? (
        <>
          {instagram ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => void Linking.openURL(instagram).catch(() => Alert.alert('참고 영상을 열 수 없어요'))}
              style={({ pressed }) => [st.box, { backgroundColor: c.card, opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={[TYPE.buttonCompact, { color: c.link }]}>{instagramReferenceLabel(reference?.segment)}</Text>
            </Pressable>
          ) : (
            <DetailMedia key={item.id} item={item} c={c} />
          )}
          {reference?.text.trim() ? <InstructionText text={reference.text} c={c} /> : null}
        </>
      ) : state.data || state.failed ? (
        <Text style={[TYPE.body, { color: c.muted }]}>{state.failed ? '드릴을 불러오지 못했어요.' : '드릴 목록에 없는 드릴이에요.'}</Text>
      ) : (
        <ActivityIndicator accessibilityLabel="드릴을 불러오는 중" style={{ marginVertical: 24 }} />
      )}
    </View>
  );
}

const st = StyleSheet.create({
  box: { borderRadius: 16, padding: 16 },
});
