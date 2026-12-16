# Dyna Blaster

[Hrát v prohlížeči](https://bebul.github.io/DynaBlaster/) · [Kampaň](https://bebul.github.io/DynaBlaster/?mode=solo) · [Online pro 2–4 hráče](https://bebul.github.io/DynaBlaster/?mode=online)

Hra na Canvasu obsahuje první tři světy kampaně pro jednoho hráče, lokální Battle pro dva na jedné klávesnici a online Battle pro 2–4 hráče. Všechny režimy čtou původní grafiku a tabulky z dodané DOSové verze.

## Místní spuštění

V kořeni projektu spusťte pro online hru jednou `npm ci`, pak `npm start` a otevřete [hru na localhostu](http://127.0.0.1:8080/). Ověřeno s Node.js 22. Kampaň, lokální Battle a demo fungují i offline bez instalace balíčků. Server ukončíte pomocí Ctrl+C.

Tlačítko **Celá obrazovka** zvětší herní plochu v každém režimu. Zpět do okna se vrátíte stejným tlačítkem nebo klávesou **Esc**.

### Domácí síť bez WebRTC

1. Na jednom počítači po instalaci balíčků příkazem `npm ci` spusťte `npm run lan`. Pokud má počítač více síťových adaptérů, můžete určit vlastní adresu, například `npm run lan -- 192.168.1.10`.
2. Na všech počítačích otevřete stejnou adresu vypsanou v terminálu. V záhlaví arény uvidíte **Battle · LAN**.
3. Na každém počítači zvolte **Hrát spolu bez kódu**. První hráč se stane hostitelem společné místnosti, ke které se může připojit kdokoli na stejné LAN. Všichni zvolí **Jsem připraven** a hostitel spustí zápas.

Pro samostatnou skupinu lze také založit místnost s kódem. Kódy z domácího serveru platí jen na tomto serveru. Místnosti z GitHub Pages jsou oddělené.

Tento režim přenáší hru přes místní server pomocí WebSocketu. Funguje i bez internetu. Všichni hráči musí mít přístup na daný počítač a port ve stejné podsíti. Server nabízí soubory hry a přenáší herní data po nešifrovaném HTTP a WebSocketu, takže ho používejte jen na důvěryhodné síti. Ukončíte ho pomocí Ctrl+C nebo se po hodině bez připojených hráčů vypne sám. Běžné `npm start` zůstává dostupné jen na tomto počítači. GitHub Pages používají nadále PeerJS a WebRTC.

## Kampaň pro jednoho

Zvolte **Kampaň pro jednoho** a **Začít kampaň**. Šipkami se pohybujete, klávesou **Insert** nebo numerickou **0** pokládáte bombu. Jakmile najdete rozbušku, **End** nebo numerická **1** odpálí nejstarší položenou bombu. **P** pozastaví běžnou etapu a **Esc** vrátí hru do nabídky. [Otevřít první svět](http://127.0.0.1:8080/?mode=solo)

V etapách 1–1 až 1–7 odhalte dveře pod cihlami a zbavte se všech nepřátel. Vstupte doprostřed dveří. Zásah odkrytých dveří plamenem vypustí další nepřátele. Etapy 1–5 až 1–7 mají svislou mapu se 29 řádky. V 1–8 bojujete s šestidílným červem a dvěma strážci. Východ se objeví po jejich porážce, jakmile dohoří poslední bomba.

Další etapa začne automaticky po krátkém úvodu. Při přechodu mezi světy se navíc přibližně na šest sekund zobrazí mapa. Obojí můžete přeskočit klávesou **Enter**. V běžných etapách druhé stisknutí **P** hru obnoví. V soubojích s bossy je pauza přes **P** stejně jako v DOSu vypnutá.

Po dohrání 1–8 se přesunete do druhého světa. Zachováte skóre, životy, rychlost, kapacitu bomb a jejich dosah. Dočasné schopnosti vstupem do 2–1 vyprší. Etapy 2–5, 2–6 a 2–8 mají 31 sloupců a kamera v nich sleduje hráče vodorovně. Boss v 2–8 klade vejce. Aby se otevřel východ, porazte i zbývající protivníky a počkejte, až dohoří bomby.

Po výhře v 2–8 se přesunete do třetího světa. Zachováte skóre, životy i trvalou výbavu. Ve vodním světě použijte stejnou taktiku s bombami a východem. V 3–8 mají oba šestidílní červi vlastní zdraví. Dokud některý žije, kontakt s ním je nebezpečný.

Začínáte se dvěma náhradními životy a třemi pokračováními. Po ztrátě života se etapa vytvoří znovu a kapacita bomb, dosah a rychlost se vrátí k hodnotám při vstupu do etapy. Po vyčerpání životů se zobrazí osmipísmenné heslo. V nabídce kampaně ho můžete vložit do pole **Pokračovat z hesla**. Fungují původní hesla prvních tří světů. Pro přímý start v 2–1 použijte `MWVWQBHY` a pro 3–1 `MWVWJTHY`.

## Battle pro dva

Zvolte **Normální** nebo **S lebkami**, nastavte počet výher a stiskněte **Hrát zápas**. V každém kole jsou kromě soupeře také čtyři nepřátelé. Výbuchy se řetězí a ničením cihel můžete odkrýt větší dosah či další bombu. Lebka může dočasně změnit rychlost nebo ovládání bomb. Při dotyku se její účinek přenáší mezi hráči.

| Akce | Hráč 1 | Hráč 2 |
|---|---|---|
| Nahoru / dolů | ↑ / ↓ | Q / A |
| Doleva / doprava | ← / → | Z / X na QWERTY nebo Y / X na českém QWERTZ |
| Položit bombu | Insert nebo numerická 0 | Mezerník |

**P** pozastaví nebo obnoví hru. Přepnutí do jiného okna ji také pozastaví. **Esc** ukončí rozehraný zápas a vrátí vás k výběru. Po kole pokračujte tlačítkem **Další kolo** nebo Enterem.

## Online pro 2–4

Každý hráč na svém počítači otevře [Online pro 2–4](https://bebul.github.io/DynaBlaster/?mode=online). Jeden hráč zvolí **Založit místnost** a sdělí šestimístný kód ostatním. Ti kód zadají a zvolí **Připojit se**. Hostitel nastaví režim, počet výher (1–5, výchozí 3) a pro tři či čtyři hráče také arénu. **Standard** má 17 × 15 polí, **Small Arena** původních 15 × 13. Ve dvou se vždy hraje na původní mapě.

Všichni včetně hostitele kliknou na **Jsem připraven**. Změna nastavení připravenost zruší. Hostitel spustí zápas. Každý se pohybuje šipkami a pokládá bomby mezerníkem nebo klávesou Insert. **P** přepíná společnou pauzu. **Esc** opustí místnost, u hostitele ji ukončí pro všechny. Další kolo i odvetu po oslavě zahajuje hostitel tlačítkem nebo klávesou pro bombu.

Hostitel shromažďuje vstupy a rozesílá stejné kroky všem hráčům přes WebRTC. Hra čeká na chybějící vstupy. Podle odezvy se zadávají o 1–4 kroky dopředu. Každý hráč automaticky potvrzuje vlastní zásah, účastníci porovnají stav hry na začátku, každých 18 kroků a před připsáním výsledku. Při neshodě se kolo obnoví přehráním vstupů ze stejného seedu. Při další neshodě se opakuje bez bodu.

Při prvním připojení má hra až dvě minuty na spojení se serverem PeerJS a poté až dvě minuty na navázání WebRTC s hostitelem. Stav nad tlačítky ukazuje, na co hra čeká. Pokud hostitel odpověděl a WebRTC selže, zkuste připojení bez VPN a ověřte, že Wi-Fi dovoluje přímé spojení mezi zařízeními.

Pokud se na stejné LAN nedaří přeložit jméno hostitele končící na `.local`, může připojující se hráč rozbalit **Připojení přes LAN** a zadat soukromou IPv4 adresu hostitele. Hostitel ji ve Windows najde příkazem `ipconfig` u aktivního adaptéru Ethernet nebo Wi-Fi. Adresu lze doplnit před připojením nebo během čekání tlačítkem **Zkusit LAN**. Hra ji použije v místním prohlížeči jako další možnost pro WebRTC. Kód místnosti a přístup k serveru PeerJS jsou stále potřeba.

Při výpadku nechte kartu otevřenou. Hra počká až 15 sekund na návrat spojení. Po vypršení lhůty se nedokončené kolo nepočítá a zbývající dva či tři hráči mohou pokračovat se získanými body. Obnovením stránky se identita ztratí. Při ztrátě hostitele se místnost nepřenáší na jiného hráče.

### Připojení a vlastní PeerServer

PeerJS se načítá z lokálního balíčku až při založení místnosti nebo připojení. Výchozí PeerJS Cloud zajišťuje navázání spojení. Herní logika běží v prohlížečích. Hrajte s důvěryhodnými lidmi, přímé spojení může zpřístupnit síťovou adresu protistraně a hostitel řídí průběh zápasu. Hra nevyžaduje účty.

Pro vlastní signalizaci nastavte před připojením v prohlížečích všech hráčů `window.DYNA_PEER_OPTIONS`, například skriptem v `index.html`. Toto je ukázka pro lokální PeerServer na stejném počítači. Pro více zařízení zadejte adresu dosažitelnou ze všech počítačů. V prostředí HTTPS použijte zabezpečený PeerServer.

```js
window.DYNA_PEER_OPTIONS = {
  host: '127.0.0.1',
  port: 9000,
  path: '/myapp',
  secure: false,
};
```

Některé sítě blokují přímé spojení. V takovém případě nastavte ve stejném objektu `config: {iceServers: [...]}` se servery STUN a TURN pro WebRTC. Pro TURN dodejte `urls`, `username` a `credential` s krátkou platností za běhu. Trvalé přístupové údaje neukládejte do zdrojových souborů.

## Ověření

Testy online Battle simulují čtyři účastníky při odezvě 30, 80, 150 i 250 ms, duplicitní a opožděné zprávy, potvrzení úmrtí, remízu, odvetu, poruchu generátoru náhodných čísel a návrat po odpojení. Test vykreslení kontroluje původní tabulky DOS pro výsledky kola a oslavu každého vítěze.

`npm test` spustí testy přes vestavěný test runner Node.js. Kampaň má vítězné záznamy klávesnice pro všech 24 etap. V každém kroku se kontroluje mapa, hráčova pozice, skóre a souřadnice živých nepřátel. Na dlouhých mapách se kontroluje také kamera, u bossů poloha a zdraví jednotlivých částí. Reference pocházejí z vykonání původních 16bitových instrukcí. Všech osm etap třetího světa i souvislou hru od 1–1 do 3–8 lze ověřit s Pythonem a balíčkem Unicorn příkazem `python tests/reference/world3_dos.py --verify-keyboard`.

Při souvislé hře se seedem 0 přechází hráč do druhého světa po 12 986 krocích se skóre 35 800. Oba světy dokončí bez ztráty života po 26 242 krocích se skóre 92 800. Pro opakovatelné srovnání začíná každá etapa ve stejné fázi hodin jako v referenčním běhu. Ve skutečném DOSu může čas strávený mezi etapami změnit délku animace dveří o jeden krok. Web ukazuje původní úvodní kartu etapy po 18 tiků a vynechává postupné prolínání palety. [Klávesnice prvního světa](tests/reference/world1-continuous.json) · [Navazující záznam druhého světa](tests/reference/world2-continuous.json)

Celý [průchod všemi třemi světy](tests/reference/world3-continuous.json) začíná se seedem 2. V kroku 22 270 končí druhý svět se skóre 94 200. Hráč projde bez ztráty života i třetím světem a dokončí 3–8 v kroku 37 454 se skóre 185 200. Generátor, výbava i skóre se mezi etapami přenášejí v jedné rozehrané hře.

Při dlouhé hře jsme v DOSu narazili na případ, kdy losování nové mapy 3–5 opakuje stále stejné souřadnice. Web při prokázaném opakování celého stavu generátoru vybere první přípustné políčko po řádcích, takže rozehraná hra může pokračovat.

Po spuštění lokálního serveru lze zopakovat také kontroly přímo v Chromu. Vyžadují Playwright a jeho Chromium nebo cestu k Chromu v proměnné `CHROME`.

- `node tests/reference/check-campaign-browser.cjs` odehraje všechny tři světy z klávesnice přes běžné ovládání hry a vyzkouší původní hesla pro 2–5 a 3–8.
- `node tests/reference/check-world3-boss-canvas.cjs` porovná vrstvu obou červů v 53 snímcích samostatné vítězné hry s kreslicími příkazy z DOSu. Zahrnuje pohyb, blikání po zásahu i postupné mizení článků. Používá Python s Unicornem.
- `node tests/reference/check-world2-canvas.cjs` porovná RGBA pixely terénu s kreslicími příkazy a dekodérem grafiky z EXE. Pro každou ze tří vodorovných map zkontroluje všech 257 poloh a ověří, že se horní ukazatele neposouvají. Používá Python s Unicornem. Cestu k interpretu lze nastavit proměnnou `PYTHON`.

Battle má také původní demo pro čtyři hráče. Test po každém z **1 288** kroků zaznamená všech 195 polí mapy, pozici a stav čtyř hráčů a stav osmi slotů bomb včetně souřadnic, časovačů a fází. Kontrolní součty po blocích porovnává s nezávislou 16bitovou emulací původních rutin. V posledním kroku vyhrává hráč 3 na (128, 64).

Živý zápas má oproti demu také nepřátele. Samostatný test porovnává mapu a pozice všech čtyř nepřátel se vzorky z DOSu. Další testy kontrolují dekódované pixely, generování arén a interakci bomby s dohořívajícím předmětem. Adresy rutin, význam mapových znaků i formát dema obsahuje [rozbor původní hry](AGENTS.md).

### Čtvrtý svět v původním DOSu

Kontroly používají Python, Unicorn a Node.js a spouštějí instrukce z dodaného `DYNA.EXE`. Emulace sleduje herní stav a přeskakuje vykreslování, zvuk i čekání na hardware.

- `python -B tests/reference/verify_world4_dos.py` přehraje s původním odpočtem všech 37 454 herních kroků z 1–1 do 3–8. Ve stejné instanci přejde do 4–1 se skóre 185 200, dvěma náhradními životy a třemi pokračováními. Kapacita, dosah bomb i rychlost zůstanou stejné. Dočasné schopnosti se vynulují.
- `python -B tests/reference/verify_world4_dos.py --route tests/reference/world4-continuous.json` pokračuje až do výhry v 4–8. Souvislý záznam má 32 etap, 57 602 kroků a končí se skóre 281 300. [Pokračování klávesnicového záznamu](tests/reference/world4-continuous.json)
- `python -B tests/reference/world4_boss_dos.py` samostatně dohraje 4–8 klávesnicovými vstupy za 2 413 kroků. Cílené scénáře navíc ověřují kontakt s bossem, zpracování plamenů, podmínky otevření východu a přechod do 5–1. [Samostatný záznam bosse](tests/reference/world4-boss-keyboard.json)
