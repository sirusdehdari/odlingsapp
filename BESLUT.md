# Beslut: Odlingsappen

Beslut som gäller för projektet. Nya beslut läggs sist och får nästa B-nummer. Ett beslut som ersätts stryks inte: det märks "Ersatt av Bn". Aktuellt läge står under "Nästa steg" längst ned.

## Grund

- **B1. Teknik (juli 2026).** Webbapp som läggs på hemskärmen (PWA). Ren HTML, CSS och JavaScript utan byggsteg och utan beroenden. Ingen inloggning och ingen server: allt sparas lokalt på enheten. Repot `webapp/` är också webbplatsens rot och publiceras via GitHub Pages från grenen `main`.
- **B2. Utseende (juli 2026).** Jordnära färger (`--soil`, `--moss`, `--sprout`, `--harvest`, `--paper`) och typsnitten DM Serif Display och Inter. Svensk text i gränssnittet, saklig ton.
- **B3. Sparad data migreras (aug 2026).** Det som användaren har sparat på telefonen ska följa med vid varje ändring. Data räknas om till ny form; den nollställs inte. Undantag gjordes en gång, på användarens begäran, när rutnätskartan infördes (`odling_state_v2`).
- **B4. Uppskattningar visas som uppskattningar (aug 2026).** Tillväxtstadier, dagar till skörd och sol/skugga är ungefärliga och ska presenteras så, inte som exakta värden.

## Grödor och råd

- **B5. Innehåll per gröda (aug–dec 2026).** Varje gröda, bärbuske och fruktträd ska ha konkret vattningsråd, vanliga problem (symptom, orsak, åtgärd), tydliga skördetecken och skyddsråd där det är relevant. Nya grödor får samma djup. `node verktyg/kontroll-grodor.js` ska ge 0 fel.
- **B6. Samodling efter verkligt avstånd (aug 2026).** Varningar och tips mellan lådor bygger på avståndet mellan dem och grödans `effectRadius` (1 m som standard, 2 m för doftstarka örter). Radierna är en bedömning, inte exakt vetenskap.
- **B7. Växtföljd skild från samodling (aug 2026).** Förslag på nästa gröda bygger på växtfamilj (undvik upprepning) och näringskrav (`feederType`).
- **B8. Skörd och dagbok (aug 2026).** Skörd markeras i lådan och gäller först när man sparar, med möjlighet att ångra. Dagboken samlar skördehistoriken.
- **B9. Valnöt (aug 2026).** Nattskatteväxter nära ett valnötsträd ger en särskild varning (juglon). Riskzonen är en tumregel efter trädets höjd.
- **B10. Skyddsråd (sep 2026).** Rådjur: nät eller bur runt den enskilda odlingen, även låg. Fåglar: nät med maska högst cirka 2 cm, spänt och fäst mot marken. Sniglar: järnfosfat och nematoder. Kålfjäril: insektsnät, BT-medel som komplement.

## Sol och skugga

- **B11. Beräkning (aug 2026).** Solens läge räknas med enkla formler utifrån latitud. Kartans sol/skugga-lager visar skuggan vid ett valt datum och klockslag. Lådans solmärkning är ett säsongsmedel över representativa datum och tider. Latitud hämtas via GPS, skrivs in för hand eller blir Stockholm (59,3°).

## Karta och layout

- **B12. Rutnätskarta med 1 m-rutor (aug 2026).** Ersatt av B14.
- **B13. Sidan zoomar inte (sep 2026).** Webbläsarens egen zoom är avstängd (`user-scalable=no`). Kartan har sin egen yta med panorering och zoom.
- **B14. Fria objekt i meter (26 dec 2026).** Kartan byggs om: tomten är en månghörning i verklig form och riktning, och objekt (lådor, bäddar, träd, byggnader med flera) har mått i meter i stället för att bestå av 1 m-rutor. Ett finger panorerar, nyp zoomar, tryck väljer, drag flyttar. Det som är sparat i rutnätet (`odling_state_v2`) räknas om till den nya modellen (`odling_state_v3`); den gamla nyckeln lämnas orörd som reserv.
- **B15. Användarens tomt (26 dec 2026).** Tomten är 2 000 m² och norr är uppåt i flygfotot. Modellen är uppmätt från fotot: fyrhörning, bostadshus, bod, uteplats, grusad yta och träd, alla ungefärliga. De sju skugglådorna står vid den östra tomtgränsen (den högra i fotot) och de fyra sollådorna väster om husets västra vägg. Lådorna är 1,2 × 1,2 m. Exakta lägen justerar användaren själv i kartan.
- **B16. Flygfotot stannar på enheten (26 dec 2026).** Fotot läses in från telefonen och sparas bara där. Det får inte läggas i repot, som är publikt. Tomtens form som koordinater får finnas i repot.
- **B17. Layout (26 dec 2026).** Förslag A är grunden: flikarna Idag, Tomt, Grödor och Dagbok, med inställningar och säkerhetskopia bakom en ikon. Idag visar veckans att-göra och lådorna. Under Tomt används kartvyn från förslag B, med lådorna färgade efter läge och ett blad för vald låda. Grödor är en lista med sökfält, ett filter och en säsongsremsa per rad; bär och fruktträd ligger i samma flik. Väder-fliken och den separata schematabellen tas bort.
- **B18. Färdig tomt och nya användare (26 dec 2026).** Användarens uppmätta tomt ligger som en mall i repot och hämtas i appen med en tomtkod. Andra användare ritar sin tomt som en rektangel med mått eller ritar av den från ett eget flygfoto. När en mall läses in behålls befintliga lådor med grödor och dagbok; övriga objekt på den gamla kartan ersätts efter bekräftelse.

## Brister som åtgärdas i ombyggnaden

- **B19. (26 dec 2026).**
  1. Varningen för sen sådd ska inte visas när även nästa period är en såperiod.
  2. Växtföljdsförslagen ska spridas över växtfamiljer, högst ett förslag per familj.
  3. Grödor med löpande skörd (till exempel mangold, tomat, persilja) ska inte visas som försenade.
  4. Veckans skötselpåminnelser kräver data per gröda; intervallen är uppskattningar och märks så.
  5. Bär och fruktträd får säsongsdata för beskärning, plantering och skydd.
  6. `growth` och `perioder` ska stämma överens för varje gröda (till exempel potatis och morötter).
  7. Personliga formuleringar i grödtexterna skrivs om neutralt.
  8. Skuggfaktorn för tillväxt ska bygga på lådans beräknade sol, inte på en fast zon.

## Arbetssätt

- **B20. Karta och kontroller (26 dec 2026).** Projektet har `KARTA.md` (uppslagsfil), märken `KARTA:namn` i koden och `verktyg/karta-koll.js`. Kontroller som ska ge 0 fel före varje incheckning: `node verktyg/karta-koll.js`, `node verktyg/kontroll-grodor.js` och `node verktyg/test.js`. Ingen pre-commit-krok.
- **B21. Roller (26 dec 2026).** Fable skriver beställningar, granskar leveranser och för in beslut. Opus bygger. Ombyggnaden görs på grenen `ombyggnad` och slås ihop med `main` först när den är granskad, så att appen på telefonen inte får halvfärdiga ändringar.
- **B22. Appen i mobilen (26 dec 2026).** Hemskärmsappen (PWA) behålls. En riktig iOS-app kräver betalt utvecklarkonto eller ominstallation var sjunde dag och är därför inte aktuell.

## Detaljer från steg 1 (26 dec 2026)

- **B23. Datamodellen.** En ångra-lista med 50 steg täcker allt, även grödor och avbockade uppgifter. När tomtens skala ändras följer bara ungefärliga objekt med i storlek; lådor och objekt med inskrivna mått behåller sina meter. Sparad data som inte går att läsa kopieras till `odling_state_v3_olaslig` innan något skrivs över. Grödor från v2 som saknar låda får en ny låda ("Återställd låda N"). Högst fyra grödor per låda; samma gröda får finnas två gånger, vilket omsådd kräver. Flygfotots läge sparas i `plot.photo`; själva bilden ligger bara på enheten (B16).
- **B24. Att göra.** Halvskugga ger tillväxtfaktor 1,07 och skugga 1,15. Ett återkommande skötselsteg visas högst 30 dagar. Löpande skörd ger en uppgift per vecka. Bär och fruktträd på kartan ger en uppgift per art; planteringsfönster visas inte eftersom växten redan står där. Lediga lådor får ett förslag med upp till tre grödor per period. Årliga steg för fleråriga växter som satts utanför april–juni räknas från nästa 1 maj. Efter sista skördeperioden visas "Säsongen är över".
- **B25. Råd.** Avstånd mellan objekt mäts kant till kant. Växtföljdsförslagen hoppar över solgrödor i skuggiga lådor. Tröskeln för växtföljdsförslag behålls: hellre få och tydliga förslag än många svaga. Varningen för sen sådd upphör när skörden har börjat.
- **B26. Tomtmall och befintliga lådor.** När en mall läses in paras befintliga lådor först ihop med mallens platser efter namn, därefter i den ordning de skapades.

## Nästa steg

Läge 26 dec 2026: prototyperna `prototyp/tomt.html` och `prototyp/layout.html` är godkända som riktning (B14, B17). Tio nya grödor ligger i `main`. Ombyggnaden pågår på grenen `ombyggnad`:

1. Klart: datamodell v3 med omräkning från v2 (`js/model.js`, `js/geo.js`), säsongs- och rådlogik (`js/season.js`, `js/advice.js`), sol/skugga i meter (`js/sun.js`), bladkomponent (`js/sheet.js`), tomtmall (`tomter/uppland-2000.json`), tester, `KARTA.md`, ny data per gröda.
2. Pågår: kartan i appen (`js/map.js`, från `prototyp/tomt.html`) och de nya vyerna (`index.html`, `js/app.js` med flera, från `prototyp/layout.html`, förslag A). Det gamla gränssnittet i `js/app.js` ersätts.
3. Återstår: sammanfogning, granskning i mobilstorlek, sammanslagning med `main` och publicering.
