# Jõuluüllatus TV-s

Soojus TV rakenduses on jõuluvaade: kuusk, langev lumi, originaal jõululugu ja
väike menüü. Avaneb rakenduse käivitamisel **23.–26.12**, kord päevas.

## Kuidas see töötab

| Säte (Seaded → JÕULUD) | Käitumine |
|---|---|
| **Automaatne** (vaikimisi) | 23.–26.12 esimesel rakenduse avamisel; samal päeval rohkem ei näita |
| **Sees** | alati, igal avamisel (mugav demo/testimise jaoks) |
| **Väljas** | ei näita kunagi |

Menüü nupud: **Jätka** (sulgub ja salvestab, et täna rohkem ei näita),
**Muusika sisse/välja**, **Ava Go3**.

Muusika mängib ainult siis, kui rakendus on ees: Home-nupp, TV puhkeseisund
või mõne teise rakenduse avamine peatab selle automaatselt. „Muusika välja“
valik jääb meelde ka järgmiseks korraks.

Muusika on originaal, autoriõigusteta lugu („Jõulud“, Jingle Bells'i viis,
avalik omand), genereeritud `scripts/make-music.py`-ga ja pakitud rakendusse
(`app/src/main/res/raw/joulud.mp3`).

## Eelvaade igal ajal

```bash
adb shell am start -n ee.soojus.tv/.MainActivity --ez christmas true
```

või skriptiga:

```bash
scripts/tv-christmas.sh
```

## Kuidas kuusk TV sisselülitamisel kohe ette tuleb

Praegu avaneb TV-l automaatselt **Go3** (Projectivy autostart). Et 23.–26.12
tuleks kohe kuusk:

1. Projectivy → menüü (⋯) → **Projectivy seaded → Toide**
2. „Käivita automaatselt alglaadimisel“ = **Soojus TV**
3. 27.12 vaheta tagasi **Go3 Eesti** peale

Kui autostart jääb Go3-le, näeb kuuske siis, kui keegi Soojus TV rakenduse avab.

## Välja lülitamine

Seaded → JÕULUD → **Väljas** (mõjub kohe, uut APK-d ei vaja).
Täielikult eemaldamiseks piisab vanema APK uuesti paigaldamisest.
