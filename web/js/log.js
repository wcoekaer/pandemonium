// What happened: every action, and who did it. And the keys for scripts.
import { h, clock } from './util.js';
import { A, openSession, toast, trouble } from './app.js';
import { open, shut, close, sure } from './panels.js';

const WHO = { you: '', key: 'key', agent: 'agent', officer: 'first officer', mission: 'mission', night: 'night shift', standing: 'your yes to a kind', services: 'live services', voice: 'by voice', patrol: 'by itself', pathfinder: 'by itself' };
const DID = { answer: 'answered', send: 'wrote to', key: 'pressed a key in', start: 'started', reopen: 'opened again', takeover: 'took over', stop: 'closed', rename: 'renamed', fork: 'went back in', sign_in_code: 'signed in to', sign_out: 'signed out of',
  came_in: 'signed in from outside', pass_add: 'got a passkey', pass_invite: 'made a link for a passkey', pass_remove: 'removed a passkey', pass_open: 'changed the door to the outside', door_shut: 'changed the door to the outside:', handover_write: 'asked for a handover from', lessons_set: 'turned the shared memory', lesson_drop: 'threw away a lesson', lesson: 'wrote down a lesson in',
  patrol_nudge: 'told to go on:', patrol_hush: 'called no problem:', patrol_set: 'changed what patrol does by itself', path_send: 'sent a pathfinder ahead of', path_back: 'came back from', path_change: 'changed the route for', path_show: 'showed the way to', path_away: 'put away the route for', path_set: 'changed when pathfinders go by themselves',
  add_profile: 'added an account for', sign_off: 'signed a computer out', add_key: 'made a key', officer_set: 'changed the first officer', left: 'left to you', pass_on: 'passed an answer to', night_set: 'changed the night shift', night_now: 'started a night rule', skipped: 'did not start', shell_set: 'changed claude in every shell', standing_new: 'said yes to a kind in', standing_end: 'ended the yes in', standing_over: 'ended in', service_ill: 'saw trouble with', service_well: 'saw recover:', push_on: 'turned notifications on', push_off: 'turned notifications off', plan: 'planned', approve: 'approved', merge: 'merged', deliver: 'merged into your branch', review: 'reviewed', check: 'checked', drop: 'threw away', link: 'connected', pass: 'passed a message to',
  mission_new: 'started the mission', mission_approve: 'approved the plan of', mission_change: 'changed the plan of', mission_pick: 'chose a solution in', mission_tell: 'sent work back in', mission_skip: 'left a task out of', mission_retry: 'tried again', mission_deliver: 'merged into your branch', mission_stop: 'stopped', mission_discard: 'threw away', step: 'had trouble in' };
const did = what => DID[what] || A.modules.find(m => m.says[what])?.says[what] || what;              // an optional part has words of its own

export function log(filter = '') {
  const field = h('input', { type: 'search', value: filter, placeholder: 'Filter', 'aria-label': 'Filter what happened', style: 'margin-top:14px' }), list = h('div', { class: 'notes' }, h('p', { class: 'none' }, 'Looking it up…'));
  let notes = [];
  const draw = () => {
    const words = field.value.toLowerCase().split(/\s+/).filter(Boolean), found = notes.filter(n => words.every(w => (JSON.stringify(n) + (WHO[n.by] || '')).toLowerCase().includes(w) || did(n.do).includes(w)));
    list.replaceChildren(...(found.length ? found.slice(0, 400).map(n => {
      const s = A.session(n.machine + '/' + n.session);
      return h('div', { class: 'did' + (n.error ? ' wrong' : '') }, h('time', null, clock(n.at)), h('div', null, h('b', null, n.by === 'you' ? n.who : `${n.who} (${WHO[n.by] || n.by})`), ` ${did(n.do)} `, n.title && (s ? h('button', { class: 'to', onclick: () => { close(); openSession(s); } }, n.title) : h('i', null, n.title)), n.machine && ` on ${A.machine(n.machine).name}`,
        n.note && h('p', null, n.note), n.error && h('p', { class: 'bad' }, 'It did not work: ' + n.error)));
    }) : [h('p', { class: 'none' }, notes.length ? 'Nothing like that.' : 'Nothing has been written down yet.')]));
  };
  field.addEventListener('input', draw);
  open(h('div', { class: 'p' }, shut(), h('h1', null, 'What happened'), h('p', { class: 'none', style: 'margin-top:6px' }, 'Everything that was done from here in the last 30 days, by you or for you. Your own messages are not in it.'), field, list), { focus: field });
  A.link.ask('log', { since: A.now() - 30 * 86400, most: 3000 }).then(r => { notes = r.notes.reverse(); draw(); }).catch(e => list.replaceChildren(h('p', { class: 'bad' }, e.message)));
}

export function newKey(siri) {
  const name = h('input', { type: 'text', 'aria-label': 'What is it for?', placeholder: 'What is it for?', value: siri ? 'Siri' : '', maxlength: 60, autocomplete: 'off' }), ok = h('button', { class: 'b holo' }, 'Make the key'), wrong = h('p', { class: 'bad', role: 'alert' }), body = h('div', { class: 'pick', style: 'grid-template-columns:1fr' });
  let may = siri ? 'brief' : 'look';
  const draw = () => body.replaceChildren(...[['brief', 'Only ask what needs you', 'For Siri or another voice: a few sentences, and nothing else'], ['house', 'Home assistant', 'Reads aloud what waits for you, brings back a spoken yes to a harmless command or a no, and can shut the door to the outside. Only at home'], ['look', 'Only look', 'See the sessions, read and search them'], ['work', 'Work with sessions', 'Also start them and write to them, but not say yes to commands'], ['all', 'Everything with sessions', 'Also say yes to commands, use terminals and start sessions that never ask']].map(([id, n, d]) => h('button', { type: 'button', 'aria-pressed': String(id === may), onclick: () => { may = id; draw(); } }, n, h('small', null, d))));
  draw();
  open(h('form', { class: 'p', style: 'width:min(560px,94vw)', onsubmit: async e => {
    e.preventDefault(); wrong.textContent = '';
    try {
      const { key } = await A.link.ask('add_key', { name: name.value.trim(), may });
      if (may === 'brief') return voice(key);
      open(h('div', { class: 'p', style: 'width:min(560px,94vw)' }, shut(), h('h1', null, 'Your new key'), h('p', { style: 'margin-top:8px;color:#c9dadb' }, 'It is shown only this once. Anyone who has it can use it, so keep it like a password.'), h('p', { class: 'cmd', style: 'user-select:all;margin:16px 0' }, key), h('button', { class: 'b holo', onclick: () => navigator.clipboard.writeText(key).then(() => toast('Copied.'), trouble) }, 'Copy it')));
    } catch (x) { wrong.textContent = x.message; }
  } }, shut(), h('h1', null, 'A key for a script'), h('p', { style: 'margin:8px 0 14px;color:#c9dadb' }, 'No key can change accounts, make other keys or sign computers out.'), name, body, wrong, h('div', { class: 'fire' }, h('span'), ok)), { focus: name });
}

// How a phone asks "what needs me?" with its own voice.
function voice(key) {
  const copy = (text, name) => h('div', { class: 'with' }, h('p', { class: 'cmd', style: 'user-select:all;flex:1;margin:0;overflow-wrap:anywhere' }, text), h('button', { class: 'b', onclick: () => navigator.clipboard.writeText(text).then(() => toast(name + ' copied.'), trouble) }, 'Copy'));
  open(h('div', { class: 'p', style: 'width:min(680px,94vw)' }, shut(), h('h1', null, 'Ask Siri what needs you'), h('p', { style: 'margin-top:8px;color:#c9dadb' }, 'The key is shown only this once. It can ask this one question and nothing else.'),
    h('ol', { class: 'stepn' },
      h('li', null, 'On your iPhone, open Shortcuts and tap +. Name the shortcut the way you want to ask, for example “What needs me”.'),
      h('li', { style: 'justify-items:stretch' }, 'Add the action “Get Contents of URL” with this address.', copy(location.origin + '/api/brief', 'Address')),
      h('li', { style: 'justify-items:stretch' }, 'Open its details, and under Headers add “Authorization” with this value.', copy('Bearer ' + key, 'Key')),
      h('li', null, 'Add the action “Speak Text”. It reads the answer aloud.'),
      h('li', null, 'Say “Hey Siri, What needs me”.')),
    h('p', { class: 'keep' }, 'The phone must trust the certificate of this console, and be at home or on your VPN.')));
}
