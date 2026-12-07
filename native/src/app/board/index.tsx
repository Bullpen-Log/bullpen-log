import { ActionButton } from '~/shell/action-button';
import { SymbolView } from 'expo-symbols';
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { loadAppBoard } from '@/app/actions/board';
import { Bar, BarButton, LoadState, Row, s, useLoad } from '~/community/parts';
import { RADIUS, SPACE, usePalette } from '~/lib/ui';
import { READABLE } from '~/lib/layout';
import { useDockBottom } from '~/coach/dock-room';

/**
 * 자료실 목록(앱 화면) — 웹 app/(app)/board/page.tsx 를 옮겼다. 사이트의 /board 가 앱(BullpenNative/7 부터)이면 이 화면을 띄운다(page.tsx →
 * OpenNative). 읽기는 board.loadAppBoard(웹과 같은 줄 · 새 글부터). 글쓰기는 관리자만(웹과 같다).
 */
type List = Awaited<ReturnType<typeof loadAppBoard>>;
type Article = Extract<List, { ok: true }>['articles'][number];

export default function BoardScreen() {
  return <BoardList back="뒤로" />;
}

/**
 * 자료실 목록 — 이 화면과 커뮤니티 하단바의 '자료실' 칸(app/community/index.tsx)이 같이 쓴다.
 * bottom = 밑에 깔린 하단바가 바닥에서 가리는 높이(shell/tab-bar useTabBarOcclusion — 바닥 안전 영역 포함). 없으면 안전 영역만 비운다
 */
export function BoardList({ back, bottom = 0 }: { back?: string; bottom?: number }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const dockPad = useDockBottom((bottom || inset.bottom) + 32);
  const { data, error, reload } = useLoad<List>('board.loadAppBoard');
  const [pulling, setPulling] = useState(false);

  const row = ({ item, index }: { item: Article; index: number }) => (
    <View
      style={[
        { backgroundColor: c.card },
        index === 0 && { borderTopLeftRadius: RADIUS.card, borderTopRightRadius: RADIUS.card },
        index === (data?.articles.length ?? 0) - 1 && { borderBottomLeftRadius: RADIUS.card, borderBottomRightRadius: RADIUS.card },
      ]}
    >
      <Row onPress={() => router.push(`/board/${item.id}` as Href)} last={index === (data?.articles.length ?? 0) - 1} c={c}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          <Text style={[s.title, { color: c.ink, flex: 1 }]} numberOfLines={2}>
            {item.title}
          </Text>
          {item.hasLink ? <SymbolView name="paperclip" size={15} tintColor={c.muted} style={{ marginTop: 3 }} /> : null}
        </View>
        <Text style={{ color: c.muted, fontSize: 15, lineHeight: 20 }} numberOfLines={2}>
          {item.preview}
        </Text>
        {item.tags.length > 0 ? (
          <Text style={{ color: c.link, fontSize: 13 }} numberOfLines={1}>
            {item.tags.map((t) => `#${t}`).join(' ')}
          </Text>
        ) : null}
        <Text style={[s.meta, { color: c.muted }]}>
          {item.nickname} · {item.date} · 조회 {item.views}
        </Text>
      </Row>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Bar
        back={back}
        title="자료실"
        right={data?.canWrite ? <BarButton label="글쓰기" onPress={() => router.push('/board/new' as Href)} c={c} /> : null}
        c={c}
      />
      {!data ? (
        <LoadState error={error} onRetry={() => void reload()} c={c} />
      ) : (
        <FlatList
          data={data.articles}
          keyExtractor={(a) => a.id}
          renderItem={row}
          contentContainerStyle={[{ padding: SPACE.side, paddingBottom: dockPad }, READABLE]}
          refreshControl={
            <RefreshControl
              refreshing={pulling}
              onRefresh={async () => {
                setPulling(true);
                await reload();
                setPulling(false);
              }}
            />
          }
          ListEmptyComponent={
            <View style={{ alignItems: 'center', gap: 6, paddingTop: 48 }}>
              <Text style={{ color: c.ink, fontSize: 17, fontWeight: '600' }}>아직 등록된 자료가 없어요</Text>
              <Text style={{ color: c.muted, fontSize: 15, textAlign: 'center', lineHeight: 21, paddingHorizontal: 24 }}>
                {data.canWrite ? '첫 번째 자료를 올려 보세요. 참고한 링크와 함께 요약을 남기면 좋아요.' : '투구 역학과 트레이닝 자료가 올라오면 여기에 보여요.'}
              </Text>
              {/* 웹 board/page.tsx 빈 칸의 [첫 글 쓰기](글을 쓸 수 있는 사람만) */}
              {data.canWrite ? (
                <ActionButton
                  label="첫 글 쓰기"
                  onPress={() => router.push('/board/new' as Href)}
                  tone="secondary"
                  compact
                  style={{ marginTop: 12 }}
                />
              ) : null}
            </View>
          }
        />
      )}
    </View>
  );
}
