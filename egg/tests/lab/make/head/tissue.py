"""Local corrections to the clothed draft using the consecutive expression takes."""
from io import BytesIO
import numpy as np
from PIL import Image
from faces import LID_L,LID_R,LIP
from paint import enamel,webp,bell,fade

def expression(who,head):
    # Preserve the same lip curve across widths. The study smiles span 1.20x
    # the neutral mouth and the parted laugh 1.36x. Move cheek tissue with
    # the corner rather than stretching a narrow strip around it.
    leo=who=='leo'
    x,y,z=(head['p']*1000-[0,1600,0]).T
    a=np.abs(x)
    front=fade(z,80,122)
    for side,sign in [('Left',1),('Right',-1)]:
        corner=bell(x-sign*23,16)*bell(y+62,12)*front
        cheek=bell(x-sign*41,23)*bell(y+34,19)*front
        for key,amount in [('mouthSmile',1.),('mouthLaugh',1.18)]:
            d=head['d'][key+side]
            d[:,0]+=sign*(corner*.00053-cheek*.00091)*amount
            d[:,1]+=(cheek*.00182+corner*.00051)*amount
            d[:,2]+=(cheek*.00097-corner*.00064)*amount
    for key in ['mouthPucker','mouthFunnel','viseme_ou','viseme_oh']:
        d=head['d'][key]
        d[:,2]+=.00126*bell(a,24)*bell(y+64,13)*front
        d[:,0]-=.00071*np.tanh(x/8)*bell(a-21,12)*bell(y+64,12)*front
    # A narrower upper opening than the source MPFB pose, while maintaining
    # the existing seal on a full blink. Shape zero is still an open eye.
    for loop,side in [(LID_L,'Left'),(LID_R,'Right')]:
        cols=np.r_[22:28,0:8]
        ids=loop[:,cols]
        arc=np.sin(np.linspace(0,np.pi,len(cols)))**.75
        delta=np.array([1,1,1,.95,.86,.64,.43,.25,.12])[:,None]*arc*(.00085 if leo else .00062)
        head['p'][ids,1]-=delta
        head['d']['eyeBlink'+side][ids,1]+=delta
    # Close the wet seam under the central upper-lip tubercle.
    for j,w in enumerate([.27,.25,.17,.06]):
        ids=LIP[j,13:26]
        head['p'][ids,1]+=w*.001*bell(x[ids],18)

def gingiva(o):
    # Use the crown axes as guides for a contiguous gingival cuff. Keep its
    # surface behind the enamel, and inherit the lower arch's speech motion.
    crowns=o['p'].reshape(2,2,6,4,8,3)
    t=[];p=[];uv=[];parent=[]
    for row in range(2):
        for side in range(2):
            for i in range(6):
                root=crowns[row,side,i,0]
                n=len(o['p'])+len(p)
                for k in [0,1,2,3]:
                    v=root[k]
                    ix=32*(12*row+6*side+i)+k
                    for j in range(3):
                        shift=(-.0018 if k in (0,3) else -.0012) if j==0 else .001 if j==1 else .005
                        p.append(v+[0,shift*(-1 if row else 1),-.00085 if j==0 else -.00028])
                        uv.append([.78+.024*k,.18+j*.26])
                        parent.append(ix)
                for k in range(-1 if i else 0,3):
                    for j in range(2):
                        a=n+k*3+j
                        t.extend([(a,a+1,a+3),(a+1,a+4,a+3)])
    o['p']=np.vstack([o['p'],p])
    o['t']=np.vstack([o['t'],t])
    o['uv']=np.vstack([o['uv']*[.48,1]+[.01,0],uv])
    for group in ('d','w'):
        for name,data in o[group].items():o[group][name]=np.concatenate([data,data[parent]])
    ivory=np.asarray(Image.open(BytesIO(enamel())).convert('RGB')).astype('f')
    gum=np.ones_like(ivory)*[140,57,62]
    gum*=np.linspace(1,.46,len(gum))[:,None,None]
    # Bring upper edges down just over one millimetre, leaving room for
    # the F contact, and recess back molars under the gingiva.
    o['p'][:384,1]-=.00115
    o['p'][:384,2]+=.00068
    return webp(np.hstack([ivory*1.12,gum]),quality=95)

def oral_cavity(tongue,who):
    # A continuous back wall blocks the sky through the open throat.
    # The anterior tongue and teeth remain separate articulate surfaces.
    from rig import merge
    n=28
    a=np.arange(n)*2*np.pi/n
    p=[[0,1.529,.081]]
    tri=[]
    for row in range(1,5):
        r=row/4
        for i in range(n):
            p.append([.043*r*np.cos(a[i]),1.53+.027*r*np.sin(a[i]),
                      (.092 if who=='leo' else .083)+.015*r*r])
            j=1+(row-1)*n+i
            k=1+(row-1)*n+(i+1)%n
            if row==1:tri.append((0,j,k))
            else:tri.extend(((j-n,j,k),(j-n,k,k-n)))
    # The back wall follows the jaw by a fraction of the tongue-base excursion.
    p=np.asarray(p)
    root=tongue['p'][:,2].argmin()
    wall=dict(p=p,t=np.asarray(tri),w={'head':np.ones(len(p))},
              uv=np.tile([.5,.004],(len(p),1)),
              d={key:np.broadcast_to(delta[root]*.32,p.shape) for key,delta in tongue['d'].items()})
    tongue['uv'][:,1]=.08+.91*tongue['uv'][:,1]
    return merge([tongue,wall])
