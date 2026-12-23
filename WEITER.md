# Sunday Drive — Stand und Weiterarbeit

Stand: 23.12.2026, 12:46 Uhr. **Das Projekt ruht** (dein Wunsch vom 23.12.: „alles auf github stellen und dann lassen
wir es für eine weile"). Dieses Dokument ist die Übergabe: Schreibst du **„weiter"**, lese ich es zuerst.
Es geht nie ins Artefakt auf claude.ai. Seit dem 23.12. liegt es aber mit dem Projekt im Git-Repository, und das ist
**öffentlich**: hier steht deshalb nichts Persönliches (siehe „Git und GitHub Pages").

## Kurzfassung

- Die **Acht-Stunden-Runde ist gelaufen** (22.12. rund 20 Minuten, 23.12. von 05:20 bis 12:45 Uhr): Spielbild rendern,
  Ausschnitt für Ausschnitt neben das Zielbild und neben dein Foto legen, die grösste Abweichung beheben, wieder rendern.
- Das **Artefakt auf claude.ai ist auf diesem Stand** (privat, 139 Dateien, 41 MB, letzte Version `1798037464-3ee8`,
  https://claude.ai/artifact/UqcgZsAY1J9Pc8DxDSgAyG).
- Seit dem 23.12. gibt es ein **Git-Repository** (`master` → `git@github.com:ortic/coronet.git`, öffentlich) und eine
  **GitHub-Seite**, auf der das Spiel läuft: https://ortic.github.io/coronet/ (siehe „Git und GitHub Pages").
- Neu am Ende der Runde: ein fünfter Himmel **„Afternoon"** mit tiefer Sonne (28°), im Menü wählbar. „Fair" bleibt Vorgabe.
- **Der nächste grosse Schritt steht fest** (Schwäche 1): ein Himmel mit tiefer Sonne **und** Wolken aus einem gewöhnlichen
  Panorama, aus dem Bäume und Boden herausgerechnet werden. Drei Kandidaten sind vermessen, und das Herausrechnen ist als
  Option im Himmelswerkzeug angelegt und erprobt (noch nicht ausgereift; kein neuer Himmel im Spiel).
- **Alles liegt im Repository** (dein Entscheid vom 23.12.): auch Zielbild, Autofoto, das Überlagerungsbild und `dev/wip/`.
  Im Arbeitsordner gibt es nichts mehr, was nicht auch auf GitHub ist. Es ist keine Frage offen.
- Alle Prüfungen am **Endstand um 12:00 Uhr wiederholt und bestanden** (siehe „Tests und Sollwerte"): Fahrtests mit den
  Sollwerten, 20 Ladevorgänge über alle Stufen und Himmel ohne Fehler, keine Zeile in der Konsole, auch nicht beim ersten Laden.
- Vier Nebenaufträge (Auto aussen, Auto innen/Fahrer, Pflanzen, Strasse/Hof/Land) sind **beendet**; ihre Schlussberichte liegen in
  `dev/wip/berichte-2026-12-23/` (`a1.md`, `a2.md`, `b.md`, `c.md`, englisch, mit Messwerten und Schwächen je Bereich).
- Bilder vom Schlussstand: `dev/reference/renders/title-2026-12-23.png`, `chase-…`, `cockpit-…`, `side-…` und
  `target-over-title-2026-12-23.png` (Zielbild über unserem Titel).

## Was „weiter" auslöst

Es ist kein Auftrag mehr offen. „Weiter" heisst deshalb: die Vergleichsschleife mit der Liste **„Bekannte Schwächen"** unten
fortsetzen, von oben nach unten, wieder mit Messung an Ausschnitten und Sichtkontrolle, am Ende Artefakt, dieses Dokument und die
Gedächtnisnotiz nachführen und berichten. Wenn du eine Dauer oder einen Schwerpunkt nennst, gilt der.
Der grösste verbleibende Unterschied zum Zielbild ist das **Licht** (Punkt 1 der Schwächen): das braucht deine Entscheidung nicht,
aber einen halben Tag.

## Deine Aufträge bisher (in deinen Worten)

1. „ultra realistic 3d game" nach dem Foto des gelben 1967 Dodge Coronet R/T.
2. Umgebung „ultra realistic": Bauernhof mit altem Schweizer Bauernhaus, Bäume, ein Feld.
3. „still a mile away from being realistic, the light and a ton of details are lacking".
4. Screenshot des Spiels gegen das Zielbild: analysieren, warum unseres schlechter aussieht, und verbessern.
5. Hintere Räder sind im Originalfoto abgedeckt, bei uns nicht.
6. Cockpit: Anzeigen doppelt, die unten rechts dort ausblenden.
7. Rückspiegel zeigt nur Schwarz.
8. „for the next 8h, compare the rendering with the actual game and keep on improving the quality" (erledigt, 23.12.).
9. „kannst du es nicht direkt im windows edge browser machen?" (23.12.: ja, seither wird nur noch so gerendert.)
10. „kannst du den browser öffnen damit ich den aktuellen stand selbst sehen kann" (23.12.: sichtbares Edge-Fenster auf
    `http://localhost:8137/?quality=high`; F5 lädt den neusten Stand, solange der lokale Server läuft).
11. „commit to master and push here git@github.com:ortic/coronet.git" (23.12.: erledigt, siehe „Git und GitHub Pages").
12. „kannst du eine github page aktivieren damit wir das Spiel sehen können" (23.12.: https://ortic.github.io/coronet/).
13. „can you mute your headless browser" (23.12.: `--mute-audio` steht fest in `dev/compare/edge.sh`).
14. „ist es gut genug, alles auf github stellen und dann lassen wir es für eine weile" (23.12.: erledigt; das Projekt ruht).

Die Bilder dazu: `dev/reference/target.webp` (Zielbild), `dev/reference/car-photo.png` (dein Foto, 700×420; **für das Auto hat das
Foto Vorrang vor dem Zielbild**), `dev/reference/screenshot-before.webp` (dein Screenshot von früher).

## Was am 23.12. gemacht wurde

### Arbeitsweise
- **Rendern über Windows Edge auf der echten Grafikkarte** (dein Vorschlag). Ein volles Titelbild 2000×1125 dauert rund 9 s statt
  5–10 Minuten im Software-Browser. Einzelheiten unter „Arbeitsweise und Werkzeuge".

### Bild und Licht (`src/render/pipeline.js`, `src/world/sky.js`, `src/render/atmosphere.js`)
- Tonkurve: Kontrast 1.35 (vorher 1.6), Sättigung 1.12, Schattenton fast neutral (`uShade` 1.015/1.0/0.93).
- Himmel „Fair": Sonne auf `azimuth: 247` (Gegenlicht wie im Zielbild: sichtbare Flanke im Schatten, Schatten zur Kamera hin),
  Himmel-Verstärkung `gain: 1.05`, wärmerer Dunst (`hazeTint: [1.0, 0.925, 0.72]`), **viel dünnerer Dunst** (`haze: 0.00018`,
  vorher 0.00042), Himmelslicht im Schatten je Farbe verstärkt (`fill: [1.5, 1.38, 1.3]`, wirkt beim Backen des Himmelslichts),
  Wolken hell und neutral „abgezogen" (`printClouds`), **vollerer Himmel**: Wolken aus zwei anderen Vierteln desselben Panoramas
  werden eingeblendet, wo sie heller sind als das Blau (`more: [0.25, 1, 0.39, 1]`, Funktion `lend`).
- Abendhimmel: Sonne auf `azimuth: 77`, `fill: [2.5, 2.4, 2.3]` (im Baumschatten war die Fahransicht fast schwarz).
- **Neuer Himmel „Afternoon"** (Poly Haven `rustig_koppie_puresky`, Sonne 28,3° hoch, wenige kleine Quellwolken):
  `azimuth: 97` (die Sonne beleuchtet im Titel die Flanke wie auf deinem Foto, der Schatten fällt nach vorn rechts auf die
  Strasse), `exposure: 0.27`, `gain: 2.9`, `fill: [7.5, 6.3, 5.0]`, `warmth: [1.14, 1.0, 0.70]` und neu `veil: 0.4`.
  Das Foto stammt aus sehr trockener, klarer Luft: seine Sonne ist gegen seinen Himmel viermal so stark wie bei „Fair"
  (Sonne 16,9 gegen 4,5; Himmelslicht 0,73 gegen 1,5), der Zenit zehnmal dunkler und tiefblau. Daher die kleine Belichtung
  und die grossen Werte für `gain` und `fill`.
- **Neue Einstellung `veil`** (`veiled()` im Himmel-Shader, 0 = aus, nur „Afternoon" nutzt sie): ein dünner Dunstschleier
  hebt das Blau zum hellen Ton des Horizonts an (dessen Blau zur Hälfte herausgenommen), ohne je etwas abzudunkeln; er wirkt
  auf den gezeigten, den gespiegelten und den als Licht gebackenen Himmel. Ohne ihn färbt das tiefe Blau den gelben Lack im
  Schatten grün (Kofferraumdeckel im Wald 47/72/63, mit Schleier 102/108/81) und die Strasse im Wald blau (33/36/41 → 54/53/51).
- Neue Kantenglättung als letzter Schritt (`PRINT_FRAGMENT`, abschaltbar mit `&aa=0`).
- **Bewegungsunschärfe nach Entfernung** (`FINISH_FRAGMENT`, `MOTION_DEPTH`): nahe Strasse und Bankett verwischen, Ferne und Auto
  bleiben scharf. Das Auto markiert sich im Alpha-Kanal (`RIDES_ALONG`, gesetzt in `src/main.js`). Belichtung 1/120 s.
- **Umgebungsverdeckung ohne Bodenpflanzen:** sie liest eine Tiefenkopie, die mitten im Bild genommen wird (`copyDepth`, Marker
  „depth copy" mit `renderOrder` 1000); alles Undurchsichtige mit `renderOrder` ab 1001 (`PLANTS_AFTER_DEPTH`, die fünf
  Bodendecker-Netze) wird danach gezeichnet, wirft keine Verdeckung und bekommt keine (`tEarly` in `FINISH_FRAGMENT`).
  Kontrollbild: `&debug=ao`. Vorher war das nahe Gras fast schwarz, und jedes Büschel warf einen schwarzen Hof auf den Kies.

### Titelbild (`src/game/cameras.js`, `src/world/layout.js`, `index.html`)
- Kamera mit Hilfslinien am Zielbild ausgerichtet (wo Heck, vordere Ecke und Nasenende im Bild stehen, Dach, Radunterkante,
  Horizont): `TITLE` = Position `(-2.3, 1.0, 4.2)`, Blick `(0.1, 0.45, 0.7)`, 53° (Wagen-Koordinaten: +x links, +z vorn).
  Zum Ausprobieren liegt sie als `game.cameras.titleView` offen.
- Start rund 80 m hinter dem Hof (`START_NEAR = [-750, 66]`): offener Himmel, Hof klein links hinter dem Heck, Strasse läuft nach links weg.
- Titel auf Touch-Geräten: statt der Tastenliste eine Zeile zu den Bedienfeldern; **quer gehaltenes Handy**: die Einstellungen
  liefen unten aus dem Bild, jetzt stehen sie neben dem Hinweis (`@media (max-height: 480px) and (min-width: 721px)`).

### Auto (`tools/coronet/*`, `src/car/*`, `assets/coronet.json`: 57 Teile, rund 345 000 Dreiecke, 7,2 MB)
- Nebenauftrag A1 (aussen): Lack zitronengelb nach dem Foto (`0xf1e03a`, Klarlack mit eigener Spiegelregel, Streifen und Fugen
  im Shader), Grill aus feinen stehenden Lamellen wie im Foto (gezeichnet, nicht modelliert), Scheinwerfer als Glas über
  einer Schale (oben dunkel, unten Himmel), breite Zierringe, neue vordere Stossstange nach dem Foto, Heck (Leuchten,
  DODGE-Blende, Stossstange), Haubenhutzen, Zierleisten; alle Aussenmaterialien gehen durch `extendMaterial` (`src/render/extend.js`).
- Nebenauftrag A2 (innen): Armaturenbrett, Sitze, Türverkleidungen, Sonnenblenden, Fahrer mit langen Ärmeln und glaubwürdigerem
  Gesicht, Scheiben (spiegeln Himmel, schreiben Tiefe für die Verdeckung), Reifen/Felgen, Innenspiegel.
- **Chrom liest sich jetzt als Chrom** (von mir, `src/car/materials.js`, `src/game/reflections.js`, `src/main.js`, `extend.js`):
  Die Stossstange sah wie gebürstetes Aluminium aus. Ursache war nicht die Rauheit, sondern dass die Spiegelung von der
  Wagenmitte aus nachgeschlagen wurde: die untere Fläche zeigte einen gedehnten Fleck Asphalt. Jetzt wird ein Strahl, der
  nach unten zeigt, bis zur Strassenebene verfolgt und von der Aufnahmemitte des Würfels aus nachgeschlagen
  (`GROUND_MIRROR` mit `uGroundPlane`/`uMirrorCentre`, Erweiterung `GROUNDED`, neuer Haken `fragmentEnv` in `extend.js`,
  `reflections.centre`; eine Ebene aus Nullen schaltet es ab). Dazu gibt Chrom von der Strasse nur zwei Drittel zurück und vom
  Himmel etwas mehr (`silverGrounded`). `m.chrome` und `m.stainless` nutzen es; Antenne, Aluminium und `chromeNose` nicht.
- Stufe „low" spiegelt auch (Würfel 128 px, jedes 6. Bild); ohne Verdeckungs-Durchgang bekommen die Automaterialien `NO_AO_PASS`.
- Auspuff: im Stand ein Hauch, beim Anfahren eine Wolke; Staubschleier hinter den Rädern ab 50 km/h (`src/game/effects.js`).
- Haubenkamera höher (`(0, 1.4, 0.72)`), Cockpitkamera weniger steil (Neigung 0.05).

### Pflanzen (Nebenauftrag B: `src/world/veg-cover.js`, `veg-trees.js`, `treegen.js`, `forest.js`)
- Bodendecker aus der Verdeckung genommen (`renderOrder = 1001`), Tontabelle `COVER_TONE`, Blattkarten mit gebrochenen Rändern,
  zwölf Baummodelle, Rinde mit Furchen, dunkle ferne Stämme im Wald, Hecken an Waldrändern, Geländenormalen.
- Von mir: **Stufe „low"** hat schütteren Bewuchs, dessen Füsse nicht mehr schwarz stehen (`uSparse`, `footSparse: 0.72`);
  **Stroh goldener** (`COVER_TONE.straw: [0.82, 0.71, 0.5]`): das Stoppelfeld las sich fast weiss (201/180/138), jetzt
  195/168/120 im Titel und 183/152/94 in der Fahrt (Zielbild Korn 170/143/105 fern, 144/119/75 nah).

### Strasse, Hof, Land (Nebenauftrag C: `roadmesh.js`, neu `roadwear.js` und `wires.js`, `farm.js`, `props-*.js`, `fields.js`, `ground.js`, `pebbles.js`, `terrain.js`)
- Abnutzung der Strasse (Flicken, Risse, Teerfugen, ausgefranster Rand), durchhängende Leitungsdrähte, verwitterte Zaunpfähle,
  Lattenzaun, Kilometerstein, Furchen der Äcker ohne Moiré, weniger und bessere Kiesel.

### Glühen hängt an der Belichtung (`src/render/pipeline.js`)
- Unter „Afternoon" lag ein gelblicher Schein um den besonnten Lack, und der Zierstreifen an der Flanke war fast überstrahlt.
  Grund: Die Schwelle, ab der etwas glüht, zählt im Licht der Szene (vor der Belichtung) und stand fest auf 2,2. „Afternoon"
  wird mit Belichtung 0,27 entwickelt (seine Sonne ist stark); dort lag gewöhnlicher besonnter Lack über der Schwelle.
- Jetzt: Schwelle = 2,2 × 0,78 / Belichtung, mindestens 2,2 (`BLOOM_THRESHOLD`, `BLOOM_EXPOSURE` = die Belichtung von „Fair",
  unter der die Schwelle eingestellt wurde). „Afternoon" 6,36; „Fair" unverändert 2,2 (Titel im Mittel 121/119/106 vorher wie
  nachher); „Veiled", „Clouded", „Evening" haben höhere Belichtung als „Fair" und bleiben deshalb ebenfalls bei 2,2.
- Die Schwelle wird beim Bau der Pipeline gesetzt; ein Himmelswechsel im Menü baut sie neu (`applyQuality`).

### Konsole beim ersten Laden (`src/render/pipeline.js`)
- Wer das Spiel zum ersten Mal lud (leerer Shader-Zwischenspeicher), sah eine Warnung: „X3595: gradient instruction used in a
  loop with varying iteration". Sie kam vom Shader der Umgebungsverdeckung (`AO_COMMON`/`AO_FRAGMENT`): er las die Tiefe in
  seiner Schleife mit `texture2D`. Jetzt `textureLod(…, 0.0)`; das Bild ist gleich (Kontrollbild `&debug=aoraw` im Mittel
  168,1 vorher wie nachher). Geprüft mit frischem Profil: sieben Ladevorgänge über alle Stufen und drei Himmel, keine Zeile.
- So findet man so etwas: `FRESH=1 PORT=9335 dev/compare/edge.sh` (leeres Profil), dann mit `CDP=http://127.0.0.1:9335 LOG=1`
  laden und in der Seite jedes Programm nach seinem Protokoll fragen:
  `game.renderer.info.programs.map(p => gl.getProgramInfoLog(p.program))` mit `gl = game.renderer.getContext()`.
  Ein Profil ist nach dem ersten Laden nicht mehr kalt: für jeden Versuch neu starten, die Profilordner danach löschen.

### Git und GitHub Pages
- Der Projektordner ist seit dem 23.12. ein Git-Repository: Zweig `master`, Gegenstelle `origin` =
  `git@github.com:ortic/coronet.git`. **Das Repository ist öffentlich.** Im Repository: `index.html`, `src/`, `assets/`,
  `vendor/`, `tools/`, `dev/`, `serve.mjs`, dieses Dokument: **alles**, was im Arbeitsordner liegt.
- Zuerst hielt ich Zielbild (`dev/reference/target.webp`), dein Foto (`dev/reference/car-photo.png`), das daraus gemachte
  Überlagerungsbild und `dev/wip/` zurück, weil ich Herkunft und Rechte der Bilder nicht kenne. Auf deinen Entscheid vom
  23.12. („alles auf github stellen") sind sie jetzt drin. Vorher nachgesehen: alle drei Bilder ganz angesehen, keine
  Metadaten (kein Aufnahmeort, kein Gerät, kein Name), das Kennzeichen im Foto ist nicht lesbar; in `dev/wip/` steht nichts
  Persönliches. `.gitignore` nennt nur noch, was Werkzeuge hinterlassen (`node_modules/`, `*.ppm`).
- In `dev/wip/`: die vier Schlussberichte der Nebenaufträge (`berichte-2026-12-23/`) und zwei Arbeitskopien des Automodells
  (`a1.json` ist gleich `assets/coronet.json`, `a2.json` ein Stand von 08:48 Uhr). Die Bilder, die die Berichte nennen
  (`a1/…`, `c/k25_road.png` und so weiter), lagen in einem Arbeitsordner ausserhalb des Projekts (6 GB) und sind nicht aufbewahrt.
- **GitHub Pages** ist eingeschaltet (Zweig `master`, Wurzelordner, mit leerer `.nojekyll`): https://ortic.github.io/coronet/
  baut nach jedem Push in etwa einer Minute neu. Dort kommt three.js vom CDN (wie im Artefakt). Geprüft: Titelbild und Fahrt
  laden von dort ohne Fehler. Stand prüfen: `gh api repos/ortic/coronet/pages/builds/latest`.
  **Nach jedem Push den Bau abwarten, bevor der nächste folgt:** zwei Pushes innert einer halben Minute liessen den Bau am
  23.12. zweimal sofort scheitern („Page build failed", Dauer 0); die Seite zeigte so lange den letzten gelungenen Stand.
  Neu anstossen: `gh api -X POST repos/ortic/coronet/pages/builds` (danach „built").
- Commits: englische Nachricht; committen und pushen nur, wenn du es verlangst (am 23.12. verlangt).
- Commits vom 23.12.: `d0912ed` (erster Stand), `10cfee7` (`.nojekyll` für die Seite), `9fb93ad` (Himmel „Afternoon"),
  `6856a19` (Verdeckungs-Shader ohne Warnung, `FRESH=1` in `edge.sh`), `9c38193` (Glühen hängt an der Belichtung), danach
  noch dieses Dokument (`54eb757`), zwei kleine Himmelswerkzeuge in `tools/` (`71793fb`, `98dbbd3`) und zuletzt die Option
  im Himmelswerkzeug, Bäume und Boden herauszurechnen (`72e5c18`, `79773bd`). Verlangt waren der Commit und die Seite; die
  Commits nach dem ersten habe ich nachgeschoben, damit Repository und Seite denselben Stand zeigen wie das Artefakt.
  Der letzte Commit des Tages bringt auf dein Verlangen („alles auf github stellen") das bis dahin Zurückgehaltene und
  drei Werkzeuge aus dem Werkzeugordner. In einer neuen Runde gilt wieder: erst auf Verlangen.

### Edge ohne Ton
- Die fensterlosen Edge-Instanzen spielten das Motorgeräusch ab. `dev/compare/edge.sh` startet sie jetzt mit `--mute-audio`;
  `node cmdline.mjs [port]` (im Werkzeugordner) zeigt, ob eine laufende Instanz stumm ist.

## Messwerte Zielbild gegen unser Titelbild (sRGB, Mittel über eine Fläche; Schlussstand, 2000×1125, „high")

| Stelle | Zielbild | wir | Bemerkung |
|---|---|---|---|
| ganzes Bild | 132/131/121 | 121/119/106 | Rest ist das Horizontband |
| obere 40 % | 172/182/186 | 151/158/157 | Himmel selbst passt (oberes Band 173/187/199 gegen 171/186/206), dunkel sind die bewaldeten Hügel |
| untere 60 % | 105/96/78 | 101/93/72 | passt |
| Asphalt nah, besonnt | 116/106/93 | 114/104/90 | passt, auch im Feinkontrast (15 gegen 19) |
| Asphalt im Schatten | 32/33/35 | 40/39/42 | passt fast |
| Flanke im Schatten | 140/130/84 | 135/123/66 | gleich hell, bei uns gesättigter; Foto in der Sonne 245/229/113 mit gleicher Sättigung wie wir |
| Grill | 48/46/42 | 51/51/47 | Foto 50/48/43 |
| Stossstange obere Fläche | 170–200 | 163/169/172 | |
| Stossstange untere Fläche | 98 → 64 nach unten | 100/98/91 | |
| Scheinwerfer oben / unten | Foto 93 / 165–175 | 56 / 150 | bewusst so belassen, siehe „Entschieden" |
| Stoppelfeld | 170/143/105 | 195/168/120 | Ton passt (B/R 0.61 gegen 0.62) |
| untere linke Zellen | | +42/+26 | im Zielbild liegt dort der lange Wagenschatten (tiefere Sonne) |

Titel unter „Afternoon" (anderes Licht, kein Vergleich mit dem Zielbild Stelle für Stelle): Flanke in der Sonne 234/219/145
(dein Foto 245/229/113), Haube 212/197/136 (Zielbild 227/212/176), Asphalt besonnt 116/104/84 (Zielbild 107/97/85), Asphalt im
Wagenschatten 54/50/43, Himmel oben 118/144/177, Gras besonnt 115/110/58 (Zielbild 126/113/64), ganzes Bild 118/118/105.
Bild: `dev/reference/renders/title-afternoon-2026-12-23.png`.

**Messregel:** Boxen nie blind setzen. `python3 -I dev/compare/gridcrop.py <bild> x0 y0 x1 y1 <aus.png> [raster] [vergrösserung]`
schreibt einen Ausschnitt mit beschriftetem Pixelraster; daraus die Box ablesen. Blind gesetzte Boxen und Schätzungen nach
Augenmass lagen an diesem Tag mehrmals daneben (einmal 165 geschätzt, 113 gemessen).

## Entschieden — nicht neu aufrollen (jeweils mit Grund)

- **Sonnenazimut „Fair" bleibt 247.** Versuche mit 140–215 beleuchten die sichtbare Flanke, 275–335 legen den Schatten auf die
  andere Bildseite und schneiden gegen das Zielbild schlechter ab (Summe der Zellabweichungen 571 bei 247, sonst 698–832).
  Die Sonne steht schon auf der Seite des Zielbilds; anders ist nur die **Höhe**: 48° im Himmelsfoto, rund 30° im Zielbild.
  Die Höhe gibt das Himmelsfoto vor (Wolken und Sonnenfleck sind darin). „Veiled" ist dasselbe Panorama-Set bei 38°, „Evening" 12,8°.
  Versuch: „Evening" mit `&sun=247` hat die Schattengeometrie des Zielbilds (langer Schatten bis ins Bankett), aber einen weissen
  Himmel mit der Sonne im Bild.
- **„Fair" bleibt die Vorgabe, „Afternoon" ist ein zusätzlicher Himmel.** Unter den 59 „puresky"-Aufnahmen von Poly Haven
  gibt es keine mit tiefer Sonne **und** Quellwolkenfeld wie im Zielbild (angesehen: `rustig_koppie` 28° mit wenigen Wölkchen,
  `qwantani` ~28° klar, `autumn_field` ~29° mit Schleiern, `drakensberg_solitary_mountain` ~33° klar, `qwantani_afternoon` ~40°
  klar, `qwantani_late_afternoon` ~20° dunstig, `sunflowers` ~46° voller Quellwolken, `kloppenheim_05` Sonne fast im Zenit,
  `kloofendal_28d_misty` und `aristea_wreck` bedeckt). `rustig_koppie` als „Fair" im Gegenlicht (Azimut 247) gab zwar den
  langen Schatten, aber einen doppelt so langen wie im Zielbild, eine dunkle olivgrüne Flanke (103/99/52 gegen 140/130/84) und
  einen fast leeren Himmel: schlechter als der jetzige „Fair". Von der Seite beleuchtet (Azimut 97) ist er dagegen ein
  stimmiger eigener Himmel.
- **Poly Havens reine Himmel („puresky") sind ausgeschöpft.** Von den 59 sind 12 in voller Grösse und 24 als Vorschau
  angesehen; die übrigen 23 scheiden nach ihren eigenen Angaben aus (Nacht, bedeckt, Nebel, wolkenlos oder Sonne am
  Horizont). Am nächsten kämen `table_mountain_1` und `_2` (Wolkenmassen, harte Schatten), aber ihre Sonne steht nur etwa
  10–16° hoch. Nicht nochmals durchsehen; weiter geht es mit gewöhnlichen Panoramen (Schwäche 1). Von diesen sind die 63
  durchgesehen, die als Morgen oder Nachmittag, teils bewölkt, mit offenem Himmel und mittlerem oder hohem Kontrast
  verzeichnet sind; die brauchbaren stehen unter Schwäche 1.
- **„Afternoon" bekommt keine geliehenen Wolken (`more`).** Die wenigen Wolken dieses Fotos stehen im hellen Hof der Sonne;
  `lend` holt deshalb den Hof mit und setzt einen weissen Fleck ins Blau.
- **`fill` bei „Afternoon" nicht wärmer machen:** mit `[8.0, 6.3, 4.7]` wird der Schatten auf dem Asphalt braun (62/54/43).
- **Dunst „Fair" bleibt 0.00018.** Gemessen hat das Zielbild auf mittlere Entfernung kaum Dunst. Mit 0.00028 tritt der ferne
  Rücken schön zurück, die mittlere Entfernung wird aber milchig; 0.0004 löst ihn auf.
- **Kein Schattenbaum am Bankett** für das fehlende Schattenband: er stünde mitten im Bild.
- **Horizontband:** die bewaldeten Hügel rund ums Tal sind Absicht (sie schliessen den Horizont, `makeTerrainFunction` in
  `src/world/layout.js`, „wooded hills all around"); das Zielbild hat flache offene Weidehügel. Das ist Bau der Welt, kein Farbwert.
- **Scheinwerfer:** obere Hälfte nach dem Mittelwert des Fotos aufzuhellen (56 → 81) sah flach und milchig aus; die dunklere
  Fassung liest sich als hohle Schale. Zurückgenommen.
- **Lack:** Grundfarbe nach dem Foto (Vorrang), nicht nach dem blasseren Zielbild.
- **Glanz der Stossstange hängt nicht an der Rauheit** (three.js hat eine Untergrenze von 0.0525; vier Werte sahen gleich aus).
  Der Würfel enthält den Schatten des Autos (nachgesehen mit `cubeface.mjs`); der Schatten endet bei 48° Sonne 0,4 m vor der Stossstange.
- **Striche auf dem Windlauf bei „low"** sind dünne Linien ohne Mehrfachabtastung, nicht der Schatten der Wischer (geprüft).
- **Fahrer in der Cockpit-Ansicht ausgeblendet** (seine Arme wären im Weg; starre Hände an einem drehenden Lenkrad sähen falsch aus).
- **Anzeigen des Zielbilds** (Tacho-Bogen, Minikarte, XP) ahmen ein bekanntes Rennspiel nach und werden nicht kopiert.

## Bekannte Schwächen, nach Sichtbarkeit (= nächste Schritte)

1. **Licht unter „Fair":** Sonne 48° statt rund 30° hoch: kürzere Schatten, weniger warmes Streiflicht, kein Schattenband
   auf dem Bankett. Unter Poly Havens **reinen** Himmeln („puresky", 59 Stück) gibt es keinen mit tiefer Sonne **und**
   Quellwolken: alle sind durchgesehen (siehe „Entschieden"). **Nächster Schritt: ein gewöhnliches Panorama nehmen und
   Bäume und Boden herausrechnen.** Drei Kandidaten sind gefunden und vermessen (Sonnenhöhe mit `tools/sky-sun.mjs` aus
   der 1k-Fassung; Schattenlänge = Höhe × Faktor; das Zielbild hat rund 1,7, „Fair" 0,9, „Afternoon" 1,9):
   - `yellow_field`: Sonne **30,0°** (Faktor 1,7, wie das Zielbild), grosse weiche Wolkenmassen mit Blau dazwischen. Aber
     die Sonne steht am Rand einer Wolke und ist verschleiert: Sonnenlicht 2,45 gegen Himmelslicht 1,67 (Verhältnis 1,5;
     „Fair" hat 2,9, „Veiled" 1,9): die Schatten würden weich und hell. Bäume ringsum bis etwa 23°.
   - `dry_orchard_meadow`: Sonne 22,6° (Faktor 2,4), Blau mit einer schönen Gruppe weisser Quellwolken; heller, milchiger
     Hof um die Sonne: 5,16 gegen 2,65 (Verhältnis 1,9). Obstbäume bis 33°, unter der Sonne bis etwa 17°.
   - `belfast_farmhouse`: Sonne 21,6° (Faktor 2,5), tiefblau mit wenigen kleinen Quellwolken, **harte Sonne**: 10,0 gegen
     0,74 (Verhältnis 13,6; „Afternoon" hat 23,5). Ein grosser Baum verdeckt einen rund 70° breiten Sektor bis 56° hinauf.
   **Das Herausrechnen ist als Option angelegt** (`tools/lib/horizon.mjs`): `node tools/build-sky.mjs <bild.hdr> <name>
   <wolkenschatten> <grad>`; der letzte Wert sagt, wie hoch Bäume und Häuser höchstens ragen. Ansehen, was der Schritt
   aus einem Bild macht: `node tools/sky-look.mjs <bild.hdr> <aus.ppm> 1.6 <grad>`. Probebau, ohne `assets/` anzufassen:
   `SKY_OUT=<ordner>` davor. Ohne den Wert baut das Werkzeug wie bisher (geprüft: „Afternoon" neu gebaut ergibt dieselben
   Dateien). Der Schritt geht je Bildspalte von oben bis zum ersten Pixel, das kein Himmel ist (dunkler als jeder Himmel;
   oder dunkler **und** weniger blau als der Himmel darüber; oder grün; oder braun und dunkler), glättet die Kante und füllt
   darunter mit der Himmelsfarbe an der Kante, die zum Horizont hin in das Mittel der weiteren Umgebung übergeht. Erprobt
   an den drei Kandidaten (1k) und als Probebau an `yellow_field` und `dry_orchard_meadow` (4k): die Bäume sind weg, der
   Himmel läuft glatt zum Horizont. **Noch zu tun an dem Schritt:** (a) bei voller Auflösung bleiben Büschel von Astspitzen
   als dunkle Flecken stehen, 2–5° breit, knapp über der Kante und meist vor grauer oder weisser Wolke (dort sind sie weder
   viel dunkler noch weniger blau als der Hintergrund, die Kantenregeln greifen nicht). Versucht und wieder verworfen: ein
   Nachputzen, das jedes Pixel mit seiner Zeile links und rechts vergleicht (±1,5° vor dem Füllen, ±5° nach dem Füllen):
   es nimmt nur einen Teil weg. Besserer Ansatz: senkrecht vergleichen – nach dem ersten Füllen gilt in den 8° über der
   Kante alles als Baum, was dunkler ist als der Himmel direkt darüber **und** als die Füllung darunter; die Kante dieser
   Spalte dann darüber legen und neu füllen;
   (b) wo die Kante dicht unter der Sonne verläuft (`dry_orchard_meadow`), läuft der Hof der Sonne als gerade helle
   Säule bis zum Horizont (schöner: mit dem Abstand zur Sonne abklingen lassen); (c) Wolken, die von der Kante angeschnitten sind, hängen als weiche Schleier herab
   (`belfast_farmhouse` links). Unsere Welt deckt selbst nur die untersten paar Grad ab; der Streifen darüber bis zur
   Kante bleibt also wolkenlos. Danach einen Himmel abstimmen wie „Afternoon" (Reihenfolge unter „Himmel abstimmen").
   Welchen: `belfast_farmhouse` für harte Schatten bei tiefer Sonne, `dry_orchard_meadow` für die schöneren Wolken;
   `yellow_field` hat die Sonnenhöhe des Zielbilds, aber verschleiertes Licht. Aufwand: ein bis zwei Stunden.
   **Vorher prüfen:** Mit „Afternoon" (28°) im Gegenlicht war der Schatten schon etwa doppelt so lang wie im Zielbild
   (siehe „Entschieden"); die Kandidaten mit 22° werfen noch längere. Also zuerst mit `&sky=afternoon&sun=<azimut>` am
   Titel ausmessen, welche Schattenlänge wirklich passt, und erst dann einen der Himmel abstimmen. Keiner der drei ist
   ein sicherer Ersatz für „Fair"; sie wären zunächst weitere wählbare Himmel.
   Zu tief stehen `dry_meadow` (17,4°), `oberer_kuhberg` (11,4°), `museumplein` (7,9°). Quellwolkenfelder mit hoher Sonne
   wie „Fair" haben `air_museum_playground`, `ludwikowice_farmland`, `quarry_03`, `derelict_airfield_01` (kein Gewinn).
   Der andere Weg, die Wolken von „Fair" in einen tieferen Himmel zu setzen, bleibt heikel: Wolken sind nach der
   Sonnenhöhe beleuchtet.
   Unter „Afternoon": im Schatten bleibt der Lack leicht oliv (kühles Himmelslicht auf Gelb, dazu das gespiegelte Blau); der
   Himmel ist in Blickrichtung weg von der Sonne wolkenlos; gegen die Sonne wirkt das Bild überstrahlt (weisser Himmel um
   die Sonne, blasse Wiese). Gemessen in derselben Fahransicht (`&warp=60`) gegen „Fair" mit gleicher Sonnenrichtung
   (`&sun=97`): Wiese 177/173/139 gegen 144/146/102, ferner Rücken 180/191/189 gegen 163/169/165. Das ist der Glanz des
   Grases unter dem sehr hellen Himmel um die tiefe Sonne, kein Dunst (die Wiese ist nah). Belassen: es liest sich wie
   ein Foto im Gegenlicht; wer es zähmen will, setzt am Glanz des Bewuchses an, nicht an `haze`.
2. **Horizont rechts im Titel:** Hain mit kahlen Stämmen und bewaldeter Rücken statt offener Hügel (`WOODS` und der Ring in `layout.js`).
3. **Bäume:** Kronen aus grossen Büscheln, wenig Licht-Schatten-Modellierung in den Kronen, ferne Fichten heller als nahe.
4. **Auto:** Scheinwerfer ohne Struktur im Glas (das Foto zeigt Flecken und eine scharfe Horizontlinie); Flanke im Gegenlicht
   flach; DODGE-Buchstaben aus der Haubenkamera nur Punkte; Grill am Abend dunkel; bei „low" Striche an Haubenkante und
   Windlauf, Antenne gestrichelt, Lücken an den Lampenringen.
5. **Fahrer:** Gesicht aus der Nähe einfach; keine Hände am Lenkrad in der Cockpit-Ansicht.
6. **Wiese und Weide** aus Standhöhe schlicht; Büsche und Hecken bei „low" blasser; Äcker ab 40 m ohne Furchen.
7. **Kiesel** aus nächster Nähe kantig, bei „low" keine. Salat und Kohl im Garten sind aus der Nähe flache Karten.
8. **Scheunenrampe** ist für die Kollision eine Wand.
9. **Ladegewicht:** 41 MB im Ordner (davon `assets/coronet.json` 7,2 MB als JSON, `assets/ground/asphalt_s.jpg` 2,9 MB).
   Gemessen auf der öffentlichen Seite: ein erster Besuch holt 121 Dateien, 32,7 MB bei „high" und 31,9 MB bei „low" (die
   Stufen laden also fast dasselbe), in 12 s an dieser Leitung; `coronet.json` kommt gepackt mit 3,0 MB an.
10. Das Land rechnet den Schattenfilter auf jedem Pixel (Leistung, Hinweis von B).

## Artefakt auf claude.ai

- https://claude.ai/artifact/UqcgZsAY1J9Pc8DxDSgAyG (Slug `e1706f48-ed4c-4e1d-a7d9-1980288cfbeb`), **privat**, Stand 23.12.,
  Version `1798037464-3ee8`, 139 eigene Dateien.
- Aktualisieren: `get_artifact` (Version holen), `list_files`, dann `publish_files` im Patch-Modus: `index.html`, `src/**`,
  `assets/**`; **nie** `vendor/`, `dev/`, `tools/`, auch nicht dieses Dokument. Für alles auf einmal fünf Pakete
  (Hof-Bilder, Boden, Himmel, Pflanzen + CREDITS, zuletzt Seite + Code + `coronet.json`), damit die Seite erst mit dem letzten
  Paket auf den neuen Code wechselt. `node dev/compare/publist.mjs <projekt> <max MiB> <zielordner>` listet alles auf.
  Für kleine Änderungen nur die geänderten Dateien: `sha256sum index.html $(find src assets -type f | sort)` gegen die Liste
  von `list_files` halten.
- Jedes Bild, das nicht von unserem Code gezeichnet ist, muss vorher ganz angesehen sein: `dev/compare/viewed.sha256`
  (83 Einträge = alle Dateien in `assets/` ausser `CREDITS.md` und `coronet.json`; prüfen mit
  `sha256sum -c dev/compare/viewed.sha256`). Am 23.12. kamen die drei Bilder von „Afternoon" dazu (alle ganz angesehen).
- Vor dem Hochladen nach privaten Angaben suchen (Name, Pfade): am 23.12. keine Treffer in `index.html`, `src/`, `assets/`.
- `assets/CREDITS.md` ist vollständig (nur Poly Haven, CC0). Am 23.12. kam `rustig_koppie_puresky` dazu („Afternoon").

## Arbeitsweise und Werkzeuge

- **Spiel lokal:** `node serve.mjs 8137` im Projektordner (sendet `Cache-Control: no-store`), dann http://localhost:8137.
  Nützlich: `?quality=low|medium|high|ultra`, `&clean` (ohne Oberfläche), `&sky=fair|afternoon|veiled|clouded|evening`, `&sun=<azimut>`,
  `&autostart&demo=1&warp=<s>&cam=chase|cockpit|hood|far`, `&view=x,y,z,tx,ty,tz[,fov]` (**Weltachsen relativ zum Auto**; am Start
  fährt das Auto nach Welt −z, seine rechte Seite ist Welt +x), `&con=`, `&exp=`, `&ao=0|half|full`, `&bloom=0`, `&lens=0`, `&aa=0`,
  `&debug=ao|aoraw`, `&skip=…`, `&cdn` (three.js vom CDN wie im Artefakt). In der Seite: `window.__ready`, `window.__frames`,
  `window.game` (world, vehicle, car, cameras, audio, settings, stats, renderer, `pipeline`, `reflections`, state, start, applyQuality, hud).
- **Edge ohne Fenster:** `dev/compare/edge.sh` (Port 9333, eigenes Profil `claude-sunday-drive-edge` im Windows-Temp-Ordner,
  **stumm**), `edge.sh stop`; für Geschwindigkeitsmessungen `edge.sh bench` (Port 9334, Profil `…-bench`, ohne
  Bildratenbremse, 1920×1080), `edge.sh bench stop`; `FRESH=1 PORT=9335 edge.sh` für eines mit leerem Profil (siehe „Konsole
  beim ersten Laden"). Alle Aufrufe sind am 23.12. erprobt. Braucht WSLs gespiegeltes Netz. Grafikkarte: NVIDIA RTX. Sichtbares Fenster für dich:
  `cd /mnt/c && cmd.exe /c start "" msedge "http://localhost:8137/?quality=high"`.
- **Werkzeugordner:** Die Browser-Skripte brauchen `playwright-core`; das liegt nur in einem Arbeitsordner ausserhalb des Projekts
  (zuletzt im Scratchpad der Sitzung, der beim Aufräumen verschwindet). Neu anlegen: leerer Ordner, `npm i playwright-core@1.66.1`,
  dann `dev/compare/*.mjs`, `dev/compare/*.py` und `dev/tests/*.mjs` hineinkopieren und **dort** starten.
  Die Node-Tests dagegen **im Projekt** starten (`node dev/tests/simtest.mjs all`), sonst finden sie das mitgelieferte three.js nicht.
- **Bilder:** `W=2000 H=1125 LOG=1 node shot.mjs --set <ordner> name=adresse …` (`WAIT=`, `EVAL="…{name}…"` für Versuche zur
  Laufzeit, `WAIT2=`); `seq.mjs <ordner> <präfix> <adresse>` (Bildfolge), `launch.mjs` (Anfahren), `smoke.mjs` (Rauch und Staub),
  `early.mjs` (Ladebildschirm), `touchshot.mjs` (Handy quer und hoch, vier Bilder), `cubeface.mjs <adresse> <präfix>` (die sechs
  Seiten des Spiegelwürfels), `ev.mjs <adresse> <ausdruck>`, `chunk.mjs <three.module.js> <name>` (ein Shader-Baustein von three.js).
- **Seit dem 23.12. auch im Projekt** (vorher nur im Werkzeugordner): `dev/compare/lowsun.py <titel.png>` (Tabelle Zielbild
  gegen einen Titel unter tiefer Sonne im Gegenlicht, `&sky=afternoon&sun=247`), `dev/compare/b_toggle.mjs` (was Land,
  Bewuchs und Wald je kosten: schaltet sie in einer Seite ein und aus), `dev/compare/cdptest.mjs` (mit welcher Grafikkarte
  der Browser zeichnet).
- **Messen:** `gridcrop.py` (siehe Messregel), `box.py name=x0,y0,x1,y1 … -- <bild> …` (Mittelwerte von Boxen in mehreren
  Bildern nebeneinander), `regions.py`, `cmp.py`, `match.mjs`, `skystat.py`; Python immer `python3 -I` (Pillow ja, numpy nein).
- **Himmel abstimmen:** die Werte stehen in `SKIES` (`src/world/sky.js`); nach jeder Änderung Titel rendern und mit `box.py`
  messen (rund 15 s je Versuch). Reihenfolge, die sich bewährt hat: Sonnenrichtung mit `&sun=` durchprobieren, dann Belichtung
  am besonnten Asphalt, `fill` am Schatten (Strasse im Wald, Wagenschatten), `gain` am Himmel, zuletzt Fahransichten im Wald.
- **Himmel suchen:** `node tools/sky-sun.mjs <bild.hdr> …` nennt Sonnenhöhe und Helligkeit (die 1k-Fassung genügt:
  `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/<id>_1k.hdr`, je rund 1,6 MB); `node tools/sky-look.mjs <bild.hdr>
  <aus.ppm>` macht daraus ein Bild des Himmels bis 14° unter den Horizont (zeigt Wolkenart und wie hoch Bäume ragen).
  Die Liste aller Panoramen mit Tageszeit, Wetter und Beschreibung: `https://api.polyhaven.com/assets?t=hdris`.
  Vorschaubilder: `https://cdn.polyhaven.com/asset_img/thumbs/<id>.png?width=640&height=320&format=webp` (ganzes Panorama
  und vier Kugeln; deren Schatten verraten die Sonnenhöhe). Abrufen mit `curl -A curl/8`, Heruntergeladenes in einen
  eigenen Ordner ausserhalb des Projekts, mit `python3 -I` lesen.
- **Geschwindigkeit:** `bench2.mjs` (viele kurze Fenster: bestes, mittleres, schlechtestes; `WINDOWS=`, `MS=`), `ab.mjs` (zwei
  Adressen im Wechsel). Dein sichtbares Edge-Fenster rendert mit und drückt die Werte.
- **Fehler suchen:** `loadloop.mjs <mal> <adresse…>` lädt wiederholt und meldet jede Fehlerzeile.
- **Neu bauen:** Auto `node tools/build-car.mjs` (2 s); Himmel `tools/build-sky.mjs`; Boden `dev/compare/fetchground.sh` und
  `tools/build-ground.py`; Hof `tools/farm/build.sh`; Pflanzen `tools/veg/`. `tools/veg/pending/round2_trees_backlight.py` ist
  verbraucht und kann weg.
- **Uhr:** für Zeitbudgets immer `date +%H:%M` fragen; Schätzungen lagen durchweg zu spät.
- **Eigene Materialerweiterungen:** `extendMaterial(material, ext, key)` in `src/render/extend.js` mit den Haken `uniforms`,
  `vertexPars/-Main/-Normal`, `fragmentPars/-Color/-Normal/-Surface/-Material/-Light` und neu `fragmentEnv` (nach `reflectVec`
  im Baustein `envmap_physical_pars_fragment`).

## Kennwerte zum Nachschlagen

- `QUALITY` in `src/main.js`: low 1280×720 ohne Mehrfachabtastung, ohne Glühen und Verdeckung, Gras 0.3, Würfel 128 px;
  medium 1600×900, 2 Abtastungen, Verdeckung halb, Würfel 256; high Verhältnis 1.5 bis 2200×1240, 4 Abtastungen, Würfel 512,
  drei Schattenkarten (14/80/560 m); ultra Verhältnis 2 bis 2880×1620, Würfel 1024, Schattenkarten 4096.
  Vorgabe: „high" am Rechner, „medium" auf Touch-Geräten; wer nichts gewählt hat, wird beim Fahren bei schwacher Bildrate zurückgestuft.
- `SKIES` in `src/world/sky.js`: fair (Azimut 247, Belichtung 0.78, Dunst 0.00018), afternoon (97, 0.27, 0.00018, `gain` 2.9,
  `veil` 0.4), veiled (64, 0.88, 0.0005), clouded (60, 0.84, 0.00036), evening (77, 0.98, 0.00045).
- Pipeline: 4-fach MSAA in HDR mit Tiefentextur → Verdeckung (liest die frühe Tiefenkopie) → Glühen → „finish" (Farbsäume,
  Bewegungsunschärfe, Verdeckung einrechnen, Tonkurve, Vignette) → „print" (Kantenglättung, Schärfe, Korn).
- Eigene Sonnenschatten in Stufen (`src/render/shadows.js`). Spiegelwürfel des Autos: `src/game/reflections.js` (eine Seite pro
  Bild, Auto, Gras, Partikel und Kontaktschatten ausgeblendet; die Schattenkarten der Hauptansicht werden mitbenutzt).
- Grasbüschel im Titelvordergrund: `uTongue` in `veg-cover.js` (2,55 m rechts, 3,1 m vor dem Auto, Radius 2,4 m).

## Leistung (1920×1080, Edge ohne Bildratenbremse, Nebenaufträge beendet; bestes / mittleres / schlechtestes Fenster)

| Ansicht | Bilder pro Sekunde |
|---|---|
| „high" Titel | 124 / 112 / 95 (626 Zeichenaufrufe, 3,36 Mio. Dreiecke) |
| „high" Verfolger | 113 / 96 / 77 |
| „ultra" Verfolger | 81 / 73 / 62 |
| „medium" Verfolger | 208 / 167 / 138 |
| „low" Verfolger | 523 / 426 / 342 |

Nachmessung am Endstand um 12:00 Uhr (gleiche Ansichten): „high" Titel 127 / 121 / 93, „high" Verfolger 110 / 95 / 81,
„ultra" Verfolger 87 / 74 / 63, „medium" Verfolger 188 / 156 / 130, „low" Verfolger 494 / 415 / 325; unter „Afternoon"
Titel 111 / 96 / 90, Verfolger 120 / 108 / 82. Also unverändert. (Ein erster Durchlauf zeigte bei zwei Ansichten die
halbe Bildrate; die Wiederholung nicht: Die Grafikkarte war kurz anderweitig belastet. Bei Ausreissern zuerst wiederholen;
`/usr/lib/wsl/lib/nvidia-smi` zeigt die Auslastung.)

## Tests und Sollwerte (alle am 23.12. um 10:40 bestanden; nach dem neuen Himmel um 11:30 die Lade- und Sichtprüfungen erneut; am Endstand um 12:00 alles wiederholt)

- `node dev/tests/simtest.mjs all`: 0–100 km/h 7,70 s mit Fahrhilfen (8,25 s ohne), Bremsen aus 117 km/h in 47,8 m (58,9 m ohne),
  **Runde 165,1 s bei 0 Bildern neben dem Asphalt**, Spitze 201,9 km/h, Querbeschleunigung 0,83 g. (Die Runde mit 0,68 g
  Kurvenfahrt verlässt absichtlich die Strasse: 187,6 s, 2012 Bilder daneben.)
- `hittest.mjs`: fünf Aufprallfälle, alle bleiben aufrecht. `parktest.mjs`: steht in P bei 0 km/h.
  `keytest.mjs`: gemächlich 188,4 s (13 Bilder daneben), zügig 169,4 s (0), ohne Fahrhilfen „lap not finished" (so gewollt).
- Im Werkzeugordner: `playtest.mjs`, `playtest2.mjs` (ohne Fehler; Durchdrehen ohne Fahrhilfen endet am Zaun in einer
  Staubwolke, Zurücksetzen stellt das Auto wieder hin), `touchshot.mjs` (ohne Fehler), `loadloop.mjs 2` über low, medium, high,
  ultra, high+evening, medium+clouded, high+veiled: 14 Ladevorgänge, 0 Fehler. `&cdn` lädt.
- Nach dem neuen Himmel: `loadloop.mjs 1` über afternoon auf low, medium, high, ultra und mit `&cdn`, dazu fair, veiled,
  clouded, evening: 9 Ladevorgänge, 0 Fehler; `touchshot.mjs` ohne Fehler; Umschalten im Menü zur Laufzeit geprüft
  (Auswahl „Afternoon" → `game.world.skyName === 'afternoon'`, Belichtung 0.27, in den Einstellungen gespeichert); der Titel
  unter „Fair" ist unverändert (Mittel 121/119/106 wie zuvor); `node --check` über alle 53 Dateien in `src/`.
- **Endstand um 12:00 Uhr** (nach den beiden Korrekturen in `pipeline.js`): `simtest.mjs all`, `hittest.mjs`, `parktest.mjs`,
  `keytest.mjs` mit genau den Zahlen oben; `loadloop.mjs 2` über low, medium, high, ultra, high+evening, medium+clouded,
  high+veiled, high+afternoon, low+afternoon und high mit `&cdn`: 20 Ladevorgänge, 0 Fehler; `touchshot.mjs`, `playtest.mjs`,
  `playtest2.mjs`: „errors: none"; Umschalten des Himmels im Menü: Glüh-Schwelle 2,2 → 6,36 → 2,2 → 2,2 (Fair, Afternoon,
  Evening, Fair); frisches Browserprofil: sieben Ladevorgänge ohne eine Konsolenzeile; öffentliche Seite (gebaut aus
  `9c38193`): Titel unter „Fair" mit Menü, Titel und Fahrt unter „Afternoon" ohne Konsolenzeilen, liefert die korrigierte
  `pipeline.js`.

## Was gilt

- Antworten auf Deutsch. Ziel ist Treue zum fotografierten Auto und fotografisches Licht.
- Nur Poly Haven (CC0) als fremdes Material, alles in `assets/CREDITS.md` nennen.
- Keine Nachbildung eines bestehenden Spiels: das HUD des Zielbilds wird nicht übernommen.
- Git: committen und pushen nur auf Verlangen. Das Repository und die GitHub-Seite sind öffentlich, das Artefakt bleibt privat.
  Im Repository liegt alles, auch die Vorlagenbilder (dein Entscheid vom 23.12.).
- In dieses Dokument gehört nichts Persönliches (Namen, lokale Pfade mit Benutzernamen): es liegt im öffentlichen Repository.
- Nicht geprüft werden kann von hier: das Verhalten innerhalb von claude.ai selbst (geprüft ist das Laden mit `&cdn`).

## Wenn es weitergeht

Das Projekt ruht. Zum Wiedereinstieg: dieses Dokument lesen, `node serve.mjs 8137` starten, `dev/compare/edge.sh` für die
fensterlosen Browser (stumm), dann einen Werkzeugordner ausserhalb des Projekts anlegen (siehe „Arbeitsweise und Werkzeuge":
`npm i playwright-core@1.66.1`, die Skripte aus `dev/compare/` und `dev/tests/` hineinkopieren). Beim Aufhören am 23.12.
waren die fensterlosen Browser beendet und ihre Profilordner im Windows-Temp-Ordner gelöscht (`edge.sh` legt sie neu an);
der lokale Server lief noch für dein Edge-Fenster und endet mit der Sitzung. Der Werkzeugordner jener Sitzung ist geräumt.
Der nächste Schritt steht unter „Bekannte Schwächen", Punkt 1.
