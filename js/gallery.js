import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { createClayTexture, makeClayMaterial } from './gallery-clay.js?v=3';
import { VESSEL_DETAILS } from './gallery-details.js?v=2';
import { VESSEL_FOCUS } from './gallery-focus.js?v=1';
import { VESSEL_HOTSPOTS } from './gallery-hotspots.js?v=1';
import { createAnnotation } from './gallery-annotation.js?v=1';
import { SHELF_VESSELS as forms } from './shelf-vessels.js?v=1';

const find = selector => document.querySelector(selector);
const walk = find('.gallery-walk');
const stage = find('.gallery-stage');
const canvas = find('#gallery-view');
const viewer = find('.gallery-display');
const liveName = find('#form-name-text');
const detailTrigger = find('#open-vessel-detail');
const dialog = find('#vessel-detail');
const closeDetail = find('#close-vessel-detail');
const detailModel = find('#detail-model');
const detailModelStatus = find('#detail-model-status');
const detailInstructions = find('#detail-model-instructions');
const rotationButton = find('#detail-rotation');
const annotation = createAnnotation();
const status = find('#gallery-status');
const notes = [...document.querySelectorAll('.gallery-list li p')].map(p => p.textContent);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const { clamp, lerp } = THREE.MathUtils;
const formCount = forms.length;
const lastIndex = formCount - 1;
const physicalLaps = 3;
const wrapIndex = index => (index % formCount + formCount) % formCount;
const closestIndex = (index, around) => index + formCount * Math.round((around - index) / formCount);
const overviewPose = { yaw: 0, pitch: 0, zoom: 1, aimX: 0, aimY: 0 };
const radians = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

const route = new URLSearchParams(location.search);
const shelfVessel = route.get('view') === 'vessel' && route.get('from') === 'shelf'
  ? forms.findIndex(form => location.hash === '#' + form.id)
  : -1;

const colorStops = forms.map(form => form.room.map(hex => new THREE.Color(hex)));
const roomColor = new THREE.Color();
let view;
let position = 0;
let target = 0;
let active = -1;
let frameId = 0;
let lastTime = 0;
let sectionTop = 0;
let scrollLength = 1;
let scrollStep = 1;
let physicalIndex;
let readingCollection = location.hash === '#collection';
let lastRoomPosition = -1;
let drag;
let inspection;
let orbit;
let glideEnd;
let modelUnavailable = false;

function measure() {
  sectionTop = walk.getBoundingClientRect().top + window.scrollY;
  scrollLength = Math.max(1, walk.offsetHeight - stage.offsetHeight);
  scrollStep = scrollLength / (physicalLaps * formCount);
}

function selectForm(index) {
  if (index === active) return;
  active = index;
  const form = forms[index];
  find('#form-seal').textContent = form.seal;
  liveName.textContent = form.name;
  detailTrigger.setAttribute('aria-label', 'View details for ' + form.name);
  find('#form-note').textContent = notes[index];
  find('#form-position').textContent = `${String(index + 1).padStart(2,'0')} / ${String(forms.length).padStart(2,'0')}`;
}

function paintRoom(progress) {
  if (Math.abs(lastRoomPosition - progress) < .001 && progress !== target) return;
  lastRoomPosition = progress;
  const phase = wrapIndex(progress);
  const lower = Math.floor(phase);
  const upper = wrapIndex(lower + 1);
  ['--spot', '--wall', '--edge'].forEach((property, channel) => {
    roomColor.copy(colorStops[lower][channel]).lerp(colorStops[upper][channel], phase - lower);
    stage.style.setProperty(property, roomColor.getStyle());
  });
}

function animate(time) {
  frameId = 0;
  if (inspection) {
    animateInspection(time);
    return;
  }
  const dt = lastTime ? Math.min(time - lastTime, 40) : 16;
  lastTime = time;
  const direct = drag?.engaged;
  position = direct ? target : reduceMotion.matches ? Math.round(target) : lerp(position, target, 1 - Math.exp(-dt / 62));
  const moving = !direct && !reduceMotion.matches && Math.abs(position - target) > .001;
  if (!moving && !reduceMotion.matches) position = target;
  selectForm(wrapIndex(Math.round(position)));
  paintRoom(position);
  view?.draw(position);
  if (moving) requestFrame();
  else lastTime = 0;
}

function requestFrame() {
  if (!frameId) frameId = requestAnimationFrame(animate);
}

function readDetailScroll() {
  if (!inspection) return;
  const length = dialog.scrollHeight - dialog.clientHeight;
  const progress = length > 0 ? clamp(dialog.scrollTop / length, 0, 1) : 0;
  if (Math.abs(progress - inspection.targetProgress) > .004) {
    inspection.recenter = true;
    inspection.resumeAt = performance.now() + 350;
  }
  inspection.targetProgress = progress;
  requestFrame();
}

function updateRotationButton() {
  rotationButton.hidden = !view || reduceMotion.matches;
  rotationButton.textContent = inspection?.rotating ? 'Pause rotation' : 'Resume rotation';
}

function animateInspection(time) {
  const detail = inspection;
  const reduced = reduceMotion.matches;
  const dt = lastTime ? Math.min(time - lastTime, 40) : 16;
  lastTime = time;
  const ease = 1 - Math.exp(-dt / 108);
  detail.progress = reduced ? Math.round(detail.targetProgress * 2) / 2
    : lerp(detail.progress, detail.targetProgress, ease);
  const changing = !reduced && Math.abs(detail.progress - detail.targetProgress) > .001;
  if (!changing && !reduced) detail.progress = detail.targetProgress;

  if (detail.recenter && !orbit) {
    detail.manualYaw = reduced ? 0 : lerp(detail.manualYaw, 0, ease);
    detail.manualPitch = reduced ? 0 : lerp(detail.manualPitch, 0, ease);
    detail.idleYaw = reduced ? 0 : lerp(detail.idleYaw, 0, ease);
    detail.recenter = changing || Math.abs(detail.manualYaw) + Math.abs(detail.manualPitch) + Math.abs(detail.idleYaw) > .001;
  }
  const autoplay = Boolean(view) && detail.rotating && !reduced && !document.hidden && !orbit && !annotation.expanded;
  if (autoplay && time >= detail.resumeAt && !changing && !detail.recenter) {
    if (detail.progress < .025) {
      detail.idleYaw = radians(detail.idleYaw + dt * .00021);
    } else {
      detail.phaseClock += dt;
      detail.idleYaw = lerp(detail.idleYaw, Math.sin(detail.phaseClock / 1850) * .13, ease);
    }
  }

  const { form, look } = detail.focus;
  const from = detail.progress < .5 ? overviewPose : form;
  const to = detail.progress < .5 ? form : look;
  const segment = detail.progress * 2 - (detail.progress >= .5 ? 1 : 0);
  const blend = THREE.MathUtils.smoothstep(segment, 0, 1);
  const pose = detail.pose;
  for (const property of Object.keys(overviewPose)) pose[property] = lerp(from[property], to[property], blend);
  detail.yaw = detail.baseYaw + pose.yaw + detail.manualYaw + detail.idleYaw;
  detail.pitch = clamp(pose.pitch + detail.manualPitch, -.42, .42);

  if (changing || orbit || !autoplay || time - detail.lastDraw >= 30) {
    view?.draw(position, detail);
    detail.lastDraw = time;
  }
  if (!document.hidden && (changing || detail.recenter || autoplay)) requestFrame();
  else lastTime = 0;
}

function beginManualRotation() {
  const detail = inspection;
  detail.manualYaw = radians(detail.manualYaw + detail.idleYaw);
  detail.idleYaw = 0;
  detail.recenter = false;
  detail.resumeAt = performance.now() + 3400;
}

function scrollToSlot(slot) {
  const top = Math.round(sectionTop + slot * scrollStep);
  physicalIndex = (top - sectionTop) / scrollStep;
  window.scrollTo({ top, behavior: 'instant' });
}

function readScroll() {
  if (drag?.engaged || inspection) return;
  const offset = window.scrollY - sectionTop;
  if (offset < 0 || (readingCollection && offset > scrollLength + 1)) {
    physicalIndex = undefined;
    return;
  }
  readingCollection = false;

  const slot = offset / scrollStep;
  const next = physicalIndex === undefined
    ? closestIndex(wrapIndex(slot), target)
    : target + slot - physicalIndex;
  physicalIndex = slot;

  // Recenter the native scroll runway while the virtual row keeps moving
  // in the same direction. This occurs away from the eighth-to-first seam.
  const limit = formCount * .35;
  if (slot < limit || slot > physicalLaps * formCount - limit) {
    scrollToSlot(formCount + wrapIndex(slot));
  }

  if (Math.abs(next - target) < .000002) return;
  target = next;
  requestFrame();
}

function goTo(index) {
  measure();
  readingCollection = false;
  scrollToSlot(formCount + wrapIndex(index));
  target = index;
  requestFrame();
}

function showLinkedForm(snap = false) {
  if (location.hash === '#collection') {
    readingCollection = true;
    physicalIndex = undefined;
    return true;
  }
  const index = forms.findIndex(form => '#' + form.id === location.hash);
  if (index < 0) return false;
  const destination = closestIndex(index, target);
  if (snap) position = destination;
  goTo(destination);
  return true;
}

function showDetail(index, returnFocus = detailTrigger, returnToShelf = false) {
  if (inspection || index < 0 || index > lastIndex) return;
  const form = forms[index];
  const content = VESSEL_DETAILS[form.id];
  if (!content) return;
  clearTimeout(glideEnd);
  const baseYaw = form.angle ?? -.29;
  inspection = {
    index, baseYaw, yaw: baseYaw, pitch: 0, returnFocus, canvasMoved: Boolean(view),
    galleryIndex: target, reframeGallery: false,
    shelfReturn: returnToShelf ? './shelf.html#' + form.id : null,
    focus: VESSEL_FOCUS[form.id], hotspots: VESSEL_HOTSPOTS[form.id], pose: { ...overviewPose },
    progress: 0, targetProgress: 0, manualYaw: 0, manualPitch: 0, idleYaw: 0,
    rotating: !reduceMotion.matches, resumeAt: performance.now() + 260,
    phaseClock: 0, lastDraw: -Infinity, recenter: false,
  };
  find('#detail-name').textContent = form.name;
  find('#detail-seal').textContent = form.seal;
  find('#detail-context').textContent = content.context;
  find('#detail-form-title').textContent = inspection.focus.title;
  find('#detail-form').textContent = content.form;
  find('#detail-look').textContent = content.look;
  for (const [level, name] of ['--spot', '--wall', '--edge'].entries()) {
    dialog.style.setProperty(name, form.room[level]);
  }
  detailModelStatus.hidden = Boolean(view);
  detailInstructions.hidden = !view;
  detailModelStatus.textContent = modelUnavailable ? 'The 3D view is unavailable.' : 'Preparing the 3D model…';
  closeDetail.textContent = returnToShelf ? 'Back to shelf' : 'Close';
  dialog.showModal();
  if (inspection.canvasMoved) {
    detailModel.append(canvas);
    view.resize(inspection);
  }
  dialog.scrollTop = 0;
  annotation.hide();
  lastTime = 0;
  updateRotationButton();
  closeDetail.focus({ preventScroll: true });
  requestFrame();
}

dialog.addEventListener('close', () => {
  const previousInspection = inspection;
  if (!previousInspection) return;
  inspection = undefined;
  annotation.hide();
  orbit = undefined;
  lastTime = 0;
  canvas.classList.remove('is-dragging');
  if (previousInspection.canvasMoved) viewer.prepend(canvas);
  if (previousInspection.shelfReturn) {
    location.replace(previousInspection.shelfReturn);
    return;
  }
  if (previousInspection.reframeGallery) goTo(previousInspection.galleryIndex);
  view?.resize();
  readScroll();
  previousInspection.returnFocus.focus({ preventScroll: true });
  requestFrame();
});

closeDetail.addEventListener('click', () => dialog.close());
dialog.addEventListener('scroll', readDetailScroll, { passive: true });
rotationButton.addEventListener('click', () => {
  if (!inspection) return;
  inspection.rotating = !inspection.rotating;
  inspection.resumeAt = 0;
  updateRotationButton();
  requestFrame();
});
annotation.toggle.addEventListener('click', () => {
  if (!inspection) return;
  const expanded = !annotation.expanded;
  annotation.expand(expanded);
  if (!expanded) inspection.resumeAt = performance.now() + 500;
  requestFrame();
});
detailTrigger.addEventListener('click', () => showDetail(active));

detailModel.addEventListener('keydown', event => {
  if (!inspection || !view) return;
  const arrows = { ArrowLeft: [-.13, 0], ArrowRight: [.13, 0], ArrowUp: [0, -.09], ArrowDown: [0, .09] };
  const step = arrows[event.key];
  if (!step || event.altKey || event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  beginManualRotation();
  inspection.manualYaw = radians(inspection.manualYaw + step[0]);
  inspection.manualPitch = clamp(inspection.manualPitch + step[1], -.40, .40);
  requestFrame();
});

function makeShadow() {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 96;
  const context = surface.getContext('2d');
  const shadow = context.createRadialGradient(48, 48, 1, 48, 48, 48);
  shadow.addColorStop(0, '#080505d8');
  shadow.addColorStop(.25, '#090507a0');
  shadow.addColorStop(.58, '#0b060849');
  shadow.addColorStop(.85, '#0b060815');
  shadow.addColorStop(1, '#0b060800');
  context.fillStyle = shadow;
  context.fillRect(0, 0, 96, 96);
  return new THREE.CanvasTexture(surface);
}

function makeStudioEnvironment(renderer) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color().setRGB(.038, .028, .024);
  const softboxes = [
    { position: [-2.4, 4.3, 4.6], size: [3.5, 4.5], color: 0xfff3e8, radiance: 6.2 },
    { position: [4.4, 2.6, 2.3], size: [2.8, 4.8], color: 0xecedf4, radiance: 1.1 },
    { position: [2.2, 3.25, -4.5], size: [1.7, 4.0], color: 0xffe6d4, radiance: 2.9 },
  ];
  for (const { position, size, color, radiance } of softboxes) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(radiance),
      toneMapped: false,
    }));
    panel.position.set(...position);
    panel.lookAt(0, .7, 0);
    studio.add(panel);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(studio, .025, .1, 30);
  pmrem.dispose();
  for (const panel of studio.children) {
    panel.geometry.dispose();
    panel.material.dispose();
  }
  return environment;
}

async function createView() {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();

  const environment = makeStudioEnvironment(renderer);
  scene.environment = environment.texture;
  scene.environmentIntensity = .75;

  const key = new THREE.DirectionalLight(0xfff3e9, 1.95);
  key.position.set(-4.2, 5.9, 4.8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -2.9, right: 2.9, top: 2.75, bottom: -2.25, near: 1, far: 14 });
  key.shadow.bias = -.00038;
  key.shadow.normalBias = .010;
  key.shadow.radius = 3;
  key.shadow.intensity = .76;
  const rim = new THREE.DirectionalLight(0xffe6d4, 1.08);
  rim.position.set(3, 4, -5);
  const fill = new THREE.HemisphereLight(0xe8e9f6, 0x8e615d, .38);
  scene.add(key, rim, fill);

  const shadowTexture = makeShadow();
  const shadowGeometry = new THREE.PlaneGeometry(1, 1);
  const clayTexture = createClayTexture();
  const loader = new GLTFLoader();
  const assets = await Promise.all(forms.map(form => loader.loadAsync('./assets/gallery/' + form.id + '.glb?v=2')));
  const display = forms.map((form, index) => {
    const xishi = form.id === 'xi-shi';
    const object = assets[index].scene;
    const material = makeClayMaterial(form.clay, clayTexture, xishi ? 18 : 1, {
      ...form.finish,
      ambientOcclusion: true,
    });
    if (xishi) object.scale.setScalar(18);
    object.traverse(node => {
      if (!node.isMesh) return;
      node.visible = !xishi || node.name === 'FinishedBody' || node.name === 'Lid';
      if (node.visible) node.material = material;
    });
    const bounds = new THREE.Box3().setFromObject(object);
    object.position.x -= (bounds.min.x + bounds.max.x) / 2;
    const pivotHeight = (bounds.max.y - bounds.min.y) / 2;
    object.position.y -= bounds.min.y + pivotHeight;
    const stand = new THREE.Group();
    const turntable = new THREE.Group();
    turntable.position.y = pivotHeight;
    turntable.rotation.y = form.angle ?? -.29;
    turntable.add(object);
    stand.add(turntable);
    const shadow = new THREE.Mesh(shadowGeometry, new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -.016;
    shadow.scale.set(2.95, 1.85, 1);
    stand.add(shadow);
    scene.add(stand);
    return { stand, turntable, material, color: new THREE.Color(form.clay), shadow, object, angle: form.angle ?? -.29 };
  });

  let worldWidth = 0;
  let spacing = 0;
  let eyeLevel = .78;
  let viewWidth = 0;
  let viewHeight = 0;

  function resize(detail) {
    const { width, height } = canvas.getBoundingClientRect();
    if (width < 1 || height < 1) return;
    viewWidth = width;
    viewHeight = height;
    renderer.setPixelRatio(Math.min(devicePixelRatio, width <= 700 ? 1.4 : 1.65));
    renderer.setSize(width, height, false);
    const aspect = width / height;
    eyeLevel = detail ? .82 : width <= 700 && height > 320 ? 1.12 : .78;
    const worldHeight = detail ? Math.max(2.56, 3.58 / aspect) : Math.max(2.56, 3.86 / aspect);
    worldWidth = worldHeight * aspect;
    spacing = clamp(worldWidth * .35, 2.86, 4.1);
    camera.left = -worldWidth / 2;
    camera.right = worldWidth / 2;
    camera.top = worldHeight / 2;
    camera.bottom = -worldHeight / 2;
    camera.near = .1;
    camera.far = 40;
    camera.updateProjectionMatrix();
  }

  function draw(progress, detail) {
    if (!worldWidth) return;
    const aimX = detail?.pose.aimX ?? 0;
    const aimY = eyeLevel + (detail?.pose.aimY ?? 0);
    camera.position.set(aimX, aimY + (detail ? 2.18 : 1.82), 9);
    camera.lookAt(aimX, aimY, 0);
    camera.zoom = detail?.pose.zoom ?? 1;
    camera.updateProjectionMatrix();
    display.forEach(({ stand, turntable, material, color, shadow, object, angle }, index) => {
      const offset = detail ? 0 : closestIndex(index, progress) - progress;
      const distance = Math.abs(offset);
      const focus = 1 - clamp(distance, 0, 1);
      stand.visible = detail ? index === detail.index
        : distance < formCount / 2 - .28 && distance * spacing < worldWidth / 2 + 1.7;
      if (!stand.visible) return;
      // Adjacent pieces recede and dim as the next vessel enters the light.
      stand.position.set(offset * spacing, .024 * (1 - focus), -.8 * (1 - focus));
      turntable.rotation.set(detail?.pitch ?? 0, detail?.yaw ?? angle, 0, 'YXZ');
      object.traverse(node => { if (node.isMesh) node.castShadow = node.receiveShadow = focus > .28; });
      stand.scale.setScalar(lerp(.70, 1, focus));
      material.color.copy(color).multiplyScalar(lerp(.42, 1, focus));
      shadow.visible = !detail;
      shadow.material.opacity = lerp(.44, .95, focus);
    });
    renderer.render(scene, camera);
    if (detail) updateAnnotation(detail);
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const anchor = new THREE.Vector3();
  const projected = new THREE.Vector3();
  let lastProbe;

  function updateAnnotation(detail) {
    const phase = detail.progress >= .74 ? 'look' : detail.progress >= .28 ? 'form' : '';
    const info = detail.hotspots?.[phase];
    if (!info) {
      annotation.hide();
      lastProbe = undefined;
      return;
    }
    const { object } = display[detail.index];
    anchor.fromArray(info.point).divideScalar(object.scale.x);
    object.localToWorld(anchor);
    projected.copy(anchor).project(camera);
    if (Math.abs(projected.x) > .97 || Math.abs(projected.y) > .96 || Math.abs(projected.z) > 1) {
      annotation.hide();
      return;
    }
    // A landmark on the far side should pass behind the clay, not appear through it.
    const now = performance.now();
    if (lastProbe?.detail !== detail || lastProbe.info !== info ||
        ((!orbit || now - lastProbe.time > 75) && (Math.abs(lastProbe.yaw - detail.yaw) > .075 ||
          Math.abs(lastProbe.pitch - detail.pitch) > .075))) {
      pointer.set(projected.x, projected.y);
      raycaster.setFromCamera(pointer, camera);
      const depth = anchor.clone().sub(raycaster.ray.origin).dot(raycaster.ray.direction);
      let covered = false;
      object.traverseVisible(mesh => {
        if (!mesh.isMesh || covered) return;
        const hit = raycaster.intersectObject(mesh, false)[0];
        covered = Boolean(hit) && hit.distance < depth - .075;
      });
      lastProbe = { detail, info, yaw: detail.yaw, pitch: detail.pitch, covered, time: now };
    }
    if (lastProbe.covered) {
      annotation.hide();
      return;
    }
    annotation.place(info, (projected.x + 1) * viewWidth / 2, (1 - projected.y) * viewHeight / 2, viewWidth, viewHeight);
  }

  function vesselAt(clientX, clientY) {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return -1;
    pointer.set((clientX - left) * 2 / width - 1, 1 - (clientY - top) * 2 / height);
    if (Math.abs(pointer.x) > 1 || Math.abs(pointer.y) > 1) return -1;
    raycaster.setFromCamera(pointer, camera);
    let hitIndex = -1;
    let nearest = Infinity;
    for (const [index, item] of display.entries()) {
      if (!item.stand.visible) continue;
      item.object.traverseVisible(mesh => {
        if (!mesh.isMesh) return;
        const hits = raycaster.intersectObject(mesh, false);
        if (hits.length && hits[0].distance < nearest) {
          nearest = hits[0].distance;
          hitIndex = index;
        }
      });
    }
    return hitIndex;
  }

  resize();
  return {
    draw,
    resize,
    vesselAt,
    get pixelsPerVessel() {
      return worldWidth ? spacing / worldWidth * canvas.clientWidth : 0;
    },
  };
}

viewer.addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    event.preventDefault();
    showDetail(active, viewer);
    return;
  }
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || event.altKey || event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  const index = {
    ArrowLeft: Math.round(target) - 1,
    ArrowRight: Math.round(target) + 1,
    Home: closestIndex(0, target),
    End: closestIndex(lastIndex, target),
  }[event.key];
  goTo(index);
});

const collection = find('#collection');
for (const link of document.querySelectorAll('a[href="#collection"]')) {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    readingCollection = true;
  });
}
collection.addEventListener('focusin', () => { readingCollection = true; });
collection.addEventListener('click', event => {
  const link = event.target.closest('[data-vessel]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  history.replaceState(null, '', link.hash);
  goTo(closestIndex(Number(link.dataset.vessel), target));
  viewer.focus({ preventScroll: true });
});

canvas.addEventListener('pointerdown', event => {
  if (!view || !event.isPrimary || event.button !== 0) return;
  clearTimeout(glideEnd);
  if (inspection) {
    beginManualRotation();
    orbit = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, yaw: inspection.manualYaw, pitch: inspection.manualPitch };
    canvas.classList.add('is-dragging');
    canvas.setPointerCapture(event.pointerId);
    return;
  }
  const pixelsPerVessel = view.pixelsPerVessel;
  if (!pixelsPerVessel || drag) return;
  drag = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    pixelsPerVessel,
    startIndex: position,
    engaged: false,
  };
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener('pointermove', event => {
  if (inspection && orbit?.pointerId === event.pointerId) {
    inspection.manualYaw = radians(orbit.yaw + (event.clientX - orbit.x) * .009);
    if (event.pointerType !== 'touch') {
      inspection.manualPitch = clamp(orbit.pitch + (event.clientY - orbit.y) * .005, -.40, .40);
    }
    requestFrame();
    return;
  }
  if (!drag || event.pointerId !== drag.pointerId) return;
  const horizontal = event.clientX - drag.x;
  const vertical = event.clientY - drag.y;
  if (!drag.engaged) {
    if (Math.abs(horizontal) < 8 || Math.abs(horizontal) <= Math.abs(vertical)) return;
    drag.startIndex = position;
    drag.previousTarget = target;
    drag.engaged = true;
    canvas.classList.add('is-dragging');
  }
  target = drag.startIndex - horizontal / drag.pixelsPerVessel;
  requestFrame();
});

function endDrag(event) {
  if (orbit?.pointerId === event.pointerId) {
    orbit = undefined;
    if (inspection) inspection.resumeAt = performance.now() + 2600;
    canvas.classList.remove('is-dragging');
    requestFrame();
    return;
  }
  if (!drag || event.pointerId !== drag.pointerId) return;
  const gesture = drag;
  drag = undefined;
  canvas.classList.remove('is-dragging');
  if (!gesture.engaged) {
    const travel = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
    if (event.type === 'pointerup' && travel < 8) {
      const index = view.vesselAt(event.clientX, event.clientY);
      if (index >= 0) showDetail(index, viewer);
    }
    return;
  }
  if (event.type !== 'pointerup') {
    target = gesture.previousTarget;
    readScroll();
    requestFrame();
    return;
  }
  const horizontal = event.clientX - gesture.x;
  const start = Math.round(gesture.startIndex);
  const projected = gesture.startIndex - horizontal / gesture.pixelsPerVessel;
  let destination = Math.round(projected);
  const swipeThreshold = Math.min(48, gesture.pixelsPerVessel * .17);
  if (destination === start && Math.abs(horizontal) >= swipeThreshold) {
    destination = start - Math.sign(horizontal);
  }
  // Sync the scroll position with the drag, then let the row ease to its slot.
  goTo(destination);
}

for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, endDrag);
}

canvas.addEventListener('wheel', event => {
  const spacing = view?.pixelsPerVessel;
  if (inspection || !spacing || drag?.engaged || event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
  event.preventDefault();
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientWidth : 1;
  goTo(target + event.deltaX * unit / spacing);
  clearTimeout(glideEnd);
  glideEnd = setTimeout(() => {
    if (drag?.engaged) return;
    goTo(Math.round(target));
  }, 150);
}, { passive: false });

addEventListener('scroll', readScroll, { passive: true });
addEventListener('resize', () => {
  const oldLength = scrollLength;
  measure();
  if (oldLength !== scrollLength) {
    if (inspection) inspection.reframeGallery = true;
    else if (physicalIndex !== undefined) goTo(target);
  }
  view?.resize(inspection);
  if (inspection) readDetailScroll();
  else readScroll();
  requestFrame();
});
addEventListener('hashchange', () => showLinkedForm());
addEventListener('pageshow', () => requestAnimationFrame(() => {
  if (!showLinkedForm(true)) readScroll();
}));
reduceMotion.addEventListener('change', () => {
  if (inspection) {
    inspection.rotating = !reduceMotion.matches;
    updateRotationButton();
  }
  requestFrame();
});
document.addEventListener('visibilitychange', requestFrame);
measure();
if (!showLinkedForm(true)) {
  readScroll();
  position = target;
}
selectForm(wrapIndex(Math.round(position)));
requestFrame();

try {
  view = await createView();
  status.hidden = true;
  if (inspection && !inspection.canvasMoved) {
    inspection.canvasMoved = true;
    detailModel.append(canvas);
    detailModelStatus.hidden = true;
    detailInstructions.hidden = false;
    updateRotationButton();
    view.resize(inspection);
  }
  requestFrame();
} catch (error) {
  console.error('Gallery models failed to load.', error);
  modelUnavailable = true;
  if (inspection) detailModelStatus.textContent = 'The 3D view is unavailable.';
  status.textContent = 'The 3D view couldn’t load. The collection list is still available.';
}
if (shelfVessel >= 0) showDetail(shelfVessel, detailTrigger, true);
