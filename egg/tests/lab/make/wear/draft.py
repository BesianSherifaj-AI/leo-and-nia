"""Flat metric blocks. The second coordinate set is only the dressing jig."""
from pathlib import Path
import json
import numpy as np
from scipy.spatial import cKDTree
from scipy.interpolate import PchipInterpolator as Spline
from fit import ROOT,WEB,glb,dense,normal,unit,smooth,top
from patterns import arm_columns,skin,boundary
from sew import grid

CACHE=ROOT/'work/w2'
CACHE.mkdir(exist_ok=True,parents=True)
sat=lambda x:np.clip(x,0,1)

class Figure:
    def __init__(self,who):
        self.who=who
        self.names,j,self.body=glb(WEB/'models'/('body-'+who+'.glb'))
        self.j=dict(zip(self.names,j))
        self.neck=self.j['neck_01']
        self.hip=self.j['pelvis'][1]
        self.female=who=='nia'
        self.s=.924 if self.female else 1.
        self.arm=arm_columns(self.names)
        rig=json.loads((CACHE/(who+'-rig.json')).read_text())
        assert self.names==rig['names']
        self.poses={k:np.array(v).reshape(-1,4,4).transpose(0,2,1) for k,v in rig['samples'].items()}
        self.p,self.t,self.w=self.mesh('Mid')
        self.mask=self.w[:,self.arm].sum(1)>.25
    def mesh(self,lod):
        a,b=[self.body[lod+'_'+k] for k in ['Arms','Shirt']]
        return np.vstack((a[0],b[0])),np.vstack((a[1],b[1]+len(a[0]))),dense(np.vstack((a[2],b[2])),np.vstack((a[3],b[3])),len(self.names))
    def pin(self,name,n):
        w=np.zeros((n,len(self.names)));w[:,self.names.index(name)]=1
        return w
    def weights(self,p,arm,legs):
        out=np.zeros((len(p),len(self.names)))
        part=np.where(arm,np.sign(p[:,0]+.015),np.where(legs,2*np.sign(p[:,0]+.022),0))
        for k in np.unique(part):
            take=part==k
            allowed=self.mask if abs(k)==1 else ~self.mask
            if abs(k)==2:allowed=allowed&((self.p[:,0]+.022)*k>-.006)
            q=self.p[allowed]
            d,i=cKDTree(q).query(p[take],12)
            w=1/(.012+d)**2.8
            out[take]=np.einsum('ij,ijk->ik',w/w.sum(1,keepdims=True),self.w[allowed][i])
        return out

class Pattern:
    def __init__(self):
        self.flat=[];self.jig=[];self.tri=[];self.seams=[];self.baste=[];self.part=[];self.offset=0
    def panel(self,plane,form,pin,name,reverse=False):
        rows,cols=form.shape[:2]
        q=np.arange(self.offset,self.offset+rows*cols).reshape(rows,cols)
        t=grid(rows,cols)+self.offset
        self.tri.append(t[:,::-1] if reverse else t)
        self.jig.append(form.reshape(-1,3))
        self.flat.append(np.column_stack((plane.reshape(-1,2),np.full(rows*cols,len(self.flat)*.15))))
        self.baste.append(np.broadcast_to(pin,(rows,cols)).ravel())
        self.part.append(np.full(len(form.reshape(-1,3)),name))
        self.offset+=rows*cols
        return q
    def sew(self,a,b):
        self.seams.extend(zip(np.ravel(a),np.ravel(b)))
    def finish(self,f):
        p=np.vstack(self.jig);flat=np.vstack(self.flat);t=np.vstack(self.tri)
        part=np.concatenate(self.part);pin=np.concatenate(self.baste)
        stitch=np.array(self.seams)
        # A shared vertex after sewing keeps both sides of an edge attached.
        ids=np.arange(len(p))
        for a,b in stitch:
            if ids[a]!=ids[b]:ids[ids==ids[b]]=ids[a]
        _,ids=np.unique(ids,return_inverse=True)
        ids=ids.ravel()
        def merge(x):return combine(x,ids)
        base=merge(p);tri=ids[t]
        pn=merge(pin);arm=merge((part==2).astype(float))>.49
        legs=merge((part==3).astype(float))>.5
        w=f.weights(base,arm,legs)
        m=smooth(tri,len(base))
        for _ in range(3):w=.62*w+.38*(m@w)
        w=w/w.sum(1,keepdims=True)
        # Leave a few millimetres of fabric for springs to take up at each edge.
        q=base[ids].copy()
        for j,block in enumerate(self.jig):
            a=sum(map(len,self.jig[:j])); ix=slice(a,a+len(block))
            q[ix]+=.002*unit(block.mean(0)-q[ix])
        pn[ids[stitch[:,0]]]=np.maximum(pn[ids[stitch[:,0]]],np.where(base[ids[stitch[:,0]],1]>f.hip+.22,.937,.91))
        return dict(p=base,t=tri,w=w,pin=pn,arm=arm,flat=flat,garment=q,
                    panels=t,seam=stitch,owner=ids,group=part)
def combine(x,ids):
    size=np.bincount(ids)
    y=np.zeros((len(size),)+x.shape[1:])
    np.add.at(y,ids,x)
    return y/size.reshape((len(size),)+(1,)*(x.ndim-1))

def bodice(f,cut='knit-top',long=False):
    b=Pattern();s=f.s;girl=f.female
    hood=cut=='hoodie';sweater=cut=='pullover';sport=cut=='training-shirt'
    neck=f.neck[1]
    hem=f.hip+(.035 if girl else .008)-(.028 if hood else .002 if sweater else 0)
    shoulder=neck-.037*s
    under=neck-.205*s
    wide=.148 if girl else .184
    # Stations measured on the closed sports layer. Circumferences, in m.
    # Chest +50 mm, natural waist +70/100 mm, hip +50 mm.
    stations=([.845,.89,.93,.97,1.01,1.05,1.09,1.13,1.17,1.21,1.25,1.29,1.33,1.37,1.41] if girl else
              [.89,.93,.97,1.01,1.05,1.09,1.13,1.17,1.21,1.25,1.29,1.33,1.37,1.41,1.45,1.49,1.53])
    measured=([.938,.946,.892,.814,.728,.685,.701,.755,.822,.866,.866,.827,.766,.671,.347] if girl else
              [.951,.947,.914,.882,.845,.821,.826,.848,.879,.923,.994,1.033,1.022,.999,.962,.763,.56])
    # The finished hem sits at high hip. The panels taper on the way down
    # from the chest. They do not copy the abdomen or the lumbar hollow.
    belt,waist,bust=(.905,1.05,1.23) if girl else (.95,1.098,1.34)
    drop=neck-.08*s
    ease=Spline([belt,waist,bust,drop],[.05,.07 if girl else .10,.05,.05])
    cm=Spline(stations,measured)
    girth=lambda y:cm(np.clip(y,stations[0],drop))+ease(np.clip(y,belt,drop))
    # Use a partially wrapped jig to keep each panel on its own side of the
    # collision form. The solver's rest lengths come from the flat pattern.
    n=32; low=18; cap=11
    sides={}
    for sign in [1,-1]:
        front=sign==1
        u=np.linspace(-1,1,n+1)
        a=np.abs(u)
        topx=wide*np.sin(u*np.pi/2)
        topy=shoulder-.034*s*(abs(topx)/wide)**2
        neckspan=.078*s
        arc=np.sqrt(sat(1-(topx/neckspan)**2))
        topy+=arc*(-.062*s if front else .018*s)
        cols=len(u)
        row=np.r_[np.linspace(0,1,low+1),np.linspace(1,2,cap+1)[1:]][:,None]
        h=sat(row-1);y=hem+sat(row)*(under-hem)+h*(topy-under)
        rho=girth(np.minimum(y,bust+.045))
        rho=(1-h)*rho+h*(wide*4.37)
        flatx=u*rho*.25
        # Widen the middle of a set-in armhole to account for the cap curve.
        flatx-=np.sign(u)*.024*np.sin(np.pi*h)*a**3
        front_share=1.029 if front else .971
        plane=np.stack((flatx*front_share,y),2)
        center=np.interp(y,[hem,waist,bust,shoulder],[-.024,-.02,-.014,-.011])
        dw=.048 if girl else .054
        rx=(rho/np.pi+dw)*.5
        rx=rx*(1-h)+wide*h
        rz=rho/np.pi-rx
        midz=np.interp(y,[hem,waist,bust,shoulder],[.016 if girl else .012,.043 if girl else .029,.041 if girl else .022,.008])
        theta=u*np.pi*.5
        x=center+rx*np.sin(theta)
        z=midz+sign*rz*np.cos(theta)
        # Collapse the shoulder seam to a common line and retain a neck hole.
        crown=arc*(.074 if front else -.067)*s+.004
        z=z*(1-h**2)+crown*h**2
        z+=sign*.073*s*np.sin(h*np.pi)*a**4
        x-=.023*np.sign(u)*a**5*np.sin(h*np.pi)
        y=y-(.003 if front else .009)*sat((hem+.12-y)*9)
        jig=np.stack((x,y,z),2)
        pin=np.maximum(.83*h**7,.065+(.24 if girl else .11)*sat((hem+.065-y)*18))
        pin=np.maximum(pin,.4*np.sin(h*np.pi)*a**6)
        sides[sign]=b.panel(plane,jig,pin,1,not front)
    top=sides[1][-1];back=sides[-1][-1]
    shoulder_mask=abs(topx)>=neckspan
    b.sew(top[shoulder_mask],back[shoulder_mask])
    for side in [-1,1]:
        col=-1 if side>0 else 0
        b.sew(sides[1][:low+1,col],sides[-1][:low+1,col])
        armhole=np.r_[sides[1][low:,col],sides[-1][-2:low-1:-1,col]]
        j='l' if side>0 else 'r'
        sh,el,wr=[f.j[k+'_'+j] for k in ('upperarm','lowerarm','hand')]
        end=wr[1]+.011 if long else f.hip+s*(.287 if cut=='knit-top' else .252)
        layers=22 if long else 9
        r=np.linspace(0,1,layers+1)[:,None]
        angle=np.linspace(-np.pi,np.pi,cap*2+1)[None,:]
        # Underarm seam to shoulder cap and back to the underarm.
        crest=.5+.5*np.cos(angle)
        span=sh[1]+.052*s-end
        height=end+r*(under-end+crest*(shoulder-under-.034*s))
        ax=np.interp(height,[wr[1],el[1],sh[1]],[wr[0],el[0],sh[0]])
        az=np.interp(height,[wr[1],el[1],sh[1]],[wr[2],el[2],sh[2]])
        rad=np.interp(height,[wr[1],el[1],sh[1]],[.042,.047 if girl else .054,.058 if girl else .069])
        rad+=.002 if hood else 0
        # Sleeves taper towards the wrist between curved cap and cuff.
        radius=np.interp(end,[wr[1],el[1],sh[1]],[.041,.049 if girl else .055,.061 if girl else .070])
        cut_width=(radius+(rad-radius)*r)*2*np.pi
        plane=np.stack((cut_width*angle/(2*np.pi),height-end),2)
        x=ax+side*rad*np.cos(angle)
        z=az-rad*np.sin(angle)
        jig=np.stack((x,height,z),2)
        rim=np.vstack(b.jig)[armhole]
        jig+=(rim-jig[-1])[None,:,:]*r[:,:,None]**2.3
        pin=.075+.17*(1-r)**6+.28*r**6
        arm=b.panel(plane,jig,pin,2,side<0)
        b.sew(arm[:,0],arm[:,-1]);b.sew(arm[-1],armhole)
    return b.finish(f)


def trouser(f,cut='jeans'):
    b=Pattern()
    s=f.s;hip=f.hip
    slim=cut=='slim-jeans';short=cut=='training-shorts'
    edge=hip-.345*s if short else (.087 if slim else .083)*s
    waist=hip+.04 if not short else hip+.043
    crotch=hip-(.154 if slim else .155)*s
    steps=14 if short else 43
    n=17
    panels={}
    for side in [1,-1]:
        k='l' if side>0 else 'r'
        ankle,knee,thigh=[f.j[j+'_'+k] for j in ['foot','calf','thigh']]
        for face in [1,-1]:
            u=np.linspace(0,1,n+1)[None,:]
            stops=np.r_[np.linspace(edge,crotch,steps+1),np.linspace(crotch,waist,14)[1:]][:,None]
            y=np.broadcast_to(stops,(len(stops),n+1)).copy()
            x0=-.023
            band=sat((stops-crotch)/.09)
            center=Spline([.075*s,knee[1],crotch,waist],[ankle[0],knee[0],x0+side*.088,x0+side*.083])(stops)
            depth=Spline([.075*s,knee[1],crotch,waist],[ankle[2],knee[2],.012,.017])(stops)
            low=.055 if slim else .064 if cut=='jeans' else .061
            radius=Spline([.075*s,knee[1],crotch,hip-.05,waist],[low,low+.007,.080 if slim else .084,.0825,.074 if f.female else .078])(stops)
            if short:radius+=.005
            # A taper above the boot leaves room for the shaft at the hem.
            leg=sat(1-abs(stops-.31*s)/(.31*s))
            rx=radius-(.0075 if slim else .0018)*leg
            rz=radius+(stops-edge)/(.66*s)*.013-(.0055 if slim else .002)*leg
            rz+=.007*sat((.205*s-stops)/.111)
            depth+=.006*sat((.185*s-stops)/.098)
            # Centre seam follows the fly above the fork. The portions
            # below the fork have their own inseam and grain line.
            thighX=center-rx*np.cos(u*np.pi)*side
            thighZ=depth+face*rz*np.sin(u*np.pi)
            a=sat((stops-crotch)/.085)**.52
            x1=x0+side*(rx*2+.006)*np.sin(u*np.pi/2)
            z1=depth+face*(.112 if face==1 else .121)*np.cos(u*np.pi/2)
            x=thighX+(x1-thighX)*a
            z=thighZ+(z1-thighZ)*a
            # Ease the diagonal from the lower fly into the leg without
            # forming a horizontal shelf where the two forks meet.
            phi=(stops-crotch+.022)+.057*(u-.46)+side*.012
            z+=face*(.007*np.exp(-((phi+.013)/.022)**2)
                      -.006*np.exp(-((phi-.029)/.016)**2))*np.sin(u*np.pi)
            if short:z-=(z-depth)*.076
            x+=side*(.002+(.002 if not slim else 0))*(1-band)
            y+=.009*sat((.185-stops)*10)*np.sin(u*np.pi)*face
            if not short:
                # Direct the break over the vamp diagonally into the inseam.
                # Baste the two creases before letting the extra length settle.
                l=(stops-edge)/s
                slant=l+(u-.5)*.052*side+.015*face*np.sin(u*np.pi)
                def press(a,w):
                    h=a/w
                    return (1-1.75*h*h)*np.exp(-h*h)
                shaping=(.015*press(slant-.075,.027)-.011*press(slant-.119,.024))
                shaping*=np.sin(np.pi*u)**.65*sat((l-.029)*32)
                if face<0:
                    crease=stops-knee[1]+(u-.5)*side*.078
                    shaping-=.018*np.sin(np.pi*u)*press(crease-.002,.031)
                else:
                    crease=stops-knee[1]+(u-.5)*side*.096
                    shaping+=.007*np.sin(np.pi*u)*press(crease+.049,.031)
                x-=side*np.cos(np.pi*u)*shaping
                z+=face*np.sin(np.pi*u)*shaping
            # Extra inseam length is released over the shoe and behind the knee.
            width=(np.pi*(radius+rz)*.50)*(1-.15*band)
            grain=(u-.5)*width+.017*band
            rise=stops+sat((stops-hip+.05)*11)*(.007 if face<0 else -.006)*(1-u)
            if not short:
                # The flat inseam has spare length above the shoe and
                # behind the bent knee. Only those sections compress.
                allowance=.014 if slim else .024 if cut=='jeans' else .012
                rise+=allowance*sat((stops-edge-.028-.037*u)/.092)
                rise+=(.014 if face<0 else .004)*sat((stops-knee[1]+.08-.045*u)/.11)
            band_piece=sat((stops-(waist-.036))/.036)
            plane=np.stack((grain,rise-.008*sat((.16-stops)*13)*(1-u)+.002*band_piece),2)
            jig=np.stack((x,y,z),2)
            pin=.055+.855*sat((stops-waist+.091)*15)
            pin=np.maximum(pin,.89*sat((edge+.039-stops)*30))
            q=b.panel(plane,jig,pin,3,face*side<0)
            panels[side,face]=q
        a=panels[side,1];other=panels[side,-1]
        b.sew(a[:,n],other[:,n]);b.sew(a[:steps+1,0],other[:steps+1,0])
    for face in (1,-1):b.sew(panels[1,face][steps:,0],panels[-1,face][steps:,0])
    return b.finish(f)

def stand(f,cut,block):
    a=block
    file=CACHE/(f.who+'-'+cut)
    q,_=skin(a['garment'],a['w'][a['owner']],f.poses['A'])
    body,_=skin(f.p,f.w,f.poses['A'])
    np.savez(str(file)+'-table.npz',**a)
    name=str(file)+'-stand.npz'
    np.savez(name,q=q,t=a['panels'],pin=a['pin'][a['owner']],body=body,hull=f.t,flat=a['flat'],seam=a['seam'],heavy=cut in ['jeans','slim-jeans','chinos'])
    return name

def settled(f,cut):
    base=str(CACHE/(f.who+'-'+cut))
    with np.load(base+'-table.npz',allow_pickle=False) as a:
        p,t,w,owner,pin,arm=[a[k] for k in ('p','t','w','owner','pin','arm')]
    posed,mat=skin(p,w,f.poses['A'])
    end=np.load(base+'-stand.npy',allow_pickle=False)
    offset=combine(end,owner)-posed
    inv=np.linalg.pinv(mat)
    delta=np.einsum('nij,nj->ni',inv,offset)
    return p,t,w,delta,pin,arm

