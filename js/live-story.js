import * as THREE from 'three';
import {GLTFLoader} from '../vendor/GLTFLoader.js';
import { createFiringKiln, kilnMotionAt } from './kiln-scene.js?v=2';
const clamp=THREE.MathUtils.clamp,lerp=THREE.MathUtils.lerp;
const phase=(p,a,b)=>{const t=clamp((p-a)/(b-a),0,1);return t*t*(3-2*t);};
const rand=(()=>{let s=4821;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};})();

export function kilnHeatAt(progress) {
 return phase(progress, .873, .896) * (1 - phase(progress, .926, .961));
}

function makeStudioEnvironment(renderer) {
 const studio = new THREE.Scene();
 const enclosure = new THREE.Mesh(
   new THREE.BoxGeometry(28, 28, 28),
   new THREE.MeshBasicMaterial({ color: 0x655c54, side: THREE.BackSide })
 );
 studio.add(enclosure);
 const panels = [
   { position: [-6, 6, 6], width: 8, height: 5, color: 0xffeee0, radiance: 6.8 },
   { position: [7, 2, 4], width: 5, height: 5, color: 0xf1f0eb, radiance: 2.3 },
   { position: [2, 5, -7], width: 6, height: 3, color: 0xfff1e3, radiance: 3.7 },
 ];
 for (const {position, width, height, color, radiance} of panels) {
   const panel = new THREE.Mesh(
     new THREE.PlaneGeometry(width, height),
     new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(radiance) })
   );
   panel.position.set(...position);
   panel.lookAt(0, 0, 0);
   studio.add(panel);
 }
 const generator = new THREE.PMREMGenerator(renderer);
 const target = generator.fromScene(studio, .035);
 studio.traverse(object => {
   if (!object.isMesh) return;
   object.geometry.dispose();
   object.material.dispose();
 });
 generator.dispose();
 return target;
}

export async function createLiveStory(canvas,options={}){
 const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.04;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.VSMShadowMap;
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(32,1,.05,40),rig=new THREE.Group();scene.add(rig);
 const environment = makeStudioEnvironment(renderer);
 scene.environment = environment.texture;
 const key = new THREE.DirectionalLight(0xfff3e9, 2.17);
 key.castShadow = true;
 key.shadow.mapSize.set(512, 512);
 Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: .5, far: 15 });
 key.shadow.camera.updateProjectionMatrix();
 key.shadow.bias = -.00006;
 key.shadow.normalBias = .008;
 key.shadow.radius = 9;
 key.shadow.blurSamples = 8;

 const fill = new THREE.DirectionalLight(0xf4f2ec, .53);
 const rim = new THREE.DirectionalLight(0xffefe0, .64);
 const roomBounce = new THREE.HemisphereLight(0xf9f4ea, 0xbca28d, .41);
 const daylight = {
  key: new THREE.Color(0xfff3e9),
  fill: new THREE.Color(0xf4f2ec),
  rim: new THREE.Color(0xffefe0),
  bounce: new THREE.Color(0xbca28d),
 };
 const firelight = {
  key: new THREE.Color(0xffaa70),
  fill: new THREE.Color(0xff803f),
  rim: new THREE.Color(0xffae5f),
  bounce: new THREE.Color(0xec642b),
  clay: new THREE.Color(0x9d330d),
 };
 scene.add(key, key.target, fill, fill.target, rim, rim.target, roomBounce);
 const assets = [
   { url: './assets/xishi-web.glb?v=9', bytes: 8723556, fraction: 0 },
   { url: options.oreAssetPath || './assets/ore-refined.glb?v=11', bytes: 5707556, fraction: 0 },
   { url: './assets/worked-clay.glb?v=9', bytes: 563392, fraction: 0 },
 ];
 const totalBytes = assets.reduce((sum, asset) => sum + asset.bytes, 0);
 const gltf = new GLTFLoader();
 const reportTransfer = () => {
   const received = assets.reduce((sum, asset) => sum + asset.fraction * asset.bytes, 0);
   options.onProgress?.(7 + received / totalBytes * 87);
 };
 const [potAsset, oreAsset, wetAsset] = await Promise.all(assets.map(async asset => {
   const model = await gltf.loadAsync(asset.url, event => {
     asset.fraction = Math.max(asset.fraction, Math.min(1, event.loaded / (event.total || asset.bytes)));
     reportTransfer();
   });
   asset.fraction = 1;
   reportTransfer();
   return model;
 }));
 const pot=potAsset.scene,pivot=new THREE.Group();pot.scale.setScalar(18);pot.position.set(.04,-.74,0);pivot.add(pot);rig.add(pivot);const pieces={};
 pot.traverse(o=>{if(!o.isMesh)return;o.material=o.material.clone();o.castShadow=o.receiveShadow=true;pieces[o.name]=o;o.userData.origin=o.position.clone();});
 const clayMaterial=pieces.Body.material.clone();clayMaterial.roughness=.88;clayMaterial.normalScale.set(.12,.12);
 let oreMaterial,chipSource;
 const ore=oreAsset.scene;ore.scale.setScalar(17);ore.position.y=.12;rig.add(ore);let whole;const chunks=[];
 ore.traverse(o=>{if(!o.isMesh)return;if(o.name==='OreChip'){chipSource=o;o.visible=false;return;}oreMaterial=o.material;o.castShadow=true;o.receiveShadow=true;if(o.name==='RawOreWhole'){whole=o;return;}o.userData.origin=o.position.clone();o.userData.direction=o.position.clone().normalize();o.userData.travel=.024+rand()*.017;o.userData.spin=new THREE.Vector3(rand()-.5,rand()-.5,rand()-.5);chunks.push(o);});
 const wet=wetAsset.scene;wet.scale.setScalar(23);wet.position.y=-.08;rig.add(wet);let wetMesh;
 wet.traverse(o=>{if(o.isMesh){o.material=clayMaterial;o.castShadow=o.receiveShadow=true;wetMesh=o;const uv=o.geometry.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*3.5,uv.getY(i)*3.5);uv.needsUpdate=true;}});
 const slabGeo=new THREE.BoxGeometry(3.1,1.32,.055,80,20,1),base=Float32Array.from(slabGeo.attributes.position.array);const slab=new THREE.Mesh(slabGeo,clayMaterial);slab.position.y=-.08;slab.castShadow=slab.receiveShadow=true;rig.add(slab);let lastBend=-1;const slabUv=slabGeo.attributes.uv;for(let i=0;i<slabUv.count;i++)slabUv.setXY(i,slabUv.getX(i)*3.5,slabUv.getY(i)*3.5);slabUv.needsUpdate=true;
 // Small fragments use the same real rock mesh, with varied scale and orientation.
 const chipGeo=chipSource.geometry.clone();chipGeo.computeBoundingBox();const center=chipGeo.boundingBox.getCenter(new THREE.Vector3());chipGeo.translate(-center.x,-center.y,-center.z);const size=chipGeo.boundingBox.getSize(new THREE.Vector3()).length();chipGeo.scale(1/size,1/size,1/size);
 const chips=new THREE.InstancedMesh(chipGeo,oreMaterial,70);chips.frustumCulled=false;rig.add(chips);const chipData=Array.from({length:70},()=>({dir:new THREE.Vector3(rand()*2-1,rand()*2-1,rand()*2-1).normalize(),r:.38+rand()*.78,size:.006+Math.pow(rand(),3)*.037,spin:new THREE.Euler(rand()*6,rand()*6,rand()*6)}));const dummy=new THREE.Object3D();
 const dustGeo=new THREE.BufferGeometry(),dustPos=new Float32Array(360*3),dustBase=Array.from({length:360},()=>new THREE.Vector3(rand()*2-1,rand()*2-1,rand()*2-1).normalize().multiplyScalar(.25+rand()*1.2));dustGeo.setAttribute('position',new THREE.BufferAttribute(dustPos,3));const dustMat=new THREE.PointsMaterial({color:0x705848,size:.008,sizeAttenuation:true,transparent:true,opacity:.38,depthWrite:false});const dust=new THREE.Points(dustGeo,dustMat);rig.add(dust);
 const contactScale = { value: new THREE.Vector2(.82, .65) };
 const contactOpacity = { value: .05 };
 const ground = new THREE.Mesh(
   new THREE.PlaneGeometry(8, 8),
   new THREE.ShadowMaterial({ color: 0x40302a, opacity: .13, depthWrite: false })
 );
 ground.rotation.x = -Math.PI / 2;
 ground.position.y = -.745;
 ground.receiveShadow = true;
 // Layer a tighter footprint into the existing shadow receiver without another draw pass.
 ground.material.onBeforeCompile = shader => {
   shader.uniforms.contactScale = contactScale;
   shader.uniforms.contactOpacity = contactOpacity;
   shader.vertexShader = 'varying vec2 vGroundUv;\n' + shader.vertexShader;
   shader.vertexShader = shader.vertexShader.replace(
     '#include <begin_vertex>',
     '#include <begin_vertex>\nvGroundUv = uv;'
   );
   shader.fragmentShader = 'varying vec2 vGroundUv;\nuniform vec2 contactScale;\nuniform float contactOpacity;\n' + shader.fragmentShader;
   shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `
     vec2 footprint = ((vGroundUv - .5) * 8.0 - vec2(.08, .03)) / contactScale;
     float contact = 1.0 - smoothstep(.05, 1.0, dot(footprint, footprint));
     float edgeFade = 1.0 - smoothstep(.20, .48, length(vGroundUv - .5));
     gl_FragColor.a = (1.0 - (1.0 - gl_FragColor.a) * (1.0 - contact * contactOpacity)) * edgeFade;
     #include <tonemapping_fragment>
   `);
 };
 rig.add(ground);
 const kiln = createFiringKiln();
 rig.add(kiln.group, kiln.tray);
 const hiddenKiln = kilnMotionAt(0);
 let framing=options.framing==='hero'?'hero':'process';
 let yaw=0,pitch=0,zoom=1,lastP=-1;
 function fitToCanvas() {
  const {width,height}=canvas.getBoundingClientRect();
  if (width<=0 || height<=0) return false;
  const narrow=innerWidth<=760;
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,narrow?1.25:1.5));
  renderer.setSize(width,height,false);
  camera.aspect=width/height;
  positionCamera(framing==='hero' ? 0 : kilnMotionAt(lastP).presence);
  return true;
 }
 function positionCamera(kilnView) {
  const narrow=innerWidth<=760, hero=framing==='hero';
  const sceneHeight=hero ? Math.max(2.58,3.5/camera.aspect)
    : narrow ? Math.max(2.9,3.55/camera.aspect) : Math.max(4.05,5.7/camera.aspect);
  const chamberHeight = Math.max(4.65, (narrow ? 6.75 : 9.15) / camera.aspect);
  const h = lerp(sceneHeight / zoom, chamberHeight, kilnView);
  const distance=h/(2*Math.tan(THREE.MathUtils.degToRad(16)));
  const targetX = kilnView * 1.20;
  const targetY = hero ? .20 : .43 * kilnView;
  camera.position.set(targetX,targetY+distance*lerp(.30,.23,kilnView),distance);
  camera.lookAt(targetX,targetY,-.36 * kilnView);
  camera.updateProjectionMatrix();
  rig.position.x=hero || narrow ? 0 : h*camera.aspect*.165;
  const x = rig.position.x;
  key.position.set(x - 3.7, 5, 4.3);
  key.target.position.x = fill.target.position.x = rim.target.position.x = x;
  fill.position.set(x + 4.8, 1.6, 2.6);
 }
 function resize() {
  if (fitToCanvas() && lastP >= 0) {
   setLighting(lastP);
   render();
  }
 }
 function setFraming(mode, progress=mode==='hero'?1:0) {
  const next=mode==='hero'?'hero':'process';
  if (framing!==next) {
   framing=next;
   yaw=0;
   pitch=0;
   zoom=1;
  }
  fitToCanvas();
  update(progress);
 }
 function orientVessel() {
  const restingYaw=framing==='hero'?-.42:-.24;
  pivot.rotation.set(pitch,restingYaw+yaw,0);
 }
 function setLighting(progress, firing = framing==='hero' ? 0 : kilnHeatAt(progress)) {
  const hero = framing==='hero';
  const fracture = phase(progress, .133, .24) * (1 - phase(progress, .28, .37));
  const working = phase(progress, .33, .42) * (1 - phase(progress, .61, .73));
  key.intensity = lerp(hero ? 2.32 : 2.17, .96, firing);
  key.color.copy(daylight.key).lerp(firelight.key, firing);
  scene.environmentIntensity = lerp(.57 + .11 * working + (hero ? .09 : 0), .15, firing);
  fill.intensity = .53 + .13 * fracture + .24 * working + .67 * firing + (hero ? .15 : 0);
  fill.color.copy(daylight.fill).lerp(firelight.fill, firing);
  fill.position.set(rig.position.x + lerp(4.8, 2.8, firing), lerp(1.6, -.45, firing), 2.6);
  rim.intensity = .64 + .28 * fracture + .23 * working + 2.3 * firing + (hero ? .12 : 0);
  rim.color.copy(daylight.rim).lerp(firelight.rim, firing);
  rim.position.set(rig.position.x + 2.4 + .7 * fracture, 3.1 - .8 * working - 1.45 * firing, -4.6);
  roomBounce.intensity = lerp(.41, .27, firing);
  roomBounce.groundColor.copy(daylight.bounce).lerp(firelight.bounce, firing);

  const seating = phase(progress, .365, .53);
  const completed = phase(progress, .55, .675);
  ground.material.opacity = lerp(.11 + .045 * seating, .048, firing);
  contactOpacity.value = (.034 + .075 * seating + .023 * completed) * (1 - .48 * firing);
  contactScale.value.set(
    .72 + .42 * working - .15 * completed,
    .57 - .26 * working - .06 * completed
  );
 }
 function render(){renderer.render(scene,camera);}
 function bodyRadius(y){const zs=[0,.001,.004,.012,.024,.036,.045,.058,.068,.074],rs=[.023,.028,.034,.041,.047,.049,.0485,.045,.039,.034],z=(y+.66)/1.32*.074;let i=1;while(i<zs.length-1&&z>zs[i])i++;return 18*lerp(rs[i-1],rs[i],clamp((z-zs[i-1])/(zs[i]-zs[i-1]),0,1));}
 function update(p){lastP=p;const burst=phase(p,.135,.245),collapse=phase(p,.26,.345);
  ore.visible=p<.345;whole.visible=p<.135;for(const o of chunks){o.visible=p>=.135;o.position.copy(o.userData.origin).addScaledVector(o.userData.direction,burst*o.userData.travel);o.rotation.set(o.userData.spin.x*burst*.8,o.userData.spin.y*burst*.8,o.userData.spin.z*burst*.8);o.scale.setScalar(Math.max(.015,1-collapse*.985));}ore.rotation.y=-.25+phase(p,0,.3)*.12;
  const grainPhase=phase(p,.225,.27)*(1-phase(p,.335,.375)),gather=phase(p,.29,.40);chips.visible=dust.visible=grainPhase>.003;dustMat.opacity=.35*grainPhase;
  if(chips.visible){chipData.forEach((d,i)=>{dummy.position.copy(d.dir).multiplyScalar(lerp(d.r,.30,gather));dummy.position.y-=gather*.08;dummy.rotation.copy(d.spin);dummy.scale.setScalar(d.size*grainPhase);dummy.updateMatrix();chips.setMatrixAt(i,dummy.matrix);});chips.instanceMatrix.needsUpdate=true;dustBase.forEach((d,i)=>{dustPos[i*3]=d.x*(1-gather*.8);dustPos[i*3+1]=d.y*(1-gather*.8)-gather*.08;dustPos[i*3+2]=d.z*(1-gather*.8);});dustGeo.attributes.position.needsUpdate=true;}
  wet.visible=p>=.335&&p<.50;const growth=phase(p,.335,.385),flatten=phase(p,.443,.50);wet.scale.setScalar(23*Math.max(.01,growth));wetMesh.scale.set(1+flatten*.42,1+flatten*.34,1-flatten*.91);
  slab.visible=p>=.50&&p<.655;const bend=Math.min(.996,phase(p,.50,.645));if(slab.visible&&Math.abs(lastBend-bend)>.0001){lastBend=bend;const attr=slabGeo.attributes.position;for(let i=0;i<attr.count;i++){const x=base[i*3],y=base[i*3+1],z=base[i*3+2],a=x/3.1*Math.PI*2,r=bodyRadius(y);attr.setXYZ(i,lerp(x,Math.sin(a)*(r+z),bend),y,lerp(z,Math.cos(a)*(r+z),bend));}attr.needsUpdate=true;slabGeo.computeVertexNormals();}
  for(const o of Object.values(pieces)){o.visible=false;o.position.copy(o.userData.origin);}
  pieces.Body.visible=p>=.655&&p<.84;pieces.FinishedBody.visible=p>=.84;
  for(const [name,a,b,offset] of [['Spout',.665,.75,new THREE.Vector3(.035,.012,0)],['Handle',.68,.79,new THREE.Vector3(-.034,.012,0)],['Lid',.70,.835,new THREE.Vector3(0,.041,0)]]){const ob=pieces[name];ob.visible=p>=a&&(p<.84||name==='Lid');ob.position.addScaledVector(offset,1-phase(p,a,b));}
  if(p<.84){yaw=0;pitch=0;}
  orientVessel();
  const firing = framing==='hero' ? 0 : kilnHeatAt(p);
  const kilnMotion = framing==='hero' ? hiddenKiln : kilnMotionAt(p);
  kiln.update(pivot, kilnMotion, firing);
  positionCamera(kilnMotion.presence);
  const tint = lerp(1.04, 1, phase(p, .85, .975));
  for (const piece of Object.values(pieces)) piece.material.color.setRGB(tint, tint, tint);
  for (const piece of [pieces.FinishedBody, pieces.Lid]) {
   piece.material.color.setRGB(tint, tint * (1 - .06 * firing), tint * (1 - .12 * firing));
   piece.material.emissive.copy(firelight.clay).multiplyScalar(.13 * firing);
  }
  setLighting(p, firing);
  contactOpacity.value *= 1 - .72 * kilnMotion.presence;
  render();
 }
 fitToCanvas();
 update(options.initialProgress??0);
 return{update,resize,render,setFraming,orbit(x,y){yaw=x;pitch=clamp(y,-.3,.38);orientVessel();render();},rotate(d){this.orbit(yaw+d,pitch);},zoom(d){zoom=clamp(zoom+d,.8,1.45);resize();},get yaw(){return yaw;},get pitch(){return pitch;},get info(){return renderer.info.render;}};
}
