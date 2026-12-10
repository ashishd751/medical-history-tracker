/**
 * Signs the release APK with the owner's own key (R2, ADR-088).
 *
 * The generated `android/app/build.gradle` ships `signingConfig signingConfigs.debug` in the release
 * build type, so an "release" APK was signed with the Android debug key — fine for the emulator, and
 * exactly what must not be handed to a family phone. `android/` is generated (CNG) and git-ignored, so
 * the fix has to be a plugin.
 *
 * **No secret goes in the repository.** The four values are read at build time, in this order:
 * environment variables (`MHT_KEYSTORE`, `MHT_KEYSTORE_PASSWORD`, `MHT_KEY_ALIAS`,
 * `MHT_KEY_PASSWORD`), then `android/gradle.properties` (which is git-ignored with the rest of
 * `android/`). If the keystore is missing the build fails with a sentence that says so, rather than
 * silently falling back to the debug key — a debug-signed APK looks exactly like a signed one until
 * somebody tries to update it.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const RELEASE_SIGNING_BLOCK = `    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
        // Added by plugins/withReleaseSigning.js (R2). Values come from the environment or from the
        // git-ignored android/gradle.properties; nothing here is a secret.
        release {
            def keyStorePath = System.getenv("MHT_KEYSTORE") ?: findProperty("MHT_KEYSTORE")
            if (!keyStorePath) {
                throw new GradleException("MHT_KEYSTORE is not set: configure the release keystore (see docs/RELEASE.md). The release build will not fall back to the debug key.")
            }
            storeFile file(keyStorePath)
            storePassword System.getenv("MHT_KEYSTORE_PASSWORD") ?: findProperty("MHT_KEYSTORE_PASSWORD")
            keyAlias System.getenv("MHT_KEY_ALIAS") ?: findProperty("MHT_KEY_ALIAS") ?: "medical-history"
            keyPassword System.getenv("MHT_KEY_PASSWORD") ?: findProperty("MHT_KEY_PASSWORD")
        }
    }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('withReleaseSigning expects the Groovy build.gradle Expo generates.');
    }
    let contents = cfg.modResults.contents;

    if (!contents.includes('signingConfigs.release')) {
      const signingStart = contents.indexOf('    signingConfigs {');
      const signingEnd = contents.indexOf('    buildTypes {');
      if (signingStart === -1 || signingEnd === -1) {
        throw new Error('Could not find the signingConfigs block in android/app/build.gradle.');
      }
      contents =
        contents.slice(0, signingStart) + `${RELEASE_SIGNING_BLOCK}\n` + contents.slice(signingEnd);

      // The release build type is the only place that names the debug key, and it carries this exact
      // four-line shape in the generated file. Matching it exactly keeps the *debug* build type on
      // the debug key (an earlier regex matched the first `signingConfig signingConfigs.debug` in the
      // file, which is the debug build type, and would have signed debug builds with the release key).
      contents = contents.replace(
        `        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug`,
        `        release {
            // Signed with the owner's own key: see docs/RELEASE.md and ADR-088.
            signingConfig signingConfigs.release`,
      );
    }

    cfg.modResults.contents = contents;
    return cfg;
  });
};
