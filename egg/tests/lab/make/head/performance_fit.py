"""Fit voluntary facial motion from paired cast studies, in bind millimetres.

Regenerate the compact observations from the checkout root with
py -3.11 -B egg/tests/lab/make/head/performance_fit.py
The six pairs in work/gate/{nia,leo}-poses.png and the neutral study
are generated cast plates. Retain 23 anatomical offsets per pose and the
two nasolabial traces. No detector or reference at runtime.
"""
from pathlib import Path
import json
import numpy as np

HERE = Path(__file__).resolve().parent
FIT = HERE / 'performance-fit.json'
POSES = ('smile', 'laugh', 'surprise', 'sadness', 'anger', 'oo')
# Anatomical correspondences in points.template, from photograph left to right.
BROW = dict(rb0=107, rb2=105, rb4=70, lb0=336, lb2=334, lb4=300)
MOUTH = dict(rwing=98, lwing=327, line0=61, line6=291, top1=40, top3=37,
             top4=0, top5=267, top7=270, low1=91, low2=84, low3=17, low4=314,
             low5=321, chin=152)
MARKS = {**BROW, **MOUTH, 'upper':13, 'lower':14}


def _detect(model, rgb):
    import mediapipe as mp
    picture = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
    faces = model.detect(picture).face_landmarks
    if len(faces) != 1 or len(faces[0]) != 478:
        raise ValueError('Expected one 478-landmark face per cell')
    return np.array([(p.x*picture.width, p.y*picture.height, p.z*picture.width)
                     for p in faces[0]])


def _camera(base, image):
    """Robust scaled orthographic fit on skull, nose bridge and canthi."""
    from scipy.optimize import least_squares
    from scipy.spatial.transform import Rotation
    stable = [10,109,338,67,297,103,332,127,356,234,454,33,263,133,362,
              168,6,197,195,5,4,1,51,281,122,351,193,417,130,359,21,251]
    a, b = base[stable], image[stable, :2]
    def matrix(q):
        return Rotation.from_rotvec(q[:3]).as_matrix()[:2]*[[q[3]],[-q[3]]]
    scale = np.linalg.norm(image[33,:2]-image[263,:2])/np.linalg.norm(base[33]-base[263])
    q = np.array([0.,0.,0.,scale,0.,0.])
    q[4:] = np.median(b-a@matrix(q).T, axis=0)
    q = least_squares(lambda v:(a@matrix(v).T+v[4:]-b).ravel(), q,
                      loss='soft_l1', f_scale=scale*1.6).x
    return matrix(q)/q[3], (image[:,:2]-q[4:])/q[3], q[3]


def _creases(rgb, pts, scale):
    """Trace each nasolabial valley with a dark-line filter and a smooth path.

    Search laterally from the alar attachment towards the commissure. Return
    offset from that chord in mm and local contrast, not absolute brightness.
    """
    import cv2
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype('f')
    gray = cv2.GaussianBlur(gray, (0,0), scale*.70)
    profiles = []
    for sign, wing, corner in [(-1,98,61), (1,327,291)]:
        t = np.linspace(.08,1.,17)[:,None]
        x,y = ((1-t)*pts[wing,:2]+t*pts[corner,:2]).T
        u = np.arange(0.,9.01,.5)
        def sample(shift):
            xx = x[:,None]+sign*scale*(u+shift)
            yy = np.broadcast_to(y[:,None],xx.shape)
            return cv2.remap(gray,xx.astype('f'),yy.astype('f'),cv2.INTER_LINEAR)
        contrast = (sample(-2.8)+sample(2.8))*.5-sample(0.)
        # Discourage latching onto a nostril, lip edge or individual whisker.
        score = np.clip(contrast,-5,16)-.26*(u-4.)**2
        penalty = .95*(u[:,None]-u[None,:])**2
        history = []
        for i in range(1,len(t)):
            paths = score[i-1,:,None]-penalty
            history.append(paths.argmax(axis=0))
            score[i] += paths.max(axis=0)
        path = [score[-1].argmax()]
        for link in reversed(history):
            path.insert(0,link[path[0]])
        profiles.append(np.stack([u[path], contrast[np.arange(len(t)),path]],axis=1))
    return np.array(profiles)


def _measure(model, who, folder):
    from PIL import Image
    def read(file):
        with Image.open(file) as im:
            return np.array(im.convert('RGB'))
    sheet = read(folder / (who+'-poses.png'))
    plate = read(HERE / (who+'-neutral.webp'))
    h,w = np.array(plate.shape[:2])//2
    cells = [plate[:h,:w], plate[h:,:w]]
    for row in np.split(sheet,3):
        cells.extend(np.split(row,4,axis=1))
    pts = [_detect(model,im) for im in cells]
    # Face Landmarker uses width units for relative depth. Use those only to
    # estimate head orientation. Motion depth comes from the two projections.
    base = (pts[0]-pts[0][168])*[1,-1,-1]
    base *= (91 if who=='nia' else 89)/np.linalg.norm(base[263]-base[33])
    cameras = [_camera(base, p) for p in pts]
    lines = [_creases(im,p,cam[2]) for im,p,cam in zip(cells,pts,cameras)]
    ids = list(MARKS.values())
    result = {}
    for j,name in enumerate(POSES):
        a,b,fold = [],[],[]
        for view in (0,1):
            i = 2+2*j+view
            r,q,_ = cameras[i]
            r0,q0,_ = cameras[view]
            # Subtract each neutral view's own projection error to suppress
            # appearance-dependent landmark bias in the turned view.
            residual = q[ids]-q0[ids]-base[ids]@(r-r0).T
            weight = .77 if view else 1.
            a.append(weight*r)
            b.append(weight*residual.T)
            fold.append(np.stack([lines[i][:,:,0], lines[i][:,:,1]-lines[view][:,:,1]],axis=2))
        a,b = np.vstack(a),np.vstack(b)
        d = np.linalg.solve(a.T@a+np.diag([.03,.03,.22]),a.T@b).T
        # The turned plate foreshortens the far cheek. Prefer the frontal
        # trace and average into three segments for a continuous groove.
        profile = np.average(fold,axis=0,weights=[1,.45])
        segments = np.stack([np.mean(v,axis=1) for v in np.array_split(profile,3,axis=1)],axis=1)
        result[name] = dict(mm=d.round(2).tolist(),fold=segments.round(2).tolist())
        print(who,name,'yaw terms',np.round(a[[0,2],2]/[1,.77],2),
              'error mm',round(np.sqrt(np.mean((a@d.T-b)**2)),2),
              'fold contrast',segments[:,:,1].mean(1).round(1))
    return result


def measure():
    from mediapipe.tasks.python import vision, BaseOptions
    task = Path('../share/dl/face_landmarker.task').read_bytes()
    cfg = vision.FaceLandmarkerOptions(base_options=BaseOptions(
        model_asset_buffer=task,delegate=BaseOptions.Delegate.CPU),num_faces=1)
    with vision.FaceLandmarker.create_from_options(cfg) as model:
        data = {who:_measure(model,who,Path('work/gate')) for who in ('nia','leo')}
    FIT.write_text(json.dumps(dict(order=list(MARKS),**data),separators=(',',':'))+'\n', encoding='utf8')


def _fold_field(q, ids, traces):
    from paint import bell, fade
    x,y = q[:,:2].T
    out = np.zeros(len(q))
    for trace, side, corner, sign in zip(traces, ('rwing','lwing'), ('line0','line6'), (-1,1)):
        a,b = q[ids[side]],q[ids[corner]]
        u = (a[1]-y)/max(6.,a[1]-b[1])
        offset, contrast = np.asarray(trace).T
        at = [.21,.54,.88]
        dist = sign*(x-a[0]-u*(b[0]-a[0]))-np.interp(u,at,offset)
        strength = .24*np.tanh(np.interp(u,at,contrast)/4.)
        # A shadow increase deepens the groove, raising the lateral bank.
        out += strength*fade(u,-.09,.25)*fade(u,1.18,.84)*(
            .65*bell(dist-4.5,4.4)-bell(dist,2.6))
    return out


def _roll(p, goal):
    """Compress the vermilion only, tapering to zero at the wet contact."""
    from faces import LIP
    from paint import fade
    contraction = np.array([goal['upper'][1]-goal['top4'][1],
                            goal['low3'][1]-goal['lower'][1]])
    # The MP contour runs over the border. Keep most of the authored volume
    # and use a conservative floor for the stretch visible in both smiles.
    thin = .43+.31*np.tanh(contraction/1.6)
    col = np.minimum(np.arange(38),38-np.arange(38))
    upper = fade(col,14,9)
    rim = np.array([0,0,.14,.39,.64,.88,1.,.64,.21])[:,None]
    dy = rim*(thin[1]*(1-upper)-thin[0]*upper)*fade(abs(p[LIP,0]),25,12)
    out = np.zeros_like(p)
    out[LIP,1] = dy
    out[LIP,2] = -.19*abs(dy)
    return out


def correct(who, head):
    """Regularized local residuals on the original cage, before fringe sampling.

    All fits read the same input deltas. The weights are static calibration
    loads from the lab poses, never an instruction to play a combination.
    """
    from scipy.spatial import cKDTree
    from scipy.spatial.distance import cdist
    from faces import LID_L, LID_R, LIP
    from paint import fade
    from points import template

    data = json.loads(FIT.read_text(encoding='utf8'))
    p = head['p']*1000-[0,1600,0]
    x,y,z = p.T
    ids = template(p,who)
    shapes = head['d']
    # Lock both UV copies of the wet line, the oral lining, and all eyelid
    # loops. Keep eye coverage independent of the fitted brow excursion.
    pins = np.r_[LID_L.ravel(),LID_R.ravel(),LIP[:2].ravel()]
    free = fade(cKDTree(p[pins]).query(p)[0],.25,4.5)*(1-head['masks']['cavity'])
    free *= fade(z,93,122)*fade(abs(x),62,49)
    # Single-pose loads for the linear fit. Separate supports let the lips,
    # jaw and each side of each brow retain independent controls.
    loads = {
        'smile': (dict(mouthSmile=.74,cheekSquint=.25,eyeSmile=.16), 'mouthSmile',None),
        'laugh': (dict(mouthLaugh=.83,cheekSquint=.37,eyeSquint=.12,jawOpen=.21), 'mouthLaugh',None),
        'surprise': (dict(browOuterUp=.74,browInnerUp=.58,eyeWide=.76,jawOpen=.55,mouthFunnel=.26),
                     'jawOpen','browOuterUp'),
        'sadness': (dict(mouthSorrow=.55,mouthFrown=.4,browKnit=.32,browInnerUp=.81),
                    'mouthSorrow','browInnerUp'),
        'anger': (dict(browDown=.83,browKnit=.56,eyeSquint=.40,mouthPress=.55),
                  'mouthPress','browDown'),
        'oo': (dict(mouthPucker=.78,mouthFunnel=.45), 'mouthPucker',None),
    }
    changes = {}
    for name,(load,mouth,brow) in loads.items():
        study = data[who][name]
        goal = dict(zip(data['order'],np.asarray(study['mm']),strict=True))
        motion = sum(w*1000*(shapes[k] if k in shapes else shapes[k+'Left']+shapes[k+'Right'])
                     for k,w in load.items())
        # The frontal study has a small residual lateral camera drift. Remove
        # the common component while keeping differing corner excursions.
        drift = np.median([goal[k][0] for k in ('top4','upper','lower','low3')])
        for target,region in [(mouth,MOUTH),(brow,BROW)]:
            if target is None:
                continue
            controls = [ids[k] for k in region]
            observed = np.array([goal[k] for k in region])
            observed[:,0] -= drift
            residual = observed-motion[controls]
            # A ridge-penalized Gaussian field in bind space carries a
            # point's pull across adjacent skin. Depth has lower confidence.
            width = 18 if region is BROW else 15
            basis = np.exp(-cdist(p,p[controls],'sqeuclidean')/width**2)
            coef = np.linalg.solve(basis[controls]+.31*np.eye(len(controls)),
                                   4*np.tanh(residual/4))
            field = (basis@coef)*[.20,.28,.13]
            if region is BROW:
                support = free*fade(y,3,11)*fade(y,42,26)
            else:
                support = free*fade(y,-19,-34)*fade(y,-118,-98)
                field[:,2] += _fold_field(p+motion, ids, study['fold'])
                if name == 'oo':
                    # The puckered commissure folds tightly back onto itself.
                    support *= 1-fade(abs(x),13,19)*fade(abs(x),39,32)*fade(abs(y+65),16,7)
                if name == 'surprise':
                    support *= fade(y,-63,-78)
                if name in ('smile','laugh'):
                    # Retain the friendly corner arc and dental exposure.
                    field *= [.94,.76,.96]
                    field[:,1] *= 1-.93*fade(abs(x),18,9)
                    field += _roll(p,goal)
            # Limit each entire vector smoothly, including the crease and
            # roll sculpt. Reweighting an opposite side never doubles it.
            shift = field*support[:,None]
            shift /= np.sqrt(1+(shift*shift).sum(1,keepdims=True)/1.05**2)
            if target in shapes:
                changes[target] = shift
            if target+'Left' in shapes:
                for side,sign in [('Left',1),('Right',-1)]:
                    changes[target+side] = shift*fade(sign*x,-8,8)[:,None]
    for key,change in changes.items():
        shapes[key] += .001*change
    # Both lips move together at the commissure. Carry the measured
    # displacement through the wet seam without tearing the oral lining.
    bed = fade(z,99,132)*fade(abs(x),42,25)*fade(abs(y+64),24,10)
    study = dict(zip(data['order'],data[who]['anger']['mm'],strict=True))
    l,r = np.array([study['line0'],study['line6']])
    roll = fade(abs(x),2,23)
    shift = np.zeros_like(p)
    shift[:,0] = -np.sign(x)*.5*(l[0]-r[0])
    shift[:,1] = .5*(l[1]+r[1])
    shift *= .00067*(bed*roll)[:,None]
    for side,sign in [('Left',1),('Right',-1)]:
        shapes['mouthPress'+side] += shift*fade(sign*x,-8,8)[:,None]


if __name__ == '__main__':
    measure()
