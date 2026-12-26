from groom_core import np, rad, sin, PI, ease, polar


class Hairline:
    @staticmethod
    def edge(t, long):
        a = np.abs(t)
        # Low widow's peak, temple recess, sideburn, ear arch and nape.
        v = np.interp(a, [0, 8, 17, 26, 32, 39, 47, 54, 59, 65, 74, 87, 96, 103, 114, 131, 180],
                      [58, 57, 56, 56, 58, 66, 73, 84, 102, 97, 87, 85, 87, 107, 121, 132, 134])
        temples = np.exp(-((a-32)/11)**2)
        # Merge the forehead curve into the sideburns. Keep the recess
        # shallower on the long cut.
        front = ease((54-a)/(35 if long else 31))
        curve = (9.34 if long else 9.4) + .45*sin(rad(t*21+13)) + .28*sin(rad(t*31-25))
        # A slightly off-centre peak and an open, rounded corner on one side.
        curve += (1.65 if long else 1.3)*np.exp(-((t+7)/8.5)**2)
        curve -= (1.1 if long else 2.4)*np.exp(-((t-23)/9)**2)
        edge = v + front*curve + .55*sin(rad(t*9)) + .22*sin(rad(t*17))
        if long:
            return edge + 2.65 + 2.55*temples - 4.25*ease((40-a)/35)
        # Fit the rounded occiput down to the nape, above the collar.
        nape = ease((a-107)/38)*(6.3+1.5*sin(rad(9*t-90)))
        return edge - 1.3 - 4.55*temples + nape - 2.5*ease((38-a)/25)

    @staticmethod
    def height(d, long):
        x, y, z = np.moveaxis(d, -1, 0)
        if long:
            return 3+3*ease(y)-.85*np.exp(-((x-.10)/.21)**2)*ease(y*2)
        # One continuous volume, from the low taper to the high wave. The
        # varying ridge follows the cut as the locks roll over the forehead.
        top = ease((y-.33)/.56)
        bulk = 3.1 + 11.2*ease((y+.26)/.95)
        crest = 6.1 + 8.8*ease((z+.35)/.96) - 4.9*x
        crest += 5.8*ease((z-.18)/.49)*ease((.74-abs(x))/.44)
        valley = 6.8*np.exp(-((x-.35+.10*z)/.18)**2)*ease((z+.36)/.64)
        wave = 1.7*sin(16*x+5*z) + .9*sin(24*z-9*x)
        return bulk + (crest-valley+wave)*top

    def _contact(self, xyz, d, a, weight, clearance):
        # The guide can stray several mm either side of the actual forehead.
        # Intersect radial rays with the face, blending back to the guide at
        # the temples so the fade clears the ears.
        weight = weight*ease((52-abs(a))/18)
        active = weight > 0
        if not hasattr(self, '_forehead'):
            p = (self.head['p']-self.center)*1000-self.pivot
            f = p[self.head['t']]
            f = f[(f[:,:,1].max(axis=1)>4) & (f[:,:,2].max(axis=1)>32)]
            self._forehead = np.linalg.inv(f[abs(np.linalg.det(f))>1e-6])
        # Ray times inverse triangle gives barycentric weights divided by
        # distance. The smallest positive sum is the outer skin surface.
        coeff = np.einsum('ij,kjl->ikl', d[active], self._forehead)
        inv = np.where((coeff >= -1e-10).all(axis=2), coeff.sum(axis=2), np.inf)
        radius = 1/inv.min(axis=1)
        offset = radius + np.broadcast_to(clearance, weight.shape)[active]
        delta = offset - np.linalg.norm(xyz[active]-self.pivot, axis=1)
        xyz[active] += d[active]*(np.where(radius>0, delta, 0)*weight[active])[:,None]
        return xyz

    def cap(self, strip, long, far):
        count = (24 if long else 36) if far else (66 if long else 78)
        rows = [0, .29, .57, .80, .94, 1.033] if far else [0,.14,.28,.41,.54,.66,.78,.88,.944,.988,1.033]
        t = np.linspace(-180, 180, count+1)[None, :]
        v = np.array(rows)[:, None]
        follow = (np.tanh((t-8)/12)*7*ease((1.02-v)/.19) if long
                  else 18*sin((1-v)*PI*.92)*ease((84-abs(t))/59))
        a = t+follow*ease((90-abs(t))/37)
        if not long:
            # Combed diagonally down the back. Keep both sector seams closed.
            a += (8*sin(8*v+.8*sin(rad(t*5)))+9*(v-.55))*ease((abs(t)-82)/40)*ease((180-abs(t))/28)
        d = polar(a, v*self.edge(a, long))
        lift = self.height(d, long)*(.02+.98*ease((1-v)/(.32 if long else .40))) + .85 - .52*ease((v-.99)/.035)
        lift -= 1.12*ease((abs(a)-28)/17)*ease((71-abs(a))/17)*ease((v-.85)/.14)
        if not long:
            lift -= 3*ease((d[...,2]+.1)/.57)*ease((1-v)/.25)
        xyz = self._contact(self.point(d, lift), d, a, ease((v-.79)/.14),
                            (1.2 if far else .43)+1.65*ease((1.02-v)/.15))
        # Stretch the fine, translucent end of the undercoat over the temples.
        # Measure the fade by column to avoid a seam at a UV sector boundary.
        tex = np.interp(v,[0,.88,.944,.988,1.033],[.012,.625,.753,.88,.995])
        side = ease((abs(t)-30)/25)*ease((127-abs(t))/25)
        if not long:
            tex = tex + side*(np.interp(v,[0,.78,.88,.944,.988,1.033],
                                         [.012,.721,.814,.863,.929,.995])-tex)
        tex = np.broadcast_to(tex, a.shape)
        for start in range(0, count, count//6):
            sector = slice(start, start+count//6+1)
            strip.add(xyz[:, sector], np.linspace(.006, .242, count//6+1)[None, :], tex[:, sector])
        # Each UV sector needs its own crown vertex. Skip the collapsed fan triangle.
        strip.tri = [(a,b,c) for a,b,c in strip.tri if np.linalg.norm(strip.xyz[c]-strip.xyz[a])>1e-5]
        if far:
            return
        # Comb fine tapered strands out of the edge in close pairs and singles.
        rng = np.random.default_rng(14759)
        t = (np.linspace(-62, 62, 64)+rng.uniform(-.94,.94,64))[:,None,None]
        u = np.array([0., 1.])
        v = np.array([0., .36, .74, 1.])[:,None]
        def varied(lo, hi):
            return rng.uniform(lo, hi, t.shape)
        width = varied(.092,.27)*(1-.84*v)
        sweep = np.tanh((8-t)/10) if long else np.tanh((t+27)/18)
        a = t+(u-.5)*width + (1-v)**1.5*varied(2.5,10)*sweep + sin(v*PI)*varied(-1.6,1.6)
        d = polar(a, self.edge(a,long)-varied(2.5,5)*(1-v)+varied(.8,3.1)*v)
        h = 1.72*(1-v)**1.4 + .38 + varied(.21,1.25)*sin(PI*v)
        xyz = self._contact(self.point(d,h), d, a, 1, h)
        for i, strand in enumerate(xyz):
            strip.add(strand, .032+.019*(i%10)+.004*u, .753+.15*v)
