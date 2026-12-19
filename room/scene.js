import { dress } from './avatars/rig.js';
import { runtime } from './runtime.js';
import { mountLab } from './lab.js';
import { makeArms, makeFruit } from './hands.js';

import { makeBoard } from './board.js';
import { createPhysical } from './physical.js';
import {buildCounter} from './console.js';
import {makeArena} from './arena.js';
import { mountChat } from './chat.js';
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const canvas = document.querySelector('canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcee7f1);
scene.fog = new THREE.FogExp2(scene.background, 0.013);

// A single floor. The faint metre lines are part of the surface.
function floorTexture() {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 512;
  const ctx = tile.getContext('2d');
  ctx.fillStyle = '#aacb94';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i === 0 ? '#789e76' : '#93b586';
    const width = i === 0 ? 2 : 1;
    ctx.fillRect(i * 64, 0, width, 512);
    ctx.fillRect(0, i * 64, 512, width);
  }
  const texture = new THREE.CanvasTexture(tile);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(512, 512);
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

// The shell is a tapered surface of revolution, sliced flat at ground level.
// Both skins share the same arch outline and meet around the opening.
const radius = 11, center = 5.5, height = 9.5, thickness = 0.38, taper = 0.29;
const cutHeight = 2.15, halfDoor = 1.35;
const lower = new THREE.Group(), roof = new THREE.Group();
scene.add(lower, roof);

function section(y, inset = 0) {
  const t = (y - center) / (height - inset);
  return (radius - inset) * Math.sqrt(Math.max(0, 1 - t * t)) * (1 - taper * t);
}

// The outdoor ground stops at the slab. A huge quad underneath it used to
// shimmer through both the overhead camera and the residents' near-eye views.
const outside=new THREE.RingGeometry(section(0)-.04,2048,192,1);
const xy=outside.attributes.position,uv=outside.attributes.uv;
for(let i=0;i<xy.count;i++)uv.setXY(i,.5+xy.getX(i)/4096,.5+xy.getY(i)/4096);
const floor=new THREE.Mesh(outside,new THREE.MeshBasicMaterial({map:floorTexture()}));
floor.rotation.x=-Math.PI/2;
scene.add(floor);

renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const sky = new THREE.HemisphereLight(0xfffcf4, 0xf1ded1, 1.92);
const sun = new THREE.DirectionalLight(0xfff6ec, 1.96);
sun.position.set(-17, 15, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left:-13, right:13, bottom:-13, top:13, near:1, far:50 });
sun.shadow.normalBias = 0.026;
sun.shadow.bias = -0.00014;
// Soft daylight through the empty entrance.
const fill = new THREE.PointLight(0xfff3db, 12, 11, 1.4);
fill.position.set(-1, 4.6, -1);
scene.add(fill);
const daylight = new THREE.PointLight(0xfff2dc, 4.2, 5.6, 1.5);
daylight.position.set(0, 1.65, section(0) - 0.5);
scene.add(sky, sun, daylight);

// Fade the contact shadow into the ground at the foot of the curved wall.
const contact = new THREE.MeshBasicMaterial({
  color: 0x344e31, transparent: true, depthWrite: false, side: THREE.DoubleSide
});
const baseShade = new THREE.RingGeometry(section(0) - 0.02, section(0) + 1.4, 192, 24, 
  Math.asin(halfDoor / section(0)) - Math.PI/2, Math.PI * 2 - 2*Math.asin(halfDoor / section(0)));
const alpha = [];
for (let i = 0; i <= 24; i++) {
  for (let j = 0; j <= 192; j++) alpha.push(1, 1, 1, 0.34 * (1 - i / 24) ** 3);
}
baseShade.setAttribute('color', new THREE.Float32BufferAttribute(alpha, 4));
contact.vertexColors = true;
const shadowRing = new THREE.Mesh(baseShade, contact);
shadowRing.rotation.x = -Math.PI/2;
shadowRing.position.y = 0.007;
scene.add(shadowRing);

const groundShadow = new THREE.Mesh(new THREE.RingGeometry(section(0)-.02,28,192,1),
  new THREE.ShadowMaterial({ opacity: 0.23, color: 0x213531 }));
groundShadow.rotation.x = -Math.PI / 2;
groundShadow.position.y = 0.003;
groundShadow.receiveShadow = true;
scene.add(groundShadow);

const outer = new THREE.MeshStandardMaterial({ color: 0xfffcf3, roughness: 0.78, vertexColors: true });
const inner = new THREE.MeshStandardMaterial({ color: 0xf0ddbf, side: THREE.BackSide, vertexColors: true });
const edge = new THREE.MeshStandardMaterial({ color: 0xe2c6a2, side: THREE.DoubleSide });

function surface(group, material, columns, rows, point) {
  const positions = [], normals = [], colors = [], indices = [];
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      const [x, y, z, nx, ny, nz, light] = point(col / columns, row / rows);
      positions.push(x, y, z);
      if (nx !== undefined) normals.push(nx, ny, nz);
      if (light !== undefined) colors.push(light, light, light);
      if (col < columns && row < rows) {
        const a = row * (columns + 1) + col, b = a + columns + 1;
        indices.push(a, a+1, b, b, a+1, b+1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (colors.length) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (normals.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  else geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

const jamb = v => [cutHeight * v, halfDoor];
const arch = v => [cutHeight + halfDoor * Math.sin(v * Math.PI/2), halfDoor * Math.cos(v * Math.PI/2)];
for (const inset of [0, thickness]) {
  const h = height - inset;
  const start = Math.asin((cutHeight + halfDoor - center) / h);
  const dome = v => [center + h * Math.sin(start + (Math.PI/2 - start) * v), 0];
  for (const [group, profile, rows] of [[lower, jamb, 24], [roof, arch, 40], [roof, dome, 72]]) {
    surface(group, inset ? inner : outer, 192, rows, (u, v) => {
      const [y, gap] = profile(v), r = section(y, inset);
      const angle = gap ? Math.asin(gap / r) : 0;
      const a = angle + (2 * Math.PI - 2 * angle) * u;
      const x = Math.sin(a), z = Math.cos(a);
      const t = (y - center) / h, cos = Math.sqrt(Math.max(0, 1 - t*t));
      const dy = h * cos, dr = (radius - inset) * (t + taper * (1 - 2*t*t));
      const length = Math.hypot(dy, dr);
      const light = (1 - (inset ? 0.4 : 0.38) * Math.exp(-y * 2.5))
        * (inset ? 0.74 + 0.26 * Math.max(0, z) ** 4 : 1);
      return [r*x, y, r*z, x*dy/length, dr/length, z*dy/length, light];
    });
  }
}
for (const side of [-1, 1]) {
  for (const [group, profile, rows] of [[lower, jamb, 24], [roof, arch, 40]]) {
    surface(group, edge, 1, rows, (u, v) => {
      const [y, gap] = profile(v), r = section(y, thickness * u);
      return [side * gap, y, Math.sqrt(r*r - gap*gap)];
    });
  }
}
const rim = surface(lower, edge, 192, 1, (u, v) => {
  const r = section(cutHeight, thickness * v), gap = Math.asin(halfDoor / r);
  const a = gap + (Math.PI*2 - 2*gap) * u;
  return [r*Math.sin(a), cutHeight, r*Math.cos(a)];
});
rim.visible = false;

// Broad ash boards and two inlaid arcs make distances easier to read when
// moving. Use a single baked surface so the trim can't fight the floor depth.
function timber(){
  const tile=document.createElement('canvas');
  tile.width=tile.height=1024;
  const ctx=tile.getContext('2d');
  for(let j=0;j<16;j++){
    const y=64*j;
    ctx.fillStyle='hsl(39 26% '+(94+3*Math.sin(j*7))+'%)';ctx.fillRect(0,y,1024,64);
    ctx.fillStyle='rgba(82,55,17,.12)';ctx.fillRect(0,y,1024,1);
    ctx.fillRect((j*383)%1024,y,1,64);ctx.fillRect((j*383+512)%1024,y,1,64);
    for(let i=0;i<42;i++){
      const x=(j*123+i*57)%1024,dy=3+((i*29+j*11)%58);
      ctx.fillStyle='rgba(122,86,42,.042)';
      ctx.fillRect(x,y+dy,26+(i*139)%260,1);
    }
  }
  const t=new THREE.CanvasTexture(tile);t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8);
  return t;
}
const slab = new THREE.MeshStandardMaterial({color:0xe5cba7,vertexColors:true,map:timber(),roughness:.84});
const deck=surface(lower, slab, 192, 48, (u, v) => {
  const a = -u * Math.PI * 2, r = section(0) * v;
  const x = r * Math.sin(a), z = r * Math.cos(a);
  const distance = Math.max(0, section(0, thickness) - r);
  const shade = z > 0 && Math.abs(x) < halfDoor ? 1 : 1 - 0.31 * Math.exp(-distance * 2.5);
  return [x, 0.016, z, 0, 1, 0, shade];
});
deck.castShadow=false;
const deckUV=[];
for(let i=0,p=deck.geometry.attributes.position;i<p.count;i++)deckUV.push(p.getX(i)/4,p.getZ(i)/4);
deck.geometry.setAttribute('uv',new THREE.Float32BufferAttribute(deckUV,2));
for(const [radius,width,color] of [[8.48,.055,0x688f86],[8.62,.014,0xf7dfab]]){
  const stripe=new THREE.Mesh(new THREE.RingGeometry(radius,radius+width,192),
    new THREE.MeshStandardMaterial({color,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}));
  stripe.rotation.x=-Math.PI/2;stripe.position.y=.016;stripe.receiveShadow=true;lower.add(stripe);
}
// Recessed bands follow the actual egg section and leave the doorway open.
for(const [bottom,top,color] of [[.025,.13,0x3e6967],[.13,.16,0xe2b373],[1.91,1.94,0xf4cc86],[1.94,2.06,0x527c77]]){
  const trim=new THREE.MeshStandardMaterial({color,side:THREE.BackSide,roughness:.58});
  const band=surface(lower,trim,192,3,(u,v)=>{
    const y=bottom+(top-bottom)*v,r=section(y,thickness)-.009,gap=Math.asin(halfDoor/r);
    const a=gap+u*(2*Math.PI-2*gap);
    return [r*Math.sin(a),y,r*Math.cos(a),Math.sin(a),0,Math.cos(a)];
  });
  band.castShadow=false;
}

// Each rig is built at the same scale. Joints pivot at hips, shoulders and neck.
function makePerson(name, x0, z0, color, trimColor, complexion, hairColor) {
  const eyeCamera = new THREE.PerspectiveCamera(68, 16/9, .008, 400);
  const human = name === 'You';
  const person = new THREE.Group();
  person.name = name;
  person.position.set(x0, 0.016, z0);
  person.rotation.y = Math.atan2(-x0, -z0);
  const bones = {};
  const torso = new THREE.Group();
  person.add(torso);
  let part = torso;
  function joint(id, y, x=0) {
    part = bones[id] = new THREE.Group();
    part.position.set(x, y, 0);
    person.add(part);
    return part;
  }
  const paint = color => new THREE.MeshStandardMaterial({ color, roughness: 0.84 });
  const skin = paint(complexion), shirt=paint(color), trim=paint(trimColor);
  const head = joint('head',1.49);
  if (!human) {
    eyeCamera.position.set(0,.123,.148);
    for(const s of [-1,1]){
      const thigh=joint('leg'+s,.905,.1*s);
      const shin=joint('shin'+s,.49,.1*s);
      const foot=joint('foot'+s,.114,.1*s);
      shin.add(foot);foot.position.set(0,-.376,0);
      thigh.add(shin);shin.position.set(0,-.415,0);
    }
  } else {
    // The visitor keeps the original orange shirt and silhouette.
    part=torso;
    const lip = paint(0x924934);
    const hair = paint(hairColor), locks = paint(hairColor), eyes = paint(0x211919);
    const jeans = paint(0x344563), shoes = paint(0x243047), white = paint(0xfffaf2);
    const round = new THREE.SphereGeometry(1, 24, 16);
    function piece(geometry, material) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      part.add(mesh);
      return mesh;
    }
    function oval(material, x, y, z, w, h, d, tilt = 0) {
      const mesh = piece(round, material);
      mesh.position.set(x, y, z).sub(part.position);
      mesh.scale.set(w, h, d);
      mesh.rotation.z = tilt;
      return mesh;
    }
    // Each cross section sets height, width and depth radii, then optional offsets.
    function shape(material, rings) {
      const points = [], faces = [], n = 28;
      rings.forEach(([y, w, d, x = 0, z = 0], row) => {
        for (let i = 0; i < n; i++) {
          const a = 2 * Math.PI * i / n;
          points.push(x + w*Math.sin(a), y, z + d*Math.cos(a));
          const j = row*n + i, k = row*n + (i+1)%n;
          if (row) faces.push(j-n, k-n, j, j, k-n, k);
        }
      });
      const end = (rings.length-1)*n;
      for (let i = 1; i < n-1; i++) faces.push(0, i+1, i, end, end+i, end+i+1);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      geometry.setIndex(faces);
      geometry.computeVertexNormals();
      geometry.translate(-part.position.x, -part.position.y, 0);
      return piece(geometry, material);
    }

    oval(jeans, 0, .905, -.005, .193, .126, .129);
    shape(shirt, [[.904,.196,.138],[.93,.202,.141],[1.05,.183,.126],
      [1.23,.21,.142],[1.327,.219,.13],[1.37,.19,.118],[1.404,.096,.086]]);
    shape(skin, [[1.37,.078,.074],[1.52,.079,.077]]);
    oval(trim, 0, 1.396, 0, .118, .023, .098);
    part=head;
    shape(skin, [[1.464,.061,.08,0,.03],[1.492,.11,.119,0,.022],
      [1.556,.151,.148,0,.012],[1.655,.168,.157],[1.738,.15,.148],[1.803,.073,.08]]);
    oval(hair, 0, 1.687, -.048, .176, .172, .148);
    for (const s of [-1, 1]) {
      const x = .134*s;
      const thigh=joint('leg'+s,.905,.1*s);
      shape(jeans,[[.47,.081,.09,.118*s,.008],[.69,.095,.107,.108*s],[.905,.103,.123,.092*s]]);
      const shin=joint('shin'+s,.49,.1*s);
      shape(jeans,[[.114,.071,.075,x],[.16,.072,.079,x],[.34,.082,.09,.127*s,-.01],[.49,.081,.09,.118*s,.008]]);
      oval(jeans,.118*s,.49,0,.081,.081,.089);
      const foot=joint('foot'+s,.114,.1*s);
      shape(white, [[0,.081,.146,x,.044],[.013,.088,.155,x,.044],[.046,.086,.153,x,.044]]);
      shape(shoes, [[.044,.085,.149,x,.044],[.079,.083,.139,x,.038],
        [.106,.077,.103,x,.004],[.14,.076,.082,x,-.007]]);
      for (let i=0; i<2; i++) oval(white, x, .102+i*.013, .112-i*.027, .049,.006,.009);

      shin.add(foot);foot.position.set(0,-.376,0);
      thigh.add(shin);shin.position.set(0,-.415,0);
      part = head;
      oval(skin, .159*s, 1.593, .004, .033,.049,.031);
      oval(hair, .151*s, 1.674, .018, .023,.066,.08);
      const eye = oval(eyes, .062*s, 1.613, .148, .016,.023,.011);
      eyeCamera.position.addScaledVector(eye.position, 0.5);
      oval(white, .062*s-.004, 1.621, .158, .0045,.005,.003);
      oval(hair, .063*s, 1.657, .146, .035,.008,.009,-s*.08);
    }
    oval(skin, 0, 1.575, .16, .023,.019,.018);
    const smile = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-.036,1.543,.149),
      new THREE.Vector3(0,1.518,.16), new THREE.Vector3(.036,1.543,.149));
    piece(new THREE.TubeGeometry(smile, 14, .004, 6, false), lip).position.y = -head.position.y;
    oval(hair, 0, 1.76, .008, .177,.103,.163,.05);
    oval(locks, -.045, 1.758, .109, .134,.061,.071,.24);
    oval(hair, .109, 1.737, .091, .07,.05,.061,-.55);

  }
  eyeCamera.rotation.y = Math.PI;
  head.add(eyeCamera);
  // Contact shade under his shoes, including when the roof blocks the sun.
  const shade = document.createElement('canvas');
  shade.width = shade.height = 128;
  const ctx = shade.getContext('2d');
  const fade = ctx.createRadialGradient(64,64,0,64,64,64);
  fade.addColorStop(0, 'rgba(0,0,0,.48)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0,0,128,128);
  const contact = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(shade), transparent: true, depthWrite: false
  });
  for (const x of [-.134,.134]) {
    const footprint = new THREE.Mesh(new THREE.PlaneGeometry(.48,.62), contact);
    footprint.rotation.x = -Math.PI / 2;
    footprint.position.set(x,.002,.04);
    footprint.userData.shadow=true;
    person.add(footprint);
  }
  const root=new THREE.Group();
  root.position.copy(person.position);root.rotation.y=person.rotation.y;
  person.position.set(0,0,0);person.rotation.y=0;
  for(const child of [...person.children])if(child.userData.shadow)root.add(child);
  root.add(person);scene.add(root);
  const arms=makeArms(person,skin,shirt,trim,!human);
  const actor={ name, human, person, bones, arms, head, eye:eyeCamera, root, pos:root.position, radius:.34,
    pitch:0, angle:root.rotation.y, stride:0, swing:0, distance:0 };
  if(!human)dress(actor);
  return actor;

}

const $ = id => document.getElementById(id);
const {clamp, degToRad:rad} = THREE.MathUtils;
const tau = Math.PI*2;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const player = makePerson('You', 0, -2.02, 0xca652c, 0x9f4823, 0xf1bc90, 0x563323);
const sims = [
  makePerson('Leo', 1.12, .46, 0x297ee5, 0x174d9b, 0xecac80, 0x41251d),
  makePerson('Nia', -1.12, .46, 0x19967f, 0x0b655b, 0xbd7a58, 0x291b22)
];
const people = [player, ...sims];
player.angle = 0;
for (const a of sims) a.angle = Math.atan2(-a.pos.x, -.72);
player.pitch = -.165;
const objects = [];
function marker(key, label, x, z, r, color, geometry, y) {
  const group = new THREE.Group();
  group.position.set(x, .017, z);
  const material = new THREE.MeshStandardMaterial({color, roughness:.48});
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = y+.07;
  mesh.castShadow = mesh.receiveShadow = true;
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(r-.025, r, .07, 64),
    new THREE.MeshStandardMaterial({color:0xfff3d8}));
  stand.position.y = .035;
  const shade = new THREE.Mesh(new THREE.CircleGeometry(r+.04, 64),
    new THREE.MeshBasicMaterial({color:0x573a23,transparent:true,opacity:.19,depthWrite:false}));
  shade.rotation.x = -Math.PI/2;
  shade.position.y = .002;
  group.add(mesh,stand,shade);
  scene.add(group);
  geometry.computeBoundingBox();
  const size=geometry.boundingBox.getSize(new THREE.Vector3());
  objects.push({key, name:label, pos:group.position, radius:r, group, mesh, size});
  return group;
}
const triangle = new THREE.Shape();
triangle.moveTo(-.66,-.54);
triangle.lineTo(.66,-.54);
triangle.lineTo(0,.56);
triangle.closePath();
const prism = new THREE.ExtrudeGeometry(triangle,{depth:.26,bevelSize:.042,bevelThickness:.035,bevelSegments:4});
prism.center();
marker('red','red sphere',3.32,2.32,.65,0xf02d31,new THREE.SphereGeometry(.6,48,32),.6);
marker('blue','blue triangle',-3.32,2.32,.76,0x155bff,prism,.585).rotation.y=-.59;
marker('yellow','yellow cube',.25,-3.85,.72,0xffbd06,new THREE.BoxGeometry(1,1,1),.5).rotation.y=.24;
const fruit=makeFruit(scene);
const kit=makeBoard(scene);
const station=buildCounter(scene);
objects.push(fruit.base,fruit.apple,kit.board,kit.pen,kit.eraser,station.item);
const arena=makeArena(scene,objects);
const physical=createPhysical({scene,people,sims,objects,fruit,kit,section:y=>section(y,thickness),inner,lower,roof});
const solids = [...objects, ...people];
const bearing = (a,b) => Math.atan2(b.pos.x-a.pos.x,b.pos.z-a.pos.z);
const innerLimit = section(0,thickness)-.23;
const outerLimit = section(1.75)+.36;

function canStand(who,x,z,y=0,clearance=who.radius) {
  const d = Math.hypot(x,z);
  if (d > (y>0?section(y,thickness)-.20:innerLimit) && (!who.human || (d < outerLimit && !(z>0 && Math.abs(x)<halfDoor-.36)))) return false;
  if(Math.abs(z)<1.24+clearance && Math.abs(x-kit.board.pos.x)<.12+clearance)return false;
  return arena.clear(who,x,z,clearance)&&!solids.some(o=>!o.fixture && !o.movable && o!==who && Math.hypot(o.pos.x-x,o.pos.z-z) < clearance+o.radius);
}
function step(a,dx,dz) {
  const {x,z} = a.pos;
  if (canStand(a,x+dx,z+dz)) {
    a.pos.x+=dx; a.pos.z+=dz;
  } else if (a.human && canStand(a,x+dx,z)) a.pos.x+=dx;
  else if (a.human && canStand(a,x,z+dz)) a.pos.z+=dz;
  const moved = Math.hypot(a.pos.x-x,a.pos.z-z);
  a.distance += moved;
  a.stride += moved * 5;
  return moved;
}
const ray=new THREE.Raycaster(),point=new THREE.Vector3();
const w=512,h=288;
const target=new THREE.WebGLRenderTarget(w,h,{colorSpace:THREE.SRGBColorSpace});
const bytes=new Uint8Array(w*h*4);
const film=document.createElement('canvas');film.width=w;film.height=h*2;
const ctx=film.getContext('2d'), pixels=ctx.createImageData(w,h);
function capture(a){
  const far=a.eye.far;
  a.eye.far=a.profile?.visionRange??far;a.eye.updateProjectionMatrix();
  for(const resident of sims)resident.express(world.clock());
  const cut=!roof.visible;
  shell(false);a.head.visible=false;
  const auto=renderer.shadowMap.autoUpdate;
  renderer.setRenderTarget(target);
  try{
    for(let i=0;i<2;i++){
      a.eye.position.x=i?-.062:.062;
      if(i)renderer.shadowMap.autoUpdate=false;
      renderer.render(scene,a.eye);
      renderer.readRenderTargetPixels(target,0,0,w,h,bytes);
      for(let y=0;y<h;y++){
        const at=(h-y-1)*w*4;
        pixels.data.set(bytes.subarray(at,at+w*4),y*w*4);
      }
      ctx.putImageData(pixels,0,h*i);
    }
  }finally{
    renderer.shadowMap.autoUpdate=auto;
    renderer.setRenderTarget(null);a.eye.position.x=0;a.head.visible=true;shell(cut);
    a.eye.far=far;a.eye.updateProjectionMatrix();
  }
  return film.toDataURL('image/jpeg',.86);
}
const canvasView = new THREE.PerspectiveCamera(68, 1, .04, 400);
const orbit = new OrbitControls(canvasView, canvas);
orbit.screenSpacePanning=false;
orbit.enableDamping=true;
orbit.dampingFactor=.14;
orbit.rotateSpeed=.7;
orbit.maxDistance=110;
let view='walk', eye=null, walking=false, topView=false, cutaway=false;
let previous=0, press=null, drag=null, initial=true;
const keys=new Set();
function release() { keys.clear(); drag=press=null; }
const world=runtime({people,sims,player,physical,objects,kit,station,canStand,step,scene,capture,film,release,section:y=>section(y,thickness),lower,roof});
const host=!!window.__SIM_ENGINE;
const chat=host?null:mountChat(player,sims,world);
const lab=host?null:mountLab(world,sims,watch);

if(!host){
  for(const a of sims)$('offer'+a.name).onclick=()=>world.send({type:'inviteOffer',name:a.name});
  $('challenge').onclick=()=>{
    if(world.paused||!world.connected)return;
    world.send({type:'challenge',drawer:$('drawer').value});
  };
  $('stopStudy').onclick=()=>world.send({type:'stopStudy'});
  world.onFrame=f=>{
    chat.receive(f);lab.update(f);
    const handoff=f.exchange?.active?f.exchange:null;
    const giver=sims.find(p=>p.name===handoff?.giver);
    const a=giver||sims.find(a=>a.study?.active)||sims.find(a=>a.name===f.challenge?.name);
    const untrained=sims.some(b=>!b.motor.version);
    const occupied=sims.some(b=>b.hands.left.grip||b.hands.right.grip);
    const away=[kit.pen,kit.eraser].some(o=>o.pos.distanceTo(o.home)>.04);
    $('challenge').disabled=!!a||f.paused||occupied||untrained;
    for(const sim of sims)$('offer'+sim.name).disabled=$('challenge').disabled;
    $('challengeState').textContent=f.paused?'Resume to start':a?(a.study?.active?a.study.status:'Asking '+a.name):
      untrained?'Practice grips first':occupied?'Hands occupied':away?'Search for tools':'Ready';
    $('toolHint').textContent=!a&&occupied?'Ask them to release held tools before another trial.':!a&&away?'They can search the floor for dropped tools.':'';
    const trial=!!f.challenge||!!giver;
    $('lesson').hidden=!trial;
    if(!trial)return;
    if(giver){
      const who=handoff.status.startsWith(handoff.receiver)||handoff.shared?sims.find(p=>p!==giver):giver;
      $('lessonName').textContent=who.name+' · Left eye';
      if(who.image&&$('retina').src!==who.image)$('retina').src=who.image;
      $('lessonStep').textContent=handoff.status;
      const item=handoff.item==='pen'?'Pen':'Apple';
      $('lessonData').textContent=handoff.shared?'Shared load · '+(handoff.solo/60).toFixed(1)+' s solo grip':
        handoff.grasp?item+' held · '+(handoff.lifts?'Floor pickup · ':'')+(handoff.carried??0).toFixed(2)+' m carried':
        handoff.drops?'Grip lost · Recovery attempt '+handoff.retries:
        handoff.seen?item+' in visual memory':'Waiting for visual contact';
    }else if(a){
      $('lessonName').textContent=a.name+' · Left eye';
      if(a.image&&$('retina').src!==a.image)$('retina').src=a.image;
      const s=a.study;
      $('lessonStep').textContent=s?.active?s.status:'Deciding…';
      $('lessonData').textContent=s?.active?s.walk.toFixed(1)+' m walked  ·  '+(s.recovering?'Grip misses '+s.misses:s.lifts?'Floor lifts '+s.lifts+'  ·  '+(s.contact/60).toFixed(1)+' s contact':(s.contact/60).toFixed(1)+' s contact'):'';
    }

  };
}
for (const a of people) {
  const tag=document.createElement('button');
  tag.dataset.who=a.name;
  tag.className='tag';
  tag.append(document.createElement('i'),a.name,document.createElement('small'));
  if(!a.human) {
    tag.onclick=()=>watch(a);
    tag.title='See through '+a.name+'’s eyes';
  } else tag.tabIndex=-1;
  $('labels').append(tag);
  a.tag=tag;
}
function shell(cut) {
  if(roof.visible===!cut && !initial) return;
  roof.visible=!cut;
  rim.visible=cut;
  daylight.visible=!cut;
  inner.color.set(cut?0xf7ead7:0xdfcdb9);
  slab.color.set(cut?0xf1d9b9:0xdac4a9);
}
function controls() {
  document.body.classList.toggle('sight',!!eye);
  document.body.classList.toggle('above',topView && !eye);
  document.body.classList.toggle('walk',walking && !eye);
  orbit.enabled=!walking && !eye;
  for(const [id,on] of Object.entries({overview:view==='overview',top:topView,board:view==='board',walk:walking,cut:cutaway}))
    $(id).setAttribute('aria-pressed',String(on));
  $('walk').querySelector('span').textContent=walking?'Orbit':'Walk';
  const items=walking?[['WASD','Move'],['Drag','Look'],['Shift','Run'],['Click','Sim eyes']]:
    [[topView?'Drag':'RMB','Pan'],['Scroll','Zoom'],['WASD','Move'],['Click','Sim eyes']];
  $('help').innerHTML=items.map(([k,v])=>'<span><b>'+k+'</b>'+v+'</span>').join('');
  shell(eye?false:cutaway);
}
function watch(a) {
  release(); eye=a;
  lab?.inspect(a);
  if (a) {
    $('watching').replaceChildren(a.name+'’s eyes',document.createElement('small'));

  }
  controls();
}
function fitOrbit() {
  return Math.max(32,30/canvasView.aspect);
}
function switchView(mode) {
  release();
  const wasOrbit=!walking;
  if(wasOrbit){orbit.enableDamping=false;orbit.update();}
  view=mode;
  walking=mode==='walk';
  topView=mode==='top';
  orbit.enableRotate=!topView;
  orbit.mouseButtons.LEFT=topView?THREE.MOUSE.PAN:THREE.MOUSE.ROTATE;
  orbit.touches.ONE=topView?THREE.TOUCH.PAN:THREE.TOUCH.ROTATE;
  orbit.minPolarAngle=topView ? .00001 : .025;
  orbit.maxPolarAngle=topView ? .00001 : Math.PI*.48;
  orbit.minDistance=topView?4:2.1;
  canvasView.fov=walking?walkFov():44;
  canvasView.updateProjectionMatrix();
  cutaway=!walking && mode!=='board';
  if(!walking) {
    orbit.target.set(0,.63,0);
    if(mode==='board'){
      orbit.target.copy(kit.point(0,1.305,.08));
      const offset=new THREE.Vector3(-1,.232,.74).setLength(Math.max(2.99,3.43/canvasView.aspect));
      canvasView.position.copy(orbit.target).add(offset);
      orbit.minDistance=1.05;
    }else if(topView) canvasView.position.set(0,fitOrbit(),.0001);
    else canvasView.position.set(-.26,.85,-1).setLength(fitOrbit()).add(orbit.target);
    orbit.update();
  }
  orbit.enableDamping=true;
  controls();
}
function walkFov(){return Math.max(65,Math.min(114,2*Math.atan(.79/canvasView.aspect)*180/Math.PI));}
function resize() {
  const old=fitOrbit();
  for(const a of people) a.labelWidth=0;
  canvasView.aspect=innerWidth/innerHeight;
  if(walking) canvasView.fov=walkFov();
  else if(!initial && view==='board')switchView('board');
  else if(!initial) canvasView.position.sub(orbit.target).multiplyScalar(fitOrbit()/old).add(orbit.target);
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.65,Math.sqrt(3686400/Math.max(innerWidth*innerHeight,1))));
  renderer.setSize(innerWidth,innerHeight);
  canvasView.updateProjectionMatrix();
}
function zoom(factor){
  if(walking){
    canvasView.fov=clamp(canvasView.fov*factor,38,118);
    canvasView.updateProjectionMatrix();
  } else {
    canvasView.position.sub(orbit.target).multiplyScalar(factor).add(orbit.target);
    orbit.update();
  }
}
function pause(){release();world.send({type:'pause',value:!world.paused});}
$('live').onclick=pause;
$('back').onclick=()=>watch(null);
$('board').onclick=()=>switchView(view==='board'?'walk':'board');
$('overview').onclick=()=>switchView('overview');
$('top').onclick=()=>switchView(topView?'overview':'top');
$('cut').onclick=()=>{cutaway=!cutaway;controls();};
$('walk').onclick=()=>switchView(walking?'overview':'walk');
$('in').onclick=()=>zoom(.82);
$('out').onclick=()=>zoom(1.22);
for(const btn of document.querySelectorAll('#steps button')) {
  btn.onpointerdown=e=>{btn.setPointerCapture(e.pointerId);keys.add(btn.dataset.key);};
  btn.onlostpointercapture=()=>keys.delete(btn.dataset.key);
}
window.addEventListener('keydown',e=>{
  if(e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.target.closest?.('input,textarea,select,[contenteditable]'))return;
  if(e.code==='Enter'&&e.target===document.body){e.preventDefault();$('message').focus();return;}
  if(eye){if(e.code==='Escape')watch(null);return;}
  keys.add(e.code);
  const shortcuts={KeyF:'overview',KeyT:'top',KeyB:'board',KeyC:'cut',KeyE:'walk'};
  if(shortcuts[e.code]) $(shortcuts[e.code]).click();
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',release);
function pick(e){
  const picker=new THREE.Raycaster();
  picker.setFromCamera({x:e.clientX/innerWidth*2-1,y:1-e.clientY/innerHeight*2},canvasView);
  const hit=picker.intersectObjects([lower,...(roof.visible?[roof]:[]),...objects.map(o=>o.group),
    ...people.filter(p=>!p.human||!walking).map(p=>p.person)],true)
    .find(h=>!h.object.material.transparent && h.object.visible);
  for(let m=hit?.object;m;m=m.parent){
    const a=sims.find(s=>s.person===m);
    if(a) return watch(a);
  }
}
canvas.addEventListener('pointerdown',e=>{
  if(eye||e.button!==0||!e.isPrimary)return;
  press=e;
  if(walking){canvas.setPointerCapture(e.pointerId);drag=e;}
});
canvas.addEventListener('pointermove',e=>{
  if(press&&Math.hypot(e.clientX-press.clientX,e.clientY-press.clientY)>5)press=null;
  if(!drag||drag.pointerId!==e.pointerId || world.paused)return;
  player.angle=wrap(player.angle-(e.clientX-drag.clientX)*.005);
  player.pitch=clamp(player.pitch-(e.clientY-drag.clientY)*.005,-1.36,1.36);
  drag=e;world.playerChanged();
});
canvas.addEventListener('pointerup',e=>{if(press?.pointerId===e.pointerId)pick(e);drag=press=null;});
canvas.addEventListener('lostpointercapture',()=>{drag=press=null;});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('wheel',e=>{
  if(!walking||eye)return;
  e.preventDefault();zoom(e.deltaY>0?1.08:.92);
},{passive:false});
function movePlayer(dt){
  const x=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
  const z=Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
  if(!x&&!z)return;
  const speed=walking?2.8:clamp(orbit.getDistance()*.34,3,27);
  const d=speed*dt*(keys.has('ShiftLeft')||keys.has('ShiftRight')?1.85:1)/Math.hypot(x,z);
  if(walking){
    const f=player.angle, s=Math.sin(f),c=Math.cos(f);
    step(player,(z*s-x*c)*d,(z*c+x*s)*d);world.playerChanged();
  } else {
    point.set(x*d,0,-z*d).applyAxisAngle(canvasView.up,orbit.getAzimuthalAngle());
    canvasView.position.add(point);
    orbit.target.add(point);
  }
}
const inspect=new THREE.PerspectiveCamera(68,16/9,.008,400);
const labelPoint=new THREE.Vector3();
function labels() {
  const placed=[];
  for (const a of people) {
    const tag=a.tag;
    if (eye || (a.human && walking) || (!walking && roof.visible && view!=='board')) {tag.hidden=true;continue;}
    a.head.getWorldPosition(labelPoint);
    labelPoint.y+=.54;
    const dist=canvasView.position.distanceTo(labelPoint);
    if (walking) {
      ray.set(canvasView.position,labelPoint.clone().sub(canvasView.position).normalize());
      ray.far=dist-.05;
      if(ray.intersectObjects([lower,...(roof.visible?[roof]:[])],true).some(h=>h.object.visible)) { tag.hidden=true;continue; }
    }
    labelPoint.project(canvasView);
    if(labelPoint.z< -1||labelPoint.z>1||Math.abs(labelPoint.x)>1.05||dist<.36){tag.hidden=true;continue;}
    if(tag.hidden)tag.hidden=false;
    const x=Math.round((1+labelPoint.x)*innerWidth/2);
    const center=Math.round((1-labelPoint.y)*innerHeight/2);
    let y=Math.max(innerWidth<790?146:108,center-(topView?15:3));
    const small=tag.lastChild;
    const moving={jump:'Jumping',push:'Pushing',climb:'Climbing',grip_bars:'Gripping bars',
      wave:'Waving',point:'Pointing',salute:'Saluting'}[a.challengeMove?.type];
    const state=a.human?'':moving||(a.study?.active?a.study.status:a.brain.status);
    const line=state==='Observing' || topView?'':state.startsWith('Retry')?'Retrying':state;
    if(small.textContent!==line) {small.textContent=line; a.labelWidth=0;}
    // Keep each name clickable even when two heads project to the same spot.
    if (topView && a.human && innerWidth>720) y=center+48;
    const half=(a.labelWidth ||= tag.offsetWidth)/2;
    let left=clamp(x,half+4,innerWidth-half-4);
    if(view==='board' && !$('touch').hidden && y<182){
      if(innerWidth<791)y=Math.max(y,innerWidth<431?225:184);
      else if(Math.abs(left-innerWidth/2)<half+210){
        left=clamp(innerWidth/2+(x<innerWidth/2?-1:1)*(half+210),half+4,innerWidth-half-4);
        y=Math.max(119,y);
      }
    }
    for(let i=0;i<placed.length;i++){
      if (!placed.some(b=>Math.abs(left-b.x)<half+b.half+4 && Math.abs(y-b.y)<36))break;
      y+=center<185?37:-37;
    }
    placed.push({x:left,y,half});
    tag.style.transform='translate('+left+'px,'+y+'px) translate(-50%,-100%)';
  }
  if(eye) {
    const info=$('watching').lastChild;
    if(info.textContent!==eye.brain.status)info.textContent=eye.brain.status;
  }
}
// Only viewer input owns the camera. Residents never change focus, orbit or opacity.
let inputUntil=0;
for(const event of ['pointerdown','keydown','wheel','resize','pointermove']){
  window.addEventListener(event,()=>{inputUntil=performance.now()+450;},{passive:true});
}
function draw(time){
  requestAnimationFrame(draw);
  // Physics and the residents' eyes run in the host independently. Idle viewers
  // should not redraw a frozen frame at the desktop refresh rate.
  const interval=time<inputUntil||(!world.paused&&walking)?1000/60:world.paused?200:1000/30;
  if(time-previous<interval-0.8)return;
  const dt=Math.min(.07,(time-previous)/1000);
  previous=time;
  if(document.hidden) return;
  if(world.connected&&!world.paused&&!eye)movePlayer(dt);
  world.updatePlayer();
  for(const resident of sims)resident.express(world.clock());
  if(!eye&&!walking)orbit.update();
  const viewpoint=eye?inspect:canvasView;
  const observer=eye || (walking?player:null);
  if(eye&&inspect.far!==eye.profile.visionRange){inspect.far=eye.profile.visionRange;inspect.updateProjectionMatrix();}
  if(observer){
    observer.eye.position.x=eye?lab.eyeOffset():0;
    observer.eye.getWorldPosition(viewpoint.position);
    observer.eye.getWorldQuaternion(viewpoint.quaternion);
    observer.head.visible=false;
  }
  floor.position.x=Math.round(viewpoint.position.x/8)*8;
  floor.position.z=Math.round(viewpoint.position.z/8)*8;
  if(eye){
    // Preserve the same landscape frame the model receives on any screen.
    const w=Math.min(innerWidth,innerHeight*16/9), h=w*9/16;
    renderer.setClearColor(0x192e2c);
    renderer.setViewport(0,0,innerWidth,innerHeight);
    renderer.clear();
    renderer.setViewport((innerWidth-w)/2,(innerHeight-h)/2,w,h);
    renderer.setScissor((innerWidth-w)/2,(innerHeight-h)/2,w,h);
    renderer.setScissorTest(true);
  }
  renderer.render(scene,viewpoint);
  if(eye){
    renderer.setScissorTest(false);
    renderer.setViewport(0,0,innerWidth,innerHeight);
  }
  if(observer)observer.head.visible=true;
  labels();
  chat.update(eye);
}
if(!host){
  window.addEventListener('resize',resize);
  resize();switchView(location.search.includes('board')?'board':'overview');initial=false;
  requestAnimationFrame(draw);
}else{
  shell(false);initial=false;
  console.log('Engine GPU',renderer.getContext().getParameter(renderer.getContext().getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL||7937));
}







