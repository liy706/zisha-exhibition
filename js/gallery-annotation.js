export function createAnnotation() {
  const overlay = document.querySelector('#detail-hotspot');
  const dot = document.querySelector('#detail-hotspot-dot');
  const line = document.querySelector('#detail-hotspot-line');
  const card = document.querySelector('#detail-hotspot-card');
  const toggle = document.querySelector('#detail-hotspot-toggle');
  const note = document.querySelector('#detail-hotspot-note');
  const model = document.querySelector('#detail-model');
  let current;
  let cardWidth = 0;
  let cardHeight = 0;
  let titleHeight = 0;
  let viewportWidth = 0;
  let dirty = true;

  function expand(expanded) {
    note.hidden = !expanded;
    toggle.setAttribute('aria-expanded', String(expanded));
    dirty = true;
  }

  function hide() {
    if (overlay.hidden) return;
    if (document.activeElement === toggle) model.focus({ preventScroll: true });
    overlay.hidden = true;
    expand(false);
  }

  function place(info, x, y, width, height) {
    if (overlay.hidden) {
      overlay.hidden = false;
      dirty = true;
    }
    if (current !== info) {
      toggle.textContent = info.label;
      note.textContent = info.note;
      expand(false);
      current = info;
    }
    if (dirty || viewportWidth !== width) {
      const rect = card.getBoundingClientRect();
      cardWidth = rect.width;
      cardHeight = rect.height;
      titleHeight = toggle.getBoundingClientRect().height;
      viewportWidth = width;
      dirty = false;
    }
    const roomRight = width - x - cardWidth;
    const roomLeft = x - cardWidth;
    const right = x >= width / 2 ? roomRight >= 46 || roomRight >= roomLeft
      : roomLeft < 46 && roomRight > roomLeft;
    const gap = Math.max(38, Math.min(76, width * .105));
    const desiredX = right ? x + gap : x - gap - cardWidth;
    const cardX = Math.max(8, Math.min(width - cardWidth - 8, desiredX));
    const cardY = Math.max(8, Math.min(height - cardHeight - 8, y + (y < 65 ? 25 : -38)));
    const endX = cardX + (right ? 0 : cardWidth);
    const endY = cardY + titleHeight / 2;
    dot.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    line.style.width = `${Math.hypot(endX - x, endY - y).toFixed(1)}px`;
    line.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${Math.atan2(endY - y, endX - x)}rad)`;
    card.style.transform = `translate(${cardX.toFixed(1)}px, ${cardY.toFixed(1)}px)`;
  }

  const layout = new ResizeObserver(() => { dirty = true; });
  layout.observe(card);
  return {
    place,
    hide,
    toggle,
    expand,
    get expanded() { return !note.hidden; },
  };
}
