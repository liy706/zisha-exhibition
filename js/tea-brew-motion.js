import * as THREE from 'three';

const stages = ['leaves', 'water', 'steep', 'pour', 'serve'];
const duration = { leaves: 2.65, water: 3.7, steep: 3.4, pour: 3.85, serve: 6.7 };
const flow = {
  'shi-piao': { width: .017, arc: .25, tilt: .66, reach: .087, fall: .275, amber: 0xbd6b24, waviness: .22 },
  'xi-shi': { width: .023, arc: .43, tilt: .76, reach: .112, fall: .327, amber: 0xc77329, waviness: .12 },
  'fang-gu': { width: .027, arc: .55, tilt: .63, reach: .146, fall: .285, amber: 0xb76d2d, waviness: .09 },
  'shui-ping': { width: .015, arc: .56, tilt: .70, reach: .235, fall: .375, amber: 0xcd8030, waviness: .15 },
  'duo-qiu': { width: .024, arc: .48, tilt: .70, reach: .136, fall: .394, taper: .48, amber: 0xba6725, waviness: .14 },
  'seng-mao': { width: .021, arc: .62, tilt: .54, reach: .158, fall: .468, amber: 0xc07a36, waviness: .24 },
  'chuan-lu': { width: .019, arc: .35, tilt: .72, reach: .081, fall: .312, amber: 0xa76125, waviness: .12 },
  'zhu-duan': { width: .030, arc: .54, tilt: .62, reach: .184, fall: .375, cross: .026, amber: 0xb97434, waviness: .25 },
};

const hotWater = { width: .024, arc: .61, tilt: .63, amber: 0xe5eef4, waviness: .10 };
const serving = { width: .018, arc: .48, tilt: .66, waviness: .11 };
const up = new THREE.Vector3(0, 1, 0);
const across = new THREE.Vector3(0, 0, 1);
const clearColor = 0xf2f3e9;
const ease = (value, start, end) => THREE.MathUtils.smoothstep(value, start, end);
const clamp = value => THREE.MathUtils.clamp(value, 0, 1);
const envelope = (value, start, ready, done, end) => ease(value, start, ready) * (1 - ease(value, done, end));

function worldPoint(anchor) {
  return anchor.getWorldPosition(new THREE.Vector3());
}

function readPose(object) {
  return {
    position: worldPoint(object),
    rotation: object.getWorldQuaternion(new THREE.Quaternion()),
    scale: object.getWorldScale(new THREE.Vector3()),
    localPosition: object.position.clone(),
    localRotation: object.quaternion.clone(),
  };
}

function restorePose(object, pose) {
  object.position.copy(pose.localPosition);
  object.quaternion.copy(pose.localRotation);
  object.updateWorldMatrix(true, true);
}

function worldPose(object, position, rotation) {
  const parent = object.parent;
  object.position.copy(parent ? parent.worldToLocal(position.clone()) : position);
  if (parent) {
    object.quaternion.copy(parent.getWorldQuaternion(new THREE.Quaternion()).invert()).multiply(rotation);
  } else {
    object.quaternion.copy(rotation);
  }
  object.updateWorldMatrix(true, true);
}

function socketIn(object, socket) {
  return socket.isObject3D ? object.worldToLocal(worldPoint(socket)) : socket.clone();
}

function socketWorld(object, socket) {
  return socket.isObject3D ? worldPoint(socket) : object.localToWorld(socket.clone());
}

function aimObject(object, pose, socket, target, amount, tilt, standOff, head) {
  if (amount <= .0001) {
    restorePose(object, pose);
    return;
  }
  const forward = target.clone().sub(pose.position).setY(0);
  if (forward.lengthSq() < .00001) forward.set(1, 0, 0);
  forward.normalize();
  const local = socketIn(object, socket);
  const yaw = Math.atan2(local.z, local.x) - Math.atan2(forward.z, forward.x);
  const bend = new THREE.Vector3().crossVectors(forward, up);
  const finalRotation = new THREE.Quaternion().setFromAxisAngle(bend, -tilt)
    .multiply(new THREE.Quaternion().setFromAxisAngle(up, yaw));
  const worldTip = target.clone().addScaledVector(forward, -standOff).addScaledVector(up, head);
  const finalPosition = worldTip.sub(local.multiply(pose.scale).applyQuaternion(finalRotation));
  const between = pose.position.clone().lerp(finalPosition, amount);
  between.y += Math.sin(Math.PI * amount) * .19;
  const rotation = pose.rotation.clone().slerp(finalRotation, amount);
  worldPose(object, between, rotation);
}

function createStream(group) {
  const slices = 24;
  const sides = 9;
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array((slices + 1) * sides * 3);
  const normals = new Float32Array(positions.length);
  const indices = [];
  for (let i = 0; i < slices; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j;
      const b = i * sides + (j + 1) % sides;
      indices.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setIndex(indices);
  const material = new THREE.MeshPhysicalMaterial({
    color: clearColor, roughness: .135, metalness: 0, transparent: true,
    opacity: .78, depthWrite: false, clearcoat: .8, clearcoatRoughness: .06,
    ior: 1.333, side: THREE.DoubleSide,
  });
  const stream = new THREE.Mesh(geometry, material);
  stream.name = 'Pouring stream';
  stream.frustumCulled = false;
  stream.visible = false;
  stream.renderOrder = 8;
  group.add(stream);

  const dropMaterial = material.clone();
  const dropGeometry = new THREE.SphereGeometry(1, 9, 6);
  const droplets = new THREE.InstancedMesh(dropGeometry, dropMaterial, 9);
  droplets.name = 'Droplets and splash';
  droplets.renderOrder = 9;
  droplets.frustumCulled = false;
  droplets.visible = false;
  group.add(droplets);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .085, 5, 30), new THREE.MeshBasicMaterial({
    color: 0xf5dfb6, transparent: true, opacity: 0, depthWrite: false,
  }));
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  ring.renderOrder = 10;
  group.add(ring);

  const center = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const lateral = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const diff = new THREE.Vector3();
  const dummy = new THREE.Object3D();

  function hide() {
    stream.visible = droplets.visible = ring.visible = false;
  }

  function paint(origin, landing, clock, valve, style, amber) {
    if (valve <= .007 || landing.y >= origin.y) {
      hide();
      return;
    }
    diff.subVectors(landing, origin);
    const arch = Math.min(-diff.y * .92, Math.hypot(diff.x, diff.z) * style.arc + .035);
    const spread = .35 + .65 * Math.sqrt(valve);
    const tail = smoothTail(valve);
    material.color.setHex(amber ? style.amber : clearColor);
    material.opacity = amber ? .93 : .76;
    dropMaterial.color.copy(material.color);
    dropMaterial.opacity = amber ? .84 : .69;
    stream.visible = droplets.visible = ring.visible = true;

    for (let i = 0; i <= slices; i++) {
      const fraction = i / slices;
      const t = fraction * tail;
      center.copy(origin).addScaledVector(diff, t);
      center.y += arch * t * (1 - t);
      const meander = Math.sin(30 * t - clock * 12) * .011 * style.waviness;
      center.z += (meander + (style.cross ?? 0)) * Math.sin(Math.PI * t);
      tangent.copy(diff).addScaledVector(up, arch * (1 - 2 * t)).normalize();
      lateral.crossVectors(tangent, Math.abs(tangent.dot(across)) > .89 ? up : across).normalize();
      outward.crossVectors(lateral, tangent).normalize();
      const pulse = 1 + Math.sin(24 * t - clock * 14) * style.waviness * .43;
      const endTaper = THREE.MathUtils.lerp(.90, .47, fraction);
      const radius = style.width * pulse * endTaper * spread;
      for (let j = 0; j < sides; j++) {
        const angle = j / sides * Math.PI * 2;
        radial.copy(lateral).multiplyScalar(Math.cos(angle)).addScaledVector(outward, Math.sin(angle));
        const vertex = (i * sides + j) * 3;
        normals[vertex] = radial.x;
        normals[vertex + 1] = radial.y;
        normals[vertex + 2] = radial.z;
        positions[vertex] = center.x + radial.x * radius;
        positions[vertex + 1] = center.y + radial.y * radius;
        positions[vertex + 2] = center.z + radial.z * radius;
      }
    }
    geometry.getAttribute('position').needsUpdate = true;
    geometry.getAttribute('normal').needsUpdate = true;

    for (let i = 0; i < droplets.count; i++) {
      const phase = (clock * (3.35 + i * .15) + i * .316) % 1;
      const direction = i * 2.39996;
      const distance = phase * .074 * valve + .01;
      dummy.position.copy(landing);
      dummy.position.x += Math.cos(direction) * distance;
      dummy.position.z += Math.sin(direction) * distance;
      dummy.position.y += 4 * phase * (1 - phase) * (.027 + i * .004);
      const size = .0067 * valve * (1 - phase * .72);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      droplets.setMatrixAt(i, dummy.matrix);
    }
    droplets.instanceMatrix.needsUpdate = true;
    ring.position.copy(landing).addScaledVector(up, .002);
    const wave = clock * 2.75 % 1;
    ring.scale.setScalar(.019 + wave * .077);
    ring.material.opacity = .30 * (1 - wave) * valve;
  }

  function smoothTail(valve) {
    return .65 + .35 * ease(valve, 0, .4);
  }

  return { hide, paint };
}

// Heights are relative to each vessel's inner floor, with clearance from its ceramic or glass wall.
const pitcherInterior = [[0, .110], [.004, .147], [.014, .173], [.046, .192], [.105, .202],
  [.175, .199], [.236, .187], [.300, .171], [.338, .168]];
const cupInterior = [[0, .050], [.012, .078], [.029, .102], [.058, .121], [.089, .131], [.121, .137]];

function makeLiquid(basin, interior, name) {
  const depth = basin.userData.depth ?? .18;
  const maxHeight = interior.at(-1)[0];
  const sides = 48;
  const lastWall = 9;
  const lastRing = lastWall + 2;
  const bottom = (lastRing + 1) * sides;
  const center = bottom + 1;
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array((center + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.BufferAttribute(new Float32Array((center + 1) * 3), 3);
  const indices = [];
  const directions = Array.from({ length: sides }, (_, side) => {
    const angle = side / sides * Math.PI * 2;
    return [Math.cos(angle), Math.sin(angle)];
  });

  for (let slice = 0; slice <= lastRing; slice++) {
    const height = slice / lastWall;
    // Light falls off through the deeper tea. A slightly brighter rim catches the meniscus.
    const value = slice <= lastWall ? .34 + .33 * height : slice === lastWall + 1 ? .53 : .46;
    for (let vertex = 0; vertex < sides; vertex++) {
      const next = (vertex + 1) % sides;
      const a = slice * sides + vertex;
      const b = slice * sides + next;
      colors.setXYZ(a, value, value * .94, value * .86);
      if (slice < lastRing) indices.push(a, a + sides, b, b, a + sides, b + sides);
      if (slice === 0) indices.push(bottom, a, b);
      if (slice === lastRing) indices.push(center, b, a);
    }
  }
  colors.setXYZ(bottom, .32, .30, .28);
  colors.setXYZ(center, .46, .43, .40);
  geometry.setIndex(indices);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', colors);

  const material = new THREE.MeshPhysicalMaterial({
    color: 0x9f5729, roughness: .18, ior: 1.333, clearcoat: .42,
    clearcoatRoughness: .09, envMapIntensity: .72, vertexColors: true,
    // The WebGL glass transmission pass includes opaque geometry only.
    transparent: false, depthWrite: true, transmission: 0,
  });
  const liquid = new THREE.Mesh(geometry, material);
  liquid.name = name;
  liquid.frustumCulled = false;
  liquid.visible = false;
  basin.add(liquid);

  const worldRotation = new THREE.Quaternion();
  const vertical = new THREE.Vector3();
  const previousVertical = new THREE.Vector3();
  const darkerTea = new THREE.Color(0x774321);
  let previous = -1;
  let previousColor;

  function radiusAt(height) {
    for (let i = 1; i < interior.length; i++) {
      const [high, outer] = interior[i];
      if (height <= high) {
        const [low, inner] = interior[i - 1];
        return THREE.MathUtils.lerp(inner, outer, (height - low) / (high - low));
      }
    }
    return interior.at(-1)[1];
  }

  function wallHeight(horizontal, plane) {
    if (Math.abs(horizontal) < .0001) return plane / vertical.y;
    if (horizontal * interior[0][1] >= plane) return 0;
    let bottom = 0;
    let top = maxHeight;
    for (let i = 0; i < 13; i++) {
      const sample = (bottom + top) / 2;
      if (vertical.y * sample + horizontal * radiusAt(sample) < plane) bottom = sample;
      else top = sample;
    }
    return (bottom + top) / 2;
  }

  return {
    depth,
    set(amount, amber) {
      liquid.visible = amount > .006;
      if (!liquid.visible) return;
      vertical.copy(up).applyQuaternion(basin.getWorldQuaternion(worldRotation).invert());
      if (amber !== previousColor) {
        material.color.setHex(amber).lerp(darkerTea, .53);
        previousColor = amber;
      }
      if (Math.abs(amount - previous) < .00008 && vertical.distanceToSquared(previousVertical) < .00000003) return;
      previous = amount;
      previousVertical.copy(vertical);

      const lowestRim = vertical.y * maxHeight - Math.hypot(vertical.x, vertical.z) * radiusAt(maxHeight);
      const nominalHeight = amount * depth;
      const plane = Math.max(.001, Math.min(nominalHeight * vertical.y, lowestRim));
      const meniscus = Math.min(.0045, nominalHeight * .11);
      directions.forEach(([x, z], vertex) => {
        const horizontal = vertical.x * x + vertical.z * z;
        const top = wallHeight(horizontal, plane);
        const topRadius = radiusAt(top);
        for (let slice = 0; slice <= lastWall; slice++) {
          const height = top * slice / lastWall;
          const radius = radiusAt(height);
          positions.setXYZ(slice * sides + vertex, radius * x, height, radius * z);
        }
        for (let slice = 1; slice <= 2; slice++) {
          const radius = topRadius * (slice === 1 ? .935 : .77);
          const height = Math.max(0, (plane - horizontal * radius - meniscus * slice / 2) / vertical.y);
          positions.setXYZ((lastWall + slice) * sides + vertex, radius * x, height, radius * z);
        }
      });
      positions.setXYZ(bottom, 0, 0, 0);
      positions.setXYZ(center, 0, Math.max(0, (plane - meniscus) / vertical.y), 0);
      positions.needsUpdate = true;
      geometry.computeVertexNormals();
    },
  };
}

function makeLeaves(group) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -.055, 0, 0, -.026, .002, .018, .027, .005, .014, .052, .009, 0,
    .020, -.008, -.016, -.024, -.003, -.019, 0, .023, 0,
  ], 3));
  geometry.setIndex([0, 1, 6, 1, 2, 6, 2, 3, 6, 3, 4, 6, 4, 5, 6, 5, 0, 6]);
  geometry.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: .95, side: THREE.DoubleSide,
  }), 23);
  const colors = [0x3e331a, 0x514a25, 0x6c562b, 0x745432, 0x4a4a2e];
  for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.name = 'Falling tea leaves';
  group.add(mesh);
  const dummy = new THREE.Object3D();
  return {
    hide() { mesh.visible = false; },
    paint(origin, opening, time) {
      mesh.visible = true;
      for (let i = 0; i < mesh.count; i++) {
        const launch = (i % 13) / 40;
        const progress = (time - launch) / (.52 + (i % 6) * .026);
        const t = clamp(progress);
        const spread = Math.sin(t * Math.PI) * .065;
        const turn = i * 2.39996;
        dummy.position.copy(origin).lerp(opening, t);
        dummy.position.y += .07 * t * (1 - t) - .084 * t * t;
        dummy.position.x += spread * Math.cos(turn);
        dummy.position.z += spread * Math.sin(turn);
        dummy.rotation.set(turn + t * 4, turn * .74, 2.8 * t + i);
        const size = progress > 0 && progress < 1 ? .26 + (i % 9) * .033 : 0;
        dummy.scale.setScalar(size);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function makeVapour(group) {
  const size = 48;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + .5) / size * 2 - 1;
      const v = (y + .5) / size * 2 - 1;
      const roll = u + .24 * Math.sin(v * 5) + .07 * Math.sin(v * 12 + 1);
      const cloud = Math.pow(Math.max(0, 1 - (roll * roll + v * v)), 2.4)
        * (.72 + .13 * Math.sin(u * 8 + v * 11) + .12 * Math.cos(v * 16 - u * 15));
      const ix = 4 * (x + size * y);
      pixels.set([255, 255, 255, Math.round(cloud * 255)], ix);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const sprites = Array.from({ length: 8 }, () => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture, color: 0xe4ded0, transparent: true, opacity: 0, depthWrite: false,
    }));
    sprite.visible = false;
    sprite.renderOrder = 12;
    group.add(sprite);
    return sprite;
  });
  return {
    hide() { for (const sprite of sprites) sprite.visible = false; },
    paint(origin, clock, strength) {
      sprites.forEach((sprite, i) => {
        const phase = (clock * .62 + i / sprites.length) % 1;
        const drift = Math.sin(clock * 1.15 + phase * 7.2 + i * .2);
        sprite.visible = true;
        sprite.position.copy(origin).addScaledVector(up, .045 + phase * .49);
        sprite.position.x += drift * phase * .085 + phase * .08;
        sprite.position.z += Math.sin(phase * 4 + clock) * phase * .06;
        sprite.material.rotation = drift * .42;
        sprite.material.opacity = strength * Math.sin(Math.PI * phase) * .17;
        sprite.scale.set(.055 + phase * .33, .11 + phase * .22, 1);
      });
    },
  };
}

function makeIncensePlume(group) {
  const steps = 36;
  const ribbons = 3;
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(ribbons * (steps + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const uvs = new THREE.BufferAttribute(new Float32Array(positions.count * 2), 2);
  const indices = [];
  for (let ribbon = 0; ribbon < ribbons; ribbon++) {
    for (let i = 0; i <= steps; i++) {
      const vertex = (ribbon * (steps + 1) + i) * 2;
      uvs.setXY(vertex, 0, i / steps);
      uvs.setXY(vertex + 1, 1, i / steps);
      if (i < steps) indices.push(vertex, vertex + 1, vertex + 2, vertex + 1, vertex + 3, vertex + 2);
    }
  }
  geometry.setAttribute('position', positions);
  geometry.setAttribute('uv', uvs);
  geometry.setIndex(indices);
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, strength: { value: 1 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      varying vec2 strand;
      void main() {
        strand = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 strand;
      uniform float time;
      uniform float strength;
      void main() {
        float h = strand.y;
        float drift = sin(h * 25.0 - time * 1.2) * h * 0.17;
        float across = abs(strand.x * 2.0 - 1.0 + drift);
        float soft = pow(1.0 - smoothstep(0.0, 1.0, across), 1.65);
        float fibre = 0.76 + 0.17 * sin(h * 36.0 - time * 2.6 + strand.x * 4.5)
          + 0.07 * cos(h * 63.0 - time * 2.0 + strand.x * 8.0);
        float fade = smoothstep(0.0, 0.045, h) * (1.0 - smoothstep(0.58, 1.0, h));
        vec3 ash = mix(vec3(0.28, 0.25, 0.23), vec3(0.68, 0.72, 0.75), 1.0 - smoothstep(0.01, 0.68, across));
        gl_FragColor = vec4(ash, soft * fibre * fade * strength * 0.44);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Curling incense smoke';
  mesh.frustumCulled = false;
  mesh.renderOrder = 13;
  mesh.visible = false;
  group.add(mesh);

  let previousClock;
  return {
    hide() { mesh.visible = false; },
    paint(origin, clock, strength) {
      mesh.visible = true;
      mesh.position.copy(origin);
      material.uniforms.strength.value = strength;
      if (clock === previousClock) return;
      previousClock = clock;
      material.uniforms.time.value = clock;
      for (let ribbon = 0; ribbon < ribbons; ribbon++) {
        const heading = .18 + ribbon * Math.PI / ribbons;
        for (let i = 0; i <= steps; i++) {
          const h = i / steps;
          const amplitude = Math.pow(h, .88);
          const curl = h * 12.2 - clock * .73;
          const x = .12 * h * h + amplitude * (.10 * Math.sin(curl) + .048 * Math.sin(h * 23 - clock * .63));
          const z = -.11 * h * h + amplitude * (.066 * Math.cos(curl) + .027 * Math.cos(h * 17 - clock * .58));
          const y = .007 + h * .93;
          const widen = .009 + Math.pow(h, 1.47) * .129;
          const angle = heading + h * .78 + Math.sin(curl) * .23;
          const dx = Math.cos(angle) * widen;
          const dz = Math.sin(angle) * widen;
          const vertex = (ribbon * (steps + 1) + i) * 2;
          positions.setXYZ(vertex, x - dx, y, z - dz);
          positions.setXYZ(vertex + 1, x + dx, y, z + dz);
        }
      }
      positions.needsUpdate = true;
    },
  };
}

export function createTeaBrewMotion({ scene, wares, reducedMotion = false, onChange }) {
  const group = new THREE.Group();
  group.name = 'Brewing effects';
  scene.add(group);
  const stream = createStream(group);
  const leaves = makeLeaves(group);
  const steam = makeVapour(group);
  const incense = makeIncensePlume(group);
  const kettleHome = readPose(wares.kettle);
  const scoopHome = readPose(wares.scoop);
  const pitcherHome = readPose(wares.pitcher);
  const pitcherLiquid = makeLiquid(wares.pitcherBasin, pitcherInterior, 'Amber tea inside the glass pitcher');
  const cups = wares.cupBasins.map(basin => makeLiquid(basin, cupInterior, 'Tea inside the tasting cup'));
  const potSurface = new THREE.Mesh(new THREE.CircleGeometry(.155, 36), new THREE.MeshPhysicalMaterial({
    color: clearColor, roughness: .17, transparent: true, opacity: .47, depthWrite: false, clearcoat: .79,
    side: THREE.DoubleSide,
  }));
  potSurface.rotation.x = -Math.PI / 2;
  potSurface.visible = false;
  group.add(potSurface);
  const prefersReduced = () => typeof reducedMotion === 'function' ? reducedMotion() : reducedMotion;

  let pot;
  let potHome;
  let lidHome;
  let profile = flow['xi-shi'];
  let action = null;
  let completed = 0;
  let elapsed = 0;
  let time = 0;
  let hotTimer = 0;
  let incenseTime = .82;
  let incenseBoost = 0;
  let pitcherFill = 0;
  let cupFill = cups.map(() => 0);
  let potFill = 0;
  let lidOpen = 0;

  function snapshot() {
    return {
      completed, action, next: stages[completed] ?? null,
      progress: !action ? completed / stages.length : clamp(elapsed / actionDuration()),
      pitcherFill, cupFill: [...cupFill],
    };
  }

  function notify() {
    onChange?.(snapshot());
  }

  function actionDuration() {
    return prefersReduced() ? (action === 'serve' ? 2.45 : action === 'steep' ? .62 : 1.35) : duration[action];
  }

  function openLids(amount) {
    lidOpen = amount;
    for (const item of lidHome ?? []) {
      const travel = ease(amount, .13, .83);
      const clear = Math.sin(amount * Math.PI) * .23;
      const position = item.pose.position.clone();
      position.x += .05 * travel;
      position.y += clear - item.drop * ease(amount, .48, 1);
      position.z -= .52 * travel;
      worldPose(item.object, position, item.pose.rotation);
    }
  }

  function updateLiquidSurfaces() {
    pitcherLiquid.set(pitcherFill, profile.amber);
    cups.forEach((cup, index) => cup.set(cupFill[index], profile.amber));
    potSurface.visible = Boolean(pot && lidOpen > .26 && potFill > .025);
    if (potSurface.visible) {
      potSurface.position.copy(socketWorld(pot.object, pot.mouth));
      potSurface.position.y -= .13 - .065 * potFill;
    }
  }

  function atPitcherOpening() {
    if (wares.pitcherOpening) return worldPoint(wares.pitcherOpening);
    return worldPoint(wares.pitcherBasin).addScaledVector(up, pitcherLiquid.depth + .074);
  }

  function currentStep(p) {
    const mouth = socketWorld(pot.object, pot.mouth);
    stream.hide();
    leaves.hide();
    switch (action) {
      case 'leaves': {
        openLids(ease(p, 0, .30));
        const movement = envelope(p, .14, .47, .77, 1);
        aimObject(wares.scoop, scoopHome, wares.scoopTip, mouth, movement, 1.02, .046, .235);
        if (wares.scoop.userData.leaves) wares.scoop.userData.leaves.visible = p < .55;
        if (p > .46 && p < .79) leaves.paint(worldPoint(wares.scoopTip), mouth, (p - .46) / .33 * .9);
        break;
      }
      case 'water': {
        openLids(1 - ease(p, .83, 1));
        const movement = envelope(p, .02, .35, .76, 1);
        aimObject(wares.kettle, kettleHome, wares.kettleSpout, mouth, movement, hotWater.tilt, .09, .47);
        const valve = envelope(p, .29, .4, .67, .77);
        potFill = .87 * ease(p, .31, .77);
        stream.paint(worldPoint(wares.kettleSpout), mouth.clone().addScaledVector(up, -.10), time, valve, hotWater, false);
        break;
      }
      case 'steep':
        break;
      case 'pour': {
        const opening = atPitcherOpening();
        const movement = envelope(p, .02, .32, .77, 1);
        aimObject(pot.object, potHome, pot.spout, opening, movement, profile.tilt, profile.reach, profile.fall);
        const valve = envelope(p, .26, .4, .69, .77) * (1 - (profile.taper ?? 0) * ease(p, .53, .76));
        pitcherFill = .88 * ease(p, .31, .76);
        const surface = worldPoint(wares.pitcherBasin).addScaledVector(up, .009 + pitcherFill * pitcherLiquid.depth);
        stream.paint(socketWorld(pot.object, pot.spout), surface, time, valve, profile, true);
        break;
      }
      case 'serve': {
        const cupCount = cups.length;
        if (!cupCount) break;
        const index = Math.min(cupCount - 1, Math.floor(p * cupCount));
        const local = p * cupCount - index;
        const basin = wares.cupBasins[index];
        const lip = worldPoint(basin).addScaledVector(up, cups[index].depth + .032);
        const movement = envelope(local, 0, .31, .73, 1);
        aimObject(wares.pitcher, pitcherHome, wares.pitcherMouth, lip, movement, serving.tilt, .09, .29);
        cupFill = cupFill.map((_, cupIndex) => cupIndex < index ? .78 : cupIndex > index ? 0 : .78 * ease(local, .33, .73));
        pitcherFill = .88 * (1 - (index + ease(local, .33, .73)) / cupCount);
        const valve = envelope(local, .33, .45, .66, .74);
        const target = worldPoint(basin).addScaledVector(up, .015 + cups[index].depth * cupFill[index]);
        stream.paint(worldPoint(wares.pitcherMouth), target, time, valve, { ...serving, amber: profile.amber }, true);
        break;
      }
    }
  }

  function finishStep() {
    if (action === 'leaves') openLids(1);
    if (action === 'water') {
      openLids(0);
      restorePose(wares.kettle, kettleHome);
    }
    if (action === 'leaves') restorePose(wares.scoop, scoopHome);
    if (action === 'pour') restorePose(pot.object, potHome);
    if (action === 'serve') restorePose(wares.pitcher, pitcherHome);
    if (action !== 'leaves') hotTimer = prefersReduced() ? 0 : 3.6;
    stream.hide();
    leaves.hide();
    completed++;
    action = null;
    notify();
  }

  function reset(restoreVessel = true, announce = true) {
    if (pot && restoreVessel) {
      restorePose(pot.object, potHome);
      for (const item of lidHome) restorePose(item.object, item.pose);
    }
    restorePose(wares.scoop, scoopHome);
    restorePose(wares.kettle, kettleHome);
    restorePose(wares.pitcher, pitcherHome);
    if (wares.scoop.userData.leaves) wares.scoop.userData.leaves.visible = true;
    action = null;
    completed = elapsed = hotTimer = pitcherFill = potFill = lidOpen = 0;
    cupFill = cups.map(() => 0);
    stream.hide();
    leaves.hide();
    steam.hide();
    updateLiquidSurfaces();
    if (announce) notify();
  }

  function updateIncense(dt, visible = true) {
    if (!visible || !wares.incenseTip) {
      incense.hide();
      return;
    }
    if (prefersReduced()) {
      incense.paint(worldPoint(wares.incenseTip), .82, .78);
      return;
    }
    const step = Math.min(.15, Math.max(0, dt));
    incenseTime = (incenseTime + step) % 235;
    incenseBoost = Math.max(0, incenseBoost - step);
    incense.paint(worldPoint(wares.incenseTip), incenseTime, 1 + Math.min(.24, incenseBoost * .07));
  }

  updateIncense(0);

  return {
    setPot(record) {
      // The incoming vessel has landed and the previous one is already on its shelf.
      reset(false, false);
      pot = record;
      if (record) {
        profile = flow[record.id] ?? flow['xi-shi'];
        potHome = readPose(record.object);
        const parts = record.lids ?? [];
        const lidBounds = new THREE.Box3();
        for (const part of parts) lidBounds.expandByObject(part, true);
        const drop = Math.max(0, lidBounds.min.y - potHome.position.y - .016);
        lidHome = parts.map(object => ({ object, pose: readPose(object), drop }));
      }
      notify();
    },
    start(next) {
      if (!pot || action || !stages[completed] || next !== stages[completed]) return false;
      action = next;
      elapsed = 0;
      notify();
      return true;
    },
    update(deltaTime) {
      const dt = Math.min(.15, Math.max(0, deltaTime));
      time += dt;
      if (action) {
        elapsed += dt;
        const p = clamp(elapsed / actionDuration());
        currentStep(p);
        updateLiquidSurfaces();
        if (p >= 1) finishStep();
      }
      if (prefersReduced()) hotTimer = 0;
      hotTimer = Math.max(0, hotTimer - dt);

      const hotAction = action && action !== 'leaves';
      if (!prefersReduced() && pot && (hotAction || hotTimer > 0)) {
        const fromKettle = action === 'water' && elapsed < actionDuration() * .75;
        const fromPot = action === 'water' || action === 'steep' || pitcherFill < .06;
        const source = fromKettle ? worldPoint(wares.kettleSpout) : fromPot
          ? socketWorld(pot.object, lidOpen > .38 ? pot.mouth : pot.spout)
          : atPitcherOpening();
        steam.paint(source, time, hotAction ? .72 : ease(hotTimer, 0, 3.4) * .55);
      } else {
        steam.hide();
      }

    },
    reset,
    updateIncense,
    waftIncense() { incenseBoost = prefersReduced() ? 0 : 5.3; },
    get state() { return snapshot(); },
    get active() { return Boolean(action); },
    get needsFrame() { return Boolean(action || hotTimer > 0); },
  };
}
