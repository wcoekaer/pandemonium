// What happened: every action, and who did it. And the keys for scripts.
import { h, clock } from './util.js';
import { A, openSession, toast, trouble } from './app.js';
import { open, shut, close, sure } from './panels.js';

const WHO = { you: '', key: 'key', agent: 'agent', officer: 'first officer', mission: 'mission', night: 'night shift' };
const DID = { answer: 'answered', send: 'wrote to', key: 'pressed a key in', start: 'started', reopen: 'opened again', takeover: 'took over', stop: 'closed', rename: 'renamed', fork: 'went back in', sign_in_code: 'signed in to', sign_out: 'signed out of',
  add_profile: 'added an account for', sign_off: 'signed a computer out', add_key: 'made a key', officer_set: 'changed the first officer', left: 'left to you', pass_on: 'passed an answer to', plan: 'planned', approve: 'approved', merge: 'merged', deliver: 'merged into your branch', review: 'reviewed', check: 'checked', drop: 'threw away', link: 'connected', pass: 'passed a message to',
  mission_new: 'started the mission', mission_approve: 'approved the plan of', mission_change: 'changed the plan of', mission_pick: 'chose a solution in', mission_tell: 'sent work back in', mission_skip: 'left a task out of', mission_retry: 'tried again', mission_deliver: 'merged into your branch', mission_stop: 'stopped', mission_discard: 'threw away', step: 'had trouble in' };

export function log(filter = '') {
  const field = h('input', { type: 'search', value: filter, placeholder: 'Filter', 'aria-label': 'Filter what happened', style: 'margin-top:14px' }), list = h('div', { class: 'notes' }, h('p', { class: 'none' }, 'Looking it up…'));
  let notes = [];
  const draw = () => {
    const words = field.value.toLowerCase().split(/\s+/).filter(Boolean), found = notes.filter(n => words.every(w => (JSON.stringify(n) + (WHO[n.by] || '')).toLowerCase().includes(w) || (DID[n.do] || '').includes(w)));
    list.replaceChildren(...(found.length ? found.slice(0, 400).map(n => {
      const s = A.session(n.machine + '/' + n.session);
      return h('div', { class: 'did' + (n.error ? ' wrong' : '') }, h('time', null, clock(n.at)), h('div', null, h('b', null, n.by === 'you' ? n.who : `${n.who} (${WHO[n.by] || n.by})`), ` ${DID[n.do] || n.do} `, n.title && (s ? h('button', { class: 'to', onclick: () => { close(); openSession(s); } }, n.title) : h('i', null, n.title)), n.machine && ` on ${A.machine(n.machine).name}`,
        n.note && h('p', null, n.note), n.error && h('p', { class: 'bad' }, 'It did not work: ' + n.error)));
    }) : [h('p', { class: 'none' }, notes.length ? 'Nothing like that.' : 'Nothing has been written down yet.')]));
  };
  field.addEventListener('input', draw);
  open(h('div', { class: 'p' }, shut(), h('h1', null, 'What happened'), h('p', { class: 'none', style: 'margin-top:6px' }, 'Everything that was done from here in the last 30 days, by you or for you. Your own messages are not in it.'), field, list), { focus: field });
  A.link.ask('log', { since: A.now() - 30 * 86400, most: 3000 }).then(r => { notes = r.notes.reverse(); draw(); }).catch(e => list.replaceChildren(h('p', { class: 'bad' }, e.message)));
}

export function newKey() {
  const name = h('input', { type: 'text', 'aria-label': 'What is it for?', placeholder: 'What is it for?', maxlength: 60, autocomplete: 'off' }), ok = h('button', { class: 'b holo' }, 'Make the key'), wrong = h('p', { class: 'bad', role: 'alert' }), body = h('div', { class: 'pick', style: 'grid-template-columns:1fr' });
  let may = 'look';
  const draw = () => body.replaceChildren(...[['look', 'Only look', 'See the sessions, read and search them'], ['work', 'Work with sessions', 'Also start them and write to them, but not say yes to commands'], ['all', 'Everything with sessions', 'Also say yes to commands, use terminals and start sessions that never ask']].map(([id, n, d]) => h('button', { type: 'button', 'aria-pressed': String(id === may), onclick: () => { may = id; draw(); } }, n, h('small', null, d))));
  draw();
  open(h('form', { class: 'p', style: 'width:min(560px,94vw)', onsubmit: async e => {
    e.preventDefault(); wrong.textContent = '';
    try {
      const { key } = await A.link.ask('add_key', { name: name.value.trim(), may });
      open(h('div', { class: 'p', style: 'width:min(560px,94vw)' }, shut(), h('h1', null, 'Your new key'), h('p', { style: 'margin-top:8px;color:#c9dadb' }, 'It is shown only this once. Anyone who has it can use it, so keep it like a password.'), h('p', { class: 'cmd', style: 'user-select:all;margin:16px 0' }, key), h('button', { class: 'b holo', onclick: () => navigator.clipboard.writeText(key).then(() => toast('Copied.'), trouble) }, 'Copy it')));
    } catch (x) { wrong.textContent = x.message; }
  } }, shut(), h('h1', null, 'A key for a script'), h('p', { style: 'margin:8px 0 14px;color:#c9dadb' }, 'No key can change accounts, make other keys or sign computers out.'), name, body, wrong, h('div', { class: 'fire' }, h('span'), ok)), { focus: name });
}
