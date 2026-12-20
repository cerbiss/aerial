// One scroll/resize listener for the whole home page, throttled to one call per frame.
// Components subscribe with onScroll(fn); the smooth-scroll library registers itself here so
// anchors, the "calculate" presets and keyboard jumps all scroll the same way.
const subs = new Set();
let queued = false, attached = false, lenis = null;

function flush() { queued = false; subs.forEach(fn => fn()); }
function schedule() { if (!queued) { queued = true; requestAnimationFrame(flush); } }

export function onScroll(fn) {
  subs.add(fn);
  if (!attached) { attached = true; addEventListener('scroll', schedule, { passive: true }); addEventListener('resize', schedule); }
  fn();
  return () => { subs.delete(fn); };
}

export function setLenis(l) { lenis = l; }

export function scrollToEl(el, duration = 1.6) {
  if (lenis) lenis.scrollTo(el, { duration });
  else el.scrollIntoView({ behavior: 'smooth' });
}
