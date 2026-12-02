import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { requireRepositories } from '@/data';
import { shouldRemindBackup } from '@/domain';
import { formatDisplayDate, formatDisplayDateTime, todayIso } from '@/lib/dates';
import { useSession } from '@/lib/session';
import {
  AppBadge,
  AppButton,
  AppChip,
  AppEmptyState,
  AppListRow,
  AppReminderCard,
  AppScreen,
  AppSectionHeader,
  AppText,
  recordKindLabel,
  spacing,
  strings,
} from '@/ui';

import { SnapshotCard } from './SnapshotCard';

/**
 * Home: the health snapshot, the backup reminder and the most recent records.
 *
 * Current medication lives on **Profile**, not here (ADR-073): a medication list is something the user
 * acts on (a course ends, a drug is stopped), and Home is a read-only summary of where things stand.
 */
export function HomeScreen() {
  const { personId, personName, unitSystem, bmiPreset, refresh } = useSession();
  const router = useRouter();
  const id = personId ?? '';
  const today = useMemo(() => todayIso(), []);

  const people = useQuery({
    queryKey: ['people'],
    queryFn: () => requireRepositories().people.list(),
  });
  // One snapshot for the card and the medication chips: Home and Profile read the same query
  // shape, so they cannot disagree about the newest value (ADR-038).
  const profile = useQuery({
    queryKey: ['profile', id, today, bmiPreset],
    queryFn: () => requireRepositories().profile.snapshot(id, { today, bmiPreset }),
    enabled: id !== '',
  });
  const recent = useQuery({
    queryKey: ['records', id, 'recent'],
    queryFn: () => requireRepositories().records.recent(id, 4),
    enabled: id !== '',
  });
  // Counts and the backup stamp only: enough for the reminder, cheap enough for every Home render.
  const backupState = useQuery({
    queryKey: ['backup-state'],
    queryFn: () => {
      const repositories = requireRepositories();
      return {
        recordCount: repositories.backup.counts().record ?? 0,
        lastBackupAt: repositories.settings.getSettings().lastBackupAt,
        // Read here rather than in render: the reminder compares against "now", and a render must
        // stay pure for the React Compiler.
        now: Date.now(),
      };
    },
  });

  const [reminderDismissed, setReminderDismissed] = useState(false);

  if (!personId) {
    return (
      <AppScreen title={strings.app.name}>
        <AppEmptyState title={strings.common.loading} />
      </AppScreen>
    );
  }

  const snapshot = profile.data ?? null;

  return (
    <AppScreen title={strings.home.greeting(personName)} testID="screen-home">
      <SnapshotCard
        heightCm={snapshot?.heightCm ?? null}
        weightKg={snapshot?.weightKg ?? null}
        bloodType={snapshot?.bloodType ?? null}
        lastBp={snapshot?.bloodPressure ?? null}
        unitSystem={unitSystem}
        bmiPreset={bmiPreset}
        testID="snapshot-card"
      />

      {/* In-app reminder (never a notification): shown when records exist and the last backup is
          missing or over 30 days old. "Later" hides it until the next launch. */}
      {backupState.data &&
      !reminderDismissed &&
      shouldRemindBackup({
        recordCount: backupState.data.recordCount,
        lastBackupAt: backupState.data.lastBackupAt,
        now: backupState.data.now,
      }) ? (
        <AppReminderCard
          title={strings.backup.reminderTitle}
          message={
            backupState.data.lastBackupAt === null
              ? strings.backup.reminderBody
              : strings.backup.reminderOld(formatDisplayDateTime(backupState.data.lastBackupAt))
          }
          actionLabel={strings.backup.reminderAction}
          onAction={() => router.push('/backup')}
          dismissLabel={strings.backup.reminderLater}
          onDismiss={() => setReminderDismissed(true)}
          testID="backup-reminder"
        />
      ) : null}

      {people.data && people.data.length > 1 ? (
        <View style={styles.chips}>
          {people.data.map((person) => (
            <AppChip
              key={person.id}
              label={person.name}
              selected={person.id === personId}
              onPress={() => {
                const result = requireRepositories().settings.updateSettings({
                  activePersonId: person.id,
                });
                if (result.ok) refresh();
              }}
            />
          ))}
        </View>
      ) : null}

      <AppSectionHeader
        title={strings.home.recentRecords}
        actionLabel={strings.home.viewAll}
        onAction={() => router.push('/(tabs)/records')}
      />
      {recent.data && recent.data.length > 0 ? (
        <View style={styles.list} testID="recent-records">
          {recent.data.map((record) => (
            <AppListRow
              key={record.id}
              badge={<AppBadge label={recordKindLabel(record.kind)} tone="primary" />}
              title={record.title}
              meta={formatDisplayDate(record.date)}
              onPress={() => router.push(`/record/${record.id}`)}
              testID={`record-row-${record.id}`}
            />
          ))}
        </View>
      ) : (
        <AppText variant="body" color="muted">
          {strings.home.noRecords}
        </AppText>
      )}

      <View style={styles.actions}>
        <AppButton
          label={strings.home.exportPdf}
          variant="secondary"
          onPress={() => router.push('/export')}
          testID="home-export"
        />
        <AppButton
          label={strings.home.backup}
          variant="secondary"
          onPress={() => router.push('/backup')}
          testID="home-backup"
        />
      </View>
      <AppText variant="caption" color="muted">
        {strings.app.disclaimer}
      </AppText>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  list: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
