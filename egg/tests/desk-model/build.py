"""Workstation in metres, Y-up. Run surfaces.py, then
py -3.11 ../tools/bl.py egg/tests/desk-model/build.py

Profiles are sketched in the desk frame, then triangulated and shaded by Blender.
Merge by finish except for live keys, rotors and panels. No external assets.
"""
import bpy
import json
from pathlib import Path
from math import sin,cos,pi,radians
from mathutils import Vector, Matrix
from contextlib import contextmanager

root=Path(__file__).resolve().parents[3]
scratch=root/'work/model'
keys=json.loads(Path(__file__).with_name('keys.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
V=Vector
rot=lambda a,axis:Matrix.Rotation(a,4,axis)
X=lambda a:rot(a,'X')
Y=lambda a:rot(a,'Y')
Z=lambda a:rot(a,'Z')
I=Matrix.Identity(4)
T=lambda p:Matrix.Translation(p)
A=I
batches={}
group='workstation'
poses={group:I}
mats={}

@contextmanager
def at(p,r=I,name=None):
    global A,group
    prev=A,group
    A=A@T(p)@r
    if name:
        group=name
        poses[name]=poses[prev[1]]@A
        A=I
    yield
    A,group=prev

def finish(name,hexcolor,rough=.52,metal=0,glow=0,image=None,alpha=1):
    c=tuple(((v/255+.055)/1.055)**2.4 for v in bytes.fromhex(hexcolor))
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*c,1)
    shader.inputs['Roughness'].default_value=rough
    shader.inputs['Metallic'].default_value=metal
    if image:
        tex=m.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image=bpy.data.images.load(str(scratch/image))
        m.node_tree.links.new(tex.outputs['Color'],shader.inputs['Base Color'])
    if glow:
        shader.inputs['Emission Color'].default_value=(*c,1)
        shader.inputs['Emission Strength'].default_value=glow
    if alpha<1:
        shader.inputs['Alpha'].default_value=alpha
        m.surface_render_method='BLENDED'
    mats[name]=m
    return name

oak=finish('rift oak','ffffff',.43,image='oak.jpg')
atlas=finish('woven','ffffff',.69,image='atlas.png')
black=finish('anodized','262a2d',.34,.54)
rubber=finish('rubber','17191b',.71)
silver=finish('aluminum','90979b',.29,.74)
steel=finish('gunmetal','505659',.35,.66)
ivory=finish('ceramic','ede5d6',.31,.03)
coffee=finish('coffee','422419',.16)
brass=finish('lathe brass','bf8e59',.34,.64)
rust=finish('cognac','9f5430',.64)
mint=finish('activity','59e1cc',.26,.13,.87)
bulb=finish('diffuser','ffd299',.47,0,2.8)
glass=finish('smoked glass','738792',.15,.25,0,None,.119)
blackout=finish('display','07090b',.16)
green=finish('powder coat','535f57',.41,.16)

def patch(m,verts,faces,uv=None):
    v,f,r=batches.setdefault(group,{}).setdefault(m,([],[],[]))
    j=len(v)
    v.extend(tuple(A@V(p)) for p in verts)
    f.extend(tuple(j+i for i in face) for face in faces)
    if uv:r.extend(uv(p) for p in verts)
    elif m in (oak,atlas):raise ValueError(m)
    else:r.extend([(0,0)]*len(verts))

def tile(box):
    x,y,w,h=box
    return lambda u,v:((x+u*w)/1024,(y+v*h)/1024)

def link(n,k,caps):
    faces=[(j*n+i,(j+1)*n+i,(j+1)*n+(i+1)%n,j*n+(i+1)%n) for j in range(k-1) for i in range(n)]
    if caps:
        faces+=[tuple(range(n)),tuple(range(k*n-1,(k-1)*n-1,-1))]
    return faces

def lathe(m,p,profile,n=24,r=I,caps=True):
    verts=[(rad*cos(i*2*pi/n),h,rad*sin(i*2*pi/n)) for h,rad in profile for i in range(n)]
    with at(p,r):patch(m,verts,link(n,len(profile),caps))

def drum(m,p,rad,height,r=I,n=24,b=0):
    h=height/2
    profile=[(-h,rad),(h,rad)] if not b else [(-h,rad-b),(-h+b,rad),(h-b,rad),(h,rad-b)]
    lathe(m,p,profile,n,r)

def rect(m,p,profile,r=I,n=3,uv=None):
    verts=[]
    for y,w,d,b in profile:
        for i in range(4):
            x0=(w/2-b)*(1 if i in (0,3) else -1)
            z0=(d/2-b)*(1 if i<2 else -1)
            for j in range(n+1):
                angle=(i+j/max(1,n))*pi/2
                verts.append((x0+b*cos(angle),y,z0+b*sin(angle)))
    with at(p,r):patch(m,verts,link(4*(n+1),len(profile),True),uv)

def box(m,p,size,b=0,r=I,corner=None,n=2,uv=None):
    w,h,d=size
    b=min(b,min(size)*.43)
    corner=corner or b*1.2
    if b and n:
        levels=[(-h/2,w-2*b,d-2*b,corner-b),(-h/2+b,w,d,corner),
                (h/2-b,w,d,corner),(h/2,w-2*b,d-2*b,corner-b)]
    else:
        levels=[(-h/2,w,d,corner),(h/2,w,d,corner)]
    rect(m,p,levels,r,n if corner else 0,uv)

def plane(m,p,w,h,r=I,coord=lambda u,v:(u,v),name=None):
    with at(p,r,name):
        patch(m,[(-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0)],
            [(0,1,2,3)],lambda q:coord(.5+q[0]/w,.5-q[1]/h))

def tube(m,points,radius,n=7,steps=1):
    pts=[V(q) for q in points]
    if steps>1:
        pts=[pts[0]]+pts+[pts[-1]]
        def at_t(a,b,c,d,t):
            return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*b-3*c+d-a)))
        pts=[at_t(*pts[i:i+4],j/steps) for i in range(len(pts)-3) for j in range(steps)]+[pts[-1]]
    v=[]
    for i,p in enumerate(pts):
        tangent=(pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)]).normalized()
        if not i:
            u=tangent.orthogonal().normalized()
        other=u.cross(tangent).normalized()
        u=tangent.cross(other).normalized()
        v.extend(p+radius*(u*cos(2*pi*j/n)+other*sin(2*pi*j/n)) for j in range(n))
    patch(m,v,link(n,len(pts),True))

def rod(m,a,b,rad,n=10):
    tube(m,[a,b],rad,n)

def hoop(m,p,rad,t,r=I,n=32,k=6):
    with at(p,r):
        tube(m,[(rad*cos(2*pi*i/n),0,rad*sin(2*pi*i/n)) for i in range(n+1)],t,k)

def cloth(w,d):
    uv=tile((6,5,500,499))
    return lambda q:uv(.5+q[0]/w,.5+q[2]/d)

def desk():
    # Slab with a slender undercut edge and exposed endgrain.
    rect(oak,(0,0,0),[(.716,1.695,.715,.024),(.725,1.716,.736,.026),
        (.730,1.720,.740,.027),(.755,1.720,.740,.027),(.759,1.717,.737,.026),
        (.760,1.712,.732,.024)],n=6,uv=lambda q:(.5+q[0]/1.737,.5+q[2]/.758+(q[1]-.760)*.9))
    for side in [-1,1]:
        x=side*.733
        box(black,(x,.696,0),(.074,.036,.60),.005)
        for z in [-.255,.255]:
            box(black,(x,.365,z),(.055,.675,.051),.003,X(.039 if z<0 else -.039))
            box(steel,(x,.03,z*1.05),(.053,.036,.053),.004)
            box(rubber,(x,.009,z*1.05),(.046,.018,.046),.003)
            box(brass,(x,.046,z*1.05),(.055,.005,.055),.001)
        box(black,(x,.111,0),(.042,.032,.525),.003)
        for z in [-.221,.221]:
            drum(steel,(x+side*.028,.638,z*1.16),.006,.003,Z(pi/2),12)
    box(black,(0,.628,-.257),(1.455,.073,.035),.003)
    box(steel,(0,.691,-.195),(1.3,.05,.113),.009)
    for x in [-.17,.48]:
        drum(rubber,(x,.761,-.306),.028,.003,n=24)
        hoop(steel,(x,.763,-.306),.027,.0015)
    tube(rubber,[(.48,.698,-.3),(.61,.556,-.31),(.7,.523,-.25),(.704,.2,-.27),(.709,.079,-.27)],.006,7,4)
    box(black,(.707,.055,-.278),(.025,.060,.036),.003)
    box(steel,(.707,.015,-.278),(.074,.026,.069),.004)
    for y in [.223,.473]:box(steel,(.730,y,-.267),(.078,.009,.058),.002)

def chair():
    # Low lumbar back, rounded woven seat with piping, die-cast swivel base.
    with at((0,0,.70),name='chair'):
        for i in range(5):
            with at((0,0,0),Y(i*2*pi/5+.26)):
                tube(black,[(0,.137,0),(.103,.126,0),(.241,.082,0),(.273,.073,0)],.017,8,2)
                drum(steel,(.273,.059,0),.013,.035,n=10)
                for z in [-.012,.012]:
                    drum(rubber,(.282,.031,z),.031,.019,X(pi/2),14,.002)
                    drum(steel,(.282,.031,z*1.78),.014,.002,X(pi/2),12)
        drum(black,(0,.184,0),.039,.197,n=16,b=.003)
        drum(silver,(0,.318,0),.024,.109,n=20)
        drum(steel,(0,.278,0),.041,.011,n=16)
        box(black,(0,.367,0),(.235,.051,.24),.009,corner=.043)
        rod(black,(.08,.373,.03),(.242,.344,.063),.006)
        box(rubber,(.229,.346,.056),(.068,.018,.033),.006)
        rect(black,(0,0,-.043),[(.378,.32,.32,.08),(.397,.457,.407,.084),(.409,.478,.437,.085)],n=5)
        rect(atlas,(0,0,-.043),[(.404,.47,.429,.086),(.412,.484,.443,.09),
             (.436,.485,.445,.09),(.455,.473,.432,.095),(.465,.422,.388,.10)],n=6,uv=cloth(.49,.46))
        for side in [-1,1]:
            x=side*.192
            tube(black,[(x*.55,.38,.017),(x,.395,.132),(x,.439,.19),(x,.57,.212),(x,.705,.24)],.014,9,3)
            drum(brass,(x,.674,.226),.010,.054,X(pi/2),14)
            tube(black,[(x,.395,.070),(.258*side,.446,.064),(.265*side,.57,.051),
                (.265*side,.61,.025)],.013,8,3)
            box(rubber,(side*.265,.623,-.026),(.056,.025,.222),.008,corner=.026,n=4)
            box(steel,(side*.265,.607,.025),(.038,.009,.108),.003,corner=.01)
        # Curved shell wraps the back. Cut the shoulders low to keep the screen visible.
        with at((0,.686,.227),X(.155)):
            for m,dz,w,h,thick in [(black,.015,.50,.36,.028),(atlas,-.009,.484,.344,.044),(atlas,.031,.445,.311,.008)]:
                verts=[]
                for z in [-thick/2,thick/2]:
                    for j in range(17):
                        y=-cos(pi*j/16)*h/2
                        edge=max(0,abs(y)-h/2+.065)
                        for i in range(19):
                            x=(i/9-1)*(w/2-.065+(.065**2-edge**2)**.5-.011*(1-j/16))
                            u=x/.25
                            verts.append((x,y,dz+z-.074*u*u+.019*(1-(y/.18)**2)*(1-u*u)*(-1 if dz<0 else 1)))
                f=[]
                for j in range(16):
                    for i in range(18):
                        k=j*19+i
                        f.extend([(k,k+19,k+20,k+1),(k+323,k+324,k+343,k+342)])
                outline=[*range(19),*range(37,323,19),*range(321,303,-1),*range(285,0,-19)]
                for a,b in zip(outline,outline[1:]+outline[:1]):f.append((a,b,b+323,a+323))
                patch(m,verts,f,lambda q:tile((6,6,500,500))(.5+q[0]/w,.5-q[1]/h))
                if m==black:
                    tube(black,[verts[k+323] for k in outline+[0]],.005,6)
        tube(black,[(-.181,.424,.159),(-.075,.397,.24),(.075,.397,.24),(.181,.424,.159)],.009,8,4)

def monitor(name,p,w,h,yaw):
    with at(p,Y(yaw)):
        box(black,(0,0,-.012),(w+.018,.022,h+.018),.003,X(pi/2),corner=.011,n=4)
        box(steel,(0,0,-.021),(w+.005,h+.005,.009),.003)
        box(black,(0,0,-.029),(min(.292,w-.028),.168,.042),.009,corner=.014)
        box(black,(0,-h/2-.008,-.005),(w+.014,.012,.014),.0018)
        plane(blackout,(0,0,.0004),w,h,name=name)
        drum(mint,(w/2-.022,-h/2-.008,.0025),.0013,.001,X(pi/2),9)
        for side in (-1,1):
            box(black,(side*.06,-.035,-.048),(.026,.065,.012),.003)
        up=p[1]-.76
        with at((0,-up,-.063)):
            box(steel,(0,.006,0),(.258 if name=='screen' else .173,.012,.153),.003,corner=.022,n=4)
            box(black,(0,up/2,.001),(.052,up,.036),.006)
            box(steel,(0,up*.5,.019),(.032,up-.03,.005),.001)
            drum(steel,(0,up,0),.029,.077,Z(pi/2),20,.003)
            tube(rubber,[(.072,up-.072,.016),(.037,up-.094,-.016),(.014,.095,-.017),(.042,.022,-.047),(.06,.004,-.076)],.0035,6,4)
        for i in range(18):
            box(rubber,((i-8.5)*.009,.081,-.046),(.004,.002,.006))
    tube(rubber,[(p[0]+.035,.765,p[2]-.138),(p[0]-.048,.764,-.319),(-.17,.764,-.306)],.003,6,4)

def peripherals():
    matUV=tile((518,5,500,500))
    box(atlas,(.039,.7618,.20),(.534,.0036,.215),.0007,corner=.018,n=5,
        uv=lambda p:matUV(.5+p[0]/.534,.5+p[2]/.215))
    box(black,(0,.771,.206),(.321,.014,.111),.002,corner=.007)
    box(rubber,(0,.777,.206),(.311,.005,.102),.002)
    for i,key in enumerate(keys):
        with at((key['x'],key['y'],key['z']),I,'key_'+str(i)):
            w=.019*key['width']-.0013
            uv=tile((64*(i%16)+5,512+64*(i//16)+5,54,54))
            rect(atlas,(0,0,0),[(-.012,w,.0177,.002),(-.002,w-.0021,.0156,.0019),
                (0,w-.004,.0137,.0014)],n=2,
                uv=lambda p:uv(.5+p[0]/w,.5+p[2]/.0177))
    tube(rubber,[(-.111,.772,.151),(-.119,.772,.115),(-.175,.765,.038),(-.196,.764,-.04),
        (-.18,.764,-.159),(-.17,.764,-.306)],.002,6,4)
    box(steel,(-.111,.772,.143),(.009,.005,.017),.001)
    # Asymmetric hand rest. The scroll wheel and split buttons sit above the shell.
    with at((.242,.764,.223),Y(-.08)):
        rect(rubber,(0,0,0),[(0,.062,.102,.026),(.006,.069,.113,.029),(.012,.067,.113,.028)],n=5)
        rect(black,(0,.004,.003),[(.004,.069,.113,.029),(.013,.067,.113,.028),
            (.023,.061,.09,.029),(.029,.052,.068,.024),(.035,.035,.042,.017),
            (.036,.019,.033,.009)],X(-.17),n=5)
        tube(rubber,[(0,.015,-.053),(0,.025,-.041),(0,.032,-.025),(0,.037,-.009)],.001,6,3)
        drum(steel,(0,.029,-.029),.009,.009,Z(pi/2),16,.001)
        for x in [-.003,0,.003]:
            hoop(rubber,(x,.029,-.029),.0085,.001,Z(pi/2),14,4)
        for z in [-.011,.007]:box(steel,(-.032,.017,z),(.004,.004,.013),.001)

def fan(i,p,orient=I,size=.069):
    with at(p,orient):
        drum(rubber,(0,0,-.015),size,.008,X(pi/2),28)
        hoop(steel,(0,0,0),size,.004,X(pi/2),32)
        hoop(mint,(0,0,.002),size*.918,.0017,X(pi/2),36)
        with at((0,0,0),I,'fan_'+str(i)):
            for k in range(9):
                with at((0,0,0),Z(2*pi*k/9)):
                    # Swept blade with a visible pitch at the outer edge.
                    verts=[(x*size,y*size,z*.009) for x,y,z in [
                        (.19,-.05,0),(.56,-.07,0),(.87,.01,-.4),(.84,.22,-.55),
                        (.76,.37,-.52),(.53,.25,.1),(.19,.13,.3)]]
                    patch(steel,verts,[(0,1,5,6),(1,2,3,4,5)])
                    rod(silver,verts[2],verts[3],.001,5)
            drum(black,(0,0,.001),size*.30,.021,X(pi/2),18,.002)
            drum(steel,(0,0,.012),size*.18,.003,X(pi/2),18)

def tower():
    with at((.660,.760,-.081),Y(.33)):
        for x in [-.074,.074]:
            for z in [-.135,.135]:
                box(rubber,(x,.01,z),(.027,.02,.039),.004)
        box(black,(0,.04,0),(.196,.048,.354),.005)
        box(black,(0,.415,0),(.196,.018,.355),.004)
        box(black,(.089,.231,0),(.017,.355,.348),.004)
        box(black,(0,.233,-.171),(.195,.365,.014),.003)
        for x in [-.089,.089]:
            box(steel,(x,.233,.169),(.017,.375,.019),.003)
        box(rubber,(-.09,.233,-.163),(.015,.365,.017),.003)
        for y in [.061,.401]:
            box(steel,(-.091,y,0),(.014,.021,.326),.002)
        box(glass,(-.099,.23,0),(.002,.358,.337),.0006)
        box(glass,(0,.23,.180),(.167,.367,.002),.0004)
        plane(atlas,(0,.4242,-.013),.153,.273,X(-pi/2),tile((342,842,671,176)))
        drum(mint,(.051,.424,.146),.007,.001,n=12)
        for x in [-.059,-.032]:
            box(rubber,(x,.424,.146),(.015,.001,.005))
        for z in [-.155,.155]:
            for y in [.061,.401]:drum(silver,(-.101,y,z),.0045,.002,Z(pi/2),9)
        for i in range(2):fan(i,(0,.15+i*.164,.152),size=.0755)
        # Motherboard, RAM, PCI card, heatsink and sleeved wiring.
        box(green,(.070,.242,-.015),(.007,.307,.276),.002)
        box(rubber,(.024,.304,-.073),(.091,.119,.115),.006)
        for i in range(10):
            box(steel,(.054-i*.008,.304,-.073),(.003,.121,.117),.001)
        fan(2,(-.040,.304,-.073),Y(-pi/2),.053)
        for i in range(3):
            box(steel,(.034,.297,.016+i*.018),(.056,.127,.011),.002)
            box(mint,(.005,.297,.016+i*.018),(.003,.116,.003),.001)
        box(black,(-.005,.181,-.032),(.147,.044,.265),.006)
        box(steel,(-.079,.183,-.036),(.003,.021,.236),.001)
        box(mint,(-.081,.19,-.064),(.002,.002,.153))
        box(rubber,(-.011,.083,-.041),(.163,.047,.243),.004)
        plane(atlas,(-.093,.084,-.041),.222,.030,Y(-pi/2),tile((344,842,668,84)))
        for i in range(6):
            drum(silver,(.04,.228,-.104+.021*i),.007,.025,Z(pi/2),10,.001)
            drum(black,(.026,.228,-.104+.021*i),.005,.003,Z(pi/2),10)
        for i in range(4):
            tube(rubber,[(.039,.355,-.06+i*.012),(.025,.375,-.094+i*.012),
                (-.022,.383,-.125+i*.012),(-.047,.377,-.129+i*.012),(-.049,.345,-.117+i*.012)],.0033,6,3)
        for i in range(4):
            tube(rubber,[(-.037+i*.007,.168,.093),(-.06+i*.007,.15,.118),(-.066+i*.007,.125,.085),(.05,.10,.082)],.0033,6,4)
        tube(rubber,[(.049,.11,-.174),(.059,.035,-.202),(.024,.006,-.21),(-.093,.005,-.202),(-.133,.005,-.291)],.0035,6,4)

def lamp():
    base=(.767,.76,.244)
    joints=[(.766,.846,.24),(.808,1.323,.153),(.455,1.569,.072)]
    lathe(black,base,[(0,.067),(.006,.071),(.015,.068),(.022,.043),(.022,.021),(.064,.016)],28)
    drum(brass,(.766,.814,.24),.018,.006,n=18)
    for a,b in zip(joints,joints[1:]):
        for v in [-.009,.009]:
            shift=(V(b)-V(a)).cross(V((0,0,1))).normalized()*v
            rod(black,V(a)+shift,V(b)+shift,.006,10)
        rod(steel,a,b,.0024,8)
    for c in joints:
        drum(black,c,.022,.034,X(pi/2),20,.002)
        drum(brass,V(c)+V((0,0,.018)),.009,.005,X(pi/2),16,.001)
    tube(rubber,[(.816,.775,.242),(.835,.779,.17),(.847,.766,.075),(.829,.766,-.12),(.779,.768,-.302),(.48,.765,-.307)],.0021,6,4)
    tube(rubber,[(.786,.846,.237),(.835,1.32,.151),(.725,1.382,.129),(.464,1.575,.067),(.444,1.593,.068)],.002,6,4)
    with at((.416,1.477,.063),Z(-.30)@X(.07)):
        lathe(black,(0,0,0),[(0,.074),(.005,.075),(.030,.064),(.052,.049),(.066,.031),
            (.070,.024),(.105,.022),(.108,.018),(.11,.009)],32)
        hoop(brass,(0,.003,0),.074,.002,n=32)
        drum(bulb,(0,-.001,0),.071,.002,n=28)
        drum(brass,(0,.075,0),.024,.005,n=24)
        for i in range(6):
            with at((0,0,0),Y(pi*i/3)):
                box(rubber,(0,.092,.022),(.005,.014,.002),.0007)

def things():
    with at((-.734,.76,.197),Y(.44)):
        drum(rust,(0,.003,0),.057,.006,n=32,b=.001)
        lathe(ivory,(0,.006,0),[(0,.031),(.003,.035),(.009,.039),(.021,.041),(.094,.044),
            (.097,.043),(.097,.041),(.095,.040),(.028,.037),(.01,.032)],36)
        drum(coffee,(0,.091,0),.040,.002,n=32)
        tube(ivory,[(.036,.086,0),(.06,.086,0),(.073,.071,0),(.072,.051,0),(.055,.028,0),(.038,.028,0)],.0058,9,4)
    with at((.437,.76,.228),Y(.097)):
        box(rust,(0,.003,0),(.196,.006,.15),.001,corner=.006)
        box(ivory,(0,.008,0),(.191,.007,.145),.001)
        plane(atlas,(0,.0116,0),.189,.144,X(-pi/2),tile((3,834,322,186)))
        with at((.046,.017,.008),Y(.43)):
            drum(black,(0,0,0),.0049,.129,X(pi/2),10)
            drum(brass,(0,0,-.051),.0052,.003,X(pi/2),10)
            lathe(brass,(0,0,.063),[(0,.0045),(.011,.0007)],10,X(pi/2))
            box(silver,(0,.005,-.046),(.002,.002,.033))
    # Folded over-ear headphones with padded band and cable.
    with at((-.732,.761,-.081),Y(.24)):
        for side in [-1,1]:
            x=side*.043
            with at((x,.026,.062),Z(-side*.25)):
                lathe(rubber,(0,0,0),[(-.018,.036),(-.012,.041),(.003,.044),(.008,.041),(.011,.035)],24)
                drum(steel,(0,.012,0),.037,.009,n=24,b=.002)
                drum(black,(0,.021,0),.033,.013,n=24,b=.003)
                hoop(silver,(0,.023,0),.031,.001,n=24)
            tube(black,[(side*.077,.026,.072),(side*.087,.026,.051),(side*.088,.026,.012),(side*.083,.026,-.025)],.005,7,3)
            box(steel,(side*.085,.026,.019),(.009,.017,.027),.002)
        tube(black,[(.085*cos(i*pi/20),.026,-.025-.083*sin(i*pi/20)) for i in range(21)],.012,9)
        tube(rubber,[(.078*cos(i*pi/20),.026,-.025-.076*sin(i*pi/20)) for i in range(2,19)],.013,9)
        tube(rubber,[(.067,.019,.087),(.085,.005,.121),(.137,.003,.099),(.129,.003,.045),(.139,.003,.01),(.2,.003,-.009)],.0015,5,4)

def bake():
    # Convert to Blender coordinates only at the object boundary.
    basis=X(pi/2)
    count=0
    for name,by_mat in batches.items():
        verts,faces,uv,slots,ids=[],[],[],[],[]
        for m,(points,polygons,tex) in by_mat.items():
            base=len(verts)
            verts.extend(basis@V(q) for q in points)
            faces.extend(tuple(base+i for i in f) for f in polygons)
            uv.extend(tex)
            ids.extend([len(slots)]*len(polygons))
            slots.append(mats[m])
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(verts,[],faces)
        for mat in slots:mesh.materials.append(mat)
        mesh.polygons.foreach_set('material_index',ids)
        uvs=mesh.uv_layers.new()
        for entry in mesh.loops:
            x,y=uv[entry.vertex_index]
            uvs.data[entry.index].uv=(x,1-y)
        mesh.update()
        mesh.polygons.foreach_set('use_smooth',[True]*len(faces))
        mesh.set_sharp_from_angle(angle=radians(58))
        count+=len(mesh.loop_triangles)
        obj=bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
        obj.matrix_world=basis@poses[name]@basis.inverted()
    print('Built',len(batches),'nodes,',count,'triangles')
    out=root/'egg/web/models/computer.glb'
    bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_yup=True,
        export_texcoords=True,export_normals=True,export_materials='EXPORT',
        export_animations=False,export_cameras=False,export_lights=False)
    print(out.name,out.stat().st_size,'bytes')

desk()
chair()
monitor('screen',(0,1.105,-.155),.7084,.3985,0)
monitor('portrait',(-.534,1.122,-.113),.30375,.540,.32)
peripherals()
tower()
lamp()
things()
bake()


