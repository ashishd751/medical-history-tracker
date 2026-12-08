/**
 * Reading one document, with progress and a way out (ADR-064, ADR-065).
 *
 * The scan runs once on mount and every state change comes from its result: nothing here writes a
 * record. On success the prefill goes into the record draft and the form takes over, which is what
 * makes a kill during review survivable. On failure the staged file is offered to the form instead
 * of being thrown away.
 */
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { requireRepositories } from '@/data';
import type { ExtractionKind } from '@/domain';
import { userMessage } from '@/lib/errors';
import { uuidv7 } from '@/lib/ids';
import { useSession } from '@/lib/session';
import { AppBanner, AppButton, AppScreen, AppText, spacing, strings } from '@/ui';

import type { StagedAttachment } from '../attachments/attachmentDraft';
import { type DraftPayload, emptyForm } from '../recordFormMapping';
import { createScanDeps } from './scanDeps';
import { prefillFromExtraction, previewRelPathFor } from './scanPrefill';
import { scanDocument, type ScanOutcome, type ScanProgress, type ScanSource } from './scanService';

export interface ScanScreenProps {
  readonly source: ScanSource;
  readonly kind: ExtractionKind | null;
}

interface ScanFailure {
  readonly message: string;
  /** Empty when the picker never produced a file, so there is nothing to attach. */
  readonly staged: readonly StagedAttachment[];
}

/** The one sentence shown while the document is being read. */
export function progressLabel(progress: ScanProgress): string {
  switch (progress.phase) {
    case 'preparing':
      // Android installs its script model through Play services the first time; iOS has none.
      return Platform.OS === 'android' ? strings.scan.preparingAndroid : strings.scan.preparing;
    case 'rendering':
      return strings.scan.renderingPage(progress.page ?? 1);
    case 'reading':
      return strings.scan.readingPage(progress.page ?? 1, progress.pageCount ?? 1);
    case 'parsing':
      return strings.scan.parsing;
  }
}

function persistDraft(payload: DraftPayload): boolean {
  return requireRepositories().settings.saveRecordDraft(JSON.stringify(payload)).ok;
}

/**
 * How long to wait between leaving `/scan` and opening the record form.
 *
 * ADR-079: the delay is not a guess at a slow device — 300 ms is longer than one frame at any
 * refresh rate this app runs at, and the point is that the tab screen is mounted *before* the form
 * is pushed. Pinned by a test in `ScanScreen.test.tsx` so it cannot be quietly deleted.
 */
export const RECORD_FORM_OPEN_DELAY_MS = 300;

/**
 * Leaves `/scan` and then opens the record form, rather than swapping straight to it.
 *
 * On iOS, navigating directly from `/scan` to `/record/new` right after a picker returned left the
 * root view mounted but empty: no JS error, no crash, just a blank screen (reproduced on the
 * simulator with both the photo picker and the document picker; plain `back()` was fine). Returning
 * to the tabs first and opening the form a beat later is stable, and it is the same route the
 * "Fill in manually" button takes. Android is unaffected either way. ADR-079 records the symptom,
 * what was tried, and why the timer is still here.
 */
export function openRecordForm(router: ReturnType<typeof useRouter>): void {
  requestAnimationFrame(() => {
    router.back();
    setTimeout(() => router.push('/record/new'), RECORD_FORM_OPEN_DELAY_MS);
  });
}

export function ScanScreen({ source, kind }: ScanScreenProps) {
  const { personId, unitSystem } = useSession();
  const router = useRouter();
  const [draftId] = useState(() => uuidv7());
  const deps = useMemo(() => createScanDeps(), []);
  const [progress, setProgress] = useState<ScanProgress>({ phase: 'preparing' });
  const [failure, setFailure] = useState<ScanFailure | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const cancelRef = useRef(false);

  useEffect(() => {
    if (!personId) return;
    let active = true;

    const apply = (outcome: ScanOutcome): void => {
      if (!active) return;
      switch (outcome.status) {
        case 'cancelled':
          router.back();
          return;
        case 'denied':
          setFailure({
            message: outcome.limited
              ? strings.attachments.limitedAccess
              : strings.attachments.accessDenied,
            staged: [],
          });
          return;
        case 'failed':
          setFailure({ message: outcome.problem.message, staged: [] });
          return;
        case 'error':
          setFailure({ message: userMessage(outcome.error), staged: outcome.staged });
          return;
        case 'scanned': {
          const first = outcome.staged[0];
          const kept = persistDraft({
            recordId: null,
            draftId,
            writtenAt: Date.now(),
            values: prefillFromExtraction(outcome.extraction, unitSystem),
            attachments: outcome.staged,
            scan: first
              ? {
                  extraction: outcome.extraction,
                  previewRelPath: previewRelPathFor(first),
                  stagedId: first.id,
                  // The detector's verdict is in the extraction; the user has not touched the switch
                  // and has not acknowledged anything yet (ADR-074).
                  handwritingOverride: null,
                  handwritingAcknowledged: false,
                }
              : null,
          });
          if (!kept) {
            // The values would be lost on the next launch, so the files must not linger either.
            void deps.attachments.discardDraft(draftId);
            setFailure({ message: strings.scan.draftFailed, staged: [] });
            return;
          }
          openRecordForm(router);
        }
      }
    };

    const run = async (): Promise<void> => {
      const outcome = await scanDocument(
        {
          ...deps,
          onProgress: (next) => {
            if (active) setProgress(next);
          },
          isCancelled: () => cancelRef.current,
        },
        { source, personId, draftId, existingAttachments: 0, kind },
      );
      apply(outcome);
    };

    void run();
    return () => {
      active = false;
    };
  }, [deps, personId, source, kind, draftId, router, unitSystem]);

  const cancelScan = () => {
    // The service checks this between pages, so a long PDF stops promptly rather than instantly.
    cancelRef.current = true;
    setCancelling(true);
  };

  const leaveAndDiscard = (): void => {
    void (async () => {
      await deps.attachments.discardDraft(draftId);
      router.back();
    })();
  };

  const attachAndFill = (): void => {
    const kept = persistDraft({
      recordId: null,
      draftId,
      writtenAt: Date.now(),
      values: emptyForm(),
      attachments: failure?.staged ?? [],
      scan: null,
    });
    if (!kept) {
      setFailure({ message: strings.scan.draftFailed, staged: failure?.staged ?? [] });
      return;
    }
    openRecordForm(router);
  };

  const canAttach = (failure?.staged.length ?? 0) > 0;
  return (
    <AppScreen
      title={strings.scan.title}
      onBack={failure ? leaveAndDiscard : cancelScan}
      scroll={false}
      safeAreaBottom
      testID="screen-scan"
    >
      <View style={styles.body}>
        {failure ? (
          <AppBanner tone="danger" message={failure.message} testID="scan-failure" />
        ) : (
          <AppText variant="body" testID="scan-progress">
            {progressLabel(progress)}
          </AppText>
        )}
      </View>

      <View style={styles.footer}>
        {failure ? (
          <>
            {canAttach ? (
              <AppButton
                label={strings.scan.attachAndFill}
                onPress={attachAndFill}
                fullWidth
                testID="scan-attach"
              />
            ) : null}
            <AppButton
              label={strings.scan.cancel}
              variant="secondary"
              onPress={leaveAndDiscard}
              fullWidth
              testID="scan-cancel"
            />
          </>
        ) : (
          <AppButton
            label={strings.scan.cancel}
            variant="secondary"
            onPress={cancelScan}
            disabled={cancelling}
            fullWidth
            testID="scan-cancel"
          />
        )}
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', gap: spacing.md },
  footer: { gap: spacing.sm, paddingTop: spacing.md },
});
