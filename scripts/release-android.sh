#!/usr/bin/env bash
# Build the signed release APK with one command (R2, ADR-088).
#
#   npm run release:android
#
# The four signing values live OUTSIDE the repository, in `~/mht-keys/release.env` (mode 600):
#
#   MHT_KEYSTORE=/Users/<you>/mht-keys/medical-history-release.keystore
#   MHT_KEYSTORE_PASSWORD=…
#   MHT_KEY_ALIAS=medical-history
#   MHT_KEY_PASSWORD=…
#
# Override the file's location with MHT_RELEASE_ENV if you keep it somewhere else. Nothing secret is
# ever read from, or written to, the repository.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
env_file="${MHT_RELEASE_ENV:-$HOME/mht-keys/release.env}"

if [ ! -f "$env_file" ]; then
  echo "✖ No signing environment at $env_file"
  echo "  Create it with the four MHT_* values (see docs/RELEASE.md §3.1) and chmod 600 it."
  exit 1
fi

# shellcheck disable=SC1090
set -a
. "$env_file"
set +a

for name in MHT_KEYSTORE MHT_KEYSTORE_PASSWORD MHT_KEY_ALIAS MHT_KEY_PASSWORD; do
  if [ -z "${!name:-}" ]; then
    echo "✖ $name is not set in $env_file"
    exit 1
  fi
done

if [ ! -f "$MHT_KEYSTORE" ]; then
  echo "✖ The keystore at $MHT_KEYSTORE does not exist."
  exit 1
fi

export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"

version="$(node -p "require('$repo_root/app.json').expo.version")"
build_tools="$ANDROID_HOME/build-tools/37.0.0"
apk="$repo_root/android/app/build/outputs/apk/release/app-release.apk"
target="$HOME/Desktop/medical-history-$version.apk"

echo "→ Building version $version (JDK: $JAVA_HOME)"
(cd "$repo_root/android" && ./gradlew :app:assembleRelease --console=plain -q)

echo "→ Verifying the signature"
cert="$("$build_tools/apksigner" verify --print-certs "$apk" | grep 'certificate DN' | head -1)"
echo "  $cert"
case "$cert" in
  *"CN=Android Debug"*)
    echo "✖ The APK is signed with the debug key. The build did not pick up the release keystore."
    exit 1
    ;;
esac

echo "→ Permissions"
"$build_tools/aapt2" dump permissions "$apk" | grep 'uses-permission' | sed 's/^/  /'

cp "$apk" "$target"
echo "→ $target"
echo "  size   $(stat -f '%z' "$target") bytes"
echo "  sha256 $(shasum -a 256 "$target" | cut -d' ' -f1)"
echo "  versionCode $("$build_tools/aapt2" dump badging "$apk" | sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p" | head -1)"
