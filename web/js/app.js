// The console: keeps the picture of all sessions and shows it in three views.
import { $, $$, TOUCH, h, glyph, ago, clock, model, store } from './util.js';
import { Link } from './link.js';
import { Talks } from './talks.js';
import { View, gate, counts } from './view.js';
import { sky } from './sky.js';
import { C, onTheme, wear } from './themes.js';
import { SKINS } from './skins.js';
import { Holo, wave } from './holo.js';
import { launch, accounts, settings, jump, sure, whoIs } from './panels.js';
import { replay } from './replay.js';
import { passOn, carry, talking } from './relay.js';
import { morning } from './night.js';
import { reports, today, services, effort, asking } from './reports.js';
import { kindFor, offerFor, standing } from './kinds.js';
import { OUTSIDE, passForm, thisDevice, doorCard } from './outside.js';
import { looseEnds, endsCard } from './ends.js';
import { reviveCard } from './revive.js';
import { handOver, handoverCard, nearly, other } from './handover.js';
import { lessons } from './lessons.js';
import { patrol, patrolCard, patrolSide, stuck, KIND } from './patrol.js';
import { isScout, onItsWay, pathCards, readRoute, sendTo } from './pathfinder.js';
import { missions, newMission, members, says, needs, cards } from './missions.js';

const B = document.body, link = new Link(), talks = new Talks(link), native = window.webkit?.messageHandlers?.pandemonium;
export const A = {
  link, native, modules: [], machines: [], sessions: [], links: [], clashes: [], missions: null, team: null, talks: null, officer: null, night: null, standing: null, services: null, why: null, evening: null, door: null, ends: null, revive: null, handover: null, lessons: null, patrol: null, paths: null, members: new Map(), accounts: [], projects: [], memory: {}, skew: 0, by: new Map(), past: new Map(), cur: null, loaded: false,
  now: () => Date.now() / 1000 + A.skew,
  machine: id => A.machines.find(m => m.id === id) || { id, name: id, up: false, accounts: [], models: [], folders: [] },
  session: key => A.by.get(key) || A.past.get(key),
  call: (what, s, more) => link.ask(what, { machine: s.machine, session: s.id, ...more }),
  remember(key, value) { if (value === null) delete A.memory[key]; else A.memory[key] = value; link.ask('remember', { key, value }).catch(() => {}); },
};
await wear(store.get('theme'));                   // before anything is drawn

const still = matchMedia('(prefers-reduced-motion: reduce)');

export const place = s => `${s.project}, on ${A.machine(s.machine).name}`;
export const status = s => ({ asks: 'needs you', failed: 'stopped with an error', closed: 'closed', command: 'runs a command' })[s.state] || (s.state === 'working' ? 'working, ' + ago(A.now() - s.since) : 'your turn');
const brief = s => SKINS[C.id]?.board?.(s, stuck().get(s.key), ago(A.now() - (s.state === 'turn' ? s.last : s.since)).replace('now', '').replace(' ', '\u00a0')) || (s.state === 'asks' ? 'asks' : s.state === 'failed' ? 'failed' : s.state === 'turn' ? 'idle ' + ago(A.now() - s.last).replace('now', '') : ago(A.now() - s.since).replace('now', 'just now'));
const flaps = new Map(), turned = (k, x) => { const y = flaps.get(k) !== undefined && flaps.get(k) !== x; flaps.set(k, x); return y; };        // what has changed since the list was drawn last
const unseen = s => s.state === 'turn' && s.last > Math.max(A.memory['seen:' + s.key] || 0, A.memory.began || 0) + 1 && A.now() - s.last < 2 * 86400;

let toastTimer;
export function toast(text, wrong) {
  const t = $('#toast');
  t.replaceChildren(h('span', null, text)); t.className = 'p on ' + (wrong ? 'wrong' : 'live');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = 'p live'; }, 5000);
}
export const trouble = e => toast(e.message || String(e), true);

// Rebuilds a part of the page only when what it shows has changed, and leaves the focus where it was.
const marks = new WeakMap();
export function put(root, mark, build) {
  if (marks.get(root) === mark) return;
  const f = root.contains(document.activeElement) && document.activeElement.dataset.s, top = root.scrollTop;
  marks.set(root, mark);
  root.replaceChildren(...[build()].flat(9).filter(Boolean));
  root.scrollTop = top;
  if (f) $(`[data-s="${CSS.escape(f)}"]`, root)?.focus();
}

// ---- views ----

export function go(view, key, { mode, focus } = {}) {
  if (key) A.cur = key;
  if (view === 'session' && !A.cur) A.cur = (A.sessions.find(s => s.state === 'asks') || A.sessions[0])?.key || null;
  if (view === 'session' && !A.by.has(A.cur) && !A.past.has(A.cur)) A.cur = A.sessions[0]?.key || null;
  B.classList.toggle('moved', B.dataset.view !== view);
  B.dataset.view = view;
  if (mode) B.dataset.mode = mode;
  $$('[data-go]').forEach(b => b.setAttribute('aria-current', b.dataset.go === view));
  if (view === 'session') desk.show(A.cur); else desk.hide();
  if (view === 'wall') wall.show(); else wall.hide();
  if (view === 'missions') missions.show();
  store.set('place', JSON.stringify({ view, cur: A.cur, mode: B.dataset.mode }));
  if (link.up && view !== 'list') A.remember('place', { view, cur: A.cur, mode: B.dataset.mode });
  render();
  if (focus && !TOUCH) $('#reply')?.focus();          // on a phone it would open the keyboard
}
export const openSession = (s, more) => {
  if (!A.by.has(s.key)) A.past.set(s.key, s);
  go('session', s.key, { mode: 'conversation', focus: !more?.find, ...more });
  if (more?.find) desk.view?.reveal(more.find).then(ok => ok || toast('That place is too far back to jump to. The conversation is open.'));
};

function seen(s) {
  if (!s || document.hidden || !A.by.has(s.key) || (A.memory['seen:' + s.key] || 0) >= s.last) return;
  A.remember('seen:' + s.key, Math.ceil(s.last));
}

// ---- the list and the bridge ----

function drawList() {
  const groups = new Map(A.projects.map(p => [p, []])), going = (A.missions || []).filter(m => !/delivered|stopped/.test(m.state)), at = B.dataset.view === 'missions' ? missions.id : null;
  for (const s of A.sessions.filter(s => !going.some(m => m.id === A.members.get(s.key))).sort((a, b) => a.project.localeCompare(b.project))) { if (!groups.has(s.project)) groups.set(s.project, []); groups.get(s.project).push(s); }
  const cur = B.dataset.view === 'session' ? A.cur : null;
  const rows = [...groups].filter(([, x]) => x.length).map(([p, x]) => [p, x.map(s => [s, brief(s), unseen(s), A.machine(s.machine)])]);
  put($('#list'), JSON.stringify(rows.map(([p, x]) => [p, x.map(([s, t, u, m]) => [s.key, s.title, t, u, m.name, m.up, s.state === 'asks', s.where === 'terminal'])])) + cur + JSON.stringify(going.map(m => [m.id, m.title, says(m), needs(m), m.id === at])), () => rows.length || going.length ? [going.length ? [h('h3', null, 'Missions', h('span', null, going.length)), ...going.map(m => h('button', { class: `row two ${needs(m) ? 'ask' : ''}`, 'aria-current': String(m.id === at), data: { s: m.id }, onclick: () => missions.open(m.id) }, missions.sign(m), h('span', null, h('b', null, m.title), h('small', null, says(m)))))] : [], ...rows.map(([p, x]) => [
    h('h3', null, p, h('span', null, x.length)),
    ...x.map(([s, t, u, m]) => h('button', { class: `row ${s.state === 'asks' ? 'ask' : ''} ${u ? 'unseen' : ''} ${m.up ? '' : 'off'}`, 'aria-current': String(s.key === cur), data: { s: s.key }, onclick: () => openSession(s, { mode: B.dataset.mode }) },
      glyph(s.tool), h('span', null, h('b', null, s.title), h('small', null, m.name + (m.up ? s.where === 'terminal' ? ', plain terminal' : '' : ', not connected'))), h('em', turned(s.key, t) ? { class: 'flap' } : null, t)))])].flat(2)
    : h('p', null, A.loaded ? 'No sessions are open. Start one, or open a closed one again.' : 'Looking around…'));
}

const who = s => h('div', { class: 'who' }, glyph(s.tool), h('button', { data: { s: s.key }, onclick: () => openSession(s) }, h('b', null, s.title), place(s)));
// What the first officer thinks of the question a session waits with.
const noteOn = s => { const n = A.officer?.on && A.officer.notes[s.key]; return n && s.ask && n.ask === s.ask.id ? n : null; };
export const answer = s => (q, i, words) => A.call('answer', s, { ask: q.id, option: i, text: words || '' }).then(() => { if (/^type something/i.test(q.options[i]?.label || '')) openSession(s, { mode: 'terminal' }); });
export const gateOf = (s, title) => gate(s, { answer: answer(s), title, officer: noteOn(s), kind: offerFor(s) && (() => kindFor(s)), terminal: s.write ? () => openSession(s, { mode: 'terminal' }) : null });

function drawQueue() {
  const live = A.sessions.filter(s => A.machine(s.machine).up), busyTalking = new Set((A.talks || []).filter(t => t.state === 'talking').flatMap(t => [t.a, t.b].map(x => x.machine + '/' + x.session)));
  const asks = live.filter(s => s.state === 'asks').sort((a, b) => a.since - b.since), wrong = live.filter(s => s.state === 'failed' && !isScout(s)),
    mine = cards(), duo = talking(), dawn = morning(), more = reports(), kinds = standing(), held = patrolCard(), cards_ = [doorCard(), pathCards(), held, reviveCard(), handoverCard(), endsCard()], seen_ = stuck(), away = A.away && live.filter(s => s.last > A.away).length, turn = live.filter(s => unseen(s) && !A.members.has(s.key) && !isScout(s) && !seen_.has(s.key) && !busyTalking.has(s.key)).sort((a, b) => b.asks_you - a.asks_you || b.last - a.last).slice(0, 10), down = A.machines.filter(m => !m.up && A.loaded);
  const n = asks.length + mine.mark.length, clash = A.clashes.filter(c => !(A.memory['clash:' + c.machine + '/' + c.a + '/' + c.b] >= c.at)).map(c => ({ ...c, one: A.by.get(c.machine + '/' + c.a), two: A.by.get(c.machine + '/' + c.b) })).filter(c => c.one && c.two);
  document.title = n ? `(${n}) Pandemonium` : 'Pandemonium';
  if (A.native && A.badge !== n) { A.badge = n; A.native.postMessage({ type: 'badge', count: n }); }
  put($('#queue'), JSON.stringify([asks.map(s => [s.key, s.title, s.ask, noteOn(s), !!offerFor(s)]), wrong.map(s => [s.key, s.say]), turn.map(s => [s.key, s.title, s.say, s.asks_you]), down.map(m => [m.id, m.error]), clash, mine.mark, duo.mark, dawn.mark, more.mark, kinds.mark, cards_.map(c => c.mark), away && A.away]), () => [
    h('h2', null, n ? mine.mark.length ? `${n} ${n === 1 ? 'thing waits' : 'things wait'} for you` : `${n} ${n === 1 ? 'agent needs' : 'agents need'} you` : 'Nobody waits for you'),
    ...mine.build(),
    ...asks.map(s => s.ask ? gateOf(s, who(s)) : h('div', { class: 'p q asks' }, who(s), h('p', null, 'It waits for an answer.'))),
    ...wrong.map(s => h('div', { class: 'p q' }, who(s), h('p', { class: 'words bad' }, s.say || 'It stopped with an error.'), h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => openSession(s) }, 'Open'), h('button', { class: 'b', onclick: () => A.call('stop', s).catch(trouble) }, 'Close it')))),
    ...cards_.slice(0, 5).flatMap(c => c.build()), ...kinds.build(), ...more.build(), ...cards_.slice(5).flatMap(c => c.build()), ...dawn.build(), ...duo.build(),
    away > 1 && h('div', { class: 'p q' }, h('h3', null, 'While you were away'), h('p', { class: 'words' }, `${away} sessions moved on since ${clock(A.away)}.`), h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => { const at = A.away; A.away = 0; render(); replay.open(at); } }, 'Play it back'), h('button', { class: 'b', onclick: () => { A.away = 0; render(); } }, 'Not now'))),
    ...clash.map(c => h('div', { class: 'p q clash' }, h('h3', null, 'Two agents changed the same file'), h('p', { class: 'words' }, c.files.slice(0, 3).map(f => f.split('/').pop()).join(', ') + (c.files.length > 3 ? ` and ${c.files.length - 3} more` : '')), who(c.one), who(c.two), h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => { A.remember('clash:' + c.machine + '/' + c.a + '/' + c.b, c.at); render(); } }, 'That is fine')))),
    ...turn.map(s => h('div', { class: 'p q' }, who(s), h('p', { class: 'words' }, s.say || 'It is your turn.'), h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => openSession(s) }, s.asks_you ? 'Reply' : 'Read it'), h('button', { class: 'b', onclick: () => { A.remember('seen:' + s.key, Math.ceil(s.last)); render(); } }, 'Not now')))),
    ...down.map(m => h('div', { class: 'p q' }, h('h3', null, `${m.name} is not connected`), h('p', { class: 'words' }, (m.error || 'No answer yet.') + ' Its sessions keep running. I keep trying.'))),
    !n && !turn.length && !wrong.length && !down.length && A.loaded && h('p', null, A.sessions.length ? 'You have seen everything. New answers show up here.' : 'Start a session, and what it needs from you shows up here.'),
  ]);
}

function drawTop() {
  const seenAccounts = new Map();
  for (const m of A.machines) for (const a of m.accounts) if (a.id && a.windows.length) { const k = a.tool + a.id, old = seenAccounts.get(k); if (!old || old.at < a.at) seenAccounts.set(k, { ...a, where: [...(old?.where || []), m.name] }); else old.where.push(m.name); }
  const list = [...seenAccounts.values()].sort((a, b) => a.tool.localeCompare(b.tool)).slice(0, 4);
  put($('#budget'), JSON.stringify(list.map(a => [a.id, left(a), a.where])), () => list.length ? list.map(a => h('span', { class: 'cell', title: `${a.name}: ${left(a)}% left, on ${a.where.join(', ')}` }, glyph(a.tool), list.filter(x => x.tool === a.tool).length > 1 ? h('span', null, a.where[0]) : null,
    h('span', { class: 'bars', style: `--k:var(--${a.tool === 'claude' ? 'ember' : 'volt'})`, role: 'img', 'aria-label': left(a) + '% left' }, Array.from({ length: 10 }, (_, i) => h('i', { class: i < Math.round(left(a) / 10) ? 'on' : '' }))))) : h('span', { class: 'cell' }, 'Accounts'));
}
export const left = a => Math.max(0, Math.round(100 - Math.max(0, ...a.windows.filter(w => !w.resets || w.resets > A.now()).map(w => w.used))));

// ---- one session ----

const desk = {
  key: null, view: null, shell: null,
  show(key) {
    if (this.key !== key) { this.hide(); this.key = key; }
    const s = A.session(key), root = $('#talk');
    if (!s) { root.replaceChildren(h('div', { class: 'empty' }, h('h1', null, 'No session is open'), h('p', null, 'Start one, or pick one from the list.'))); $('#side').replaceChildren(); marks.delete(root); return; }
    if (!this.view) {
      this.head = h('div', { class: 'top' }); this.talk = talks.open(s.machine, s.id); this.view = new View(this.talk, { back: e => back(A.session(key), e) }); this.box = composer(key, this.view);
      this.talk.addEventListener('change', this.change = () => this.side());
      root.replaceChildren(this.head, this.view.box, this.box.root);
      this.view.bottom();
    }
    this.flip(B.dataset.mode);
    this.update();
  },
  hide() {
    if (this.shell) { this.shell.close(); this.shell = null; }
    if (this.view) { this.talk.removeEventListener('change', this.change); this.view.close(); this.box.close(); talks.close(this.talk); this.view = null; }
    this.key = null;
    for (const r of [this.head, $('#side')]) if (r) marks.delete(r);
  },
  async flip(mode) {
    const s = A.session(this.key), can = s && s.write && s.state !== 'closed';
    if (mode === 'terminal' && !can) mode = 'conversation';
    B.dataset.mode = mode;
    const on = mode === 'terminal';
    this.view.box.hidden = this.box.root.hidden = on;
    this.view.box.style.display = this.box.root.style.display = on ? 'none' : '';
    if (on && !this.shell) {
      const { Shell } = await import('./term.js');
      if (B.dataset.mode !== 'terminal' || this.shell || !this.view) return;
      this.shell = new Shell(s.machine, s.id);
      $('#talk').append(this.shell.root);
      this.shell.start();
    } else if (!on && this.shell) { this.shell.close(); this.shell = null; this.view.bottom(); }
    this.update();
  },
  update() {
    if (!this.view) return;
    const s = A.session(this.key), m = A.machine(s.machine), mode = B.dataset.mode;
    const line = [place(s), s.branch && s.branch !== 'HEAD' ? 'branch ' + s.branch : '', status(s)].filter(Boolean).join(', ');
    put(this.head, JSON.stringify([s.title, line, mode, s.write, s.state === 'closed', m.up]), () => [glyph(s.tool), h('div', null, h('h1', null, s.title), h('p', null, line)),
      (s.state !== 'closed' || mode === 'terminal') && s.write && h('div', { class: 'flip', role: 'group', 'aria-label': 'How to show the session' }, ['conversation', 'terminal'].map(x => h('button', { 'aria-pressed': String(mode === x), onclick: () => flip(x) }, x === 'terminal' ? ['Terminal', h('span', { class: 'desk' }, ' ⌘J')] : 'Conversation'))),
      s.state !== 'closed' && h('button', { class: 'b', disabled: !m.up, title: ENDS, onclick: () => stop(A.session(this.key)) }, 'Close', h('span', { class: 'desk' }, ' session'))]);
    if (mode === 'conversation') {
      const busy = s.state === 'working' || s.state === 'command', ask = s.state === 'asks' && s.ask;
      const mark = JSON.stringify([ask, ask && noteOn(s), ask && !!offerFor(s), busy && (s.live || s.doing || s.state), m.up, this.box.sending]);
      if (mark !== this.mark) {
        this.mark = mark;
        this.view.foot(...this.box.sending.map(x => h('div', { class: 'you sending', title: 'On its way' }, x.text)), ask && m.up ? gateOf(s) : null,
          busy && m.up ? h('div', { class: 'doing' }, h('span', null, s.state === 'command' ? 'A command is running' : s.live || s.doing || 'Thinking'), h('canvas', { class: 'wave', width: 700, height: 52, 'aria-hidden': 'true', data: { tool: s.tool } })) : null,
          m.up ? null : h('div', { class: 'note' }, `${m.name} is not connected. This is what was last known.`));
      }
    }
    this.box.update(s, m);
    this.side();
    seen(A.by.get(this.key));
  },
  side() {
    const s = A.session(this.key);
    if (!s || !this.view) return;
    const files = new Map();
    for (const e of this.talk.list) for (const d of e.diff || []) { const [a, b] = counts([d]), o = files.get(d.file) || [0, 0]; files.set(d.file, [o[0] + a, o[1] + b]); }
    const chats = new Map();
    for (const l of A.links) if (l.machine === s.machine && (l.from === s.id || l.to === s.id)) { const o = l.from === s.id ? l.to : l.from, was = chats.get(o); if (!was || was.at < l.at) chats.set(o, l); }
    const a = A.machine(s.machine).accounts.find(x => x.tool === s.tool && (x.profile || '') === (s.profile || '')), m = A.machine(s.machine), full = s.window_size || (s.context > 200000 || /fable|opus-5|sonnet-5/.test(s.model) ? 1000000 : 200000);
    const facts = [['Model', model(s.model) + (s.effort ? ', ' + s.effort : '')], ['Context used', s.context ? Math.min(100, Math.round(100 * s.context / full)) + '%' : ''], ['Account', a?.name], ['Profile', s.profile], ['Folder', s.folder], ['Helpers', s.helpers?.length || ''], ['Last activity', s.last ? clock(s.last) : '']].filter(x => x[1]);
    const changed = [...files].reverse().slice(0, 12), job = (A.missions || []).find(x => x.id === A.members.get(s.key)),
      mine = (A.team || []).find(t => t.machine + '/' + t.session === s.key), boss = (A.team || []).find(t => t.agents.some(a => a.machine + '/' + a.session === s.key)), above = boss && A.by.get(boss.machine + '/' + boss.session), crew = (mine?.agents || []).map(a => [a, A.by.get(a.machine + '/' + a.session)]).filter(([, o]) => o);
    const low = nearly(s), to = !job && s.state !== 'closed' && other(s), toName = to === 'codex' ? 'Codex' : 'Claude', ill = patrolSide(s), path = onItsWay(s), scouts = A.paths && !job && s.state !== 'closed' && !isScout(s) && !ill.path;
    put($('#side'), JSON.stringify([s.key, s.state === 'closed', s.write, m.up, facts, s.helpers, [...chats], changed, s.attach, job?.title, nearly(s), other(s), (A.handover || []).find(o => o.key === s.key)?.state, ill.mark, path && [path.id, path.state], scouts, !!mine, above?.title, crew.map(([a, o]) => [a.id, o.title, status(o)])]), () => [
      ...ill.build(),
      low !== null && to && h('div', { class: 'p' }, h('h2', null, `Its account has ${low}% left`), h('p', { class: 'none' }, `${toName} has more there.`), h('div', { class: 'btns' }, h('button', { class: 'b go', onclick: () => handOver(s).catch(trouble) }, `Hand over to ${toName}`))),
      mine && h('div', { class: 'p' }, h('h2', null, 'Directs other agents'), crew.length ? crew.map(([, o]) => h('button', { class: 'net', onclick: () => openSession(o) }, h('b', null, o.title), h('small', null, `${A.machine(o.machine).name}, ${status(o)}`))) : h('p', { class: 'none' }, `It may start agents ${mine.reach === 'all' ? 'on every machine' : 'on ' + m.name}. None is open now.`)),
      above && h('div', { class: 'p' }, h('h2', null, 'Started by an agent'), h('button', { class: 'net', onclick: () => openSession(above) }, h('b', null, above.title), h('small', null, status(above)))),
      job && h('div', { class: 'p' }, h('h2', null, 'Part of a mission'), h('button', { class: 'net', onclick: () => missions.open(job.id) }, h('b', null, job.title), h('small', null, says(job)))),
      s.helpers?.length ? h('div', { class: 'p' }, h('h2', null, 'Helpers'), s.helpers.slice(0, 10).map(x => h('div', { class: 'net' }, h('b', null, x.name), h('small', null, x.doing)))) : null,
      chats.size ? h('div', { class: 'p' }, h('h2', null, 'Talking to'), [...chats].map(([id, l]) => { const o = A.by.get(s.machine + '/' + id); return h('button', { class: 'net', onclick: () => o && openSession(o) }, h('b', null, o?.title || 'Another session'), h('small', null, (l.from === s.id ? 'Told it: ' : 'It said: ') + l.text)); })) : null,
      changed.length ? h('div', { class: 'p' }, h('h2', null, 'Changed files'), changed.map(([f, [x, y]]) => h('div', { class: 'kv', title: f }, h('span', null, f.split('/').pop()), h('b', null, `+${x} −${y}`)))) : null,
      h('div', { class: 'p' }, h('h2', null, 'Runs on ' + m.name), facts.map(([k, v]) => h('div', { class: 'kv' }, h('span', null, k), h('b', null, String(v)))),
        s.attach && h('button', { class: 'copyline', title: `Opens the same session from any shell on ${m.name}. Click to copy.`, onclick: () => navigator.clipboard.writeText(s.attach).then(() => toast('Copied. Run it in any shell on ' + m.name + '.')) }, s.attach),
        s.state !== 'closed' && h('div', { class: 'btns' }, s.write && h('button', { class: 'b', onclick: () => rename(s) }, 'Rename'), A.talks && h('button', { class: 'b', onclick: () => passOn(s) }, 'Pass its answer on'), to && low === null && h('button', { class: 'b', onclick: () => handOver(s).catch(trouble) }, `Hand over to ${toName}`), scouts && h('button', { class: 'b', onclick: () => path ? readRoute(path.id) : sendTo(s) }, !path ? 'Send a pathfinder' : path.state === 'back' ? 'Read the route' : 'See the pathfinder'), s.tool === 'claude' && others(s).length > 0 && h('button', { class: 'b', onclick: () => move(s) }, 'Use another account'), h('button', { class: 'b', disabled: !m.up, onclick: () => stop(s) }, 'Close it'))),
    ]);
  },
};

const flip = to => { if (B.dataset.view !== 'session' || !desk.view) return; desk.flip(typeof to === 'string' ? to : B.dataset.mode === 'terminal' ? 'conversation' : 'terminal'); store.set('place', JSON.stringify({ view: 'session', cur: A.cur, mode: B.dataset.mode })); if (link.up) A.remember('place', { view: 'session', cur: A.cur, mode: B.dataset.mode }); };

async function rename(s) {
  const title = await sure({ title: 'Rename this session', input: s.title, yes: 'Rename' });
  if (title && title !== s.title) A.call('rename', s, { title }).catch(trouble);
}
const ENDS = 'Ends the agent. The conversation is kept, and you can open it again.';
export async function stop(s) {
  const busy = s.state === 'working' || s.state === 'command';
  if (!await sure({ title: `Close ${s.title}?`, text: (busy ? 'It is working, and that stops now. ' : '') + (s.where === 'terminal' ? 'It also ends in the terminal where it runs. ' : '') + 'The conversation is kept, and you can open it again.', yes: 'Close it' })) return;
  if (desk.key === s.key && B.dataset.mode === 'terminal') flip('conversation');       // its terminal ends with it
  A.past.set(s.key, { ...s, state: 'closed', helpers: [], ask: null });
  A.call('stop', s).then(() => toast('Closed. You can open it again from New session.')).catch(trouble);
}
const others = s => A.machine(s.machine).accounts.filter(a => a.tool === s.tool && a.id && (a.profile || '') !== (s.profile || ''));
export async function move(s, first) {
  const list = others(s).sort((a, b) => ((b.profile || '') === first) - ((a.profile || '') === first)), busy = s.state === 'working' || s.state === 'command';
  const profile = await sure({ title: 'Go on with another account', text: `${busy ? 'It is working, and that stops now. ' : ''}Claude ends and starts again with the account you choose. The conversation stays the same.`, options: list.map(a => [a.profile || '', whoIs(a)]), yes: 'Go on with it' });
  if (profile === null) return;
  toast('Changing the account…');
  A.call('takeover', s, { sure: true, profile }).then(() => toast('It goes on with the other account.')).catch(trouble);
}
async function back(s, e) {
  const text = 'A new session opens with the conversation up to this point, and your message ready to change. This session stays as it is.', repo = s.tool === 'claude';
  const how = await sure({ title: 'Go back to before this message?', text, ...(repo ? { options: [['', 'Leave the files as they are now'], ['copy', 'Use a separate copy of the code, as it was committed then']] } : {}), yes: 'Go back' });
  if (how === null) return;
  toast('Going back…');
  try {
    const got = await A.call('fork', s, { entry: e.id, copy: how === 'copy', profile: s.profile || '' }), key = s.machine + '/' + got.session;
    if (got.text) A.remember('draft:' + key, got.text);
    openSession(A.by.get(key) || { ...s, key, id: got.session, title: s.title + ' (from an earlier point)', state: 'working', doing: 'Starting', since: A.now(), last: A.now(), write: true, helpers: [], ask: null, note: '', window: '', attach: '' });
  } catch (x) { trouble(x); }
}
async function takeover(s) {
  const busy = s.state === 'working' || s.state === 'command';
  if (!await sure({ title: 'Take this session over?', text: `${busy ? 'It is working, and that stops now. ' : ''}Claude ends in the terminal where it runs, and the same conversation goes on here. From then on it survives any disconnect, and you can write to it from every computer.`, yes: 'Take it over' })) return;
  toast('Moving it over…');
  A.call('takeover', s, { sure: true }).then(() => toast('It is yours now. Write to it below.')).catch(trouble);
}

// ---- writing ----

function composer(key, view) {
  const text = h('textarea', { id: 'reply', rows: 1, 'aria-label': 'Reply', value: A.memory['draft:' + key] || '' }), wrong = h('p', { class: 'trouble', role: 'alert' });
  const halt = h('button', { class: 'b', type: 'button', onclick: () => A.call('key', A.session(key), { key: 'escape' }).catch(trouble) }, 'Stop'), go_ = h('button', { class: 'b holo', type: 'button', onclick: () => send() }, 'Send');
  const root = h('div', { class: 'box' }), me = { root, sending: [], close }, shots = h('div', { class: 'shots' });
  let pics = [];
  const show = () => shots.replaceChildren(...pics.map(p => h('button', { type: 'button', title: 'Remove this picture', onclick: () => { pics = pics.filter(x => x !== p); show(); } }, h('img', { src: p.url, alt: 'Picture to send' }))));
  async function add(files) {
    for (const f of [...files].filter(f => /^image\/(png|jpeg|gif|webp)$/.test(f.type)).slice(0, 5)) {
      if (f.size > 9e6) { trouble(new Error('That picture is too large. 9 MB is the most.')); continue; }
      const p = { url: await new Promise(r => { const x = new FileReader(); x.onload = () => r(x.result); x.readAsDataURL(f); }) };
      pics.push(p); show();
      p.name = fetch('/api/paste?machine=' + encodeURIComponent(A.session(key).machine), { method: 'POST', body: f }).then(r => r.json()).then(r => { if (r.error) throw new Error(r.error); return r.ok.name; });
      p.name.catch(x => { pics = pics.filter(o => o !== p); show(); trouble(x); });
    }
  }
  text.addEventListener('paste', e => { const f = e.clipboardData?.files; if (f?.length) { e.preventDefault(); add(f); } });
  root.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); root.classList.add('over-it'); } });
  root.addEventListener('dragleave', () => root.classList.remove('over-it'));
  root.addEventListener('drop', e => { root.classList.remove('over-it'); if (e.dataTransfer.files.length) { e.preventDefault(); add(e.dataTransfer.files); } });
  let saved = text.value, timer, kind, noted;
  const save = () => { clearTimeout(timer); if (text.value !== saved) { saved = text.value; A.remember('draft:' + key, saved || null); } };
  text.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(save, 700); });
  text.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  async function send() {
    const words = text.value.trim(), s = A.session(key), mine = pics;
    if (!words && !mine.length) return;
    if (mine.length && s.state === 'closed') { wrong.textContent = 'Open the session again first, then send the picture.'; return; }
    wrong.textContent = ''; text.value = ''; pics = []; show();
    const x = { text: words || 'A picture', at: Date.now() };
    me.sending.push(x); view.stick = true; desk.update();
    try {
      if (s.state === 'closed') { await A.call('reopen', s, { text: words, profile: s.profile || '' }); A.past.set(key, { ...s, state: 'working', doing: 'Opening it again', since: A.now() }); }
      else await A.call('send', s, { text: words, pictures: await Promise.all(mine.map(p => p.name)) });
      save();
      if (!words) drop(x);
    } catch (e) {
      wrong.textContent = e.message; drop(x); pics = [...mine, ...pics]; show();
      text.value = text.value ? words + '\n' + text.value : words;
      save();
    }
  }
  const drop = x => { me.sending = me.sending.filter(o => o !== x); desk.update(); };
  const same = t => t.replace(/\s+/g, ' ').trim();
  const arrived = () => { for (const x of me.sending) if (view.talk.list.slice(-30).some(e => e.kind === 'you' && same(e.text) === same(x.text) && (!e.at || e.at > x.at / 1000 - 60))) drop(x); };
  view.talk.addEventListener('change', arrived);
  const sweep = setInterval(() => { const s = A.session(key); for (const x of me.sending) if (Date.now() - x.at > (x.text[0] === '/' ? 5000 : 20000) && s?.state !== 'working') drop(x); }, 2000);
  function close() { save(); clearInterval(sweep); view.talk.removeEventListener('change', arrived); }
  me.update = (s, m) => {
    const now = !m.up ? 'away' : s.state === 'closed' ? 'closed' : s.write ? 'write' : 'plain';
    if (now !== kind) {
      kind = now;
      root.replaceChildren(...(now === 'plain' ? [h('p', null, 'This session runs in a plain terminal, so it can only be read here.'), h('button', { class: 'b holo', onclick: () => takeover(A.session(key)) }, 'Take it over')] : [shots, text, h('div', { class: 'btns', style: 'margin:0' }, halt, go_), wrong]));
      if (now === 'write') requestAnimationFrame(() => !TOUCH && document.activeElement === B && text.focus());
    }
    halt.hidden = !(s.state === 'working' || s.state === 'command') || now !== 'write';
    go_.disabled = now === 'away';
    if (s.note !== noted) { noted = s.note; wrong.textContent = s.note ? s.note + ' Open the terminal to send it.' : ''; }
    go_.textContent = now === 'closed' ? 'Open again' : 'Send';
    text.placeholder = now === 'away' ? `${m.name} is not connected. Your text is kept.` : now === 'closed' ? 'This session is closed. Write something to open it again.' : s.state === 'asks' && s.tool === 'claude' ? 'Answer the question above first' : 'Reply, or type / for commands';
  };
  return me;
}

// ---- side by side ----

const wall = {
  panes: [],
  keys() {
    const want = (A.memory.wall || []).filter(k => A.by.has(k)), rank = { asks: 0, working: 1, command: 1, turn: 2, failed: 3 };
    for (const s of [...A.sessions].sort((a, b) => rank[a.state] - rank[b.state] || b.last - a.last)) if (want.length < 4 && !want.includes(s.key)) want.push(s.key);
    return want.slice(0, 4);
  },
  show() { this.on = true; this.fill(); },
  hide() { this.on = false; this.panes.forEach(p => p.close()); this.panes = []; $('#wall').replaceChildren(); },
  fill() {
    const keys = this.keys(), root = $('#wall');
    if (keys.join() !== this.panes.map(p => p.key).join()) {
      const old = new Map(this.panes.map(p => [p.key, p]));
      const next = keys.map(k => { const p = old.get(k); old.delete(k); return p || pane(k); });
      old.forEach(p => p.close());
      this.panes = next;
      root.dataset.n = keys.length;
      root.replaceChildren(...(next.length ? next.map(p => p.root) : [h('div', { class: 'p' }, h('div', { class: 'empty' }, h('h1', null, 'No sessions are open')))]));
      next.forEach(p => p.view.bottom());
    }
    this.panes.forEach(p => p.update());
  },
};

function pane(key) {
  const first = A.session(key), talk = talks.open(first.machine, first.id), view = new View(talk, { compact: true });
  const pick = h('select', { 'aria-label': 'Session in this place', onchange: () => { const keys = wall.keys(); keys[keys.indexOf(key)] = pick.value; A.remember('wall', [...new Set(keys)]); wall.fill(); } });
  const line = h('p'), icon = h('span', null, glyph(first.tool)), reply = h('input', { placeholder: 'Reply…', 'aria-label': 'Reply', onkeydown: async e => {
    if (e.key !== 'Enter' || e.isComposing || !reply.value.trim()) return;
    const words = reply.value; reply.value = '';
    try { await A.call('send', A.session(key), { text: words }); view.stick = true; } catch (x) { reply.value = words; trouble(x); }
  } });
  const end = h('button', { class: 'b', title: ENDS, onclick: () => stop(A.session(key)) }, 'Close');
  const root = h('div', { class: 'p pane' }, h('div', { class: 'top' }, icon, h('div', null, pick, line)), view.box, h('div', { class: 'foot' }, reply, h('button', { class: 'b', onclick: () => openSession(A.session(key)) }, 'Open'), end));
  let mark;
  return { key, root, view, close() { view.close(); talks.close(talk); root.remove(); }, update() {
    const s = A.session(key), up = A.machine(s.machine).up, busy = up && (s.state === 'working' || s.state === 'command');
    root.className = 'p pane ' + (s.state === 'asks' ? 'asks' : busy ? 'live' : '');
    line.textContent = `${place(s)}, ${status(s)}`;
    put(pick, JSON.stringify(A.sessions.map(x => [x.key, x.title])), () => A.sessions.map(x => h('option', { value: x.key, selected: x.key === key }, x.title)));
    reply.disabled = !up || !s.write; end.disabled = !up; reply.placeholder = !up ? 'Not connected' : s.write ? 'Reply…' : 'Runs in a plain terminal';
    const m = JSON.stringify([s.state === 'asks' && s.ask, !!offerFor(s), busy && (s.live || s.doing)]);
    if (m !== mark) { mark = m; view.foot(s.state === 'asks' && s.ask && up ? gateOf(s) : null, busy ? h('div', { class: 'doing' }, h('span', null, s.live || s.doing || 'Thinking'), h('canvas', { class: 'wave', width: 700, height: 52, 'aria-hidden': 'true', data: { tool: s.tool } })) : null); }
  } };
}

// ---- keeping up ----

// When somebody was last here, on any computer: after a longer time away the bridge offers to play back what happened.
let touched = Date.now();
for (const k of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(k, () => { if (Date.now() - touched > 60000) { touched = Date.now(); render(); } touched = Date.now(); }, { passive: true, capture: true });
function present() {
  if (document.hidden || !link.up) return;
  // While you are at a page, nothing is sent to your phone.
  if (Date.now() - touched < 90000 && Date.now() - (present.said || 0) > 15000) { present.said = Date.now(); link.ask('here').catch(() => {}); }
  const now = Math.floor(A.now()), last = A.memory.here || 0;
  if (last && now - last > 1800) A.away = last;
  if (now - last > 240) A.remember('here', now);
}

export function render() {
  if (!A.loaded) return;
  present();
  drawList(); drawQueue(); drawTop();
  if (B.dataset.view === 'session') { if (desk.view) desk.update(); else desk.show(A.cur); }
  if (B.dataset.view === 'wall') wall.fill();
  if (B.dataset.view === 'missions') missions.update();
}

function alert_(s, title, body) {
  if (A.native) A.native.postMessage({ type: 'notify', title, body: body || '', key: s.key });
  else if (document.hidden && window.Notification?.permission === 'granted') { const n = new Notification(title, { body, tag: s.key }); n.onclick = () => { focus(); s.mission ? missions.open(s.mission) : openSession(s); n.close(); }; }
}

link.addEventListener('state', ({ detail: { state, now } }) => {
  const before = A.by;
  A.skew = now - Date.now() / 1000;
  const was = A.missions;
  Object.assign(A, { missions: state.missions || null, team: state.team || null, talks: state.talks || null, night: state.night || null, officer: state.officer || null, standing: state.standing || null, services: state.services || null, why: state.why || null, evening: state.evening || null, door: state.door || null, ends: state.ends || null, revive: state.revive || null, handover: state.handover || null, lessons: state.lessons || null, patrol: state.patrol || null, paths: state.paths || null, clashes: state.clashes || [], machines: state.machines, links: state.links, projects: state.projects, accounts: state.accounts });
  A.sessions = state.sessions.map(s => ({ ...s, key: s.machine + '/' + s.id, quiet: s.state === 'turn' && now - s.last > 86400 }));
  A.by = new Map(A.sessions.map(s => [s.key, s]));
  A.members = members(A.missions || []);
  $('[data-go=missions]').hidden = !A.missions;
  if (A.loaded && was) for (const m of A.missions || []) { const old = was.find(x => x.id === m.id); if (old && needs(m) && !needs(old) && !(B.dataset.view === 'missions' && missions.id === m.id && !document.hidden)) alert_({ key: m.id, title: m.title, mission: m.id }, m.title, says(m)); }
  for (const [k, s] of before) if (!A.by.has(k)) {
    // After /clear the same Claude goes on under a new id: follow it.
    const next = s.pid && A.sessions.find(x => x.machine === s.machine && x.pid === s.pid);
    A.past.set(k, { ...s, state: 'closed', helpers: [], ask: null });
    if (next && A.cur === k && B.dataset.view === 'session') setTimeout(() => go('session', next.key));
  }
  if (A.loaded) for (const s of A.sessions) {
    const old = before.get(s.key), watching = !document.hidden && document.hasFocus() && B.dataset.view === 'session' && A.cur === s.key;
    if (!old || old.state === s.state || watching) continue;
    if (s.state === 'asks') alert_(s, s.title + ' needs you', [s.ask?.question, s.ask?.body].filter(Boolean).join('\n').slice(0, 240));
    else if (s.state === 'turn' && old.state === 'working' && now - old.since > 45 && !A.members.has(s.key)) alert_(s, s.title + (s.asks_you ? ' has a question' : ' is done'), s.say);
  }
  const first = !A.loaded;
  A.loaded = A.loaded || state.machines.some(m => m.known || m.error);
  if (first && A.loaded && B.dataset.view === 'wait') begin();
  else render();
});

function begin() {
  let at = A.memory.place;
  try { at = at || JSON.parse(store.get('place')); } catch { /* none */ }
  if (location.hash.length > 1) at = { view: location.hash.slice(1) };
  const from = lead(location.hash);
  if (from) { history.replaceState(null, '', '/'); go('bridge'); if (from.key) COMMANDS.open(from.key); return; }
  go(at?.view && at.view !== 'list' ? at.view : 'bridge', at?.cur, { mode: at?.mode || 'conversation' });
}

// Where a notification leads: '#to=machine/session', or the id of a mission.
const lead = hash => { const m = hash.match(/^#to=(.*)$/); try { return m && { key: decodeURIComponent(m[1]) }; } catch { return { key: '' }; } };
addEventListener('hashchange', () => { const to = A.loaded && lead(location.hash); if (to) { history.replaceState(null, '', '/'); if (to.key) COMMANDS.open(to.key); else go('bridge'); } });
navigator.serviceWorker?.addEventListener('message', e => { if (A.loaded && typeof e.data?.to === 'string' && B.dataset.view !== 'login') { if (e.data.to) COMMANDS.open(e.data.to); else go('bridge'); } });

let gone = 0;
link.addEventListener('up', ({ detail }) => {
  A.memory = detail.memory; A.user = detail.user; A.device = detail.device; A.app = detail.app; A.outside = detail.outside; A.modules = detail.modules || []; A.version = detail.version;
  replay.idle();
  if (!A.memory.began) A.remember('began', Math.floor(Date.now() / 1000));
  calm(!!A.memory.calm); wear(A.memory.theme);
  B.classList.remove('cut');
  if (gone) {
    const since = gone - 1; gone = 0;
    setTimeout(() => { const n = A.sessions.filter(s => s.last > since && s.key !== A.cur).length; toast(n ? `Back where you were. ${n === 1 ? 'One session' : n + ' sessions'} moved on while you were away.` : 'Back where you were.'); }, 700);
  }
});
link.addEventListener('down', () => { gone = A.now(); setTimeout(() => { if (!link.up && link.wanted) B.classList.add('cut'); }, 900); $('#link').classList.add('off'); $('#link span').textContent = 'No link'; });
link.addEventListener('rtt', ({ detail }) => { $('#link').classList.remove('off'); $('#link span').textContent = `Linked, ${Math.max(1, Math.round(detail))} ms`; });
link.addEventListener('out', signIn);

function signIn() {
  link.close(); desk.hide(); wall.hide(); A.loaded = false; gone = 0;
  B.classList.remove('cut'); $('#over').className = 'over'; $('#over').replaceChildren();
  B.dataset.view = 'login';
  if (OUTSIDE) return passForm(enter);
  $('#user').value = store.get('user') || '';
  ($('#user').value ? $('#pass') : $('#user')).focus();
}

const enter = () => { B.dataset.view = 'wait'; link.open(); };
if (!OUTSIDE) $('#login').addEventListener('submit', async e => {
  e.preventDefault();
  const b = $('#login button'), user = $('#user').value.trim(), pass = $('#pass').value;
  b.disabled = true; b.textContent = 'Checking…'; $('#wrong').textContent = '';
  try {
    const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user, password: pass, device: thisDevice() }) });
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || 'Signing in did not work.');
    $('#pass').value = ''; store.set('user', user);
    enter();
  } catch (x) { $('#wrong').textContent = x.message === 'Failed to fetch' || x.name === 'TypeError' ? 'The console does not answer.' : x.message; $('#pass').select(); } finally { b.disabled = false; b.textContent = 'Sign in'; }
});

export function calm(on) { B.classList.toggle('calm', on); $('#calm').setAttribute('aria-pressed', on); }

// ---- keys and buttons ----

const start = text => launch({ text });
$$('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));
$('#new').addEventListener('click', () => start());
$('#newkey').textContent = native ? '⌘N' : '⌥N';
if (TOUCH) $('#ask').placeholder = 'Tell an agent what to do';
$('#deck').addEventListener('submit', e => { e.preventDefault(); start($('#ask').value); $('#ask').value = ''; });
$('#budget').addEventListener('click', () => accounts());
$('#more').addEventListener('click', () => settings());
$('#calm').addEventListener('click', () => { const on = !B.classList.contains('calm'); calm(on); A.remember('calm', on || null); });
const COMMANDS = { new: () => start(), jump: () => jump(), flip: () => flip(), bridge: () => go('bridge'), session: () => go('session'), wall: () => go('wall'), missions: () => A.missions && go('missions'), accounts: () => accounts(), settings: () => settings(), today: () => today(), services: () => services(), effort: () => effort(), asking: () => asking(), ends: () => looseEnds(), lessons: () => lessons(), patrol: () => patrol(), open: key => { const s = A.session(key); if (s) openSession(s); else if (A.missions?.some(m => m.id === key)) missions.open(key); } };
window.pandemonium = (what, arg) => { if (A.loaded && B.dataset.view !== 'login') COMMANDS[what]?.(arg); };       // the menu of the Mac app
addEventListener('keydown', e => {
  if (/login|wait/.test(B.dataset.view)) return;
  const mod = e.metaKey || e.ctrlKey && !e.target.closest?.('.term'), name = mod && !e.altKey ? { KeyK: 'jump', KeyJ: 'flip' }[e.code] : e.altKey && !e.metaKey && !e.ctrlKey && !e.target.closest?.('.term') ? { KeyN: 'new', Digit1: 'bridge', Digit2: 'session', Digit3: 'wall', Digit4: 'missions' }[e.code] : null;
  if (name) { e.preventDefault(); COMMANDS[name](); }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); else if (link.up && A.loaded) A.remember('here', Math.floor(A.now())); });
setInterval(render, 20000);

// ---- effects ----

onTheme(c => { sky($('#sky'), c.id); if (A.loaded) drawList(); });
$('#sky').addEventListener('contextlost', e => { e.target.style.visibility = 'hidden'; });      // it would be white
$('#sky').addEventListener('contextrestored', e => { e.target.style.visibility = ''; sky(e.target, C.id); });       // a browser may drop what was painted long ago
setInterval(() => { if (SKINS[C.id]?.hourly) sky($('#sky'), C.id); }, 600000);      // that one knows what time it is
const now = () => ({ machines: A.machines, sessions: A.sessions, links: [...A.links, ...missions.links(), ...(A.team || []).flatMap(t => t.agents.map(a => ({ machine: t.machine, from: t.session, there: a.machine, to: a.session, at: A.now(), text: '' }))), ...(A.talks || []).filter(t => t.state === 'talking').map(t => ({ machine: t.a.machine, from: t.a.session, there: t.b.machine, to: t.b.session, at: A.now(), text: '' }))], clashes: A.clashes, view: B.dataset.view === 'wait' ? 'login' : B.dataset.view, calm: B.classList.contains('calm'), still: still.matches, now: A.now(), stuck: stuck(), paths: A.paths?.all || [] });
const holo = new Holo($('#holo'), {
  look: () => ({ ...now(), ...(replay.on ? { stuck: new Map(), paths: [], ...replay.look() } : {}) }),
  space: () => { const r = $('#stage').getBoundingClientRect(); return r.width ? { x: r.left, y: r.top, w: r.width, h: r.height - (replay.on ? Math.min(r.height * .45, 210) : 0) } : { x: 300, y: 60, w: innerWidth - 300, h: innerHeight - 60 }; },
  pick: s => openSession(A.session(s.key) || s), land: m => m.up ? (launch({ machine: m.id, text: $('#ask').value }), $('#ask').value = '') : toast(`${m.name} is not connected.`, true), free: () => !replay.on,
  drop: (s, to, m) => { if (!A.memory.dragged) { A.remember('dragged', true); setTimeout(() => replay.tape || replay.idle(), 0); } to ? passOn(s, to) : m && carry(s, m.id); },
  label: s => [s.title.length > 34 ? s.title.slice(0, 33) + '…' : s.title, `${s.project}, ${s.past ? { asks: 'needs you', failed: 'stopped with an error', turn: 'waits' }[s.state] || 'works' : A.patrol && s.state !== 'asks' && KIND[stuck().get(s.key)] || status(s)}`],
});
let waved = 0;
(function waves(ms) { requestAnimationFrame(waves); replay.tick(ms); if (document.hidden || ms - waved < 40 || B.classList.contains('calm') || still.matches && waved) return; waved = ms; $$('.wave').forEach(c => c.offsetParent && wave(c, ms / 1000, c.dataset.tool)); })(0);
export { holo };

link.wanted = true;
if (OUTSIDE && location.hash.startsWith('#pass=')) signIn();
else fetch('/api/me', { cache: 'no-store' }).then(r => r.ok ? link.open() : signIn(), () => { B.classList.add('cut'); link.open(); });
