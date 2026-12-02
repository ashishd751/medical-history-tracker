/**
 * Bridging the names a prescription uses to the name the formulary carries (ADR-069).
 *
 * RxNorm's prescribable subset is a United States product, so it spells drugs with USAN names. An
 * Indian prescription is usually written with the INN name (paracetamol, salbutamol), and a handful
 * of INN spellings differ from USAN outright (lignocaine, frusemide). Without this map the matcher
 * would flag a perfectly good prescription as unrecognisable.
 *
 * Every entry is a **generic** name, never a brand, so nothing here is a licensed dataset. A drug
 * that exists only outside the United States (nimesulide, drotaverine) has no US counterpart to map
 * to and is therefore left unmatched on purpose: it keeps its Check chip, which is the honest
 * outcome.
 */
export const DRUG_SYNONYMS: Readonly<Record<string, string>> = {
  paracetamol: 'acetaminophen',
  salbutamol: 'albuterol',
  adrenaline: 'epinephrine',
  noradrenaline: 'norepinephrine',
  isoprenaline: 'isoproterenol',
  amoxycillin: 'amoxicillin',
  lignocaine: 'lidocaine',
  amethocaine: 'tetracaine',
  frusemide: 'furosemide',
  glibenclamide: 'glyburide',
  rifampicin: 'rifampin',
  pethidine: 'meperidine',
  phenobarbitone: 'phenobarbital',
  thyroxine: 'levothyroxine',
  'glyceryl trinitrate': 'nitroglycerin',
  chlorphenamine: 'chlorpheniramine',
  beclometasone: 'beclomethasone',
  cefalexin: 'cephalexin',
  sulphamethoxazole: 'sulfamethoxazole',
  oestradiol: 'estradiol',
  ethinyloestradiol: 'ethinyl estradiol',
  ciclosporin: 'cyclosporine',
};

/** The canonical spelling for a normalised token, when a bridge exists. */
export function canonicalFor(normalised: string): string | null {
  return DRUG_SYNONYMS[normalised] ?? null;
}
