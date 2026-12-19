# Leo and Nia

Leo and Nia share a 3D room. Each resident uses a local vision model, contact sensors and a separate memory. Open the room in a browser to walk around, speak to the residents or inspect what each of them can see and remember.

This branch tracks the isolated Evolution Room. The original Awareness Lab has its own port, save, and LM Studio instance. New sessions start with separate bundled grip policies and empty histories.

## Open a running room

Open [the room on this computer](http://127.0.0.1:18755/). The server listens on the loopback interface. Click **Leo** or **Nia**, then **Mind** for their last action, four role reports, context use, both eyes and personal map. Use **Settings** for optional personal advice, local models, senses, variation and reflex strength. **Skills** shows practice and model version history. **Overview** shows the whole room. The top status control pauses and resumes the simulation.

## Start a separate checkout on Windows

The current host uses Python 3.11, an NVIDIA driver with NVML, Chromium with Direct3D 11, and LM Studio with the vision-capable Qwen3.5-2B model downloaded. The local LM Studio command is `lms`. The launcher uses port 1234 and checks that port 18755 is free.

From the repository root in PowerShell, prepare the Python environment.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m playwright install chromium
```

Start the room from the repository root. The launcher prepares the local endpoint and checks or loads two instances of the same weights, `evolution-leo` and `evolution-nia`. Each uses 32,768 context and four parallel predictions. Incompatible aliases are left untouched. The GPU guard reserves 640 MiB below an 18 GB cap for total device use. The server resumes `data/egg-v1.json` if present.

```powershell
.\.venv\Scripts\python.exe -B Start-Awareness.py
```

Voice transcription requires a separate local voice bundle. Text chat works independently. The dependency list covers the core room. Individual research scripts can require additional tools, model caches, local fixtures and paths.

## How a turn works

Each resident has four independent histories per public or private channel. Self reads actual holdings and chooses a focus. Movement suggests an available motion. Decision proposes an intention. Thinking examines the stereo view. All four predictions run concurrently on the same observation. The decision role then integrates the four reports into one validated choice. Numeric actuators can need a final coordinate request. Residents can ignore suggestions, rest or continue what they were doing. Selecting other models in Settings uses the original single decision path. Explicit lab exercises retain their separate consent step.

Each role gets a conservative 8,192-token allowance with a 1,536-token reserve. The client bounds serialized inputs, including image overhead. Old role notes compact at 12 entries or 1,440 bytes in any history. The room drains pending turns, skips a physics tick, preserves recent reports and distinct earlier facts across all four histories in that channel, then resumes. Manual pause is independent. Cancelled, expired, incomplete and superseded turns cannot commit a partial memory. Local saves retain the separate personal map, full chat and selected practice.

The clothed [Blender rigs](room/avatars/Residents.blend) have articulated joints, fingers, fixed toes and facial controls. Skin and garment response use simplified contact regions and deformation. The [counter](room/avatars/Counter.blend) responds to fingertip contact. Seeing the display requires line of sight. Rebuild with Blender using the scripts in [avatars](room/avatars).

[Candidate reports](room/candidates.py) are supplied by an external evaluator in the private data directory. The room checks owner, rig, held-out comparisons, model availability and regressions before changing versions with hands free. It can roll back after inference failures. Reports must come from a trusted evaluator. This branch does not train or overwrite weights.

## Source map

| Path | Purpose |
| --- | --- |
| [room/server.py](room/server.py) | Local web server, simulation host and persistence |
| [room/runtime.js](room/runtime.js) | Simulation clock, controls and room state |
| [room/parallel.py](room/parallel.py) and [room/roleMemory.js](room/roleMemory.js) | Concurrent role requests, context budgets, history and compression |
| [room/intelligence.py](room/intelligence.py) and [room/decision.py](room/decision.py) | Model requests, action validation and learned decisions |
| [room/mind.js](room/mind.js), [room/attention.js](room/attention.js) and [room/spatial.js](room/spatial.js) | Individual observations, attention and memory |
| [room/physical.js](room/physical.js), [room/body.js](room/body.js) and [room/reflex.js](room/reflex.js) | Contact, motion and grip corrections |
| [room/tests](room/tests) and [room/training](room/training) | Test harnesses, existing skill parameters and research tools |
| [room/vendor](room/vendor) | Three.js and its [license](room/vendor/LICENSE) |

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

## What stays local

The save, chat history, private observations, voice bundles, model downloads, captures, test results, local reports and working directories are excluded from version control. Back up the save separately before changing sessions. A clone starts without personal memories.

The original project is separate. Use disposable data for experiments. Review older test scripts for machine-specific paths and ports before running them. No test or training job runs as part of cloning this repository.
