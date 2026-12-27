"""Bake registered diffuse, relief and packed material maps in the MPFB charts."""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator
from paint import ambient, atlas, face_uv, fade, bell, noise, webp
from glb import normals

from register import ORIGIN
from auricle import rim_mask

HERE=Path(__file__).parent
FACE={'nia':(234,177,152),'leo':(220,164,129)}

def regions(who,measured):
    # Preserve the chosen cast swatches when the diffuse calibration changes
    # by just a few code values. A genuinely new complexion replaces them.
    reference=np.array(FACE[who])
    tone=reference if np.max(abs(measured-reference))<13 else measured
    return {k:'#%02x%02x%02x'%tuple(np.clip(tone+delta,0,255)) for k,delta in
            dict(face=[0,0,0],neck=[-3,0,0],forearm=[-5,-3,-3],hand=[-2,-3,-2]).items()}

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

def balance_light(who,head,dst,skin):
    """Remove only broad left/right lighting in the finished bind pose."""
    from faces import LIP
    from portrait_form import balance,form
    from refit import fit
    from throat import throat
    p=head['p']
    mouth=balance(p,LIP) if who=='nia' else None
    q,_=throat(who,'Head',fit(p,'Head',who),None)
    q=form(q,who,'Head',mouth)*1000-ORIGIN
    # A frontal chart at 6 samples/mm avoids mixing different physical
    # scales across the nose, the cheek and the compressed temple UVs.
    xy=(q[:,:2]+[90,115])*6
    t=head['t']
    a,b,c=q[t].transpose(1,0,2)
    front=(np.cross(b-a,c-a)[:,2]>0)&(q[t,2].mean(1)>20)
    t=t[front]
    t=t[np.argsort(q[t,2].mean(1),kind='stable')]
    u,v=atlas(xy/[1080,1260],t,head['uv'],1080,1260)
    u=u*len(dst)-.5
    v=v*len(dst)-.5
    rgb=cv2.remap(dst,u,v,cv2.INTER_LINEAR).astype('f')
    valid=cv2.remap(skin,u,v,cv2.INTER_LINEAR).astype('f')/255
    paired=np.minimum(valid,valid[:,::-1])
    # Fit a smooth additive exposure field from broad to narrow. Only
    # its low frequencies cross the midline, preserving individual lip
    # lines, pores, lash roots and whiskers even on asymmetric features.
    delta=np.zeros_like(valid)
    for radius in (2.25,1.5,1.2,1.):
        sigma=radius*6
        value=np.clip(rgb+delta[:,:,None]*valid[:,:,None],0,255).mean(2)
        diff=(value[:,::-1]-value)*paired
        num=cv2.GaussianBlur(diff,(0,0),sigma)
        den=cv2.GaussianBlur(paired,(0,0),sigma)
        delta+=np.clip(.5*num/np.maximum(den,.15),-19,19)
    # The field varies over millimetres, so a 1K reverse lookup suffices.
    # Keep the full-resolution exclusions for the throat and oral lining.
    x,y=atlas(head['uv'],head['t'],xy,1024,1024)
    offset=cv2.remap(delta,x-.5,y-.5,cv2.INTER_LINEAR)
    offset=cv2.resize(offset,(len(dst),len(dst)),interpolation=cv2.INTER_LINEAR)
    offset*=skin.astype('f')/255
    for channel in dst.transpose(2,0,1):
        channel[:]=np.clip(channel+offset+.5,0,255)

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
    v[~mid]=.898+(v[~mid]-.898)*.69
    head['uv']=np.stack([u,v],1)
    norm=normals(p,head['t'],np.unique(p.round(4),axis=0,return_inverse=True)[1].ravel())
    ms=head['masks']
    # Centre the recessed pigment on the sculpted nostril floor.
    from points import template
    ids=template(p,who)
    holes=[p[ids[k+'hole']] for k in ('l','r')]
    custom='front' not in views
    primary=('portrait',)*4 if custom else ('front','portrait','left','right')
    fields=np.column_stack([p,norm,ms['lip'],ms['lids'],ms['cavity'],ambient(head),
                            ms["upper"],*(projection(p,views[k]) for k in primary)])
    neutral=original if custom else plate(who,'neutral')
    detail=original if custom else plate(who,'detail')
    if custom:base=original[500:825,395:705].reshape(-1,3).astype('f').mean(0)
    # Material maps use 1K throughout. Use bands for the cinema bake.
    dst=np.empty((width,width,3),'uint8')
    skin_mask=np.zeros((width,width),'uint8')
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
        weight=fade(a,34,59)*fade(abs(nx),.18,.72)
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
        # Reject the dark contact line and the second row of eyelashes in
        # the plate. The geometry itself supplies the crease and lash line.
        fold=base*[.96,.916,.91]+np.clip(fold-cv2.GaussianBlur(fold,(0,0),2.),-8,8)*.56
        if custom:fold=np.broadcast_to(base*[.95,.90,.89],pigment.shape)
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
        liparea=fade(a,30,18)*fade(y,-44,-56)*fade(y,-82,-74)*fade(z,103,127)*fade(lip,.03,.56)
        if not custom:pigment+=(lips-pigment)*(.84*liparea)[:,:,None]
        # Replace any projected sclera on the rim with the actual pink waterline.
        margin=fade(lid,.53,1.)
        rim=np.array([146,89,70] if leo else [162,100,95],dtype='f')
        pigment+=(rim-pigment)*(.34*margin)[:,:,None]
        # Contact shadow at the lash roots, continuous below the real hairs.
        root=fade(lid,.19,.74)*fade(upper,.02,.40)*fade(a,13,19)
        # The ear plate is anchored at tragus and lobe. No artificial dots.
        ear=fade(a,66.7,73)*fade(y,26,14)*fade(y,-58,-46)*fade(z,71,54)
        eu=553-(z-(42 if leo else 35))*5.1
        ev=1110-y*5.95
        fold=sample(detail,np.clip(eu,433,650),np.clip(ev,1010,1417))
        # Suppress leftover illumination while preserving fine colour variation.
        colour=base+(pigment-base)*valid[:,:,None]
        if not custom:colour+=(fold-colour)*(.35*ear)[:,:,None]
        low=cv2.resize(cv2.GaussianBlur(cv2.resize(colour,(width//32,19)),(0,0),1.55),
                       (width,len(x)),interpolation=cv2.INTER_LINEAR)
        colour-=np.clip(light(low)-light(base),-19,26)[:,:,None]*.47
        colour-=np.maximum(0,light(colour)-223)[:,:,None]*.72
        # Keep visibility out of the colour plate. It belongs to the
        # ambient term and must not attenuate a direct light twice.
        cavity=np.clip(occl,0,1)
        colour+=(base-colour)*(.13*socket*(1-margin))[:,:,None]
        # Remove low-frequency shadows in the orbital hollows, glabella
        # and nasolabial folds, but keep actual hairs and skin variation.
        shade=np.clip(light(base)-light(low),0,61)
        colour+=(shade*.36*valid*(1-fade(y,6,12))*(1-lip)*(1-margin)*fade(y,-52,-29))[:,:,None]
        colour+=np.array([7,6,5],'f')*features[:,:,None]
        # Estimate broad incident colour separately from fine skin detail.
        # The target is symmetric, the pores, freckles and marks are not.
        # Avoid dragging the grey studio and the dark oral seam onto the chin.
        cheek=bell(a-36,21)*bell(y+27,24)
        target=np.array(FACE[who] if not custom else base,'f')+cheek[:,:,None]*[5,-2,-1]
        target+=ear[:,:,None]*[0,-8,-7]
        local=cv2.resize(cv2.GaussianBlur(cv2.resize(colour,(width//10,59),
                         interpolation=cv2.INTER_AREA),(0,0),1.21),(width,len(x)))
        relief=np.clip(colour-local,-46,38)
        clean=target+relief*.96
        # Keep a little warm shadow on the stubble bed, with the strongest
        # correction at the grazing-angle boundary, in front of the ear.
        clear=fade(y,6,-13)*fade(y,-116,-96)*fade(z,23,70)
        clear*=1-fade(lip,.02,.62)
        clear*=1-.92*fade(-y,28,39)*fade(y,-47,-42)*fade(a,19,10)*fade(z,125,150)
        if leo:
            beard=fade(-y,36,61)*fade(a,14,25)+fade(-y,72,83)
            clear*=1-.72*np.minimum(beard,1)*fade(a,64,51)
            clear*=1-.95*fade(-y,36,44)*fade(y,-64,-57)*fade(a,28,19)
            # Keep the broad beard shadow. Fine fibres use a separate
            # deformed surface chart, avoiding stretched sideburn pixels.
            sideburn=fade(a,49,62)*fade(z,42,68)*fade(y,24,-1)
            moustache=fade(a,31,19)*bell(y+52,9)*fade(z,118,139)
            bed=np.minimum(1,sideburn+.66*moustache+.30*fade(-y,64,87)*fade(z,72,103))
            colour+=(local-colour)*(.68*bed*(1-lip))[:,:,None]
            clean+=(target-clean)*(.69*sideburn)[:,:,None]
        # A highlight photographed against the edge of the mouth must
        # never turn into a permanent groove when the mouth opens.
        strength=clear*(.75 if leo else .83)
        strength=np.maximum(strength,fade(a,54,66)*fade(y,30,10)*fade(y,-88,-64)*.87)
        colour+=(clean-colour)*strength[:,:,None]
        # Tied hair crosses the temple in the turn studies. Keep this
        # patch clean when the resident changes to a shorter haircut.
        temple=fade(a,49,59)*fade(z,44,70)*fade(y,-13,10)
        temple=np.maximum(temple,fade(y,26,51)*fade(a,19,32))
        colour+=(target-colour)*(.96*temple)[:,:,None]
        # Separate the fine pigment from the light across the large cheek
        # pad. Preserve the redness at the alae and the irregular marks.
        blush=bell(a-38,17)*bell(y+28,14)+.75*bell(a-14,7)*bell(y+38,6)
        blush+=.54*bell(x,20)*bell(y+91,11)
        if not leo:blush*=.75
        flesh=fade(z,81,117)*(1-lip)*(1-lid)*fade(y,2,-11)*(1-mouth)
        colour+=flesh[:,:,None]*(blush[:,:,None]*[7.8,-2.4,-2.1]+.41*np.clip(relief,-19,16))
        bridge=bell(x,13)*bell(y+31,15)*fade(z,125,149)
        colour+=bridge[:,:,None]*([12,4,2] if leo else [8,-6,-9])
        # Fade the dark block in the study where the real brow fibres grow.
        # Only a narrow, soft shadow of the roots survives at the inner end.
        arch=np.interp(a,[8,16,31,41,51],[11,12,13.6,13,8] if leo else [15.2,15.1,16,16.4,12.3])
        bed=fade(y,6,10)*fade(y,26,19)*fade(a,5,12)*fade(a,57,48)*fade(z,78,114)
        tint=target+np.clip(relief,-16,14)*.66
        colour+=(tint-colour)*(bed*(.74 if leo else .90))[:,:,None]
        mass=bell(y-arch,3.65 if leo else 2.62)*fade(a,8,17)*fade(a,54,42)*bed
        if not leo:mass*=fade(a,10,18)
        colour*=1-mass[:,:,None]*(.70 if leo else .61)
        # Joined upper roots remain visible in the far mesh without hair fins.
        colour+=(np.array([53,32,26],'f')-colour)*((.72 if leo else .57)*root)[:,:,None]
        if leo:
            # At the underside of the jaw one source pixel can span several
            # millimetres. Keep only the low beard colour there. Individual
            # hairs come from the metric chart in the skin shader.
            jaw=fade(-y,58,79)*fade(a,13,30)*fade(z,44,81)*fade(z,137,112)
            tint=target-np.array([34,26,19],'f')*fade(z,52,95)[:,:,None]
            colour+=(tint-colour)*(.96*jaw*(1-lip))[:,:,None]
            # The photographed moustache includes diffuse shadow between
            # hairs. Restore that skin before adding the separate strands.
            philtrum=fade(a,30,21)*fade(y,-42,-48)*fade(y,-66,-56)*fade(z,113,134)
            hairline=bell(y+52-.03*x,9)*fade(a,34,22)*fade(z,113,132)
            clean=target-[23,20,13]+.5*np.clip(relief,-18,18)
            colour+=(clean-colour)*(.9*np.maximum(philtrum,hairline)*(1-lip)*(1-mouth))[:,:,None]
        colour+=(target-colour)*(.45*fade(a,14,27)*fade(a,47,32)*bell(y+61,15)*(1-lip))[:,:,None]
        if not leo:
            # Remove oblique stripes projected from the edge of the
            # smile. Only the skin band outside the lips is affected.
            pad=fade(a,24,35)*fade(a,61,48)*bell(y+60,19)*fade(z,74,105)
            colour+=(target+.58*relief-colour)*(.81*pad*(1-lip))[:,:,None]
            # Warm the vermilion without painting a line across the corners.
            colour+=(np.array([216,132,123],'f')-colour)*(.30*lip)[:,:,None]
            colour+=relief*(.32*lip)[:,:,None]
            roll=bell(x,18)*bell(y+74,5.4)*fade(z,123,139)
            colour+=(target-colour)*(.43*roll*(1-lip))[:,:,None]
        else:
            corner=fade(a,20,27)*fade(a,34,28)*bell(y+64,3.5)*fade(z,110,132)
            colour+=(target-colour)*(.39*corner*(1-lip))[:,:,None]
        # Local pigment and relief survive changes in the direction of light.
        # Sample the chromatic variation of the original across the upper cheek.
        freckles=fade(a,58,38)*fade(y,-46,-27)*fade(y,1,-12)*fade(z,90,121)
        freckles*=1-fade(mouth+lip+lid,.01,.45)
        spots=np.clip(cv2.GaussianBlur(raw,(0,0),2.4*width/2048)-raw,0,22)
        if leo:
            # Do not amplify red whisker fragments from the old beard
            # plate above the actual beard line.
            high=fade(a,27,43)*fade(y,-49,-32)*fade(y,-4,-15)*fade(z,78,111)
            spots*=1-.92*high[:,:,None]
            colour+=(target+.52*np.clip(relief,-16,16)-colour)*(.60*high)[:,:,None]
        colour-=spots*freckles[:,:,None]*(.63 if leo else .73)
        # Split the projected mouth shadow from the actual moving wet line.
        tint=np.array([187,116,96] if leo else [200,102,100],'f')
        dry=fade(lip,.10,.79)*fade(mouth,.49,.05)*fade(z,110,129)
        colour+=(tint-colour)*((.51 if leo else .26)*dry)[:,:,None]
        crease=bell(y+65,12)*bell(a,27)*dry
        furrow=(x+.62*np.sin(.41*x+.18*y)+.055*x*(y+65))
        cuts=bell(np.sin(furrow*1.47+.43*np.sin(2.3*x)),.34)
        colour-=((cuts-.25)*crease*11)[:,:,None]
        # A warm wet edge underneath the lash row and a vascular inner corner.
        duct=margin*fade(a,23,15)*fade(z,106,121)
        colour+=(np.array([181,99,91],'f')-colour)*(.83*duct)[:,:,None]
        lower=fade(lid,.12,.72)*fade(upper,.23,.01)*fade(y,1,-2)
        colour+=(np.array([189,116,105],'f')-colour)*(.44*lower)[:,:,None]
        if not leo:
            # Use nearby skin as the chromatic reference on both lids.
            # Keep the soft tarsal roll and tear duct separate from lashes.
            orbit=fade(a,12,18)*fade(a,51,43)*fade(z,92,113)
            foldmask=orbit*fade(y,13,8)*fade(y,-13,-7)
            # Preserve the photographed luminance of the lash roots and
            # lid creases. Only their hue should follow adjacent bare skin.
            def luminance(rgb):
                return .26*rgb[...,0]+.61*rgb[...,1]+.13*rgb[...,2]
            value=luminance(colour)/np.maximum(1.,luminance(target))
            bare=target*np.clip(.06+.94*value,.25,1.06)[:,:,None]
            colour+=(bare-colour)*(.86*foldmask*(1-duct))[:,:,None]
            alar=bell(y+42,4.7)*bell(x,17)*fade(z,121,139)
            colour+=(target+[2,-6,-4]-colour)*(.56*alar)[:,:,None]
        for hx,hy,hz in holes:
            nostril=bell(x-hx,4.35)*bell(y-hy,2.55)*bell(z-hz,5.1)
            colour+=(np.array([82,34,25],'f')-colour)*((.65 if leo else .39)*nostril)[:,:,None]
        colour+=(np.array([43,10,12],'f')-colour)*fade(mouth,.07,.94)[:,:,None]
        throat=np.array(base if custom else FACE[who],'f')-np.array([3,0,0],'f')
        neck=np.maximum(fade(y,-94,-113),fade(y,-44,-80)*fade(z,114,74))
        colour+=(throat-colour)*neck[:,:,None]
        # Reserve a strip for the skin under the shirt. The throat and
        # chest meet in albedo, roughness and tangent detail on both cuts.
        strip=(np.arange(len(y))+row-border)>.972*width
        colour[strip]=throat
        # A short atlas strip on the chest sees strongly anisotropic
        # minification. Keep its coarse mip levels free of pore noise.
        # Density of follicles follows the source, with no painted spot field.
        grain=noise(rng,x.shape)
        # Replace dark projected forehead specks with fine local detail.
        clear=fade(y,19,29)*fade(z,73,116)*fade(a,55,35)
        skin=target+np.clip(relief,-5,6)*.69
        colour+=(skin-colour)*(.65*clear)[:,:,None]
        # The strand silhouettes high on both temples belong to the
        # photographed hairstyle. Keep restrained local grain under the
        # independent dyeable root strip, even on the bald look.
        clean=fade(a,29,46)*fade(y,17,25)*fade(z,49,81)
        colour+=(skin-colour)*clean[:,:,None]
        if not leo:
            # The old parting belongs to the portrait, not the new scalp.
            # Preserve fine grain while replacing the broad shadow behind it.
            temples=np.maximum(fade(y,33,52)*fade(a,12,41),fade(a,46,58)*fade(y,-6,17))
            temples*=fade(z,45,88)*(1-fade(lid,.02,.27))
            colour+=(skin-colour)*temples[:,:,None]
        colour+=grain[:,:,None]*(.8+valid[:,:,None]*1.24)*(1-neck[:,:,None]*.86)
        colour[strip]=throat
        cut=slice(border,-border)
        exposed=fade(z,25,56)*fade(y,-109,-98)*(1-fade(mouth,.47,.92))
        exposed[strip]=0
        skin_mask[row:row+512]=np.rint(exposed[cut]*255).astype('uint8')
        fine=colour-cv2.GaussianBlur(colour,(0,0),1.2*width/2048)
        dst[row:row+512]=np.clip(colour[cut]+.53*fine[cut]+.5,0,255).astype('uint8')
        oil=np.maximum(bell(a,16)*bell(y+26,26),.62*bell(a,36)*bell(y-32,18))
        thin=np.maximum(rim_mask(x,y,z,who),.68*bell(a-12,5)*bell(y+39,6)*fade(z,120,145))
        wet=np.maximum(lip*fade(a,26,14)*(.46 if leo else .58),margin*(.63-.59*root))
        wet=np.maximum(wet,np.maximum(.94*duct,.45*lower))
        rough=.565-.173*oil-.239*wet+.067*cavity+.041*cuts*crease
        rough+=np.clip(light(relief),-15,15)*.002
        # RGBA stores moisture, roughness, transmission, and cavity.
        packed=np.stack([wet,rough,thin,cavity],-1)
        packed[strip]=[0,.59,0,0]
        step=512*1024//width
        masks[row*1024//width:row*1024//width+step]=cv2.resize(np.clip(packed[cut]*255,0,255).astype('uint8'),(1024,step),interpolation=cv2.INTER_AREA)
        del ar,packed
    balance_light(who,head,dst,skin_mask)
    # Tangent-space relief combines a seamless pore tile and band-limited
    # image detail. The low band contains illumination and is discarded.
    gray=cv2.resize(cv2.cvtColor(dst,cv2.COLOR_RGB2GRAY),(1024,1024),interpolation=cv2.INTER_AREA).astype('f')
    tile=rng.normal(0,1,(128,128)).astype('f')
    pores=np.tile(tile,(8,8))
    h=np.clip(gray-cv2.GaussianBlur(gray,(0,0),1.6),-24,24)*.006+pores*.031
    h[990:]=0
    dy,dx=np.gradient(h)
    n=np.stack([-dx,-dy,np.ones_like(h)],2)
    n/=np.linalg.norm(n,axis=2,keepdims=True)
    return {'map':webp(dst.astype('f'),quality=93 if width>2048 else 95),'normal':webp((n+1)*127.5,quality=96),
            'rough':webp(masks.astype('f'),(512,512),quality=93)}
