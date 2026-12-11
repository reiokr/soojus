#!/usr/bin/env bash
# Kontrollib, kas TCL-l on uus püsivara saadaval (ei paigalda midagi).
# Avab TV seadetes "Võrgu Uuendamine" ekraani puldi-sündmustega, loeb teksti
# ja naaseb avaekraanile.
#
# Kasutus: scripts/tv-update-check.sh
set -euo pipefail

TV_HOST="${TV_HOST:-192.168.100.73:5555}"

if [[ -z "${ADB:-}" ]]; then
  for cand in "$(command -v adb 2>/dev/null || true)" \
              "$HOME/Android/Sdk/platform-tools/adb" \
              "/opt/android-sdk/platform-tools/adb" \
              "/usr/lib/android-sdk/platform-tools/adb"; do
    if [[ -n "$cand" && -x "$cand" ]]; then ADB="$cand"; break; fi
  done
fi
[[ -n "${ADB:-}" ]] || { echo "VIGA: adb puudub (sudo pacman -S android-tools)" >&2; exit 1; }

sh() { "$ADB" -s "$TV_HOST" shell "$@"; }
key() { sh input keyevent "KEYCODE_$1"; sleep 0.6; }

"$ADB" connect "$TV_HOST" >/dev/null 2>&1 || true

# Seaded -> Süsteem -> Teave -> (parem paneel) Võrgu Uuendamine
sh am start -n com.android.tv.settings/.MainSettings >/dev/null
sleep 3
for _ in 1 2 3 4 5 6; do key DPAD_DOWN; done     # Süsteem
key DPAD_CENTER
sleep 2
key DPAD_DOWN; key DPAD_DOWN                      # Teave
key DPAD_CENTER
sleep 2
key DPAD_RIGHT                                    # parem paneel
key DPAD_DOWN                                     # Võrgu Uuendamine
key DPAD_CENTER
sleep 10

sh uiautomator dump /sdcard/ui-update.xml >/dev/null 2>&1 || true
TEXT="$(sh cat /sdcard/ui-update.xml 2>/dev/null | tr '>' '\n' | grep -oE 'text="[^"]+"' | sed 's/text="//; s/"$//' | grep -v '^$' || true)"
sh rm -f /sdcard/ui-update.xml >/dev/null 2>&1 || true

CURRENT="$(printf '%s\n' "$TEXT" | grep -E '^V[0-9]' | head -1 || true)"
echo "Praegune püsivara: ${CURRENT:-teadmata}"
echo "TV vastus:"
printf '%s\n' "$TEXT" | grep -iE 'uusim|uuem|saadaval|uuendus|värskend' | head -5 | sed 's/^/  /' || true

sh input keyevent KEYCODE_HOME >/dev/null 2>&1 || true
