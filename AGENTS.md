# Dyna Blaster pro DOS — podklady pro port na JavaScript a Canvas

Tento rozbor platí pro kopii v `original-DOS/`. Battle má jednu společnou arénu, až čtyři hráčské sloty a dva nezávislé profily téže klávesnice. Kampaň má osm světů po osmi etapách. V obou režimech rozhoduje o interakcích stejná bajtová mapa, ale každý režim ji jinak připravuje a jinak vyhodnocuje vítězství.

## Jak ověřit adresy

SHA-256 souboru `DYNA.EXE` o délce 42 888 bajtů je `733ce33fb373d27a0168af3cfc038a0e0e72f84d7791df1aa6e7ab6a08fe42de`. Oba BAT soubory pouze spouštějí `dyna`. EXE je zabalený 16bitový MZ. DOS vstupuje na `0991:000E` (souborový offset `993E`), kde se přesouvá a rozbaluje obraz. Datový proud začíná za 32bajtovou hlavičkou, končí před offsetem `992F` a rozbalí se na `14630h` bajtů. Kontrolní SHA-256 rozbalených bajtů před relokacemi je `c490ac052c11e40c5c1a9d7d5ec4f32eec12a7d513ccb80f2d57cbad725af6de`.

V textu znamená **CS** offset od začátku rozbaleného obrazu, **DS** offset od `9650h` v témže obrazu. Například instrukce na CS:0218 odkazuje na DS:0046, takže vzor arény leží na offsetu `9696h`. Adresy a hodnoty s prefixem `0x` jsou hexadecimální. Datová slova x86 jsou little-endian. Řezy kódu otevírejte v 16bitovém režimu od uvedeného vstupního bodu. Při lineární disassemblaci přes vložená data nebo výplň může dekodér ztratit hranici instrukce. Postup k získání stejného obrazu je na konci dokumentu.

## Od titulní obrazovky k zápasu

1. CS:0000 nastaví DS, inicializuje vstup, časovač a video, zkusí zvuk, připraví generátor náhodných čísel a načte konfiguraci. CS:003B obnoví výchozí hodnoty pro novou hru a zavolá titulní nabídku CS:2447. Rozcestník CS:0077 rozlišuje návrat do menu, Battle (DS:4F88 = 0), kampaň (1–8) a odchod do DOSu (FFFF). Při odchodu CS:0096 obnoví obsluhy přerušení a textový režim 3.
2. Na titulní obrazovce jsou **Game Start**, **Battle**, **Setup** a **Password**. CS:2E47 vede index výběru v DS:26FC. Nahoru a dolů přetáčejí seznam přes okraje, podržený směr posune výběr jednou do uvolnění. Fire potvrzuje, Esc se vrací. Fungují též šipky a Enter v titulní nabídce (CS:2E7D). Označení položky je samostatný sprite na souřadnicích z tabulky, které vybírá CS:2F2C. V nabídce Battle používá CS:1F16 značku s grafickým ID 0x67. Po 540 nečinných průchodech titulní volbou se nastaví příznak dema.
3. **Game Start** nastaví svět 1, etapu 1. **Password** má obrazovkovou abecedu a osm pozic. CS:0E26 převede dvojice znaků na čtyři bajty pomocí abeced v DS:20CF, zkontroluje formát a kontrolní bit a obnoví svět, etapu, kapacitu bomb, dosah a rychlost. Čísla světa i etapy musejí být od 1 do 8. CS:0FA2 dělá opačný převod pro obrazovku pokračování. Heslo popisuje postup a výbavu. Při novém vstupu do etapy se mapa znovu sestaví.
4. **Battle** jde přes CS:00A3. Nejdřív se volí varianta hry (dvě hodnoty DS:0012), počet hráčů 2–4 (DS:0010) a počet vyhraných kol potřebných k vítězství 1–5 (DS:0014). Odpovídají jim rutiny CS:18AE, 1780, 1652 v tomto pořadí. Každý hráč má vlastní identitu 0–3, sadu obrázků a počítadlo výher. Všichni vidí stejnou mapu i výsledek kola.
5. **Setup** umí předefinovat klávesy, přiřadit zařízení hráčům, otestovat posuv VGA a uložit konfiguraci. Při předefinování CS:2DA0 vyžádá postupně pět akcí na profil a pak samostatnou klávesu dálkového odpalu. CS:2E00 odmítá duplicitu, vyžaduje známý scancode a čeká na puštění klávesy.

## Vstup na jedné klávesnici

CS:155C instaluje vlastní INT 09h na CS:1410. Handler čte port 60h, ukládá poslední bajt do DS:0020 pro jednotlivé povely a nezávisle aktualizuje **dvě trvalé masky** DS:37F7 a DS:37F8. CS:1501 porovná bajt se všemi pěti dvojicemi profilu. Stisk příslušný bit nastaví, puštění ho smaže. Zbývající bity přežijí i událost druhého hráče. Při každém kroku CS:365A promítne zařízení přes DS:37FC a tabulku DS:3800 do vstupního slova každého hráče. Pro menu CS:35A6 kombinuje několik vstupů operací OR.

`DYNA.CFG` má 28 bajtů. V každé dvojici je na disku nejdřív **puštění**, potom **stisk**. Tabulka uvádí skutečně dodané mapování. Vestavěné hodnoty v EXE pro případ chybějícího souboru se liší (DS:205D a 2069).

| Akce a bit | Profil 1, uvolnění/stisk | Profil 2, uvolnění/stisk | Doporučený fyzický vstup v prohlížeči |
|---|---|---|---|
| Nahoru 0x01 | C8 48 | 90 10 | ArrowUp / KeyQ |
| Dolů 0x02 | D0 50 | 9E 1E | ArrowDown / KeyA |
| Doleva 0x04 | CB 4B | AC 2C | ArrowLeft / KeyZ |
| Doprava 0x08 | CD 4D | AD 2D | ArrowRight / KeyX |
| Bomba, potvrzení 0x10 | D2 52 | B9 39 | Insert / Space |
| Dálkový odpal 0x20 | CF 4F | — | End, první hráč v kampani |

`KeyZ` označuje fyzickou pozici podle webového `KeyboardEvent.code`. V DOSové tabulce názvů DS:32C4 je scancode 2C nadepsán **y** (rozložení QWERTZ). Popisek akce má být přizpůsobitelný. Původní porovnání neuchovává stav prefixu E0, proto i odpovídající klávesy na numerickém bloku mohou mít stejný účinek. Načítání CS:3A31 kopíruje 12 bajtů pro první profil, 10 pro druhý, čtyři bajty zařízení (`00 01 02 03`) a bajt 26 pro jemný posuv VGA. Bajt 27 je součástí načteného i uloženého bloku, tato rutina ho dále nepoužívá. Zápis je na CS:3AA0.

ID zařízení 0–5 odpovídají položkám Keyboard 1, Keyboard 2, Joystick 1, Joystick 2, Analog 1, Analog 2. V této kopii jsou CS:3623 a CS:37AC krátké návraty s nulovým výsledkem, takže dva vstupy paralelního adaptéru žádné stisky nedodají. Třetí a čtvrtý slot tedy nelze podle dodaného CFG označit za další dva klávesnicové profily. Analogové větve používají INT 15h. Klávesa dálkového odpalu nastavuje zvláštní požadavek při stisku, CS:3751 ho přenese do prvního hráče na jedno čtení. Běžné Fire je stav držené klávesy.

Pro Canvas udržujte stav fyzických kláves na `keydown` i `keyup`, čtěte všechny hráče v témže kroku, při ztrátě fokusu stav vyčistěte. V menu použijte hranu stisku nebo stejný zámek do uvolnění. CS:4167 zpracuje nejprve bombu a pak nejvýše jeden směr v pořadí **nahoru, dolů, doleva, doprava**. Kombinace dvou směrů má proto jednoznačný výsledek. Klávesa P (19h) pozastavuje, další P obnovuje, Esc odchází. Kampaň vynechává pauzu v osmé etapě. M a S přepínají hudbu a efekty (CS:149F).

## Čas, mapa a poloha hráče

CS:1355 je handler INT 1Ch. Každým voláním nastaví jednobajtový příznak DS:204F a zvýší DS:001C. Když běží čas hry (DS:0023 = 0), po 18 tiknutích odečte jednu herní sekundu. Přechod pod 0:00 zafixuje 0:00 a nastaví příznak konce času. CS:163C čeká na příznak a vynuluje jej. Jde o čas systému DOS, přibližně **18,2 logického kroku/s** za běžného časování BIOSu. Příznak se při zpoždění nehromadí do fronty. VGA retrace synchronizuje zobrazení zvlášť. DS:001E má v dodaném obrazu hodnotu **4**. O tuto hodnotu se mění řada animačních časovačů v každém kroku, zatímco počítadlo závěru kola roste o 1. V portu oddělte simulaci od `requestAnimationFrame`.

Každé políčko je **16 × 16 logických pixelů**. Režimy mají šířku/výšku 15 × 13, 31 × 13 nebo 15 × 29. CS:38E4 a 3962 zapisují a čtou jeden bajt v DS:0726 na indexu `y * šířka + x`. Při předávání políčka je v registru AL sloupec, v AH řádek. CS:3902 převádí políčko na střed postavy `(16*x+16, 16*y+32)`, CS:394F zpět na `((px-8)>>4, (py-24)>>4)`. Horní levý roh mapy je (8,24). Hráčská souřadnice, roh dlaždice a roh obrázku jsou tři různé body. Běžná postava se kreslí na (px−11, py−13).

| Záznam | Uspořádání důležité pro port |
|---|---|
| Hráči, DS:3C5E, 4 × 32 B | +00/+02 střed X/Y, X=FFFF neaktivní. +04/+06 zbytky pohybu X/Y. +08/+0A fáze a čas animace, záporná fáze značí umírání. +0C kapacita bomb, +0E počet položených, +12 dosah, +14 doba efektu, +16 schopnosti či druh efektu podle režimu, +18 ID, +1A vstup, +1C směr obrázku, +1E výhry. Offsety zde i níže jsou hex. |
| Bomby, DS:3CDE, 8 × 22 B | +00 zobrazovací adresa nebo FFFF, +02 fáze, +04 akumulátor animace, +06 čas do výbuchu, +08 políčko, +0A…+10 čtyři délky ramen, +12 vlastník, +14 pořadí položení. |
| Další stav | DS:3D8E má osm záznamů po 10 B pro rozpad bloků. DS:3DFE má tři záznamy po 26 B pro zničení odkrytých předmětů. DS:4D50 má 15 záznamů po 36 B pro běžné nepřátele. DS:3E54 je seznam polí ohrožených plamenem v tomto kroku, konec udává DS:3A52. |

Pohyb v CS:4790–49A7 používá pevnou řádovou čárku. Rychlost 0x0240 přidá 2¼ pixelu za krok, 0x0300 tři pixely. V příslušném akumulátoru se uchová spodní bajt a pro každý celý pixel proběhne samostatný test. CS:4073 načte osm sousedních políček a odchylku od středu chodby (−8 až +7). Například při pohybu vpravo CS:483C testuje pravého souseda při průchodu středem. Při volné cestě současně s postupem koriguje Y o pixel ke středu. Je-li cesta blokovaná a postava vyosená, kontroluje příslušnou diagonálu a může sklouznout do sousední chodby. Přesná kopie tak dovolí plynule zatočit i při nedokonalém načasování.

## Sestavení map a obsah etap

**Battle.** CS:0218 kopíruje prvních 195 B z DS:0046 do DS:0726. Je tam 82 pevných zdí `*`, 12 předem volných polí `.` u startů a 101 polí `A`. Ochranný okraj i pevné sloupy jsou součástí vzoru. CS:3219 mění náhodně vybraná `A` podle DS:2704. V každém řádku tabulky jsou čtyři slova. Tato čísla počítají **náhrady** nad výchozím vzorem.

| Hráči | A → . | A → B | A → C | A → D jen ve variantě 1 | Čas kola |
|---|---:|---:|---:|---:|---|
| 2 | 44 | 6 | 6 | 4 | 3:00 |
| 3 | 30 | 6 | 6 | 4 | 3:30 |
| 4 | 22 | 8 | 8 | 6 | 4:00 |

Starty DS:0036 v pořadí ID jsou (1,1), (13,11), (13,1), (1,11). Startovní kapacita je 1 a dosah 2. V běžném zápase CS:4ACA přidá i nepřátele podle DS:42B4. Pro dva hráče jsou to 2 × typ 0 a 2 × typ 1, pro tři 1 × typ 0 a 2 × typ 1, pro čtyři 2 × typ 0. Demo tuto inicializaci nepřátel vynechá.

**Kampaň.** Pro svět `w = 1..8` a etapu `s = 1..8` čtěte v DS tato little-endian slova. Přímý převod do čtečky dat:

```js
const world = u16(0x4fbc + 2 * w);
const graphicsId = u16(world);
const record = u16(world + 2 + 2 * s);
const shape = u16(record);
const openings = u16(record + 2);
const bonus = u16(record + 4);
const exit = u16(record + 6);
// Od record + 8 následují dvojice (počet, ID nepřítele).
// Před každou dvojicí se testuje počet jako signed int16. Hodnota <= 0 končí seznam.
```

CS:3044 čte tvar a nastaví rozměry. CS:5462 kopíruje blok 440 B z jedné ze tří šablon ukazovaných tabulkou DS:4FB6. Aktivních je pouze `šířka*výška` bajtů. Šablony začínají na DS:01FE, 03B6 a 056E a obsahují přesně **110, 246, 270** kandidátních cihel `E`. CS:3269 nahradí `openings` z nich tečkami. Potom dvě další nezávislé náhrady po jednom `E` vytvoří skrytý bonus a skrytý východ, pokud odpovídající slovo není FFFF. Souřadnici **první** náhrady ukládá do DS:4F92. Po vykreslení scény převádí CS:57EC ozdobné kódy hran obsažené v DS:4FA0 na pevnou zeď `*` pro kolize. Při obnovování grafiky je proto potřeba uchovat počáteční vzhled okraje.

Příklad 1–1: DS:4FCE vede na DS:506E. Slova jsou `0000 004E 0046 0055 0003 0002 FFFF`. Vznikne krátká mapa se 78 nově otevřenými místy, jedním `F`, jedním `U` a třemi nepřáteli typu 2. Zůstane 30 obyčejných cihel `E` a celkem 81 teček včetně tří startovních. V 8–8 na DS:56A0 jsou slova `0001 00F6 FFFF FFFF FFFF`. Tato etapa má vodorovnou mapu, otevře všech 246 kandidátů a zavolá zvláštní inicializaci bosse. Běžné etapy i bossové jsou popsáni v přehledu níže.

**Náhodnost.** CS:399B nasadí index z XOR složek času DOSu. CS:39AC načte slovo `v` na DS:38BB + starý index, vypočítá nový index `(starý + v + 1) & 127`, provede na starém místě word XOR se slovem o **jeden bajt** dál a vrátí `v % mez`. Tabulka je měnitelná a slova se překrývají. CS:32BD losuje nejdříve y modulo (výška+1), potom x modulo (šířka+1). Testuje výsledný lineární index proti požadovanému znaku a při neshodě losuje znovu. Pro bitově shodné replaye zachovejte i tyto meze a prostor za aktivní mapou. Generování nepřátel CS:52F6 používá přímo výšku a šířku a odmítá buňky mimo volnou podlahu i zakázané souřadnice v DS:4204.

### Katalog všech 64 etap

Sloupec IMG uvádí grafiku světa. Další společné atlasy se načítají zvlášť. Sloupec „otevřít“ je počet náhrad E → tečka. Poslední sloupec zapisuje páry počet × interní typ v pořadí uloženém v EXE. V osmé etapě se k záznamu přidává zvláštní logika světa.

| Svět–etapa | DS záznam | IMG | Rozměry | Otevřít | Bonus / východ | Běžní nepřátelé |
|---|---|---|---|---:|---|---|
| 1–1 | 506E | 06 | 15×13 | 78 | F / U | 3×2 |
| 1–2 | 507C | 06 | 15×13 | 78 | G / U | 3×2, 1×6 |
| 1–3 | 508E | 06 | 15×13 | 78 | I / U | 2×2, 1×6 |
| 1–4 | 50A0 | 06 | 15×13 | 78 | H / U | 2×2, 2×6, 1×4 |
| 1–5 | 50B6 | 06 | 15×29 | 204 | J / U | 2×2, 2×6, 2×4 |
| 1–6 | 50CC | 06 | 15×29 | 204 | M / U | 2×2, 2×6, 1×4 |
| 1–7 | 50E2 | 06 | 15×29 | 204 | K / U | 2×2, 2×4, 1×9, 1×5 |
| 1–8 | 50FC | 06 | 15×13 | 110 | — / — | 2×5 |
| 2–1 | 510A | 07 | 15×13 | 78 | F / U | 2×10, 2×11, 1×4 |
| 2–2 | 5120 | 07 | 15×13 | 78 | L / U | 2×10, 2×11, 2×4 |
| 2–3 | 5136 | 07 | 15×29 | 196 | I / U | 2×10, 1×9, 2×4 |
| 2–4 | 514C | 07 | 15×29 | 196 | J / U | 2×10, 2×11, 1×9, 1×3 |
| 2–5 | 5166 | 07 | 31×13 | 186 | H / U | 2×9, 2×4, 1×3, 1×5 |
| 2–6 | 5180 | 07 | 31×13 | 186 | M / U | 2×11, 2×9, 2×4, 1×3, 1×5 |
| 2–7 | 519E | 07 | 15×29 | 196 | K / U | 4×10, 2×9, 2×4 |
| 2–8 | 51B4 | 07 | 31×13 | 246 | — / — | 1×3, 1×5 |
| 3–1 | 51C6 | 08 | 15×29 | 196 | H / U | 1×13, 1×14, 2×9, 2×4, 1×3 |
| 3–2 | 51E4 | 08 | 31×13 | 186 | G / U | 2×13, 1×9, 2×4, 2×3 |
| 3–3 | 51FE | 08 | 31×13 | 186 | L / U | 1×13, 2×14, 2×9, 1×4 |
| 3–4 | 5218 | 08 | 15×29 | 196 | J / U | 1×13, 2×14, 2×9, 1×4 |
| 3–5 | 5232 | 08 | 31×13 | 186 | M / U | 2×14, 3×9, 1×4, 1×5 |
| 3–6 | 524C | 08 | 31×13 | 186 | I / U | 2×13, 1×14, 1×9, 3×4, 1×5 |
| 3–7 | 526A | 08 | 15×29 | 196 | K / U | 3×13, 2×14, 2×9, 1×4, 1×3 |
| 3–8 | 5288 | 08 | 31×13 | 246 | — / — | 1×3, 1×5 |
| 4–1 | 529A | 09 | 15×29 | 186 | G / U | 2×15, 2×9, 2×4, 1×3 |
| 4–2 | 52B4 | 09 | 31×13 | 176 | M / U | 3×15, 1×16, 2×9, 2×4 |
| 4–3 | 52CE | 09 | 31×13 | 176 | J / U | 1×15, 2×9, 2×4, 2×3 |
| 4–4 | 52E8 | 09 | 15×29 | 182 | H / U | 2×15, 1×16, 3×9, 2×4, 1×5 |
| 4–5 | 5306 | 09 | 15×29 | 182 | F / U | 2×15, 1×16, 3×9, 1×4, 2×5 |
| 4–6 | 5324 | 09 | 31×13 | 170 | J / U | 1×15, 3×16, 3×9, 1×4 |
| 4–7 | 533E | 09 | 31×13 | 170 | G / U | 5×16, 3×9 |
| 4–8 | 5350 | 09 | 31×13 | 246 | — / — | 2×5 |
| 5–1 | 535E | 10 | 31×13 | 170 | K / U | 2×17, 3×18, 2×9, 1×4 |
| 5–2 | 5378 | 10 | 31×13 | 170 | F / U | 2×17, 3×18, 1×9, 2×4 |
| 5–3 | 5392 | 10 | 15×29 | 180 | L / U | 3×17, 3×18, 1×5, 2×3 |
| 5–4 | 53AC | 10 | 31×13 | 165 | G / U | 3×17, 3×9, 2×3 |
| 5–5 | 53C2 | 10 | 31×13 | 165 | H / U | 2×18, 3×9, 2×4, 1×3, 1×5 |
| 5–6 | 53E0 | 10 | 15×29 | 175 | J / U | 2×17, 1×18, 3×9, 3×4 |
| 5–7 | 53FA | 10 | 31×13 | 165 | M / U | 4×18, 3×9, 1×3, 2×5 |
| 5–8 | 5414 | 10 | 31×13 | 246 | — / — | 1×5, 1×3 |
| 6–1 | 5426 | 11 | 31×13 | 165 | G / U | 2×19, 3×20, 3×9, 2×4 |
| 6–2 | 5440 | 11 | 15×29 | 175 | J / U | 3×19, 2×20, 3×9, 2×4 |
| 6–3 | 545A | 11 | 31×13 | 165 | F / U | 1×19, 3×20, 3×9, 1×4, 2×5 |
| 6–4 | 5478 | 11 | 15×29 | 165 | G / U | 2×19, 2×20, 3×4, 1×3, 2×5 |
| 6–5 | 5496 | 11 | 15×29 | 165 | F / U | 2×19, 3×9, 3×4, 2×5 |
| 6–6 | 54B0 | 11 | 31×13 | 155 | M / U | 4×9, 4×4 |
| 6–7 | 54C2 | 11 | 15×29 | 165 | H / U | 1×19, 2×20, 4×9, 3×4 |
| 6–8 | 54DC | 11 | 31×13 | 246 | — / — | — |
| 7–1 | 54E6 | 12 | 31×13 | 155 | G / U | 1×21, 2×22, 3×9, 3×4, 1×5 |
| 7–2 | 5504 | 12 | 15×29 | 165 | M / U | 2×21, 2×22, 4×9, 2×4, 2×3 |
| 7–3 | 5522 | 12 | 15×29 | 165 | J / U | 2×21, 3×22, 4×9, 3×4, 2×3 |
| 7–4 | 5540 | 12 | 31×13 | 145 | H / U | 3×22, 4×9, 3×4, 2×5 |
| 7–5 | 555A | 12 | 31×13 | 145 | M / U | 5×22, 4×9, 2×4, 2×3, 1×5 |
| 7–6 | 5578 | 12 | 31×13 | 145 | G / U | 3×21, 2×22, 4×9, 3×4, 2×5 |
| 7–7 | 5596 | 12 | 15×29 | 155 | K / U | 3×21, 3×22, 4×4, 2×5 |
| 7–8 | 55B0 | 12 | 31×13 | 246 | — / — | — |
| 8–1 | 55BA | 13 | 31×13 | 140 | M / U | 3×11, 2×2, 4×9, 2×4, 2×3, 1×5 |
| 8–2 | 55DC | 13 | 31×13 | 140 | F / U | 3×11, 2×2, 1×7, 3×9, 2×4, 3×5 |
| 8–3 | 55FE | 13 | 15×29 | 150 | J / U | 2×11, 2×2, 1×7, 2×9, 3×4, 3×5 |
| 8–4 | 5620 | 13 | 31×13 | 135 | H / U | 3×11, 2×7, 2×9, 2×4, 2×3, 3×5 |
| 8–5 | 5642 | 13 | 31×13 | 130 | G / U | 3×11, 2×2, 2×7, 2×9, 3×4, 1×3, 2×5 |
| 8–6 | 5668 | 13 | 15×29 | 135 | M / U | 3×7, 3×9, 3×4 |
| 8–7 | 567E | 13 | 31×13 | 120 | J / U | 2×11, 2×2, 3×7, 2×9, 3×4, 3×5 |
| 8–8 | 56A0 | 13 | 31×13 | 246 | — / — | — |

## Jeden krok hry a interakce

V Battle se smyčka vrací na CS:02B6. Obnoví se obraz pod minulými sprity, načtou se masky hráčů nebo čtyři bajty dema a následují níže uvedené činnosti. Kampaň má vlastní smyčku na CS:5537. Sdílí stejné jádro, navíc zpracovává východ, kameru, HUD a zvláštní protivníky. Pořadí je podstatné například tehdy, když ve stejném kroku hráč položí bombu a vstoupí do staršího plamene.

| CS | Co se v tomto pořadí změní |
|---|---|
| 402A, 44BF | Překreslí se uložené změny dlaždic. Vyprázdní se seznam ohrožených polí a projde osm bomb v pořadí slotů. Běžící výbuchy do seznamu znovu zapíší svá ramena. |
| 3B08, 4445 | Pokročí rozpad zasažených bloků a animace ničených bonusů. Poslední snímek mění i logickou mapu. |
| 4B73 | Pohyb a animace nepřátel, zásahy plamenem a podle etapy aktualizace bossů. Odstranění soupeře mění čítač potřebný pro vstup do východu. |
| 3B71 | V pořadí čtyř hráčských slotů se zpracují schopnosti, vstup, pohyb a sebrání předmětu. Následuje případné předání efektu protihráči a vykreslení postav včetně umírání. |
| 51BB | Porovná se aktuální políčko živých hráčů s plameny a s nepřáteli. Kampaň před touto kontrolou ještě aktualizuje východ, kameru a HUD. |
| 03B2 / 559D | Battle rozhodne o dokončení kola a vykreslí čas. Kampaň vyhodnotí kód konce etapy, smrt, čas či pokračování. Překlopení stránek a čekání synchronizují další krok. V Battle se čas vykresluje na CS:0310 těsně **před** testem kola. |

**Položení bomby.** CS:41E0 hledá první volný z osmi společných slotů, vyžaduje pod hráčem tečku a nevyčerpanou vlastní kapacitu. Zapíše do mapy `+`, zvýší vlastníkovi počet položených a uloží čas 210, souřadnici, vlastníka a pořadí. Hráč stojí uvnitř čerstvé bomby a může z ní vykročit. Návrat blokuje test sousedního políčka. Při drženém Fire se v dalších krocích znovu zkouší položení. Délka plamene se přečte z hráče **až při výbuchu**. V kampani s dálkovým odpalem je počáteční čas 0x7FFF. Požadavek vybere nejstarší bombu podle pořadí a nastaví jí záporný čas (CS:456B).

**Výbuch.** CS:450C odčítá 4. Detonace nastane při hodnotě menší než nula, tedy u čerstvé běžné bomby při 53. aktualizaci. CS:45AC vrátí kapacitu vlastníkovi, označí střed `-` a prochází paprsky doprava, dolů, doleva a nahoru. CS:427E počítá volné buňky do dosahu, zeď plamen zastaví. Při dosažení plného dosahu se délka uloží záporně, což vykreslovači rozlišuje samostatnou koncovku. Na cihle se spustí rozpad, ale paprsek ten krok nepokračuje za ni. Při zásahu `+` nastaví čas protilehlé bomby na **4**, takže řetěz má zpoždění a záleží i na pořadí slotů. Vybuchující bomba zabírá slot až do úklidu na CS:46E4. CS:461E posouvá její záporné animační fáze o jednu na průchod; CS:4A18 zvlášť zapíše střed a zasažené podlahové buňky do kolizního seznamu. Obdélník obrázku plamene tedy není definicí zásahu.

**Obsah cihel.** Velká písmena jsou zakrytý obsah. Animace nastaví pro přechod mapový bajt `V` (CS:43F9). Na konci CS:3B51 vyhledá výsledný znak v tabulce DS:3A80. Díky tomu může mít cihla s bonusem stejný počáteční vzhled jako obyčejná cihla. Přesné významy použitých značek:

| Režim | Zakryté → odkryté | Interakce po odkrytí |
|---|---|---|
| Battle | A → . ; B → a ; C → b | Prázdná podlaha, zvýšení kapacity bomb o 1, zvýšení dosahu o 1. |
| Battle, varianta 1 | D → c | Dočasný efekt na 180 kroků. Náhodná hodnota 0/1 změní rychlost na 1/12 pixelů za krok, 2 potlačuje Fire, 3 mění bit Fire podle fáze stránky. Při setkání na stejném políčku se efekt může přenést na hráče bez efektu (CS:3BE3). |
| Kampaň | E → . ; F → f ; G → g | Prázdná podlaha, delší plamen, větší kapacita bomb. |
| Kampaň | H → h ; I → i | Dálkový odpal a zvýšení rychlosti (0x0240 → 0x0300 → 0x03C0). |
| Kampaň | J → j ; K → k | Průchod bombou, průchod zničitelným blokem. Průchodnost vypočítává CS:49A8 pro konkrétní postavu. |
| Kampaň | L → l ; M → m | Ochrana před plamenem, život navíc. Ochrana přeskočí test plamene, test kontaktu s nepřítelem stále běží. |
| Kampaň | U → u | Východ. Výbuch do již odkrytého východu může vyvolat další protivníky (CS:4302), takže průchod se znovu uzamkne. |
| Kampaň | o, p, s | Odkryté zvláštní odměny dávají 100, 100, 300 interních bodů. Některé vznikají za specifických podmínek až během hry (např. CS:4374), mimo počáteční seznam bonusů etap. |

Po sebrání běžného bonusu CS:3F9D překreslí podklad, zapíše tečku a vyvolá efekt. Výbuch do již odkrytého bonusu používá samostatnou animaci CS:4400. Při průchodu se jako podlaha běžně chovají také `-` a odkryté znaky `a…u`. Smrt způsobuje až test nebezpečí. To je důležité pro rozdíl mezi možností někam vstoupit a možností tam přežít.

**Nepřátelé.** CS:4ACA vytvoří skupiny podle katalogu, DS:42D4 obsahuje deskriptory typů po 16 B. Rychlost, snímky, pravděpodobnost změny směru a schopnosti závisí na typu. CS:4D80 řeší pohyb po pixelech, změny směru při zarovnání a překážky. Některé typy sledují hráče (CS:4ECC), reagují na bombu před sebou (CS:4E7D), procházejí cihlou nebo bombou (CS:4FEE). CS:4D0A porovnává střed protivníka s aktuálním seznamem ohrožení. Při zásahu přepne typ na záporný, sníží DS:4200 a začne animace zániku a bodů. Kontakt s živým protivníkem v CS:5241 porovnává **políčka středů**. Bossové mají navíc vlastní objekty, testy zásahu a větvení podle světa (CS:5A42, 5E9B).

## Rozhodnutí o konci

**Kolo Battle.** CS:03B2 projde zvolený počet hráčů. Pokud někdo ještě umírá, počká. Dva živí hráči znamenají pokračování. Při jediném živém uloží jeho ID do DS:000E, při žádném zůstane FFFF. Vyčká na uvolnění všech osmi slotů bomb a odpočítá závěr pomocí DS:000A, s akcemi v krocích 2, 9 a 16 a dokončením od 18. Časový limit může vyvolat remízu přes CS:0325. CS:1C11 větví podle ID vítěze. Pouze vítěz dostává v CS:1DEA bod do +1E. Dosažení přesně nastaveného počtu výher nastaví DS:0016 a vede na oslavu vítěze série (CS:03AC). Při remíze se body nemění. Jinak následuje další kolo s nově vygenerovanou arénou.

**Obyčejná etapa kampaně.** Zničení posledního nepřítele samo nestačí. Musí být odkrytý východ `u`, DS:4200 musí být nula a hráč musí být uprostřed jeho políčka. CS:401C povolí vstup a CS:4107 kontroluje zarovnání obou souřadnic modulo 16. Zastaví čas, spustí animaci vstupu a teprve na jejím konci CS:3D56 zapíše 2 do DS:4F7C. Rekonstrukce, která přičte etapu ihned při zasažení posledního nepřítele nebo při pouhém dotyku obrázku dveří, skončí příliš brzy.

**Smrt a čas v kampani.** Zásah nastaví hráčovu fázi +08 na FFFF. CS:3E30 přehraje animaci, poté nastaví X na FFFF. Po dalších 18 průchodech CS:55AF zapíše kód 1. CS:567B obnoví kapacitu, dosah a rychlost ze zálohy pořízené na začátku etapy. Jsou-li náhradní životy, jeden spotřebuje a znovu připraví stejnou etapu. Jinak nabídne pokračování s heslem. Nová hra začíná se dvěma náhradními životy a se třemi možnostmi pokračování. Pokračování resetuje skóre a doplní náhradní životy na dva. Na začátku etapy je 4:00. Při 0:00 a dílčím tiku 17 CS:580B v běžné etapě nahradí nepřátele osmi kusy typu 8; v osmé etapě rovnou spustí smrt hráče.

**Boss a konec hry.** Všech osm etap x–8 má FFFF místo polí pro bonus a východ. Po vytvoření běžné skupiny CS:4B6F inicializuje zvláštní scénu. Pro první světy CS:6C40 čeká na nulový počet běžných nepřátel, na prázdných 12 zvláštních slotů a na doznění všech bomb. Poté vytvoří `u` na vhodné volné pozici. Poslední svět má zvláštní cestu přes CS:6655–66A4. Konec sekvence odstraňovaného objektu sníží DS:6B70 a přechod na FFFF zapíše kód úspěchu přímo. Společný rozcestník CS:56C1 posune etapy 1–7 v témže světě. Po osmé etapě posune svět a nastaví etapu 1. Úspěch v **8–8** zavolá závěrečnou sekvenci CS:7002, po ní se řízení vrátí k titulní obrazovce.

**Červ v 1–8.** Šest článků začíná na stejných souřadnicích (120, 136). Hlava volí směr na hranici políčka, změna směru postupuje po článcích a pohyb se v jednom herním kroku aktualizuje dvakrát. Každý článek má vlastní počitadlo zásahů s počáteční hodnotou 50. Plamen odečte bod za každý krok překrytí. Jakmile počitadlo jednoho článku klesne pod nulu, celému červu se spustí animace smrti a přibude 20 000 bodů na ukazateli skóre. Články mizí postupně. Pro vznik dveří musejí být poraženi také oba běžní strážci a uvolněné všechny sloty bomb. Referenční hra se seedem 7 a základní výbavou zasáhne červa naposledy v kroku 537. Poslední článek zmizí v kroku 569, dveře vzniknou v kroku 595, hráč do nich vstoupí v kroku 669 a DOS ohlásí úspěch v kroku 757. Klávesnicový záznam obsahuje [test bosse](tests/campaign-enemies.test.mjs).

**Přechod mezi etapami prvního světa.** Zachovejte generátor náhody a oba zbytky pohybu s pevnou řádovou čárkou. Při úspěchu se přenese kapacita bomb, dosah, rychlost a schopnosti kromě odolnosti vůči plamenům. CS:567B při smrti načte kapacitu, dosah a rychlost ze začátku etapy a smaže schopnosti. Etapa se znovu vygeneruje. Na mapách 1–5 až 1–7 odpovídá svislý posuv v pixelech `DS:203E − 128` a pokrývá hodnoty 0 až 256. [Klávesnicové průchody a kontrolní součty kamery](tests/reference/world1-keyboard.json)

## Vykreslení a obrazové zdroje

**Zobrazovací plocha.** Inicializace CS:1235 začíná BIOSovým režimem 12h a přepisuje časování CRTC, sequencer i graphics controller. Pro vlastní hru vychází z registrů **256 × 232 logických pixelů**, 256 paletových barev, čtyři VGA zápisové roviny v segmentu A000. Odvození: horizontální display end 3Fh dává 64 skupin po čtyřech pixelech, vertikální display end 1CFh dává 464 řádků s dvěma skeny na logický řádek. Sedí i nezávislá geometrie arény: 8 + 15×16 + 8 = 256 na šířku, 24 + 13×16 = 232 na výšku. Vodorovná mapa má logickou paměťovou šířku 512 pixelů. Svislá používá 256. Při práci s grafikou rozlišujte rozměr atlasu a tento herní výřez.

CS:0448 vymění začátky přední a zadní stránky (DS:0018/001A), jejich seznamy pozadí a příznak stránky. CS:118B nastaví začátek viditelné stránky přes CRTC 0C/0D. U krátké mapy se obraz nehýbe. U dlouhé mapy sleduje CS:111F X nebo Y hráče s ořezem na rozsah 128…384. Odsazení výřezu je tato hodnota minus 128. Vodorovně se nastaví celá čtveřice pixelů a CS:1204 dopočítá jemný posuv, svisle se přidá posun po řádcích. CS:1623 a 1633 čtou bit 3 portu 3DAh pro začátek/konec vertikálního zpětného běhu.

**Dekódování GFX.** Všech 19 souborů má strukturu obrazu ILBM, 8 bitových rovin, paletu 256×RGB a komprimované tělo BODY. Pouze 01 a 02 si uchovaly identifikátory FORM, ILBM a BMHD. V ostatních jsou na jejich místech písmena X. CS:051C proto vyhledává značku BODY a přeskočí osm bajtů před začátkem komprimovaných dat. Šířka a výška jsou big-endian na offsetu 20 a 22. Všechny mají šířku 320, `05.IMG` má výšku **101**, ostatní **200**. Paleta začíná na souborovém offsetu 0x30.

1. Dekódujte běhy do řádků. Pro řídicí bajt 0…127 následuje `n+1` doslovných bajtů. Pro 129…255 zopakujte další bajt `257−n`krát. Obecný ByteRun1 považuje 128 za prázdnou operaci, DOSový dekodér by ho vzal jako záporný běh. V žádném z 19 dodaných BODY se 128 jako řídicí bajt nevyskytuje.
2. Na jeden řádek vychází 8 rovin po 40 bajtech. Pro pixel x čtěte v každé rovině bajt `x >> 3`, bit `7 − (x & 7)`. Bit roviny p má v indexu barvy váhu `1 << p`. Výsledkem je 320 indexů v pořadí zleva doprava. CS:0580 dělá tento převod rotacemi.
3. DOS při nahrávání palety CS:0503 posouvá každou složku o dva bity doprava pro šestibitový VGA DAC. CS:04E5 zapisuje přes porty 3C8h/3C9h. Zesvětlení a stmívání v CS:046A/049A postupně mění složky. Pro věrný Canvas expandujte šestibitové hodnoty zpět na 0…255. Pro blikání, změny barvy postav a přechody uchovejte indexy i za běhu.
4. CS:58F8 mapuje logické ID zdroje na soubor a deskriptor přes DS:56BC. CS:596B rozděluje data na oblasti a CS:59C1 přeskupí řádek do čtyř skupin pro VGA. Při vykreslení do Canvasu lze použít původní řádkové pixely. Neprůhledné dlaždice (CS:086A) používají záznamy po 8 B v DS:0EE2: offset zdroje, segment, šířka v čtveřicích pixelů, výška v řádcích. Tabulka pohyblivých spritů DS:180C má záznamy po 16 B se dvěma dodatečnými ukazateli na zálohu pozadí. Sprity CS:064E/06DE vynechávají pixely s **indexem 3**. Neaplikujte tuto průhlednost na celou paletu scény.

| Soubor | Obsah viditelný po dekódování a použití |
|---|---|
| 01, 02 | Postavy, pohyb, animační sekvence, stavový řádek, bomby a plameny. 02 zahrnuje barevné varianty hráčů Battle. |
| 04, 14, 15 | Sady protivníků a velkých postav, animační díly. 15 obsahuje také grafiku výběru a výsledků Battle, včetně čísel a nápisů. |
| 05 | Krátký atlas arény Battle včetně zdí, podlahy, plamenů a efektů. |
| 06–13 | Osm tematických sad prostředí kampaně ve stejném pořadí jako světy 1–8. Mají společné rozložení řady dlaždic a odlišné kresby. |
| 19, 18 | Titulní grafika s logem a hradem, krajina pro přechod mezi koly/světy. |
| 03, 16, 17 | Scénická pozadí a postavy pro příběhové sekvence. Závěr CS:7002 načítá logická ID 19 a 17, tedy soubory 17 a 03. |

CS:30BB vybírá pro každý svět dvojici tabulek znak → ID dlaždice v DS:271C. V Battle jsou například `*` → 1, `.` → 0, všechna `A…D` → 2. Dekorativní varianty podlahy zpracuje CS:312E. CS:0DB1 kreslí statické dlaždice na obě stránky. U spritů CS:08B2 před kreslením zálohuje obdélník pozadí příslušné stránky, CS:094E ho obnovuje v opačném pořadí. Běžný hráč získá základ obrázku podle ID z DS:3E4C (0,20,40,60), přičte směr (dolů 0, doprava 3, doleva 6, nahoru 9) a animační snímek. Tím je během společné hry zachovaná vizuální identita hráčů. Canvas může překreslit celou scénu znovu: podklad a změněné cihly, bomby/plameny, animace bloků a předmětů, protivníci, hráči a příslušné prvky HUD. Při překryvu dodržte pořadí z hlavní smyčky. Zvětšujte hotový logický obraz s vypnutým vyhlazováním.

**Zvukové události.** Hudba pro titul, etapy, pauzu a výsledky má samostatné volání CS:6D40. Krátké události jdou přes CS:6DD1, např. 0 pro smrt, 1 pro sebrání a 4 pro výbuch. Kód zkouší ovladač a cestu k `music.dat`; digitální větev hledá také `digi.dat`, který v dodané složce chybí. CS:6E06 umí některé efekty přehrát přes PC speaker. Pro dokumentované herní přechody je směrodatný stav simulace i při vypnutém zvuku.

## Referenční průchody pro review portu

**Demo je vstupní test dodaný s hrou.** SHA-256 `DEMO.DAT` je `c090ba487b1298bbbbf9ccd7efe2dba9e726670778fbbe928102e88623db7ce6`. Soubor má přesně 5 596 B. CS:39D7 z něj kopíruje 440 B do mapového bufferu. Bajty 0–194 jsou hotová aréna (82× `*`, 63× `A`, 34× `.`, po 8× `B` a `C`), dalších 245 B je nula. Od offsetu 440 následuje **1 288 čtveřic**, jeden bajt vstupu na hráče a herní krok. Poslední čtyři bajty souboru jsou FF FF FF FF. Když CS:02D7 najde FF u prvního hráče, další masky ani ukazatel už nezmění. O výsledku kola stále rozhoduje herní logika.

Následující hodnoty byly změřeny emulací **původních 16bitových rutin**, s vynechaným kreslením a zvukem. Inicializace používá čtyři hráče, běžnou variantu, rychlost 0x0300, DS:001E=4, mapu z dema, volné bomby a žádné nepřátele. Krok 1 je první čtveřice od offsetu 440. Pozice jsou středy postav **po** aktualizaci. Pro port se vyplatí hledat první odlišný krok: chybná priorita směrů, přeskočená snímková aktualizace bomby nebo použití času obrazovky místo času simulace se projeví dříve než nesprávný vítěz.

| Krok | Vstupy hex v pořadí P1…P4 | P1 | P2 | P3 | P4 | Obsazené sloty bomb (od 0) |
|---:|---|---|---|---|---|---|
| 1 | 00 00 04 08 | 32,48 | 224,208 | 221,48 | 35,208 | — |
| 10 | 08 04 14 08 | 53,48 | 208,208 | 208,48 | 62,208 | 0 |
| 25 | 04 08 02 04 | 37,48 | 220,208 | 224,72 | 32,208 | 0,1,2,3 |
| 100 | 02 04 02 01 | 64,57 | 203,208 | 192,69 | 64,193 | 0,4 |
| 500 | 04 02 00 02 | 49,144 | 192,198 | 192,74 | 64,200 | 0,1,2,3,4,5 |
| 1 000 | 00 00 02 01 | mimo hru | mimo hru | 96,107 | 192,155 | — |
| 1 288 | 00 00 00 00 | mimo hru | mimo hru | **128,64** | mimo hru | — |

Na kroku 1 288 vrátí CS:03B2 v DX hodnotu FFFF, DS:000A je 18 a DS:000E je 2. Vyhrává tedy **třetí hráč**. Tento průchod ověřuje i to, že dvě zbývající postavy v kroku 1 000 dosud kolo neukončí.

**Generátor kampaně.** Pro každou z 64 etap se v emulaci spustila CS:3219 nad příslušnou kopií 440 B, s čerstvou tabulkou RNG z obrazu a s DS:37CC nastaveným na 0 před každou etapou. Počet zbývajících `E` odpovídal ve všech případech výchozím kandidátům minus počet otevření a vložených zvláštních polí. Následující SHA-256 počítá pouze prvních `šířka*výška` bajtů DS:0726, **před** převodem dekorací na zdi v CS:57EC. Seed 0 je pro tento test zvolený; při běžné hře pochází z hodin.

| Etapa | DS:4F92 (zabalené y,x) | SHA-256 aktivní mapy |
|---|---|---|
| 1–1 | 0B06 | `9d7b2712a8798c9669768693fceb980a883faeb6ae377664eef659a79755632f` |
| 1–5 | 0F06 | `75c17a43b829248c134fff9ea497b0e4309066e6cdd6c94299ce07c9874a3791` |
| 8–8 | 0000 | `c85dde556153a006bba583d233170902faab76b6519e805c28266200cdbb04ae` |

**Kontrola grafiky.** U všech 19 BODY skončil nezávislý dekodér přesně na konci deklarovaného těla. Každý výstupní pixel byl porovnán s výsledkem původní rutiny CS:051C spuštěné v 16bitové emulaci. Všech 19 polí indexů se shodovalo bajt po bajtu. Obsah atlasů byl také vizuálně zkontrolován. SHA-256 řádkových indexů pixelů bez palety začíná pro 01 hodnotou `5ae5bb523b5a3dee`, pro 05 hodnotou `ab748a68ba2af4eb` a pro 19 hodnotou `c3aadcdcc137d47d`. Pro kontrolu výřezů: první tři záznamy DS:0EE2 mají offsety 0,16,32 a rozměry 4×16 v jednotkách původního blitteru. V dekódovaném 05.IMG odpovídají výřezům 16×16 na (0,0), (16,0), (32,0). První záznam DS:180C má zdroj 4110:0008, rozměry 5×22. Protože 02.IMG se načítá na offset 8 téhož segmentu, výsledkem je 20×22 pixelů od (0,0) tohoto atlasu. Další záznam má offset 0x20, tedy výřez od x=24.

**Co porovnat při vizuálním review.** Časování a rozměr výřezu vycházejí z obsluhy přerušení a registrů VGA. Celá hra zde nebyla odehrána v DOSBoxu. Porovnání snímků z živého běhu má smysl hlavně při jízdě vodorovnou a svislou mapou, ve fázi prolínání palet, při překryvu hráče plamenem a v závěrečných animacích bossů. U bossů dokument popisuje inicializaci a podmínky dokončení; jednotlivé vzorce útoku zůstávají v rutinách vybraných z CS:5E9B.

## Druhý svět v portu pro Canvas

Po vstupu do východu 1–8 vede původní rozcestník CS:56CF přes CS:5338 do 2–1. Paměť se skóre, životy, počtem pokračování, kapacitou, dosahem, rychlostí, zlomky pohybu a stavem generátoru náhodných čísel přetrvá. CS:5364 vynuluje slovo schopností. Při ověřeném průchodu se seedem 0 se do 2–1 přenesou dvě bomby, dosah jedné dlaždice, rychlost 0x240 a skóre 35 800. Samostatné spuštění 2–1 z hesla používá výbavu uloženou v hesle a začne novou hru.

CS:2285 načte atlas 18.IMG pro mapu mezi světy. Přes CS:2371 nakreslí animovanou značku druhého světa na (50, 110). Po nejvýše 108 ticích přijde karta etapy. Pro druhý svět tabulka DS:4FE2 vybírá zdroj 10, tedy 07.IMG. Kreslí se z něj i čtyři základní snímky bosse. Etapy 2–1 a 2–2 jsou krátké, 2–3, 2–4 a 2–7 svislé. Zbývající tři etapy mají vodorovnou mapu 31 × 13 polí na stránce široké 512 pixelů.

Na vodorovné mapě CS:111F omezí hráčovo X na 128…384. Rozdíl oproti 128 určuje posuv celého herního pole včetně postav, výbuchů a dveří. CS:118B zapíše do počátku stránky celé čtveřice pixelů. CS:1204 zapíše nižší dva bity posunu do VGA registru 13h. Při dodané konfiguraci odpovídají fázím 0, 1, 2, 3 hodnoty registru 0, 2, 4, 6. CS:0C04 vyrovná posuv horních 24 řádků s ukazateli. Pro Canvas stačí posunout herní vrstvu o celý logický počet pixelů a HUD vykreslit na pevné pozici. Pravý okraj dlouhé mapy začíná na X = 504. [Výstupní registry DOSu a srovnávací test](tests/world2-dos.test.mjs) · [Pixelové srovnání v prohlížeči](tests/reference/check-world2-canvas.cjs)

Boss 2–8 je jeden pohyblivý objekt s počátečním zdravím 30. Při průchodu středem políčka může založit vejce typu 12, pokud v aréně žije méně než osm běžných nepřátel. Vejce má počáteční směr −72 a začne se pohybovat při 73. zpracování. Každý krok, kdy je boss v plameni, odečte bod. Zásah s výsledkem −1 spustí jeho zánik a přidá 20 000 zobrazených bodů. Východ může vzniknout až po odstranění zvláštního objektu, vyřazení běžných nepřátel včetně potomků a uvolnění všech slotů bomb. Při souvislém průchodu z 1–1 boss podlehne v kroku 752 poslední etapy, dveře se objeví v kroku 1 358 a úspěch nastane v kroku 1 551. [Referenční průchod druhým světem](tests/reference/world2-continuous.json)

## Třetí svět a boss v 3–8

Po 2–8 jde původní hra přes CS:56CF do 3–1 se stejnými pravidly přenosu jako při vstupu do druhého světa. V mapě 18.IMG na CS:2371 má třetí svět značku na (60, 158). DS:4FF6 vybírá zdroj 11, tedy 08.IMG, pro vodní terén i oba červy. Překlad znaků terénu na dlaždice začíná dvojicí ukazatelů v DS:2728. Zejména ozdobné okraje mají jiné přiřazení než v prvních dvou světech. Etapy 3–1, 3–4 a 3–7 jsou svislé. Ostatní včetně 3–8 jsou vodorovné.

Voda kolem hráčových nohou se v CS:3DE2 kreslí po postavě na (x − 8, y + 1). Deskriptor DS:41E9 určuje rozměry 16 × 8 a průhledný index 3. Při stání se vybírá obrázek z DS:41A9, při drženém směru z DS:41B9, včetně pokusu o chůzi do zdi. Offset v obou tabulkách je `tick & 12`. Při jednobarevném záblesku odolnosti vůči plamenům a během smrti kreslení vody odpadá. Nezávislá reference obsahuje 61 po sobě jdoucích příkazů včetně těchto přechodů. [Kontrola pohybu, vody a bosse](tests/world3-dos.test.mjs)

**Dva šestidílní červi.** CS:5F39 pracuje s těly v DS:72A4 a DS:7388. Každé má vlastní hlavu a pět navazujících článků, pohyb i stav zásahů. DOS každé tělo posune dvakrát za krok a samostatně vyhodnotí kontakt s plameny. CS:6888 kreslí od ocasu k hlavě nejprve první tělo, pak druhé. Každý článek začíná s 50 body zdraví. Při poklesu na 33 a 16 se změní grafika příslušného článku. Při zásahu lichý tik rozbliká zasažené tělo barvou 69h. Když zdraví jednoho článku klesne pod nulu, umírá celý příslušný červ a skóre na obrazovce se zvýší o 20 000. Druhý červ může hráče nadále zabít. Východ se vytvoří, až zmizí obě těla, jsou vyřazeni běžní nepřátelé a dohoří všechny bomby.

V samostatném průchodu 3–8 se seedem 1 a základní výbavou nastanou smrtelné zásahy v krocích 632 a 764. Poslední články zmizí v krocích 664 a 796. Východ se otevře v kroku 828, hráč do něj vstoupí v kroku 1 036 a etapa končí v kroku 1 123. V souvislé hře se seedem 2 padnou červi v opačném pořadí a poslední etapa trvá 1 199 kroků. Test kontroluje souřadnice a zdraví všech aktivních článků. Samostatné grafické srovnání ověřuje také skrytí spritů za okrajem obrazovky, průhlednost, překryvy a záblesky. [Souvislý záznam 24 etap](tests/reference/world3-continuous.json) · [Srovnání pixelů v Chromu](tests/reference/check-world3-boss-canvas.cjs)

**Zacyklené losování polí.** Při startovním seedu 0 se po 39 524 voláních generátoru opakuje celý jeho stav s periodou čtyř slov. Hodnoty 127, 32 895, 255 a 33 023 dávají při dělení 32 vždy zbytek 31. Při vytváření vodorovné mapy tak může DOS stále dokola odmítat stejné souřadnice. Port při opakování celého stavu generátoru během jediného neúspěšného výběru vezme první přípustné políčko po řádcích. Stejná pojistka platí pro výběr volného pole při hře. Stav generátoru zůstává zachovaný. Vítězný záznam se seedem 2 dokončí všech 24 etap i v původním DOSu.

## Reprodukce disassemblace z dodaného EXE

Tento skript pro Python 3 rozbalí datový proud přímo ze souboru bez spuštění DOSové aplikace. Spusťte ho z kořene projektu a jako první argument mu dejte cestu pro pracovní surový obraz. Zachovává v něm segmenty relativně k nule. Získaný obraz otevřete jako x86 real mode, little-endian, základ 0. Například `ndisasm -b 16 -e 0x41e0 -o 0x41e0 image.bin` začne přímo u pokládání bomby. V Ghidře odpovídá jazyk `x86:LE:16:Real Mode`. První instrukce obrazu mají být `mov ax,0x965`, `mov ds,ax`, `jmp 0x0008`.

```python
from hashlib import sha256
from pathlib import Path
import sys

packed = Path("original-DOS/DYNA.EXE").read_bytes()
assert sha256(packed).hexdigest() == "733ce33fb373d27a0168af3cfc038a0e0e72f84d7791df1aa6e7ab6a08fe42de"
pos = 0x20

def take(size):
    global pos
    value = int.from_bytes(packed[pos:pos + size], "little")
    pos += size
    return value

control, remaining = take(2), 16

def bit():
    global control, remaining
    value = control & 1
    control >>= 1
    remaining -= 1
    if remaining == 0:
        control, remaining = take(2), 16
    return value

image = bytearray()
while True:
    if bit():
        image.append(take(1))
        continue
    if bit():
        pair = take(2)
        distance = ((pair & 255) | ((pair >> 3) & 0x1f00)) - 8192
        length = (pair >> 8) & 7
        if length:
            length += 2
        else:
            length = take(1)
            if length == 0:
                break
            if length == 1:
                continue  # Přesun segmentového okna. Plochý výstup pokračuje.
            length += 1
    else:
        length = 2 + 2 * bit() + bit()
        distance = take(1) - 256
    for _ in range(length):
        image.append(image[distance])  # Překryv zdroje a cíle je součástí formátu.

assert pos == 0x992f and len(image) == 0x14630
assert sha256(image).hexdigest() == "c490ac052c11e40c5c1a9d7d5ec4f32eec12a7d513ccb80f2d57cbad725af6de"
Path(sys.argv[1]).write_bytes(image)
```
