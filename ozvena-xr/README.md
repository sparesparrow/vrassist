# Ozvěna XR • Signál za zdí

Česká interaktivní laboratoř a pětikolová hra pro PICO 4 Ultra, telefon a běžný prohlížeč. Všechny potřebné soubory jsou ve složce `dist`. Toto rozšíření funguje samostatně vedle projektu VR MIDI Piano. Nevyžaduje Unity, ESP32, instalaci APK ani server pro zpracování signálu.

## Spuštění na PICO 4 Ultra

1. Otevři v PICO Browseru adresu HTTPS, na které běží obsah složky `dist`. Odkaz na zdrojové soubory na GitHubu zobrazí jen kód.
2. Vyber **Spustit VR** a potvrď oprávnění k virtuální realitě. Dívej se přitom před sebe. Model se umístí vzhledem k aktuální poloze hlavy, takže můžeš i sedět.
3. Namiř paprsek kteréhokoli ovladače na tlačítko nad stolem a stiskni spoušť. Při správném zamíření se rozsvítí oranžový rámeček. Stiskem bočního tlačítka úchopu (WebXR událost `squeeze`) přesuneš scénu před sebe.
4. Tlačítkem **Ukončit VR** se vrátíš do běžného pohledu a zachováš stav hry.

Pokud se zobrazí návod místo VR, zkontroluj, že používáš přímou zabezpečenou adresu stránky, aktuální prohlížeč s WebXR a povolené WebGL. Spuštění v náhledu souboru nebo v cizím vloženém okně může přístup k VR omezit.

## Ovládání a pokusy

- **Mapa** – na ploše stolu uvidíš sílu signálu od slabé (fialová, 0 %) po silnou (žlutá, 100 %). Bílé kruhy se šíří od vysílače. Při 5 GHz jsou blíž k sobě. Oranžová stopa ukazuje trasu robota. Dokud nepoložíš sondu, graf ukazuje signál v místech, kudy robot prochází.
- **Sonda** – klepni do barevné plochy za zdí. Ve VR na plochu namiř ovladač a stiskni spoušť. Černá značka zůstane na zvoleném místě. Přepni cihlu na beton a potom 2,4 GHz na 5 GHz. Graf po dobu šesti sekund simulace ukazuje i předchozí hodnoty v tomtéž bodě. Přesunutím sondy začne nové porovnání.
- **Pokus bez zdi** – nastav 0 cm a sleduj změnu na mapě i u sondy. Zkus sondu přesunout na stranu vysílače. Změna materiálu už tam výsledek neovlivní.
- **Zpět k robotovi** – na panelu ve VR vyber **K robotovi**. Tím sondu zrušíš. Pro pohled na cestu signálu mezi vysílačem a robotem zvol **Vlny**. K barevné ploše se vrátíš volbou **Mapa**.
- **Výzva** – robot se skryje. Porovnej sílu odezvy v zónách A, B a C. Potvrď tu nejsilnější. Za úspěšný odhad získáš bod. Po pěti kolech se zobrazí výsledek. Výzva používá vlastní scénu s cihlovou zdí a zachová nastavení laboratoře.
- **Na obrazovce** – otočení tažením myši nebo prstu, změna měřítka pomocí + a −, obnova pohledu prostředním tlačítkem. Po zaměření scény fungují šipky, Home, +, − a mezerník. V režimu Mapa posuneš sondu klávesami W, A, S, D a zrušíš ji klávesou R. Zvuk je volitelný.
- **Bez WebGL** – pro běžný pohled je součástí programu i softwarové vykreslení stejného modelu. Rychlost snímkování závisí na zařízení.

## Co znamenají procenta

Mapa, zeď a robot jsou názorná simulace. Sama stránka nic neměří, neskenuje okolí, nepoužívá kamerový obraz a nesleduje lidi. Poloha robota vzniká v programu. Skutečná měření přináší jen režim **Živě**, viz další kapitola. Animace vln má záměrně jiné měřítko než skutečné rádiové vlny.

Mapa, sonda a robot používají stejný výpočet. Ve vzdálenosti `r` od vysílače v jednotkách modelu je výchozí úroveň `100 / (1 + 0,029 × k × r²)`. Při 2,4 GHz je `k = 1`, při 5 GHz je `k = 1,34`. Pokud přímá cesta protne zeď, model započítá exponenciální útlum podle tloušťky zdi, úhlu průchodu a materiálu. U okrajů zdi přechod vyhlazuje.

Pro dřevo, cihlu a beton jsou zvoleny ilustrativní koeficienty 0,007, 0,019 a 0,038 na centimetr. Pásmo 5 GHz používá násobek koeficientu 1,52. Model nepočítá odrazy ani rušení. Procenta neslouží k určení výkonu v dBm ani k předpovědi pokrytí skutečného bytu. Výzva má samostatná herní pravidla založená na vzdálenosti zón.

## Živá data přes Join

V režimu **Živě** ukazuje karta signálu, kterou měří tvůj router a telefony. Ostatní části laboratoře zůstávají simulací. Cesta dat:

```
router (OpenWrt, iw)  ─┐
telefon (Termux:API)  ─┼─ collect/ozvena-collect.sh ── Join API sendPush "ozvena=:=<json>" ──┐
telefon (adb dumpsys) ─┘                                                                       │
                                                                                               ▼
PICO Browser ◀── HTTPS + SSE ── relay/ozvena-relay.mjs ◀── 127.0.0.1:8792 ◀── Tasker „OZ Relay“ (T Tablet 2)
```

**Co se měří.** Router, OpenWrt ani Android běžně nevydají CSI (stav jednotlivých subnosných). Sběrný skript proto čte RSSI v dBm: router u každé připojené stanice, telefon u vlastního připojení. Pohyb se odhaduje z kolísání RSSI za posledních 8 s. Když se mezi routerem a telefonem pohybuje člověk, signál kolísá o několik dB. Je to hrubý ukazatel, ne rozpoznání osoby ani polohy. Zařízení, které CSI umí (ESP32 s `esp_wifi_set_csi_rx_cb`, Raspberry Pi s nexmon_csi, router s Atheros CSI Tool), může posílat vlastní skóre pohybu v poli `motion`. Ozvěna ho pak upřednostní a označí „(CSI)“.

**Formát zprávy v1** (text příkazu Join je `ozvena=:=` a za ním JSON):

```json
{"v":1,"src":"openwrt","t":1797648441000,"dt":1000,
 "rssi":{"pixel":[-52,-60,null,-55]},
 "motion":{"esp32":[0.1,0.7]}}
```

`t` je čas posledního vzorku v ms, `dt` je rozestup vzorků a `null` znamená chybějící měření. Jména obsahují jen písmena, číslice a znaky `_ . -` (nejvýš 32). Zpráva smí mít nejvýš 16 spojení a 120 vzorků na spojení. Relé každou zprávu ověří funkcí `Live.validate` z `dist/live.js`, přidá čas příjmu `rt` a dál pošle jen ověřená pole.

### 1. Relé na tabletu (Termux nebo Debian PRoot, Node 18+)

```sh
sh relay/make-cert.sh 192.168.1.50          # IP tabletu v LAN, certifikát do ~/.config/ozvena
node relay/ozvena-relay.mjs --cert ~/.config/ozvena/relay-cert.pem --key ~/.config/ozvena/relay-key.pem
```

Při prvním spuštění vznikne token `~/.config/ozvena/relay-token` (práva 600). Stránka a stream běží na `https://<IP>:8791/` a příjem pro Tasker na `http://127.0.0.1:8792/ozvena/ingest`, dostupném jen z tabletu. Zápis vždy vyžaduje hlavičku `X-Token`.

### 2. Tasker na tabletu

```sh
python3 tasker/build-ozvena-relay.py /sdcard/Download/Ozvena.prj.xml
```

V Taskeru importuj projekt (dlouhý stisk na liště projektů → Import). Pak v UI vytvoř profil: **Event → Plugin → Join → Command**, filtr příkazu `ozvena=:=`, úloha **OZ Relay**. Úloha najde text příkazu v proměnných události, zapíše ho do souboru a pošle ho přes `nc` na relé. Když relé neběží, zobrazí hlášku „Ozvena relay: …“. Join i Tasker vyřaď z optimalizace baterie.

### 3. Sběr dat

Na routeru s OpenWrt (potřebuje `iw` a `uclient-fetch` s SSL, nebo `curl`):

```sh
echo 'tvuj-join-api-klic' > /etc/ozvena-join-key && chmod 600 /etc/ozvena-join-key
printf 'aa:bb:cc:dd:ee:02 pixel\n' > /etc/ozvena-aliases     # jen tvoje zařízení, pod čitelným jménem
sh ozvena-collect.sh --source iw --src openwrt --aliases /etc/ozvena-aliases \
   --key-file /etc/ozvena-join-key --device "T Tablet 2"
```

Na telefonu v Termuxu s Termux:API: `sh ozvena-collect.sh --source termux --src pixel --device "T Tablet 2"`. API klíč se vezme z `JOIN_API_KEY` nebo ze souboru, který uloží `npx -y mcp-server-join setup`. Přes adb nebo s rootem: `DUMPSYS="adb shell dumpsys" sh ozvena-collect.sh --source dumpsys …`.

Výchozí nastavení je jedno měření za sekundu a jeden push Join každých 10 s (`--every`, `--batch`). Častější pushe Join omezuje a vybíjejí baterii tabletu. Data proto přicházejí po dávkách se zpožděním několika sekund. Graf u živých dat končí posledním měřením a karta vypíše, jak je měření staré. Volba `--dry-run` jen vypíše zprávy a nic neposílá. Klíč se nikdy nevypisuje.

### 4. V brýlích

V PICO Browseru otevři `https://<IP tabletu>:8791/` a jednou potvrď varování k vlastnímu certifikátu. Pak se v záhlaví objeví **Živě** a ve VR panelu tlačítka **Živě** a **Další zdroj**. Když Ozvěna běží jinde přes HTTPS, přidej `?relay=https://<relé>`. Relé povoluje CORS pro stream i stav. Jestli PICO Browser povolí WebXR i na stránce s ručně potvrzeným certifikátem, je potřeba ověřit na brýlích. Když ne, použij relé za proxy s platným certifikátem, třeba `tailscale serve`.

## Vývoj a kontrola

Po stažení celé složky spusť v ní následující příkazy. První spustí testy v Node.js 20 nebo novějším. Druhý spustí lokální náhled na počítači.

```sh
node --test lab.test.cjs live.test.cjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Na stejném počítači otevři [lokální náhled](http://127.0.0.1:8080/). Pro přístup z brýlí použij statický web s HTTPS a kořenem v `dist`. Není potřeba kompilace, síťové CDN ani přístupové klíče.

Testy ověřují mapu signálu, historii sondy, herní logiku, projekci popisků a ovládací panel včetně simulované polohy hlavy a ovladače. `live.test.cjs` navíc ověřuje formát živých dat, relé (token, limity, SSE, statické soubory), sběrný skript proti napodobenému `iw`, Termux:API a Join API a úlohu Taskeru. Potřebuje `python3` a `sh`. Na cílovém zařízení ověř vstup do VR, oba ovladače, umístění sondy na mapě, přemístění scény, výzvu a opakovaný návrat do VR.

## Soubory a licence

- `dist/index.html` obsahuje ovládací prvky a matematický model. `app.js` řídí rozhraní a zvuk, `scene.js` vytváří 3D model, `software.js` zajišťuje náhradní vykreslení a `xr.js` přidává prostorový panel a ovladače. `live.js` ověřuje a zpracovává živá data.
- `relay/` obsahuje relé a pomocný skript pro certifikát, `collect/` sběrný skript a `tasker/` generátor úlohy Taskeru.
- [Three.js r160](https://github.com/mrdoob/three.js/tree/r160) a upravená geometrie RoundedBoxGeometry jsou přiloženy pod licencí MIT. Text licence je v záhlaví souboru `dist/three.min.js`.
- DM Sans je přiloženo včetně licence SIL Open Font License 1.1 v souboru `dist/fonts.css`.
- [Dokumentace PICO WebXR](https://developer.picoxr.com/document/web/webxr/).
