# Rebuilding a groom

Run the project Blender wrapper from the repository root. The first command rebuilds both residents from the joined head and dressed body models. The second writes a trial bake for one resident.

```powershell
py -3.11 ../tools/bl.py egg/tests/lab/make/hair/grow.py
py -3.11 ../tools/bl.py egg/tests/lab/make/hair/grow.py --who nia --head egg/web/models/head-nia.glb --body egg/web/models/body-nia.glb --out work/recheck.bin
node egg/tests/hair.test.mjs
```

For a new head use an embedded, uncompressed GLB with indexed triangles and float32 positions in metres. Use +Y up and +Z forward, with transforms applied in the body bind frame. The default reader combines the near Head and Scalp primitives, including both halves of the face. For a single different skin primitive, pass its material or mesh name with `--material`. The body needs a matching Shirt primitive. Inspect the crown, fringe, ear and nape radii printed at bake time. A different skull, collar or desk can require adjustments to the millimetre bounds in the groom and the metre bounds in the runtime solver.

## File and runtime

The little-endian EGH3 header contains the magic bytes, three float32 centre coordinates in metres and a uint32 section count. Each section starts with an eight-byte padded ASCII name and two uint32 counts for guides and points. Four attribute bytes per guide precede signed int16 XYZ coordinates in units of 1/32 mm relative to the centre. The first 64 by 12 scalp roots also form the lining. For beard guides the attributes store the upper-lip flag and a biased local normal.

## Cards and movement

The worker starts with a fitted guide section. It combs a private copy into the chosen cut, binding each lock to one of 64 long or 24 short chains before it creates the render data. The fourth guide byte stores a seeded sample. The first flags fine hair and the side of the shoulder. The render buffer packs signed 16-bit positions, an octahedral tangent and a transported width axis. The shadow and distant groom draw just the inner locks and root lining. The near layer adds tapered detail strips, short perimeter triangles and finer flyaways. Low quality skips the detail buffer and far detail hides it.

From the project root, rebuild for frozen head shapes in the shared person2 directory, regenerate the shared linear atlas or run the pair benchmark with these commands.

```powershell
py -3.11 ../tools/bl.py egg/tests/lab/make/hair/refit.py
py -3.11 egg/tests/lab/make/hair/atlas.py
node egg/tests/lab/make/hair/bench.mjs
node egg/tests/hair-choice.test.mjs
```

The refit checks the published `READY-head-2` and `READY-body-2` markers and reads `head2-nia.glb`, `head2-leo.glb` and both sides of each profile in `hairline.json` from `../share/person2`. Before the corresponding heads have joined, copy the head GLBs from `head2-{who}.glb` to `egg/tests/lab/hair-f2-{who}.glb` for local review only. Add `&f2` to the hair or hair-room lab query to use the copies. Delete the local copies after review.

The refit samples the near Shirt and Arms of the shared body together. Check the new body material names if that primitive changes. The atlas packs eight body tiles and eight strand tiles. Each tile stores root-shaded strand tone, a strand ID, a lateral flow component and coverage in RGBA. The lower strip packs prefiltered mip levels with the same alpha area. The loader uploads one shared mipmapped texture. Bit 16 of a fitted long guide's first attribute marks the outer strand layer. The benchmark measures the two JavaScript motion solvers in Node, excluding browser rendering, facial morphs, texture uploads and worker builds.

Use look.style from hairStyles. The original curly is long and curls is the short cut. Hair and optional roots are six-digit hex colours. Use the wardrobe helper in hair-choice.js for named colours and an interruptible mirror change. look.headwear can be hat, hood or an empty string. The garment owner draws the covering. The legacy cap includes its own visor. A beard over 2 mm adds a separate layer capped at 20 mm. Explicit info.wind overrides location. World wind applies outside. An optional info.garmentClearance gives added garment thickness at the shoulders in metres.

The lab page accepts angle=front|side|three|top|back, dist in metres, hour, bg=dark, style, hair, roots, headwear, beard, and time in seconds for a posed frame after an engine act. The default uses the joined models. Before a merge, fit=1 reads temporary hair-fit-nia.glb, hair-fit-leo.glb, hair-body-nia.glb and hair-body-leo.glb copies in the lab folder. Do not ship the temporary files.

```powershell
py -3.11 ../tools/shot.py . work/check.jpg --size 1024 --page tests/lab/hair.html "who=nia&angle=top&hour=9&dist=0.4" "who=leo&angle=side&hour=15&dist=1.5"
```

## Checking the default cuts in the room

Use a clean swarm/0 control checkout served as w7 for this comparison. The lab import map swaps only hair.js and its worker. Both runs use the candidate's room and heads. Each series contains a 40 cm three-quarter view, a 1.5 m side view and a 60-degree overhead view. Change who to leo for the second pair.

```powershell
py -3.11 ../tools/shot.py . work/control.jpg --page tests/lab/hair-room.html --size 1024 "setup=hair-room.mjs&control=1&series=room,table,board&who=nia&hour=15@0,1,2"
py -3.11 ../tools/shot.py . work/candidate.jpg --page tests/lab/hair-room.html --size 1024 "setup=hair-room.mjs&series=room,table,board&who=nia&hour=15@0,1,2"
```

For diagnostics, append &overhead to force the high angle or &omit=Hair_roots,Fine_hairline to isolate layers. Omit those options for review. Shuffle the two labels before showing the matched pairs.

Long and short use a depth core followed by a transparent pass with the same vertex data. Keep the instance sequence ordered from dense to fine. The extra 300 flyaways share knots with the outside layer. The benchmark counts both colour draws plus the root strips, flyaways and inner locks. The hair test also budgets two shadow maps and checks the final guide lengths, the width of the part, the motion at steady speed and the change in detail beyond two metres.
