# W3 fitting and review

Work at the root of this checkout. The joined bodies in `egg/web/models` are the sole target. The twelve candidates are selected by `garmentList.js`. Retired files are retained for saved work and research. For the release assessment see `REPORT.md` and the per-round marks in `STATUS.md`.

## Build

Use the four approved MakeHuman OBJ files listed in [SOURCES.md](SOURCES.md) from the shared `../share/dl/24` packs. Only data is read. Python 3.11, NumPy, SciPy, Numba, Node, Pillow and the shared Blender wrapper are required.

~~~powershell
node egg/tests/lab/make/wear/bind.mjs
py -3.11 -B egg/tests/lab/make/wear/wrap.py
py -3.11 -B egg/tests/lab/make/wear/buildw2.py
py -3.11 -B egg/tests/lab/make/wear/buildw2.py --sleeves
~~~

Pass a base ID such as `tee` to rebuild a single cut. Use `--stand` to stop after fitting the standing form, `--poses` to keep that solve and renew the four actions, or `--pack` to reuse both sets of solves for trim edits. Repeat with `--sleeves` for the five alternate lengths. The cache, including the subject-specific skeleton samples, lives under `work/w2`. Run all four commands after replacing a body. Earlier W1 scripts use a different cache and should not be used to rebuild the active rack.

* `bind.mjs` records the A pose and 16 joined poses. `draft.py` defines the flat trouser panels and sewing pairs. `wrap.py` transfers finished garments using anatomical landmarks and local surface samples. `blocks.py` refits the resulting shirt blocks and extends individual sleeves and skirt panels.
* `stitch.py` uses Blender cloth with 3 mm collision distance and no pressure. Flat blocks have loose sewing edges. The wrapped tops already have joined seams. The 180-step standing solve is followed by 65 steps per action. Each action has its own posed collision mesh. Pairs of actions share one scene with a 3.5 m offset.
* `posecloth.py` transfers displacement back to the bind mesh. `darts.py` adds pressed folds. `atelier.py`, `finish.py` and `last.py` make the LODs, trim and footwear. The tape sample uses the covered body at high hip, waist and chest. The rib takes up additional slack after the fit. Footwear uses the foot's local axes.
* The deflated file has a little-endian uint32 header size, padded JSON and six meshes in Leo then Nia, near-to-far order. Each row starts with uint32 vertex and index counts. Each vertex has 20 bytes of bind data and four signed RGBA normal and displacement fields for sitting, squat, reach and running. Indices are uint16. Four high trim bits encode indirect occlusion.
* Materials are shared by cut, fit height and pattern. Dyes are per vertex. Drawings stay private to the material instance. The high byte of the GPU seam attribute addresses one row of the pose texture. Row zero is the stationary preview. The skirt uses joint proxies and a seat plane. These estimates cannot guarantee separation for arbitrary poses.

## Review

~~~powershell
node --test --test-isolation=none egg/tests/wardrobe.test.mjs egg/tests/wardrobe-motion.test.mjs egg/tests/body-atlas.test.mjs egg/tests/sports-hem.test.mjs egg/tests/lab/make/wear/coverage.test.mjs egg/tests/lab/make/wear/panel.test.mjs
py -3.11 -B egg/tests/lab/make/wear/checklast.py
node --max-old-space-size=780 egg/tests/lab/make/wear/matrix.mjs --locked
py -3.11 ../tools/slot.py browser -- py -3.11 -B egg/tests/lab/make/wear/gate/w2.py new
py -3.11 -B egg/tests/lab/make/wear/gate/sheet.py
~~~

The CPU matrix projects the 12 garments on both bodies from both sides, near and far, for 16 poses. It checks finite geometry, loading and buffer sizes. It cannot detect shader clipping. The review harness serves the local live page with synthetic state on an ephemeral port. Capture `w2.py old` on the joined control before replacing assets. Existing controls are protected against overwrite. The 44 new shots and 24 controls produce `work/gateW2.jpg`. Use the `stress` capture mode for the four extra sets of motion tests. The release list applies only to the pieces that passed visual review.

## W3 movement and fit

From a W2 export, keep an unmodified input directory. The press writes the same 36-byte stride. Short sleeves use the reach sample for angular coordinates, the armhole blend and sleeve distance. Long sleeves use a relaxed overhead correction sampled in model space. At the knee and skirt, the first three channels of the two seated samples hold the additional displacement after relaxation. The fourth channel retains the original cloth bake. The shoulder and elbow share motion texture slots with the wrist and palm used by the dress.

~~~powershell
$wear = 'egg/tests/lab/make/wear'
py -3.11 -B "$wear/refine.py" --source work/w3/original
py -3.11 ../tools/slot.py browser -- py -3.11 -B "$wear/gate/vertices.py" 0,3,8,9
py -3.11 -B "$wear/reach.py" work/w3/measure egg/web/models/wear
py -3.11 -B "$wear/relax.py" work/w3/measure egg/web/models/wear egg/web/models/wear
~~~

For verification, run the full probe on the finished assets. The local WebGL2 fixture reads the final model-space locations and skin openings from the actual material compilers. The 16 poses are shared with the body test. The camera gate uses the local live page in High quality. Run the control capture before changing the assets or set W3_CONTROL to a saved W2 web directory for that command only.

~~~powershell
py -3.11 ../tools/slot.py browser -- py -3.11 -B "$wear/gate/vertices.py"
py -3.11 -B "$wear/gate/clearance.py"
py -3.11 ../tools/slot.py browser -- py -3.11 -B "$wear/gate/w3.py" before
py -3.11 ../tools/slot.py browser -- py -3.11 -B "$wear/gate/w3.py" after
py -3.11 -B "$wear/gate/compare.py" after
~~~

The clearance report in `work/w3/measure/clearance.json` separates drawable vertices from those clipped inside the garment. Both counts are asserted by the strict test. It checks the highest body and cloth level, estimates covered regions from the cut and moving rim, and signs distances by winding on a temporarily capped panel. It uses the closest point on twelve nearby triangle candidates. Nonplanar openings, trim, and open footwear can give ambiguous results. Sleeve length runs from the shoulder joint to the cuff centre via the elbow on long sleeves. Hem lift uses both side bands. The CPU matrix still checks the other detail levels.

## Standing cuffs and W3b

Use the joined project root. `w2-cuffs.json` stores the W2 shoulder-to-rim lengths in millimetres, measured with the same arms-down pose and joints. `cuffs.py` checks the 16 cuffs on the two bodies against those lengths (5% tolerance). It casts rays perpendicular to the upper arm through the vertices and edge midpoints of the opening into the posed arm triangles. It rejects penetration and gaps above 20 mm. The strict W3 test runs this check as well. Its older movement limit compares the raised cuff with the standing one and can fail independently.

~~~powershell
$env:WEAR_PROBE = 'work/w3b/qa'
py -3.11 ../tools/slot.py browser -- py -3.11 -B "$wear/gate/vertices.py"
py -3.11 -B "$wear/gate/cuffs.py" $env:WEAR_PROBE
py -3.11 -B "$wear/gate/clearance.py"
py -3.11 -B "$wear/gate/protected.py" work/w3b/w3-ref $env:WEAR_PROBE
Remove-Item Env:WEAR_PROBE
~~~

The last comparison takes two full probes in the same pose order. For a new comparison, first capture the pre-change wardrobe with `W3_CONTROL` pointing at its saved web modules and `models/wear` directory. The live plate uses `gate/w3b.py w2` and `gate/w3b.py w3` with those separate controls. Clear `W3_CONTROL` before running `gate/w3b.py now` through the browser slot. Run `gate/compare3b.py now` to assemble `work/gateW3b.jpg`. The two control manifests are protected from overwrites.


## Archived Albanian clothing


These are stylized northern ensembles. The dark, rippled bell silhouette, wool and decorative bands draw on [UNESCO's xhubleta entry](https://ich.unesco.org/en/USL/xhubleta-skills-craftsmanship-and-forms-of-usage-01880) and the [Albanian national register](https://regjistritkj.al/en/punimi-artizanal-i-xhubletes/). For the pale wool trousers, dark edging, embroidered xhamadan and separately selectable white qeleshe, see the [Kosovo catalogue](https://ecmandryshe.org/repository/docs/Katallogu_English.pdf#page=75) and [tirq glossary](https://wordrobeshop.com/en/glossary/tirq/). The in-game geometry simplifies the construction and ornament. Those two archived designs contain no web images or third-party garment meshes.
