# AI World

**A small 3D world on your own PC, where the people are played by a language model.**

Leo and Nia live in a glass and oak house called the Egg. They talk, draw, cook, make music, write programs, play outside, or sit and watch the day go by. You can join them, ask for something, or look through their eyes.

![Leo and Nia in their room, with the land around the Egg (test scene)](docs/images/room.jpg)

* **They choose.** With a model running, Leo and Nia decide how to spend their free time. They can invite each other to something and turn an invitation down. The game shows them what they did lately and leaves the next choice to them.
* **They really make things.** Every stroke, block, note and program step comes from a resident. They can look at the result, try again, or leave it unfinished. Small models make small mistakes, and you will see them. Only the separate scripted demo uses prepared examples.
* **You are the host.** Give an order, ask, build beside them, or change the weather and the clock. A studio in 21 languages controls it all.
* **It runs on your PC.** The game itself runs here, with a local model of your choice in LM Studio. A separately supervised cloud session is an option, never a must.
* **Made for a stream too.** There is a separate view for OBS, and viewers can ask for things in chat.

![The Egg in the evening (test scene)](docs/images/land.jpg)

![A cottage Leo built with a local model when asked for one: oak walls, a window, a step at the door and a pointed roof. The blocks are placed in a test scene as Leo left them](docs/images/house.jpg)

## What you need

| | |
| --- | --- |
| System | Windows, with Python 3.11 and Google Chrome |
| A mind | A model running in [LM Studio](https://lmstudio.ai). Without one you can still give quick orders, or start the scripted demo with `--model none` |
| Graphics card | Most of its memory goes to the model you pick. Measured examples are in [Models and memory](#models-and-memory) |
| Optional | [Local voices](#voices), [live dictation](#start), [two Linux computers](#two-real-linux-computers) |

**In a hurry?** Run `py -3.11 -m pip install -r requirements.txt` once, then double-click **`Start Leo and Nia.cmd`**. Details are in [Start](#start).

**Find your way:** [Start](#start) · [The place and the people](#the-place-and-the-people) · [Tell them what to do](#tell-them-what-to-do) · [The studio](#the-studio) · [Keyboard](#keyboard) · [Go live](#go-live) · [Voices](#voices) · [Models and memory](#models-and-memory) · [How it works](#how-it-works) · [License notes](#license-notes)

The game was called **Leo & Nia** before. The start files, the desktop shortcut and the data folders keep that name, so older worlds and shortcuts still work.

Both residents start in the house. You can add more in **Resident**. They share the model selected in Mind. More residents mean a longer wait between decisions if all the model slots are busy.

## Detailed characters

The Windows game includes the dressed V4 models for Leo and Nia. Open **Start Leo and Nia.cmd** as usual. In a third-person view, the standard characters appear first. The game switches each character to the detailed model once it has checked the file and prepared the rig. Both models ship in this repository, so you can play offline.

The local Studio and host Stage use the detailed pair with **Grass and bodies** set to **Full detail**. For a lighter setup, choose **Simple** and restart the game. The separate stream client and simulation keep the standard rigs. The game also uses the standard model for a resident whose eyes you look through, or if a detailed file fails validation.

The two outfits add about 119 MB to the checkout. The models follow the existing movement controls. Extreme arm bends can stretch the sleeves. The faces have no animated speech or eyelid shapes.

## Start

1. Install the Python packages once:

   ```powershell
   py -3.11 -m pip install -r requirements.txt
   ```

   For live dictation, install the optional CPU speech tools and fetch the models once. The installer prints the size, resumes interrupted downloads and verifies the files in `egg/data/listen`. PyTorch and Transformers are used for the local Rapsod conversion. Dictation then works offline.

   ```powershell
   py -3.11 -m pip install faster-whisper onnxruntime torch transformers
   py -3.11 -X utf8 egg/listen_fetch.py
   ```

2. Double-click **`Start Leo and Nia.cmd`**. It continues the world you last selected and makes a safe copy of it first; if no world is saved yet, a fresh one starts. A fresh world gets its own empty folder under `egg/data/playtests/`. Paintings, memories, chats and saves stay with their world; player settings stay in `egg/data/settings`. Both are local, Git-ignored folders. Earlier worlds remain on disk.

For a desktop shortcut, run `.\Install-Desktop.ps1` from the application folder in PowerShell. **Leo & Nia** opens the same launcher. To replace an old SIM-Cloud shortcut, use `.\Install-Desktop.ps1 -MigrateSimCloud`. It checks the original target and saves a backup. The separate [Awareness room](docs/ROOM-LAB.md) has its own shortcut.

The studio needs Google Chrome. It starts in manual mode with no cloud connection or model loaded by the shortcut. For local chat, choose an already running [LM Studio](https://lmstudio.ai) model in **Mind → Local**. For cloud play, open the supervised Egg session and choose **Mind → Vast**. The standard shortcut carries no cloud authorization. Use `--model none` for the scripted demo.

The launcher opens the last world you selected. Choose **`Start a new world.cmd`** or `--world fresh` to make a separate world and leave old ones as they are. Put `{"start": "fresh"}` in `egg/data/settings/start.json` to make a new world at every start. The scripted demo gets its own world. The last five safe copies per world lie in `egg/data/copies`; start from the newest good copy with `--world copy`.

To resume one explicit world, pass its folder, for example `"Start Leo and Nia.cmd" --data "egg\data"`. Direct `py -3.11 egg/server.py` still uses `egg/data`. For a second game beside the first, use `"Start Leo and Nia.cmd" --world fresh --port 18961`; it keeps its own window folder.

The pictures of the drawing, the blocks, the Moon and the eyes still show an older version.

| | |
| --- | --- |
| ![Nia draws a robot that waters plants](docs/images/drawing.jpg) | ![Leo builds a small house out of blocks](docs/images/building.jpg) |
| ![The desk with the computer and a small program (test scene)](docs/images/computer.jpg) | ![The kitchen corner in the afternoon (test scene)](docs/images/kitchen.jpg) |
| ![The Moon in the telescope, with its phase of that evening](docs/images/moon.jpg) | ![What a resident sees: the view from their own eyes, with names, distances, time and direction](docs/images/eyes.jpg) |

## The place and the people

* **Home.** The curved glass lets daylight through the oak frame. There is a kitchen, a piano, a computer, a printer and a drawing board inside. Outside are another board, a garden, trees, a pond and open ground for building.
* **Light and weather.** In **World**, follow the PC clock or set an hour and a speed. The Sun and Moon depend on the time and location. Rain, snow and indoor light settings belong to the simulation. They do not come from a local weather report.
* **People.** Leo and Nia are fictional adults. Their heads, eyes, hair, clothes and hands are separate parts of their 3D models. They turn towards a speaker, breathe and shift their weight. Skin follows the muscles and joints below it, and a joint stops where a human joint stops.
* **Clothes.** Twelve separate pieces can be combined and coloured: T-shirt, short-sleeved knit, hoodie, pullover, two kinds of jeans, chinos, training shirt and shorts, a summer dress, sneakers and ankle boots. Dress them in **Resident → Look** or let them pick from the wardrobe themselves. The complete outfits casual, sporty and evening are still there.
* **Animals.** Four hens, a cockerel, a dog, a cat, songbirds and fish live around the house. They look for their own food, such as beetles, worms and grain. A resident can pet, feed, call, lead or play with them. The dog learns a word when somebody praises or feeds it right after it has done something. An animal can ignore a call, and none of them gets hurt or dies.

## A mind of their own

* **They know what is true.** Each resident knows that a language model writes their thoughts, where the PC stands, the date and the time. If they do not know something, they are told to say so.
* **They choose what to notice.** A resident can focus on a person, an object, a sound, a feeling in the body or a thought. They get a few details, a short account of what else is happening and space for four private notes. A new sound can reach them without turning their head.
* **They have five senses.** What they see, hear, touch, smell and taste is worked out from what is really around them: the soup, the rain, cold stone, who is near.
* **They have energy.** Walking, talking, drawing, building and ordinary thinking are free. Running, jumping, flying and teleporting use energy, and longer thought or a search on the internet uses focus. Energy comes back by itself, faster while sitting, lying down or sleeping. An apple speeds this up by 30% for ten minutes. A resident who runs out simply walks.
* **They may say no.** In **Ask** mode they can refuse, stay silent, nod, look away or keep resting. Even the word “stop” is a request. Use the **Stop** button to interrupt them directly.
* **They can speak with their faces and hands.** A resident can choose a gesture on its own or time it to a spoken word. The mouth follows the recorded voice. Both hands support a heavy cube, and the resident can feel what each hand touches.
* **Local voices.** With the voice pack installed, English is spoken by Kokoro, Albanian by Kokoro Shqip and 42 more languages by ZONOS3-Mini, all on your processor. Without it, Windows speech is used. See [Voices](#voices).
* **Conversation.** They can speak, pause, invite someone nearby or leave. In a two-person talk, leaving ends it for both people. A larger group can carry on. A resident can keep a private intention for later. Saying something out loud starts no action. Watch what they choose next to see whether they follow through.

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

**Live microphone.** Switch it on in the chat to see your words appear while you talk. Edit them, send them, or press **Escape** to keep them from being sent. After three seconds of silence the text is sent by itself, but never while you are typing in the chat.

For example: “Leo, walk around the piano twice, then point at Nia”, “follow me”, “Mira, build a house with a lamp at the flag”, “Nia, drive your car to the pond”, “everybody stop”.

* **Order** gives your instruction priority. A resident can report an obstacle or resume a paused order. A second resident still decides whether to join. The studio labels direct actions and voice tests as host overrides.
* **Among themselves they choose.** When one resident asks another, the other one may say no or later.
* Put up the **flag** to show them a place.
* **The door.** One button at the top locks the Egg, calls everybody in first if you like, and opens it again.

## The studio

![The studio](docs/images/studio.jpg)

**Language.** The globe at the top changes the studio, the phone page and the stream view to one of 21 languages, among them Albanian, Arabic, Chinese, English, German, Italian, Japanese and Spanish. The translations were made by a language model. What residents and viewers say is never translated.

Both side panels can be made wider, opened to the full window or hidden.

Long panels are split into subpages. `Ctrl K` finds any control by its name and opens the page it is on, without pressing it. The private Director window has the same panels in categories at its side.

| Tab | What you control |
| --- | --- |
| Chat | Everything said and done, quick orders, private messages |
| Resident | What they feel, want and think, their senses and their life so far. Orders, activities, character, private guidance, notebook, look, voice, what they carry, how fast their hands work |
| Build | 145 blocks and building parts, your own new kinds, 11 free shapes in 10 materials at any size and angle, box fill, ready machines, both printers with their queue, undo |
| Computer | The desks of the residents. With Linux installed you see and use their real Arch Linux screen. The built-in computer is always there too, with Code, Files, Workshop, Block studio, Games, Music, Paint, Notes, Calculator, Camera, Sky and Printer |
| Things | The workshop, shared library, live controls, gadgets, toys and chests |
| Animals | Feed, call and rename the animals, add one or send it to a safe place |
| World | The door, the clock of your PC or your own time, your place on Earth, weather, lights, flag, buildings |
| Boards | Draw on both boards yourself, and look through the album of their work |
| Mind | Any model from your LM Studio with its full context, how many think at once, how freely they think, order or ask, memory limits |
| Stream | OBS link, Twitch, requests, votes, goal, and whether viewers can read their thoughts |
| Settings | Window, sound, microphone, keys, save and reset |
| Recorder | A timeline of the last hour for each resident, with a list of slow or failed steps. Save it as a report |

**Hand pace** in **Resident** lets one of them draw, type and build up to 20 times faster than the others. Speech keeps its normal speed.

The recorder writes what happened to `egg/data/blackbox`, without what anybody said. It keeps at most 14 days or 300 MB.

**Their eyes** shows the world as one of them sees it, with a display of time, direction, temperature, what they hear, smell and feel, and what they want. **Telescope** shows what is in the lens.

In the picture you can select, move, build, remove and use things, or step in and walk around with W A S D. Right-click for more. Levers, buttons, plates, sensors and clocks send power through wires to lamps, doors, pistons, motors, fans, belts and launchers. A chip can run a small program ten times a second.

If an old save has a machine that was damaged by **Move**, the loader recognises its parts and wiring and restores the version number. It keeps unreadable records separately in the save. A studio notice and a console warning identify damaged work. A title or a frame number alone cannot bring back missing strokes.

### Keyboard

| Key | What it does |
| --- | --- |
| `Ctrl` + `K` | Search people, places, tools and actions |
| `Alt` + `1` to `9` | Open one of the first nine tabs |
| `[` and `]` | Close or open the left and right panel. With `Shift` they fill the window |
| `←` `→` on a panel's edge | Make the panel wider or narrower |
| `Enter` | Go to the message box |
| Hold `V` | Speak |
| `T` | Stop everyone |
| `Space` | Pause, or jump while you walk in the world |
| `H` | Hide or show all panels |
| `Escape` | Close a menu or step back |

## Drawing, playing and using the computer

* **Drawing.** A resident can use a board, easel, table, wall, floor or tablet. The 16 tools include pencil, ink, chalk, watercolour, oil, a knife, a smudge tool and an eraser. Pressure, opacity, guides and layers affect the marks. The indoor board and the garden board have separate pages. Open **Boards** to see them and the album.
* **Music.** A resident can write a draft in ABC notation, inspect or replace bars, save a version in the shared songbook, play a part alone or join another player on the beat. Computer playback plays the full arrangement. Playing by hand depends on reach and timing. Piano, guitar, bass, drums, marimba, accordion, harp, strings, wind instruments, drums and claps use recordings. The synthesizer and a wordless voice are made locally.
* **Sound.** The studio has separate levels for speech, instruments, effects and background music. [Who recorded the instruments](docs/CREDITS) is listed. If you stream or publish their music, put those names into your description.
* **Computer.** The studio and the residents share the same desktop. Opening **Code** shows the editor. **Run** executes a limited form of Python inside the Egg. Programs can print results, draw, read keys and the mouse, or use `frame(dt)` for a game. They have their own files and no access to the Windows shell. A resident can read output, inspect an error, edit lines, undo an edit and run a test without adding the test to the saved source. **Workshop** uses a separate design sheet.
* **Phones.** You and every resident have one. Write to one of them or to several, call them, or send a picture. They read and answer when they choose to. A message is never an order. In the studio, open **Phone** for yours.
* **Models.** In the computer's **Model** window a resident writes a short program that builds a solid from simple shapes, turned outlines and cuts. The Egg tells them the size, the weight, loose pieces and closed hollows. They can save it and print it as a real object.

## Two real Linux computers

Leo and Nia can each have their own Arch Linux computer. They see its screen, move the mouse, type and use the terminal. Chromium, Blender, GIMP, a text editor and a few games are installed, and they can install more. The Egg works without them too. Residents then use the built-in computer.

```powershell
py -3.11 egg/linux/setup.py
```

You need Windows with WSL 2, about 25 GB of free disk and at least 5 GB of free memory in WSL. The command makes one separate WSL distribution called `LeoNia` in `egg/data/linux`. If it stops halfway, run it again. Your other distributions and your WSL settings stay as they are, and Windows drives and programs are switched off inside.

* A resident can freeze the system in a state they like and go back to it later. Files on their own drive always stay. Both computers also share one folder.
* Both have internet and can play games with each other over their own network. They cannot reach the other devices in your home.
* `setup.py status` shows what is there, `update` renews the connection to the Egg, and `remove` deletes both computers after asking.

## Arena

The arena stands on the land outside the Egg. Residents can invite each other to boxing, wrestling, fencing, a duel with foam balls, chess, draughts, a race, an obstacle course, basketball, football, tennis, archery, tag, hide and seek, a quiz, a dance contest, and contests with robots and cars. It is sport: nobody is injured, and an invitation can be turned down. You can host a match, show the score and switch to the arena camera.

## Blocks and the two printers

1. In **Build** or **Block studio**, choose a name, a form and a material. Each face can have its own colour or picture. To carve a block, mark solid and empty cells in eight layers of 8 × 8. A custom form can also use a solid saved in the workshop.
2. Add an effect if you want one. A block can react to touch, a footstep or power. Save a version. Earlier versions already used in a wall keep their old appearance and behaviour.
3. The printer in the Egg uses stock. Check the queue and wait for the stack to reach the tray. Collect the stack, place a block from the bag and test it. A design in the library is still just a design.
4. The flying printer builds larger designs outside. Building coordinates count half-metre blocks. A door or pane occupies cells in a wall. A free shape such as a roof can span several cells and turn at an angle. A building program describes the structure. A machine with moving parts and connections belongs in **Workshop**.

## Make a shape or a machine

Open **Things → Workshop**. There are 101 kinds of parts, from frames, wheels and motors to lamps, radios, pumps, pipes, propellers, sensors, screens and robot arms. Residents use the same tools at the computer. They can read the dimensions, connections and faults. With vision on, they also see the workbench. They choose their own designs.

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

**TikTok.** Start the game, then double-click `Start TikTok chat.cmd` (the first time: `py -3.11 egg/tiktok_chat.py --user yourtiktokname`). Viewers write `!` and then anything, for example `!leo what do you think of the sea?` or `!nia draw a cat`. The model already loaded in LM Studio reads each comment and decides whether Leo, Nia or both should hear it. Queue rules: one comment per viewer per minute, two waiting per viewer, repeats, links and rude words are dropped. The queue is shown at `http://127.0.0.1:18961`. It only reads the chat (through the unofficial TikTokLive library) and never posts.

Also from TikTok: `1`, `2` or `3` counts as a vote while a vote is open. Two tick boxes on the status page are remembered. **Thank viewers for gifts, follows and subscriptions** is on at first and uses the same thank-you as Twitch. **Let Leo and Nia read some plain comments** is off at first. When it is on, up to three comments without `!` reach them every 45 seconds as news. They decide themselves whether to answer. While **Hold requests until I allow them** is on, plain comments are not passed on.

Leo and Nia can remember a viewer. When a name comes back, they are told what that name asked, wished for or gave before, and which pieces in the world were made for it. The world keeps the latest 120 names. Starting over with **Everything** forgets them.

The automatic director switches between the people, their work and wider shots. It films a conversation at eye level and keeps the captions below the faces. For a vertical stream, add `&shape=upright` to the copied link and set the OBS browser source to **1080 × 1920**. This uses a 9:16 frame and moves the captions and cast display to fit.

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

Append options to the copied link. Keep the key in that link private.

* The default is `&cam=auto`. Choose `&style=documentary`, `&style=calm` or `&style=lively`. Use `&focus=off` to disable focus blur.
* Use `&cam=wide` for the room, `&cam=Nia` for her eyes or `&follow=Nia` to watch her from outside. On stage use `&cam=stage` for the host's lens or pin `stage-full`, `stage-close` or `stage-orbit`.
* `&ui=minimal` reduces the overlay. `&ui=none` hides it. The stream starts at medium quality and targets 30 frames per second. Try `&quality=high`, `&quality=low` or `&fps=60`. If the frame rate stays low the stream can reduce resolution.
* `&voice=`, `&piano=`, `&effects=` and `&music=` take levels from 0 to 1. The piano setting covers all instruments. `&sound=0` mutes the stream.

**Other platforms.** A local bridge can post chat to `http://127.0.0.1:18960/push?view=YOUR_STREAM_KEY` as `{"platform":"youtube","messages":[{"user":"Ana","text":"!draw a whale"}]}`. Add `"thanks":[{"user":"Ana","what":"followed"}]` for gifts and follows, or `"overheard":[{"user":"Ana","text":"nice sky"}]` for up to three plain comments. The stream key is the `view` value in the stream link.

**Keep it safe.** Names, requests and everything the model says pass a word, link and personal-data filter before they are shown or spoken. It is a safety net and will miss things, so keep your platform's own moderation on. Turn on **Hold requests until I approve them** for a stricter show.

## Voices

```powershell
py -3.11 -X utf8 egg/tts/fetch.py --install
```

This fetches about 1.9 GB, checks every file and builds the speech program on your PC. That last step needs the Visual Studio 2022 Build Tools. Without them, Albanian and the older voices still work.

Under **Settings**, open **Resident voices** to choose a voice and a language for each resident and hear a sample. **The clearest for each language** is the default. It was chosen by letting speech recognisers write down 40 readings per language:

| Language | Older voice, wrong words | New voice, wrong words | Default |
| --- | --- | --- | --- |
| English | 4.5% | 10.7% | Older voice (Kokoro) |
| Albanian | 48.5% | 19.0% | New voice (Kokoro Shqip) |

The other 42 languages were tested with six sentences each. Italian, Tagalog, Spanish and Portuguese came out best. In 20 of them the recogniser made as many mistakes as there were words, and the studio tells you when you pick one. Recognisers make mistakes too, so listen before you use a voice on a stream. [Sources, sizes and licences](docs/VOICE-MODELS.md).

## Models and memory

Open **Mind**, pick any model from your LM Studio and turn on **Always start with this model**. The Egg loads it again at every start. It can run the model in LM Studio itself or in its own private copy. It never unloads a model that you loaded, and it uses the context you gave it there.

**Many at once.** One loaded model can answer several residents in parallel. Choose the number of places and how much each one may read. One place in five stays free for your orders.

These earlier one-minute tests used an RTX 4090. The GPU column includes everything open on the card at the time.

| Mind | Residents | Places | Thoughts a minute | GPU memory |
| --- | --- | --- | --- | --- |
| Qwen3.5 2B in LM Studio | 22 | 16 | 84 | 14.5 GB |
| Qwen3.5 2B, private copy | 20 | 16 | 55 | 14.5 GB |
| Qwen3.5 9B, private copy | 4 | 4 | 24 | 18.6 GB |

Those runs used 7 to 11 GB of app memory. They do not measure the current renderer or predict memory use during a long stream.

The 9B follows orders and builds clearly better. The 2B is for crowds: it is quick, but its sentences and buildings are often odd.

The default limits are 22 GB of total GPU memory and 40 GB of memory for the app. Change them in **Mind** or with `--vram` and `--ram`. Games, OBS and LM Studio count too. If the card goes over the limit and you have not pinned a model, the Egg moves to a smaller one instead of slowing down your stream.

## How it works

The simulation runs once, in a hidden worker page. Bodies walk, collide, grip and reach, and an activity only counts when the engine has measured it. When a resident draws, a model that can see gets a picture of the ink on the board. Every answer is one small decision in a fixed format: the next steps, strokes, blocks, notes or words. The program checks that it is possible, the body carries it out, and the resident is told what really happened, also when it failed.

| Path | Purpose |
| --- | --- |
| [egg/server.py](egg/server.py), [runtime.py](egg/runtime.py) | Local server, save, and the link between the worker and its windows |
| [egg/inference.py](egg/inference.py), [guard.py](egg/guard.py) | Private model process and the memory budget |
| [egg/mind.py](egg/mind.py) | What every thought begins with: the truth about their world, who they are, and their life so far |
| [egg/listen.py](egg/listen.py), [livemic.js](egg/web/livemic.js) | Your voice into text, on the processor |
| [egg/tts](egg/tts) | The local voices |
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
| [egg/web/powers.js](egg/web/powers.js), [pace.js](egg/web/pace.js), [animals.js](egg/web/animals.js) | Energy and focus, hand speed, and the animals |
| [egg/computers.py](egg/computers.py), [egg/linux](egg/linux) | The two Linux computers |
| [egg/blackbox.py](egg/blackbox.py) | The recorder |
| [egg/web/god.js](egg/web/god.js), [app.js](egg/web/app.js), [panels.js](egg/web/panels.js) | Everything the studio can do |
| [egg/web/lang.js](egg/web/lang.js), [egg/web/lang](egg/web/lang) | The 21 languages of the studio |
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

* Three.js r180, GLTFLoader, BufferGeometryUtils and SkeletonUtils are included under the [MIT license](egg/web/vendor/LICENSE). Rapier 0.21.0 uses [Apache 2.0](egg/web/vendor/rapier-LICENSE), and so does [Manifold](egg/web/vendor/manifold/LICENSE).
* The [dressed bodies](egg/tests/lab/make/BODY.md) use the MPFB CC0 base mesh and targets. The [heads](egg/tests/lab/make/head/README.md) use generated portraits of fictional adults and the facial surface of ICT FaceKit Light under the [MIT license](egg/web/models/head-ICT-LICENSE.txt). The hand detail uses a generated reference. The T-shirts and ankle boots come from CC0 packs of the [MakeHuman community](egg/tests/lab/make/wear/SOURCES.md). [Hair](egg/tests/lab/make/hair/README.md), the other clothes, furniture, the house, landscape models and machine parts were made for this project.
* The three [lighting maps](egg/web/textures/sky/README.md) were baked from the forest, sunset and night studio lights distributed with Blender 5.2. The sources are CC0 by Greg Zaal, Poly Haven. The [48 material layers](egg/web/textures/surfaces/README.md) use CC0 scans from ambientCG, project-generated patterns and an original generated [plank image](egg/tests/lab/materials/sources/plank.png).
* The demo pictures, buildings and tunes and the [instrument synthesis](egg/web/instruments.js) are project work. The [sample bank](egg/web/samples/bank.js) holds recordings from Salamander Grand Piano and FluidR3 GM (CC BY 3.0) and the Versilian Community Sample Library (CC0). [Names and terms](docs/CREDITS).
* Windows speech uses installed system voices. The optional [local voices](docs/VOICE-MODELS.md) have separate terms. Kokoro, Kokoro Shqip, ZONOS3-Mini, Misaki and the Omnilingual word timing use Apache 2.0. The ZONOS program and ggml use MIT. The Piper Edon repository uses MIT and its model card lists CC0 training data. The [microphone models](docs/MICROPHONE-MODELS.md) use Apache 2.0 and MIT. [Arch Linux](https://archlinux.org/download/) is downloaded from its own servers during the setup, and each of its programs has its own licence. The host supplies the language model under its own terms.
