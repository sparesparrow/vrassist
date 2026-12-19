# Ozvěna XR • Signál za zdí

Česká interaktivní laboratoř a pětikolová hra pro PICO 4 Ultra, telefon a běžný prohlížeč. Všechny potřebné soubory jsou ve složce `dist`. Toto rozšíření funguje samostatně vedle projektu VR MIDI Piano. Nevyžaduje Unity, ESP32, instalaci APK ani server pro zpracování signálu.

## Spuštění na PICO 4 Ultra

1. Otevři v PICO Browseru adresu HTTPS, na které běží obsah složky `dist`. Odkaz na zdrojové soubory na GitHubu zobrazí jen kód.
2. Vyber **Spustit VR** a potvrď oprávnění k virtuální realitě. Dívej se přitom před sebe. Model se umístí vzhledem k aktuální poloze hlavy, takže můžeš i sedět.
3. Namiř paprsek kteréhokoli ovladače na tlačítko nad stolem a stiskni spoušť. Při správném zamíření se rozsvítí oranžový rámeček. Stiskem bočního tlačítka úchopu (WebXR událost `squeeze`) přesuneš scénu před sebe.
4. Tlačítkem **Ukončit VR** se vrátíš do běžného pohledu a zachováš stav hry.

Pokud se zobrazí návod místo VR, zkontroluj, že používáš přímou zabezpečenou adresu stránky, aktuální prohlížeč s WebXR a povolené WebGL. Spuštění v náhledu souboru nebo v cizím vloženém okně může přístup k VR omezit.

## Ovládání a pokusy

- **Laboratoř** – pozastav pohyb a nastav tloušťku na 0 cm. Potom zvol 20 cm cihly a porovnej frekvence 2,4 a 5 GHz. Zkus také dřevo a beton. Graf vždy přepočítá posledních šest sekund pro aktuální volbu. Modré prstence znázorňují šíření signálu, oranžová stopa ukazuje trasu robota.
- **Výzva** – robot se skryje. Porovnej sílu odezvy v zónách A, B a C. Potvrď tu nejsilnější. Za úspěšný odhad získáš bod. Po pěti kolech se zobrazí výsledek. Výzva používá vlastní scénu s cihlovou zdí a zachová nastavení laboratoře.
- **Na obrazovce** – otočení tažením myši nebo prstu, změna měřítka pomocí + a −, obnova pohledu prostředním tlačítkem. Po zaměření scény fungují šipky, Home, +, − a mezerník. Zvuk je volitelný.
- **Bez WebGL** – pro běžný pohled je součástí programu i softwarové vykreslení stejného modelu. Rychlost snímkování závisí na zařízení.

## Co znamenají procenta

Jde o názornou simulaci. Program nečte data z routeru, nezpracovává skutečné CSI, neskenuje okolí, nepoužívá kamerový obraz a nesleduje lidi. Poloha robota vzniká v programu. Animace vln má záměrně jiné měřítko než skutečné rádiové vlny.

Laboratoř počítá relativní hodnotu jako základní úroveň s periodickým kolísáním podle pohybu, vynásobenou exponenciálním útlumem. Pro dřevo, cihlu a beton jsou zvoleny ilustrativní koeficienty 0,007, 0,019 a 0,038 na centimetr. Pásmo 5 GHz používá násobek útlumu 1,52 a základní úrovně 0,91. Nejde o měření výkonu, dBm ani o předpověď pro skutečný byt. Výzva má samostatná herní pravidla založená na vzdálenosti zón.

## Vývoj a kontrola

Po stažení celé složky spusť v ní následující příkazy. První spustí testy v Node.js 20 nebo novějším. Druhý spustí lokální náhled na počítači.

```sh
node --test lab.test.cjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Na stejném počítači otevři [lokální náhled](http://127.0.0.1:8080/). Pro přístup z brýlí použij statický web s HTTPS a kořenem v `dist`. Není potřeba kompilace, síťové CDN ani přístupové klíče.

Testy ověřují herní logiku, projekci popisků a ovládací panel včetně simulované polohy hlavy a ovladače. Na cílovém zařízení ověř vstup do VR, oba ovladače, přemístění scény, výzvu a opakovaný návrat do VR.

## Soubory a licence

- `dist/index.html` obsahuje ovládací prvky a matematický model. `app.js` řídí rozhraní a zvuk, `scene.js` vytváří 3D model, `software.js` zajišťuje náhradní vykreslení a `xr.js` přidává prostorový panel a ovladače.
- [Three.js r160](https://github.com/mrdoob/three.js/tree/r160) a upravená geometrie RoundedBoxGeometry jsou přiloženy pod licencí MIT. Text licence je v záhlaví souboru `dist/three.min.js`.
- DM Sans je přiloženo včetně licence SIL Open Font License 1.1 v souboru `dist/fonts.css`.
- [Dokumentace PICO WebXR](https://developer.picoxr.com/document/web/webxr/).
