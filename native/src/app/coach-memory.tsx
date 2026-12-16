import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { coachLocalOf, rememberCoachFixture } from '~/coach/chat-fixture';
import { CoachMemorySettings } from '~/coach/memory-settings';
import { applyDevLanguageParam } from '~/lib/app-language';

/**
 * 코치가 기억하는 것(주소로 바로 여는 길 — 보통은 코치 설정 안에서 연다, coach/settings-content.tsx). COACH-V2-5000-R2.
 * 개발 빌드에서만: ?fixture=local… 이면 이 기기 안의 코치(공유 DB · AI 없음, coach/chat-fixture-local.ts), ?lang=en|ja|ko|device 면 코치 화면 언어.
 */
export default function CoachMemoryScreen() {
  const params = useLocalSearchParams<{ fixture?: string; lang?: string }>();
  useState(() => {
    rememberCoachFixture(coachLocalOf(params.fixture));
    return null;
  });
  useEffect(() => applyDevLanguageParam(params.lang), [params.lang]);
  return <CoachMemorySettings back="close" onBack={() => router.back()} />;
}
