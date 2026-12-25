# Leo & Nia

Two AI residents live in a glass-walled Egg and do what they feel like. They draw on a whiteboard, stack blocks, play the piano, garden, shoot hoops, play tic-tac-toe, talk, or do nothing at all. Everything they finish stays: drawings hang in the gallery and buildings fill the valley outside.

Nothing they make is prepared. A drawing is one decision at a time: which colour, which brush, where the hand goes. Then they look at the board and decide again. The results are clumsy, and they are their own.

![Nia makes up a tune while Leo draws a cottage](docs/images/room.jpg)

It runs on one Windows PC with a local language model. There is a studio for you and a separate stream view for OBS, and viewers can ask for things in chat.

## Start

1. Install the Python packages once:

   ```powershell
   py -3.11 -m pip install -r requirements.txt
   ```

2. Double-click **`Start Leo and Nia.cmd`**, or run `py -3.11 egg/server.py`.

The studio opens in its own window. You need Google Chrome, and [LM Studio](https://lmstudio.ai) with a Qwen3.5 model for the minds. The Egg uses the model files and the llama.cpp runtime that LM Studio installed. It starts its own private copy, and does not touch LM Studio or the models you have loaded there.

Without a model there is a **scripted demo** with built-in drawings, buildings and tunes. It runs only when you pick it, or when no model is installed, and the screen says so. While a model loads, the residents rest.

| | |
| --- | --- |
| ![Nia draws a robot that waters plants](docs/images/drawing.jpg) | ![Leo builds a small house out of blocks](docs/images/building.jpg) |
| ![Nia plays the piano](docs/images/piano.jpg) | ![The studio](docs/images/studio.jpg) |

## What is theirs and what is code

| | They decide | Code does |
| --- | --- | --- |
| Free time | What to do, or to do nothing, watch the other one, or just talk. When to stop | Lists what is possible right now |
| Drawing | Subject, every stroke, colour, brush size from 1 to 10, title, and when it is done or not worth finishing | Moves the arm along the points they gave |
| Building | Every block or wall and its colour, on their own or in turns with the other one | Rejects blocks that float or overlap, and tells them |
| Piano | Every note and its length, phrase by phrase, and the speed | Moves the hands and plays the sound |
| Dancing | The order and length of single moves | Blends the moves and keeps the balance |
| Hoops | Power, angle and aim. They get “40 cm short” back and correct it | Ball physics, and hands that are never quite exact |
| Garden, lights, weather, games | What to plant, water or harvest, which light, which square | Growth, rules and score |
| Words | Everything they say, and when to stay quiet | Filters out unsafe text |

Walking, gripping, balance and the four moods (energy, fun, company, making things) are code, like a body. Under each name the stream shows what they think of their own work at that moment.

**What the blocks are for.** The rug by the piano is their building site. A finished building moves out to the valley behind the windows and stays there, so over time they build the world they live in.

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

Options for the stream link: `&ui=minimal` or `&ui=none`, `&quality=high` or `low`, `&fps=30`, `&music=0` to `1`, `&voice=0`, `&sound=0`, `&cam=wide`.

**Other platforms.** A local bridge can post chat to `http://127.0.0.1:18960/push?view=YOUR_STREAM_KEY` as `{"platform":"youtube","messages":[{"user":"Ana","text":"!draw a whale"}]}`. The stream key is the `view` value in the stream link.

**Keep it safe.** Names, requests and everything the model says pass a word, link and personal-data filter before they are shown or spoken. It is a safety net and will miss things, so keep your platform's own moderation on. Turn on **Hold requests until I approve them** for a stricter show.

## Memory

The defaults are 22 GB of total GPU memory and 40 GB of memory for the app. Change them with `--vram` and `--ram`.

The Egg looks at the whole graphics card, so games, OBS and LM Studio count too. It loads the best model that fits. If the card goes over the limit it moves to a smaller model instead of slowing down your game or your stream. It returns to the better model after ten calm minutes.

| Mind | Needs about | Good for |
| --- | --- | --- |
| Qwen3.5 9B on the GPU | 10 GB GPU memory | The best choice. It looks at its own drawing after every few strokes |
| Qwen3.5 2B on the GPU | 4 GB GPU memory | Talking and choosing. Its drawings and buildings are mostly scribbles |
| Qwen3.5 2B on the processor | 4 GB of memory | The same, slower. It draws from memory and does not look at pictures |
| Scripted demo | Nothing | Showing the room without a model |

The model sizes are estimates that the Egg uses to decide what fits. Measured on an RTX 4090 with the 9B: one Egg with its model and the 1920 × 1080 stream view added 8.6 to 9.2 GB of GPU memory and used about 10.8 GB of memory. The stream view held 60 fps in a one-minute test while the residents were thinking. Most answers took 2 to 5 seconds. Longer streams with the 9B have not been measured yet.

If another program already fills the card, unload it first. A large model left open in LM Studio is the usual reason that the 9B does not fit.

## In the studio

* **Chat.** Talk to the room, or to Leo or Nia in private. Private messages never reach the stream. Ask for anything in plain words: “Nia, draw a dragon”, “build a lighthouse”, “Leo, come here”, “what do you see?”. Your requests come before their free time. If somebody is already at the board or a building is half done, yours is next in line.
* **Stream.** OBS link, Twitch, requests, votes, voices, title and goal.
* **Residents.** Moods, personality, private guidance, what each one last saw, and a button to start any activity.
* **World.** Time, weather, lights, gallery, valley and notebook. Each reset clears only what it names.
* **Step inside** puts you in the room. Walk with W A S D, look with the arrows, pick things up and hand them over.

## How it works

The simulation runs once, in a hidden worker page. Bodies walk, collide, grip and reach, and an activity only counts when the engine has measured it. When a resident looks at something, the model gets a picture from its own eyes. When it draws, it gets a picture of the ink on the board. Every answer is one small decision in a fixed format: the next strokes, blocks, notes, moves or words. The program checks that it is possible, the body carries it out, and the resident is told what really happened.

| Path | Purpose |
| --- | --- |
| [egg/server.py](egg/server.py), [runtime.py](egg/runtime.py) | Local server, save, and the link between the worker and its windows |
| [egg/inference.py](egg/inference.py), [guard.py](egg/guard.py) | Private model process and the memory budget |
| [egg/life.py](egg/life.py), [hands.py](egg/hands.py) | Prompts for free time and talking, and for each stroke, block, phrase, throw and look |
| [egg/decisions.py](egg/decisions.py) | Prompts and schemas for your exact requests |
| [egg/audience.py](egg/audience.py), [safety.py](egg/safety.py), [voice.py](egg/voice.py) | Chat input, text filter and Windows voices |
| [egg/web/engine.js](egg/web/engine.js), [activities.js](egg/web/activities.js) | Bodies, physics and every activity |
| [egg/web/life.js](egg/web/life.js), [agenda.js](egg/web/agenda.js) | Free time, requests, votes and step-by-step plans |
| [egg/web/own.js](egg/web/own.js) | Their decisions into pen movements, blocks and notes |
| [egg/web/library.js](egg/web/library.js), [drawing.js](egg/web/drawing.js), [music.js](egg/web/music.js) | Content of the scripted demo |
| [egg/web/scene.js](egg/web/scene.js), [decor.js](egg/web/decor.js), [director.js](egg/web/director.js) | The picture and the automatic camera |
| [egg/web/live.html](egg/web/live.html), [index.html](egg/web/index.html) | Stream view and studio |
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
