#!/usr/bin/env bash
set -euo pipefail

app=io.github.corbetq.newirigo
mkdir -p build
adb install -r android/app/build/outputs/apk/release/app-release.apk
adb shell am start -W -n "$app/.MainActivity"

for attempt in {1..18}; do
  if adb shell uiautomator dump /sdcard/maine-ui.xml >/dev/null 2>&1 &&
    adb shell cat /sdcard/maine-ui.xml | grep -q 'Chercher un itinéraire'; then
    adb exec-out screencap -p > build/android-home.png
    exit 0
  fi
  sleep 3
done
adb logcat -d -t 300 AndroidRuntime:E ReactNativeJS:E '*:S'
exit 1
