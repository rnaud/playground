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
auth=()
config="$HOME/.config/playground/apple.json"
if [[ -f "$config" ]]; then
  ASC_KEY_ID=$(plutil -extract keyID raw "$config")
  ASC_ISSUER_ID=$(plutil -extract issuerID raw "$config")
fi
if [[ -n "${ASC_KEY_ID:-}" && -n "${ASC_ISSUER_ID:-}" ]]; then
    auth=(-authenticationKeyPath "$HOME/.appstoreconnect/private_keys/AuthKey_$ASC_KEY_ID.p8"
          -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
fi
xcodebuild -exportArchive ${auth[@]+"${auth[@]}"} -archivePath "$archive" -exportPath "$dest" \
    -allowProvisioningUpdates -exportOptionsPlist "$options" > "$dest/upload.log" 2>&1 || {
    tail -18 "$dest/upload.log"
    exit 1
}
tail -6 "$dest/upload.log"
