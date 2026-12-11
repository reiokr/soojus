# Soojus TV

Native Android TV / Google TV rakendus olemasoleva Soojuse API põhjal.

## Versioon 0.4.0

- **Kodu** – välis-/sisetemperatuur, tarbevesi, kompressor, küte, akupaak ja häirete kokkuvõte.
- **Ilm** – Open-Meteo hetkeilm ja prognoos samast serveri `/api/weather` allikast nagu veebirakenduses: temperatuur, tuntav temperatuur, tuul, niiskus, õhurõhk, sademed, päike, UV, pilvisus, nähtavus ja lumikate. Eraldi vahekaardid „Praegu“, „Prognoos“ (12 h + 7 päeva) ja „Üksikasjad“. Asukoht ja ilmaandmete vahemälu tulevad serverist, seega TV-s pole eraldi ilmateenuse seadistust.
- **Tarbevesi** – tarbevee temperatuur ja siht, tsirkulatsiooni olek.
- **Ventilatsioon** – auto / manuaal / õhutus / ülerõhk, manuaalne kiirus 1–10, õhutuse ja ülerõhu kestus. Iga muudatus küsib eraldi kinnitust ja tulemus kuvatakse ekraani all.
- **Energia** – tänane ja kuu kWh, lihtne kuu kuluprognoos, COP, ventilatsiooni kWh ning viimase 7 päeva tulpdiagramm.
- **Häired** – aktiivsed myUplinki teavitused, ventilatsiooni vead ja filtri märguanne ning viimased pumba vead (selgelt märgitud varasemateks, mitte aktiivseteks).
- **Seaded** – serveri URL koos http/https valideerimisega, hinnanguline elektrihind, värskendusintervall, ühenduse test, andmete hetktõmmis ja „Ava veebiseaded“.
- **Vastupidavus** – viimane hea seis (sh ilm) salvestatakse TV privaatsesse ketta-cache'i. Kui server või Tailscale ei vasta, näidatakse viimaseid teadaolevaid väärtusi kollase märkega „Andmed vanad“ ja proovitakse automaatselt uuesti.
- **Mugavus** – viimati avatud ekraan taastatakse järgmisel käivitusel. D-puldil on korraga ainult üks aktiivne fookus; vasakule vajutades liigud sisust menüüsse ja paremale tagasi sisusse.
- **Jõulud** – 23.–26.12 avaneb rakenduse käivitamisel jõuluvaade: kuusk, langev lumi, originaal jõululugu ja väike menüü („Jätka“, muusika sisse/välja, „Ava Go3“). Näidatakse kord päevas; Seaded → JÕULUD alt saab valida „Automaatne / Sees / Väljas“.

> Jõulud: kui soovid, et kuusk tuleks kohe TV sisselülitamisel, pane Projectivys autostardiks 23.–26.12. ajaks soojus-rakendus (vt `docs/tv-joulud.md`).

Täpsem tariif/arve, teavitused, varukoopia, Luxtronik, myUplink ja ventilatsiooni lisasätted jäävad veebirakendusse.

## Server

Rakendus kasutab vaikimisi sama URL-i, millega TV brauser töötab:

```text
https://soojus.tail3bacb0.ts.net
```

URL on muudetav rakenduse **Seaded** ekraanil. Ventilatsiooni kirjutused saadavad päised `Origin` ja `X-Soojus-Request: 1`; need peavad klappima serveri `APP_ORIGIN`-iga. Kui URL-i muudad, kontrolli, et serveri `APP_ORIGIN` oleks sama origin.

Kui TV-s on Tailscale maas, näitab rakendus „Serverit ei leitud. Kontrolli Tailscale'i ühendust ja serveri URL-i.“ Ava sel juhul TV-s Tailscale'i rakendus ja veendu, et olek on **Connected**. Pärast TV unerežiimi võib Tailscale vajada uuesti avamist; võimalusel lülita TV seadetes sisse always-on VPN.

Rakendus on V1-s **ainult lugemiseks**, välja arvatud ventilatsiooni režiimikäsud. Administraatori parooli TV-s ei hoita.

## Andmete hetktõmmis

**Seaded → „Salvesta hetktõmmis“** kirjutab kõigi ekraanide praegused väärtused loetavasse JSON-faili:

```text
/sdcard/Android/data/ee.soojus.tv/files/snapshots/soojus-seis-YYYY-MM-DD_HH-mm-ss.json
```

Faili saab arvutisse kopeerida:

```bash
adb pull /sdcard/Android/data/ee.soojus.tv/files/snapshots/
```

Hetktõmmis sisaldab serveri URL-i, rakenduse versiooni, praegust ekraani, kõiki mõõtepunkte, ventilatsiooni, ilma, energia- ja Luxtroniki andmeid ning TV seadete väärtusi. See on mõeldud hetkeseisu dokumenteerimiseks, mitte varukoopiaks – rakenduse desinstallimisel kaob ka see kaust.

## Ehitamine

Vaja on JDK 17/21 ja Android SDK-d (platform 35, build-tools 35.0.0).

```bash
cd android-tv
cat > local.properties <<EOF
sdk.dir=/home/rk/Android/Sdk
EOF
```

Debug-APK:

```bash
./gradlew :app:assembleDebug
```

Release-APK (R8 minify + resource shrink):

```bash
./gradlew :app:assembleRelease
```

APK-d asuvad:

```text
android-tv/app/build/outputs/apk/debug/app-debug.apk
android-tv/app/build/outputs/apk/release/app-release.apk
```

### Release-allkiri

Release-allkirjastus kasutab lokaalset keystore'i, mis **ei ole git'is**:

```text
android-tv/keystore/soojus-tv.jks
android-tv/keystore.properties
```

Tee mõlemast varukoopia. Kui keystore kaob, tuleb TV-lt rakendus enne uue võtmega APK paigaldamist eemaldada (`adb uninstall ee.soojus.tv`), mis kustutab ka rakenduse seaded.

Kui `keystore.properties` puudub, valmib allkirjastamata release-APK; CI saab release'i siiski kokku ehitada.

## Paigaldamine TCL Google TV-le

TV-s peab olema lubatud arendaja režiim / võrgu-ADB või kasuta faili Downloaderiga.

```bash
adb connect 192.168.100.73:5555
adb install -r app/build/outputs/apk/release/app-release.apk
```

Debug- ja release-APK-l on erinev allkiri. Esimene üleminek debug-versioonilt nõuab ühekordset `adb uninstall ee.soojus.tv` käsku; edaspidi piisab `adb install -r`-st.

## Märkused

- UI on mõeldud 16:9 TV-ekraanile, 5% overscani paddinguga, tumeda teemaga.
- Ekraan püsib rakenduse ajal põlemas.
- D-pult: vasakul menüüs üles/alla ja OK; sisus liigud nooltega nuppude vahel. Sisu lõpus ei hüppa fookus automaatselt menüüsse – menüüsse minnakse vasakule.
- Ventilatsiooni käsud rakenduvad alles pärast „Kinnita“ valimist; vaikimisi on fookus „Tühista“ peal.
- Viimase hea seisu cache asub rakenduse privaatses `files/soojus-last-state.json` failis ja seda ei ole vaja käsitsi hallata.
- `usesCleartextTraffic="true"` on sees, et lokaalne HTTP URL töötaks; eelistatud on Tailscale HTTPS.
