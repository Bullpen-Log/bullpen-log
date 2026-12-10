import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { coachLocalOf, rememberCoachFixture } from '~/coach/chat-fixture';
import { CoachNotifySettings } from '~/coach/notify-settings';
import { applyDevLanguageParam } from '~/lib/app-language';

/**
 * 코치 알림 시간 화면(주소로 바로 여는 길 — 보통은 코치 설정 안에서 연다, coach/settings-content.tsx). 2026-12-11 COACH-FINAL-DEC11.
 * 개발 빌드에서만: ?fixture=local… 이면 이 기기 안의 코치(공유 DB · AI 없음, coach/chat-fixture-local.ts), ?lang=en|ja|ko|device 면 코치 화면 언어.
 */
export default function CoachNotifyScreen() {
  const params = useLocalSearchParams<{ fixture?: string; lang?: string }>();
  useState(() => {
    rememberCoachFixture(coachLocalOf(params.fixture));
    return null;
  });
  useEffect(() => applyDevLanguageParam(params.lang), [params.lang]);
  return <CoachNotifySettings back="close" onBack={() => router.back()} />;
}
