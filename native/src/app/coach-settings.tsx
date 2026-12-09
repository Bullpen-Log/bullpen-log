import { router } from 'expo-router';
import { CoachSettingsContent } from '~/coach/settings-content';

export default function CoachSettingsScreen() {
  return <CoachSettingsContent onClose={() => router.back()} onConsent={() => router.push('/coach-chat')} />;
}
