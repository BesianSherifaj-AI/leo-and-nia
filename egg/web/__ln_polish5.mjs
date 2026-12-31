// Private V4 Studio05. Executed only from the approved attachment's prepare
// callback after the original receipt, skin, bind and hierarchy checks.
import {status,exportHash} from './__ln_preview.mjs'
import {installStudioPolish} from './__ln_polish.mjs'
import {fitLeoSleeves} from './__ln_sleeves.mjs'

const source={
  "leo": {
    "position": "9649ca6680bf16101397eb70c53a41604d1f88962476689ad20907aafa563d69",
    "normal": "5328084e53cccbaaf6d4021d43bdb43fa1585fb13464cc85131ba1ddf694de0a",
    "skinIndex": "bb91c633fa35db4bf4b31f32b8fc58a5ec974692dbd37cc86dcb7e8ba8a8c529",
    "skinWeight": "1a7c5311a4d91c9b876209a350d00fb2032bcbae18ffdba630e95b5bc7d493a2",
    "color": "7aafa82b6545ce784d4f5283525432967718e1d2fd778866051d5dcedb838af4",
    "index": "46c3584196e08dff8fe9784de445a90c6382233d48062467d6f017ca91a89b12"
  },
  "nia": {
    "position": "b7d5b632df44d5eb16165626a3c1fe4bb56c7f245b9bb0caef03a4ca6c40c960",
    "normal": "6b796ae190b8a97ab314102931c6165c9dda9e03c224aa60163deacd1c2b6433",
    "skinIndex": "0f1baa6495f2984c402e5564c44a95dc08de94b94c5db4363c4197af343f5a2a",
    "skinWeight": "56669627e1dd7d1f3fbe89f11aaf8604cb103c3a669fe1e07aa11c1fd07cfbfe",
    "color": "f3f8c5add7e7612dc507cc6ffba673d4e740f8dde0962f53e55e147e3c4684fc",
    "index": "46c3584196e08dff8fe9784de445a90c6382233d48062467d6f017ca91a89b12"
  }
}
const fitted={
  "leo": {
    "position": "4de7d048099a55f734a95b9831945b08beeadb29161eedf6712327b7dca24e2d",
    "normal": "8ea812478beecfa9fcf1e4ae70ca453f82bc1baaf9158e9de3ff74b32dd2320f",
    "count": 2680,
    "um": 22297,
    "weights": {
      "before": "1a7c5311a4d91c9b876209a350d00fb2032bcbae18ffdba630e95b5bc7d493a2",
      "after": "f816de41ed621ecf995f0eaeeb9acd0cdc2a642aba099141a466e02f058e3004",
      "count": 260,
      "left": 130,
      "right": 130,
      "peakMillionths": 118002
    }
  },
  "nia": {
    "position": "444ec7474568fc9db06931abafb997074635b47750fa79e5693ee568ecb2f08f",
    "normal": "fdc1ba965fe5fc79226309111b43477320017fa724b47679348e2d878cd11f27",
    "count": 2576,
    "um": 9587,
    "weights": {
      "before": "56669627e1dd7d1f3fbe89f11aaf8604cb103c3a669fe1e07aa11c1fd07cfbfe",
      "after": "5f0808005e539816ff2b53e61d289914b9a7847ed5188adf8b23705c97bb873d",
      "count": 310,
      "left": 155,
      "right": 155,
      "peakMillionths": 116954
    }
  }
}
// Bind-space garment paint. Each triple links homologous left and right
// shirt vertices to a signed Chest-to-UpperArm transfer in millionths.
// Static, fitted off-line on the approved V4 contour. No pose work here.
function fitLeoShoulders({geometry:g,skeleton,isSkinnedMesh}){
  const w=g.attributes.skinWeight,j=g.attributes.skinIndex,p=g.attributes.position
  if(!isSkinnedMesh||skeleton.bones.length!==53||p.count!==16112||w.itemSize!==4||
      !(w.array instanceof Float32Array)||w.version!==0)throw Error('V4 shoulder source')
  const pairs=[352,368,24327,353,367,49971,354,366,20226,384,400,118002,385,399,110798,386,398,70061,401,415,60958,402,414,4780,835,1461,-4508,837,1459,-2237,838,1458,8866,839,1457,52399,840,1456,73706,841,1455,79606,842,1454,42929,865,1487,-45519,866,1486,-46224,867,1485,7226,868,1484,43166,869,1483,47880,870,1482,31339,871,1481,4754,893,1515,-47371,894,1514,-28191,895,1513,-2176,896,1512,14733,897,1511,16146,898,1510,3749,899,1509,-3460,920,1544,-9685,921,1543,-7721,922,1542,-2782,923,1541,2295,924,1540,4692,925,1539,3483,926,1538,-2370,4929,4960,41393,4931,4963,77853,4932,4958,13477,4933,4961,64585,4935,4959,14097,4965,4992,24364,4993,5026,67175,4994,5028,60288,4995,5029,68830,4996,5024,45275,4997,5027,49119,4999,5025,19332,5030,5058,3096,5031,5060,54215,5033,5059,1869,5830,7000,3725,5838,6992,29669,5839,6995,-4505,5840,6990,51842,5841,6993,26728,5842,6988,54732,5843,6991,54995,5844,6986,38107,5845,6989,53748,5847,6987,38314,5849,6985,4645,5892,7050,-16649,5893,7053,-33487,5894,7048,-18626,5895,7051,-41060,5896,7046,22036,5897,7049,-8932,5898,7044,47074,5899,7047,21473,5900,7042,42444,5901,7045,27320,5902,7040,9862,5903,7043,11310,5904,7038,1945,5905,7041,-6845,5946,7108,-20959,5947,7111,-459,5948,7106,-25662,5949,7109,-9630,5950,7104,-21107,5951,7107,-13708,5952,7102,2185,5953,7105,-3413,5954,7100,12697,5955,7103,3446,5956,7098,8689,5957,7101,3585,5958,7096,-9208,5959,7099,-4396,6002,7164,-6051,6004,7162,-5584,6006,7160,-2621,6008,7158,-1063,6010,7156,-1390,6012,7154,-5160,6014,7152,-2369,12629,12644,100392,12630,12643,82688,12631,12642,19488,12645,12660,45831,12646,12659,-882,12989,13560,1739,12992,13557,-2708,12993,13556,42258,12994,13555,98328,12995,13554,102544,12996,13553,85562,12997,13552,18920,13020,13585,-19961,13021,13584,9030,13022,13583,41678,13023,13582,65672,13024,13581,52781,13025,13580,14712,13047,13614,-16050,13048,13613,-67066,13049,13612,-22810,13050,13611,15068,13051,13610,29562,13052,13609,21226,13053,13608,-6679,13054,13607,-2048,13075,13642,-21023,13076,13641,-15325,13077,13640,-4538,13078,13639,6118,13079,13638,10194,13080,13637,5680,13081,13636,-7001]
  const seen=new Set(),names=skeleton.bones.map(b=>b.userData.profileName)
  for(let k=0;k<pairs.length;k+=3){
    const i=pairs[k],r=pairs[k+1],delta=pairs[k+2]/1000000
    if(Math.hypot(p.getX(i)+p.getX(r),p.getY(i)-p.getY(r),p.getZ(i)-p.getZ(r))>.003||
      p.getX(i)*p.getX(r)>=0||Math.abs(delta)>.12)throw Error('V4 shoulder symmetry')
    for(const v of [i,r]){
      let a=-1,c=-1,total=0
      if(seen.has(v))throw Error('V4 shoulder repeat')
      seen.add(v)
      for(let h=0;h<4;h++){
        const id=names[j.getComponent(v,h)],val=w.getComponent(v,h)
        if(val>0&&id==='Chest')c=h
        if(val>0&&id==='UpperArm.'+(p.getX(v)>0?'L':'R'))a=h
        total+=val
      }
      if(a<0||c<0||!(Math.abs(total-1)<.000001))throw Error('V4 shoulder palette')
      const sum=()=>w.getX(v)+w.getY(v)+w.getZ(v)+w.getW(v)
      const A=w.getComponent(v,a),C=w.getComponent(v,c)
      w.setComponent(v,a,A+delta);w.setComponent(v,c,C-delta)
      for(let h=0;sum()!==total&&h<4;h++){
        const val=w.getComponent(v,h)
        if(val>0)w.setComponent(v,h,val+(total-sum()))
      }
      if(sum()!==total)throw Error('V4 shoulder sum')
      if(!(w.getComponent(v,a)>0&&w.getComponent(v,c)>0))throw Error('V4 shoulder bounds')
    }
  }
  w.needsUpdate=true
  return seen.size
}
// Bind-space garment paint. Each tuple links homologous left and right
// shirt vertices to signed Chest-to-UpperArm and Spine.02-to-Forearm transfers in millionths.
// Static, fitted off-line on the approved V4 contour. No pose work here.
function fitNiaShoulders({geometry:g,skeleton,isSkinnedMesh}){
  const w=g.attributes.skinWeight,j=g.attributes.skinIndex,p=g.attributes.position
  if(!isSkinnedMesh||skeleton.bones.length!==53||p.count!==16112||w.itemSize!==4||
      !(w.array instanceof Float32Array)||w.version!==0)throw Error('V4 shoulder source')
  const pairs=[352,368,1756,797,384,400,82155,34800,385,399,73111,34591,386,398,55464,28890,387,397,18348,11431,401,415,52338,11871,402,414,28246,13671,837,1459,3580,-663,838,1458,72011,-27099,839,1457,27385,29819,840,1456,51802,34429,841,1455,102697,3797,842,1454,43408,26735,843,1453,5154,3711,864,1488,-4019,-2252,865,1487,-49729,-726,866,1486,-25553,5723,867,1485,11307,12963,868,1484,35533,15098,869,1483,40103,16375,870,1482,29713,15628,871,1481,7836,1599,872,1480,-310,-226,891,1517,-2953,-1445,892,1516,-39232,-19649,893,1515,-35943,-17433,894,1514,-21691,-10346,895,1513,-6185,-4830,896,1512,2183,292,897,1511,3829,3134,898,1510,2000,-395,899,1509,-9654,-4655,900,1508,-20774,-12247,901,1507,-4572,-2723,919,1545,-8273,-2474,920,1544,-15818,-7226,921,1543,-12990,-5670,922,1542,-13988,-1543,923,1541,-11609,-2083,924,1540,-5129,-3988,925,1539,-9770,689,926,1538,-6719,-2531,927,1537,-7161,-4764,928,1536,-9168,-6604,929,1535,-20701,-629,4931,4963,48960,24595,4933,4961,54187,13255,4935,4959,36933,2705,4965,4992,9095,4367,4993,5026,103955,12102,4994,5028,93578,10717,4995,5029,55037,34093,4996,5024,99107,1321,4997,5027,58121,36949,4998,5022,41833,890,4999,5025,86835,3858,5030,5058,21058,12465,5031,5060,49398,15274,5033,5059,76136,-16976,5035,5057,978,163,5836,6994,18997,-11059,5838,6992,47116,19445,5840,6990,39008,24895,5841,6993,30815,11056,5842,6988,54854,32048,5843,6991,62241,12671,5844,6986,49274,33594,5845,6989,60529,18899,5846,6984,48605,2013,5847,6987,37893,22492,5848,6982,2045,0,5849,6985,5805,4612,5891,7055,-13349,-6785,5892,7050,-11002,-6622,5893,7053,-26627,-14598,5894,7048,5183,1427,5895,7051,-19787,-7069,5896,7046,31149,10209,5897,7049,4874,616,5898,7044,36887,18315,5899,7047,17550,7062,5900,7042,35442,18767,5901,7045,20775,8478,5902,7040,16112,9443,5903,7043,7721,7602,5905,7041,-4445,-2714,5944,7110,-29413,-3797,5945,7113,-9448,-4565,5946,7108,-29675,-15229,5947,7111,-20288,-9515,5948,7106,-26091,-14795,5949,7109,-26820,-12455,5950,7104,-14082,-8202,5951,7107,-17894,-10835,5952,7102,-9361,4547,5953,7105,-11606,-6349,5954,7100,3390,1412,5955,7103,-5900,-3223,5956,7098,-4289,5075,5957,7101,-5865,-2404,5958,7096,-7315,-4052,5959,7099,-8572,-4234,5960,7094,-9699,-5603,5961,7097,-14414,-7660,5962,7092,-5457,-2826,5963,7095,-12436,-6758,5965,7093,-8807,-4228,6000,7166,-967,-408,6002,7164,-11041,-4719,6004,7162,-11819,-5127,6006,7160,-12371,-4638,6008,7158,-6791,-4491,6010,7156,-5447,-2990,6012,7154,-8374,-1418,6014,7152,-8469,-4332,6016,7150,-11299,-5824,6018,7148,-8239,-4293,12629,12644,57541,11640,12630,12643,40118,15562,12631,12642,21346,11757,12645,12660,36434,17660,12992,13557,61657,627,12993,13556,59355,10197,12994,13555,116954,7949,12995,13554,80033,36051,12996,13553,92497,15562,12997,13552,70300,890,13019,13586,-352,-331,13020,13585,11390,-19580,13021,13584,6055,9132,13022,13583,50348,11056,13023,13582,46906,27393,13024,13581,51064,23282,13025,13580,38656,3336,13026,13579,8919,3820,13046,13615,-4353,-2427,13047,13614,-43955,-19259,13048,13613,-33232,-10041,13049,13612,-6644,-3778,13050,13611,13242,3741,13051,13610,19088,9006,13052,13609,20807,8705,13053,13608,10020,1215,13054,13607,-13243,-7907,13055,13606,-7374,-4671,13074,13643,-31694,-6796,13075,13642,-30691,-13172,13076,13641,-21927,-11087,13077,13640,-16516,-8439,13078,13639,-9081,-4136,13079,13638,-4977,-2730,13080,13637,-4300,-2989,13081,13636,-8584,-4644,13082,13635,-14496,-8151,13083,13634,-30816,-4028]
  const seen=new Set(),names=skeleton.bones.map(b=>b.userData.profileName)
  for(let k=0;k<pairs.length;k+=4){
    const i=pairs[k],r=pairs[k+1],delta=pairs[k+2]/1000000,aux=pairs[k+3]/1000000
    if(Math.hypot(p.getX(i)+p.getX(r),p.getY(i)-p.getY(r),p.getZ(i)-p.getZ(r))>.003||
      p.getX(i)*p.getX(r)>=0||Math.abs(delta)>.12||Math.abs(aux)>.05)throw Error('V4 shoulder symmetry')
    for(const v of [i,r]){
      let f=-1,s=-1,a=-1,c=-1,total=0
      if(seen.has(v))throw Error('V4 shoulder repeat')
      seen.add(v)
      for(let h=0;h<4;h++){
        const id=names[j.getComponent(v,h)],val=w.getComponent(v,h)
        if(val>0&&id==='Chest')c=h
        if(val>0&&id==='UpperArm.'+(p.getX(v)>0?'L':'R'))a=h
        if(val>0&&id==='Spine.02')s=h
        if(val>0&&id==='Forearm.'+(p.getX(v)>0?'L':'R'))f=h
        total+=val
      }
      if(a<0||c<0||!(Math.abs(total-1)<.000001))throw Error('V4 shoulder palette')
      const sum=()=>w.getX(v)+w.getY(v)+w.getZ(v)+w.getW(v)
      const A=w.getComponent(v,a),C=w.getComponent(v,c)
      w.setComponent(v,a,A+delta);w.setComponent(v,c,C-delta)
      if(aux){
        if(f<0||s<0)throw Error('V4 shoulder support')
        w.setComponent(v,f,w.getComponent(v,f)+aux)
        w.setComponent(v,s,w.getComponent(v,s)-aux)
      }
      for(let h=0;sum()!==total&&h<4;h++){
        const val=w.getComponent(v,h)
        if(val>0)w.setComponent(v,h,val+(total-sum()))
      }
      if(sum()!==total)throw Error('V4 shoulder sum')
      if(!(w.getComponent(v,a)>0&&w.getComponent(v,c)>0&&(!aux||(w.getComponent(v,s)>0&&w.getComponent(v,f)>0))))throw Error('V4 shoulder bounds')
    }
  }
  w.needsUpdate=true
  return seen.size
}
// Limit this optional correction to mixed chest/upper-arm rows of each
// detached knit. Leave the joint IDs and occupied influence slots intact.
function inspectRows(source,candidate,skeleton,id){
  const {skinIndex:j,skinWeight:w,color:c,position:p}=source.attributes
  const v=candidate.attributes.skinWeight
  const labels=skeleton.bones.map(b=>b.userData.profileName)
  check(w.array instanceof Float32Array&&v.array instanceof Float32Array&&w.itemSize===4&&v.itemSize===4&&w.count===v.count)
  let count=0,max=0,left=0,right=0
  for(let i=0;i<w.count;i++){
    const side=p.getX(i)>0?'.L':'.R'
    let chest=false,arm=false,allowed=true,changed=false,sum=0
    for(let k=0;k<4;k++){
      const a=w.getComponent(i,k),b=v.getComponent(i,k)
      check(Number.isFinite(b)&&b>=0&&b<=1&&((a>0)===(b>0)))
      sum+=b
      if(!a)continue
      const key=labels[j.getComponent(i,k)]
      if(key==='Chest')chest=true
      else if(key==='UpperArm'+side)arm=true
      else if(key!=='Spine.02'&&key!=='Forearm'+side)allowed=false
      if(a!==b)changed=true
      max=Math.max(max,Math.abs(a-b))
    }
    check(Math.abs(sum-1)<=.000002)
    if(!changed)continue
    check(chest&&arm&&allowed&&(id==='leo'?[11,56,71]:[97,27,19]).every((v,k)=>c.array[4*i+k]===v))
    count++
    if(side==='.L')left++
    else right++
  }
  return {count,left,right,peakMillionths:Math.round(max*1e6)}
}

const receipts=new WeakMap()
function check(ok){if(!ok)throw Error('Studio05 garment mismatch')}
function ready(id,spec){
  const state=status()[id]
  check(state?.id===id&&state.status==='loading'&&!state.prepared&&state.hash===spec.sha256)
  return state.hash
}
async function verify(g,pins){
  const attributes={...g.attributes,index:g.index}
  // Preparation hands the joint IDs over as floats. The pin is of the bytes they came from.
  const bytes=(key,a)=>key==='skinIndex'&&a instanceof Float32Array&&a.every(x=>x===(x&255))?Uint8Array.from(a):a
  await Promise.all(Object.entries(pins).map(([key,pin])=>exportHash(bytes(key,attributes[key].array),pin)))
}

export function sleeveReceipt(scene){
  const receipt=receipts.get(scene)
  check(receipt)
  return receipt
}

export function studioPrepare(prepare,spec,hairDye){
  check(typeof prepare==='function'&&spec?.version==='v4'&&['Leo','Nia'].includes(spec.body))
  const id=spec.body.toLowerCase()
  return async scene=>{
    const verifiedHash=ready(id,spec)
    check(!receipts.has(scene))
    const meshes=[]
    scene.traverse(o=>{if(o.isMesh)meshes.push(o)})
    const outfit=meshes[0]
    check(meshes.length===4&&outfit.material.name==='Studio outfit')
    const g=outfit.geometry,pins=source[id]
    const {position:p,normal:n}=g.attributes
    check(p.version===0&&n.version===0&&p.count===16112&&n.count===p.count)
    await verify(g,pins)
    // Use the reviewed Studio04 materials. The caller owns
    // disposal on any prepare failure, before the preview has ever mounted.
    installStudioPolish(scene,spec,hairDye)
    let count=0,max=0
    const fit=fitted[id],knit=Object.freeze(fit.weights)
    const target={...pins,position:fit.position,normal:fit.normal}
    {
      check(pins.skinWeight===knit.before)
      target.skinWeight=knit.after
    }
    {
      // Validate a detached buffer copy before committing to the unmounted
      // Three scene. Both GLB sources and active models remain untouched.
      const temp=g.clone()
      try{
        const candidate={geometry:temp,skeleton:outfit.skeleton,isSkinnedMesh:outfit.isSkinnedMesh}
        check(fitLeoSleeves(candidate,{enabled:true,who:id,version:spec.version,verifiedHash}))
        await verify(temp,{...target,skinWeight:pins.skinWeight})
        {
          const paint=id==='leo'?fitLeoShoulders:fitNiaShoulders
          check(paint(candidate)===knit.count)
          const result=inspectRows(g,temp,outfit.skeleton,id)
          check(Object.entries(result).every(([key,v])=>knit[key]===v))
          await verify(temp,target)
        }
        const q=temp.attributes.position
        for(let i=0;i<p.count;i++){
          const d=Math.hypot(q.getX(i)-p.getX(i),q.getY(i)-p.getY(i),q.getZ(i)-p.getZ(i))
          if(d>0)count++
          max=Math.max(d,max)
        }
        check(count===fit.count&&Math.round(max*1e6)===fit.um)
        ready(id,spec)
        {
          g.attributes.skinWeight.array.set(temp.attributes.skinWeight.array)
          g.attributes.skinWeight.needsUpdate=true
        }
        p.array.set(q.array)
        n.array.set(temp.attributes.normal.array)
        p.needsUpdate=n.needsUpdate=true
      }finally{temp.dispose()}
    }
    await verify(g,target)
    ready(id,spec)
    const result=await prepare(scene)
    await verify(g,target)
    ready(id,spec)
    receipts.set(scene,Object.freeze({id,before:pins.position,after:target.position,normal:target.normal,
      vertices:count,maxMicrometres:Math.round(max*1e6),weights:knit}))
    return result
  }
}
