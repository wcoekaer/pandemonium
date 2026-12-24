// Pathfinder: one agent goes ahead alone, reads, and marks the way. Here you send it, read its route, change it, and decide who follows.
import { h, glyph, ago } from './util.js';
import { A, openSession, place, toast, trouble } from './app.js';
import { open, shut, close } from './panels.js';
import { newMission } from './missions.js';

const soft = 'color:var(--soft)', NAME = { claude: 'Claude', codex: 'Codex' }, all = () => A.paths?.all || [];
// The one that is under way for a session, or whose route waits to be read.
export const onItsWay = s => all().find(p => p.session && p.machine === s.machine && p.session === (s.session || s.id) && (p.state === 'goes' || p.state === 'back'));
export const isScout = s => all().some(p => p.by && p.machine === s.machine && p.by === s.id);
const away = (p, then) => A.link.ask('path_away', { path: p.id }).then(then, trouble);

// At once, from what patrol found.
export const send = (s, text = '') => A.link.ask('path_send', { machine: s.machine, session: s.id, text }).then(() => { toast('A pathfinder is on its way. Its route shows up on the bridge.'); return true; }, trouble);

// From the menu of a session, with room for a word about what it should look at.
export function sendTo(s) {
  const words = h('textarea', { 'aria-label': 'What should it look at in particular?', placeholder: 'What should it look at in particular? You can leave this empty.', style: 'margin-top:14px' }), ok = h('button', { class: 'b holo' }, 'Send it');
  open(h('form', { class: 'p', style: 'width:min(640px,94vw)', onsubmit: async e => { e.preventDefault(); ok.disabled = true; if (await send(s, words.value.trim())) close(); else ok.disabled = false; } }, h('button', { class: 'x', type: 'button', onclick: close }, 'Close'), h('h1', null, 'Send a pathfinder'),
    h('p', { style: 'margin-top:8px;' + soft }, `One agent goes ahead in ${s.folder}, reads what was tried and the code, and comes back with up to three ways. It can change nothing, and has 15 minutes. You decide what happens with its route.`), words,
    h('div', { class: 'fire' }, h('span', null, 'It uses a little budget, of the other tool when that has enough left.'), ok)), { focus: words });
}

// Text of an agent, with what stands between backticks as code.
const code = t => t.split(/(`[^`]+`)/).map((x, i) => i % 2 ? h('code', null, x.slice(1, -1)) : x);
const flagged = (n, on) => h('span', { class: 'flagno' + (on ? ' on' : '') }, String(n));
function way(p, w, n, on, pick) {
  return h('div', { class: 'way' + (on ? ' on' : '') }, h('button', { class: 'wayhead', 'aria-pressed': String(on), onclick: pick }, flagged(n, on), h('span', null, h('b', null, w.title), n === p.route.take && p.route.ways.length > 1 && h('small', null, 'The pathfinder would take this one'))),
    h('ol', null, w.steps.map(t => h('li', null, code(t)))),
    w.places.length > 0 && h('ul', { class: 'marks' }, w.places.map(q => h('li', null, h('code', null, q.file + (q.line ? ':' + q.line : '')), q.what && [' ', code(q.what)]))),
    w.risk && h('p', null, h('b', null, 'Risk '), code(w.risk)), h('p', null, h('b', null, 'How to check '), code(w.check)));
}

export async function readRoute(id) {
  const root = h('div', { class: 'p', style: 'width:min(860px,94vw)' }, shut(), h('h1', null, 'The way ahead'), h('p', { class: 'none' }, 'Looking it up…'));
  open(root);
  let p, on, words = null;
  try { p = (await A.link.ask('path_get', { path: id })).path; } catch (e) { root.lastChild.replaceWith(h('p', { class: 'bad' }, e.message)); return; }
  const s = p.session && A.by.get(p.machine + '/' + p.session), scout = p.by && A.by.get(p.machine + '/' + p.by), where = `${p.project}, on ${A.machine(p.machine).name}`;
  const gone = (text = 'Put away.') => { close(); toast(text); }, put = (label = 'Put it away', text) => h('button', { class: 'b', onclick: () => away(p, () => gone(text)) }, label);
  const head = [shut(), h('h1', null, 'The way ahead'), h('div', { class: 'who', style: 'margin:10px 0' }, glyph(p.tool), s ? h('button', { onclick: () => { close(); openSession(s); } }, h('b', null, p.title), where) : h('div', null, h('b', null, p.title), where))];
  if (!p.route) return root.replaceChildren(...head, h('p', { style: soft, class: p.error ? 'bad' : '' }, p.state === 'goes' ? `${NAME[p.tool]} looks around. It was sent ${(ago(A.now() - p.at) + ' ago').replace('now ago', 'just now')} and has 15 minutes.` : `It came back without a route. ${p.error}`),
    h('div', { class: 'btns' }, scout && h('button', { class: 'b', onclick: () => { close(); openSession(scout); } }, 'Watch it'), p.state === 'goes' ? put('Call it back', 'It was called back.') : [s && h('button', { class: 'b holo', onclick: () => away(p, () => sendTo(s)) }, 'Send another'), put()]));
  on = p.route.take;
  const own = h('textarea', { 'aria-label': 'The route in your words', style: 'height:min(40vh,340px);margin-top:12px' }), edit = h('div', { style: 'margin-top:12px' }), list = h('div', { class: 'ways', role: 'group', 'aria-label': 'Ways' });
  // What you changed is kept with the route, and is what goes on from here.
  const keep = async () => { const text = words === null || own.value.trim() === p.texts[on - 1] ? '' : own.value.trim(); if (text !== p.words) await A.link.ask('path_change', { path: p.id, text }); p.words = text; };
  const draw = () => {
    list.replaceChildren(...p.route.ways.map((w, i) => way(p, w, i + 1, i + 1 === on, () => { on = i + 1; if (words !== null) { own.value = p.texts[i]; } draw(); })));
    edit.replaceChildren(...(words === null ? [h('button', { class: 'more', onclick: () => { words = true; own.value = p.words || p.texts[on - 1]; draw(); own.focus(); } }, 'Change the words')] : [h('p', { class: 'none' }, 'This text is what goes on from here. Choosing another way above starts it over.'), own, h('button', { class: 'more', onclick: () => { words = null; draw(); } }, 'Leave it as it was')]));
  };
  const act = does => async e => { const b = e.currentTarget; b.disabled = true; try { await keep(); await does(); } catch (x) { trouble(x); b.disabled = false; } };
  if (p.words) { words = true; own.value = p.words; }
  root.replaceChildren(...head, h('div', { class: 'line yours' }, h('b', null, 'What stands in the way'), h('p', { style: soft }, code(p.route.blocks))), list, ...[p.route.unknown && h('div', { class: 'line' }, h('b', null, 'What it could not find out'), h('p', { style: soft }, code(p.route.unknown)))].filter(Boolean), edit,
    h('p', { class: 'none', style: 'margin-top:14px' }, `${NAME[p.tool]} wrote this and could only read. ${p.state === 'shown' ? 'You have shown it to the session.' : p.state === 'mission' ? 'A mission was started with it.' : 'Nothing of it starts by itself.'}`),
    h('div', { class: 'btns' }, s && h('button', { class: 'b holo', onclick: act(() => A.link.ask('path_show', { path: p.id, way: on }).then(() => { gone('It was shown the way.'); openSession(s); })) }, 'Show it the way'),
      h('button', { class: 'b' + (s ? '' : ' holo'), onclick: act(() => newMission({ text: p.goal || p.title, route: { id: p.id, way: on, title: p.route.ways[on - 1].title }, form: p.form || { places: [{ machine: p.machine, folder: s?.folder || p.cwd }] } })) }, 'Make it a mission'), put()));
  draw();
}

const line = p => p.state === 'goes' ? `${NAME[p.tool]} has looked around for ${ago(A.now() - p.at).replace('now', 'less than a minute')}` : p.state === 'back' ? `Its way: ${p.way}` : p.state === 'failed' ? p.error : p.state === 'shown' ? 'You have shown its route to the session' : 'A mission was started with its route';

// On the bridge: a route that waits to be read, or one that came back without.
export function pathCards() {
  const list = all().filter(p => p.state === 'back' || p.state === 'failed');
  return { mark: list.map(p => [p.id, p.state, p.title]), build: () => list.map(p => h('div', { class: 'p q' }, h('h3', null, p.state === 'back' ? 'A pathfinder is back' : 'A pathfinder found no way'), h('div', { class: 'who' }, glyph(p.tool), h('div', null, h('b', null, p.title), `${p.project}, on ${A.machine(p.machine).name}`)),
    h('p', { class: 'words' }, p.state === 'back' ? `${p.ways === 1 ? 'It marked one way' : `It marked ${p.ways} ways`}. It would take: ${p.way}` : p.error), h('div', { class: 'btns' }, p.state === 'back' && h('button', { class: 'b go', onclick: () => readRoute(p.id) }, 'Read the route'), h('button', { class: 'b', onclick: () => away(p, () => {}) }, 'Put it away')))) };
}

// Two parts of the page Patrol.
export const routes = draw => all().length ? [h('h2', { class: 'sub', style: 'margin:26px 0 0' }, 'Pathfinders'), all().map(p => h('div', { class: 'rule', style: 'margin-top:8px' }, h('div', null, h('b', null, p.title), h('small', null, `${p.project}, on ${A.machine(p.machine).name}${p.alone ? ', went by itself' : ''}. ${line(p)}`)), h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => readRoute(p.id) }, p.ways ? 'Read' : 'Look'), h('button', { class: 'b', onclick: () => away(p, draw) }, p.state === 'goes' ? 'Call back' : 'Put away'))))] : [];
export function byItself(draw) {
  const { send, floor } = A.paths || { send: false, floor: 40 }, set = d => A.link.ask('path_set', { send, floor, ...d }).then(() => { Object.assign(A.paths, d); draw(); }, trouble);
  return h('div', { class: 'reach', style: 'margin:0' }, h('p', null, send ? `When an agent goes in circles, a pathfinder goes ahead of it by itself, at most three a day and only with an account that has at least ${floor}% left. You still decide about its route.` : 'A pathfinder goes only when you send it.'),
    send && h('select', { 'aria-label': 'How much must be left', onchange: e => set({ floor: +e.target.value }) }, [...new Set([20, 30, 40, 50, 60, 70, 80, floor])].sort((a, b) => a - b).map(n => h('option', { value: String(n), selected: n === floor }, `${n}% left`))),
    h('button', { class: 'b' + (send ? '' : ' holo'), onclick: () => set({ send: !send }) }, send ? 'Stop that' : 'Let one go by itself'));
}
