# Leo & Nia

AI residents live in the Egg, a round house of glass and oak, and on the open land around it. They know that they are simulated, that they run on your PC, and what time it is where you are. They draw, cook, write programs, look at the real sky, build houses and whole places, invent gadgets, play football, make music, talk, or do nothing at all. You can watch, look through their eyes, talk to them with your voice, step in, or be their boss.

Leo and Nia live there from the start. Add as many others as your model can carry. More than twenty have run on one small model.

Nothing they make is prepared. A drawing is one decision at a time: which board, which colour, which brush, where the hand goes. Then they look at it and decide again. The results are clumsy, and they are their own.

![A house Leo built when he was asked for one: stone walls, a pointed roof from a free shape, a chimney, and a fence that came out a little heavy](docs/images/house.jpg)

It runs on one Windows PC with a local language model. There is a studio for you and a separate stream view for OBS, and viewers can ask for things in chat.

## Start

1. Install the Python packages once:

   ```powershell
   py -3.11 -m pip install -r requirements.txt
   ```

   To give orders with your voice, add one more package and fetch its speech model once. After that it works without the internet:

   ```powershell
   py -3.11 -m pip install faster-whisper
   py -3.11 -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu')"
   ```

2. Double-click **`Start Leo and Nia.cmd`**, or run `py -3.11 egg/server.py`.

The studio opens in its own window. You need Google Chrome, and [LM Studio](https://lmstudio.ai) with at least one model. Qwen 35B A3B, Qwen3.5 9B and Qwen3.5 2B are tested.

Without a model there is a **scripted demo** with built-in drawings, buildings and tunes. It runs only when you pick it, or when no model is installed, and the screen says so. While a model loads, the residents rest.

| | |
| --- | --- |
| ![Nia draws a robot that waters plants](docs/images/drawing.jpg) | ![Leo builds a small house out of blocks](docs/images/building.jpg) |
| ![The computer. Every program really runs](docs/images/computer.jpg) | ![The kitchen, with something on the stove](docs/images/kitchen.jpg) |
| ![The Moon in the telescope, with its phase of that evening](docs/images/moon.jpg) | ![What a resident sees: the view from their own eyes, with names, distances, time and direction](docs/images/eyes.jpg) |

## The place and the people

* **A real landscape.** The house stands among olive trees, cypresses and hills. Sun, Moon, clouds and rain follow the hour of your town, and the shadows of the oak frame move over the floor with them.
* **People, not puppets.** Leo and Nia have modelled faces, eyes and teeth, strands of hair, sewn clothes and hands that close around a pen, a mug or a guitar neck. They shift their weight, look at who speaks and breathe. Both were invented for this project. They show no real person.
* **Six light moods and many looks.** Change skin, hair, clothes, face and body of every resident in **Resident → Look**.

## A mind of their own

* **They know what is true.** Each resident knows that a language model writes their thoughts, where the PC stands, the date and the time. If they do not know something, they are told to say so.
* **They choose what to notice.** A resident can focus on a person, an object, a sound, a feeling in the body or a thought. They get a few details, a short account of what else is happening and space for four private notes. A new sound can reach them without turning their head.
* **They have five senses.** What they see, hear, touch, smell and taste is worked out from what is really around them: the soup, the rain, cold stone, who is near.
* **They may say no.** In **Ask** mode they can refuse, stay silent, nod, look away or keep resting. Even the word “stop” is a request. Use the **Stop** button to interrupt them directly.
* **They can speak with their faces and hands.** A resident can choose a gesture on its own or time it to a spoken word. The mouth follows the recorded voice. Both hands support a heavy cube, and the resident can feel what each hand touches.
* **Optional local voices.** Windows speech remains available without extra files. For CPU-only Kokoro and Albanian Piper, see [voice setup, sizes and licences](egg/tts/README.md). Only the host-run installer fetches files. The Egg never downloads a voice.
* **Nothing is a prop.** The telescope shows the real stars, planets and Moon phase over your town at this minute. The computer runs real programs. The pot really cooks what they put in, too long and it burns. The machine makes the gadgets they design.

## What is theirs and what is code

| | They decide | Code does |
| --- | --- | --- |
| Free time | What to do, or to do nothing, watch somebody, or just talk. When to stop | Lists what is possible right now |
| Body | Which pose each arm, hand, leg and the head takes, and for how long. That is how they wave, mime, point or show a feeling | Keeps joints and balance possible |
| Drawing | Where: board, easel, table, wall, floor or tablet. Every stroke with one of 16 tools from pencil to oil, seven kinds of paper, colour, layers, title, and when it is done | Moves the arm along the points they gave. Lets paint run, dry and cover |
| Building | Every block, wall, wire, lamp, door and motor, and free shapes of any size, turned to any angle | Gravity, reach and power. It tells them what failed |
| Big designs | A program for the computer. A flying printer then builds the house, tower or village live, piece by piece | Runs the program, shows its errors, warns about pieces that hang in the air |
| New materials | Their own kinds of blocks: a picture on each side, a carved form, light, sound or a small chip | Keeps them in a shared list with the maker's name. The printer makes them layer by layer and uses up material |
| Cooking | What goes into the pot, for how long, and whether they like it | Heat, taste, smell and the pantry |
| Telescope | Where to look and how close | The real sky over your place |
| Workshop | The shape of each piece, where it fits, which plugs connect and what the chip runs | Checks the design and simulates power, radio signals, moving parts and contact with the ground |
| Football | Pass, shoot, dribble, defend, power and height | Ball physics and goals |
| Music | Every note, for one voice or several: piano, guitar, bass, drums, marimba, accordion, synth, claps and humming. Joining in, a solo, or listening | Counts in, plays what two hands can reach and mixes the sound |
| Dance, hoops | Every move, angle and power | Blending and physics |
| Each other | Yes, no or later when somebody asks them for something. Handshakes and hugs too | Brings both bodies together |
| Notebook | What is worth keeping, and what to drop when it is full | Shows them their own pages |
| Words | Everything they say, and when to stay quiet | Filters out unsafe text |

Walking, gripping and balance are code, like a body. A small model makes small mistakes, and you will see them.

## Tell them what to do

Write in plain words, or speak: click the microphone, or hold **V** while you talk. Your voice is turned into text on your own processor and never leaves the PC.

For example: “Leo, walk around the piano twice, then point at Nia”, “follow me”, “Mira, build a house with a lamp at the flag”, “Nia, drive your car to the pond”, “everybody stop”.

* **Order** gives your instruction priority. A resident can report an obstacle or resume a paused order. A second resident still decides whether to join. The studio labels direct actions and voice tests as host overrides.
* **Among themselves they choose.** When one resident asks another, the other one may say no or later.
* Put up the **flag** to show them a place.
* **The door.** One button at the top locks the Egg, calls everybody in first if you like, and opens it again.

## The studio

![The studio](docs/images/studio.jpg)

| Tab | What you control |
| --- | --- |
| Chat | Everything said and done, quick orders, private messages |
| Resident | What they feel, want and think, their senses and their life so far. Orders, activities, character, private guidance, notebook, look, voice, what they carry |
| Build | 145 blocks and building parts, your own new kinds, 11 free shapes in 10 materials at any size and angle, box fill, ready machines, both printers with their queue, undo |
| Computer | The same computer they use, with Code, Files, Workshop, Block studio, Games, Music, Paint, Notes, Calculator, Camera, Sky and Printer |
| Things | The workshop, shared library, live controls, gadgets, toys and chests |
| World | The door, the clock of your PC or your own time, your place on Earth, weather, lights, flag, buildings |
| Boards | Draw on both boards yourself, and look through the album of their work |
| Mind | Any model from your LM Studio with its full context, how many think at once, how freely they think, order or ask, memory limits |
| Stream | OBS link, Twitch, requests, votes, goal, and whether viewers can read their thoughts |
| Settings | Window, sound, microphone, keys, save and reset |

**Their eyes** shows the world as one of them sees it, with a display of time, direction, temperature, what they hear, smell and feel, and what they want. **Telescope** shows what is in the lens.

In the picture you can select, move, build, remove and use anything, or step in and walk around with W A S D. Right-click for more. **Blocks** work like in a certain famous game: levers, buttons, plates, sensors, clocks and wires carry power to lamps, doors, pistons, motors, fans, belts, launchers and fireworks, with torches, repeaters and gates for logic. Counters, dials, displays, signs, chests and chips go further: a chip runs a small program ten times a second.

## Make a shape or a machine

Open **Things → Workshop**. Residents use the same tools at the computer. They can read the dimensions, connections and faults. With vision on, they also see the workbench. They choose their own designs.

1. Give a design a name and choose **New solid**. Add a box or a ball, turn an outline around an axis, or pull it along a path. Join pieces or cut one out of another. Click the preview to enlarge it.
2. **Save design** adds a copy to the shared library with its maker and an ID. Open it to make a new version. Choose **use** to put it inside a new shape, or **custom** to fit it into an assembly. A computer program can also place it in a building with `shape("a1", x, y, z, width, height, depth)`. Replace `a1` with its library ID. The editor uses metres and the building program uses half-metre blocks.
3. Choose **New assembly**. Add parts, choose two plugs and press **Connect**. Use **Test** to find faults. **Save design** and then **Build** make a physical copy. Use **Chip program and USB** to write a file and transfer it through a cable or a memory stick.
4. Pick a built machine and press **Inspect** to see its parts, plugs and live readings. A resident can hold a joystick or reach for it. You can drag the same stick or use its arrow keys. Releasing it lets it spring back to centre.

In a radio car, the transmitter sends the stick position to a receiver on the same channel. A chip reads the signal and controls the motors. Axles turn the wheels, and the tyres need grip to move the car. Older vehicles that used a built-in drive still work and are marked **legacy drive**.

Open **Reference and advanced edits** for the current limits. Very thin details can fall between grid points. Moving custom parts use boxes to approximate their surfaces, so small gaps can behave differently in motion.

## Go live

1. In the studio, open **Stream** and press **Copy link**.
2. In OBS add a **Browser** source, paste the link and set 1920 × 1080. Turn on *Control audio via OBS* to get voices and music on their own track.
3. Type your Twitch channel name and press **Connect**. Reading chat needs no password, key or login, and the Egg never writes in chat.

An automatic director picks the shots. The link stays the same after a restart, and the picture comes back on its own.

| Viewers type | What happens |
| --- | --- |
| `!draw a fox` | One of them draws it. It hangs in the gallery with the viewer's name |
| `!build a castle` | They build it their way, then it stands in the valley |
| `!play something calm` | They make something up at the piano |
| `!ask do you dream?` | They answer out loud |
| `!plant tulips` `!weather snow` `!lights party` | Changes in the garden, the sky and the room |
| `!dance` `!hoops` `!game` `!highfive` `!snack` `!nap` `!stars` | Things to do |
| `1` `2` `3` | Votes, while a vote is open |

Start an idea with `@Leo` or `@Nia` to pick who does it. Bits move a request up the queue, and new subscribers get a thank-you on screen. Set your own goal bar, title and vote timer in the studio.

Options for the stream link: `&ui=minimal` or `&ui=none`, `&quality=high` or `low`, `&fps=30`, `&music=0` to `1`, `&voice=0`, `&sound=0`, `&cam=wide`, `&cam=Nia`.

**Other platforms.** A local bridge can post chat to `http://127.0.0.1:18960/push?view=YOUR_STREAM_KEY` as `{"platform":"youtube","messages":[{"user":"Ana","text":"!draw a whale"}]}`. The stream key is the `view` value in the stream link.

**Keep it safe.** Names, requests and everything the model says pass a word, link and personal-data filter before they are shown or spoken. It is a safety net and will miss things, so keep your platform's own moderation on. Turn on **Hold requests until I approve them** for a stricter show.

## Models and memory

Open **Mind**, pick any model from your LM Studio and turn on **Always start with this model**. The Egg loads it again at every start. It can run the model in LM Studio itself or in its own private copy. It never unloads a model that you loaded, and it uses the context you gave it there.

**Many at once.** One loaded model can answer several residents in parallel. Choose the number of places and how much each one may read. One place in five stays free for your orders.

Measured on an RTX 4090. The GPU column is the total for the whole card, with everything else that was open:

| Mind | Residents | Places | Thoughts a minute | GPU memory |
| --- | --- | --- | --- | --- |
| Qwen3.5 2B in LM Studio | 22 | 16 | 84 | 14.5 GB |
| Qwen3.5 2B, private copy | 20 | 16 | 55 | 14.5 GB |
| Qwen3.5 9B, private copy | 4 | 4 | 24 | 18.6 GB |

The app itself used 7 to 11 GB of memory, and the studio held 60 fps. These were runs of about a minute. Long streams have not been measured yet.

The 9B follows orders and builds clearly better. The 2B is for crowds: it is quick, but its sentences and buildings are often odd.

The default limits are 22 GB of total GPU memory and 40 GB of memory for the app. Change them in **Mind** or with `--vram` and `--ram`. Games, OBS and LM Studio count too. If the card goes over the limit and you have not pinned a model, the Egg moves to a smaller one instead of slowing down your stream.

## How it works

The simulation runs once, in a hidden worker page. Bodies walk, collide, grip and reach, and an activity only counts when the engine has measured it. When a resident draws, a model that can see gets a picture of the ink on the board. Every answer is one small decision in a fixed format: the next steps, strokes, blocks, notes or words. The program checks that it is possible, the body carries it out, and the resident is told what really happened, also when it failed.

| Path | Purpose |
| --- | --- |
| [egg/server.py](egg/server.py), [runtime.py](egg/runtime.py) | Local server, save, and the link between the worker and its windows |
| [egg/inference.py](egg/inference.py), [guard.py](egg/guard.py) | Private model process and the memory budget |
| [egg/mind.py](egg/mind.py) | What every thought begins with: the truth about their world, who they are, and their life so far |
| [egg/listen.py](egg/listen.py) | Your voice into text, on the processor |
| [egg/act.py](egg/act.py) | Prompts for your orders, steps with the body, building outside, inventing and football |
| [egg/resident.py](egg/resident.py), [attention.js](egg/web/attention.js) | What a resident notices and how a decision is checked |
| [workshop.js](egg/web/workshop.js), [circuits.js](egg/web/circuits.js), [mechanics.js](egg/web/mechanics.js) | Shared designs, power, radio, chips and moving parts |
| [egg/life.py](egg/life.py), [hands.py](egg/hands.py) | Prompts for free time and talking, and for each stroke, phrase and throw |
| [egg/audience.py](egg/audience.py), [safety.py](egg/safety.py), [voice.py](egg/voice.py) | Chat input, text filter and Windows voices |
| [egg/web/engine.js](egg/web/engine.js), [activities.js](egg/web/activities.js) | Bodies, physics and every activity |
| [egg/web/life.js](egg/web/life.js), [agenda.js](egg/web/agenda.js) | Free time, requests, votes and step-by-step plans |
| [egg/web/agent.js](egg/web/agent.js), [own.js](egg/web/own.js) | Their decisions into movements, blocks and notes |
| [egg/web/open.js](egg/web/open.js), [grid.js](egg/web/grid.js), [power.js](egg/web/power.js), [things.js](egg/web/things.js) | Open land, blocks, power and gadgets |
| [egg/web/forms.js](egg/web/forms.js), [store.js](egg/web/store.js) | Free shapes, bags, chests and the flying printer |
| [egg/web/code.js](egg/web/code.js), [chips.js](egg/web/chips.js) | The Python of the Egg, for the computer and for chips |
| [egg/web/sky.js](egg/web/sky.js), [clock.js](egg/web/clock.js), [heavens.js](egg/web/heavens.js) | Real stars, planets, Sun and Moon, and the clock |
| [egg/web/senses.js](egg/web/senses.js) | Hearing, touch, smell, taste, warmth and cooking |
| [egg/web/god.js](egg/web/god.js), [app.js](egg/web/app.js), [panels.js](egg/web/panels.js) | Everything the studio can do |
| [egg/web/library.js](egg/web/library.js), [drawing.js](egg/web/drawing.js), [music.js](egg/web/music.js) | Content of the scripted demo |
| [egg/web/scene.js](egg/web/scene.js), [decor.js](egg/web/decor.js), [director.js](egg/web/director.js) | The picture and the automatic camera |
| [egg/web/live.html](egg/web/live.html), [index.html](egg/web/index.html) | Pages of the stream view and the studio |
| [room](room) | The earlier research room, described in [docs/ROOM-LAB.md](docs/ROOM-LAB.md) |

Everything listens on this PC only. The studio key and the stream key are separate, and the stream key can only watch. The name of your town is kept out of the stream unless you allow it. Saves, chats, backups and keys live in `egg/data`, which Git ignores. The worker saves every 15 seconds and keeps the last eight half-hour backups.

## Tests

```powershell
node egg/tests/drive-world.test.mjs
node egg/tests/hour.test.mjs
py -3.11 egg/tests/test_resident.py
py -3.11 egg/tests/test_server.py
```

The first two tests use stand-in decisions. One resident builds and drives a radio car. The other test checks that an hour of chosen rest survives requests, a refusal, a nod and a glance away. The server tests use a temporary local server.

## License notes

Three.js is included under its [MIT license](egg/web/vendor/LICENSE). Rapier 0.21.0 is included under the [Apache 2.0 license](egg/web/vendor/rapier-LICENSE). The drawings, buildings and tunes of the scripted demo are original, and all music is generated on your PC. The people, clothes, hair, house, furniture, trees and machine parts were made for this project with Codex and Blender.
