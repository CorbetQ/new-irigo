#!/usr/bin/env bash
set -euo pipefail

app=io.github.corbetq.newirigo
mkdir -p build
adb install -r android/app/build/outputs/apk/release/app-release.apk
adb shell am start -W -n "$app/.MainActivity"

screen_contains() {
  local expected="$1"
  local contents
  for attempt in {1..18}; do
    if adb shell uiautomator dump /sdcard/maine-ui.xml >/dev/null 2>&1 &&
      contents="$(adb shell cat /sdcard/maine-ui.xml)" && [[ "$contents" == *"$expected"* ]]; then
      return 0
    fi
    sleep 3
  done
  printf 'Élément attendu à l’écran : %s\n' "$expected" >&2
  adb logcat -d -t 300 AndroidRuntime:E ReactNativeJS:E '*:S'
  return 1
}

open_screen() {
  adb shell am start -W -a android.intent.action.VIEW -d "maineenroute://$1" -p "$app"
  screen_contains "$2"
}

screen_contains 'Chercher un itinéraire'
adb exec-out screencap -p > build/android-home.png
open_screen discover 'Un autre arrêt'
open_screen map 'Centrer sur ma position'
open_screen trips 'Voir mon récap annuel'
open_screen traffic-settings 'Tout le réseau'
