import { useLocalSearchParams, useRouter } from 'expo-router';

import { RestoreWizard } from '@/features/backup/RestoreWizard';
import { expoDocumentPicker } from '@/platform';
import { AppScreen, strings } from '@/ui';

/**
 * The restore wizard on its own screen, reached from the Backup screen and from Onboarding.
 *
 * `?mode=onboarding` is the new-phone path: Replace is the only option and a successful restore
 * lands on Home instead of going back to a setup flow that no longer applies.
 */
export default function RestoreRoute() {
  const router = useRouter();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const onboarding = mode === 'onboarding';

  return (
    <AppScreen
      title={strings.backup.restoreTitle}
      onBack={() => router.back()}
      testID="screen-restore"
    >
      <RestoreWizard
        picker={expoDocumentPicker}
        onlyReplace={onboarding}
        // The summary stays on screen in both modes; closing it either returns to the Backup screen
        // or, on a new phone, lands on Home (onboarding has nothing left to ask).
        onClose={() => {
          if (onboarding) router.replace('/(tabs)/home');
          else router.back();
        }}
        onCancel={() => router.back()}
      />
    </AppScreen>
  );
}
