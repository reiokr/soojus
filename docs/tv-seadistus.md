# TCL C6K (55C6K) seadistus — varundus ja taastamine

TV: TCL 55C6K, Google TV, Android 14 (`192.168.100.73`).
Eesmärk: avaekraanil ainult Go3, soojus, YouTube + „Kõik rakendused”;
reklaame pole; Go3 avaneb TV sisselülitamisel ise.

## Mis on TV-s muudetud

| Asi | Väärtus |
|---|---|
| Avaekraan (launcher) | Projectivy Launcher 4.74 (`com.spocky.projengmenu`) |
| Avaekraani sisu | kategooria „Lemmikud”: Go3, soojus, YouTube, „Kõik rakendused” |
| `Liugrida` (Lemmikud) | väljas — muidu libiseb valitud kaart ekraanilt välja |
| Go3 autostart | alglaadimisel + puhkeseisundist naasmisel, viivitus ~3 s |
| Go3 taustal | `RUN_IN_BACKGROUND allow`, doze-whitelist |
| Automaatne süsteemiuuendus | väljas (`ota_disable_automatic_update=1`, `tcl_app_autoupdate=0`) |
| Google TV launcher | alles (mitte kustutatud) – tagasipööramise tee |

Kõik ADB kaudu tehtud muudatused on skriptides; käsitsi tehtud on ainult
Projectivy paigutus (kategooriad, kaardid, taust) ja Go3 autostardi valik.

## Varundamine enne uuendust

```bash
scripts/tv-backup.sh
```

Salvestab `data/tv-backup/<aeg>/` kausta (gitignore'itud):

- `state.env` — taastamiseks vajalikud väärtused
- `settings-*.txt`, `appops-*.txt`, `deviceidle-whitelist.txt`, `packages.txt`
- `ProjectivyLauncher-4.74.apk` (laetakse esimesel korral, ~11 MB)

## Süsteemiuuenduse tegemine

Kontrolli, kas uuendus on üldse saadaval:

```bash
scripts/tv-update-check.sh
```

Väljund näitab praegust püsivara (nt `V8-0012T01-LF1V657.003276`) ja kas
„Praegune versioon on uusim” või on uuem saadaval.

Kui uuendus on olemas, tehakse see TV-s: **Seaded → Süsteem → Teave →
Süsteemivärskendus → Võrgu Uuendamine** (automaatne uuendus on väljas,
seega uuendus käivitub ainult käsitsi).

Enne uuendust:

1. `scripts/tv-backup.sh`
2. Jäta TV vooluvõrku (uuendus võib kesta 10–20 min ja TV taaskäivitub mitu korda)

## Taastamine pärast uuendust

```bash
scripts/tv-restore.sh --check    # ainult vaata, mis seisus on
scripts/tv-restore.sh            # rakenda kõik tagasi
```

Skript teeb:

1. paigaldab Projectivy, kui see kadus
2. lülitab sisse ligipääsetavuse teenuse (Home-nupu ülevõtmine)
3. seab vaikimisi avaekraani, `AUTO_START`, doze-whitelisti
4. lubab Go3-l taustal joosta
5. blokeerib automaatsed süsteemiuuendused

Pärast skripti kontrolli puldist (30 sek):

- Home → näed 4 kaarti
- Projectivy seaded → Toide → Go3 autostart on paigas
- Seaded → Süsteem → Teave → Süsteemivärskendus → „Automaatne uuendus” väljas

## Kui Projectivy paigutus läheb kaotsi

Tavaline süsteemiuuendus **ei kustuta rakenduse andmeid** — paigutus jääb alles.
Kaotsi läheb see ainult tehasealuse seadistuse või Projectivy uuesti paigaldamise korral.

Selleks puhuks saab Projectivys teha ekspordi:
**Projectivy seaded → Halda sätteid → Ekspordi → Salvesta kohalikult**.
TV-s puudub vaikimisi failihaldur, seega on ekspordiks vaja ühte paigaldatud
failihaldurit (nt AnExplorer). Eksporditud `.plbackup` faili saab hiljem
tagasi tuua: **Halda sätteid → Impordi**.

## ADB

Võrgu-ADB on TV-s sees (port 5555), et skriptid töötaksid. Kui seda ei vajata:

- TV: Seaded → Süsteem → Teave → Arendaja valikud → võrgu-ADB välja
- või `adb disconnect 192.168.100.73:5555`
