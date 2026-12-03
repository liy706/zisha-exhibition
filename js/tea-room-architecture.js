import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const back = -4.5;

function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function surfaceTile(kind, repeatX = 1, repeatY = 1) {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  const random = randomSource(60431);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size * TAU;
      const v = y / size * TAU;
      const grain = random() - .5;
      const cloud = Math.sin(u * 2 + Math.cos(v * 3)) * Math.sin(v * 2 - u);
      let value;
      if (kind === 'wood') {
        const ripple = v + .026 * Math.sin(2 * u) + .016 * Math.cos(3 * u + v * 2);
        const stripe = Math.sin(ripple * 21) + .43 * Math.sin(ripple * 63 + Math.sin(u));
        value = 226 + 10 * stripe + 9 * cloud + 11 * grain;
      } else if (kind === 'woven') {
        const warp = Math.sin(u * 32), weft = Math.sin(v * 32);
        value = 225 + 12 * warp * weft + 8 * weft + 7 * grain + 4 * cloud;
      } else {
        value = 239 + 5 * cloud + 2 * Math.sin(u * 5 + v * 4) + 7 * grain;
      }
      const index = (y * size + x) * 4;
      pixels[index] = value;
      pixels[index + 1] = value;
      pixels[index + 2] = value;
      pixels[index + 3] = 255;
    }
  }
  const tile = new THREE.DataTexture(pixels, size, size);
  tile.colorSpace = THREE.SRGBColorSpace;
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.repeat.set(repeatX, repeatY);
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.magFilter = THREE.LinearFilter;
  tile.generateMipmaps = true;
  tile.anisotropy = 4;
  tile.needsUpdate = true;
  return tile;
}

function textureMaterial(color, texture, roughness, bumpScale = 0) {
  return new THREE.MeshStandardMaterial({ color, map: texture, bumpMap: texture, bumpScale, roughness });
}

function boxes(group) {
  const batches = new Map();
  const geometry = new THREE.BoxGeometry();
  const object = new THREE.Object3D();
  return {
    put(material, x, y, z, w, h, d, angle = 0, shade = 1, shadow = true) {
      if (!batches.has(material)) batches.set(material, new Map());
      const modes = batches.get(material);
      if (!modes.has(shadow)) modes.set(shadow, []);
      modes.get(shadow).push({ x, y, z, w, h, d, angle, shade });
    },
    build() {
      for (const [material, modes] of batches) {
        for (const [shadow, elements] of modes) {
          const mesh = new THREE.InstancedMesh(geometry, material, elements.length);
          mesh.name = material.name;
          mesh.castShadow = shadow;
          mesh.receiveShadow = true;
          elements.forEach((item, index) => {
            object.position.set(item.x, item.y, item.z);
            object.scale.set(item.w, item.h, item.d);
            object.rotation.set(0, item.angle, 0);
            object.updateMatrix();
            mesh.setMatrixAt(index, object.matrix);
            mesh.setColorAt(index, new THREE.Color().setScalar(item.shade));
          });
          group.add(mesh);
        }
      }
    },
  };
}

function addScroll(room, x) {
  const scroll = new THREE.Group();
  scroll.name = 'Tea illustration on a hanging silk scroll';
  scroll.position.set(x, 2.63, back + .135);
  const paper = new THREE.MeshStandardMaterial({
    color: 0xc7b291, roughness: .98, side: THREE.DoubleSide, map: surfaceTile('woven', 2, 4),
  });
  const rollWood = new THREE.MeshStandardMaterial({ color: 0x3f291f, roughness: .57 });
  const backing = new THREE.Mesh(new THREE.PlaneGeometry(1.10, 2.24, 12, 22), paper);
  const position = backing.geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    position.setZ(i, .019 * Math.cos(position.getX(i) * 5 + position.getY(i) * 4));
  }
  backing.geometry.computeVertexNormals();
  backing.receiveShadow = true;
  scroll.add(backing);
  const imageMaterial = new THREE.MeshStandardMaterial({ color: 0xf2e4c7, roughness: .95 });
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(.81, 1.146), imageMaterial);
  picture.position.set(0, .04, .030);
  picture.receiveShadow = true;
  scroll.add(picture);
  const painting = new THREE.TextureLoader().load(
    new URL('../assets/archive/p06-01.webp', import.meta.url).href,
  );
  painting.colorSpace = THREE.SRGBColorSpace;
  painting.anisotropy = 4;
  imageMaterial.map = painting;
  const roller = new THREE.CylinderGeometry(.025, .025, 1.25, 16);
  for (const end of [-1, 1]) {
    const mesh = new THREE.Mesh(roller, rollWood);
    mesh.position.y = end * 1.12;
    mesh.rotation.z = Math.PI / 2;
    mesh.castShadow = true;
    scroll.add(mesh);
  }
  const tie = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-.35, 1.13, .01), new THREE.Vector3(0, 1.49, -.04), new THREE.Vector3(.35, 1.13, .01),
    ]),
    new THREE.LineBasicMaterial({ color: 0x76523d }),
  );
  scroll.add(tie);
  room.add(scroll);
}

function addLantern(room, position, scale = 1) {
  const lantern = new THREE.Group();
  lantern.name = 'Ribbed mulberry-paper pendant';
  lantern.position.copy(position);
  lantern.scale.setScalar(scale);
  const profile = [
    [0, -.51], [.23, -.51], [.33, -.48], [.43, -.38], [.50, -.17], [.525, .06],
    [.49, .28], [.40, .43], [.26, .51], [.19, .52], [0, .52],
  ];
  const softPaper = new THREE.MeshStandardMaterial({
    color: 0xf1cea1, emissive: 0xffb45c, emissiveIntensity: .76,
    roughness: .94, map: surfaceTile('woven', 1, 1),
  });
  const cane = new THREE.MeshStandardMaterial({ color: 0x935c35, roughness: .82 });
  const brass = new THREE.MeshStandardMaterial({ color: 0x644325, metalness: .46, roughness: .51 });
  const shade = new THREE.Mesh(new THREE.LatheGeometry(
    profile.map(point => new THREE.Vector2(...point)), 64,
  ), softPaper);
  lantern.add(shade);
  const ribMesh = new THREE.InstancedMesh(new THREE.TorusGeometry(1, .011, 5, 48), cane, 27);
  const rib = new THREE.Object3D();
  for (let i = 0; i < ribMesh.count; i++) {
    const y = -.477 + i * .972 / (ribMesh.count - 1);
    const index = profile.findIndex(point => point[1] > y);
    const [r0, y0] = profile[index - 1], [r1, y1] = profile[index];
    const radius = THREE.MathUtils.lerp(r0, r1, (y - y0) / (y1 - y0)) + .002;
    rib.position.y = y;
    rib.rotation.x = Math.PI / 2;
    rib.scale.set(radius, radius, 1);
    rib.updateMatrix();
    ribMesh.setMatrixAt(i, rib.matrix);
  }
  lantern.add(ribMesh);
  for (const [y, r] of [[-.51, .225], [.535, .165]]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .056, 36), brass);
    cap.position.y = y;
    lantern.add(cap);
  }
  const cordLength = (5.49 - position.y) / scale - .53;
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(.009, .009, cordLength, 10), brass);
  cord.position.y = .53 + cordLength / 2;
  lantern.add(cord);
  room.add(lantern);
}

function addPlant(room, x, z) {
  const plant = new THREE.Group();
  plant.name = 'Branches in a dark stoneware vase';
  plant.position.set(x, 0, z);
  const body = new THREE.Mesh(
    new THREE.LatheGeometry([
      [0, .02], [.226, .02], [.34, .065], [.43, .22], [.445, .38], [.42, .50],
      [.34, .61], [.208, .67], [.173, .72], [.172, .80], [.213, .825], [.211, .864],
      [.155, .864], [.148, .78], [.15, .68], [.275, .60], [.32, .42], [0, .405],
    ].map(point => new THREE.Vector2(...point)), 54),
    textureMaterial(0x514b3d, surfaceTile('plaster', 2, 1), .54, .024),
  );
  body.castShadow = body.receiveShadow = true;
  plant.add(body);
  const earth = new THREE.Mesh(new THREE.CircleGeometry(.15, 24), new THREE.MeshStandardMaterial({ color: 0x372d20, roughness: 1 }));
  earth.rotation.x = -Math.PI / 2;
  earth.position.y = .775;
  plant.add(earth);
  const random = randomSource(20613);
  const stalks = [];
  const leafVertices = [];
  const leafColors = [];
  const leafFaces = [];
  const green = [0x405530, 0x516339, 0x627347, 0x798855, 0x354b32, 0x6e8150]
    .map(color => new THREE.Color(color));
  const veins = new THREE.Color(0x9d9d6c);
  const up = new THREE.Vector3(0, 1, 0);
  const vector = (x, y, z) => new THREE.Vector3(x, y, z);
  const directionAt = (angle, rise) => vector(Math.cos(angle), rise, Math.sin(angle)).normalize();

  function stem(points, radius, segments, taper) {
    const spline = new THREE.CatmullRomCurve3(points);
    const sides = 6;
    const tube = new THREE.TubeGeometry(spline, segments, radius, sides, false);
    const positions = tube.getAttribute('position');
    const position = new THREE.Vector3();
    for (let ring = 0; ring <= segments; ring++) {
      const u = ring / segments;
      const center = spline.getPointAt(u);
      const shrink = THREE.MathUtils.lerp(1, taper, u ** .68);
      for (let side = 0; side <= sides; side++) {
        const index = ring * (sides + 1) + side;
        position.fromBufferAttribute(positions, index).lerp(center, 1 - shrink);
        positions.setXYZ(index, position.x, position.y, position.z);
      }
    }
    stalks.push(tube);
    return spline;
  }

  function leaf(base, direction, size, shade) {
    const rows = 9, columns = 5;
    const offset = leafVertices.length / 3;
    const width = size * (.19 + random() * .105);
    const droop = size * (.10 + random() * .31);
    const bulge = size * (.038 + random() * .067);
    const twist = (random() - .5) * 1.18;
    const skew = (random() - .5) * .26;
    const side = new THREE.Vector3().crossVectors(up, direction).normalize().applyAxisAngle(direction, twist);
    const normal = new THREE.Vector3().crossVectors(direction, side).normalize();
    const point = new THREE.Vector3();
    const tint = new THREE.Color();
    for (let row = 0; row < rows; row++) {
      const t = row / (rows - 1);
      const outline = .011 + Math.sin(Math.PI * t) ** .82 * (1.18 - .44 * t);
      for (let column = 0; column < columns; column++) {
        const across = (column / (columns - 1)) * 2 - 1;
        const rib = 1 - Math.abs(across);
        point.copy(base).addScaledVector(direction, size * t);
        point.addScaledVector(side, width * (across * (1 + skew * across) + .14 * Math.sin(Math.PI * t)) * outline);
        point.addScaledVector(up, -.82 * droop * t ** 2 + .68 * bulge * Math.sin(Math.PI * t));
        point.addScaledVector(normal, bulge * ((rib ** 2 - .35) * outline + .27 * across * t));
        leafVertices.push(point.x, point.y, point.z);
        // A paler midrib runs along the curved blade. The edges stay slightly darker.
        const ribStrength = column === 2 ? .22 * Math.sin(Math.PI * t ** .7) : .018;
        tint.copy(shade).multiplyScalar(.79 + .16 * rib + .17 * t).lerp(veins, ribStrength);
        leafColors.push(tint.r, tint.g, tint.b);
        if (column > 0 && row > 0) {
          const d = offset + row * columns + column;
          leafFaces.push(d - columns - 1, d - columns, d - 1, d - 1, d - columns, d);
        }
      }
    }
  }

  function foliage(sprig, azimuth, count, vigor) {
    for (let leafIndex = 0; leafIndex < count; leafIndex++) {
      const t = .20 + .73 * (leafIndex / count) + .04 * random();
      const side = leafIndex % 2 ? 1 : -1;
      const bearing = azimuth + side * (.71 + random() * .62);
      const pitch = -.12 + .57 * random();
      const base = sprig.getPoint(t);
      const outward = directionAt(bearing, pitch);
      const start = base.clone().addScaledVector(outward, (.020 + random() * .015) * vigor);
      stem([base, base.clone().lerp(start, .43).addScaledVector(up, .006), start], .0018 * vigor, 3, .64);
      const size = (.099 + .105 * random()) * vigor * (1 - t * .29);
      leaf(start, outward, size, green[Math.floor(random() * green.length)]);
    }
  }

  const trunks = [
    stem([vector(-.025, .76, 0), vector(-.09, 1.06, .018), vector(-.06, 1.44, -.08),
      vector(.125, 1.85, -.15), vector(.09, 2.20, -.16), vector(.30, 2.59, -.24)], .033, 26, .12),
    stem([vector(-.053, 1.32, -.044), vector(-.29, 1.58, .05), vector(-.38, 1.92, .13),
      vector(-.60, 2.29, .16)], .021, 18, .10),
  ];
  for (let branch = 0; branch < 14; branch++) {
    const trunk = trunks[branch < 9 ? 0 : 1];
    const level = (branch < 9 ? .34 + branch * .073 : .23 + (branch - 9) * .15) + .021 * random();
    const origin = trunk.getPoint(level);
    const azimuth = branch * 2.39996 + .30 * (random() - .5);
    const spread = (.43 + .32 * random()) * (1.08 - .49 * level);
    const reach = directionAt(azimuth, .30 + .41 * random());
    const peak = origin.clone().addScaledVector(reach, spread);
    const curve = stem([
      origin,
      origin.clone().addScaledVector(reach, spread * .30).addScaledVector(up, .081),
      origin.clone().addScaledVector(reach, spread * .64).addScaledVector(up, .113),
      peak,
    ], (.010 + .005 * random()) * (1.12 - level * .49), 13, .18);
    const twigs = 3 + (branch % 2);
    for (let twig = 0; twig < twigs; twig++) {
      const side = twig % 2 ? 1 : -1;
      const attach = .32 + twig * (.57 / twigs) + random() * .09;
      const base = curve.getPoint(attach);
      const bearing = azimuth + side * (.47 + .54 * random());
      const advance = directionAt(bearing, -.03 + .38 * random());
      const length = .17 + .21 * random();
      const tip = base.clone().addScaledVector(advance, length);
      const sprig = stem([
        base, base.clone().lerp(tip, .48).addScaledVector(up, .024 + .041 * random()), tip,
      ], (.0033 + .0018 * random()) * (1 - attach * .42), 8, .23);
      foliage(sprig, bearing, 4 + ((twig + branch) % 3), .74 + .48 * random());
    }
    foliage(curve, azimuth, 3 + (branch % 3), .77 + random() * .40);
  }
  const stemsGeometry = mergeGeometries(stalks);
  stalks.forEach(geometry => geometry.dispose());
  const branches = new THREE.Mesh(stemsGeometry, new THREE.MeshStandardMaterial({ color: 0x564b35, roughness: .87 }));
  branches.castShadow = true;
  plant.add(branches);
  const leavesGeometry = new THREE.BufferGeometry();
  leavesGeometry.setAttribute('position', new THREE.Float32BufferAttribute(leafVertices, 3));
  leavesGeometry.setAttribute('color', new THREE.Float32BufferAttribute(leafColors, 3));
  leavesGeometry.setIndex(leafFaces);
  leavesGeometry.computeVertexNormals();
  const leaves = new THREE.Mesh(leavesGeometry, new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: .69,
  }));
  leaves.castShadow = leaves.receiveShadow = true;
  plant.add(leaves);
  room.add(plant);
}

export function createTeaRoomArchitecture() {
  const room = new THREE.Group();
  room.name = 'Timber tea room with courtyard daylight';
  const mesh = boxes(room);
  const random = randomSource(823471);
  const neutralWood = surfaceTile('wood', 5, 2);
  const timber = textureMaterial(0x453428, neutralWood, .63, .016);
  timber.name = 'Deep-stained exposed timber';
  const trim = textureMaterial(0x544133, neutralWood, .54, .013);
  trim.name = 'Honed window joinery';
  const flooring = textureMaterial(0x60493a, surfaceTile('wood', 4, 2), .57, .01);
  flooring.name = 'Lengthwise wooden floorboards';
  const foundation = new THREE.MeshStandardMaterial({ color: 0x3b3028, roughness: .84 });
  const lime = textureMaterial(0xcbb394, surfaceTile('plaster', 4, 2), .96, .031);
  lime.name = 'Warm brushed plaster';
  const glow = new THREE.MeshBasicMaterial({ color: 0xdedccc, map: surfaceTile('plaster', 2, 2) });
  glow.name = 'Bright courtyard beyond the lattice';
  const hemp = textureMaterial(0xaf956f, surfaceTile('woven', 5, 3), .96, .015);
  hemp.name = 'Fine woven seating mat';
  const matBinding = textureMaterial(0x71523d, surfaceTile('woven', 4, 1), .88, .011);
  const tint = () => .91 + random() * .17;
  const b = (m, x, y, z, w, h, d, angle = 0, shade = 1, shadow = true) =>
    mesh.put(m, x, y, z, w, h, d, angle, shade, shadow);

  b(foundation, 0, -.10, 1.95, 14.7, .16, 13.2, 0, 1, false);
  for (let row = 0; row < 30; row++) {
    const z = -4.43 + row * .435;
    const first = 3.10 + random() * 2.0;
    const second = 4.10 + random() * 1.4;
    const spans = [first, second, 14.60 - first - second];
    let x = -7.30;
    for (const length of spans) {
      b(flooring, x + length / 2, -.025, z, length - .010, .05, .426, 0, tint(), false);
      x += length;
    }
  }
  // Full plaster bays leave a real opening for light at the right side of the back wall.
  b(lime, -3.17, 2.81, back, 6.63, 5.63, .21, 0, 1, false);
  b(lime, 2.92, .63, back, 5.56, 1.26, .21, 0, 1, false);
  b(lime, 2.92, 5.34, back, 5.56, .77, .21, 0, 1, false);
  b(lime, 6.08, 2.81, back, .77, 5.63, .21, 0, 1, false);
  b(lime, -6.46, 2.78, -.49, .21, 5.57, 8.15, 0, .89, false);
  b(lime, 6.46, 2.82, -2.87, .21, 5.64, 3.4, 0, .83, false);
  b(timber, 0, .23, back + .14, 12.93, .46, .13);
  b(trim, 0, .49, back + .16, 12.93, .075, .21);
  b(timber, -6.35, .23, -.48, .105, .46, 8.0);
  b(timber, 6.35, .23, -2.87, .105, .46, 3.4);
  b(timber, 0, 5.37, back + .20, 13.1, .25, .39);
  b(timber, 0, 4.99, back + .12, 12.82, .135, .22);
  for (const x of [-6.3, -5.17, -.16, 6.3]) {
    b(timber, x, 2.73, back + .16, .225, 5.45, .35, 0, tint());
    b(trim, x, .17, back + .18, .28, .24, .40);
  }
  for (const z of [-2.20, .76, 3.8]) b(timber, -6.34, 2.73, z, .23, 5.46, .23);
  for (const z of [-3.23, -.86]) b(timber, 6.34, 2.76, z, .24, 5.52, .24);
  b(timber, 0, 5.71, -.43, 13.14, .12, 8.25, 0, .98, false);
  for (const z of [-4.35, -2.82, -1.30, .26, 1.81, 3.35]) {
    b(timber, 0, 5.46, z, 13.13, .34, .29, 0, tint());
    b(trim, 0, 5.29, z, 13.12, .046, .34, 0, .92);
  }
  for (let x = -5.8; x < 6; x += .76) b(trim, x, 5.64, -.48, .105, .12, 8.28, 0, tint());

  b(glow, 2.92, 3.05, -4.88, 5.70, 3.92, .055, 0, 1, false);
  const facade = back + .12;
  for (const y of [1.24, 2.24, 4.95]) {
    b(timber, 2.92, y, facade, 5.64, .13, .28);
    b(trim, 2.92, y - .09, facade + .11, 5.71, .037, .17);
  }
  for (const x of [.14, 1.53, 2.92, 4.31, 5.7]) b(timber, x, 3.1, facade, .116, 3.73, .27);
  for (let bay = 0; bay < 4; bay++) {
    const center = .835 + 1.39 * bay;
    const projected = facade + .10;
    for (const offset of [-.45, -.225, 0, .225, .45]) {
      b(trim, center + offset, 3.555, projected, .032, 2.57, .09);
      b(trim, center + offset, 1.75, projected, .033, .87, .10);
    }
    for (const height of [2.78, 3.55, 4.34]) {
      b(trim, center, height, projected, 1.33, .031, .10);
      for (const side of [-1, 1]) {
        b(trim, center + side * .249, height, projected + .01, .043, .36, .11);
        b(trim, center, height + side * .182, projected + .01, .52, .043, .11);
      }
    }
    b(trim, center, 1.75, projected, 1.30, .048, .10);
  }

  b(hemp, 1.40, .023, 1.02, 5.62, .040, 4.44, 0, 1, false);
  for (const side of [-1, 1]) {
    b(matBinding, 1.40 + 2.805 * side, .045, 1.02, .078, .019, 4.52, 0, 1, false);
    b(matBinding, 1.40, .045, 1.02 + 2.22 * side, 5.67, .019, .085, 0, 1, false);
  }
  b(matBinding, 1.40, .045, 2.19, 5.54, .009, .022, 0, 1, false);
  b(matBinding, 1.40, .045, -.04, 5.54, .009, .022, 0, 1, false);
  mesh.build();

  addScroll(room, -.86);
  addLantern(room, new THREE.Vector3(2.34, 4.05, -.03));
  addPlant(room, 4.87, -2.53);
  return room;
}
