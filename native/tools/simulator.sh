#!/bin/bash
set -euo pipefail
out=${PLAYGROUND_OUTPUT:-/Volumes/Extra/Unity/Builds/Playground}
cd "$out/Simulator"
xcodebuild -project Unity-iPhone.xcodeproj -scheme Unity-iPhone -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$out/DerivedSimulator" \
  ARCHS=arm64 ONLY_ACTIVE_ARCH=YES CODE_SIGNING_ALLOWED=NO -jobs 6 build > "$out/xcode-simulator.log" 2>&1 || {
    grep -E 'error:|BUILD FAILED|Undefined symbols' "$out/xcode-simulator.log" | tail -20
    exit 1
}
app=$(find "$out/DerivedSimulator/Build/Products/Debug-iphonesimulator" -maxdepth 1 -name '*.app' -print -quit)
echo "$app"
if [[ -n "${SIMULATOR_ID:-}" ]]; then
    xcrun simctl bootstatus "$SIMULATOR_ID" -b
    xcrun simctl install "$SIMULATOR_ID" "$app"
    xcrun simctl launch "$SIMULATOR_ID" "$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")"
fi
