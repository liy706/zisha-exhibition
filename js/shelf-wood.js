import * as THREE from 'three';

const GRAIN_SIZE = 512;
const RING_COUNT = 23;

function createGrainTile() {
  let seed = 28117;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function grainField(columns, rows) {
    const values = Float32Array.from({ length: columns * rows }, () => random() - .5);
    return (u, v) => {
      const x = (u - Math.floor(u)) * columns;
      const y = (v - Math.floor(v)) * rows;
      const i = Math.floor(x);
      const j = Math.floor(y);
      const nextI = (i + 1) % columns;
      const nextJ = (j + 1) % rows;
      const s = THREE.MathUtils.smoothstep(x - i, 0, 1);
      const t = THREE.MathUtils.smoothstep(y - j, 0, 1);
      const a = THREE.MathUtils.lerp(values[j * columns + i], values[j * columns + nextI], s);
      const b = THREE.MathUtils.lerp(values[nextJ * columns + i], values[nextJ * columns + nextI], s);
      return THREE.MathUtils.lerp(a, b, t);
    };
  }

  const curl = grainField(3, 5);
  const waviness = grainField(6, 12);
  const heartwood = grainField(4, 9);
  const ribbons = grainField(5, 24);
  const fibre = grainField(14, 92);
  const pore = grainField(62, 221);
  const rings = Array.from({ length: RING_COUNT }, () => ({
    center: .26 + random() * .42,
    width: .085 + random() ** 1.7 * .16,
    pigment: 14 + random() ** .8 * 57,
  }));
  const data = new Uint8ClampedArray(GRAIN_SIZE * GRAIN_SIZE * 4);
  for (let y = 0; y < GRAIN_SIZE; y++) {
    for (let x = 0; x < GRAIN_SIZE; x++) {
      const u = x / GRAIN_SIZE;
      const v = y / GRAIN_SIZE;
      const swept = v + .26 * curl(u, v) + .048 * waviness(u, v);
      const field = heartwood(u, swept);
      const figure = ribbons(u, swept);
      const fibres = fibre(u, swept);
      const phase = swept * RING_COUNT + .94 * field + .32 * figure;
      const band = Math.floor(phase);
      const ring = rings[(band % RING_COUNT + RING_COUNT) % RING_COUNT];
      const latewood = 1 - THREE.MathUtils.smoothstep(
        Math.abs(phase - band - ring.center), .025, ring.width
      );
      const openPores = THREE.MathUtils.smoothstep(-pore(u, swept), .31, .49);
      const pores = openPores * (.39 + .61 * latewood);
      const darkGrain = latewood * ring.pigment * (.89 + .45 * figure);
      const offset = (y * GRAIN_SIZE + x) * 4;
      // Pack pigment, micro-height, heartwood tint and wax wear into one tile.
      data[offset] = 132 + field * 71 + figure * 64 + fibres * 33 - darkGrain - pores * 24;
      data[offset + 1] = 128 + fibres * 34 + figure * 12 - latewood * 10 - pores * 49;
      data[offset + 2] = 128 + field * 104 + figure * 37 - latewood * 11;
      data[offset + 3] = 124 - field * 32 - figure * 22 + latewood * 19 + pores * 34;
    }
  }

  const texture = new THREE.DataTexture(new Uint8Array(data.buffer), GRAIN_SIZE, GRAIN_SIZE, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function woodMaterial(tile, axes, { color, roughness, strength, bump, offset, coat }) {
  const material = new THREE.MeshPhysicalMaterial({
    color, roughness, clearcoat: coat, clearcoatRoughness: .25, ior: 1.48, specularIntensity: .86,
  });
  const projection = new THREE.Matrix3();
  projection.set(...axes);

  material.customProgramCacheKey = () => 'waxed-shelf-hardwood';
  material.onBeforeCompile = shader => {
    shader.uniforms.woodTile = { value: tile };
    shader.uniforms.woodProjection = { value: projection };
    shader.uniforms.woodFinish = { value: new THREE.Vector3(strength, bump, offset) };
    const coordinates = 'varying vec3 woodPoint;\nvarying vec3 woodAxis;';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${coordinates}\nuniform mat3 woodProjection;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        woodPoint = woodProjection * position;
        woodAxis = woodProjection * normal;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${coordinates}
        uniform sampler2D woodTile;
        uniform vec3 woodFinish;

        vec4 sampleWood() {
          vec3 weights = woodAxis * woodAxis;
          weights *= weights;
          weights /= max(dot(weights, vec3(1.0)), .0001);
          vec3 position = woodPoint;
          float along = .37 * position.x + woodFinish.z;
          vec2 cut = position.yz * vec2(.83, 1.19) + vec2(.24, .18);
          vec2 faceA = vec2(along, position.z * 1.21 + .13 + .19 * position.y);
          vec2 faceB = vec2(along + .32, position.y * 1.21 + .35 + .19 * position.z);
          return weights.x * texture2D(woodTile, cut)
               + weights.y * texture2D(woodTile, faceA)
               + weights.z * texture2D(woodTile, faceB);
        }
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 woodSurface = sampleWood() - vec4(.502);
        float woodTone = woodSurface.r * woodFinish.x;
        vec3 woodTint = woodSurface.b * woodFinish.x * vec3(.21, .03, -.23);
        diffuseColor.rgb *= max(vec3(.22), 1.0 + woodTone + woodTint);
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + .29 * woodSurface.a - .07 * woodSurface.r, .28, .82);
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 woodDx = dFdx(-vViewPosition);
        vec3 woodDy = dFdy(-vViewPosition);
        vec3 woodR1 = cross(woodDy, normal);
        vec3 woodR2 = cross(normal, woodDx);
        float woodDet = dot(woodDx, woodR1) * faceDirection;
        vec3 woodSlope = (dFdx(woodSurface.g) * woodR1 + dFdy(woodSurface.g) * woodR2)
                       * sign(woodDet) * woodFinish.y;
        normal = normalize(max(abs(woodDet), .0000001) * normal - woodSlope);
      `)
      .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
        #ifdef USE_CLEARCOAT
          clearcoatNormal = normalize(mix(clearcoatNormal, normal, .22));
        #endif
      `);
  };
  return material;
}

export function createReferenceWood() {
  const tile = createGrainTile();
  const alongX = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const alongY = [0, 1, 0, 1, 0, 0, 0, 0, 1];
  const alongZ = [0, 0, 1, 0, 1, 0, 1, 0, 0];

  return {
    horizontal: woodMaterial(tile, alongX, { color: 0x783f28, roughness: .39, strength: 1.36, bump: .00155, offset: .11, coat: .30 }),
    vertical: woodMaterial(tile, alongY, { color: 0x713b26, roughness: .40, strength: 1.26, bump: .00145, offset: .28, coat: .27 }),
    side: woodMaterial(tile, alongZ, { color: 0x603223, roughness: .46, strength: 1.17, bump: .00135, offset: .68, coat: .16 }),
    carving: woodMaterial(tile, alongX, { color: 0x663625, roughness: .43, strength: 1.07, bump: .00120, offset: .53, coat: .22 }),
    recess: woodMaterial(tile, alongY, { color: 0x371e16, roughness: .64, strength: .59, bump: .00085, offset: .81, coat: 0 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x615046, roughness: .40, metalness: .78 }),
  };
}
