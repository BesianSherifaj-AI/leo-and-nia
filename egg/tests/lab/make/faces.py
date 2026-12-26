"""Rest anatomy and relative expression shapes for the two dressed MPFB drafts.

The two heads share the same index buffer. Each row below follows a continuous
quad ring in the source mesh. Preserve the order through this stage and split
or subdivide only afterwards so that lip and eyelid corrections stay attached.
"""
import numpy as np


# Lids: margin, two inner rings, then six outer rings to the crease.
# Lips: from the oral lining across the wet line to the surrounding skin.
LID_L = np.array([
    [2335,2334,2340,2343,2346,2349,2352,2355,2358,2361,3812,2364,2367,2370,2375,2378,2381,2384,3814,2387,2406,2403,2400,2397,2436,2394,2391,2388],
    [4491,4492,4497,4496,4495,4494,4493,4516,4515,4514,4518,4505,4513,4512,4511,4509,4507,4506,4517,4501,4500,4499,4504,4502,4503,4508,4510,4498],
    [3336,3335,3337,3338,3339,3340,3341,3342,3343,3344,3835,3345,3346,3347,3348,3349,3350,3351,3836,3352,3359,3358,3357,3356,3360,3355,3354,3353],
    [3734,3735,3736,3737,3738,3739,3740,3741,3742,3743,3863,3744,3745,3746,3747,3748,3749,3750,3864,3751,3758,3757,3756,3755,3759,3754,3753,3752],
    [2337,2336,2341,2344,2347,2350,2353,2356,2359,2362,3811,2365,2368,2371,2374,2377,2380,2383,3813,2386,2407,2404,2401,2398,2434,2395,2392,2389],
    [2339,2338,2342,2345,2348,2351,2354,2357,2360,2363,3810,2366,2369,2372,2373,2376,2379,2382,3815,2385,2408,2405,2402,2399,2435,2396,2393,2390],
    [3784,3783,3763,3785,3764,3765,3766,3767,3768,3770,3865,3769,3777,3772,3771,3773,3774,3776,3866,3775,3760,3779,3781,3780,3778,3762,3761,3782],
    [2424,2423,2425,2426,2416,2417,2418,2419,2420,2421,3817,2422,2409,2410,2411,2412,2413,2414,3816,2415,2433,2432,2431,2430,2437,2429,2428,2427],
    [2480,2479,2481,2482,2472,2473,2474,2475,2476,2477,3819,2478,2465,2466,2467,2468,2469,2470,3818,2471,2441,2440,2439,2438,2442,2485,2484,2483],
])
LID_R = np.array([
    [1,0,6,9,12,15,18,21,24,27,1603,30,33,36,41,44,47,50,1605,53,72,69,66,63,102,60,57,54],
    [2306,2307,2312,2311,2310,2309,2308,2331,2330,2329,2333,2320,2328,2327,2326,2324,2322,2321,2332,2316,2315,2314,2319,2317,2318,2323,2325,2313],
    [1123,1122,1124,1125,1126,1127,1128,1129,1130,1131,1626,1132,1133,1134,1135,1136,1137,1138,1627,1139,1146,1145,1144,1143,1147,1142,1141,1140],
    [1522,1523,1524,1525,1526,1527,1528,1529,1530,1531,1654,1532,1533,1534,1535,1536,1537,1538,1655,1539,1546,1545,1544,1543,1547,1542,1541,1540],
    [3,2,7,10,13,16,19,22,25,28,1602,31,34,37,40,43,46,49,1604,52,73,70,67,64,100,61,58,55],
    [5,4,8,11,14,17,20,23,26,29,1601,32,35,38,39,42,45,48,1606,51,74,71,68,65,101,62,59,56],
    [1572,1571,1551,1573,1552,1553,1554,1555,1556,1558,1656,1557,1565,1560,1559,1561,1562,1564,1657,1563,1548,1567,1569,1568,1566,1550,1549,1570],
    [90,89,91,92,82,83,84,85,86,87,1608,88,75,76,77,78,79,80,1607,81,99,98,97,96,103,95,94,93],
    [152,151,153,154,144,145,146,147,148,149,1610,150,137,138,139,140,141,142,1609,143,107,106,105,104,108,157,156,155],
])
LIP = np.array([
    [520,521,522,514,515,1890,516,421,420,436,1502,434,435,1476,445,446,519,518,517,523,2814,2815,2816,2756,2755,3689,2745,2744,3715,2746,2730,2731,2813,4084,2812,2811,2818,2817],
    [474,473,472,471,470,1892,469,419,418,433,1503,431,432,1475,444,437,475,481,487,493,2792,2786,2780,2747,2754,3688,2742,2741,3716,2743,2728,2729,2775,4086,2776,2777,2778,2779],
    [468,465,462,459,453,1882,449,417,416,430,1504,428,429,1474,443,438,476,482,488,494,2793,2787,2781,2748,2753,3687,2739,2738,3717,2740,2726,2727,2759,4076,2763,2768,2771,2774],
    [509,508,507,506,505,1891,504,497,498,499,1505,500,501,1473,503,502,510,511,512,513,2810,2809,2808,2801,2802,3686,2800,2799,3718,2798,2797,2796,2803,4085,2804,2805,2806,2807],
    [467,464,461,458,452,1881,448,415,414,427,1506,425,426,1472,442,439,477,483,489,495,2794,2788,2782,2749,2752,3685,2736,2735,3719,2737,2724,2725,2758,4075,2762,2767,2770,2773],
    [466,463,460,457,451,1880,447,413,412,424,1507,422,423,1471,441,440,478,484,490,496,2795,2789,2783,2750,2751,3684,2733,2732,3720,2734,2722,2723,2757,4074,2761,2766,2769,2772],
    [455,454,450,456,409,1883,410,411,408,407,1508,402,403,1470,404,405,406,480,486,492,2791,2785,2716,2715,2714,3683,2713,2712,3721,2717,2718,2721,2720,4077,2719,2765,2760,2764],
    [362,357,356,355,1863,1894,1869,375,363,368,1868,369,361,1867,373,371,370,1864,1865,1866,4061,4060,2680,2681,2683,4062,2672,2679,4063,2678,2673,2685,4064,4088,4059,2666,2667,2668],
    [1871,1872,1873,1874,1875,1893,1870,374,377,378,1509,379,380,1469,399,400,401,479,485,491,2790,2784,2711,2710,2709,3682,2690,2689,3722,2688,2687,2684,4065,4087,4069,4068,4067,4066],
])


def _fade(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0., 1.)
    return t*t*(3-2*t)


def _gauss(x, c, r):
    return np.exp(-.5*((x-c)/r)**2)


def masks(head):
    """Per-vertex masks before subdivision, including the entire oral lining."""
    count = len(head['p'])
    lip, eyelid, oral = np.zeros((3, count))
    lip[LIP] = np.array([.55, .94, 1, 1, 1, .94, .77, .39, .07])[:, None]
    for rings in (LID_L, LID_R):
        eyelid[rings] = np.array([1, .93, .55, .9, .62, .33, .17, .08, 0])[:, None]
    # UV islands are split along the mucocutaneous junction.
    inside = np.zeros(count, bool)
    inside[[550, 551, 557, 558, 609, 644]] = True
    stop = np.zeros(count, bool)
    stop[LIP[1]] = True
    tri = head['t']
    while True:
        total = inside.sum()
        inside[tri[inside[tri].any(axis=1)].ravel()] = True
        inside[stop] = False
        if total == inside.sum():
            break
    oral[inside] = 1.
    oral[LIP[0]] = .90
    oral[LIP[1]] = .42
    return dict(lip=lip, lids=eyelid, cavity=oral)


def _portrait(p, tri, leo, lining):
    """Local coordinates in mm, origin halfway between the corneal apices."""
    x, y, z = p.T.copy()
    a = abs(x)
    side = np.tanh(x/16)
    def brush(u, v, w, sx, sy, sz):
        return _gauss(a, u, sx) * _gauss(y, v, sy) * _gauss(z, w, sz)
    jaw = brush(51, -76, -31, 18, 22, 34)
    chin = brush(0, -98 if leo else -92, 3, 24, 16, 19)
    temple = brush(60, 14, -30, 14, 22, 32)
    malar = brush(42, -24, -7, 18, 15, 22)
    buccal = brush(47, -54, -8, 15, 16, 25)
    brow = brush(29, 17, 4, 19, 8, 15)
    orbit = brush(33, -11, -2, 16, 6, 12)
    bridge = brush(3, -15, 16, 8, 17, 15)
    tip = brush(0, -38 if leo else -31, 29, 9, 8, 8)
    ala = brush(14, -41 if leo else -36, 15, 6, 6, 9)
    ear = brush(79, -21, -87, 11, 30, 25)
    # Anchor the mouth at its own wet line. Nia has a shorter philtrum.
    my = p[474, 1] - .7
    lips = brush(0, my, 12, 21, 10, 14)
    corner = brush(23, my, 2, 11, 8, 14)
    ridge = brush(4.5, my+11, 16, 2, 4, 6)
    mass = 1 - .88*lining
    p[:, 0] += mass * (side*((-1.75 if leo else -3.2)*jaw
                          + (1.15 if leo else 1.5)*malar - .85*temple
                          + (.65 if leo else -.55)*buccal + (1.4 if leo else 1.2)*corner
                          + (.42 if leo else -.65)*ala - (2 if leo else 3.5)*ear)
                        + (.95 if leo else -.72)*chin
                        + (.78 if leo else -.58)*tip + .32*bridge + .34*lips)
    p[:, 1] += mass * ((1.0 if leo else 1.7)*malar + (.55 if leo else -.75)*side*brow
                        + (3.55 if leo else 1.3)*tip + (1.3 if leo else -.6)*ala + .42*side*jaw
                        + ((2.75 if leo else 3.1)+(.38 if leo else -.48)*side)*corner
                        + (.35 if leo else -.22)*side*lips - .8*ear)
    p[:, 2] += mass * ((2.85 if leo else 2.25)*chin + .85*jaw + (2.4 if leo else 2.45)*malar
                        + (1.45 if leo else -.22)*buccal + (1.7 if leo else .23)*brow
                        - (.95 if leo else .47)*orbit + (.15 if leo else -.8)*bridge
                        + (-.32 if leo else -1.0)*tip + .55*ala + .65*ridge
                        + (.18 if leo else -.4)*lips + .37*side*malar + 1.3*ear)
    # Model the alar notch and the shadows below the lip and zygomatic arch.
    nostril = brush(8.2, -42 if leo else -35.6, 15.5 if leo else 19, 2.25, 3.2, 4)
    p[:, 1] += (.93 if leo else .38)*nostril
    p[:, 2] -= (2.15 if leo else .62)*nostril
    p[:, 2] -= mass * (1.38*brush(0, my-15, 7, 14, 3.85, 9)
                       + .72*brush(17, my+22, 11, 4.2, 6, 9))
    if leo:
        p[:, 1] += 1.75*brush(2, -47, 16, 12, 8, 10)
        p[:, 0] += .56*brush(2, -22, 18, 7, 12, 12)
        p[:, 2] -= .65*brush(1, -30, 27, 7, 7, 9)
    # Compress the vermilion towards the seam. Round out the central lower
    # lip so a broad smile retains a smooth arc, even at full influence.
    p[:, 1] -= (y-my)*(.114 if leo else .074)*lips
    p[:, 1] += (.24 if leo else .14)*brush(0, my-9, 12, 5, 4, 7)
    # Round the lower lip roll and keep the Cupid's bow defined.
    for n, amount in enumerate((0, .15, .4, .86, 1, .82, .38, .05, 0)):
        k = LIP[n, 13:26]
        p[k, 2] += amount * (1.15 if leo else 1.55) * _gauss(p[k, 0], 0, 16)
    p[LIP[5:8, 0], 1] -= .35
    # Contact is a shared curved seam, with a recessed layer of overlap.
    for n, blend in enumerate((1, 1, .36, .08)):
        k = LIP[n]
        u = x[k]/(22.6 if leo else 22.1)
        # The central tubercle dips between the two lateral lobes. A slight
        # rise towards the corners remains independent of the smile shapes.
        ay = my + (.49 if leo else .64)*np.sin(np.pi*abs(u))**2
        ay += (.62 if leo else 1.32)*u*u + (.08 if leo else -.14)*u
        contact = _fade(abs(u), 1.03, .82)
        upper = (np.minimum(np.arange(38), 38-np.arange(38)) <= 11)
        overlap = .44 if n == 0 else (.15 if leo else .23)
        target = ay + np.where(upper, -overlap, overlap)
        if n > 1:
            target += np.where(upper, 1.35, -1.2)
        p[k, 1] += blend*contact*(target - p[k, 1])
    if leo:
        p[:, 1] += 6.05 * _fade(y, -37, -112) * _fade(z, -92, -25)
        p[:, 0] += side*(1.6*brush(25, -99, -8, 11, 13, 18)
                          + 1.15*brush(48, -50, -28, 14, 20, 26))
        p[:, 2] += 1.85*brush(34, -57, -5, 9, 18, 18)
    # Smooth the change in curvature from cheek to jaw without averaging
    # lips, eyelids, the ears, or the UV boundaries across the skull.
    envelope = (_fade(a, 24, 43)*_fade(y, -7, -29)
                + _fade(y, my-10, my-21)*_fade(a, 43, 24))
    envelope *= _fade(z, -80, -36)*_fade(y, -134, -108)*(1-lining)
    _, ids, weld = np.unique(p.round(5), axis=0, return_index=True, return_inverse=True)
    welded = weld[tri]
    i, j = np.unique(np.sort(welded[:, [[0,1],[1,2],[2,0]]].reshape(-1, 2), axis=1), axis=0).T
    left, right = np.concatenate([i, j]), np.concatenate([j, i])
    # Inverse edge lengths keep the low-density outer jaw from collapsing.
    w = 1/np.maximum(.5, np.linalg.norm(p[ids[left]]-p[ids[right]], axis=1))
    total = np.maximum(1e-9, np.bincount(left, w, minlength=len(ids)))
    initial = p.copy()
    for _ in range(5):
        avg = np.stack([np.bincount(left, w*f[right], minlength=len(ids))/total for f in p[ids].T], 1)[weld]
        p += .38*envelope[:, None]*(avg-p)
    offset = p-initial
    p[:] = initial + offset*np.minimum(1., 2.4/np.maximum(.1, np.linalg.norm(offset, axis=1)))[:, None]


def _balance(p, leo, lining):
    """Final silhouette and small asymmetries. Keep the scalp and throat fixed."""
    x, y, z = p.T.copy()
    a, side = abs(x), np.tanh(x/15)
    front = _fade(z, -70, -25)*_fade(y, -129, -99)
    skin = front*(1-lining)*_fade(y, 50, 25)
    def brush(u, v, sx, sy):
        return _gauss(a, u, sx)*_gauss(y, v, sy)
    my = p[474, 1]
    # Give the cheek and the jaw different radii. The cheekbone is highest
    # at the outside of the orbit, the masseter broadens further back.
    lateral = _fade(z, -84, -44)*_fade(y, -102, -75)*_fade(y, 28, 6)
    cheek = brush(42, -29 if leo else -23, 16, 15)
    cheek_pad = brush(30, -44, 13, 14)
    mandible = brush(43, -76, 16, 20)
    if leo:
        p[:, 0] += side*lateral*(4.26*brush(62, -24, 15, 23)
                                 + 6.95*brush(53, -76, 14, 13))
        p[:, 0] += skin*side*(5.36*brush(24, -93, 14, 13) + 1.38*cheek)
        p[:, 1] += front*(4.8*_fade(y, -36, -107)+.58*side*cheek)
        # Extend the chin pad and mandibular angle together, easing into the throat.
        p[:, 1] -= skin*(3.65*brush(13, -99, 21, 11) + 2.15*mandible)
        p[:, 2] += skin*(1.8*cheek_pad + 1.4*mandible + 4.1*brush(8, -97, 18, 11)
                        - .75*brush(32, -9, 16, 5))
    else:
        p[:, 0] += skin*side*(.42*cheek_pad + .84*cheek - 2.45*mandible)
        p[:, 0] -= lateral*side*(1.64*brush(54, -64, 12, 20)
                                  + 1.85*brush(64, -22, 12, 32))
        p[:, 1] += front*(1.15*_fade(y, -43, -98)-.55*side*cheek_pad)
        p[:, 1] += skin*1.55*cheek*_fade(y, -8, -20)
        p[:, 2] += skin*(.95*cheek_pad + 1.98*cheek + .8*mandible
                         + .72*brush(0, -90, 15, 10))
    # Bring the brow pad towards the socket and avoid a sharp transition to
    # the inner corner. The skin over the upper lid remains soft at rest.
    brow = brush(31, 15, 18, 7)
    p[:, 1] -= skin*((1.35 if leo else .85)*brow + .27*side*brush(38, 18, 12, 7))
    p[:, 2] += skin*(.75*brow + .62*brush(19, -13, 8, 9) - .38*brush(28, 7.5, 14, 3))
    # The alar wings turn into the cheek. Lower Nia's tip a little and give
    # Leo a gentler break at the bridge and a less prominent columella.
    nose = skin*_fade(z, 6, 17)
    tip = brush(1, -35 if leo else -31, 8.6, 7.4)
    ala = brush(13.5, -40 if leo else -35, 5.3, 6)
    p[:, 0] += nose*(-side*((.92 if leo else 1.45)*ala + .45*tip)
                      + (.23 if leo else -.27)*brush(2, -22, 8, 11))
    p[:, 1] += nose*((-.42 if leo else -2.1)*tip - (.18 if leo else .8)*ala)
    p[:, 2] += nose*((-.72 if leo else -1.5)*tip - .55*ala
                      - (.8 if leo else .4)*brush(0, -17, 6, 10))
    if not leo:
        # Narrow the dorsal sidewalls and tip without pinching the nostril rims.
        wall = _fade(z, 2, 10)*skin*np.tanh(x/6)
        p[:, 0] -= wall*(1.60*brush(6, -17, 6, 12)
                          + 1.56*brush(8, -31, 8, 6) + .98*brush(15, -37, 6, 6))
        p[:, 2] -= nose*(1.84*brush(9, -19, 5, 13) + .48*tip)
        p[:, 1] -= nose*1.28*brush(4, -32, 10, 8)
    # Move both sides of the wet line together. Locally stronger upper roll
    # and lower central fullness keep the lips distinct during speech.
    mouth = _gauss(y, my, 10)*_fade(z, -12, 3)*_fade(a, 36, 23)
    cupid = _gauss(a, 5.8, 3.45)
    corner = _gauss(a, 23, 6.5)
    p[:, 1] += mouth*(.28*cupid - .12*_gauss(a, 0, 3.1)
                       + ((.15 if leo else 1.47) + (.32 if leo else -.33)*side)*corner)
    if not leo:
        # Blend the oral commissure into the cheek. Both rolls move together.
        p[:, 1] += skin*.95*brush(30, my+3, 10, 9)
        p[:, 2] += skin*(1.28*brush(32, -37, 14, 14)-.65*brush(24, my+1, 6, 4))
    p[:, 2] += mouth*((.65 if leo else .38)*cupid + .48*_gauss(a, 0, 10) + .21*corner)
    for row, f in enumerate((0, 0, .15, .42, .78, 1., .88, .54, .1)):
        upper = LIP[row, np.r_[0:11, 28:38]]
        lower = LIP[row, 13:26]
        p[upper, 1] += f*((2.03 if leo else 1.45)*_gauss(a[upper], 6, 7.6)
                          - .16*_gauss(a[upper], 0, 2.9)
                          - (1.35 if leo else 1.94)*_gauss(a[upper], 20, 4.8))
        p[lower, 1] -= f*(1.54 if leo else 1.59)*_gauss(a[lower], 7, 8.5)
        # Keep the two rolls aligned in profile without disturbing contact
        # or the inner lip against the incisors.
        p[upper, 2] -= f*(.63 if leo else 1.38)*_gauss(a[upper], 0, 12)
        p[lower, 2] += f*(1.33 if leo else 1.38)*_gauss(a[lower], 0, 14)
    if leo:
        # The taller upper lip leaves little space between the roll and
        # the philtrum. Open up the intervening ring to avoid a hard ridge.
        inner, edge, outer = LIP[6:9, np.r_[0:10, 29:38]]
        target = .63*p[inner]+.37*p[outer]
        p[edge] += .79*_fade(a[edge], 25, 13)[:, None]*(target-p[edge])
    # The change of plane below the zygoma continues through the buccal
    # fat pad. Keep the masseter on the side of the jaw, behind the mouth.
    pad = brush(39, -46, 17, 18)
    angle = brush(54, -72, 12, 18)
    chin = brush(0, -97, 24, 13)
    orbit = brush(23, 15, 21, 10)
    glabella = brush(3, 6, 12, 13)
    trough = brush(25, -12, 13, 7)
    if leo:
        p[:, 0] += side*skin*(.28*pad - 1.43*angle - .76*brush(30, -91, 13, 15))
        p[:, 1] += skin*(1.12*chin - .72*pad)
        p[:, 2] += skin*(1.61*chin + 1.52*trough - 1.07*orbit + .82*pad
                         + 1.57*brush(36, -60, 11, 13) - 2.13*brush(50, -49, 9, 11)
                         + 1.82*brush(46, -27, 14, 10))
        p[:, 2] -= nose*(.69*tip + .65*ala + .98*brush(9, -29, 4.5, 10))
    else:
        # Shorten the lower third from the chin, leaving the lip seal intact.
        # Round the outside contour without widening the mandibular angle.
        p[:, 0] += side*skin*(2.23*brush(41, -69, 14, 13)
                                - 1.47*brush(58, -20, 14, 17)
                                - .93*brush(56, -47, 12, 13)
                                - 1.21*brush(27, -94, 12, 10))
        p[:, 1] += skin*(1.26*chin + 1.12*brush(34, -88, 14, 13) - 1.25*cheek)
        p[:, 2] += skin*(1.4*pad - 1.35*cheek + 1.32*trough - 2.12*orbit
                         - 1.8*glabella + 2.47*chin)
        # Let the anterior cheek blend into the muscle surrounding the mouth.
        # The vermilion and the shared wet line keep their fitted contours.
        soft = brush(28, my+11, 10, 13)*_fade(a, 15, 26)*_fade(z, -27, -4)
        p[:, 2] += skin*1.39*soft
        p[:, 1] += skin*.57*soft
        p[:, 0] -= nose*np.tanh(x/5)*(.36*ala + .33*brush(6, -25, 6, 12))
        p[:, 1] += nose*(.51*tip - .44*ala)
        p[:, 2] -= nose*(1.82*brush(3, -15, 8, 11) + .57*ala + .88*tip)
        p[:, 2] += nose*1.15*brush(3, -31, 4.2, 4.7)
    # The high point of the cheek lies directly below the lateral iris.
    # Keep the malar pad separate from the upper lip and carry a shallow
    # oblique groove from the wing of the nose towards the mouth corner.
    midface = skin*_fade(y, -5, -15)*_fade(y, my+1, my+13)
    cushion = brush(33, -30 if leo else -27, 12.3, 12.5)
    fold = _gauss(a, 18-.43*(y+39), 3.7)*_gauss(y, -43, 11)
    p[:, 2] += midface*((2.83 if leo else 2.65)*cushion
                         - (1.35 if leo else .95)*fold
                         - (1.73 if leo else .96)*brush(45, -53, 9.5, 11))
    p[:, 2] += skin*(.74*brush(30, -7.7, 12, 1.8) - .47*brush(24, -12, 8, 2.8))
    # The commissures fade into a short turn where the two lips meet. Move
    # both lips together so a relaxed mouth stays closed in profile too.
    p[:, 0] += mouth*side*corner*(.10 if leo else -.62)
    p[:, 1] += mouth*((.94 if leo else .17)*corner + (.03 if leo else .39)*side*corner)
    if not leo:
        p[:, 1] -= 1.46*_gauss(y, my, 15)*_fade(z, -26, 2)*_fade(a, 41, 25)
    p[:, 2] -= mouth*(.44 if leo else .82)*_gauss(a, 0, 15)
    # Leave the shared neck edge and everything behind it exactly at rest.
    fixed = (y < -95) & (z < -45)
    p[fixed] = np.column_stack([x[fixed], y[fixed], z[fixed]])


def _lids(p, out, joints, center, radius, leo):
    for name, rows, bone, sign in (('Left', LID_L, 'eye_l', 1), ('Right', LID_R, 'eye_r', -1)):
        eye = np.asarray(joints[bone])*1000 - center
        old = p[rows].copy()
        edge = old[0]
        # Use the same inner and outer corners for both arcs.
        t = np.clip((edge[:, 0]-edge[22, 0]) / (edge[7, 0]-edge[22, 0]), 0., 1.)
        upper = (np.arange(28) <= 7) | (np.arange(28) >= 22)
        bow = np.sin(np.pi*t)**(.81 if leo else .77)
        def canthi(u):
            return (-1.86 if leo else -2.17) + (2.16 if leo else 3.15)*u
        base = canthi(t) + (.11 if leo else -.09)*sign*bow
        # Almond-shaped aperture. The highest point of the upper lid is
        # medial to the iris centre and the low point of the lower lid lateral.
        aperture = np.where(upper, (4.85 if leo else 5.44)*(1.30-.60*t),
                            -(4.32 if leo else 4.69)*(.77+.46*t))
        # Let the outside of the upper lid settle over the iris. This
        # softens the exposed sclera without changing the eye's pivot.
        aperture -= np.where(upper, (.41 if leo else .68)*_gauss(t, .76, .14), 0)
        aperture += np.where(upper, (.09 if leo else -.11)*sign, 0)*bow
        rim = base + bow*aperture
        # The outer fold should move less than the waterline.
        spread = np.array([1, 1, 1, .98, .93, .82, .7, .54, .36])[:, None]
        lid = old.copy()
        lid[:, :, 1] += spread * (rim-edge[:, 1])
        widen = (1.51*t-1.11 if leo else 3.43*t-1.14)
        lid[:, :, 0] += sign * spread * (widen + .18*bow)
        front = np.array([1.32, .42, -.36, 1.53, 1.68, 1.72, 1.6, 1.35, 1.2])[:, None]
        def sphere(g):
            return eye[2] + np.sqrt(np.maximum(.01, radius**2 - ((g[:, :, :2]-eye[:2])**2).sum(2)))
        # Retain the inner canthus and the fold across the orbit.
        cover = np.clip(bow[None, :]*1.5, 0, 1) * np.array([.76, .83, .8, .72, .58, .36, .2, .1, .05])[:, None]
        target = sphere(lid) + front
        lid[:, :, 2] += cover*(target-lid[:, :, 2])
        lid[:, :, 2] = np.maximum(lid[:, :, 2], target-.15)
        # Round the tarsal plate above the lash line and recess the crease
        # just under the brow fat pad. The fold unfurls as the lid closes.
        roll = np.where(upper, np.array([0,0,0,.14,.43,.33,-.29,.07,.05])[:, None],
                        np.array([0,0,0,.04,.16,.2,.04,-.07,0])[:, None])*bow
        lid[:, :, 2] += roll
        p[rows] = lid
        # Re-evaluate the line of closure after widening the canthi. The two
        # arcs use different sample spacing, especially at the tear duct.
        u = np.clip((lid[0,:,0]-lid[0,22,0]) / (lid[0,7,0]-lid[0,22,0]), 0., 1.)
        seal = np.sin(np.pi*u)**.82
        closed = canthi(u) + ((.11 if leo else -.09)*sign - 2.15)*seal
        closed += np.where(upper, -.23, .23)*np.sqrt(seal)
        fall = np.array([1, 1, .85, .93, .77, .57, .39, .21, .08])[:, None]
        def shape(key, y, dx=0, fade=spread):
            face = np.zeros_like(p)
            g = lid.copy()
            g[:, :, 1] += fade*y
            g[:, :, 0] += sign*fade*dx
            g[:, :, 2] += (sphere(g)-sphere(lid))*np.minimum(1, 1.55*bow)
            g[:, :, 2] = np.maximum(g[:, :, 2], sphere(g)+front+roll-.15)
            if key in ('eyeBlink', 'eyeHeavy', 'eyeLookDown'):
                g[:, upper, 2] -= roll[:, upper]*{'eyeBlink':.9,'eyeHeavy':.46,'eyeLookDown':.32}[key]
            if key == 'eyeBlink':
                # The upper margin and lashes pass in front of the lower
                # margin even as the cheek moves up during a smile.
                g[:, :, 2] += fall*np.where(upper, .57, -.11)*seal
            if key in ('eyeSmile', 'eyeSquint'):
                g[:, :, 2] += spread*np.where(upper, .25, -.32)*bow
            face[rows] = g-lid
            out[key+name] = face
        shape('eyeBlink', closed-rim, fade=fall)
        shape('eyeWide', np.where(upper, 1.88, -.94)*bow, fade=fall)
        shape('eyeSquint', np.where(upper, -1.65, 2.8)*bow)
        shape('eyeSmile', np.where(upper, -.41, 2.38)*bow*(.69+.59*t), fade=fall)
        shape('eyeHeavy', np.where(upper, -4.75, -.53)*bow*(1.24-.4*t), fade=fall)
        shape('eyeStartle', np.where(upper, 3.44, -1.52)*bow, fade=fall)
        shape('eyeLookUp', np.where(upper, 2.2, .85)*bow)
        shape('eyeLookDown', np.where(upper, -3.05, -1.45)*bow)
        shape('eyeLookIn', np.where(upper, .47, -.28)*bow*(.55-t), -.67*bow)
        shape('eyeLookOut', np.where(upper, .57, -.34)*bow*(t-.52), .88*bow)


def _express(p, src, d, lining, leo):
    x, y, z = p.T
    a = abs(x)
    my = p[474, 1]
    def mask(u, v, w, sx, sy, sz):
        return _gauss(a, u, sx)*_gauss(y, v, sy)*_gauss(z, w, sz)
    def vec(dx, dy, dz):
        return np.stack(np.broadcast_arrays(dx, dy, dz, x)[:3], axis=1)
    def mix(f, dx=0., dy=0., dz=0.):
        return f[:, None]*vec(dx, dy, dz)

    # The opening target is also a useful segmentation of the two jaws.
    jaw = src['jawOpen']
    mandible = np.clip(-jaw[:, 1]/29, 0, 1)
    lips = mask(0, my, 11, 20, 10, 19) * (1 - .94*lining)
    up = _fade(mandible, .80, .20)
    roll = _gauss(y, my, 5.8)
    upper = lips*up
    lower = lips*(1-up)
    seam = np.zeros(len(p))
    seam[LIP] = np.array([.55, 1, .85, .59, .35, .19, .08, .03, 0])[:, None]
    lipcore = seam * _fade(a, 25, 14)
    # Rotate the lower jaw about the condyle and allow a small forward slide.
    opening = jaw * np.array([.49, .77, .55])
    opening[:, 2] += 2*mandible
    opening *= (_fade(y, my+28, my+10) + lining*_fade(y, my+10, my+28))[:, None]
    # An open lower lip wraps across the incisors. Round the centre and
    # advance the sides so the aperture remains oval in three-quarter view.
    roll_out = mask(14, my-4, 6, 8.4, 9, 16) * (1-.75*lining)
    opening += mix(roll_out*(1-up), dy=-1.15, dz=1.65)
    opening += mix(lower*_gauss(a, 0, 6.1), dy=1.34, dz=.48)
    opening += mix(mask(23, my, 1, 7.5, 9, 17)*(1-.65*lining),
                   dx=-2.65*np.tanh(x/8), dy=-.5, dz=1.15)
    d['jawOpen'] = opening
    d['jawForward'] = mix(mandible, dy=-.85, dz=5.8)
    d['mouthClose'] = mix(lips, dy=(.63-up)*roll*.65, dz=.87)
    d['mouthRollUpper'] = mix(upper*roll, dy=-1.6, dz=-4.25)
    d['mouthRollLower'] = mix(lower*roll, dy=1.75, dz=-3.85)
    d['mouthShrugUpper'] = mix(upper, dy=3.28, dz=1.55)
    d['mouthShrugLower'] = mix(lower, dy=3.15, dz=2.35)
    d['mouthPucker'] = src['mouthPucker']*np.array([.77, .45, .68])
    d['mouthFunnel'] = src['mouthFunnel']*np.array([.83, .71, .7]) + .21*opening
    d['cheekPuff'] = mix(mask(47, my+13, -13, 14, 17, 21)*(1-lining),
                         dx=7.25*np.tanh(x/10), dy=-.42, dz=5.85)
    d['browInnerUp'] = src['browInnerUp']*.94
    for side, s in (('Left', 1), ('Right', -1)):
        own = _fade(s*x, -7, 7)
        d['mouth'+side] = mix(mask(0, my, 9, 28, 16, 21)*(1-lining*.75), dx=s*7)
        d['jaw'+side] = mix(mandible, dx=s*6, dy=-.5, dz=-.7)
        # Pull the modiolus back and up. Cheek fat bunches against the lower lid.
        pull = mask(24, my, 2, 12.5, 13.5, 18) * own * (1-.88*lining)
        cheek = mask(42, -28, -7, 16.8, 14.5, 18) * own
        cheek *= _fade(y, -4, -17) * (1-.85*lining)
        squint = d['eyeSquint'+side]
        smile = pull*(.49+.51*_fade(a, 3, 25))
        d['mouthSmile'+side] = (mix(smile, s*(6.4 if leo else 5.1), 6.45 if leo else 5.9, -2.5)
                                + mix(own*lips, dy=2.2, dz=-.48)
                                + mix(own*upper*roll, dy=1.12)
                                + mix(own*lips*_gauss(a, 0, 5.8), dy=.85)
                                + mix(cheek, s*.53, 3.38, 2.17) + .25*squint)
        d['mouthFrown'+side] = mix(pull, s*1.65, -6.4, -.6)
        d['mouthStretch'+side] = mix(pull, s*6.5, .7, -3.8)
        d['mouthDimple'+side] = mix(pull, s*2.3, 2.6, -4.2)
        d['mouthPress'+side] = mix(own*lips, dy=-np.clip((y-my)*.38, -2.35, 2.35), dz=-1.2)
        d['mouthUpperUp'+side] = mix(own*upper, dy=7.3 if leo else 5.65, dz=-.28)
        d['mouthLowerDown'+side] = mix(own*lower, dy=-6.9, dz=-1.2)
        d['cheekSquint'+side] = .51*squint + mix(cheek, .85*s, 4.15, 2.4)
        d['eyeSquint'+side] = squint + mix(cheek, .15*s, 1.3, .56)
        for key in ('browOuterUp', 'browDown', 'noseSneer'):
            d[key+side] = src[key+side]*own[:, None]*(.85 if key == 'browOuterUp' else 1)
        # Independent actions for the glabella, orbicularis and corrugator.
        # Keep the inner brow control separately blendable with its opposite.
        forehead = mask(14, 17, 8, 12, 10, 17)*own
        inner = mask(10, 12, 9, 8, 7, 14)*own
        d['browInnerUp'+side] = mix(forehead, s*.42, 6.82, .54)
        d['browKnit'+side] = (mix(forehead, -s*3.85, -1.85, .65)
                               + mix(inner, s*.73, -.6, .76))
        canthus = mask(46, -6, -7, 8, 7, 14)*own
        d['eyeSmile'+side] += (mix(cheek, s*.61, 4.45, 2.78)
                               + mix(canthus, -s*.42, 1.25, .64))
        d['eyeHeavy'+side] += mix(forehead, dy=-1.57, dz=.32)
        d['eyeStartle'+side] += mix(forehead, dy=1.98, dz=.5)
        # Lift the ala and the skin beside the bridge together. The upper lip
        # curls locally rather than translating the whole mouth upwards.
        wing = mask(13, -37, 17, 9, 10, 14)*own
        bridge = mask(9, -19, 12, 7, 8, 12)*own
        curl = upper*own*_gauss(a, 11, 6)
        d['noseWrinkle'+side] = (mix(wing, s*1.4, 4.13, .72)
                                  + mix(bridge, -s*.76, 2.42, 1.23)
                                  + mix(curl, dy=4.42, dz=-.82)
                                  + .31*squint)
        # Zygomatic pull and dental exposure are independent of mandibular
        # rotation. This lets laughter and articulated speech share the jaw.
        fold = mask(27, my+11, 4, 5.5, 10, 14)*own*(1-lining)
        # The inner mucosa must rise with the outside of the upper lip,
        # otherwise a strip of lining hangs down over the upper incisors.
        lining_lift = mask(0, my, 9, 20, 7, 12)*own*up*lining
        d['mouthLaugh'+side] = (mix(smile, s*8.66, 7.98, -4.4)
                                  + mix(own*upper, dy=5.32, dz=-1.26)
                                  + mix(lining_lift, dy=4.78, dz=-.64)
                                  + mix(own*lower, dy=-1.72, dz=-.75)
                                  + mix(fold, s*.72, 1.67, -1.17 if leo else -.64)
                                  + mix(cheek, s*1.25, 4.09, 2.45)
                                  + .49*squint)
        d['mouthCornerTighten'+side] = (mix(pull, s*1.81, 2.25, -3.8)
                                        + mix(fold, -s*.58, .95, -1.32)
                                        + mix(curl, dy=1.58, dz=.45))
        mentalis = mask(7, my-19, 8, 11, 9, 16)*own*(1-lining)
        depressor = mask(23, my-9, 1, 8, 12, 15)*own*(1-lining)
        d['mouthSorrow'+side] = (mix(pull, s*2.18, -5.32, -1.31)
                                   + mix(depressor, -s*.67, -2.45, .37)
                                   + mix(own*lower, dy=-1.75, dz=1.32))
        d['chinRaise'+side] = (mix(mentalis, -s*.74, 4.32, 2.2)
                                 + mix(own*lips, dy=1.45, dz=.43)
                                 + mix(own*lower, dy=1.11, dz=1.77))
    # Relative viseme basis. The teeth and tongue use the same jaw coefficients.
    spread = d['mouthStretchLeft']+d['mouthStretchRight']
    round_lips = d['mouthPucker']
    press = d['mouthPressLeft']+d['mouthPressRight']
    d['tongueOut'] = .39*opening + mix(upper, dy=1.35)
    for name, (amount, width, lift, depress, project) in _SPEECH.items():
        v = opening*amount + (spread*width if width >= 0 else round_lips*(-width))
        v += mix(upper, dy=lift, dz=project) + mix(lower, dy=-depress, dz=project)
        if name == 'PP':
            v += .65*press + mix(lipcore, dy=(.5-up)*.55)
        if name == 'aa':
            v += mix(upper, dy=1.62, dz=-.48)
            v += mix(mask(22, my, 4, 9, 9, 18)*(1-lining), dx=1.25*np.tanh(x/11), dy=.82)
        if name in ('ou', 'oh'):
            narrow = mask(22, my, 3, 10, 9, 17)*(1-.67*lining)
            v += mix(narrow, dx=-(5.6 if name == 'ou' else 4.4)*np.tanh(x/11), dz=2.25)
        if name == 'ou':
            # The upper lip rolls over the incisors on a sustained /u/.
            # Shape the opening at the wet line, fading the correction into
            # successive rings so the outer vermilion keeps its own contour.
            # The upper arch has more samples than the lower. Parameterize
            # each separately so both corners meet at the same height.
            index = np.arange(LIP.shape[1])
            j = np.minimum(index,38-index)
            angle = np.interp(j,[0,6,11.5,16,19],[0,.89,np.pi/2,2.37,np.pi])
            rim = LIP[1]
            q = p[rim]+v[rim]
            dx = np.where(index>19,1.,-1.)*(8.25 if leo else 7.85)*np.sin(angle)-q[:,0]
            dy = my-6.15+3.53*np.cos(angle)-q[:,1]
            for row, gain in enumerate((.97,1.,.94,.82,.69,.54,.40,.26,.12)):
                k = LIP[row]
                v[k,0] += gain*dx
                v[k,1] += gain*dy
                v[k,2] += gain*(.64+1.45*np.sin(angle)**2)
        if name == 'FF':
            # Roll the wet line against the cutting edges. A uniform recession
            # would turn the inner lining back through the outer lower lip.
            v += mix(lower, dy=.5, dz=-3.55)
            for row, (height, depth) in enumerate(((-2.75,-8.1), (-2.2,-7.15),
                    (-2.44,-5.98), (-2.96,-4.75), (-3.92,-3.81), (-5.32,-3.14))):
                k = LIP[row, 14:25]
                weight = _fade(a[k], 21, 6)
                target = np.stack([my+height+.002*x[k]**2,
                    p[474, 2]+depth-(0 if leo else .45)-.0205*x[k]**2], axis=1)
                v[k, 1:] += weight[:, None]*(target - p[k, 1:] - v[k, 1:])
        d['viseme_'+name] = v


# Jaw angle, spread (negative for rounding), upper and lower separation, protrusion.
_SPEECH = {
    'sil': (0, 0, 0, 0, 0), 'PP': (0, 0, 0, 0, .42),
    'FF': (.065, .09, 3.7, .15, -.28), 'TH': (.23, .12, 2.25, .7, .22),
    'DD': (.16, .19, 1.95, .7, -.26), 'kk': (.31, .08, 1.35, .85, 0),
    'CH': (.18, -.39, 2.3, .25, 1.55), 'SS': (.084, .5, 2.35, .66, -.45),
    'nn': (.11, .09, 1.2, .3, -.18), 'RR': (.19, -.26, 1.47, .34, 1.25),
    'aa': (.79, .11, 2.3, 1.9, .2), 'E': (.32, .64, 2.6, .55, -.22),
    'ih': (.20, .37, 1.8, .43, -.1), 'oh': (.51, -.68, 2.65, .3, 1.2),
    'ou': (.22, -.94, 1.25, .35, 1.6),
}


def _teeth(part, origin, leo):
    """Paired arches of individual crowns. U spans the front, V runs root to edge."""
    points, uv, tri, jaw = [], [], [], []
    # The cusp transitions from rounded incisors to thicker canines and premolars.
    loop = np.array([[-.49,.28],[-.35,.49],[.35,.49],[.49,.28],
                     [.49,-.25],[.32,-.45],[-.32,-.45],[-.49,-.25]])
    for bottom in (False, True):
        widths = [5.64, 6.05, 6.72, 7.08, 7.5, 8.03] if bottom else [8.23, 6.5, 7.32, 7.1, 7.17, 8.3]
        angles = [.12, .43, .81, 1.15, 1.33, 1.45] if bottom else [.155, .49, .91, 1.24, 1.39, 1.5]
        orient = -1 if bottom else 1
        for s in (-1, 1):
            edge = np.array([0, 0, (-9.4 if bottom else -7.05) - (.45 if not leo else 0)])
            for i, (w, a) in enumerate(zip(widths, angles)):
                w *= 1. if leo else .965
                tangent = np.array([s*np.cos(a), 0, -np.sin(a)])
                outward = np.array([s*np.sin(a), 0, np.cos(a)])
                # Different heights for central, lateral and canine edges.
                height = [9.1, 8.15, 8.85, 7.8, 7.7, 7.35][i] - (.9 if bottom else 0)
                level = ([-3.75, -3.7, -3.68, -3.92, -4.3, -4.45] if bottom else
                         [-2.65, -1.68, -2.13, -1.42, -1.19, -1.05])[i]
                level += [.08, -.11, .12, .07, -.06, .09][i]*s
                if leo and not bottom:
                    level -= .56*np.cos(a)
                center = edge + tangent*(.5*w) + [0, level, 0]
                edge += w*tangent
                n = len(points)
                for relative, sx, thickness in ((1, .86, 5.3), (.67, 1, 5.6), (.17, .985, 4.25), (0, .86, 2.95)):
                    for u, v in loop:
                        # Rounded distal corners and slightly narrower canine
                        # tips give the incisal edge a continuous curved line.
                        taper = 1 - [0,.055,.18,.06,.06,.06][i]*(1-relative)**4
                        f = center + tangent*(w*sx*taper*u)
                        f += outward*((v-.5)*(thickness+i*.61) + .27*np.sin(np.pi*relative)
                                      - (.29 if i == 1 else .12)*u**2*4)
                        cusp = (.69 if i == 2 else .29)*abs(2*u)**3*(1-relative)**2
                        cusp += (.24 if i < 2 else .07)*u*(1-relative)
                        f[1] += orient*(relative*height+cusp)
                        points.append(f+origin)
                        uv.append((u+.5, (1-relative)*[1, .83, .56, .31, .13, .06][i]))
                        jaw.append(float(bottom))
                # Reorient mirrored crowns consistently, including both caps.
                local = []
                for ring in range(3):
                    for k in range(8):
                        j, l = 8*ring+k, 8*ring+(k+1)%8
                        local.extend(((j,l,j+8), (j+8,l,l+8)))
                for k in range(1, 7):
                    local.extend(((0,k+1,k), (24,24+k,25+k)))
                block = np.asarray(points[n:])
                idx = np.asarray(local)
                vectors = block[idx]
                normals = np.cross(vectors[:, 1]-vectors[:, 0], vectors[:, 2]-vectors[:, 0])
                if (normals * (vectors.mean(1)-block.mean(0))).sum() < 0:
                    idx = idx[:, ::-1]
                tri.extend(idx+n)
    p = np.asarray(points)
    part.update(p=p*.001, uv=np.asarray(uv), t=np.asarray(tri, int),
                w={'head': np.ones(len(p))}, d={k: np.zeros_like(p) for k in part['d']})
    return np.asarray(jaw)


def _oral(part, kind, center, origin, leo):
    if kind == 'Teeth':
        weight = _teeth(part, origin, leo)
    p = part['p']*1000-center
    x, y, z = p.T
    if kind == 'Teeth':
        # Back teeth follow a shorter arc about the joint.
        arc = _fade(z, -65, 2)
        jaw = weight[:, None]*np.stack([x*0, -11.4-11.8*arc, -5.4-3.35*arc], axis=1)
    else:
        weight = _fade(z, -81, -22)
        jaw = weight[:, None]*[0, -18.8, -10.5]
        p[:, 1] -= 3.4*weight + 3.25*_gauss(z, -35, 14)
        p[:, 1] += (3.8 if leo else .38)*weight
        p[:, 2] -= 1.45*weight
        # Build a wider tongue blade with a shallow central groove. Deeper
        # and lateral tissue samples progressively darker parts of the map.
        blade = _fade(z, -43, -14)
        flank = _fade(abs(x), 4, 16)
        p[:, 0] += 2.28*np.tanh(x/8)*blade
        p[:, 1] += (1.24*flank-.51*_gauss(x, 0, 2.2))*blade
        p[:, 2] += (1.7+.7*flank)*blade
        shade = .09+.79*_fade(z, -45, -4)**1.6*(1-.36*flank)
        part['uv'][:] = np.stack([.5+.49*x/max(abs(x)), shade], axis=1)
    for k, delta in part['d'].items():
        if k.startswith('viseme_'):
            motion = jaw*_SPEECH[k[7:]][0]
        elif k == 'jawOpen':
            motion = jaw.copy()
        elif k in ('jawLeft', 'jawRight', 'jawForward'):
            v = {'jawLeft': [6, -.5, -.7], 'jawRight': [-6, -.5, -.7], 'jawForward': [0, -.85, 5.8]}[k]
            motion = weight[:, None]*v
        elif k in ('tongueOut', 'mouthFunnel'):
            motion = jaw*(.39 if k == 'tongueOut' else .21)
        else:
            delta.fill(0.)
            continue
        if kind == 'Tongue':
            # Leo's deeper jaw otherwise hides the blade below the lower lip
            # throughout open vowels. The tongue root stays on the mandible.
            if leo and k in ('jawOpen','viseme_aa','viseme_E'):
                lift = {'jawOpen':5.8,'viseme_aa':5.1,'viseme_E':2.2}[k]
                motion += (blade*_gauss(x,0,19))[:,None]*[0,lift,1.2]
            tongue = {'tongueOut': (6.6, 32.4), 'viseme_TH': (7.15, 16.8), 'viseme_DD': (4, 3.8),
                      'viseme_nn': (3, 2.55), 'viseme_kk': (3.7, -2.8), 'viseme_RR': (4.25, -.7),
                      'viseme_SS': (1, 4.15), 'viseme_aa': (-2.65, 1.1),
                      'viseme_oh': (-3.35, -1.5), 'viseme_ou': (-4.2, -2.1)}
            rise, forward = tongue.get(k, (0., 0.))
            tip = _fade(z, -38, -5)*_gauss(x, 0, 16)
            motion += tip[:, None]*[0, rise, forward]
            if k == 'tongueOut':
                # A relaxed tip curls over the lip with a rounded centre.
                at_tip = _fade(z+motion[:, 2]+center[2]-origin[2], -11, 8)
                motion[:, 0] -= .105*x*at_tip
                motion[:, 1] += at_tip*(3.05 - 4.55*_gauss(x, 0, 5.7))
            elif k in ('viseme_aa', 'viseme_ou', 'viseme_oh'):
                motion[:, 1] -= 3.4*weight
        delta[:] = motion*.001
    part['p'][:] = (p+center)*.001


def sculpt(who, parts, joints):
    """Edit the fitted head in place. All values stored in glTF remain metres."""
    leo = who.lower() == 'leo'
    radius = 15.55 if leo else 16.33
    head = parts['Head']
    center = np.asarray(joints['eye_l'])*1000
    center = np.array([0., center[1], center[2]+radius])
    p = head['p']*1000-center
    src = {k: v*1000 for k, v in head['d'].items()}
    d = {}
    lining = masks(head)['cavity']
    _portrait(p, head['t'], leo, lining)
    _balance(p, leo, lining)
    _lids(p, d, joints, center, radius, leo)
    _express(p, src, d, lining, leo)
    assert head['d'].keys() <= d.keys()
    for k, delta in d.items():
        delta[np.linalg.norm(delta, axis=1)<.007] = 0
        head['d'][k] = delta*.001
    head['p'][:] = (p+center)*.001
    for role in ('Teeth', 'Tongue'):
        _oral(parts[role], role, center, p[474]+center, leo)
