// How the console looks. The layout is always the same; a theme changes colors, letters, and what stands on the map.
import { store } from './util.js';

export const THEMES = {
  scifi: { name: 'Sci-fi', about: 'Holograms over a nebula', void: '#04060b',
    holo: [143, 245, 220], ask: [255, 225, 77], bad: [255, 84, 112], claude: [255, 122, 61], codex: [127, 140, 255], blend: 'lighter',
    ink: '#eaf6f4', quiet: '#b9cbd0', small: '#a9bdc3', wrong: '#ff8095', needs: '#ffe14d', shadow: '#04060b', ui: 'Saira', wide: '400 16px Michroma',
    term: { background: '#010304', foreground: '#d5ebe6', cursor: '#8ff5dc', selectionBackground: '#8ff5dc44', black: '#0d131e', red: '#ff5470', green: '#7fe0a8', yellow: '#ffe14d', blue: '#7f8cff', magenta: '#d68cff', cyan: '#8ff5dc', white: '#eaf6f4',
      brightBlack: '#6f868e', brightRed: '#ff8095', brightGreen: '#a9f0c6', brightYellow: '#fff0a0', brightBlue: '#a9b2ff', brightMagenta: '#e6b8ff', brightCyan: '#c5fff0', brightWhite: '#ffffff' } },
  dungeon: { name: 'Dungeon', about: 'Parchment, dice and a graph paper map', void: '#0b1725',
    holo: [176, 208, 232], ask: [255, 196, 66], bad: [226, 62, 48], claude: [206, 62, 38], codex: [74, 98, 206], blend: 'source-over', wave: { holo: [138, 31, 20], claude: [178, 58, 23], codex: [47, 63, 158], blend: 'source-over' },
    ink: '#f6e9c8', quiet: '#c3bda6', small: '#b7c3cb', wrong: '#ff8d78', needs: '#ffcf5c', shadow: '#0b1725', names: '#f6e9c8', ui: 'Alegreya', wide: '400 23px "Pirata One"',
    term: { background: '#1b110a', foreground: '#eedcb4', cursor: '#e2b455', selectionBackground: '#e2b45544', black: '#2b1c10', red: '#e8604a', green: '#a3bf6a', yellow: '#f0c04e', blue: '#8fa8e8', magenta: '#cf93c4', cyan: '#8fc4c0', white: '#f3e6c6',
      brightBlack: '#94805f', brightRed: '#ff8d78', brightGreen: '#c0d98a', brightYellow: '#ffdc85', brightBlue: '#b4c6f7', brightMagenta: '#e6b8dd', brightCyan: '#b4deda', brightWhite: '#fffaf0' } },
  aloft: { name: 'Aloft', about: 'Balloons over islands in the sky, by daylight', void: '#cfeaf7', ink: '#0d2f4e', wide: '400 19px Shrikhand', holo: [255, 255, 255], claude: [240, 92, 48], codex: [58, 92, 214], ask: [255, 190, 26], apart: true },
  steam: { name: 'Steampunk', about: 'Brass, steam, and a clock that is right', void: '#1d4f4c', ink: '#fff6e0', wide: '400 16px "Vast Shadow"', holo: [250, 236, 204], claude: [228, 112, 62], codex: [98, 132, 246], ask: [255, 226, 60], apart: true },
  grid: { name: 'Grid', about: 'Light walls on black glass', void: '#000000',
    holo: [80, 222, 255], ask: [255, 232, 64], bad: [255, 45, 85], claude: [255, 126, 20], codex: [205, 220, 255], blend: 'lighter',
    ink: '#e8fbff', quiet: '#9fc0cb', small: '#86b3c1', wrong: '#ff7f98', needs: '#ffe840', shadow: '#000000', ui: 'Rajdhani', wide: '600 15px Orbitron',
    term: { background: '#000000', foreground: '#d2f1f8', cursor: '#50deff', selectionBackground: '#50deff44', black: '#04141b', red: '#ff2d55', green: '#5df0b4', yellow: '#ffe840', blue: '#6aa8ff', magenta: '#c59bff', cyan: '#50deff', white: '#e8fbff',
      brightBlack: '#5e8794', brightRed: '#ff7f98', brightGreen: '#9cf8d3', brightYellow: '#fff39a', brightBlue: '#a5caff', brightMagenta: '#dfc6ff', brightCyan: '#a8efff', brightWhite: '#ffffff' } },
  war: { name: 'War room', about: 'An army of agents on the map table', void: '#0f120b',
    holo: [211, 203, 160], ask: [255, 178, 36], bad: [255, 84, 66], claude: [219, 160, 92], codex: [104, 160, 82], blend: 'source-over',
    ink: '#f0eedd', quiet: '#b5b79f', small: '#a9ad92', wrong: '#ff8f80', needs: '#ffc04a', shadow: '#0f120b', ui: '"Arcwell Sans"', wide: '400 17px "Black Ops One"',
    term: { background: '#0b0d07', foreground: '#dcdcc4', cursor: '#d3cba0', selectionBackground: '#d3cba044', black: '#1a1f13', red: '#ff5442', green: '#8fbf6f', yellow: '#ffb224', blue: '#83b1d0', magenta: '#c8a0c0', cyan: '#8dc0b0', white: '#ecead8',
      brightBlack: '#7d8268', brightRed: '#ff8f80', brightGreen: '#b3d898', brightYellow: '#ffd078', brightBlue: '#afd0e6', brightMagenta: '#e0c2da', brightCyan: '#b8dcd0', brightWhite: '#ffffff' } },
  central: { name: 'Grand Central', about: 'Agents are trains, and the board says which one waits', void: '#2c1f42', ink: '#fbf2e4', wide: '400 19px Limelight', holo: [244, 214, 190], claude: [240, 98, 52], codex: [98, 128, 244], ask: [255, 214, 46], apart: true },
  pandemonium: { name: 'Pandemonium', about: 'The capital of Hell, where the forges never go out', void: '#1d0f12', ink: '#fdf0dd', wide: '400 23px "Jacques Francois Shadow"', holo: [255, 208, 178], claude: [255, 122, 58], codex: [140, 150, 255], ask: [255, 226, 70], apart: true },
  greenhouse: { name: 'Greenhouse', about: 'Agents grow, bloom and wilt in the morning sun', void: '#e4efdc', ink: '#14352a', wide: '900 20px "Elsie Swash Caps"', holo: [30, 98, 66], claude: [236, 92, 40], codex: [92, 84, 214], ask: [255, 206, 36], apart: true },
  abyss: { name: 'Abyss', about: 'Stations on the sea floor, and what glows down there', void: '#061a21', ink: '#f3f6ee', wide: '400 18px Righteous', holo: [255, 201, 166], claude: [255, 122, 66], codex: [160, 146, 255], ask: [255, 226, 60], apart: true },
  moonshot: { name: 'Moonshot', about: 'July 1969: is every machine go?', void: '#0a0c0f', ink: '#fffef6', wide: '400 17px Aldrich', holo: [223, 232, 220], claude: [255, 132, 52], codex: [104, 150, 255], ask: [255, 225, 74], apart: true },
  arcade: { name: 'Arcade', about: 'Islands in chunky pixels, and please insert coin', void: '#120d33', ink: '#f9f5ff', wide: '400 23px "Jersey 10"', holo: [255, 138, 208], claude: [255, 154, 61], codex: [140, 152, 255], ask: [255, 230, 46], apart: true },
  popup: { name: 'Pop-up book', about: 'Lions and elephants of paper, folding up from the page', void: '#f9b4c4', ink: '#1d2150', wide: '400 24px "Londrina Solid"', holo: [16, 122, 128], claude: [240, 84, 38], codex: [54, 72, 208], ask: [255, 208, 24], apart: true },
  rascals: { name: 'Rascals', about: 'A secret workshop, and those who make a mess of it', void: '#1d1229', ink: '#fbf5fa', wide: '400 17px Chango', holo: [172, 226, 160], claude: [255, 132, 66], codex: [98, 138, 255], ask: [255, 222, 56], apart: true },
  sortie: { name: 'Sortie', about: 'Pilots in armor, over the clouds at dawn', void: '#1b1e4c', ink: '#fff9f3', wide: '700 17px Oxanium', holo: [255, 214, 196], claude: [255, 124, 58], codex: [84, 128, 255], ask: [255, 226, 64], apart: true },
  hedgerow: { name: 'Hedgerow', about: 'Small folk, an autumn evening, and something in the oven', void: '#2a3b4c', ink: '#fdf6e8', wide: '400 20px "Berkshire Swash"', holo: [206, 222, 168], claude: [232, 112, 48], codex: [82, 124, 224], ask: [255, 218, 66], apart: true },
  needlework: { name: 'Needlework', about: 'Every agent stitches its own picture, on a cloth that is new each day', void: '#1b2550', ink: '#fdf9ee', wide: '700 21px "Oleo Script"', holo: [240, 230, 208], claude: [236, 108, 44], codex: [66, 108, 220], ask: [255, 214, 46], apart: true },
};
const whole = t => Object.assign(t, { wave: { ...t, ...t.wave } }).term.cursorAccent = t.term.background;
for (const [id, t] of Object.entries(THEMES)) { t.id = id; if (!t.apart) whole(t); }

// Those that are `apart` have a script and a style sheet of their own. Nobody loads them who does not wear them.
const sheet = id => new Promise((ok, no) => document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `/web/themes/${id}.css`, onload: ok, onerror: no })));
const bring = t => t.here ||= Promise.all([import(`./${t.id}.js`), sheet(t.id)]).then(([m]) => whole(Object.assign(t, m.look))).catch(e => { t.here = null; throw e; });

export let C = THEMES.scifi;                      // the one that is worn
const told = new Set();
export const onTheme = f => { told.add(f); f(C); return () => told.delete(f); };

let wanted;
export async function wear(id) {
  const next = wanted = THEMES[id] || THEMES.scifi;
  if (next === C && document.documentElement.dataset.theme) return;
  if (next.apart) try { await bring(next); } catch { return C === THEMES.scifi && wanted === next ? wear('scifi') : undefined; }      // it cannot be loaded now: then as it was
  if (wanted !== next) return;                    // another one was chosen meanwhile
  C = next;
  document.documentElement.dataset.theme = C.id;
  document.querySelector('meta[name=theme-color]').content = C.void;
  store.set('theme', C.id);
  // The map writes with these too, and a canvas does not wait for letters by itself.
  Promise.all([C.wide, `500 14px ${C.ui}`, `600 15px ${C.ui}`].map(f => document.fonts.load(f))).catch(() => {});
  for (const f of told) f(C);
}
