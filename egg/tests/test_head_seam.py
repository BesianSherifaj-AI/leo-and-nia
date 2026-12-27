"""A neck join must survive arbitrary bone rotations and facial poses."""
from pathlib import Path
import sys
import unittest
import numpy as np

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE/'lab/make'))
from rig import readglb


class JoinedHead(unittest.TestCase):
    def test_bind_and_pose(self):
        for who in ('leo','nia'):
            with self.subTest(who=who), np.load(HERE/f'lab/make/head/neck-{who}.npz',allow_pickle=False) as z:
                g,get,_=readglb(HERE.parent/f'web/models/head-{who}.glb')
                bones=np.array([g['nodes'][i]['name'] for i in g['skins'][0]['joints']])
                neck=next(m for m in g['meshes'] if m['name']=='Near_Neck')
                prim=neck['primitives'][0]
                a=prim['attributes']
                p,n,j,w=[get(a[k]) for k in ('POSITION','NORMAL','JOINTS_0','WEIGHTS_0')]
                rim=slice(-len(z['positions']),None)
                np.testing.assert_array_equal(p[rim],z['positions'])
                np.testing.assert_array_equal(n[rim],z['normals'])
                wb=z['bone_names'][z['joints']]
                jw=bones[j[rim]]
                for key in set(wb.ravel())|set(jw.ravel()):
                    np.testing.assert_array_equal((w[rim]*(jw==key)).sum(1),(z['weights']*(wb==key)).sum(1))
                for move in prim.get('targets',[])+list(neck['extras'].get('eggDeformations',{}).values()):
                    self.assertFalse(get(move['POSITION'])[rim].any())
                t=get(prim['indices']).reshape(-1,3)
                face=np.cross(p[t[:,1]]-p[t[:,0]],p[t[:,2]]-p[t[:,0]])
                self.assertTrue((np.einsum('ij,ij->i',face,n[t].mean(1))>0).all())


if __name__=='__main__':
    unittest.main()
