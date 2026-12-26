from groom_core import np, rad, sin, cos, PI, ease, polar, Strips, unit


class ShortCut:
    def _nape(self, mesh, far):
        """Seat both the lining and the tips on the moving back of the neck."""
        p = (mesh['p']-self.center)*1000-self.pivot
        ids = np.flatnonzero((p[:,2] < -16) & (p[:,1] < 7))
        skin = (self.head['p']-self.center)*1000-self.pivot
        faces = self.head['t']
        tri = skin[faces]
        faces = faces[(tri[:,:,2].min(1)<-15) & (tri[:,:,1].min(1)<8) &
                      (abs(np.linalg.det(tri))>1.e-6)]
        # Radial barycentrics on the fitted head. Transfer the actual neck
        # and spine influences so nodding cannot push skin through the fade.
        inv = np.linalg.inv(skin[faces])
        d = unit(p[ids])
        coeff = np.einsum('ij,kjl->ikl',d,inv)
        depth = np.where((coeff>=-1.e-9).all(2), coeff.sum(2), np.inf)
        hit = depth.argmin(1)
        i = np.arange(len(ids)), hit
        r = 1/depth[i]
        blend = ease((-16-p[ids,2])/20)*ease((7-p[ids,1])/26)*(r>0)
        # Far head simplification can span the hollow behind the ear.
        gap = (4.9 if far else 1.7) + 1.9*ease((p[ids,1]+70)/38)
        clearance = r + gap - np.linalg.norm(p[ids],axis=1)
        mesh['p'][ids] += d*(blend*np.maximum(0,clearance)*.001)[:,None]
        bary = coeff[i]*r[:,None]
        for key in ('neck_01','spine_03'):
            w = np.zeros(len(p))
            w[ids] = (self.head['w'][key][faces[hit]]*bary).sum(1)*blend
            mesh['w'][key] = w
            mesh['w']['head'] -= w
        return mesh

    def short(self, far):
        strip = Strips(self.center)
        self.cap(strip, False, far)
        if far:
            return self._nape(strip.mesh(hair=True), True)
        rand = np.random.default_rng(375).uniform

        # Roll the upper layer toward the back of each ear. Break up the
        # lower two rows with short diagonals that cross over the occiput.
        u = np.array([[0., 1.]])
        v = np.linspace(0, 1, 6)[:,None]
        for row, panel in enumerate((1,2,2)):
            for side in [-1, 1]:
                for t in np.linspace(47, 181, 16) + rand(-2.8, 2.8, 16):
                    rear = ease((t-92)/42)
                    edge = self.edge(min(t,180)*side, False)
                    end = edge*(.55+.175*row) + rand(-5, 5)
                    travel = rand(26, 42) + 7*rear
                    width = rand(8, 15)*(1-.69*ease((v-.26)/.76))
                    sweep = rand(12,26)*(1-.64*rear) + rear*side*11*sin(rad(t*4))
                    wave = rand(-6,6) + 5*sin(rad(t*6))
                    a = side*(t-sweep*(1-v) + wave*sin(PI*v) + (u-.5)*width)
                    b = end - (1-v)*travel + (u-.5)*rand(-6,6)
                    d = polar(a, b)
                    h = self.height(d, False)*(.02+.98*ease((1-b/self.edge(a,False))/.40))
                    lift = h - 2.4*(1-v)**3 + rand(2.4,6.8)*sin(PI*v*.86)
                    lift -= 2.8*v*v*ease((.21-d[...,1])/.28)*(1-rear)
                    strip.add(self.point(d,lift), panel*.25+.005+.24*u, .005+.99*v)

        # Two layers combed over the crown, followed by a forelock that
        # curls across the hairline and rejoins the opposite temple.
        v = np.linspace(0,1,7)[:,None]
        for count, panel, pitch, length in [(22,2,33,47), (20,2,3,46)]:
            for t in np.linspace(-48,43,count)+rand(-2,2,count):
                outer = ease((abs(t)-12)/35)
                sweep = rand(15,32)*(1-outer) + np.sign(t)*outer*rand(2,15)
                wave = rand(-4,4) + 5.1*sin(rad(8*t))
                width = rand(6.5,12)*(1-.68*ease((v-.25)/.78))
                x = rad(t + v*sweep + wave*sin(PI*v) + width*(u-.5))
                travel = length + rand(-8, 8)
                y = rad(pitch+rand(-4,4) - travel*v + width*(u-.5)*rand(-.42,.42))
                d = np.stack([sin(x), cos(x)*cos(y), cos(x)*sin(y)], axis=-1)
                lift = self.height(d,False) - 6*(1-v)**2
                rise = rand(4.3,8.7) + (u-.5)*rand(-3,3)
                lift += (rise-5.3*outer)*sin(PI*v*.93)
                strip.add(self.point(d,lift),panel*.25+.005+u*.24,.004+.99*v)

        self._forelock(strip,rand)
        return self._nape(strip.mesh(hair=True), False)

    def _forelock(self, strip, rand):
        # Each guide is a cubic B-spline in eye-relative mm. Fit the frontal
        # depth and crown to this head. Avoid projecting the whole wave onto
        # the skull, which puts a kink into every turn over the temple.
        guides = [
            (9, [(29,61,-4),(26,103,3),(-1,101,23),(-32,62,18),(-57,70,-6),(-75,94,-51)]),
            (8, [(43,69,-25),(32,111,-9),(0,122,6),(-35,91,14),(-63,86,-21),(-64,106,-69)]),
            (7, [(-53,78,-25),(-52,115,-29),(-6,136,-32),(29,116,-40),(26,93,-60),(12,86,-87)]),
            (6, [(21,61,-1),(41,93,0),(61,99,-26),(77,76,-46),(80,54,-86),(74,62,-113)]),
            (5, [(-22,85,3),(-28,110,6),(-48,106,-8),(-72,79,-22),(-82,64,-68),(-75,49,-96)]),
            (5, [(20,65,4),(9,92,20),(-9,65,23),(-35,56,15),(-53,61,-7),(-58,79,-32)])]
        fit = self.point(polar(0,47),0) - [0,83,.3]
        v = np.linspace(0,1,11)[:,None]
        u = np.array([[0.,1.]])
        step = np.minimum((5*v).astype(int),4)
        f = 5*v-step
        basis = np.concatenate([(1-f)**3, 4-6*f*f+3*f**3,
                                1+3*f+3*f*f-3*f**3, f**3],axis=1)/6
        for count,points in guides:
            for i,level in enumerate(np.linspace(-1,1,count)):
                panel = 3 if i in (0,count-1) else 1 if i%3==1 else 2
                path = np.array(points,float) + fit + rand(-4,4,(6,3))
                path[:,1] += level*6.3
                path[:,2] += 2.3*sin(level*PI)
                controls = np.vstack((path[0],path,path[-1]))
                center = np.einsum('ij,ijk->ik',basis,controls[step+np.arange(4)])
                normal = unit(center-self.pivot)
                tangent = unit(np.gradient(center,axis=0))
                across = unit(np.cross(normal,tangent))
                across = unit(across + normal*rand(-.35,.35))
                width = rand(1.2,3.2) if panel==3 else rand(5.3,9.1)
                taper = (.55+.45*ease(v/.31))*(1-.92*ease((v-.43)/.57))
                xyz = center[:,None,:] + (width*taper*(u-.5))[...,None]*across[:,None,:]
                strip.add(xyz,panel*.25+.005+u*.24,.004+.99*v)
