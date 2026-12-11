#!/usr/bin/env bash
# TV seadistuse varundus (TCL C6K / Google TV + Projectivy Launcher).
# Salvestab kõik ADB kaudu muudetud seaded, et need saaks pärast
# süsteemiuuendust või tehasealgsesse seisu taastada: scripts/tv-restore.sh
#
# Kasutus:
#   scripts/tv-backup.sh                 # vaikehost 192.168.100.73:5555
#   TV_HOST=192.168.100.73:5555 scripts/tv-backup.sh
#   ADB=/tmp/opencode/pt/platform-tools/adb scripts/tv-backup.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TV_HOST="${TV_HOST:-192.168.100.73:5555}"
PKG_LAUNCHER="com.spocky.projengmenu"
PKG_GO3="tv.go3.android.tv"

# --- adb leidmine ---------------------------------------------------------
if [[ -z "${ADB:-}" ]]; then
  for cand in "$(command -v adb 2>/dev/null || true)" \
              "$HOME/Android/Sdk/platform-tools/adb" \
              "/opt/android-sdk/platform-tools/adb" \
              "/usr/lib/android-sdk/platform-tools/adb"; do
    if [[ -n "$cand" && -x "$cand" ]]; then ADB="$cand"; break; fi
  done
fi
if [[ -z "${ADB:-}" ]]; then
  echo "VIGA: adb puudub. Paigalda: sudo pacman -S android-tools" >&2
  echo "      või anna tee: ADB=/tee/adb scripts/tv-backup.sh" >&2
  exit 1
fi

sh() { "$ADB" -s "$TV_HOST" shell "$@"; }

"$ADB" connect "$TV_HOST" >/dev/null 2>&1 || true
if ! "$ADB" -s "$TV_HOST" get-state >/dev/null 2>&1; then
  echo "VIGA: TV-le ($TV_HOST) ei saa külge. Kontrolli, et võrgu-ADB on TV-s sees." >&2
  exit 1
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="$ROOT/data/tv-backup/$STAMP"
mkdir -p "$OUT"

echo "Varundan -> $OUT"

# --- toorandmed (inimlikult loetavad) -------------------------------------
sh settings list secure  > "$OUT/settings-secure.txt"
sh settings list global  > "$OUT/settings-global.txt"
sh settings list system  > "$OUT/settings-system.txt"
sh appops get "$PKG_LAUNCHER" > "$OUT/appops-launcher.txt" 2>/dev/null || true
sh appops get "$PKG_GO3"      > "$OUT/appops-go3.txt" 2>/dev/null || true
sh dumpsys deviceidle whitelist > "$OUT/deviceidle-whitelist.txt"
sh pm list packages > "$OUT/packages.txt"
sh dumpsys package "$PKG_LAUNCHER" | grep -E "versionName|versionCode" > "$OUT/launcher-version.txt" || true

# --- taastamiseks vajalikud väärtused -------------------------------------
ACC_SERVICES="$(sh settings get secure enabled_accessibility_services)"
NOTIF_LISTENERS="$(sh settings get secure enabled_notification_listeners)"
HOME_ACTIVITY="$(sh cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME | tail -1)"

q() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }

{
  echo "# Loodud: $(date -Is)"
  echo "TV_HOST=$(q "$TV_HOST")"
  echo "ACC_ENABLED=$(q "$(sh settings get secure accessibility_enabled)")"
  echo "ACC_SERVICES=$(q "$ACC_SERVICES")"
  echo "NOTIF_LISTENERS=$(q "$NOTIF_LISTENERS")"
  echo "HOME_ACTIVITY=$(q "$HOME_ACTIVITY")"
  echo "TCL_APP_AUTOUPDATE=$(q "$(sh settings get system tcl_app_autoupdate)")"
  echo "OTA_DISABLE=$(q "$(sh settings get global ota_disable_automatic_update)")"
  echo "ALWAYS_FINISH=$(q "$(sh settings get global always_finish_activities)")"
  echo "LAUNCHER_AUTO_START=$(q "$(sh appops get "$PKG_LAUNCHER" AUTO_START 2>/dev/null || true)")"
  echo "GO3_RUN_IN_BACKGROUND=$(q "$(sh appops get "$PKG_GO3" RUN_IN_BACKGROUND 2>/dev/null || true)")"
} > "$OUT/state.env"

# --- Projectivy APK (taastamiseks vajalik, kui rakendus kaob) --------------
APK="$ROOT/data/tv-backup/ProjectivyLauncher-4.74.apk"
if [[ ! -f "$APK" ]]; then
  echo "Laen Projectivy APK (ainult esimesel korral)…"
  curl -fsSL -o "$APK" \
    "https://github.com/spocky/miproja1/releases/download/4.74/ProjectivyLauncher-4.74-c101-xda-release.apk" \
    || echo "HOIATUS: APK allalaadimine ebaõnnestus (taastamisel laadi käsitsi)." >&2
fi

echo
echo "Valmis. Varundatud failid:"
ls -1 "$OUT"
echo
echo "Taastamine:  scripts/tv-restore.sh $STAMP"
