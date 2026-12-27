# Shared surface layers

Import `{material, names, layer, loadMaterials, setMaterialQuality}` from `./materials.js` in a web module. Select the tier with `setMaterialQuality('high', gl)`. A call to `material('brass', {scale: .7, seed: 4, wear: .3})` immediately returns a pooled physical material. Clone before changing properties. Scale is the repeat distance in metres. A colour replaces the nominal albedo. The shared textures arrive asynchronously. Call `await loadMaterials()` when a lab needs them first.

For block batches, `layer('oak')` indexes the returned `base` and `normal` DataArrayTextures. Sample RGB as sRGB albedo and A as roughness. The other texture stores tangent-space normal XYZ, remapped to [0,1], with ambient occlusion in A. Unknown names map to plaster. The full arrays are 128 px on low and 256 px on medium, high and cinema. High adds 512 px close views of layers 0 through 7. Cinema adds 1024 px oak and marble. The material helper selects the detail array automatically. Keep numeric layer IDs stable.

| Layer | Name | Layer | Name | Layer | Name |
|---:|---|---:|---|---:|---|
|0|oak|16|tile|32|leather|
|1|walnut|17|terrazzo|33|suede|
|2|pine|18|steel|34|paper|
|3|ash|19|aluminum|35|cardboard|
|4|teak|20|iron|36|plastic|
|5|plank|21|brass|37|vinyl|
|6|stone|22|copper|38|rubber|
|7|granite|23|gold|39|soil|
|8|marble|24|chrome|40|sand|
|9|limestone|25|rust|41|grass|
|10|slate|26|linen|42|snow|
|11|sandstone|27|cotton|43|ice|
|12|brick|28|wool|44|glass|
|13|whitebrick|29|velvet|45|frosted|
|14|plaster|30|canvas|46|smoked|
|15|concrete|31|denim|47|mirror|

Layers 48–55 are clay, cork, jade, bark, paver, moss, roof and carbon. The 48 original names retain their numeric IDs. `catalogueIds` in `substances.js` lists every recipe. A layer represents a texture family, so several finishes can use the same scan.

## Sources and rebuild

The 42 scanned slots use the local [ambientCG](https://ambientcg.com/) CC0 JPEG sets in the shared materials folder. The complete slot-to-file list is in `egg/tests/lab/materials/scans.py`. These are surface references. Jade uses a colour-adjusted marble scan, granite uses a fine gravel scan, and carbon fibre uses a weave. The remaining slots use the original procedural sources. No reference picture is shipped.

From the repository root run `py -3.11 -B egg/tests/lab/materials/build.py` for the base strips, then `py -3.11 -B egg/tests/lab/materials/scans.py` with the shared ZIPs available. Serve WebP as image/webp. The browser needs WebGL2 and module workers.

## Physical estimates

Read `substance(id, state)` for a plain copy. `density` uses kg/m³, `strength` uses MPa in the listed mode, `heat` uses W/(m K) and `conductivity` uses S/m. The `conducts` threshold is 1 S/m. The float test uses a fresh-water density of 998 kg/m³ and ignores absorption, hollow space and trapped air. Friction, brittleness, flammability and strike profiles describe typical dry game samples. Values vary with grade, weave, porosity, grain, temperature and processing.

The metal ranges were checked against [Pierce, Acoustics, table 3-1](https://jontalle.web.engr.illinois.edu/Public/BOOKS/Pierce-Acoustics.81.pdf#page=174) and [CGTK typical material properties](https://www.cgtk.co.uk/metalwork/data/properties). Other entries are approximate game values, including porous bulk densities for fabrics. They are unsuitable for engineering design.

## Maker interface

Use `materialCommand(s, who, {action:'sample',base:'oak',grain:30})` or `action:'save'` with a new name. Tap, list, help and give are also supported. Existing recipes are resolved within `s.materials`. A drawing is stored as rows of dots and #. Formula strings are parsed as bounded coefficients. No code is evaluated. Get a pooled render material with `surface(T, id, s)`. Clone it before changing any fields.

For a resident step the recipe is a JSON string. Asking for `help` returns details without changing the world. Saved names work as block and shape materials. Use `~` plus the saved ID to request an unambiguous solid sample cube. A game can use its own rules for the measured properties. The renderer does not change the physics of the world.

## Room finishes

The high and cinema banks each take 61.52 MB including mipmaps. High reserves close maps for eight common surfaces. Cinema reserves the same storage for two 1024 px layers. At 1080p the high refraction pass uses 720 by 405 pixels. The smallest warm-up target must be 4 by 4 for a quarter-size refraction pass.

Use windowglass for a thin parallel sheet with a soft reflection. Hollow vessels use crystal, bottleglass, frosted or smoked with front faces and depth writing. These apply screen-space refraction and an approximation of rim absorption. Glass retains the original double-sided surface.

The workshop marks the long axis and cut of each wood component before merging. Unit blocks use their scaled axes. The shell supplies arc-length coordinates for curved beams. Floor boards are 144 mm wide with 2.3 mm joints. The oak scan is ambientCG Wood095 with filtered growth rings and pores added by scans.py. At the floor scale the 134 rings per tile correspond to 3.70 lines/cm. The default oak scale gives 3.97 lines/cm.
