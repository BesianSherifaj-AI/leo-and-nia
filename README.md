# Leo and Nia

Leo and Nia share a 3D room. Each resident uses a local vision model, contact sensors and a separate memory. Open the room in a browser to walk around, speak to the residents or inspect what each of them can see and remember.

This repository tracks the isolated Awareness Lab. The first commit captures the running code before further development. Session data stays on the computer that runs the room.

## Open a running room

Open [the room on this computer](http://127.0.0.1:18749/). The server listens on the loopback interface. Click **Leo** or **Nia**, then **Mind** to see that resident’s personal map and attention. **Overview** shows the whole room. The top status control pauses and resumes the simulation.

## Start a separate checkout on Windows

The current host uses Python 3.11, an NVIDIA driver with NVML, Chromium with Direct3D 11, and LM Studio with the vision-capable Qwen3.5-2B model downloaded. The local LM Studio command is `lms`. The room expects the model identifier `egg-awareness` on port 1234. Keep port 18749 free. If another copy already owns it, leave that session alone.

From the repository root in PowerShell, prepare the Python environment.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m playwright install chromium
```

**Fresh checkout.** Start the local LM Studio server on port 1234. Check `lms ps` first. If the alias is missing and the machine has enough GPU memory, load it once.

```powershell
lms load qwen3.5-2b --gpu max -c 4096 --parallel 2 --identifier egg-awareness -y
```

Start the room from the repository root. The server initializes a new room when the local save is absent.

```powershell
.\.venv\Scripts\python.exe -B -u -X utf8 room\server.py
```

**Existing local session.** With a matching `data/egg-v1.json`, the convenience launcher checks for a running instance and prepares the model before startup.

```powershell
.\.venv\Scripts\python.exe -B Start-Awareness.py
```

Voice transcription requires a separate local voice bundle. Text chat works independently. The dependency list covers the core room. Individual research scripts can require additional tools, model caches, local fixtures and paths.

## Source map

| Path | Purpose |
| --- | --- |
| [room/server.py](room/server.py) | Local web server, simulation host and persistence |
| [room/runtime.js](room/runtime.js) | Simulation clock, controls and room state |
| [room/intelligence.py](room/intelligence.py) and [room/decision.py](room/decision.py) | Model requests, action validation and learned decisions |
| [room/mind.js](room/mind.js), [room/attention.js](room/attention.js) and [room/spatial.js](room/spatial.js) | Individual observations, attention and memory |
| [room/physical.js](room/physical.js), [room/body.js](room/body.js) and [room/reflex.js](room/reflex.js) | Contact, motion and grip corrections |
| [room/tests](room/tests) and [room/training](room/training) | Test harnesses, existing skill parameters and research tools |
| [room/vendor](room/vendor) | Three.js and its [license](room/vendor/LICENSE) |

## What stays local

The save, chat history, private observations, voice bundles, model downloads, captures, test results, local reports and working directories are excluded from version control. Back up the save separately before changing sessions. A clone starts without personal memories.

The original project is separate. Use disposable data for experiments. Review older test scripts for machine-specific paths and ports before running them. No test or training job runs as part of cloning this repository.
