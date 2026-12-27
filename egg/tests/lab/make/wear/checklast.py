"""Check final quantized footwear against the frozen feet, in millimetres."""
from posecloth import *
from last import Last

def check():
    worst=0
    people=[Figure(who) for who in ('leo','nia')]
    for g in catalogue():
        if g['kinds'][0]!='shoes':continue
        data=zlib.decompress((DEST/(g['id']+'.bin')).read_bytes())
        k=4+struct.unpack_from('<I',data)[0]
        for f in people:
            for level in range(3):
                n,indices=struct.unpack_from('<II',data,k)
                raw=np.frombuffer(data,dtype=np.uint8,offset=k+8,count=n*36).reshape(n,36)
                points=raw[:,:6].copy().view('<i2')/1.e4
                tri=np.frombuffer(data,dtype='<u2',offset=k+8+36*n,count=indices).reshape(-1,3)
                k+=8+n*36+indices*2
                a,b,c=points[tri].transpose(1,0,2)
                assert np.all(np.linalg.norm(np.cross(b-a,c-a),axis=1)>1.e-12)
                assert np.all(raw[:,14:18].sum(1)==255)
                for side in ('l','r'):
                    last=Last(Ready(f,g,level),side)
                    p=last.local(points[points[:,0]*last.sign>0])
                    actual=np.ptp(p[:,[2,0]],axis=0)
                    error=np.abs(actual-last.size[[2,0]]).max()
                    worst=max(worst,error)
                    print(f.who,g['id'],level,side,'length width',actual.round(2),'error',round(error,3))
        assert k==len(data)
    print('Largest error mm',round(worst,4))
    assert worst<.15
if __name__=='__main__':check()

