/**
 * The scan route. Route files only wire a screen to a feature.
 */
import { useLocalSearchParams } from 'expo-router';

import { EXTRACTION_KINDS } from '@/domain';
import { ScanScreen } from '@/features/records/scan/ScanScreen';

export default function ScanRoute() {
  const params = useLocalSearchParams<{ source?: string; kind?: string }>();
  const source = params.source === 'library' ? 'library' : 'files';
  // "auto" (and anything unrecognised) sends `null`, which lets the classifier decide.
  const kind = EXTRACTION_KINDS.find((value) => value === params.kind) ?? null;

  return <ScanScreen source={source} kind={kind} />;
}
