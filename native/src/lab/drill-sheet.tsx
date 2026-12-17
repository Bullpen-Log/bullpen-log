import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { familyTitle } from '@/lib/mechanics/drills';
import { instagramReferenceLabel, splitInstagramReference } from '@/lib/mechanics/reference-draft';
import { TYPE, type Palette } from '~/lib/ui';
import { DetailMedia } from '~/library/detail';
import { DRILL_LIST, type Drill } from '~/library/parts';
import { showAppAlert } from '~/shell/app-dialog';
import { InstructionText } from '~/shell/instruction-text';
import { useScreenData } from '~/training/screen';
import { Sheet } from '~/workout/sheets';

/** 새 리포트는 영상 ID, 이전 리포트는 이름과 단계로 확인한다. */
export type RxDrillPick = { title: string; stage: string; dose: string; guideId?: string; element?: string };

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
      {d ? <Body key={d.guideId ?? JSON.stringify([d.title, d.stage, d.element])} c={c} pick={d} /> : null}
    </Sheet>
  );
}

function Body({ c, pick }: { c: Palette; pick: RxDrillPick }) {
  const state = useScreenData<{ drills: Drill[] }>(DRILL_LIST, '', 'library:drills');
  const [chosenId, setChosenId] = useState<string | null>(null);
  const candidates = (state.data?.drills ?? []).filter((g) =>
    pick.guideId
      ? g.id === pick.guideId
      : familyTitle(g.title) === familyTitle(pick.title) && g.stage === pick.stage &&
        (!pick.element || g.focusPoints.includes(pick.element))
  );
  const choices = candidates.length > 1 && !chosenId;
  const item = choices ? null : candidates.find((g) => !chosenId || g.id === chosenId) ?? null;
  const reference = item ? splitInstagramReference(item.description) : null;
  const instagram = item && !item.videoPath && !item.referenceVideoId ? reference?.url ?? null : null;
  return (
    <View style={{ gap: 16 }}>
      <Text style={[TYPE.body, { color: c.muted }]}>
        {pick.stage} · {pick.dose}
        {item && item.equipment.length > 0 ? ` · ${item.equipment.join(' · ')}` : ''}
      </Text>
      {choices ? (
        <View style={{ gap: 8 }}>
          <Text style={[TYPE.body, { color: c.muted }]}>확인할 영상을 골라 주세요.</Text>
          {candidates.map((g) => (
            <Pressable key={g.id} onPress={() => setChosenId(g.id)} accessibilityRole="button" style={st.box}>
              <Text style={[TYPE.buttonCompact, { color: c.ink }]}>{g.title}</Text>
              <Text style={[TYPE.body, { color: c.muted }]}>{g.equipment.join(' · ') || '맨몸'}</Text>
            </Pressable>
          ))}
        </View>
      ) : item ? (
        <>
          {instagram ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => void Linking.openURL(instagram).catch(() => showAppAlert('참고 영상을 열 수 없어요'))}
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
