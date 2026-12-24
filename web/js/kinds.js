// Yes to this kind, for an hour: what it would cover, and what counts now.
import { h, clock } from './util.js';
import { A, openSession, toast, trouble } from './app.js';
import { open, shut, close } from './panels.js';

// What could count for the question a session waits with.
export const offerFor = s => { const o = A.standing?.offers[s.key]; return o && s.ask && o.ask === s.ask.id && o.covers.length ? o : null; };

export function kindFor(s) {
  const o = offerFor(s), wrong = h('p', { class: 'bad', role: 'alert' });
  if (!o) return toast('The question has changed.', true);
  const ok = h('button', { class: 'b holo' }, 'Yes, for an hour');
  open(h('form', { class: 'p', style: 'width:min(640px,94vw)', onsubmit: async e => {
    e.preventDefault(); ok.disabled = true; wrong.textContent = '';
    try { await A.call('standing_new', s, { ask: o.ask }); close(); toast('It counts for an hour. You can end it on the bridge.'); } catch (x) { wrong.textContent = x.message; ok.disabled = false; }
  } }, h('button', { class: 'x', type: 'button', onclick: close }, 'Close'), h('h1', null, 'Yes to this kind, for an hour'),
    h('p', { style: 'margin:8px 0 14px;color:var(--soft)' }, `When “${s.title}” asks for more of this in ${o.folder}, it gets a yes without you:`),
    h('ul', { class: 'covers' }, o.covers.map(c => h('li', null, c))),
    h('div', { class: 'line good' }, h('b', null, 'What may differ'), h('p', { style: 'color:var(--soft)' }, 'Only what stands in ‹ ›. After it, head, tail, grep, wc, cat, sort, uniq, cut, echo and true may show or shorten the result. Everything else asks you as before.')),
    h('div', { class: 'line wrong' }, h('b', null, 'What nobody can promise'), h('p', { style: 'color:var(--soft)' }, 'Such a command runs code of the project, and the agent may have changed that code since you looked.')),
    wrong, h('div', { class: 'fire' }, h('span', null, 'It ends after an hour, after 100 answers, or when the session closes. Each answer is written down.'), ok)), { focus: ok });
}

export function standing() {
  const on = A.standing?.on || [];
  return { mark: on.map(g => [g.session, g.count, g.covers]), build: () => on.map(g => { const s = A.by.get(g.session), [machine, session] = [g.session.slice(0, g.session.indexOf('/')), g.session.slice(g.session.indexOf('/') + 1)]; return h('div', { class: 'p q' }, h('h3', null, `Your yes counts until ${clock(g.until)}`),
    h('p', { class: 'words' }, `${s?.title || 'A session'} may run ${g.covers.join('; ')}. ${g.count === 1 ? 'One answer' : g.count + ' answers'} so far.`),
    h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => A.link.ask('standing_end', { machine, session }).then(() => toast('It asks you again.'), trouble) }, 'End it now'), s && h('button', { class: 'b', onclick: () => openSession(s) }, 'Open'))); }) };
}
