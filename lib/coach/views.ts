import { capabilityOfPath, type Capability } from '@/lib/release-access';
import { DEFAULT_COACH_LOCALE, isCoachLocale, type CoachLocale } from '@/lib/coach/locale';

/**
 * 코치가 열 수 있는 화면 표(COACH-V2-1216 3단계) — 순수 파일. 앱(native/src/coach/view-nav.ts)과 서버가 같은 표를 쓴다.
 * 주소는 여기서만 만든다: 모델은 화면 이름(id)과 날 · 이름만 말하고, 기록 번호는 서버가 그 사람 것에서 찾아 넣는다. 표에 없는 주소 · 모르는 칸은 만들지 않는다.
 * target 'record' 는 그 기록이 실제로 그려진 뒤에만 '보였다'로 친다(앱이 알린다), 'screen' 은 그 화면이 맨 위에 선 것까지만 안다.
 * 쓸 수 있나는 앱과 같은 판정(capabilityOfPath → decideAccess)으로 — 표에 따로 적지 않는다.
 */
export const VIEW_IDS = [
  'pitch', 'workout_day', 'armcare_day', 'drill_day', 'calendar', 'exercise', 'drill', 'report', 'stats', 'analysis_pitch', 'analysis_training',
  'compare', 'my_videos', 'library_training', 'library_mechanics', 'library_warmup', 'armcare_area', 'training_guides',
  'workout_now', 'team_event', 'coach_settings', 'coach_notify', 'coach_memory', 'app_settings', 'notifications', 'support', 'profile',
] as const;
export type ViewId = (typeof VIEW_IDS)[number];
export type ViewParams = { date?: string; id?: string; /** 팀 일정만 — 조직 · 그 조직 안 내 회원 번호 */ org?: string; member?: string };
type Need = 'none' | 'day' | 'record' | 'named' | 'report' | 'running' | 'team';
type Def = {
  need: Need;
  target: 'record' | 'screen';
  /** expo-router 화면 파일 이름 — 맨 위에 섰는지 견준다 */
  route: string;
  href: (p: ViewParams) => string;
  label: Record<CoachLocale, string>;
  /** 사용자가 부르는 다른 이름 */
  alias: Record<CoachLocale, readonly string[]>;
};

const enc = encodeURIComponent;
export const VIEWS: Readonly<Record<ViewId, Def>> = {
  pitch: { need: 'record', target: 'record', route: 'pitch/[date]', href: (p) => `/pitch/${p.date}?focusLog=${enc(p.id ?? '')}`, label: { ko: '투구 기록', en: 'Pitching log', ja: '投球記録' }, alias: { ko: ['불펜 기록', '피칭 기록'], en: ['bullpen log', 'throwing log'], ja: ['ブルペンの記録'] } },
  workout_day: { need: 'day', target: 'record', route: 'training/day/[date]', href: (p) => `/training/day/${p.date}`, label: { ko: '운동 기록', en: 'Workout record', ja: 'トレーニング記録' }, alias: { ko: ['웨이트 기록'], en: ['lifting record'], ja: ['筋トレの記録'] } },
  armcare_day: { need: 'day', target: 'record', route: 'training/day/[date]', href: (p) => `/training/day/${p.date}?kind=armcare`, label: { ko: '암케어 기록', en: 'Arm care record', ja: 'アームケア記録' }, alias: { ko: ['팔 관리 기록'], en: ['arm care log'], ja: ['腕のケアの記録'] } },
  drill_day: { need: 'day', target: 'record', route: 'training/day/[date]', href: (p) => `/training/day/${p.date}?kind=drill`, label: { ko: '드릴 기록', en: 'Drill record', ja: 'ドリル記録' }, alias: { ko: ['메커니즘 드릴 기록'], en: ['mechanics drill record'], ja: ['メカニクスドリルの記録'] } },
  calendar: { need: 'none', target: 'screen', route: 'calendar', href: () => '/calendar', label: { ko: '달력', en: 'Calendar', ja: 'カレンダー' }, alias: { ko: ['캘린더', '일정'], en: ['schedule'], ja: ['予定表'] } },
  exercise: { need: 'named', target: 'record', route: 'library/exercise/[id]', href: (p) => `/library/exercise/${enc(p.id ?? '')}`, label: { ko: '운동 설명', en: 'Exercise guide', ja: '種目の説明' }, alias: { ko: ['운동 영상'], en: ['exercise video'], ja: ['種目の動画'] } },
  drill: { need: 'named', target: 'record', route: 'library/drill/[id]', href: (p) => `/library/drill/${enc(p.id ?? '')}`, label: { ko: '드릴 설명', en: 'Drill guide', ja: 'ドリルの説明' }, alias: { ko: ['드릴 영상'], en: ['drill video'], ja: ['ドリルの動画'] } },
  report: { need: 'report', target: 'record', route: 'lab/[id]', href: (p) => `/lab/${enc(p.id ?? '')}`, label: { ko: '3D 리포트', en: '3D report', ja: '3Dレポート' }, alias: { ko: ['동작 분석 결과', '3D 분석 결과'], en: ['motion analysis report'], ja: ['動作分析の結果'] } },
  stats: { need: 'none', target: 'screen', route: 'index', href: () => '/records?view=stats', label: { ko: '기록 통계', en: 'Record stats', ja: '記録の統計' }, alias: { ko: ['통계'], en: ['stats', 'statistics'], ja: ['統計'] } },
  analysis_pitch: { need: 'none', target: 'screen', route: 'analysis', href: () => '/analysis?view=pitch', label: { ko: '투구 분석', en: 'Pitching analysis', ja: '投球分析' }, alias: { ko: ['부하 분석'], en: ['throwing load'], ja: ['投球の負荷'] } },
  analysis_training: { need: 'none', target: 'screen', route: 'analysis', href: () => '/analysis?view=training', label: { ko: '트레이닝 분석', en: 'Training analysis', ja: 'トレーニング分析' }, alias: { ko: ['운동 분석'], en: ['workout analysis'], ja: ['運動の分析'] } },
  compare: { need: 'none', target: 'screen', route: 'pitch/compare', href: () => '/pitch/compare?src=pitch', label: { ko: '영상 비교', en: 'Video comparison', ja: '動画比較' }, alias: { ko: ['비교 영상'], en: ['compare videos'], ja: ['映像の比較'] } },
  my_videos: { need: 'none', target: 'screen', route: 'my-videos/index', href: () => '/my-videos', label: { ko: '내 영상', en: 'My videos', ja: 'マイ動画' }, alias: { ko: ['투구 영상'], en: ['my clips'], ja: ['自分の動画'] } },
  library_training: { need: 'none', target: 'screen', route: 'library/training', href: () => '/library/training', label: { ko: '운동 라이브러리', en: 'Exercise library', ja: '種目ライブラリ' }, alias: { ko: ['운동 목록'], en: ['exercise list'], ja: ['種目一覧'] } },
  library_mechanics: { need: 'none', target: 'screen', route: 'library/mechanics', href: () => '/library/mechanics', label: { ko: '드릴 라이브러리', en: 'Drill library', ja: 'ドリルライブラリ' }, alias: { ko: ['드릴 목록'], en: ['drill list'], ja: ['ドリル一覧'] } },
  library_warmup: { need: 'none', target: 'screen', route: 'library/warmup/index', href: () => '/library/warmup', label: { ko: '워밍업', en: 'Warm-ups', ja: 'ウォームアップ' }, alias: { ko: ['준비 운동'], en: ['warmup'], ja: ['準備運動'] } },
  armcare_area: { need: 'none', target: 'screen', route: 'training-armcare', href: () => '/training-armcare?tab=guide', label: { ko: '부위별 보강', en: 'Arm care by area', ja: '部位別の補強' }, alias: { ko: ['부위별 암케어'], en: ['arm care areas'], ja: ['部位別アームケア'] } },
  training_guides: { need: 'none', target: 'screen', route: 'training/guides', href: () => '/training/guides', label: { ko: '운동 가이드', en: 'Training guides', ja: 'トレーニングガイド' }, alias: { ko: ['가이드 관리'], en: ['guide list'], ja: ['ガイド一覧'] } },
  workout_now: { need: 'running', target: 'screen', route: 'workout', href: () => '/workout', label: { ko: '하던 운동', en: 'Current workout', ja: '進行中のトレーニング' }, alias: { ko: ['운동 화면', '진행 중인 운동'], en: ['workout in progress'], ja: ['今のトレーニング'] } },
  team_event: { need: 'team', target: 'screen', route: 'org/my-event', href: (p) => `/org/my-event?org=${enc(p.org ?? '')}&id=${enc(p.id ?? '')}&member=${enc(p.member ?? '')}`, label: { ko: '팀 일정', en: 'Team event', ja: 'チームの予定' }, alias: { ko: ['팀 훈련', '레슨 일정'], en: ['team practice'], ja: ['チーム練習'] } },
  coach_settings: { need: 'none', target: 'screen', route: 'coach-settings', href: () => '/coach-settings', label: { ko: '코치 설정', en: 'Coach settings', ja: 'コーチ設定' }, alias: { ko: ['말투 설정', 'AI 설정'], en: ['AI settings'], ja: ['AI設定'] } },
  coach_notify: { need: 'none', target: 'screen', route: 'coach-notify', href: () => '/coach-notify', label: { ko: '코치 알림 설정', en: 'Coach notifications', ja: 'コーチ通知の設定' }, alias: { ko: ['선제 알림', '코치에게 맡기기', '맡긴 일', '코치에게 맡긴 일', '불펜 비교 알림 설정', '운동 조정 제안 설정'], en: ['coach alerts', 'coach check-ins', 'delegated checks'], ja: ['コーチからの通知', 'コーチに任せる', '任せた確認'] } },
  coach_memory: { need: 'none', target: 'screen', route: 'coach-memory', href: () => '/coach-memory', label: { ko: '코치가 기억하는 것', en: 'What your coach remembers', ja: 'コーチが覚えていること' }, alias: { ko: ['나에 대한 기억', '코치 기억'], en: ['coach memory'], ja: ['コーチの記憶'] } },
  app_settings: { need: 'none', target: 'screen', route: 'settings', href: () => '/settings', label: { ko: '앱 설정', en: 'App settings', ja: 'アプリ設定' }, alias: { ko: ['설정', '설정 화면'], en: ['settings'], ja: ['設定'] } },
  notifications: { need: 'none', target: 'screen', route: 'notice', href: () => '/notice', label: { ko: '알림', en: 'Notifications', ja: 'お知らせ' }, alias: { ko: ['알림함'], en: ['inbox'], ja: ['通知一覧'] } },
  support: { need: 'none', target: 'screen', route: 'support/index', href: () => '/support', label: { ko: '고객센터', en: 'Support', ja: 'サポート' }, alias: { ko: ['문의'], en: ['help center'], ja: ['お問い合わせ'] } },
  profile: { need: 'none', target: 'screen', route: 'profile', href: () => '/profile', label: { ko: '내 정보', en: 'My profile', ja: 'プロフィール' }, alias: { ko: ['프로필'], en: ['profile'], ja: ['マイ情報'] } },
};

export const isViewId = (v: unknown): v is ViewId => typeof v === 'string' && (VIEW_IDS as readonly string[]).includes(v);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const realDay = (d: unknown): d is string => typeof d === 'string' && DAY.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

/** 화면 + 칸 → 앱 주소. 필요한 칸이 없거나 모양이 틀리면 null(짐작으로 열지 않는다) */
export function viewHref(view: unknown, params: ViewParams = {}): string | null {
  if (!isViewId(view)) return null;
  const d = VIEWS[view];
  const okDay = (() => {
    try {
      return realDay(params.date);
    } catch {
      return false;
    }
  })();
  const okId = typeof params.id === 'string' && ID.test(params.id);
  if (d.need === 'record' && !(okDay && okId)) return null;
  if (d.need === 'day' && !okDay) return null;
  if ((d.need === 'named' || d.need === 'report' || d.need === 'team') && !okId) return null;
  if (d.need === 'team' && ![params.org, params.member].every((x) => typeof x === 'string' && ID.test(x))) return null;
  return d.href(params);
}

/** 그 화면의 기능 — 앱 · 서버가 같은 표로 판정한다(칸 모양은 시험용 빈 값으로) */
export const viewCapability = (view: ViewId): Capability => capabilityOfPath(VIEWS[view].href({ date: '2026-01-01', id: 'x' }), 'native').capability;

export const viewLabel = (view: ViewId, locale: unknown): string => VIEWS[view].label[isCoachLocale(locale) ? locale : DEFAULT_COACH_LOCALE];

/** 저장된 · 받은 칸을 다시 거른다 — 모르는 칸은 버린다 */
export function readViewOpen(raw: unknown): { kind: 'view'; view: ViewId; params: ViewParams } | { kind: 'back' } | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.kind === 'back') return { kind: 'back' };
  if (o.kind !== 'view' || !isViewId(o.view)) return null;
  const p = (o.params && typeof o.params === 'object' ? o.params : {}) as Record<string, unknown>;
  const params: ViewParams = { ...(typeof p.date === 'string' ? { date: p.date } : {}), ...(typeof p.id === 'string' ? { id: p.id } : {}), ...(typeof p.org === 'string' ? { org: p.org } : {}), ...(typeof p.member === 'string' ? { member: p.member } : {}) };
  return viewHref(o.view, params) ? { kind: 'view', view: o.view, params } : null;
}
