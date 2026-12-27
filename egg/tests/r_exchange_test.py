"""Logical checks for model measurements, limits and asset retention."""
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

from imports_test import TMP, imports, model, png


class Exchange(unittest.TestCase):
    def test_degenerate_faces_do_not_change_rendered_size(self):
        good = (0, 0, 0, 1, 0, 0, 0, 1, 0)
        zero = (100, 50, 0, 101, 50, 0, 102, 50, 0)
        source = model({"accessors": [dict(bufferView=0, componentType=5126, type="VEC3", count=6)]},
                       struct.pack("<18f", *good, *zero))
        actual, info = imports.validate("world/face.glb", source)
        expected, expected_info = imports.validate("world/face.glb", model())
        self.assertEqual(info, expected_info)
        self.assertEqual(actual, expected)

    def test_empty_selected_scene_does_not_import_unattached_geometry(self):
        with self.assertRaisesRegex(imports.AssetError, "no triangles"):
            imports.validate("world/empty.glb", model({"nodes": [], "scenes": [{}]}))

    def test_malformed_unsupported_and_oversized_glb(self):
        bad = (
            model()[:19], model() + b"junk", bytes(imports.MAX_BYTES + 1),
            model({"skins": [{}]}), model({"animations": [{}]}),
            model({"meshes": []}), model({"extensionsRequired": ["UNSUPPORTED"]}),
            model(binary=struct.pack("<9f", *([float("nan")] * 9))),
            model(binary=struct.pack("<9f", *([0.] * 9))),
        )
        for source in bad:
            with self.assertRaises(imports.AssetError):
                imports.validate("world/bad.glb", source)

    def test_triangle_limits_apply_to_indexed_input_and_canonical_output(self):
        points = struct.pack("<9f", 0, 0, 0, 1, 0, 0, 0, 1, 0)

        def many(count):
            indices = struct.pack("<3H", 0, 1, 2) * count
            return model({
                "bufferViews": [dict(buffer=0, byteLength=36),
                                dict(buffer=0, byteOffset=36, byteLength=len(indices))],
                "accessors": [dict(bufferView=0, componentType=5126, type="VEC3", count=3),
                              dict(bufferView=1, componentType=5123, type="SCALAR", count=count*3)],
                "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1}]}],
            }, points + indices)

        with self.assertRaisesRegex(imports.AssetError, "160000|integer"):
            imports.validate("world/excess.glb", many(imports.INPUT_TRIANGLES + 1))
        data, info = imports.validate("world/large.glb", many(imports.MAX_TRIANGLES + 1))
        self.assertEqual(info["triangles"], imports.MAX_TRIANGLES)
        self.assertEqual(info["sourceSize"], 1)
        self.assertEqual(len(data), 16 + 3*16*imports.MAX_TRIANGLES)

    def test_store_capacity_over_200_distinct_imports(self):
        TMP.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=TMP) as folder, patch.object(imports, "MAX_FILES", 12):
            store = imports.MadeStore(folder)
            with patch.object(imports.time, "monotonic", return_value=1):
                keep = store.put("world/old.glb", model())["hash"]
            for i in range(200):
                with patch.object(imports.time, "monotonic", return_value=122 * (i + 1)):
                    item = store.put(f"world/tile-{i}.png", png(pixels=bytes((0, i, 0, 0, 255))), {keep})
                    self.assertEqual(store.get(item["hash"])[0], "image/png")
                    self.assertLessEqual(len(list(Path(folder).iterdir())), 12)
            self.assertEqual(store.get(keep)[0], "application/octet-stream")


if __name__ == "__main__":
    unittest.main()
