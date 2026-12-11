#!/bin/bash
# Publish a tested main revision, never the contents of the user's working tree.
set -euo pipefail
cd "$(dirname "$0")/../.."
repo=rnaud/playground
mode=${1:---check}
case "$mode" in
  --check|--build|--publish|--release) ;;
  *) echo "Use --check, --build, --publish, or --release." >&2; exit 2;;
esac
git fetch --quiet origin main
sha=$(git log -1 --format=%H --first-parent origin/main -- native pebblepaws tandem-rally \
    assets/previews/{pebblepaws,tandem-rally,murmuration}.jpg .github/workflows/android.yml)
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
tag="android-${sha:0:12}"
echo "Candidate $sha ($tag)"
if git ls-remote --exit-code --tags origin "refs/tags/$tag" >/dev/null; then
    echo "Already tagged."
    exit 0
else
    [[ $? = 2 ]] || exit 1
fi
result=$(gh run list -R "$repo" --branch main --workflow android.yml --commit "$sha" --limit 1 \
    --json conclusion --jq '.[0].conclusion')
if [[ "$result" != success ]]; then echo "Waiting for successful game tests ($result)"; exit 1; fi
echo "Ready for Android release."
[[ "$mode" != --check ]] || exit 0
base=${UNITY_ROOT:-/Volumes/Extra/Unity}
export PLAYGROUND_OUTPUT="${PLAYGROUND_OUTPUT:-$base/Builds/Playground}"
out=$PLAYGROUND_OUTPUT
apk=Playground-arm64.apk
if [[ "$mode" != --publish ]]; then
    mkdir -p "$out"
    src=$(mktemp -d "$out/source.XXXXXX")
    git archive "$sha" native pebblepaws tandem-rally assets/previews/{pebblepaws,tandem-rally,murmuration}.jpg | tar -xf - -C "$src"
    npm ci --prefix "$src/native/tools" --ignore-scripts
    "$src/native/tools/android.sh"
    python3 -c 'import shutil,sys; shutil.rmtree(sys.argv[1])' "$src"
    printf '%s %s\n' "$sha" "$(shasum -a 256 "$out/$apk" | cut -d' ' -f1)" > "$out/revision"
    echo "Built $out/$apk"
fi
[[ "$mode" != --build ]] || exit 0
cd "$out"
read -r revision digest < revision
[[ "$revision" = "$sha" && "$digest" = "$(shasum -a 256 "$apk" | cut -d' ' -f1)" ]]
shasum -a 256 -c "$apk.sha256"
gh release create "$tag" "$apk" "$apk.sha256" -R "$repo" --target "$sha" --latest \
    --title "Playground for Android · ${sha:0:7}" \
    --notes "Offline Unity build for ARM64 handhelds (Android 8+). Download Playground-arm64.apk on the Retroid. Use the left stick and A to choose a game, B to return. Includes Pebblepaws, Tandem Rally and Murmuration. [Controls and build details](https://github.com/$repo/blob/$sha/native/README.md)."
gh release view "$tag" -R "$repo" --json assets --jq '.assets[] | [.name,.size,.digest] | @tsv'
