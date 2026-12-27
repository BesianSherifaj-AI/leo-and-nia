"""Endpoint decimation for the welded, permanently dressed body.

All vertex data (including full-resolution normals and rigging) is gathered by
source index. UVs live on corners so a chart cut never becomes a crack in skin.
"""
import numpy as np
from scipy.spatial import cKDTree


TARGETS = (45000, 18000, 6000)


def _dot(a, b):
    return np.einsum('ij,ij->i', a, b)


def _normal(p, t):
    a, b, c = p[t].transpose(1, 0, 2)
    return np.cross(b - a, c - a)


def _signed(uv):
    a, b, c = uv.transpose(1, 0, 2)
    return (b[:, 0]-a[:, 0])*(c[:, 1]-a[:, 1]) - (b[:, 1]-a[:, 1])*(c[:, 0]-a[:, 0])


def _importance(d):
    """Keep courses across bends, and small radii in fingers and toes."""
    _, y, z = d['p'].T
    arm = d['arm']
    shoulder, elbow, wrist = d['j'][:, 1]
    hand = arm * (y < wrist + .025)
    toes = (y < .095) & (z > .064)
    knee = .476 if d['h'] > 1.72 else .461
    def band(center, width):
        return np.exp(-((y-center)/width)**2)
    bend = arm * (band(elbow, .056) + band(wrist, .030) + band(shoulder, .063))
    bend += band(knee, .052) + band(.090, .036)
    digits = ((arm > .5) & (y < wrist-.012)) | ((y < .075) & (z > .055))
    return 1 + 2*hand + 1.2*toes + 2*bend, 1.6*bend + hand, digits


def _edges(t, count):
    # Both copies of each interior edge are consecutive after sorting.
    a = t.ravel()
    b = np.roll(t, -1, axis=1).ravel()
    key = np.minimum(a, b).astype(np.int64)*count + np.maximum(a, b)
    order = np.argsort(key)
    adjacent = np.flatnonzero(np.diff(key[order]) == 0)
    return a, b, order[adjacent], order[adjacent+1]


def _choose(p, n, focus, axial, t, uv, mat, limit, locked, blocked):
    a, b, i, j = _edges(t, len(p))
    u = uv.reshape(-1, 2)
    v = np.roll(uv, -1, axis=1).reshape(-1, 2)
    x, y = a[i], b[i]
    # Ignore roundoff in the source's split UV interpolation.
    chart = (np.max(abs(u[i]-v[j]), 1) > 1e-5) | (np.max(abs(v[i]-u[j]), 1) > 1e-5)
    hem = mat[i//3] != mat[j//3]
    seam = chart | hem
    degree = np.bincount(np.r_[x[seam], y[seam]], minlength=len(p))
    pin = locked | ((degree > 0) & (degree != 2))
    # A junction of two *different* cuts cannot slide over either.
    for line in (chart, hem):
        pin |= np.bincount(np.r_[x[line], y[line]], minlength=len(p)) == 1
    left = pin[x] | ((degree[x] != 0) & ~seam)
    right = pin[y] | ((degree[y] != 0) & ~seam)
    if len(blocked):
        left |= np.isin(x.astype(np.int64)*len(p)+y, blocked, kind='sort')
        right |= np.isin(y.astype(np.int64)*len(p)+x, blocked, kind='sort')
    allowed = ~(left & right)
    x, y, i, j, left, right, seam = (v0[allowed] for v0 in (x, y, i, j, left, right, seam))

    delta = p[x] - p[y]
    length = _dot(delta, delta)
    # Plane deviation and normal variation penalise flattening a bend. A
    # small length term keeps even planar regions suitable for deformation.
    dn = n[x] - n[y]
    cost = (.022*length + .16*length*_dot(dn, dn) +
            _dot(delta, n[x])**2 + _dot(delta, n[y])**2)
    cost *= focus[x] + focus[y]
    cost += .025*(axial[x]+axial[y])*delta[:, 1]**2
    cost[seam] *= 1.65
    # Disjoint pairs can be tried in one batch. Keep the lower-valence end
    # when possible to avoid progressively forming high-valence fans.
    valence = np.bincount(a, minlength=len(p))
    flip = left | (~right & (valence[x] < valence[y]))
    order = np.argsort(cost)
    order = order[:max(32, min(len(order)//4, 8*limit))]
    src = np.where(flip, y, x)[order]
    dst = np.where(flip, x, y)[order]
    used = bytearray(len(p))
    chosen = []
    for k, (s, r) in enumerate(zip(src.tolist(), dst.tolist())):
        if not (used[s] or used[r]):
            used[s] = used[r] = 1
            chosen.append(k)
            if len(chosen) == limit:
                break
    s, r, idx = src[chosen], dst[chosen], order[chosen]
    # Orient the two incident faces so their UVs run source -> destination.
    near = np.where(flip[idx], j[idx], i[idx])
    far = np.where(flip[idx], i[idx], j[idx])
    return s, r, u[near], v[near], v[far], u[far]


def _web_contacts(p, t, region):
    """Return penetrating face pairs in the narrow spaces between digits."""
    rows = np.flatnonzero(region[t].any(1))
    if not len(rows):
        return np.empty((0, 2), np.int32)
    corners = p[t[rows]]
    lo, hi = corners.min(1), corners.max(1)
    # Group spatially adjacent bounding boxes, then descend only pairs
    # whose boxes overlap. The tree is rebuilt as the triangles change.
    order = cKDTree(lo+hi, leafsize=4).indices
    lo, hi = lo[order], hi[order]
    tree = []
    while len(lo) > 1:
        tree.append((lo, hi))
        ix = np.arange(0, len(lo), 2)
        lo = np.minimum.reduceat(lo, ix)
        hi = np.maximum.reduceat(hi, ix)
    i = j = np.zeros(1, np.int32)
    for lo, hi in reversed(tree):
        i = np.concatenate([2*i, 2*i, 2*i+1, 2*i+1])
        j = np.concatenate([2*j, 2*j+1, 2*j, 2*j+1])
        ok = (i <= j) & (j < len(lo))
        i, j = i[ok], j[ok]
        ok = np.ones(len(i), bool)
        for x, y in zip(lo.T, hi.T):
            ok &= (x[i] <= y[j]) & (x[j] <= y[i])
        i, j = i[ok], j[ok]
    i, j = rows[order[i]], rows[order[j]]
    ok = i != j
    for a in t.T:
        for b in t.T:
            ok &= a[i] != b[j]
    i, j = i[ok], j[ok]
    # Strict plane crossings on both sides and the nine edge separating
    # axes. Touching the same plane or point is not penetration.
    A, B = p[t[i]], p[t[j]]
    keep = np.ones(len(i), bool)
    for x, y in ((A, B), (B, A)):
        normal = np.cross(x[:, 1]-x[:, 0], x[:, 2]-x[:, 0])
        signed = np.einsum('ijk,ik->ij', y-x[:, :1], normal)
        eps = 1e-9*np.linalg.norm(normal, axis=1)
        keep &= (signed.min(1) < -eps) & (signed.max(1) > eps)
    i, j = i[keep], j[keep]
    A, B = A[keep], B[keep]
    keep = np.ones(len(i), bool)
    for a in (np.roll(A, 1, axis=1)-A).transpose(1, 0, 2):
        for b in (np.roll(B, 1, axis=1)-B).transpose(1, 0, 2):
            axis = np.cross(a, b)
            x = np.einsum('ijk,ik->ij', A, axis)
            y = np.einsum('ijk,ik->ij', B, axis)
            keep &= (x.min(1) <= y.max(1)) & (x.max(1) >= y.min(1))
    return np.column_stack([i[keep], j[keep]])


def _crossings(p, t, move, contacts, digits):
    pairs = _web_contacts(p, t, digits)
    if not len(pairs):
        return pairs
    def keys(vertices):
        a, b = vertices.transpose(1, 0, 2)
        return a[:, :, None].astype(np.int64)*len(p) + b[:, None, :]
    # Only pre-existing overlaps can persist. Match both faces to a
    # contact in the source, through their vertex collapse histories.
    old = move[contacts]
    seen = np.concatenate([keys(old), keys(old[:, ::-1])])
    match = np.isin(keys(t[pairs]), seen, kind='sort').any((1, 2))
    return pairs[~match]


def _collapse(p, n, t, uv, mat, contacts, digits, trial):
    source, dest, u0, v0, u1, v1 = trial
    move = np.arange(len(p), dtype=np.int32)
    move[source] = dest
    index = np.full(len(p), -1, np.int32)
    index[source] = np.arange(len(source))
    # Match the appropriate side of a UV cut for every moved corner.
    pick = index[t]
    corners = pick >= 0
    k = pick[corners]
    a = uv[corners] - u0[k]
    b = uv[corners] - u1[k]
    proposed_uv = uv.copy()
    proposed_uv[corners] = np.where((_dot(a, a) <= _dot(b, b))[:, None], v0[k], v1[k])
    active = corners.any(1)
    while True:
        rows = np.flatnonzero(active)
        before = t[rows]
        after = move[before]
        x, y, z = after.T
        keep = (x != y) & (y != z) & (z != x)
        rows = rows[keep]
        normal = _normal(p, t[rows])
        moved = _normal(p, after[keep])
        old_area = np.sqrt(_dot(normal, normal))
        area = np.sqrt(_dot(moved, moved))
        bad = _dot(normal, moved) < .14*old_area*area
        # Avoid needle triangles and cumulative drift away from the
        # full-resolution surface, even after several reductions.
        a, b, c = after[keep].T
        expected = n[a]+n[b]+n[c]
        alignment = _dot(moved, expected)
        bad |= alignment <= .78*area
        ab, bc, ca = p[b]-p[a], p[c]-p[b], p[a]-p[c]
        edges = _dot(ab, ab) + _dot(bc, bc) + _dot(ca, ca)
        # A sliver left by a garment cut may still have a second
        # short edge. Let it shrink on the next pass.
        bad |= (area < .044*edges) & (area < .75*old_area)
        bad |= _signed(uv[rows])*_signed(proposed_uv[rows]) <= 0
        refused = t[rows[bad]].ravel()
        if not len(refused):
            # A common neighbour outside the two incident faces would
            # introduce an edge with four incident triangles. Catch this
            # also when two simultaneous collapses would jointly cause it.
            test = move[t]
            x, y, z = test.T
            live = (x != y) & (y != z) & (z != x)
            q = test[live]
            key = q.astype(np.int64)*len(p) + np.roll(q, -1, axis=1)
            order = np.argsort(key.ravel())
            overlaps = np.flatnonzero(np.diff(key.ravel()[order]) == 0)
            if len(overlaps):
                refused = t[live][order[np.r_[overlaps, overlaps+1]]//3].ravel()
            else:
                conflicts = _crossings(p, q, move, contacts, digits)
                refused = t[live][conflicts].ravel()
            if not len(refused):
                contacts[:] = move[contacts]
                failed = move[source] == source
                blocked = source[failed].astype(np.int64)*len(p) + dest[failed]
                return q, proposed_uv[live], mat[live], blocked
        # Restore all affected pairs, then reconsider their neighbouring faces.
        rejected = refused[move[refused] != refused]
        if not len(rejected):
            raise ValueError('Cannot resolve a source topology or contact conflict')
        move[rejected] = rejected
        restore = np.zeros(len(p), bool)
        restore[rejected] = True
        reset = restore[t]
        proposed_uv[reset] = uv[reset]
        active = reset.any(1) & (move[t] != t).any(1)


def levels(d, targets=TARGETS):
    """Yield nested levels from high to low as (source ids, faces, corner UVs, material)."""
    p, n, t, uv, mat = (d[name] for name in ('p', 'n', 't', 'uv', 'mat'))
    focus, axial, digits = _importance(d)
    locked = np.zeros(len(p), bool)
    locked[-len(d['R']):] = True
    blocked = np.empty(0, np.int64)
    contacts = t[_web_contacts(p, t, digits)]
    for target in targets:
        if target > len(t) or target < 1 or target % 2:
            raise ValueError('Expected descending, positive, even triangle targets')
        while len(t) > target:
            trial = _choose(p, n, focus, axial, t, uv, mat, (len(t)-target)//2, locked, blocked)
            t, uv, mat, failed = _collapse(p, n, t, uv, mat, contacts, digits, trial)
            blocked = np.concatenate([blocked, failed])
            if not len(trial[0]):
                raise ValueError(f'No valid collapses at {len(t)} triangles')
        ids, compact = np.unique(t, return_inverse=True)
        yield ids, compact.reshape(-1, 3).astype(np.int32), uv, mat


def reduce(d, target):
    """Return one LOD, keeping source indices for full-resolution normals and weights."""
    # Use the same intermediate meshes as the multi-level build.
    steps = [size for size in TARGETS if target < size < len(d['t'])]
    return list(levels(d, steps + [target]))[-1]
