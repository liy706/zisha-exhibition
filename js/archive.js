import { ARCHIVE_IMAGES } from './archive-images.js?v=3';
import { ARCHIVE_MOTION } from './archive-motion.js?v=2';
import { setupArchiveFocus } from './archive-focus.js?v=1';

const field = document.getElementById('archive-field');
const plane = document.getElementById('archive-plane');
const reset = document.getElementById('archive-reset');
const room = document.querySelector('.archive-room');
const focus = setupArchiveFocus();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(any-pointer: fine)');
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const arrows = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [1, 0], ArrowRight: [-1, 0] };

const sources = [...ARCHIVE_IMAGES, ...ARCHIVE_MOTION];
const columns = Math.ceil(sources.length / 3);
const rows = Math.ceil(sources.length / columns);
const highlights = new Map([
  ['print-36-01', 0], ['xi-shi-film', 1], ['print-26-01', 2],
  ['print-13-01', columns], ['print-35-01', columns + 1], ['print-38-01', columns + 2],
  ['print-27-01', columns * 2], ['print-42-01', columns * 2 + 1], ['print-30-01', columns * 2 + 2],
]);
const gallery = new Array(sources.length);
const remainder = [];
for (const item of sources) {
  const cell = highlights.get(item.id);
  if (cell !== undefined && cell < gallery.length && !gallery[cell]) gallery[cell] = item;
  else remainder.push(item);
}
let following = 0;
for (let cell = 0; cell < gallery.length; cell++) {
  if (!gallery[cell]) gallery[cell] = remainder[following++];
}

function makeTile(item, index) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'archive-tile';
  button.dataset.index = index;
  button.dataset.mediaId = item.id;
  const label = item.title || item.alt || 'Zisha photograph';
  button.setAttribute('aria-label', item.page ? label + ' · Book page ' + item.page : label);
  button.setAttribute('aria-haspopup', 'dialog');

  const image = document.createElement('img');
  image.alt = '';
  image.decoding = 'async';
  image.draggable = false;
  button.append(image);
  if (item.kind === 'video') {
    const mark = document.createElement('span');
    mark.className = 'archive-tile-mark';
    mark.textContent = 'Play';
    mark.setAttribute('aria-hidden', 'true');
    button.classList.add('is-video');
    button.append(mark);
  }
  return { item, button, image, left: 0, top: 0, width: 0, height: 0 };
}

const tiles = gallery.map(makeTile);
plane.replaceChildren(...tiles.map(tile => tile.button));
const cursor = document.createElement('span');
cursor.className = 'archive-cursor';
cursor.setAttribute('aria-hidden', 'true');
room.append(cursor);
const light = document.createElement('span');
light.className = 'archive-light';
light.setAttribute('aria-hidden', 'true');
room.prepend(light);

let layout;
let bounds;
let x = 0;
let y = 0;
let targetX = 0;
let targetY = 0;
let gesture;
let drift;
let frame = 0;
let lastFrame;
let ignoreClick = false;

function setTarget(left, top) {
  targetX = clamp(left, bounds.left, bounds.right);
  targetY = clamp(top, bounds.top, bounds.bottom);
}

function resistEdge(position, min, max) {
  const edge = clamp(position, min, max);
  const travel = position - edge;
  return edge + travel * .43 / (1 + Math.abs(travel) / 115);
}

function paint() {
  const { width, height, stepX, stepY } = layout;
  plane.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)';
  if (!reducedMotion.matches) {
    const lightX = Math.sin(x / stepX * .52) * 11;
    const lightY = Math.sin(y / stepY * .65) * 8;
    light.style.transform = 'translate3d(' + lightX.toFixed(2) + '%,' + lightY.toFixed(2) + '%,0)';
  }
  for (const tile of tiles) {
    if (tile.image.hasAttribute('src')) continue;
    const left = tile.left + x;
    const top = tile.top + y;
    const margin = 180;
    if (left > width + margin || left + tile.width < -margin ||
        top > height + margin || top + tile.height < -margin) continue;
    tile.image.src = tile.item.poster || tile.item.src;
  }
}

function startPosition() {
  setTarget(0, layout.compact ? 0 : 22);
  x = targetX;
  y = targetY;
}

const stagger = [-.12, .13, .19, -.16, .03, .17, -.10, .07];
const sizes = [.63, .57, .67, .53, .70, .61, .54, .66];

function resize() {
  const width = field.clientWidth;
  const height = field.clientHeight;
  if (!width || !height) return;
  const compact = width < 700;
  const stepX = compact ? clamp(width * .58, 162, 320) : clamp(width * .32, 285, 470);
  const stepY = compact ? Math.max(72, (height - 152) / rows) : clamp(height * .40, 195, 357);
  const gapX = compact ? 24 : clamp(width * .03, 36, 54);
  const gapY = compact ? 22 : clamp(height * .055, 32, 54);
  const previousLayout = layout;
  layout = { width, height, compact, stepX, stepY };

  let right = 0;
  let bottom = 0;
  for (const [index, tile] of tiles.entries()) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const ratio = tile.item.width / tile.item.height;
    const widthLimit = stepX * sizes[(index + row * 3) % sizes.length];
    const heightLimit = Math.min(stepY * .73, stepY - gapY);
    tile.width = Math.min(widthLimit, stepX - gapX, heightLimit * ratio);
    tile.height = tile.width / ratio;
    // Keep the stagger inside each cell so adjacent images always retain a gutter.
    const cellLeft = column * stepX;
    const cellTop = row * stepY + (compact ? 68 : 22);
    const horizontal = stagger[(index * 3 + row) % stagger.length] * .46;
    const vertical = stagger[(column + row * 3) % stagger.length] * (compact ? .63 : 1);
    const left = cellLeft + (.5 + horizontal) * stepX - tile.width / 2;
    const top = cellTop + (.5 + vertical) * stepY - tile.height / 2;
    tile.left = clamp(left, cellLeft + gapX / 2, cellLeft + stepX - gapX / 2 - tile.width);
    tile.top = clamp(index === 0 && !compact ? Math.max(75, top) : top,
      cellTop + gapY / 2, cellTop + stepY - gapY / 2 - tile.height);
    right = Math.max(right, tile.left + tile.width);
    bottom = Math.max(bottom, tile.top + tile.height);
    Object.assign(tile.button.style, {
      left: tile.left + 'px', top: tile.top + 'px', width: tile.width + 'px', height: tile.height + 'px',
    });
  }

  bounds = {
    left: Math.min(0, width - right - Math.min(100, width * .13)),
    right: Math.min(48, width * .08),
    top: compact ? 0 : Math.min(0, height - bottom - 74),
    bottom: compact ? 0 : 34,
  };
  halt();
  if (previousLayout && compact === previousLayout.compact) {
    const previousCenterX = (previousLayout.width / 2 - x) / previousLayout.stepX;
    const previousCenterY = (previousLayout.height / 2 - y) / previousLayout.stepY;
    setTarget(width / 2 - previousCenterX * stepX, height / 2 - previousCenterY * stepY);
    x = targetX;
    y = targetY;
  } else {
    startPosition();
  }
  paint();
}

function halt() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  lastFrame = undefined;
  drift = undefined;
  targetX = x;
  targetY = y;
}

function tick(now) {
  frame = 0;
  const elapsed = lastFrame === undefined ? 16 : clamp(now - lastFrame, 1, 40);
  lastFrame = now;
  if (drift) {
    const friction = Math.exp(-elapsed / 155);
    const nextX = targetX + drift.x * 155 * (1 - friction);
    const nextY = targetY + drift.y * 155 * (1 - friction);
    setTarget(nextX, nextY);
    drift.x = targetX === nextX ? drift.x * friction : 0;
    drift.y = targetY === nextY ? drift.y * friction : 0;
    if (Math.hypot(drift.x, drift.y) < .022) drift = undefined;
  }
  const follow = reducedMotion.matches ? 1 : 1 - Math.exp(-elapsed / (gesture?.moved ? 102 : 128));
  x += (targetX - x) * follow;
  y += (targetY - y) * follow;
  if (!drift && Math.hypot(targetX - x, targetY - y) < .3) {
    x = targetX;
    y = targetY;
    lastFrame = undefined;
  } else {
    frame = requestAnimationFrame(tick);
  }
  paint();
}

function requestMotion() {
  if (!frame) frame = requestAnimationFrame(tick);
}

function positionCursor(event) {
  if (!finePointer.matches || event.pointerType !== 'mouse') return;
  const tile = event.target.closest('.archive-tile');
  cursor.dataset.mode = tile?.classList.contains('is-video') ? 'play' : tile ? 'inspect' : 'browse';
  cursor.style.transform = 'translate3d(' + event.clientX + 'px,' + event.clientY + 'px,0) translate(-50%,-50%)';
  field.classList.add('has-pointer');
}

field.addEventListener('pointerleave', () => field.classList.remove('has-pointer'));
field.addEventListener('pointerdown', event => {
  if (!layout || focus.isOpen() || !event.isPrimary || event.button !== 0) return;
  halt();
  ignoreClick = false;
  gesture = {
    pointer: event.pointerId,
    startX: event.clientX, startY: event.clientY,
    left: x, top: y, lastTime: event.timeStamp, lastX: x, lastY: y,
    vx: 0, vy: 0, moved: false,
  };
});

field.addEventListener('pointermove', event => {
  positionCursor(event);
  if (!gesture || event.pointerId !== gesture.pointer) return;
  const distanceX = event.clientX - gesture.startX;
  const verticalTravel = event.clientY - gesture.startY;
  const distanceY = layout.compact ? 0 : verticalTravel;
  if (!gesture.moved && Math.hypot(distanceX, verticalTravel) < 6) return;
  if (!gesture.moved) {
    gesture.moved = ignoreClick = true;
    field.classList.add('is-dragging');
    field.setPointerCapture(event.pointerId);
  }

  const gain = layout.compact ? 1.08 : clamp(layout.height / 670, .94, 1.19);
  const aimX = gesture.left + distanceX * gain;
  const aimY = gesture.top + distanceY * gain;
  if (reducedMotion.matches) {
    setTarget(aimX, aimY);
  } else {
    targetX = resistEdge(aimX, bounds.left, bounds.right);
    targetY = layout.compact ? 0 : resistEdge(aimY, bounds.top, bounds.bottom);
  }
  const elapsed = Math.max(8, event.timeStamp - gesture.lastTime);
  const response = 1 - Math.exp(-elapsed / 42);
  gesture.vx += (clamp((targetX - gesture.lastX) / elapsed, -1.9, 1.9) - gesture.vx) * response;
  gesture.vy += (clamp((targetY - gesture.lastY) / elapsed, -1.9, 1.9) - gesture.vy) * response;
  gesture.lastTime = event.timeStamp;
  gesture.lastX = targetX;
  gesture.lastY = targetY;
  requestMotion();
});

function finishDrag(event) {
  if (!gesture || event.pointerId !== gesture.pointer) return;
  const elapsed = Math.max(0, event.timeStamp - gesture.lastTime);
  const isOverX = targetX < bounds.left || targetX > bounds.right;
  const isOverY = targetY < bounds.top || targetY > bounds.bottom;
  setTarget(targetX, targetY);
  if (event.type === 'pointerup' && gesture.moved && !reducedMotion.matches && elapsed < 115) {
    const release = Math.exp(-elapsed / 68) * .76;
    drift = { x: isOverX ? 0 : gesture.vx * release, y: isOverY ? 0 : gesture.vy * release };
  }
  if (gesture.moved || isOverX || isOverY) requestMotion();
  gesture = undefined;
  field.classList.remove('is-dragging');
}

window.addEventListener('pointerup', finishDrag);
window.addEventListener('pointercancel', finishDrag);
field.addEventListener('lostpointercapture', event => {
  if (event.target === field) finishDrag(event);
});

field.addEventListener('wheel', event => {
  if (!layout || focus.isOpen() || event.ctrlKey) return;
  const unit = event.deltaMode === 1 ? 15 : event.deltaMode === 2 ? layout.height : 1;
  const left = layout.compact ? (event.deltaX || event.deltaY) : event.deltaX;
  const top = layout.compact ? 0 : event.deltaY;
  event.preventDefault();
  drift = undefined;
  setTarget(targetX - left * unit, targetY - top * unit);
  requestMotion();
}, { passive: false });

field.addEventListener('keydown', event => {
  const direction = arrows[event.key];
  if (!direction || !layout || event.altKey || event.ctrlKey || event.metaKey || focus.isOpen()) return;
  event.preventDefault();
  drift = undefined;
  const { width, height, compact } = layout;
  setTarget(targetX + direction[0] * width * .39, targetY + (compact ? 0 : direction[1]) * height * .28);
  requestMotion();
});

field.addEventListener('focusin', event => {
  const button = event.target.closest('.archive-tile');
  if (!button || !button.matches(':focus-visible') || !layout || focus.isOpen() || gesture) return;
  const tile = tiles[Number(button.dataset.index)];
  const { width, height } = layout;
  const left = tile.left + x;
  const top = tile.top + y;
  if (left < 4 || top < 4 || left + tile.width > width - 4 || top + tile.height > height - 4) {
    halt();
    setTarget((width - tile.width) / 2 - tile.left, (height - tile.height) / 2 - tile.top);
    x = targetX;
    y = targetY;
    paint();
  }
});

reset.addEventListener('click', () => {
  if (!layout || focus.isOpen()) return;
  halt();
  setTarget(0, layout.compact ? 0 : 22);
  requestMotion();
});

plane.addEventListener('click', event => {
  const button = event.target.closest('.archive-tile');
  if (!button || (ignoreClick && event.detail > 0) || focus.isOpen()) return;
  halt();
  field.classList.remove('has-pointer');
  focus.open(tiles[Number(button.dataset.index)].item, button);
});

resize();
new ResizeObserver(resize).observe(field);
