"""Hash actual depth records and rendered pairs across reproducible body poses."""
from isolated import fixture
from playwright.sync_api import sync_playwright
import hashlib,json
with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    p=browser.new_page()
    p.add_init_script("window.__SIM_ENGINE='isolated'")
    p.route('**/*',fixture)
    p.goto('http://sim.test/')
    results=p.evaluate("""()=>{
        const {sims,body,advance,scene,capture}=rig, seen=[],frames=[];
        for(let i=0;i<72;i++){
            for(const [j,a] of sims.entries()){
                a.angle=(i+j*3)*.349;
                a.aim=Math.sin(i*.28+j)*.52;a.tilt=Math.cos(i*.2)*.55;
                if(i%12===0)body.act(a,{type:'posture',posture:['stand','sit','stand','lie','crouch','bend'][i/12]});
            }
            for(let k=0;k<12;k++)advance(1/60);
            scene.updateMatrixWorld();
            for(const a of sims){
                body.sense(a);seen.push(a.sight);
                if(i%12===0)frames.push(capture(a));
            }
        }
        return {seen,frames};
    }""")
    for k,v in results.items():print(k,len(v),hashlib.sha256(json.dumps(v,sort_keys=True).encode()).hexdigest())
    count=p.evaluate("""async()=>{
        const {Raycaster,Vector3}=await import('three');
        const {sightFilter}=await import('./sight.js');
        const {people,sims,objects,scene,advance}=rig;
        const filter=sightFilter(),ray=new Raycaster();
        const origin=new Vector3(),point=new Vector3();
        let seed=1435;
        const rand=()=>((seed=1664525*seed+1013904223>>>0)/4294967296);
        let rays=0;
        for(let i=0;i<32;i++){
            const a=sims[i%2];
            a.angle=rand()*6.28;
            for(let j=0;j<8;j++)advance(1/60);
            scene.updateMatrixWorld();
            a.eye.getWorldPosition(origin);
            const roots=[...objects.map(o=>o.group),...people.filter(b=>b!==a).map(b=>b.person),
                         ...a.person.children.filter(c=>c!==a.head)];
            const meshes=[];
            for(const root of roots)root.traverse(m=>{if(m.isMesh)meshes.push(m)});
            filter.build(roots);
            for(let j=0;j<128;j++){
                meshes[Math.floor(rand()*meshes.length)].getWorldPosition(point);
                point.x+=.1*(rand()-.5);point.y+=.1*(rand()-.5);
                ray.set(origin,point.sub(origin).normalize());ray.near=.008;ray.far=j%3?14:rand()*5;
                const base=ray.intersectObjects(roots,true).find(h=>h.object.visible&&!h.object.material?.transparent);
                const opt=filter.first(ray);
                if(base?.object!==opt?.object||(base&&base.point.distanceTo(opt.point)>1e-6))
                    throw Error('first hit changed on ray '+rays);
                rays++;
            }
        }
        return rays;
    }""")
    print('First hits equal to Three.js',count)
    browser.close()