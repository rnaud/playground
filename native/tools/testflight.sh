#!/bin/bash
set -euo pipefail
archive=${1:?Pass a signed xcarchive}
dest="${archive%.xcarchive}-TestFlight"
mkdir -p "$dest"
options="$dest/options.plist"
plutil -create xml1 "$options"
plutil -insert method -string app-store-connect "$options"
plutil -insert destination -string upload "$options"
plutil -insert signingStyle -string automatic "$options"
plutil -insert testFlightInternalTestingOnly -bool YES "$options"
plutil -insert manageAppVersionAndBuildNumber -bool NO "$options"
xcodebuild -exportArchive -archivePath "$archive" -exportPath "$dest" \
    -allowProvisioningUpdates -exportOptionsPlist "$options" > "$dest/upload.log" 2>&1 || {
    tail -18 "$dest/upload.log"
    exit 1
}
tail -6 "$dest/upload.log"
