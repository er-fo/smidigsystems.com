import { mountain } from './mountain.js';
import { hover } from './wake.js';
// Without WebGL, or if the dots don't arrive, the still pictures in style.css show instead.
const still = e => { console.error(e); document.documentElement.classList.remove('js'); };
document.querySelectorAll('canvas').forEach(c => c.addEventListener('webglcontextlost', () => still('WebGL stopped')));
mountain(document.querySelector('header')).catch(still);
// The drone is below the first view, so its dots are fetched only when it comes near.
const system = document.querySelector('.system');
new IntersectionObserver(([e], me) => {
  if (e.isIntersecting) { me.disconnect(); hover(system).catch(still); }
}, { rootMargin: '900px' }).observe(system);
