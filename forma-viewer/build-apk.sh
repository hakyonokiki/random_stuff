#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
sdk="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
: "${sdk:?Set ANDROID_SDK_ROOT or ANDROID_HOME}"
sdk="$(realpath "$sdk")"
bt="$sdk/build-tools/35.0.0"
android="$sdk/platforms/android-35/android.jar"
mkdir -p build
work="$(mktemp -d "$PWD/build/android.XXXXXXXX")"
trap 'rm -rf "$work"' EXIT
npm run build:web
mkdir -p "$work/classes" "$work/dex"
mapfile -t sources < <(find src -name '*.java' -print | sort)
if [[ -n "${ECJ_JAR:-}" ]]; then
    java -jar "$ECJ_JAR" -1.8 -nowarn -classpath "$android" -d "$work/classes" "${sources[@]}"
else
    javac --release 8 -encoding UTF-8 -classpath "$android" -d "$work/classes" "${sources[@]}"
fi
mapfile -t classes < <(find "$work/classes" -name '*.class' -print | sort)
"$bt/d8" --min-api 26 --lib "$android" --output "$work/dex" "${classes[@]}"
"$bt/aapt2" compile --dir res -o "$work/resources.zip"
"$bt/aapt2" link -I "$android" --manifest AndroidManifest.xml -A build/assets \
    -o "$work/resources.apk" "$work/resources.zip"
zip -qj "$work/resources.apk" "$work/dex/classes.dex"
"$bt/zipalign" -f -p 4 "$work/resources.apk" "$work/aligned.apk"
keystore="${FORMA_KEYSTORE:-$PWD/build/dev-signing.jks}"
if [[ ! -f "$keystore" && -z "${FORMA_KEYSTORE:-}" ]]; then
    keytool -genkeypair -storetype PKCS12 -keystore "$keystore" -storepass android \
       -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
       -dname "CN=Forma Viewer Development,O=Development,C=US"
fi
"$bt/apksigner" sign --ks "$keystore" --ks-key-alias "${FORMA_KEY_ALIAS:-androiddebugkey}" \
    --ks-pass "${FORMA_KS_PASS:-pass:android}" --key-pass "${FORMA_KEY_PASS:-pass:android}" \
    --out "$PWD/build/Forma-Viewer-0.1.0.apk" "$work/aligned.apk"
"$bt/apksigner" verify --verbose "$PWD/build/Forma-Viewer-0.1.0.apk"
