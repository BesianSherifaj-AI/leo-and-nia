# Rebuilding a groom

From the repository root, use the project Blender wrapper. The example uses the reference head with the dressed body in the shared folder.

```powershell
py -3.11 ../tools/bl.py egg/tests/lab/make/hair/grow.py --who nia --head egg/web/models/nia.glb --material Head --body ../share/person/models/body-nia.glb --out work/recheck.bin
node egg/tests/hair.test.mjs
```

Substitute `leo` at each occurrence for the second head. Omit `--out` to write the corresponding `egg/web/models/hair-*.bin`. With no options the script builds both from the archived heads. It uses `body-*.glb` in the model directory if available and falls back to the archived shirt.

For a replacement head supply its rest GLB and the exact skin material or mesh name, case insensitive. The largest matching indexed triangle primitive must contain the scalp, ears, jaw and cheeks. Use float32 positions in metres, +Y up, +Z forward, in model bind coordinates with transforms already applied. The dressed body needs a matching `Shirt` primitive. The mesh reader supports embedded, uncompressed GLBs. Inspect the printed crown, fringe, ear and nape radii, then inspect all views. A substantially different skull or collar can need new adjustments to the millimetre offsets in `comb`, `beard` and the runtime collision bounds.

The little-endian EGH3 header contains the four magic bytes, three float32 centre coordinates in metres and a uint32 section count. Each section begins with an eight-byte zero-padded ASCII name and two uint32 counts for guides and points. Each guide has four attribute bytes. All attributes precede the signed int16 XYZ coordinates in units of 1/32 mm relative to the centre. The first 64 × 12 scalp roots also form a lining. A bald style needs no guides. The worker expands only the selected sections.

The optional `look.beard` value is in millimetres. True selects 14, the upper limit is 54 and lengths of 2 or less belong to face shading. Hair colour accepts any six-digit hex value. `look.face` seeds the per-resident distribution. Use `quality: 'cinema'` to inspect all fibres before distance reduction. High uses projected width to choose density, medium samples fewer fibres, and low builds only the reduced groom. Pass world wind as `info.wind`, `info.s.wind` or `info.s.sky.wind`. Omit it for still air.
