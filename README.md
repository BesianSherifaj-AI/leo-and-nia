# Leo & Nia

AI residents live in a glass-walled Egg and on the open land around it. They draw, build with blocks, wire up machines, invent gadgets, play football, make music, talk, or do nothing at all. You can watch, step in, or be their boss: what you ask for always comes first.

Leo and Nia live there from the start. Add as many others as your model can carry. More than twenty have run on one small model.

Nothing they make is prepared. A drawing is one decision at a time: which board, which colour, which brush, where the hand goes. Then they look at it and decide again. The results are clumsy, and they are their own.

![Leo's lighthouse. He chose every block, and found out himself why the lamp stayed dark at first](docs/images/land.jpg)

It runs on one Windows PC with a local language model. There is a studio for you and a separate stream view for OBS, and viewers can ask for things in chat.

## Start

1. Install the Python packages once:

   ```powershell
   py -3.11 -m pip install -r requirements.txt
   ```

2. Double-click **`Start Leo and Nia.cmd`**, or run `py -3.11 egg/server.py`.

The studio opens in its own window. You need Google Chrome, and [LM Studio](https://lmstudio.ai) with at least one model. Qwen3.5 9B and 2B are tested.

Without a model there is a **scripted demo** with built-in drawings, buildings and tunes. It runs only when you pick it, or when no model is installed, and the screen says so. While a model loads, the residents rest.

| | |
| --- | --- |
| ![Nia draws a robot that waters plants](docs/images/drawing.jpg) | ![Leo builds a small house out of blocks](docs/images/building.jpg) |
| ![Nia plays the piano](docs/images/piano.jpg) | ![Nia makes up a tune while Leo draws a cottage](docs/images/room.jpg) |

## What is theirs and what is code

| | They decide | Code does |
| --- | --- | --- |
| Free time | What to do, or to do nothing, watch somebody, or just talk. When to stop | Lists what is possible right now |
| Body | Which pose each arm, hand, leg and the head takes, and for how long. That is how they wave, mime, point or show a feeling | Keeps joints and balance possible |
| Drawing | One of two boards, every stroke, brush, tool, colour, title, and when it is done | Moves the arm along the points they gave |
| Building | Every block, wall, wire, lamp, door and motor | Gravity, reach and power. It tells them what failed |
| Inventing | The parts of a gadget, how they move, and what it can do: drive, fly, shine, shoot foam balls, make bubbles and more | Puts the parts together and makes them work |
| Football | Pass, shoot, dribble, defend, power and height | Ball physics and goals |
| Music, dance, hoops | Every note, move, angle and power | Sound, blending and physics |
| Each other | Yes, no or later when somebody asks them for something. Handshakes and hugs too | Brings both bodies together |
| Notebook | What is worth keeping, and what to drop when it is full | Shows them their own pages |
| Words | Everything they say, and when to stay quiet | Filters out unsafe text |

Walking, gripping and balance are code, like a body. A small model makes small mistakes, and you will see them.

## Tell them what to do

Write in plain words: “Leo, walk around the piano twice, then point at Nia”, “follow me”, “Mira, build a house with a lamp at the flag”, “Nia, drive your car to the pond”, “everybody stop”.

* **Your word comes first.** They stop what they are doing, carry out the order and go back to their own plan. “After that” puts an order at the end of the list. You can see, reorder and delete every order.
* **Among themselves they choose.** When one resident asks another, the other one may say no or later.
* Put up the **flag** to show them a place.

## The studio

![The studio](docs/images/studio.jpg)

| Tab | What you control |
| --- | --- |
| Chat | Everything said and done, quick orders, private messages |
| Resident | Orders, activities, feelings, character, private guidance, notebook, look, voice, what they hold, moving in and out |
| Build | 26 kinds of blocks, box fill, ready machines, undo |
| Things | Gadgets, vehicles, toys. Spawn, use, move, or let somebody invent one |
| World | Time, weather, lights, places, flag, buildings |
| Boards | Draw on both boards yourself, and look through the album of their work |
| Mind | Any model from your LM Studio, how many think at once, how freely they think, memory limits |
| Stream | OBS link, Twitch, requests, votes, goal |
| Settings | Window, sound, keys, save and reset |

In the picture you can select, move, build, remove and use anything, or step in and walk around with W A S D. Right-click for more. **Blocks** work like in a certain famous game: levers, buttons, plates, sensors, clocks and wires carry power to lamps, doors, pistons, motors, fans, belts, launchers and fireworks, with torches, repeaters and gates for logic.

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

Open **Mind**, pick any model from your LM Studio and turn on **Always start with this model**. The Egg loads it again at every start. It can run the model in LM Studio itself or in its own private copy. It never unloads a model that you loaded.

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
| [egg/act.py](egg/act.py) | Prompts for your orders, steps with the body, building outside, inventing and football |
| [egg/life.py](egg/life.py), [hands.py](egg/hands.py) | Prompts for free time and talking, and for each stroke, phrase and throw |
| [egg/audience.py](egg/audience.py), [safety.py](egg/safety.py), [voice.py](egg/voice.py) | Chat input, text filter and Windows voices |
| [egg/web/engine.js](egg/web/engine.js), [activities.js](egg/web/activities.js) | Bodies, physics and every activity |
| [egg/web/life.js](egg/web/life.js), [agenda.js](egg/web/agenda.js) | Free time, requests, votes and step-by-step plans |
| [egg/web/agent.js](egg/web/agent.js), [own.js](egg/web/own.js) | Their decisions into movements, blocks and notes |
| [egg/web/open.js](egg/web/open.js), [grid.js](egg/web/grid.js), [power.js](egg/web/power.js), [things.js](egg/web/things.js) | Open land, blocks, power and gadgets |
| [egg/web/god.js](egg/web/god.js), [app.js](egg/web/app.js), [panels.js](egg/web/panels.js) | Everything the studio can do |
| [egg/web/library.js](egg/web/library.js), [drawing.js](egg/web/drawing.js), [music.js](egg/web/music.js) | Content of the scripted demo |
| [egg/web/scene.js](egg/web/scene.js), [decor.js](egg/web/decor.js), [director.js](egg/web/director.js) | The picture and the automatic camera |
| [egg/web/live.html](egg/web/live.html), [index.html](egg/web/index.html) | Pages of the stream view and the studio |
| [room](room) | The earlier research room, described in [docs/ROOM-LAB.md](docs/ROOM-LAB.md) |

Everything listens on this PC only. The studio key and the stream key are separate, and the stream key can only watch. Saves, chats, backups and keys live in `egg/data`, which Git ignores. The worker saves every 15 seconds and keeps the last eight half-hour backups.

## Tests

```powershell
node --test egg/tests/
py -3.11 egg/tests/test_server.py
```

They need no model, browser or network.

## License notes

Three.js is included under its [MIT license](egg/web/vendor/LICENSE). The drawings, buildings and tunes of the scripted demo are original, and all music is generated on your PC.
