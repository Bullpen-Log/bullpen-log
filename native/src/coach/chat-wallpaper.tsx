import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CoachLocale } from '@/lib/coach/locale';
import type { CoachId } from '@/lib/coach/style';
import { TYPE, usePalette, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { CoachBubble, MineBubble } from './chat-bubbles';
import { DM, coachAvatar, dmBubbleWidth } from './chat-edges';
import { useQuietSurface } from './chat-empty';
import { CoachAvatarView } from './chat-veil';
import { CoachGlassButton } from './coach-glass';
import { coachOwnerKey } from './coach-rpc';
import { useCoachPanels } from './coach-panels';
import { dockShellNow, useDockShell } from './dock-store';
import { wallpaperLabels as labels } from './i18n-wallpaper';
import { coachCopy } from './i18n';
import { commitWallpaper, isPickerCopy, validPhoto, wallpaperKey, type WallpaperFiles } from './wallpaper-store';

function storage(key: string) {
  const pref = 'coach.wallpaper.v1.' + key;
  const dir = new Directory(Paths.document, 'coach-wallpaper', ...(key.match(/.{1,96}/g) ?? []));
  const file = (name: string) => new File(dir, name);
  const io: WallpaperFiles = {
    current: async () => {
      const name = await AsyncStorage.getItem(pref);
      return name && validPhoto(name) && file(name).exists ? name : null;
    },
    copy: async (uri, name) => {
      dir.create({ intermediates: true, idempotent: true });
      await new File(uri).copy(file(name));
    },
    select: name => name ? AsyncStorage.setItem(pref, name) : AsyncStorage.removeItem(pref),
    remove: name => { const f = file(name); if (f.exists) f.delete(); },
  };
  return { io, uri: (name: string | null) => name ? file(name).uri : null };
}

type Saved = { key: string; uri: string | null };
const saving = new Set<string>();
const accountKey = (owner: string | null) => owner ? wallpaperKey(coachOwnerKey(owner)) : null;

function releasePickerCopy(uri?: string | null) {
  if (!uri || !isPickerCopy(Paths.cache.uri, uri)) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch { /* It is a disposable picker cache entry. */ }
}

export function useChatWallpaper(enabled: boolean, locale: CoachLocale, coach: CoachId | null) {
  const { owner } = useDockShell();
  const panels = useCoachPanels();
  const key = enabled ? accountKey(owner) : null;
  const [saved, setSaved] = useState<Saved | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    let mounted = true;
    const request = ++generation.current;
    if (!key) return;
    const files = storage(key);
    void files.io.current().then(name => {
      if (mounted && request === generation.current) setSaved({ key, uri: files.uri(name) });
    }).catch(() => {});
    return () => { mounted = false; };
  }, [key]);

  const open = (hold: boolean) => {
    if (!key || panels.active || dockShellNow().owner !== owner) return;
    if (hold) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    panels.show({ kind: 'page', content: (
      <WallpaperPage account={key} coach={coach} locale={locale} close={panels.close}
        onApply={uri => {
          generation.current++;
          setSaved({ key, uri });
        }} />
    ) });
  };
  return {
    uri: key && saved?.key === key ? saved.uri : null,
    button: key ? { label: labels[locale].title, open: () => open(false) } : undefined,
    hold: key ? () => open(true) : undefined,
  };
}

/** Render preview and chat with an identical crop and contrast wash. No remote URLs or image cache. */
export function PhotoBackdrop({ uri, c, loaded, failed }: { uri: string; c: Palette; loaded?: () => void; failed?: () => void }) {
  const quiet = useQuietSurface(c);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <Image key={uri} source={{ uri }} contentFit="cover" cachePolicy="none" accessible={false}
        style={StyleSheet.absoluteFill} onDisplay={loaded} onError={failed} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: c.page, opacity: quiet ? 0.78 : 0.42 }]} />
    </View>
  );
}

function WallpaperPage({ account, locale, coach, onApply, close }: {
  account: string; locale: CoachLocale; coach: CoachId | null; onApply: (uri: string | null) => void; close: () => void;
}) {
  const c = usePalette();
  const t = labels[locale];
  const current = accountKey(useDockShell().owner);
  const [width, setWidth] = useState(0);
  // undefined = chooser, null = preview the default, string = preview a picker file.
  const [draft, setDraft] = useState<string | null | undefined>();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(true);
  const pending = useRef(false);
  const temp = useRef<string | null>(null);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (!pending.current) releasePickerCopy(temp.current);
    };
  }, []);
  useEffect(() => { if (current !== account) close(); }, [account, current, close]);
  const live = () => active.current && accountKey(dockShellNow().owner) === account;
  const back = () => {
    releasePickerCopy(temp.current);
    temp.current = null;
    setDraft(undefined);
    setError('');
    setReady(false);
  };
  const pick = async () => {
    if (pending.current || !live()) return;
    pending.current = true;
    setError('');
    setBusy(true);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, quality: 0.86 });
      if (res.canceled) return;
      const uri = res.assets[0]?.uri;
      if (!uri?.startsWith('file:///')) throw Error('invalid local photo');
      if (!live()) return releasePickerCopy(uri);
      temp.current = uri;
      setReady(false);
      setDraft(uri);
    } catch {
      if (live()) setError(t.error);
    } finally {
      pending.current = false;
      if (live()) setBusy(false);
    }
  };
  const apply = async () => {
    if (draft === undefined || !ready || pending.current || !live() || saving.has(account)) return;
    saving.add(account);
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const files = storage(account);
      const ext = draft?.match(/\.(jpg|jpeg|png|webp|heic|heif|avif)$/i)?.[1].toLowerCase() ?? 'jpg';
      const name = 'photo-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.' + ext;
      const selected = await commitWallpaper(files.io, draft, name, live);
      if (accountKey(dockShellNow().owner) === account) onApply(files.uri(selected));
      releasePickerCopy(temp.current);
      temp.current = null;
      if (live()) close();
    } catch {
      if (live()) setError(t.failed);
    } finally {
      if (!active.current) releasePickerCopy(temp.current);
      saving.delete(account);
      pending.current = false;
      if (live()) setBusy(false);
    }
  };
  if (current !== account) return null;
  const preview = draft !== undefined;
  const maxWidth = dmBubbleWidth(width);
  return (
    <View style={[st.page, { backgroundColor: c.page }]} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {draft ? <PhotoBackdrop c={c} uri={draft} loaded={() => setReady(true)} failed={() => { back(); setError(t.error); }} /> : null}
      <View style={[st.head, { backgroundColor: c.page }]}>
        {preview ? <CoachGlassButton icon="chevron-left" c={c} disabled={busy} label={t.back} onPress={back} /> : <View style={st.spacer} />}
        <Text accessibilityRole="header" style={[TYPE.card, st.title, { color: c.ink }]}>{preview ? t.preview : t.title}</Text>
        <CoachGlassButton icon="x" c={c} disabled={busy} label={coachCopy(locale).close} onPress={close} />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={st.body}>
        {preview ? (
          <View style={st.samples}>
            <MineBubble c={c} maxWidth={maxWidth} text={t.mine} />
            <View style={st.reply}>
              <CoachAvatarView c={c} size={DM.inlineAvatar} avatar={coachAvatar(coach, locale)} />
              <View style={{ flex: 1 }}><CoachBubble c={c} maxWidth={maxWidth} text={t.coach} /></View>
            </View>
          </View>
        ) : (
          <View style={st.options}>
            {(['photo', 'reset'] as const).map(k => (
              <Pressable key={k} accessibilityRole="button" disabled={busy}
                onPress={k === 'photo' ? pick : () => { setError(''); setReady(true); setDraft(null); }}
                style={({ pressed }) => [st.row, { backgroundColor: c.chip, opacity: pressed ? 0.7 : 1 }]}>
                <Icon name={k === 'photo' ? 'image-plus' : 'layers'} size={22} color={c.link} />
                <Text style={[TYPE.body, { color: c.ink, flex: 1, fontWeight: '600' }]}>{t[k]}</Text>
                <Icon name="chevron-right" size={17} color={c.muted} />
              </Pressable>
            ))}
            <Text style={[TYPE.sub, { color: c.muted, marginHorizontal: 6 }]}>{t.scope}</Text>
            {busy ? <ActivityIndicator color={c.link} /> : null}
          </View>
        )}
        {error ? <Text accessibilityRole="alert" style={[TYPE.body, st.alert, { color: c.danger, backgroundColor: c.page }]}>{error}</Text> : null}
      </ScrollView>
      {preview ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t.apply} accessibilityState={{ disabled: busy || !ready }}
          disabled={busy || !ready} onPress={apply} style={({ pressed }) => [st.apply, { backgroundColor: c.action, opacity: pressed ? 0.8 : 1 }]}>
          {busy || !ready ? <ActivityIndicator color={c.onAction} /> : <Text style={[TYPE.body, { color: c.onAction, fontWeight: '700' }]}>{t.apply}</Text>}
        </Pressable>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, paddingBottom: 26 },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingTop: 20, paddingBottom: 10 },
  title: { flex: 1, textAlign: 'center' },
  spacer: { width: 44 },
  body: { flexGrow: 1, justifyContent: 'center', paddingVertical: 12 },
  options: { gap: 12, paddingHorizontal: 16, width: '100%', maxWidth: 540, alignSelf: 'center' },
  row: { minHeight: 58, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center', gap: 14, borderRadius: 20, flexDirection: 'row' },
  samples: { gap: DM.groupGap, paddingHorizontal: DM.gutter, width: '100%', maxWidth: DM.readMax + DM.gutter * 2, alignSelf: 'center' },
  reply: { flexDirection: 'row', alignItems: 'flex-end', gap: DM.avatarGap, paddingLeft: DM.avatarInset },
  apply: { marginHorizontal: 16, minHeight: 48, padding: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  alert: { margin: 16, padding: 10, borderRadius: 12 },
});
