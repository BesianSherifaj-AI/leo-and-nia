# Contract for the realistic bodies, their making and their minds

One page that every team follows. Whoever needs a change writes it in the report. Nobody changes this file alone.

## 1. Free, not scripted (the rule above all)

1. While a model is loaded, no code chooses for the residents: no random pick, keyword rule or timer that makes them act, feel, smile or speak.
2. Give abilities, clear knowledge of them, and truthful feedback. If they do not use something, improve what they are told or can sense. Never add a trick.
3. Only what a human body does by itself runs by itself: breathing, blinking, balance, lips following the real sound, soft tissue. They can override it (hold breath, close eyes, stay still).
4. Silence, refusing and doing nothing are full choices, always listed.
5. Failures are told honestly. Orders from the host still win in Order mode, but how they look and feel about it is theirs.

## 2. How the Egg runs

`egg/server.py` (loopback) relays between a hidden worker page (`web/worker.js`, the only place where the world ticks) and viewers (`web/app.js`, `web/live.js`, both draw with `web/scene.js`). The world is plain JSON data `s`. Viewers get snapshots and blend numbers between two of them (`web/remote.js` `between`): numbers in nested objects are blended, arrays and strings jump. Language models answer strict JSON schemas (`act.py`, `mind.py`, `hands.py` → `inference.py`). About 60 tokens per second per resident, so every extra field costs waiting time.

A resident `p = s.people[name]`: `x,y,z` feet, `yaw` (0 looks down −Z, positive turns right), `pitch`, `crouch` (m), `joints` (degrees, limits in `engine.js` `jointLimits`), `hand`/`left` (world point of the centre of the right/left palm), `elbows`, `knees`, `feet` (world sole positions with yaw), `held`/`heldLeft`, `seated`, `seatContact`, `sitProgress`, `ground` (sits on the ground), `ride`, `air`, `asleep`, `speaking`, `action`, `gait`, `sense`.
Measures the engine works with: hip joint 0.91 m high and ±0.103 m apart, thigh 0.403, shin 0.403, ankle 0.104 above the sole, shoulder 1.387 high and ±0.196, shoulder to palm centre 0.572, eyes 1.60. Hands and feet of the picture must be where the engine says they are, because residents really touch and carry things.

## 3. The body file

`web/models/leo.glb`, `nia.glb`: +Y up, metres, soles at y 0, face towards +Z (loader turns it), A-pose, one skeleton with these bones (parent → child):
`Root → pelvis → spine_01 → spine_02 → spine_03 → neck_01 → head → eye_l, eye_r`; `spine_03 → clavicle_X → upperarm_X → lowerarm_X → hand_X → thumb|index|middle|ring|pinky_01..03_X`; `pelvis → thigh_X → calf_X → foot_X → ball_X` (X = l, r).
Soft tissue bones, moved only by `soft.js`: `soft_belly` (spine_01), `soft_chest_X` (spine_03), `soft_glute_X` (pelvis), `soft_thigh_X` (thigh_X), `soft_calf_X` (calf_X), `soft_upperarm_X` (upperarm_X). More helper bones (twist, muscle) are allowed.
Face shapes on the head mesh: the 52 standard names (`browInnerUp`, `eyeBlinkLeft`, `jawOpen`, `mouthSmileLeft`, … ; Left is the person's own left) and 15 mouth shapes `viseme_sil PP FF TH DD kk CH SS nn RR aa E ih oh ou`. Eyes turn with their bones.
Budgets: near version up to 45,000 triangles each, far version up to 9,000 without shapes (more than 8 m away, or more than 4 residents in view). Textures up to 2048 for face skin, 1024 or 2048 for the rest, WebP or JPEG. File up to 14 MB. Both bodies together under 300 MB of graphics memory.
**Look:** Leo, about 30, short dark hair, green shirt, athletic and firm. Nia, about 30, long dark hair, red shirt, natural and healthy. Both clearly adults, friendly and individual, own faces, no celebrity and no real person. Always fully dressed in normal everyday clothes. No nude model, texture or picture is made, shown or saved; skin under clothes is deleted; clothes are smooth cloth that does not show details of the body below. Nothing is posed, framed or described in a sexual way. This is for a public stream for all ages.

## 4. Modules and owners

| File | Owner | What it offers |
|---|---|---|
| `web/human.js` | 2 | `loadHuman(who, look, {quality, from}) → {root, bones, rest, faces, meshes, shapes, shape(name, 0..1), setLook(look), setDetail('near'\|'far'), dispose()}`. `look`: `skin, hair, shirt, pants, style, size, tag`. Every other resident uses the man or the woman with own colours |
| `web/motion.js` | 4 | `createMotion(body) → {update(p, info)}` engine state → bones, exact hands and feet |
| `web/soft.js` | 4 | `createSoft(body, {firm}) → {update(dt, p, info)}` after motion |
| `web/face.js` | 3 | `createFace(body, {name}) → {update(p, info)}` after motion. Draws `p.face`, lips, gaze, blinking |
| `web/express.js` | 3 | worker side: `start(s, n, cues, voice)`, `step(s, dt)`, `selfText(s, n)`, `seenText(s, viewer, other)`. Writes plain data `p.face` and `p.gesture` |
| `egg/express.py` | 3 | `RULES` text, `fields(c)` schema part, `parse(reply)` checked cues |
| `egg/voice.py`, `web/sound.js` | 3 | mouth shape and word times for each clip, `sound.mouth(name)` |
| `web/engine.js`, `web/touch.js` | 4 | `p.gesture` moves `p.hand`/`p.left` for real, balance, effort, pressure |
| `web/scene.js`, `web/worker.js`, `web/remote.js`, `server.py`, `act.py`, `mind.py`, `life.js`, `agent.js` | Claude | wiring (in round 2 team 6 owns the mind files) |
| `tests/lab/` | 1 | the photo stage |

`info = {t, dt, alive, s, name, mouth}`; `mouth = null or {shapes:{viseme_aa:0.7,…}}` for this very moment of the sound. When `info.alive` is false nothing moves by itself.
`p.face = {v:{shapeName:0..1}, ease:seconds, gaze:null|{x,y,z}|{yaw,pitch}, lids:null|0..1, blink:true, breath:true, head:{turn,nod,tilt}}` = what the resident chose, held until it changes.
`p.gesture = {right:null|{at:[right,up,forward] metres from the middle of the own chest, palm:[x,y,z] or a word, fingers:[thumb,index,middle,ring,pinky] 0..1 bent, spread:0..1}, left:…, ease:seconds}`. Hands that work (take, draw, carry) come first.

## 5. Cues: how a resident controls face and hands

Measured with the loaded 35B model: nested cue objects cost 10 to 20 seconds per answer and were filled with nonsense. So a resident writes what it does **in square brackets inside its own words**: `[left brow up] Really? [look at Mia, lips pressed 2s] I do not think so.` Two to three seconds, natural, and different every time.

`egg/express.py` (Claude): `RULES` for the prompt, `read(text) -> Line` = the spoken words with `.express` (cues), `.tone`, `.unknown`. `life.think` hands them on as `express`, `tone`, `unknown` next to `say`/`reply`/`text`. Brackets without words are a silent answer. No brackets: a calm face. What the body does not know is told to them.
A cue: `{at: "start" or word number from 1, after: extra seconds, seconds: 0 = until changed, moves: [{part, amount}], look: [], right: [], left: []}`. `web/cues.js` (Claude) turns names into places (`look at Leo` follows Leo, `point at the piano`) and leans the upper body; `web/express.js` (team 3) plays them on the clock of the voice. The part `relax` lets go of everything.
Parts are muscles and plain body acts (smile, wink, nod), never finished feelings. What they did and what they see in the faces of others is described as measured movement, never as an interpreted feeling.

## 6. Tests

`node --test`-free plain scripts in `egg/tests/*.mjs` print `fail 0`. Python: `egg/tests/test_server.py`. Existing suites stay green. Pictures: `tools/shot.py`, see the brief.

## 7. Decisions after planning (they settle every open wish)

- **Order per picture:** `bodies.js` (Claude) scales `body.root` by the resident's size and hands `motion` a state whose points are already moved for that size, so a point always means exactly this place in the world. Then motion → face → soft. `bodies.js` also chooses man or woman, calls `setDetail` (8 m, more than 4 people) and `setHead(false)` in first person (team 2 offers it: hides face, hair, eyes, not the neck and body).
- **Who moves what:** motion: root to `spine_03`, arms, legs, twist bones, breathing (small, off when `p.face.breath===false`). Face: `neck_01`, `head`, eyes, all face shapes, starting from the engine's `headYaw, headPitch, eyeYaw, eyePitch` plus `p.face.head`. Soft: `soft_*` and `hair_*`.
- **Landmarks:** the palm centre lies halfway from the wrist to the middle knuckle, the sole is the support point below the ankle. Team 2 stores in the file's scene extras and returns as `body.marks` in the bone's own frame: `palm_X` (in hand_X) with `palmNormal_X`, `sole_X, heel_X` (in foot_X), `ball_X, toe_X` (in ball_X), `eye_X` radius. Without marks, motion derives them from the bones. Limits: palm 15 mm, planted sole 10 mm.
- **Engine measures:** the engine's numbers stay as they are (shoulder .21/1.415, 0.29 + 0.29). The visible shoulder blade glides to make up the difference. Two-link solving uses real bone lengths and never stretches a bone.
- **Chest frame of a gesture:** the middle of the chest, 0.11 m below the line between the shoulders, turning with the torso (yaw and pitch). Palm words: up, down, in, out, forward, back.
- **Gestures in snapshots:** arrays are only wishes; the engine publishes resolved nested numbers in `p.motor` as team 4 planned. `p.feet[side]` gets `support, roll, pivot`.
- **Hair bones:** `hair_l_01..03`, `hair_r_01..03`, `hair_back_01..03` under `head`, moved only by soft. Twist bones: `upperarm_twist_X`, `lowerarm_twist_X`.
- **Quality:** `high` for viewers, `low` for the hidden page from which residents see (textures at most 512, the rest equal). Three pages may be open at once, so spare memory everywhere: aim at 150 MB for both bodies in `high`, 40 MB in `low`. The loader adds `?v=<number>` to the file address so a new body is never taken from an old cache.
- **Cues:** amounts 0..1 as team 3 planned, word numbers from 1 in the clean caption, `["release"]` lets go. The Python side keeps `express` and `tone` in every spoken reply, free choice included; Claude wires that.
- **Voice timing:** `api('speak')` returns the timeline to the worker once the clip exists; Claude keeps the caption running for the real length of the clip and publishes `s.caption.elapsed` in real seconds. `sound.mouth(name)` may use it when no sound plays.
- **SAPI does not work inside the Codex sandbox.** Real recordings lie in `../share/voice/*.wav` and `.json` (raw events as they arrive; note that word positions count characters of the XML that was spoken). Claude runs the live voice test outside.
- **Seeing a face:** `seenText` uses the same eyes as the picture (engine gaze plus chosen head movement), an open line of sight at face height, light and distance.
- **Greetings** in `open.js` belong to Claude; team 4 writes the exact lines it wishes.
- `p.sense.body` holds touch as team 4 planned; `feelText` goes into the existing "You feel" line.
- Megabytes are decimal. "Model loaded" means `model.ready` in `worker.js`; a pause never starts the scripted demo.

## 8. Decisions for round 2: making things

- The interfaces in team 5's plan (`s.work`, `Asset`, solid nodes, `Assembly`, `Device`, `sensors/drives`, `publicWork`, `gear`, `screen`, `pose`) hold as written there. File owners: team 5 has `workshop.js, shapes3d.js, solids.js, shelf.js, circuits.js, mechanics.js, workview.js, forms.js, things.js, kits.js, chips.js, blocks.js, own.js, vendor/rapier-*, make.py` and their tests. Claude wires `open.js, engine.js, worker.js, scene.js, outside.js, furniture.js, decor.js, app.js, panels.js, server.py, act.py, life.js, agent.js`.
- `openTick` calls `workshop.step(s,dt,k)` once per engine substep. Loose physics, `drive()` and the old `does` powers skip everything that `mechanics.owns(s,id)` claims.
- Only `/worker.html` gets `'wasm-unsafe-eval'`. Rapier is loaded by the worker page alone and only when a built mechanism exists. Viewers draw poses.
- The physical thing is the truth: a hand or the host's mouse moves the same joystick, the chip reads its pins, the motor turns the axle, the tyre pushes the ground. Nothing has a hidden "drive" power. Old gadgets keep theirs and say so.
- The resident works at the Egg's computer, sees the workbench picture with its own eyes and gets the same facts as text. What they build is their own idea; the workshop never proposes a design. Knowledge about ports, units and limits is given on request, short and exact.
- Everything a resident saves is in one shared library with its author, for both residents and the host, usable as a building shape, as part of a machine and inside other shapes, in any size.
- Limits must be told, never silently applied: "this wall is thinner than the grid can hold" is good feedback.

## 9. The mega update (wins over everything above where they differ, except section 1)

**Aim.** Ten times better in everything a viewer sees and hears, and in everything the residents can do. People who look like filmed people, in a place that looks like a photographed place, who move, speak, play, draw, build and compute well by their own decisions. No toy look: no plastic colours, no round cartoon trees, no flat boxes. The style is a real, warm, modern home of glass and wood in a real landscape.

**Limits.** Measured on the host's RTX 4090 while the language model is thinking (it takes half of the card):
- Stream picture 1920×1080, both people close: at most 9 ms of graphics time in `high`, 5 in `medium`, 2.5 in `low` (the small pictures the residents see with). At most 4 ms JavaScript per picture on one thread for everything together, and no single stall over 25 ms (load and build things in slices or in a web worker).
- Graphics memory of all pages of the Egg together at most 1.5 GB. Every texture has a reason for its size. 8-bit formats, mipmaps, shared textures.
- New files for the repository together at most 130 MB: head 14 MB each, body 12 MB each, hair 2 MB each, materials 25 MB, sounds 25 MB, room and land 20 MB, motion 3 MB, the rest small. No file above 25 MB. Speech models stay out of the repository (`egg/data/`).
- Old saves must load. Old drawings, buildings, programs, gadgets, songs and memories must look and work at least as well as before.

**Owners.** One team per file. `*` means new.
| Team | Files |
|---|---|
| 1 Light | `web/picture.js*`, `web/light.js*`, `web/post.js*`, `web/materials.js*`, `web/textures/*`, `web/scene.js`, `web/stageview.js`, `tests/lab/lab.js`, `tests/lab/room.*` |
| 2 Faces | `web/head.js*`, `web/skin.js*`, `web/face.js`, `web/complexion.js`, `web/models/head-*.glb*`, `tests/lab/make/head/*` |
| 3 Hair | `web/hair.js*`, `web/models/hair-*.bin*`, `tests/lab/make/hair/*` |
| 4 Bodies | `web/human.js`, `web/bodies.js`, `web/cloth.js*`, `web/models/body-*.glb*`, `web/cast.js` (outfits), the other files in `tests/lab/make/` |
| 5 Moving | `web/motion.js, stride.js, hands.js, arms.js, soft.js, touch.js, moves.js, reflex.js, engine.js`, `web/gait.js*`, `web/motion/*` |
| 6 Voice | `voice.py`, `tts/*` (Python package), `web/voiceplay.js*` (the speech half of `sound.js`), `web/speech.js, lines.js, cues.js, express.js`, `express.py` |
| 7 Computer | `web/desk.js*` (its 3D model and screen, taken out of `furniture.js`), `web/desktop.js*`, `web/apps/*` (code, files, workshop, games), `web/workview.js, workbench.js, benchpanel.js, code.js, shelf.js, workshop.js, circuits.js, mechanics.js, sheet.js, shapes3d.js, solids.js`, `web/models/computer.glb` |
| 8 Blocks and printer | `web/grid.js, blocks.js, forms.js, power.js, build.js, chips.js, kits.js, things.js, library.js`, `web/blockkit.js*`, `web/printer.js*`, `web/printerview.js*` (taken out of `furniture.js`), `web/apps/blocks.js*`, `web/models/fabricator.glb, parts.glb` |
| 9 Music | `web/music.js`, `web/sound.js` (without the speech half), `web/notes.js*` (takes `phrase` and `key` out of `own.js`), `web/instruments.js*`, `web/instrumentview.js*`, `web/band.js*`, `web/stagebeat.js`, `web/apps/music.js*`, `web/samples/*`, `ability_music.py*` |
| 10 Drawing | `web/own.js` (strokes and look-back), `web/ink.js, board.js, drawing.js`, `web/strokes.js*`, `web/media.js*`, `web/boardview.js*` (boards, easel, frames, taken out of `decor.js`/`outside.js`), `web/apps/paint.js*`, `ability_draw.py*` |
| 11 Mind and talk | `act.py, hands.py, manual.py, mind.py, resident.py, inference.py, life.py, decisions.py`, `web/life.js, agenda.js, agent.js, goals.js, mind.js, attention.js, thoughtEvents.js, moments.js, activities.js, open.js, worker.js`, `server.py` |
| 12 Place | `web/decor.js, outside.js, furniture.js` (what is left), `web/cutaway.js, places.js, heavens.js, sky.js`, `web/land.js*`, `web/models/` (the rest) |

You may put a few lines into a file of another team when your part needs a hook there: as few as possible, close together, marked in your report. Anything larger goes as an exact edit into `WISHES.md`.

**Picture (team 1).** `createPicture({canvas, quality, eyes}) → {gl, scene?, light, post, render(scene, camera, dt), resize(w, h, ratio), setQuality(name), info()}`. Every page that shows the world uses it: studio, stream, the residents' eyes, the lab. Colours are physically plausible: white paint at most 0.8, wood 0.2 to 0.5, sun about 5 to 10 times the sky inside. `quality` is `cinema | high | medium | low`.
`material(name, {color, scale, seed, wear}) → THREE.Material` gives shared real materials; names are plain words (`oak`, `walnut`, `concrete`, `linen`, `brass`, …). `layer(name)` gives the index in the shared texture arrays for team 8. Until team 1 has delivered, use `MeshStandardMaterial` with sensible values and leave one place to switch.
Team 1 puts tested versions into `../share/light/` with a line in its `STATUS.md`. Copy them into your folder without changing them.

**A person (teams 2, 3, 4).** `loadHuman(who, look, options)` in `human.js` stays the only entrance and keeps what it returns. Inside it joins three parts on one skeleton (names and rest pose of section 3, unchanged):
- `head.js`: `createHead({who, look, quality, skeleton}) → {meshes, faces, shapes, shape(name, v), setLook, setDetail, setVisible, update(info), dispose}`: skin of head, neck and upper chest down to 7 cm below the collar bones (hidden by the collar), eyes, lashes, brows, stubble, teeth, tongue. The 52 + 15 shapes keep their names.
- `hair.js`: `createHair({who, look, quality, head}) → {meshes, setLook, setDetail, setVisible, update(dt, p, info), dispose}`.
- `skin.js` (team 2): `skinMaterial({maps, tone, quality})`, also for hands and arms, so that the skin fits together. Mean skin colour of each person in `web/models/tone.json`.
- `human.js`: body, hands, clothes, shoes. If a part is missing, the old one is used, so everybody can work at once.
Measures of the engine stay. Nobody is copied from a real person. Always dressed, everyday clothes, nothing sexual, no nude mesh, texture or picture.
The chosen fictional faces are `../share/faces/nia.png` and `leo.png`. The host may choose other ones later, so everything made from them must run again by script with another picture.
Every other resident gets an own face and hair from sliders (`look.face`, numbers from the name), not a twin.

**Programs on the computer (team 7).** One file per program in `web/apps/`: `export default {id, title, icon, draw(g, {w, h, t, active}, doc, ui), host:{pointer, key, wheel}}`. `g` is a 2D canvas context, `doc` plain JSON from the public state (`s.desk = {app, title, doc, by, at, caret, windows}`), `ui` the shared kit of `desktop.js` (text, panels, lists, code colours, plots, piano roll, 3D view box). Teams 8, 9, 10 write their own program file, team 7 the desktop, code, files, workshop and games. The same file draws the 3D screen, the crop the resident sees, and the host's panel.

**Decisions of residents.** A new ability has four parts: what they are told (`ability_*.py` or `manual.py`), the answer form (`hands.py`/`act.py`), what the code does with it, and an honest result in words. Use notations the models already know: SVG paths for lines, ABC for music, Python for programs, plain words for materials. Required fields for what must happen, optional ones come back empty. Short names. Every new text costs waiting time: it is read once per kind of work, not in every question. Team 11 tests all of it with the real model.

**Real model.** LM Studio on 127.0.0.1:1234 belongs to the host. Never load, unload, stop or change a model, never change its settings. Only through `../tools/slot.py model -- …`, one question at a time, only teams 6 to 11, at most about 15 minutes in one go.

## 10. The second mega update (wins over section 9 where they differ, except section 1)

**Aim.** The host's words: "the 3D face, body and hair look so bad, make them like GTA VI or even better", "make it mega easy for them to build and make an advanced world". People first. One team per topic, each in its own working copy.

**Goal pictures** lie in `../share/refs/` (they come from the host). They show the wanted level of face, skin, eyes, anatomy, proportions and clean mesh flow. They are a measure only: never trace, copy, project or ship them, and never rebuild the person or character in them.

**Owners.** `*` means new. A small hook (a few lines) in a file of another team is fine, name it in the report.
| Team | Topic | Files |
|---|---|---|
| 20 | Face shape, skin, eyes, teeth | `head.js, skin.js, complexion.js, models/head-*`, `tests/lab/make/head/*` |
| 21 | Face muscles and expression | `face.js, express.js, express.py, cues.js, facemuscle.js*` |
| 22 | Body shape and body muscles | `human.js, bodies.js, soft.js, muscles.js*, models/body-*`, the other files in `tests/lab/make/` |
| 23 | Hair | `hair*.js, whiskers.js, models/hair-*`, `tests/lab/make/hair/*` |
| 24 | Wardrobe | `wardrobe.js*, garment*.js*, cloth.js, cast.js, models/wear/*`, `tests/lab/make/wear/*` |
| 25 | Movement and body limits | `motion.js, stride.js, gait.js, arms.js, hands.js, moves.js, reflex.js, touch.js, motion/*, limits.js*` |
| 26 | Their eyes, focus, attention | `sight.js, attention.js, senses.js, focus.js*`, `ability_look.py*` |
| 27 | Materials, also own ones | `materials.js, substances.js*, textures/*`, `ability_material.py*` |
| 28 | Machine parts that work | `workshop.js, workbench.js, workview.js, benchpanel.js, circuits.js, mechanics.js, machineparts.js, radio.js*, fluid.js*`, `ability_machine.py*` |
| 29 | Own 3D models and printing | `shapes3d.js, solids.js, forms.js, library.js, printer*.js, printslice.js, modeller*.js*, apps/model.js*`, `ability_model.py*` |
| 30 | Computer | `desk*.js, desktop.js, apps/*` (the rest) |
| 31 | Phone and messages | `phone*.js*, messages.js*`, `ability_phone.py*` |
| 32 | World editor and locks | `god.js, locks.js*, place.js*, build.js, kits.js, grid.js, blocks.js, plans.js*`, `ability_place.py*` |
| 33 | Cars, roads, driving | `vehicle*.js*, roads.js*`, the vehicle part of `outside.js`, `ability_drive.py*` |
| 34 | Arena and games | `arena*.js*`, games in `apps/games.js`, `ability_arena.py*` |
| 35 | Studio windows and stream page | `app.js, live.js, index.html, live.html, *.css, *panel.js` (without the panels above) |
| 36 | Mind and finishing things | `act.py, hands.py, manual.py, mind.py, resident*.py, life.py, inference.py, life.js, agenda.js, agent.js, open.js, goals.js` |
| 37 | Voices | `tts/*, voice.py, voiceplay.js, speech.js` |
| 38 | Instruments and sound | `music.js, sound.js, instruments.js, band.js, samples/*, apps/music.js, ability_music.py` |

**A person, second version.**
- Bone names, order and hierarchy stay. Helper bones (twist, shoulder blade, muscle) may be added at the end of the list with the prefix `x_`, at most 40.
- Team 22 first publishes `../share/person2/neck-<who>.npz` (closed ring in the middle of the neck in rest pose: positions, normals, skin weights) and `../share/person2/measures.json`, within its first half hour. Team 20 ends the head exactly on this ring, same colour (`models/tone.json`) and same pores on both sides: with open necklines the seam is visible.
- When a shape is final, team 20 writes `../share/person2/head-<who>.glb` and `READY-head`, team 22 `body-<who>.glb` and `READY-body`. From then on positions are frozen and only surfaces change. Teams 21, 23, 24 and 25 build their tools as scripts on today's people, then run them again on the new ones. If READY is missing when your tools are finished, end your turn and say so, Claude continues you.
- **Bodies and faces are locked:** residents never edit their own or another body, only clothes, hair style and what the face and muscles do.
- **Base layer:** the body has real continuous skin at neck, shoulders, arms, hands, legs and feet. Chest to hips is always covered by a fixed opaque sports layer (tank top and mid-thigh shorts) that is part of the mesh and cannot be taken off. No nude mesh, texture or picture is stored or rendered, also not in tests. If no garment is worn, they wear the casual outfit.
- **Garments:** one file each in `models/wear/`, on the same skeleton, with `{id, kinds, layer 1..5, hides:[zones of the body], fabric, colours, sizes}`. `wardrobe.js`: `garments()`, `wear(person, [ids], colours)`, `createWear({who, skeleton, body}) → {meshes, set, update, dispose}`.
- **Muscles:** `facemuscle.js`: `faceMuscles = {name: {side, shapes, plain}}`, `createFaceMuscles() → {set(name, side, v), relax(), update(dt), shapes}`. `muscles.js`: `createMuscles({who, skeleton}) → {names, tense(name, side, v), update(dt, pose, load), info()}`.

**Shared things for makers.**
- `substances.js` (27): `substance(nameOrSpec) → plain description {id, name, base, color, metal, rough, clear, glow, grain, scale, density, conducts, floats, breaks}`, `surface(T, id) → THREE.Material`, own ones in the save as `s.materials`.
- `locks.js` (32): `isLocked(s, id)`: the Egg, its fixed furniture, landmarks and people are locked. `place.js` (32): `canEdit(s, who, id)`, `moveThing(s, who, id, {x, y, z, yaw, tilt, size})`, `copyThing`, `removeThing` (goes into a bin for 7 days, can be brought back), `undo(s, who)`. Everybody returns `{ok, text}` with an honest sentence. Phone, computer and studio all use these.
- `messages.js` (31): `s.messages = [{id, from, to:[…], text, at, read:{name: time}, picture?}]`, `send(s, from, to, text, picture)`, `unread(s, who)`. The host is `You`. Messages stay inside this PC.
- Moving things with physics: one place for Rapier, `web/vendor/rapier` through `physics.js*` (team 33 writes it, team 28 and 34 use it): fixed steps of 1/60 s inside the worker, sleeping bodies cost nothing.

**A new ability** has: `ability_<name>.py` (one menu line of at most 160 characters, the full help that is only shown when they choose or do it, the answer form), its code, an honest result in words, and a test. It never lengthens the normal prompt by more than its menu line. `hands.py`, `act.py`, `open.js`, `worker.js` get only the few connecting lines.

**Limits now.** Each person near: at most 90,000 triangles, 130 MB graphics memory, 25 MB files. Garments at most 1.5 MB each. Whole page: at most 1.8 GB graphics memory, 10 ms graphics time and 4.5 ms JavaScript at 1080p `high` with two people close, no stall over 25 ms. New files of this round together at most 170 MB, no file above 25 MB. Old saves must load and look right.
