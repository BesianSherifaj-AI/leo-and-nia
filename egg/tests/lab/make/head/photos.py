"""Bake registered diffuse, relief and packed material maps in the MPFB charts."""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator
from paint import ambient, atlas, face_uv, fade, bell, noise, webp
from glb import normals

from register import ORIGIN

HERE=Path(__file__).parent

def plate(who,which):
    return np.array(Image.open(HERE/f'{who}-{which}.webp').convert('RGB'))

def sample(image,u,v):
    return cv2.remap(image,u.astype('f'),v.astype('f'),cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE).astype('f')

def projection(p,view):
    # Match with a soft plate spline on the *surface*, so depth folds at
    # nostrils and lips cannot extrapolate from a point on the far cheek.
    src,xy,R,t=view
    d=xy-src@R.T-t
    corr=RBFInterpolator(src,d,kernel='linear',smoothing=1.45,degree=0)
    return p@R.T+t+corr(p)

def light(rgb):
    return rgb@np.array([.25,.6,.15],'f')

def bake(who,head,views,original,width=2048):
    rng=np.random.default_rng(7483)
    leo=who=='leo'
    base=np.array([205,151,119] if leo else [214,157,135],dtype='f')
    p=head['p']*1000-ORIGIN
    # Keep the original seams behind the ears, at the skull and inside the mouth.
    # Expand the middle 94 mm of face horizontally and the eye-to-chin strip vertically.
    u,v=face_uv(*head['uv'].T).T
    mid=v<.89
    v[mid]=np.interp(v[mid],[0,.18,.36,.73,.886],[0,.138,.34,.787,.886])
    head['uv']=np.stack([u,v],1)
    norm=normals(p,head['t'],np.unique(p.round(4),axis=0,return_inverse=True)[1].ravel())
    ms=head['masks']
    custom='front' not in views
    primary=('portrait',)*4 if custom else ('front','portrait','left','right')
    fields=np.column_stack([p,norm,ms['lip'],ms['lids'],ms['cavity'],ambient(head),
                            ms["upper"],*(projection(p,views[k]) for k in primary)])
    neutral=original if custom else plate(who,'neutral')
    detail=original if custom else plate(who,'detail')
    if custom:base=original[500:825,395:705].reshape(-1,3).astype('f').mean(0)
    # Material maps use 1K throughout. Use bands for the cinema bake.
    dst=np.empty((width,width,3),'uint8')
    masks=np.empty((1024,1024,4),'uint8')
    for row in range(0,width,512):
        border=40
        coords=head['uv'].copy()
        coords[:,1]=(coords[:,1]*width-row+border)/(512+2*border)
        ar=atlas(coords,head['t'],fields,width,512+2*border)
        x,y,z,nx,ny,nz,lip,lid,mouth,occl,upper,u,v,pu,pv,lu,lv,ru,rv=ar
        a=abs(x)
        # Three-quarter views supply the temple and underside of the jaw.
        # The original projected brow sat low on the ridge, especially at
        # the medial ends where the eyebrow is furthest from the skin.
        lift=(2.37 if leo else 1.58)*bell(y-14,7)*fade(a,4,12)*fade(a,54,44)
        front=sample(neutral,u,v+lift*2.49)
        side=sample(neutral,np.where(x>0,lu,ru),np.where(x>0,lv,rv))
        weight=fade(a,37,63)*fade(abs(nx),.21,.87)
        # Exclude the studio, tied hair, and boundaries of the contact sheet.
        boundary=fade(y,62,34)*fade(y,-111,-97)*fade(z,49,94)
        cheek=fade(a,69,62)*fade(y,73,51)
        pigment=front+(side-front)*weight[:,:,None]
        valid=boundary*cheek*fade(light(pigment),48,107)
        features=fade(a,56,47)*fade(y,30,23)*fade(y,-100,-91)*fade(z,88,111)
        valid=np.maximum(valid,features)
        # Neutralise broad light gradients on the original, retaining asymmetry
        # in pigment, beard strands, freckles and small scars.
        raw=sample(original,pu,pv+lift*3.92)
        diff=raw-pigment
        lo=cv2.resize(cv2.GaussianBlur(cv2.resize(diff,(width//24,25)),(0,0),1.75),
                      (width,len(x)),interpolation=cv2.INTER_LINEAR)
        amount=fade(a,56 if leo else 48,42 if leo else 34)*fade(y,59,35)*fade(y,-107,-93)*fade(z,80,111)
        # Nia's loose hair occludes the temple in the selected portrait.
        if not leo:amount*=1-fade(-x,39,49)*fade(y,-48,-5)
        tone=raw-np.clip(lo,-36,36)*.79
        # Keep original colour off the neutral smile furrow and eyelid roll.
        amount*=1-.87*bell(a-30,14)*bell(y+57,17)
        amount*=1-.72*bell(a-30,26)*bell(y,15)
        pigment+=(tone-pigment)*(.94*amount)[:,:,None]
        # Unroll the upper tarsal skin from the closed-eye take. Even a
        # completely closed eyelid must never show a second iris or lashes.
        cx=np.where(x<0,759 if leo else 730,899 if leo else 902)
        cy=1048 if leo else 1059
        dx=(a-29)*(2.35 if leo else 2.53)*np.sign(x)
        fold=sample(neutral,cx+dx,cy-5-1.41*np.clip(y-2,0,10)-.0025*dx**2)
        mask=fade(a,10,18)*fade(a,49,42)*fade(y,12.3,6.8)*fade(y,-1.,3.)*fade(z,94,121)
        mask=np.maximum(mask,upper)
        if custom:fold=np.broadcast_to(base*[.91,.86,.86],pigment.shape)
        pigment+=(fold-pigment)*mask[:,:,None]
        # The diffuse plate is already shaded by the socket and cheek.
        socket=bell(a-30,22)*bell(y+2,15)*fade(z,93,117)
        pigment+=socket[:,:,None]*np.array([17,15,13],'f')
        # Reduce left/right luminance gradients on the upper lip and cheeks.
        if not leo:
            pigment+=np.array([5,4,4],'f')*valid[:,:,None]
        # Macro plates supply the vermilion grain. Parameterise around the
        # line of occlusion so neutral lips never project teeth into a viseme.
        centre=578 if leo else 577
        sy=757 if leo else 755
        dx=pu-centre
        dv=pv-sy+dx*(.06 if leo else .11)+(.00061 if leo else .0011)*dx**2
        mu=553+dx*(2.09 if leo else 1.94)
        mv=(659 if leo else 639)+dv*(2.01 if leo else 2.25)-.00032*(mu-553)**2
        lips=sample(detail,mu,np.clip(mv,490,957))
        liparea=fade(a,34,21)*fade(y,-40,-55)*fade(y,-87,-75)*fade(z,103,127)
        if not custom:pigment+=(lips-pigment)*(.84*liparea)[:,:,None]
        # Replace any projected sclera on the rim with the actual pink waterline.
        margin=fade(lid,.53,1.)
        rim=np.array([146,89,70] if leo else [162,100,95],dtype='f')
        pigment+=(rim-pigment)*(.72*margin)[:,:,None]
        # Contact shadow at the lash roots, continuous below the real hairs.
        root=fade(lid,.44,.91)*fade(upper,.1,.46)*fade(a,15,21)
        pigment*=1-.46*root[:,:,None]
        # The ear plate is anchored at tragus and lobe. No artificial dots.
        ear=fade(a,66.7,73)*fade(y,26,14)*fade(y,-58,-46)*fade(z,71,54)
        eu=553-(z-(42 if leo else 35))*5.1
        ev=1110-y*5.95
        fold=sample(detail,np.clip(eu,433,650),np.clip(ev,1010,1417))
        # Suppress leftover illumination while preserving fine colour variation.
        colour=base+(pigment-base)*valid[:,:,None]
        if not custom:colour+=(fold-colour)*(.62*ear)[:,:,None]
        low=cv2.resize(cv2.GaussianBlur(cv2.resize(colour,(width//32,19)),(0,0),1.55),
                       (width,len(x)),interpolation=cv2.INTER_LINEAR)
        colour-=np.clip(light(low)-light(base),-19,26)[:,:,None]*.47
        colour-=np.maximum(0,light(colour)-223)[:,:,None]*.72
        # Local occlusion survives even in diffuse room light.
        cavity=np.clip(occl,0,1)
        colour*=np.maximum(.54,1-.264*cavity)[:,:,None]
        colour+=(base-colour)*(.13*socket*(1-margin))[:,:,None]
        # Remove low-frequency shadows in the orbital hollows, glabella
        # and nasolabial folds, but keep actual hairs and skin variation.
        shade=np.clip(light(base)-light(low),0,61)
        colour+=(shade*.36*valid*(1-fade(y,6,12))*(1-lip)*(1-margin)*fade(y,-52,-29))[:,:,None]
        colour+=np.array([7,6,5],'f')*features[:,:,None]
        colour+=(np.array([43,10,12],'f')-colour)*fade(mouth,.07,.94)[:,:,None]
        neck=fade(y,-85,-121)
        colour*=1-(neck*.036)[:,:,None]
        # Keep exposed skin at the collar close to the intact body atlas.
        lower=fade(y,-117,-146)
        colour+=(np.array([233,182,146] if leo else [192,125,97],'f')-colour)*lower[:,:,None]
        colour+=(np.array([214,153,126] if leo else [221,163,143],'f')-colour)*(.045*valid*(1-lip))[:,:,None]
        # Blend right into the collar so legacy arm skin and the throat
        # do not have a steep boundary where a wide shirt exposes both.
        colour+=(np.array([254,203,173] if leo else [223,157,122],'f')-colour)*fade(y,-124,-146)[:,:,None]
        # Density of follicles follows the source, with no painted spot field.
        grain=noise(rng,x.shape)
        colour+=grain[:,:,None]*(.8+valid[:,:,None]*1.24)
        cut=slice(border,-border)
        fine=colour-cv2.GaussianBlur(colour,(0,0),1.2*width/2048)
        dst[row:row+512]=np.clip(colour[cut]+.53*fine[cut]+.5,0,255).astype('uint8')
        oil=bell(a,19)*bell(y+25,34)
        thin=np.maximum(ear,.77*bell(a-12,5)*bell(y+39,6)*fade(z,120,145))
        wet=np.maximum(lip,margin)
        rough=.59-.142*oil-.223*wet+.043*cavity
        # RGBA stores moisture, roughness, transmission, and cavity.
        packed=np.stack([wet,rough,thin,cavity],-1)
        step=512*1024//width
        masks[row*1024//width:row*1024//width+step]=cv2.resize(np.clip(packed[cut]*255,0,255).astype('uint8'),(1024,step),interpolation=cv2.INTER_AREA)
        del ar,packed
    # Tangent-space relief combines a seamless pore tile and band-limited
    # image detail. The low band contains illumination and is discarded.
    gray=cv2.resize(cv2.cvtColor(dst,cv2.COLOR_RGB2GRAY),(1024,1024),interpolation=cv2.INTER_AREA).astype('f')
    tile=rng.normal(0,1,(128,128)).astype('f')
    pores=np.tile(tile,(8,8))
    h=np.clip(gray-cv2.GaussianBlur(gray,(0,0),1.6),-24,24)*.005+pores*.031
    dy,dx=np.gradient(h)
    n=np.stack([-dx,-dy,np.ones_like(h)],2)
    n/=np.linalg.norm(n,axis=2,keepdims=True)
    return {'map':webp(dst.astype('f'),quality=91 if width>2048 else 95),'normal':webp((n+1)*127.5,quality=96),
            'rough':webp(masks.astype('f'),(512,512),quality=93)}
