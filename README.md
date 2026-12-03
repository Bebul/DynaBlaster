# Dyna Blaster

Hra na Canvasu obsahuje první dva světy kampaně pro jednoho hráče a lokální Battle pro dva na jedné klávesnici. Oba režimy čtou původní grafiku a tabulky z dodané DOSové verze.

## Spuštění

V kořeni projektu spusťte `npm start` a otevřete [hru na localhostu](http://127.0.0.1:8080/). Stačí Node.js (ověřeno s verzí 22). Hra používá lokální soubory a obejde se bez instalace balíčků. Server ukončíte pomocí Ctrl+C.

## Kampaň pro jednoho

Zvolte **Kampaň pro jednoho** a **Začít kampaň**. Šipkami se pohybujete, klávesou **Insert** nebo numerickou **0** pokládáte bombu. Jakmile najdete rozbušku, **End** nebo numerická **1** odpálí nejstarší položenou bombu. **P** pozastaví běžnou etapu a **Esc** vrátí hru do nabídky. [Otevřít první svět](http://127.0.0.1:8080/?mode=solo)

V etapách 1–1 až 1–7 odhalte dveře pod cihlami a zbavte se všech nepřátel. Vstupte doprostřed dveří. Zásah odkrytých dveří plamenem vypustí další nepřátele. Etapy 1–5 až 1–7 mají svislou mapu se 29 řádky. V 1–8 bojujete s šestidílným červem a dvěma strážci. Východ se objeví po jejich porážce, jakmile dohoří poslední bomba.

Po dohrání 1–8 zvolte **Pokračovat do druhého světa**. Zachováte skóre, životy, rychlost, kapacitu bomb a jejich dosah. Dočasné schopnosti vstupem do 2–1 vyprší. Na původní mapě světa uvidíte, kam se přesouváte. Etapy 2–5, 2–6 a 2–8 mají 31 sloupců a kamera v nich sleduje hráče vodorovně. Boss v 2–8 klade vejce. Aby se otevřel východ, porazte i zbývající protivníky a počkejte, až dohoří bomby.

Začínáte se dvěma náhradními životy a třemi pokračováními. Po ztrátě života se etapa vytvoří znovu a kapacita bomb, dosah a rychlost se vrátí k hodnotám při vstupu do etapy. Po vyčerpání životů se zobrazí osmipísmenné heslo. V nabídce kampaně ho můžete vložit do pole **Pokračovat z hesla**. Fungují původní hesla obou světů. Pro přímý start v 2–1 použijte `MWVWQBHY`.

## Battle pro dva

Zvolte **Normální** nebo **S lebkami**, nastavte počet výher a stiskněte **Hrát zápas**. V každém kole jsou kromě soupeře také čtyři nepřátelé. Výbuchy se řetězí a ničením cihel můžete odkrýt větší dosah či další bombu. Lebka může dočasně změnit rychlost nebo ovládání bomb. Při dotyku se její účinek přenáší mezi hráči.

| Akce | Hráč 1 | Hráč 2 |
|---|---|---|
| Nahoru / dolů | ↑ / ↓ | Q / A |
| Doleva / doprava | ← / → | Z / X na QWERTY nebo Y / X na českém QWERTZ |
| Položit bombu | Insert nebo numerická 0 | Mezerník |

**P** pozastaví nebo obnoví hru. Přepnutí do jiného okna ji také pozastaví. **Esc** ukončí rozehraný zápas a vrátí vás k výběru. Po kole pokračujte tlačítkem **Další kolo** nebo Enterem.

## Ověření

`npm test` spustí testy přes vestavěný test runner Node.js. Kampaň má vítězné záznamy klávesnice pro všech šestnáct etap. V každém kroku se kontroluje mapa, hráčova pozice, skóre a souřadnice živých nepřátel. Na dlouhých mapách se kontroluje také kamera. Při samostatném průchodu 1–8 padne boss v kroku 537, dveře vzniknou v kroku 595 a první svět končí v kroku 757. Reference pocházejí z vykonání původních 16bitových instrukcí. Samostatné etapy i souvislou hru od 1–1 do 2–8 lze ověřit s Pythonem a balíčkem Unicorn pomocí `python tests/reference/world2_dos.py --verify-keyboard`.

Při souvislé hře se seedem 0 přechází hráč do druhého světa po 12 986 krocích se skóre 35 800. Oba světy dokončí bez ztráty života po 26 242 krocích se skóre 92 800. Pro opakovatelné srovnání začíná každá etapa ve stejné fázi hodin jako v referenčním běhu. Ve skutečném DOSu může čas strávený mezi etapami změnit délku animace dveří o jeden krok. Web ukazuje původní úvodní kartu etapy po 18 tiků a vynechává postupné prolínání palety. [Klávesnice prvního světa](tests/reference/world1-continuous.json) · [Navazující záznam druhého světa](tests/reference/world2-continuous.json)

Po spuštění lokálního serveru lze volitelně zopakovat také dvě kontroly přímo v Chromu. Vyžadují Playwright a jeho Chromium nebo cestu k Chromu v proměnné `CHROME`.

- `node tests/reference/check-campaign-browser.cjs` odehraje oba světy z klávesnice přes běžné ovládání hry a vyzkouší původní heslo pro 2–5.
- `node tests/reference/check-world2-canvas.cjs` porovná RGBA pixely terénu s kreslicími příkazy a dekodérem grafiky z EXE. Pro každou ze tří vodorovných map zkontroluje všech 257 poloh a ověří, že se horní ukazatele neposouvají. Používá Python s Unicornem. Cestu k interpretu lze nastavit proměnnou `PYTHON`.

Battle má také původní demo pro čtyři hráče. Test po každém z **1 288** kroků zaznamená všech 195 polí mapy, pozici a stav čtyř hráčů a stav osmi slotů bomb včetně souřadnic, časovačů a fází. Kontrolní součty po blocích porovnává s nezávislou 16bitovou emulací původních rutin. V posledním kroku vyhrává hráč 3 na (128, 64).

Živý zápas má oproti demu také nepřátele. Samostatný test porovnává mapu a pozice všech čtyř nepřátel se vzorky z DOSu. Další testy kontrolují dekódované pixely, generování arén a interakci bomby s dohořívajícím předmětem. Adresy rutin, význam mapových znaků i formát dema obsahuje [rozbor původní hry](AGENTS.md).
