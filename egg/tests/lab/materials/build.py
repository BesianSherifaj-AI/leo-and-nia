"""Build the shared WebGL2 surface arrays with Python, NumPy, SciPy and Pillow.

    py -3.11 egg/tests/lab/materials/build.py [folder-of-scans] [--out folder]

Each source may be oak.jpg or oak/..._diff_2k.png, oak_roughness.jpg,
oak_height.png, oak_ao.jpg etc. Colour is sRGB. Other maps are scalar.
Opposite borders are blended periodically before making normals from height.
Unspecified layers use original periodic patterns. No network or scene needed.
"""
import os
for key in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[key] = "1"
import argparse
from pathlib import Path
import re
import numpy as np
from scipy import ndimage as nd
from PIL import Image, ImageDraw, ImageOps

WEB = Path(__file__).resolve().parents[3] / "web"
TABLE = (WEB / "material-data.js").read_text(encoding="utf-8-sig").split("const catalogue = `")[1].split("`")[0]
CAT = {name: (np.array(list(bytes.fromhex(hexcode)), np.float32), float(rough))
       for name, scale, hexcode, rough, *_ in (line.split() for line in TABLE.strip().splitlines())}
DETAIL = ("oak", "marble")
TAU = 2 * np.pi


def clamp(x):
    return np.clip(x, 0, 1)


def mix(a, b, t):
    return a + (b - a) * t


def blur(v, radius):
    return nd.gaussian_filter(v, radius, mode="wrap")


def unit(v):
    return (v - v.mean()) / (v.std() + 1e-6)


class Tile:
    """Raster samples lie on a torus, including all noise octaves and gradients."""
    def __init__(self, name, size):
        self.name, self.n = name, size
        self.rng = np.random.default_rng(7341 + list(CAT).index(name))
        self.y, self.x = np.indices((size, size), np.float32) / size

    def noise(self, u, v=None):
        grid = self.rng.standard_normal((v or u, u), dtype=np.float32)
        return unit(nd.zoom(grid, (self.n / len(grid), self.n / u), order=3,
                            mode="grid-wrap", grid_mode=True))

    def cells(self, u, v=None, warp=0):
        """Irregular grains with IDs and distance to the next cell boundary."""
        v = v or u
        x = self.x*u + warp
        y = self.y*v + np.transpose(warp)
        a, b = np.floor(x).astype(int), np.floor(y).astype(int)
        rx, ry, seed = self.rng.random((3, v, u), dtype=np.float32)
        d1 = d2 = np.full_like(x, 20)
        tags = np.zeros_like(x)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                i, j = (a + dx) % u, (b + dy) % v
                d = (a + dx + .08 + .84 * rx[j, i] - x)**2 + (b + dy + .08 + .84 * ry[j, i] - y)**2
                d2 = np.minimum(d2, np.maximum(d, d1))
                tags = np.where(d < d1, seed[j, i], tags)
                d1 = np.minimum(d, d1)
        return np.sqrt(d2) - np.sqrt(d1), tags

    def strokes(self, count, length, width):
        # Draw crossing strokes on both sides of the tile.
        n = self.n
        im = Image.new("L", (n, n), 128)
        pen = ImageDraw.Draw(im)
        for x, y, u, v, shade in self.rng.random((count, 5)).tolist():
            x, y, dx, dy = int(x*n), int(y*n), int((u-.5)*length), int((v-.5)*length)
            for i in ([0, n] if x + dx < width else [0, -n] if x + dx >= n-width else [0]):
                for j in ([0, n] if y + dy < width else [0, -n] if y + dy >= n-width else [0]):
                    pen.line((x+i, y+j, x+i+dx, y+j+dy), int(255*shade), width=width)
        return (np.asarray(im, np.float32) - 128) / 128

    def paint(self):
        k, rng, x, y, noise = self.name, self.rng, self.x, self.y, self.noise
        base, rough = CAT[k]
        # Keep knots and veins at the same coordinates across 512/1024 tiers.
        grain_rng = np.random.default_rng(284 + list(CAT).index(k)) if k in DETAIL else rng
        grain = grain_rng.standard_normal(x.shape, dtype=np.float32)
        cloud, fine = noise(6), noise(83)
        mid = noise(23)
        stone = .55 * cloud + .37 * mid + .23 * fine + .12 * grain
        colour = np.zeros((*x.shape, 3), np.float32) + base
        relief = .04 * grain
        value = .018 * stone
        gloss = -.012 * stone
        occlusion = np.ones_like(x)

        if k in ("oak", "pine", "walnut", "ash", "teak", "plank"):
            # Growth rings bend around small elliptical branch knots. Tracheids
            # run lengthwise, separate from the wider bands of late wood.
            rows = 8 if k == "plank" else 1
            yy = y + .006 * noise(3, 6) + .003 * noise(5, 13) + .0008 * fine
            knots = np.zeros_like(y)
            for cx, cy, radius in rng.random((6 if rows > 1 else 3, 3)):
                dx = ((x-cx+.5) % 1-.5) / (.048+radius*.1)
                dy = ((y-cy+.5) % 1-.5) / (.021+radius*.033)
                d = dx*dx + dy*dy
                yy += .026 * dy * np.exp(-d)
                knots += np.exp(-9*d) * (.40 + .15*np.cos(65*np.sqrt(d)))
            bands = noise(4, 47)
            phase = TAU * (yy * {"pine":27, "ash":39, "walnut":49}.get(k, 44) + .34*bands + .8*noise(3, 7))
            late = (.5+.5*np.cos(phase)) ** 5
            pore = noise(29, 238)
            fibres = .38 * noise(5, 182) + .38 * pore + .24 * grain
            value = (.06 * bands + .052 * noise(5, 19) + .06 * fibres -
                     (.165 if k == "pine" else .116) * (late - .27) - knots)
            if k == "oak":
                pores = clamp((-noise(54, 249)-1.22)*1.4) * (.31 + .69*late)
                value -= .24 * pores
                fibres -= 1.28 * pores
            relief = .12*fibres - .075*late - .16*knots
            gloss = -.23 * value + .017 * pore
            if rows > 1:
                cut = (y*rows).astype(int)
                seam = np.minimum(abs((y*rows+.5)%1-.5), abs((x+cut*.377+.5)%1-.5)*rows)
                gap = clamp((.030 - seam) * 42)
                value += rng.uniform(-.13, .13, rows)[cut] - .50 * gap
                relief -= 1.8 * gap
                occlusion -= .28 * gap
        elif k in ("brick", "whitebrick", "tile"):
            tile = k == "tile"
            cols, rows = (4, 4) if tile else (5, 14)
            warp = 0 if tile else .0017 * (mid + .55*fine + .23*grain)
            yy = (y + warp) * rows + .5
            xx = (x + (0 if tile else warp.T)) * cols + (.5 if tile else .25+.5*np.floor(yy))
            dx, dy = (1 - abs((xx%1)*2-1)) / cols, (1 - abs((yy%1)*2-1)) / rows
            dist = np.minimum(dx, dy) - (.0034 if tile else .008)
            edge = clamp(.5 - dist*(270 if tile else 154))
            block = rng.normal(0, .043 if tile or k=="whitebrick" else .105, (rows, cols))
            shade = block[np.floor(yy).astype(int) % rows, np.floor(xx).astype(int) % cols]
            value = (shade + (.015 if tile else .082)*stone + (.012 if tile else .049)*grain)*(1-edge)
            grout = np.array([156, 153, 143] if tile else [174, 162, 140] if k=="brick" else [177, 171, 157])
            colour = mix(colour, grout + 9 * grain[..., None], edge[..., None])
            relief = (-1.6*edge + (.023 if tile else .18)*(fine+.8*grain) + .08*edge*grain)
            gloss = .4*edge if tile else -.06*mid
            occlusion -= .21*edge
        elif k in ("marble", "slate", "sandstone", "ice"):
            warp = (.12*noise(4) + .036*noise(11) + .012*noise(31) + .003*fine + .001*grain)
            wave = y + x + warp if k in ("marble", "ice") else y + warp*.22
            line = abs(np.sin(TAU * wave))
            vein = np.exp(-line * 14) + .33*np.exp(-line*3)
            if k == "marble":
                thread = abs(np.sin(TAU*(wave*3 + .068*mid + .012*fine)))
                fleck = np.exp(-thread*22)*clamp(.4+.5*cloud+.28*mid)
                value = (.027*stone - vein*(.19 + .055*mid) - .038*np.cos(TAU*wave*3)
                         - .126*fleck - .06*np.exp(-line*62))
                colour[..., 2] -= vein * 8
                relief = .018*grain - .037*vein
                gloss = .018*stone + .035*vein
            elif k == "ice":
                fissure, _ = self.cells(7, warp=.04*mid+.015*fine)
                value = .06*stone + .14*np.exp(-fissure*54) + .063*vein
                relief = .025*grain + .25*value
            else:
                strata = .062*np.sin(37*TAU*wave) + .045*np.cos(17*TAU*wave)
                value = .083*stone + strata + .036*grain
                relief = .11*grain + .15*fine + (1.8 if k == "slate" else .5)*strata
        elif k in ("terrazzo", "granite", "leather", "vinyl", "soil"):
            d, tags = self.cells({"terrazzo":45, "granite":110, "soil":69}.get(k, 76),
                                 warp=.065*fine + .026*grain)
            if k == "terrazzo":
                palette = np.array([[72,76,75],[154,114,95],[225,216,195],[107,105,97],
                                    [205,165,133],[134,144,135],[236,231,220],[91,75,68]])
                chips = palette[(tags * len(palette)).astype(int)]
                mask = clamp((d-.16-.17*((tags*39)%1))*14)
                colour = mix(colour, chips, mask[...,None])
                value, relief = .024*stone + .04*grain, .025*grain + .023*mask
                gloss += .053 * (tags-.5)
            elif k == "granite":
                value = .73*(tags-.5) + .16*stone + .092*grain - .11*np.exp(-d*12)
                relief = .066*grain + .13*value
                gloss += .1*(tags-.5)
            else:
                v = clamp(d*4)**.45
                depth = .57 if k == "leather" else .27 if k == "vinyl" else 1.15
                value = depth*(.14 * stone + .14 * (tags-.5) + .23 * (v-.70) + .073*grain)
                relief = depth * (.72*v + .18*fine + .13*grain)
                gloss += .09*(1-v)
        elif k in ("limestone","plaster","stone","concrete","sand","snow"):
            pits = clamp((-noise(177)-1.59)*1.29)
            strength = {"limestone":.68,"plaster":.28,"stone":1.1,"concrete":.83,"sand":.77,"snow":.34}[k]
            value = strength * (.095*stone + .073*grain - .23*pits)
            depth = {"sand":.28,"snow":.16,"plaster":.11}.get(k,.2)
            relief = depth*(.79*grain + fine + mid - 2.28*pits)
            if k == "sand":
                wave = TAU*(y*14 + .49*noise(3))
                value += .022*np.sin(wave)
                relief += .46*np.sin(wave)
            elif k == "stone":
                d, tags = self.cells(5, warp=.18*mid+.055*fine)
                value += .14*(tags-.5) - .135*np.exp(-d*31)
                relief -= .62*np.exp(-d*31)
            gloss = .035*stone + .03*grain
        elif k in ("steel","aluminum","brass","copper","gold","chrome","mirror","iron","rust"):
            brush = .63*noise(7, 256) + .4*noise(33, 141) + .33*grain
            amount = .08 if k in ("chrome","mirror") else 1
            value = amount*(.042*brush + .017*stone)
            relief = amount*.053*brush
            gloss = amount*(.046 * brush + .031*stone)
            if k in ("rust","iron"):
                worn = clamp(.53+.86*stone+.24*grain)
                value = .13*stone + .085*grain + .13*fine
                colour = mix(colour, np.array([72,63,58] if k=="rust" else [116,75, 50]), worn[...,None]*.67)
                relief += (.3 if k=="rust" else .14)*(fine + .6*grain)
                gloss += .119*(worn-.5)
        elif k in ("linen","cotton","canvas","wool","denim"):
            threads = {"linen":98,"cotton":136,"canvas":80,"denim":117,"wool":74}[k]
            u = x*threads + .096*noise(23, 6)
            v = y*threads + .096*noise(6, 23)
            a, b = np.cos(TAU*u), np.cos(TAU*v)
            over = np.cos((u+v)*np.pi*(2/3 if k=="denim" else 1))
            weave = .45*(a+b) + .55*(a-b)*over
            fuzz = noise(175,26) + noise(26,175)
            value = .085*weave + .025*fuzz + .034*stone + .039*grain
            if k == "denim":
                value += .15*over
            if k == "wool":
                value = .109*stone + .095*grain + .05*weave + .048*fuzz
            relief = .34*weave + .044*fuzz + .07*grain
            gloss += .04*weave
        elif k in ("paper","cardboard","suede","velvet"):
            fibre = self.strokes(14000, 11, 1)
            value = (.028 if k=="paper" else .065)*stone + .05*fibre + .022*grain
            relief = .052*grain + .082*fibre
            if k=="cardboard":
                value += .013*np.cos(TAU*x*81)
            if k in ("velvet","suede"):
                gloss += .068*mid
                relief += .054*grain
        elif k == "grass":
            blades = self.strokes(22500, 27, 2) + .84*self.strokes(26000, 25, 1)
            value = .143*stone + .31*blades + .06*grain
            colour[..., 0] += 9*mid
            colour[..., 2] -= 7*mid
            relief = .46*blades + .16*fine + .12*grain
            gloss = .055*stone
        elif k in ("rubber","plastic","glass","frosted","smoked"):
            intensity = {"rubber":.88,"plastic":.28,"frosted":.62}.get(k, .039)
            value = intensity*(.032*stone+.039*grain)
            relief = intensity*(.11*grain + .043*fine)
            gloss = intensity*(.028*grain+.022*mid)
        return colour*(1+value[...,None]), rough+gloss, relief, occlusion


def scans(folder):
    result = {}
    if not folder:
        return result
    if not folder.is_dir():
        raise SystemExit(f"No source directory {folder}")
    for file in sorted(folder.rglob("*")):
        if file.suffix.lower() not in {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp", ".bmp"}:
            continue
        words = re.findall("[a-z]+", file.relative_to(folder).with_suffix("").as_posix().lower())
        name = next((word for word in words if word in CAT), None)
        if "white" in words and name == "brick":
            name = "whitebrick"
        if not name:
            continue
        if set(words) & {"normal", "nor", "normalgl", "normaldx", "nrm", "metallic", "metalness", "arm", "specular"}:
            continue
        role = "base"
        if set(words) & {"ao", "occlusion", "ambientocclusion"}:
            role = "ao"
        elif set(words) & {"rough", "roughness"}:
            role = "rough"
        elif set(words) & {"displacement", "height", "disp", "bump"}:
            role = "height"
        result.setdefault(name, {}).setdefault(role, file)
    return result


def seamless(file, size, rgb=False):
    # Supply one extra strip on each axis. The first pixel in the wrapped
    # result follows the last one in the original, including its derivative.
    # The bundled floor has 16 rows. Blend two rows with their counterparts
    # so board joints stay aligned across the vertical transition.
    gap = round(size/7) if file.name=="plank.png" else size//6
    with Image.open(file) as im:
        pic = ImageOps.fit(im.convert("RGB" if rgb else "L"), (size+gap,)*2, Image.Resampling.LANCZOS)
        data = np.array(pic, dtype=np.float32)
    for axis in (0, 1):
        a = data.swapaxes(0, axis)
        t = (.5 - .5*np.cos(np.linspace(0, np.pi, gap))).reshape((gap,) + (1,)*(a.ndim-1))
        a[:gap] = mix(a[size:], a[:gap], t)
        data = a[:size].swapaxes(0, axis)
    return data


def from_scan(name, size, files):
    def scalar(key, default):
        return seamless(files[key], size)/255 if key in files else default
    rgb = seamless(files["base"], size, True)
    v = rgb.mean(axis=-1) / 255
    high = v-blur(v, size/30)
    h = scalar("height", high)*3.2
    return rgb, scalar("rough", CAT[name][1] - .38*high), h, scalar("ao", np.ones_like(v))


def encode(name, n, files):
    if "base" in files:
        print(name, "using", files["base"])
        rgb, rough, height, ao = from_scan(name, n, files)
    else:
        rgb, rough, height, ao = Tile(name, n).paint()
    # Height is in units of the source pixel pitch. The vertical texture
    # coordinate increases with row number in an unflipped DataArrayTexture.
    h = blur(height, .58)
    dx, dy = ((np.roll(h, 1, i)-np.roll(h, -1, i))*.5 for i in (1, 0))
    r = 127.5 / np.sqrt(1+dx*dx+dy*dy)
    ao *= 1 - .44 * clamp(blur(h, 3.4)-h)
    # Four opaque quadrants avoid alpha premultiplication. Store tangent X/Y
    # as grayscale so WebP chroma subsampling cannot erode the relief.
    out = np.empty((2*n, 2*n, 3), np.uint8)
    out[:n, :n] = np.clip(rgb+.5,0,255)
    out[:n, n:] = (128+dx*r)[...,None]
    out[n:, :n] = (128+dy*r)[...,None]
    out[n:, n:, 0] = .5 + 255*clamp(rough)
    out[n:, n:, 1] = .5 + 255*clamp(ao)
    out[n:, n:, 2] = out[n:, n:, 0]
    # Eight wrapped texels keep WebP chroma filtering and tier resampling
    # inside each quadrant, down to the 128px eye tier.
    return np.vstack([
        np.hstack([np.pad(out[y:y+n,x:x+n], ((8,8),(8,8),(0,0)), mode="wrap")
                   for x in (0,n)]) for y in (0,n)])


def verify(sheet, n, names):
    # Test the delivered file after compression, along both wrap directions.
    pixels = np.asarray(Image.open(sheet))
    if pixels.shape != (len(names)*2*(n+16), 2*(n+16), 3):
        raise ValueError(f"Unexpected dimensions or channels in {sheet}")
    worst = 0
    for index, name in enumerate(names):
        q = n+16
        padded = pixels[2*q*index:2*q*(index+1)]
        block = np.vstack([np.hstack([padded[y+8:y+8+n,x+8:x+8+n]
                           for x in (0,q)]) for y in (0,q)])
        for key, view in (("rgb", block[:n,:n]), ("nx", block[:n,n:,0:1]),
                          ("ny", block[n:,:n,0:1]), ("rough/ao", block[n:,n:,:2])):
            for axis in (0, 1):
                p = view.swapaxes(axis,0).astype(np.float32)
                edge = np.abs(p[0]-p[-1]).mean()
                normal = np.percentile(np.abs(np.diff(p, axis=0)).mean(axis=(1,2)), 97)
                ratio = edge/(normal+1.8)
                if ratio > 1.45:
                    raise ValueError(f"Seam in {name} {key} axis {axis}: {edge:.2f} vs {normal:.2f}")
                worst = max(worst, ratio)
    return worst


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", nargs="?", type=Path)
    parser.add_argument("--out", type=Path, default=WEB/"textures/surfaces")
    parser.add_argument("--check", action="store_true", help="check existing files only")
    parser.add_argument('--only', help='rebuild only the strip containing this named material')
    args = parser.parse_args()
    external = scans(Path(__file__).parent/"sources")
    external.update(scans(args.sources))
    args.out.mkdir(exist_ok=True, parents=True)
    catalogue = list(CAT)
    jobs = [(f"set{i//4:02}", 512, catalogue[i:i+4]) for i in range(0,len(catalogue),4)]
    jobs.append(("detail", 1024, DETAIL))
    total, worst = 0, 0
    for tag, n, names in jobs:
        path = args.out / (tag+".webp")
        if not args.check and (not args.only or args.only in names):
            stack = Image.new("RGB", (2*(n+16), 2*(n+16)*len(names)))
            for index, name in enumerate(names):
                patch = encode(name, n, external.get(name, {}))
                stack.paste(Image.fromarray(patch), (0, 2*(n+16)*index))
            stack.save(path, quality=87, method=3)
        total += path.stat().st_size
        worst = max(worst, verify(path, n, names))
    print(f"{len(CAT)} layers + {len(DETAIL)} details, {total:,} bytes, worst seam ratio {worst:.3f}")
    if total > 25_000_000:
        raise SystemExit("25 MB surface budget exceeded")


if __name__ == "__main__":
    main()
