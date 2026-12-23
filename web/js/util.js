// Small helpers. Text from sessions only ever becomes text nodes, never HTML.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function h(tag, props, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'data') Object.assign(e.dataset, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && (typeof v !== 'string' || k === 'value' && /textarea|input/.test(tag))) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat(9).filter(c => c !== null && c !== undefined && c !== false).map(c => c instanceof Node ? c : String(c)));
  return e;
}

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, props, ...children) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props || {})) e.setAttribute(k, v);
  e.append(...children);
  return e;
}

export function glyph(tool) {
  return tool === 'claude'
    ? svg('svg', { class: 'g claude', viewBox: '0 0 18 18', role: 'img', 'aria-label': 'Claude' }, svg('path', { fill: 'currentColor', d: 'M9 0l4 9-4 9-4-9z' }), svg('path', { fill: 'currentColor', opacity: .45, d: 'M0 9l5-3v6zM18 9l-5-3v6z' }))
    : svg('svg', { class: 'g codex', viewBox: '0 0 18 18', role: 'img', 'aria-label': 'Codex' }, svg('path', { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, d: 'M9 1l7 4v8l-7 4-7-4V5z' }), svg('path', { fill: 'currentColor', d: 'M9 5.500l3.200 1.800v3.600L9 12.700l-3.200-1.800V7.300z' }));
}

export function ago(seconds) {
  const s = Math.max(0, seconds);
  if (s < 60) return 'now';
  if (s < 3600) return Math.floor(s / 60) + ' min';
  if (s < 86400) return Math.floor(s / 3600) + ' h';
  return Math.floor(s / 86400) + (s < 172800 ? ' day' : ' days');
}

export function clock(at) {
  const d = new Date(at * 1000), today = new Date().toDateString() === d.toDateString();
  return d.toLocaleString('en-US', today ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

export function model(name) {
  if (!name) return 'Its default';
  const m = name.match(/^claude-([a-z]+)-(\d+)(?:-(\d+))?/);
  return m ? m[1][0].toUpperCase() + m[1].slice(1) + ' ' + m[2] + (m[3] && m[3].length < 3 ? '.' + m[3] : '') : name;
}

export const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private window */ } },
};

// A device used with a finger: nothing may open its keyboard but a tap.
export const TOUCH = matchMedia('(pointer:coarse)').matches;
