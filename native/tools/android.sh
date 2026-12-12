#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
base=${UNITY_ROOT:-/Volumes/Extra/Unity}
hub="$base/Hub/Editor/6000.3.30f1"
editor=${UNITY:-"$hub/Unity.app/Contents/MacOS/Unity"}
android=${ANDROID_PLAYER:-"$hub/PlaybackEngines/AndroidPlayer"}
export JAVA_HOME="$android/OpenJDK" ANDROID_HOME="$android/SDK"
export GRADLE_USER_HOME="${GRADLE_USER_HOME:-$base/Cache/Gradle}"
export UPM_CACHE_ROOT="${UPM_CACHE_ROOT:-$base/Cache/Packages}"
export PLAYGROUND_OUTPUT="${PLAYGROUND_OUTPUT:-$base/Builds/Playground}"
export VERSION_CODE=${VERSION_CODE:-$(($(date +%s)-1577836800))}
project="$PLAYGROUND_OUTPUT/AndroidProject"
mkdir -p "$project" "$base/Cache"
npm test --prefix tools
for folder in Assets Packages ProjectSettings; do
  mkdir -p "$project/$folder"
  rsync -a --delete "$folder/" "$project/$folder/"
done
aar="$base/Cache/jsc-android-2026004.0.1.aar"
if [[ ! -s "$aar" ]]; then
  curl --retry 3 -fsSL "https://repo.maven.apache.org/maven2/io/github/react-native-community/jsc-android/2026004.0.1/${aar##*/}" -o "$aar.tmp"
  mv "$aar.tmp" "$aar"
fi
echo "349eea406904de65f68b03c3141592171415c9d11eb78ec6a9d8fd04e81daf82  $aar" | shasum -a 256 -c -
plugins="$project/Assets/Plugins/Android/arm64-v8a"
mkdir -p "$plugins"
unzip -p "$aar" jni/arm64-v8a/libjsc.so >"$plugins/libjsc.so"
cp "$android/NDK/toolchains/llvm/prebuilt/darwin-x86_64/sysroot/usr/lib/aarch64-linux-android/libc++_shared.so" "$plugins/"
notices="$project/Assets/StreamingAssets/Licenses"
mkdir -p "$notices"
cp tools/jsc-license.txt "$notices/JavaScriptCore-Android.txt"
cp "$android/NDK/NOTICE" "$notices/NDK.txt"
cp "$android/NDK/NOTICE.toolchain" "$notices/NDK-toolchain.txt"
cp Assets/Resources/Bundles/Notices.txt "$notices/Games.txt"
log="$PLAYGROUND_OUTPUT/Android.log"
"$editor" -batchmode -quit -buildTarget Android -projectPath "$project" -logFile "$log" \
  -executeMethod PlaygroundBuild.Android || { tail -60 "$log"; exit 1; }
# Unity can return success even when a mobile shader failed to compile.
if grep -E '^Shader error|^Compute shader error' "$log"; then exit 1; fi
grep 'Playground:' "$log"
bt="$ANDROID_HOME/build-tools/36.0.0"
keys="${PLAYGROUND_KEY_DIR:-$HOME/.config/playground/android}"
cd "$PLAYGROUND_OUTPUT"
apk=Playground-arm64.apk
"$bt/apksigner" sign --ks "$keys/release.p12" --ks-key-alias playground \
    --ks-pass "file:$keys/password" --out "$apk" Unity.apk
"$bt/apksigner" verify --verbose --print-certs "$apk"
"$bt/zipalign" -c -P 16 4 "$apk"
"$bt/aapt" dump badging "$apk" > Android-package.txt
grep -F "package: name='com.rnaud.playground' versionCode='$VERSION_CODE'" Android-package.txt
for lib in libunity libil2cpp libjsc libc++_shared lib_burst_generated; do
    unzip -Z1 "$apk" "lib/arm64-v8a/$lib.so"
done
shasum -a 256 "$apk" > "$apk.sha256"
