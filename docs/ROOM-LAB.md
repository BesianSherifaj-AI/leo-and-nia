# Leo and Nia

Leo and Nia share a 3D room. Each resident uses a local vision model, contact sensors and a separate memory. Open the room in a browser to walk around, speak to the residents or inspect what each of them can see and remember.

This checkout contains the enlarged Egg with its own port and save folder. The desktop launcher assigns private LM Studio instance names on every run. Captures, local saves, model downloads and reports stay outside Git.

## Play on Windows

Double-click **Leo & Nia Awareness** on the desktop. The controller checks GPU space, loads the models and opens the room in Chrome after the first successful save. It uses the default browser if Chrome is unavailable. The simulation runs locally and needs no cloud instance. Starting the controller is the only step that loads the models.

* Each resident has a Qwen3.5 2B vision and movement instance with four prediction slots. A shared Qwen3.5 9B instance uses two slots for evidence selection and dialogue. Each request carries its own resident's context. The server checks the returning model identifier.
* Use **Offload** beside **Lab**, or **Save & offload** in the taskbar controller. Closing the controller also requests a save and offload. Closing a browser tab or pausing the world leaves the controller running. Use **Open room** to return.
* Offload takes a final snapshot, checks the save and releases the three room instances. Other LM Studio workloads and model files stay in place. If the save fails, retry from the controller. It will offer to keep the last autosave if you choose to stop anyway.
* The launcher keeps the existing 18 GB total GPU usage limit. If the GPU is busy, finish other GPU work before retrying. See `data/launcher.log` for startup errors. The authoritative save is `data/egg-v1.json`.

## Open a running room

Open [the room on this computer](http://127.0.0.1:18785/). The server listens on the loopback interface. Click **Leo** or **Nia**, then **Mind** for their last action, four role reports, context use, both eyes and personal map. Use **Settings** for optional personal advice, local models, senses, variation and reflex strength. **Skills** shows practice and model version history. **Overview** shows the whole room. The top status control pauses and resumes the simulation.

## Start a separate checkout on Windows

The Windows setup uses Python 3.11 with Tk, an NVIDIA driver with NVML, Playwright Chromium with Direct3D 11 and LM Studio with the `lms` command. Check `lms ls` for the vision-capable `qwen3.5-2b` and `qwen3.5-9b`. The desktop setup uses Q4_K_M files from lmstudio-community and unsloth respectively. The 9B file matches the cloud revision below. LM Studio uses loopback port 1234 and the room uses port 18785.

From the repository root in PowerShell, prepare the Python environment.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m playwright install chromium
.\Install-Desktop.ps1 -Awareness
```

The installer only creates the shortcut. To use the hybrid controller directly, run `.\.venv\Scripts\pythonw.exe -B -X utf8 Start-Awareness.py --desktop`. For an offline check of routing and shutdown with simulated model responses run `.\.venv\Scripts\python.exe -B room/tests/desktop_offline.py`.

### Legacy 2B foreground mode

The following command uses the original two 2B instances, `evolution-leo` and `evolution-nia`, without desktop offload controls. Those aliases are shared with the older Evolution checkout. Keep only one room active at a time.

```powershell
.\.venv\Scripts\python.exe -B Start-Awareness.py
```

Voice transcription requires a separate local voice bundle. Text chat works independently. The dependency list covers the core room. Individual research scripts can require additional tools, model caches, local fixtures and paths.

## How a turn works

Address either resident privately or speak within earshot. A direct player “Stop now” cancels outstanding work immediately, including an unfinished model call, and preserves an existing grip. It briefly interrupts movement. To freeze the full simulation, use Pause. Other instructions go through the normal decision process. A reach only receives credit for contact with its target. Visible hands next to a visible object help each resident recognize a competing pickup without access to the other's private state.

Each resident has four independent histories per public or private channel. Self reads actual holdings and chooses a focus. Movement suggests an available motion. Decision proposes an intention. Thinking examines the stereo view. All four predictions run concurrently on the same observation. The decision role then integrates the four reports into one validated choice. Numeric actuators can need a final coordinate request. Residents can ignore suggestions, rest or continue what they were doing. Selecting other models in Settings uses the original single decision path. Explicit lab exercises retain their separate consent step.

Each role gets a conservative 8,192-token allowance with a 1,536-token reserve. The client bounds serialized inputs, including image overhead. Old role notes compact at 12 entries or 1,440 bytes in any history. The room drains pending turns, skips a physics tick, preserves recent reports and distinct earlier facts across all four histories in that channel, then resumes. Manual pause is independent. Cancelled, expired, incomplete and superseded turns cannot commit a partial memory. Local saves retain the separate personal map, full chat and selected practice.

The clothed [Blender rigs](../room/avatars/Residents.blend) have articulated joints, fingers, fixed toes and facial controls. Skin and garment response use simplified contact regions and deformation. The [counter](../room/avatars/Counter.blend) responds to fingertip contact. Seeing the display requires line of sight. Rebuild with Blender using the scripts in [avatars](../room/avatars).

[Candidate reports](../room/candidates.py) are supplied by an external evaluator in the private data directory. The room checks owner, rig, held-out comparisons, model availability and regressions before changing versions with hands free. It can roll back after inference failures. Reports must come from a trusted evaluator. This branch does not train or overwrite weights.

## Intentions and physical skills

The room assigns no exploration objective. Each resident can choose a direction or rest. A direct request takes priority until the measured action succeeds, the player cancels, a partner declines or recovery runs out of useful attempts. A request can constrain the available motors. New observations can invalidate stale decisions. Grip, movement and contact readings determine results. A requested offer can be heard during voluntary movement. Transferring an object still needs a separate decision from the listener.

The authoritative save is `data/egg-v1.json`. The server writes `Leo.json` and `Nia.json` next to it as personal views and regenerates them from the save. Each includes personal material. Keep the data directory private. A new checkout has no practice conversations.

The larger room adds three steps, parallel bars and a weighted crate. Try “climb the steps”, “grip the parallel bars”, “push the crate”, “salute”, “point”, “wave” or “jump”. Trained settings in `room/training/motion-*.json` are checked against five unseen layouts per skill and per owner. Use **Skills** to undo a transfer. Set `SIM_MOVEMENT=0` before starting to skip new imports. This keeps existing saved practice.

## Reproduce the cloud tests

Use a disposable checkout with two NVIDIA GPUs, NVML, Vulkan, Node 24, Python 3.12, aiohttp, Playwright Chromium, NumPy and Pillow. The test host used Blender 4.5.3 through its Python module to build the avatars. Use FFmpeg for the silent replay. The Linux room checks both GPUs and requires NVIDIA WebGL. For the tested backend run llama.cpp b13489 with the Qwen3.5-2B Q4_K_M weights and matching F16 multimodal projector. In separate shells run these commands from the checkout with the models and llama-server already available.

```bash
CUDA_VISIBLE_DEVICES=0 llama-server -m models/Qwen3.5-2B-Q4_K_M.gguf --mmproj models/mmproj-F16.gguf -ngl 99 -np 4 -c 32768 --reasoning off --no-webui --alias evolution-leo --host 127.0.0.1 --port 19130
CUDA_VISIBLE_DEVICES=1 llama-server -m models/Qwen3.5-2B-Q4_K_M.gguf --mmproj models/mmproj-F16.gguf -ngl 99 -np 4 -c 32768 --reasoning off --no-webui --alias evolution-nia --host 127.0.0.1 --port 19131
python -B room/cloud_gateway.py
SIM_PORT=18785 SIM_DATA=trials/pair python -B room/server.py
```

The adapter accepts only the two configured aliases on loopback port 1234. Keep all ports private. The live scripts reset the target room, so point them only at the disposable server. Run one client at a time. Use a fresh output path per run.

```bash
mkdir -p results
python -B room/tests/cloud_observe.py 18785 results/transfer6 --cases Leo-pen,Nia-apple,Leo-apple,Nia-pen,explore --seconds 65
python -B room/tests/cloud_live.py --first 18785 --pair --speed 2 --timeout 36 --out results/paired3.jsonl --cases salute+jump,wave+point,carry+drop,drop+carry,climb+grip_bars,grip_bars+climb,push+button,button+push,cancel+cancel,jump+salute,point+wave
python -B room/tests/cloud_view.py 18785 results/view
python -B room/tests/cloud_reel.py results/view
python -B room/tests/cloud_observe.py 18785 results/post --cases explore --seconds 55
python -B room/tests/cloud_observe.py 18785 results/transfer7 --cases Nia-pen,Leo-pen,Nia-apple,Leo-apple
python -B room/tests/cloud_observe.py 18785 results/transfer8 --cases Nia-pen,Leo-pen,Nia-apple,Leo-apple
python -B room/tests/train_arena.py Leo --output-dir results/practice
python -B room/tests/train_arena.py Nia --output-dir results/practice
```

For paired solo tests start two independent rooms on consecutive ports with different `SIM_DATA` folders, the first with `SIM_SOLO=Leo` and the second with `SIM_SOLO=Nia`. Omit `--pair` and specify the first port. Use `room/tests/cloud_suite.py` with an output directory followed by test filenames. Relative output paths for that runner resolve from `room/`. The arrival and pickup tests require `EGG_SNAPSHOT` pointing to a disposable paired save.

To record chat, pause a disposable room with both residents in their starting positions. Run `python -B room/tests/cloud_chat.py 18785 results/view` and then `ffmpeg -ss 8 -i results/view/chat.mp4 -frames:v 1 results/view/chat.jpg`. The video captures the full browser, including the chat log. Use a clean test room. The report generator assembles the archived study, including earlier trials and restart evidence. To rebuild the archived page, run `python -B room/tests/cloud_report.py --root evidence/export/results` from this checkout.

## Source map

| Path | Purpose |
| --- | --- |
| [room/server.py](../room/server.py) | Local web server, simulation host and persistence |
| [room/runtime.js](../room/runtime.js) | Simulation clock, controls and room state |
| [room/parallel.py](../room/parallel.py) and [room/roleMemory.js](../room/roleMemory.js) | Concurrent role requests, context budgets, history and compression |
| [room/intelligence.py](../room/intelligence.py) and [room/decision.py](../room/decision.py) | Model requests, action validation and learned decisions |
| [room/mind.js](../room/mind.js), [room/attention.js](../room/attention.js) and [room/spatial.js](../room/spatial.js) | Individual observations, attention and memory |
| [room/physical.js](../room/physical.js), [room/body.js](../room/body.js) and [room/reflex.js](../room/reflex.js) | Contact, motion and grip corrections |
| [room/tests](../room/tests) and [room/training](../room/training) | Test harnesses, existing skill parameters and research tools |
| [room/vendor](../room/vendor) | Three.js and its [license](../room/vendor/LICENSE) |

## Verification

Run from the repository root with the prepared Python environment. The last probe calls both loaded LM Studio instances with a synthetic scene. It leaves both saves unchanged.

```powershell
node room/tests/roles.mjs
node room/tests/awareness.mjs
python -B room/tests/parallel_roles.py
python -B room/tests/grip_evolution.py
python -B room/tests/paired_motion.py
python -B room/tests/pen_exchange.py
python -B room/tests/counter_room.py
python -B room/tests/evolution_room.py
python -B room/tests/parallel_live.py
```

The grip replay compares a collision with the supporting reflex off and on. These controlled motions test capability. Live behavior is stochastic. Residents can repeat a choice, misidentify an object or produce an invalid response. The inspector separates proposals from accepted actions and physical results.

## Run several cloud rooms at once

The Linux-only `SIM_CLOUD_REPLICA` setting selects an isolated gateway and model pair per room. Leave it unset for normal local use. Each pair needs its own two llama-server processes as above. For replica index i from 0 to 5, use port 19130 + 2i for Leo on GPU 0 and 19131 + 2i for Nia on GPU 1. Keep the same two aliases. Set `SIM_CLOUD_REPLICA=$i` on **both** the gateway and the room server. Use port 18800 + i for the room and a different `SIM_DATA` folder for each. The first gateway listens on 1234 and the others on 19200 + i. All interfaces stay on loopback. The replica mode reserves at least 2 GiB on the smaller GPU for headroom. Check actual free memory before starting more model processes.

After the workers are ready, run the benchmark from the checkout. It resets each disposable room, sends three pairs of chat requests per room, samples both GPUs and the gateways, saves physical outcomes and pauses the rooms. Select the number of active rooms and a new results directory for each run.

```bash
python -B room/tests/cloud_scale.py 1 results/scale/n1
python -B room/tests/cloud_scale.py 3 results/scale/n3
python -B room/tests/cloud_scale.py 6 results/scale/n6
```

Compare verified completions per minute, median decision time, expired responses and errors in `metrics.json`. A single room minimizes contention for a person playing live. Use parallel rooms for repeatable batch tests. Pausing a room leaves its models loaded. Stop the workers and the rental separately after saving the results.

### Conversations and voluntary cooperation

The player can still give physical instructions. During a question the resident can keep moving. Each resident assembles a short history by speaker and channel, remembers their own recent words and can update a temporary account of a story before speaking. That account cannot change a held object or issue a movement. Nearby residents can address each other, hear a reply while busy and choose a follow-up. Private exchanges stay in their own lane.

When a topic returns, the resident can recall a related question and their actual spoken reply from up to 24 recent exchanges within ten simulated minutes. The lookup uses shared words and can miss paraphrases. Private and shared speech have separate lookups. A requested offer can also reach someone carrying another object. They can defer, decline or use a ready pocket. Storing an object leaves the offer undecided. Acceptance still needs a free hand.

An offer has an ID and expires. The receiving resident can accept, decline or wait. Each side sees progress and can withdraw. A stale decision cannot accept a replacement offer. A verbal claim of success cannot transfer a physical object. The existing movement constraints and grip checks remain in force. The test prompts and expected answers live under `room/tests`.

For the optional split configuration, keep six gateways and six independent pairs of residents. Set `SIM_CLOUD_SPEECH=1` and the matching `SIM_CLOUD_REPLICA` on every Linux gateway. Keep these servers on loopback.

* Start only the first three pairs of 2B vision models on ports 19130 through 19135. Use `-np 8 -c 65536`. Rooms with indices i and i+3 share the corresponding pair. They send separate requests.
* Add two text servers with the same aliases on 19230 and 19231 for evidence selection and speech. The tested model was Qwen3.5-9B Q4_K_M from `unsloth/Qwen3.5-9B-GGUF` revision `3885219b6810b007914f3a7950a8d1b469d598a5`. Use `-np 6 -c 49152 --cache-ram 0` without an image projector. Keep reasoning mode off on both sizes. Each slot has 8,192 tokens with 1,536 reserved.
* The four roles remain separate and the final decision still goes through the action validator. The gateway leaves the normal two-model setup unchanged when the split option is unset. There is no weight training.

Run the following suites one at a time against **six disposable pairs**. Each command drives all six rooms in parallel. The language, relay and inventory tests clear the residents' memories. Use a new output folder for each run.

```bash
python -B room/tests/cloud_reasoning.py results/logicC12 --seed 728
python -B room/tests/cloud_reasoning.py results/holdoutC12 --seed 9317
python -B room/tests/cloud_reasoning.py results/novelC12 --generalize --seed 3905
python -B room/tests/cloud_relay.py results/relayC12
python -B room/tests/cloud_relay.py results/choiceC12 --choose
python -B room/tests/cloud_continuity.py results/continuityC12 --seed 21143
python -B room/tests/cloud_continuity.py results/continuityNewC12 --seed 57129
# Start new disposable pairs with the initial hand skills before each of the next two commands.
python -B room/tests/cloud_dialogue.py 6 results/dialogStrong
python -B room/tests/cloud_free.py results/freeC12 --seconds 90
python -B room/tests/social_metrics.py language logicC12 holdoutC12 novelC12
```

The first relay test asks the speaker to pass on a meeting place. In the second, the speaker chooses it. A successful exchange needs a recorded statement, an audible memory and a matching answer. The language tests score the requested word alone and also count answers containing that word with no other candidate. A response to a peer is measured separately from its relevance. Inspect the saved transcripts. The handoff tests use `cloud_observe.py` with fresh pairs and four trials per pair, retaining personal memory between attempts.

#### Reproduce the six-room comparison

The standard split run places Leo’s servers on GPU 0 and Nia’s on GPU 1. For the alternate placement, keep the same ports, aliases, scene, slots and time limits. Set `CUDA_VISIBLE_DEVICES=0` on the five vision servers on ports 19130 through 19134. Use `CUDA_VISIBLE_DEVICES=1` on port 19135 and the two speech servers. This leaves space for rendering on GPU 0. Check free memory first. Repeat the three language runs, both relays and unprompted observation with fresh pairs and suffix C15. No room code or live player data needs to change.

Run the offline report from the source directory against the extracted evidence. Use the path to the results directory for `--root`. Reports include failed responses and refusals. The extra conversation prompt was evaluated separately.

```bash
python -B room/tests/social_report.py --root results --version C12 --model "Split 9B" --relay relayC12 --dialog dialogStrong --hand strong --speed speedStrong --revised C4 --small-free C3 --small-hand twin12 --small-dialog dialogTwin --small-speed speedTwin --suite socialRetest --exploratory Sample --placement C15 --note "The revised 2B physical run predates the final speech recall adjustment. The split run includes a later fix for footsteps without an identified source."
```

#### Overlap conversation and movement

For the cloud experiment, use the standard split placement above. Also set `SIM_CLOUD_DUET=1` **on the room servers and gateways** before starting them. Each process needs its own matching `SIM_CLOUD_REPLICA` and `SIM_CLOUD_SPEECH=1`. These variables apply to Linux replicas only. The desktop controller uses the same dialogue logic with a separate LM Studio transport.

* On an ordinary public turn, 9B considers recent public speech and current evidence while 2B handles movement, vision and body awareness. Silence is an available model response. Another person can respond to a statement at any depth. Neither a question mark nor a fixed number of turns determines when the exchange ends.
* During player questions that permit only continuing current work, 9B can answer in the first batch. If it asks for sensory evidence, a further pass sees the new observation. Movement requests, active exchanges and pending offers keep their existing decision and validation paths.
* Public questions can draw on the last eight audible lines with speaker labels. Private turns use their own history. The answering model gets live hand evidence next to the question. The room no longer writes an inventory answer for it in this mode.
* The extra coordinate request for free movement keeps contact, clearance, joint limits and visible points. The five-second freshness check still applies. An expired or incomplete response cannot move the body or speak.
* The renderer commits one complete turn after its freshness, grip, consent and revision checks. The model's draft and its temporary account of a story are discarded. A new public line cannot read the private dialogue lane. No model weights change.

Use six disposable pairs. Run the open observations before directed tests. Use clean pairs for movement, inventory and handoffs before the language probes clear their skills. For the comparison report, use the same language and relay commands above with the suffix `Final`, plus a fresh generalization set with seed 11377. Keep both sets of raw results outside Git.

```bash
python -B room/tests/cloud_free.py results/freeFinal --seconds 90
python -B room/tests/cloud_free.py results/againFinal --seconds 90
python -B room/tests/cloud_free.py results/longLong --seconds 180
python -B room/tests/cloud_recap.py results/longLong results/recapLong
python -B room/tests/cloud_reasoning.py results/freshFinal --generalize --seed 11377
python -B room/tests/duet_report.py results ../social/results watch/duet/index.html
```

The report reads `speedFinal`, `inventoryFinal`, `handFinal-0` through `handFinal-5`, `logicFinal`, `holdoutFinal`, `novelFinal`, `relayFinal`, `choiceFinal`, `continuityFinal`, `delayedFinal`, and `regressFinal/summary.json`. Use `--tag` to replace the Final suffix and `--extended` to replace Long in the three-minute observation and recall check. It compares equal observation lengths. A reply link requires a matching utterance from the other person. The new observer also records the parent event ID and receipt time. Read the transcripts to assess relevance and factual grounding.

## What stays local

The save, chat history, private observations, voice bundles, model downloads, captures, test results, local reports and working directories are excluded from version control. Back up the save separately before changing sessions. A clone starts without personal memories.

The original project is separate. Use disposable data for experiments. Review older test scripts for machine-specific paths and ports before running them. No test or training job runs as part of cloning this repository.
