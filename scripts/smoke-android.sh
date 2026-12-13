#!/usr/bin/env bash
set -euo pipefail

app=io.github.corbetq.newirigo
mkdir -p build
adb install -r android/app/build/outputs/apk/release/app-release.apk
adb logcat -c
adb shell am start -W -n "$app/.MainActivity"

scroll_screen() {
  local width height start end
  read -r width height < <(adb shell wm size | tail -n 1 | tr -d '\r' | sed -E 's/.* ([0-9]+)x([0-9]+)$/\1 \2/')
  start=$((height * 72 / 100))
  end=$((height * 34 / 100))
  if [[ "$1" == up ]]; then
    adb shell input swipe "$((width / 2))" "$end" "$((width / 2))" "$start" 430
  else
    adb shell input swipe "$((width / 2))" "$start" "$((width / 2))" "$end" 430
  fi
}

screen_contains() {
  local expected="$1"
  local scroll="${2:-}"
  local attempt contents
  for attempt in {1..18}; do
    if adb shell uiautomator dump /sdcard/maine-ui.xml >/dev/null 2>&1 &&
      contents="$(adb shell cat /sdcard/maine-ui.xml)" && [[ "$contents" == *"$expected"* ]]; then
      return 0
    fi
    if [[ -n "$scroll" && ( "$attempt" == 4 || "$attempt" == 7 || "$attempt" == 10 ) ]]; then
      scroll_screen "$scroll"
    fi
    sleep 3
  done
  printf 'Élément attendu à l’écran : %s\n' "$expected" >&2
  adb exec-out screencap -p > build/android-smoke-failure.png
  adb shell dumpsys window | grep -E 'mCurrentFocus|mFocusedApp' || true
  adb pull /sdcard/maine-ui.xml build/android-smoke-failure.xml >/dev/null 2>&1 || true
  if [[ -s build/android-smoke-failure.xml ]]; then
    python3 -c 'import sys, xml.etree.ElementTree as ET; print([node.attrib.get(key) for node in ET.parse(sys.argv[1]).iter("node") for key in ("text", "content-desc") if node.attrib.get(key)])' build/android-smoke-failure.xml || true
  fi
  adb logcat -d -b crash
  adb logcat -d -s AndroidRuntime:V ReactNative:V ReactNativeJS:V Expo:V ExpoModulesCore:V
  return 1
}

open_screen() {
  adb shell am start -W -a android.intent.action.VIEW -d "'maineenroute://$1'" -p "$app"
  screen_contains "$2"
}

tap_label() {
  local x y
  read -r x y < <(adb shell cat /sdcard/maine-ui.xml | python3 -c '
import re, sys, xml.etree.ElementTree as ET
for node in ET.parse(sys.stdin).iter("node"):
    labels = [node.get("text") or "", node.get("content-desc") or ""]
    if any(label == sys.argv[1] or label.startswith(sys.argv[1] + " · ") for label in labels):
        x1, y1, x2, y2 = map(int, re.findall(r"\d+", node.get("bounds")))
        print((x1 + x2) // 2, (y1 + y2) // 2)
        break
' "$1")
  adb shell input tap "$x" "$y"
}

screen_contains 'Chercher un itinéraire'
adb exec-out screencap -p > build/android-home.png
open_screen discover 'Choisir une commune'
screen_contains 'Arrêt à environ' down
open_screen map 'Options de la carte'
adb exec-out screencap -p > build/android-map.png
tap_label 'Options de la carte'
screen_contains 'Centrer sur ma position'
adb exec-out screencap -p > build/android-map-options.png
adb shell input keyevent KEYCODE_BACK
open_screen live-boards 'Nouveau tableau'
open_screen live-board 'Ajouter une ligne'
adb exec-out screencap -p > build/android-live-board.png
open_screen app-updates 'Version installée'
open_screen trips 'Voir mon récap annuel'
open_screen traffic-settings 'Tout le réseau'
screen_contains 'Alertes personnalisées'
open_screen widget-settings 'Arrêt du widget'
open_screen planned-trips 'Aucun trajet enregistré'
open_screen outings 'Angers fait le mur'
adb exec-out screencap -p > build/android-outings.png
open_screen lignes 'Rechercher une ligne'
screen_contains 'Ligne A' down
screen_contains 'Ligne B' down
open_screen line/09 'Écouflant Éventard'
open_screen line/05a 'AquaVita · Sens A'
open_screen line/05b 'AquaVita · Sens B'
open_screen journey 'Programmer'
tap_label 'Programmer'
screen_contains 'Date du départ'
tap_label 'Date du départ'
screen_contains 'android:id/button1'
adb shell input keyevent KEYCODE_BACK
screen_contains 'Heure du départ'
tap_label 'Heure du départ'
screen_contains 'android:id/button1'
adb shell input keyevent KEYCODE_BACK
screen_contains 'Arriver avant'
tap_label 'Arriver avant'
screen_contains 'Marge avant l’arrivée' down
adb exec-out screencap -p > build/android-arrive-by.png
screen_contains 'Dernier retour' up
tap_label 'Dernier retour'
screen_contains 'Date de la soirée' down

open_screen places 'Mes lieux'
open_screen 'place?lat=47.471&lon=-0.552' 'Nom de ce lieu'
tap_label 'Nom de ce lieu'
adb shell input text 'Bureau-test'
screen_contains 'Enregistrer'
tap_label 'Enregistrer'
screen_contains 'Bureau-test · Point sur la carte'
tap_label 'Bureau-test'
screen_contains 'Supprimer'
adb shell cat /sdcard/maine-ui.xml | python3 -c '
import re, sys, xml.etree.ElementTree as ET
heights = {}
for node in ET.parse(sys.stdin).iter("node"):
    label = node.get("content-desc", "")
    if label in ("Y aller", "Modifier", "Supprimer"):
        _, top, _, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
        heights[label] = bottom - top
assert 0 < heights["Modifier"] <= 2 * heights["Y aller"], heights
assert 0 < heights["Supprimer"] <= 2 * heights["Y aller"], heights
'
