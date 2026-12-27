"""Apply calibrated fields to an accepted body without reordering a single vertex.
py -3.11 egg/tests/lab/make/finish3.py ../share/person2
"""
from pathlib import Path
import os, sys, json, struct
os.environ['OPENBLAS_NUM_THREADS']='1'
import numpy as np
from scipy.spatial import cKDTree
from boundary import MODELS, SHARE
from rig import readglb
from glb import normals
from fibres import bake, ramp, neighbourhood
from scipy.spatial.transform import Rotation
from contour4 import refine

def parts(g,get,who,folder):
    skin=g['skins'][0]
    names=[g['nodes'][i]['name'] for i in skin['joints']]
    matrices=get(skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
    joints=dict(zip(names,np.linalg.inv(matrices)[:,:3,3]))
    with np.load(folder/'shape-2'/(who+'.npz'),allow_pickle=False) as shape:
        ring=cKDTree(shape['R'])
    for level in ['Near','Mid','Far']:
        pair={}
        for m in g['meshes']:
            if not m['name'].startswith(level):continue
            prim=m['primitives'][0];a=prim['attributes']
            p=get(a['POSITION'])
            weights=get(a['WEIGHTS_0']);indices=get(a['JOINTS_0'])
            w={key:np.sum(weights*(indices==i),axis=1) for i,key in enumerate(names) if i in indices}
            pair[m['name'].split('_')[1]]=dict(p=p,t=get(prim['indices']).reshape(-1,3).astype(int),
                  ring=ring.query(p)[0]<1.e-6,w=w,a=a,m=m)
        p,first,ix=np.unique(np.vstack([o['p'] for o in pair.values()]),axis=0,return_index=True,return_inverse=True)
        offset=0;faces=[];ix=ix.ravel()
        for o in pair.values():
            o['source']=ix[offset:offset+len(o['p'])]
            faces.append(o['source'][o['t']])
            offset+=len(o['p'])
        assert np.unique(pair['Arms']['source'][pair['Arms']['ring']]).size==48
        yield level,pair,joints,p,np.vstack(faces),first

def seam_distance(p,o):
    # Bake distance to a smooth seam in metres. The old painted distance map
    # turns the second row of stitching into little steps across UV islands.
    from scipy.sparse import coo_matrix, diags
    f=o['source'][o['t']]
    edge=np.sort(np.column_stack((f.ravel(),np.roll(f,1,axis=1).ravel())),axis=1)
    rows,n=np.unique(edge,axis=0,return_counts=True)
    a,b=rows[n==1].T
    length=np.linalg.norm(p[a]-p[b],axis=1)
    graph=coo_matrix((1/length,(a,b)),shape=(len(p),)*2).tocsr()
    graph=graph+graph.T
    graph=diags(1/np.maximum(1,graph.sum(1).A1))@graph
    q=p.astype(float)
    for _ in range(4):q+=.52*(graph@q-q)
    start=q[a];span=q[b]-start
    x=o['p']
    near=cKDTree(start+.5*span).query(x,k=6)[1]
    rel=x[:,None]-start[near];v=span[near]
    t=np.clip((rel*v).sum(2)/(v*v).sum(2),0,1)
    dist=np.linalg.norm(rel-t[:,:,None]*v,axis=2).min(1)
    return np.minimum(.05,dist).astype('<f4')

def build(folder,who,out):
    g,get,data=readglb(folder/f'body2-{who}.glb')
    swatch=json.loads((folder/'skin.json').read_text('utf-8-sig'))
    g['scenes'][0]['extras']['fit']['skin']=swatch['regions'][who]
    buf=bytearray(data)
    def view(a):
        offset=len(buf)
        buf.extend(a.tobytes())
        g['bufferViews'].append(dict(buffer=0,byteOffset=offset,byteLength=a.nbytes))
        buf.extend(bytes(-len(buf)%4))
        return len(g['bufferViews'])-1
    def channel(delta):
        d=np.ascontiguousarray(delta,dtype='<f4')
        ids=np.nonzero((d!=0).any(1))[0].astype('<u2')
        rec=dict(type='VEC3',componentType=5126,count=len(d),min=d.min(0).tolist(),max=d.max(0).tolist())
        if len(ids)>len(d)*.8:rec['bufferView']=view(d)
        elif len(ids):rec['sparse']=dict(count=len(ids),indices=dict(bufferView=view(ids),componentType=5123),
                                         values=dict(bufferView=view(d[ids])))
        g['accessors'].append(rec)
        return len(g['accessors'])-1
    for level,pair,joints,p,t,first in parts(g,get,who,folder):
        if level=='Near':
            bake(who,pair,joints)
            for o in pair.values():
                for key,values in o['gpu'].items():
                    a=g['accessors'][o['a'][key]]
                    v=g['bufferViews'][a['bufferView']]
                    start=v.get('byteOffset',0)+a.get('byteOffset',0)
                    raw=values.astype('<f4').tobytes()
                    assert len(raw)==v['byteLength']
                    buf[start:start+len(raw)]=raw
        if level!='Far':
            shirt=pair['Shirt']
            dist=seam_distance(p,shirt)
            shirt['a']['_BINDING']=len(g['accessors'])
            g['accessors'].append(dict(componentType=5126,count=len(dist),type='SCALAR',bufferView=view(dist)))
        original=normals(p,t)
        changes,posed_normals=shapes(p,joints,pair,first,who,t,get)
        for key,d in changes.items():
            d[np.linalg.norm(d,axis=1)<.00002]=0
            dn=normals(p+d,t)-original
            if key in posed_normals:dn=posed_normals[key]
            dn[np.linalg.norm(dn,axis=1)<.0005]=0
            for o in pair.values():
                ids=o['source']
                d[ids[o['ring']]]=dn[ids[o['ring']]]=0
                if np.any(d[ids]) or (level=='Near' and np.any(dn[ids])):
                    record={'POSITION':channel(d[ids])}
                    if level=='Near':record['NORMAL']=channel(dn[ids])
                    o['m']['extras']['eggDeformations'][key]=record
    g['buffers'][0]['byteLength']=len(buf)
    js=json.dumps(g,separators=(',',':')).encode()
    js+=b' '*(-len(js)%4)
    raw=struct.pack('<4sIII4s',b'glTF',2,28+len(js)+len(buf),len(js),b'JSON')+js+struct.pack('<I4s',len(buf),b'BIN\0')+buf
    final,check,_=readglb(raw)
    for mesh in final['meshes']:
        prim=mesh['primitives'][0]
        for i in [prim['indices'],*[v for k,v in prim['attributes'].items() if not k.startswith(('_MUSCLE','_FIBER','_BINDING'))]]:
            assert np.array_equal(get(i),check(i))
    name=out/f'body-{who}.glb'
    name.write_bytes(raw)
    print(who,len(raw),'bytes, frozen attributes match')

def shapes(p,J,pair,first,who,t,get):
    # One deformation for each welded sample. The garment, inner returns
    # and UV duplicates cannot slide apart, even at the distant tier.
    refs=json.loads(Path(__file__).with_name('swings3.json').read_text())[who]
    weights={k:np.concatenate([o['w'].get(k,np.zeros(len(o['p']))) for o in pair.values()])[first] for k in J}
    def morph(key,attribute='POSITION'):
        def field(o):
            slot=o['m']['extras']['eggDeformations'].get('body_'+key)
            return get(slot[attribute]) if slot and attribute in slot else np.zeros_like(o['p'])
        return np.vstack([field(o) for o in pair.values()])[first]
    graph=neighbourhood(p,t)
    def fair(d,count):
        for _ in range(count):d+=.58*(graph@d-d)
        return d
    x,y,z=p.T;neck=J['neck_01'];u=x-neck[0]
    male=who=='leo'
    bell=lambda v,r:np.exp(-(v/r)**2)
    shapes={};posed_normals={}
    centre=J['pelvis']
    # Soft-tissue variation scales about each shaft. Leave eyes, feet,
    # knuckles, the neck join and joint centres in their original frames.
    waist=centre[1]+.12
    torso=np.column_stack((u,np.zeros(len(y)),z-.017))
    fill=torso*(.105+.127*bell(y-waist,.120))[:,None]
    fill[:,2]+=.016*bell(y-waist,.122)*ramp(z,.018,.11)
    fill*=ramp(y,neck[1]-.024,neck[1]-.139)[:,None]
    fill*=ramp(y,centre[1]-.25,centre[1]-.08)[:,None]
    for sign,s in [(1,'_l'),(-1,'_r')]:
        S=J['upperarm'+s]
        side=sign*u
        arm=sum(v for k,v in weights.items() if k.endswith(s) and k.startswith(('upperarm','soft_upperarm','lowerarm','hinge_elbow','hinge_shoulder','hinge_wrist','hand','pinky','thumb','index','middle','ring')))
        for a,b,c,fraction in [('upperarm','lowerarm','hand',.18),('thigh','calf','foot',.13)]:
            root,joint,end=(J[k+s] for k in (a,b,c))
            f=np.clip((y-end[1])/(joint[1]-end[1]),0,1)
            g=np.clip((y-joint[1])/(root[1]-joint[1]),0,1)
            axis=end+np.outer(f,joint-end)+np.outer(g,root-joint)
            size=ramp(y,end[1]+.015,end[1]+.137)*(.73+.27*g)
            local=(p-axis)*(fraction*size)[:,None]
            mask=ramp(arm,.006,.76) if a=='upperarm' else ramp(side,0,.038)*ramp(y,root[1]+.024,root[1]-.104)
            fill+=(local-fill)*mask[:,None]
        # A deep knee bend pulls the inside of the cuff towards the knee.
        # Move both sides of the seam together, while leaving the patella free.
        thigh=J['thigh'+s]
        rim=.668 if male else .618
        inside=ramp((x-thigh[0])*sign,.050,-.050)
        band=bell(y-rim,.092)*ramp(y,rim-.129,rim-.042)
        drape=band*ramp(side,0,.041)*(1-ramp(arm,.04,.33))
        # The back remains anchored where the thigh meets the calf.
        drape*=ramp(z,.0,.073)*(.34+.66*inside)
        drop=(.023+.022*inside)*drape
        cuff=np.column_stack((sign*.001*drape,-drop,.001*drape))
        # Compression gathers run obliquely from the waist to the side.
        # Confine them to fabric and soften the blend into the waistband.
        dy=y-centre[1]
        gate=ramp(dy,.006,.038)*ramp(dy,.157,.065)*ramp(z,-.03,.075)
        gate*=ramp(side,-.047,.047)*ramp(arm,.18,.015)
        path=dy+.029*np.sin(14*u+.78)+.006*np.sin(41*u)
        fold=.0044*np.sin(path*137.)+.0025*np.sin(path*205.+.91)
        cuff[:,2]+=gate*(.004+fold)
        shapes['body_drape'+s]=fair(cuff,2)
        # Reconstruct the shoulder in the actual raised frame. Expand the
        # outer deltoid, lift the medial fold, rotate the blade on the ribs.
        sample=refs['shoulder130'+s]
        I=np.eye(3)
        A=np.broadcast_to(I,(len(p),3,3)).copy()
        drift=np.zeros_like(p)
        for name,v in sample.items():
            w=weights[name+s][:,None]
            A+=w[:,:,None]*(Rotation.from_rotvec(v[:3]).as_matrix()-I)
            drift+=w*v[3:]
        q=(A@(p-S+morph('shoulder130'+s)+morph('lift'+s))[:,:,None])[:,:,0]+drift
        lateral=sign*q[:,0];up=q[:,1];back=q[:,2]
        blend=ramp(side,.018,.084)*ramp(y,S[1]-.293,S[1]-.183)*ramp(y,neck[1]+.002,neck[1]-.034)
        cap=bell(up-.085,.105)*ramp(lateral,-.092,.012)
        inner=bell(lateral+.060,.057)*bell(up-.067,.067)
        trap=bell(side-.080,.067)*bell(y-S[1]-.046,.066)
        ribs=bell(y-S[1]+.075,.18)*ramp(arm,.53,.04)
        # The arm pivot already rotates 19 to 25 degrees in IK. Account for
        # the remaining scapular roll in the surface without moving grips.
        dy=.014*trap+.002*inner+.005*ribs+.004*cap
        dx=.008*cap-.004*inner-.002*trap
        dz=.007*cap*np.tanh(back/.038)+ribs*(.005*ramp(z,.02,.115)-.007*ramp(z,.01,-.07))
        shift=np.column_stack((dx*sign,dy,dz))*blend[:,None]
        # As the upper arm turns over, the outside of the deltoid becomes
        # the inside silhouette. Carry a continuous band around the head.
        shaft=(S[1]-y)
        cap_band=bell(shaft-.078,.072)*ramp(arm,.61,.97)*ramp(sign*(x-S[0]),-.014,.033)
        shift[:,0]-=sign*(.016 if male else .026)*cap_band
        shift[:,1]+=.010*cap_band
        if male:
            # Fill the hollow above the inside fold without puffing out
            # the whole arm. Roll the long head towards the clavicle.
            long_head=ramp(arm,.63,.97)*ramp(sign*(x-S[0]),-.006,.024)
            long_head*=bell(shaft-.111,.046)*bell(z-S[2],.057)
            shift[:,0]-=.022*sign*long_head
            shift[:,1]+=.008*long_head
            shift[:,1]+=.013*trap*blend
        # Roll the upper border of the blade under the trapezius. Relax in
        # the *posed* frame so the medial fold does not sharpen into a spur.
        shoulder=ramp(y,S[1]-.183,S[1]-.077)*ramp(arm,.05,.47)*blend
        near_axis=bell(q[:,2],.080)*bell(up-.099,.087)
        smooth=fair(q.copy(),22)-q
        shift+=smooth*(1.45*shoulder*near_axis)[:,None]
        shift[:,1]+=.016*near_axis*shoulder
        shift[:,0]-=.008*sign*near_axis*shoulder*ramp(lateral,.018,-.022)
        # The anterior axillary fold climbs diagonally from the pectoral
        # insertion. Move the seam and adjacent skin as one continuous patch.
        pit=bell(lateral+.037,.062)*bell(up+.025,.074)*blend
        crease=up-.89*lateral-.015
        lip=bell(crease-.023,.022)-1.32*bell(crease+.011,.021)
        shift[:,2]+=.013*lip*pit*ramp(back,.004,.041)
        shift[:,0]-=sign*.011*pit*bell(up+.024,.035)
        shift[:,1]+=.028*pit
        # Follow the arc of the clavicle, retaining a small hollow below.
        arc=up-.014-.42*(lateral+.14)
        ridge=bell(lateral+.093,.067)*ramp(back,.021,.064)*blend
        shift[:,2]+=.010*ridge*(bell(arc,.018)-.52*bell(arc-.025,.023))
        inv=A.transpose(0,2,1)
        d=np.linalg.solve(inv@A+.019*I,inv@shift[:,:,None])[:,:,0]
        # A shared translation field keeps the skin on the armhole when
        # the axillary fold changes from convex to concave.
        seam_weight=ramp(arm,.045,.63)
        delta=fair(d,2)*(.42+.37*seam_weight[:,None])
        # The medial silhouette must stay convex where the deltoid rolls
        # past the armpit. Relax just those spans in the lifted frame.
        medial=bell(up-.136,.084)*ramp(lateral,.027,-.009)*ramp(arm,.34,.83)*blend
        lifted=q+(A@delta[:,:,None])[:,:,0]
        patch=(fair(lifted.copy(),26)-lifted)*medial[:,None]
        delta+=np.linalg.solve(inv@A+.06*I,inv@patch[:,:,None])[:,:,0]
        if not male:
            # A shorter humerus brings the insertion closer to the crest.
            # Ease the compressed arc over the top of the socket.
            turn=bell(shaft-.076,.050)*ramp(sign*(x-S[0]),-.002,.035)*bell(z-S[2],.054)
            roll=np.outer(turn,[-sign*(.022 if sign>0 else .012),.008,0])
            delta+=np.linalg.solve(inv@A+.055*I,inv@roll[:,:,None])[:,:,0]
        # The lower edge of the armhole rides up with the serratus. The
        # clavicle weights only reach the top of the strap, so carry this
        # extra glide over the ribs and the connected front/back panels.
        span=abs(S[0]-neck[0])
        edge=ramp(side,.20*span,.70*span)
        rise=ramp(y,S[1]-.369,S[1]-.129)*ramp(y,S[1]-.008,S[1]-.129)
        sleeve=edge*rise*ramp(arm,.72,.08)
        wall=ramp(np.abs(z-S[2]),.008,.065)
        delta[:,1]+=(.013+.036*wall)*sleeve*(.70 if male else 1.)
        # Preserve shoulder volume while the armhole shortens. The broader
        # thorax pushes the anterior and posterior folds apart on inhalation.
        if male:
            crest=bell(y-S[1]-.020,.061)*ramp(side,.046,.125)*ramp(arm,.78,.16)
            delta[:,1]+=.014*crest*ramp(z,-.038,.032)
            delta[:,2]+=.009*np.tanh((z-S[2])/.05)*sleeve
            delta[:,0]+=sign*.004*sleeve
        else:
            delta[:,0]-=sign*.007*sleeve
        # Oblique tension travels from the armpit towards the waist.
        fold=(y-S[1]+.167)-.71*(side-.125)
        pull=bell(fold,.084)*ramp(z,.028,.081)*ramp(arm,.34,.04)*ramp(side,.016,.113)*rise
        delta[:,2]+=pull*(.0037*np.sin(fold*131.)-.0016*np.sin(fold*213.))
        shapes['body_scapula'+s]=delta
        # Compute curvature after arm elevation. A rest-space normal
        # difference points the wrong way across the turned deltoid.
        posed=q+(A@delta[:,:,None])[:,:,0]
        dn=normals(posed,t)-normals(q,t)
        if len(t)>35000:
            # Compare against the GPU's skinned normals too. At the socket
            # two rotations can cancel and flatten the real axillary fold.
            base=np.vstack([get(o['a']['NORMAL']) for o in pair.values()])[first]
            base=base+morph('shoulder130'+s,'NORMAL')+morph('lift'+s,'NORMAL')
            current=(A@base[:,:,None])[:,:,0]
            weight=blend*bell(up-.035,.126)*bell(lateral+.026,.107)
            dn+=.80*weight[:,None]*(normals(q,t)*np.linalg.norm(current,axis=1)[:,None]-current)
        dn=fair(dn,2)
        local=np.linalg.solve(inv@A+.045*I,inv@dn[:,:,None])[:,:,0]
        posed_normals['body_scapula'+s]=local*np.minimum(1,.42/np.maximum(.01,np.linalg.norm(local,axis=1)))[:,None]
        rear=bell(side-abs(S[0]-neck[0])*.73,.085)*bell(y-S[1]+.019,.085)*ramp(z,.027,-.048)
        rear*=ramp(y,S[1]-.052,S[1]+.016)
        blade=np.outer(blend*rear,[.002*sign,.005,-.004])
        # Clearance for the rear edge of the arm as the triceps passes
        # behind the shirt. A small glide prevents the inner pad clipping.
        fold=bell(y-S[1]+.096,.052)*bell(sign*(x-S[0])+.035,.049)*ramp(z,.01,-.032)
        blade[:,0]+=.004*sign*fold*ramp(arm,.64,.96)
        shapes['body_scapularBack'+s]=fair(blade,3)
    refine(who,p,t,J,weights,shapes,posed_normals,morph,fair)
    fill[:,1]=0
    shapes['body_build']=fair(fill,5)
    for d in shapes.values():d*=ramp(y,neck[1]+.002,neck[1]-.019)[:,None]
    return shapes,posed_normals

if __name__=='__main__':
    import tempfile
    folder=Path(sys.argv[1]) if len(sys.argv)>1 else SHARE
    with tempfile.TemporaryDirectory(dir=MODELS) as tmp:
        for who in ['leo','nia']:build(folder,who,Path(tmp))
        for path in Path(tmp).glob('*.glb'):path.replace(MODELS/path.name)
