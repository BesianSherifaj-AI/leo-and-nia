"""Pack the supplied data only. Run from the team root with py -3.11.
JS containers are read as base64 strings. No downloaded script is executed.
"""
import base64
import io
import json
import re
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import correlate, resample_poly
from scipy.ndimage import uniform_filter1d

root = Path('../share/dl/music')
out = Path('egg/web/samples')
rate = 44100
rows = []
names = dict(accordion='accordion', acoustic_bass='bass', acoustic_guitar_nylon='nylon',
             acoustic_guitar_steel='guitar', alto_sax='sax', cello='cello', clarinet='clarinet',
             electric_bass_finger='ebass', electric_piano_1='epiano', flute='flute', kalimba='kalimba',
             marimba='marimba', orchestral_harp='harp', string_ensemble_1='strings',
             trumpet='trumpet', violin='violin')
sustained = 'accordion sax cello clarinet ebass flute strings trumpet violin'.split()


def tuning(x, key, name):
    # Prefer the fundamental. Low piano strings often radiate almost entirely in partials.
    f = 440 * 2 ** ((key - 69) / 12)
    y = x[rate // 14:rate * 6 // 5]
    if name in sustained:
        y = x[rate // 7:round(rate*.81)]
    spec = abs(np.fft.rfft(y * np.hanning(len(y)), 131072))
    for h in range(1, 6):
        center = f * h * 131072 / rate
        lo, hi = round(.975 * center), round(1.025 * center)
        if hi >= len(spec):
            break
        k = lo + np.argmax(spec[lo:hi])
        if spec[k] < .095 * spec.max() or k in (lo, hi - 1):
            continue
        a, b, c = np.log(spec[k-1:k+2] + 1e-10)
        return round(1200 * np.log2((k + .5 * (a-c) / (a-2*b+c)) / center), 2)
    return 0


def loop(x):
    # Find matching phases, then overlap the tail into the material *before* loopStart.
    start, overlap = rate, rate // 5
    a = x[start-overlap:start]
    window = x[int(rate * 2.4)-overlap:int(rate * 2.96)]
    energy = np.cumsum(np.r_[0., window.astype('float64')**2])
    denom = np.sqrt(np.sum(a*a) * (energy[overlap:] - energy[:-overlap]) + 1e-20)
    match = correlate(window, a, mode='valid', method='fft') / denom
    end = round(rate * 2.4) + int(np.argmax(match))
    fade = np.sin(np.linspace(0, np.pi/2, overlap))**2
    x[end-overlap:end] = x[end-overlap:end]*(1-fade) + a*fade
    return [1, round(end / rate, 7)]


def put(pack, name, key, src, velocity=.7, rr=0):
    x, sr = sf.read(src, dtype='float32', always_2d=True)
    if sr != rate:
        x = resample_poly(x, rate, sr, axis=0)
    drum = name in ('drums', 'clap')
    if name == 'piano':
        # The spaced pair can cancel bass in a mono radio. Keep one close
        # microphone dominant, with just enough of the other for width.
        left, right = x.T
        mid = .76*left + .24*right
        side = .38*(left-right)
        # Reduce width only where inter-string beating would pull an isolated
        # note across the stereo image. Smooth both the estimate and control.
        def power(y):
            return np.maximum(0., uniform_filter1d(y.astype('float64')**2, 3200))
        # Keep the independent ambience of the spaced pair. Remove only
        # the locally correlated side energy that moves a held key sideways.
        common = uniform_filter1d((side*mid).astype('float64'), 3200)
        side -= mid * uniform_filter1d(common/(power(mid)+1e-11), 1400)
        width = np.minimum(1., .49*np.sqrt(power(mid)/(power(side)+1e-14)))
        side *= uniform_filter1d(width, 1200)
        x = np.stack([mid+side, mid-side], axis=1)
    else:
        x = x.mean(axis=1, keepdims=True)
    mono = np.abs(x).max(axis=1)
    peak = mono.max()
    if peak < .0001:
        return  # Empty out-of-range soundfont zones
    hits = np.flatnonzero(mono > peak * .008)
    start = max(0, hits[0] - 85)
    stop = min(len(x), max(hits[-1]+3200, int(rate*.4)), start + (9 if name == "piano" else 12)*rate)
    x = x[start:stop].copy()
    x[:65] *= np.linspace(0, 1, 65)[:, None]
    fade = min(len(x)//5, 18000 if name == 'piano' else 1600)
    x[-fade:] *= np.linspace(1, 0, fade)[:, None]
    # Calibrate the strongest 50 ms, while leaving transient headroom.
    rms = np.sqrt(np.max(np.mean(x[:len(x)//2205*2205].reshape(-1,2205,x.shape[1])**2,axis=(1,2))))
    x *= min(.87 / peak, (.19 if drum else .215) / rms)
    row = dict(instrument=name, midi=key, velocity=velocity, file=Path(pack.name).name,
               offset=pack.tell(), rr=rr)
    if not drum:
        row['cents'] = tuning(x.mean(axis=1), key, name)
    if name in sustained and len(x) >= 2.96*rate:
        row['loop'] = loop(x[:, 0])
    b = io.BytesIO()
    # libsndfile's Vorbis writer uses the Windows thread stack for input.
    with sf.SoundFile(b, 'w', rate, x.shape[1], format='OGG', subtype='VORBIS', compression_level=.35) as ogg:
        for i in range(0, len(x), 4096):
            ogg.write(x[i:i+4096])
    pack.write(b.getvalue())
    row['size'] = pack.tell() - row['offset']
    rows.append(row)


for suffix, v, layer in [('soft', .28, 3), ('', .62, 0), ('hard', .92, 15)]:
    with (out/('piano'+suffix+'.bin')).open('wb') as pack:
        for f in sorted((root/'salamander').glob('*.mp3')):
            m = 12 * (int(f.stem[-1]) + 1) + dict(A=9, C=0, Ds=3, Fs=6)[f.stem[:-1]]
            source = root.parent/'m38'/(f.stem+'v'+str(layer)+'.flac') if layer else f
            put(pack, 'piano', m, source, v)

for source, name in names.items():
    print(name, flush=True)
    raw = (root/'fluid'/(source+'-ogg.js')).read_text()
    pairs = re.findall(r'"([A-G]b?\d)": "data:audio/ogg;base64,([^"]+)"', raw)
    assert len(pairs) == 88 and pairs[0][0] == 'A0' and pairs[-1][0] == 'C8'
    with (out/(name+'.bin')).open('wb') as pack:
        for m, (_, encoded) in enumerate(pairs, 21):
            if m % 3 == 0:
                put(pack, name, m, io.BytesIO(base64.b64decode(encoded, validate=True)))

kits = {
    36:'BDrumNew_hit_v[2357]', 37:'Snare3M_Xstick_v2', 38:'Snare3M_HitSN_v[235]',
    39:'SoloClap_vl[1234]', 40:'Snare3M_HitNS_v[245]', 41:'TomL_HitS_v[234]',
    42:'HiHat_HitC_v[124]', 44:'HiHat_Close', 45:'TomH_HitS_v[234]', 46:'HiHat_HitO',
    49:'HiHat_HitLoose', 51:'Tamb1_Hit_v[12]', 54:'Tamb1_Shake', 60:'BongoH_Hit1_v[123]',
    61:'BongoL_Hit1_v[123]', 62:'Conga_HitFM_v[12]', 63:'Conga_HitN_v[123]',
    64:'Tumba_HitN_v[124]', 70:'Mid_ShakerLowFaster_Down', 71:'Cajon_hit1_(mp|f|fff)',
    72:'Darbuka_1_hit_vl[12]', 73:'HDrumL_Hit_v[23]', 74:'Clap'
}
files = sorted((root/'vcsl').glob('*/*.wav'))
with (out/'kit.bin').open('wb') as pack:
    for key, pattern in kits.items():
        hits = [f for f in files if re.fullmatch(pattern+r'(_rr[12])?(_Mid|_Sum)?', f.stem)]
        assert hits, pattern
        layers = sorted({f.stem.split('_rr')[0] for f in hits}, key=lambda s: ('_mp' not in s, s))
        for f in hits:
            v = .25 + .7 * layers.index(f.stem.split('_rr')[0]) / max(1, len(layers)-1)
            put(pack, 'clap' if key == 74 else 'drums', key, f, round(v, 3), int('_rr2' in f.stem))

with (out/'bank.js').open('w', encoding='utf8', newline='\n') as stream:
    stream.write('// Generated from local recordings by tests/make_soundbank.py. See docs/CREDITS.\nexport const samples=[\n')
    for row in rows:
        stream.write(json.dumps(row, separators=(',', ':'))+',\n')
    stream.write(']\n')
print(len(rows), 'samples', sum(r['size'] for r in rows), 'bytes')
