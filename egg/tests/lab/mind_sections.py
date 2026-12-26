"""Read-only views of measured voxel cells. No design is generated here."""
from html import escape
from collections import Counter

def material(name):
    name=name.lower()
    for term,color in (("door","#964822"),("gate","#a2572e"),("window","#6bb9c5"),("pane","#6bb9c5"),
                       ("glass","#6bb9c5"),("brick","#b76249"),("stone","#7e8b91"),("plank","#bf9354"),
                       ("wire","#d7503c"),("lever","#efcc5b"),("roof","#76596e"),("slate","#596672")):
        if term in name:return color
    return "#74906c"

def sections(cells):
    points=[(*map(int,xyz.split(',')),v[0]) for xyz,v in cells.items()]
    if not points:return ""
    svg=['<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="1060" viewBox="0 0 1440 1060">',
         '<rect width="100%" height="100%" fill="#f8f6ee"/><g font-family="sans-serif" fill="#234247" font-size="22">']
    min_y=min(t[1] for t in points)
    for j,(label,project) in enumerate([
        ("From above",lambda x,y,z:(x,z,y)),
        ("Lowest layer",lambda x,y,z:(x,z,-y) if y==min_y else None),
        ("From the south",lambda x,y,z:(x,-y,z)),
        ("From the east",lambda x,y,z:(-z,-y,x))]):
        view={}
        for x,y,z,name in points:
            result=project(x,y,z)
            if result:
                u,v,depth=result
                if (u,v) not in view or view[u,v][0]<depth:view[u,v]=(depth,name)
        left,top=28+j%2*716,38+j//2*468
        lo=min(u for u,v in view);hi=max(u for u,v in view)
        bottom=min(v for u,v in view);end=max(v for u,v in view)
        size=min(667/(1+hi-lo),378/(1+end-bottom))
        svg.append(f'<text x="{left}" y="{top}" font-weight="bold">{label}</text>')
        for (u,v),(_,name) in view.items():
            x=left+(u-lo)*size;y=top+26+(v-bottom)*size
            svg.append(f'<rect x="{x:.2f}" y="{y:.2f}" width="{size:.2f}" height="{size:.2f}" fill="{material(name)}" stroke="#fff" stroke-width="0.8"><title>{escape(name)}</title></rect>')
    for j,(kind,count) in enumerate(Counter(p[3] for p in points).most_common(10)):
        x=32+j%5*282;y=968+j//5*44
        svg.append(f'<rect x="{x}" y="{y}" width="20" height="20" fill="{material(kind)}"/><text x="{x+30}" y="{y+18}" font-size="18">{count} {escape(kind[:19])}</text>')
    return ''.join(svg)+"</g></svg>"
