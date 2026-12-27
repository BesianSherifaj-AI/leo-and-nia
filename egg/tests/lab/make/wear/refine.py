"""Final press of the W2 fitted pattern. No remeshing or extra runtime buffers.

Run once on a fresh buildw2 export or use --source to keep an unmodified reference.
"""
from pathlib import Path
import argparse, json, struct, zlib
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from fit import glb, normal, unit, WEB, DEST

def fade(a,b,x):
    t=np.clip((x-a)/(b-a),0.,1.)
    return t*t*(3.-2.*t)

def smooth(t,n):
    r,c=t[:,[0,1,2]].ravel(),t[:,[1,2,0]].ravel()
    m=coo_matrix((np.ones(len(r)),(r,c)),shape=(n,n)).tocsr()
    m=m+m.T
    return m.multiply(1/np.maximum(1,m.sum(1))).tocsr()

def blur(m,x,steps):
    q=x.copy()
    for _ in range(steps):q=.36*q+.64*(m@q)
    return q

def fold(d,r):
    q=(d/r)**2
    return (1-1.32*q)*np.exp(-q)

def press_top(who,meta,p,u,z,arm,m,lod,j):
    x,y,depth=p.T
    hip=j['pelvis'][1]
    nia=who=='nia'
    scale=.924 if nia else 1.
    h=(y-hip)/scale
    a=x+.015
    side=np.sign(a)
    ax=abs(a)
    chest=1-fade(.12,.59,arm)
    back=fade(-.018,-.065,depth)*fade(.045,.119,h)*fade(.491,.384,h)*chest
    # Relax the prominent vertical pleats across the back without rounding the
    # waist. Only the short wavelengths and the normal component are removed.
    loose=blur(m,depth,[28,8,3][lod])
    depth+=back*(loose-depth)*.97
    v=h-.245
    drags=.0024*fold(a-.067-.19*v,.041)-.00165*fold(a+.055+.22*v,.043)
    drags+=.0013*fold(a+.014-.11*v,.036)
    depth-=back*drags
    pull=.0032*fold(h-.152-.47*a,.037)-.0022*fold(h-.201-.46*a,.041)
    depth-=back*pull*fade(.16,.04,abs(a+.045))
    # Set in the sleeve. Take the extra ease from the top of the cap and
    # keep the fall at the outer shoulder continuous with the yoke.
    sy=j['upperarm_l'][1]
    shoulder=np.where(side>0,j['upperarm_l'][0],j['upperarm_r'][0])
    dx=(x-shoulder)*side
    cap=fade(-.078,.019,dx)*fade(-.167,-.036,y-sy)*fade(.114,.058,abs(depth+.006))
    y-=cap*fade(-.037,.059,y-sy)*(.004 if nia else .008)
    x-=side*cap*fade(.005,.07,dx)*(.003 if nia else .005)
    # A shallow pressed channel marks the join at the shoulder point.
    height=(y-hip)*.938/hip
    line=(.162 if nia else .200)-.029*(1.-fade(.294,.527,height))
    seam=.0017*fold(ax-line,.0055)*fade(.275,.353,h)
    depth-=seam*fade(.015,.053,abs(depth)) * np.sign(depth)
    y-=seam*fade(.387,.517,h)
    if meta['style']=='short':
        # Distribute shortening over the whole sleeve, keeping the facing and
        # its two rows of topstitching exactly the same width.
        knit=meta['cut']=='shortknit'
        lift=(.003 if nia else .012) if knit else (.012 if nia else .032)
        # Distance along the actual garment avoids a hard step where a
        # shoulder skin weight gives way to the humerus.
        graph=m.copy()
        row,col=graph.nonzero()
        graph.data=np.linalg.norm(p[row]-p[col],axis=1)
        ends=(z==0)&(u[:,18]==255)&(ax>.080)
        dist=dijkstra(graph,indices=np.flatnonzero(ends),directed=False,min_only=True,limit=.31)
        length=.146 if nia else .179
        cuff=fade(length+.03,.011,dist)
        # Grade the sleeve length from the shoulder to a nearly level rim.
        # The old armhole slope left a corner digging into the biceps.
        y+=cuff*lift
        endBand=fade(.114,.017,dist)
        for sign in [-1,1]:
            e=ends&(a*sign>0)
            if not e.any():continue
            v=(a*sign>0)*endBand
            centre=p[e].mean(0)
            tilt=np.linalg.lstsq(np.column_stack((x[e]-centre[0],depth[e]-centre[2])),y[e]-centre[1],rcond=None)[0]
            y-=v*((x-centre[0])*(tilt[0]-.085*sign)+(depth-centre[2])*tilt[1])
        center=shoulder+side*(.002 if nia else .005)
        vx=x-center
        vz=depth+.011
        radius=np.maximum(.015,np.hypot(vx,vz))
        width=(.049 if nia else .056) if knit else (.051 if nia else .059)
        adjustment=cuff*(width-radius)*.62*fade(width+.013,width-.003,radius)
        x+=vx*adjustment/radius
        depth+=vz*adjustment/radius
        arm=np.maximum(arm,fade(length*.87,.032,dist))
    # The old overhead field stored the same lighting change as the baked
    # normals. Reuse its third byte as a continuous sleeve coordinate.
    # Spread sleeve influence through the adjoining armhole triangles.
    arm+=.62*(blur(m,arm,[6,3,1][lod])-arm)
    mask=fade(.025,.895,arm)
    u[:,30]=np.rint(mask*127).astype('u1')
    yoke=fade(.10,.21,ax)*fade(.29,.422,h)
    q=np.maximum(back,.72*yoke)
    return q

def press_leg(who,meta,p,u,z,arm,m,lod,j):
    x,y,depth=p.T
    if meta['cut']=='shorts':return np.zeros(len(x))
    h=y-j['calf_l'][1]
    # Press the front flat between the lower thigh and the shin. Rear bias
    # folds converge at the inseam and take up the compressed length.
    knee=fade(.213,.087,abs(h))
    face=fade(-.024,.049,depth)
    d=blur(m,p,[15,4,2][lod])-p
    p+=knee[:,None]*d*.48
    depth+=face*knee*d[:,2]*.43
    a=abs(x+.018)-.10
    slack=.0039*fold(h+.056+.23*a,.019)-.0027*fold(h+.014-.24*a,.017)
    slack+=.003*fold(h-.036+.33*a,.022)
    depth-=slack*(1-face)
    # A broad light source used to reveal a hard pocket of normals high
    # on the inseam. Average that area with the seat before skinning it.
    thigh=fade(.045,.132,h)*fade(.395,.257,h)
    return np.maximum(.92*thigh,knee*(.46+.47*face))

def rib_rows(u):
    # Seven rows run across the neck binding, including the two turned lips.
    # Reuse the trim coordinate for the actual stitch placement.
    collar=(u[:,19]&15)==11
    count=int(collar.sum())
    if count:
        assert count%7==0
        u[collar,18]=np.repeat([0,6,21,120,230,249,255],count//7)

def row(who,meta,raw,t,lod,j):
    u=raw.copy()
    p=u[:,:6].copy().view('<i2').astype(float)/10000
    z=u[:,19]&15
    pants=meta['kinds'][0]=='bottom'
    main=(z==3) if pants else ((z==0)|(z==2))
    panel=t[main[t].all(1)]
    if not len(panel):raise ValueError('Missing panel')
    n=len(u)
    m=smooth(panel,n)
    arm=np.array([any(s in name for s in ('upperarm','lowerarm','hand','elbow','wrist')) for name in meta['bones']])[u[:,10:14]]
    arm=(arm*u[:,14:18]).sum(1)/255.
    p0=p.copy()
    q=(press_leg if pants else press_top)(who,meta,p,u,z,arm,m,lod,j)
    # Transport trim by the same shift as its closest panel, so that a row of
    # stitches doesn't sink into a turned cuff. Preserve the rolled edge.
    ids=np.flatnonzero(~main)
    surface=np.flatnonzero(main)
    if len(ids):
        dist,near=cKDTree(p0[surface]).query(p0[ids],k=3)
        near=surface[near]
        w=1/(.0002+dist**2)
        p[ids]=p0[ids]+np.einsum('ij,ijk->ik',w/w.sum(1,keepdims=True),(p-p0)[near])
        q[ids]=0
        if not pants:
            u[ids,30]=u[near[:,0],30]
            # Bind the four facing rings to the same rim coordinates. It
            # keeps their rolled edge continuous even at full shoulder roll.
            if meta['style']=='short':
                for side in [-1,1]:
                    short=(p[:,1]>j['pelvis'][1]+.135)&((p[:,0]+.016)*side>.07)
                    sel=short&(z==13)
                    brim=np.flatnonzero(short&(z==0)&(u[:,18]==255))
                    if len(brim) and sel.any():
                        _,link=cKDTree(p0[brim]).query(p0[sel])
                        edge=brim[link]
                        p[sel]=p[edge]+p0[sel]-p0[edge]
                        u[sel,10:18]=u[edge,10:18]
                        u[sel,28:32]=u[edge,28:32]
    # Do not smear the dye. Press the geometric normal, attenuation and
    # motion deltas together, keeping sharp details away from the correction.
    n0=u[:,6:9].copy().view('i1')/127.
    n1=unit(blur(m,normal(p,panel),[3,2,1][lod]))
    n1*=np.where((n0*n1).sum(1)<0,-1,1)[:,None]
    n2=unit(n0+(n1-n0)*q[:,None])
    u[:,6:9]=np.rint(n2*127).astype('i1').view('u1')
    u[:,19]=z+(np.rint((u[:,19]>>4)*(1-.88*q)).astype('u1')<<4)
    for ix in range(20,36):
        if not pants and ix==30:continue
        v=u[:,ix].copy().view('i1')
        u[:,ix]=np.rint(v*(1-.75*q)).astype('i1').view('u1')
    if meta['kinds'][0]=='top' and meta['style']=='short':
        from armhole import roll
        roll(p,panel,u,meta,who,j)
    rib_rows(u)
    xyz=np.rint(p*10000).astype('<i2')
    u[:,:6]=xyz.view('u1')
    a,b,c=xyz.astype('i8')[t].transpose(1,0,2)
    t=t[np.any(np.cross(b-a,c-a),axis=1)]
    return struct.pack('<II',len(p),t.size)+u.tobytes()+t.tobytes()

def refine(path,out,rig):
    blob=zlib.decompress(path.read_bytes())
    at=4+struct.unpack_from('<I',blob)[0]
    meta=json.loads(blob[4:at])
    if meta.get('press') in (3,4,5):raise ValueError('Use the unpressed W2 file as input')
    assert meta['stride']==36
    meta['press']=5 if meta['kinds'][0]=='top' and meta['style']=='short' else 3
    text=json.dumps(meta,separators=(',',':')).encode()
    text+=b' '*(-len(text)%4)
    rows=[]
    for who in ['leo','nia']:
        for lod in range(3):
            n,k=struct.unpack_from('<II',blob,at)
            u=np.frombuffer(blob,'u1',n*36,at+8).reshape(n,36)
            t=np.frombuffer(blob,'<u2',k,at+8+n*36).reshape(-1,3)
            at+=8+n*36+k*2
            rows.append(row(who,meta,u,t,lod,rig[who]))
    assert len(blob)==at
    buf=zlib.compress(struct.pack('<I',len(text))+text+b''.join(rows),7)
    (out/path.name).write_bytes(buf)
    print(path.stem,len(buf))

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--source',type=Path,default=DEST)
    parser.add_argument('--dest',type=Path,default=DEST)
    parser.add_argument('ids',nargs='*')
    args=parser.parse_args()
    args.dest.mkdir(exist_ok=True,parents=True)
    rig={}
    for who in ['leo','nia']:
        names,bones,_=glb(WEB/'models'/('body-'+who+'.glb'))
        rig[who]=dict(zip(names,bones))
    tops=['tee','knit-top','pullover','hoodie','training-shirt']
    for name in args.ids or tops+[x+'-sleeve' for x in tops]+['summer-dress','jeans','slim-jeans','chinos']:
        refine(args.source/(name+'.bin'),args.dest,rig)
