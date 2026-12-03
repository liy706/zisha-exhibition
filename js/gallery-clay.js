import * as THREE from 'three';

const TILE_SIZE = 512;

function createRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function createField(resolution, random) {
  const values = Float32Array.from({ length: resolution ** 2 }, random);
  const scale = resolution / TILE_SIZE;
  function edgeSample(position) {
    return position * position * (3 - 2 * position);
  }
  return (x, y) => {
    const u = x * scale;
    const v = y * scale;
    const column = Math.floor(u);
    const row = Math.floor(v);
    const nextColumn = (column + 1) % resolution;
    const rowStart = row * resolution;
    const nextRowStart = ((row + 1) % resolution) * resolution;
    const tx = edgeSample(u - column);
    const ty = edgeSample(v - row);
    const upper = THREE.MathUtils.lerp(values[rowStart + column], values[rowStart + nextColumn], tx);
    const lower = THREE.MathUtils.lerp(values[nextRowStart + column], values[nextRowStart + nextColumn], tx);
    return THREE.MathUtils.lerp(upper, lower, ty) - .5;
  };
}

function addMineralInclusions(pixels, random) {
  for (let index = 0; index < 730; index++) {
    const x = random() * TILE_SIZE;
    const y = random() * TILE_SIZE;
    const radius = .7 + random() ** 2 * 1.65;
    const width = radius * (.43 + random() * .5);
    const angle = random() * Math.PI;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const pale = random() > .64;
    const tone = (pale ? 31 : -22) * (.5 + random() * .5);
    const relief = pale ? 23 : -17;
    const tint = pale ? 9 : -15;
    const span = Math.ceil(radius * 1.15);

    for (let iy = Math.floor(y) - span; iy <= Math.ceil(y) + span; iy++) {
      for (let ix = Math.floor(x) - span; ix <= Math.ceil(x) + span; ix++) {
        const dx = ix - x;
        const dy = iy - y;
        const along = (dx * cos + dy * sin) / radius;
        const across = (-dx * sin + dy * cos) / width;
        const distance = along * along + across * across;
        const amount = 1 - THREE.MathUtils.smoothstep(distance, .08, 1.3);
        if (amount === 0) continue;
        // Wrap the splats so mineral grains cross a tile edge without a seam.
        const offset = (((iy + TILE_SIZE) % TILE_SIZE) * TILE_SIZE + (ix + TILE_SIZE) % TILE_SIZE) * 4;
        pixels[offset] += tone * amount;
        pixels[offset + 1] += relief * amount;
        pixels[offset + 2] += (pale ? 12 : 19) * amount;
        pixels[offset + 3] += tint * amount;
      }
    }
  }
}

// Store pigment, micro-relief, roughness and mineral tint in a single tile.
export function createClayTexture() {
  const random = createRandom(23819);
  const pigment = createField(7, random);
  const firing = createField(21, random);
  const aggregate = createField(73, random);
  const sand = createField(151, random);
  const fine = createField(241, random);
  const pixels = new Uint8ClampedArray(TILE_SIZE * TILE_SIZE * 4);

  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const offset = (y * TILE_SIZE + x) * 4;
      const clay = pigment(x, y);
      const kiln = firing(x, y);
      const mineral = aggregate(x, y);
      const grit = sand(x, y);
      const dust = fine(x, y);
      pixels[offset] = 128 + clay * 18 + kiln * 11 + mineral * 18 + grit * 25;
      pixels[offset + 1] = 128 + mineral * 15 + grit * 55 + dust * 33;
      pixels[offset + 2] = 128 + kiln * 24 + mineral * 19 + grit * 25;
      pixels[offset + 3] = 128 + clay * 33 + kiln * 16 + mineral * 12;
    }
  }
  addMineralInclusions(pixels, random);

  const texture = new THREE.DataTexture(
    new Uint8Array(pixels.buffer), TILE_SIZE, TILE_SIZE, THREE.RGBAFormat
  );
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function makeClayMaterial(color, texture, scale = 1, {
  roughness = .62,
  grain = 1,
  relief = 1,
  warmth = 1,
  ambientOcclusion = false
} = {}) {
  const material = new THREE.MeshStandardMaterial({ color, roughness, vertexColors: ambientOcclusion });
  if (ambientOcclusion) material.defaultAttributeValues = { color: [1, 1, 1, 1] };
  material.customProgramCacheKey = () => ambientOcclusion ? 'gallery-clay-ao' : 'gallery-clay';
  material.onBeforeCompile = shader => {
    shader.uniforms.clayTexture = { value: texture };
    shader.uniforms.clayScale = { value: scale };
    shader.uniforms.clayFinish = { value: new THREE.Vector3(grain, relief, warmth) };
    const coordinates = 'varying vec3 clayPoint;\nvarying vec3 clayAxis;';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${coordinates}\nuniform float clayScale;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nclayPoint = position * clayScale;\nclayAxis = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${coordinates}
        uniform sampler2D clayTexture;
        uniform vec3 clayFinish;

        vec4 sampleClay() {
          vec3 weights = clayAxis * clayAxis;
          weights *= weights;
          weights /= max(dot(weights, vec3(1.0)), .0001);
          vec3 point = clayPoint * 1.16;
          vec2 xuv = mat2(.86, -.51, .51, .86) * point.zy;
          vec2 yuv = mat2(.63, .78, -.78, .63) * point.xz;
          return texture2D(clayTexture, xuv + vec2(.34, .17)) * weights.x
               + texture2D(clayTexture, yuv + vec2(.07, .66)) * weights.y
               + texture2D(clayTexture, point.xy) * weights.z;
        }
      `)
      .replace('#include <color_fragment>', `
        vec4 claySurface = sampleClay() - vec4(.502);
        float firedTone = sin(dot(clayPoint, vec3(1.8, 2.2, 1.1)))
                        * sin(dot(clayPoint, vec3(2.5, -1.5, 1.9)));
        float clayPigment = claySurface.r * clayFinish.x + .025 * firedTone;
        vec3 clayTint = claySurface.a * clayFinish.z * vec3(.42, -.06, -.46);
        diffuseColor.rgb *= 1.0 + clayPigment * vec3(1.1, 1.0, .91) + clayTint;
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + .36 * claySurface.b, .42, .85);
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 clayDx = dFdx(-vViewPosition);
        vec3 clayDy = dFdy(-vViewPosition);
        vec3 clayR1 = cross(clayDy, normal);
        vec3 clayR2 = cross(normal, clayDx);
        float clayDet = dot(clayDx, clayR1) * faceDirection;
        vec3 clayGradient = dFdx(claySurface.g) * clayR1 + dFdy(claySurface.g) * clayR2;
        vec3 claySlope = sign(clayDet) * (.0027 * clayFinish.y) * clayGradient;
        normal = normalize(max(abs(clayDet), .0000001) * normal - claySlope);
      `);
    if (ambientOcclusion) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          float clayOcclusion = clamp(vColor.r, 0.0, 1.0);
          reflectedLight.indirectDiffuse *= mix(1.0, clayOcclusion, .88);
          reflectedLight.indirectSpecular *= mix(1.0, clayOcclusion, .50);
        #endif
      `);
    }
  };
  return material;
}
