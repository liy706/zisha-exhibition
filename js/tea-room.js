import * as THREE from 'three';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { createCabinet } from './shelf-cabinet.js?v=3';
import { loadShelfVessels } from './shelf-vessels.js?v=2';
import { createTeaRoomArchitecture } from './tea-room-architecture.js?v=2';
import { createTeaRoomWares } from './tea-room-wares.js?v=2';
import { createTeaBrewMotion } from './tea-brew-motion.js?v=3';

const get = id => document.getElementById(id);
const page = get('tea-room');
const canvas = get('tea-view');
const loading = get('tea-loading');
const picker = get('tea-pot-picker');
const instruction = get('tea-instruction');
const note = get('tea-vessel-note');
const actionPanel = get('tea-actions');
const actionButton = get('tea-step-button');
const resetButton = get('tea-reset');
const detailsLink = get('tea-inspect-vessel');
const marker = get('tea-focus-marker');
const announcement = get('tea-announcement');
const objectLinks = get('tea-objects');
const views = [...document.querySelectorAll('[data-tea-view]')];
const indicators = [...get('tea-steps').children];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const compact = matchMedia('(max-width: 760px)');
const { clamp, lerp, smoothstep } = THREE.MathUtils;

// Anchors are in the native coordinates of each source mesh, before shelf scaling.
const VESSEL_RIMS = {
  'shi-piao': { spout: [1.249, 1.007, 0], mouth: [0, 1.056, 0], note: 'A short spout with a close, narrow stream.' },
  'xi-shi': { spout: [.0652, .0684, 0], mouth: [0, .075, 0], note: 'Watch the short spout make a compact arc.' },
  'fang-gu': { spout: [1.315, .932, 0], mouth: [0, .999, 0], note: 'The low shoulder keeps the stream close to the pot.' },
  'shui-ping': { spout: [1.332, 1.043, 0], mouth: [0, 1.073, 0], note: 'The slender, rising spout gives the tea a longer arc.' },
  'duo-qiu': { spout: [1.260, 1.054, 0], mouth: [0, 1.119, 0], note: 'Watch the stream narrow as the rounded pot empties.' },
  'seng-mao': { spout: [1.113, 1.367, 0], mouth: [0, 1.435, 0], note: 'Watch the broader stream from this high, open lip.' },
  'chuan-lu': { spout: [1.212, .914, 0], mouth: [0, .965, 0], note: 'The square body frames a short, steady pour.' },
  'zhu-duan': { spout: [1.249, .997, -.021], mouth: [0, 1.106, 0], note: 'The curved bamboo spout gives the flow a slight change in direction.' },
};

const ACTIONS = {
  leaves: { label: 'Add loose tea', instruction: 'Lift the lid and tip a scoop of loose oolong into the pot.', active: 'Adding loose tea…' },
  water: { label: 'Add hot water', instruction: 'Pour hot water from the kettle over the leaves.', active: 'Adding hot water…' },
  steep: { label: 'Steep the tea', instruction: 'Close the lid and let the leaves infuse.', active: 'Letting the leaves infuse…' },
  pour: { label: 'Decant into the pitcher', instruction: 'Tilt the teapot and follow the amber stream into the glass fairness pitcher.', active: 'Decanting into the fairness pitcher…' },
  serve: { label: 'Serve the cups', instruction: 'Pour from the glass pitcher into the three zisha cups.', active: 'Serving the cups…' },
};

const LOOKS = {
  room: { eye: [4.25, 3.12, 9.15], at: [-.12, 2.12, -1.28], fov: 38 },
  shelf: { eye: [-2.10, 2.66, 3.05], at: [-3.27, 1.83, -2.69], fov: 38 },
  table: { eye: [2.58, 3.27, 4.14], at: [1.42, 1.71, .23], fov: 42 },
};
const MOBILE_LOOKS = {
  room: { eye: [2.4, 3.15, 10.65], at: [-.53, 2.00, -1.22], fov: 52 },
  shelf: { eye: [-2.63, 2.85, 3.74], at: [-3.27, 1.82, -2.63], fov: 43 },
  table: { eye: [2.43, 3.24, 4.93], at: [1.51, 1.71, .22], fov: 52 },
};
const POUR_LOOK = {
  wide: { eye: [1.88, 2.43, 3.58], at: [1.58, 1.76, .29], fov: 39 },
  compact: { eye: [1.81, 2.65, 4.34], at: [1.58, 1.73, .31], fov: 49 },
};

const anchor = (parent, xyz, name) => {
  const object = new THREE.Object3D();
  object.position.fromArray(xyz);
  object.name = name;
  parent.add(object);
  return object;
};

function lightTeaRoom(scene, renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = new RoomEnvironment();
  // A narrow window reflection gives the mouth and handle defined highlights.
  const reflection = new THREE.Mesh(
    new THREE.PlaneGeometry(1.13, 4.2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffeed6).multiplyScalar(11), toneMapped: false })
  );
  reflection.position.set(-4.3, 6.1, 8.8);
  reflection.lookAt(0, 1.4, 0);
  environment.add(reflection);
  scene.environment = pmrem.fromScene(environment, .06).texture;
  scene.environmentIntensity = .36;
  environment.dispose();
  pmrem.dispose();

  const daylight = new THREE.DirectionalLight(0xffe0aa, 2.42);
  daylight.position.set(4.5, 5.2, -6.6);
  daylight.target.position.set(.1, .35, 1.55);
  daylight.castShadow = true;
  daylight.shadow.mapSize.setScalar(compact.matches ? 1024 : 2048);
  Object.assign(daylight.shadow.camera, { left: -6.3, right: 6.3, top: 5.3, bottom: -5.3, near: .4, far: 22 });
  daylight.shadow.camera.updateProjectionMatrix();
  daylight.shadow.bias = -.00022;
  daylight.shadow.normalBias = .015;
  daylight.shadow.intensity = .78;
  daylight.shadow.radius = 2.5;

  const roomFill = new THREE.DirectionalLight(0xffe0bf, 1.02);
  roomFill.position.set(-4.1, 5.9, 6.4);
  const bounce = new THREE.HemisphereLight(0xffe9cd, 0x573928, .63);
  const tableFill = new THREE.SpotLight(0xffd4a6, 25, 11, .55, .56, 2);
  tableFill.position.set(2.46, 4.72, 2.65);
  tableFill.target.position.set(1.45, 1.44, .23);
  tableFill.castShadow = true;
  tableFill.shadow.mapSize.setScalar(compact.matches ? 512 : 1024);
  tableFill.shadow.camera.near = .28;
  tableFill.shadow.camera.far = 9.5;
  tableFill.shadow.radius = 3.2;
  tableFill.shadow.intensity = .73;
  tableFill.shadow.bias = -.00018;
  tableFill.shadow.normalBias = .005;
  scene.add(daylight, daylight.target, roomFill, tableFill, tableFill.target, bounce);
}

function createContactShadows(wares, cabinet) {
  cabinet.updateMatrixWorld(true);
  const fixed = [
    [.078, 1.354, -.145, .88, .73, .45],
    [2.02, 1.420, .34, .58, .44, .26],
    [3.15, 1.355, -.19, .61, .51, .39],
    [.095, 1.353, 1.061, .56, .37, .37],
    ...wares.cups.map(({ position }) => [position.x, 1.354, position.z, .49, .45, .44]),
    ...[.08, 2.86].map((x, i) => [x, .047, i ? 2.38 : 2.01, 1.26, 1.10, .36]),
  ];
  for (const side of [-1, 1]) for (const end of [-1, 1]) {
    fixed.push([1.55 + side * 1.78, .047, .45 + end * .79, .58, .53, .52]);
    const foot = cabinet.localToWorld(new THREE.Vector3(side * 2.68, 0, end * .68));
    fixed.push([foot.x, .005, foot.z, .43, .36, .43]);
  }
  const movingIndex = fixed.length;
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const strength = new THREE.InstancedBufferAttribute(new Float32Array(movingIndex + 1), 1);
  geometry.setAttribute('strength', strength);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { shade: { value: new THREE.Color(0x3a231a) } },
    vertexShader: `
      attribute float strength;
      varying vec2 vUv;
      varying float opacity;
      void main() {
        vUv = uv * 2.0 - 1.0;
        opacity = strength;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 shade;
      varying vec2 vUv;
      varying float opacity;
      void main() {
        float feather = 1.0 - smoothstep(.04, 1.0, dot(vUv, vUv));
        gl_FragColor = vec4(shade, pow(feather, 2.1) * opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const shadows = new THREE.InstancedMesh(geometry, material, movingIndex + 1);
  shadows.name = 'Soft contact shadows beneath wares and feet';
  shadows.frustumCulled = false;
  shadows.renderOrder = 1;
  const transform = new THREE.Object3D();
  function place(index, x, y, z, w, d, opacity) {
    transform.position.set(x, y, z);
    transform.scale.set(w, 1, d);
    transform.updateMatrix();
    shadows.setMatrixAt(index, transform.matrix);
    strength.setX(index, opacity);
  }
  fixed.forEach((values, index) => place(index, ...values));
  const surface = wares.potAnchor;
  place(movingIndex, surface.x, surface.y + .004, surface.z, .87, .68, 0);
  return {
    shadows,
    setVessel(vessel) {
      if (!vessel) return;
      const { x, y, z } = vessel.object.position;
      const lifted = Math.max(0, y - surface.y);
      const centered = 1 - smoothstep(Math.hypot(x - surface.x, z - surface.z), .25, .61);
      const intensity = .61 * centered * (1 - smoothstep(lifted, .03, .45));
      place(movingIndex, x + .016, surface.y + .004, z, .87 + lifted * .25, .68 + lifted * .25, intensity);
      shadows.instanceMatrix.needsUpdate = true;
      strength.needsUpdate = true;
    },
  };
}

function setText(button, title, arrow) {
  button.textContent = title + ' ';
  if (!arrow) return;
  const icon = document.createElement('span');
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = arrow;
  button.append(icon);
}

function transferPosition(from, to, time, returning) {
  // Keep the vessel clear of the rails before transferring it across the room.
  const moveFrom = returning ? to : from;
  const moveTo = returning ? from : to;
  const path = new THREE.Vector3();
  const start = smoothstep(time, 0, .22);
  const across = smoothstep(time, .17, .81);
  const land = smoothstep(time, .77, 1);
  path.x = lerp(moveFrom.x, moveTo.x, across);
  path.y = lerp(moveFrom.y, moveTo.y, across) + .57 * Math.sin(Math.PI * time);
  path.z = lerp(moveFrom.z + start * .78, moveTo.z + (1 - land) * .78, across);
  return path;
}

async function enterTeaRoom() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.00;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2a2219);
  const camera = new THREE.PerspectiveCamera(38, 1, .07, 45);
  const architecture = createTeaRoomArchitecture();
  const wares = createTeaRoomWares();
  const cabinet = createCabinet();
  cabinet.group.position.set(-3.27, .002, -2.73);
  cabinet.group.scale.setScalar(.49);
  cabinet.group.rotation.y = .12;
  cabinet.group.traverse(mesh => {
    if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true;
  });
  scene.add(architecture, wares.group, cabinet.group);
  const contacts = createContactShadows(wares, cabinet.group);
  scene.add(contacts.shadows);
  lightTeaRoom(scene, renderer);

  const clockRay = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const aiming = new THREE.Vector3();
  const projection = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const targetLookAt = new THREE.Vector3();
  const position = new THREE.Vector3();
  const targetPosition = new THREE.Vector3();
  const offsets = new THREE.Spherical();
  const transfers = [];
  const vessels = [];
  let view = 'room';
  let selected;
  let gesture;
  let yaw = 0;
  let pitch = 0;
  let width = 0;
  let height = 0;
  let frame = 0;
  let last = 0;
  let cameraMoving = false;
  let pouringView = false;
  let incenseVisible = true;
  let incenseClock = 0;
  let needsShadow = true;
  let renderCount = 0;
  let brew;

  function requestFrame() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function cameraPose() {
    if (view === 'table' && pouringView) return compact.matches ? POUR_LOOK.compact : POUR_LOOK.wide;
    return (compact.matches ? MOBILE_LOOKS : LOOKS)[view];
  }

  function syncCamera(snap = false) {
    const pose = cameraPose();
    targetPosition.fromArray(pose.eye);
    targetLookAt.fromArray(pose.at);
    offsets.setFromVector3(targetPosition.sub(targetLookAt));
    offsets.theta += yaw;
    offsets.phi = clamp(offsets.phi + pitch, .63, 1.56);
    targetPosition.setFromSpherical(offsets).add(targetLookAt);
    if (snap || reducedMotion.matches) {
      position.copy(targetPosition);
      lookAt.copy(targetLookAt);
      camera.fov = pose.fov;
    }
    cameraMoving = true;
    requestFrame();
  }

  function setView(next) {
    if (next !== view) {
      view = next;
      yaw = pitch = 0;
    }
    page.dataset.view = view;
    for (const button of views) button.setAttribute('aria-pressed', String(button.dataset.teaView === view));
    syncCamera();
    updateControls();
  }

  function fit() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    width = rect.width;
    height = rect.height;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, compact.matches ? 1.24 : 1.55));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    syncCamera(!renderCount);
  }

  function project(point, element) {
    projection.copy(point).project(camera);
    const onScreen = Math.abs(projection.x) < .99 && Math.abs(projection.y) < .98 && projection.z > -1 && projection.z < 1;
    element.hidden = !onScreen;
    if (!onScreen) return;
    element.style.left = `${(projection.x + 1) * 50}%`;
    element.style.top = `${(1 - projection.y) * 50}%`;
  }

  function activeTarget() {
    if (!selected || view !== 'table' || transfers.length || !brew || brew.active) return null;
    const next = brew.state.next;
    if (next === 'leaves') return wares.scoopTip;
    if (next === 'water') return wares.kettleSpout;
    if (next === 'steep') return selected.mouth;
    if (next === 'pour') return selected.spout;
    if (next === 'serve') return wares.pitcherMouth;
    return null;
  }

  function updateOverlay() {
    for (const vessel of vessels) {
      vessel.button.hidden = view === 'table' || vessel === selected || transfers.length > 0;
      if (vessel.button.hidden) continue;
      aiming.set(0, vessel.height * .55, 0);
      vessel.object.localToWorld(aiming);
      project(aiming, vessel.button);
    }
    const target = activeTarget();
    marker.hidden = !target;
    if (!target) return;
    target.getWorldPosition(aiming);
    aiming.y += .13;
    project(aiming, marker);
  }

  function draw(now) {
    frame = 0;
    if (!width || !height || document.hidden) return;
    const elapsed = last ? Math.min((now - last) / 1000, .05) : .016;
    const movingProps = transfers.length > 0 || Boolean(brew?.active);
    const showIncense = incenseVisible && view !== 'shelf';
    const ambientOnly = brew && showIncense && !reducedMotion.matches && !movingProps && !cameraMoving && !brew.needsFrame;
    if (last && (ambientOnly ? now - last < 44 : compact.matches && now - last < 23)) {
      requestFrame();
      return;
    }
    last = now;
    if (cameraMoving) {
      const rate = reducedMotion.matches ? 1 : 1 - Math.exp(-8.5 * elapsed);
      const pose = cameraPose();
      position.lerp(targetPosition, rate);
      lookAt.lerp(targetLookAt, rate);
      camera.fov = lerp(camera.fov, pose.fov, rate);
      if (position.distanceToSquared(targetPosition) + lookAt.distanceToSquared(targetLookAt) < .000018 && Math.abs(camera.fov - pose.fov) < .025) {
        position.copy(targetPosition);
        lookAt.copy(targetLookAt);
        camera.fov = pose.fov;
        cameraMoving = false;
      }
      camera.position.copy(position);
      camera.lookAt(lookAt);
      camera.updateProjectionMatrix();
    }
    if (transfers.length) moveVessels(elapsed);
    const wasBrewing = Boolean(brew?.active);
    if (brew?.needsFrame) brew.update(elapsed);
    brew?.updateIncense?.(elapsed, showIncense);
    if (showIncense && !reducedMotion.matches) {
      incenseClock += elapsed;
      const ember = wares.incenseTip.userData;
      const pulse = Math.sin(incenseClock * 3.4) * .23 + Math.sin(incenseClock * 7.1) * .09;
      ember.ember.emissiveIntensity = 1.42 + pulse;
      ember.glow.material.opacity = .55 + pulse * .24;
    }
    contacts.setVessel(selected);
    if (needsShadow || (wasBrewing && !brew.active) || (movingProps && renderCount % 2 === 0)) {
      renderer.shadowMap.needsUpdate = true;
      needsShadow = false;
    }
    renderer.render(scene, camera);
    updateOverlay();
    renderCount++;
    if (cameraMoving || transfers.length || brew?.needsFrame || (showIncense && brew && !reducedMotion.matches)) requestFrame();
    else last = 0;
  }

  function announce(message) {
    if (announcement.textContent !== message) announcement.textContent = message;
  }

  function updateControls() {
    const state = brew?.state;
    const active = state?.action;
    const next = state?.next;
    const ready = vessels.length > 0;
    const transferring = transfers.length > 0;
    const descriptor = ACTIONS[next];
    const focusOnPitcher = view === 'table' && (active === 'pour' || (!active && next === 'serve'));
    if (pouringView !== focusOnPitcher) {
      pouringView = focusOnPitcher;
      syncCamera();
    }
    picker.value = selected?.id || '';
    picker.disabled = !ready || transferring;
    detailsLink.hidden = !selected;
    actionPanel.hidden = !selected;
    marker.setAttribute('aria-label', descriptor ? `${descriptor.label} at the tea table` : 'Continue brewing at the tea table');
    page.dataset.vessel = selected?.id || '';
    page.dataset.brewStep = active || next || (selected && !transferring ? 'complete' : 'selection');
    page.dataset.brewState = transferring ? 'bringing' : active ? 'active' : 'ready';
    if (!selected) {
      instruction.textContent = view === 'shelf'
        ? 'Select a vessel from the display shelf to bring it to the tea table.'
        : 'Choose a vessel at the shelf, then brew a pot of tea at the table.';
      note.hidden = true;
      return;
    }

    detailsLink.href = `./gallery.html?view=vessel&from=shelf#${selected.id}`;
    note.hidden = next !== 'pour' && active !== 'pour';
    note.textContent = VESSEL_RIMS[selected.id].note;
    if (transferring) instruction.textContent = 'Bringing the vessel to the tea table…';
    else if (active) instruction.textContent = ACTIONS[active]?.active || 'Preparing the tea…';
    else if (view !== 'table' && next) instruction.textContent = 'Return to the tea table to continue brewing.';
    else instruction.textContent = descriptor?.instruction || 'Tea is served. Choose a different pot to compare the pour, or brew another round.';
    announce(instruction.textContent);

    const stepIndex = indicators.findIndex(item => item.dataset.action === (active || next));
    indicators.forEach((item, index) => {
      if (index === stepIndex) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
      item.classList.toggle('is-complete', !transferring && (stepIndex < 0 || index < stepIndex));
    });

    const label = view !== 'table' && next ? 'Return to the tea table' : descriptor?.label || 'Brew again';
    setText(actionButton, label, next ? '→' : '↻');
    actionButton.disabled = transferring || Boolean(active);
    resetButton.hidden = transferring || next === 'leaves' || !next;
    resetButton.disabled = Boolean(active);
  }

  function moveVessels(elapsed) {
    for (let i = transfers.length - 1; i >= 0; i--) {
      const item = transfers[i];
      item.progress = Math.min(1, item.progress + elapsed / .96);
      putVessel(item, reducedMotion.matches ? 1 : item.progress);
      if (item.progress < 1 && !reducedMotion.matches) continue;
      transfers.splice(i, 1);
    }
    if (transfers.length) return;
    brew.setPot(selected);
    needsShadow = true;
    updateControls();
  }

  function putVessel({ vessel, returning }, progress) {
    const from = vessel.pickup;
    const table = wares.potAnchor;
    const startScale = returning ? vessel.tableScale : vessel.shelfScale;
    const endScale = returning ? vessel.shelfScale : vessel.tableScale;
    vessel.object.scale.setScalar(lerp(startScale, endScale, smoothstep(progress, .12, .87)));
    vessel.object.position.copy(transferPosition(from, table, progress, returning));
    vessel.object.rotation.set(0, lerp(returning ? 0 : .12, returning ? .12 : 0, smoothstep(progress, 0, 1)), 0);
  }

  function selectVessel(vessel) {
    if (!vessel || transfers.length) return;
    if (vessel === selected) {
      setView('table');
      return;
    }
    if (selected) {
      brew.reset();
      transfers.push({ vessel: selected, returning: true, progress: 0 });
    }
    selected = vessel;
    transfers.push({ vessel, returning: false, progress: 0 });
    setView('table');
    if (reducedMotion.matches) moveVessels(1.1);
    requestFrame();
  }

  function startNext() {
    if (!selected || brew.active || transfers.length) return;
    if (view !== 'table') {
      setView('table');
      return;
    }
    const next = brew.state.next;
    if (next) brew.start(next);
    else brew.reset();
    needsShadow = true;
    updateControls();
    requestFrame();
  }

  function pickAt(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    clockRay.setFromCamera(pointer, camera);
    if (view === 'table') {
      const action = activeTarget();
      if (!action) return null;
      action.getWorldPosition(aiming);
      return clockRay.ray.distanceSqToPoint(aiming) < .145 ? 'brew' : null;
    }
    if (transfers.length) return null;
    let closest = null;
    let distance = Infinity;
    for (const vessel of vessels) {
      if (vessel === selected) continue;
      vessel.bounds.copy(vessel.baseBounds).applyMatrix4(vessel.object.matrixWorld);
      if (!clockRay.ray.intersectBox(vessel.bounds, aiming)) continue;
      const depth = aiming.distanceToSquared(clockRay.ray.origin);
      if (depth >= distance) continue;
      closest = vessel;
      distance = depth;
    }
    return closest;
  }

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || !vessels.length) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointermove', event => {
    if (!gesture) {
      if (event.pointerType === 'mouse') canvas.classList.toggle('is-pointing', Boolean(pickAt(event)));
      return;
    }
    if (gesture.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.moved && Math.hypot(dx, dy) < 6) return;
    if (!gesture.moved && event.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) return;
    gesture.moved = true;
    canvas.classList.add('is-dragging');
    yaw = clamp(gesture.yaw - dx * .004, view === 'room' ? -.36 : -.42, .39);
    pitch = clamp(gesture.pitch + dy * .0024, -.24, .19);
    syncCamera();
  });

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => {
      if (!gesture || event.pointerId !== gesture.id) return;
      if (type === 'pointerup' && !gesture.moved && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 7) {
        const action = pickAt(event);
        if (action === 'brew') startNext();
        else if (action) selectVessel(action);
      }
      gesture = undefined;
      canvas.classList.remove('is-dragging');
    });
  }

  canvas.addEventListener('pointerleave', () => canvas.classList.remove('is-pointing'));
  canvas.addEventListener('keydown', event => {
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!direction) return;
    event.preventDefault();
    yaw = clamp(yaw + direction[0] * .12, -.38, .39);
    pitch = clamp(pitch + direction[1] * .08, -.23, .18);
    syncCamera();
  });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    cancelAnimationFrame(frame);
    loading.hidden = false;
    loading.textContent = 'The 3D view paused. Reload this page to return to the tea room.';
    picker.disabled = true;
    for (const button of views) button.disabled = true;
  });

  for (const button of views) button.addEventListener('click', () => setView(button.dataset.teaView));
  picker.addEventListener('change', () => selectVessel(vessels.find(vessel => vessel.id === picker.value)));
  marker.addEventListener('click', startNext);
  actionButton.addEventListener('click', startNext);
  resetButton.addEventListener('click', () => {
    if (brew.active) return;
    brew.reset();
    setView('table');
    needsShadow = true;
    requestFrame();
  });

  new ResizeObserver(fit).observe(canvas.parentElement);
  new IntersectionObserver(([entry]) => {
    incenseVisible = entry.isIntersecting;
    requestFrame();
  }, { threshold: .08 }).observe(canvas);
  compact.addEventListener('change', fit);
  reducedMotion.addEventListener('change', () => syncCamera(true));
  document.addEventListener('visibilitychange', requestFrame);
  fit();

  cabinet.group.updateMatrixWorld(true);
  for (const [index, vessel] of (await loadShelfVessels()).entries()) {
    const slot = cabinet.places[index];
    const pickup = cabinet.group.localToWorld(new THREE.Vector3(slot.x, slot.y + .006, slot.z));
    const shelfScale = .49 * Math.min(slot.width * .9 / vessel.width, slot.height * .82 / vessel.height, .91 / vessel.depth);
    const tableScale = Math.min(1.05 / vessel.width, .67 / vessel.height);
    const lids = [];
    vessel.object.traverse(mesh => {
      if (!mesh.isMesh || !mesh.visible) return;
      mesh.castShadow = mesh.receiveShadow = true;
      if (/^Lid(?:$|[_ .])/i.test(mesh.name)) lids.push(mesh);
    });

    const { spout, mouth } = VESSEL_RIMS[vessel.id];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tea-object';
    button.dataset.vessel = vessel.id;
    button.setAttribute('aria-label', `Bring ${vessel.name} to the tea table`);
    button.textContent = vessel.name;
    objectLinks.append(button);

    const record = {
      ...vessel, button, shelfScale, tableScale, pickup, lids,
      spout: anchor(vessel.model, spout, 'Spout opening'),
      mouth: anchor(vessel.model, mouth, 'Open mouth'),
      bounds: new THREE.Box3(),
      baseBounds: new THREE.Box3(
        new THREE.Vector3(-vessel.width * .55, -.018, -vessel.depth * .55),
        new THREE.Vector3(vessel.width * .55, vessel.height * 1.06, vessel.depth * .55)
      ),
    };
    button.addEventListener('click', () => selectVessel(record));
    button.addEventListener('focus', () => requestFrame());
    vessels.push(record);
    putVessel({ vessel: record, returning: false }, 0);
    scene.add(vessel.object);
  }

  brew = createTeaBrewMotion({
    scene, wares,
    reducedMotion: () => reducedMotion.matches,
    onChange: () => {
      updateControls();
      needsShadow = true;
      requestFrame();
    },
  });
  loading.hidden = true;
  page.classList.add('is-ready');
  for (const button of views) button.disabled = false;
  const returned = vessels.find(vessel => location.hash === '#' + vessel.id);
  if (returned) {
    setView('shelf');
    returned.button.focus({ preventScroll: true });
  }
  updateControls();
  needsShadow = true;
  requestFrame();
}

enterTeaRoom().catch(error => {
  console.error('The 3D tea room could not load.', error);
  loading.hidden = false;
  loading.textContent = 'The 3D tea room could not load. Visit the Gallery to browse the vessels.';
});
