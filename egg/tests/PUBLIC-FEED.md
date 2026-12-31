# Public feed audit against 17d462f

The paths below refer to the old wire packets from `web/worker.js`, including
`worldSnapshot`, `publicLife`, `phoneBridge`, and the incremental publishers.
`runtime.py:220–237` chooses recipients. The worker, Python relay and receiving
windows use the literal in `web/public-schema.js`. The schema lists the accepted
fields. The tables below explain the exceptions and the fields the first version
of the list missed. Arbitrary extra keys from saves or programs remain closed.

## Routes

| Packet | Recipients and fields | Difference from 17d462f |
|---|---|---|
| A | All windows including stream. `full engineId closed snap blocks forms sheets inks inkTail` | All envelope fields retained. Full snapshots and incremental shapes, cell replacements, deletions and ink use the same rules. See scene rows below. |
| S.host | Host Stage. `inside saved worldSpeed speechSlow phoneWaiting settings.speed hud.{n,clock,near,smell,touch}`. Nearby objects keep `name kind d x y z`. | Restored `damaged` as one marker per entry. Recovery keys can contain private titles. D retains the originals. |
| P.host.phone | Host phone window. `names call.{live,ringing,from,at,next}` | Restored numeric `next`. Added resident IDs in `owners` to prevent delivery to a replacement. Empty `messages` hides `id from to at clock read text picture voice` and ownership metadata. Empty `call.lines` hides `from text at clock`. |
| H | Authenticated hosts only, including Stage and phone. `note error`, new sender-only `receipt ok` | Restored fixed offline Ask, planning, activity, chat/order failure and car notices alongside Stop. Free-form notices, voice-note notices, raw diagnostics, `ran` (program output including `text bad at pc`) and `host.phoneClip` go to D. Unknown errors have a generic public warning. |
| D | Authenticated Director or legacy studio. `host`, formerly separate `conversations` | The full host view remains private. Conversations are merged into `privateScene.phoneDisplays`. The extra scene data is now inside the same packet as `host` on slow frames. Scene-only changes still travel between them. |
| T, C | Model request and cancellation inside the runtime | Neither is a window feed. Camera input and timing stay there. |

The paused test at `tests/r-eyes.test.mjs:346` records A, H and D. In its
800 ticks the nine A frames were unchanged. Nine D scene updates plus nine D
host views made 18 packets for each Director or legacy studio. They now take
nine packets. S still gets its own heartbeat. P gets phone changes.

The connection reply retains `url role trouble`. The stream cannot fetch
private `note-` or `preview-` audio or timeline files. Local preferences and
window signals are separate from these packets and retain their existing rules.

## Fields intentionally withheld from A.snap

| Area | Withheld fields and reason |
|---|---|
| Host, mind and Stage | `sky.lat` gives location. Raw legacy `engine.label` can name a model file and device, so a ready legacy model shows “Connected”. `minds.*.mood` (energy, focus, fun, social, create), `feeling feelingHost thought host recent` (kind, label, title, ask), `doing.title ask by thought host`, custom task labels, “Listening to you” and “Busy for you” reveal edits, instructions or history. No setting opens thoughts to viewers: the switch in the Stream panel only shows longer thoughts in Director. `stage.people.*.mirror pull override move limit` and the IDs and kinds of stage wishes reveal host controls. The stream page has no “Host control” mark for that reason. |
| Actions and speech | Free-form action parameters such as `text cmd program what name word idea ask order command`, planning and control state can carry instructions. `caption.ask phone` and non-public clip keys can identify a private recipient or recording. The ordinary spoken caption, word timing and overlap remain. |
| Events and projects | `events[].text ask` can repeat orders. Only public thanks and fixed garden/game results pass, with no prose for private events. Dedications (`ask`) in art, garden, titles, plot, world, makes and tune, `plot.idea asking`, `makes.idea order`, `preview.report`, `tune.lyrics`, non-clock `musicKeys.source`, custom animal training words and `cast.*.look.wear.names` can carry free text. |
| Phone glass | `phoneClip.{id,at,who}`, `phoneDisplays.*.screen rows chat image ringing count`, private app names and arbitrary app labels can expose a sender, unread state, contacts, messages, calls, photos, notes or transcripts. The old worker already split conversation rows off to D. The Stage also limits what it draws on the glass. |
| Both desks and their files | `pcCaps` and gesture text reveal keystrokes. `desk` and `pcs.nia.desk` omit private or custom app names, `title summary windows`, typing, input, caret, UI notes, notices, pins and installed names. Documents omit content, summaries, search, file items, diary, feeds and messages. `deskPhotos`, `fileIndex` (name, by, version, lines, at, graphic, preview) and `libraryIndex` (name, kind, by, ref) are empty. |
| Programs and drafts | Both `work.screen` and reserved `work.solids.draft` are unsaved work. Both PCs' `screen.program title text` and monitor `ops`, output, variables, error, status, title and input reads can reproduce private words or images. The same restriction covers `gear.*.display.frame`. |
| Programmable objects | `notes` contents, `types.*.chip smell`, nonstandard `things.*.what`, controller programs, `gear.*.signals.*.text` and `faults[].text` are arbitrary user or program data. Public wall notes in `notes2` retain their original fields. |

`snapshot.js` already excluded bags, senses, queues, bulky scripts, plans and
other large action data before 17d462f. These were never a loss from the gate.

## Public fields restored

The exact round-trip examples are in `tests/public-view.test.mjs:7–64`.
The next test places private values beside them. `tests/test_public_schema.py`
compares both expanded lists and checks mixed packets through the Python relay.

| Area | Restored data |
|---|---|
| Labels and cloth | Fixed `engine.label` values, catalog `minds.*.label icon` (with “Listening to the stream”). The worker replaces task words, “Listening to you”, “Busy for you” and “Waiting for” a person with the fixed name of the activity, `clothPanel.broken` alongside `rev pos`. |
| Residents and appearance | `brace recline pointing flying edgeTilt lastTransfer posture pedals joints knees elbows lean fall teleportEffect goals`, face expression weights, pulls, skin, gaze, head and breath, action timing, pose, drawing, game and telescope parameters. Cast body, numeric face shape, makeup, garment colours, patterns, sleeve, print and strokes. |
| Sky, garden and animals | `sky.light planets[].mag scope.ra dec fov`, growth and watering, animal trust, standard learned commands, food availability and wildlife events. |
| Games and live show | Game scores and last cell, soccer teams and lost count, arena league rows, votes, cheers, match clock, players, score, cue, ball, route, rebounds, grid and gear. Poll option kind, public thanks and fixed garden/game event text. |
| Props and machines | Vehicle controls, doors, belts, trailer, damage, bounce, warning and horn. Machine mass, centre, pose, smoke, controls, damage, signals, physics, readings, fault identifiers and display metadata. Thing chassis, seats, assembly, links, component ratings, printed geometry, made assets and sound metadata. |
| Art and building | Ink layer, pressure, tool, fill, pattern, paper, place and trace. Surface normals, shape references, roles, finish, line, slot, series, title objects, plot helpers and make plan. Materials and sample recipe, block properties, faces, colour maps, paths, timed rules, sounds and assets. Solid nodes, printer destinations and pending pieces, fabrication cost, remaining work and pause state. |
| Devices | Phone background, fixed utility app names, map positions, silent, buzz and time. PC gesture timing, mouse, rate and count, desk screen, fixed app names, layout, theme, power, slideshow and map points. Screen identity, time, owner and power, monitor size, background, counters, timing and tones. |
| Music | Timestamped key source, song author and version, tune author, meter, studio, device, radio, players, instruments, credits, levels, bars, pedals and synthesizer patch parameters. |

## Fields admitted for the stream page

Every one is a fixed word, a bounded number, a yes or no, or the filtered words
of the public chat itself.

| Field | Limit | Why viewers may have it |
|---|---|---|
| `people.*.motor.{approach,boarding,boardWork,boardHigh,seatSway}` | numbers only | The solved pose of the body. Hips and knees follow it on the last steps to a block, a car or the telescope. |
| `people.*.motor.{left,right}.stick`, `nib.{pads,upright}`, `action.spoon.{tip,grip}` | points, `drums marimba`, yes or no | Drumsticks, the cooking spoon and the grip of the pen are drawn from them. |
| `people.*.action.{bowed,came,run,both,standing,riseFloor}` | a number, yes or no | How the body stands and moves in a step that viewers already see. |
| `people.*.face.{breathDepth,breathRate}`, `face.gaze.peer` | numbers, a name of up to 16 characters | Breathing, and whose eyes are met. The point looked at and all names in the room were public already. |
| `minds.*.doing.on make` | numbers, sent only for a building in the room or outside | Match `plot.at` and `makes[].id`, which were public already. Residents on one building share a plate. |
| `minds.*.doing.finished` | yes or no | Lets the stream camera cut to the finished work. Kind and progress were public already. |
| `cast.*.look.height build` | 0.5 to 3 metres, -1 to 1 | Body shape that everybody sees. `bodies.js` and `human.js` clamp further. |
| `show.chatLive` | yes or no | Whether the Twitch chat is being read. The channel name stays with the host. The command hints hide without it. |
| `stage.chat.enabled` | yes or no | Tells viewers that they may send stage wishes. |
| `stage.chat.current.{who,mode}` | `Leo Nia both`, `ask order` | Heads the card of a wish that was handed over. |
| `stage.chat.current.{user,text}`, `poll.options[].text`, `thanks.user` | names 26 and wishes 110 characters, no control characters, brackets, bars or backslashes | A viewer wrote them in the public chat and `stagechat.py` filtered them. Waiting and held wishes never leave the desk. |
| `stage.chat.poll.left`, `poll.options[].{who,votes}` | 0 to 120, fixed names, 0 to 8192 | The vote that the host opened for the audience. |
| `stage.chat.refusal.text` | one fixed sentence | Names no viewer and no wish. |

The tests cover emitted packets and representative populated shapes. They do
not exhaust arbitrary save data or verify drawing in the desktop shell.

## Verification files

Each name below ran separately from the repository root with
`node --test --test-concurrency=2 egg/tests/NAME.test.mjs` and
`NODE_OPTIONS='--test-isolation=none --test-reporter=tap'`.

```text
eyes-worker r-eyes eyes-private eyeframe viewer-demo screen-privacy resident-privacy
r-opening-reconnect r-restart life-world gui-mind control-mind mic_capture
private-words screen-page start-input lang screen-link public-view
icons layout phone-host livemic mic_stages micecho phone phone-mail phone-radio
order-words return live-framing stage-room brute-snapshot app-glance damaged-save
```

The link command was `node --experimental-vm-modules review-notes/suite/imports.mjs`.
The Python runs used `python3 -m unittest` with `egg/tests/test_public_schema.py`
and `egg/tests/test_public_relay.py` (which imports the window feed checks).
The second batch covered `egg/tests/test_engine_network.py`,
`egg/tests/test_manual_model.py` and `egg.tests.computers_test.FramingTest`.
That batch used temporary offline import stubs for missing `websockets` and
`psutil`. The stub server raises if called.

Review probes used the same Node test command with `review-probes/NAME.mjs`
for director, old, worker, exposure, other, resume and previous. The previous
probe used the two sources from 17d462f. The relay used
`python3 -m unittest review-probes/relay.py`. The five `mutate.mjs` runs set
`MUTATION` to director, popout, group, legacy and nomail individually.
