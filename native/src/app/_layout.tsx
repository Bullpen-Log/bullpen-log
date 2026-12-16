import * as ScreenOrientation from 'expo-screen-orientation';
import { router, Stack, usePathname } from 'expo-router';
import { noteTransition, whenStill } from '~/shell/transition';
import { KangBanner } from '~/coach/kang-banner';
import { Toaster } from '~/shell/toast';
import { Intro, hideSplashUnlessIntro } from '~/shell/intro';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { Appearance, Dimensions, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { FullWindowOverlay } from 'react-native-screens';
import { WIKI_BASE } from '@/lib/wiki/categories';
import { currentPrefs, prefsReady, usePrefs } from '~/lib/prefs';
import { BullpenNative } from '../../modules/bullpen-native';
import { useTheme } from '~/lib/ui';
import { useAppUpdateOnReturn } from '~/shell/app-update';
import { canOpen, decidedNow, noticeLocked, useRelease, useReleaseDecided } from '~/shell/release';
import { SessionGate } from '~/account/session-gate';
import { CoachDock, useDockStack } from '~/coach/dock';
import { CoachPeekHost } from '~/coach/coach-peek';
import { noteNav } from '~/coach/trip-store';

/** 사이트 첫 화면이 그려질 때까지 시작 화면을 둔다(index.tsx 가 걷는다) — 흰 화면이 번쩍이지 않게 */
SplashScreen.preventAutoHideAsync();

/* 알림 · 딥링크(bullpenlog://profile)로 꺼진 앱을 열어도 밑에 웹 껍데기(index)를 깐다 — 뒤로 가면 탭으로 */
export const unstable_settings = { anchor: 'index' };

/**
 * 코치 창(2026-12-07 R3 한 창 · 두 높이 → R4 S 에서 자라는 한 장) — iOS 시트 대신 투명 창 위에 코치 창 한 장을 직접 그린다(coach/surface.tsx).
 * iOS 시트에 확대 전환(Link.AppleZoom)을 붙이면 열릴 때 움직임 없이 한 장면에 떠서(시뮬레이터 확인, coach/surface-model.ts 머리말) S 에서 자라게 할 수 없었다.
 * 창 자체의 움직임은 없다(animation none) — 자라고 줄어드는 것 · 끌어 올리고 내리는 것 · 자판 비키기를 그 한 장이 맡는다.
 */
const COACH_CHAT = { presentation: 'transparentModal', animation: 'none', gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } } as const;

/** 화면 가운데 뜨는 입력 카드(투구 기록 · 체크인, shell/entry-card.tsx) — 뒤 화면 위에 투명하게 */

const ENTRY_CARD = { presentation: 'transparentModal', animation: 'fade', animationDuration: 180, contentStyle: { backgroundColor: 'transparent' } } as const;
/** 그날 화면을 홈 · 기록 탭의 바로 입력으로 열었나(app/pitch/[date].tsx 의 fromHome · fromRecords) */
const isDirectPitchEntry = (p: unknown) => {
  const q = (p ?? {}) as { fromHome?: string; fromRecords?: string };
  return q.fromHome === '1' || q.fromRecords === '1';
};

/*
 * 같은 곳으로 0.7초 안에 두 번 미는 것은 한 번으로 — 단추를 두 번 누르면 같은 화면(구속 측정 카메라 · 체크인 · 글 · 분석)이 두 겹 쌓였다.
 * 누르는 곳이 스물 곳 넘게 흩어져 있어 한 곳(router.push)에서 막는다. 화면이 붙은 뒤에 건다 — expo-router 가 첫 그림 때 router 의 함수를
 * 진짜로 갈아 끼워(routingQueueContext Object.assign), 모듈을 읽을 때 걸면 지워진다. 효과는 자식(그 갈아 끼우기) 뒤에 돈다.
 * ponytail: 전역 한 칸 — 서로 다른 두 곳을 동시에 미는 일은 없다고 본다.
 */
function useSinglePush() {
  useEffect(() => {
    const real = router.push;
    let last = { key: '', at: 0 };
    router.push = ((href, options) => {
      const key = JSON.stringify(href);
      const now = Date.now();
      if (key === last.key && now - last.at < 700) return;
      /* 잠긴 화면은 열지 않고 안내만 — 그냥 밀면 화면이 붙은 뒤 useReleaseGuard 가 dismissAll 로 쌓인 화면(진행 중인 운동까지)을 다 걷었다.
       * 정책을 모르는 동안은 막지 않는다(가드도 그때는 안 닫는다) */
      const path = typeof href === 'string' ? href : String((href as { pathname?: unknown }).pathname ?? '');
      if (decidedNow() && !canOpen(path)) return noticeLocked();
      last = { key, at: now };
      real(href, options);
    }) as typeof router.push;
    return () => {
      router.push = real;
    };
  }, []);
}

/**
 * 출시 전 베타(2026-10-29) — 잠긴 앱 화면이 딥링크 · 알림 · 되살린 화면 · 뒤로 · 웹 링크로 열려도 그대로 두지 않고 껍데기(베타 홈)로 돌린다.
 * 정책이 정해진 뒤에만(서버 답 · 저장값 · 묻다 실패) — 묻는 중에 닫으면 정식 출시 사용자의 알림 화면까지 닫혔다. 정책이 바뀌면(다른 계정) 다시 본다.
 * 화면이 잠깐 붙는 사이의 서버 부름은 서버가 막는다(403 FEATURE_LOCKED_BETA). 탭 판은 껍데기가 아예 안 붙인다(app/index.tsx).
 */
function useReleaseGuard(path: string) {
  const release = useRelease();
  const decided = useReleaseDecided();
  useEffect(() => {
    // Wiki checks the current session before it mounts anything, including on cold links.
    if (!decided || path === '/' || path === '/intake' || path === WIKI_BASE || canOpen(path, release)) return;
    noticeLocked();
    if (router.canDismiss()) router.dismissAll();
    else router.replace('/');
  }, [path, release, decided]);
}

export default function RootLayout() {
  useSinglePush();
  /* 딥링크로 앱 화면부터 열면 그 화면이 보이게 시작 화면을 걷는다 — 밑의 웹 껍데기는 가려져 있어 다 그려졌다는 알림이 오지 않았다 */
  const path = usePathname();
  // Public invitation screen uses its own name/PIN gate, never the service account.
  useReleaseGuard(path);
  const theme = useTheme();
  /*
   * 코치를 영상 비교 위에 열면 비교 화면의 방향을 그대로 둔다(2026-12-06) — 세로로 돌렸다 닫으면 가로로 보던 비교가 다시 그려졌다.
   * 코치 화면(대화 · 설정 · 시작)이 위에 있는 동안은 그 밑 화면의 주소로 방향을 정한다
   */
  const stack = useDockStack();
  const underCoach = [...stack].reverse().find((r) => !r.name.startsWith('coach-'));
  const coachOnCompare = stack.at(-1)?.name.startsWith('coach-') === true && underCoach?.name === 'pitch/compare';
  const lockPath = coachOnCompare ? '/pitch/compare' : path;
  const previousPath = useRef(lockPath);
  useEffect(() => {
    const { DEFAULT, PORTRAIT_UP } = ScreenOrientation.OrientationLock;
    const lock = lockPath === '/pitch/compare' ? DEFAULT : PORTRAIT_UP;
    const leavingCompare = previousPath.current === '/pitch/compare' && lockPath !== '/pitch/compare';
    previousPath.current = lockPath;
    const apply = () => { void ScreenOrientation.lockAsync(lock).catch(() => undefined); };
    // Rotating the window during an iOS stack transition can strand its outgoing snapshot.
    /*
     * 이미 세로로 보고 있었으면 돌 일이 없으니 기다리지 않고 바로 잠근다(2026-12-07 R3) — 넘김이 끝난 뒤에 잠그면 iOS 가 방향을 다시 맞추는 동안
     * 막 돌아온 하단바의 누름이 몇 번 사라졌다(시뮬레이터: 뒤로 0.75초 뒤 잠금 → 그 뒤 탭 누름이 앱에 닿지 않음). 가로였으면 예전처럼 넘김 뒤에 돌린다
     */
    const { width, height } = Dimensions.get('window');
    if (Platform.OS === 'ios' && leavingCompare && width > height) return whenStill(apply);
    apply();
  }, [lockPath]);
  useAppUpdateOnReturn();
  useEffect(() => {
    if (path !== '/') {
      /* 시작 화면은 인트로가 테마 · 로고 칸을 맞춘 뒤 걷는다(인트로가 없을 때만 여기서) — 목적지 화면은 인트로가 걷히면 그대로 보인다 */
      void hideSplashUnlessIntro();
    }
  }, [path]);
  /* 자판 · 동작 시트 · 날짜 바퀴 같은 기기 UI 도 설정 테마를 따른다(다크를 골랐는데 기기가 라이트면 자판이 하얗게 떴다). '자동'이면 기기 그대로 */
  const pick = usePrefs().theme;
  useEffect(() => {
    Appearance.setColorScheme(pick === 'system' ? 'unspecified' : pick === 'light' ? 'light' : 'dark');
    /* 다음 시작 화면도 이 테마로. 처음 읽기 전의 기본값(자동)은 넘기지 않는다 — 읽은 값이 오면 이 효과가 다시 돈다.
       예전엔 라이트 · 네이비를 잇달아 넘겨 시작 그림이 켤 때마다 흰색 · 네이비로 번갈았다(2026-10-23 김민 폰) */
    /* 옛 앱(부품에 이 기능이 없음)은 건너뛴다 */
    void prefsReady.then(() => {
      if (currentPrefs().theme === pick) BullpenNative.setLaunchStyle?.(pick);
    });
  }, [pick]);
  return (
    /* 밀어서 하기(shell/swipe-row.tsx) 같은 손가락 동작 부품은 이 뿌리 안에서만 돈다 */
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* 상태바 글자색 — 설정 테마를 따른다(기기 밝기가 아니라) */}
      <StatusBar style={theme === 'light' ? 'dark' : 'light'} />
      {/* 화면 넘김 알림 — 무거운 일(돌아온 탭 새로 받기 · 그날 창 영상)을 움직임이 끝난 뒤에 하게 적어 둔다(shell/transition.ts) */}
      {/* screenLayout — 코치가 연 화면에만 작은 코치를 그 화면 안에 얹는다(COACH-V2-1216). 창(modal)은 뿌리 위에 떠서 밖에서 얹으면 가려진다 */}
      <SessionGate publicInvitation={path === '/intake'}><Stack
        screenLayout={({ children, route }) => <CoachPeekHost route={route.name} params={route.params}>{children}</CoachPeekHost>}
        screenOptions={{ headerShown: false, statusBarStyle: theme === 'light' ? 'dark' : 'light' }}
        screenListeners={{
          transitionStart: (e) => {
            noteNav();
            if (e.target) noteTransition(e.target, 'start', e.data.closing);
          },
          transitionEnd: (e) => e.target && noteTransition(e.target, 'end', e.data.closing),
          /* 뒤로 쓸다 그만둠 — 그 화면은 그대로 위에 있다(끝 알림도 오지만 먼저 풀어 둔다) */
          gestureCancel: (e) => e.target && noteTransition(e.target, 'cancel'),
        }}
      >
        <Stack.Screen name="intake" options={{ gestureEnabled: false, animation: 'none' }} />
        {/* 구속 측정 — 웹은 멀리서 튀어나오는 zoom 전환. 앱은 옅어지며 들어온다(홈 쓸기의 검은 판 위로 이어짐) */}
        <Stack.Screen name="velocity" options={{ animation: 'fade', animationDuration: 220 }} />
        {/* 내 영상 — 홈 쓸기의 판이 화면을 덮은 뒤 옅게 바뀐다(위 막대 단추도 같은 길) */}
        <Stack.Screen name="my-videos/index" options={{ animation: 'fade', animationDuration: 220 }} />
        {/* 영상 추가 — 끌어내려 닫기 = 초안 남기고 나가기(화면이 준비 · 저장 중엔 막는다, my-videos/new.tsx). 추가 방법은 내용만큼 올라오는 시트 */}
        <Stack.Screen name="my-videos/new" options={{ presentation: 'modal' }} />
        <Stack.Screen
          name="my-videos/add"
          options={{ presentation: 'formSheet', sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true, sheetCornerRadius: 28 }}
        />
        {/* 그날 화면 — 웹 휴대폰처럼 아래에서 올라오는 창(끌어내려 닫기) */}
        {/* 커뮤니티 — 토스 '증권'처럼 옅어지며 들어오고 하단바가 커뮤니티 것으로 바뀐다(community/index.tsx · tab-bar.tsx enter) */}
        <Stack.Screen name="community/index" options={{ animation: 'none' }} />
        {/* 투구 기록 입력 — 화면 가운데 뜨는 카드, 뒤는 흐리게(2026-12-04 김민). 홈 · 기록 탭에서 바로 여는 입력도 같은 틀, 그날 화면은 창 그대로 */}
        <Stack.Screen name="pitch/[date]" options={({ route }) => (isDirectPitchEntry(route.params) ? ENTRY_CARD : { presentation: 'modal' })} />
        <Stack.Screen name="pitch/compare" options={{ orientation: 'default' }} />
        <Stack.Screen name="pitch/edit" options={ENTRY_CARD} />
        <Stack.Screen name="checkin" options={ENTRY_CARD} />
        {/* 지난 영상 가져오기 — 내용만큼만 올라오는 아래 시트(2026-10-20 김민: 큰 창에 영상 고르기 단추 하나만 떠 있었다). 묶음이 늘면 같이 자란다 */}
        <Stack.Screen
          name="pitch/import"
          options={{ presentation: 'formSheet', sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true, sheetCornerRadius: 28 }}
        />
        <Stack.Screen name="nutrition/add" options={{ presentation: 'modal' }} />
        {/* 설정 · 내 정보 — 웹처럼 창으로(더보기 폴더 위에 뜨고 닫으면 폴더가 그대로) */}
        <Stack.Screen name="settings" options={{ presentation: 'modal' }} />
        <Stack.Screen name="coach-chat" options={COACH_CHAT} />
        <Stack.Screen name="coach-chats" options={{ presentation: 'modal' }} />
        <Stack.Screen name="coach-settings" options={{ presentation: 'modal' }} />
        <Stack.Screen name="coach-notify" options={{ presentation: 'modal' }} />
        <Stack.Screen name="coach-memory" options={{ presentation: 'modal' }} />
        <Stack.Screen name="profile" options={{ presentation: 'modal' }} />
        {/* 더보기 — 뒤를 덮는 막 + 가운데 유리 폴더(웹 휴대폰 폴더와 같다) */}
        <Stack.Screen name="more" options={{ presentation: 'transparentModal', animation: 'none' }} />
        {/* 알림 종의 오늘 할 일 — 내용만큼만 올라오는 아래 시트(웹 휴대폰 종 시트와 같다) */}
        <Stack.Screen
          name="notice"
          options={{ presentation: 'formSheet', sheetAllowedDetents: [0.9, 1], sheetGrabberVisible: true, sheetCornerRadius: 28 }}
        />
        {/* 기록 탭 › 운동 상세(2026-12-17) — 날짜 기록 · 통계 위로 올라오는 시트. 닫으면 기록 탭의 날짜 · 스크롤이 그대로 */}
        <Stack.Screen
          name="records/exercise"
          options={{ presentation: 'formSheet', sheetAllowedDetents: [0.92, 1], sheetGrabberVisible: true, sheetCornerRadius: 28 }}
        />
        {/* 공간 고르개(팀 · 레슨장, 계약 8-4) — 내용만큼 올라오는 아래 시트 */}
        <Stack.Screen
          name="org/pick"
          options={{ presentation: 'formSheet', sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true, sheetCornerRadius: 28 }}
        />
      </Stack></SessionGate>
      {/*
        AI 코치 하단 버튼(2026-12-06) — 쌓인 화면 위에 한 번만 붙어 화면이 바뀌어도 이어진다. 하단바가 있는 탭에서는 하단바 위 S, 하단바 없는 상세
        화면에서는 하단바 유리가 접힌 동그라미. 창(modal · sheet)은 iOS 가 이 위에 띄우고, 그때는 버튼도 숨는다(coach/dock-model.ts)
      */}
      <CoachDock />
      {/* 김강단 시작 알림을 눌러 온 화면의 띠(2026-12-11 감사 10, coach/kang-banner.tsx) */}
      <KangBanner />
      {/* '저장했어요' 같은 잠깐 알림(웹 Toaster) — 쌓인 화면 위, 시계 밑 */}
      {/* 창(modal · formSheet) 위에서도 보이게 — 뿌리 뷰 안에 두면 iOS 창이 덮어, 창 안의 저장 실패 · 잠김 안내가 안 보여 '안 눌린다'로 보였다 */}
      <FullWindowOverlay>
        <Toaster />
      </FullWindowOverlay>
      {/* 시작 연출 — 로고 → SINKER, 2026-10-27 승인 2.20초(shell/intro-timeline.ts). 사이트가 늦으면 index.tsx 의 첫 불러오기 판이 이어 받는다 */}
      <Intro />
    </GestureHandlerRootView>
  );
}
