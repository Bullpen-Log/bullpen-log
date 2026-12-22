import { showAppAlert } from '~/shell/app-dialog';
import { Icon } from '~/shell/icon';
import { Image } from 'expo-image';
import { type Href, router, Stack, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AppProfile } from '@/app/actions/profile';
import { APP_API_HEADER, APP_API_LEVEL } from '@/lib/app-api';
import { MAX_NICKNAME, SEX_OPTIONS } from '@/lib/profile';
import { fromLength, fromWeight, round1, toLength, toWeight } from '@/lib/units';
import { usePrefs } from '~/lib/prefs';
import { LoadState, useLoad } from '~/community/parts';
import { rpc, RpcError, syncSession } from '~/lib/rpc';
import { SITE_URL } from '~/lib/site';
import { RADIUS, SPACE, TYPE, usePalette, type Palette } from '~/lib/ui';
import { useWeightUnit } from '~/lib/weight-unit';
import { setMenuNickname } from '~/shell/menu-store';
import { leaveTo } from '~/shell/web-nav';
import { READABLE } from '~/lib/layout';

/**
 * 내 정보(앱 화면) — 웹 내 정보 창(components/profile-panel.tsx)의 사진 · 기본 정보 · 몸을 옮겼다. 저장은 같은 검사의 profile.updateAppProfile,
 * 사진은 웹과 같은 길(/api/profile/avatar-url 서명 주소로 PUT → profile.saveAvatar). 비밀번호 · 로그아웃 · 탈퇴는 앱 계정 화면(account.tsx).
 * 키 · 몸무게는 설정의 길이 · 무게 단위대로(웹 profile-form.tsx 와 같다, 저장은 cm · kg).
 */
type Loaded = ({ ok: true } & AppProfile) | { ok: false; to: string };

export default function ProfileScreen() {
  const c = usePalette();
  const { data, error, reload } = useLoad<Loaded>('profile.loadAppProfile');
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      {data ? <Body key={data.email} p={data} reload={reload} c={c} /> : <><ProfileHeader c={c} /><LoadState error={error} onRetry={reload} c={c} /></>}
    </View>
  );
}

function ProfileHeader({ c, onBack = () => router.back(), onSave, saving, busy }: {
  c: Palette;
  onBack?: () => void;
  onSave?: () => void;
  saving?: boolean;
  busy?: boolean;
}) {
  return (
    <View style={[st.header, READABLE]}>
      <Pressable accessibilityRole="button" accessibilityLabel="뒤로 가기" onPress={onBack} disabled={busy} style={st.headerButton}>
        <Icon name="chevron-left" color={c.link} size={24} />
      </Pressable>
      <Text accessibilityRole="header" style={[st.title, { color: c.ink }]}>프로필 설정</Text>
      <View style={st.headerButton}>
        {saving ? <ActivityIndicator accessibilityLabel="저장 중" color={c.link} /> : onSave ? (
          <Pressable accessibilityRole="button" disabled={busy} onPress={onSave} style={st.headerButton}>
            <Text style={[TYPE.card, { color: busy ? c.muted : c.link, fontWeight: '600' }]}>저장</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

type Fields = {
  nickname: string;
  year: string;
  month: string;
  day: string;
  sex: AppProfile['sex'];
  height: string;
  weight: string;
};

function Body({ p, reload, c }: { p: AppProfile; reload: () => void; c: Palette }) {
  const inset = useSafeAreaInsets();
  const unit = useWeightUnit();
  const lengthUnit = usePrefs().length;
  const [override, setOverride] = useState<{ base: AppProfile; next: AppProfile } | null>(null);
  const saved = override?.base === p ? override.next : p;
  const [draft, setDraft] = useState<Partial<Fields>>({});
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const busy = saving || photoBusy;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [year = '', month = '', day = ''] = saved.birthDate.split('-');
  const base: Fields = {
    nickname: saved.nickname, year, month, day, sex: saved.sex,
    height: saved.heightCm == null ? '' : String(round1(toLength(saved.heightCm, lengthUnit))),
    weight: saved.weightKg == null ? '' : String(round1(toWeight(saved.weightKg, unit))),
  };
  const fields = { ...base, ...draft };
  const dirty = Object.keys(draft).length > 0;

  function change<K extends keyof Fields>(key: K, value: Fields[K]) {
    setMsg(null);
    setDraft((current) => {
      const next = { ...current, [key]: value };
      if (value === base[key]) delete next[key];
      return next;
    });
  }

  const back = useCallback(() => {
    if (busy) return;
    if (!dirty) return router.back();
    Keyboard.dismiss();
    showAppAlert('수정한 내용을 버릴까요?', '저장하지 않은 변경 사항이 사라집니다.', [
      { text: '계속 수정', style: 'cancel' },
      { text: '변경 내용 버리기', style: 'destructive', onPress: () => router.back() },
    ]);
  }, [busy, dirty]);

  useFocusEffect(useCallback(() => {
    if (!dirty && !busy) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => listener.remove();
  }, [back, busy, dirty]));

  const save = async () => {
    if (busy || submitting.current || !dirty) return;
    Keyboard.dismiss();
    const { nickname, year, month, day, sex, height, weight } = fields;
    const birthDate = year && month && day ? [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-') : '';
    // 편집하지 않은 측정값은 표시 단위의 반올림을 거치지 않는다.
    const cm = draft.height === undefined ? saved.heightCm : height === '' ? null : Math.round(fromLength(Number(height), lengthUnit));
    const kg = draft.weight === undefined ? saved.weightKg : weight === '' ? null : round1(fromWeight(Number(weight), unit));
    submitting.current = true;
    setSaving(true);
    setMsg(null);
    try {
      const r = await rpc<{ error?: string; success?: string } | undefined>('profile.updateAppProfile', {
        nickname: nickname.trim(),
        birthDate,
        sex: sex ?? '',
        heightCm: cm == null ? '' : String(cm),
        weightKg: kg == null ? '' : String(kg),
      });
      if (!r?.success || r.error) {
        setMsg({ ok: false, text: r?.error || '저장 결과를 확인할 수 없습니다.' });
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setMenuNickname(nickname.trim());
      setOverride({ base: p, next: { ...saved, nickname: nickname.trim(), birthDate, sex, heightCm: cm, weightKg: kg } });
      setDraft({});
      setMsg({ ok: true, text: '저장했습니다' });
      reload();
    } catch (e) {
      if (e instanceof RpcError && e.code === 'redirect') return leaveTo(e.to ?? '/login');
      setMsg({ ok: false, text: '저장하지 못했습니다. 입력한 내용은 유지됩니다.' });
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  const group = [st.group, { borderColor: c.line, backgroundColor: c.card }];
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ gestureEnabled: !dirty && !busy }} />
      <ProfileHeader c={c} onBack={back} onSave={dirty ? save : undefined} busy={busy} saving={saving} />
      {msg ? (
        <Text accessibilityRole="alert" style={[st.message, { color: msg.ok ? c.ok : c.danger }]}>{msg.text}</Text>
      ) : null}
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={[st.content, READABLE, { paddingBottom: inset.bottom + 32 }]}
      >
        <Identity profile={saved} c={c} reload={reload} saving={saving} photoBusy={photoBusy} setPhotoBusy={setPhotoBusy} />
        <View style={group}>
          <Field label="닉네임" c={c} first>
            <TextInput
              editable={!saving}
              value={fields.nickname}
              onChangeText={(value) => change('nickname', value)}
              maxLength={MAX_NICKNAME}
              accessibilityLabel="닉네임"
              placeholder="닉네임 입력"
              placeholderTextColor={c.muted}
              style={[st.input, { color: c.ink }]}
              textContentType="nickname"
              returnKeyType="done"
            />
          </Field>
          <Field label="생년월일" c={c}>
            <View style={st.date}>
              {dateParts.map(({ key, label, placeholder }) => (
                <View key={key} style={st.datePart}>
                  <TextInput
                    editable={!saving}
                    value={fields[key]}
                    onChangeText={(value) => change(key, value.replace(/\D/g, ''))}
                    accessibilityLabel={label}
                    keyboardType="number-pad"
                    selectTextOnFocus
                    maxLength={placeholder.length}
                    placeholder={placeholder}
                    placeholderTextColor={c.muted}
                    style={[st.dateInput, key === 'year' && st.year, { color: c.ink }]}
                  />
                  {key !== 'day' ? <Text style={{ color: c.muted }}>.</Text> : null}
                </View>
              ))}
            </View>
          </Field>
          <Field label="성별" c={c}>
            <View style={st.options}>
              {SEX_OPTIONS.map(({ name, value }) => {
                const selected = fields.sex === value;
                return (
                  <Pressable
                    key={value}
                    disabled={saving}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => { Keyboard.dismiss(); change('sex', value); }}
                    style={st.option}
                  >
                    <Text style={[st.choice, { color: selected ? c.link : c.muted, backgroundColor: selected ? c.skyTint : c.chip }]}>{name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Field>
        </View>
        <View style={group}>
          {(['height', 'weight'] as const).map((key) => {
            const label = key === 'height' ? '키' : '몸무게';
            const suffix = key === 'height' ? lengthUnit : unit;
            return (
              <Field key={key} label={label} c={c} first={key === 'height'}>
                <TextInput
                  editable={!saving}
                  accessibilityLabel={label}
                  accessibilityHint={suffix}
                  value={fields[key]}
                  keyboardType="decimal-pad"
                  onChangeText={(value) => change(key, value.replace(',', '.').replace(/[^0-9.]/g, ''))}
                  selectTextOnFocus
                  placeholder="선택"
                  placeholderTextColor={c.muted}
                  style={[st.input, { color: c.ink }]}
                />
                <Text style={[st.unit, { color: c.muted }]}>{suffix}</Text>
              </Field>
            );
          })}
        </View>
        <View style={group}>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => router.push('/account' as Href)}
            style={({ pressed }) => [st.row, pressed && { backgroundColor: c.skyTint }]}
          >
            <Text style={[st.label, { color: c.ink, flex: 1 }]}>계정 관리</Text>
            <Icon name="chevron-right" size={17} color={c.muted} />
          </Pressable>
        </View>
        {saved.isAdmin ? <Text style={[TYPE.sub, { color: c.muted }]}>관리자 계정입니다. 트레이닝 영상과 메카닉 가이드를 올리고 지울 수 있습니다.</Text> : null}
      </ScrollView>
    </View>
  );
}

const dateParts = [
  { key: 'year', label: '태어난 해', placeholder: 'YYYY' },
  { key: 'month', label: '태어난 달', placeholder: 'MM' },
  { key: 'day', label: '태어난 날', placeholder: 'DD' },
] as const;

function Field({ label, first, children, c }: { label: string; first?: boolean; children: ReactNode; c: Palette }) {
  return (
    <View style={[st.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <Text style={[st.label, { color: c.ink }]}>{label}</Text>
      {children}
    </View>
  );
}

function Identity({ profile, reload, saving, photoBusy, setPhotoBusy, c }: {
  profile: AppProfile;
  reload: () => void;
  saving: boolean;
  photoBusy: boolean;
  setPhotoBusy: (busy: boolean) => void;
  c: Palette;
}) {
  const { nickname, email, avatarUrl: url } = profile;
  const [photo, setPhoto] = useState<string | null>();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const shown = photo === undefined ? url : photo;

  const savePhoto = async (path: string | null, uri: string | null) => {
    const result = await rpc<{ error?: string; success?: string }>('profile.saveAvatar', path);
    if (result?.error || !result?.success) throw new Error(result?.error || '사진 변경 결과를 확인할 수 없습니다.');
    setPhoto(uri);
    setNotice(uri ? '사진을 저장했습니다' : '사진을 지웠습니다');
    reload();
  };

  const pick = async () => {
    setError(null);
    setNotice(null);
    setPhotoBusy(true);
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
      const asset = r.canceled ? null : r.assets[0];
      if (!asset) return;
      const blob = await (await fetch(asset.uri)).blob();
      const type = blob.type === 'image/png' ? 'image/png' : 'image/jpeg';
      await syncSession();
      const res = await fetch(`${SITE_URL}/api/profile/avatar-url`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', [APP_API_HEADER]: String(APP_API_LEVEL) },
        body: JSON.stringify({ fileSize: blob.size, fileType: type }),
      });
      const target = (await res.json().catch(() => ({}))) as { signedUrl?: string; path?: string; error?: string };
      if (!res.ok || !target.signedUrl || !target.path) throw new Error(target.error ?? '업로드 주소를 받지 못했습니다.');
      const put = await fetch(target.signedUrl, { method: 'PUT', headers: { 'content-type': type }, body: blob });
      if (!put.ok) throw new Error(`사진을 올리지 못했습니다 (${put.status}).`);
      await savePhoto(target.path, asset.uri);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      setError(e instanceof RpcError && e.code === 'offline' ? '신호가 약해 올리지 못했습니다.' : e instanceof Error ? e.message : '사진을 바꾸지 못했습니다.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const photoMenu = () => showAppAlert('프로필 사진', '선택한 사진은 바로 저장됩니다.', [
    { text: shown ? '사진 바꾸기' : '사진 올리기', onPress: () => void pick() },
    ...(shown ? [{ text: '사진 지우기', style: 'destructive' as const, onPress: () => remove() }] : []),
    { text: '취소', style: 'cancel' },
  ]);

  const remove = () =>
    showAppAlert('사진을 지울까요?', undefined, [
      { text: '취소', style: 'cancel' },
      {
        text: '지우기',
        style: 'destructive',
        onPress: async () => {
          setError(null);
          setNotice(null);
          setPhotoBusy(true);
          try {
            await savePhoto(null, null);
          } catch (e) {
            setError(e instanceof Error ? e.message : '사진을 지우지 못했습니다.');
          } finally {
            setPhotoBusy(false);
          }
        },
      },
    ]);

  return (
    <View style={st.identity}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="프로필 사진 편집"
        onPress={() => { Keyboard.dismiss(); photoMenu(); }}
        disabled={saving || photoBusy}
        accessibilityState={{ busy: photoBusy }}
        style={({ pressed }) => [st.photo, pressed && { opacity: 0.7 }]}
      >
        <View style={[st.avatar, { backgroundColor: c.skyTint, borderColor: c.line }]}>
          {shown
            ? <Image source={{ uri: shown }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
            : <Icon name="user-round" size={38} color={c.link} />}
        </View>
        <View style={[st.camera, { backgroundColor: c.action, borderColor: c.page }]}>
          {photoBusy ? <ActivityIndicator size="small" color={c.onAction} /> : <Icon name="camera" color={c.onAction} size={15} />}
        </View>
      </Pressable>
      <Text style={[st.name, { color: c.ink }]}>{nickname || '내 프로필'}</Text>
      <Text style={[st.email, { color: c.muted }]}>{email}</Text>
      {error ? <Text accessibilityRole="alert" style={{ color: c.danger }}>{error}</Text> : null}
      {notice ? <Text accessibilityRole="alert" style={{ color: c.ok }}>{notice}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: 12, paddingHorizontal: 4 },
  headerButton: { minWidth: 52, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontWeight: '600', fontSize: 17 },
  message: { textAlign: 'center', paddingHorizontal: SPACE.side, paddingVertical: 4 },
  content: { paddingHorizontal: SPACE.side, paddingTop: 20, gap: SPACE.gap },
  identity: { alignItems: 'center', gap: 4, paddingBottom: 10 },
  photo: { marginBottom: 10 },
  avatar: { width: 80, height: 80, borderRadius: 40, borderWidth: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  camera: { position: 'absolute', bottom: -2, right: -2, width: 28, height: 28, borderRadius: 14, borderWidth: 2, justifyContent: 'center', alignItems: 'center' },
  name: { ...TYPE.card, textAlign: 'center' },
  email: { fontSize: 15, textAlign: 'center' },
  group: { borderWidth: 1, borderRadius: RADIUS.inset, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', alignContent: 'center', flexWrap: 'wrap', minHeight: 52, paddingHorizontal: 16, columnGap: 8, paddingVertical: 4 },
  label: { fontSize: 16 },
  input: { flex: 1, minWidth: 90, minHeight: 44, textAlign: 'right', fontSize: 16, paddingVertical: 6 },
  unit: { fontSize: 15 },
  date: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  datePart: { flexDirection: 'row', alignItems: 'center' },
  dateInput: { minWidth: 44, minHeight: 44, fontSize: 16, textAlign: 'center', fontVariant: ['tabular-nums'] },
  year: { minWidth: 60 },
  options: { marginLeft: 'auto', flexDirection: 'row', gap: 6 },
  option: { minHeight: 44, justifyContent: 'center' },
  choice: { minWidth: 48, paddingVertical: 6, paddingHorizontal: 12, fontSize: 15, fontWeight: '600', borderRadius: 12, textAlign: 'center', overflow: 'hidden' },
});
