import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const PLANES = [-.56, .56];
const FRAME_DEPTH = .20;
const MAIN_WIDTH = .172;
const RAIL_WIDTH = .146;

export const FRAME_DECKS = [
  { x0: -2.12, x1: 1.23, y: 5.57 },
  { x0: 1.23, x1: 3.10, y: 4.89 },
  { x0: -3.10, x1: -2.12, y: 4.89 },
  { x0: -2.12, x1: -.73, y: 4.35 },
  { x0: -.73, x1: 1.62, y: 4.04 },
  { x0: -1.15, x1: 1.12, y: 3.13 },
];

// The centerline follows the upper shoulder, the side step and lower shoulder.
const SHOULDER = [
  [-1.14, 2.83],
  [-1.66, 2.83],
  [-1.96, 2.83, -2.20, 3.02, -2.18, 3.38],
  [-2.57, 3.45, -2.56, 3.82, -2.70, 4.07],
  [-2.80, 4.26, -2.91, 4.33, -3.07, 4.39],
  [-3.07, 5.25],
  [-2.84, 5.29, -2.71, 5.43, -2.62, 5.66],
  [-2.53, 5.91, -2.48, 6.13, -2.25, 6.21],
  [-2.17, 6.24],
  [-2.17, 6.39, -2.07, 6.73, -1.73, 6.73],
  [-.96, 6.73],
];

function toPoints(commands, sx = 1, sy = 1, dx = 0, dy = 0, detail = 8) {
  const path = new THREE.Path();
  const [x, y] = commands[0];
  path.moveTo(dx + x * sx, dy + y * sy);
  for (const command of commands.slice(1)) {
    const points = command.map((value, index) => (index % 2 ? dy + value * sy : dx + value * sx));
    if (points.length === 2) path.lineTo(...points);
    else path.bezierCurveTo(...points);
  }
  return path.getPoints(detail);
}

function offsets(points, half) {
  return points.map((point, index) => {
    const toward = new THREE.Vector2().subVectors(points[Math.min(index + 1, points.length - 1)], point).normalize();
    const away = new THREE.Vector2().subVectors(point, points[Math.max(index - 1, 0)]).normalize();
    if (!away.lengthSq()) away.copy(toward);
    if (!toward.lengthSq()) toward.copy(away);
    const tangent = away.clone().add(toward).normalize();
    const normal = new THREE.Vector2(-tangent.y, tangent.x);
    const edgeFactor = Math.max(.49, tangent.dot(away));
    return normal.multiplyScalar(half / edgeFactor);
  });
}

function shapedRail(points, width, depth, z, roundness) {
  const bevel = Math.min(width * .43, depth * .41, roundness);
  const delta = offsets(points, width / 2 - bevel);
  const contour = points.map((p, index) => p.clone().add(delta[index]))
    .concat(points.map((p, index) => p.clone().sub(delta[index])).reverse());
  const coreDepth = depth - bevel * 2;
  const shape = new THREE.Shape(contour);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: width < .078 ? 1 : 3,
    curveSegments: 3,
  });
  geometry.translate(0, 0, z - coreDepth / 2);
  return geometry;
}

const BRACKET = [
  [[.025, .49], [.087, .42, .085, .34, .14, .30], [.18, .25, .28, .29, .28, .22], [.30, .14, .40, .17, .47, .13], [.55, .09, .54, .06, .60, .03]],
  [[.044, .35], [.10, .41, .20, .35, .18, .29], [.17, .24, .095, .25, .11, .19], [.13, .13, .22, .14, .21, .19], [.21, .22, .18, .22, .16, .21]],
  [[.048, .18], [.10, .19, .10, .11, .09, .09], [.08, .04, .16, .045, .18, .08], [.21, .14, .28, .14, .30, .09], [.32, .05, .28, .041, .26, .06]],
  [[.19, .27], [.28, .28, .31, .23, .32, .16], [.33, .105, .41, .10, .44, .15], [.47, .21, .42, .24, .39, .21], [.37, .18, .40, .15, .42, .17]],
  [[.37, .045], [.40, .10, .47, .13, .52, .09], [.57, .07, .56, .026, .53, .027]],
];

export function addReferenceFrame(group, wood) {
  const batches = new Map();
  function add(geometry, material) {
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(geometry);
  }
  function beam(commands, z, width, depth, material, roundness = .028) {
    add(shapedRail(toPoints(commands), width, depth, z, roundness), material);
  }
  function support(x, y, width = .126) {
    const stock = new THREE.BoxGeometry(width, width, 1.19).translate(x, y, 0);
    const solid = stock.toNonIndexed();
    stock.dispose();
    add(solid, wood.side);
  }

  for (const deck of FRAME_DECKS) {
    const centerY = deck.y - RAIL_WIDTH / 2;
    beam([[deck.x0, centerY], [deck.x1, centerY]], 0, RAIL_WIDTH, 1.312, wood.horizontal);
    for (const side of [-1, 1]) {
      beam([[deck.x0 + .055, centerY - .024], [deck.x1 - .055, centerY - .024]], side * .657,
        .025, .024, wood.carving, .008);
    }
  }

  for (const z of PLANES) {
    for (const side of [-1, 1]) {
      add(shapedRail(toPoints(SHOULDER, -side), MAIN_WIDTH, FRAME_DEPTH, z, .036), wood.horizontal);
      beam([[side * .96, 6.72], [side * .96, 7.405]], z, MAIN_WIDTH, FRAME_DEPTH, wood.vertical, .035);
      beam([[side * 1.14, 2.18], [side * 1.14, 3.057]], z, MAIN_WIDTH, FRAME_DEPTH, wood.vertical, .032);

      // Stepped corners stay open, with softened key-fret ends cut into the fretwork.
      const topFret = [[0, 6.90], [.47, 6.90], [.47, 7.25], [.32, 7.25], [.32, 7.10]];
      add(shapedRail(toPoints(topFret, side), .115, .158, z, .034), wood.carving);
      const lowerFret = [[1.15, 2.245], [1.68, 2.245], [1.68, 2.663], [1.47, 2.663], [1.47, 2.48]];
      add(shapedRail(toPoints(lowerFret, side), .11, .15, z, .029), wood.carving);
      for (const direction of [-1, 1]) {
        const sideFret = [[3.055, 0], [2.65, 0], [2.65, .325], [2.82, .325], [2.82, .163]];
        add(shapedRail(toPoints(sideFret, side, direction, 0, 4.812), .105, .145, z, .032), wood.carving);
      }
    }

    beam([[-.96, 7.405], [.96, 7.405]], z, MAIN_WIDTH, FRAME_DEPTH, wood.horizontal, .037);
    beam([[0, 6.90], [0, 7.38]], z, .115, .158, wood.vertical, .034);
    const posts = [
      [-1.235, 5.49, 6.73], [1.23, 4.81, 6.73], [-2.12, 4.27, 5.49],
      [-.73, 3.05, 4.27], [1.62, 3.96, 4.815], [.73, 3.05, 3.96],
    ];
    for (const [x, base, top] of posts) {
      beam([[x, base], [x, top]], z, RAIL_WIDTH, FRAME_DEPTH, wood.vertical);
    }

    const braces = [
      [-2.07, 5.41, 1, -1, 1.00], [1.17, 5.41, -1, -1, .94],
      [-.78, 4.20, -1, -1, .86], [.79, 3.88, 1, -1, .84],
      [-1.025, 6.80, -1, 1, .72], [1.03, 6.80, 1, 1, .72],
    ];
    for (const [x, y, sx, sy, scale] of braces) {
      for (const [index, commands] of BRACKET.entries()) {
        const geometry = shapedRail(toPoints(commands, sx * scale, sy * scale, x, y, 4),
          (index === 0 ? .056 : .038) * scale, .071, z * .97, .010);
        add(geometry, wood.carving);
      }
    }
  }

  for (const [x, y] of [[-.96, 7.40], [.96, 7.40], [-1.23, 6.73], [1.23, 6.73],
    [-3.06, 4.79], [3.06, 4.79], [-1.70, 2.83], [1.70, 2.83]]) {
    support(x, y);
  }
  for (const [material, geometries] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.name = 'Scalloped openwork frame';
    group.add(mesh);
    for (const geometry of geometries) geometry.dispose();
  }
}
