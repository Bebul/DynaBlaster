# Dyna Blaster • Battle

Lokální hra pro dva hráče u jedné klávesnice. Canvas vykresluje postavy, arénu a animace přímo z dodaných DOSových atlasů. Režim **Přehrát demo** používá stejné herní jádro a čte zaznamenané vstupy čtyř hráčů z `original-DOS/DEMO.DAT`.

## Spuštění

V kořeni projektu spusťte `npm start` a otevřete [hru na localhostu](http://127.0.0.1:8080/). Stačí Node.js (ověřeno s verzí 22). Hra používá lokální soubory a obejde se bez instalace balíčků. Server ukončíte pomocí Ctrl+C.

Zvolte **Normální** nebo **S lebkami**, nastavte počet výher a stiskněte **Hrát zápas**. V každém kole jsou kromě soupeře také čtyři nepřátelé. Výbuchy se řetězí a ničením cihel můžete odkrýt větší dosah či další bombu. Lebka může dočasně změnit rychlost nebo ovládání bomb. Při dotyku se její účinek přenáší mezi hráči.

| Akce | Hráč 1 | Hráč 2 |
|---|---|---|
| Nahoru / dolů | ↑ / ↓ | Q / A |
| Doleva / doprava | ← / → | Z / X na QWERTY nebo Y / X na českém QWERTZ |
| Položit bombu | Insert nebo numerická 0 | Mezerník |

**P** pozastaví nebo obnoví hru. Přepnutí do jiného okna ji také pozastaví. **Esc** ukončí rozehraný zápas a vrátí vás k výběru. Po kole pokračujte tlačítkem **Další kolo** nebo Enterem.

## Ověření

`npm test` spustí testy přes vestavěný test runner Node.js. Test dema po každém z **1 288** kroků zaznamená všech 195 polí mapy, pozici a stav čtyř hráčů a stav osmi slotů bomb včetně souřadnic, časovačů a fází. Kontrolní součty po blocích porovnává s nezávislou 16bitovou emulací původních rutin. V posledním kroku vyhrává hráč 3 na (128, 64).

Živý zápas má oproti demu také nepřátele. Samostatný test porovnává mapu a pozice všech čtyř nepřátel se vzorky z DOSu. Další testy kontrolují dekódované pixely, generování arén a interakci bomby s dohořívajícím předmětem. Adresy rutin, význam mapových znaků i formát dema obsahuje [rozbor původní hry](AGENTS.md).
