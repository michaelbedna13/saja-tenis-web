# Dvojchyba

Web na pořádání tenisových turnajů: rozlosování na kurty, výsledky, pořadí, celkový žebříček a historie.

- 2 až 20 hráčů, dvouhra nebo čtyřhra, buď s pevnými dvojicemi, nebo se střídáním parťáků
- bez kategorií, nebo 2 (Hráč, Kretén) či 3 (Hráč, Hratén, Kretén); každá hraje mezi sebou, kurty jsou společné, nebo má každá kategorie svoje
- každý s každým, nebo stejný počet zápasů na hráče
- hraje se na gemy (jeden výsledek, třeba 6:4), nebo na 2 až 3 sety
- finále po základní části: první dva z každé kategorie (ve čtyřhře se střídáním první čtyři) hrají o vítěze
- tisk rozpisu na A4 na šířku (tlačítko Vytisknout), s okénky na dopsání výsledků
- po turnaji obrázek s výsledky do chatu
- jde přidat na plochu mobilu a otevře se i bez signálu
- hráč může během turnaje přijít nebo odejít, odehrané zápasy zůstanou a zbytek se rozlosuje znovu

## Spuštění

Čisté HTML, CSS a JavaScript bez sestavování. Stačí otevřít `index.html`, nebo složku nahrát na libovolný statický hosting.

Testy: `node --test`

Mobily si web ukládají kvůli otevření bez signálu. Po každé změně souborů proto spusť `node test/otisk.js`, jinak zůstane na mobilech stará verze.

## Data a správce

Turnaje jsou ve sdílené databázi Supabase. Rozpis, pořadí a historii vidí každý. Zakládat turnaje a zapisovat výsledky jde až po přihlášení heslem (odkaz Správce v patičce).

- `config.js` adresa a veřejný klíč databáze. Bez něj se všechno ukládá jen do prohlížeče a heslo není potřeba.
- `db/tenis.sql` celé schéma `tenis`. Tabulky nejsou přes API dostupné, web volá jen funkce `tenis_*`.
- Změny se ukládají hned a ostatním se ukážou do 20 sekund. Bez signálu zůstanou v zařízení a odešlou se později. Když zapisují dva naráz, změny se sloučí.
- V `tenis.zalohy` je stav ze začátku každého dne, kdy se něco měnilo (90 dní zpět).

Zapomenuté heslo se nastaví v SQL editoru Supabase:

```sql
insert into tenis.spravce (heslo) values (extensions.crypt('NOVE HESLO', extensions.gen_salt('bf', 10)))
on conflict (id) do update set heslo = excluded.heslo;
```

## Soubory

- `logic.js` losování, pořadí, statistiky (bez DOM)
- `app.js` obrazovky a ovládání
- `config.js` připojení k databázi
- `db/tenis.sql` schéma databáze
- `qr.js` QR kód na vytištěném rozpisu
- `fotky.js` fotky na kartách turnajů: zmenšení, uložení a načtení. `obdobi/` jsou výchozí fotky kurtu podle ročního období.
- `demo.js` ukázková data
- `style.css` vzhled: pudrová růžová `#ffb5d3`, lahvově zelená `#0f4a37`, tmavá zelená na písmo `#0c3b2c` a mléčná bílá `#fffaf5`. Každá sekce má jednu plnou barvu. Nadpisy Saja Blok, text Figtree.
- `img/` vlastní kresby: hráč na úvod, vítěz, tři postavy kategorií s hlavičkami a pozadími, nohy, stupně, síť a rozhodčí. Drobné ikony jsou přímo v `app.js`.
- `fonty/` Saja Blok na nadpisy: písmo Gasoek One (licence OFL v `OFL.txt`), jen latinka, s doplněnými háčky a kroužky.

## Merch

Merch je sekce webu na adrese `#merch`. Obsah a stojan s oblečením jsou v `merch/merch.js`, vzhled v `merch/merch.css`. Kvůli velikosti (12 MB) se načte až při prvním otevření a neukládá se do mobilu, bez signálu se místo ní ukáže krátká zpráva.

## Diplomy

U ukončeného turnaje jdou vytisknout diplomy na A4: jeden za každé první místo a jeden za účast pro posledního v nejnižší kategorii. Skládá je `diplomas()` v `app.js`, vzhled je na konci `style.css`.

## Historie

Na úvodu jsou dřívější turnaje jako karty do strany. Od pěti turnajů jde přepnout na seznam podle let, skládá ho `years()` v `app.js`.
