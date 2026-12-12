#!/bin/bash
# Local development export for registered devices, without App Store Connect.
set -euo pipefail
archive=${1:?Provide the path to the signed xcarchive}
dest="${archive%.xcarchive}-Development"
mkdir -p "$dest"
plutil -create xml1 "$dest/options.plist"
plutil -insert method -string debugging "$dest/options.plist"
plutil -insert destination -string export "$dest/options.plist"
plutil -insert signingStyle -string automatic "$dest/options.plist"
xcodebuild -exportArchive -archivePath "$archive" -exportPath "$dest" \
    -exportOptionsPlist "$dest/options.plist" > "$dest/export.log" 2>&1 || {
    tail -20 "$dest/export.log"
    exit 1
}
# Xcode uses the registered display name when naming the export.
shopt -s nullglob
packages=("$dest"/*.ipa)
if (( ${#packages[@]} != 1 )); then
    echo "Expected one development IPA in $dest" >&2
    exit 1
fi
unzip -tq "${packages[0]}"
echo "${packages[0]}"
