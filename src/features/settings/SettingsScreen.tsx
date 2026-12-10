import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';

import { eraseAllRows, getAppDatabase, getFileStore, requireRepositories } from '@/data';
import { BMI_PRESETS, type BmiPreset, UNIT_SYSTEMS, type UnitSystem } from '@/domain';
import { useSession } from '@/lib/session';
import { expoAppDataFiles } from '@/platform';
import {
  AppBanner,
  AppButton,
  AppCard,
  AppChoiceGrid,
  AppField,
  AppLogo,
  AppScreen,
  AppSectionHeader,
  AppSheet,
  AppText,
  strings,
} from '@/ui';

import { createEraseDataService } from './eraseDataService';

const UNIT_LABELS: Record<UnitSystem, string> = {
  metric: strings.settings.unitsMetric,
  imperial: strings.settings.unitsImperial,
};

const PRESET_LABELS: Record<BmiPreset, string> = {
  asian: strings.settings.bmiAsian,
  who: strings.settings.bmiWho,
};

const UNIT_OPTIONS = UNIT_SYSTEMS.map((value) => ({ value, label: UNIT_LABELS[value] }));
const PRESET_OPTIONS = BMI_PRESETS.map((value) => ({ value, label: PRESET_LABELS[value] }));

/** Version and build come from the app config, so About can never disagree with the artifact. */
const appVersion = Constants.expoConfig?.version ?? '—';
const appBuild = String(
  Constants.expoConfig?.ios?.buildNumber ?? Constants.expoConfig?.android?.versionCode ?? '—',
);

/** Units, BMI reference and the privacy statement. */
export function SettingsScreen() {
  const { unitSystem, bmiPreset, refresh } = useSession();
  const [eraseStep, setEraseStep] = useState<'closed' | 'explain' | 'confirm'>('closed');
  const [eraseWord, setEraseWord] = useState('');
  const [eraseError, setEraseError] = useState<string | null>(null);

  const save = (patch: { unitSystem?: UnitSystem; bmiPreset?: BmiPreset }) => {
    const result = requireRepositories().settings.updateSettings(patch);
    if (result.ok) refresh();
  };

  const closeErase = () => {
    setEraseStep('closed');
    setEraseWord('');
    setEraseError(null);
  };

  const eraseEverything = () => {
    const database = getAppDatabase();
    if (!database.ok) {
      setEraseError(strings.settings.eraseFailed);
      return;
    }
    const service = createEraseDataService({
      eraseRows: () => eraseAllRows(database.value),
      files: getFileStore(),
      appData: expoAppDataFiles,
      onErased: () => {
        // Re-read the session: with no person and no settings row the app is not onboarded, and
        // `app/index.tsx` sends the user to onboarding on the next render.
        refresh();
        router.replace('/');
      },
    });
    const result = service.eraseAll();
    if (!result.ok) {
      setEraseError(strings.settings.eraseFailed);
      return;
    }
    closeErase();
  };

  return (
    <AppScreen title={strings.settings.title} testID="screen-settings">
      <AppSectionHeader title={strings.settings.units} />
      <AppChoiceGrid
        options={UNIT_OPTIONS}
        selected={unitSystem}
        onSelect={(value) => save({ unitSystem: value })}
        columns={2}
        testIDPrefix="units"
      />

      <AppSectionHeader title={strings.settings.bmiPreset} />
      <AppChoiceGrid
        options={PRESET_OPTIONS}
        selected={bmiPreset}
        onSelect={(value) => save({ bmiPreset: value })}
        columns={2}
        testIDPrefix="bmi-preset"
      />
      <AppText variant="caption" color="muted">
        {strings.settings.bmiHint}
      </AppText>

      <AppSectionHeader title={strings.settings.about} />
      <AppCard testID="about-card">
        <AppLogo size={56} />
        <AppText variant="label">{`${strings.settings.version} ${appVersion} (${strings.settings.build} ${appBuild})`}</AppText>
        <AppText variant="body" color="muted">
          {strings.settings.privacyBody}
        </AppText>
        <AppText variant="caption" color="muted">
          {strings.settings.drugNamesSource}
        </AppText>
        <AppText
          variant="caption"
          color="muted"
          accessibilityLabel={strings.settings.creditLineLabel}
          testID="about-credit"
        >
          {strings.settings.creditLine}
        </AppText>
      </AppCard>

      <AppText variant="caption" color="muted">
        {strings.app.disclaimer}
      </AppText>

      {/* Danger zone (P10): separated, labelled, and behind two confirmations and a typed word. */}
      <AppSectionHeader title={strings.settings.dangerZone} />
      <AppCard variant="quiet" testID="danger-zone">
        <AppText variant="body">{strings.settings.eraseBody}</AppText>
        <AppButton
          label={strings.settings.eraseTitle}
          variant="danger"
          onPress={() => setEraseStep('explain')}
          testID="erase-data"
        />
      </AppCard>
      {eraseError ? <AppBanner tone="danger" message={eraseError} testID="erase-error" /> : null}

      <AppSheet
        visible={eraseStep === 'explain'}
        onDismiss={closeErase}
        title={strings.settings.eraseTitle}
        testID="erase-sheet"
      >
        <AppText variant="body">{strings.settings.eraseBody}</AppText>
        <AppButton
          label={strings.settings.eraseBackUpFirst}
          variant="secondary"
          onPress={() => {
            closeErase();
            router.push('/backup');
          }}
          testID="erase-back-up-first"
        />
        <AppButton
          label={strings.settings.eraseContinue}
          variant="danger"
          onPress={() => setEraseStep('confirm')}
          testID="erase-continue"
        />
        <AppButton
          label={strings.common.cancel}
          variant="quiet"
          onPress={closeErase}
          testID="erase-cancel"
        />
      </AppSheet>

      <AppSheet
        visible={eraseStep === 'confirm'}
        onDismiss={closeErase}
        title={strings.settings.eraseConfirmTitle}
        testID="erase-confirm-sheet"
      >
        <AppText variant="body">{strings.settings.eraseConfirmBody}</AppText>
        <AppField
          label={strings.settings.eraseTypeWord}
          value={eraseWord}
          onChangeText={setEraseWord}
          autoCapitalize="characters"
          testID="erase-word"
        />
        <AppButton
          label={strings.settings.eraseAction}
          variant="danger"
          disabled={eraseWord.trim().toUpperCase() !== strings.settings.eraseWord}
          onPress={eraseEverything}
          testID="erase-confirm"
        />
        <AppButton
          label={strings.common.cancel}
          variant="quiet"
          onPress={closeErase}
          testID="erase-cancel-confirm"
        />
      </AppSheet>
    </AppScreen>
  );
}
