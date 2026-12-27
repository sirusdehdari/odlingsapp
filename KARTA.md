# Karta: Odlingsappen

Uppslagsfil för den som ändrar i projektet (B20). Första delen säger var dokument, data och verktyg finns. Andra delen har ett block per ämne: vilka beslut som gäller, var koden finns och hur den testas.

Koden hittas med märken: sök på texten i kolumnen Märke, så kommer du till raden där funktionen eller tabellen definieras. Kontroller som ska ge 0 fel före varje incheckning, körda från repots rot:

- `node verktyg/karta-koll.js` – kartan och koden stämmer överens åt båda hållen
- `node verktyg/kontroll-grodor.js` – innehållet i grödor, bär och fruktträd
- `node verktyg/test.js` – grundmodulerna

## Dokument, data och verktyg

| Fil eller mapp | Innehåll |
|---|---|
| `BESLUT.md` | Alla beslut, sök på B-nummer. Läget står under `BESLUT.md#Nästa steg` |
| `js/crops.js` | Grödorna. Fälten förklaras överst i filen |
| `js/berries.js` | Bärbuskar, med kalender per art |
| `js/trees.js` | Fruktträd, med kalender per art |
| `js/boxes.js` | Artlistor för träd och buskar |
| `js/etiketter.js` | Namn på familjer, lägen och skötselnivåer, periodernas texter, grödgrupper och appens version |
| `tomter/uppland-2000.json` | Användarens uppmätta tomt som mall |
| `prototyp/tomt.html` | Godkänd prototyp av kartan, underlag för nästa steg |
| `prototyp/layout.html` | Godkänd prototyp av layouten, underlag för nästa steg |
| `index.html` | Appens sida, med felremsan och ordningen som filerna läses in i |
| `js/app.js` | Skalet: flikar, datum, lagring och start. Adressvalen `?datum=`, `?demo=` och `?test=1` förklaras överst |
| `js/ui-*.js` | En fil per skärm, `js/ui-delat.js` med det gemensamma |
| `js/exempel.js` | Exempeldata för `?demo=` och självtestet |
| `js/sjalvtest.js` | Självtest av skärmarna, öppna sidan med `?test=1` (med `&karta=nej` utan karta) |
| `css/style.css` | Skalets och skärmarnas utseende |
| `sw.js` | Offline-stöd: listan över filer som sparas på enheten |
| `verktyg/test.js` | Tester för grundmodulerna, i grupper som blocken nedan hänvisar till |
| `verktyg/kontroll-grodor.js` | Kontroll av innehållet i datafilerna |
| `verktyg/karta-koll.js` | Kontroll av den här kartan |
| `js/sheet.js`, `css/sheet.css` | Bladkomponenten som kartan och vyerna delar |
| `prototyp/blad-demo.html` | Demo och självtest för bladkomponenten |
| `js/map.js`, `css/map.css` | Kartan över tomten |
| `prototyp/karta-demo.html` | Demo och självtest för kartan, med egen lagring |

## Ämnen

### Geometri i meter
Beslut: B14, B32. Test: `test:Geometri`, `test:Linjer`. Riktningar är kompassbäringar, x österut och y norrut.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:geo` | `js/geo.js` | `Geo` | Modulen, med beskrivning av objektens former |
| `KARTA:geo-ram` | `js/geo.js` | `Geo.toFrame` | Räknar om mellan världens och ett vridet objekts riktningar |
| `KARTA:geo-yta` | `js/geo.js` | `Geo.polyArea` | Månghörningars yta |
| `KARTA:geo-langaxel` | `js/geo.js` | `Geo.longAxisDeg` | Tomtens längdaxel |
| `KARTA:geo-forenkla` | `js/geo.js` | `Geo.simplify` | Förenklar ett ritat streck. Linjers längd, mitt och avstånd (`lineLength`, `lineMiddle`, `lineDistance`) ligger strax före |
| `KARTA:geo-linjeyta` | `js/geo.js` | `solid` | En ritad linje som yta: delar, kant och area, också när den korsar sig själv |
| `KARTA:geo-fotavtryck` | `js/geo.js` | `Geo.footprint` | Objektets kontur i världen. Finns inte för ritade linjer |
| `KARTA:geo-delar` | `js/geo.js` | `Geo.parts` | Månghörningar som tillsammans täcker objektet, även ritade linjer. Kanten: `Geo.rim` direkt efter |
| `KARTA:geo-innehaller` | `js/geo.js` | `Geo.contains` | Punkt i objekt |
| `KARTA:geo-avstand` | `js/geo.js` | `Geo.distance` | Kortaste avstånd mellan två objekt |
| `KARTA:geo-stracka` | `js/geo.js` | `Geo.segmentHits` | Om en sträcka träffar ett objekt |

### Datamodell och objekttyper
Beslut: B3, B14, B32. Test: `test:Redigering`, `test:Träff`, `test:Linjer: redigering`.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:modell` | `js/model.js` | `Model` | Modulen, med beskrivning av version 3 av sparad data |
| `KARTA:modell-palett` | `js/model.js` | `Model.PALETTE` | Typer med namn, form, mått och höjd. `line` märker typer som ritas med fingret |
| `KARTA:modell-traff` | `js/model.js` | `Model.hitTest` | Vilket objekt ett tryck träffar |

### Sparad data, omräkning från rutnätet och säkerhetskopia
Beslut: B3, B14. Test: `test:Omräkning från v2`, `test:Omräkning, särfall`, `test:Inläsning`, `test:Säkerhetskopia`.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:modell-ladda` | `js/model.js` | `Model.load` | Läser v3, annars v2 som räknas om. Rör aldrig v2-nyckeln |
| `KARTA:modell-lasning` | `js/model.js` | `Model.normalize` | Granskar och lagar v3-data |
| `KARTA:modell-migrering` | `js/model.js` | `Model.migrateV2` | Räknar om rutnätskartan till meter |
| `KARTA:modell-rutor-till-form` | `js/model.js` | `shapeFromCells` | Rutor till rektangel, månghörning eller cirkel |
| `KARTA:modell-rutkontur` | `js/model.js` | `Model.cellsOutline` | Konturen runt sammanhängande rutor |
| `KARTA:modell-radda-lador` | `js/model.js` | `reconcile` | Ser till att inga grödor eller skördar tappar sin låda |
| `KARTA:modell-sakerhetskopia` | `js/model.js` | `Model.exportBackup` | Säkerhetskopia. Inläsningen är `importBackup` direkt efter |

### Redigera objekt
Beslut: B14, B32. Test: `test:Redigering`, `test:Borttagning och typbyte`, `test:Hörn`, `test:Fri form`, `test:Linjer: redigering`.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:modell-snapp` | `js/model.js` | `Model.snapPoint` | Snäpp till 0,1 m längs tomtens axel |
| `KARTA:modell-ledig-plats` | `js/model.js` | `Model.freeSpot` | Ledig plats längst i norr |
| `KARTA:modell-lagg-till` | `js/model.js` | `Model.addObject` | Lägg till |
| `KARTA:modell-fri-form` | `js/model.js` | `Model.addPolygon` | Lägg till ett objekt i fri form från hörn i meter |
| `KARTA:modell-linje` | `js/model.js` | `addPath` | Lägg till en ritad linje med bredd, för grus/gång och häck |
| `KARTA:modell-forlang` | `js/model.js` | `extendPath` | Förläng en ritad linje från någon av ändarna |
| `KARTA:modell-flytta` | `js/model.js` | `Model.moveObject` | Flytta |
| `KARTA:modell-storlek` | `js/model.js` | `Model.resizeObject` | Dra i ett hörnhandtag. Cirklar: `resizeCircle` |
| `KARTA:modell-matt` | `js/model.js` | `Model.setDimension` | Skriv mått eller höjd |
| `KARTA:modell-rotera` | `js/model.js` | `Model.rotateObject` | Rotera i steg om 15° |
| `KARTA:modell-duplicera` | `js/model.js` | `Model.duplicateObject` | Duplicera, utan grödor |
| `KARTA:modell-ta-bort` | `js/model.js` | `Model.deleteObject` | Ta bort, med skydd för grödor och dagbok |
| `KARTA:modell-byt-typ` | `js/model.js` | `Model.changeType` | Byt typ, med samma skydd |
| `KARTA:modell-namn` | `js/model.js` | `Model.renameObject` | Byt namn. Art: `setSpecies` direkt efter |
| `KARTA:modell-horn` | `js/model.js` | `Model.moveCorner` | Flytta, lägg till och ta bort hörn på ett objekt, eller punkter på en ritad linje |

### Tomtens form och mått
Beslut: B14, B15, B16, B18. Test: `test:Tomtens mått`, `test:Nya tomter`, `test:Ny tomt över befintliga objekt`, `test:Sidan mot vägen`. `plot.roadSide` följer med när tomthörn läggs till och tas bort; `centrePlot` lägger en ny tomt över de objekt som finns.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:modell-skala` | `js/model.js` | `Model.rescalePlot` | Ny skala, grund för `setPlotArea` och `setPlotSide` |
| `KARTA:modell-tomthorn` | `js/model.js` | `Model.movePlotCorner` | Flytta, lägg till och ta bort tomthörn |
| `KARTA:modell-ny-tomt` | `js/model.js` | `Model.newRectPlot` | Ny rektangulär tomt |
| `KARTA:modell-tomt-foto` | `js/model.js` | `Model.plotFromPhotoCorners` | Tomt avritad från ett flygfoto |

### Tomtmall
Beslut: B15, B18, B26. Test: `test:Tomtmallen`, `test:Läsa in tomtmall`, `test:Para ihop lådor med mallen`. Mallen är `tomter/uppland-2000.json`.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:modell-mall` | `js/model.js` | `Model.applyPlotTemplate` | Läser in en mall, med provkörning som ger en sammanfattning |

### Grödor i lådor, dagbok och avbockning
Beslut: B3, B8. Test: `test:Grödor och avbockning`.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:modell-grodor` | `js/model.js` | `Model.addCrop` | Lägg till, ändra och ta bort gröda |
| `KARTA:modell-skord` | `js/model.js` | `Model.harvestCrop` | Flyttar grödan till dagboken. Anteckning: `setHistoryNote` |
| `KARTA:modell-klart` | `js/model.js` | `Model.setDone` | Bocka av en uppgift |

### Lager och ångra
Beslut: B14. Test: `test:Lager och ångra`.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:modell-lager` | `js/model.js` | `Model.createStore` | Aktuellt läge, förhandsvisning under drag, sparning och ångra |

### Perioder och tillväxtstadium
Beslut: B4, B19.1, B19.3, B19.8. Test: `test:Perioder och datum`, `test:Tillväxtstadium`, `test:Sen sådd`.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:sasong` | `js/season.js` | `Season` | Modulen |
| `KARTA:sasong-period` | `js/season.js` | `Season.currentPeriodIndex` | Vilken av årets sex perioder ett datum hör till |
| `KARTA:sasong-stadium` | `js/season.js` | `Season.stage` | Stadium, även löpande skörd och fleråriga växter |
| `KARTA:sasong-flerarig` | `js/season.js` | `Season.isPerennial` | Hur en flerårig växt känns igen |
| `KARTA:sasong-solfaktor` | `js/season.js` | `Season.SUN_FACTOR` | Långsammare tillväxt med mindre sol |
| `KARTA:sasong-kalenderperioder` | `js/season.js` | `calendarPeriods` | Bärens och fruktträdens kalender som sex perioder |
| `KARTA:sasong-sen-sadd` | `js/season.js` | `Season.lateSowing` | Varning för sen sådd |

### Att göra
Beslut: B4, B17, B19.4, B19.5. Test: `test:Att göra`, `test:Riktiga grödor`.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:sasong-att-gora` | `js/season.js` | `Season.tasks` | Listan i grupperna Skörda, Så och plantera, Sköt om |
| `KARTA:sasong-skotselsteg` | `js/season.js` | `Season.dueStep` | När ett skötselsteg ska synas |
| `KARTA:sasong-kalender` | `js/season.js` | `calendarTasks` | Uppgifter för bärbuskar och fruktträd på kartan |
| `KARTA:sasong-ladstatus` | `js/season.js` | `boxStatus` | Lådans läge för korten och kartans färger, test `test:Lådans läge` |
| `KARTA:rad-sa-nu` | `js/advice.js` | `Advice.sowCandidates` | Vad som passar att så nu i en ledig låda |

### Varningar och tips
Beslut: B6, B9, B19.1. Test: `test:Råd`.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:rad` | `js/advice.js` | `Advice` | Modulen |
| `KARTA:rad-lada` | `js/advice.js` | `Advice.boxAdvice` | Alla varningar och tips för en låda |
| `KARTA:rad-grannar` | `js/advice.js` | `betweenObjects` | Samodling mellan lådor efter avstånd |
| `KARTA:rad-valnot` | `js/advice.js` | `juglone` | Nattskatteväxter nära valnöt |
| `KARTA:rad-sol` | `js/advice.js` | `Advice.sunConflict` | Solgröda i skugga |

### Växtföljd
Beslut: B7, B19.2. Test: `test:Råd`, `test:Riktiga grödor`.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:rad-vaxtfoljd` | `js/advice.js` | `Advice.rotation` | Förslag efter förra skörden, högst ett per familj |
| `KARTA:rad-naring` | `js/advice.js` | `FOLLOWUP_SCORE` | Poäng efter näringskrav |

### Sol och skugga
Beslut: B4, B11, B19.8. Test: `test:Sol och skugga`, `test:Tomtmallen`, `test:Linjer: skugga`.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:sol` | `js/sun.js` | `Sun` | Modulen |
| `KARTA:sol-lage` | `js/sun.js` | `Sun.position` | Solens höjd och riktning |
| `KARTA:sol-hojder` | `js/sun.js` | `Sun.DEFAULT_HEIGHT` | Höjd för objekt som saknar egen |
| `KARTA:sol-skuggtest` | `js/sun.js` | `Sun.isShaded` | Om en punkt skuggas |
| `KARTA:sol-punkt` | `js/sun.js` | `Sun.at` | Sol, skugga eller natt i en punkt |
| `KARTA:sol-raster` | `js/sun.js` | `Sun.raster` | Kartlagret för en tidpunkt |
| `KARTA:sol-sasong` | `js/sun.js` | `Sun.seasonFor` | Säsongsmedel för ett objekt |

### Innehåll om grödor, bär och fruktträd
Beslut: B4, B5, B10, B19.3, B19.4, B19.5, B19.6, B19.7. Kontroll: `node verktyg/kontroll-grodor.js`. Fälten (bland annat `harvestMode`, `careSteps`, `calendar`) förklaras överst i `js/crops.js`.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:groddata` | `js/crops.js` | `CROPS` | Alla grödor med säsong, skötsel, vattning, problem, skörd och skötselsteg |
| `KARTA:bardata` | `js/berries.js` | `BERRIES` | Bärbuskar med råd och kalender |
| `KARTA:fruktdata` | `js/trees.js` | `FRUIT_TREES` | Fruktträd med råd och kalender |
| `KARTA:kontroll-grodor` | `verktyg/kontroll-grodor.js` | `checkCrop` | Kontroll av fält, perioder, skötselsteg, kalender och att tillväxtdagar stämmer med säsongen |

### Kartan
Beslut: B11, B13, B14, B16, B18, B23, B26, B27, B32. Självtest: öppna `prototyp/karta-demo.html` med `?test=1`. Användningen beskrivs överst i `js/map.js`; utseendet finns i `css/map.css`. All ändring av data går genom `Model`, och kartan sparar bara vy och lager själv.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:karta` | `js/map.js` | `PlotMap` | Modulen, med `mount` och dess inställningar |
| `KARTA:karta-vy` | `js/map.js` | `fitTarget` | Passa in tomten. Omräkning mellan skärm och meter ligger strax före |
| `KARTA:karta-ritning` | `js/map.js` | `drawWorld` | Tomt, väg, foto, rutnät, skugga och objekt |
| `KARTA:karta-namn` | `js/map.js` | `drawOver` | Namn, mått och handtag, som behåller sin storlek på skärmen |
| `KARTA:karta-sol` | `js/map.js` | `sunLayer` | Lagret för sol och skugga |
| `KARTA:karta-foto` | `js/map.js` | `photoStore` | Flygfotot på enheten. Läses in och sparas i `loadPhoto` och `keepPhoto` |
| `KARTA:karta-andra` | `js/map.js` | `apply` | Sparar en ändring och visar fel |
| `KARTA:karta-grepp` | `js/map.js` | `pickTarget` | Vad ett drag från en punkt gör |
| `KARTA:karta-kantskroll` | `js/map.js` | `autoPan` | Kartan följer med när något dras mot kanten |
| `KARTA:karta-tryck` | `js/map.js` | `tap` | Tryck och dubbeltryck |
| `KARTA:karta-blad` | `js/map.js` | `PANELS` | Bladen där kartan går att använda samtidigt |
| `KARTA:karta-objektblad` | `js/map.js` | `objectHtml` | Plats och mått, typ, art och åtgärder för valt objekt |
| `KARTA:karta-dialoger` | `js/map.js` | `MODALS` | Palett, meny, frågor och tomtens uppstart |
| `KARTA:karta-bekrafta` | `js/map.js` | `withConfirm` | Frågar innan grödor och dagbok försvinner |
| `KARTA:karta-fri-form` | `js/map.js` | `startDraw` | Rita fri form, och rita av tomten från foto |
| `KARTA:karta-horn` | `js/map.js` | `startCorners` | Ändra hörn på ett objekt eller tomten, eller punkter på en ritad linje |
| `KARTA:karta-pensel` | `js/map.js` | `startBrush` | Ritläget för grus/gång och häck |
| `KARTA:karta-pensel-slut` | `js/map.js` | `endStroke` | Förenklar strecket och sparar det som ny eller förlängd linje. `startStroke`, `followStroke` och `dropStroke` ligger strax före |
| `KARTA:karta-pensel-blad` | `js/map.js` | `brushHtml` | Ritlägets blad med bredd, ångra och Klar |
| `KARTA:karta-ny-tomt` | `js/map.js` | `usePlot` | Lägger in en ny tomt |
| `KARTA:karta-tomtkod` | `js/map.js` | `fetchTemplate` | Hämtar en färdig tomt med tomtkod |

### Blad (uppdragbar panel)
Beslut: B13, B17. Självtest: öppna `prototyp/blad-demo.html` med `?test=1`. Användningen beskrivs överst i `js/sheet.js`; utseendet finns i `css/sheet.css`.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:blad` | `js/sheet.js` | `Sheet` | Blad med lägen, drag i handtaget, blad ovanpå blad och tangentbordshantering |

### Skal, flikar och start
Beslut: B3, B13, B17. Test: `test:Offline och version`, självtestet. `js/app.js` beskriver `ctx`, som alla skärmar får.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:app` | `js/app.js` | `App` | Modulen, även `window.__app` för skript |
| `KARTA:app-start` | `js/app.js` | `start` | Startar appen på en lagring |
| `KARTA:app-flikar` | `js/app.js` | `go` | Byter flik. Varje flik behåller sin plats |
| `KARTA:app-remsor` | `js/app.js` | `banners` | Remsor för testdatum, exempeldata och misslyckad sparning |
| `KARTA:app-sparfel` | `js/app.js` | `watchSaving` | Upptäcker när enheten inte kan spara, även ändringar från kartan |
| `KARTA:app-karta` | `js/app.js` | `drawMap` | Startar kartan i fliken Tomt, eller visar att den saknas |
| `KARTA:app-lada` | `js/app.js` | `openBox` | Lådans panel i ett blad |
| `KARTA:felremsa` | `index.html` | `showError` | Remsa vid skriptfel |
| `KARTA:utseende` | `css/style.css` | `:root` | Färger, typsnitt och lägenas färger |
| `KARTA:offline` | `sw.js` | `CACHE_NAME` | Filer som sparas för användning utan nät |
| `KARTA:version` | `js/etiketter.js` | `APP_VERSION` | Versionen som visas i Inställningar |

### Gemensamt för skärmarna
Beslut: B2, B4. Test: självtestet.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:ui` | `js/ui-delat.js` | `Ui` | Text, ikoner, datum, knapphändelser |
| `KARTA:ui-katalog` | `js/ui-delat.js` | `ITEMS` | Grönsaker, bär och fruktträd i en form |
| `KARTA:ui-remsa` | `js/ui-delat.js` | `strip` | Säsongsremsan med sex perioder |
| `KARTA:ui-spara` | `js/ui-delat.js` | `commit` | Sparar en ändring och säger hur det gick |
| `KARTA:ui-meddelande` | `js/ui-delat.js` | `toast` | Meddelande med Ångra |
| `KARTA:etiketter` | `js/etiketter.js` | `FAMILY_LABEL` | Namn på familjer, näringskrav, lägen och skötselnivåer |
| `KARTA:kategorier` | `js/etiketter.js` | `CATEGORIES` | Grödgrupper med färg, i den ordning som grödväljaren visar dem |

### Idag
Beslut: B4, B17, B24. Test: självtestets grupper Att göra och Första starten.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:ui-idag` | `js/ui-idag.js` | `TodayView` | Veckans uppgifter, odlingarna och startlägena |
| `KARTA:ui-idag-tomtbild` | `js/ui-idag.js` | `thumbnail` | Liten bild av tomten |

### Lådans panel
Beslut: B4, B6, B7, B8, B25. Test: självtestets grupper Grödor i lådan, Skörd och Råd. Används även av kartan.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:ui-lada` | `js/ui-lada.js` | `BoxPanel` | Grödor, skörd, råd, växtföljd och lådans dagbok |
| `KARTA:ui-lada-valj` | `js/ui-lada.js` | `openPicker` | Välj gröda, med sökning och en rad med grödgrupper, och sedan datum |

### Grödor och kort
Beslut: B4, B5, B17, B19.4, B19.5. Test: `test:Kalender som perioder`, självtestets grupper Grödlistan och Kort.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:ui-grodor` | `js/ui-grodor.js` | `CropList` | Listan med sökning |
| `KARTA:ui-grodor-filter` | `js/ui-grodor.js` | `hits` | Vad sökning och filter släpper igenom |
| `KARTA:ui-kort` | `js/ui-kort.js` | `CropCard` | Kortet med Översikt, Skötsel, Problem och Skörd |
| `KARTA:ui-kort-tidslinje` | `js/ui-kort.js` | `timeline` | Skötselsteg i tid, med det som är aktuellt nu |

### Dagbok
Beslut: B8, B17. Test: självtestets grupp Dagbok.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:ui-dagbok` | `js/ui-dagbok.js` | `Diary` | Fliken och raderna, med anteckningar som går att ändra |
| `KARTA:ui-dagbok-poster` | `js/ui-dagbok.js` | `entries` | Alla skördar, nyast först |

### Inställningar
Beslut: B3, B11, B17. Test: självtestets grupper Säkerhetskopia och Latitud.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:ui-installningar` | `js/ui-installningar.js` | `Settings` | Bladet med alla inställningar |
| `KARTA:ui-exportera` | `js/ui-installningar.js` | `exportBackup` | Exportera via delning eller hämtning |
| `KARTA:ui-importera` | `js/ui-installningar.js` | `importText` | Läsa in en kopia efter bekräftelse |
| `KARTA:ui-latitud` | `js/ui-installningar.js` | `locate` | Latitud från platsen |

### Självtest och exempeldata
Beslut: B3, B20.

| Märke | Fil | Namn | Vad |
|---|---|---|---|
| `KARTA:sjalvtest` | `js/sjalvtest.js` | `SelfTest` | Kör appen på en egen lagring och skriver en lista med PASS och FAIL |
| `KARTA:exempeldata` | `js/exempel.js` | `Samples` | En säsong på mallens tomt, tomt läge och data från rutnätsversionen |

## Så hålls kartan aktuell

1. Ny funktion eller tabell som kartan ska peka på: lägg märket på raden där den definieras och en rad i rätt block, i samma incheckning.
2. Flyttad eller borttagen kod: ändra eller ta bort raden och märket tillsammans. Hänvisa med namn och märken, aldrig med radnummer.
3. Saknas ett ämne när du letar: lägg till blocket direkt. Kör sedan `node verktyg/karta-koll.js`, som ska ge 0 fel.
