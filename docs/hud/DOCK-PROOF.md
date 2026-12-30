# Searchable Control Dock offline proof

47 of 50 catalogue entries routed to settings.apply have individual controls. Each row records an acknowledged change and an acknowledged restoration, with both values confirmed by subsequent authoritative reads. Ticks are worker boundary numbers in the isolated fixture.

| Option | Old | New | Applied tick | Read back | Restored readback | Restore tick |
| --- | --- | --- | ---: | --- | --- | ---: |
| `settings.approve` | `false` | `true` | `2` | `true` | `false` | `3` |
| `settings.auto` | `false` | `true` | `4` | `true` | `false` | `5` |
| `settings.bodies` | `"real"` | `"simple"` | `6` | `"simple"` | `"real"` | `7` |
| `settings.book` | `2400` | `300` | `8` | `300` | `2400` | `9` |
| `settings.bubbles` | `true` | `false` | `10` | `false` | `true` | `11` |
| `settings.captions` | `true` | `false` | `12` | `false` | `true` | `13` |
| `settings.chatty` | `1` | `0` | `14` | `0` | `1` | `15` |
| `settings.figures` | `false` | `true` | `16` | `true` | `false` | `17` |
| `settings.freeEnergy` | `false` | `true` | `18` | `true` | `false` | `19` |
| `settings.gather` | `false` | `true` | `20` | `true` | `false` | `21` |
| `settings.goal.label` | `"Proof baseline"` | `"Dock proof"` | `22` | `"Dock proof"` | `"Proof baseline"` | `23` |
| `settings.goal.mode` | `"manual"` | `"builds"` | `24` | `"builds"` | `"manual"` | `25` |
| `settings.goal.now` | `1` | `0` | `26` | `0` | `1` | `27` |
| `settings.goal.target` | `10` | `1` | `28` | `1` | `10` | `29` |
| `settings.heat` | `1` | `0.3` | `30` | `0.3` | `1` | `31` |
| `settings.hidePlace` | `true` | `false` | `32` | `false` | `true` | `33` |
| `settings.language` | `""` | `"Dock proof"` | `34` | `"Dock proof"` | `""` | `35` |
| `settings.manner` | `"order"` | `"ask"` | `36` | `"ask"` | `"order"` | `37` |
| `settings.memory` | `0` | `100` | `38` | `100` | `0` | `39` |
| `settings.motion.cadence` | `"fixed"` | `"change"` | `40` | `"change"` | `"fixed"` | `41` |
| `settings.motion.marks` | `"none"` | `"diff"` | `42` | `"diff"` | `"none"` | `43` |
| `settings.motion.mode` | `"both"` | `"list"` | `44` | `"list"` | `"both"` | `45` |
| `settings.motion.tiles` | `6` | `4` | `46` | `4` | `6` | `47` |
| `settings.motion.width` | `208` | `128` | `48` | `128` | `208` | `49` |
| `settings.names` | `true` | `false` | `50` | `false` | `true` | `51` |
| `settings.poll` | `0` | `5` | `52` | `5` | `0` | `53` |
| `settings.powers.carry` | `true` | `false` | `54` | `false` | `true` | `55` |
| `settings.powers.fly` | `true` | `false` | `56` | `false` | `true` | `57` |
| `settings.powers.highJump` | `true` | `false` | `58` | `false` | `true` | `59` |
| `settings.powers.jump` | `true` | `false` | `60` | `false` | `true` | `61` |
| `settings.powers.read` | `true` | `false` | `62` | `false` | `true` | `63` |
| `settings.powers.run` | `true` | `false` | `64` | `false` | `true` | `65` |
| `settings.powers.search` | `true` | `false` | `66` | `false` | `true` | `67` |
| `settings.powers.teleport` | `true` | `false` | `68` | `false` | `true` | `69` |
| `settings.powers.thought` | `true` | `false` | `70` | `false` | `true` | `71` |
| `settings.printer` | `1` | `0.2` | `72` | `0.2` | `1` | `73` |
| `settings.thoughts` | `false` | `true` | `74` | `true` | `false` | `75` |
| `settings.title` | `"Leo & Nia · Live from the Egg"` | `"Dock proof"` | `76` | `"Dock proof"` | `"Leo & Nia · Live from the Egg"` | `77` |
| `settings.voice` | `false` | `true` | `78` | `true` | `false` | `79` |
| `sky.hour` | `4` | `12` | `80` | `12` | `4` | `81` |
| `sky.lights` | `"day"` | `"cozy"` | `82` | `"cozy"` | `"day"` | `83` |
| `sky.rate` | `0` | `1` | `84` | `1` | `0` | `85` |
| `sky.stay` | `true` | `false` | `86` | `false` | `true` | `87` |
| `sky.sync` | `false` | `true` | `88` | `true` | `false` | `89` |
| `sky.weather` | `"rain"` | `"snow"` | `90` | `"snow"` | `"rain"` | `91` |
| `world.paused` | `true` | `false` | `92` | `false` | `true` | `93` |
| `world.speed` | `1` | `0.1` | `94` | `0.1` | `1` | `95` |

## Entries without a standalone apply and restore

- `settings.goal` is a group of four typed settings. The table measures each setting independently.
- `settings.motion` is a group of five typed settings. The table measures each setting independently.
- `settings.powers` is a group of nine typed settings. The table measures each setting independently.

## Method

The fixture uses the dock controller, the private Studio and Director transports, the worker, and the engine settings owners. It pauses the simulation for the table, selects manual goal progress and uses rain to make the duration flag meaningful. It also restores the linked manual hour after the PC-clock test. Weather duration is relative to simulated time, so the test verifies the selected duration mode.

The Python relay tests independently cover authenticating and routing the private settings packets.

## Measured engine effects

| Setting | Probe | Result |
| --- | --- | --- |
| `world.speed` | Count actual engine substeps and time advancement across 20 worker boundaries at each speed | 1.00 → 3.00 simulated seconds per real second. 40 → 80 substeps in 0.40 seconds. |
| `sky.hour` | Compare the engine’s solar altitude at 04:00 and 12:00, then restore 04:00 | Noon must be more than 10° higher and restored altitude within 1° of the first reading. The test prints the actual altitudes for its run date and place. |
| `settings.powers.jump` | Run the real jump energy gate using the authoritative settings | Allowed, 82 → 81 energy. Disabled, rejected at 82 energy. Restored, allowed again and costs 1 energy. |

The proof measures engine behavior in an offline fixture. It does not measure rendered frames or live click-to-effect timing.
