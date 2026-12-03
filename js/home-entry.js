const root = document.documentElement;
const loader = document.querySelector('#site-loader');
const figure = loader.querySelector('.site-loader-art');
const percent = document.querySelector('#site-loader-percent');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const showedLoader = root.classList.contains('is-site-loading');
const began = performance.now();
let displayed = 0;
let goal = 0;
let visualPercent = 0;
let tick = 0;
let lastTick = 0;
let home;
let dismissed = false;

function paint(amount) {
  if (amount === displayed) return;
  displayed = amount;
  loader.setAttribute('aria-valuenow', String(amount));
  percent.textContent = amount + '%';
  figure.style.setProperty('--loaded', amount + '%');
}

function advance(time) {
  tick = 0;
  if (dismissed) return;
  const elapsed = lastTick ? Math.min(time - lastTick, 48) : 16;
  lastTick = time;
  visualPercent += (goal - visualPercent) * (1 - Math.exp(-elapsed / 54));
  if (goal - visualPercent < .65) visualPercent = goal;
  paint(Math.floor(visualPercent));
  if (visualPercent < goal) tick = requestAnimationFrame(advance);
  else lastTick = 0;
}

function report(value) {
  if (dismissed || !showedLoader) return;
  goal = Math.max(goal, Math.min(100, Math.round(value)));
  if (reduceMotion) paint(goal);
  else if (!tick) tick = requestAnimationFrame(advance);
}

function reveal() {
  if (dismissed) return;
  dismissed = true;
  clearTimeout(safetyTimer);
  if (tick) cancelAnimationFrame(tick);
  if (!showedLoader || reduceMotion) {
    root.classList.remove('is-site-loading');
  } else {
    loader.classList.add('is-leaving');
    setTimeout(() => root.classList.remove('is-site-loading'), 420);
  }
  home?.revealHome();
}

const safetyTimer = setTimeout(reveal, 9000);
try {
  home = await import('./main.js?v=18');
  report(7);
  const ready = await home.prepareHome(report);
  if (ready) {
    report(100);
    if (showedLoader && !reduceMotion && !dismissed) {
      const remaining = Math.max(280, 740 - (performance.now() - began));
      await new Promise(resolve => setTimeout(resolve, remaining));
    }
  }
  if (dismissed) home.revealHome();
} catch (error) {
  console.error('Could not start the material study.', error);
  document.querySelector('#load-status').textContent = 'The 3D study could not load. Exhibition notes are available below.';
} finally {
  reveal();
}
