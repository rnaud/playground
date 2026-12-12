#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-Smoke}" in
  Smoke|Simulator|Device|Prepare) method=${1:-Smoke};;
  *) echo "usage: $0 Smoke|Simulator|Device|Prepare" >&2; exit 1;;
esac
base=${UNITY_ROOT:-/Volumes/Extra/Unity}
editor=${UNITY:-"$base/Hub/Editor/6000.3.30f1/Unity.app/Contents/MacOS/Unity"}
export UPM_CACHE_ROOT=${UPM_CACHE_ROOT:-"$base/Cache/Packages"}
export PLAYGROUND_OUTPUT=${PLAYGROUND_OUTPUT:-"$base/Builds/Playground"}
mkdir -p "$PLAYGROUND_OUTPUT"
log="$PLAYGROUND_OUTPUT/$method.log"
"$editor" -batchmode -quit -buildTarget iOS -projectPath "$PWD" -logFile "$log" \
    -executeMethod "PlaygroundBuild.$method" || { tail -60 "$log"; exit 1; }
# Unity can return success even when a mobile shader failed to compile.
if grep -E '^Shader error|^Compute shader error' "$log"; then exit 1; fi
if [[ "$method" == Device ]]; then
    phone="$PLAYGROUND_OUTPUT/Device"
    test -s "$phone/Libraries/lib_burst_generated.a"
    grep -q 'lib_burst_generated.a in Frameworks' "$phone/Unity-iPhone.xcodeproj/project.pbxproj"
    grep -qF 'PixelBatch+Raster' "$phone/Playground_BurstDebugInformation_DoNotShip/StaticLibraries/lib_burst_generated.txt"
fi
grep 'Playground:' "$log" || true
