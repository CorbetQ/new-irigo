#!/usr/bin/env bash
set -euo pipefail

mkdir -p build
version="$(node -p 'require("./app.json").expo.version')"
build_number="$(node -p 'require("./app.json").expo.ios.buildNumber')"
workspace="$(find ios -maxdepth 1 -name '*.xcworkspace' -print -quit)"
project="$(basename "$workspace" .xcworkspace)"
derived_data="$PWD/build/ios"
xcodebuild -workspace "$workspace" -scheme "$project" -configuration Release -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$derived_data" \
  ARCHS=arm64 ONLY_ACTIVE_ARCH=NO CODE_SIGNING_ALLOWED=NO build -quiet

app="$(find "$derived_data/Build/Products/Release-iphonesimulator" -maxdepth 1 -name '*.app' -print -quit)"
test -n "$app"
test "$(plutil -extract CFBundleShortVersionString raw -o - "$app/Info.plist")" = "$version"
test "$(plutil -extract CFBundleVersion raw -o - "$app/Info.plist")" = "$build_number"
test -d "$app/PlugIns/ExpoWidgetsTarget.appex"
grep -aq 'MaineJourney' "$app/main.jsbundle"
grep -aq 'MaineBoard' "$app/main.jsbundle"
grep -aq 'MaineDepartures' "$app/main.jsbundle"

device="$(xcrun simctl list -j devices available | python3 -c '
import json, sys
devices = json.load(sys.stdin)["devices"]
for name, group in reversed(list(devices.items())):
    if ".iOS-" not in name:
        continue
    for device in group:
        if device["isAvailable"] and device["name"].startswith("iPhone"):
            print(device["udid"])
            raise SystemExit(0)
raise SystemExit("Aucun simulateur iPhone disponible")
')"
xcrun simctl boot "$device"
xcrun simctl bootstatus "$device" -b
xcrun simctl status_bar "$device" override --time '09:41' --dataNetwork wifi --wifiMode active --wifiBars 3 --batteryState charged --batteryLevel 100
xcrun simctl install "$device" "$app"
xcrun simctl launch "$device" io.github.corbetq.newirigo
sleep 10
xcrun simctl spawn "$device" launchctl list | grep 'io.github.corbetq.newirigo'
xcrun simctl io "$device" screenshot build/ios-home.png
ditto -c -k --sequesterRsrc --keepParent "$app" "build/Maine-en-route-v$version-ios-simulator.zip"
