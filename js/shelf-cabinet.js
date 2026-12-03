import * as THREE from 'three';
import { addReferenceBase } from './shelf-base.js?v=1';
import { addReferenceFrame } from './shelf-frame.js?v=1';
import { createReferenceWood } from './shelf-wood.js?v=2';

export function createCabinet() {
  const group = new THREE.Group();
  group.name = 'Scalloped wooden display shelf';
  const wood = createReferenceWood();
  addReferenceBase(group, wood);
  addReferenceFrame(group, wood);

  // Choose only the broad surfaces of the stepped rack for the eight teapots.
  const placements = [
    [-.59, 5.57, 1.18, 1.04],
    [.62, 5.57, 1.20, .99],
    [-1.51, 4.35, 1.08, 1.01],
    [2.15, 4.89, 1.23, .97],
    [-.12, 4.04, 1.09, 1.32],
    [.97, 4.04, 1.07, 1.30],
    [-.51, 3.13, .95, .87],
    [.52, 3.13, .95, .80],
  ];
  const places = placements.map(([x, y, width, height]) => ({ x, y, z: .04, width, height }));
  const size = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
  return { group, places, width: size.x, height: size.y, depth: size.z };
}
