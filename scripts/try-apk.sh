#!/usr/bin/env bash
# Installs the APK on a test phone, turns on the daily word and fails if the app crashes.
set -ex
trap 'adb logcat -d | grep -iE "Capacitor|chromium|AndroidRuntime|LocalNotif" | tail -80 > phone-log.txt || true' EXIT
adb install utter.apk
adb shell pm grant work.mahipatel.utter android.permission.POST_NOTIFICATIONS
adb logcat -c
adb shell am start -W -n work.mahipatel.utter/.MainActivity
sleep 15
adb exec-out screencap -p > shot-1.png
tap() { # taps the first thing on screen whose text matches
  for try in 1 2 3 4 5; do # the page's text can take a moment to reach the phone's screen reader
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null || true
    adb shell cat /sdcard/ui.xml > ui.xml
    if grep -qF "$1" ui.xml; then break; fi
    sleep 4
  done
  xy=$(python3 - "$1" <<'P'
import re, sys
m = re.search(r'(?:text|content-desc)="[^"]*' + re.escape(sys.argv[1]) + r'[^"]*"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', open('ui.xml', encoding='utf-8').read())
if not m: sys.exit(f'{sys.argv[1]} is not on screen')
a, b, c, d = map(int, m.groups()); print((a + c) // 2, (b + d) // 2)
P
)
  adb shell input tap $xy; sleep 4
}
tap "Skip"
tap "Send me a daily word"
adb exec-out screencap -p > shot-2.png
echo "alarms: $(adb shell dumpsys alarm | grep -c 'work.mahipatel.utter')"
adb shell dumpsys alarm | grep -q 'work.mahipatel.utter'
tap "Hear "
adb shell dumpsys media.audio_flinger | grep -iE "active tracks|Tracks of" | head -5 || true
adb shell input swipe 540 1700 540 700 200; sleep 2
adb exec-out screencap -p > shot-3.png
# Jump to just before 9:00 tomorrow and wait for the word to arrive.
adb root; sleep 3
adb shell settings put global auto_time 0
adb shell "date -s \"\$(date -d @\$((\$(date +%s) + 86400)) +%Y-%m-%d) 08:59:50\""
sleep 25
adb shell cmd statusbar expand-notifications; sleep 3
adb exec-out screencap -p > shot-4.png
adb shell dumpsys notification --noredact | grep -A40 'pkg=work.mahipatel.utter' | grep -E 'android.title|android.text' | head -4 | tee arrived.txt
grep -q title arrived.txt
tap "Today’s word is"
adb exec-out screencap -p > shot-5.png
adb shell pidof work.mahipatel.utter
adb logcat -d | grep -iE "Capacitor/Console|LocalNotif|AndroidRuntime" | tail -20 || true
# Only crashes of this app count, not crashes of the test tools.
if adb logcat -d | grep -E "Process: work\.mahipatel\.utter|Capacitor/Console.*Uncaught"; then exit 1; fi
