(() => {
  const dock = document.querySelector('[data-site-dock]');
  if (!dock) return;

  const panel = dock.querySelector('details');
  const trigger = panel.querySelector('summary');
  const compact = matchMedia('(max-width: 760px)');
  const detailSlot = document.querySelector('[data-vessel-dock-slot]');
  const dialog = detailSlot?.closest('dialog');
  const slot = document.createComment('Site navigation position');
  dock.after(slot);

  const isCompact = () => compact.matches || Boolean(dialog?.open);
  function syncLayout() {
    const inDetail = Boolean(dialog?.open);
    dock.classList.toggle('is-vessel-detail', inDetail);
    if (inDetail && dock.parentElement !== detailSlot) detailSlot.append(dock);
    if (!inDetail && dock.nextSibling !== slot) slot.before(dock);
    panel.open = !compact.matches && !inDetail;
  }

  syncLayout();
  compact.addEventListener('change', syncLayout);
  addEventListener('pageshow', syncLayout);
  if (dialog) new MutationObserver(syncLayout).observe(dialog, { attributes: true, attributeFilter: ['open'] });

  document.addEventListener('pointerdown', event => {
    if (isCompact() && panel.open && !dock.contains(event.target)) panel.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !isCompact() || !panel.open) return;
    event.preventDefault();
    event.stopPropagation();
    panel.open = false;
    trigger.focus({ preventScroll: true });
  }, true);
  dock.addEventListener('click', event => {
    const link = event.target.closest('.site-dock-links a');
    if (!link || !isCompact()) return;
    panel.open = false;
    if (link.getAttribute('href').startsWith('#') && document.activeElement === link) {
      trigger.focus({ preventScroll: true });
    }
  });

  const opening = document.getElementById('opening');
  if (!opening) return;
  const stories = document.getElementById('stories');
  if (!stories) return;

  const homeLinks = [...dock.querySelectorAll('[data-site-section]')];
  let active;
  let observer;
  function observeSections() {
    observer?.disconnect();
    const boundary = Math.min(160, Math.round(innerHeight * .24));
    function updateActive() {
      const section = stories.getBoundingClientRect().top <= boundary + 2 ? 'stories' : 'opening';
      if (active === section) return;
      active = section;
      for (const link of homeLinks) {
        if (link.dataset.siteSection === section) link.setAttribute('aria-current', section === 'opening' ? 'page' : 'location');
        else link.removeAttribute('aria-current');
      }
    }
    observer = new IntersectionObserver(updateActive, {
      rootMargin: `-${boundary}px 0px -${Math.max(0, innerHeight - boundary - 2)}px 0px`,
    });
    observer.observe(stories);
    updateActive();
  }

  observeSections();
  addEventListener('resize', observeSections, { passive: true });
  addEventListener('pageshow', observeSections);
})();
