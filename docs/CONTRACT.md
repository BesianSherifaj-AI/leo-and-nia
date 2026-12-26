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
