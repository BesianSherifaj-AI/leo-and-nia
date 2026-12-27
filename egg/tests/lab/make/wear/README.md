# Wardrobe fitting

Run from the working copy root with Node 22+, Python 3.11, NumPy, SciPy and the shared CPU Blender wrapper.

```powershell
$env:OPENBLAS_NUM_THREADS=1
$env:OMP_NUM_THREADS=1
py -3.11 -B egg/tests/lab/make/wear/fit.py
node egg/tests/wardrobe.test.mjs
node egg/tests/lab/make/wear/matrix.mjs --locked
```

The two NPZ files contain the original Egg's clothed shirt, trouser and shoe blocks, joint names, bind positions and weights. Keep these patterns across body revisions. The optional `--archive` switch is for regenerating them from the original dressed meshes only. With `../share/person2/READY-body`, the fitter takes both body files from that folder. Otherwise it uses `egg/web/models`. The new form must retain the named parts and joints used by Form in fit.py.

1. The fitter adjusts ease against the body, splits the shirt and trousers at panel boundaries, and sends paired edges, pinning weights and collision forms through the existing Blender cloth runner in `../fall.py`. It samples rest and a reach or leg lift. The solver works on an inset proxy made from each fitted block.
2. `sew.py` blends the displacement samples, varies each cut and builds trim, turned edges, leg panels and sleeves. `trim.py` fits accessories directly. The cuts share two simulated blocks. There is no individual Blender solve for each hat, shoe or layer combination.
3. Once the drape exists in `work/wear`, a specific piece can be repacked with `py -3.11 -B egg/tests/lab/make/wear/sew.py tee`. Omit the ID for a full repack.
4. Each deflated little-endian file has a uint32 JSON length, padded UTF-8 metadata, then six successive meshes, Leo and Nia in near, mid, far order. Each mesh has two uint32 counts for vertices and indices. Each vertex stores three int16 positions in 0.1 mm, three signed normal bytes, one dye byte, four joint bytes, four weight bytes, movement and trim bytes. Indices are uint16. Joint names remap at load.

The matrix projects real skinned triangles from two sides at two detail levels in 12 poses, checks mid separately and writes `work/wear/matrix.json`. It runs without WebGL, ignores the shader displacement and checks each piece separately. It cannot catch every visible overlap or measure a GPU allocation. After joining the locked GLBs under web/models, omit `--locked`.

For a shaded render use `../tools/shot.py` with `--page tests/lab/make/wear/check.html` and a query such as `who=nia&ids=turtleneck,winter-coat,scarf,trousers,boots&pose=9&light=warm`. Before the body join only, stage the two team 22 GLBs in a temporary `locked/` directory beside check.html, add `&locked` and remove the copies after inspection. The file paths in the web fixture must stay inside the test server root. Use `panel.html` for the host panel and the room lab with `setup=wear-review.mjs` for the station. Append `&door=1` for the privacy screen.

## Albanian clothing

These are stylized northern ensembles. The dark, rippled bell silhouette, wool and decorative bands draw on [UNESCO's xhubleta entry](https://ich.unesco.org/en/USL/xhubleta-skills-craftsmanship-and-forms-of-usage-01880) and the [Albanian national register](https://regjistritkj.al/en/punimi-artizanal-i-xhubletes/). For the pale wool trousers, dark edging, embroidered xhamadan and separately selectable white qeleshe, see the [Kosovo catalogue](https://ecmandryshe.org/repository/docs/Katallogu_English.pdf#page=75) and [tirq glossary](https://wordrobeshop.com/en/glossary/tirq/). The in-game geometry simplifies the construction and ornament. No web images or third-party garment meshes are included.
