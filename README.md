# Dyna Blaster

Hra na Canvasu obsahuje první tři světy kampaně pro jednoho hráče a lokální Battle pro dva na jedné klávesnici. Oba režimy čtou původní grafiku a tabulky z dodané DOSové verze.

## Spuštění

V kořeni projektu spusťte `npm start` a otevřete [hru na localhostu](http://127.0.0.1:8080/). Stačí Node.js (ověřeno s verzí 22). Hra používá lokální soubory a obejde se bez instalace balíčků. Server ukončíte pomocí Ctrl+C.

## Kampaň pro jednoho

Zvolte **Kampaň pro jednoho** a **Začít kampaň**. Šipkami se pohybujete, klávesou **Insert** nebo numerickou **0** pokládáte bombu. Jakmile najdete rozbušku, **End** nebo numerická **1** odpálí nejstarší položenou bombu. **P** pozastaví běžnou etapu a **Esc** vrátí hru do nabídky. [Otevřít první svět](http://127.0.0.1:8080/?mode=solo)

V etapách 1–1 až 1–7 odhalte dveře pod cihlami a zbavte se všech nepřátel. Vstupte doprostřed dveří. Zásah odkrytých dveří plamenem vypustí další nepřátele. Etapy 1–5 až 1–7 mají svislou mapu se 29 řádky. V 1–8 bojujete s šestidílným červem a dvěma strážci. Východ se objeví po jejich porážce, jakmile dohoří poslední bomba.

Po dohrání 1–8 zvolte **Pokračovat do druhého světa**. Zachováte skóre, životy, rychlost, kapacitu bomb a jejich dosah. Dočasné schopnosti vstupem do 2–1 vyprší. Na původní mapě světa uvidíte, kam se přesouváte. Etapy 2–5, 2–6 a 2–8 mají 31 sloupců a kamera v nich sleduje hráče vodorovně. Boss v 2–8 klade vejce. Aby se otevřel východ, porazte i zbývající protivníky a počkejte, až dohoří bomby.

Po výhře v 2–8 zvolte **Pokračovat do třetího světa**. Zachováte skóre, životy i trvalou výbavu. Ve vodním světě použijte stejnou taktiku s bombami a východem. V 3–8 mají oba šestidílní červi vlastní zdraví. Dokud některý žije, kontakt s ním je nebezpečný.

Začínáte se dvěma náhradními životy a třemi pokračováními. Po ztrátě života se etapa vytvoří znovu a kapacita bomb, dosah a rychlost se vrátí k hodnotám při vstupu do etapy. Po vyčerpání životů se zobrazí osmipísmenné heslo. V nabídce kampaně ho můžete vložit do pole **Pokračovat z hesla**. Fungují původní hesla prvních tří světů. Pro přímý start v 2–1 použijte `MWVWQBHY` a pro 3–1 `MWVWJTHY`.

## Battle pro dva

Zvolte **Normální** nebo **S lebkami**, nastavte počet výher a stiskněte **Hrát zápas**. V každém kole jsou kromě soupeře také čtyři nepřátelé. Výbuchy se řetězí a ničením cihel můžete odkrýt větší dosah či další bombu. Lebka může dočasně změnit rychlost nebo ovládání bomb. Při dotyku se její účinek přenáší mezi hráči.

| Akce | Hráč 1 | Hráč 2 |
|---|---|---|
| Nahoru / dolů | ↑ / ↓ | Q / A |
| Doleva / doprava | ← / → | Z / X na QWERTY nebo Y / X na českém QWERTZ |
| Položit bombu | Insert nebo numerická 0 | Mezerník |

**P** pozastaví nebo obnoví hru. Přepnutí do jiného okna ji také pozastaví. **Esc** ukončí rozehraný zápas a vrátí vás k výběru. Po kole pokračujte tlačítkem **Další kolo** nebo Enterem.

## Ověření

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
