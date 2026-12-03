const CENTER_EASING = 'cubic-bezier(.2,.72,.23,1)';

export function setupArchiveFocus() {
  const field = document.getElementById('archive-field');
  const camera = document.getElementById('archive-camera');
  const viewer = document.getElementById('archive-viewer');
  const detail = document.getElementById('archive-detail');
  const title = document.getElementById('archive-caption-title');
  const metadata = document.getElementById('archive-caption-meta');
  const closeButton = document.getElementById('archive-close');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let current;
  let layoutFrame;

  function tileOrigin(button) {
    const canvas = field.getBoundingClientRect();
    const world = camera.getBoundingClientRect();
    const tile = button.getBoundingClientRect();
    const scale = world.width / canvas.width || 1;
    return {
      left: canvas.left + (tile.left - world.left) / scale,
      top: canvas.top + (tile.top - world.top) / scale,
      width: tile.width / scale,
      height: tile.height / scale,
    };
  }

  function layout(state) {
    const viewport = viewer.getBoundingClientRect();
    const ratio = state.item.width / state.item.height;
    const narrow = viewport.width < 700;
    const width = Math.min(viewport.width * (narrow ? .9 : .74), viewport.height * .72 * ratio);
    const height = width / ratio;
    const left = (viewport.width - width) / 2;
    const top = (viewport.height - height) / 2;
    Object.assign(detail.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
    });

    const source = tileOrigin(state.button);
    const x = viewport.left + left;
    const y = viewport.top + top;
    const scale = width / (source.width || width);
    const canvas = field.getBoundingClientRect();
    state.mediaOrigin = `translate3d(${source.left - x}px,${source.top - y}px,0) scale(${1 / scale})`;
    state.cameraDestination = `translate3d(${x - canvas.left - (source.left - canvas.left) * scale}px,${y - canvas.top - (source.top - canvas.top) * scale}px,0) scale(${scale})`;
  }

  function finishOpening(state) {
    if (current !== state || state.closing || !state.video) return;
    state.video.controls = true;
    state.video.play().catch(() => {});
  }

  function createMedia(item, name) {
    if (item.kind !== 'video') {
      const image = new Image();
      image.src = item.src;
      image.alt = item.alt || name;
      image.draggable = false;
      return image;
    }
    const video = document.createElement('video');
    video.src = item.src;
    if (item.poster) video.poster = item.poster;
    video.playsInline = true;
    video.muted = true;
    video.preload = 'auto';
    video.setAttribute('aria-label', name);
    return video;
  }

  function open(item, button) {
    if (current) return false;
    const name = item.title || item.alt || (item.kind === 'video' ? 'Zisha film' : 'Zisha image');
    const media = createMedia(item, name);
    const state = { item, button, video: item.kind === 'video' ? media : null };
    current = state;
    title.textContent = name;
    metadata.textContent = [item.page && `Book page ${item.page}`, item.credit].filter(Boolean).join(' · ');
    metadata.hidden = !metadata.textContent;
    detail.replaceChildren(media);
    viewer.showModal();
    layout(state);
    button.classList.add('is-archive-source');
    document.body.classList.add('has-archive-focus');
    camera.style.transform = state.cameraDestination;

    if (reducedMotion.matches) {
      viewer.classList.add('is-focused');
      finishOpening(state);
      return true;
    }
    const options = { duration: 790, easing: CENTER_EASING };
    state.cameraAnimation = camera.animate([{ transform: 'none' }, { transform: state.cameraDestination }], options);
    state.mediaAnimation = detail.animate([{ transform: state.mediaOrigin }, { transform: 'none' }], options);
    requestAnimationFrame(() => {
      if (current === state && !state.closing) viewer.classList.add('is-focused');
    });
    state.mediaAnimation.onfinish = () => finishOpening(state);
    return true;
  }

  function cleanUp(state) {
    if (current !== state) return;
    state.cameraAnimation?.cancel();
    state.mediaAnimation?.cancel();
    if (state.video) {
      state.video.pause();
      state.video.removeAttribute('src');
      state.video.load();
    }
    state.button.classList.remove('is-archive-source');
    camera.style.removeProperty('transform');
    detail.replaceChildren();
    viewer.classList.remove('is-focused');
    document.body.classList.remove('has-archive-focus');
    if (viewer.open) viewer.close();
    state.button.focus({ preventScroll: true });
    current = undefined;
  }

  function close() {
    const state = current;
    if (!state || state.closing) return;
    state.closing = true;
    state.video?.pause();
    viewer.classList.remove('is-focused');
    if (reducedMotion.matches) {
      cleanUp(state);
      return;
    }

    const visibleCamera = getComputedStyle(camera).transform;
    const visibleMedia = getComputedStyle(detail).transform;
    state.cameraAnimation?.cancel();
    state.mediaAnimation?.cancel();
    const options = { duration: 860, easing: CENTER_EASING, fill: 'forwards' };
    state.cameraAnimation = camera.animate([{ transform: visibleCamera }, { transform: 'none' }], options);
    state.mediaAnimation = detail.animate([{ transform: visibleMedia }, { transform: state.mediaOrigin }], options);
    state.mediaAnimation.onfinish = () => cleanUp(state);
  }

  viewer.addEventListener('click', event => {
    if (event.target === viewer || (event.target === detail && !current?.video)) close();
  });
  viewer.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  closeButton.addEventListener('click', close);

  new ResizeObserver(() => {
    if (!current) return;
    cancelAnimationFrame(layoutFrame);
    layoutFrame = requestAnimationFrame(() => {
      const state = current;
      if (!state) return;
      if (state.closing) {
        cleanUp(state);
        return;
      }
      const opening = state.mediaAnimation?.playState === 'running';
      state.cameraAnimation?.cancel();
      state.mediaAnimation?.cancel();
      layout(state);
      camera.style.transform = state.cameraDestination;
      if (opening) finishOpening(state);
    });
  }).observe(field);

  return { open, isOpen: () => Boolean(current) };
}
