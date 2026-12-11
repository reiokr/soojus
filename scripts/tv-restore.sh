#!/usr/bin/env bash
# TV seadistuse taastamine pärast süsteemiuuendust / tehasealgsest seisust.
# Rakendab tagasi kõik ADB kaudu tehtud muudatused:
#   - Projectivy Launcher (paigaldus, kui puudub)
#   - ligipääsetavuse teenus (launcheri "Home" nupu ülevõtmine)
#   - vaikimisi avaekraan, AUTO_START app-op, doze-whitelist
#   - Go3 taustaprotsess (jätkab sealt, kus pooleli)
#   - automaatsete süsteemiuuenduste blokeering
#
# Kasutus:
#   scripts/tv-restore.sh                # kasutab viimast varundust
#   scripts/tv-restore.sh 20261211-224500
#   scripts/tv-restore.sh --check        # ainult kontroll, ei muuda midagi
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TV_HOST="${TV_HOST:-192.168.100.73:5555}"
PKG_LAUNCHER="com.spocky.projengmenu"
PKG_GO3="tv.go3.android.tv"
ACC_COMPONENT="$PKG_LAUNCHER/com.spocky.projengmenu.services.ProjectivyAccessibilityService"
NOTIF_COMPONENT="$PKG_LAUNCHER/com.spocky.projengmenu.services.notification.NotificationListener"
HOME_COMPONENT="$PKG_LAUNCHER/com.spocky.projengmenu.ui.home.MainActivity"

CHECK_ONLY=0
STAMP=""
for arg in "$@"; do
  case "$arg" in
    --check) CHECK_ONLY=1 ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) STAMP="$arg" ;;
  esac
done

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
  exit 1
fi

if [[ -z "$STAMP" ]]; then
  STAMP="$(ls -1 "$ROOT/data/tv-backup" 2>/dev/null | grep -E '^[0-9]{8}-[0-9]{6}$' | sort | tail -1 || true)"
fi
BK="$ROOT/data/tv-backup/${STAMP:-}"
if [[ -n "$STAMP" && -f "$BK/state.env" ]]; then
  echo "Kasutan varundust: $BK"
else
  echo "Varundust ei leitud – rakendan teadaolevad väärtused."
fi

sh() { "$ADB" -s "$TV_HOST" shell "$@"; }

"$ADB" connect "$TV_HOST" >/dev/null 2>&1 || true
if ! "$ADB" -s "$TV_HOST" get-state >/dev/null 2>&1; then
  echo "VIGA: TV-le ($TV_HOST) ei saa külge. Lülita TV-s sisse võrgu-ADB." >&2
  exit 1
fi

report() {
  printf '  %-42s %s\n' "$1" "$2"
}

state() {
  sh settings get secure enabled_accessibility_services
  sh settings get secure accessibility_enabled
  sh appops get "$PKG_LAUNCHER" AUTO_START 2>/dev/null || true
  sh settings get system tcl_app_autoupdate
  sh settings get global ota_disable_automatic_update
}

if [[ "$CHECK_ONLY" == 1 ]]; then
  echo "Seis TV-s:"
  report "accessibility_enabled" "$(sh settings get secure accessibility_enabled)"
  report "accessibility teenus" "$(sh settings get secure enabled_accessibility_services)"
  report "launcher AUTO_START" "$(sh appops get "$PKG_LAUNCHER" AUTO_START 2>/dev/null || echo '?')"
  report "tcl_app_autoupdate" "$(sh settings get system tcl_app_autoupdate)"
  report "ota_disable_automatic_update" "$(sh settings get global ota_disable_automatic_update)"
  report "installitud launcher" "$(sh pm list packages | grep -c "$PKG_LAUNCHER" || true)"
  exit 0
fi

# --- 1. Projectivy Launcher ------------------------------------------------
if ! sh pm list packages | grep -q "$PKG_LAUNCHER"; then
  APK="$(ls -1 "$ROOT"/data/tv-backup/ProjectivyLauncher-*.apk 2>/dev/null | tail -1 || true)"
  if [[ -z "$APK" ]]; then
    echo "Projectivy APK puudub. Laen alla…"
    APK="$ROOT/data/tv-backup/ProjectivyLauncher-4.74.apk"
    curl -fsSL -o "$APK" \
      "https://github.com/spocky/miproja1/releases/download/4.74/ProjectivyLauncher-4.74-c101-xda-release.apk"
  fi
  "$ADB" -s "$TV_HOST" install -r "$APK" >/dev/null
  echo "Projectivy paigaldatud."
else
  echo "Projectivy on juba paigaldatud."
fi

# --- 2. Ligipääsetavuse teenus (Home-nupu ülevõtmine) ----------------------
CUR_ACC="$(sh settings get secure enabled_accessibility_services)"
if [[ "$CUR_ACC" == "null" || -z "$CUR_ACC" ]]; then
  NEW_ACC="$ACC_COMPONENT"
elif [[ "$CUR_ACC" != *"$ACC_COMPONENT"* ]]; then
  NEW_ACC="$CUR_ACC:$ACC_COMPONENT"
else
  NEW_ACC="$CUR_ACC"
fi
sh settings put secure enabled_accessibility_services "'$NEW_ACC'"
sh settings put secure accessibility_enabled 1

# --- 3. Teavituste juurdepääs (Projectivy kanalid) -------------------------
CUR_NOTIF="$(sh settings get secure enabled_notification_listeners)"
if [[ "$CUR_NOTIF" == "null" || -z "$CUR_NOTIF" ]]; then
  NEW_NOTIF="$NOTIF_COMPONENT"
elif [[ "$CUR_NOTIF" != *"$NOTIF_COMPONENT"* ]]; then
  NEW_NOTIF="$CUR_NOTIF:$NOTIF_COMPONENT"
else
  NEW_NOTIF="$CUR_NOTIF"
fi
sh settings put secure enabled_notification_listeners "'$NEW_NOTIF'"

# --- 4. Avaekraan, autostart, taustaprotsessid ----------------------------
sh cmd package set-home-activity "$HOME_COMPONENT" >/dev/null 2>&1 || true
sh appops set "$PKG_LAUNCHER" AUTO_START allow >/dev/null 2>&1 || true
sh dumpsys deviceidle whitelist +"$PKG_LAUNCHER" >/dev/null 2>&1 || true
sh appops set "$PKG_GO3" RUN_IN_BACKGROUND allow >/dev/null 2>&1 || true
sh dumpsys deviceidle whitelist +"$PKG_GO3" >/dev/null 2>&1 || true
sh settings put global always_finish_activities 0 >/dev/null 2>&1 || true

# --- 5. Automaatsed süsteemiuuendused kinni -------------------------------
sh settings put system tcl_app_autoupdate 0
sh settings put global ota_disable_automatic_update 1

# --- 6. Kontroll ----------------------------------------------------------
echo
echo "Kontroll:"
report "accessibility_enabled" "$(sh settings get secure accessibility_enabled)"
report "accessibility teenus" "$(sh settings get secure enabled_accessibility_services | tr ':' '\n' | grep -c projeng)"
report "launcher AUTO_START" "$(sh appops get "$PKG_LAUNCHER" AUTO_START 2>/dev/null | tr -d '\n')"
report "tcl_app_autoupdate" "$(sh settings get system tcl_app_autoupdate)"
report "ota_disable_automatic_update" "$(sh settings get global ota_disable_automatic_update)"

cat <<'EOF'

Käsitsi üle vaadata (ainult TV puldiga):
  1. Projectivy paigutus: menüü (⋯) -> Muuda kategooriaid
     - "Lemmikud" rida: Go3, soojus, YouTube, "Kõik rakendused"
     - Lemmikud -> Liugrida = VÄLJAS (muidu libiseb valitud kaart ekraanilt välja)
  2. Go3 autostart: Projectivy seaded -> Toide
     - "Käivita automaatselt alglaadimisel" = Go3 Eesti
     - "...ja puhkeseisundist naasmisel" = sees
     - viivitus ~3 s
  3. Seaded -> Süsteem -> Teave -> Süsteemivärskendus -> "Automaatne uuendus" = väljas

Kui Projectivy paigutus läks kaotsi (nt tehasealune seade), saab selle
taastada .plbackup failist: Projectivy seaded -> Halda sätteid -> Impordi.
Selleks on TV-s vaja failihaldurit (nt AnExplorer) – vaikimisi seda pole.
EOF
