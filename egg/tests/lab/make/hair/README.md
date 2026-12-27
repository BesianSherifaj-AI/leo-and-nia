# Rebuilding a groom

Run the project Blender wrapper from the repository root. The first command rebuilds both residents from the joined head and dressed body models. The second writes a trial bake for one resident.

```powershell
py -3.11 ../tools/bl.py egg/tests/lab/make/hair/grow.py
py -3.11 ../tools/bl.py egg/tests/lab/make/hair/grow.py --who nia --head egg/web/models/head-nia.glb --body egg/web/models/body-nia.glb --out work/recheck.bin
node egg/tests/hair.test.mjs
```

For a new head use an embedded, uncompressed GLB with indexed triangles and float32 positions in metres. Use +Y up and +Z forward, with transforms applied in the body bind frame. The default reader combines the near Head and Scalp primitives, including both halves of the face. For a single different skin primitive, pass its material or mesh name with `--material`. The body needs a matching Shirt primitive. Inspect the crown, fringe, ear and nape radii printed at bake time. A different skull, collar or desk can require adjustments to the millimetre bounds in the groom and the metre bounds in the runtime solver.

## File and runtime

The little-endian EGH3 header contains the magic bytes, three float32 centre coordinates in metres and a uint32 section count. Each section starts with an eight-byte padded ASCII name and two uint32 counts for guides and points. Four attribute bytes per guide precede signed int16 XYZ coordinates in units of 1/32 mm relative to the centre. The first 64 × 12 scalp roots also form the lining. For beard guides the attributes store the upper-lip flag and a biased local normal.

The short cut groups the upper scalp around 118 approximately equal-area curl centres. Long hair shares a lateral wave across nearby roots, with more variation in depth. The fourth attribute byte stores a sample from the seeded generator. The first byte flags fine hair and whether a lock falls in front of the shoulder. Runtime contact and the shadow pass use that same choice.

The worker expands only the selected sections. It interpolates the curved lengths to 30 knots for long hair and curls, and 23 for a bob. The shorter styles use the stored knots directly. The near pair uses 7,350 long ribbons and 13,400 short ribbons. A beard reduces the short cut to 10,600 ribbons and the long cut to 6,190. Each detailed scalp includes 96 tapered flyaways in that budget. The low tier builds only the lining and inner locks. The high tier thins detail progressively after 2.8 m, reaching the inner groom at 8 m.

`look.beard` is a length in millimetres. True selects 14. Values over 20 render at 20. Lengths of 2 or less belong to face shading. A bald head can have a beard. Hair colour accepts any six-digit hex value. The face sliders seed the distribution. Supply world wind as `info.wind`, `info.s.wind` or `info.s.sky.wind`. Omit it for still air.
