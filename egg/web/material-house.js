// The shell supplies the room's night fade and the wet glazing normal.
import {material} from './materials.js'

export const paneEdge=`
      // A second optical path through the green edge of the curved panes.
      float rimDistance=abs(fract(atan(worldWet.x,worldWet.z)*3.8197186+.5)-.5)*1.833;
      float rim=1.-smoothstep(.004,.019,abs(rimDistance-.069));
      outgoingLight=mix(outgoingLight,vec3(.075,.31,.23)*(.32+outgoingLight.g),rim*.63);
      diffuseColor.a+=rim*.23;
`

export function oakFloor(keep,climate){
  const m=keep(material('oak',{color:0xba915f,scale:1.63}).clone())
  m.roughness=.48
  const base=m.onBeforeCompile
  m.customProgramCacheKey=()=> 'oak-floor-3'
  m.onBeforeCompile=function(s,r){
    base.call(this,s,r)
    s.uniforms.floorNight=climate.night
    s.fragmentShader='uniform float floorNight;\n'+s.fragmentShader.replace('vec3 surfaceSlope=vec3(0.);',`
      vec2 boards=vSurfacePos.xy;
      float row=floor(boards.y/.144);
      boards.x+=hashTile(vec2(row,1.83))*2.32;
      float id=hashTile(vec2(row,floor(boards.x/2.32)));
      vec2 pitch=vec2(2.32,.144);
      // Rare tangential cuts have a cathedral in the figure, not on every board.
      vec2 knot=fract(boards/pitch)-vec2(.53,.47);
      float taper=knot.x*1.72;
      float arch=exp(-9.*taper*taper-7.*knot.y*knot.y)*smoothstep(.75,.91,id);
      float rings=cos(59.*(knot.y*knot.y+.19*taper));
      diffuseColor.rgb*=1.-arch*(.21+.15*rings);
      vec2 seam=abs(fract(boards/pitch+.5)-.5)*pitch;
      vec2 px=max(vec2(.0001),fwidth(vSurfacePos.xy));
      // Integrate a 2.3 mm dark join over the pixel, even at a grazing view.
      vec2 edge=1.-max(vec2(0.),min(seam+.5*px,vec2(.00115))-max(seam-.5*px,vec2(-.00115)))/px;
      float gap=mix(.17,1.,min(edge.x,edge.y));
      diffuseColor.rgb*=mix(1.,gap,1.-smoothstep(8.,17.,length(vViewPosition)))*(.744+.465*id)*mix(vec3(1.02,1.,.94),vec3(.97,1.,1.06),fract(id*37.));
      diffuseColor.rgb*=1.-.34*smoothstep(6.3,7.,length(vSurfacePos.xy));
      // A dark evening floor keeps the eye on the people. Darken the perimeter
      // and leave the natural colour of the daylight material undisturbed.
      float rim=smoothstep(2.9,6.88,length(vSurfacePos.xy));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.86,.88,.84)*(.97-.3*rim),floorNight);
      vec3 surfaceSlope=vec3(0.);
    `).replace('surfaceRough=cr.a/surfaceReference.a;', 'surfaceRough=cr.a/surfaceReference.a*(.88+.22*fract(id*19.));')
      .replace('readSurface(p.xy,','readSurface(p.xy+vec2(id*1.89,.177*id),')
  }
  return m
}
