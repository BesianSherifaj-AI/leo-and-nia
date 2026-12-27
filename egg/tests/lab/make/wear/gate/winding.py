"""Resolve which side a point lies on when the closest face is an inside fold."""
import numpy as np
from numba import njit

@njit
def winding(samples,p,t):
    # Count oriented, not just the first, crossings. Both sides of a fold
    # then cancel. A loose garment has openings, so combine the three axes.
    n=len(samples)
    signs=np.zeros((n,6),dtype=np.int16)
    pitch=100.
    for d in range(3):
        u=(d+1)%3
        v=(d+2)%3
        lo=samples[:,u].min()
        low=samples[:,v].min()
        width=1+int((samples[:,u].max()-lo)*pitch)
        height=1+int((samples[:,v].max()-low)*pitch)
        cells=np.full((height,width),-1,dtype=np.int32)
        link=np.empty(n,dtype=np.int32)
        for i in range(n):
            x=int((samples[i,u]-lo)*pitch)
            y=int((samples[i,v]-low)*pitch)
            link[i]=cells[y,x]
            cells[y,x]=i
        for tri in t:
            a,b,c=p[tri[0]],p[tri[1]],p[tri[2]]
            du=b[u]-a[u];dv=b[v]-a[v]
            eu=c[u]-a[u];ev=c[v]-a[v]
            cross=du*ev-dv*eu
            if abs(cross)<1.e-12:continue
            x0=max(0,int((min(a[u],b[u],c[u])-lo)*pitch))
            x1=min(width-1,int((max(a[u],b[u],c[u])-lo)*pitch))
            y0=max(0,int((min(a[v],b[v],c[v])-low)*pitch))
            y1=min(height-1,int((max(a[v],b[v],c[v])-low)*pitch))
            for y in range(y0,y1+1):
                for x in range(x0,x1+1):
                    i=cells[y,x]
                    while i>=0:
                        r=samples[i,u]-a[u];s=samples[i,v]-a[v]
                        l=(r*ev-s*eu)/cross
                        k=(du*s-dv*r)/cross
                        if l>=0 and k>=0 and l+k<=1:
                            gap=a[d]-samples[i,d]+l*(b[d]-a[d])+k*(c[d]-a[d])
                            facing=1 if cross>0 else -1
                            if gap>0:signs[i,d*2]+=facing
                            else:signs[i,d*2+1]-=facing
                        i=link[i]
    return signs

def inside(samples,p,t):
    return (winding(samples,p,t)>0).sum(1)>3
