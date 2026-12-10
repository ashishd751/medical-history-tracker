/**
 * Metro asset modules (P6).
 *
 * Metro turns an image import into a module id and bundles the file; TypeScript needs to be told
 * that, because `expo-env.d.ts` only covers the Metro `require`/`process` types. Only the extensions
 * this app actually bundles are declared, so a typo in a path is still an error.
 */
declare module '*.png' {
  const asset: number;
  export default asset;
}
