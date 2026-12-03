import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

function rectangle(width, height, radius = .01) {
  const shape = new THREE.Shape();
  const l = -width / 2, r = width / 2, b = -height / 2, t = height / 2;
  shape.moveTo(l + radius, b);
  shape.lineTo(r - radius, b);
  shape.quadraticCurveTo(r, b, r, b + radius);
  shape.lineTo(r, t - radius);
  shape.quadraticCurveTo(r, t, r - radius, t);
  shape.lineTo(l + radius, t);
  shape.quadraticCurveTo(l, t, l, t - radius);
  shape.lineTo(l, b + radius);
  shape.quadraticCurveTo(l, b, l + radius, b);
  return shape;
}

function extrusion(shape, depth, bevel) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geometry.translate(0, 0, -depth / 2 + bevel);
  return geometry;
}

function apronProfile() {
  const profile = new THREE.Shape();
  profile.moveTo(-2.77, 1.23);
  profile.lineTo(2.77, 1.23);
  profile.bezierCurveTo(2.77, 1.12, 2.86, 1.02, 2.82, .88);
  profile.bezierCurveTo(2.60, .91, 2.55, 1.02, 2.39, 1.00);
  profile.bezierCurveTo(2.23, .99, 2.25, .78, 2.08, .77);
  profile.bezierCurveTo(1.95, .76, 1.95, .93, 1.86, .95);
  profile.bezierCurveTo(1.76, .88, 1.69, .89, 1.54, .85);
  profile.bezierCurveTo(1.43, .85, 1.40, .88, 1.28, .916);
  profile.bezierCurveTo(1.04, .98, .86, .85, .69, .807);
  profile.bezierCurveTo(.42, .708, .27, .75, .13, .79);
  profile.quadraticCurveTo(.04, .86, 0, .81);
  profile.quadraticCurveTo(-.04, .86, -.13, .79);
  profile.bezierCurveTo(-.27, .75, -.42, .708, -.69, .807);
  profile.bezierCurveTo(-.86, .85, -1.04, .98, -1.28, .916);
  profile.bezierCurveTo(-1.40, .88, -1.43, .85, -1.54, .85);
  profile.bezierCurveTo(-1.69, .89, -1.76, .88, -1.86, .95);
  profile.bezierCurveTo(-1.95, .93, -1.95, .76, -2.08, .77);
  profile.bezierCurveTo(-2.25, .78, -2.23, .99, -2.39, 1.00);
  profile.bezierCurveTo(-2.55, 1.02, -2.60, .91, -2.82, .88);
  profile.bezierCurveTo(-2.86, 1.02, -2.77, 1.12, -2.77, 1.23);
  return profile;
}

function cabriole(side, end) {
  const heights = [0, .07, .16, .25, .38, .49, .61, .74, .865, .991, 1.13, 1.21];
  const xs = [2.71, 2.72, 2.72, 2.69, 2.61, 2.59, 2.65, 2.69, 2.67, 2.58, 2.49, 2.46];
  const zs = [.68, .69, .70, .71, .68, .66, .68, .70, .71, .69, .67, .66];
  const widths = [.145, .204, .218, .193, .147, .145, .184, .244, .283, .286, .245, .224];
  const depths = [.112, .172, .190, .170, .128, .125, .163, .207, .222, .218, .183, .169];
  const centers = new THREE.CatmullRomCurve3(heights.map((y, i) => new THREE.Vector3(xs[i], y, zs[i])));
  const sections = new THREE.CatmullRomCurve3(widths.map((x, i) => new THREE.Vector3(x, depths[i], 0)));
  const positions = [], uv = [], indices = [];
  const sides = 24, levels = 32;
  for (let i = 0; i <= levels; i++) {
    const t = i / levels;
    const center = centers.getPoint(t);
    const section = sections.getPoint(t);
    for (let j = 0; j <= sides; j++) {
      const a = 2 * Math.PI * j / sides;
      const lobes = 1 + .045 * Math.cos(4 * a) * (1 - t) ** 2;
      positions.push(side * center.x + Math.cos(a) * section.x * lobes,
        center.y, end * center.z + Math.sin(a) * section.y);
      uv.push(j / sides, t);
      if (i > 0 && j > 0) {
        const d = i * (sides + 1) + j, c = d - 1, b = d - (sides + 1), a = b - 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  }
  const bottom = positions.length / 3;
  const topRing = levels * (sides + 1);
  positions.push(side * xs[0], heights[0], end * zs[0], side * xs.at(-1), heights.at(-1), end * zs.at(-1));
  uv.push(.5, 0, .5, 1);
  for (let j = 0; j < sides; j++) {
    indices.push(bottom, j, j + 1, bottom + 1, topRing + j + 1, topRing + j);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function addReferenceBase(group, wood) {
  const batches = new Map();
  function add(geometry, material) {
    if (!batches.has(material)) batches.set(material, []);
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    flat.clearGroups();
    batches.get(material).push(flat);
    if (flat !== geometry) geometry.dispose();
  }

  function box(x, y, z, w, h, d, material, bevel = .025) {
    const shape = rectangle(w - 2 * bevel, h - 2 * bevel, Math.min(.024, h * .15));
    add(extrusion(shape, d, bevel).translate(x, y, z), material);
  }

  function tube(points, radius, material, segments = 24) {
    const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
    add(new THREE.TubeGeometry(curve, segments, radius, 7, false), material);
  }

  function spiral(x, y, z, radius, width, side, material, start = -.2, sweep = 1.26, flatten = 1) {
    const points = Array.from({ length: 28 }, (_, index) => {
      const ratio = index / 27;
      const angle = start + ratio * Math.PI * 2 * sweep;
      const scale = radius * (1 - .84 * ratio);
      return [x + side * Math.cos(angle) * scale, y + Math.sin(angle) * scale * flatten, z];
    });
    tube(points, width, material, 36);
  }

  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      add(cabriole(side, end), wood.vertical);
      spiral(side * 2.72, .177, end * .872, .17, .035, side, wood.carving, -.4);
      spiral(side * 2.68, .892, end * .898, .122, .022, side, wood.carving, .38, .94, .64);
    }
  }

  const skirt = apronProfile();
  for (const end of [-1, 1]) {
    add(extrusion(skirt, .175, .045).translate(0, 0, end * .727), wood.horizontal);
    const face = end * .818;
    for (const side of [-1, 1]) {
      tube([[0, .952, face], [side * .15, .99, face], [side * .31, 1.077, face],
        [side * .50, 1.089, face], [side * .72, 1.012, face], [side * .96, 1.049, face]], .020, wood.carving);
      tube([[side * .24, .912, face], [side * .43, .891, face], [side * .59, .909, face],
        [side * .67, .960, face], [side * .83, .955, face]], .019, wood.carving);
      spiral(side * .234, .977, face, .112, .021, -side, wood.carving, 1.25, .98, .73);
      spiral(side * .59, 1.022, face, .067, .015, side, wood.carving, .85, .82, .79);
      spiral(side * 2.37, 1.075, face, .103, .017, side, wood.carving, .2, .98, .73);
    }
  }
  for (const side of [-1, 1]) {
    add(extrusion(skirt, .145, .031).scale(.257, .94, 1)
      .rotateY(Math.PI / 2).translate(side * 2.65, .083, 0), wood.side);
  }

  box(0, 1.245, 0, 5.57, .158, 1.66, wood.side, .032);
  box(0, 1.348, 0, 5.63, .149, 1.71, wood.horizontal, .034);
  box(0, 1.433, 0, 5.76, .087, 1.79, wood.horizontal, .031);
  box(0, 1.487, 0, 5.85, .112, 1.825, wood.horizontal, .034);
  box(0, 1.547, 0, 5.72, .048, 1.75, wood.horizontal, .015);

  const grip = [new THREE.Vector2(0, 0), new THREE.Vector2(.020, .012),
    new THREE.Vector2(.042, .075), new THREE.Vector2(.031, .117),
    new THREE.Vector2(.018, .151), new THREE.Vector2(0, .157)];
  for (const side of [-1, 1]) {
    const x = side * 1.54;
    box(x, 1.838, -.007, 1.78, .579, 1.38, wood.side, .035);
    box(x, 2.132, .004, 1.83, .076, 1.43, wood.horizontal, .029);
    box(x, 1.592, .009, 1.83, .083, 1.43, wood.horizontal, .029);
    for (const end of [-1, 1]) {
      const z = end * .699;
      box(x, 1.851, z, 1.61, .467, .056, wood.recess, .009);
      box(x, 1.851, z + end * .032, 1.53, .416, .061, wood.horizontal, .027);
      for (const edge of [-1, 1]) {
        box(x + edge * .813, 1.838, z - end * .015, .083, .493, .08, wood.vertical, .014);
      }
      if (end === 1) {
        add(new THREE.SphereGeometry(1, 12, 8).scale(.052, .061, .023).translate(x, 1.927, .764), wood.metal);
        add(new THREE.SphereGeometry(1, 12, 8).scale(.020, .020, .017).translate(x, 1.944, .786), wood.metal);
        add(new THREE.LatheGeometry(grip, 15).translate(x, 1.758, .791), wood.metal);
      }

      const startX = x + side * .89;
      const f = end * .734;
      tube([[startX + side * .32, 1.563, f], [startX + side * .22, 1.59, f],
        [startX + side * .11, 1.70, f], [startX + side * .07, 1.82, f], [startX, 1.914, f]], .030, wood.carving);
      spiral(startX + side * .092, 1.704, f, .078, .020, side, wood.carving, .9, .98, .88);
      spiral(startX + side * .181, 1.608, f, .066, .016, -side, wood.carving, .2, .93, .70);
    }
  }

  for (const end of [-1, 1]) {
    const z = end * .715;
    box(0, 1.591, z, 1.29, .051, .097, wood.horizontal, .011);
    for (const side of [-1, 1]) {
      const fret = [[.061, 1.625], [.061, 1.929], [.36, 1.929], [.36, 1.812], [.609, 1.812], [.609, 1.597]];
      for (let i = 1; i < fret.length; i++) {
        const [x0, y0] = fret[i - 1], [x1, y1] = fret[i];
        box(side * (x0 + x1) / 2, (y0 + y1) / 2, z,
          Math.abs(x1 - x0) + .051, Math.abs(y1 - y0) + .051, .086, wood.vertical, .007);
      }
      spiral(side * .267, 1.721, z + end * .038, .139, .023, side, wood.carving, .18, 1.13, .74);
      tube([[side * .167, 1.637, z], [side * .305, 1.645, z],
        [side * .408, 1.722, z], [side * .513, 1.756, z], [side * .571, 1.718, z]], .021, wood.carving);
    }
  }

  for (const [material, parts] of batches) {
    group.add(new THREE.Mesh(mergeGeometries(parts), material));
    for (const part of parts) part.dispose();
  }
}
