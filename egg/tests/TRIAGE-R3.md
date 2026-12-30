# R3 triage before repairs

Compared with 530512b in review-notes/released/egg. I redirected the R2 evening and studio harnesses to those modules. I used the release's normal orders, explicit “after” plans and “later” hearings where expiry creates a paused row instead of a renewed hearing. Clocks, rendering, providers, sockets and save replies were local doubles. The flush used the real recorder.

| R2 | Class | Released result |
|---|---|---|
| 1 | SAME AS RELEASED | A walk at 0 and deferred “Please quit walking” at 0.90 both reached disk. Manual reconnect cleared the hearing and Nia travelled another 0.95 m. The judge's unsent marker belongs only to test builds. Release saves can still contain a later hearing without a given number. |
| 2 | SAME AS RELEASED | A 30° turn saved after five ticks ended at 60°. Uninterrupted it ended at 30°. |
| 3 | SAME AS RELEASED | An “after” walk began after the turn on reload. The control requested an act decision instead. |
| 4 | SAME AS RELEASED | Stop and Pause during a four-row recorder write were ignored. The order remained on disk and the game reopened running. |
| 5 | SAME AS RELEASED | Neither chat nor panel addition survived a refused quit. Only generic save errors appeared. |
| 6 | SAME AS RELEASED | The repeated Second click paused Garden and activated Second again. |
| 7 | REGRESSION | Active drop removed the row with zero further travel. Finished drop also removed the row. |
| 8 | SAME AS RELEASED | Expiry itself paused Door. With an older attend hearing, 16 more attend answers left Garden active with 18 hearings and no act. |
| 9 | SAME AS RELEASED | Paused chat was transient. With four real later hearings the promise produced neither a fifth hearing nor a task. |
| 10 | SAME AS RELEASED | The old transcript sent a walk. Four-field chat omitted mode. Both directions followed the other window's setting. |
| 11 | SAME AS RELEASED | Only uninterrupted play and stopping Leo delivered Nia's secret. Restart and model switch lost it. |
| 12 | SAME AS RELEASED | Skills reset erased a deferred private hearing and kept the chat. |
| 13 | SAME AS RELEASED | Disk held Untitled, live draft next. The released Save now button reports success immediately. |

The older storage cases below are classification only. The Python probe used temporary data under egg, disabled sockets and simulated the interrupt.

| JOIN | Class | Released result |
|---|---|---|
| 6 | SAME AS RELEASED | Two posts, then conflict permanently prevented retry and quit. |
| 8 | SAME AS RELEASED | Ctrl+C timed out at 12 seconds, closed and printed Saved. Goodnight. |
| 9 | SAME AS RELEASED | Two Rooms each accepted revision zero. Time fell from 300 to 2. |
| 10 | NEW BEHAVIOUR | No worlds module or safe-copy rotation and recovery command. The server has separate JSON backups. |
| 11 | NEW BEHAVIOUR | No archive copy recovery or verification path to truncate. |
| 12 | REGRESSION | Vault trimmed the torn tail and stored the new row twice without error at 219 bytes under a 309-byte cap. |
