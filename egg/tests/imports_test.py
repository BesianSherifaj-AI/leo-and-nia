"""Synthetic Linux assets. No bridge, user files, decoder, or network required."""
import json
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch
import zlib


sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import imports

TMP = Path(__file__).resolve().parents[2] / "work" / "tmp"
TRIANGLE = b"v 0 0 0 1 0 0\nv 2 0 0 0 1 0\nv 0 2 0 0 0 1\nf 1 2 3\n"


def model(overrides=None, binary=None):
    binary = binary if binary is not None else struct.pack("<9f", 0, 0, 0, 1, 0, 0, 0, 1, 0)
    doc = {"asset":{"version":"2.0"}, "buffers":[{"byteLength":len(binary)}],
           "bufferViews":[{"buffer":0,"byteOffset":0,"byteLength":len(binary)}],
           "accessors":[{"bufferView":0,"componentType":5126,"type":"VEC3","count":3}],
           "meshes":[{"primitives":[{"attributes":{"POSITION":0}}]}],
           "nodes":[{"mesh":0}], "scenes":[{"nodes":[0]}], "scene":0}
    doc.update(overrides or {})
    return glb(doc, binary)


def glb(doc, binary):
    encoded = json.dumps(doc, separators=(",", ":")).encode("utf8")
    encoded += b" " * (-len(encoded) % 4)
    binary += b"\0" * (-len(binary) % 4)
    size = 12 + 8 + len(encoded) + 8 + len(binary)
    return (struct.pack("<4sII", b"glTF", 2, size) + struct.pack("<I4s", len(encoded), b"JSON") + encoded +
            struct.pack("<I4s", len(binary), b"BIN\0") + binary)


def chunk(tag, body):
    return struct.pack(">I", len(body)) + tag + body + struct.pack(">I", zlib.crc32(tag + body))


def png(w=1, h=1, pixels=b"\0\xff\xff\xff\xff", extra=b""):
    return (imports.PNG + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) +
            extra + chunk(b"IDAT", zlib.compress(pixels)) + chunk(b"IEND", b""))


def wav(seconds):
    count = int(8000 * seconds)
    body = b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, 8000, 8000, 1, 8)
    body += b"data" + struct.pack("<I", count) + bytes(count + count % 2)
    return b"RIFF" + struct.pack("<I", len(body)) + body


def ogg_page(flags, seq, granule, packets):
    data = bytearray(struct.pack("<4sBBqIIIB", b"OggS", 0, flags, granule, 7, seq, 0, len(packets)) +
                     bytes(map(len, packets)) + b"".join(packets))
    crc = 0
    for b in data:
        crc = ((crc << 8) & 0xffffffff) ^ imports.OGG_CRC[(crc >> 24) ^ b]
    struct.pack_into("<I", data, 22, crc)
    return bytes(data)


class Formats(unittest.TestCase):
    def refuse(self, ext, data, why):
        with self.assertRaisesRegex(imports.AssetError, why):
            imports.validate("world/invalid." + ext, data)

    def test_obj_colors_and_dimensions(self):
        data, a = imports.validate("/drive/world/chair.obj", TRIANGLE)
        self.assertEqual(struct.unpack_from("<4sIII", data), (b"EGM1", 1, 0, 0))
        self.assertEqual(a["bounds"], (1., 1., 0.))
        self.assertIsNone(a["volume"])
        self.assertAlmostEqual(a["sourceSize"], 2)
        self.assertEqual(data[28:32], b"\xff\x00\x00\xff")
        self.assertEqual(data[44:48], b"\x00\xff\x00\xff")
        self.assertEqual(data[60:64], b"\x00\x00\xff\xff")
        self.refuse("obj", TRIANGLE + b"mtllib another.mtl", "external")
        self.refuse("obj", TRIANGLE.replace(b"1 2 3", b"1 2 900001"), "missing vertex")
        self.refuse("obj", TRIANGLE.replace(b"2 0 0", b"nan 0 0"), "coordinates")
        self.refuse("obj", b"v " + b"0 " * 4096, "line exceeds")
        self.refuse("obj", TRIANGLE + b"call elsewhere", "external")
        self.refuse("obj", b"f 1 2 3", "missing vertex")
        self.assertEqual(imports.validate("world/relative.obj", TRIANGLE.replace(b"1 2 3", b"-3 -2 -1"))[1]["triangles"], 1)

    def test_reduction_and_closed_volume(self):
        source = b"v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n"
        _, attrs = imports.validate("world/tetra.obj", source)
        self.assertAlmostEqual(attrs["volume"], 1/6)
        with patch.object(imports, "MAX_TRIANGLES", 3):
            _, attrs = imports.validate("world/reduced.obj", source)
        self.assertEqual(attrs["triangles"], 3)

    def test_stl_axis_and_binary_color(self):
        rows = (0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 2)
        mesh = b"\0" * 80 + struct.pack("<I12fH", 1, *rows, 0xfc00)
        data, info = imports.validate("world/zup.stl", mesh)
        self.assertEqual(info["bounds"], (.5, 1., 0.))
        self.assertEqual(data[28:32], b"\xff\0\0\xff")
        self.refuse("stl", mesh[:-1], "UTF-8|NUL")
        ascii_stl = b"solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 0 2\nendloop\nendfacet\nendsolid x"
        self.assertEqual(imports.validate("world/a.stl", ascii_stl)[1]["bounds"], info["bounds"])

    def test_glb_transform_and_security(self):
        data, a = imports.validate("world/cube.glb", model({"nodes":[{"mesh":0,"scale":[2,3,1],"translation":[5,-1,1]}]}))
        self.assertEqual(a["bounds"], (2/3, 1., 0.))
        self.assertEqual(a["sourceSize"], 3)
        self.assertEqual(len(data), 64)
        self.refuse("glb", model()[:-1], "file length")
        self.refuse("glb", model({"buffers":[{"byteLength":36,"uri":"https://example.invalid/mesh.bin"}]}), "external")
        self.refuse("glb", model({"nodes":[{"mesh":0,"children":[1]},{"children":[0]}]}), "cycle")
        self.refuse("glb", model({"nodes":[{"children":[2]},{"children":[2]},{"mesh":0}]}), "multiple parents")
        self.refuse("glb", model({"accessors":[{"bufferView":0,"componentType":5126,"type":"VEC3","count":4}]}), "exceeds")
        self.refuse("glb", model({"meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":300}]}]}), "index")
        self.refuse("glb", model(binary=struct.pack("<9f", float("nan"), 0, 0, 1, 0, 0, 0, 1, 0)), "Invalid GLB vertex")
        self.refuse("glb", model({"animations":[{}]}), "static GLB")
        self.refuse("glb", model({"extensionsRequired":["test"]}), "unsupported extension")
        self.refuse("glb", model({"extras":{"huge":1e200}}), "excessive number")

    def test_glb_embedded_atlas(self):
        tex = png()
        body = struct.pack("<15f", 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1) + tex
        data, a = imports.validate("world/atlas.glb", model({
          "bufferViews":[{"buffer":0,"byteLength":36},{"buffer":0,"byteOffset":36,"byteLength":24},
                         {"buffer":0,"byteOffset":60,"byteLength":len(tex)}],
          "accessors":[{"bufferView":0,"componentType":5126,"type":"VEC3","count":3},
                       {"bufferView":1,"componentType":5126,"type":"VEC2","count":3}],
          "meshes":[{"primitives":[{"attributes":{"POSITION":0,"TEXCOORD_0":1},"material":0}]}],
          "materials":[{"pbrMetallicRoughness":{"baseColorTexture":{"index":0}}}],
          "textures":[{"source":0}], "images":[{"bufferView":2,"mimeType":"image/png"}]}, body))
        self.assertEqual(a["triangles"], 1)
        self.assertEqual(struct.unpack_from("<4sIII", data), (b"EGM1", 1, 1, len(tex)))
        self.assertEqual(data[-len(tex):], tex)

    def test_png_dimensions_bombs_and_trailing(self):
        raw = png(extra=chunk(b"tEXt", b"description\0unneeded"))
        clean, a = imports.validate("world/image.png", raw)
        self.assertEqual((a["width"], a["height"]), (1,1))
        self.assertNotIn(b"tEXt", clean)
        self.refuse("png", raw[:-1], "Truncated|no end chunk")
        self.refuse("png", raw + b"x", "after PNG")
        self.refuse("png", png(3000, 1), "exceeds")
        self.refuse("png", png(pixels=b"\0" * 3000000), "disagrees")
        self.refuse("png", png(pixels=b"\x05" + bytes(4)), "row filter")
        damaged = bytearray(raw); damaged[30] ^= 1
        self.refuse("png", bytes(damaged), "checksum")
        self.refuse("png", png(extra=chunk(b"XXXX", b"test")), "critical")

    def test_jpeg_segment_and_table_checks(self):
        def segment(marker, data):
            return struct.pack(">BBH", 255, marker, len(data)+2) + data
        app = segment(0xe1, b"Exif\0\0synthetic")
        dqt = segment(0xdb, b"\0" + b"\x01"*64)
        sof = segment(0xc0, struct.pack(">BHHBBBB", 8, 1, 1, 1, 1, 0x11, 0))
        tables = b"\x01"+b"\0"*16
        dht = segment(0xc4, b"\0"+tables+b"\x10"+tables)
        sos = segment(0xda, bytes((1,1,0,0,63,0)))
        raw = b"\xff\xd8"+app+dqt+sof+dht+sos+b"\x3f\xff\xd9"
        clean, asset = imports.validate("world/test.jpg", raw)
        self.assertEqual((asset["width"], asset["height"]), (1,1))
        self.assertNotIn(b"Exif", clean)
        self.refuse("jpg", raw.replace(dht,b""), "Missing JPEG scan table")
        self.refuse("jpg", raw[:-2], "Truncated JPEG scan")

    def test_audio_length_and_malformed_pages(self):
        _, a = imports.validate("world/a.wav", wav(30))
        self.assertEqual(a["duration"], 30)
        self.refuse("wav", wav(30.125), "Limit 30")
        self.refuse("wav", wav(1)[:-1], "length")
        header = b"OpusHead\x01\x01\x00\x00\x80\xbb\x00\x00\x00\x00\x00"
        tags = b"OpusTags" + bytes(8)
        raw = ogg_page(2, 0, 0, [header]) + ogg_page(0, 1, 0, [tags])
        _, a = imports.validate("world/tone.ogg", raw + ogg_page(4, 2, 480, [b"\x00\x00"]))
        self.assertEqual(a["duration"], .01)
        self.refuse("ogg", raw + ogg_page(4, 3, 480, [b"\x00\x00"]), "sequence")
        self.refuse("ogg", raw + ogg_page(4, 2, 5000, [b"\x00\x00"]), "30 seconds")
        self.refuse("ogg", raw + ogg_page(4, 2, 480, [b"\x00\x00"])[:-1], "sequence")

    def test_python_only_parsed_and_export_path(self):
        raw = b'raise RuntimeError("do not execute")\n'
        clean, a = imports.validate("world/test.py", raw)
        self.assertEqual(a["source"], raw.decode())
        self.assertEqual(clean, raw)
        self.refuse("py", b"def (x)", "line 1")
        self.refuse("py", b"pass\n"*401, "lines")
        self.refuse("py", b"a"*33000, "characters")
        for path in ("../world/escape.obj", "/drive/world/../../test.obj", "world/..\\escape.obj"):
            with self.assertRaises(imports.AssetError):
                imports.validate(path, TRIANGLE)
        with self.assertRaisesRegex(imports.AssetError, "12 MB"):
            imports.validate("world/large.obj", bytes(imports.MAX_BYTES+1))
        with self.assertRaises(imports.AssetError):
            imports.validate_export("world/export.obj", TRIANGLE)
        imports.validate_export("world/export.glb", model())
        imports.validate_export("world/export.png", png())


class Store(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        TMP.mkdir(parents=True, exist_ok=True)

    def test_content_address_and_reference_aware_eviction(self):
        with tempfile.TemporaryDirectory(dir=TMP) as path, patch.object(imports, "MAX_FILES", 2):
            store = imports.MadeStore(path)
            first = store.put("world/first.obj", TRIANGLE)
            self.assertEqual(first["hash"], store.put("world/alias.obj", TRIANGLE)["hash"])
            second = store.put("world/second.glb", model())
            resolves = []
            with self.assertRaises(imports.AssetError):
                store.put("world/new.png", png(), lambda: resolves.append(True) or {first["hash"]})
            self.assertEqual(resolves, [True])
            with patch.object(imports.time, "monotonic", return_value=imports.time.monotonic()+121):
                with self.assertRaises(imports.AssetError):
                    store.put("world/new.png", png(), lambda: None)
                third = store.put("world/new.png", png(), lambda: {first["hash"]})
            self.assertEqual(store.get(first["hash"])[0], "application/octet-stream")
            self.assertEqual(store.get(third["hash"])[0], "image/png")
            with self.assertRaises(FileNotFoundError):
                store.get(second["hash"])
            with self.assertRaises(FileNotFoundError):
                store.get("../escape")
            self.assertEqual(len(list(Path(path).iterdir())), 2)

    def test_byte_quota(self):
        with tempfile.TemporaryDirectory(dir=TMP) as path, patch.object(imports, "MAX_DISK", 80):
            store = imports.MadeStore(path)
            first = store.put("world/first.obj", TRIANGLE)
            with self.assertRaises(imports.AssetError):
                store.put("world/photo.png", png(), set())
            self.assertEqual(store.get(first["hash"])[0], "application/octet-stream")

    def test_saved_references(self):
        a,b,c,d = (letter*64 for letter in "abcd")
        state = {"things":[{"made":{"hash":a},"madeSound":{"hash":b}}],
                 "madeAssets":{c:{}}, "bin":[{"data":{"obj":{"made":{"hash":d}}}}]}
        self.assertEqual(imports.used_hashes(state),{a,b,c,d})


if __name__ == "__main__":
    unittest.main()
