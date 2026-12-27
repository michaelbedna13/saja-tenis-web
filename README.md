# Sájův tenis

Web na pořádání tenisových turnajů: rozlosování na kurty, výsledky, pořadí, celkový žebříček a historie.

- 2 až 20 hráčů, dvouhra nebo čtyřhra se střídáním parťáků
- bez kategorií, nebo 2 (Hráč, Kretén) či 3 (Hráč, Hratén, Kretén); každá hraje mezi sebou, kurty jsou společné
- každý s každým, nebo stejný počet zápasů na hráče
- hraje se na gemy (jeden výsledek, třeba 6:4), nebo na 2 až 3 sety
- tisk rozpisu na A4 na šířku (tlačítko Vytisknout), s okénky na dopsání výsledků
- hráč může během turnaje přijít nebo odejít, odehrané zápasy zůstanou a zbytek se rozlosuje znovu

## Spuštění

Čisté HTML, CSS a JavaScript bez sestavování. Stačí otevřít `index.html`, nebo složku nahrát na libovolný statický hosting.

Testy losování: `node --test`

## Data

Ukládají se do `localStorage` prohlížeče, takže jsou jen na jednom zařízení. Záloha a obnova je na stránce Hráči. Čtení a zápis řeší objekt `store` v `app.js`.

## Soubory

- `logic.js` losování, pořadí, statistiky (bez DOM)
- `app.js` obrazovky a ovládání
- `demo.js` ukázková data
- `style.css` vzhled: bílá, zelená `#01503b`, antuka `#c75a19` (60/30/10)
- `img/` fotky z bezplatné kolekce Adobe Stock (623227133, 605092998, 501406600, 271031612), barevně upravené. Soubory `*-paint` jsou nátěr pro nápis na zdi, `*-player` je výřez hráčky, která stojí před nápisem.
