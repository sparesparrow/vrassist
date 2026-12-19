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

V režimu **Živě** ukazuje karta sílu signálu naměřenou routerem a telefony. Ostatní části laboratoře zůstávají simulací. Cesta dat:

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

### 1. T Tablet 2 a lokální zkouška relé

Na tabletu i telefonech používej **nativní Termux**. Termux, Termux:Boot a případně Termux:API instaluj ze stejného zdroje, aby měly kompatibilní podpisy. Příkazy spouštěj ze složky `ozvena-xr` v soukromém úložišti Termuxu. Rezervuj tabletu v DHCP stabilní IPv4 adresu. Místo `192.168.1.50` níže použij jeho adresu.

```sh
pkg install nodejs-lts python openssl-tool curl termux-services
termux-setup-storage
sh relay/make-cert.sh 192.168.1.50
cfg="$HOME/.config/ozvena"
node relay/ozvena-relay.mjs --host "$(cat "$cfg/relay-host")" \
  --cert "$cfg/relay-cert.pem" --key "$cfg/relay-key.pem"
```

První start vytvoří soukromý `relay-token`. Skript pro certifikát uloží i adresu do `relay-host`. Pokud už máš odpovídající certifikát ze starší verze, stačí doplnit tento soubor jediným řádkem s IPv4 adresou. Při změně IP vygeneruj nový certifikát.

V druhém okně Termuxu zkontroluj stav a předej jednu testovací dávku přímo na tablet. Token se načte ze souboru.

```sh
cfg="$HOME/.config/ozvena"
status() {
  curl -fsS --cacert "$cfg/relay-cert.pem" "https://$(cat "$cfg/relay-host"):8791/ozvena/status"
  echo
}
status
printf 'X-Token: %s\n' "$(cat "$cfg/relay-token")" | \
  curl -sS -H @- -H 'Content-Type: application/json' -w '\nHTTP %{http_code}\n' \
  --data "{\"v\":1,\"src\":\"test\",\"t\":$(date +%s)000,\"dt\":1000,\"rssi\":{\"wifi\":[-58]}}" \
  http://127.0.0.1:8792/ozvena/ingest
status
```

Čekej HTTP 202 a zvýšení čítače `received` o jednu dávku. Před ostrým provozem relé restartuj a znovu načti stránku, aby zdroj `test` zmizel. HTTP 401 značí nesprávný token, 400 chybná data a 413 tělo nad 16 KiB.

**Síť a soukromí.** Port 8792 je dostupný jen na tabletu. Na 8791 běží stránka, stav a SSE pro čtení bez přihlášení a také příjem s tokenem. Stav a stream dovolují CORS. Používej důvěryhodnou LAN, omez přístup firewallem a porty nepřesměrovávej do internetu. Přes Join odcházejí jména zdrojů, čas a měření. Používej jen vlastní zařízení a přezdívky.

### 2. Kalibrace Joinu v Taskeru

1. V Joinu ověř název **T Tablet 2**, příjem push zpráv a integraci s Taskerem. Povol Taskeru přístup do `/sdcard/Tasker`. U Joinu, Taskeru i Termuxu povol běh na pozadí.
2. V Termuxu vygeneruj samostatný testovací projekt bez tokenu.

   ```sh
   python3 tasker/build-ozvena-relay.py --calibrate /sdcard/Download/OzvenaTest.prj.xml
   ```

3. V Taskeru podrž lištu projektů, vyber **Import** a načti soubor. Vytvoř jediný profil **Event → Plugin → Join → Command** s filtrem `ozvena=:=*` a přiřaď mu **OZ Calibrate**. Podle verze může být událost označená jako příchozí push.
4. Pošli přes Join na tablet jednu zkušební dávku z kroku 3. Kalibrace vypíše jen dostupné názvy a formáty proměnných. Čítač relé se zatím nezmění. Pokud se profil nespustí, ověř v Joinu doručení, přesnou shodu filtru a historii běhu Taskeru. Pokud žádná proměnná neodpovídá, otevři v editoru úlohy seznam proměnných události lupou a přidej její název ke kalibraci přes `--variable`.
5. Do následujícího příkazu dosaď nalezenou proměnnou místo ukázkového `jtext`. Přednost má údaj označený „příkaz“. Samotný JSON je povolen jen v explicitně zvolené proměnné.

   ```sh
   python3 tasker/build-ozvena-relay.py --variable jtext /sdcard/Download/Ozvena.prj.xml
   ```

6. Importuj projekt **Ozvena** a ve stávajícím profilu nahraď kalibraci úlohou **OZ Relay**. V nastavení úlohy nastav **Collision Handling → Run Both Together**, aby souběžné dávky z různých zařízení mohly doběhnout. Každý běh používá vlastní dočasný soubor. Odstraň exporty z Download po importu. Produkční XML obsahuje token a Android nemusí na sdíleném úložišti respektovat práva souboru. Generátor existující export nepřepisuje.
7. Při vypnutých ostatních zdrojích zopakuj jednu dávku. Porovnej `status` před a po odeslání. `received` musí stoupnout právě o jednu dávku a `rejected` zůstat stejné. Při 401 znovu vygeneruj projekt s tokenem běžícího relé. Při chybě spojení ověř port 8792, oprávnění k souborům a dostupnost `nc -q` v shellu Taskeru.

### 3. Zdroje a jednotlivé dávky

Na každém odesílateli ulož Join API klíč jako jeden řádek do soukromého souboru s právy 600. Vytvoř ho s `umask 077` v editoru. Klíč nepiš do příkazového řádku, protokolů ani repozitáře. Skript upřednostní `--key-file`, potom `JOIN_API_KEY` a nakonec konfiguraci `mcp-server-join`. S curl se URL předává standardním vstupem. U záložního `uclient-fetch` a wget může být URL s klíčem viditelná v seznamu procesů. Na sdíleném systému používej curl.

**Router s OpenWrt.** Přes SSH ověř `iw dev` a `iw dev <rozhraní> station dump`. Potřebuješ `iw`, curl nebo `uclient-fetch` s TLS, kořenové certifikáty a správný čas. Zkopíruj `collect/ozvena-collect.sh` do `/usr/libexec/ozvena-collect.sh` a `deploy/ozvena.init` do `/etc/init.d/ozvena`. Do `/etc/ozvena-aliases` zapiš na každý řádek MAC a přezdívku, například `aa:bb:cc:dd:ee:02 telefon1`. Zohledni privátní MAC telefonu pro danou síť. Soubor zajistí, že se odešlou jen uvedené stanice.

```sh
chmod 600 /etc/ozvena-join-key /etc/ozvena-aliases
router_batch() {
  sh /usr/libexec/ozvena-collect.sh --source iw --src openwrt \
    --aliases /etc/ozvena-aliases --key-file /etc/ozvena-join-key \
    --device "T Tablet 2" --every 1 --batch 10 --count 1 "$@"
}
router_batch --dry-run
router_batch
```

**Telefon s Androidem.** Nainstaluj aplikaci Termux:API, povol vyžadovaná oprávnění k poloze a blízkým zařízením a ověř připojení k Wi-Fi. Pro každý telefon nastav jiné `--src`. Soubor s klíčem ulož do `~/.config/ozvena/join-key`.

```sh
pkg install termux-api curl termux-services
termux-wifi-connectioninfo
phone_batch() {
  sh collect/ozvena-collect.sh --source termux --src telefon1 \
    --key-file "$HOME/.config/ozvena/join-key" --device "T Tablet 2" \
    --every 1 --batch 10 --count 1 "$@"
}
phone_batch --dry-run
phone_batch
```

Pokud nemáš Termux:API, na počítači s autorizovaným ADB zkus `DUMPSYS="adb shell dumpsys" sh collect/ozvena-collect.sh --source dumpsys --src telefon1 --dry-run --count 1`. Ověř údaj proti aktuálnímu spojení. Formát výpisu se liší podle Androidu.

`--dry-run` nic neodesílá. `--count 1` skončí chybou při chybějícím měření i odmítnutí Joinem. Zpráva `sent` potvrzuje přijetí u Join API. Doručení do Taskeru ověř čítačem relé. Výchozí interval je 1 s a jedna dávka obsahuje 10 vzorků. Při více zdrojích sleduj limity Joinu a spotřebu baterie. Některé verze OpenWrt podporují pouze celé sekundy.

### 4. PICO a zkouška provozu

Na stejné síti otevři v PICO Browseru `https://<IP tabletu>:8791/`. U vlastního certifikátu ověř otisk proti `openssl x509 -in ~/.config/ozvena/relay-cert.pem -noout -fingerprint -sha256` na tabletu. Zvol **Živě**, pak **Spustit VR**. Zkontroluj oběma ovladači **Další zdroj**, názvy zařízení, dBm, stáří a návrat přes **Laboratoř**. Robot a plocha stále ukazují model.

Pokud PICO po přijetí certifikátu nepovolí zabezpečený kontext nebo WebXR, použij v LAN reverzní proxy s certifikátem důvěryhodným pro PICO. Nasměruj její DNS jméno na místní IP proxy, předej celý web včetně `/ozvena/stream` na HTTPS tabletu, důvěřuj jeho konkrétnímu certifikátu a vypni ukládání SSE do vyrovnávací paměti. Web i stream otevři pod stejným jménem. Alternativní statické nasazení podporuje `?relay=https://<relé>`.

Při výpadku sleduj stáří posledního vzorku. Po 30 s se má ukázat **Neaktuální** a zmizet odhad pohybu. Po obnovení stránky se vzorky nesmějí omladit. Relé posílá čas příjmu `rt` a odeslání `st` v ms, přehrává jen posledních 60 s. Rozdíl hodin zdroje a relé omezuje odhad zpoždění před přijetím na 0 až 30 s. Graf končí posledním vzorkem.

### 5. Provoz po restartu

Po jednorázových kontrolách ukonči ruční procesy. Na Androidu otevři alespoň jednou Termux:Boot a po instalaci `termux-services` znovu spusť Termux. Ponech složku projektu na místě. Instalátor vytvoří službu runit a spouštěč `~/.termux/boot/ozvena-services` s wake lockem. Ten zvyšuje spotřebu baterie.

| Zařízení | Aktivace | Kontrola | Vypnutí |
|---|---|---|---|
| Tablet | `sh deploy/termux-service.sh relay` | `sv status ozvena-relay` | `sv-disable ozvena-relay` |
| Telefon | `sh deploy/termux-service.sh phone telefon1` | `sv status ozvena-phone` | `sv-disable ozvena-phone` |
| OpenWrt | `chmod 755 /etc/init.d/ozvena && /etc/init.d/ozvena enable && /etc/init.d/ozvena start` | `logread -e ozvena` | `/etc/init.d/ozvena stop && /etc/init.d/ozvena disable` |

Při úplném vypnutí služeb v Termuxu odstraň také jejich spouštěč `ozvena-services` a uvolni wake lock příkazem `termux-wake-unlock`. Po restartu zařízení zkontroluj služby a spusť na tabletu následující zkoušku s názvy všech skutečných zdrojů.

```sh
node relay/check-live.mjs 1800 openwrt telefon1
```

Zhasni displej tabletu. Kontrola čte SSE přes ověřené HTTPS, vynechá historii a po 30 minutách vypíše počty dávek a nejdelší prodlevy. Návratový kód 0 vyžaduje nová RSSI od všech zadaných zdrojů, nepřerušené spojení a prodlevy kratší než 30 s. Při nastavování můžeš použít 30 místo 1800.

## Vývoj a kontrola

Po stažení celé složky spusť v ní následující příkazy. První spustí testy v Node.js 20 nebo novějším. Druhý spustí lokální náhled na počítači.

```sh
node --test lab.test.cjs live.test.cjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Na stejném počítači otevři [lokální náhled](http://127.0.0.1:8080/). Pro přístup z brýlí použij statický web s HTTPS a kořenem v `dist`. Není potřeba kompilace, síťové CDN ani přístupové klíče.

Testy ověřují mapu signálu, historii sondy, herní logiku, projekci popisků a ovládací panel včetně simulované polohy hlavy a ovladače. `live.test.cjs` navíc ověřuje formát živých dat, relé (token, limity, SSE, statické soubory), sběrný skript proti napodobenému `iw`, Termux:API a Join API a úlohu Taskeru. Potřebuje `python3` a `sh`. Na cílovém zařízení ověř vstup do VR, oba ovladače, umístění sondy na mapě, přemístění scény, výzvu a opakovaný návrat do VR.

### Stav ověření

- V Linuxu prošly testy s Node.js 24.22.3 a Pythonem 3.12.14. V Chromiu 156 prošel přenos dvou zdrojů přes místní náhradu Join API, JavaScriptlet ve VM, Toybox nc 0.8.9, relé s HTTPS a SSE. Po obnovení stránky zůstalo měření staré 41 s označené jako neaktuální.
- Pro sběr byly použity BusyBox a uclient-fetch z obrazu OpenWrt 24.10.5 x86-64 se simulovaným `iw`. Ověřeno také pod dashem. Linuxový runit po ukončení procesu znovu spustil relé. Kontrola SSE prošla krátkou zkouškou.
- Na skutečném vybavení zbývá ověřit proměnnou Joinu, Tasker, živé RSSI, WebXR a důvěru certifikátu v PICO, automatický start po restartu a 30 minut provozu se zhasnutým displejem.

## Soubory a licence

- `dist/index.html` obsahuje ovládací prvky a matematický model. `app.js` řídí rozhraní a zvuk, `scene.js` vytváří 3D model, `software.js` zajišťuje náhradní vykreslení a `xr.js` přidává prostorový panel a ovladače. `live.js` ověřuje a zpracovává živá data.
- `relay/` obsahuje relé a pomocný skript pro certifikát, `collect/` sběrný skript a `tasker/` generátor úlohy Taskeru.
- [Three.js r160](https://github.com/mrdoob/three.js/tree/r160) a upravená geometrie RoundedBoxGeometry jsou přiloženy pod licencí MIT. Text licence je v záhlaví souboru `dist/three.min.js`.
- DM Sans je přiloženo včetně licence SIL Open Font License 1.1 v souboru `dist/fonts.css`.
- [Dokumentace PICO WebXR](https://developer.picoxr.com/document/web/webxr/).
