"""Author Leo and Nia. Run in Blender with --background --factory-startup --python build.py.
All dimensions are metres in the room frame (X left, Y up, Z toward the observer).
The Blender source retains named groups, articulated hands, visible dressing layers and skin.
"""
import bpy
import runpy
from pathlib import Path
from math import sin, cos, pi, exp, radians
import json
from mathutils import Vector as V

ROOT=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
TAU=2*pi
Z=V((0,0,1))
X=V((1,0,0))

def srgb(hexcolor):
    return tuple(bytes.fromhex(hexcolor))
def vertex(p, color, weight=1):
    rgb=tuple(min(255,max(0,round(c*weight))) for c in srgb(color))
    chunk[0].append((tuple(p),rgb))
    return len(chunk[0])-1
def tri(i,j,k):
    chunk[1].append((i,j,k))
def bridge(a,b):
    for i in range(len(a)):
        j=(i+1)%len(a)
        tri(a[i],a[j],b[j])
        tri(a[i],b[j],b[i])
def caps(a,b):
    for i in range(1,len(a)-1):
        tri(a[0],a[i+1],a[i])
        tri(b[0],b[i],b[i+1])
def part(name):
    global chunk
    chunk=pieces.setdefault(name,([],[]))

def rings(color,rows,n=20,change=None):
    """Cross-sections, bottom to top. Optional x and z offsets and ambient tint."""
    prev=None
    for j,row in enumerate(rows):
        y,w,d,x,z,tint=(tuple(row)+(0.,0.,1.)[len(row)-3:])[:6]
        ring=[]
        for i in range(n):
            a=TAU*i/n
            p=(x+w*sin(a),y,z+d*cos(a))
            v=1
            if change:
                p,v=change(*p,a,j)
            ring.append(vertex(p,color,v*tint))
        if prev is not None: bridge(prev,ring)
        else: first=ring
        prev=ring
    caps(first,prev)

def oval(color,x,y,z,w,h,d,rz=0,ry=0,n=12,r=8,shade=.06):
    def warp(px,py,pz,a,j):
        nx=px*cos(rz)-py*sin(rz)
        ny=px*sin(rz)+py*cos(rz)
        return (x+nx*cos(ry)+pz*sin(ry),y+ny,z+pz*cos(ry)-nx*sin(ry)),1+shade*py/h
    rings(color,[(h*sin(t),w*cos(t),d*cos(t)) for t in (-1.568+3.136*i/r for i in range(r+1))],n,warp)

def tube(color,points,radius,n=7,depth=1,reference=Z):
    """Sweep an elliptical section down a line with a stable orientation."""
    prev=None
    for i,p in enumerate(points):
        d=(V(points[min(i+1,len(points)-1)])-V(points[max(0,i-1)])).normalized()
        u=d.cross(reference)
        if u.length<.0001: u=d.cross(X)
        u.normalize()
        v=u.cross(d)
        if i and u.dot(old)<0:
            u=-u
            v=-v
        old=u
        size=radius[i] if isinstance(radius,(list,tuple)) else radius
        ring=[vertex(V(p)+size*(sin(t)*u+depth*cos(t)*v),color) for t in (TAU*j/n for j in range(n))]
        if prev is not None: bridge(prev,ring)
        else: first=ring
        prev=ring
    caps(first,prev)

def curve(color,pts,w,n=8,depth=1,steps=12):
    a,b,c=map(V,pts)
    ts=[i/steps for i in range(steps+1)]
    tube(color,[(1-t)**2*a+2*t*(1-t)*b+t*t*c for t in ts],
         [w[0]*(1-t)**2+w[1]*2*(1-t)*t+w[2]*t*t for t in ts] if isinstance(w,tuple) else w,n,depth)

def body():
    # Hidden layers follow the same hip and chest bones as their outer garments.
    part('underlayer')
    rings(skin,[(.795,.064,.067),(.838,.162,.094),(.916,.167,.103),(.985,.15,.093),
        (1.082,.135 if nia else .155,.09),(1.19,.154 if nia else .175,.107),
        (1.31,.165 if nia else .184,.106),(1.369,.125,.076),(1.386,.061,.059)])
    # Covered pelvic contours. These stay inside a closed shorts layer.
    if nia:
        oval(skin,0,.843,.077,.05,.04,.026)
    else:
        oval(skin,0,.841,.083,.039,.046,.026)
    rings(ink,[(.791,.096,.089),(.829,.166,.117),(.85,.174,.115),(.919,.174,.109),(.96,.16,.105),(.978,.159,.104)])
    if nia:
        rings(cream,[(1.17,.158,.111),(1.23,.164,.12),(1.315,.16,.111)])
    part('chest')
    rings(skin,[(1.327,.075,.067,0,0,.78),(1.406,.069,.068,0,.001,.86),
        (1.45,.063,.062,0,.006,.78),(1.508,.074,.072,0,.012,.66),(1.54,.079,.082,0,.01,.63)])
    def weave(x,y,z,a,j):
        f=sin(6*a-6*y)+.38*sin(13*a+4*y)
        amount=.0022 if j<7 else .0009
        return (x+amount*f*sin(a),y,z+amount*f*cos(a)),.98+.024*f
    if nia:
        profile=[(.96,.178,.12,0,0,.8),(.98,.178,.122),(1.015,.166,.116),(1.06,.151,.112),
           (1.115,.156,.114),(1.16,.17,.123),(1.195,.183,.14,0,.006),
           (1.242,.188,.144,0,.008),(1.28,.186,.141,0,.007),(1.315,.192,.121),
           (1.343,.186,.108),(1.367,.141,.094),(1.387,.092,.08),(1.397,.07,.065)]
    else:
        profile=[(.908,.19,.131,0,0,.88),(.932,.193,.134),(.951,.19,.135),
          (.978,.198,.14),(1.006,.189,.131),(1.047,.179,.127),
          (1.113,.182,.127),(1.2,.207,.136),(1.276,.218,.142),
          (1.32,.216,.134),(1.353,.196,.119),(1.382,.132,.091),(1.394,.095,.08),(1.4,.074,.067)]
    rings(shirt,profile,32,weave)
    if nia:
        # Rib collar, side panels, short zip with pull.
        rings(trim,[(1.368,.103,.094),(1.386,.097,.086),(1.415,.081,.077),(1.421,.079,.076)],24)
        rings(mint,[(1.416,.082,.078),(1.422,.081,.077)],24)
        tube(trim,[(0,1.421,.077),(0,1.389,.086),(0,1.364,.1),(0,1.315,.124),(0,1.28,.152),(0,1.24,.155)],.006)
        oval(gold,0,1.35,.114,.006,.014,.005,rz=.05)
        for s in [-1,1]:
            tube(trim,[(s*x,y,z) for x,y,z in [
                (.155,.989,.041),(.133,1.06,.055),(.136,1.115,.056),(.152,1.16,.06),
                (.159,1.195,.078),(.164,1.242,.081),(.154,1.28,.091),(.146,1.318,.081),
                (.124,1.352,.08),(.086,1.379,.07)]],.005,n=6)
        rings(trim,[(.954,.192,.137),(.964,.193,.137),(.986,.184,.13),(.991,.179,.126)])
    else:
        rings(trim,[(1.38,.111,.096),(1.391,.096,.087),(1.412,.081,.076),(1.417,.08,.073)],28)
        rings(cream,[(1.407,.086,.08),(1.414,.083,.078)],24)
        tube(trim,[(0,1.401,.084),(0,1.38,.096),(0,1.353,.122),(0,1.32,.137),(0,1.275,.145)],.014,8,.24)
        for y,z in [(1.3,.145),(1.336,.134),(1.37,.111)]:
            oval(cream,0,y,z,.0047,.0047,.0028,n=8,r=5)
        for s in [-1,1]:
            tube(trim,[(s*.032,1.33,.132),(s*.05,1.361,.112),(s*.059,1.387,.083),(s*.06,1.405,.058)],
                [.001,.03,.043,.024],8,.16)
        rings(trim,[(.901,.19,.13),(.909,.194,.134),(.924,.195,.136),(.929,.193,.136)])
        rings(blue,[(.917,.196,.137),(.921,.196,.137)])
    # Little stitched sunrise emblem, placed on the tangent plane of the shirt.
    z=.141 if nia else .135
    t=.4 if nia else .31
    for y,c,w in [(1.263,cream,.022),(1.253,mint,.015)]:
        tube(c,[(.088+s*w,y,z-s*w*t) for s in [-1,1]],.0022,n=6)
    curve(gold,[(.073,1.27,z+.015*t),(.088,1.3,z),(.103,1.27,z-.015*t)],.003,n=6)
    # Trouser seat sits over the briefs.
    part('hips')
    rings(pants,[(.783,.112,.082,0,-.004,.74),(.8,.166,.105,0,-.002,.82),
        (.835,.195,.128,0,-.006,.9),(.87,.2,.136,0,-.007),(.909,.195,.13),(.946,.19,.128),
        (.98,.176,.118),(.99,.17,.113)],28)
    if nia:
        rings(ink,[(.909,.198,.131),(.918,.198,.133),(.95,.191,.13),(.965,.186,.128)],28)
        rings(mint,[(.936,.196,.136),(.942,.195,.136)])
    for s in [-1,1]:
        # Curved front pockets and rear stitching.
        curve(seam,[(s*.117,.893,.103),(s*.135,.862,.099),(s*.186,.841,.037)],.0018,n=5)
        tube(seam,[(s*.058,.878,-.135),(s*.061,.828,-.122),
            (s*.11,.817,-.116),(s*.148,.837,-.091),(s*.145,.88,-.098)],.0017,n=5)


def lower(s):
    # Legs use the simulator's fixed 415 / 376 mm links.
    part('leg'+str(s))
    rings(pants,[(.447,.055,.053,s*.118,.007,.82),(.472,.075,.076,s*.118,.011,.91),
      (.5,.079,.081,s*.118,.008),(.527,.081,.085,s*.117,.003),
      (.539,.079,.082,s*.117,.002),(.565,.081,.086,s*.116,.004),
      (.652,.088,.101,s*.111,.003),(.738,.095,.114,s*.105,.002),
      (.817,.1,.12,s*.101,.002),(.886,.096,.118,s*.098,-.005),
      (.926,.086,.108,s*.094,-.005),(.95,.066,.081,s*.09,-.005)],22)
    tube(seam,[(s*x,y,.007) for x,y in [(.196,.477),(.198,.505),(.199,.565),(.201,.65),(.202,.73),(.204,.82),(.199,.89)]],.002)
    part('shin'+str(s))
    rings(pants,[(.137,.057,.059,s*.134,-.004,.76),(.164,.063,.065,s*.134,0),
      (.179,.068,.069,s*.133,0),(.19,.066,.068,s*.133,0),(.213,.067,.067,s*.132,-.003),
      (.313,.075,.084,s*.127,-.01),(.365,.078,.087,s*.125,-.011),
      (.41,.074,.08,s*.122,0),(.439,.076,.079,s*.12,.004),
      (.46,.077,.077,s*.118,.008),(.491,.079,.082,s*.118,.009),
      (.515,.073,.078,s*.118,.009),(.538,.054,.058,s*.117,.007)],22)
    rings(ink,[(.123,.059,.06,s*.134),(.128,.062,.063,s*.134),(.159,.065,.068,s*.134),(.162,.064,.066,s*.134)])
    # Close the joint when flexed, with the kneecap just ahead of its hinge.
    oval(pants,s*.118,.485,.007,.078,.078,.084,n=18)
    oval(pants,s*.118,.491,.053,.051,.057,.039,n=16)
    curve(seam,[(s*.071,.473,.072),(s*.117,.451,.094),(s*.163,.473,.072)],(.0004,.002,.0004),n=6)
    # The inner and outer ankle bones sit at different heights, under the cuff.
    for t in (-1,1):
        oval(ink,s*(.134+.052*t),.14-.006*t,-.005,.014,.018,.019,n=10)
    tube(seam,[(s*x,y,.003) for x,y in [(.198,.165),(.201,.195),(.204,.318),(.204,.359),(.196,.419),(.197,.485)]],.002)
    part('foot'+str(s))
    x=s*.134
    rings(cream,[(.097,.051,.054,x),(.154,.054,.055,x)])
    def outsole(px,y,z,a,j):
        # Rounded toe and raised toe tip.
        return (px*(1+.09*cos(a))+x,y+.02*max(0,cos(a)-.66)**1.35,z),1
    rings(ink,[(0,.078,.147,0,.044),(.005,.085,.154,0,.044),(.016,.087,.155,0,.044)],24,outsole)
    rings(cream,[(.009,.086,.155,0,.044),(.018,.089,.158,0,.044),(.037,.089,.155,0,.044),(.047,.085,.15,0,.044)],24,outsole)
    rings('e9e2d4' if nia else '324b72',[(.04,.084,.151,0,.044),(.057,.083,.15,0,.044),
        (.07,.081,.138,0,.04),(.082,.078,.119,0,.032),(.104,.078,.092,0,.005),
        (.128,.076,.085,0,-.004),(.131,.072,.081,0,-.004)],24,outsole)
    rings(trim,[(.114,.079,.088,x,-.004),(.135,.077,.084,x,-.004),(.138,.066,.075,x,-.004)])
    for i in range(4):
        y=.083+i*.011
        z=.154-i*.019
        curve(cream,[(x-.043,y-.006,z-.013),(x,y+.004,z+.009),(x+.043,y-.006,z-.013)],.004,n=6,steps=5)
    tube(shirt,[(x+s*.081,.056,.11),(x+s*.086,.068,.046),(x+s*.078,.096,-.035)], [.007,.014,.005],8,.8,reference=X)
    oval(gold,x+s*.074,.076,-.045,.004,.009,.009,n=8,r=5)

def upper(s):
    x=.202*s
    part('shoulder'+str(s))
    # The deltoid overlaps the shoulder seam. Its outer portion follows
    # the upper arm, with the collar side remaining attached to the chest.
    oval(shirt,x,1.299,0,.086,.082,.089,n=22,r=14)
    part('upper'+str(s))
    if nia:
        end=1.176
    else: end=1.139
    rings(skin,[(.993,.044,.043,x,0,.83),(1.022,.056,.056,x),(1.064,.059,.059,x),
        (1.128,.064,.064,x),(1.197,.065,.066,x,0,.81),(1.284,.066,.066,x,0,.67)])
    oval(skin,x,1.101,.023,.05,.08,.045,n=16)
    oval(skin,x+.006*s,1.115,-.021,.047,.09,.047,n=16)
    rings(shirt,[(end,.076,.077,x,0,.91),(end+.022,.081,.082,x),
        (end+.054,.082,.083,x),(end+.064,.08,.081,x),(1.267,.085,.086,x),(1.293,.083,.085,x),
        (1.312,.079,.081,x),(1.331,.065,.067,x),(1.35,.046,.049,x),(1.364,.018,.02,x)])
    rings(trim,[(end-.019,.076,.078,x),(end-.014,.079,.08,x),(end+.007,.08,.081,x)])
    rings(mint if nia else cream,[(end-.001,.081,.082,x),(end+.005,.081,.082,x)])
    part('lower'+str(s))
    rings(skin,[(.733,.034,.032,x),(.772,.039,.038,x),(.836,.044,.044,x),
         (.917,.056,.055,x),(.966,.06,.06,x),(.998,.056,.056,x),(1.021,.054,.054,x)])
    oval(skin,x,1.012,0,.056,.057,.057,n=14)
    # Olecranon, outer forearm ridge and the tendons tapering into the wrist.
    oval(skin,x,1.015,-.034,.041,.042,.028,n=14)
    oval(skin,x+s*.021,.947,.008,.04,.08,.05,n=14)
    for t in (-1,1):
        oval(skin,x+s*.018,.755,.021*t,.015,.019,.013,n=10)
    if (nia and s==-1) or (not nia and s==1):
        rings(gold if nia else ink,[(.774,.041,.041,x),(.78,.043,.043,x),(.799,.045,.046,x),(.804,.043,.044,x)])
        if not nia:
            rings(blue,[(.779,.045,.045,x),(.784,.045,.045,x)])
    # Editable hand with the room's metacarpal dimensions and fourteen phalanges.
    # In the room, the same links are rendered by the contact controller.
    part('hand'+str(s))
    oval(skin,x,.744,0,.037,.038,.038)
    oval(skin,x,.672,0,.026,.066,.055)
    oval(skin,x-s*.009,.702,.02,.018,.038,.032)
    oval(skin,x+s*.002,.695,-.021,.019,.047,.03)
    for offset in (.035,.012,-.011,-.034):
        oval(skin,x+s*.005,.638,offset,.014,.029,.013)
    for i in range(5):
        scale=(1,.975,1,.94,.82)[i]
        p=V((x,.716 if i==0 else .619,(.023,.035,.012,-.011,-.034)[i]))
        for j in range(2 if i==0 else 3):
            k='digit.%s.%s.%s'%(s,i,j)
            part(k)
            end=p+(V((-s*.036,-.012,.02-j*.026)) if i==0 else V((0,-scale*(.043,.035,.026)[j],0)))
            if i==0 and j==0:end.z+=.01
            controls[k]=(tuple(p),tuple(end),'hand'+str(s) if not j else 'digit.%s.%s.%s'%(s,i,j-1))
            tube(skin,[p,end],.014 if i==0 else .011)
            oval(skin,*end,.014 if i==0 else .011,.012,.011,n=8,r=5)
            p=end


def face():
    part('head')
    # A soft jaw, tapered temples and recessed bridge. Hold eye-plane depth fixed.
    def sculpt(x,y,z,a,j):
        front=max(cos(a),0)**.6
        dz=.013*exp(-((abs(x)-.079)/.039)**2-((y-1.576)/.023)**2)
        dz-=.006*exp(-((abs(x)-.054)/.032)**2-((y-1.615)/.016)**2)
        return (x,y,z+front*dz),1-.13*max(0,.97-cos(a))*.5
    jaw=.088 if nia else .101
    rings(skin,[(1.476,.024,.036,0,.068,.77),(1.482,.051,.061,0,.053,.83),
      (1.501,jaw,.099,0,.031,.93),(1.522,jaw+.014,.12,0,.017),
      (1.553,.125,.133,0,.009),(1.572,.135,.14,0,.004),
      (1.59,.139,.144,0,.003),(1.611,.138,.146),
      (1.632,.137,.146),(1.653,.138,.144),
      (1.69,.14,.139,0,-.001,.96),(1.733,.131,.13,0,-.007,.87),
      (1.775,.105,.112,0,-.005,.8),(1.795,.058,.072,0,0,.77)],36,sculpt)
    shade='985132' if nia else 'cd7c55'
    lip='8b3f39' if nia else 'a64f3c'
    brow='392128' if nia else '502b1f'
    # Bridge and nostrils.
    rings(skin,[(1.554,.008,.007,0,.144,.74),(1.56,.018,.016,0,.144,.88),
       (1.567,.021,.022,0,.145),(1.577,.015,.019,0,.143),
       (1.616,.01,.01,0,.141),(1.631,.008,.009,0,.137)],16)
    for s in [-1,1]:
        oval(skin,s*.014,1.563,.15,.011,.007,.01,n=10,r=6)
        oval(shade,s*.012,1.559,.157,.004,.002,.003,n=8,r=4)
        oval(skin,s*.138,1.59,.001,.023,.038,.022,-s*.2,n=12)
        oval(shade,s*.145,1.591,.016,.011,.023,.008,-s*.18,n=10)
        oval(skin,s*.141,1.579,.02,.009,.014,.007,n=10)
        if nia:
            oval(gold,s*.148,1.561,.023,.008,.009,.008,n=9,r=6)
            tube(gold,[(s*.147+.006*sin(a),1.546+.014*cos(a),.022+.006*sin(a)) for a in (TAU*i/16 for i in range(17))],.0025)
        else:
            for x,y,z in [( .083,1.575,.134),(.074,1.568,.138),(.091,1.57,.126),(.066,1.575,.143)]:
                oval(shade,s*x,y,z,.00145,.00125,.0015,n=6,r=4)
        part('eye'+str(s))
        q=s*.056
        # Dark lash, warm white sclera, limbal ring, iris and two catchlights.
        oval('f9efe1',q,1.613,.133,.033,.018,.014,s*.079,s*.37,n=18,r=10)
        oval(brow,q,1.613,.146,.0159,.017,.005,0,s*.25,n=16,r=9)
        oval('ae6940' if nia else '437c88',q,1.612,.149,.0137,.014,.0045,0,s*.25,n=16,r=8)
        oval('211d26',q-.001*s,1.614,.152,.0095,.011,.004,0,s*.19,n=12,r=8)
        oval('fffdf9',q-.004,1.621,.156,.0043,.0044,.0029,n=9,r=6)
        oval('eee7dc',q+.005,1.608,.155,.0018,.0019,.002,n=7,r=5)
        path=[(s*.025,1.609,.145),(s*.035,1.623,.148),(s*.052,1.631,.148),(s*.071,1.63,.14),
              (s*.084,1.622,.129),(s*.093,1.617,.117)]
        tube(brow,path,[.001,.0028,.0039,.0042,.003,.001],6)
        if nia:
            tube(hair,[(s*.078,1.625,.136),(s*.09,1.622,.126),(s*.099,1.63,.113)],[.002,.003,.0006])
        curve(shade,[(s*.03,1.605,.146),(s*.051,1.584,.149),(s*.085,1.609,.125)],(.0006,.002,.001),n=6)
        part('brow'+str(s))
        tube(brow,[(s*.021,1.647,.145),(s*.035,1.652,.143),(s*.057,1.658,.136),
           (s*.072,1.659,.128),(s*.085,1.655,.119),(s*.1,1.648,.105)],
           [.002,.006,.0066,.005,.004,.0009] if nia else [.003,.008,.008,.007,.005,.001],8,.54)
        part('head')
    curve(lip,[(-.036,1.532,.134),(0,1.524,.149),(.036,1.534,.133)],(.0008,.006,.001))
    curve('5b2f2c',[(-.039,1.534,.134),(0,1.518,.15),(.039,1.535,.134)],(.0006,.005,.0008))
    part('lip')
    curve('ba5b50' if nia else 'ce755e',[(-.035,1.531,.134),(0,1.511,.15),(.035,1.532,.134)],(.0002,.009,.0003))
    part('head')
    # Temple fade and back hairline.
    rings(hair,[(1.512,.065,.054,0,-.064,.77),(1.553,.109,.095,0,-.065,.89),
       (1.611,.139,.114,0,-.052),(1.669,.148,.125,0,-.045),
       (1.706,.145,.14,0,-.03),(1.752,.136,.132,0,-.022),(1.802,.096,.106,0,-.029)],24)
    oval(hair,0,1.732,-.016,.151,.096,.159,n=24,r=13)
    if nia:
        # Brushed part with curved strands flowing into a high textured bun.
        for s in [-1,1]:
            for i in range(6):
                u=i/5
                curve(hair2 if i%2 else hair,[
                    (s*(-.004+.012*u),1.698+u*.121,.14-u*.112),
                    (s*(.165-.049*u),1.738+.113*u,.128-u*.099),
                    (s*(.138-.08*u),1.63+.15*u,.006-u*.154)],
                    (.014,.036,.016),n=10,depth=.66)
            tube(hair,[(s*.119,1.713,.08),(s*.137,1.681,.062),(s*.14,1.635,.048),
                (s*.128,1.593,.06),(s*.145,1.558,.061)], [.018,.02,.013,.006,.0003],10)
        part('locks')
        oval(gold,0,1.787,-.129,.093,.031,.074,n=18)
        oval(hair,0,1.847,-.132,.102,.088,.106,n=19,r=12)
        for i in range(13):
            a=i*TAU/13
            oval(hair2 if i%3==0 else hair,.078*sin(a),1.85+.009*sin(i*6),-.132+.082*cos(a),
              .039,.078,.04,rz=.42*sin(a+.5),ry=a,n=11)
    else:
        for s in [-1,1]:
            oval(hair,s*.129,1.68,.033,.022,.071,.056,-s*.05)
            tube(hair,[(s*.121,1.707,.088),(s*.139,1.671,.069),(s*.14,1.621,.042)],
                 [.026,.019,.004],9)
        # Layered quiff, individually tapered strands and swept side ridges.
        for i in range(8):
            u=i/7
            curve(hair2 if i in (1,4,6) else hair,[
                (.104-u*.042,1.702+u*.05,.104-u*.067),(-.023-u*.02,1.793+u*.073,.213-u*.13),
                (-.146+u*.042,1.677+u*.093,.05-u*.128)],(.019,.065,.016),n=11,depth=.69)
        curve(hair2,[(-.091,1.728,.115),(-.142,1.715,.108),(-.136,1.662,.072)],(.022,.025,.002),n=9)
        curve(hair,[(.063,1.733,.121),(.026,1.676,.167),(-.057,1.678,.14)],(.024,.008,.0004),n=9)


def bones():
    controls.update({
        'hips':((0,.905,0),(0,1.04,0),None),
        'chest':((0,1.04,0),(0,1.49,0),'hips'),
        'head':((0,1.49,0),(0,1.79,0),'chest'),
        'lip':((0,1.527,.142),(0,1.535,.146),'head'),
        'locks':((0,1.78,-.11),(0,1.85,-.136),'head')
    })
    for s in [-1,1]:
        k=str(s)
        x=.1*s
        controls['leg'+k]=((x,.905,0),(.118*s,.49,0),'hips')
        controls['shin'+k]=((.118*s,.49,0),(.134*s,.114,0),'leg'+k)
        controls['foot'+k]=((.134*s,.114,0),(.134*s,.05,.155),'shin'+k)
        x=.202*s
        controls['upper'+k]=((x,1.316,0),(x,1.012,0),'chest')
        controls['lower'+k]=((x,1.012,0),(x,.744,0),'upper'+k)
        controls['hand'+k]=((x,.744,0),(x,.619,0),'lower'+k)
        controls['eye'+k]=((s*.056,1.613,.133),(s*.056,1.613,.151),'head')
        controls['brow'+k]=((s*.058,1.65,.132),(s*.058,1.668,.132),'head')

def blender_point(p):
    return (p[0],-p[2],p[1])

def anatomy(rig):
    """Store room-space contact dimensions on the editable armature.

    Each sample is [fraction of link, radius in metres]. The sleeve and
    lower arm taper separately. Hand pads are owned by the finger solver.
    """
    rig['contact_profiles']=json.dumps({
        'upper':[[.19,.083],[.5,.076 if nia else .079],[.81,.059]],
        'lower':[[.19,.059],[.5,.049],[.81,.038]],
        'shoulder':.085, 'elbow':.057, 'wrist':.037,
        'thigh':.093, 'knee':.081, 'shin':.075
    },separators=(',',':'))
    for s in (-1,1):
        for bone,lo,hi in [('lower',-153,0),('shin',0,145)]:
            joint=rig.pose.bones[bone+str(s)]
            joint.rotation_mode='XYZ'
            c=joint.constraints.new('LIMIT_ROTATION')
            c.name='Flexion stop'
            c.owner_space='LOCAL'
            c.use_limit_x=c.use_limit_y=c.use_limit_z=True
            c.min_x,c.max_x=radians(lo),radians(hi)
            c.min_y=c.max_y=c.min_z=c.max_z=0

def write_rig(name):
    skeleton=bpy.data.armatures.new(name+' · anatomy')
    rig=bpy.data.objects.new(name,skeleton)
    scene.collection.objects.link(rig)
    rig['resident']=name
    rig.location.x=.48 if nia else -.48
    rig.select_set(True)
    bpy.context.view_layer.objects.active=rig
    bpy.ops.object.mode_set(mode='EDIT')
    for key,(start,end,parent) in controls.items():
        b=skeleton.edit_bones.new(key)
        b.head=blender_point(start)
        b.tail=blender_point(end)
        if parent:
            b.parent=skeleton.edit_bones[parent]
            b.use_connect=(b.head-b.parent.tail).length<.00001
    bpy.ops.object.mode_set(mode='OBJECT')
    anatomy(rig)
    skeleton.display_type='STICK'
    rig.select_set(False)
    for key,(verts,indices) in pieces.items():
        mesh=bpy.data.meshes.new(name+' · '+key)
        mesh.from_pydata([blender_point(p) for p,_ in verts],[],indices)
        mesh.update()
        mesh.polygons.foreach_set('use_smooth',[True]*len(indices))
        attr=mesh.color_attributes.new(name='Color',type='BYTE_COLOR',domain='POINT')
        attr.data.foreach_set('color_srgb',[v/255 for _,rgb in verts for v in (*rgb,255)])
        mesh.materials.append(material)
        obj=bpy.data.objects.new(mesh.name,mesh)
        scene.collection.objects.link(obj)
        obj.parent=rig
        weight='chest' if key.startswith('shoulder') or key=='underlayer' else key
        group=obj.vertex_groups.new(name=weight)
        if key.startswith('shoulder'):
            s=1 if key=='shoulder1' else -1
            sleeve=obj.vertex_groups.new(name='upper'+str(s))
            for i,(p,_) in enumerate(verts):
                m=max(0,min(1,(s*p[0]-.16)/.14))
                blend=.72*m*m*(3-2*m)
                group.add([i],1-blend,'REPLACE')
                sleeve.add([i],blend,'REPLACE')
        else:
            group.add(list(range(len(verts))),1.,'REPLACE')
        obj.modifiers.new('Anatomy','ARMATURE').object=rig
        if key.startswith(('digit.','hand','underlayer')):continue
        obj['runtime_link']=key
        # Compact little-endian room export from the Blender meshes. Mesh origins
        # use each controller's pivot rather than the authoring scene's origin.
        pivot=controls[weight][0]
        obj['pivot']=list(pivot)
    print(name,len(controls),'controls',sum(len(p[0]) for p in pieces.values()),'vertices')

material=bpy.data.materials.new('Fabric and skin')
if not material.node_tree:material.use_nodes=True
nodes=material.node_tree.nodes
tint=nodes.new('ShaderNodeVertexColor')
tint.layer_name='Color'
tint.location=(-350,250)
bsdf=nodes.get('Principled BSDF')
bsdf.inputs['Roughness'].default_value=.81
material.node_tree.links.new(tint.outputs['Color'],bsdf.inputs['Base Color'])
for nia in [False,True]:
    name='Nia' if nia else 'Leo'
    pieces={}
    controls={}
    cream,mint,gold,blue='fff8e9','93eed2','eeb967','4187e0'
    if nia:
        skin,hair,hair2='bd7a58','2c2027','42292a'
        shirt,trim='139282','09545a'
        pants,ink,seam='273d52','202b42','437279'
    else:
        skin,hair,hair2='ecac80','502c24','683927'
        shirt,trim='3078c9','1e4270'
        pants,ink,seam='354968','26334b','61708a'
    bones()
    body()
    face()
    for s in [-1,1]:
        lower(s)
        upper(s)
    write_rig(name)

for area in getattr(bpy.context.screen,'areas',()):
    if area.type=='VIEW_3D':
        area.spaces.active.shading.color_type='VERTEX'
        area.spaces.active.region_3d.view_location=(0,0,.96)
        area.spaces.active.region_3d.view_distance=3.6
        from mathutils import Euler
        area.spaces.active.region_3d.view_rotation=Euler((pi/2,0,0)).to_quaternion()
        area.spaces.active.overlay.show_overlays=False
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'Residents.blend'),compress=True)
runpy.run_path(str(ROOT/'export.py'),run_name='__main__')
