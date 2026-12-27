"""Check the delivered envelopes after glTF attribute and material splits."""
from pathlib import Path
import sys
import unittest
import numpy as np

EGG=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(EGG/'tests'/'lab'/'make'))
from rig import readglb


class BodyEnvelope(unittest.TestCase):
    def test_welded_levels(self):
        for who in ('leo','nia'):
            g,get,_=readglb(EGG/'web'/'models'/('body-'+who+'.glb'))
            self.assertEqual(len(g['skins'][0]['joints']),101)
            self.assertEqual(len(g['scenes'][0]['extras']['marks']),24)
            previous=ring=None
            for tier,count in zip(('Near','Mid','Far'),(45000,18000,6000)):
                meshes=[m for m in g['meshes'] if m['name'].startswith(tier+'_')]
                self.assertEqual([m['name'] for m in meshes],[tier+'_Arms',tier+'_Shirt'])
                pos=[];tri=[]
                for m in meshes:
                    prim=m['primitives'][0]
                    a=prim['attributes']
                    j,w=get(a['JOINTS_0']),get(a['WEIGHTS_0'])
                    self.assertEqual(j.shape,w.shape)
                    self.assertEqual(w.shape[1],4)
                    self.assertTrue(j.max()<101 and w.min()>=0)
                    self.assertTrue(np.allclose(w.sum(1),1,atol=1.e-6))
                    self.assertTrue(np.isfinite(get(a['TEXCOORD_0'])).all())
                    self.assertTrue(np.allclose(np.linalg.norm(get(a['NORMAL']),axis=1),1,atol=2.e-5))
                    self.assertEqual(g['materials'][prim['material']].get('alphaMode','OPAQUE'),'OPAQUE')
                    tri.append(get(prim['indices']).astype('i').reshape(-1,3)+sum(map(len,pos)))
                    pos.append(get(a['POSITION']))
                p,weld=np.unique(np.vstack(pos),axis=0,return_inverse=True)
                f=weld.ravel()[np.vstack(tri)]
                self.assertEqual(len(f),count)
                a=f.ravel();b=np.roll(f,-1,axis=1).ravel()
                edges=a*len(p)+b
                self.assertEqual(len(np.unique(edges)),len(edges))
                boundary=~np.isin(edges,b*len(p)+a)
                self.assertEqual(boundary.sum(),48)
                self.assertEqual(len(p)-(len(edges)+48)//2+count,1)
                rim=p[np.unique(a[boundary])]
                if ring is not None:np.testing.assert_array_equal(rim,ring)
                ring=rim
                points=set(map(bytes,p))
                if previous is not None:self.assertTrue(points<=previous)
                previous=points


if __name__=='__main__':
    unittest.main()

