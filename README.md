# Leo & Nia

Two AI residents live in a glass-walled Egg and make things. They draw on a whiteboard, design buildings and stack them block by block, compose piano pieces, garden, shoot hoops, play tic-tac-toe, nap and talk. Everything they finish stays: drawings hang in the gallery and buildings fill the valley outside.

![The valley outside the Egg, with a finished windmill](docs/images/valley.jpg)

It runs on one Windows PC with a local language model. There is a studio for you and a separate stream view for OBS, and viewers can ask for things in chat.

## Start

1. Install the Python packages once:

   ```powershell
   py -3.11 -m pip install -r requirements.txt
   ```

2. Double-click **`Start Leo and Nia.cmd`**, or run `py -3.11 egg/server.py`.

The studio opens in its own window. You need Google Chrome, and [LM Studio](https://lmstudio.ai) with a Qwen3.5 model for the minds. The Egg uses the model files and the llama.cpp runtime that LM Studio installed. It starts its own private copy, and does not touch LM Studio or the models you have loaded there.

Without a model the Egg still runs. **Autopilot** picks activities from their moods and uses built-in drawings, buildings and an original music composer. The screen always says which one is in charge.

| | |
| --- | --- |
| ![Leo draws a cat that a viewer asked for](docs/images/drawing.jpg) | ![Both residents build a windmill](docs/images/building.jpg) |
| ![Nia plays the piano](docs/images/piano.jpg) | ![The studio](docs/images/studio.jpg) |

## Go live

1. In the studio, open **Stream** and press **Copy link**.
2. In OBS add a **Browser** source, paste the link and set 1920 × 1080. Turn on *Control audio via OBS* to get voices and music on their own track.
3. Type your Twitch channel name and press **Connect**. Reading chat needs no password, key or login, and the Egg never writes in chat.

An automatic director picks the shots. The link stays the same after a restart, and the picture comes back on its own.

| Viewers type | What happens |
| --- | --- |
| `!draw a fox` | One of them draws it. It hangs in the gallery with the viewer's name |
| `!build a castle` | They design and build it, then it stands in the valley |
| `!play something calm` | A new piano piece |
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

The Egg looks at the whole graphics card, so games, OBS and LM Studio count too. It loads the best model that fits. If the card goes over the limit it moves to a smaller model, and then to Autopilot, instead of slowing down your game or your stream. It returns to the better model after ten calm minutes.

| Mind | Needs about | Good for |
| --- | --- | --- |
| Qwen3.5 9B on the GPU | 10 GB GPU memory | Everything, including its own drawings, buildings and tunes |
| Qwen3.5 2B on the GPU | 4 GB GPU memory | Talking and choosing. Designs come from the library |
| Qwen3.5 2B on the processor | 4 GB of memory | The same, a few seconds slower |
| Autopilot | Nothing | A lively room without a model |

The model sizes are estimates that the Egg uses to decide what fits. In a ten-minute test on an RTX 4090 with Autopilot, the stream view held 60 fps at 1920 × 1080. The app used about 0.8 GB of memory, and GPU memory rose by 0.5 to 1.5 GB for the picture. The 9B has not been timed in this version yet.

If another program already fills the card, unload it first. A large model left open in LM Studio is the usual reason that the 9B does not fit.

## In the studio

* **Chat.** Talk to the room, or to Leo or Nia in private. Private messages never reach the stream. Ask for anything in plain words: “Nia, draw a dragon”, “build a lighthouse”, “Leo, come here”, “what do you see?”. Your requests come before their free time. If somebody is already at the board or a building is half done, yours is next in line.
* **Stream.** OBS link, Twitch, requests, votes, voices, title and goal.
* **Residents.** Moods, personality, private guidance, what each one last saw, and a button to start any activity.
* **World.** Time, weather, lights, gallery, valley and notebook. Each reset clears only what it names.
* **Step inside** puts you in the room. Walk with W A S D, look with the arrows, pick things up and hand them over.

## How it works

The simulation runs once, in a hidden worker page. Bodies walk, collide, grip and reach, and an activity only counts when the engine has measured it. A resident's request to see something uses a picture from its own eyes. The model chooses activities and writes designs as short structured data. The program checks each design and turns it into strokes, blocks or notes, and then the residents carry it out by hand.

| Path | Purpose |
| --- | --- |
| [egg/server.py](egg/server.py), [runtime.py](egg/runtime.py) | Local server, save, and the link between the worker and its windows |
| [egg/inference.py](egg/inference.py), [guard.py](egg/guard.py) | Private model process and the memory budget |
| [egg/life.py](egg/life.py), [decisions.py](egg/decisions.py) | Prompts and schemas for free time and for your requests |
| [egg/audience.py](egg/audience.py), [safety.py](egg/safety.py), [voice.py](egg/voice.py) | Chat input, text filter and Windows voices |
| [egg/web/engine.js](egg/web/engine.js), [activities.js](egg/web/activities.js) | Bodies, physics and every activity |
| [egg/web/life.js](egg/web/life.js), [agenda.js](egg/web/agenda.js) | Free time, requests, votes and step-by-step plans |
| [egg/web/build.js](egg/web/build.js), [drawing.js](egg/web/drawing.js), [music.js](egg/web/music.js) | Designs into blocks, strokes and notes |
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

Three.js is included under its [MIT license](egg/web/vendor/LICENSE). The drawings, buildings and tunes in the library are original, and all music is generated on your PC.
