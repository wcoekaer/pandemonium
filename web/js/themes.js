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
  aloft: { name: 'Aloft', about: 'Balloons over islands in the sky, by daylight', void: '#cfeaf7', pale: true,
    holo: [255, 255, 255], ask: [255, 190, 26], bad: [214, 32, 62], claude: [240, 92, 48], codex: [58, 92, 214], blend: 'source-over', wave: { holo: [4, 105, 122], claude: [205, 66, 24], codex: [52, 80, 196], blend: 'source-over' },
    ink: '#0d2f4e', quiet: '#2f5272', small: '#274a69', wrong: '#b3123a', needs: '#8a4b00', shadow: '#ffffff', names: '#0d2f4e', ui: 'Jost', wide: '400 19px Shrikhand',
    term: { background: '#fafdff', foreground: '#12304a', cursor: '#04697a', selectionBackground: '#04697a33', black: '#12304a', red: '#b3123a', green: '#1c7040', yellow: '#855000', blue: '#2f4fc4', magenta: '#8d3699', cyan: '#04697a', white: '#4d6980',
      brightBlack: '#5b7488', brightRed: '#cc2348', brightGreen: '#23804b', brightYellow: '#945c00', brightBlue: '#4263d8', brightMagenta: '#a044ad', brightCyan: '#0b7b8d', brightWhite: '#12304a' } },
  steam: { name: 'Steampunk', about: 'Brass, steam, and a clock that is right', void: '#1d4f4c',
    holo: [250, 236, 204], ask: [255, 226, 60], bad: [216, 58, 40], claude: [228, 112, 62], codex: [98, 132, 246], blend: 'source-over', wave: { holo: [12, 86, 82], claude: [176, 67, 15], codex: [47, 69, 172], blend: 'source-over' },
    ink: '#fff6e0', quiet: '#dfe3cf', small: '#d6e0d0', wrong: '#ffb4a2', needs: '#ffe23c', shadow: '#0a2625', names: '#2a170f', says: '#3d2416', ui: 'Besley', wide: '400 16px "Vast Shadow"',
    term: { background: '#10201f', foreground: '#efe6cf', cursor: '#e0b26a', selectionBackground: '#e0b26a44', black: '#1c3231', red: '#f0705a', green: '#8fcf9c', yellow: '#ffe23c', blue: '#93aaff', magenta: '#d9a0cf', cyan: '#7fcfc2', white: '#f3ead4',
      brightBlack: '#8ba29a', brightRed: '#ff9d8a', brightGreen: '#b4e6bb', brightYellow: '#fff08a', brightBlue: '#b9c7ff', brightMagenta: '#ecc4e5', brightCyan: '#aee6dc', brightWhite: '#fffaf0' } },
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
};
for (const [id, t] of Object.entries(THEMES)) Object.assign(t, { id, wave: { ...t, ...t.wave } }).term.cursorAccent = t.term.background;

export let C = THEMES.scifi;                      // the one that is worn
const told = new Set();
export const onTheme = f => { told.add(f); f(C); return () => told.delete(f); };

export function wear(id) {
  const next = THEMES[id] || THEMES.scifi;
  if (next === C && document.documentElement.dataset.theme) return;
  C = next;
  document.documentElement.dataset.theme = C.id;
  document.querySelector('meta[name=theme-color]').content = C.void;
  store.set('theme', C.id);
  // The map writes with these too, and a canvas does not wait for letters by itself.
  Promise.all([C.wide, `500 14px ${C.ui}`, `600 15px ${C.ui}`].map(f => document.fonts.load(f))).catch(() => {});
  for (const f of told) f(C);
}
wear(store.get('theme'));
