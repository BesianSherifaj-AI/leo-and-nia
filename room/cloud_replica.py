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

def model_port(gpu):
    return 19130+2*(replica() or 0)+gpu
