# Portrait heads

Run from the working copy root with the existing character build environment.

```powershell
py -3.11 egg/tests/lab/make/head/run.py --who nia --portrait ../share/faces/nia.png
py -3.11 egg/tests/lab/make/head/run.py --who leo --portrait ../share/faces/leo.png
node egg/tests/head.test.mjs
```

The builder reads the original clothed `web/models/{who}.glb` for the bind frames.
The final 48 vertices of Near_Neck reproduce `neck-{who}.npz` in body ring order.
The dressed body supplies everything below that seam. Bone names, weights and
normals agree at the cut, which has zero expression displacement. Check this
with `py -3.11 -B egg/tests/test_head_seam.py`. The previous closed collar
archives are for older builds only.

Run `py -3.11 -B egg/tests/lab/make/head/strain.py` to inspect the installed
heads, or append the path to an experimental GLB. This checks each raw target
and ten paired poses before renderer corrections. A normal disagreement can
also be a sharp fold. Inspect the reported poses in the browser before
accepting a build.

[ICT FaceKit Light](https://github.com/USC-ICT/ICT-FaceKit) supplies the neutral
statistical surface and four left-side movement fields. Reflection in the
source's symmetric frame supports the opposite side. The transferred depth
is bounded to 1.65 mm. The fitted eyelid and mouth loops remain independent.
The MIT notice ships in `web/models/head-ICT-LICENSE.txt`. To populate the
build cache on another project checkout, run from the checkout root with the
project's data helper.

```powershell
foreach ($file in 'generic_neutral_mesh.obj','mouthSmile_L.obj','browInnerUp_L.obj','noseSneer_L.obj','cheekSquint_L.obj','vertex_indices.json') {
  py -3.11 ../tools/get.py "https://raw.githubusercontent.com/USC-ICT/ICT-FaceKit/master/FaceXModel/$file" "m20/$file" MIT "USC Institute for Creative Technologies" "Facial surface and motion transfer"
}
```

The shared `head-relief.png` stores two periodic height derivatives and fine
pigment residual. It ships ready to use. `relief.py` documents its construction
from the generated study in `work/reference.png`. The study is only needed
to remake that tile. Rebuilding the heads does not depend on it.

The builder writes `egg/web/models/head-{who}.glb` after the size check and refreshes
that resident's cheek colour in `tone.json`. The top-level name is the skin
swatch used by the cast. `regions[name]` gives the diffuse targets for the
face, neck, forearm and hand before scene lighting. Use
`--output work/trial.glb` for experiments. The default colour plate is 4096 px.
`--no-cinema` bakes at 2048. The loader limits high to 2048, medium to 1024
and low to 512. The size test estimates GPU allocations for Three r180.
To regenerate the shared 512-pixel beard detail tile, run
`py -3.11 egg/tests/lab/make/head/follicles.py` once. It uses a fixed seed.

The WebP studies are generated views of the selected fictional adults.
`points.py` stores landmarks in the full plate coordinates. The front, turns
and closed eyes share a neutral sheet. The angle sheet provides depth cues.
The detail sheet supplies lips and ears. The original supplies fine pigment
and the iris. The fitted camera parameters go into `work/{who}-cameras.json`
if the work directory exists. The fit log measures mesh controls in projection.
Check rendered silhouettes and the visible edges of the eyes and lips separately.

## Trying another fictional portrait

Give the same command a centred frontal picture with both eyes visible.
Choose the closest draft with `--who`. A new image uses eye registration and
optical flow from that draft. It retains the draft's unseen anatomy. If the fit
needs guidance, add `trial.points.json` beside `trial.png`. Use pixel coordinates
after scaling the picture to 1086 by 1448. Put the image-left iris first.
Each centre includes the iris radius. The optional `portrait` keys match
`points.py`. Replace the example values with measurements from the new picture.

```json
{"centers":[[432,515,23],[669,493,23]],"portrait":{"tip":[579,661],"chin":[591,915]}}
```

## Browser check

```powershell
py -3.11 ../tools/shot.py . work/check.jpg --size 1024 --page tests/lab/make/head/portrait.html --js "window.lab.verify()" "who=nia&light=day" "who=leo&yaw=30&light=warm"
```

The lab uses the shared lighting module when present. Add `&studio` for the
standalone lights. `v` accepts a URL-encoded JSON object of expression weights.
`face` accepts the twelve named controls from `web/headlook.js`. Host
`look.face` uses signed named values or the original twelve unit samples.
`look.makeup` accepts hex colours for lips, cheeks and lids. Test eye alignment
with `target=camera&muscles=1` and `window.lab.fixation()`. Use `detail=near`,
`detail=mid` or `detail=far` to pin a level. A JSON array in `take` steps
through muscle weights or, with `speech=1`, the output shapes of `mouthAt`.
For a matched
orthographic view pass `basis` as two flattened rows of the fitted camera,
its two translation values, then crop centre x, centre y and width in pixels.
The verification call exercises visibility, all three detail levels, opposing
weights and finiteness of all morph channels. Inspect the pictures separately.
It also checks outfit and skin changes across the neck and arms while the
same head is attached. `focus` sets target height in metres.

For the shared shot service run `py -3.11 egg/tests/lab/make/head/review.py nia`.
The stages are `nia`, `leo`, `controls`, `collar`, `cast`, `matched`, `distance` and `room`.
`matched` needs the fitted cameras from both builds and the selected portraits
in `../share/faces/`. Images,
expression labels, slider presets and the service log go to `work/r3/release/`.
Each sheet uses at most four views. The orchard sheets show Nia and Leo
separately at 0.3 m, then together at 1 m and 3 m. The older `distance`
comparison keeps both quality levels by day and night. Cast ages are design targets for the age control.

The fixed round-three marks in `contours.json` are manual readings of the
selected portraits, the joined baseline and the release plates, in that order.
Replot them with `py -3.11 egg/tests/lab/make/head/contours.py release` after
running `matched`. Read new marks before scoring another build. Nia's jaw
uses the unobstructed outline pass. The pupil, crease and brow use the
dressed head. Empty cells mean occlusion. The fitted profile cameras include
a small turn towards the viewer. Their horizontal distances are projected.
