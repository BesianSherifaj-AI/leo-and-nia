from groom_core import np, rad, sin, cos, PI, ease, unit, polar, Strips


class LongCut:
    def _sweep(self, side, front, s, v, rise, fringe):
        # Part just above the inside of the left brow, winding back toward
        # the centre. Both banks grow from the same curved line on the skull.
        p = rad(62-40*s if front else 22-82*s)
        root = unit(np.stack([-.16-.095*sin(p)+.018*sin(5*p), cos(p), sin(p)], axis=-1))
        angle = 48+44*s if front else 82+99*s
        ear = polar(side*angle, 93+2*sin(rad(angle*3)))
        bow = sin(PI*v)
        spread = np.ones_like(s) if front else 1-ease((s-.57)/.42)
        d = unit((1-v[...,None])*root + v[...,None]*ear +
                 bow[...,None]*np.stack([side*.16*spread, .17+0*s, .04*spread], axis=-1))
        # Roll the large bank higher, settling the outer locks close to the
        # crown. Keep the thickness continuous all the way around the ear.
        loft = 6.6+ease(v/(.235+.035*side))*(10.6+1.7*side+rise) + 4*ease((v-.47)/.53)
        loft = loft + bow*(2.2+2.6*side)*ease((p+.16)*1.8)
        if front:
            a = -14*(1-v)+side*48*v**.86
            # A few thin locks emerge very close to the edge. Their paths
            # overlap the vertical roots before sweeping towards the temple.
            margin = 5.6-1.9*v-fringe*(3.7+.9*sin(9*v+rise))
            hairline = polar(a, self.edge(a, True)-margin)
            trace = (1-ease(s/.32))*(1-ease((v-.64)/.36))
            d = unit(d+(hairline-d)*trace[...,None])
            loft += (2.5+9*v+rise*bow+fringe*.85-loft)*trace
        crown = self.point(d, loft)
        if front:
            # Closer to the eye than the main wave, clear of the cheek.
            curl = fringe*ease((v-.56)/.36)
            crown[...,0] -= side*curl*10
            crown[...,2] += curl*14
        x, y, z = np.moveaxis(crown, -1, 0)
        # Round the upper envelope without ironing out the part.
        cap = 129-.0062*(x-3)**2-.0026*(z+66)**2
        crown[...,1] -= 3.5*np.logaddexp(0, (y-cap)/3.5)
        return crown

    @staticmethod
    def _lengths(side, front, leo, s, f, layer, i, rise, rng, crown):
        r = np.clip(s, 0, 1)
        mid = r.mean()
        # Keep all neighbours coincident in the lining, even where a large
        # S-wave passes the ear. Let outer layers separate below the jaw.
        framing = front and layer == 2 and i < 3
        if layer:
            depth = (311+16*side+41*sin(PI*mid) if front else 363+71*mid)
            depth += rng.uniform(-41,35) - 18*(layer-1)
            if framing:
                depth = 142+45*i+side*12
            phase = rng.uniform(-1.2,1.2)
            curl = rng.uniform(-13,13)
        else:
            depth = (288+15*side+35*sin(PI*r) if front else 333+63*r)
            phase = curl = 0
        h = depth*f + 0*s
        turn = h*.032+side*.76+r*1.64
        wave = (6+7*ease(h/173))*sin(turn+phase)+2*sin(1.8*turn+phase)
        wave += curl*ease((f-.63)/.37)
        if front:
            # Move forward around the shoulder before turning inward across
            # the collarbone. Curve each bank in depth as well as in profile.
            # The outside silhouette follows one broad wave. Keep the
            # stronger counter-waves within that envelope.
            outer = ease((r-.65)/.34)*(1-ease((h-160)/85))
            wave += (7*sin(.029*h+side*.76+1.64)-wave)*outer
            x = 65+58*s + wave + 7*sin(PI*f) - 10*ease((h-210)/105)
            z = np.interp(h,[0,54,106,157,216,271,320,375],
                          [-18,-13,-6,0,22,41,55,55])
            z += 6-24*r**1.6+rise+5*cos(turn+phase)
            if framing:
                x = 61+4*i+51*s+6*sin(.048*h+i*.7+side*.56)-5*ease((h-75)/95)
                z += 11-3*i+5*sin(PI*f)-8*ease((h-86)/70)
                x += (i-1)*9*ease((f-.36)/.57)
                z += (1-i)*7*ease((f-.42)/.53)
            if leo:
                z -= 14*ease((h-118)/142)
        else:
            x = (125+wave)*(1-r)**.79 - 1.8*r
            x += 10*sin(.027*h+side)*r*(1-r)
            z = np.interp(h,[0,57,98,142,185,231,280,330,390,454],
                          [-162,-167,-175,-186,-199,-209,-207,-199,-185,-178])
            z += 6-11*r-rise+4*cos(turn+phase)
            # A return at the inside of each bank closes the nape behind
            # the ear and falls back onto the collar before the main wave.
            wrap = (1-ease(r/.22))*(1-ease((h-113)/55))
            z += (89+7*sin(turn))*wrap
            # Carry the rear bank around the outside of the shoulder. This
            # closes the little triangle of sky below the jaw in 3/4 view.
            flare = np.exp(-((h-137)/43)**2)*(1-ease(r/.26))
            x += 17*flare-20*wrap
            if leo:
                z -= 28*ease((h-76)/134)+18*ease((h-292)/132)
        blend = ease(h/(105 if front else 116))
        x = side*x*blend+crown[-1,:,0]*(1-blend)
        z = z*blend+crown[-1,:,2]*(1-blend)
        return np.stack([x,-h,z],axis=-1)

    @staticmethod
    def _under_ear(strip, side, leo):
        # A second bank turns around the neck under the front wave. The
        # inner edge swings forward before it reaches the shirt collar.
        h, xo, zo, xi, zi = np.array([
            [-15, 83,-35, 87,-87], [  8, 90,-25, 93,-94],
            [ 31, 95,-18, 92,-99], [ 53, 97,-14, 87,-103],
            [ 75, 95,-12, 80,-103],[ 96, 90,-10, 71,-91],
            [115, 85, -8, 64,-75], [132, 81, -5, 60,-61],
            [148, 79, -1, 59,-49], [166, 79,  5, 60,-36],
            [185, 79, 10, 65,-22], [208, 81, 17, 73, -3],
            [233, 83, 25, 81, 21]
        ],float).T[:,:,None]
        u = np.array([[0.,1.]])
        for i in range(5):
            t = (i-.09+1.18*u)/5
            x = xo+(xi-xo)*t+3*sin(PI*t)+1.6*sin(.042*h+1.7*i+side)
            z = zo+(zi-zo)*t
            if leo:
                x += 7*t*ease((h-45)/35)*(1-ease((h-112)/45))
                z -= 11*ease((h-160)/62)
            y = -h+0*t+(i*3+6*sin(i*3.7))*ease((h-148)/85)
            xyz = np.stack([side*x,y,z],axis=-1)
            chain = 'l' if side>0 else 'r'
            strip.add(xyz,.256+.238*u,.12+.87*(h+15)/248,chain,reverse=side<0)

    def long(self, far, leo):
        strip = Strips(self.center)
        self.cap(strip, True, far)
        rng = np.random.default_rng(6519)
        u = np.array([[0.,1.]])
        v = np.linspace(0,1,6 if far else 11)[:,None]
        f = np.linspace(0,1,7 if far else 11)[1:,None]
        for side in [-1, 1]:
            if not far:
                self._under_ear(strip,side,leo)
            for front in [True, False]:
                chain = ('l' if side > 0 else 'r') if front else 'back'
                counts = ([4] if front else [7]) if far else ([8,15,10] if front else [12,15,8])
                for layer,count in enumerate(counts):
                    for i in range(count):
                        if layer:
                            mid = (i+rng.uniform(.22,.78))/count
                            width = rng.uniform(1.6,2.35) if layer == 1 else rng.uniform(.65,1.2)
                            if front and layer == 2 and i < 3:
                                mid, width = .018+.044*i, (.19,.26,.37)[i]
                            s = mid+(u-.5)*width/count
                            rise = rng.uniform(1.7,4.2)+2*(layer-1)
                        else:
                            s = (i+u)/count
                            rise = 0
                        # Interleave samples so the silhouettes of overlapping
                        # ribbons don't all bend at the same height.
                        offset = .041*sin(i*2.37+side+layer) if layer else 0
                        rows = v+offset*sin(PI*v)**.5
                        steps = f+offset*sin(PI*f)
                        fringe = (1,.62,.39)[i] if front and layer==2 and i<3 else 0
                        crown = self._sweep(side,front,s,rows,rise,fringe)
                        tail = self._lengths(side,front,leo,s,steps,layer,i,rise,rng,crown)
                        xyz = np.concatenate([crown,tail])
                        if fringe:
                            # Ease the turn at the temple into the free curl.
                            for _ in range(2):
                                xyz[6:14] = (xyz[5:13]+2*xyz[6:14]+xyz[7:15])*.25
                        vv = np.concatenate([rows*.36, .36+.594*steps])
                        if layer:
                            panel = 1 if layer == 1 else 2+(i%4 == 3 or fringe>0)
                            uv = panel*.25+.006+.238*u
                            # Geometric taper survives texture minification.
                            taper = 1-.90*ease((steps-.78)/.22)
                            centre = tail.mean(axis=1,keepdims=True)
                            xyz[len(v):] = centre+(tail-centre)*taper[...,None]
                        else:
                            uv = .007+u*.233
                            vv = .01+.72*vv
                            if not far:
                                # Overlap wisps above a solid lining. A staggered
                                # taper stops the lining appearing as a blunt hem.
                                tip = xyz[-4:].copy()
                                tip[-2:] += (tip[-2:].mean(axis=1,keepdims=True)-tip[-2:])*np.array([.11,.86])[:,None,None]
                                strip.add(tip,.256+.238*u,np.array([.25,.38,.57,.895])[:,None],
                                          chain,reverse=side<0)
                                xyz,vv = xyz[:-3],vv[:-3]
                        strip.add(xyz,uv,vv,chain,reverse=side<0)
        return strip.mesh(hair=True)
