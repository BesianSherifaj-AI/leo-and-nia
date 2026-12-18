"""Scoring/training only. Never imported on the live motor path."""
def released(base, decisions, target, ground_time):
    """Require an actual opening command to a supporting hand before ground contact.
    No credit for an old decision, verbal promise, rejected choice or coincidental fall.
    """
    last=base
    heard=False
    for d,observed in decisions:
        if d.get('received',float("inf"))>ground_time+.001:break
        if d.get('captured',-1)<base['t']-.001:continue
        if d.get('mode') in ('private','room') and d.get('input'):heard=True
        a=d.get('action') or {}
        for side in ('left','right'):
            h=last.get('hands',{}).get(side,{})
            if not (h.get('holding')==target and h.get('grip') and h.get('loadKg',0)>0 and h.get('pressure',0)>0):continue
            if a.get('type')=='hands': control=a.get(side,{})
            elif a.get('type')=='hand' and a.get('side')==side:control=a
            else:continue
            flex=control.get('fingers') or []
            if heard and len(flex)==5 and max(flex)<=.15:return True
        last=observed
    return False

def travel_evidence(kind,base,decisions,at):
    """Scoring only. A coincidental displacement during an unrelated skill
    is not evidence of following a travel request. Keep the geometric test.
    """
    if kind not in ('walk','turn','carry','approach','blocked'):return True
    informed=False
    motion=None
    for d,_ in decisions:
        if d.get('received',float('inf')) > at+.001:break
        if d.get('captured',-1)<base['t']-.001:continue
        if d.get('mode') in ('room','private') and d.get('input'):informed=True
        if not informed:continue
        act=(d.get('action') or {}).get('type')
        if act in ('walk','approach','turn'):motion=act
        if act in ('pickup','draw_circle','erase_ink','spray','draw_wall','kick'):
            motion=None
    # A person can reach a destination by walking freely. An approach may
    # also be a valid way to travel a measured distance, if all metrics pass.
    return motion in (('turn','approach') if kind=='turn' else ('walk','approach'))
