"""Topology tools and the two geometric detail levels."""
import numpy as np
from glb import unit, normals, radius
from rig import merge

def subset(o,t):
    ids,tri=np.unique(t,return_inverse=True)
    a=dict(t=tri.reshape(-1,3))
    for k,v in o.items():
        if k in ('d','w','masks'):a[k]={n:r[ids] for n,r in v.items()}
        elif k in ('uv','p','n'):a[k]=v[ids]
    return a

def eyes(who,J,n=28,m=16):
    # Use latitude/longitude cuts at the back so UV filtering never crosses the pupil.
    def sphere(s):
        a,b=np.meshgrid(np.linspace(-np.pi,np.pi,n+1),np.linspace(.5*np.pi,-.5*np.pi,m+1))
        d=np.stack([np.sin(a)*np.cos(b),np.sin(b),np.cos(a)*np.cos(b)],-1).reshape(-1,3)
        k='eye_'+s;t=[]
        for i in range(m):
            for j in range(n):
                l=i*(n+1)+j;r=l+1
                if i>0:t.append((l,l+n+1,r))
                if i<m-1:t.append((r,l+n+1,r+n+1))
        return dict(p=J[k]+radius(who)*d,uv=np.stack([.5+a/(2*np.pi),.5-b/np.pi],-1).reshape(-1,2),
                    t=np.array(t),d={},w={k:np.ones(len(d))})
    out=merge([sphere(s) for s in 'lr'])
    out['n']=unit(out['p']-np.where(out['p'][:,:1]>0,J['eye_l'],J['eye_r']))
    return out

def twists(o,J):
    for s in 'lr':
        for a,b in [('upperarm','lowerarm'),('lowerarm','hand')]:
            k=a+'_'+s;end=b+'_'+s
            if k not in o['w']:continue
            axis=J[end]-J[k]
            u=np.clip((o['p']-J[k])@axis/(axis@axis),0,1)
            f=(.24+.62*u) if a=='lowerarm' else (.80-.52*u)
            take=o['w'][k]*f
            o['w'][a+'_twist_'+s]=take
            o['w'][k]-=take

def splitneck(parts):
    o=parts['Head'];p=o['p'];t=o['t']
    keep=(p[t,1].mean(1)>1.493)|(p[t,2].mean(1)>.071)
    if 'n' not in o:o['n']=normals(p,t,np.unique(p.round(7),axis=0,return_inverse=True)[1].ravel())
    parts['Head']=subset(o,t[keep]);parts['Neck']=subset(o,t[~keep])

def simplify(o,limit,weld=False,keep_rim=False):
    # Pin all open edges. In particular the collar, wrist and neck cannot separate
    # when the two adjacent meshes are decimated independently.
    p=o['p'];t=o['t'].copy(); uv=o['uv']
    if weld:
        _,keep,inv=np.unique(p.round(6),axis=0,return_index=True,return_inverse=True)
        t=keep[inv.ravel()][t]
    def edges(t):
        e=np.sort(t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2),axis=1)
        return np.unique(e,axis=0,return_counts=True)
    e,c=edges(t)
    pinned=np.zeros(len(p),bool);pinned[e[c==1].ravel()]=True
    for iteration in range(48):
        if len(t)<=limit:break
        e,_=edges(t)
        # Do not create chords between seam samples on both adjoining
        # materials. Two such chords make a four-face edge after welding.
        ends=pinned[e]
        e=e[~(ends.any(1) if keep_rim else ends.all(1))]
        if not len(e):break
        n=normals(p,t)
        a,b=e.T;delta=p[a]-p[b]
        cost=np.sum(delta*delta,1)*(.035+np.sum((n[a]-n[b])**2,1))
        # Prefer local collapses to flattening an entire turn of cloth.
        cost*=1+np.minimum(3.,np.linalg.norm(uv[a]-uv[b],axis=1)*15)
        dest=np.arange(len(p));left=max(1,(len(t)-limit)//2)
        used=np.zeros(len(p),bool)
        for i in np.argsort(cost):
            u,v=e[i]
            if used[u] or used[v]:continue
            if pinned[v]:u,v=v,u
            used[u]=used[v]=True;dest[v]=u;left-=1
            if left<=0:break
        proposed=dest[t]
        # Revert the endpoints of folds that would reverse a surviving triangle.
        for _ in range(3):
            distinct=(proposed[:,0]!=proposed[:,1])&(proposed[:,1]!=proposed[:,2])&(proposed[:,2]!=proposed[:,0])
            def cross(f):
                a,b,c=p[f].transpose(1,0,2)
                return np.cross(b-a,c-a)
            a=cross(t);b=cross(proposed)
            bad=distinct&((np.sum(a*b,axis=1)<0)|(np.linalg.norm(b,axis=1)<1.e-11))
            if not bad.any():break
            dest[t[bad]]=t[bad];proposed=dest[t]
        if len(t)==np.sum(distinct):break
        t=proposed[(proposed[:,0]!=proposed[:,1])&(proposed[:,1]!=proposed[:,2])&(proposed[:,2]!=proposed[:,0])]
    # A collapsed tube may leave coincident triangles with opposing normals,
    # including across UV splits. Cancel these pairs before accumulating normals.
    remap=np.unique(p.round(7),axis=0,return_inverse=True)[1].ravel()
    ids=remap[t]
    _,inverse,counts=np.unique(np.sort(ids,axis=1),axis=0,return_inverse=True,return_counts=True)
    keep=np.ones(len(t),bool)
    for k in np.flatnonzero(counts>1):
        ix=np.flatnonzero(inverse.ravel()==k)
        a,b,c=ids[ix].T
        winding=np.sign((a-b)*(b-c)*(c-a)).sum()
        keep[ix]=False
        if winding:keep[ix[0]]=True
    t=t[keep]
    a=subset({k:v for k,v in o.items() if k in ('p','uv','w')},t);a['d']={}
    return a

def far_parts(who,parts,J,provided):
    limits={'Head':1660,'Neck':230,'Arms':1540,'Shirt':1500,'Pants':1450,'Shoes':980,
            'HairShort':440,'HairLong':720,'Brow':200}
    far={'Eye':eyes(who,J,10,6)}
    for k,o in parts.items():
        if k not in limits:continue
        if k in provided:far[k]=provided[k]
        else:far[k]=simplify(o,limits[k],weld=(k=='Arms'))
    return far

def refine(o,count,face=False,cloth=False,arm=False,region=None):
    """Split selected internal edges with a curvature correction, preserving the cut boundaries."""
    p=o['p'];t=o['t'];n=normals(p,t,np.unique(p.round(7),axis=0,return_inverse=True)[1].ravel())
    edges,inv,mult=np.unique(np.sort(t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2),axis=1),axis=0,return_inverse=True,return_counts=True)
    a,b=edges.T;u=p[b]-p[a];length=np.linalg.norm(u,axis=1)
    x,y,z=((p[a]+p[b])*.5).T
    if region:
        priority=region(x,y,z)*(.23+length/.014)
    elif arm:
        priority=(np.abs(x)>.18)*(np.abs(x)<.46)*(y>1.028)*(.4+length/.008)
    elif cloth:
        priority=(.4+length/.016)*(.77+.50*(y>1.22)+.4*(y<.56))
    elif face:
        priority=(.4+1.8*(z>.072)+1.1*(np.abs(x)>.063)+1.9*((y>1.508)&(y<1.625)&(z>.095)))*(y>1.476)*(y<1.676)
    else:
        priority=(np.abs(x)>.33)*(.6+2*(np.abs(x)>.44))
    score=length*(.12+np.linalg.norm(n[b]-n[a],axis=1))*priority*(mult==2)
    chosen=np.argsort(-score)[:count];chosen=chosen[score[chosen]>0]
    if not len(chosen):return
    ids=np.full(len(a),-1);ids[chosen]=np.arange(len(chosen))+len(p)
    idx=ids[inv.reshape(t.shape)]
    a,b=edges[chosen].T
    def split(ar):return np.concatenate((ar,(ar[a]+ar[b])*.5))
    def arc(pos,n):
        v=pos[b]-pos[a]
        da=(v*n[a]).sum(1,keepdims=True);db=(v*n[b]).sum(1,keepdims=True)
        correction=(db*n[b]-da*n[a])*.105
        return correction*np.minimum(1,.00062/np.maximum(np.linalg.norm(correction,axis=1,keepdims=True),1.e-9))
    o['p']=split(p);o['p'][len(p):]+=arc(p,n)
    o['uv']=split(o['uv'])
    for k in ('w','d','masks'):
        if k in o:o[k]={name:split(ar) for name,ar in o[k].items()}
    result=[]
    for tri,mid in zip(t,idx):
        num=(mid>=0).sum()
        if num==0:result.append(tri)
        elif num==3:
            i,j,k=tri;x,y,z=mid
            result.extend([(i,x,z),(j,y,x),(k,z,y),(x,y,z)])
        else:
            start=np.argmax(mid>=0) if num==1 else (np.argmax(mid<0)+1)%3
            i,j,k=tri[[start,(start+1)%3,(start+2)%3]];x=mid[start];y=mid[(start+1)%3]
            if num==1:result.extend([(i,x,k),(x,j,k)])
            else:result.extend([(x,j,y),(i,x,k),(k,x,y)])
    o['t']=np.array(result)

def nails(o,J):
    """Project rounded nail beds onto the actual terminal phalanges, taking the skin's weights."""
    p=o['p'];result=[]
    for s,sign in [('l',1),('r',-1)]:
        def j(k):return J[k+'_'+s]
        palm=unit(np.cross(j('middle_01')-j('hand'),j('index_01')-j('pinky_01')))*sign
        for k in ['thumb','index','middle','ring','pinky']:
            bone=k+'_03_'+s;mid=J[bone];group=o['w'][bone]
            cloud=p[group>.45]-mid
            axes=unit(mid-j(k+'_02'));depth=cloud@axes
            d=unit(cloud[depth>np.quantile(depth,.78)].mean(0))
            out=-palm if k!='thumb' else -sign*unit(np.cross(d,palm))
            side=unit(np.cross(d,out));out=unit(np.cross(side,d))
            frame=np.stack([side,d,out],axis=1)
            q=(p-mid)@frame;tri=o['t'][group[o['t']].max(1)>.32]
            a,b,c=q[tri].transpose(1,0,2);u=b-a;v=c-a
            det=u[:,0]*v[:,1]-u[:,1]*v[:,0];det[abs(det)<1.e-12]=-1.e-12
            pts=q[group>.45];end=pts[:,1].max()
            back=pts[(pts[:,1]>.43*end)&(pts[:,1]<.86*end)]
            center=(np.quantile(back[:,0],.07)+np.quantile(back[:,0],.93))*.5
            width=np.ptp(back[:,0])*(.285 if k!='thumb' else .306)
            pos=[];uv=[];w={key:[] for key in o['w']};faces=[]
            for row in range(6):
                for col in range(7):
                    x=col/3-1;y=row/2.5-1
                    h=center+width*x*(1-.135*abs(y)**4)
                    l=end*(.73+.218*y*(1-.24*abs(x)**3))
                    fx=h-a[:,0];fy=l-a[:,1]
                    r=(fx*v[:,1]-fy*v[:,0])/det;bary=(fy*u[:,0]-fx*u[:,1])/det
                    inside=(r>=-.001)&(bary>=-.001)&(r+bary<1.001)
                    z=np.where(inside,a[:,2]+r*u[:,2]+bary*v[:,2],-1)
                    i=z.argmax()
                    if z[i]<-.05:break
                    pos.append(mid+frame@[h,l,z[i]+.00018+.00032*(1-x*x)*(1-y*y)])
                    uv.append((col/6,row/5))
                    for key,val in o['w'].items():
                        w[key].append(max(0,np.dot([1-r[i]-bary[i],r[i],bary[i]],val[tri[i]])))
                    if row and col:
                        h0=row*7+col;faces.extend([(h0-8,h0-7,h0),(h0-8,h0,h0-1)])
            if len(pos)==42:result.append(dict(p=np.array(pos),t=np.array(faces),uv=np.array(uv),w={k:np.array(v) for k,v in w.items()},d={}))
    assert len(result)==10,len(result)
    return merge(result)

def join_skin(parts):
    """Weld the coincident neck rings for lighting and weights without joining their UV charts."""
    h=parts['Head'];a=parts['Arms']
    def rim(o):
        t=o['t'];edge,cnt=np.unique(np.sort(t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2),axis=1),axis=0,return_counts=True)
        return np.unique(edge[cnt==1].ravel())
    ia=rim(a);ia=ia[a['p'][ia,1]>1.39]
    ih=rim(h);ih=ih[h['p'][ih,1]<1.5]
    if not len(ia) or not len(ih):return
    dist=np.linalg.norm(a['p'][ia,None]-h['p'][ih],axis=-1)
    ch=dist.argmin(1);ok=dist.min(1)<.003
    ia=ia[ok];ih=ih[ch[ok]]
    a['p'][ia]=h['p'][ih]
    for k in sorted(set(a['w'])|set(h['w'])):
        a['w'].setdefault(k,np.zeros(len(a['p'])))[ia]=h['w'][k][ih] if k in h['w'] else 0
    for o in (h,a):o['n']=normals(o['p'],o['t'],np.unique(o['p'].round(7),axis=0,return_inverse=True)[1].ravel())
    a['n'][ia]=h['n'][ih]=unit(a['n'][ia]+h['n'][ih])

def anatomy(who,parts,J):
    """Fit the dressed surface, in metres. Identical points on a seam see the
    same field, irrespective of UV island, material or skinning weights."""
    from dress import border, smooth
    leo=who=='leo'
    def bell(x,r):return np.exp(-(x/r)**2)
    def ramp(x,a,b):
        t=np.clip((x-a)/(b-a),0,1)
        return t*t*(3-2*t)
    # The cut around the throat climbs individual rows of the MPFB grid.
    # Fair the two copies together, including the back of the UV chart.
    head,arms=parts['Head'],parts['Arms']
    ring=max(border(head),key=len)
    seam=max(border(arms),key=lambda ix:arms['p'][ix,1].mean())
    line=head['p'][ring]
    target=smooth(line,3)
    near=np.linalg.norm(arms['p'][seam,None]-line,axis=2).argmin(1)
    assert len(np.unique(near))==len(line)==len(seam)
    arms['p'][seam]=target[near]
    rows=np.flatnonzero(head['p'][:,1]<1.49)
    i,j=np.nonzero(np.linalg.norm(head['p'][rows,None]-line,axis=2)<1.e-6)
    head['p'][rows[i]]=target[j]
    for key in ('Head','Arms','Shirt','Pants'):
        p=parts[key]['p']
        x,y,z=p.T
        u=abs(x)
        sign=np.sign(x)
        q=p.copy()
        # The neck flares into the upper trapezius. Trace both origins of the
        # sternocleidomastoid up towards the mastoid, stopping below the jaw.
        force=1 if leo else .64
        neck=bell(y-1.467,.051)*ramp(y,1.515,1.485)
        scm=u-.022-.43*(y-1.44)
        q[:,2]+=force*neck*bell(z-.054,.044)*(.0058*bell(scm,.012)-.002*bell(scm-.017,.011))
        q[:,0]+=sign*(.004 if leo else -.005)*neck*bell(u-.054,.022)
        clavicle=bell(y-1.421-.012*bell(u-.092,.052),.012)*bell(u-.086,.066)
        q[:,2]+=force*.0033*clavicle*bell(z-.073,.035)
        # Drop the lateral end of the clavicle and incline the sleeve block
        # towards the ribs. The joint and engine reach remain in their frames.
        cap=ramp(u,.075,.205)*ramp(u,.404,.236)*ramp(y,1.189,1.329)
        q[:,0]-=sign*(.004 if leo else .019)*cap
        q[:,1]-=(.013 if leo else .019)*cap
        slope=ramp(u,.068,.187)*ramp(u,.298,.205)*ramp(y,1.329,1.424)
        q[:,1]+=force*.005*bell(u-.077,.036)*bell(y-1.436,.048)-(.011 if leo else .015)*slope
        q[:,2]+=.007*cap*bell(y-1.372,.085)
        # Taper through the obliques, keeping the cloth ease at the hem.
        # The ribcage has a broad upper section and a deeper profile than
        # the lumbar spine. Keep a continuous, smooth panel over the front.
        torso=ramp(u,.243,.169)*ramp(y,.972,1.056)
        waist=bell(y-1.105,.105)
        chest=bell(y-1.292,.092)
        taper=(.100 if leo else .178)*waist+(.029 if leo else .093)*chest
        q[:,0]-=x*torso*taper
        if key in ('Shirt','Pants'):
            # Raise the high-rise jeans and drop the tee over the lower belt.
            # Both copies of the turned hem follow the same continuous field.
            join=.976 if leo else .995
            belt=ramp(y,join-.140,join-.015)*ramp(y,join+.164,join+.025)
            q[:,1]+=(-.030 if leo else .030)*belt*ramp(u,.230,.172)
        front=ramp(z,.023,.099)
        back=ramp(z,.015,-.053)
        q[:,2]-=torso*waist*(.018 if leo else .024)*front
        q[:,2]+=torso*waist*(.010 if leo else .002)*back
        arch=bell(y-1.185,.093)*bell(u,.146)
        q[:,2]-=back*arch*(.004 if leo else .014)
        # Pectoral fan and anterior axillary fold. At the back a pair of
        # shoulder blades flank the spine above the latissimus.
        if leo:
            # Ease over the lower ribs. Compression belongs to the poses
            # where a bent arm actually bears against the side panel.
            flank=ramp(u,.079,.144)*ramp(u,.217,.178)
            flank*=bell(y-1.207,.096)*bell(z-.013,.093)
            q[:,0]+=sign*.003*flank
            fan=bell(y-1.312-.15*(u-.071),.077)
            fullness=.006+.014*bell(u-.092,.056)-.003*bell(u,.024)
            lower=.006*bell(y-1.230-.28*u,.025)*bell(u-.083,.063)
            q[:,2]+=front*torso*(fan*fullness-lower)
        else:
            # A fitted jersey spans the sternum and rounds out over the ribs.
            # Ease out of the curve under the chest before the waist gathers.
            panel=bell(y-1.261-.085*u,.082)*(.014+.010*bell(u-.074,.055))
            under=bell(y-1.166-.075*u,.042)*bell(u-.060,.105)
            q[:,2]+=front*torso*(panel+.006*under)
        blade=bell(u-.098,.065)*bell(y-1.336,.087)
        lat=bell(u-.128-.34*(y-1.25),.043)*bell(y-1.256,.089)
        q[:,2]-=back*force*(.009*blade+.005*lat)
        q[:,0]+=sign*force*.004*lat
        if key=='Pants':
            # Maintain the seat over the posterior hip and ease it smoothly
            # into the hamstrings. Shape the legs about their own centres.
            seat=ramp(y,.948,.895)
            q[:,2]-=seat*back*bell(y-.855,.081)*(.012 if leo else .016)*(.82+.18*bell(u-.091,.058))
            # Continue the rounded outseam through the widest part of the
            # jeans, then narrow gradually down the outer thigh to the knee.
            hip=ramp(y,.967,.891)*bell(y-.828,.132)
            q[:,0]+=x*hip*(.008 if leo else .026)
            q[:,2]-=front*seat*bell(y-.851,.121)*(.007 if leo else .011)
            leg=ramp(y,.786,.704)*ramp(y,.101,.153)
            knee=bell(y-.498,.079)
            calf=bell(y-.361,.084)
            thigh=bell(y-.646,.090)
            cx=np.interp(y,[.51,.75],[.102,.093])
            cz=np.interp(y,[.11,.36,.505,.62,.75],[J['foot_l'][2],-.024 if leo else -.003,.002 if leo else .021,.018,.023])
            outside=(u-cx)/.068
            forward=(z-cz)/.083
            # Draw in at the joint lines with more room for vastus lateralis,
            # the lower medial teardrop of the quad and the two calf heads.
            taper=(.137 if leo else .182)*ramp(y,.644,.517)
            taper+=.027*bell(y-.211,.073)-.042*knee
            taper+=(.036 if leo else .061)*thigh
            bulge=.004*thigh*bell(outside-.92,.59)+.005*bell(y-.565,.046)*bell(outside+.78,.44)
            bulge+=.0038*bell(y-.367-.028*outside,.060)*bell(abs(outside)-.84,.44)
            q[:,0]+=sign*leg*(-(u-cx)*taper+outside*bulge)
            q[:,2]+=leg*(-(z-cz)*taper+.004*knee*bell(forward-1,.43)-.006*calf*bell(forward+.91,.59))
        if key in ('Shirt','Arms'):
            # Cross sections are normal to each segment, including the bent
            # forearm in the source A-pose. Stop before the hand contacts.
            for s,side in [('l',1),('r',-1)]:
                # Carry the inward fall of the upper arm through the elbow
                # and fade out before the wrist. A shared frame avoids a
                # step where the ulna changes direction in the bind pose.
                shoulder=J['upperarm_'+s]
                humerus=J['lowerarm_'+s]-shoulder
                along=(p-shoulder)@humerus/(humerus@humerus)
                inward=unit(np.cross(humerus,[0,0,side]))
                forearm=J['hand_'+s]-J['lowerarm_'+s]
                distal=(p-J['lowerarm_'+s])@forearm/(forearm@forearm)
                elbow=ramp(along,.26,.74)*ramp(distal,.85,.09)*ramp(side*x,.202,.267)
                q+=np.outer(elbow*(.007 if leo else .018),inward)
                for a,b in [('upperarm','lowerarm'),('lowerarm','hand')]:
                    start=J[a+'_'+s]
                    axis=J[b+'_'+s]-start
                    f=(p-start)@axis/(axis@axis)
                    radial=p-start-f[:,None]*axis
                    r=np.linalg.norm(radial,axis=1)
                    direction=unit(radial)
                    lateral=unit(np.cross([0,0,side],axis))
                    across=direction@lateral
                    anterior=direction@unit(np.cross(axis,side*lateral))
                    blend=ramp(r,.103,.067)*ramp(r,.002,.024)
                    if a=='upperarm':
                        # The cap wraps over the humerus before inserting
                        # between the two longer flexor/extensor bellies.
                        blend*=ramp(f,-.139,.107)*ramp(f,1.02,.81)
                        cap=bell(f-.177,.184)
                        biceps=bell(f-.596,.203)*ramp(anterior,-.11,.92)
                        triceps=bell(f-.474,.234)*ramp(anterior,.26,-.86)
                        volume=cap*(.005+.006*ramp(across,-.5,.75))
                        volume+=.006*biceps+.005*triceps+.001*bell(f-.595,.215)
                        volume-=.002*bell(f-.357-.052*across,.085)
                        volume*=1 if leo else .34
                        if not leo:
                            volume-=.0032*bell(f-.293,.255)*ramp(across,-.64,.52)
                            volume-=.0015*bell(f-.585,.305)
                    else:
                        # Brachioradialis crosses towards the radial styloid.
                        # Retain width at the distal radius and ulna.
                        blend*=ramp(f,-.045,.147)*ramp(f,1.,.87)
                        ridge=bell(across-.63+.38*f,.31)*ramp(anterior,-.3,.6)
                        volume=(.0021 if leo else .0015)*bell(f-.273,.236)
                        volume+=force*((.006 if leo else .003)*ridge*bell(f-.382,.32)-.0018*bell(f-.093,.08)*np.maximum(0,anterior))
                        volume+=(.0049 if leo else .002)*bell(f-.91,.251)*(.48+.72*across**2)
                    q+=direction*(blend*volume)[:,None]
        if key=='Shirt':
            # Relax the change of curvature between the trapezius and
            # deltoid. Use a single neighbourhood across the UV splits,
            # well clear of the neckline and the turned sleeve hems.
            _,ix,inv=np.unique(p.round(7),axis=0,return_index=True,return_inverse=True)
            inv=inv.ravel()
            t=inv[parts[key]['t']]
            a,b=np.unique(t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2),axis=0).T
            count=np.maximum(np.bincount(a,minlength=len(ix)),1)
            amt=ramp(u,.119,.174)*ramp(u,.288,.215)*ramp(y,1.337,1.405)
            v=q[ix].copy()
            for _ in range(2):
                mean=np.stack([np.bincount(a,weights=c[b],minlength=len(ix))/count for c in v.T],1)
                v+=.47*amt[ix,None]*(mean-v)
            q+=(v-q[ix])[inv]
        p[:]=q
