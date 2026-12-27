"""Test the portrait warp without rebuilding the texture plates."""
from pathlib import Path
import json
import sys
import unittest
import numpy as np

HERE = Path(__file__).resolve().parent / 'lab/make/head'
sys.path.insert(0, str(HERE))
from refit import fit, reshape
from throat import throat
from portrait_form import finish
from scalp_guide import outline
sys.path.insert(0, str(HERE.parent))
from rig import readglb
from performance_fit import FIT, MARKS, POSES


class PortraitFit(unittest.TestCase):
    def test_smile_lifts_instead_of_widening(self):
        g, get, _ = readglb(HERE.parents[3]/'web/models/head-nia.glb')
        for mesh in g['meshes']:
            if mesh['name'] != 'Near_Head':
                continue
            part = mesh['primitives'][0]
            p = get(part['attributes']['POSITION'])*1000 - [0,1600,0]
            targets = dict(zip(mesh['extras']['targetNames'],part['targets']))
            targets.update(mesh['extras']['eggDeformations'])
            for pose,weight,squint,jaw in [('mouthSmile',.68,.12,0),('mouthLaugh',.78,.18,.172)]:
                delta = get(targets['jawOpen']['POSITION'])*jaw
                for side in ('Left','Right'):
                    for name,k in [(pose,weight),('cheekSquint',squint)]:
                        delta += k*get(targets[name+side]['POSITION'])
                x,y,z = p.T
                for sign in (-1,1):
                    cheek=(sign*x>=31)&(y>-60)&(y<-12)&(z>70)
                    motion=delta[cheek]*1000
                    self.assertLessEqual((sign*motion[:,0]).max(),2.)
                    self.assertGreater(motion[:,1].mean(),.5)
                    self.assertGreater(motion[:,2].mean(),0.)

    def test_registration(self):
        data = json.loads(FIT.read_text(encoding='utf8'))
        self.assertEqual(data['order'], list(MARKS))
        for who in ('nia', 'leo'):
            for name in POSES:
                study = data[who][name]
                for key, shape in [('mm', (len(MARKS), 3)), ('fold', (2, 3, 2))]:
                    values = np.asarray(study[key])
                    self.assertEqual(values.shape, shape)
                    self.assertTrue(np.isfinite(values).all())

    def test_throat_join_and_eyes(self):
        eyes = np.array([[.03, 1.60, .122], [-.03, 1.60, .122]])
        for who in ('nia', 'leo'):
            np.testing.assert_array_equal(fit(eyes, 'Eye', who), eyes)
            with np.load(HERE / f'neck-{who}.npz', allow_pickle=False) as rim:
                p, n = rim['positions'], rim['normals']
                self.assertEqual(len(p), 48)
                q, r = reshape('Neck', p, n, who)
                q, r = throat(who, 'Neck', q, r)
                q, r = finish(who, 'Neck', q, r, np.zeros_like)
                np.testing.assert_array_equal(q, p)
                np.testing.assert_array_equal(r, n)

    def test_root_chart(self):
        for who in ('nia', 'leo'):
            curve = outline(who, 40)
            self.assertEqual(curve.shape, (40, 2))
            self.assertTrue(np.all(np.diff(curve[:, 0]) > 0))
            self.assertLess(np.linalg.norm(np.diff(curve, axis=0), axis=1).max(), 4)
        self.assertAlmostEqual(outline('nia', 40)[0, 1], 59.5)

    def test_exported_wet_margins(self):
        # Locate the opposing wet margins by their fitted bind coordinates.
        # The exporter renumbers them after refinement and splitting.
        sites = {
            'nia': [[0,-61.43,139.60],[0,-60.85,139.85],[-24.45,-59.60,129.81],[24.56,-59.53,129.78]],
            'leo': [[.37,-66.44,152.01],[.37,-65.91,152.58],[-25.06,-63.70,142.81],[27.85,-64.76,141.79]]
        }
        for who, marks in sites.items():
            g, get, _ = readglb(HERE.parents[3]/'web/models'/f'head-{who}.glb')
            mesh = next(m for m in g['meshes'] if m['name']=='Near_Head')
            part = mesh['primitives'][0]
            p = get(part['attributes']['POSITION'])*1000 - [0,1600,0]
            targets = dict(zip(mesh['extras']['targetNames'], part['targets']))
            targets.update(mesh['extras']['eggDeformations'])
            distance = np.linalg.norm(p[:,None]-marks, axis=2)
            self.assertLess(distance.min(0).max(), .35)
            ids = distance.argmin(0)
            rest = p[ids]
            self.assertLess(rest[0,1]-rest[1,1], .05)
            if who=='nia':
                self.assertLess(abs(rest[2,1]-rest[3,1]), .5)
            weights = dict(mouthPucker=.30, mouthFunnel=.14, viseme_ou=.55)
            shift = sum(get(targets[k]['POSITION'])[ids]*(1000*w) for k,w in weights.items())
            rounded = rest + shift
            self.assertGreater(rounded[0,1]-rounded[1,1], 8.)
            self.assertLess(np.ptp(rounded[2:,0]), 25.)
            np.testing.assert_allclose(shift[:2,2], 6., atol=.65)

    def test_smooth_temple_and_jaw(self):
        # Sample both sides of the head over the working depth of the warp.
        grid = np.mgrid[-70:71:7, -110:81:6, 45:166:10].reshape(3, -1).T
        p = (grid + [0, 1600, 0]) / 1000
        for who in ('nia', 'leo'):
            axes = np.eye(3) * .00001
            jac = np.stack([(fit(p+d, 'Head', who)-fit(p-d, 'Head', who))/.00002
                            for d in axes], axis=1)
            self.assertGreater(np.linalg.det(jac).min(), .25)
        temple = np.array([[.067, 1.64, .075]])
        self.assertAlmostEqual(fit(temple, 'Head')[0, 0]/.067, .95, delta=.01)


if __name__ == '__main__':
    unittest.main()
