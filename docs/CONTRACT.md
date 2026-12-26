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

Next to `say`, a reply may hold `express`: up to 6 cues `{at, seconds, moves:[{part, amount}], look, right, left}`. `at` is `start` or a word number of the own sentence, `seconds` 0 means until I change it. Parts are movements of muscles in plain words (brows up, inner brows up, brows down, eyes wide, squint, cheeks up, mouth corners up, mouth corners down, lips pressed, lips pushed out, jaw open, nose wrinkled, cheeks puffed, tongue out, one-sided versions, …), never finished emotions. Everything may stay empty: a calm face is fine. A normal reply spends at most about 90 tokens on it. What they did and what they see in the faces of others is described as measured movement ("corners of the mouth up strongly, looking at you"), never as an interpreted feeling.

## 6. Tests

`node --test`-free plain scripts in `egg/tests/*.mjs` print `fail 0`. Python: `egg/tests/test_server.py`. Existing suites stay green. Pictures: `tools/shot.py`, see the brief.
