"""Optional routing for disposable Linux rooms. Defaults preserve local LM Studio."""
import os
import sys

def replica():
    value=os.getenv('SIM_CLOUD_REPLICA')
    if value is None:return None
    if not sys.platform.startswith('linux') or value not in ('0','1','2','3','4','5'):
        raise RuntimeError('Cloud replica must be 0 through 5 on Linux')
    return int(value)

def gateway_port():
    index=replica()
    return 1234 if not index else 19200+index

def split_speech():
    return replica() is not None and os.getenv('SIM_CLOUD_SPEECH')=='1'

def duet():
    """Only the desktop launcher or an explicitly configured cloud replica opts in."""
    if replica() is None:
        import local_duet
        return local_duet.active is not None
    return split_speech() and os.getenv('SIM_CLOUD_DUET')=='1'

def model_port(gpu, *, speech=False):
    index=replica()
    if split_speech():
        # Three pairs of 8-slot VLMs and one pair of 6-slot speech models.
        # Each resident still has a single four-request gateway per room.
        if speech:return 19230+gpu
        index=index%3
    return 19130+2*(index or 0)+gpu
