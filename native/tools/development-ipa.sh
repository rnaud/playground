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
unzip -tq "$dest/Playground.ipa"
echo "$dest/Playground.ipa"
