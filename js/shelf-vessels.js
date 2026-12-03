import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { createClayTexture, makeClayMaterial } from './gallery-clay.js?v=3';

export const SHELF_VESSELS = [
  { id: 'shi-piao', seal: '石瓢', name: 'Shi Piao', clay: 0x704238, finish: { roughness: .64, grain: 1.04 }, room: ['#735044', '#382522', '#201719'] },
  { id: 'xi-shi', seal: '西施', name: 'Xi Shi', clay: 0x815744, finish: { roughness: .57, grain: .89, relief: .85 }, room: ['#624238', '#342220', '#1e1618'] },
  { id: 'fang-gu', seal: '仿古', name: 'Fang Gu', clay: 0x865232, finish: { roughness: .59, grain: .96 }, room: ['#716047', '#352e23', '#1e1a18'] },
  { id: 'shui-ping', seal: '水平', name: 'Shui Ping', clay: 0xa4522b, finish: { roughness: .55, grain: .81, relief: .78 }, room: ['#824532', '#452820', '#241719'] },
  { id: 'duo-qiu', seal: '掇球', name: 'Duo Qiu', clay: 0x824632, finish: { roughness: .57, warmth: .86 }, room: ['#69505b', '#36262c', '#20171d'] },
  { id: 'seng-mao', seal: '僧帽', name: 'Seng Mao', clay: 0x7d5748, finish: { roughness: .64, grain: 1.06 }, room: ['#645358', '#31262a', '#1b1418'], angle: -.42 },
  { id: 'chuan-lu', seal: '傳爐', name: 'Chuan Lu', clay: 0x8b654c, finish: { roughness: .63, grain: 1.17, relief: 1.05 }, room: ['#705345', '#3d2e25', '#221917'], angle: -.50 },
  { id: 'zhu-duan', seal: '竹段', name: 'Zhu Duan', clay: 0x826346, finish: { roughness: .65, grain: 1.08, warmth: .74 }, room: ['#63563a', '#342f20', '#1e1a15'], angle: -.30 },
];

export async function loadShelfVessels() {
  const loader = new GLTFLoader();
  const assets = await Promise.all(SHELF_VESSELS.map(({ id }) =>
    loader.loadAsync(`./assets/gallery/${id}.glb?v=2`)
  ));
  const clayTexture = createClayTexture();

  return SHELF_VESSELS.map((vessel, index) => {
    const model = assets[index].scene;
    const sizeCorrection = vessel.id === 'xi-shi' ? 18 : 1;
    const material = makeClayMaterial(vessel.clay, clayTexture, sizeCorrection, {
      ...vessel.finish,
      ambientOcclusion: true,
    });
    model.scale.setScalar(sizeCorrection);
    model.traverse(mesh => {
      if (!mesh.isMesh) return;
      mesh.visible = sizeCorrection === 1 || mesh.name === 'FinishedBody' || mesh.name === 'Lid';
      if (mesh.visible) mesh.material = material;
    });

    const object = new THREE.Group();
    object.name = vessel.name;
    const cradle = new THREE.Group();
    cradle.rotation.y = vessel.angle ?? -.29;
    cradle.add(model);
    object.add(cradle);
    object.updateMatrixWorld(true);

    // Fit the finished vessel even when the source also carries construction pieces.
    const bounds = new THREE.Box3();
    cradle.traverseVisible(mesh => {
      if (mesh.isMesh) bounds.expandByObject(mesh, true);
    });
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    cradle.position.set(-center.x, -bounds.min.y, -center.z);

    return { ...vessel, object, model, material, width: size.x, height: size.y, depth: size.z };
  });
}
