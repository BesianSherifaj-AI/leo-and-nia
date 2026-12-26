from groom_core import np, rad, sin, cos, PI, ease, unit, polar, Strips


class LongCut:
    def _sweep(self, side, front, s, v, rise, fringe):
        # Part just above the inside of the left brow, winding back toward
        # the centre. Both banks grow from the same curved line on the skull.
        p = rad(62-40*s if front else 22-82*s)
        root = unit(np.stack([.065+.084*sin(p)+.017*sin(7*p), cos(p), sin(p)], axis=-1))
        angle = 48+44*s if front else 82+99*s
        ear = polar(side*angle, 93+2*sin(rad(angle*3)))
        bow = sin(PI*v)
        spread = np.ones_like(s) if front else 1-ease((s-.57)/.42)
        d = unit((1-v[...,None])*root + v[...,None]*ear +
                 bow[...,None]*np.stack([side*.16*spread, .17+0*s, .04*spread], axis=-1))
        # Roll the large bank higher, settling the outer locks close to the
        # crown. Keep the thickness continuous all the way around the ear.
        loft = 5.6+ease(v/(.45-.052*side))*(10.4-1.25*side+rise) + 6*ease((v-.47)/.53)
        loft = loft + bow*(3.9-2.1*side)*ease((p+.16)*1.8)
        # Separate the locks as they roll over the part. Their base stays
        # continuous, while the comb marks arc into the larger wave.
        loft += bow*(2.15*sin(17*s+3*v+side)+1.1*sin(39*s-4*v))
        if front:
            a = 8*(1-v)+side*48*v**.92
            # Follow the forehead at the root. Leave the fine hairs on the
            # cap exposed, then roll the free strands out over the temple.
            margin = 3.1+2.25*sin(PI*v)-fringe*(4.6+1.5*sin(9*v+rise))
            margin += side*3.6*ease((v-.18)/.46)
            hairline = polar(a, self.edge(a, True)-margin)
            trace = (1-ease((s+.04)/.32))*(1-ease((v-.56)/.44))
            d = unit(d+(hairline-d)*trace[...,None])
            edge = 1.35+(.8*rise+1.5)*bow+9*ease((v-.43)/.53)
            loft += (edge-loft)*trace
        crown = self.point(d, loft)
        if front:
            crown = self._contact(crown,d,a,trace,loft)
            # The larger wave comes forward over the hairline, framing the
            # eye. Toward the ear it turns outward to reveal the cheek.
            curl = (1-ease((s+.025)/.41))*ease((v-.43)/.51)
            crown[...,0] -= side*curl*(17-2*side+6*fringe)
            crown[...,2] += curl*(23-2*side+4*fringe)
            if side<0:
                crown[...,0] += 6*curl
                crown[...,2] += 5*curl
            else:
                crown[...,0] += 7*curl
                crown[...,2] -= 9*curl
        x, y, z = np.moveaxis(crown, -1, 0)
        # Give the crown an oval section. Ease the outer layers inward
        # along the slope to retain separation between adjacent strands.
        cap = 124-.0115*(x+2)**2-.0022*(z+66)**2
        excess = 6*np.logaddexp(0, (y-cap)/6)
        slope = .023*(x+2)
        drop = .88*excess/(1+slope**2)
        crown[...,0] -= drop*slope
        crown[...,1] -= drop
        return crown

    def _parting(self, strip, side):
        # A few neighbouring tufts cross the division before joining the
        # opposite bank. Follow the same scalp fit on both sides of the seam.
        u = np.array([[0.,1.]])
        v = np.linspace(0,1,7)[:,None]
        for i, mid in enumerate((.045,.21,.42,.69,.92)):
            s = mid+.018*side+.033*sin(PI*v+i)+(.072-.033*v)*(u-.5)
            a = (.42+.044*i)*v
            d = self._sweep(side,True,s,a,4.6,.5 if i==0 else 0)
            d[...,0] -= side*(3+i*.55)*(1-v)**2
            d[...,1] += (3+1.5*sin(i*3.6))*sin(PI*v)-.6*(1-v)**3
            d[...,2] += (1.5-side*.65)*sin(PI*v)
            strip.add(d,(.506 if i%3==0 else .756)+.238*u,.004+.985*v)

        # Broken groups of short, fine hairs across the exposed forehead.
        # These grow out along the skin before their tips lift clear of it.
        v = np.linspace(0,1,5)[:,None]
        for i, angle in enumerate((3,7,13,18,23,30)):
            length = 4.5+1.6*sin(i*2.61+side)
            a = 8+side*(angle+v*length+(u-.5)*(2.7-.9*v))
            tilt = self.edge(a,True)-3.8+(5.3+1.7*sin(i*3.7))*v
            d = polar(a, tilt)
            lift = .8+1.3*sin(PI*v)+.75*v
            xyz = self._contact(self.point(d,lift),d,a,1,lift)
            strip.add(xyz,.756+.238*u,.17+.81*v)

    @staticmethod
    def _lengths(side, front, leo, s, f, layer, i, rise, rng, crown):
        r = np.clip(s, 0, 1)
        mid = r.mean()
        # Keep all neighbours coincident in the lining, even where a large
        # S-wave passes the ear. Let outer layers separate below the jaw.
        framing = front and layer == 2 and i < 3
        if layer:
            depth = (278-41*side+43*sin(PI*mid) if front else 349+100*mid)
            depth += rng.uniform(-34,48) - 16*(layer-1)
            if framing:
                depth = (108,163,223)[i]-side*(12+7*i)
            phase = rng.uniform(-1.2,1.2)
            curl = rng.uniform(-13,13)
        else:
            depth = (245-43*side+36*sin(PI*r) if front else 300+98*r)
            depth += 11*sin(13*r+side*1.3)+5*sin(26*r-1.6)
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
            wave += (8*sin(.032*h+side*.76+1.64)-wave)*outer
            x = 65+55*s + wave + 5*sin(PI*f) - 9*ease((h-210)/105)
            x += (4+2.5*side)*sin(.041*h+1.8*r+side)*ease(h/63)
            # The broad wave spills over one shoulder. The other bank
            # gathers into a much narrower lock just above the collar.
            if side>0:
                x += (3-9*r)*ease((h-52)/95)
                zturn = ease((h-35)/88)
                x += (6+3*sin(.06*h)-11*(1-ease(r/.24)))*zturn
            else:
                x += 6*sin(.035*h+.58)*ease((h-32)/63)
            z = np.interp(h,[0,54,106,157,216,271,320,375],
                          [-18,-13,-6,0,22,41,55,55])
            z += 7-22*r**1.6+rise+6*cos(turn+phase)
            z += 7*sin(PI*r)*sin(.024*h+.84*side)+2*layer
            # Let the ends skim the fitted yoke. The interchangeable cut
            # also clears the deeper upper chest on the second rig.
            z += (14 if leo else 7)*ease((h-154)/101)
            z += (10 if leo else 19)*ease((h-225)/65)*(1-ease((h-326)/72))
            if framing:
                x = 69+4*i+51*s+8*sin(.047*h+i*1.48+side*.66)-3*ease((h-75)/95)
                z += 8-3*i+6*sin(PI*f)-10*ease((h-66)/70)
                x += (i-1)*6*ease((f-.36)/.57)
                z += (1-i)*7*ease((f-.42)/.53)
            if leo:
                z -= 14*ease((h-118)/142)
            if side>0:
                z -= 15*zturn*(1-ease((h-156)/76))
        else:
            x = (122+wave)*(1-r)**.79 - 1.8*r
            x += 10*sin(.027*h+side)*r*(1-r)
            # Gradually draw the silhouette into a long rounded V. Separate
            # neighbouring locks in the interior as they turn at the tips.
            x -= 23*(1-r)*ease((h-210)/191)
            if layer:
                x += (7+3*layer)*sin(turn+phase)*ease((h-113)/126)
            z = np.interp(h,[0,57,98,142,185,231,280,330,390,454],
                          [-162,-167,-175,-186,-199,-209,-207,-199,-185,-178])
            z += 6-11*r-rise+6*cos(turn+phase)
            z -= 4*layer+4*sin(PI*r)*sin(.034*h+r*5)
            # A return at the inside of each bank closes the nape behind
            # the ear and falls back onto the collar before the main wave.
            wrap = (1-ease(r/.22))*(1-ease((h-113)/55))
            z += (89+7*sin(turn))*wrap
            # Carry the rear bank around the outside of the shoulder. This
            # closes the little triangle of sky below the jaw in 3/4 view.
            flare = np.exp(-((h-137)/62)**2)*(1-ease(r/.26))
            x += 9*flare-18*wrap
            if leo:
                z -= 28*ease((h-76)/134)+18*ease((h-292)/132)
        blend = ease(h/(105 if front else 116))
        x = side*x*blend+crown[-1,:,0]*(1-blend)
        z = z*blend+crown[-1,:,2]*(1-blend)
        if front:
            # Carry one soft lock diagonally across each ear before it
            # joins the shoulder wave. Loosen it on the side of the part.
            fall = (1-ease(r/.28))*sin(PI*ease(h/98))
            x -= side*(6-5*side)*fall
            z += 7*fall
            if side<0:
                x -= 10*ease((h-22)/50)*(1-ease((h-82)/55))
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
            if side>0:
                # Comb behind the ear and turn down the back of the collar.
                bend = ease((h-25)/106)
                xyz[...,0] += (10+7*t)*bend
                xyz[...,2] += (-193-17*t-(35 if leo else 0)-z)*bend
                chain = 'back'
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
                self._parting(strip,side)
            for front in [True, False]:
                counts = ([4] if front else [7]) if far else ([8,15,10] if front else [12,15,8])
                for layer,count in enumerate(counts):
                    for i in range(count):
                        if layer:
                            mid = (i+rng.uniform(.22,.78))/count
                            width = rng.uniform(1.35,2.85) if layer == 1 else rng.uniform(.48,1.44)
                            if front and layer == 2 and i < 3:
                                mid, width = .024+.059*i, (.33,.68,1.16)[i]
                            s = mid+(u-.5)*width/count
                            rise = rng.uniform(1.7,5.6)+3*(layer-1)
                        else:
                            s = (i+u)/count
                            rise = 0
                        # Interleave samples so the silhouettes of overlapping
                        # ribbons don't all bend at the same height.
                        offset = .041*sin(i*2.37+side+layer) if layer else 0
                        rows = v+offset*sin(PI*v)**.5
                        steps = f+offset*sin(PI*f)
                        fringe = (.96,.65,.3)[i] if front and layer==2 and i<3 else 0
                        if front and layer==1 and i==0:
                            fringe = .53
                        crown = self._sweep(side,front,s,rows,rise,fringe)
                        # Send the outside of the smaller bank behind the
                        # shoulder, with just a few shorter strands in front.
                        tuck = front and side>0 and s.mean()>.33
                        forward = front and not tuck
                        chain = ('l' if side > 0 else 'r') if forward else 'back'
                        path = .12+.39*(s-.33) if tuck else s
                        tail = self._lengths(side,forward,leo,path,steps,layer,i,rise,rng,crown)
                        xyz = np.concatenate([crown,tail])
                        if fringe:
                            # Ease the turn at the temple into the free curl.
                            for _ in range(2):
                                xyz[6:14] = (xyz[5:13]+2*xyz[6:14]+xyz[7:15])*.25
                            # Keep a fine, broken contour in profile. The wide
                            # root runs into a shallow curl beside the cheek.
                            flow = np.concatenate([rows,1+steps])
                            thin = ease((flow-.47)/.48)*(.47 if layer==2 and i<2 else .18)
                            xyz += (xyz.mean(axis=1,keepdims=True)-xyz)*thin[...,None]
                        vv = np.concatenate([rows*.36, .36+.594*steps])
                        if layer:
                            panel = 1 if layer == 1 else 2+(i%4 == 3 or fringe>.8)
                            uv = panel*.25+.006+.238*u
                            # Geometric taper survives texture minification.
                            taper = 1-.94*ease((steps-.54)/.46)
                            if forward and side>0:
                                taper *= 1-.4*ease(steps/.57)
                            tips = xyz[len(v):]
                            centre = tips.mean(axis=1,keepdims=True)
                            tips[:] = centre+(tips-centre)*taper[...,None]
                        else:
                            uv = .007+u*.233
                            vv = .01+.72*vv
                            if far:
                                # Preserve a feathered edge without adding a
                                # separate tip strip at the low level of detail.
                                vv[-1] = .993
                                xyz[-1] += .72*(xyz[-1].mean(axis=0)-xyz[-1])
                            else:
                                # Overlap wisps above a solid lining. A staggered
                                # taper stops the lining appearing as a blunt hem.
                                tip = xyz[-4:].copy()
                                tip[-2:] += (tip[-2:].mean(axis=1,keepdims=True)-tip[-2:])*np.array([.15,.84])[:,None,None]
                                strip.add(tip,.256+.238*u,np.array([.19,.43,.71,.984])[:,None],
                                          chain,reverse=side<0)
                                xyz,vv = xyz[:-3],vv[:-3]
                                if front and (i==0 or (forward and side>0)):
                                    # Open the leading edge of the sweep.
                                    # The cap, under-ear bank and inner cards
                                    # already close the scalp behind it.
                                    uv = .256+.238*u
                        strip.add(xyz,uv,vv,chain,reverse=side<0)
        return strip.mesh(hair=True)
