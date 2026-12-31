#!/usr/bin/env bash
# Builds Weered's phone app, signed with the upload key.
#
#   bash scripts/build.sh           an .apk to put on a phone by hand
#   bash scripts/build.sh play      an .aab for the Play Store, for every phone
#   bash scripts/build.sh test      an .apk signed with the debug key, emulator too
#
# The key and its password are outside the repo: WEERED_KEYS is their folder.
# Needs ANDROID_HOME, JAVA_HOME (JDK 17) and google-services.json: see SHELL.md.
set -euo pipefail
cd "$(dirname "$0")/.."
WHAT="${1:-phone}"
KEYS="${WEERED_KEYS:-}"
[ -f google-services.json ] || { echo "google-services.json isn't here; alerts need it" >&2; exit 1; }

ARCH=arm64-v8a
TASK=assembleRelease
case "$WHAT" in
  phone) ;;
  play) ARCH=arm64-v8a,armeabi-v7a,x86_64; TASK=bundleRelease ;;
  test) ARCH=x86_64 ;;
  *) echo "phone, play or test" >&2; exit 2 ;;
esac
if [ "$WHAT" != test ]; then
  [ -n "$KEYS" ] || { echo "set WEERED_KEYS to the folder with the upload key" >&2; exit 1; }
  WEERED_UPLOAD_PASSWORD=$(sed -n 's/^password[^:]*: *//p' "$KEYS/weered-upload-README.txt" | tr -d '\r\n')
  [ -n "$WEERED_UPLOAD_PASSWORD" ] || { echo "no password in $KEYS" >&2; exit 1; }
  export WEERED_UPLOAD_PASSWORD WEERED_UPLOAD_STORE="$KEYS/weered-upload.jks"
fi

npx tsc --noEmit -p .
CI=1 npx expo prebuild --platform android --clean
cd android
./gradlew "$TASK" --no-daemon -PreactNativeArchitectures="$ARCH" -Dorg.gradle.workers.max=3 --console=plain
find app/build/outputs -name '*.apk' -o -name '*.aab'
