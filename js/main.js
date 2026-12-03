import { createLiveStory } from './live-story.js?v=18';
import { createEditorialMotion } from './editorial-motion.js?v=15';
import { FIRING_START, FINISHED_START, STAGES, stageAt } from './stages.js?v=15';

const find = selector => document.querySelector(selector);
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const hero = find('#exhibition');
const heroModel = find('#hero-model');
const heroGuide = find('#hero-model-guide');
const process = find('#opening');
const processModel = process.querySelector('.model-area');
const canvas = find('#view');
const status = find('#load-status');
const copyBody = find('#body');
const copySeal = find('#seal');
const hint = find('#hint');
const inspectTools = find('#inspect-tools');
const { gsap, ScrollTrigger } = window;
const editorial = createEditorialMotion({ reduced: () => motion.matches });
const scrollStops = [0, .60, .913, 1];
const storyStops = [0, FIRING_START, FINISHED_START, 1];
const inspectStart = .97;

let scene;
let framing;
let trigger;
let scrollTween;
let drag;
let progress = motion.matches ? 1 : 0;
let target = progress;
let lastDraw = -1;
let lastFrame = 0;
let frameId = 0;
let currentId = '';
let revealed = false;
let resizePending = false;
let contextLost = false;

function mapProgress(value, from, to) {
  const stop = from.findIndex((edge, index) => index > 0 && value <= edge);
  const end = stop > 0 ? stop : from.length - 1;
  const start = end - 1;
  const fraction = (value - from[start]) / (from[end] - from[start]);
  return to[start] + (to[end] - to[start]) * fraction;
}

function showStage(value) {
  const stage = stageAt(value);
  if (stage.id !== currentId) {
    currentId = stage.id;
    copyBody.textContent = stage.body;
    copySeal.textContent = stage.seal;
    editorial.setStage(stage);
  }
  editorial.update(value);
  hint.classList.toggle('is-hidden', value > .035);
  inspectTools.hidden = value < inspectStart;
  if (framing !== 'hero') canvas.classList.toggle('is-inspectable', value >= inspectStart);
}

function nearHero() {
  return hero.getBoundingClientRect().bottom > Math.min(180, innerHeight * .26);
}

function updateHeroControls(isLive) {
  heroModel.classList.toggle('is-live', isLive);
  if (isLive) {
    heroModel.tabIndex = 0;
    heroModel.setAttribute('role', 'group');
    heroModel.setAttribute('aria-label', 'Interactive Xi Shi teapot');
    heroModel.setAttribute('aria-describedby', heroGuide.id);
  } else {
    heroModel.removeAttribute('tabindex');
    heroModel.removeAttribute('role');
    heroModel.removeAttribute('aria-label');
    heroModel.removeAttribute('aria-describedby');
  }
}

function setFraming(next) {
  framing = next;
  const isHero = framing === 'hero';
  const host = isHero ? heroModel : processModel;
  if (canvas.parentElement !== host) host.append(canvas);
  if (!isHero) {
    progress = target;
    showStage(progress);
    if (revealed) editorial.intro();
    lastDraw = progress;
  } else {
    canvas.classList.add('is-inspectable');
  }
  scene.setFraming(framing, isHero ? 1 : progress);
  updateHeroControls(isHero);
  resizePending = false;
}

function drawFrame(now) {
  frameId = 0;
  if (!scene || document.hidden || contextLost) return;
  const elapsed = lastFrame ? Math.min((now - lastFrame) / 1000, .05) : .016;
  lastFrame = 0;

  const nextFraming = nearHero() ? 'hero' : 'process';
  if (framing !== nextFraming && !drag) setFraming(nextFraming);
  if (resizePending) {
    resizePending = false;
    scene.resize();
  }
  if (framing === 'hero' || drag) return;

  const bounds = process.getBoundingClientRect();
  if (bounds.bottom <= 0 || bounds.top >= innerHeight) return;
  progress = motion.matches ? target : progress + (target - progress) * (1 - Math.exp(-14 * elapsed));
  if (Math.abs(progress - target) < .00005) progress = target;
  if (progress !== lastDraw) {
    scene.update(progress);
    showStage(progress);
    lastDraw = progress;
  }
  if (progress !== target) {
    lastFrame = now;
    scheduleFrame();
  }
}

function scheduleFrame() {
  if (!frameId && scene && !document.hidden) frameId = requestAnimationFrame(drawFrame);
}

function configureScroll() {
  trigger?.kill(true);
  trigger = undefined;
  if (gsap && ScrollTrigger && !motion.matches) {
    gsap.registerPlugin(ScrollTrigger);
    ScrollTrigger.config({ ignoreMobileResize: true });
    trigger = ScrollTrigger.create({
      trigger: process,
      start: 'top top',
      end: () => '+=' + innerHeight * 6.65,
      pin: true,
      invalidateOnRefresh: true,
      onUpdate: self => {
        target = mapProgress(self.progress, scrollStops, storyStops);
        scheduleFrame();
      },
    });
    target = mapProgress(trigger.progress, scrollStops, storyStops);
  } else {
    target = 1;
  }
  lastDraw = -1;
  scheduleFrame();
}

function goToStage(id, immediate = false) {
  scrollTween?.kill();
  const stage = STAGES.find(item => item.id === id);
  if (trigger) {
    const state = { y: scrollY };
    const y = trigger.start + (trigger.end - trigger.start) * mapProgress(stage.at, storyStops, scrollStops);
    if (immediate) {
      scrollTo(0, y);
      return;
    }
    scrollTween = gsap.to(state, {
      y,
      duration: .8,
      ease: 'power2.inOut',
      onUpdate: () => scrollTo(0, state.y),
    });
    return;
  }
  target = stage.at;
  scheduleFrame();
  process.scrollIntoView({ behavior: 'instant' });
}

showStage(progress);

export async function prepareHome(onProgress) {
  try {
    const initialFraming = nearHero() ? 'hero' : 'process';
    const host = initialFraming === 'hero' ? heroModel : processModel;
    host.append(canvas);
    scene = await createLiveStory(canvas, {
      onProgress,
      framing: initialFraming,
      initialProgress: initialFraming === 'hero' ? 1 : progress,
    });
    framing = initialFraming;
    status.hidden = true;
    configureScroll();

    // The pinned process adds scroll height before existing deep links are restored.
    const fragment = location.hash.slice(1);
    if (fragment) {
      if (fragment === 'firing') goToStage('fire', true);
      else document.getElementById(fragment)?.scrollIntoView({ behavior: 'instant' });
      ScrollTrigger?.update();
    }
    if (trigger) target = mapProgress(trigger.progress, scrollStops, storyStops);
    setFraming(nearHero() ? 'hero' : 'process');
    const resize = new ResizeObserver(() => {
      resizePending = true;
      scheduleFrame();
    });
    resize.observe(heroModel);
    resize.observe(processModel);
    addEventListener('scroll', scheduleFrame, { passive: true });
    document.addEventListener('visibilitychange', scheduleFrame);
    motion.addEventListener('change', configureScroll);
    scheduleFrame();
    return true;
  } catch (error) {
    console.error('The 3D study could not load.', error);
    status.textContent = 'The 3D study could not load. Exhibition notes are available below.';
    return false;
  }
}

export function revealHome() {
  revealed = true;
  if (framing === 'process') editorial.intro();
}

find('#view-vessel').addEventListener('click', () => goToStage('finished'));
find('#rotate-left').addEventListener('click', () => scene?.rotate(-Math.PI / 8));
find('#rotate-right').addEventListener('click', () => scene?.rotate(Math.PI / 8));
find('#zoom-out').addEventListener('click', () => scene?.zoom(-.12));
find('#zoom-in').addEventListener('click', () => scene?.zoom(.12));

heroModel.addEventListener('keydown', event => {
  if (framing !== 'hero' || !scene || contextLost || event.altKey || event.metaKey || event.ctrlKey) return;
  const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!direction) return;
  event.preventDefault();
  scene.rotate(direction * Math.PI / 12);
});

canvas.addEventListener('pointerdown', event => {
  if (!scene || contextLost || !event.isPrimary || event.button !== 0 || (framing === 'process' && progress < inspectStart)) return;
  drag = {
    id: event.pointerId,
    x: event.clientX, y: event.clientY,
    yaw: scene.yaw, pitch: scene.pitch,
    touch: event.pointerType === 'touch',
  };
  canvas.classList.add('is-dragging');
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.id) return;
  scene.orbit(drag.yaw + (event.clientX - drag.x) * .008, drag.pitch + (drag.touch ? 0 : (event.clientY - drag.y) * .0035));
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, event => {
    if (!drag || event.pointerId !== drag.id) return;
    drag = undefined;
    canvas.classList.remove('is-dragging');
    scheduleFrame();
  });
}
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  contextLost = true;
  updateHeroControls(false);
  status.hidden = false;
  status.textContent = 'The 3D view paused. Please reload to resume.';
});

for (const link of document.querySelectorAll('a[href^="#"]')) {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const destination = document.getElementById(link.hash.slice(1));
    if (!destination) return;
    event.preventDefault();
    if (destination === process) {
      goToStage('ore');
      return;
    }
    if (destination.id === 'firing') {
      goToStage('fire');
      return;
    }
    scrollTween?.kill();
    destination.scrollIntoView({ behavior: motion.matches ? 'instant' : 'smooth' });
    if (destination.id === 'after') destination.focus({ preventScroll: true });
  });
}
