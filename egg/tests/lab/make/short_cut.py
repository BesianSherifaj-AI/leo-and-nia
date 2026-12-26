from groom_core import np, rad, sin, cos, PI, ease, polar, Strips


class ShortCut:
    def short(self, far):
        strip = Strips(self.center)
        self.cap(strip, False, far)
        rng = np.random.default_rng(375)
        rand = rng.uniform

        # Comb down and back above the ears. Keep the dense layer well inside
        # the fade, then break up the transition with finer, shorter tips.
        if not far:
            for fine in [False, True]:
                for side in [-1, 1]:
                    for t in np.linspace(49, 181, 24) + rand(-2, 2, 24):
                        u = np.array([[0., 1.]])
                        v = np.linspace(0, 1, 5)[:, None]
                        end = self.edge(min(t, 180)*side, False)
                        end -= rand(6, 13) if fine else rand(18, 28)
                        width = rand(5, 9) if fine else rand(8, 13)
                        width *= .54+.46*ease(v/.36)
                        sweep = rand(8, 18)*ease((180-t)/40)*ease((t-45)/27)
                        a = side*(t-sweep*(1-v)**1.3 + (u-.5)*width*(1-.66*v**2))
                        b = end - (1-v)*rand(18, 31) - 2*sin(PI*v)
                        d = polar(a, b)
                        h = self.height(d, False)
                        lift = h*(.75+.37*sin(PI*v)-.51*v*v)+rand(.8, 2)*sin(PI*v)
                        lift -= 1.4*(1-v)**4
                        panel = 2 if fine else 1
                        strip.add(self.point(d, lift), panel*.25+.006+.238*u, .005+.99*v)

        def crest(x, y, detail=0):
            # Longitude across the cut, pitch from the forehead to the nape.
            # Keep locks within a few mm of a single continuous underlayer.
            x, y = np.broadcast_arrays(x, y)
            d = np.stack([sin(x), cos(x)*cos(y), cos(x)*sin(y)], axis=-1)
            mask = ease((rad(51)-abs(x))/rad(30))*ease((rad(57)-abs(y-rad(5)))/rad(40))
            lift = self.height(d, False) - 5 + (13 - 3*sin(3*x) + 2*sin(8*x+y))*mask
            lift += detail*(.26+.74*mask)
            lift -= 8*ease((y-rad(39))/rad(19))
            return self.point(d, lift)

        # Join the crest along the whole sweep, burying its perimeter in the
        # cap. This also preserves the profile with only 130 far triangles.
        cols, rows = (13, 5) if far else (24, 10)
        u = np.linspace(0, 1, cols+1)[None, :]
        v = np.linspace(0, 1, rows+1)[:, None]
        x = rad((u-.5)*104 + (10*sin(PI*v)-6)*sin(PI*u))
        y = rad(57 - 111*v)
        xyz = crest(x, y)
        for start in range(0, cols, 6):
            count = min(6, cols-start)
            strip.add(xyz[:, start:start+count+1], .005+.24*np.arange(count+1)[None,:]/6,
                      .008+.71*v)

        # Stagger the leading edge, crown and back. Narrow the outer half of
        # each lock in geometry as well as in the atlas, including its twist.
        if not far:
            for count, panel, segments, pitch, length in [
                    (26, 2, 6, 57, 40), (26, 2, 6, 35, 40),
                    (22, 1, 6, 5, 44), (22, 3, 5, 37, 41)]:
                u = np.array([[0., 1.]])
                v = np.linspace(0, 1, segments+1)[:, None]
                for t in np.linspace(-43, 40, count)+rand(-1.3, 1.3, count):
                    outer = ease((abs(t)-18)/26)
                    sweep = rand(12, 22)*(1-outer) + np.sign(t)*outer*rand(1, 6)
                    wave = rand(-3, 4) + 2*sin(rad(9*t))
                    width = rand(5, 10) if panel != 3 else rand(2, 6)
                    width *= 1-.83*ease((v-.25)/.77)
                    x = rad(t + v*sweep + wave*sin(PI*v) + width*(u-.5))
                    travel = length + rand(-8, 7)
                    y = rad(pitch+rand(-4, 3) - travel*v + width*(u-.5)*rand(-.32, .32))
                    rise = rand(4, 7) if panel != 3 else rand(5.3, 8.3)
                    h = -2.6 + rise*sin(PI*v*.86) + rand(-1, 3)*v**3
                    strip.add(crest(x, y, h), panel*.25+.005+u*.24, .004+.99*v)
        return strip.mesh(hair=True)
