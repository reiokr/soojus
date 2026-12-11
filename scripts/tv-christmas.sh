#!/usr/bin/env bash
# Avab TV-s jõuluvaate kohe (eelvaade / demo) — ei muuda seadeid.
#
# Kasutus: scripts/tv-christmas.sh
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

"$ADB" connect "$TV_HOST" >/dev/null 2>&1 || true
"$ADB" -s "$TV_HOST" shell am force-stop ee.soojus.tv
"$ADB" -s "$TV_HOST" shell am start -n ee.soojus.tv/.MainActivity --ez christmas true
echo "Jõuluvaade avatud TV-s. Tagasi tavavaatesse: puldil „Jätka“."
