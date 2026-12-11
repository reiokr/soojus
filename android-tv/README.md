# Soojus TV

Native Android TV / Google TV rakendus olemasoleva Soojuse API põhjal.

## V1

- **Kodu** – välis-/sisetemperatuur, tarbevesi, kompressor, küte, akupaak, päevane elekter, COP ja häired.
- **Tarbevesi** – tarbevee temperatuur ja siht, tsirkulatsiooni olek.
- **Ventilatsioon** – auto / manuaal / õhutus / ülerõhk, manuaalne kiirus 1–10, õhutuse ja ülerõhu kestus.
- **Energia** – tänane ja kuu kWh, lihtne kuu kuluprognoos, COP ja ventilatsiooni kWh.
- **Seaded** – serveri URL, hinnanguline elektrihind, värskendusintervall, ühenduse test ja „Ava veebiseaded“.

Täpsem tariif/arve, teavitused, varukoopia, Luxtronik, myUplink ja ventilatsiooni lisasätted jäävad veebirakendusse.

## Server

Rakendus kasutab vaikimisi sama URL-i, millega TV brauser töötab:

```text
https://soojus.tail3bacb0.ts.net
```

URL on muudetav rakenduse **Seaded** ekraanil. Ventilatsiooni kirjutused saadavad päised `Origin` ja `X-Soojus-Request: 1`; need peavad klappima serveri `APP_ORIGIN`-iga. Kui URL-i muudad, kontrolli, et serveri `APP_ORIGIN` oleks sama origin.

Rakendus on V1-s **ainult lugemiseks**, välja arvatud ventilatsiooni režiimikäsud. Administraatori parooli TV-s ei hoita.

## Ehitamine

Vaja on JDK 17/21 ja Android SDK-d (platform 35, build-tools 35.0.0).

```bash
cd android-tv
cat > local.properties <<EOF
sdk.dir=/home/rk/Android/Sdk
EOF
./gradlew :app:assembleDebug
```

APK asub:

```text
android-tv/app/build/outputs/apk/debug/app-debug.apk
```

## Paigaldamine TCL Google TV-le

TV-s peab olema lubatud arendaja režiim / võrgu-ADB või kasuta faili Downloaderiga.

```bash
adb connect 192.168.100.73:5555
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Kui ADB ei ole saadaval, kopeeri APK USB-mäluseadmesse või Downloaderisse ja ava see TV-s.

## Märkused

- UI on mõeldud 16:9 TV-ekraanile, 5% overscani paddinguga, tumeda teemaga.
- Ekraan püsib rakenduse ajal põlemas.
- D-pult: vasakul menüüs üles/alla ja OK; sisus liigud nooltega nuppude vahel.
- Kui Tailscale TV-s katkeb, näitab rakendus võrguviga ja „Proovi uuesti“.
- `usesCleartextTraffic="true"` on sees, et lokaalne HTTP URL töötaks; eelistatud on Tailscale HTTPS.
