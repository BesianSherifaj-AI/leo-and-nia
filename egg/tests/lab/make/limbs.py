"""Low-amplitude form and surface detail in the rest frames of the hands."""
import numpy as np
import cv2
from glb import unit
from paint import atlas, webp, fade, bell


def palm_frame(j):
    start=j['hand_l']
    f=unit(j['middle_01_l']-start)
    n=unit(np.cross(j['index_01_l']-j['pinky_01_l'],f))
    return start,np.stack((f,unit(np.cross(f,n)),n),axis=1)


def shape_hand(arm,j,leo):
    # Tendons splay from the wrist to the metacarpal heads. Both hands use the
    # same field, before UV seams are shaded and the nail beds are projected.
    p=arm['p']
    sign=np.where(p[:,0]<0,-1.,1.)
    start,axes=palm_frame(j)
    pts=p.copy();pts[:,0]*=sign
    local=(pts-start)@axes*1000
    forward,across,out=local.T
    dorsal=fade(out,-6,5)
    push=np.zeros_like(out)
    for k in ('index','middle','ring','pinky'):
        m=(j[k+'_01_l']-start)@axes*1000
        tendon=across-m[1]*(.28+.72*forward/m[0])
        push+=bell(tendon,3.8)*bell(forward-.66*m[0],.4*m[0])*(.9 if leo else .56)
        push+=1.34*bell(across-m[1],7.3)*bell(forward-m[0],8.2)
        push-=.42*bell(across-m[1]-7.2,3.7)*bell(forward-m[0]+4,15)
    bank=bell(across-21,16)*bell(forward-44,28)+.58*bell(across+26,14)*bell(forward-51,37)
    push=push*dorsal-1.36*bank*(1-dorsal)
    push*=fade(forward,-10,24)*fade(forward,135,95)*fade(abs(out),40,24)
    # Narrow the transition at the wrist, preserving the reference contact points.
    local[:,1]-=across*.046*bell(forward,19)*fade(abs(across),60,40)
    local[:,2]+=push
    pts=start+.001*(local@axes.T)
    pts[:,0]*=sign
    arm['p']=pts


def maps(who,arm,j,painted):
    rng=np.random.default_rng(1579 if who=='leo' else 6947)
    size=768
    start,axes=palm_frame(j)
    pos=arm['p'].copy();pos[:,0]=abs(pos[:,0])
    # Keep deep palm folds off the dorsal side. Fine ridges and veins are
    # rendered in tangent space so the pattern follows the skin when bent.
    f,s,t=atlas(arm['uv'],arm['t'],(pos-start)@axes*1000,size,size)
    palmar=fade(t,0,-9)
    hand=fade(f,-12,8)*fade(f,129,102)*fade(abs(s),63,46)
    h=np.zeros_like(s)
    def groove(z,spread=.94):
        return bell(z,spread)-.31*bell(z-1.5,1.4)
    lines=groove(f-81+.16*s+.0038*s*s)*bell(s+9,32)
    lines+=.68*groove(f-64-.28*s+.002*s*s)*bell(s,33)
    lines+=.95*groove(s-7-.011*(f-41)**2)*bell(f-44,29)
    h-=.36*lines*palmar*hand
    h-=.17*groove(f+2+.13*s)*bell(s,29)
    veins=(bell(s-6-5*np.sin(.035*f),1.75)+.8*bell(s+13+.26*f+3*np.cos(f*.056),1.6))
    h+=(.125 if who=='leo' else .075)*veins*bell(f+5,89)*fade(t,1,12)
    for k in ('index','middle','ring','pinky','thumb'):
        for i in range(1,4):
            c=(j[k+'_0'+str(i)+'_l']-start)@axes*1000
            d=f-c[0]+.04*(s-c[1])**2
            depth=bell(s-c[1],7)*bell(t-c[2],15)
            h-=(.21*groove(d)+.12*groove(d-2.4,.74))*depth
    h+=rng.standard_normal(h.shape,dtype='f')*.041
    dv,du=np.gradient(cv2.GaussianBlur(h,(0,0),.53))
    n=unit(np.stack([-du,-dv,np.ones_like(du)],2))
    painted['Arms']['normal']=webp(n*127.5+127.5,quality=92)
    # A translucent crescent at the root, longitudinal ridges, a pale free edge.
    v,u=np.mgrid[0:1:192j,-1:1:128j]
    moon=fade(v+.22*u*u,.247,.172)
    edge=fade(v-.058*u*u,.84,.92)
    side=fade(abs(u),.74,1)+fade(v, .14,.0)
    fiber=np.sin(u*78+1.2*np.sin(v*2.1))+.5*np.cos(u*49+v)
    color=np.broadcast_to([225.,198.,209.],u.shape+(3,)).copy()
    color+=moon[...,None]*[3,15,15]+edge[...,None]*[12,31,22]-side[...,None]*[14,17,14]+1.4*fiber[...,None]
    painted['Nails']={'map':webp(color,quality=94)}
