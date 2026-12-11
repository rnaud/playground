#!/bin/bash
set -euo pipefail
id=${SIMULATOR_ID:?Set SIMULATOR_ID to the UDID of a booted simulator}
bundle=${BUNDLE_ID:-com.rnaud.playground}
out=${PLAYGROUND_OUTPUT:-/Volumes/Extra/Unity/Builds/Playground}
dir=$(xcrun simctl get_app_container "$id" "$bundle" data)/Library/Caches
mkdir -p "$out/Review"
stamp=$(mktemp)
: > "$out/Review/output.log"
: > "$out/Review/errors.log"
SIMCTL_CHILD_PLAYGROUND_REVIEW=1 xcrun simctl launch --terminate-running-process \
  --stdout="$out/Review/output.log" --stderr="$out/Review/errors.log" "$id" "$bundle"
for ((i=0;i<90;i++)); do
  if [[ "$dir/Return.png" -nt "$stamp" ]]; then
    for name in Library Mine Dig Rally Driving Flock Topple Domino Sweep Valley Storm Chimes Bramblewick Adventures Qanat Journal Return; do
      test "$dir/$name.png" -nt "$stamp"
      cp "$dir/$name.png" "$out/Review/"
    done
    xcrun simctl launch --terminate-running-process "$id" "$bundle"
    if grep -Ei 'Exception:|ERROR: Shader|Shader error|EndRenderPass:|Attachment .*samples|NullReference|MissingMethod' "$out/Review/output.log"; then
      exit 1
    fi
    grep -q 'Topple fallen: 95/95' "$out/Review/output.log" || {
        echo "The spiral did not complete. Check the domino capture." >&2
        exit 1
    }
    echo "Captured in $out/Review"
    exit 0
  fi
  sleep 1
done
echo 'No completed capture. Check the simulator logs.' >&2
exit 1
