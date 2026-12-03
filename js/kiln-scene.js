import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const chamberDepth = 3.12;
const innerRadius = 1.73;
const outerRadius = 2.10;
const spring = 1.27;
const innerRise = 1.28;
const outerRise = 1.63;
const floorHeight = .18;
const approach = 1.28;
const interior = -1.67;
const angle = -.54;
const direction = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
const soot = new THREE.Color(0x624939);
const brickColors = [0x96745e, 0xa27c64, 0x8f6d5b, 0xa17e66, 0x8c6753, 0x987867]
  .map(color => new THREE.Color(color));

const ease = (value, start, end) => THREE.MathUtils.smoothstep(value, start, end);

export function kilnMotionAt(progress) {
  const presence = ease(progress, .84, .857) * (1 - ease(progress, .949, .967));
  const loading = ease(progress, .854, .888);
  const unloading = ease(progress, .931, .954);
  const distance = THREE.MathUtils.lerp(0, interior - approach, loading * (1 - unloading));
  const lift = (floorHeight + .056) * ease(progress, .849, .865) * (1 - ease(progress, .947, .958));
  return { presence, lift, distance };
}

function block(x, y, z, width, height, depth) {
  const geometry = new THREE.BoxGeometry(width, height, depth).toNonIndexed();
  return geometry.translate(x, y, z);
}

function firebrick(x, y, z, width, height, depth) {
  const edge = .011;
  const halfWidth = width / 2 - edge;
  const halfHeight = height / 2 - edge;
  const shape = new THREE.Shape();
  shape.moveTo(-halfWidth, -halfHeight);
  shape.lineTo(halfWidth, -halfHeight);
  shape.lineTo(halfWidth, halfHeight);
  shape.lineTo(-halfWidth, halfHeight);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: depth - edge * 2, steps: 1, bevelEnabled: true,
    bevelSize: edge, bevelThickness: edge, bevelSegments: 1,
  }).translate(x, y, z - depth / 2 + edge);
}

function paint(geometry, color) {
  const count = geometry.getAttribute('position').count;
  const values = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    color.toArray(values, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(values, 3));
  return geometry;
}

function profile(start, end, rIn, hIn, rOut, hOut) {
  const outline = new THREE.Shape();
  const steps = Math.max(3, Math.ceil((end - start) * 10));
  outline.moveTo(Math.cos(start) * rIn, spring + Math.sin(start) * hIn);
  for (let i = 0; i <= steps; i++) {
    const a = THREE.MathUtils.lerp(start, end, i / steps);
    outline.lineTo(Math.cos(a) * rOut, spring + Math.sin(a) * hOut);
  }
  for (let i = steps; i >= 0; i--) {
    const a = THREE.MathUtils.lerp(start, end, i / steps);
    outline.lineTo(Math.cos(a) * rIn, spring + Math.sin(a) * hIn);
  }
  outline.closePath();
  return outline;
}

function extrude(shape, depth, back, bevelEnabled = false) {
  return new THREE.ExtrudeGeometry(shape, {
    depth, steps: 1, bevelEnabled,
    bevelSize: .009, bevelThickness: .007, bevelSegments: 1,
  }).translate(0, floorHeight, back);
}

function buildMasonry() {
  const parts = [];
  const add = (geometry, color) => parts.push(paint(geometry, color));
  const wallWidth = outerRadius - innerRadius;
  const sideX = innerRadius + wallWidth / 2;
  const kilnDepth = chamberDepth + .34;
  add(block(0, floorHeight / 2, -kilnDepth / 2, outerRadius * 2 + .18, floorHeight, kilnDepth + .15), soot);
  add(block(0, floorHeight - .033, -chamberDepth / 2, innerRadius * 2, .066, chamberDepth), new THREE.Color(0x81705e));

  for (const side of [-1, 1]) {
    const x = side * sideX;
    add(block(x, floorHeight + spring / 2, -kilnDepth / 2, wallWidth - .045, spring, kilnDepth - .04), soot);
    const courses = 5;
    const rows = 7;
    for (let layer = 0; layer < courses; layer++) {
      const courseHeight = spring / courses;
      const courseY = floorHeight + (layer + .5) * courseHeight;
      for (let row = 0; row < rows; row++) {
        const z0 = row === 0 ? 0 : -kilnDepth * (row + (layer % 2) * .28) / rows;
        const z1 = row === rows - 1 ? -kilnDepth : -kilnDepth * (row + 1 + (layer % 2) * .28) / rows;
        const tint = brickColors[(layer * 3 + row * 5 + (side + 1)) % brickColors.length];
        add(firebrick(x, courseY, (z0 + z1) / 2, wallWidth, courseHeight - .013, z0 - z1 - .014), tint);
      }
    }
  }

  const vaultCore = profile(0, Math.PI, innerRadius + .02, innerRise + .021, outerRadius - .025, outerRise - .025);
  add(extrude(vaultCore, kilnDepth - .028, -kilnDepth + .014), soot);
  const archRows = 5;
  const wedges = 13;
  for (let row = 0; row < archRows; row++) {
    const depth = kilnDepth / archRows;
    for (let wedge = 0; wedge < wedges; wedge++) {
      const start = wedge * Math.PI / wedges + .008;
      const end = (wedge + 1) * Math.PI / wedges - .008;
      const shape = profile(start, end, innerRadius, innerRise, outerRadius, outerRise);
      const tint = brickColors[(wedge * 5 + row * 3) % brickColors.length];
      add(extrude(shape, depth - .025, -(row + 1) * depth + .013, true), tint);
    }
  }

  const back = new THREE.Shape();
  back.moveTo(innerRadius, 0);
  back.lineTo(innerRadius, spring);
  for (let i = 1; i <= 24; i++) {
    const a = i * Math.PI / 24;
    back.lineTo(Math.cos(a) * innerRadius, spring + Math.sin(a) * innerRise);
  }
  back.lineTo(-innerRadius, 0);
  back.closePath();
  add(extrude(back, .28, -chamberDepth - .28), new THREE.Color(0x76563e));

  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

export function createFiringKiln() {
  const group = new THREE.Group();
  group.name = 'Firing kiln';
  group.visible = false;
  group.rotation.y = angle;
  const entryX = -direction.x * approach;
  const entryZ = -direction.z * approach;
  group.position.set(entryX, -.745, entryZ);

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .94,
  });
  const shell = new THREE.Mesh(buildMasonry(), material);
  shell.receiveShadow = true;
  group.add(shell);

  const trayMaterial = new THREE.MeshStandardMaterial({
    color: 0x8b725b, roughness: .93,
  });
  const tray = new THREE.Mesh(firebrick(0, 0, 0, 3.12, .05, 1.98), trayMaterial);
  tray.visible = false;
  tray.rotation.y = angle;
  tray.receiveShadow = true;

  const chamberLight = new THREE.PointLight(0xff8849, 0, 5.2, 2);
  chamberLight.position.set(.66, 1.07, -2.70);
  group.add(chamberLight);

  return {
    group, tray,
    update(pivot, { presence, lift, distance }, heat) {
      group.visible = presence > .001;
      pivot.position.set(direction.x * distance, lift, direction.z * distance);
      tray.visible = lift > .038;
      tray.position.set(pivot.position.x, lift - .769, pivot.position.z);
      if (!group.visible) return;
      const withdrawal = 1 - presence;
      group.position.set(entryX + 13 * withdrawal ** 1.3, -.745, entryZ - 9 * withdrawal);
      chamberLight.intensity = 8.5 * heat;
    },
  };
}
