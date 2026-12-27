// How it looks: five worlds, each by day and by night. A world changes the colors, the weight of the headlines, and what your projects are.
import { mix } from './world.js';

const day = { sheet: '#ffffff' };
export const WORLDS = {
  murmur: { name: 'Murmur', about: 'Flocks that sweep over to what is being read', head: [800, '-.035em', 'normal'],
    light: { ...day, stage: '#0a2bd6', on: '#ffffff', off: '#c9d2ff', lit: '#e6ff4f', made: '#ff9cc2', grain: '#ffffff', grain2: '#6f88ff', sheet: '#fbfcff', ink: '#0b1240', dim: '#535b86', line: '#dde2f4', fill: '#eef2fe', accent: '#0a2bd6', onaccent: '#ffffff' },
    dark: { stage: '#040826', on: '#eef1ff', off: '#a3addf', lit: '#e6ff4f', made: '#ff9cc2', grain: '#b9c7ff', grain2: '#2b40c9', sheet: '#0d1440', ink: '#e9edff', dim: '#a5aedd', line: '#29336e', fill: '#17205a', accent: '#a9b9ff', onaccent: '#0a1040' } },
  mercury: { name: 'Mercury', about: 'Liquid metal that runs together, also with your pointer', head: [900, '-.045em', 'normal'],
    light: { ...day, stage: '#cdd2dd', on: '#11131b', off: '#474d5e', lit: '#ff2e7e', made: '#5b5bff', grain: '#ffffff', grain2: '#39405a', ink: '#12141c', dim: '#5a6072', line: '#e1e4eb', fill: '#f1f3f7', accent: '#c90f58', onaccent: '#ffffff' },
    dark: { stage: '#17181f', on: '#f4f5f9', off: '#aab0c1', lit: '#ff4f93', made: '#9a9aff', grain: '#dfe5f5', grain2: '#0b0c12', sheet: '#1f212b', ink: '#f0f1f6', dim: '#a9aec0', line: '#353949', fill: '#2a2d3a', accent: '#ff8ab5', onaccent: '#2a0716' } },
  relief: { name: 'Relief', about: 'A map with a mountain for each project, and beacons', head: [600, '-.025em', 'normal'],
    light: { ...day, stage: '#d9e9dd', on: '#0c332b', off: '#315c50', lit: '#e2361a', made: '#0e6ba8', grain: '#1f6b57', grain2: '#a9d3d8', high: '#fdfcf0', sheet: '#fcfefc', ink: '#10302a', dim: '#4c6b63', line: '#d8e5de', fill: '#ecf5ef', accent: '#0b6b57', onaccent: '#ffffff' },
    dark: { stage: '#06302c', on: '#dff8ed', off: '#95c7b8', lit: '#ffb938', made: '#7cd1ff', grain: '#4fd1b5', grain2: '#02161b', high: '#1f7d6b', sheet: '#0a2d2a', ink: '#e0f5ec', dim: '#96c0b3', line: '#1e4c46', fill: '#123c37', accent: '#6fe3c1', onaccent: '#04211f' } },
  skyline: { name: 'Skyline', about: 'A city with a window for each file', head: [700, '-.03em', 'normal'],
    light: { ...day, stage: '#ffd9bd', on: '#2b1b4d', off: '#574080', lit: '#ff5a1f', made: '#0f8fb8', sky: ['#a9c8f2', '#f3cfe0', '#ffd9bd'], orb: '#fff6e0', walls: ['#f7c9b8', '#cdbdf2', '#a9d8d3', '#f6dc9c', '#b4cdf5', '#efb7cf'], shade: '#5b3f8c', roof: '#fffaf5', pane: '#4a3576', pane2: '#fff7e0', awake: .3, sheet: '#fffdfb', ink: '#2a1d47', dim: '#695c87', line: '#eae1ee', fill: '#f7f1f8', accent: '#7a2a78', onaccent: '#ffffff' },
    dark: { stage: '#33194f', on: '#fff1e6', off: '#cbbbe3', lit: '#ffc65c', made: '#6fe0ff', sky: ['#070b26', '#1a1444', '#4a2160'], orb: '#fdf3dc', walls: ['#4b3a94', '#8a2f6f', '#1f5f7d', '#a34a44', '#34408f', '#6a2f8a'], shade: '#0d0926', roof: '#a893e0', pane: '#0c0822', pane2: '#ffb776', awake: .2, sheet: '#17142f', ink: '#f5edf7', dim: '#b6aace', line: '#372f5a', fill: '#241e46', accent: '#ffc65c', onaccent: '#2a1747' } },
  strings: { name: 'Strings', about: 'A harp that Claude plays, and you can too', head: [300, '-.035em', 'italic'],
    light: { ...day, stage: '#ff5470', on: '#33000f', off: '#5e0a20', lit: '#fff35c', made: '#5e0a20', sky: ['#ffb38a', '#ff6f7c', '#ff4568'], grain: '#fff4ea', sheet: '#fffbfa', ink: '#33000f', dim: '#7a4551', line: '#f3dee0', fill: '#fcf0f1', accent: '#b80f37', onaccent: '#ffffff' },
    dark: { stage: '#1c0716', on: '#ffe9ec', off: '#d3a3b2', lit: '#ffd76a', made: '#ff8ba3', sky: ['#5c1436', '#2c0b22', '#14040f'], grain: '#ff9db0', sheet: '#28101f', ink: '#ffedf0', dim: '#d0a7b4', line: '#4c263b', fill: '#381a2c', accent: '#ff8ba3', onaccent: '#33000f' } },
};

const bright = matchMedia('(prefers-color-scheme: light)');
const read = (k, usual) => { try { return localStorage.getItem('aipm-' + k) || usual; } catch { return usual; } };
export const keep = (k, v) => { try { localStorage.setItem('aipm-' + k, v); } catch { /* a private window */ } };
export const look = { world: WORLDS[read('world')] ? read('world') : 'murmur', mode: read('mode', 'auto'), sound: false };
export const light = () => look.mode === 'auto' ? bright.matches : look.mode === 'light';
export const colors = (world = look.world) => WORLDS[world][light() ? 'light' : 'dark'];

export function paint() {
  const c = colors(), root = document.documentElement, [weight, track, style] = WORLDS[look.world].head;
  for (const k of ['stage', 'on', 'off', 'lit', 'made', 'sheet', 'ink', 'dim', 'line', 'fill', 'accent', 'onaccent']) root.style.setProperty('--' + k, c[k]);
  root.style.setProperty('--glass', mix(c.stage, light() ? '#ffffff' : c.sheet, light() ? .9 : .82));
  root.style.setProperty('--head-weight', weight); root.style.setProperty('--head-track', track); root.style.setProperty('--head-style', style);
  root.style.colorScheme = light() ? 'light' : 'dark';
  Object.assign(root.dataset, { world: look.world, mode: light() ? 'light' : 'dark' });
  document.querySelector('meta[name=theme-color]').content = c.stage;
  keep('stage', c.stage);
}

const loaded = {};
export const world = id => loaded[id] ||= import(`./${id}.js`).then(m => m.default);

// Puts the look on. It spreads from where it was chosen, when the browser can do that.
export async function wear(stage, at) {
  const World = await world(look.world), change = () => {
    paint();
    try { stage.wear(World, colors(), light()); } catch { return world('skyline').then(W => { look.world = 'skyline'; paint(); stage.wear(W, colors(), light()); }); }      // no WebGL here
  };
  if (!at || !document.startViewTransition || matchMedia('(prefers-reduced-motion:reduce)').matches) return change();
  const root = document.documentElement, far = Math.hypot(Math.max(at[0], innerWidth - at[0]), Math.max(at[1], innerHeight - at[1]));
  root.classList.add('spreading');
  const turn = document.startViewTransition(change);
  turn.ready.then(() => root.animate({ clipPath: [`circle(0px at ${at[0]}px ${at[1]}px)`, `circle(${far}px at ${at[0]}px ${at[1]}px)`] }, { duration: 750, easing: 'cubic-bezier(.6,0,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  await turn.finished.catch(() => {});
  root.classList.remove('spreading');
}
bright.addEventListener('change', () => look.mode === 'auto' && dispatchEvent(new Event('aipm-look')));
