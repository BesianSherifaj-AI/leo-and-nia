// Offline fixtures only. These use the exact same Python API as a blank resident draft.
const circles=`import math
def ring(x,y,z,a,b,n=24):
    return [[x+a*math.cos(i*math.pi*2/n),y,z+b*math.sin(i*math.pi*2/n)] for i in range(n)]
def oval(a,b,n=16):
    return [[a*math.cos(i*math.pi*2/n),b*math.sin(i*math.pi*2/n)] for i in range(n)]
`
export const trials={
chair:circles+`
seat=loft([ring(0,41,0,19,18,40),ring(0,42,0,22,21,40),ring(0,43.8,0,22.5,21.5,40),ring(0,45,0,22,21,40),ring(0,45.2,0,21.5,20.5,40),ring(0,44.2,0,17,16,40)])
show(scale(seat,[1.085,1,1]),"Saddle","walnut")
for i in [-1,1]:
    for j in [-1,1]:
        show(loft([ring(20*i,0,19*j,1.3,1.3),ring(15*i,32,14*j,2,2),ring(13*i,43,12*j,2.1,2.1)]),"Leg","walnut")
    show(sweep(oval(1.06,1.06),[[16*i,21,-15],[16*i,21,15]]),"Rail","walnut")
show(sweep(oval(1.1,1.1),[[-16,21,0],[16,21,0]]),"Brace","walnut")
for i in range(-3,4):
    a=1.65 if abs(i)==3 else .8
    show(loft([ring(4.9*i,44,-16+.6*i*i,a,a),ring(6.6*i,78,-21+1.01*i*i,a*.91,a*.91)]),"Spindle","walnut")
for j in [-1,1]:
    show(move(scale(sphere(1,20),[1.7,2.25,2.32]),24.2*j,75,-7.45),"End","walnut")
show(loft([[[2.2*i-.1*i*a,78-.025*i*i+b,-21+.112*i*i+a] for a,b in oval(2.37,4.45-.018*i*i,24)] for i in range(-11,12)]),"Crest","walnut")`,
pot:circles+`
body=scale(revolve([[0,0],[5,0],[5.3,.3],[5.4,.7],[6.5,1.2],[7.6,2.4],[8.3,4],[8.5,5.7],[8.25,7.5],[7.6,9],[6.4,10.35],[4.4,11.3],[4.4,11.8],[4,11.8],[4,11],[6,10],[7.3,8.4],[8,6],[7.9,4.3],[7,2.4],[5,1],[0,1]]),[.94,1,.94])
def spout(d):
    def lip(x,y,r,t):
        shift=d if x>15 else -d if x<7 else 0
        return [[x-math.sin(t)*a+shift,y+math.cos(t)*a,b] for a,b in oval(r-d,r-d,24)]
    path=[[6.2,5.4,2.3,.26],[7.8,6,1.98,.53],[9.1,7.1,1.55,.88],[10,8.5,1.3,1.03],[10.9,10,1.1,.94],[12.1,11.35,.91,.64],[13.3,12,.79,.37],[14.5,12.34,.65,.14],[15.35,12.46,.57,-.14],[15.8,12.53,.58,-.49]]
    return loft([lip(x,y,r,t) for x,y,r,t in path])
show(difference(union(body,spout(0)),spout(.175)),"Vessel","jade")
show(revolve([[0,-.2],[4.8,-.2],[5,-.1],[5,.14],[0,.14]]),"Foot","terracotta")
show(revolve([[0,11.75],[4.6,11.75],[4.5,12.05],[3,12.5],[1,12.66],[.78,12.73],[.71,12.88],[.75,13.05],[1.05,13.27],[1.19,13.48],[1.22,13.7],[1.16,13.96],[.97,14.15],[.68,14.25],[.32,14.29],[0,14.3]]),"Lid","jade")
show(move(torus(4.56,.12),0,11.87,0),"Rim","brass")
for i in [-1,1]:
    show(move(rotate(cylinder(1.08,2.3),90,40.35,0),4.35*i,9.65,5.1*i),"Pivot","jade")
    show(move(rotate(cylinder(.83,.23),90,40.35,0),5.15*i,9.65,6.09*i),"Cap","brass")
    show(move(rotate(cylinder(.46,.14),90,40.35,0),5.27*i,9.65,6.23*i),"Pin","walnut")
def arch(t):
    a=math.cos(t)*(1+.23*math.sin(t))
    return [4.8*a,9.6+10.45*math.sin(t),5.65*a]
path=[arch(i*.098175) for i in range(33)]
show(joint(sweep(oval(.6,.63),path),[0,9.6,0],[4.8,0,5.65],65),"Handle","walnut")`,
gear:`import math
rim=revolve([[0,-.51],[5.85,-.51],[6,-.72],[6.9,-.72],[7,-.61],[7,.61],[6.9,.72],[6,.72],[5.85,.51],[0,.51]],360,96)
def tooth_ring(y,k):
    return [[x*k,y,6.99+z*k] for x,z in [[-.56,-.6],[.56,-.6],[.46,.35],[.39,.64],[.32,.7],[-.32,.7],[-.39,.64],[-.46,.35]]]
tooth=loft([tooth_ring(-.71,.89),tooth_ring(-.64,1),tooth_ring(.64,1),tooth_ring(.71,.89)])
teeth=array(tooth,28,[0,0,0],360/28)
hub=revolve([[0,-1.2],[2.15,-1.2],[2.25,-1.1],[2.25,-.66],[2.4,-.51],[2.4,.51],[2.25,.66],[2.25,1.1],[2.15,1.2],[0,1.2]])
disc=union(rim,teeth,hub)
holes=array(move(cylinder(1.45,3, n=36),0,0,4.28),5,[0,0,0],72)
show(joint(rotate(difference(disc,holes,cylinder(1.15,4)),70,0,0),[0,0,0],[0,0,1]),"Wheel","brass")`,
fox:circles+`
show(cylinder(6,2),"Plinth","terracotta")
def carved(y):
    a=math.pi*2/56
    def ridge(t):
        return .15*math.sin(9*t+2.3*math.sin(y*.47))+.075*math.sin(19*t+4*math.sin(y*.47)+y*.7)+.09*math.cos(5*t-y*.55)
    def pt(t):
        r=4.03+.57*math.sin(.58*y-1)+ridge(t)
        return [r*math.cos(t),y,r*math.sin(t)+.63*math.sin(.52*y)]
    return [pt(i*a) for i in range(56)]
neck=loft([carved(1+.75*i) for i in range(17)])
head=move(scale(sphere(5,40),[1.01,.81,.94]),0,14,0)
muzzle=loft([[[x*a,13+y*b,z] for x,y in oval(1,1,28)] for z,a,b in [[1,4,3.4],[3.5,3,2.7],[5.5,2.12,1.55],[7.2,1.3,1.09],[8.4,.94,.89]]])
for i in [-1,1]:
    ear=loft([ring(2.7*i,15.5,0,2.45,1.68),ring(3.1*i,17.5,0,2.13,1.58),ring(3.48*i,19,0,1.66,1.17),ring(3.95*i,20.8,-.21,1.02,.72),ring(4.53*i,22.2,-.54,.38,.25),ring(4.6*i,22.4,-.6,.12,.1)])
    head=union(head,ear)
    hollow=move(scale(sphere(1,24),[1.25,2.4,.8]),3.75*i,19.35,.66)
    brow=move(rotate(scale(sphere(1,20),[1.15,.21,.49]),0,25*i,8*i),2.6*i,15.12,3.32)
    head=union(difference(head,hollow),brow)
    socket=move(rotate(scale(sphere(.9,24),[1.18,.68,.83]),0,28*i,12*i),2.52*i,14.53,3.89)
    head=difference(head,socket)
    show(move(rotate(scale(sphere(.79,24),[1,.58,.47]),0,28*i,15*i),2.45*i,14.53,3.45),"Eye","walnut")
    tuft=loft([ring(5.45*i,10.7,-.8,.1,.1),ring(3.8*i,12,0,1.55,2.4),ring(3.7*i,14,0,1.4,2.1),ring(3.1*i,15.5,0,.75,.9)])
    head=union(head,tuft)
show(union(neck,head,muzzle,move(scale(sphere(2,28),[1.2,.64,1.66]),0,12.13,4.34)),"Portrait","terracotta")
show(move(scale(sphere(1,28),[1,.65,.63]),0,13.35,8.27),"Nose","walnut")`,
lamp:`import math
show(revolve([[0,0],[8,0],[8.2,.2],[8.2,2.1],[8,2.4],[4.5,2.4],[3.2,2.8],[2.3,3.5],[1.7,5],[1.3,8],[1.15,12],[1.1,16],[1.3,19],[1.8,21],[2.6,22.5],[0,22.5]]),"Stem","brass")
p=[[14*math.cos(i*.04909),21+11*math.sin(i*.04909)] for i in range(32)]
show(revolve(p+[[0,32],[0,31.6]]+[[13.73*math.cos(i*.04909),21+10.6*math.sin(i*.04909)] for i in range(31,-1,-1)],360,60),"Shade","amber enamel")
show(move(cylinder(13.75,.32),0,20.86,0),"Diffuser","opal light")
show(move(sphere(.95,28),0,32,0),"Finial","brass")
show(move(cylinder(.7,1.1),4.6,2.8,2),"Switch","brass")`,
bridge:circles+`
for i in [-1,1]:
    for level in range(4):
        for j in [-1,1]:
            span=27-level*.5
            offset=(1 if level%2 else -1)*4
            show(move(bevel(box(28-level,6.95,span-j*offset),.42),102*i,level*7+3.5,j*(13.6-level*.25)+offset*.5),"Ashlar","stone")
show(move(box(222,5,42),0,30.5,0),"Deck","#923e2b")
for j in [-1,1]:
    show(move(box(222,1,1),0,39,17*j),"Rail","#743427")
    show(move(array(box(.68,6,.68),35,[6.4,0,0]),-109,36,17*j),"Balusters","#83392a")
    show(move(array(rotate(cylinder(.72,1,n=10),90,0,0),35,[6.4,0,0]),-109,30.6,21*j),"Bolts","#72352b")
    show(move(array(box(1.2,4.9,1),19,[11.8,0,0]),-106,30.5,21*j),"Gussets","#a0442b")
    show(sweep([[-2.4,-3.35],[2.4,-3.35],[2.4,3.35],[-2.4,3.35]],[[5*i,32+71*(1-(i/20)**2),20*j] for i in range(-20,21)]),"Arch","#a44b33")
    for i in range(-9,10,2):
        h=71*(1-(i/10)**2)
        show(move(cylinder(.45,h,n=8),10*i,32+h/2,20*j),"Hanger","steel")
for i in range(-8,9,2):
    show(move(box(2,2,42),10*i,32+71*(1-(i/10)**2),0),"Tie","#843d2b")
    if i<8:
        for j in [-1,1]:
            show(sweep(oval(.72,.72,8),[[10*i,32+71*(1-(i/10)**2),19*j],[10*i+20,32+71*(1-((i+2)/10)**2),-19*j]]),"Truss","#8c402b")`
}
