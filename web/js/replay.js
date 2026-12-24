// Plays back what happened. The hub says how a time span began and what changed; quiet times are shortened.
import { today, effort, services } from './reports.js';
import { $, h, clock, store } from './util.js';
import { A, openSession, trouble } from './app.js';
import { Tape } from './tape.js';

const SPANS = [['1', 'The last hour'], ['4', 'The last 4 hours'], ['12', 'The last 12 hours'], ['24', 'The last day'], ['72', 'The last 3 days']];

const SAYS = { asks: 'needed you', failed: 'stopped with an error', working: 'started to work', command: 'ran a command', turn: 'was done' };

export const replay = {
  tape: null, place: 0, playing: false, at: 0,
  get on() { return !!this.tape && document.body.dataset.view === 'bridge'; },

  async open(since) {
    let tape;
    try { tape = new Tape(await A.link.ask('replay', { since: since || A.now() - 3600 * (+store.get('span') || 4) })); } catch (e) { trouble(e); return; }
    this.tape = tape; this.place = 0; this.shown = null; this.playing = true; this.last = 0;
    this.seconds = Math.max(12, Math.min(75, tape.notes.length * .25));
    this.button = h('button', { class: 'b', type: 'button', onclick: () => { if (this.place >= 1) this.place = 0; this.playing = !this.playing; this.draw(); } });
    this.slide = h('input', { type: 'range', min: 0, max: 1000, 'aria-label': 'Time', oninput: () => { this.playing = false; this.place = this.slide.value / 1000; this.draw(); } });
    this.time = h('b', { class: 'when' }); this.events = h('div', { class: 'events' });
    const span = h('select', { 'aria-label': 'What to play', onchange: () => { store.set('span', span.value); this.open(); } }, since ? h('option', { value: '', selected: true }, 'Since ' + clock(since)) : null, SPANS.map(([v, n]) => h('option', { value: v, selected: !since && v === (store.get('span') || '4') }, n)));
    $('#maptools').replaceChildren(this.events, h('div', { class: 'p bar' }, this.button, this.time, this.slide, span, h('button', { class: 'b', type: 'button', onclick: () => this.close() }, 'Back to now')));
    this.button.focus();
    this.draw();
  },
  close() { this.tape = null; this.playing = false; this.idle(); },
  idle() {
    $('#maptools').replaceChildren(h('div', { class: 'tip' }, h('button', { class: 'b', type: 'button', onclick: () => this.open() }, 'Replay'), h('button', { class: 'b', type: 'button', onclick: () => today() }, 'The day'), h('button', { class: 'b', type: 'button', onclick: () => effort() }, 'Effort'), h('button', { class: 'b', type: 'button', hidden: !A.services, onclick: () => services() }, 'Services'), A.memory.dragged ? null : h('span', null, 'Drag one agent onto another to make them talk. Click a machine to start something there.')));
  },

  tick(ms) {
    if (!this.on || !this.playing) { this.last = 0; return; }
    if (this.last) this.place = Math.min(1, this.place + (ms - this.last) / 1000 / this.seconds);
    this.last = ms;
    if (this.place >= 1) this.playing = false;
    this.draw();
  },
  draw() {
    const t = this.tape;
    this.at = t.when(this.place); t.to(this.at);
    this.time.textContent = clock(this.at); this.button.textContent = this.playing ? 'Pause' : this.place >= 1 ? 'Again' : 'Play';
    this.slide.value = Math.round(this.place * 1000); this.slide.setAttribute('aria-valuetext', clock(this.at));
    if (this.shown === t.i) return;
    this.shown = t.i;
    const rows = [];
    for (let i = t.i - 1; i >= 0 && rows.length < 3; i--) {
      const n = t.notes[i], key = n.s || n.b, s = A.session(key), name = k => A.session(k)?.title || t.notes.slice(0, i).findLast(x => x.k === 's' && x.s === k && x.t)?.t || t.start[k]?.t || 'A session';
      if (n.k === 's' && !n.first && n.st === t.notes.slice(0, i).findLast(x => x.k === 's' && x.s === n.s)?.st) continue;     // only its title changed
      const text = n.k === 'm' ? `${name(n.a)} wrote to ${name(n.b)}` : n.k === 'x' ? `${name(n.s)} was closed` : `${n.t || name(n.s)} ${n.first ? 'was opened' : SAYS[n.st] || n.st}`;
      rows.push(h('button', { type: 'button', disabled: !s, onclick: () => s && openSession(s) }, h('time', null, clock(n.at)), h('span', null, h('b', null, text), n.say && h('small', null, n.say))));
    }
    this.events.replaceChildren(...rows.reverse());
  },

  // What the map shows instead of the present.
  look() {
    const sessions = [...this.tape.open].map(([key, s]) => ({ key, id: key.slice(key.indexOf('/') + 1), machine: key.split('/')[0], tool: s.o, title: s.t || 'Session', project: s.p, state: s.st, helpers: [], quiet: s.st === 'turn' && this.at - s.since > 86400, past: true }));
    const cut = k => ({ machine: k.split('/')[0], id: k.slice(k.indexOf('/') + 1) });
    return { sessions, clashes: [], now: this.at, links: this.tape.links.map(l => { const a = cut(l.a), b = cut(l.b); return { machine: a.machine, from: a.id, there: b.machine, to: b.id, at: l.at }; }) };
  },
};
