// The real terminal of a session.
import { Terminal } from '/web/vendor/xterm.mjs';
import { FitAddon } from '/web/vendor/addon-fit.mjs';
import { WebglAddon } from '/web/vendor/addon-webgl.mjs';
import { h } from './util.js';

const THEME = { background: '#010304', foreground: '#d5ebe6', cursor: '#8ff5dc', cursorAccent: '#010304', selectionBackground: '#8ff5dc44', black: '#0d131e', red: '#ff5470', green: '#7fe0a8', yellow: '#ffe14d',
  blue: '#7f8cff', magenta: '#d68cff', cyan: '#8ff5dc', white: '#eaf6f4', brightBlack: '#6f868e', brightRed: '#ff8095', brightGreen: '#a9f0c6', brightYellow: '#fff0a0', brightBlue: '#a9b2ff', brightMagenta: '#e6b8ff', brightCyan: '#c5fff0', brightWhite: '#ffffff' };

export class Shell {
  constructor(machine, session, { flip }) {
    Object.assign(this, { machine, session, tries: 0, open: true });
    this.note = h('p', { class: 'termnote', role: 'status' }, 'Opening the terminal…');
    this.screen = h('div', { class: 'screen' });
    this.root = h('div', { class: 'term' }, this.screen, this.note);
    this.x = new Terminal({ theme: THEME, fontFamily: '"Martian Mono", ui-monospace, Menlo, monospace', fontSize: 13, lineHeight: 1.25, cursorBlink: true, scrollback: 0, macOptionIsMeta: true, allowProposedApi: true });
    this.fit = new FitAddon();
    this.x.loadAddon(this.fit);
    this.x.attachCustomKeyEventHandler(e => { if (e.type === 'keydown' && (e.metaKey || e.ctrlKey && e.shiftKey) && e.key.toLowerCase() === 'j') { flip(); return false; } return true; });
    this.x.onData(d => this.send(new TextEncoder().encode(d)));
    this.x.onBinary(d => this.send(Uint8Array.from(d, c => c.charCodeAt(0))));
    this.x.onResize(({ cols, rows }) => { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ cols, rows })); });
    this.sized = new ResizeObserver(() => { clearTimeout(this.later); this.later = setTimeout(() => this.root.offsetWidth && this.fit.fit(), 80); });
  }

  // Call when the root is in the page: the size of the letters is measured there.
  async start() {
    await document.fonts.load('13px "Martian Mono"').catch(() => {});
    if (!this.open) return;
    this.x.open(this.screen);
    try { const gl = new WebglAddon(); gl.onContextLoss(() => gl.dispose()); this.x.loadAddon(gl); } catch { /* it draws without WebGL as well */ }
    this.fit.fit();
    this.sized.observe(this.root);
    this.connect();
    this.x.focus();
  }

  send(data) { if (this.ws?.readyState === 1) this.ws.send(data); }

  connect() {
    const q = new URLSearchParams({ machine: this.machine, session: this.session, cols: this.x.cols, rows: this.x.rows });
    const ws = this.ws = new WebSocket(`wss://${location.host}/ws/terminal?${q}`);
    ws.binaryType = 'arraybuffer';
    ws.onmessage = e => { this.note.hidden = true; this.tries = 0; this.x.write(new Uint8Array(e.data)); };
    ws.onclose = e => {
      if (!this.open) return;
      this.note.hidden = false;
      if (e.code === 4001) { this.note.textContent = e.reason; return; }
      if (e.code === 4000) { this.note.textContent = 'This terminal has ended.'; return; }
      this.note.textContent = 'The link to this terminal dropped. Opening it again…';
      this.timer = setTimeout(() => { this.x.reset(); this.connect(); }, Math.min(500 * 1.6 ** this.tries++, 8000));
    };
  }

  close() { this.open = false; clearTimeout(this.timer); clearTimeout(this.later); this.sized.disconnect(); this.ws?.close(); this.x.dispose(); this.root.remove(); }
}
