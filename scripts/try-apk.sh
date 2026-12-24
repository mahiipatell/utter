#!/usr/bin/env bash
# Installs the APK on a test phone, opens it and fails if it crashes.
set -e
adb install utter.apk
adb logcat -c
adb shell am start -W -n work.mahipatel.utter/.MainActivity
sleep 12
adb exec-out screencap -p > shot-1.png
adb shell pidof work.mahipatel.utter
if adb logcat -d | grep -E "FATAL EXCEPTION|Capacitor/Console.*Uncaught"; then exit 1; fi
