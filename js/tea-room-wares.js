import * as THREE from 'three';
import { createReferenceWood } from './shelf-wood.js';
import { createClayTexture, makeClayMaterial } from './gallery-clay.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const tableCenter = new THREE.Vector3(1.55, 0, .45);
const tabletop = 1.35;
const slatTop = 1.417;
const tau = Math.PI * 2;

function mesh(parent, geometry, material, position = [0, 0, 0], shadow = true) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(...position);
  object.castShadow = shadow;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function at(parent, name, x = 0, y = 0, z = 0) {
  const node = new THREE.Group();
  node.name = name;
  node.position.set(x, y, z);
  parent.add(node);
  return node;
}

function roundPanel(width, height, depth, corner = .04, bevel = .012) {
  const x = width / 2 - bevel;
  const z = depth / 2 - bevel;
  const r = Math.min(corner, x, z);
  const shape = new THREE.Shape();
  shape.moveTo(-x + r, -z);
  shape.lineTo(x - r, -z);
  shape.quadraticCurveTo(x, -z, x, -z + r);
  shape.lineTo(x, z - r);
  shape.quadraticCurveTo(x, z, x - r, z);
  shape.lineTo(-x + r, z);
  shape.quadraticCurveTo(-x, z, -x, z - r);
  shape.lineTo(-x, -z + r);
  shape.quadraticCurveTo(-x, -z, -x + r, -z);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: height - 2 * bevel, bevelEnabled: true, bevelThickness: bevel,
    bevelSize: bevel, bevelSegments: 3, curveSegments: 5,
  });
  geometry.translate(0, 0, -height / 2 + bevel);
  return geometry.rotateX(Math.PI / 2);
}

function turned(knots, radial = 64) {
  const curve = new THREE.CatmullRomCurve3(knots.map(([r, y]) => new THREE.Vector3(r, y, 0)));
  const profile = curve.getPoints(knots.length * 2).map(({ x, y }) => new THREE.Vector2(Math.max(0, x), y));
  return new THREE.LatheGeometry(profile, radial);
}

function tube(knots, start, end = start, seg = 32, ring = 12) {
  const curve = new THREE.CatmullRomCurve3(knots.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const geometry = new THREE.TubeGeometry(curve, seg, 1, ring, false);
  const positions = geometry.getAttribute('position');
  const vertex = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const center = curve.getPointAt(t);
    const radius = THREE.MathUtils.lerp(start, end, t);
    for (let j = 0; j <= ring; j++) {
      const index = i * (ring + 1) + j;
      vertex.fromBufferAttribute(positions, index).lerp(center, 1 - radius);
      positions.setXYZ(index, vertex.x, vertex.y, vertex.z);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

function rim(parent, radius, thickness, material, position = [0, 0, 0], shadow = true) {
  const band = mesh(parent, new THREE.TorusGeometry(radius, thickness, 6, 48), material, position, shadow);
  band.rotation.x = Math.PI / 2;
  return band;
}

function wovenTile(size = 96, wide = false) {
  const bytes = new Uint8Array(size * size * 4);
  let seed = 1117;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const a = Math.cos(i * Math.PI / (wide ? 4 : 3));
      const b = Math.cos(j * Math.PI / 3);
      const value = 188 + 20 * a + 19 * b + 9 * a * b + (seed / 4294967296 - .5) * 24;
      const index = (j * size + i) * 4;
      bytes.set([value, value, value, 255], index);
    }
  }
  const tex = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function topFabric(parent, fabric, width, depth, y, x, z) {
  const geometry = new THREE.PlaneGeometry(width, depth, 20, 5);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const curve = Math.cos(pos.getX(i) * 4.6) * Math.cos(pos.getZ(i) * 9.1);
    pos.setY(i, curve * .002);
  }
  geometry.computeVertexNormals();
  return mesh(parent, geometry, fabric, [x, y, z], false);
}

function buildTable(group, wood) {
  const table = at(group, 'Low rosewood tea table', ...tableCenter.toArray());
  const boards = new Map();
  function add(material, geometry, x, y, z) {
    geometry.translate(x, y, z);
    const parts = boards.get(material) || [];
    parts.push(geometry);
    boards.set(material, parts);
  }

  add(wood.horizontal, roundPanel(4.25, .15, 2.05, .105, .035), 0, tabletop - .075, 0);
  add(wood.carving, roundPanel(4.13, .078, 1.93, .085, .015), 0, 1.195, 0);
  add(wood.horizontal, roundPanel(4.22, .034, 2.017, .095, .010), 0, 1.234, 0);
  for (const side of [-1, 1]) {
    add(wood.horizontal, roundPanel(3.85, .153, .113, .024), 0, 1.077, side * .822);
    add(wood.carving, roundPanel(3.56, .031, .048, .013, .008), 0, 1.005, side * .873);
    add(wood.carving, roundPanel(.105, .138, 1.58, .025), side * 1.841, 1.073, 0);
    add(wood.side, roundPanel(.102, .082, 1.435, .025), side * 1.842, .35, 0);
    for (const end of [-1, 1]) {
      const foot = roundPanel(.226, 1.06, .221, .039, .025);
      const position = foot.getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        // The lower posts turn gently inwards beneath the straight waist.
        const t = THREE.MathUtils.clamp(position.getY(i) / 1.06 + .5, 0, 1);
        const inset = .074 * (1 - Math.sin(t * Math.PI / 2)) ** 2;
        const taper = .84 + .16 * THREE.MathUtils.smoothstep(t, .06, .82) + .07 * Math.exp(-55 * (t - .12) ** 2);
        position.setX(i, position.getX(i) * taper - side * inset);
        position.setZ(i, position.getZ(i) * taper - end * inset * .41);
      }
      foot.computeVertexNormals();
      add(wood.vertical, foot, side * 1.846, .531, end * .822);
      add(wood.carving, roundPanel(.224, .052, .215, .044, .012), side * 1.778, .031, end * .789);

      // A carved upright return makes the shallow apron read as joinery.
      const x = side * 1.697;
      const knots = [[x, 1.129, end * .887], [x - side * .12, 1.091, end * .888],
        [x - side * .26, 1.048, end * .887], [x - side * .36, 1.043, end * .887]];
      add(wood.carving, tube(knots, .011, .009, 14, 8), 0, 0, 0);
    }
  }
  for (const [material, parts] of boards) {
    const joinery = mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g));
    mesh(table, joinery, material);
    parts.forEach(part => part.dispose());
  }

  const runnerTex = wovenTile();
  runnerTex.repeat.set(12, 6);
  const cloth = new THREE.MeshStandardMaterial({
    color: 0x94734e, map: runnerTex, roughness: .98, bumpMap: runnerTex, bumpScale: .007,
    side: THREE.DoubleSide,
  });
  const thread = new THREE.MeshStandardMaterial({ color: 0x574738, roughness: 1 });
  topFabric(table, cloth, 3.92, .74, tabletop + .006, .02, -.075);
  const border = new THREE.BoxGeometry(3.91, .004, .015);
  mesh(table, border, thread, [.02, tabletop + .009, -.429], false);
  mesh(table, border, thread, [.02, tabletop + .009, .279], false);
  const seams = new THREE.InstancedMesh(new THREE.BoxGeometry(3.89, .001, .0026), wood.recess, 4);
  const matrix = new THREE.Matrix4();
  [-.735, -.417, .31, .725].forEach((z, i) => {
    seams.setMatrixAt(i, matrix.makeTranslation(.015, tabletop + .001, z));
  });
  table.add(seams);
}

function buildTray(group, wood) {
  const tray = at(group, 'Slatted hardwood draining tray', 1.54, 0, .34);
  mesh(tray, roundPanel(2.37, .038, .865, .039, .012), wood.carving, [0, 1.373, 0]);
  mesh(tray, roundPanel(2.26, .029, .752, .031, .008), wood.recess, [0, 1.387, 0]);
  const slat = roundPanel(2.202, .024, .054, .014, .004);
  const slats = new THREE.InstancedMesh(slat, wood.horizontal, 11);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 11; i++) slats.setMatrixAt(i, matrix.makeTranslation(0, slatTop - .012, (i - 5) * .0656));
  slats.castShadow = slats.receiveShadow = true;
  tray.add(slats);
  const longRail = roundPanel(2.365, .050, .061, .015, .008);
  const shortRail = roundPanel(.061, .050, .757, .015, .008);
  for (const s of [-1, 1]) {
    mesh(tray, longRail, wood.carving, [0, 1.398, s * .396]);
    mesh(tray, shortRail, wood.carving, [s * 1.149, 1.398, 0]);
  }
  const m = new THREE.MeshStandardMaterial({ color: 0x78604c, roughness: .49, metalness: .74 });
  const pin = new THREE.CylinderGeometry(.012, .012, .006, 16);
  for (const x of [-1.139, 1.139]) for (const z of [-.394, .394]) mesh(tray, pin, m, [x, 1.425, z]);
}

function buildCups(group, clayTexture, wood) {
  const clay = [0x63302a, 0x7a3a2c, 0x523333].map(color => makeClayMaterial(color, clayTexture, 2.5, {
    roughness: .66, grain: .83, relief: .84, warmth: .78,
  }));
  const cupGeometry = turned([[0, 0], [.065, 0], [.073, .008], [.073, .020], [.095, .027],
    [.122, .051], [.143, .093], [.153, .131], [.155, .153], [.151, .161], [.144, .158],
    [.141, .147], [.138, .125], [.128, .094], [.109, .065], [.086, .048], [.059, .038], [0, .036]], 64);
  const saucerGeometry = turned([[0, 0], [.129, 0], [.158, .004], [.179, .014], [.197, .038],
    [.199, .050], [.190, .053], [.181, .047], [.163, .034], [.141, .024], [.108, .019], [0, .019]], 64);
  const cups = [];
  const cupBasins = [];
  [[1.23, 1.065], [1.83, 1.135], [2.43, 1.035]].forEach(([x, z], index) => {
    const cup = at(group, `Zisha tasting cup ${index + 1}`, x, tabletop + .022, z);
    mesh(group, saucerGeometry, wood.carving, [x, tabletop + .001, z]);
    mesh(cup, cupGeometry, clay[index]);
    const cupBasin = at(cup, 'Cup liquid surface anchor', 0, .036, 0);
    cupBasin.userData.radius = .108;
    cupBasin.userData.depth = .109;
    cupBasins.push(cupBasin);
    cups.push(cup);
  });
  return { cups, cupBasins };
}

function buildPitcher(group) {
  const pitcher = at(group, 'Handblown glass fairness pitcher', 2.02, slatTop, .34);
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: .019, transmission: 1,
    thickness: .031, ior: 1.47, specularIntensity: 1,
    attenuationColor: new THREE.Color(0xf1f0e7), attenuationDistance: 1.4,
  });
  const footGlass = new THREE.MeshPhysicalMaterial({
    color: 0xfafbf7, roughness: .028, transmission: .995, thickness: .060, ior: 1.47,
    attenuationColor: new THREE.Color(0xeaf3ed), attenuationDistance: 1.15,
  });
  const profile = turned([[0, .009], [.133, .009], [.177, .012], [.192, .020], [.198, .041],
    [.218, .091], [.227, .151], [.225, .226], [.212, .286], [.195, .344], [.187, .390],
    [.194, .406], [.188, .415], [.180, .408], [.177, .391], [.179, .345], [.195, .281],
    [.208, .220], [.211, .150], [.202, .091], [.180, .056], [.155, .046], [.112, .043], [0, .043]], 96);
  const position = profile.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const lip = Math.max(0, x / (Math.hypot(x, z) || 1)) ** 7 * THREE.MathUtils.smoothstep(y, .30, .407);
    const irregularity = .006 * Math.sin(Math.atan2(z, x) * 3) * Math.sin(y * 7);
    position.setXYZ(i, x + .042 * lip, y - .010 * lip, z * (1 + irregularity));
  }
  profile.computeVertexNormals();
  mesh(pitcher, profile, glass, [0, 0, 0], false).renderOrder = 3;
  rim(pitcher, .163, .006, footGlass, [0, .015, 0], false).renderOrder = 4;
  const handle = tube([[-.180, .329, 0], [-.225, .328, 0], [-.298, .289, 0],
    [-.324, .227, 0], [-.298, .167, 0], [-.232, .133, 0], [-.209, .131, 0]], .022, .018, 36);
  mesh(pitcher, handle, footGlass, [0, 0, 0], false).renderOrder = 4;
  const pitcherMouth = at(pitcher, 'Fairness pitcher pouring lip', .229, .402, 0);
  const pitcherOpening = at(pitcher, 'Fairness pitcher opening', 0, .409, 0);
  const pitcherBasin = at(pitcher, 'Fairness pitcher liquid surface anchor', 0, .045, 0);
  pitcherBasin.userData.radius = .165;
  pitcherBasin.userData.depth = .272;
  return { pitcher, pitcherMouth, pitcherOpening, pitcherBasin };
}

function buildKettle(group, wood) {
  const rest = at(group, 'Kettle rest', .078, tabletop, -.145);
  mesh(rest, roundPanel(.67, .054, .64, .105, .013), wood.carving, [0, .027, 0]);
  const ironGrain = new Uint8Array(96 * 96);
  const random = seedRandom(9571);
  for (let i = 0; i < ironGrain.length; i++) ironGrain[i] = 160 + 84 * random() ** .43;
  const ironTexture = new THREE.DataTexture(ironGrain, 96, 96, THREE.RedFormat);
  ironTexture.wrapS = ironTexture.wrapT = THREE.RepeatWrapping;
  ironTexture.minFilter = THREE.LinearMipmapLinearFilter;
  ironTexture.generateMipmaps = ironTexture.needsUpdate = true;
  ironTexture.repeat.set(4, 3);
  const iron = new THREE.MeshStandardMaterial({
    color: 0x302c26, roughness: .49, metalness: .56,
    bumpMap: ironTexture, bumpScale: .004,
  });
  const ironEdge = new THREE.MeshStandardMaterial({ color: 0x655748, roughness: .41, metalness: .67 });
  const coil = new THREE.MeshStandardMaterial({ color: 0x8b6444, roughness: .81 });
  mesh(rest, new THREE.CylinderGeometry(.274, .297, .063, 60), iron, [0, .077, 0]);
  rim(rest, .277, .007, ironEdge, [0, .108, 0]);
  const kettle = at(group, 'Traditional cast-iron hot-water kettle', .078, 1.46, -.145);
  const body = turned([[0, 0], [.184, 0], [.215, .014], [.238, .039], [.269, .092], [.285, .171],
    [.288, .262], [.270, .338], [.23, .404], [.184, .442], [.175, .453], [.169, .463],
    [.161, .458], [.156, .443], [.157, .435], [.158, .419], [0, .417]], 88);
  mesh(kettle, body, iron);
  rim(kettle, .216, .010, ironEdge, [0, .030, 0]);
  rim(kettle, .176, .008, ironEdge, [0, .454, 0]);
  const lid = turned([[0, .457], [.162, .457], [.176, .468], [.173, .481], [.133, .507], [.075, .521],
    [.038, .532], [.027, .546], [.046, .552], [.046, .569], [.029, .582], [0, .585]], 64);
  mesh(kettle, lid, iron);

  const spoutPoints = [[.222, .134, 0], [.282, .150, 0], [.340, .214, 0], [.400, .354, 0],
    [.447, .470, 0], [.499, .546, 0]];
  mesh(kettle, tube(spoutPoints, .084, .039, 42, 19), iron);
  const mouthDirection = new THREE.Vector3(.052, .076, 0).normalize();
  const mouthPos = new THREE.Vector3(.499, .546, 0);
  const lip = mesh(kettle, new THREE.TorusGeometry(.036, .0055, 11, 36), ironEdge, mouthPos.toArray());
  lip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), mouthDirection);
  const aperture = mesh(kettle, new THREE.CircleGeometry(.0315, 36), new THREE.MeshStandardMaterial({
    color: 0x0d0b0a, roughness: .87, side: THREE.DoubleSide,
  }), mouthPos.clone().addScaledVector(mouthDirection, -.016).toArray());
  aperture.quaternion.copy(lip.quaternion);

  // Swing bail is thin metal outside the kettle and wound with rattan where held.
  const bow = [[-.210, .395, 0], [-.253, .559, 0], [-.205, .700, 0], [-.124, .771, 0],
    [0, .801, 0], [.126, .772, 0], [.206, .699, 0], [.248, .558, 0], [.210, .397, 0]];
  mesh(kettle, tube(bow, .015, .015, 56), ironEdge);
  const wrapCurve = new THREE.CatmullRomCurve3(bow.map(p => new THREE.Vector3(...p)));
  const winding = Array.from({ length: 225 }, (_, i) => {
    const u = i / 224;
    const p = wrapCurve.getPointAt(THREE.MathUtils.lerp(.38, .62, u));
    const t = wrapCurve.getTangentAt(THREE.MathUtils.lerp(.38, .62, u));
    const roll = tau * u * 27;
    p.x -= t.y * .020 * Math.sin(roll);
    p.y += t.x * .020 * Math.sin(roll);
    p.z += .020 * Math.cos(roll);
    return p.toArray();
  });
  mesh(kettle, tube(winding, .0041, .0041, 240, 6), coil);
  const fixing = new THREE.SphereGeometry(.031, 16, 10);
  for (const x of [-.213, .213]) mesh(kettle, fixing, iron, [x, .405, 0]);
  const kettleSpout = at(kettle, 'Kettle spout', ...mouthPos.toArray());
  return { kettle, kettleSpout };
}

function buildIncense(group) {
  const burner = at(group, 'Patinated bronze incense censer', 3.15, tabletop, -.19);
  const grain = metalPatina();
  const bronze = new THREE.MeshStandardMaterial({
    color: 0x755945, metalness: .79, roughness: .51, map: grain, roughnessMap: grain, bumpMap: grain, bumpScale: .0019,
  });
  const gold = new THREE.MeshStandardMaterial({
    color: 0x8e6b49, metalness: .83, roughness: .43, roughnessMap: grain,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x27231e, roughness: .96 });
  const lower = turned([[0, .049], [.111, .05], [.150, .061], [.184, .091], [.207, .132],
    [.210, .176], [.201, .210], [.181, .238], [.183, .248], [.196, .252], [.195, .267],
    [.177, .268], [.170, .248], [.176, .214], [.181, .173], [.168, .12], [.128, .098], [0, .097]], 80);
  mesh(burner, lower, bronze);
  const lip = rim(burner, .183, .009, gold, [0, .248, 0]);
  lip.scale.z = .8;
  rim(burner, .203, .005, gold, [0, .193, 0]);
  rim(burner, .184, .003, gold, [0, .222, 0]);
  const ash = turned([[0, .116], [.116, .116], [.142, .132], [.147, .145], [.142, .150], [.085, .153], [0, .151]], 48);
  mesh(burner, ash, dark, [0, 0, 0], false);
  const half = [[.177, .216, 0], [.217, .231, 0], [.261, .223, 0], [.278, .189, 0],
    [.272, .152, 0], [.245, .126, 0], [.204, .119, 0]];
  const handle = tube(half, .014, .013, 28);
  mesh(burner, handle, bronze);
  const mirrored = handle.clone().rotateY(Math.PI);
  mesh(burner, mirrored, bronze);
  for (let i = 0; i < 3; i++) {
    const leg = tube([[.112, .088, 0], [.136, .076, 0], [.146, .042, 0], [.171, .020, 0], [.188, .013, 0]], .024, .018, 16, 9);
    mesh(burner, leg.rotateY(i * tau / 3 + .55), bronze);
  }

  const relief = new THREE.InstancedMesh(new THREE.SphereGeometry(.007, 8, 5), gold, 36);
  const bead = new THREE.Matrix4();
  for (let i = 0; i < 36; i++) {
    const a = i * tau / 36;
    relief.setMatrixAt(i, bead.makeTranslation(.202 * Math.cos(a), .175, .202 * Math.sin(a)));
  }
  burner.add(relief);

  const stickMaterial = new THREE.MeshStandardMaterial({ color: 0x8d6640, roughness: .93 });
  const stick = at(burner, 'Burning stick of incense', .014, .143, -.025);
  stick.rotation.z = .156;
  stick.rotation.x = .052;
  mesh(stick, new THREE.CylinderGeometry(.0057, .0069, .572, 9), stickMaterial, [0, .286, 0]);
  const char = new THREE.MeshStandardMaterial({ color: 0x32251b, roughness: .93 });
  mesh(stick, new THREE.CylinderGeometry(.0073, .0058, .022, 9), char, [0, .581, 0]);
  const ember = new THREE.MeshStandardMaterial({ color: 0xd75224, roughness: .77, emissive: 0xee3709, emissiveIntensity: 1.45 });
  mesh(stick, new THREE.CylinderGeometry(.0065, .0073, .008, 9), ember, [0, .596, 0], false);
  const ashTip = new THREE.MeshStandardMaterial({ color: 0xa49d8c, roughness: 1, bumpMap: grain, bumpScale: .002 });
  mesh(stick, turned([[.0067, 0], [.0065, .009], [.0044, .020], [.002, .023], [0, .024]], 10), ashTip, [0, .598, 0], false);
  const incenseTip = at(stick, 'Incense ember tip', 0, .617, 0);
  incenseTip.userData.ember = ember;
  incenseTip.userData.glow = emberGlow();
  incenseTip.add(incenseTip.userData.glow);
  return { burner, incenseTip };
}

function metalPatina() {
  const size = 128;
  const random = seedRandom(4189);
  const bytes = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const mottle = Math.sin(x * .18 + .9 * Math.sin(y * .105)) * Math.cos(y * .16 + x * .067);
    const value = Math.round(218 + mottle * 17 - 19 * random() ** 2);
    bytes.set([value, value, value, 255], 4 * (y * size + x));
  }
  const texture = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = texture.needsUpdate = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function emberGlow() {
  const size = 24;
  const bytes = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const distance = Math.hypot((x + .5) * 2 / size - 1, (y + .5) * 2 / size - 1);
    const alpha = Math.round(255 * Math.max(0, 1 - distance) ** 3);
    bytes.set([255, 255, 255, alpha], 4 * (y * size + x));
  }
  const map = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map, color: 0xff5618, transparent: true, opacity: .58, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  glow.name = 'Amber ember glow';
  glow.position.y = -.020;
  glow.scale.set(.045, .045, 1);
  glow.renderOrder = 11;
  return glow;
}

function seedRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function leafGeometry() {
  const shape = new THREE.BufferGeometry();
  const positions = [];
  const triangles = [];
  const rows = 7;
  for (let i = 0; i < rows; i++) {
    const u = i / (rows - 1);
    const spread = Math.max(.025, Math.sin(Math.PI * u)) ** .85 * .23;
    const curve = u * u * .20;
    positions.push(u - .5, curve + .08 * Math.sin(u * Math.PI), 0);
    positions.push(u - .5, curve, spread);
    positions.push(u - .5, curve - spread * .15, -spread * .87);
    if (i === 0) continue;
    const a = i * 3 - 3;
    triangles.push(a, a + 3, a + 1, a + 1, a + 3, a + 4,
      a + 2, a + 5, a, a, a + 5, a + 3);
  }
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setIndex(triangles);
  shape.computeVertexNormals();
  return shape;
}

function looseLeaves(parent, count, seed, xRange, zRange, y) {
  const leaves = new THREE.InstancedMesh(leafGeometry(), new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: .90, side: THREE.DoubleSide,
  }), count);
  const random = seedRandom(seed);
  const dummy = new THREE.Object3D();
  const colors = [0x504632, 0x625238, 0x473929, 0x776241, 0x392f24].map(color => new THREE.Color(color));
  for (let i = 0; i < count; i++) {
    const size = .024 + random() * .038;
    const t = random() * tau;
    const distance = Math.sqrt(random());
    dummy.position.set(Math.cos(t) * distance * xRange, y + random() * .015, Math.sin(t) * distance * zRange);
    dummy.rotation.set(random() * .8 - .4, random() * tau, random() * .8 - .4);
    dummy.scale.set(size, size, size);
    dummy.updateMatrix();
    leaves.setMatrixAt(i, dummy.matrix);
    leaves.setColorAt(i, colors[Math.floor(random() * colors.length)]);
  }
  leaves.castShadow = true;
  parent.add(leaves);
  return leaves;
}

function scoopBowl(material, scoop) {
  const rows = 14, columns = 16;
  const positions = [], uv = [], indices = [];
  for (const outside of [false, true]) {
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const x = -.012 + t * .313;
      const width = (.020 + .066 * Math.sin(t * Math.PI) ** .64) * (1 - .12 * t);
      for (let j = 0; j <= columns; j++) {
        const u = (j / columns - .5) * 2;
        const y = .010 + .020 * u * u + .019 * (2 * t - 1) ** 4 - (outside ? .013 : 0);
        positions.push(x, y, u * width);
        uv.push(t, j / columns);
        if (i === 0 || j === 0) continue;
        const base = outside ? (rows + 1) * (columns + 1) : 0;
        const a = base + (i - 1) * (columns + 1) + j - 1;
        const b = a + 1, c = a + columns + 1, d = c + 1;
        if (outside) indices.push(a, c, b, b, c, d);
        else indices.push(a, b, c, b, d, c);
      }
    }
  }
  const layer = (rows + 1) * (columns + 1);
  function closeEdge(a, b) { indices.push(a, a + layer, b, b, a + layer, b + layer); }
  for (let j = 0; j < columns; j++) {
    closeEdge(j + 1, j);
    closeEdge(rows * (columns + 1) + j, rows * (columns + 1) + j + 1);
  }
  for (let i = 0; i < rows; i++) {
    const a = i * (columns + 1);
    closeEdge(a, a + columns + 1);
    closeEdge(a + 2 * columns + 1, a + columns);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  mesh(scoop, geometry, material);
}

function buildTea(group, wood) {
  const boat = at(group, 'Tea presentation dish with rolled leaves', .095, tabletop + .005, 1.061);
  const blackClay = new THREE.MeshStandardMaterial({ color: 0x504034, roughness: .75 });
  const vessel = mesh(boat, turned([[0, 0], [.069, 0], [.089, .006], [.113, .020], [.143, .045],
    [.149, .057], [.145, .064], [.134, .061], [.119, .046], [.095, .031], [.073, .025], [0, .025]], 68), blackClay);
  vessel.scale.set(1.6, 1, 1.06);
  looseLeaves(boat, 67, 18721, .160, .086, .032);
  const scoop = at(group, 'Hand-carved bamboo tea scoop', .145, tabletop + .010, .835);
  const bamboo = new THREE.MeshStandardMaterial({ color: 0xb08b51, roughness: .53 });
  scoopBowl(bamboo, scoop);
  mesh(scoop, roundPanel(.236, .024, .055, .022, .006), wood.carving, [-.111, .015, 0]);
  const mark = rim(scoop, .011, .002, bamboo, [-.196, .029, 0]);
  mark.scale.set(1.5, 1, 1);
  const onScoop = at(scoop, 'Leaves on the tea scoop', .144, 0, 0);
  scoop.userData.leaves = looseLeaves(onScoop, 21, 19377, .091, .040, .025);
  const scoopTip = at(scoop, 'Tip of the tea scoop', .300, .030, 0);
  return { scoop, scoopTip };
}

function buildSeats(group) {
  const texture = wovenTile(96, true);
  texture.repeat.set(10, 4);
  const rush = new THREE.MeshStandardMaterial({
    color: 0xb49b6d, map: texture, bumpMap: texture, bumpScale: .011, roughness: .88,
  });
  const braid = new THREE.MeshStandardMaterial({ color: 0x84704f, roughness: .93 });
  const profile = turned([[0, .025], [.38, .025], [.47, .035], [.514, .083], [.531, .152],
    [.512, .220], [.461, .244], [.326, .249], [.245, .239], [.120, .225], [0, .229]], 82);
  const seams = [.063, .099, .136, .173, .211];
  [[.08, 2.01], [2.86, 2.38]].forEach(([x, z], index) => {
    const seat = at(group, 'Woven rush floor cushion', x, 0, z);
    seat.rotation.y = index ? .24 : -.18;
    seat.scale.set(1.10, 1, .91);
    mesh(seat, profile, rush);
    seams.forEach((y, i) => rim(seat, [.475, .513, .526, .523, .502][i], .0021, braid, [0, y, 0], false));
  });
}

export function createTeaRoomWares() {
  const group = new THREE.Group();
  group.name = 'Tea table and wares';
  const wood = createReferenceWood();
  wood.horizontal.color.set(0x63402b);
  wood.vertical.color.set(0x674230);
  wood.carving.color.set(0x4a2c21);
  const clay = createClayTexture();
  buildTable(group, wood);
  buildTray(group, wood);
  buildSeats(group);
  const { cups, cupBasins } = buildCups(group, clay, wood);
  const { pitcher, pitcherMouth, pitcherOpening, pitcherBasin } = buildPitcher(group);
  const { kettle, kettleSpout } = buildKettle(group, wood);
  const { burner, incenseTip } = buildIncense(group);
  const { scoop, scoopTip } = buildTea(group, wood);
  return {
    group, potAnchor: new THREE.Vector3(1.05, slatTop, .34),
    pitcher, pitcherMouth, pitcherOpening, pitcherBasin, kettle, kettleSpout,
    scoop, scoopTip, cups, cupBasins, incenseTip,
    targets: { water: kettle, leaves: scoop, pitcher, cups, incense: burner },
  };
}
