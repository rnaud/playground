#!/bin/bash
# Make a local iPhone archive. This never registers an App ID or uploads a build.
set -euo pipefail
out=${PLAYGROUND_OUTPUT:-/Volumes/Extra/Unity/Builds/Playground}
cd "$out/Device"
# Match the registered name in both fields, keeping the executable name stable.
plutil -replace CFBundleName -string "Arnaud's Playground" Info.plist
plutil -replace CFBundleDisplayName -string "Arnaud's Playground" Info.plist
team=${TEAM_ID:-}
if [[ -z "$team" ]]; then
    # Use an unambiguous, unexpired installed iOS profile with a matching local key.
    team=$(python3 - <<'PY'
from pathlib import Path
import datetime, fnmatch, hashlib, os, plistlib, subprocess, sys
identities=subprocess.check_output(['security','find-identity','-v','-p','codesigning']).decode()
teams=set()
for folder in ('Developer/Xcode/UserData/Provisioning Profiles','MobileDevice/Provisioning Profiles'):
    for f in (Path.home()/'Library'/folder).glob('*.mobileprovision'):
        raw=f.read_bytes()
        if b'<?xml' not in raw:continue
        p=plistlib.loads(raw[raw.index(b'<?xml'):raw.index(b'</plist>')+8])
        if 'iOS' not in p['Platform'] or p['ExpirationDate']<=datetime.datetime.utcnow(): continue
        pattern=p['Entitlements']['application-identifier'].partition('.')[2]
        if not fnmatch.fnmatchcase(os.getenv('BUNDLE_ID','com.rnaud.playground'),pattern):continue
        if any(hashlib.sha1(cert).hexdigest().upper() in identities for cert in p['DeveloperCertificates']):
            teams.update(p['TeamIdentifier'])
if len(teams)!=1:sys.exit("Set TEAM_ID to your Apple developer team for signing.")
print(teams.pop())
PY
)
fi
archive="$out/Playground-$(date +%Y%m%d-%H%M%S).xcarchive"
xcodebuild -project Unity-iPhone.xcodeproj -scheme Unity-iPhone -configuration Release \
    -destination 'generic/platform=iOS' -derivedDataPath "$out/DerivedDevice" \
    -archivePath "$archive" -jobs 6 DEVELOPMENT_TEAM="$team" CODE_SIGN_STYLE=Automatic \
    archive > "$out/xcode-archive.log" 2>&1 || {
    grep -E 'error:|ARCHIVE FAILED|Undefined symbols' "$out/xcode-archive.log" | tail -15
    exit 1
}
codesign --verify --deep --strict "$archive/Products/Applications/Playground.app"
echo "$archive"
