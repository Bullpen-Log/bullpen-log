import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { coachLocalOf, rememberCoachFixture } from '~/coach/chat-fixture';
import { CoachSettingsContent } from '~/coach/settings-content';
import { applyDevLanguageParam } from '~/lib/app-language';

/**
 * 코치 설정 화면(주소로 바로 여는 길). 개발 빌드에서만: ?fixture=local… 이면 이 기기 안의 코치(공유 DB · AI 없음), ?lang=en|ja|ko|device 면 코치 화면 언어
 * (2026-12-11 COACH-FINAL-DEC11 — 시뮬레이터 확인용, 실제 앱에서는 무시한다).
 */
export default function CoachSettingsScreen() {
  const params = useLocalSearchParams<{ fixture?: string; lang?: string }>();
  useState(() => {
    rememberCoachFixture(coachLocalOf(params.fixture));
    return null;
  });
  useEffect(() => applyDevLanguageParam(params.lang), [params.lang]);
  return <CoachSettingsContent onClose={() => router.back()} onConsent={() => router.push('/coach-chat')} />;
}
