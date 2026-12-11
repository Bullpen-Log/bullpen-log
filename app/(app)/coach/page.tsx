import { headers } from 'next/headers';
import { linkedReviewWeek } from '@/lib/coach/review';
import { appNow } from '@/lib/clock';
import { expoLevel } from '@/lib/app-env';
import { requireUser } from '@/lib/dal';
import { toDateKey } from '@/lib/pitch-stats';
import { PageHeading } from '@/components/ui';
import { BackLink } from '@/components/back-link';
import { AnalysisView } from '@/app/(app)/today/analysis-view';
import { loadPitchHistory, readDateParam } from '@/app/(app)/today/history';
import { readCoachView } from './tabs';
import { AnalysisBody } from './analysis-body';
import { OpenNative } from '@/app/(session)/velocity/open-native';
import { coachPaid } from '@/lib/coach-access';
import { CoachIntro } from './coach-intro';
import { CoachWeekCard } from './week-card';

/**
 * 분석 · 그래프 — 홈의 '분석 · 그래프 더 보기'(2026-10-05 홈 정리).
 *
 * 한동안 분석은 홈 캘린더 밑에 늘 떠 있었다(그 전에는 이 주소의 '분석' 탭). 사용자: "주구절절 작은 글씨로 잡다한
 * 정보가 많아서 읽어볼지 모르겠다 · 너무 길어지는 건 싫다" → 홈에는 달라진 것만 문장으로(하이라이트) 남기고,
 * 분석 칸(투구 · 트레이닝 — 리포트 칸은 2026-10-07 AI 를 빼며 지웠다)과 그래프는 이 화면으로 옮겼다.
 *
 * 주소: ?view=pitch|training(어느 분석 — 없으면 투구), ?date=YYYY-MM-DD(그날 분석 — 홈 그날 칸의 '그날 분석').
 * 예전 홈 주소(/today?analysis=…)도 여기로 온다.
 *
 * 2026-10-14 사용자: "너무 조잡해 · 중요한 내용만 · 투구에서 분석을 누르면 투구만, 트레이닝에서 누르면 트레이닝만". 그래서
 * 투구 · 트레이닝 고르개를 걷고 주소의 view 하나만 그린다 — 제목 · 돌아갈 곳 · 그래프도 그 칸 것만.
 *
 * 한 번에 다 그려 보낸다(2026-10-06 "화면 전환 중 로딩 화면이 깨진다"). 예전에는 화면 뼈대 → 제목 + 분석 뼈대 →
 * 분석 칸이 뜬 뒤 따로 받아 온 내용으로 세 번 바뀌었다. 이제 기다리는 동안은 같은 모양의 loading.tsx 하나, 다 오면
 * 처음 펼 칸까지 함께 바뀐다.
 */
export default async function CoachPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const view = readCoachView(params.view);
  const user = await requireUser();
  const today = toDateKey(appNow());
  const date = readDateParam(params.date) ?? today;

  /* 코치 탭(유료)의 리뷰 — 아니면 소개만(PC 웹 · 앱 웹뷰 둘 다, docs/designs/ai-coach.md U14). 앱 화면으로 넘기기보다 먼저 — 앱 분석 화면도 막혀 되돌아온다 */
  if (!(await coachPaid(user))) return <CoachIntro />;

  /*
   * 새 아이폰 앱(Expo)이 분석 화면을 아는 판(BullpenNative/5 부터)이면 앱 화면으로 연다(native/src/app/analysis.tsx) — 카드 · 그래프 재료는
   * 같은 곳에서 읽는다(lib/report/analysis-data.ts). 오늘이면 date 를 빼고 넘긴다(앱이 오늘로 연다).
   */
  /*
   * 주간 알림의 '/coach?review=월요일'(2026-12-11) — 새 앱은 껍데기가 가로채 코치 탭에서 연다. 여기까지 온 앱은 그 주소를 모르는 옛 앱이라, 분석 화면으로
   * 넘기지 않고 그 주 리뷰를 이 화면에서 보인다(서버가 이 계정 · 기간을 확인 — 아니면 원래대로 분석으로).
   */
  const linkedWeek = linkedReviewWeek(params.review, today);
  if (expoLevel((await headers()).get('user-agent')) >= 5 && !linkedWeek) {
    return <OpenNative path={`/analysis?view=${view}${date !== today ? `&date=${date}` : ''}`} cover={true} />;
  }

  const h = await loadPitchHistory(user);

  return (
    <div className="stack-page">
      {view === 'training' ? (
        <BackLink href="/training">트레이닝</BackLink>
      ) : (
        <BackLink href="/videos">투구 기록</BackLink>
      )}
      <PageHeading title={view === 'training' ? '트레이닝 분석' : '투구 분석'} />
      {/* 주간 알림이 연 그 주(?review=월요일) — 서버가 이 계정 · 기간을 확인한다(lib/coach/review.ts linkedReviewWeek) */}
      <CoachWeekCard reviewWeek={typeof params.review === 'string' ? params.review : undefined} />
      <AnalysisBody
        today={today}
        initialDate={date}
        tab={view}
        initialView={<AnalysisView user={user} date={date} today={today} tab={view} />}
        earliest={`${h.loadedFrom}-01`}
        logs={h.logs}
        trainingByDay={h.training}
        nutritionByDay={h.nutritionByDay}
        checkinByDay={h.checkinByDay}
        weightByDay={h.weightByDay}
      />
    </div>
  );
}
