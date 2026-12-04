import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Stack } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import type { BlurView as BlurViewType } from 'expo-blur';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { AccessibilityInfo, Alert, BackHandler, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import Animated, { FadeIn, FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { effortScaleText, effortWord } from '@/lib/pitch-effort';
import { isRatedSession } from '@/lib/pitch-satisfaction';
import { SESSION_TYPES, isRestSession } from '@/lib/session-type';
import { formatSpeed, speedLabel, type SpeedUnit } from '@/lib/units';
import { setPref, usePrefs } from '~/lib/prefs';
import { cacheEpoch } from '~/lib/store';
import { TYPE, usePalette, useTheme, withAlpha, type Palette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { LocalVideo } from '../../modules/local-video';
import { discardServerVideo, isPhoneVideoPath, loadMe, phoneAssetId, phoneOrphans, removePhoneOrphans, type PitchLog } from './api';
import { PICK_ORIGINAL, attach, attachErrorText, dropPickerTemp, markImported } from './attach';
import {
  FATIGUE_LEVELS,
  MAX_PITCH_COUNT,
  MAX_VIDEOS,
  REST,
  STEPS,
  THROW_TYPES,
  buildEntry,
  countError,
  firstStep,
  initialForm,
  isDirty,
  restLoses,
  saveProblem,
  speedProblem,
  speedText,
  stepDone,
  stepProblem,
  switchSpeedUnit,
  toggleCue,
  typeSpeed,
  type EntryForm,
  type EntrySource,
  type MeasuredSource,
  type Problem,
  type Step,
} from './entry-model';
import {
  afterSaved,
  loadPendingEntry, savePendingEntry, clearPendingEntry,
  clearEntryDraft,
  createEntry,
  dismissLinkNote,
  knownIdsOf,
  loadEntryDraft,
  noteLink,
  reconcileCreate,
  saveEntryDraft,
  updateEntry,
  type SaveOutcome,
} from './entry-save';
import { FatigueGuide, FeelSheet, Sheet, SourceSheet, SpeedSheet, VideoSheet, isReady, type VideoItem } from './quick-step-sheets';
import { monthOf, useMonth } from './store';

/**
 * 투구 기록 입력 '퀵 스텝'(2026-10-29 김민 확정) — 투구 종류 → 투구 수 → 팔의 피로, 마지막 단계에서 영상 · 느낀 점 · 구속은 고를 때만.
 * 새로 · 고치기 · 구속 측정 · 드릴 · 지난 영상 가져오기가 모두 이 흐름을 쓴다(그날 화면 안 · /pitch/edit 창).
 *
 * - 단계를 오가는 것은 저장이 아니다. 마지막 '기록 저장'에서만 서버에 남긴다(새로 = POST, 고치기 = 같은 id 로 PATCH).
 * - 규칙(검사 · 저장값 · 옛 기록 호환)은 entry-model.ts, 저장 · 확인 · 초안은 entry-save.ts. 이 파일은 그리기와 순서만.
 * - 답을 못 받으면 '저장됐는지 확인'을 따로 둔다 — 모른 채 '저장되지 않음'이라고 하지 않고, 확인 없이 다시 보내 두 줄을 만들지 않는다.
 */
export type EntryDone = { log: PitchLog; created: boolean };

const TYPE_ICON: Record<string, IconName> = { 불펜: 'circle-dot', 라이브: 'people', 경기: 'flag', 캐치볼: 'arrow-left-right' };
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const DRAFT_NOTE = '이 폰에도 남겨 뒀어요(영상은 빼고).';

type Banner = { tone: 'error' | 'info'; text: string; action?: 'retry' | 'check' | 'close' | 'clearDraft' };

export function QuickStepEntry({
  date,
  source,
  convertRest = false,
  compact = false,
  onDone,
  onCancel,
}: {
  date: string;
  source: EntrySource;
  /** 쉬는 날 기록을 투구로 바꿀 때 — 종류부터 다시 고른다(같은 기록을 고친다) */
  convertRest?: boolean;
  /**
   * 한 장(기록 탭의 '+ 투구 기록' · 투구 줄 고치기, PITCH-RECORDS-MINIMAL01 R2) — 종류 · 투구수 · 팔 피로 · 저장을 한 화면에, 메모 · 영상 · 구속은 '자세히' 안에.
   * 저장 · 확인 · 초안 · 캐시는 단계 화면과 같은 길(아래 save) 그대로. 새로 남기기 · 고치기만(측정 · 드릴 · 가져오기는 단계 화면)
   */
  compact?: boolean;
  onDone: (r: EntryDone) => void;
  onCancel: () => void;
}) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const unit = usePrefs().speed;
  const unitText = speedLabel(unit);
  const { logs: monthLogs } = useMonth(monthOf(date));
  const editingId = source.kind === 'edit' ? source.log.id : null;
  const measured: MeasuredSource | null = source.kind === 'measured' ? source.m : null;

  const [start] = useState<EntryForm>(() => {
    const f = initialForm(source, unit);
    return convertRest ? { ...f, type: '' } : f;
  });
  const [form, setForm] = useState<EntryForm>(start);
  const [step, setStep] = useState<Step>(() => (convertRest ? 0 : firstStep(source, start)));
  const back = useRef<1 | -1>(1);
  const prevType = useRef<string>('');
  const set = (patch: Partial<EntryForm>) => setForm((f) => ({ ...f, ...patch }));

  /* 영상 — 고치기는 저장된 것, 가져오기는 이번에 넣은 것(저장 없이 닫으면 아무 기록에도 안 붙은 것만 지운다) */
  const [videos, setVideos] = useState<VideoItem[]>(() =>
    source.kind === 'edit'
      ? source.log.videoPaths.map((p) => ({ key: p, path: p, fresh: false }))
      : source.kind === 'import'
        ? source.paths.map((p) => ({ key: p, path: p, fresh: true }))
        : []
  );
  const [attaching, setAttaching] = useState<string | null>(null);
  const attachingRef = useRef(false);
  const [videoError, setVideoError] = useState<string | null>(null);

  const [sheet, setSheet] = useState<'video' | 'feel' | 'speed' | 'source' | 'guide' | null>(null);
  const sheetFrom = useRef<ComponentRef<typeof Pressable> | null>(null);
  const [cueSide, setCueSide] = useState<'good' | 'bad'>('good');
  const [cuesOpen, setCuesOpen] = useState(form.good.length + form.bad.length > 0);

  const [problem, setProblem] = useState<Problem | null>(null);
  const [phase, setPhase] = useState<'idle' | 'saving' | 'checking'>('idle');
  const [banner, setBanner] = useState<Banner | null>(null);

  const inFlight = useRef(false);
  const opRef = useRef(0);
  const mounted = useRef(true);
  const saved = useRef(false);
  const knownIds = useRef<Set<string> | null>(null);
  /** 답을 못 받은 마지막 저장 몸 — '저장 확인'은 이것으로 찾는다 */
  const pending = useRef<ReturnType<typeof buildEntry> | null>(null);
  const owner = useRef<string | null>(null);

  const rest = isRestSession(form.type);
  const oneSheet = compact && (source.kind === 'new' || source.kind === 'edit') && !convertRest;
  const [moreOpen, setMoreOpen] = useState(false);
  const busy = phase !== 'idle' || attaching != null;
  const dayLogs = (monthLogs ?? []).filter((l) => l.date.slice(0, 10) === date && l.id !== editingId);
  /* 휴식은 그날 다른 기록이 없을 때만 — 투구가 있는 날 휴식이 같이 쌓이지 않게, 쉬는 날이 두 줄 생기지 않게 */
  const restAllowed = dayLogs.length === 0;
  const videosChanged = videos.some((v) => !isReady(v) || v.fresh) || (source.kind === 'edit' && videos.filter(isReady).length !== source.log.videoPaths.length);
  const dirty = isDirty(form, start, videosChanged);
  /* 처음 값 그대로인가 — 늦게 읽힌 초안이 적기 시작한 것을 덮지 않게 */
  const untouched = useRef(true);
  useEffect(() => {
    if (dirty || step !== (convertRest ? 0 : firstStep(source, start))) untouched.current = false;
  });

  /* 앞서 보내고 답을 못 받은 요청 — 같은 요청을 확인만 한다 */
  const adoptPending = (request: NonNullable<Awaited<ReturnType<typeof loadPendingEntry>>>) => {
    pending.current = request.entry;
    knownIds.current = new Set(request.knownIds);
    setForm(request.form);
    setStep(request.step);
    setVideos(request.entry.videoPaths.map((path) => ({ key: path, path, fresh: false })));
    setBanner({ tone: 'info', text: '앞서 보낸 기록의 저장 여부를 확인해 주세요.', action: 'check' });
  };

  /* 계정 — 초안 열쇠 · 다른 계정 초안을 쓰지 않게. 처음 한 번, 그 뒤 초안 채우기(측정 · 드릴 · 가져온 영상으로 채운 폼은 그 값이 먼저) */
  useEffect(() => {
    mounted.current = true;
    const epoch = cacheEpoch();
    let alive = true;
    void loadMe()
      .then(async (me) => {
        if (!alive || epoch !== cacheEpoch()) return;
        owner.current = me.userId;
        if (source.kind !== 'edit') {
          const request = await loadPendingEntry(me.userId, date);
          if (!alive || epoch !== cacheEpoch()) return;
          if (request) return adoptPending(request);
        }
        if (source.kind !== 'new' && source.kind !== 'edit') return;
        if (convertRest) return;
        const d = await loadEntryDraft(me.userId, date, editingId);
        if (!alive || !d || epoch !== cacheEpoch() || owner.current !== me.userId) return;
        /* 그새 적기 시작했으면 덮지 않는다(초안은 그대로 두고 다음에) */
        if (!untouched.current) return;
        setForm(d.form);
        setStep(d.step);
        setBanner({ tone: 'info', text: '저장하지 못했던 기록을 다시 채웠어요. 영상은 다시 넣어 주세요.', action: 'clearDraft' });
      })
      .catch(() => {});
    return () => {
      alive = false;
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 붙을 때 한 번
  }, []);

  /* 닫힐 때 — 저장하지 않았으면 이번에 넣은 폰 영상 가운데 어느 기록에도 안 붙은 것만 지운다(서버에 묻고, 못 물으면 안 지운다) */
  const videosRef = useRef(videos);
  useEffect(() => {
    videosRef.current = videos;
  }, [videos]);
  useEffect(
    () => () => {
      for (const v of videosRef.current) if (!isReady(v)) dropPickerTemp(v.asset.uri);
      if (saved.current || pending.current || inFlight.current) return;
      const fresh = videosRef.current.filter(isReady).filter((v) => v.fresh && isPhoneVideoPath(v.path)).map((v) => v.path);
      void phoneOrphans(fresh).then((o) => (o?.length ? LocalVideo.remove({ ids: o.map(phoneAssetId) }).catch(() => undefined) : undefined));
    },
    []
  );

  /* 안드로이드 뒤로 — 창이 열려 있으면 창을, 앞 단계가 있으면 앞 단계로, 아니면 작성 그만두기 */
  const stepBackOrCancel = useRef<() => boolean>(() => false);
  stepBackOrCancel.current = () => {
    if (sheet) return closeSheet(), true;
    if (busy) return true;
    if (rest) return leaveRest(), true;
    if (!oneSheet && step > 0) return go((step - 1) as Step), true;
    cancel();
    return true;
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => stepBackOrCancel.current());
    return () => sub.remove();
  }, []);

  const announce = (text: string) => AccessibilityInfo.announceForAccessibility(text);

  const go = (to: Step) => {
    back.current = to < step ? -1 : 1;
    setProblem(null);
    setStep(to);
  };
  const next = () => {
    const p = stepProblem(form, step);
    if (p) {
      setProblem(p);
      announce(p.message);
      return;
    }
    go((step + 1) as Step);
  };

  const openSheet = (k: NonNullable<typeof sheet>, from: ComponentRef<typeof Pressable> | null) => {
    sheetFrom.current = from;
    setSheet(k);
  };
  const closeSheet = () => {
    setSheet(null);
    /* 닫은 뒤 연 단추로 읽기 초점을 돌려준다(VoiceOver) */
    const el = sheetFrom.current;
    if (el) setTimeout(() => AccessibilityInfo.sendAccessibilityEvent(el, 'focus'), 400);
  };

  const goRest = () => {
    const lose = restLoses(form);
    const apply = () => {
      prevType.current = form.type;
      setProblem(null);
      set({ type: REST });
    };
    if (!lose.length && !measured) return apply();
    Alert.alert(
      '휴식으로 바꿀까요?',
      [lose.length ? `적어 둔 ${lose.join(' · ')}는 휴식 기록에 들어가지 않아요.` : null, measured ? '가져온 구속 측정은 이 기록에 이어지지 않아요.' : null]
        .filter(Boolean)
        .join(' '),
      [
        { text: '계속 작성', style: 'cancel' },
        { text: '휴식으로 변경', onPress: apply },
      ]
    );
  };
  const leaveRest = () => set({ type: prevType.current && !isRestSession(prevType.current) ? prevType.current : '' });

  const cancel = () => {
    if (busy) return;
    if (pending.current) return onCancel();
    if (!dirty) return onCancel();
    Alert.alert('기록을 그만 남길까요?', '입력한 내용은 저장되지 않아요.', [
      { text: '계속 작성', style: 'cancel' },
      { text: '나가기', style: 'destructive', onPress: onCancel },
    ]);
  };

  /* ---------------- 영상 ---------------- */
  const addAssets = async (assets: ImagePicker.ImagePickerAsset[]) => {
    const me = await loadMe();
    for (const [i, a] of assets.entries()) {
      setAttaching(`영상 ${i + 1}/${assets.length} 넣는 중`);
      try {
        /* 원본은 남겨 두고(실패하면 그 파일만 다시 넣게), 넣은 뒤 지운다 */
        const path = await attach(a, me.isAdmin, { keepPickerFile: true });
        dropPickerTemp(a.uri);
        if (!mounted.current) {
          /* 그새 화면을 닫았다 — 아무 기록에도 안 붙을 영상이라 바로 정리 */
          if (isPhoneVideoPath(path)) void LocalVideo.remove({ ids: [phoneAssetId(path)] }).catch(() => undefined);
          else void discardServerVideo(path);
          continue;
        }
        setVideos((v) => [...v, { key: path, path, fresh: true }]);
      } catch (e) {
        if (mounted.current) setVideos((v) => [...v, { key: `${a.uri}:${Date.now()}`, failed: true, asset: a, error: attachErrorText(e, '영상을 넣지 못했어요.') }]);
        else dropPickerTemp(a.uri);
      }
    }
  };
  const pick = async (camera: boolean) => {
    if (attachingRef.current || rest) return;
    const room = MAX_VIDEOS - videos.length;
    if (room <= 0) return;
    attachingRef.current = true;
    setVideoError(null);
    setAttaching('영상을 가져오는 중');
    try {
      if (camera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setVideoError('카메라를 쓸 수 없어요. 설정에서 싱커의 카메라를 허용해 주세요.');
          return;
        }
      }
      const opts: ImagePicker.ImagePickerOptions = { ...PICK_ORIGINAL, videoMaxDuration: 180 };
      const res = camera
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync({ ...opts, allowsMultipleSelection: true, selectionLimit: room });
      if (res.canceled || !res.assets?.length) return;
      await addAssets(res.assets.slice(0, room));
    } catch (e) {
      if (mounted.current) setVideoError(attachErrorText(e, '영상을 가져오지 못했어요. 사진 앱에서 영상이 다 받아졌는지 본 뒤 다시 골라 주세요.'));
    } finally {
      attachingRef.current = false;
      if (mounted.current) setAttaching(null);
    }
  };
  const retryVideo = async (v: VideoItem) => {
    if (isReady(v) || attachingRef.current) return;
    attachingRef.current = true;
    setVideos((list) => list.filter((x) => x !== v));
    try {
      await addAssets([v.asset]);
    } finally {
      attachingRef.current = false;
      if (mounted.current) setAttaching(null);
    }
  };
  const removeVideo = (v: VideoItem) => {
    if (!isReady(v)) {
      dropPickerTemp(v.asset.uri);
      return setVideos((list) => list.filter((x) => x !== v));
    }
    if (v.fresh) {
      setVideos((list) => list.filter((x) => x !== v));
      /* 이번에 넣은 폰 영상 — 어느 기록에도 안 붙은 것만 지운다(가져온 영상이 다른 기록에 이미 붙었을 수 있다) */
      if (isPhoneVideoPath(v.path)) void removePhoneOrphans([v.path]);
      return;
    }
    Alert.alert('이 영상을 뺄까요?', '기록을 저장하면 이 영상이 빠져요. 저장하지 않고 닫으면 그대로예요.', [
      { text: '취소', style: 'cancel' },
      { text: '빼기', style: 'destructive', onPress: () => setVideos((list) => list.filter((x) => x !== v)) },
    ]);
  };

  /* ---------------- 저장 ---------------- */
  const saveDraftFor = async (): Promise<boolean> => {
    if (!owner.current) return false;
    return saveEntryDraft({ owner: owner.current, date, recordId: editingId, step, form });
  };

  /* 처음 열 때 계정을 못 읽었으면(신호 없음) 저장할 때 다시 읽는다 — 그사이 그 날짜에 확인할 요청이 있으면 확인부터 */
  const fillOwner = async (): Promise<'adopted' | 'ok' | 'failed'> => {
    const epoch = cacheEpoch();
    const me = await loadMe().catch(() => null);
    if (!me || epoch !== cacheEpoch()) return 'failed';
    owner.current = me.userId;
    if (source.kind === 'edit') return 'ok';
    const request = await loadPendingEntry(me.userId, date);
    if (!request || epoch !== cacheEpoch() || !mounted.current) return 'ok';
    adoptPending(request);
    return 'adopted';
  };

  const save = async (mode: 'save' | 'check') => {
    if (inFlight.current || attachingRef.current) return;
    if (!owner.current) {
      inFlight.current = true;
      const filled = await fillOwner();
      inFlight.current = false;
      if (filled === 'adopted' || !mounted.current) return;
    }
    if (pending.current) mode = 'check';
    const p = mode === 'check' ? null : saveProblem(form, unit, unitText);
    if (p) {
      setProblem(p);
      if (p.step !== 'extra') go(p.step);
      else {
        if (oneSheet) setMoreOpen(true);
        openSheet('speed', null);
      }
      announce(p.message);
      return;
    }
    if (videos.some((v) => !isReady(v))) {
      setBanner({ tone: 'error', text: '넣지 못한 영상이 있어요. 영상에서 다시 넣거나 빼 주세요.' });
      return;
    }
    inFlight.current = true;
    const op = ++opRef.current;
    const epoch = cacheEpoch();
    setPhase(mode === 'check' ? 'checking' : 'saving');
    setBanner(null);
    setProblem(null);
    const entry = mode === 'check' && pending.current ? pending.current : buildEntry(form, { date, source, videoPaths: videos.filter(isReady).map((v) => v.path) });
    let out: SaveOutcome;
    if (source.kind === 'edit') {
      out = await updateEntry(source.log.id, entry);
    } else {
      knownIds.current ??= await knownIdsOf(date, monthLogs);
      if (!knownIds.current) out = { kind: 'notSaved', message: '신호가 약해 서버에 닿지 못했어요. 입력한 내용은 그대로 있어요.' };
      else if (mode === 'check') out = await reconcileCreate(entry, knownIds.current);
      else if (!owner.current || !await savePendingEntry(owner.current, date, { entry, knownIds: [...knownIds.current], form, step })) out = { kind: 'rejected', message: '저장 준비를 마치지 못했어요. 다시 시도해 주세요.' };
      else {
        pending.current = entry;
        out = await createEntry(entry, knownIds.current);
        if (out.kind === 'rejected') {
          await clearPendingEntry(owner.current, date);
          pending.current = null;
        }
      }
    }
    inFlight.current = false;
    /* 그새 닫았거나 다른 계정이 됐으면 이 답을 이 화면 · 새 계정에 쓰지 않는다 */
    if (op !== opRef.current || epoch !== cacheEpoch()) return;
    if (out.kind === 'saved') {
      saved.current = true;
      pending.current = null;
      if (owner.current) { void clearEntryDraft(owner.current, date, editingId); if (!editingId) void clearPendingEntry(owner.current, date); }
      if (source.kind === 'import' && source.importKey) markImported(source.importKey);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const ids = entry.velocitySessionIds ?? [];
      afterSaved(out.log, date, epoch, ids.length > 0);
      if (ids.length) noteLink({ date, logId: out.log.id, sessionIds: ids, result: out.link });
      else dismissLinkNote(date);
      /* 고치며 뺀 폰 영상은 폰에서도 — 다른 기록 · 내 영상이 쓰면 남긴다 */
      if (source.kind === 'edit') void removePhoneOrphans(source.log.videoPaths.filter((x) => !entry.videoPaths.includes(x)));
      if (!mounted.current) return;
      setPhase('idle');
      onDone({ log: out.log, created: source.kind !== 'edit' });
      return;
    }
    if (!mounted.current) {
      if (out.kind !== 'rejected' && out.kind !== 'deleted') void saveDraftFor();
      return;
    }
    setPhase('idle');
    if (out.kind === 'rejected') {
      setBanner({ tone: 'error', text: out.message, action: 'retry' });
    } else if (out.kind === 'deleted') {
      setBanner({ tone: 'error', text: out.message, action: 'close' });
    } else {
      /* 다시 읽어 보니 저장 안 됨 — 확인 대기를 풀어 다시 저장할 수 있게(같은 요청을 2분 안에 다시 보내도 서버가 한 줄로 받는다) */
      if (out.kind === 'notSaved') {
        pending.current = null;
        if (owner.current && !editingId) await clearPendingEntry(owner.current, date);
      }
      const kept = await saveDraftFor();
      if (!mounted.current) return;
      if (out.kind === 'unknown') pending.current = entry;
      const action = out.kind === 'unknown' && source.kind !== 'edit' ? 'check' : 'retry';
      setBanner({ tone: 'error', text: kept ? `${out.message} ${DRAFT_NOTE}` : out.message, action });
    }
    announce(out.message);
  };

  const ctaLabel = phase === 'saving' ? '저장 중…' : phase === 'checking' ? '확인 중…' : banner?.action === 'check' ? '저장 확인' : banner?.action === 'retry' ? '다시 저장' : null;
  const onPrimary = () => {
    if (banner?.action === 'check') return void save('check');
    if (oneSheet || rest || step === 2 || banner?.action === 'retry') return void save('save');
    next();
  };
  const primaryLabel = ctaLabel ?? (rest ? (editingId ? '수정 저장' : '휴식 기록 저장') : oneSheet ? '저장' : step < 2 ? '다음' : editingId ? '수정 저장' : '기록 저장');

  /*
   * 투구 수 처음 자리 — 새 기록이면 이 달에 남긴 같은 종류의 마지막 공 수(숫자 자를 조금만 밀면 되게). 없으면 비워 둔다(지어내지 않는다).
   * 손대지 않은 채 종류를 바꾸면 그 종류의 값으로 다시 맞춘다.
   */
  const countAuto = useRef(false);
  const lastCountOf = (type: string): number | null => {
    const same = (monthLogs ?? [])
      .filter((l) => l.sessionType === type && l.id !== editingId && l.pitchCount > 0 && l.date.slice(0, 10) <= date)
      .sort((a, b) => b.date.localeCompare(a.date));
    return same[0]?.pitchCount ?? null;
  };
  const pickType = (type: string) => {
    setProblem(null);
    if (source.kind !== 'new' || (form.count.trim() !== '' && !countAuto.current)) return set({ type });
    const auto = lastCountOf(type);
    countAuto.current = auto != null;
    set({ type, count: auto != null ? String(auto) : '' });
  };
  const typeCount = (count: string) => {
    countAuto.current = false;
    setProblem(null);
    set({ count });
  };

  const at = new Date(`${date}T00:00:00.000Z`);
  const dateText = `${at.getUTCMonth() + 1}월 ${at.getUTCDate()}일 ${WEEKDAYS[at.getUTCDay()]}요일`;

  /*
   * 화면 가운데 뜨는 카드(2026-12-04 김민 확정 — 체크인과 같은 틀). 위 끝은 가장 큰 단계에 맞춰 한 자리에 두고 아래로만 늘린다(단계를
   * 오갈 때 카드가 위아래로 뛰지 않게). 넘치면 박스 안만 굴린다. 자판이 카드를 가리면 날짜 · 단계 탭을 접고 위로 붙인다.
   */
  const [boxH, setBoxH] = useState(0);
  const [cardW, setCardW] = useState(0);
  /* 펼친(날짜 · 탭이 보이는) 카드 높이 — 자판이 가리는지 이것으로 본다(접은 높이로 다시 재면 붙였다 뗐다 한다) */
  const [fullH, setFullH] = useState(0);
  const kb = useKeyboardHeight();
  const restTop = Math.max(inset.top + 12, (boxH - CARD_SPACE) / 2);
  const kbTop = boxH - kb;
  const pinned = kb > 0 && restTop + fullH > kbTop - 8;
  const top = pinned ? inset.top + 8 : restTop;
  const maxH = Math.max(0, (kb > 0 ? kbTop - 8 : boxH - Math.max(inset.bottom, 12)) - top);
  const narrow = cardW > 0 && cardW < 380;
  const title = oneSheet ? (editingId ? '투구 기록 수정' : '투구 기록') : editingId ? '기록 수정' : '투구 기록';

  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e) => setBoxH(e.nativeEvent.layout.height)}>
      {/* 적은 게 있거나 저장 중이면 끌어 닫기를 막는다 — 닫기는 X · 뒤 누르기로(버릴지 묻는다) */}
      <Stack.Screen options={{ gestureEnabled: !dirty && !busy }} />
      <EntryBackdrop onPress={cancel} />
      {boxH > 0 ? (
        <Animated.View
          entering={FadeIn.duration(180)}
          accessibilityViewIsModal
          onLayout={(e) => {
            setCardW(e.nativeEvent.layout.width);
            if (!pinned) setFullH(e.nativeEvent.layout.height);
          }}
          style={[styles.sheet, { top, maxHeight: maxH, backgroundColor: c.page, boxShadow: c.floatHero }]}
        >
          <View style={styles.head}>
            <View style={styles.x} />
            <Text accessibilityRole="header" style={[TYPE.card, { color: c.ink }]}>
              {title}
            </Text>
            <Press accessibilityRole="button" accessibilityLabel="닫기" onPress={cancel} disabled={busy} style={styles.x}>
              <View style={[styles.xDot, { backgroundColor: withAlpha(c.ink, 0.08) }]}>
                <Icon name="x" size={17} color={busy ? c.lineStrong : c.muted} />
              </View>
            </Press>
          </View>

          {!pinned ? (
            <View accessible accessibilityLabel={`${dateText} 기록${editingId ? ', 날짜는 바꿀 수 없어요' : ''}`} style={[styles.datePill, { backgroundColor: c.card }]}>
              <Icon name="calendar-days" size={16} color={c.link} />
              <Text style={[TYPE.buttonCompact, { color: c.ink }]}>{dateText}</Text>
            </View>
          ) : null}

          {!pinned && !rest && !oneSheet ? <StepTabs c={c} form={form} step={step} narrow={narrow} onGo={(s) => !busy && !pending.current && go(s)} /> : null}

          <ScrollView keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={{ gap: 10 }}>
            {banner ? (
              <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: banner.tone === 'error' ? c.dangerBg : c.skyTint, borderColor: banner.tone === 'error' ? c.dangerLine : 'transparent' }]}>
                <Icon name={banner.tone === 'error' ? 'circle-alert' : 'info'} size={18} color={banner.tone === 'error' ? c.danger : c.link} />
                <Text style={[TYPE.body, { flex: 1, color: c.ink }]}>{banner.text}</Text>
                {banner.action === 'clearDraft' ? (
                  <Press
                    accessibilityRole="button"
                    onPress={() => {
                      if (owner.current) { void clearEntryDraft(owner.current, date, editingId); if (!editingId) void clearPendingEntry(owner.current, date); }
                      setForm(start);
                      setStep(convertRest ? 0 : firstStep(source, start));
                      setBanner(null);
                    }}
                    style={styles.bannerBtn}
                  >
                    <Text style={[TYPE.buttonCompact, { color: c.link }]}>지우기</Text>
                  </Press>
                ) : banner.action === 'close' ? (
                  <Press accessibilityRole="button" onPress={onCancel} style={styles.bannerBtn}>
                    <Text style={[TYPE.buttonCompact, { color: c.link }]}>닫기</Text>
                  </Press>
                ) : null}
              </View>
            ) : null}

            <View pointerEvents={busy || pending.current ? 'none' : 'auto'} accessibilityElementsHidden={busy || !!pending.current} style={[styles.box, { backgroundColor: c.card }]}>
              {rest ? (
                <RestCard c={c} form={form} editing={!!editingId} hasVideos={videos.some(isReady)} onMemo={(memo) => set({ memo })} onBack={leaveRest} disabled={busy} />
              ) : oneSheet ? (
                <>
                  <OneSheetForm
                    c={c}
                    form={form}
                    restAllowed={restAllowed}
                    onRest={goRest}
                    onType={(type) => (setProblem(null), set({ type }))}
                    onCount={(count) => (setProblem(null), set({ count }))}
                    onFatigue={(effortPct) => (setProblem(null), set({ effortPct }))}
                    problem={problem}
                    onGuide={(el) => openSheet('guide', el)}
                  />
                  <MoreToggle c={c} open={moreOpen} filled={extrasFilled(form, videos)} onToggle={() => setMoreOpen((o) => !o)} />
                  {moreOpen ? <Extras c={c} form={form} unit={unit} videos={videos} speedError={problem?.field === 'speed' ? problem.message : null} onOpen={(k, el) => openSheet(k, el)} /> : null}
                </>
              ) : (
                <Animated.View key={step} entering={(back.current > 0 ? FadeInRight : FadeInLeft).duration(200).withInitialValues({ opacity: 0, transform: [{ translateX: 12 * back.current }] })} style={{ gap: 14 }}>
                  {step === 0 ? (
                    <TypeStep c={c} value={form.type} onPick={pickType} restAllowed={restAllowed} onRest={goRest} problem={problem?.field === 'type' ? problem.message : null} />
                  ) : step === 1 ? (
                    <CountStep c={c} form={form} measured={measured} unit={unit} onCount={typeCount} problem={problem?.field === 'count' ? problem.message : null} onSource={(el) => openSheet('source', el)} />
                  ) : (
                    <>
                      <FatigueStep c={c} form={form} onPick={(effortPct) => (setProblem(null), set({ effortPct }))} problem={problem?.field === 'effort' ? problem.message : null} onGuide={(el) => openSheet('guide', el)} />
                      <Extras c={c} form={form} unit={unit} videos={videos} speedError={problem?.field === 'speed' ? problem.message : null} onOpen={(k, el) => openSheet(k, el)} />
                    </>
                  )}
                </Animated.View>
              )}
            </View>
          </ScrollView>

          <View style={styles.foot}>
            {!rest && !oneSheet && step > 0 ? (
              <Press accessibilityRole="button" onPress={() => go((step - 1) as Step)} disabled={busy || !!pending.current} style={[styles.prev, { backgroundColor: c.chip }]}>
                <Icon name="chevron-left" size={18} color={busy ? c.muted : c.link} />
                <Text style={[TYPE.buttonCompact, { color: busy ? c.muted : c.link }]}>이전</Text>
              </Press>
            ) : null}
            <ActionButton label={primaryLabel} icon={!ctaLabel && !rest && !oneSheet && step < 2 ? 'arrow-right' : undefined} onPress={onPrimary} disabled={busy} busy={phase !== 'idle'} style={{ flex: 1 }} />
          </View>
          {attaching ? <Text style={[TYPE.sub, { color: c.muted, textAlign: 'center', marginTop: 6 }]}>영상을 넣는 동안은 저장할 수 없어요.</Text> : null}
        </Animated.View>
      ) : null}


      <Sheet title="영상" open={sheet === 'video'} onClose={closeSheet}>
        <VideoSheet items={videos} attaching={attaching} error={videoError} rest={rest} onPick={(cam) => void pick(cam)} onRetry={(v) => void retryVideo(v)} onRemove={removeVideo} />
      </Sheet>
      <Sheet title="느낀 점" open={sheet === 'feel'} onClose={closeSheet}>
        <FeelSheet
          form={form}
          rated={isRatedSession(form.type)}
          cueSide={cueSide}
          cuesOpen={cuesOpen}
          onMemo={(memo) => set({ memo })}
          onSatisfaction={(satisfaction) => set({ satisfaction })}
          onCue={(cue) => setForm((f) => ({ ...f, ...toggleCue(f, cue, cueSide) }))}
          onCueSide={setCueSide}
          onCuesOpen={setCuesOpen}
        />
      </Sheet>
      <Sheet title="구속" open={sheet === 'speed'} onClose={closeSheet}>
        <SpeedSheet
          form={form}
          unit={unit}
          measured={measured}
          error={problem?.field === 'speed' ? (speedProblem(form, unit, unitText)?.message ?? null) : null}
          onMax={(s) => set({ max: typeSpeed(s, unit) })}
          onAvg={(s) => set({ avg: typeSpeed(s, unit) })}
          onUnit={(u) => {
            if (u === unit) return;
            setForm((f) => ({ ...f, max: switchSpeedUnit(f.max, u), avg: switchSpeedUnit(f.avg, u) }));
            setPref('speed', u);
          }}
        />
      </Sheet>
      {measured ? (
        <Sheet title="연결한 측정" open={sheet === 'source'} onClose={closeSheet}>
          <SourceSheet m={measured} unit={unit} />
        </Sheet>
      ) : null}
      <Sheet title="강도 기준" open={sheet === 'guide'} onClose={closeSheet}>
        <FatigueGuide />
      </Sheet>
    </View>
  );
}

/** 카드 위 끝 자리를 정하는 가장 큰 카드 높이 — 체크인 탭과 같은 값(두 탭이 같은 자리에 뜬다) */
const CARD_SPACE = 640;
/** 숫자 자 한 칸 · 강도 한 칸의 폭 */
const TICK = 12;
const CELL = 64;
const TICKS = Array.from({ length: 501 }, (_, i) => i);

/* 흐림 부품이 없는 옛 앱(화면 코드만 새로 받은 바이너리)에서도 열리게 — 있으면 흐림, 없으면 어둠만 조금 더 진하게(app/more.tsx 와 같은 길) */
const BlurView: typeof BlurViewType | null = requireOptionalNativeModule('ExpoBlur')
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('expo-blur') as typeof import('expo-blur')).BlurView
  : null;

/** 카드 뒤 — 뒤 화면을 조금 흐리고 어둡게. 누르면 닫기(적은 게 있으면 묻는다) */
export function EntryBackdrop({ onPress }: { onPress: () => void }) {
  const light = useTheme() === 'light';
  const dim = light ? `rgba(0,0,0,${BlurView ? 0.22 : 0.4})` : `rgba(4,9,18,${BlurView ? 0.38 : 0.6})`;
  return (
    <>
      {BlurView ? <BlurView intensity={22} tint={light ? 'light' : 'dark'} style={StyleSheet.absoluteFill} /> : null}
      <Pressable accessibilityRole="button" accessibilityLabel="닫기" onPress={onPress} style={[StyleSheet.absoluteFill, { backgroundColor: dim }]} />
    </>
  );
}

/** 자판 높이(없으면 0) — 카드를 위로 붙일지 정한다 */
function useKeyboardHeight(): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setH(e.endCoordinates.height));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setH(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return h;
}

/** 위 단계 표시 — 누르면 그 단계로(값은 그대로). 다 채운 단계는 고른 값(✓ 불펜 · ✓ 40구). 좁은 폰은 지금 단계만 이름 */
function StepTabs({ c, form, step, narrow, onGo }: { c: Palette; form: EntryForm; step: Step; narrow: boolean; onGo: (s: Step) => void }) {
  const valueOf = (s: Step): string | null =>
    s === 0 ? form.type || null : s === 1 ? (countError(form.count) == null ? `${Number(form.count)}구` : null) : form.effortPct != null ? `강도 ${effortScaleText(form.effortPct)}` : null;
  return (
    <View accessibilityRole="tablist" style={[styles.tabs, { backgroundColor: withAlpha(c.ink, 0.05) }]}>
      {STEPS.map((s) => {
        const on = s.step === step;
        const done = stepDone(form, s.step);
        const value = done && !on ? valueOf(s.step) : null;
        const showText = !narrow || on;
        return (
          <Press
            key={s.step}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${s.step + 1}단계 ${s.label}${value ? `, ${value}` : done ? ', 입력함' : ''}`}
            onPress={() => onGo(s.step)}
            style={[styles.tab, narrow && !on ? styles.tabNarrow : null, on && { backgroundColor: c.page, borderColor: c.line, borderWidth: StyleSheet.hairlineWidth }]}
          >
            <View style={[styles.tabNum, { backgroundColor: on ? c.action : done ? c.skyTint : 'transparent' }]}>
              {done && !on ? <Icon name="check" size={12} color={c.link} /> : <Text style={[TYPE.sub, { color: on ? c.onAction : c.muted, fontWeight: '700' }]}>{s.step + 1}</Text>}
            </View>
            {showText ? (
              <Text numberOfLines={1} style={[TYPE.sub, { color: on ? c.ink : value ? c.ink : c.muted, fontWeight: on ? '600' : '500', flexShrink: 1 }]}>
                {value ?? s.label}
              </Text>
            ) : null}
          </Press>
        );
      })}
    </View>
  );
}

function ProblemLine({ c, text }: { c: Palette; text: string | null }) {
  if (!text) return null;
  return (
    <Text accessibilityRole="alert" style={[TYPE.body, { color: c.danger }]}>
      {text}
    </Text>
  );
}

/** 박스 제목 줄 — 왼쪽 제목, 오른쪽 작은 글 단추(44pt) */
function BoxHead({ c, title, right }: { c: Palette; title: string; right?: ReactNode }) {
  return (
    <View style={styles.boxHead}>
      <Text accessibilityRole="header" style={[TYPE.heading, { fontSize: 22, color: c.ink }]}>
        {title}
      </Text>
      {right}
    </View>
  );
}

function TypeStep({
  c,
  value,
  onPick,
  restAllowed,
  onRest,
  problem,
}: {
  c: Palette;
  value: string;
  onPick: (t: string) => void;
  restAllowed: boolean;
  onRest: () => void;
  problem: string | null;
}) {
  return (
    <>
      <BoxHead
        c={c}
        title="투구 종류"
        right={
          restAllowed ? (
            <Press accessibilityRole="button" onPress={onRest} style={styles.textBtn}>
              <Icon name="moon" size={15} color={c.muted} />
              <Text style={[TYPE.sub, { color: c.muted, fontWeight: '600' }]}>던지지 않았어요</Text>
            </Press>
          ) : null
        }
      />
      <View accessibilityRole="radiogroup" accessibilityLabel="투구 종류" style={styles.typeGrid}>
        {THROW_TYPES.map((t) => {
          const on = value === t;
          const hint = SESSION_TYPES.find((x) => x.name === t)?.hint;
          return (
            <Press
              key={t}
              select
              selected={on}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${t}${hint ? `, ${hint}` : ''}`}
              onPress={() => onPick(t)}
              style={[styles.typeTile, { backgroundColor: on ? c.skyTint : withAlpha(c.ink, 0.05), borderColor: on ? c.action : 'transparent' }]}
            >
              <View style={[styles.typeIcon, { backgroundColor: c.page }]}>
                <Icon name={TYPE_ICON[t] ?? 'circle'} size={18} color={c.link} />
              </View>
              <Text style={[TYPE.body, { flex: 1, color: c.ink, fontWeight: on ? '700' : '600', fontSize: 17 }]}>{t}</Text>
              {on ? <Icon name="check" size={16} color={c.link} /> : null}
            </Press>
          );
        })}
      </View>
      {!restAllowed ? <Text style={[TYPE.sub, { color: c.muted }]}>이날은 이미 남긴 기록이 있어 휴식으로 따로 남기지 않아요.</Text> : null}
      <ProblemLine c={c} text={problem} />
    </>
  );
}

/** 공 수 칸 — 칸 어디를 눌러도 키패드, 적힌 숫자는 다 골라져 치면 바로 바뀐다. 적는 대로 숫자 자도 따라간다 */
function CountField({ c, label, value, onChange, size = 44 }: { c: Palette; label: string; value: string; onChange: (s: string) => void; size?: number }) {
  const [focus, setFocus] = useState(false);
  const input = useRef<TextInput>(null);
  return (
    <View style={styles.countCenter}>
      <Pressable
        accessible={false}
        onPress={() => input.current?.focus()}
        style={[styles.countField, { backgroundColor: c.page, borderColor: focus ? c.sky : c.line, borderWidth: focus ? 2 : StyleSheet.hairlineWidth }]}
      >
        <TextInput
          ref={input}
          value={value}
          onChangeText={onChange}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={3}
          selectTextOnFocus
          contextMenuHidden
          accessibilityLabel={label}
          accessibilityHint="1구에서 500구 사이 정수"
          placeholder="—"
          placeholderTextColor={c.lineStrong}
          style={[TYPE.num, { fontSize: size, minWidth: size * 1.4, textAlign: 'center', color: c.ink, paddingVertical: 2 }]}
        />
        <Text style={[TYPE.unitLg, { color: c.muted }]}>구</Text>
      </Pressable>
    </View>
  );
}

/** 손으로 민 끝 — 미끄러짐이 있으면 그 끝, 없으면 손을 뗀 때(멈춘 채 떼면 iOS 는 미끄러짐 알림을 보내지 않는다) */
function useSwipeEnd(onBegin: () => void, onEnd: (x: number) => void) {
  const touching = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  const end = (x: number) => {
    clear();
    if (!touching.current) return;
    touching.current = false;
    onEnd(x);
  };
  return {
    touching,
    handlers: {
      onScrollBeginDrag: () => {
        clear();
        touching.current = true;
        onBegin();
      },
      onScrollEndDrag: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        const x = e.nativeEvent.contentOffset.x;
        timer.current = setTimeout(() => end(x), 150);
      },
      onMomentumScrollBegin: clear,
      onMomentumScrollEnd: (e: NativeSyntheticEvent<NativeScrollEvent>) => end(e.nativeEvent.contentOffset.x),
    },
  };
}

/**
 * 숫자 자 — 옆으로 밀어 한 번에 고른다(2026-12-04 김민: ± · +5 · +10 으로는 한 번에 적기 불편). 가운데 바늘이 고른 값,
 * 칸마다 가볍게 떨린다. 손으로 민 것만 값으로 받는다(적은 값에 따라 자가 움직일 때는 다시 보내지 않는다).
 */
function CountRuler({ c, value, onChange, label }: { c: Palette; value: number | null; onChange: (n: number) => void; label: string }) {
  const ref = useRef<ScrollViewInstance>(null);
  const [w, setW] = useState(0);
  const shown = useRef<number | null>(null);
  const read = (x: number) => Math.min(MAX_PITCH_COUNT, Math.max(1, Math.round(x / TICK)));
  const swipe = useSwipeEnd(
    () => undefined,
    /* 0 에 멈추면 1 로 — 공 수는 1구부터 */
    (x) => (Math.round(x / TICK) < 1 ? ref.current?.scrollTo({ x: TICK, animated: true }) : undefined)
  );
  useEffect(() => {
    if (!w || swipe.touching.current) return;
    const v = value ?? 0;
    if (shown.current === v) return;
    shown.current = v;
    ref.current?.scrollTo({ x: v * TICK, animated: false });
  }, [value, w, swipe.touching]);
  const onScroll = (x: number) => {
    if (!swipe.touching.current) return;
    const v = read(x);
    if (v === shown.current) return;
    shown.current = v;
    void Haptics.selectionAsync();
    onChange(v);
  };
  const step = (d: number) => onChange(Math.min(MAX_PITCH_COUNT, Math.max(1, (value ?? 0) + d)));
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`${label} 자`}
      accessibilityValue={{ text: value != null ? `${value}구` : '고르지 않음' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={styles.ruler}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
    >
      {w ? (
        <ScrollView
          ref={ref}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={TICK}
          decelerationRate="fast"
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingHorizontal: w / 2 - TICK / 2 }}
          {...swipe.handlers}
          onScroll={(e) => onScroll(e.nativeEvent.contentOffset.x)}
        >
          {TICKS.map((i) => (
            <View key={i} style={styles.tick}>
              <View style={[styles.tickLine, i % 10 === 0 ? styles.tickMajor : i % 5 === 0 ? styles.tickMid : null, { backgroundColor: withAlpha(c.ink, i % 10 === 0 ? 0.6 : i % 5 === 0 ? 0.36 : 0.22) }]} />
              {i % 10 === 0 ? <Text style={[TYPE.sub, styles.tickLabel, { color: c.muted }]}>{i}</Text> : null}
            </View>
          ))}
        </ScrollView>
      ) : null}
      <EdgeFade c={c} h={64} />
      <View pointerEvents="none" style={[styles.needle, { backgroundColor: c.sky }]} />
    </View>
  );
}

/** 옆으로 미는 줄의 양 끝을 박스 색으로 흐리게 — 더 밀 수 있다는 표시 */
function EdgeFade({ c, h }: { c: Palette; h: number }) {
  return (
    <>
      {(['left', 'right'] as const).map((side) => (
        <Svg key={side} pointerEvents="none" width={56} height={h} style={[styles.fade, side === 'left' ? { left: 0 } : { right: 0 }]}>
          <Defs>
            <LinearGradient id={`f-${side}`} x1={side === 'left' ? 0 : 1} y1={0} x2={side === 'left' ? 1 : 0} y2={0}>
              <Stop offset={0} stopColor={c.card} stopOpacity={1} />
              <Stop offset={1} stopColor={c.card} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={56} height={h} fill={`url(#f-${side})`} />
        </Svg>
      ))}
    </>
  );
}

/**
 * 강도 1~10 — 한 줄을 옆으로 밀어 가운데가 고른 값(2026-12-04 김민). 옆 숫자를 눌러도 그 값. 밑에 그 숫자의 말.
 * 옛 기록의 85% 같은 칸 밖 값은 고르기 전까지 그대로 지킨다(가운데에 두되 고른 표시는 없음).
 */
function EffortScroller({ c, pct, onPick, label }: { c: Palette; pct: number | null; onPick: (pct: number) => void; label: string }) {
  const ref = useRef<ScrollViewInstance>(null);
  const [w, setW] = useState(0);
  const exact = pct != null && pct % 10 === 0 ? pct / 10 : null;
  /* 고른 값의 자리 — 아직 안 골랐으면 가운데(5) */
  const rest = pct != null ? Math.min(10, Math.max(1, Math.round(pct / 10))) : 5;
  /* 손으로 미는 중의 가운데 숫자 — 그동안은 이 숫자가 고른 값으로 보이고, 손을 떼면 그 값으로 정한다 */
  const [drag, setDrag] = useState<number | null>(null);
  const read = (x: number) => Math.min(10, Math.max(1, Math.round(x / CELL) + 1));
  const commit = (v: number) => {
    void Haptics.selectionAsync();
    if (v * 10 !== pct) onPick(v * 10);
  };
  const swipe = useSwipeEnd(
    () => setDrag(rest),
    (x) => {
      setDrag(null);
      commit(read(x));
    }
  );
  /* 처음 자리 · 고른 값이 바뀌면(눌러서 · 초안을 다시 채움) 그 자리로 — 미는 중에는 건드리지 않는다 */
  const placed = useRef(false);
  useEffect(() => {
    if (!w || swipe.touching.current) return;
    ref.current?.scrollTo({ x: (rest - 1) * CELL, animated: placed.current });
    placed.current = true;
  }, [rest, w, swipe.touching]);
  const center = drag ?? rest;
  const chosen = drag ?? exact;
  const word = chosen != null ? effortWord(chosen * 10) : pct != null ? `지금 ${effortScaleText(pct)} · ${effortWord(pct)}` : '골라 주세요';
  return (
    <View style={{ gap: 6 }}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: chosen != null ? `${chosen}, ${effortWord(chosen * 10)}` : '고르지 않음' }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => commit(Math.min(10, Math.max(1, (chosen ?? center) + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}
        style={styles.effortRow}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
      >
        {w ? (
          <ScrollView
            ref={ref}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={CELL}
            decelerationRate="fast"
            scrollEventThrottle={16}
            contentContainerStyle={{ paddingHorizontal: w / 2 - CELL / 2, alignItems: 'center' }}
            {...swipe.handlers}
            onScroll={(e) => {
              if (!swipe.touching.current) return;
              const v = read(e.nativeEvent.contentOffset.x);
              if (v !== drag) {
                setDrag(v);
                void Haptics.selectionAsync();
              }
            }}
          >
            {FATIGUE_LEVELS.map((v) => {
              const on = v === chosen;
              return (
                <Pressable key={v} accessible={false} onPress={() => commit(v)} style={styles.effortCell}>
                  <View
                    style={[
                      on ? styles.effortDotOn : styles.effortDot,
                      { backgroundColor: on ? c.action : withAlpha(c.ink, 0.08), opacity: on ? 1 : Math.max(0.35, 1 - Math.abs(v - center) * 0.2) },
                    ]}
                  >
                    <Text style={[TYPE.num, { fontSize: on ? 26 : 20, color: on ? c.onAction : c.ink }]}>{v}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
        <EdgeFade c={c} h={76} />
      </View>
      <Text accessibilityLiveRegion="polite" style={[TYPE.card, { textAlign: 'center', color: chosen != null ? c.link : c.muted, fontWeight: '700' }]}>
        {word}
      </Text>
    </View>
  );
}

function CountStep({
  c,
  form,
  measured,
  unit,
  onCount,
  problem,
  onSource,
}: {
  c: Palette;
  form: EntryForm;
  measured: MeasuredSource | null;
  unit: SpeedUnit;
  onCount: (s: string) => void;
  problem: string | null;
  onSource: (el: ComponentRef<typeof Pressable> | null) => void;
}) {
  const label = measured ? '전체 투구 수' : '투구 수';
  const n = countError(form.count) == null ? Number(form.count) : null;
  const sourceRef = useRef<ComponentRef<typeof Pressable>>(null);
  return (
    <>
      <BoxHead c={c} title={label} />
      {measured ? (
        <Pressable
          ref={sourceRef}
          accessibilityRole="button"
          accessibilityLabel={`구속측정에서 가져옴, 측정한 공 ${measured.measured}구. 측정 내역 보기`}
          onPress={() => onSource(sourceRef.current)}
          style={({ pressed }) => [styles.measured, { backgroundColor: c.skyTint }, pressed && { opacity: 0.7 }]}
        >
          <Icon name="radar" size={16} color={c.link} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>구속측정에서 가져옴 · 측정한 공 {measured.measured}구</Text>
            <Text style={[TYPE.sub, { color: c.ink }]}>
              최고 {formatSpeed(measured.maxKmh, unit)} · 측정 평균 {formatSpeed(measured.avgKmh, unit)}
            </Text>
          </View>
          <Icon name="chevron-right" size={16} color={c.muted} />
        </Pressable>
      ) : null}
      <CountField c={c} label={label} value={form.count} onChange={onCount} />
      <CountRuler c={c} label={label} value={n} onChange={(v) => onCount(String(v))} />
      {measured && (measured.missed > 0 || (n != null && n < measured.measured)) ? (
        <Text style={[TYPE.sub, { color: c.warn }]}>
          {measured.missed > 0 ? `공을 봤지만 못 잰 시도가 ${measured.missed}번 있었어요.` : ''}
          {n != null && n < measured.measured ? ' 측정한 공보다 적어요. 맞는지 확인해 주세요.' : ''}
        </Text>
      ) : null}
      <ProblemLine c={c} text={problem} />
    </>
  );
}

function FatigueStep({
  c,
  form,
  onPick,
  problem,
  onGuide,
}: {
  c: Palette;
  form: EntryForm;
  onPick: (pct: number) => void;
  problem: string | null;
  onGuide: (el: ComponentRef<typeof Pressable> | null) => void;
}) {
  return (
    <>
      <BoxHead c={c} title="투구 강도" right={<GuideButton c={c} onGuide={onGuide} />} />
      <EffortScroller c={c} pct={form.effortPct} onPick={onPick} label="투구 강도 1부터 10" />
      <ProblemLine c={c} text={problem} />
    </>
  );
}

function GuideButton({ c, onGuide }: { c: Palette; onGuide: (el: ComponentRef<typeof Pressable> | null) => void }) {
  const ref = useRef<ComponentRef<typeof Pressable>>(null);
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel="강도 기준 보기"
      onPress={() => onGuide(ref.current)}
      style={({ pressed }) => [styles.textBtn, pressed && { opacity: 0.6 }]}
    >
      <Icon name="info" size={15} color={c.link} />
      <Text style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>기준</Text>
    </Pressable>
  );
}

/** 마지막 단계의 선택 기록 세 단추 — 적은 것은 짧게 요약 */
function Extras({
  c,
  form,
  unit,
  videos,
  speedError,
  onOpen,
}: {
  c: Palette;
  form: EntryForm;
  unit: SpeedUnit;
  videos: VideoItem[];
  speedError: string | null;
  onOpen: (k: 'video' | 'feel' | 'speed', el: ComponentRef<typeof Pressable> | null) => void;
}) {
  const refs = { video: useRef<ComponentRef<typeof Pressable>>(null), feel: useRef<ComponentRef<typeof Pressable>>(null), speed: useRef<ComponentRef<typeof Pressable>>(null) };
  const ready = videos.filter(isReady).length;
  const failed = videos.length - ready;
  const feel = [form.memo.trim() ? '메모' : null, isRatedSession(form.type) && form.satisfaction != null ? `만족 ${form.satisfaction}/5` : null, isRatedSession(form.type) && form.good.length + form.bad.length ? `감각 ${form.good.length + form.bad.length}` : null].filter(Boolean).join(' · ');
  const mx = speedText(form.max, unit);
  const av = speedText(form.avg, unit);
  const speed = [mx ? `최고 ${mx}` : null, av ? `평균 ${av}` : null].filter(Boolean).join(' · ');
  const items: { k: 'video' | 'feel' | 'speed'; icon: IconName; label: string; value: string; warn?: boolean }[] = [
    { k: 'video', icon: 'video', label: '영상', value: failed ? '다시 넣기 필요' : ready ? `${ready}개` : '추가', warn: failed > 0 },
    { k: 'feel', icon: 'messages-square', label: '느낀 점', value: feel || '추가' },
    { k: 'speed', icon: 'gauge', label: '구속', value: speedError ? '확인 필요' : speed || '추가', warn: !!speedError },
  ];
  return (
    <View style={[styles.extrasWrap, { borderTopColor: c.line }]}>
      <View style={styles.extras}>
        {items.map((it) => (
          <Pressable
            key={it.k}
            ref={refs[it.k]}
            accessibilityRole="button"
            accessibilityLabel={`${it.label}, ${it.value}`}
            onPress={() => onOpen(it.k, refs[it.k].current)}
            style={({ pressed }) => [styles.extra, { backgroundColor: c.page }, pressed && { opacity: 0.7 }]}
          >
            <Icon name={it.icon} size={19} color={it.warn ? c.danger : c.link} />
            <Text style={[TYPE.buttonCompact, { color: c.ink, fontSize: 14 }]}>{it.label}</Text>
            <Text numberOfLines={2} style={[TYPE.sub, { fontSize: 12, lineHeight: 16, color: it.warn ? c.danger : it.value === '추가' ? c.muted : c.link, textAlign: 'center' }]}>
              {it.value}
            </Text>
          </Pressable>
        ))}
      </View>
      {speedError ? (
        <Text accessibilityRole="alert" style={[TYPE.body, { color: c.danger }]}>
          {speedError}
        </Text>
      ) : null}
    </View>
  );
}

/** 선택 기록이 적혀 있는가 — '자세히'를 접어 둬도 적은 게 있다고 알린다 */
function extrasFilled(form: EntryForm, videos: VideoItem[]): boolean {
  return videos.length > 0 || form.memo.trim() !== '' || form.max.kmh != null || !!form.max.typed?.trim() || form.avg.kmh != null || !!form.avg.typed?.trim() || form.satisfaction != null || form.good.length + form.bad.length > 0;
}

/**
 * 한 장 입력(compact) — 종류 · 투구수 · 강도를 한 박스에. 값은 단계 화면과 같은 폼 칸(form.type · count · effortPct) · 같은 검사(saveProblem).
 * 처음 값은 비어 있다(지어내지 않는다). 옛 85% 같은 칸 밖 값은 그대로 보이고, 고르지 않으면 지킨다.
 */
function OneSheetForm({
  c,
  form,
  restAllowed,
  onRest,
  onType,
  onCount,
  onFatigue,
  problem,
  onGuide,
}: {
  c: Palette;
  form: EntryForm;
  restAllowed: boolean;
  onRest: () => void;
  onType: (t: string) => void;
  onCount: (s: string) => void;
  onFatigue: (pct: number) => void;
  problem: Problem | null;
  onGuide: (el: ComponentRef<typeof Pressable> | null) => void;
}) {
  const n = countError(form.count) == null ? Number(form.count) : null;
  return (
    <View style={{ gap: 18 }}>
      <View style={{ gap: 10 }}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[TYPE.card, { color: c.ink }]}>
            종류
          </Text>
          {restAllowed ? (
            <Press accessibilityRole="button" onPress={onRest} style={styles.textBtn}>
              <Icon name="moon" size={15} color={c.muted} />
              <Text style={[TYPE.sub, { color: c.muted, fontWeight: '600' }]}>휴식</Text>
            </Press>
          ) : null}
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel="종류" style={styles.oneTypes}>
          {THROW_TYPES.map((t) => {
            const on = form.type === t;
            return (
              <Press
                key={t}
                select
                selected={on}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={t}
                onPress={() => onType(t)}
                style={[styles.oneType, { backgroundColor: on ? c.action : withAlpha(c.ink, 0.06) }]}
              >
                <Text style={[TYPE.body, { color: on ? c.onAction : c.ink, fontWeight: on ? '700' : '600' }]}>{t}</Text>
              </Press>
            );
          })}
        </View>
        <ProblemLine c={c} text={problem?.field === 'type' ? problem.message : null} />
      </View>

      <View style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={[TYPE.card, { color: c.ink }]}>
          투구 수
        </Text>
        <CountField c={c} label="투구 수" value={form.count} onChange={onCount} size={36} />
        <CountRuler c={c} label="투구 수" value={n} onChange={(v) => onCount(String(v))} />
        <ProblemLine c={c} text={problem?.field === 'count' ? problem.message : null} />
      </View>

      <View style={{ gap: 8 }}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[TYPE.card, { color: c.ink }]}>
            강도
          </Text>
          <GuideButton c={c} onGuide={onGuide} />
        </View>
        <EffortScroller c={c} pct={form.effortPct} onPick={onFatigue} label="강도 1부터 10" />
        <ProblemLine c={c} text={problem?.field === 'effort' ? problem.message : null} />
      </View>
    </View>
  );
}

/** 한 장 입력의 '자세히' — 메모 · 영상 · 구속(선택). 접어 둬도 적은 게 있으면 알린다 */
function MoreToggle({ c, open, filled, onToggle }: { c: Palette; open: boolean; filled: boolean; onToggle: () => void }) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`자세히, 메모 · 영상 · 구속${filled ? ', 적은 것 있음' : ''}`}
      onPress={onToggle}
      style={styles.moreToggle}
    >
      <Text style={[TYPE.buttonCompact, { color: c.link }]}>자세히</Text>
      <Text style={[TYPE.sub, { color: c.muted, flex: 1 }]}>{filled ? '메모 · 영상 · 구속 · 적은 것 있음' : '메모 · 영상 · 구속'}</Text>
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.link} />
    </Press>
  );
}

function RestCard({
  c,
  form,
  editing,
  hasVideos,
  onMemo,
  onBack,
  disabled,
}: {
  c: Palette;
  form: EntryForm;
  editing: boolean;
  hasVideos: boolean;
  onMemo: (s: string) => void;
  onBack: () => void;
  disabled: boolean;
}) {
  return (
    <Animated.View entering={FadeIn.duration(200)} style={{ gap: 12 }}>
      <View style={styles.boxHead}>
        <View style={styles.restHead}>
          <View style={[styles.restEmblem, { backgroundColor: c.skyTint }]}>
            <Icon name="moon" size={18} color={c.link} />
          </View>
          <Text accessibilityRole="header" style={[TYPE.heading, { fontSize: 22, color: c.ink }]}>
            던지지 않았어요
          </Text>
        </View>
        <Press accessibilityRole="button" onPress={onBack} disabled={disabled} style={styles.textBtn}>
          <Text style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>{editing ? '투구로 바꾸기' : '던졌어요'}</Text>
        </Press>
      </View>
      <TextInput
        value={form.memo}
        onChangeText={onMemo}
        multiline
        accessibilityLabel="메모"
        placeholder="메모 · 예) 이동일"
        placeholderTextColor={c.muted}
        style={[styles.memo, { color: c.ink, backgroundColor: c.page }]}
      />
      {hasVideos ? <Text style={[TYPE.sub, { color: c.muted }]}>붙어 있던 영상은 지우지 않고 그대로 남아요.</Text> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 12, right: 12, borderRadius: 30, paddingTop: 8, paddingHorizontal: 14, paddingBottom: 14 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  x: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  xDot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  datePill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 7, minHeight: 34, paddingHorizontal: 14, borderRadius: 17, marginTop: 2, marginBottom: 10 },
  tabs: { flexDirection: 'row', borderRadius: 20, padding: 4, gap: 4, marginBottom: 10 },
  tab: { flex: 1, minHeight: 44, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6 },
  tabNarrow: { flex: 0, width: 52 },
  tabNum: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10 },
  bannerBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  box: { borderRadius: 24, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 16, gap: 14, overflow: 'hidden' },
  boxHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  textBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingLeft: 10 },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typeTile: { flexGrow: 1, flexBasis: '45%', minHeight: 64, borderRadius: 16, borderWidth: 1.5, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 12, paddingRight: 14 },
  typeIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  measured: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, padding: 12, minHeight: 44 },
  countCenter: { alignItems: 'center' },
  countField: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 6, minWidth: 150, minHeight: 64, borderRadius: 18, paddingHorizontal: 18 },
  ruler: { height: 64, marginHorizontal: -18, justifyContent: 'center' },
  tick: { width: TICK, height: 64, alignItems: 'center' },
  tickLine: { marginTop: 6, width: 2, height: 12, borderRadius: 1 },
  tickMid: { height: 20 },
  tickMajor: { height: 28 },
  tickLabel: { position: 'absolute', top: 38, width: 40, textAlign: 'center', fontVariant: ['tabular-nums'] },
  needle: { position: 'absolute', left: '50%', top: 0, width: 4, height: 38, marginLeft: -2, borderRadius: 2 },
  fade: { position: 'absolute', top: 0, bottom: 0 },
  effortRow: { height: 76, marginHorizontal: -18, justifyContent: 'center' },
  effortCell: { width: CELL, height: 76, alignItems: 'center', justifyContent: 'center' },
  effortDot: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  effortDotOn: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  extrasWrap: { gap: 8, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  extras: { flexDirection: 'row', gap: 8 },
  extra: { flex: 1, minHeight: 72, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 8 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  prev: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 52, paddingHorizontal: 16, borderRadius: 16 },
  restHead: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  restEmblem: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  oneTypes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  oneType: { flexGrow: 1, flexBasis: '22%', minWidth: 64, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  moreToggle: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  memo: { minHeight: 88, borderRadius: 14, paddingHorizontal: 14, paddingTop: 12, fontSize: 17, textAlignVertical: 'top' },
});
