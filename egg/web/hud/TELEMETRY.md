# Studio HUD telemetry

`s` is the current `room.s` and `h` is the current `room.h`. `n` is the display name resolved from the selected stable resident ID for the current owner connection and session. An untagged body needs a world publication paired with that resident's ID. An untagged owner record needs its paired Director publication. Name-only events need an observed publication interval with an unchanged cast and the same resident ID at both ends. A record whose identity cannot be established is withheld.

**Seen** is elapsed Studio time since the viewer sampled a change to that reading. An initial value and equal republications supply no new observation time. **Produced** uses a timestamp from the reading's source. The table says **unmeasured** where no production time is available. World seconds and Studio seconds are separate clocks. Source fields and bounds refer to the producers, including `snapshot.js`, `worker.js`, `public-schema.js`, `joints.js`, `pace.js`, and `picture.js`.

## Inspector rail

| Reading | Source field | Unit and range | Age displayed | Verdict |
|---|---|---|---|---|
| Resident name | `s.minds[n].residentId` and roster key `n` | Stable nonempty ID, display name | None | Stable ID selects the rail. |
| Studio link | `room.live` | Boolean | Live status | Updates independently of frozen readings. |
| Body evidence | Attribution of `s.people[n]` and its XYZ reading | Paired, unmatched, or missing | Seen for XYZ | Header identifies the evidence. |
| Freeze status | Inspector display state | Boolean | None | Available after an observed reading. |
| Model eye frame | Model input frame in `worker.js` and `life.js` | Unavailable | None | Studio receives no matching frame. |
| Latest logged activity | `s.minds[n].recent[].kind` | Public catalog code, last of up to six entries | Produced unmeasured, seen | Uses published kind only. |
| Current operation | `s.people[n].action.op` | Operation ID, 1–40 letters, digits, underscores or hyphens, starting with a letter | Produced unmeasured, seen | Reports the operation code. |
| Request | `h.minds[n].tasks[].{state,status,must,at}` | Lifecycle enum and order flag, listing time in nonnegative world seconds | Listing age when supplied, status production unmeasured, seen | Only nonsecret requests with matching owner evidence. |
| Outcome | `h.minds[n].last.ok` | Boolean | Produced unmeasured, seen | Reports the last operation result. |
| World event | `s.events[].{id,residentId,who,kind,at}` | Known event kind, nonnegative world seconds, up to 24 published events | Produced from event time against `s.time`, seen | Stable attribution required. No event text displayed. |
| Resident processing | `s.minds[n].thinking` | Nonempty marker, null or false | Produced unmeasured, seen | Marker reports resident processing. |
| Activity kind | `s.minds[n].doing.{kind,at}` | Public catalog code, optional activity clock start in nonnegative world seconds | Activity clock start or unmeasured, seen | Secret records and extra fields are withheld. |
| Speaking flag | `s.people[n].speaking` | Boolean, compact omission means false | Produced unmeasured, seen | Malformed data is invalid. |
| World position | `s.people[n].{x,y,z}` | Finite world XYZ in metres | Produced unmeasured, seen | Requires matched body evidence. |
| Right hand held item | `s.people[n].held` | Item ID or compact empty state | Produced unmeasured, seen | Malformed data is invalid. |
| Left hand held item | `s.people[n].heldLeft` | Item ID or compact empty state | Produced unmeasured, seen | Malformed data is invalid. |
| Left hand supporting | `s.people[n].{brace,held}` | Left brace and right-hand item ID | Produced unmeasured, seen | Shown when left hand supports the held item. |
| Right palm | `s.people[n].hand` and optional `.goals.right` | Finite XYZ in metres | Produced unmeasured, seen | Achieved point and same-body target when supplied. |
| Left palm | `s.people[n].left` and optional `.goals.left` | Finite XYZ in metres | Produced unmeasured, seen | Achieved point and same-body target when supplied. |
| Right elbow | `s.people[n].elbows.right` and optional `.goals.rightElbow` | Finite XYZ in metres | Produced unmeasured, seen | Achieved point and same-body target when supplied. |
| Left elbow | `s.people[n].elbows.left` and optional `.goals.leftElbow` | Finite XYZ in metres | Produced unmeasured, seen | Achieved point and same-body target when supplied. |
| Right foot | `s.people[n].feet.right` and optional `.goals.rightFoot` | Finite XYZ in metres | Produced unmeasured, seen | Achieved point and same-body target when supplied. |
| Left foot | `s.people[n].feet.left` and optional `.goals.leftFoot` | Finite XYZ in metres | Produced unmeasured, seen | Achieved point and same-body target when supplied. |
| Right knee | `s.people[n].knees.right` and optional `.goals.rightKnee` | Finite XYZ in metres | Produced unmeasured, seen | Achieved point and same-body target when supplied. |
| Left knee | `s.people[n].knees.left` and optional `.goals.leftKnee` | Finite XYZ in metres | Produced unmeasured, seen | Achieved point and same-body target when supplied. |
| Pose diagram | Valid achieved and target points above | Auto-scaled world X/Y projection | Pose-row ages | Paths are cleared on resident change or loss of evidence. |
| Joint angles | `s.people[n].joints` | Degrees, per-joint bounds in `jointLimits` | Produced unmeasured, seen | Unknown slots and out-of-range angles invalidate the row. |
| Applied face channels | Final render weights in `face.js` | Unavailable | None | Studio snapshot supplies no applied weights. |
| Energy | `s.minds[n].mood.energy` or matched `h.minds[n].mood.energy` | Score 0–100 | Produced unmeasured, seen | Owner fallback for an omitted public value. |
| Focus | `s.minds[n].mood.focus` or matched `h.minds[n].mood.focus` | Score 0–100 | Produced unmeasured, seen | Owner fallback for an omitted public value. |
| Fun | `s.minds[n].mood.fun` or matched `h.minds[n].mood.fun` | Score 0–100 | Produced unmeasured, seen | Owner fallback for an omitted public value. |
| Social | `s.minds[n].mood.social` or matched `h.minds[n].mood.social` | Score 0–100 | Produced unmeasured, seen | Owner fallback for an omitted public value. |
| Creativity | `s.minds[n].mood.create` or matched `h.minds[n].mood.create` | Score 0–100 | Produced unmeasured, seen | Owner fallback for an omitted public value. |
| Beacon activity | `s.minds[n].label` | Fixed public label enum | None | Uses the public schema's label allowlist. |
| Beacon speaking marker | Attributed `s.people[n].speaking` | True only | None | Shows a supplied speaking flag. |
| Beacon processing marker | `s.minds[n].thinking` | Nonempty marker only | None | Shows published processing evidence. |

## Diagnostics strip

| Reading | Source field | Unit and range | Age displayed | Verdict |
|---|---|---|---|---|
| Draw rate on handle | Successful `scene.render` callbacks in `app.js` | Draws/s, positive intervals over up to 2 Studio seconds | Produced from final sampled draw, in tooltip | Measures draws in this window. |
| Viewer draw rate | Same successful `scene.render` intervals | Draws/s, positive intervals over up to 2 Studio seconds | Produced from final sampled draw, seen | Viewer-local measurement. |
| Latest frame interval | Last pair of sampled draws | Positive ms | Produced from final sampled draw | Viewer-local measurement. |
| Peak frame interval | Maximum sampled draw interval | Positive ms over up to 2 Studio seconds | End of sample window | Peak over retained intervals. |
| Frame interval chart | Retained successful draw intervals | 0–50 ms displayed, over up to 2 Studio seconds | Relative horizontal axis | Plot clips at 50 ms. |
| Picture quality tier | `scene.picture.info().quality` | Low, medium, high, cinema | Produced unmeasured, seen | Current reported renderer tier. |
| Pictures drawn | `scene.picture.info().pictures` | Nonnegative integer, cumulative viewer pictures | Produced unmeasured, seen | Counts non-destination pictures. |
| Scene pass draw calls | `scene.picture.info().render.calls` | Nonnegative integer, calls per geometry pass | Produced unmeasured, seen | Can come from a destination render. |
| Scene pass triangles | `scene.picture.info().render.triangles` | Nonnegative integer, triangles per geometry pass | Produced unmeasured, seen | Can come from a destination render. |
| Scene pass points | `scene.picture.info().render.points` | Nonnegative integer, points per geometry pass | Produced unmeasured, seen | Can come from a destination render. |
| Scene pass lines | `scene.picture.info().render.lines` | Nonnegative integer, lines per geometry pass | Produced unmeasured, seen | Can come from a destination render. |
| Allocated textures | `scene.picture.info().memory.textures` | Nonnegative integer, texture count | Produced unmeasured, seen | Renderer resource count. |
| Allocated geometries | `scene.picture.info().memory.geometries` | Nonnegative integer, geometry count | Produced unmeasured, seen | Renderer resource count. |
| Last state change seen by Studio | Compared world time, pause, processing, attributed positions and speed | Elapsed Studio seconds, nonnegative | Seen only | Equivalent values leave this age alone. |
| Studio link | `room.live` | Boolean | Live status | Updates at the connection boundary. |
| World clock | `s.time` | Finite nonnegative world seconds | Produced unmeasured, seen | Displays the world clock value. |
| World speed | `h.worldSpeed` | 0.05–40× | Produced unmeasured, seen | Displays the current owner speed reading. |
| Paused | `s.paused` | Boolean | Produced unmeasured, seen | Unknown and invalid readings are distinct from false. |
| Resident processing | `s.minds[n].thinking` for identified residents | Resident names, retained partial-coverage indication | Produced unmeasured, seen | Reports residents with a processing marker. |
| Residents reporting / total | Attributed usable `s.people[n]` and stable IDs in `s.minds` | Count pair, 0 ≤ reporting ≤ total | Produced unmeasured, seen | Missing roster or bodies are unmeasured. |
