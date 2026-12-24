// Patrol: what is stuck, with the evidence and one button that fits. A card on the bridge, a part of the session's side, and a page with everything.
import { h, glyph, ago, clock } from './util.js';
import { A, move, openSession, place, render, toast, trouble } from './app.js';
import { open, shut, close } from './panels.js';
import { handOver } from './handover.js';
import { onItsWay, readRoute, send, routes, byItself } from './pathfinder.js';

const soft = 'color:var(--soft)';
export const KIND = { circles: 'goes in circles', stopped: 'has stopped', silent: 'says nothing new', left: 'left off halfway', waits: 'waits for your answer', crowd: 'shares a folder', full: 'has little room left' };
const key = f => f.machine + '/' + f.session, at = f => ({ machine: f.machine, session: f.session, kind: f.kind });
export const found = () => A.patrol?.found || [];
// The bridge has a question, a session that failed and two in the same file already.
const mine = f => f.kind !== 'waits' && !f.same && A.by.get(key(f))?.state !== 'failed';
export const stuck = () => new Map(found().filter(mine).reverse().map(f => [key(f), f.kind]));

const hush = (f, on = true) => A.link.ask('patrol_hush', { ...at(f), on }).catch(trouble);
// One button that fits what is wrong.
function act(f) {
  const s = A.by.get(key(f)), go = (label, does) => h('button', { class: 'b', onclick: () => { close(); does(); } }, label), p = s && onItsWay(s);
  if (!s) return null;
  if (p && f.kind !== 'waits') return go(p.state === 'back' ? 'Read the route' : 'See the pathfinder', () => readRoute(p.id));
  return { answer: () => go('Answer it', () => openSession(s)), path: () => go('Send a pathfinder', () => send(s)), hand: () => go(`Hand over to ${s.tool === 'claude' ? 'Codex' : 'Claude'}`, () => handOver(s).catch(trouble)),
    nudge: () => go('Tell it to go on', () => A.link.ask('patrol_nudge', at(f)).then(() => toast('It was told to go on.'), trouble)), account: () => go('Use another account', () => move(s, f.to)) }[f.button]?.() || go('Open it', () => openSession(s));
}
const since = f => (ago(A.now() - f.since) + '').replace('now', 'less than a minute');
const says = f => `${f.words}${f.resets > A.now() ? ` It is used up until ${clock(f.resets)}.` : ''}`;

export function patrolCard() {
  const list = found().filter(mine), few = list.slice(0, 3);
  return { mark: [list.length, few.map(f => [f.key, f.title, f.words, f.proof, f.button, f.resets > A.now(), since(f), onItsWay(A.by.get(key(f)) || f)?.state])], build: () => list.length ? [h('div', { class: 'p q patrol' }, h('h3', null, list.length === 1 ? 'Patrol found one to look at' : `Patrol found ${list.length} to look at`),
    few.map(f => h('div', { class: 'post' }, h('div', { class: 'who' }, glyph(A.by.get(key(f))?.tool || 'claude'), h('button', { onclick: () => { const s = A.by.get(key(f)); if (s) openSession(s); } }, h('b', null, f.title), place(f))),
      h('p', null, says(f), h('small', null, ` For ${since(f)}.`)), h('div', { class: 'btns' }, act(f), h('button', { class: 'b', onclick: () => hush(f) }, 'Not a problem')))),
    h('button', { class: 'more', onclick: () => patrol() }, list.length > 3 ? `All ${list.length}, and why` : 'Why'))] : [] };
}

// Beside a conversation: what patrol says about this one.
export function patrolSide(s) {
  const list = found().filter(f => key(f) === s.key && f.kind !== 'waits');
  return { path: list.some(f => f.button === 'path' || f.button !== 'open' && onItsWay(s)), mark: list.map(f => [f.key, f.words, f.proof, f.button, since(f), onItsWay(s)?.state]), build: () => list.map(f => h('div', { class: 'p' }, h('h2', null, `It ${KIND[f.kind]}`), h('p', { class: 'none' }, `${says(f)} For ${since(f)}.`), f.proof && h('p', { class: 'cmd proofline' }, f.proof), h('div', { class: 'btns' }, f.button !== 'open' && act(f), h('button', { class: 'b', onclick: () => hush(f) }, 'Not a problem')))) };
}

export async function patrol() {
  const root = h('div', { class: 'p', style: 'width:min(860px,94vw)' }, shut(), h('h1', null, 'Patrol'), h('p', { class: 'none' }, 'Looking it up…'));
  open(root);
  const draw = async () => {
    let got;
    try { got = await A.link.ask('patrol'); } catch (e) { root.lastChild.replaceWith(h('p', { class: 'bad' }, e.message)); return; }
    if (!root.isConnected) return;
    const again = (what, d) => A.link.ask(what, d).then(draw, e => { trouble(e); draw(); });
    const one = (f, off) => { const s = A.by.get(key(f)); return h('div', { class: 'dayof' + (off ? ' off' : '') }, h('h2', null, `${f.title} ${KIND[f.kind]}`, h('small', null, `${place(f)}, for ${since(f)}`)), h('p', { style: soft }, says(f)),
      f.proof && h('p', { class: 'cmd proofline' }, f.proof),
      h('div', { class: 'btns' }, off ? h('button', { class: 'b', onclick: () => again('patrol_hush', { ...at(f), on: false }) }, 'Show it again') : [act(f), s && !/open|answer/.test(f.button) && h('button', { class: 'b', onclick: () => { close(); openSession(s); } }, 'Open it'), h('button', { class: 'b', onclick: () => again('patrol_hush', { ...at(f), on: true }) }, 'Not a problem')])); };
    root.replaceChildren(...[shut(), h('h1', null, 'Patrol'),
      h('p', { style: 'margin:8px 0 4px;' + soft }, `${got.found.length ? '' : 'Nobody is stuck. '}Once a minute patrol walks past every session on every machine. It asks no model and changes nothing. “Not a problem” keeps one quiet until something about it changes. Missions watch their own agents.`),
      got.found.map(f => one(f)), got.hushed.length > 0 && h('details', { style: 'margin-top:20px' }, h('summary', { class: 'sub' }, got.hushed.length === 1 ? 'One that you called no problem' : `${got.hushed.length} that you called no problem`), got.hushed.map(f => one(f, true))),
      ...routes(draw), h('h2', { class: 'sub', style: 'margin:26px 0 8px' }, 'What may happen without you'),
      h('div', { class: 'reach', style: 'margin:0 0 8px' }, h('p', null, got.nudge ? 'A session that stopped halfway is told once to go on. Never one that has a question for you.' : 'Nobody is told to go on unless you press the button.'), h('button', { class: 'b' + (got.nudge ? '' : ' holo'), onclick: () => again('patrol_set', { nudge: !got.nudge }) }, got.nudge ? 'Stop that' : 'Let patrol tell them once')),
      byItself(draw)].flat(9).filter(Boolean));
  };
  await draw();
}
