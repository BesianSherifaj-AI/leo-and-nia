"""Check the fitted portraits, including data shared across detail tiers."""
from pathlib import Path
import sys
import unittest

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
MODELS = HERE.parent / 'web/models'
sys.path.insert(0, str(HERE/'lab/make'))
from rig import readglb


class PortraitAssets(unittest.TestCase):
    def test_fitted_neck(self):
        for name in ('nia', 'leo'):
            head, read, _ = readglb(MODELS/f'head-{name}.glb')
            body, get, _ = readglb(MODELS/f'body-{name}.glb')
            fit = body['scenes'][0]['extras']['fit']
            throat = next(m for m in head['meshes'] if m['name'] == 'Near_Neck')
            p = read(throat['primitives'][0]['attributes']['POSITION'])[-48:].astype(float)
            seam = p * fit['portraitScale'] + fit['portraitOffset']
            for tier in ('Near', 'Mid', 'Far'):
                with self.subTest(name=name, tier=tier):
                    arms = next(m for m in body['meshes'] if m['name'] == tier+'_Arms')
                    q = get(arms['primitives'][0]['attributes']['POSITION'])
                    hits = [np.min(np.linalg.norm(q-v, axis=1)) for v in seam]
                    self.assertLess(max(hits)*1000, .001)

    def test_articulation_and_size(self):
        for file, size, faces in (
            ('body-nia.glb', 12140152, 69000), ('body-leo.glb', 11729564, 69000),
            ('head-nia.glb', 12282252, 37689), ('head-leo.glb', 12363244, 37793)
        ):
            with self.subTest(file=file):
                path = MODELS/file
                self.assertLessEqual(path.stat().st_size, size*1.05)
                model, get, _ = readglb(path)
                total = 0
                for m in model['meshes']:
                    for part in m['primitives']:
                        ids = get(part['indices'])
                        p = get(part['attributes']['POSITION'])
                        total += ids.size//3
                        self.assertLess(ids.max(), len(p))
                        self.assertTrue(np.isfinite(p).all())
                        controls = m.get('extras', {}).get('eggDeformations', {})
                        if m['name'] == 'Near_Head':
                            self.assertGreaterEqual(len(part['targets']), 67)
                        for target in [*part.get('targets', []), *controls.values()]:
                            for attr in target.values():
                                delta = get(attr)
                                self.assertEqual(delta.shape[0], len(p))
                                self.assertTrue(np.isfinite(delta).all())
                self.assertLessEqual(total, faces*1.05)

    def test_lock_coverage(self):
        path = MODELS/'hair-locks.png'
        # Round 4 replaces the eight solid banks with indexed body and
        # strand banks and explicitly budgets 1 MB for their baked mips.
        self.assertLessEqual(path.stat().st_size, 1_000_000)
        with Image.open(path) as atlas:
            self.assertEqual(atlas.size, (1024, 768))
            alpha = np.asarray(atlas)[:, :, 3] / 255
        banks = alpha[:512].reshape(2, 256, 8, 128)
        body, strand = banks
        roots = body[4:18].mean((0, 2))
        middle = body[121:135].mean((0, 2))
        self.assertTrue(((.70 < roots) & (roots < .87)).all())
        self.assertTrue(((.48 < middle) & (middle < .64)).all())
        self.assertTrue((body[205:].mean((0, 2)) < .20).all())
        for side in (slice(0, 16), slice(-16, None)):
            edges = body[48:170, :, side].mean((0, 2))
            core = body[48:170, :, 42:86].mean((0, 2))
            self.assertTrue((edges < .56*core).all())
        for section in (slice(4, 18), slice(121, 135)):
            coverage = strand[section].mean((0, 2))
            self.assertTrue(((.15 <= coverage) & (coverage <= .35)).all())
        h, w, x, reference = 512, 1024, 0, alpha[:512]
        while h > 1 or w > 1:
            h2, w2 = max(1, h//2), max(1, w//2)
            reference = reference.reshape(h2, min(2, h), w2, min(2, w)).mean((1, 3))
            mip = alpha[512:512+h2, x:x+w2]
            self.assertLessEqual(np.max(abs(reference-mip)), 1/255+1e-9)
            h, w, x = h2, w2, x+w2


if __name__ == '__main__':
    unittest.main()
