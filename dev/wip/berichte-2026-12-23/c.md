## C — road, ground, roadside, fields, farm
05:41 started; reading roadmesh.js / ground.js / pebbles.js / props-road.js; baseline crops next.

06:19 C: done so far (all loading without errors at quality=high, title 571 calls / 2.91 M tris before the hills, 392 / 2.63 M now):
- src/world/roadwear.js (new): damage texture drawn at load (cracks, sealed cracks, repairs, net cracks as distances; 512x2048, half on weak machines); dev/wear.html shows it.
- src/world/roadmesh.js: asphalt shader rewritten: drawn cracks instead of noise isolines, repairs with tar joints, single stones of the mix (procedural, near field only), view-angle darkening (near darker than far), wider chipped edge line, crumbling edge, shoulder of earth with procedural chippings, grass boundary moved out to where B's plants stand. Calibrated after the sun moved to 247: near asphalt 108/98/85, mid 126/118/107, far 135/125/112, line 193/183/167, shoulder 130/106/82 (c/w7_title.png).
- src/world/pebbles.js: more middle-sized stones, crumbs of asphalt at the edge, cheaper shapes (20 faces up to 6 cm).
- src/world/fields.js: stubble colour [132,112,56] (was [176,148,88]); hill fields outside the circuit lie in strips of different crops (f.strip; f.edge unchanged so B's hedges and the random sequence of the trees stay as they were).
- src/world/layout.js: rolling foothills outside the circuit (from 130 m off the road's control polygon, full at 780 m; road heights verified unchanged to the last digit, nearest changed point beyond the road's query reach). Title picture: c/h3_title.png.
In progress: title foreground composition (patch/cracks), then fences/poles, farm, tests at all qualities.
FOR MAIN: (1) grass shadows on the shoulder are black needles (B/shadow softness). (2) stubble plants on rows are mixed towards vec3(1.25) in veg-cover.js: that paleness is B's, my ground colour only does part. (3) B's tree layout depends on fields.at().edge through a shared random stream: any change of field borders moves all roadside trees (found out the hard way; kept edge unchanged).

06:44 C: final title view (camera 0.92 m, fov 50) worked through from close by; all loads without errors at high, low/medium/ultra checked at 06:30 (re-check follows).
- roadmesh.js: mix stones finer and denser (2 cm cells) plus sparse single larger stones; edge line chipped on each edge by itself (no more "beads"), cracks thinner (0.5-3 cm), crack distance corrected for the texture's resolution (cracks no longer vanish at quality=low); crumbling zone only the last 19 cm before the edge; shoulder: grit with a sunny and a shaded side, fewer pale dots; repair patch darker and with texture; net cracks moved behind the car (the foreground had too much damage at once).
- pebbles.js: 120 stones per metre of road within 24 m (was 56 within 34 m: same triangle count, twice as many near the camera), flatter, paler limestone tones.
- fields.js: stubble colour stays [132,112,56]: far view measures 167/140/84 and 163/134/85 (target 161/133/86). In the title view the right-hand field measures 183/156/109: that is the pale straw of B's plant rows seen at a flat angle, not the ground colour.
- Measured in the final title view (c/w18_title.png, target in brackets): near asphalt 103/94/82 (108/99/88; target picture itself 101/92/81), far asphalt 133/123/110 (139/128/115), edge line 198/188/174 (197/184/168), shoulder 132/111/81 (124/102/75), car shadow 34/30/29 (43/44/45: main's light), hills 149/144/127 (150/151/143).
- node dev/tests/simtest.mjs all: 0-100 7.70 s, lap 165.2 s, top speed 201.9 km/h; same numbers with my hills switched off (so the 165.2 instead of 165.4 is not from the terrain); hittest: all five cases run through.
- Title at high: 416-587 calls / 2.83-3.15 M tris (varies with B's work; baseline 597 / 3.07 M); low: 280 calls / 1.52 M.
In progress: bales in the title view, farm yard, far-view check of crack density.
FOR MAIN: (4) the car's shadow in the title view ends about on the asphalt's edge, so the strip outside the white line and the first pebbles lie in it and look black-brown; asphalt in shadow measures 34/30/29 against the target's 43/44/45 (shadow colour is yours). (5) stubble near the camera is bright because of the plants' rows (veg-cover.js mixes rows 40 % towards 1.25); if the field at the right should come down to the target's 161/133/86, that factor is the lever.

07:10 C: since 06:44 (all seven of my changed modules pass node --check; simtest and hittest rerun just now, see the numbers in the report):
- Main's two points done: the crack over the white edge line is thin, grey and broken where it crosses paint (c/w23_ll.png); repair patches are sawn rectangles with rounded corners, asphalt-textured, with a hand-poured tar joint that the chase camera sees (c/w22_sheet.png, c/p3_sheet.png, c/r1_sheet.png).
- Bales: two moved into the title's right-hand field; a rail fence along the meadow's border behind that stubble strip (the target's far fence line), c/g1_sheet.png.
- Fence wires thicker and rust-dark so they read from the road (c/p3_sheet.png).
- Farmyard (ground.js): two driven ways with wheel ruts (road - fountain - barn ramp, and round the house to the shed), worn and damp patches, weeds in the corners (c/f3_sheet.png, c/r1_sheet.png).
- Checked: title at all 4 qualities x 4 skies loads without page errors (c/m_*_title.png, sheet c/m_sheet.png); chase under the 4 skies c/n_sheet.png; lap tour c/t1_sheet.png, c/t1_sheet2.png.
- Measured after your new shade/fill (c/m_high_fair_title.png): near asphalt 109/102/95 (target 108/99/88), far 139/131/122 (139/128/115), line 207/199/188 (197/184/168), shoulder 140/122/99 (124/102/75), shadow 41/41/47 (43/44/45), hills 152/147/129. Everything of mine got about 6 % lighter and bluer with that change; I will re-measure near the end and trim my albedos only then (tell me if the look is final earlier).
FOR MAIN: (6) the bush that now stands at the fence in the title's right-hand field (in front of the stubble and my bales) is B's (appeared with forest.js 07:04; I checked it is there without my new fence too).

## 07:28 C
- Done since 07:10: tar joint round repair patches now matt and dark (no pale "chalk" ring: it was the sky mirrored in the smooth joint); wires of fences and poles moved out of the tube meshes into one ribbon mesh of their own (new src/world/wires.js, wired in farm.js/props-road.js): never narrower than ~1.3 px on screen, opacity falls instead, so they stay continuous lines at quality=low (c/k4_wires.png); albedos trimmed to the final light: title fair near asphalt 107/97/87 (108/99/88), far 139/127/112 (139/128/115), right of car 142/132/116 (was 153; target 120/108/95), line 203/190/174, shoulder 128/105/77, shadow 39/38/41; view-angle curve of the asphalt reaches further out (road darker to ~10 m, as in the target); low sun from behind now lights the road more (rough-surface back-scatter on the direct light, evening title).
- In progress: wire check at low/medium, bales, farm from near and from the road, then 4x4 quality/sky reload, simtest, hittest.
- FOR MAIN: wires.js draws with transparency (depthWrite off, renderOrder -1, alpha channel left untouched); if the pipeline's blur or AA pass treats it oddly, tell me. The car's antenna (not mine) still breaks into dashes at low.

## 07:42 C
- Start line at z = 56 taken over (START_NEAR untouched). Two round bales moved into the new title frame (right-hand stubble field: one between the car's nose and the field tree, one right of the trunk; balesWest in props-road.js) and the bales made paler and more golden (they read as dark barrels against the light): c/k15_right.png, c/k15_sc.png.
- Farm from near and from the road checked (c/k9_sheet.png, c/k10_sheet.png): yard gravel warmer (FIELD.YARD colour), garden greens toned to olive.
- 16 loads (4 qualities x 4 skies, title) without page errors after all of this (c/n2_sheet_low.png, c/n2_sheet_high.png); wires continuous at low and medium (c/k7_wires.png, c/k8_sheet.png). simtest: lap 165.2 s, 0 frames off the asphalt, 201.9 km/h; hittest 5/5 as before.
- Title fair (z = 56): near asphalt 106/97/86 (108/99/88), far 139/127/113 (139/128/115), shoulder 130/105/78 (124/102/75), shadow 37/36/40.
- Stats now: title high 560-640 calls / 3.2-3.4 M triangles (fluctuates with what is loaded when the picture is taken), low 290 / 1.64 M.
- In progress: look once more at the edge line and shoulder in the new title, lap tour for anything broken, final checks.

## 07:53 C
- Shoulder earth duller and greyer; where the chippings are too far to be seen singly they still pale the earth (also at quality=low): title shoulder 126/103/78 (124/102/75), chase 150/124/91 -> grey-beige instead of orange (c/k17_sheet.png).
- Asphalt gloss halved (it gave the road a pale sheen towards the sun that the target does not have), albedo raised to compensate: title near 105/96/85 (108/99/88), far 139/129/114 (139/128/115), right of the car 138/128/113 (was 153 this morning; target 120), sunlit edge line 199/186/168 (197/184/168), shadow 39/38/40. The rest of the near/right difference is real: near the camera the dark binder between the stones is resolved, further off only the pale stone tops.
- Lap tour in fair and evening light (c/k18_sheet1.png, c/k18_sheet2.png, c/k19e_sheet.png), hood views (c/k19_hood.png), dev viewers farm/wear/world load.
- Scene inventory (high, title): terrain 435k, road 62k, farm+roadside 241k (of which wires 53k in one call), pebbles 121k, [forest 467k, grass 256k, car 460k]; drawn 3.06-3.4 M with shadows.
- In progress: final 4x4 reload, simtest/hittest, report.

## 08:01 C
- All tar seams matt now (the poured centre joint beside the dashes read as a pale line from the title camera: sky mirrored in smooth tar; it is a dark seam now: c/k25_road.png). Sealed cracks also shown in the far lane of the start stretch. Repair patches 8 % darker (patch/asphalt was 0.88, target 0.8).
- Poles: weathered grey wood above the tarred foot (greywood finish), paler crossarms (c/k26_far.png, c/k26_sc.png).
- simtest after everything: 0-100 7.70 s, lap (0.5 g) 165.1 s with 0 frames off the asphalt, top 201.9 km/h; hittest 5/5 unchanged. (The 0.68 g limit lap reads 209.6 s / 3584 frames off instead of 190.1 / 1826: its start moved 34 m with the start line, the excursions happen at s = 2420, 3612, 4587, nowhere near anything I moved.)
- Running: final 16 loads (4 qualities x 4 skies).

## 09:02 C - FINAL REPORT (all pictures under /tmp/claude-1000/s/875911036353/scratchpad/c/)

Task: Package C (road, ground, roadside, fields, farm, far landscape) - finish the 4x4 load check, one last pass over the first 1.5 km, take in main's start and title move, report.

### Answers to main's last message (start z = 66, new title camera)
1. Bales: two of the six round bales now stand in the stubble field in the right third of the title, in front of the rail fence, 40 and 46 m from the car, clear of the car and of the bush at the right edge. props-road.js balesWest, first two entries: [-782.6, 87.2], [-789.7, 85.3] (were [-773.9, 70], [-784.6, 69.3], out of the new frame). z12_title.png (2000 px), z12_right.png (crop).
2. Start: there is no painted start line. What is keyed to the start is the detailed wear stretch (sealed cracks, tar strips, repair patch); it moved with START_NEAR by itself: patch at the bottom right of the title as before, cracks beside the car. From above and in the chase view: z12_sheet.png. First 150 m: nothing broken.
3. Collision bodies of mine within 12 m of (-750, 66): the wire fences on both sides (boxes at x = -758.1 and -741.9, z 60-74, h 1.1: 4.9 m beyond the asphalt edge) and one line pole (circle (-742.7, 67.4), r 0.15: 4.1 m beyond the east edge). Nothing on asphalt or shoulder. The kilometre stone stood 8 m from the new start and was cut by the title's left edge: moved 8 m south to (-744.5, 80) (circle r 0.14, h 0.5, 2.3 m beyond the east asphalt edge) - outside the 12 m now and whole in the frame.
4. Far forest band: no cheap lever in my files. Tried the only one (shade of the woods on far terrain, 0.62 -> 0.46): no visible change in the title's horizon band (z12_hills.png: above before, below after) - the band is the tree pictures and the haze. Reverted.

### Changed in this last pass
- ground.js, ploughed fields: from the road they looked woven (a regular lattice of dashes). Found by elimination (z6_sheet.png, z7_sheet.png, z10_sheet.png): not noise, scan or shadows, but the furrows themselves - 0.44 m apart, drawn until 2.8 px apart; crossing the picture at a slant at 3-6 px they step from pixel row to pixel row. Now they fade between 20 and 7 px, the fine noise kinks them and breaks them into clods only within 12 m, and further off the plough's lands (eight furrows wide, +-5 %) and paler dried patches remain. Stubble rows untouched. Before y_sheet1.png, after z11_sheet.png, z12_plow.png.
- fields.js: ploughed soil [82, 71, 62] (greyer), yard gravel [124, 112, 93] (was [138, 125, 104]; main: very pale in full sun). x2_sheet.png.
- props-yard.js: bean plants are no longer identical green stacks (size, droop and tone differ per cluster, lower ones darker); own numbers, shared random stream untouched. x4_beans.png.
- props-road.js: the two bales and the stone, see above.
These are my three (ploughed field, yard gravel, garden) plus main's requests.

### Whole session, per file
- src/world/roadmesh.js: asphalt tone and gloss (gloss halved, light thrown back towards the sun, view-angle term), all tar seams and joints matt (no pale ring round the patch, no pale line beside the dashes), sealed cracks also in the far lane of the start stretch, patches darker, paint tone, shoulder earth duller with far chippings paling it (also at low).
- src/world/roadwear.js (new): wear texture of the start stretch; dev/wear.html (new): its viewer.
- src/world/wires.js (new): overhead lines and fence strands as camera-facing ribbons, at least 1.3 px wide and paled instead of breaking into dashes; one draw call, 53k triangles (about 160k as tubes before).
- src/world/farm.js: uses it.
- src/world/props-road.js: strands and lines through wires.js, poles weathered grey above a tarred foot with paler crossarms, meadow rail fence, kilometre stone, bales.
- src/world/props-yard.js: round bales golden straw; garden greens toned to olive, beans varied.
- src/world/fields.js: stubble, ploughed and yard colours; hill strips outside the map.
- src/world/ground.js: farmyard ways and weeds; ploughed fields.
- src/world/pebbles.js: stone colours, counts.
- src/world/layout.js: foothills. START_NEAR = [-750, 66] is main's; not touched by me.

### Checked in the final state
- 16 loads (low/medium/high/ultra x fair/veiled/clouded/evening, title), every console line shown: no error, no warning. z13_fair.png, z13_skies.png.
- node --check on all my files.
- simtest: 0-100 km/h 7.70 s, lap (0.5 g) 165.1 s with 0 frames off the asphalt, top 201.9 km/h. (0.68 g lap 187.6 s / 2012 frames off; it changes with the start position - 209.6 s at z = 56, 190.1 s at the original start.) hittest: all five cases as before.
- Hills under the thinner, warmer haze: slopes read green and straw, not grey; fine.
- Not repeated after the last start move: the lap tour beyond the first 1.5 km (last seen two start moves ago; only the start stretch depends on the start), and the colour measurements against the target (taken with the previous title camera: near asphalt 105/96/85 vs 108/99/88, far 139/129/114 vs 139/128/115, shoulder 125/102/77 vs 124/102/75, edge line 199/186/168 vs 197/184/168).

### Cost (quality high, 1280x720, drawn including shadow passes)
- Title: 619 calls / 3.36 M triangles. Without pebbles 597 / 3.09 M; without pebbles, farm, roadside and wires 567 / 2.29 M. So pebbles 22 calls / 0.27 M, farm + roadside + wires 30 calls / 0.80 M.
- Chase (warp 14): 635 / 3.33 M; without pebbles 591 / 2.87 M; without both 574 / 2.58 M. So pebbles 44 / 0.47 M, farm etc. 17 / 0.29 M. (The same view in a frame without shadow redraw: 463 / 2.85 M.)
- Against the baseline (title 597 / 3.07 M, chase 581 / 2.57 M): title +4 % calls, +9 % triangles; chase up to +9 % calls and +30 % triangles in a frame with shadow redraw - over the 10 % limit as a total. My reading, not measured against a split of the baseline: my parts did not grow (wires 160k -> 53k, fewer pebbles; added a rail fence and a stone), and the scene without my skippable parts is now as large as the whole baseline frame, so the growth is in car and vegetation. If triangles must come down, the pebbles are the lever (preset value, linear).
- low: 294-295 calls / 1.68 M (521-525 / 2.32 M in frames where the reflection cube is drawn).

### Known weaknesses left
- Hills taller and more wooded than the target's, horizon band darker (trees and haze, not mine).
- Ploughed fields are plain beyond about 40 m (no furrows, by design); a faint regular grain is left at 10-25 m.
- Near stubble brightness is B's plant rows. Wire fence stands 4.9 m from the asphalt (not moved: collision bodies). Barn ramp is still a wall for collisions.
- Pebbles are faceted from very near; quality low has no pebbles or chippings (preset is main's).
- Road right of the car about 14 % lighter than the target's spot (previous title). Evening: road dark where trees shade it.
- Garden: lettuce and cabbage are flat cards from near. The kilometre stone is small and reads grey in the title.

### For publishing
- New files to include: src/world/wires.js, src/world/roadwear.js, dev/wear.html.
- No file under assets/ added or changed by me, nothing downloaded, no new third-party material: assets/CREDITS.md needs nothing from my side.
- FOR MAIN: the car's antenna breaks into dashes at quality low (not mine).
