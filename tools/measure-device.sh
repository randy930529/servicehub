#!/usr/bin/env bash
#
# Cold-start time and memory, from the device itself.
#
# The Jest benchmarks in `__tests__/performance/` count renders, which carry
# over to the device exactly — but they cannot give milliseconds or megabytes,
# because there is no native bridge, no Yoga and no GPU in Node. This script
# is where those two numbers come from.
#
# Usage:
#   tools/measure-device.sh [runs]
#
# Needs: a booted device or emulator (`adb devices`) with the app installed.
#
set -euo pipefail

PACKAGE="${PACKAGE:-com.randy.dev.servicehub}"
RUNS="${1:-5}"

if ! adb shell pm list packages | tr -d '\r' | grep -q "package:${PACKAGE}$"; then
  echo "‼ ${PACKAGE} is not installed. Build it first: pnpm android" >&2
  exit 1
fi

ACTIVITY="$(
  adb shell cmd package resolve-activity --brief "$PACKAGE" \
    | tr -d '\r' | tail -1
)"
echo "package:  $PACKAGE"
echo "activity: $ACTIVITY"
echo

# --- cold start -------------------------------------------------------------
#
# `am start -W` reports TotalTime: from the intent to the first frame of the
# activity being drawn. Each run force-stops first, because a warm start
# measures the window manager, not the app.
#
echo "=== cold start (${RUNS} runs) ==="
total_times=()
for i in $(seq 1 "$RUNS"); do
  adb shell am force-stop "$PACKAGE"
  # The OS keeps the process around for a moment after a force-stop; starting
  # into that window measures a warm start wearing a cold start's clothes.
  sleep 2
  out="$(adb shell am start -W -n "$ACTIVITY" 2>/dev/null | tr -d '\r')"
  t="$(echo "$out" | awk -F': ' '/^TotalTime/ {print $2}')"
  total_times+=("$t")
  echo "  run $i: ${t} ms"
done

# Median, not mean: one scheduler hiccup should not move the number.
median="$(printf '%s\n' "${total_times[@]}" | sort -n | awk '{a[NR]=$1} END {print (NR%2) ? a[(NR+1)/2] : int((a[NR/2]+a[NR/2+1])/2)}')"
echo "  median: ${median} ms"
echo

# --- memory -----------------------------------------------------------------
#
# PSS is the number that matters for "how much of this device's memory is this
# app responsible for": private pages plus a fair share of the shared ones.
# Taken after the app has settled, not at the first frame.
#
echo "=== memory (after 8s on the landing screen) ==="
sleep 8
adb shell dumpsys meminfo "$PACKAGE" 2>/dev/null | tr -d '\r' \
  | awk '/^ *TOTAL PSS:|^ *TOTAL:|Native Heap|Dalvik Heap|Graphics|^ *Java Heap:|^ *EGL mtrack/ {print "  " $0}' \
  | head -12
