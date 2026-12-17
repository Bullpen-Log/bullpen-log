import { ensureSim, simOffsetMs } from '@/lib/clock-server';
import { SimClockSync } from '@/components/sim-clock-sync';
import type { Metadata, Viewport } from 'next';
import { MorphOverlay, SinkerIntro } from '@/components/shell-morph';
import { DUGOUT_METADATA } from '@/lib/brand-metadata';
import { SITE_URL } from '@/lib/site-url';
import { Bebas_Neue } from 'next/font/google';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import { PREFS_INIT_SCRIPT } from '@/lib/device-prefs';
import { APP_INIT_SCRIPT } from '@/lib/native-app';
import { TIME_ZONE_INIT_SCRIPT } from '@/lib/time-zone';
import { PressFeedback } from '@/components/press-feedback';
import { HapticFeedback } from '@/components/haptic-feedback';
import { AppConfirmHost } from '@/components/app-confirm';
import { Toaster } from '@/components/toast';
import { ViewportVars } from '@/components/viewport-vars';
import { NavMotion } from '@/components/nav-motion';
import { Suspense } from 'react';
import './globals.css';

/**
 * 숫자 전용 서체.
 *
 * 구속·투구수·부하 지수처럼 크게 보여주는 숫자에만 쓴다. 한글을 지원하지
 * 않으므로 제목에는 쓸 수 없다 — 예전에는 display 로 지정해 두고 정작 한글
 * 제목은 본문과 같은 서체로 나왔다.
 */
const bebas = Bebas_Neue({
  variable: '--font-bebas',
  subsets: ['latin'],
  weight: '400',
});

export const metadata: Metadata = {
  /* 이름만 — 공유 미리보기 · 앱 전환 화면에 '…트레이닝 & 기록 플랫폼'이 붙어 웹사이트 같았다(2026-10-04). 소개는 description */
  metadataBase: new URL(SITE_URL),
  title: '덕아웃',
  openGraph: {
    siteName: '덕아웃',
    type: 'website',
    locale: 'ko_KR',
    title: '덕아웃 — 야구인의 커뮤니티',
    description:
      '글러브 사고팔기, 팀 소식, 레슨과 연습장 예약까지. 로그인 없이 둘러보고, 기록은 싱커에서.',
  },
  description: '투수를 위한 투구 기록 · 영상, 몸 상태에 맞춘 트레이닝, 투구 역학 자료.',
  /*
   * 아이폰 홈 화면에 앱으로 추가했을 때의 이름과 상태바 (app/manifest.ts 와 함께).
   *
   * 상태바는 기본형(불투명)이다. 투명형(black-translucent)은 화면을 상태바
   * 밑까지 끌어올리는데, 앱 틀(components/app-shell.tsx)은 위쪽 노치 여백을
   * 따로 비우지 않아 제목이 시계·배터리 밑으로 들어간다. 운동 화면은 여백을
   * 스스로 비우지만(app/(session)), 앱 전체는 아니다.
   */
  ...DUGOUT_METADATA,
};

/*
 * 주소창·상태바 색을 화면 바탕색에 맞춘다 (app/globals.css 의 --color-page).
 * 앱으로 열었을 때 위쪽 띠가 파랗거나 하얗게 따로 놀지 않게 한다.
 *
 * 여기 값은 처음 한 번의 짐작(폰의 밝기 설정)이다. 테마 스크립트(lib/theme.ts)가 첫 페인트 전에
 * 고른 테마의 바탕색 하나로 바꾸고, 테마를 바꿀 때마다 다시 칠한다(2026-10-03 — 예전엔 폰 설정만
 * 따라서 앱을 라이트로 둔 채 폰이 다크면 띠만 검었다).
 *
 * 운동 화면은 자기 viewport(노치까지 쓰기 등)를 따로 내는데, Next.js 가 칸별로
 * 합치므로 이 색은 거기서도 그대로 산다.
 *
 * 화면 끝(시계 · 홈 막대 자리)까지 쓴다(viewportFit cover, 2026-09-30). 아이폰 앱은 화면 끝까지
 * 그리고(mobile/capacitor.config.json 의 contentInset 'never'), 이걸 켜야 env(safe-area-inset-*)
 * 값이 살아나 앱 틀이 시계 쪽을 막대 색으로 채울 수 있다(components/app-shell.tsx MobileTopBar).
 * 예전에는 시계 쪽이 비어 스크롤하면 그 틈으로 내용이 지나가 보였다. 사파리의 세로 화면은 위쪽
 * 값이 0 이라 그대로고, 아래쪽은 주소창이 접혔을 때 홈 막대만큼 하단 탭이 올라간다.
 */
export const viewport: Viewport = {
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f2f2f7' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
};

/*
 * 시험 계정(User.simDate)이면 브라우저의 Date 를 그 날짜로 통째로 옮긴다(시각 차이만큼, lib/clock.ts) — 다른 계정은 0 이라 아무것도 안 한다.
 * 차이는 window.__bpSimOffset 에 두고 매번 읽는다 — '다음날로'를 한 뒤 페이지를 다시 열지 않아도(당겨서 새로고침 · 화면 이동)
 * components/sim-clock-sync.tsx 가 새 차이로 바꾼다. 예전엔 처음 연 때의 차이를 박아 두어, 서버는 8/2 인데 체크인은 8/1 에 머물렀다.
 */
const simClockScript = (offsetMs: number) =>
  `(function(o){window.__bpSimOffset=o;var R=Date;var n=function(){return R.now()+window.__bpSimOffset};function D(){var a=arguments;if(!(this instanceof D))return new R(n()).toString();return a.length?new (Function.prototype.bind.apply(R,[null].concat([].slice.call(a))))():new R(n());}D.prototype=R.prototype;D.now=n;D.UTC=R.UTC;D.parse=R.parse;window.Date=D;})(${offsetMs})`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await ensureSim();
  const simOffset = simOffsetMs();
  return (
    // data-theme 은 아래 스크립트가 브라우저에서 붙인다. 서버가 그린 것과
    // 달라지는 게 정상이므로 그 경고만 끈다.
    <html lang="ko" className={`${bebas.variable} h-full`} suppressHydrationWarning>
      <head>
        {/*
         * 첫 페인트 전에 테마를 칠해 밝은 화면이 번쩍이지 않게 한다 — <head> 맨 앞.
         *
         * 예전에는 next/script(beforeInteractive)로 넣었다. 그런데 App Router 에서 그것은
         * 코드를 줄 세워 두기만 하고(self.__next_s.push), 실제로는 Next 의 스크립트가 받아진
         * 뒤에야 돌린다. 재 보니 HTML 을 다 읽은 뒤(DOMContentLoaded)에도 테마가 없었고
         * 그다음에야 어두워졌다 — 다크 모드를 쓰면 들어올 때마다 흰 화면이 한 번 번쩍였고,
         * 처음 접속한 날은 그 순간 체크인 창이 같이 떠서 창이 깜빡이는 것처럼 보였다.
         *
         * 평범한 <script> 는 HTML 을 읽는 그 자리에서 곧바로 돈다. 이 레이아웃은 서버
         * 컴포넌트이고 화면에서 다시 만들어지지 않으므로(붙기만 한다) 리액트가 스크립트를
         * 새로 그릴 때 내는 경고도 나지 않는다.
         */}
        {simOffset !== 0 && (
          <script dangerouslySetInnerHTML={{ __html: simClockScript(simOffset) }} />
        )}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: PREFS_INIT_SCRIPT }} />
        {/* 기기 시간대를 서버에(쿠키 bp-tz, lib/time-zone.ts) — 날짜 · 하루 넘어감은 기기 기준(2026-10-28 김민 Q10) */}
        <script dangerouslySetInnerHTML={{ __html: TIME_ZONE_INIT_SCRIPT }} />
        {/*
         * 아이폰 앱 안에서만 — 앱 표시(data-app) · 상태바 글자색 · 로딩 화면 걷기(lib/native-app.ts).
         * 테마 스크립트 뒤라야 고른 테마(data-theme)를 보고 상태바 색을 맞춘다.
         */}
        <script dangerouslySetInnerHTML={{ __html: APP_INIT_SCRIPT }} />
        {/*
         * Pretendard — 본문과 제목을 함께 맡는다.
         *
         * 한글 글꼴은 통째로 받으면 2MB가 넘는다. 글자 조각을 92개로 나눠 두고
         * 브라우저가 화면에 실제로 쓰이는 조각만 받아가는 방식(unicode-range)을
         * 쓴다. 한 조각이 34KB라, 보통 한 화면에 몇 개만 내려온다.
         *
         * next/font 로는 이 방식을 다룰 수 없어(파일이 여럿이고 범위가 나뉜다)
         * 평범한 스타일시트로 넣는다. font-display: swap 이라 글꼴을 기다리며
         * 화면이 비는 일은 없다.
         */}
        <link rel="stylesheet" href="/fonts/pretendard/pretendard.css" />
      </head>
      <body className="min-h-full font-sans">
        {/* 덕아웃 → 싱커 시작 판 — 두 틀이 바뀌어도 남도록 뿌리에(components/shell-morph.tsx) */}
        <SinkerIntro />
        {/* 싱커 → 덕아웃 가운데 로고 — 틀이 바뀐 뒤에도 남아 덕아웃 로고 자리로 날아가 앉도록 뿌리에 */}
        <MorphOverlay />
        {children}
        {/* 손가락으로 누른 것을 옅게 — 아이폰 단추처럼(globals.css '손가락으로 눌렀을 때') */}
        <PressFeedback />
        {/* 고르면 손에 '톡' — 고르개 · 스위치 · 칩(components/haptic-feedback.tsx) */}
        <HapticFeedback />
        {/* '저장했어요' 같은 잠깐 뜨는 알림 — 어디서든 toast('…')(components/toast.tsx) */}
        <Toaster />
        <AppConfirmHost />
        {/* 자판 높이를 --kb · --vvh 로 — 아이폰은 자판이 올라와도 화면 높이가 그대로라 바닥 단추가 숨었다 */}
        <ViewportVars />
        {/* 화면 이동 방향(들어가기 · 뒤로) · 지나온 화면 — 앱처럼 밀려 들어오고 나간다(components/nav-motion.tsx) */}
        <Suspense fallback={null}>
          <NavMotion />
        </Suspense>
        {/* 시험 계정이면 '다음날로'를 페이지를 다시 열지 않아도 받는다(components/sim-clock-sync.tsx) */}
        {simOffset !== 0 && <SimClockSync offset={simOffset} />}
      </body>
    </html>
  );
}
