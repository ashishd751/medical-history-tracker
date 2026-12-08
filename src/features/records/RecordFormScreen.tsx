import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { BackHandler, ScrollView, StyleSheet, View } from 'react-native';

import { attachmentPathsOf, getFileStore, requireRepositories } from '@/data';
import {
  type BloodType,
  capOcrText,
  effectiveHandwriting,
  FACILITY_KINDS,
  MAX_ATTACHMENTS_PER_RECORD,
  pendingCheckKeys,
  pendingKeysRemaining,
  type RecordKind,
  requiresBloodTypeConfirmation,
  rowScanKeyOf,
} from '@/domain';
import { todayIso } from '@/lib/dates';
import { uuidv7 } from '@/lib/ids';
import { publishProfileChange } from '@/lib/profileChangeStore';
import { useSession } from '@/lib/session';
import {
  AppBanner,
  AppBloodTypeDialog,
  AppButton,
  AppDialog,
  AppEmptyState,
  AppField,
  AppScreen,
  AppText,
  attachmentRoleLabel,
  spacing,
  strings,
} from '@/ui';

import { getAttachmentService } from './attachments/attachmentDeps';
import type { StagedAttachment } from './attachments/attachmentDraft';
import type { AttachmentGridItem } from './attachments/AttachmentGrid';
import { type AttachmentAction, AttachmentSection } from './attachments/AttachmentSection';
import { MedicationsRepeater } from './form/MedicationsRepeater';
import { ReadingsRepeater } from './form/ReadingsRepeater';
import { type BasicsCheckKey, RecordBasicsFields } from './form/RecordBasicsFields';
import { VitalsFields } from './form/VitalsFields';
import { buildProfileChangeReport, readProfile, undoPlanForRecord } from './profileSync';
import {
  type DraftScan,
  emptyForm,
  parseDraft,
  type RecordProvenance,
  toFormValues,
  toRecordInput,
} from './recordFormMapping';
import { createRecordFormSchema, type RecordFormValues } from './recordFormSchema';
import { ScanReviewSection } from './scan/ScanReviewSection';

const MAX = MAX_ATTACHMENTS_PER_RECORD;

/**
 * How old a draft must be before the form says "Unsaved draft restored."
 *
 * A scan writes the draft and opens the form a moment later; announcing a restore there would be
 * noise. A minute is well past the navigation and well short of "the last time I used this".
 */
const DRAFT_RESUME_NOTICE_MS = 60_000;

/**
 * Create or edit a record.
 *
 * The record, its medications, its readings, its vitals and its attachments are one form and one
 * transaction. Picked files are staged in the draft's folder while the form is open (ADR-030), the
 * draft (including those files) survives a restart (ADR-022), and Save moves the files into place
 * before writing the rows in one transaction — rolling the files back if that transaction fails.
 */
export function RecordFormScreen({ recordId }: { recordId?: string }) {
  const { personId, unitSystem, bmiPreset, refresh } = useSession();
  const router = useRouter();
  const schema = useMemo(() => createRecordFormSchema(unitSystem), [unitSystem]);

  // The repositories are synchronous, so the initial values can be read during render instead
  // of being loaded into the form from an effect (which the compiler lint rule rejects).
  const detail = useMemo(
    () =>
      recordId && personId ? requireRepositories().records.getDetail(personId, recordId) : null,
    [recordId, personId],
  );
  const missing = Boolean(recordId) && detail === null;

  const bootstrap = useMemo<{
    values: RecordFormValues;
    fromDraft: boolean;
    draftId: string;
    staged: readonly StagedAttachment[];
    scan: DraftScan | null;
    draftWrittenAt: number | null;
  }>(() => {
    if (detail) {
      const doctor = detail.record.doctorId
        ? requireRepositories().doctors.getById(detail.record.doctorId)
        : null;
      return {
        values: toFormValues(detail, unitSystem, doctor?.name ?? ''),
        fromDraft: false,
        draftId: uuidv7(),
        staged: [],
        scan: null,
        draftWrittenAt: null,
      };
    }
    if (recordId) {
      return {
        values: emptyForm(),
        fromDraft: false,
        draftId: uuidv7(),
        staged: [],
        scan: null,
        draftWrittenAt: null,
      };
    }
    const draft = parseDraft(requireRepositories().settings.getRecordDraft());
    if (draft && draft.recordId === null) {
      return {
        values: draft.values,
        fromDraft: true,
        // A draft written before Phase 2 has no id; give it one so new files have a home.
        draftId: draft.draftId ?? uuidv7(),
        staged: draft.attachments,
        scan: draft.scan ?? null,
        draftWrittenAt: draft.writtenAt ?? null,
      };
    }
    return {
      values: emptyForm(),
      fromDraft: false,
      draftId: uuidv7(),
      staged: [],
      scan: null,
      draftWrittenAt: null,
    };
  }, [detail, recordId, unitSystem]);

  const doctors = useQuery({
    queryKey: ['doctors'],
    queryFn: () => requireRepositories().doctors.list(),
  });

  const {
    control,
    handleSubmit,
    setValue,
    formState: { isDirty },
  } = useForm<RecordFormValues>({
    resolver: zodResolver(schema),
    defaultValues: bootstrap.values,
    mode: 'onBlur',
  });

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [banner, setBanner] = useState<string | null>(() => {
    // "Restored" is a claim about a past session. A draft written moments ago (by a scan, or by
    // this form before a reload) is not something the user needs to be told about.
    if (!bootstrap.fromDraft) return null;
    const writtenAt = bootstrap.draftWrittenAt;
    if (writtenAt !== null && Date.now() - writtenAt < DRAFT_RESUME_NOTICE_MS) return null;
    return strings.recordForm.draftRestored;
  });
  const [staged, setStaged] = useState<readonly StagedAttachment[]>(bootstrap.staged);
  const [removedIds, setRemovedIds] = useState<readonly string[]>([]);
  const [attachmentsTouched, setAttachmentsTouched] = useState(bootstrap.staged.length > 0);
  const [busy, setBusy] = useState(false);

  // Scan review state (ADR-065). `scan` is fixed for the life of this screen: it is what the
  // document said, and editing the form does not change that — it only clears chips. The two fields
  // the *user* owns on top of it — the switch and the acknowledgement — are state here and travel
  // into the draft, so a kill during review keeps them (ADR-074).
  const scan = bootstrap.scan;
  /** The user's Handwritten switch; `null` until they touch it, exactly as the draft stores it. */
  const [handwritingOverride, setHandwritingOverride] = useState<boolean | null>(
    bootstrap.scan?.handwritingOverride ?? null,
  );
  /** True once "I've checked everything" was tapped. It never goes back (D3). */
  const [handwritingAcknowledged, setHandwritingAcknowledged] = useState(
    bootstrap.scan?.handwritingAcknowledged ?? false,
  );
  /** Set by the switch and the acknowledgement, which are user edits with no form field behind them. */
  const [scanTouched, setScanTouched] = useState(false);
  const detectedHandwriting = scan?.extraction.handwriting?.likely;
  /**
   * The handwriting verdict that governs the banner, the chips and the gate (ADR-074): the user's
   * switch wins over the detector.
   */
  const handwritingOn = effectiveHandwriting(detectedHandwriting, handwritingOverride);
  /**
   * Once a page is treated as handwritten, **every** pre-filled value carries a Check chip (D4), and
   * it stays that way: turning the switch off afterwards removes the banner but must not launder a
   * value the user has not looked at (D2). So this can only ever go from false to true — it starts
   * true if the reader or a restored draft already said handwritten, and the switch sets it in the
   * handler rather than an effect, which keeps it a user action.
   */
  const [allValuesChecked, setAllValuesChecked] = useState(
    () => detectedHandwriting === true || (bootstrap.scan?.handwritingOverride ?? null) === true,
  );

  const initialPending = useMemo(
    () => (scan ? pendingCheckKeys(scan.extraction, { everyValue: allValuesChecked }) : []),
    [scan, allValuesChecked],
  );
  /** Keys the user tapped Check on, or edited. Cleared chips never come back. */
  const [confirmed, setConfirmed] = useState<readonly string[]>([]);
  const [gateOpen, setGateOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [bloodPending, setBloodPending] = useState<BloodType | null>(null);
  /** The validated values waiting on the save gate or the blood-group question. */
  const [pendingSubmit, setPendingSubmit] = useState<RecordFormValues | null>(null);

  const draftId = bootstrap.draftId;

  // Files staged while the form is open are unsaved work even when the text fields are untouched.
  const dirty = isDirty || attachmentsTouched;

  // A scan is unsaved work from the first frame, whatever the form's dirty flag says.
  const unsaved = dirty || scan !== null;

  // Android's hardware back must respect the same guard as the header button; without this a
  // back press silently discards a half-typed record or a reviewed scan.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!unsaved) return false;
      if (scan) setDiscardOpen(true);
      else setLeaveOpen(true);
      return true;
    });
    return () => subscription.remove();
  }, [unsaved, scan]);

  // `useWatch` rather than `watch()`: the compiler-aware lint rule rejects `watch()`, and this
  // subscribes to the whole form so the draft can be saved while typing.
  const values = useWatch({ control }) as RecordFormValues;

  useEffect(() => {
    // Only a user edit is worth keeping; opening a record must not overwrite a newer draft. The
    // handwriting switch and its acknowledgement are user edits too, even with no field changed.
    if (!dirty && !scanTouched) return;
    const timer = setTimeout(() => {
      requireRepositories().settings.saveRecordDraft(
        // The scan travels with the draft so a kill during review keeps the chips, the banner and
        // the gate (ADR-074).
        JSON.stringify({
          recordId: recordId ?? null,
          draftId,
          values,
          attachments: staged,
          scan: scan ? { ...scan, handwritingOverride, handwritingAcknowledged } : null,
          writtenAt: Date.now(),
        }),
      );
    }, 400);
    return () => clearTimeout(timer);
  }, [
    values,
    staged,
    dirty,
    scanTouched,
    recordId,
    draftId,
    scan,
    handwritingOverride,
    handwritingAcknowledged,
  ]);

  const existing = detail?.attachments ?? [];
  const visibleExisting = existing.filter((row) => !removedIds.includes(row.id));
  const files = getFileStore();

  // --- Scan review (ADR-065) -------------------------------------------------------------
  // The stored blood type, for the one question a scan can raise about the profile (ADR-065).
  const person = useMemo(
    () => (personId ? requireRepositories().people.getById(personId) : null),
    [personId],
  );
  const previewUri =
    scan?.previewRelPath && files.exists(scan.previewRelPath)
      ? files.toUri(scan.previewRelPath)
      : null;

  const confirmKeys = (keys: readonly string[]) => {
    setConfirmed((current) => [...current, ...keys.filter((key) => !current.includes(key))]);
  };

  /** The switch is authoritative and persisted: it is a claim about the page (ADR-074). */
  const toggleHandwriting = (value: boolean) => {
    setHandwritingOverride(value);
    // Turning it on chips everything, and nothing un-chips it but the user (D2, D4).
    if (value) setAllValuesChecked(true);
    setScanTouched(true);
  };

  /** "I've checked everything" is the only thing that clears the strong banner. */
  const acknowledgeHandwriting = () => {
    setHandwritingAcknowledged(true);
    setScanTouched(true);
  };

  /** True while the page is treated as handwritten and the user has not said they checked it. */
  const handwritingNeedsCheck = scan !== null && handwritingOn && !handwritingAcknowledged;

  /**
   * A Check chip belongs to its row, not to a position (ADR-066).
   *
   * `pendingCheckKeys` mints keys from the extraction's row indices (`reading.2`), and the prefill
   * stamps that same key on the form row, so deleting a row takes its chips with it instead of
   * handing them to a neighbour — and the gate stops counting a field nobody can see.
   */
  const keysForRow = (scanKey: string | undefined): readonly string[] =>
    scanKey === undefined ? [] : initialPending.filter((key) => rowScanKeyOf(key) === scanKey);

  // A restored draft can be missing a row array; treating that as "no rows" beats crashing.
  const medications = Array.isArray(values.medications) ? values.medications : [];
  const readings = Array.isArray(values.readings) ? values.readings : [];

  const liveScanKeys = new Set<string>();
  for (const row of medications) if (row.scanKey) liveScanKeys.add(row.scanKey);
  for (const row of readings) if (row.scanKey) liveScanKeys.add(row.scanKey);

  /** Keys that still need a human: not confirmed, and not belonging to a deleted row. */
  const pending = pendingKeysRemaining(initialPending, confirmed, liveScanKeys);

  const basicsChecks: Partial<Record<BasicsCheckKey, boolean>> = {
    date: pending.includes('date'),
    doctorName: pending.includes('doctorName'),
    facility: pending.includes('facility'),
  };

  const medicationKeysAt = (index: number) => keysForRow(medications[index]?.scanKey);

  const medicationCheck = (index: number) =>
    medicationKeysAt(index).some((key) => pending.includes(key));

  /** A chip clears the whole row: one tap means "I read this row and it is right". */
  const confirmMedication = (index: number) => confirmKeys(medicationKeysAt(index));

  /**
   * Choosing a formulary name (or the literal reading back) is both an edit and a confirmation
   * (ADR-076): the user has just told the app what the medicine is, which is more than a Check chip
   * asks for.
   */
  const pickMedicationName = (index: number, name: string) => {
    setValue(`medications.${index}.name`, name, { shouldDirty: true, shouldValidate: true });
    confirmMedication(index);
  };

  const readingKeysAt = (index: number) => keysForRow(readings[index]?.scanKey);

  const readingCheck = (index: number) => readingKeysAt(index).some((key) => pending.includes(key));

  const confirmReading = (index: number) => confirmKeys(readingKeysAt(index));

  const itemsFor = (roles: readonly StagedAttachment['role'][]): AttachmentGridItem[] => {
    const fromStaged = staged
      .filter((attachment) => roles.includes(attachment.role))
      .map((attachment) => ({
        id: attachment.id,
        label: attachmentRoleLabel(attachment.role),
        thumbnailUri: files.exists(attachment.stagedThumbRelPath)
          ? files.toUri(attachment.stagedThumbRelPath)
          : null,
      }));
    const fromExisting = visibleExisting
      .filter((row) => roles.includes(row.role))
      .map((row) => ({
        id: row.id,
        label: attachmentRoleLabel(row.role),
        thumbnailUri:
          row.thumbRelPath && files.exists(row.thumbRelPath) ? files.toUri(row.thumbRelPath) : null,
      }));
    return [...fromStaged, ...fromExisting];
  };

  const total = staged.length + visibleExisting.length;
  const atLimit = total >= MAX;

  const prescriptionActions: AttachmentAction[] = [
    { label: strings.attachments.addPhoto, source: 'photo', role: 'prescription' },
    { label: strings.attachments.addFile, source: 'file', role: 'prescription' },
  ];
  const reportActions: AttachmentAction[] = [
    { label: strings.attachments.addPhoto, source: 'photo', role: 'lab_report' },
    { label: strings.attachments.addLabReport, source: 'file', role: 'lab_report' },
    { label: strings.attachments.addOtherFile, source: 'file', role: 'other' },
  ];

  const pick = async (action: AttachmentAction) => {
    if (!personId) return;
    if (total >= MAX) {
      setBanner(strings.attachments.limitReached(MAX));
      return;
    }
    setBusy(true);
    try {
      const service = getAttachmentService();
      const request = {
        role: action.role,
        personId,
        draftId,
        existingCount: total,
      };
      const result =
        action.source === 'photo'
          ? await service.importFromLibrary(request)
          : await service.importFromFiles(request);

      if (result.status === 'cancelled') return;
      if (result.status === 'denied') {
        setBanner(
          result.limited ? strings.attachments.limitedAccess : strings.attachments.accessDenied,
        );
        return;
      }
      if (result.status === 'failed') {
        setBanner(result.problem.message);
        return;
      }

      if (result.attachments.length > 0) {
        setStaged((current) => [...current, ...result.attachments]);
        setAttachmentsTouched(true);
      }
      if (result.problems.length > 0) setBanner(result.problems[0]?.message ?? null);
      else if (result.limited) setBanner(strings.attachments.limitedAccess);
      else setBanner(null);
    } finally {
      setBusy(false);
    }
  };

  const removeAttachment = (id: string) => {
    const stagedOne = staged.find((attachment) => attachment.id === id);
    if (stagedOne) {
      // A staged file is not referenced by anything yet, so it can go at once.
      void getAttachmentService().removeStaged([stagedOne]);
      setStaged((current) => current.filter((attachment) => attachment.id !== id));
    } else {
      // An existing row is removed in the save transaction; its file goes after the commit.
      setRemovedIds((current) => [...current, id]);
    }
    setAttachmentsTouched(true);
  };

  const onChangeKind = (kind: RecordKind) => {
    setValue('kind', kind, { shouldDirty: true });
    if (!FACILITY_KINDS.includes(kind)) setValue('facility', '', { shouldDirty: true });
  };

  /**
   * The one write path.
   *
   * `blood` is the answer to the scanned-blood-group question, passed explicitly rather than read
   * from state: state updates land after this render, and asking the same question twice because of
   * that would be a bug the user sees (ADR-065).
   */
  const save = async (formValues: RecordFormValues, blood: 'change' | 'keep' | null = null) => {
    if (!personId) return;
    const repositories = requireRepositories();

    // A blood group read off the paper never replaces one the user recorded without asking
    // (ADR-044, ADR-065). Cancelling the question keeps the stored value and saves the record.
    const scannedBlood = scan?.extraction.bloodType?.value ?? null;
    if (
      scannedBlood &&
      blood === null &&
      requiresBloodTypeConfirmation(person?.bloodType ?? null, scannedBlood)
    ) {
      setPendingSubmit(formValues);
      setBloodPending(scannedBlood);
      return;
    }

    // Capture the profile before the write, so the diff describes exactly what this save did.
    const profileRequest = { personId, today: todayIso(), bmiPreset };
    const profileBefore = readProfile(repositories, profileRequest);

    setBusy(true);
    try {
      let doctorId: string | null = null;
      if (formValues.doctorName.trim()) {
        const doctor = repositories.doctors.ensure({
          name: formValues.doctorName,
          specialty: formValues.specialty,
        });
        if (!doctor.ok) {
          setBanner(strings.recordForm.saveFailed);
          return;
        }
        doctorId = doctor.value.id;
      }

      const targetRecordId = recordId ?? uuidv7();
      const service = getAttachmentService();

      // 1. Files first: the rows can point at them only once they exist.
      const moved = await service.moveIntoPlace({
        personId,
        recordId: targetRecordId,
        staged,
      });
      if (!moved.ok) {
        setBanner(strings.attachments.filesSaveFailed);
        return;
      }

      // 2. One transaction for the record, its children and its attachments.
      //    A scanned row counts as reviewed when it started with a chip and that chip is gone,
      //    wherever the row now sits in the list (ADR-066).
      const provenance: RecordProvenance | undefined = scan
        ? {
            reviewedAtFor: (scanKey) =>
              keysForRow(scanKey).some((key) => confirmed.includes(key)) ? Date.now() : null,
          }
        : undefined;
      const input = {
        ...toRecordInput(formValues, unitSystem, provenance),
        doctorId,
        attachments: moved.inputs.map((attachment) =>
          scan && attachment.id === scan.stagedId
            ? {
                ...attachment,
                // The scanned file keeps what the engine read, so the original can be checked later
                // without running OCR again (ADR-062).
                ocrText: capOcrText(scan.extraction.text),
                // …and what the reader (or the user, through the switch) decided about handwriting
                // (ADR-074), so the record can say later that it came from a handwritten page.
                handwritingLikely: handwritingOn,
              }
            : attachment,
        ),
      };
      const saved = recordId
        ? repositories.records.update(personId, recordId, {
            ...input,
            removedAttachmentIds: removedIds,
          })
        : repositories.records.create(personId, { ...input, id: targetRecordId });

      if (!saved.ok) {
        // The rows did not land, so the files must not either.
        await service.rollbackToStaging({ personId, recordId: targetRecordId, staged });
        setBanner(strings.attachments.filesSaveFailed);
        return;
      }

      // 3. After the commit: delete removed rows' files and the now-empty staging folder.
      const removedPaths = existing
        .filter((row) => removedIds.includes(row.id))
        .flatMap((row) => attachmentPathsOf(row));
      await service.deleteFiles(removedPaths);
      await service.discardDraft(draftId);
      repositories.settings.clearRecordDraft();

      // The user may have confirmed the scanned blood group; apply it only after the record
      // committed, so a failed save never changes the profile on its own (ADR-065).
      //
      // A profile with no group has nothing to confirm (ADR-044), so the scan's answer is the
      // answer — without this the first blood group read off a page was dropped on the floor,
      // which the A5 device walk-through caught (ADR-078).
      if (
        scannedBlood &&
        (blood === 'change' ||
          (blood === null &&
            !requiresBloodTypeConfirmation(person?.bloodType ?? null, scannedBlood)))
      ) {
        const updated = repositories.people.update(personId, { bloodType: scannedBlood });
        if (!updated.ok) setBanner(strings.errors.db);
      }

      // 4. Tell the user what the profile picked up. Undo is offered only for a new record:
      //    an edit replaced the earlier rows, so there is nothing exact left to restore
      //    (ADR-039, ADR-041). Publishing `null` closes a sheet left over from an earlier save.
      const profileAfter = readProfile(repositories, profileRequest);
      publishProfileChange(
        buildProfileChangeReport({
          before: profileBefore,
          after: profileAfter,
          undo: recordId
            ? null
            : undoPlanForRecord(repositories.records.getDetail(personId, targetRecordId)),
          undoUnavailable: recordId ? 'edit' : null,
        }),
      );

      refresh();
      if (recordId) router.back();
      // Show the saved record rather than dropping the user back on Home: they just spent a
      // minute typing it, and this is the moment to confirm it landed.
      else router.replace(`/record/${targetRecordId}`);
    } finally {
      setBusy(false);
    }
  };

  /**
   * The save gate (ADR-065, ADR-074).
   *
   * Nothing is written while a scanned value is still marked Check, **or** while the page is treated
   * as handwritten and the user has not said they checked it — even if they confirmed every chip,
   * because the banner is a separate claim about the page. "Save anyway" re-enters with the gate
   * skipped, and it is never silent.
   */
  const submit = (formValues: RecordFormValues, options: { gatePassed?: boolean } = {}) => {
    if (scan && !options.gatePassed && (pending.length > 0 || handwritingNeedsCheck)) {
      setPendingSubmit(formValues);
      setGateOpen(true);
      return;
    }
    void save(formValues);
  };

  const onSubmit = handleSubmit((formValues) => submit(formValues));

  const answerGate = (passed: boolean) => {
    setGateOpen(false);
    const waiting = pendingSubmit;
    setPendingSubmit(null);
    // "Review" only closes the dialog; re-submitting would open it again, because the chips are
    // still there. That is the one way to fail this gate politely.
    if (passed && waiting) submit(waiting, { gatePassed: true });
  };

  const answerBlood = (decision: 'change' | 'keep') => {
    setBloodPending(null);
    const waiting = pendingSubmit;
    setPendingSubmit(null);
    if (waiting) void save(waiting, decision);
  };

  const discardScan = () => {
    void (async () => {
      await getAttachmentService().discardDraft(draftId);
      requireRepositories().settings.clearRecordDraft();
      setDiscardOpen(false);
      router.back();
    })();
  };

  const requestLeave = () => {
    if (scan) {
      setDiscardOpen(true);
      return;
    }
    if (dirty) {
      setLeaveOpen(true);
      return;
    }
    router.back();
  };

  if (missing) {
    return (
      <AppScreen title={strings.recordDetail.title} onBack={() => router.back()}>
        <AppEmptyState title={strings.recordDetail.missing} />
      </AppScreen>
    );
  }

  return (
    <AppScreen
      title={recordId ? strings.recordForm.editTitle : strings.recordForm.newTitle}
      onBack={requestLeave}
      scroll={false}
      safeAreaBottom
      testID="screen-record-form"
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {scan ? (
          <ScanReviewSection
            extraction={scan.extraction}
            previewUri={previewUri}
            pending={pending}
            onConfirm={confirmKeys}
            handwriting={handwritingOn}
            handwritingAcknowledged={handwritingAcknowledged}
            onToggleHandwriting={toggleHandwriting}
            onAcknowledgeHandwriting={acknowledgeHandwriting}
          />
        ) : null}

        {banner ? <AppBanner tone="info" message={banner} testID="form-banner" /> : null}

        <RecordBasicsFields
          control={control}
          kind={values.kind}
          onChangeKind={onChangeKind}
          doctorSuggestions={doctors.data?.slice(0, 3).map((doctor) => doctor.name)}
          checks={scan ? basicsChecks : undefined}
          onConfirmCheck={(key) => confirmKeys([key])}
          onFieldEdited={(key) => confirmKeys([key])}
        />

        <MedicationsRepeater
          control={control}
          checks={scan ? medicationCheck : undefined}
          onConfirmCheck={confirmMedication}
          onRowEdited={confirmMedication}
          onPickName={pickMedicationName}
        />
        <ReadingsRepeater
          control={control}
          checks={scan ? readingCheck : undefined}
          onConfirmCheck={confirmReading}
          onRowEdited={confirmReading}
        />
        <VitalsFields control={control} unitSystem={unitSystem} />

        <AttachmentSection
          title={strings.attachments.prescriptionSection}
          hint={strings.attachments.prescriptionHint}
          items={itemsFor(['prescription'])}
          actions={prescriptionActions}
          onPick={(action) => void pick(action)}
          onRemove={removeAttachment}
          busy={busy}
          limitReached={atLimit}
          count={total}
          max={MAX}
          testID="section-prescription"
        >
          <Controller
            control={control}
            name="prescriptionText"
            render={({ field }) => (
              <AppField
                label={strings.attachments.prescriptionTextLabel}
                value={field.value}
                onChangeText={field.onChange}
                multiline
                numberOfLines={3}
                testID="form-prescription"
              />
            )}
          />
        </AttachmentSection>

        <AttachmentSection
          title={strings.attachments.reportsSection}
          hint={strings.attachments.reportsHint}
          items={itemsFor(['lab_report', 'other'])}
          actions={reportActions}
          onPick={(action) => void pick(action)}
          onRemove={removeAttachment}
          busy={busy}
          limitReached={atLimit}
          count={total}
          max={MAX}
          testID="section-reports"
        />

        <Controller
          control={control}
          name="comments"
          render={({ field }) => (
            <AppField
              label={strings.recordForm.comments}
              value={field.value}
              onChangeText={field.onChange}
              multiline
              numberOfLines={3}
              testID="form-comments"
            />
          )}
        />

        <AppText variant="caption" color="muted">
          {strings.app.disclaimer}
        </AppText>
      </ScrollView>

      <View style={styles.footer}>
        <AppButton
          label={strings.common.save}
          onPress={() => void onSubmit()}
          loading={busy}
          fullWidth
          testID="save-record"
        />
      </View>

      <AppDialog
        visible={leaveOpen}
        title={strings.recordForm.unsavedTitle}
        message={strings.recordForm.unsavedBody}
        confirmLabel={strings.recordForm.unsavedLeave}
        cancelLabel={strings.recordForm.unsavedStay}
        destructive
        onConfirm={() => {
          // The draft is gone, so its staged files are unreachable: delete them with it.
          void getAttachmentService().discardDraft(draftId);
          requireRepositories().settings.clearRecordDraft();
          setLeaveOpen(false);
          router.back();
        }}
        onCancel={() => setLeaveOpen(false)}
        testID="leave-dialog"
      />

      <AppDialog
        visible={gateOpen}
        title={
          handwritingNeedsCheck ? strings.scan.saveGateHandwritingTitle : strings.scan.saveGateTitle
        }
        message={
          handwritingNeedsCheck
            ? strings.scan.saveGateHandwritingBody(pending.length)
            : strings.scan.saveGateBody(pending.length)
        }
        // "Review" and "Keep reviewing" both close the dialog; only "Save anyway" proceeds.
        confirmLabel={strings.scan.review}
        cancelLabel={strings.scan.saveAnyway}
        onConfirm={() => answerGate(false)}
        onCancel={() => answerGate(true)}
        // The cancel button here *saves*, so a scrim tap or Android's back button must not reach it:
        // a dismissal means nothing happened, which is exactly what Review does (ADR-067).
        onDismiss={() => answerGate(false)}
        testID="scan-save-gate"
      />

      <AppDialog
        visible={discardOpen}
        title={strings.scan.discardTitle}
        message={strings.scan.discardBody}
        confirmLabel={strings.scan.discard}
        cancelLabel={strings.scan.keepEditing}
        destructive
        onConfirm={discardScan}
        onCancel={() => setDiscardOpen(false)}
        testID="scan-discard-dialog"
      />

      <AppBloodTypeDialog
        visible={bloodPending !== null}
        previous={person?.bloodType ?? null}
        next={bloodPending}
        onConfirm={() => answerBlood('change')}
        onCancel={() => answerBlood('keep')}
        testID="scan-blood-dialog"
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingBottom: spacing.xl },
  footer: { paddingTop: spacing.md },
});
