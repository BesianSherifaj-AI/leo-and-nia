"""Small pressed folds, in bind metres. A dart tapers to nothing at both ends."""
import numpy as np
from draft import unit,sat

def press(o,p,t,w,n):
    if o.lod==2:return n
    f=o.f
    x,y,z=p.T
    u=x+.021
    v=(y-f.hip)/f.s
    height=np.zeros(len(p))
    slope=np.zeros_like(p)
    def dart(a,b,span,depth,bend,weight):
        # Curved centreline and a sharper underside on the turned edge.
        dx,dy=b[0]-a[0],b[1]-a[1]
        length=np.hypot(dx,dy)
        dx/=length;dy/=length
        r=sat(((u-a[0])*dx+(v-a[1])*dy)/length)
        taper=4*r*(1-r)
        d=(v-a[1])*dx-(u-a[0])*dy-bend*taper
        width=span*(.57+.43*taper)
        side=d/width
        q=side*side
        mass=depth*weight*taper**1.25*np.exp(-q)
        height[:]+=mass*(1.-1.61*q)
        ds=mass*side*(3.22*q-5.22)/width
        slope[:,0]-=dy*ds
        slope[:,1]+=dx*ds
    face=sat((z-.057)*13)
    back=sat((-.019-z)*17)
    if o.slot=='bottom':
        # On the lower leg, use depth relative to the shin rather than
        # the torso. The foot is set farther back on the figure.
        face=sat((z+.017)*16)
        back=sat((.003-z)*18)
        if o.c=='shorts':
            for side in (-1,1):
                dart((.02*side,-.116),(.154*side,-.082),.013,.0038,-.005,face)
                dart((.082*side,-.254),(.161*side,-.201),.014,.004,.011,face)
        else:
            # The rear of a flexed knee shortens into two overlapping folds.
            # The bias of each leg ends in the opposite side of its inseam.
            knee=(f.j['calf_l'][1]-f.hip)/f.s
            # Press the break against the shoe rather than bunching the
            # whole shin into a roll. Leave the actual turned edge untouched.
            line=.183 if o.id=='slim-jeans' else .153
            depth=.010*np.exp(-((y-line)/.024)**2)-.004*np.exp(-((y-line-.027)/.017)**2)
            z-=depth*sat((z+.019)/.063)
            z+=.003*np.exp(-((y-line)/.03)**2)*sat((-z-.018)/.046)
            for s in (-1,1):
                k=knee+s*.008
                dart((s*.021,k+.073),(s*.155,k-.011),.018,.006,-.009,back)
                dart((s*.036,k-.041),(s*.156,k+.017),.013,-.005,-.012,back)
                dart((s*.033,k-.089),(s*.168,k-.039),.017,.0065,.009,face)
                dart((s*.014,k-.006),(s*.127,k+.027),.015,-.004,-.013,face)
                dart((s*.049,k-.016),(s*.163,k-.062),.012,.0033,-.006,face)
                dart((s*.018,-.108),(s*.158,-.067),.010,-.004,-.006,face)
                dart((s*.031,-.126),(s*.128,-.090),.010,.0035,.003,face)
                ankle=(.151-f.hip)/f.s
                dart((s*.048,ankle+.08),(s*.176,ankle-.003),.018,.004,-.01,face)
    else:
        arm=w[:,f.arm].sum(1)
        front=face*(1-sat((arm-.24)*2.6))
        if o.c=='shortknit':
            # Turn excess at the front of the sleeve into a short bias fold.
            bust=sat((abs(u)-.087)/.054)*sat(1-abs(v-.301)/.109)*(1-sat((arm-.26)*5))
            x-=np.sign(u)*bust*.006
            front=front*.56
            # Draw the rib in at each side. Leave a small amount of
            # uneven fullness where the finer stitch meets it.
            edge=sat((abs(u)-.081)/.056)*(1-sat((arm-.15)*4))
            k=np.exp(-((v-.026-.058*u)/.019)**2)
            x+=np.sign(u)*edge*(.004*k-.004*sat((.011-v)/.033))
            dart((-.14,.006),(.018,.039),.011,-.005,-.009,face)
            dart((-.083,.021),(.134,.053),.013,.006,-.012,face)
            dart((.057,.023),(.137,.097),.009,-.0036,.007,face)
            dart((-.137,.318),(-.075,.331),.009,-.0045,-.007,front)
            dart((.157,.303),(.068,.326),.012,-.0042,-.006,front)
        if o.c in ('sport','summer','knit'):front=front*.53
        if o.c=='shortknit':
            dart((-.13,.033),(.072,.182),.023,.0051,-.028,front)
            dart((-.157,.063),(-.082,.245),.019,-.0043,.009,front)
        if o.c=='hood':front=front*sat((abs(u)-.02)*32)
        # Gather the extra length into the side seam above the waist.
        if o.c=='pocket':
            # A soft bias fold pulls from the hip towards the opposite
            # armhole. Its pair flattens out before the breast pocket.
            dart((-.156,.042),(.081,.291),.027,.0068,-.036,front)
            dart((-.143,.086),(-.023,.331),.025,.0051,-.021,front)
            dart((-.163,.185),(-.061,.213),.015,-.0042,-.019,front)
            front=front*.49
            # The seam is set in. Small creases in the sleeve cap end
            # at the outer edge instead of spanning the whole chest.
            sleeve=sat((arm-.22)*3)*sat((z+.003)*17)
            for s in (-1,1):
                dart((s*.165,.317),(s*.228,.398),.012,.0057,.008,sleeve)
                dart((s*.175,.372),(s*.241,.324),.01,-.0055,-.012,sleeve)
        dart((-.16,.047),(.099,.059),.016,.005,-.020,front)
        dart((-.176,.137),(.015,.041),.012,-.004,-.021,front)
        dart((-.17,.202),(-.021,.099),.018,.0055,-.018,front)
        dart((-.157,.178),(-.033,.248),.016,-.0038,-.011,front)
        dart((.003,.045),(.162,.145),.016,.006,-.016,front)
        dart((.075,.146),(.145,.118),.012,-.004,.007,front)
        for s in (-1,1):
            dart((s*.158,.342),(s*.081,.246),.015,.0024,-.009,front)
            dart((s*.156,.355),(s*.091,.325),.017,-.0026,.004,front)
            dart((s*.152,.37),(s*.108,.449),.019,.0026,.004,front)
            dart((s*.125,.426),(s*.053,.116),.022,.0105,s*.017,back)
            dart((s*.052,.392),(s*.019,.105),.021,.0076,s*.012,back)
            dart((s*.15,.32),(s*.123,.022),.019,-.004,-.024,back)
        # Edge tension pinches the side seam where two bias folds meet.
        # Falloff keeps the ribbing and the shoulder free of these tucks.
        edge=sat((abs(u)-.105)/.04)*(1-sat((arm-.17)*6))
        if o.c in ('shortknit','pocket','knit'):
            a=v-.104-.17*(z-.031)-.064*u
            tucks=.0052*np.exp(-((a-.014)/.019)**2)-.0042*np.exp(-((a+.008)/.016)**2)
            tucks+=.0037*np.exp(-((a+.032)/.014)**2)
            p[:,0]+=np.sign(u)*edge*tucks*(.41 if o.c=='shortknit' else .80)
    # Keep the high-frequency slope even on the intermediate topology.
    relief=.65 if o.c=='straight' else .86 if o.slot=='bottom' else .48 if o.c in ('summer','knit') else .91
    p+=n*(height*relief*.58)[:,None]
    return unit(n-slope*relief*(1.08 if not o.lod else .77))

