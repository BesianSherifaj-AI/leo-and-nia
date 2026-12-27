// Real world light, weather, exposure, ground and reflection probes.
// Camera at 14,1.55,9.18 looking at 14,1,7.35. Use a 24 degree FOV.
import * as T from '../../web/vendor/three.module.min.js'
import {material} from '../../web/materials.js'
import {contactPatch} from '../../web/materialwall.js'
import {workshop} from '../../web/joinery-parts.js'
import {materialCommand} from '../../web/substances.js'
export default function setup(s,{room,query,report}){
  if(query.has('debugSamples')){
    const r=room.picture.gl,ctx=r.getContext(),original=r.renderBufferDirect
    report.faults=[]
    r.renderBufferDirect=function(cam,world,geo,m,obj,group){
      const result=original.call(this,cam,world,geo,m,obj,group)
      const err=ctx.getError()
      if(err&&report.faults.length<3){
        const program=ctx.getParameter(ctx.CURRENT_PROGRAM),units={}
        if(program)for(let i=0;i<ctx.getProgramParameter(program,ctx.ACTIVE_UNIFORMS);i++){
          const u=ctx.getActiveUniform(program,i)
          if([ctx.SAMPLER_2D_ARRAY,ctx.SAMPLER_2D,ctx.SAMPLER_CUBE].includes(u.type))units[u.name]=ctx.getUniform(program,ctx.getUniformLocation(program,u.name))
        }
        report.faults.push({name:m.name,type:m.type,key:m.customProgramCacheKey().slice(0,44),err,units})
      }
      return result
    }
  }
  if(query.has('rack')){
    materialCommand(s,'Leo',{action:'save',name:'Sea jade',base:'jade',grain:27,ink:'#d4d9af',pattern:'sin(3*x+2*y)'})
    return
  }
  const root=new T.Group()
  room.picture.light.scene.add(root)
  root.position.set(14,.84,7.35)
  const shop=workshop(root,v=>v)
  const wood=material('walnut',{scale:.77,color:0x573825,wear:.23}),brass=material('brass')
  for(let i=0;i<7;i++)shop.box(wood,0,-.022,(i-3)*.154,1.75,.044,.152,.003)
  for(const x of [-.75,.75])for(const z of [-.43,.43])shop.box(wood,x,-.456,z,.067,.83,.067,.006)
  const list=(query.get('ids')||'brass,jade,glass,porcelain,oak,velvet,terracotta,granite').split(',')
  const sphere=new T.SphereGeometry(.096,80,48)
  for(const [i,id] of list.entries()){
    const m=material(id,id==='velvet'?{color:'#183864',scale:.085}:{wear:.08})
    const x=(i%4-1.5)*.286,z=i<4?-.25:.213,y=i<4?.096:0
    if(i<4)shop.box(wood,x,.048,z,.221,.096,.223,.009)
    shop.box(m,x,y+.018,z,.231,.036,.223,.008)
    const contact=contactPatch(root,o=>o,.198);contact.position.set(x,y+.03635,z)
    const ball=new T.Mesh(sphere,m)
    ball.position.set(x,y+.132,z)
    ball.castShadow=!m.transparent;ball.receiveShadow=true;root.add(ball)
  }
  shop.lathe(brass,.722,0,-.19,[[0,0],[.091,0],[.093,.01],[.087,.019],[.021,.03],[.012,.047],[.012,.44],[.016,.45],[0,.45]],48)
  shop.pipe(brass,[[.722,.41,-.19],[.704,.502,-.19],[.629,.518,-.19],[.584,.476,-.19]],.009)
  shop.lathe(brass,.584,.385,-.19,[[.106,0],[.109,.006],[.107,.012],[.089,.046],[.054,.079],[.018,.092],[0,.093]],48)
  shop.finish()
  const lamp=new T.PointLight(0xffc489,s.sky.hour>18?1.05:.11,1.8)
  lamp.position.set(.42,.44,.23)
  root.add(lamp)
  const bulb=new T.Mesh(new T.SphereGeometry(.033,32,20),material('warmlight'))
  bulb.position.set(.584,.389,-.19);root.add(bulb)
}
