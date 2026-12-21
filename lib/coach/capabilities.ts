import { decideAccess, type Capability, type ReleaseStage } from '@/lib/release-access';
import type { CoachLocale } from '@/lib/coach/locale';
import type { ViewId } from '@/lib/coach/views';

/**
 * 코치 기능 표(COACH-V2-1216 2절) — 앱 화면마다 코치가 무엇을 할 수 있나. 순수 파일. 시험(scripts/coach-v2-matrix-selftest.mts)이 앱 화면 파일 ·
 * 도구 정의 · 화면 표와 견줘 새 화면 · 깨진 링크 · 겹치는 이름 · 주인 없는 줄 · 확인 없는 쓰기를 찾는다.
 * status: act 카드로 바꿀 수 있음 · read 읽고 열기만 · screen 그 화면에서 직접(열기만) · blocked 일부러 막음 · none 아직 없음.
 * '할 수 있는 일'을 물으면 이 표에서 지금 이 사람 · 이 앱 판에 열린 것만 말한다(lib/coach/record-tools.ts list_abilities).
 */
export type FeatureStatus = 'act' | 'read' | 'screen' | 'blocked' | 'none';
export type Feature = {
  id: string;
  name: Record<CoachLocale, string>;
  alias: Record<CoachLocale, readonly string[]>;
  status: FeatureStatus;
  cap: Capability;
  /** 코치 도구 — 읽기 · 쓰기(카드) */
  reads: readonly string[];
  writes: readonly string[];
  views: readonly ViewId[];
  /** 앱이 알려야 하는 기능(없으면 모든 판) */
  needs?: 'view' | 'receipt' | 'memory' | 'rules';
  /** 되돌리기 */
  undo: boolean;
  /** 누가 실제로 쓰나(서버 파일 · 기기) */
  owner: string;
  /** 사용자에게 보이는 한 줄(모델 글) */
  can: string;
  /** 하지 않는 것과 까닭 */
  limit: string;
};

const f = (x: Feature): Feature => x;
export const FEATURES: readonly Feature[] = [
  f({ id: 'checkin', name: { ko: '체크인', en: 'Check-in', ja: 'チェックイン' }, alias: { ko: ['몸 상태'], en: ['readiness'], ja: ['体調'] }, status: 'screen', cap: 'checkin', reads: ['read_checkins'], writes: ['open_screen'], views: [], undo: false, owner: 'app/actions/checkin.ts', can: '지난 체크인을 읽고(동의했을 때) 체크인 화면을 연다', limit: '몸 상태 값은 사용자가 직접 고른다. 코치가 대신 적지 않는다' }),
  f({ id: 'throw_plan', name: { ko: '오늘 등판 답', en: 'Throwing plan answer', ja: '登板予定の回答' }, alias: { ko: ['던지는 일정'], en: ['outing answer'], ja: ['投げる予定'] }, status: 'act', cap: 'training', reads: [], writes: ['throw_plan', 'undo_change'], views: [], undo: true, owner: 'lib/day-card-ops.ts', can: '오늘 등판 · 불펜 답을 저장하고 그날 안에 되돌리는 카드를 낸다', limit: '오늘 체크인이 있어야 저장된다' }),
  f({ id: 'pitch_log', name: { ko: '투구 기록', en: 'Pitching log', ja: '投球記録' }, alias: { ko: ['불펜 기록', '피칭 기록'], en: ['bullpen log', 'throwing log'], ja: ['ブルペンの記録'] }, status: 'act', cap: 'records', reads: ['read_pitch_logs', 'compare_pitches', 'pitch_totals'], writes: ['draft_pitch_log', 'edit_pitch_log', 'open_view'], views: ['pitch'], needs: 'receipt', undo: true, owner: 'lib/pitch-log-op.ts', can: '기록을 찾아 열고, 앞 기록 · 기간과 견주고, 투구 수 · 종류 · 강도를 고치고 되돌리는 카드를 낸다. 새 기록은 초안을 채워 연다', limit: '날짜 · 메모 · 영상 · 구속 · 삭제는 기록 화면에서 한다. 코치 · 팀이 남긴 기록은 고치지 않는다' }),
  f({ id: 'workout_log', name: { ko: '운동 기록', en: 'Workout record', ja: 'トレーニング記録' }, alias: { ko: ['웨이트 기록'], en: ['lifting record'], ja: ['筋トレの記録'] }, status: 'read', cap: 'training', reads: ['read_workouts'], writes: ['open_view'], views: ['workout_day'], needs: 'view', undo: false, owner: 'app/actions/app-training-parts.ts', can: '지난 운동을 읽고 그날 화면을 연다', limit: '마친 세트는 바꾸지 않는다. 그 화면에서 고친다' }),
  f({ id: 'stats', name: { ko: '통계와 분석', en: 'Stats and analysis', ja: '統計と分析' }, alias: { ko: ['통계', '부하 분석'], en: ['stats', 'statistics', 'analysis'], ja: ['統計', '分析'] }, status: 'read', cap: 'analysis', reads: ['pitch_totals'], writes: ['open_view'], views: ['stats', 'analysis_pitch', 'analysis_training'], needs: 'view', undo: false, owner: 'app/actions/app-analysis.ts', can: '기간 합계를 세어 말하고 통계 · 분석 화면을 연다', limit: '화면의 거르기 · 기간은 그 화면에서 고른다' }),
  f({ id: 'today_workout', name: { ko: '오늘 운동', en: 'Today’s workout', ja: '今日のトレーニング' }, alias: { ko: ['오늘 트레이닝'], en: ['today’s session'], ja: ['今日のメニュー'] }, status: 'act', cap: 'training', reads: ['find_exercises', 'read_today_workout'], writes: ['change_today', 'open_screen', 'open_view', 'undo_change'], views: ['workout_now'], undo: true, owner: 'lib/report/plan-edit-ops.ts', can: '오늘 운동을 가볍게 · 부위 · 종류 · 빼기 · 더하기 · 바꾸기로 고치고 되돌리는 카드를 낸다. 운동 중에는 진행 상황을 읽고 운동 화면에서 남은 운동의 변경을 제안한다', limit: '완료 세트는 바꾸지 않는다. 운동 중에는 운동 화면과 연결된 경우만 승인 후 남은 운동에 적용한다' }),
  f({ id: 'week_plan', name: { ko: '이번 주 계획', en: 'This week’s plan', ja: '今週の計画' }, alias: { ko: ['주간 계획'], en: ['weekly plan'], ja: ['週間計画'] }, status: 'act', cap: 'analysis', reads: [], writes: ['change_week', 'undo_change'], views: [], undo: true, owner: 'lib/coach/adjust-op.ts', can: '이번 주 운동 시간 · 쉬기 · 옮기기 · 바쁜 주 줄이기와 되돌리기 카드를 낸다', limit: '지난 날 · 이미 시작한 날은 못 바꾼다' }),
  f({ id: 'program', name: { ko: '근력 프로그램', en: 'Strength program', ja: '筋力プログラム' }, alias: { ko: ['파워 프로그램'], en: ['power program'], ja: ['パワープログラム'] }, status: 'act', cap: 'training', reads: ['read_program'], writes: ['program_day', 'open_screen', 'undo_change'], views: [], undo: true, owner: 'lib/program/day-ops.ts', can: '진행을 읽고 이번 세션 건너뛰기 · 그만두기와 되돌리기 카드를 낸다', limit: '새 프로그램 고르기 · 시작은 그 화면에서 한다' }),
  f({ id: 'library', name: { ko: '운동 · 드릴 라이브러리', en: 'Exercise and drill library', ja: '種目・ドリルライブラリ' }, alias: { ko: ['운동 설명', '드릴 설명'], en: ['exercise guide', 'drill guide'], ja: ['種目の説明', 'ドリルの説明'] }, status: 'read', cap: 'library', reads: ['read_exercise_info'], writes: ['open_view'], views: ['exercise', 'drill', 'library_training', 'library_mechanics', 'library_warmup', 'training_guides'], needs: 'view', undo: false, owner: 'lib/library-cache.ts', can: '하는 법을 설명하고 그 운동 · 드릴 화면을 연다', limit: '앱에 없는 운동은 열 수 없다' }),
  f({ id: 'armcare', name: { ko: '암케어', en: 'Arm care', ja: 'アームケア' }, alias: { ko: ['팔 관리', '부위별 보강'], en: ['arm care routine'], ja: ['腕のケア'] }, status: 'screen', cap: 'armcare', reads: ['read_armcare'], writes: ['armcare_today', 'open_screen', 'open_view'], views: ['armcare_day', 'armcare_area'], undo: false, owner: 'lib/armcare/routine-op.ts', can: '지난 암케어를 읽고 암케어 화면을 연다', limit: '단계와 장비는 사용자가 그 화면에서 직접 고른다' }),
  f({ id: 'mechanics', name: { ko: '메커니즘 드릴', en: 'Mechanics drills', ja: 'メカニクスドリル' }, alias: { ko: ['메커니즘'], en: ['mechanics'], ja: ['メカニクス'] }, status: 'screen', cap: 'mechanics', reads: ['read_program'], writes: ['open_screen', 'open_view'], views: ['drill_day'], undo: false, owner: 'app/actions/mechanics.ts', can: '처방 진행을 읽고 메커니즘 화면을 연다', limit: '처방 고르기 · 단계 올리기는 그 화면에서 한다' }),
  f({ id: 'calendar', name: { ko: '달력', en: 'Calendar', ja: 'カレンダー' }, alias: { ko: ['캘린더', '일정'], en: ['schedule'], ja: ['予定'] }, status: 'act', cap: 'calendar', reads: ['read_calendar'], writes: ['calendar', 'undo_change', 'open_screen', 'open_view'], views: ['calendar'], undo: true, owner: 'lib/calendar-event-op.ts', can: '내 일정을 더하기 · 바꾸기 · 지우기 카드로 낸다. 매주 같은 일정은 12번까지 한꺼번에 넣고, 하나만 또는 앞으로 모두 바꾸거나 지운다', limit: '팀 · 레슨 일정은 못 바꾼다. 매주가 아닌 되풀이와 끝없는 되풀이는 없다' }),
  f({ id: 'team', name: { ko: '팀 일정', en: 'Team events', ja: 'チームの予定' }, alias: { ko: ['팀 훈련', '레슨 일정'], en: ['team practice'], ja: ['チーム練習'] }, status: 'read', cap: 'org', reads: ['read_calendar'], writes: ['open_view'], views: ['team_event'], needs: 'view', undo: false, owner: 'app/actions/app-team.ts', can: '내가 볼 수 있는 팀 · 레슨 일정을 읽고 그 일정 화면을 연다', limit: '팀 일정은 바꾸지 않고, 다른 회원의 레슨 · 기록은 읽지 않는다' }),
  f({ id: 'report3d', name: { ko: '3D 동작 분석', en: '3D motion analysis', ja: '3D動作分析' }, alias: { ko: ['3D 리포트'], en: ['3D report'], ja: ['3Dレポート'] }, status: 'read', cap: 'pitch3d', reads: ['read_3d_history', 'compare_3d'], writes: ['open_screen', 'open_view'], views: ['report'], needs: 'view', undo: false, owner: 'lib/pitch-lab.ts', can: '최근 판정을 읽고, 계산이 같은 앞 분석과 견주고, 리포트를 연다', limit: '영상을 직접 보지 못한다. 재지 못한 값은 채우지 않는다' }),
  f({ id: 'video_compare', name: { ko: '영상 비교', en: 'Video comparison', ja: '動画比較' }, alias: { ko: ['비교 영상', '내 영상'], en: ['compare videos', 'my videos'], ja: ['映像の比較', 'マイ動画'] }, status: 'screen', cap: 'myVideos', reads: [], writes: ['open_view'], views: ['compare', 'my_videos'], needs: 'view', undo: false, owner: '기기(native/src/compare)', can: '영상 비교 · 내 영상 화면을 연다', limit: '영상은 기기에만 있다. 고르기 · 맞추기 · 자르기는 그 화면에서 하고 코치는 영상을 받지 않는다' }),
  f({ id: 'goal', name: { ko: '정한 목표', en: 'Focus goal', ja: '決めた目標' }, alias: { ko: ['목표'], en: ['goal'], ja: ['目標'] }, status: 'act', cap: 'analysis', reads: [], writes: ['goal', 'undo_change'], views: [], undo: true, owner: 'lib/coach/goal-db.ts', can: '신경 쓸 것 하나와 확인할 날을 정하거나 지우고 되돌리는 카드를 낸다', limit: '몸 상태 · 통증은 목표로 정하지 않는다' }),
  f({ id: 'training_settings', name: { ko: '트레이닝 설정', en: 'Training settings', ja: 'トレーニング設定' }, alias: { ko: ['장비 설정'], en: ['equipment settings'], ja: ['器具の設定'] }, status: 'act', cap: 'training', reads: ['read_settings'], writes: ['training_settings', 'open_screen', 'undo_change'], views: [], undo: true, owner: 'lib/training/settings-ops.ts', can: '웨이트 경력 · 가진 장비를 바꾸고 되돌리는 카드를 낸다', limit: '그 밖의 설정은 화면에서 바꾼다' }),
  f({ id: 'coach_settings', name: { ko: '코치 설정', en: 'Coach settings', ja: 'コーチ設定' }, alias: { ko: ['말투 설정'], en: ['coach style'], ja: ['話し方の設定'] }, status: 'screen', cap: 'analysis', reads: [], writes: ['open_view'], views: ['coach_settings', 'coach_notify'], needs: 'view', undo: false, owner: 'lib/coach/style-db.ts', can: '코치 · 말투 · 알림 설정 화면을 연다', limit: '코치 바꾸기 · 강한 표현 · 알림 켜기 · 동의는 사용자가 그 화면에서 직접 한다' }),
  f({ id: 'memory', name: { ko: '코치 기억', en: 'Coach memory', ja: 'コーチの記憶' }, alias: { ko: ['나에 대한 기억'], en: ['what you remember'], ja: ['覚えていること'] }, status: 'act', cap: 'analysis', reads: ['read_memory'], writes: ['memory', 'open_view'], views: ['coach_memory'], needs: 'memory', undo: false, owner: 'lib/coach/memory-db.ts', can: '기억해 달라고 한 말을 보여 주고 확인받아 저장하고, 하나씩 지우는 카드를 낸다', limit: '직접 켠 뒤에만 저장한다. 몸 상태 · 연락처와 짐작한 내용은 저장하지 않는다' }),
  f({ id: 'delegation', name: { ko: '코치에게 맡기기', en: 'Coach check-ins', ja: 'コーチに任せる' }, alias: { ko: ['맡긴 일'], en: ['delegated checks'], ja: ['任せた確認'] }, status: 'screen', cap: 'analysis', reads: [], writes: ['open_view'], views: ['coach_notify'], needs: 'rules', undo: false, owner: 'lib/coach/rules.ts', can: '경기 일정 충돌 확인 · 불펜 비교 · 주간 요약을 다음 한 번 또는 매번으로 정하고, 운동 조정 제안과 알림을 항목별로 쉬거나 재개하는 화면을 연다', limit: '사용자가 화면에서 직접 저장한다. 요청만으로 설정이 바뀌었다고 말하지 않는다. 기록·일정 변경과 매주 특정 요일의 운동 시간 자동 변경은 지원하지 않는다' }),
  f({ id: 'app_settings', name: { ko: '앱 설정', en: 'App settings', ja: 'アプリ設定' }, alias: { ko: ['설정', '설정 화면'], en: ['settings'], ja: ['設定'] }, status: 'screen', cap: 'account', reads: [], writes: ['open_view'], views: ['app_settings', 'profile'], needs: 'view', undo: false, owner: '기기 · app/actions/profile.ts', can: '언어 · 단위 · 화면 설정과 내 정보 화면을 연다', limit: '계정 삭제 · 비밀번호 · 권한 · 동의는 코치가 다루지 않는다' }),
  f({ id: 'notifications', name: { ko: '알림과 고객센터', en: 'Notifications and support', ja: 'お知らせとサポート' }, alias: { ko: ['알림함', '문의'], en: ['inbox', 'help'], ja: ['通知一覧', 'お問い合わせ'] }, status: 'screen', cap: 'notifications', reads: [], writes: ['open_view'], views: ['notifications', 'support'], needs: 'view', undo: false, owner: 'app/actions/notifications.ts', can: '알림함 · 고객센터 화면을 연다', limit: '문의 글은 사용자가 직접 쓰고 보낸다' }),
  f({ id: 'knowledge', name: { ko: '코칭 지식', en: 'Coaching knowledge', ja: 'コーチング知識' }, alias: { ko: ['야구 지식'], en: ['baseball knowledge'], ja: ['野球の知識'] }, status: 'read', cap: 'analysis', reads: ['read_knowledge', 'explain_app_rule', 'list_abilities'], writes: ['undo_change', 'go_back'], views: [], undo: false, owner: 'lib/coach/notes.ts', can: '투구 · 근력 · 회복의 일반 원리와 앱 숫자의 출처를 설명한다', limit: '진단 · 복귀 승인 · 약 권하기는 하지 않는다' }),
];

/** 앱 화면 파일 → 기능 또는 뺀 까닭. 새 화면을 더하면 시험이 여기 한 줄을 요구한다 */
export const ROUTE_FEATURE: Readonly<Record<string, string | { excluded: string }>> = {
  index: 'today_workout', 'pitch/[date]': 'pitch_log', 'pitch/edit': 'pitch_log', 'pitch/compare': 'video_compare', 'pitch/import': { excluded: 'device photo import; the athlete picks files' },
  'records/exercise': 'workout_log',
  'records/detail': { excluded: 'Shared detail for a record selected in the calendar. Chat opens the corresponding pitch or training view by record type.' },
  analysis: 'stats', calendar: 'calendar', checkin: 'checkin',
  'coach-chat': { excluded: 'the coach itself' }, 'coach-chats': { excluded: 'the coach itself' }, 'coach-start': { excluded: 'first coach setup is answered by the athlete' }, 'coach-settings': 'coach_settings', 'coach-memory': 'memory', 'coach-notify': 'coach_settings',
  'lab/[id]': 'report3d', 'lab/index': 'report3d', 'lab/guide': 'report3d', 'lab/new': { excluded: 'uploads originals; the athlete picks files and consents' }, 'lab/consent': { excluded: 'consent must be given in its own screen' }, 'lab/samples': { excluded: 'staff sample browser' },
  'library/drill/[id]': 'library', 'library/exercise/[id]': 'library', 'library/mechanics': 'library', 'library/training': 'library', 'library/warmup/[kind]': 'library', 'library/warmup/index': 'library',
  mechanics: 'mechanics', 'mechanics/done': { excluded: 'completion step inside a running drill session' }, 'training-mechanics': 'mechanics',
  'my-videos/index': 'video_compare', 'my-videos/view': 'video_compare', 'my-videos/add': { excluded: 'device media picker' }, 'my-videos/new': { excluded: 'device media picker' }, 'my-videos/share': { excluded: 'sharing to others; not a coach action' },
  notice: 'notifications', 'support/index': 'notifications', 'support/inquiries/[id]': { excluded: 'private support thread' }, 'support/inquiries/index': { excluded: 'private support thread' }, 'support/inquiries/new': { excluded: 'the athlete writes and sends it' }, 'support/notices/[id]': 'notifications', 'support/notices/index': 'notifications',
  'training-today': 'today_workout', workout: 'today_workout', warmup: { excluded: 'a running workout step' }, 'workout-done': { excluded: 'completion step' }, 'workout-recovery': { excluded: 'unsent set recovery on this device' },
  'training-armcare': 'armcare', 'training/armcare-area': 'armcare', 'armcare/[id]': { excluded: 'a running arm care routine' }, 'training/routine/[id]': 'armcare', 'training/routine/pick': 'armcare',
  'training/day/[date]': 'workout_log', 'training/guides': 'library', 'training/program-start': 'program', 'training/program/[id]': 'program', 'training/programs': 'program', 'training/settings': 'training_settings', 'training/wiki/[slug]': 'library', 'training/wiki/index': 'library',
  settings: 'app_settings', profile: 'app_settings', more: { excluded: 'menu sheet; its entries are classified on their own' },
  'account/index': { excluded: 'account management' }, 'account/delete': { excluded: 'account deletion stays in its authenticated screen' }, 'account/password': { excluded: 'credentials' }, login: { excluded: 'authentication' }, signup: { excluded: 'authentication' }, intake: { excluded: 'external intake link' },
  'setup/nutrition': { excluded: 'first setup answered by the athlete; nutrition is not released' }, 'setup/pitch': { excluded: 'first setup answered by the athlete' }, 'setup/training': { excluded: 'first setup answered by the athlete' },
  velocity: { excluded: 'camera capture; immersive and not released to all' }, 'nutrition/add': { excluded: 'nutrition is not released' }, 'nutrition/barcode': { excluded: 'nutrition is not released' }, 'nutrition/stats': { excluded: 'nutrition is not released' },
  'board/[id]': { excluded: 'legacy board' }, 'board/index': { excluded: 'legacy board' }, 'board/new': { excluded: 'legacy board' }, 'board/wiki': { excluded: 'redirect to training wiki' },
  'community/[id]': { excluded: 'DUGOUT space; other people’s posts' }, 'community/index': { excluded: 'DUGOUT space; other people’s posts' }, 'community/new': { excluded: 'publishing to others' }, 'meetup/[id]': { excluded: 'DUGOUT space' },
  'admin/community': { excluded: 'staff only' }, 'admin/index': { excluded: 'staff only' }, 'admin/intake': { excluded: 'staff only' }, 'admin/notice': { excluded: 'staff only' }, 'admin/patch-notes/[id]': { excluded: 'staff only' }, 'admin/patch-notes/index': { excluded: 'staff only' }, 'admin/shoot/[week]': { excluded: 'staff only' }, 'admin/shoot/index': { excluded: 'staff only' }, 'admin/support': { excluded: 'staff only' }, 'admin/velocity/[date]': { excluded: 'staff only' }, 'admin/velocity/index': { excluded: 'staff only' }, 'admin/velocity/upload': { excluded: 'staff only' },
  'org/actual': { excluded: 'team role; other members’ data' }, 'org/event': { excluded: 'team role; other members’ data' }, 'org/exception': { excluded: 'team role; other members’ data' }, 'org/former/[id]': { excluded: 'team role; other members’ data' }, 'org/homework': { excluded: 'team role; other members’ data' }, 'org/index': { excluded: 'team space; read through read_calendar only' }, 'org/join': { excluded: 'membership and sharing consent' }, 'org/member-edit': { excluded: 'team role; other members’ data' }, 'org/member/[id]': { excluded: 'team role; other members’ data' }, 'org/my-event': 'team', 'org/note': { excluded: 'team role; other members’ data' }, 'org/notice-view': { excluded: 'team notice' }, 'org/notice': { excluded: 'team role' }, 'org/notices': { excluded: 'team notice' }, 'org/pick': { excluded: 'space switch' }, 'org/pitch': { excluded: 'team role; other members’ data' }, 'org/plan-copy': { excluded: 'team role' }, 'org/plan': { excluded: 'team role' }, 'org/record': { excluded: 'team role; other members’ data' }, 'org/schedule': { excluded: 'team role' }, 'org/share/[id]': { excluded: 'sharing consent' }, 'org/team-event': { excluded: 'team role; other members’ data' },
};

type Who = { role: string | null | undefined; pilot?: boolean };
/** 지금 이 사람 · 이 앱 판에 열린 기능 */
export const openFeatures = (a: { user: Who; caps: ReadonlySet<string>; stage: ReleaseStage }): Feature[] =>
  FEATURES.filter((x) => (!x.needs || a.caps.has(x.needs)) && decideAccess(a.user, x.cap, { stage: a.stage }).allowed);

const STATUS_KO: Record<FeatureStatus, string> = { act: '바꾸기까지', read: '읽기 · 열기', screen: '그 화면에서 직접', blocked: '안 됨', none: '아직 없음' };
export function abilitiesText(a: { user: Who; caps: ReadonlySet<string>; stage: ReleaseStage }): string {
  const list = openFeatures(a);
  return [
    '지금 이 사람이 이 앱에서 코치에게 시킬 수 있는 일(이 목록에 있는 것만 말한다, 물은 것과 가까운 두세 가지만 짧게):',
    ...list.map((x) => `- ${x.name.ko} [${STATUS_KO[x.status]}]: ${x.can}. ${x.limit}.`),
    '목록에 없는 일은 지금 할 수 없다고 말한다. 코치는 카드만 만들고, 바꾸기는 사용자가 카드를 눌러야 된다.',
  ].join('\n');
}
