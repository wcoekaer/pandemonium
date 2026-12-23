// Two agents that talk: pass an answer on once, or let it go back and forth for a number of messages.
import { h, glyph } from './util.js';
import { A, openSession, place, toast, trouble } from './app.js';
import { open, shut, close, launch, foldersOf } from './panels.js';

const at = s => ({ machine: s.machine, session: s.id });

export function passOn(from, to) {
  const others = A.sessions.filter(s => s.key !== from.key && s.write && A.machine(s.machine).up).sort((a, b) => (b.project === from.project) - (a.project === from.project) || b.last - a.last);
  if (to && !to.write) return trouble(new Error(`${to.title} runs in a plain terminal, so nothing can be sent to it. Take it over first.`));
  if (!to && !others.length) return trouble(new Error('There is no other session that can be written to.'));
  const who = to ? null : h('select', { 'aria-label': 'To whom' }, others.map(s => h('option', { value: s.key }, `${s.title}, ${place(s)}`)));
  const rounds = h('select', { 'aria-label': 'How often' }, [[1, 'Pass its last answer on, once'], ...(from.write ? [4, 6, 10, 20].map(n => [n, `Let them talk, ${n} messages at most`]) : [])].map(([v, n]) => h('option', { value: v }, n)));
  const note = h('textarea', { 'aria-label': 'What should come of it?', placeholder: 'What should come of it? For example: agree on the format of the answer. You can leave this empty.', style: 'height:84px;margin-top:10px', maxlength: 700 });
  const said = h('p', { class: 'cmd', style: 'max-height:150px;overflow:auto;white-space:pre-wrap' }, 'Looking it up…'), wrong = h('p', { class: 'bad', role: 'alert' }), ok = h('button', { class: 'b holo' }, 'Pass it on');
  open(h('form', { class: 'p duo', style: 'width:min(620px,94vw)', onsubmit: async e => {
    e.preventDefault(); ok.disabled = true; wrong.textContent = '';
    const b = to || A.by.get(who.value);
    try { await A.link.ask('pass_on', { a: at(from), b: at(b), rounds: +rounds.value, note: note.value }); close(); toast(+rounds.value === 1 ? `${b.title} has it.` : 'They are talking now.'); } catch (x) { wrong.textContent = x.message; ok.disabled = false; }
  } }, shut(), h('h1', { style: 'font-size:22px' }, to ? `From ${from.title} to ${to.title}` : `Pass on what ${from.title} said`), said, who, rounds, note, wrong, h('div', { class: 'fire' }, h('span', null, 'Each of them keeps its own rules. Neither can say yes for you.'), ok)), { focus: who || rounds });
  A.link.ask('last_words', at(from)).then(r => { said.textContent = r.text || 'It has not said anything yet.'; ok.disabled = !r.text; }).catch(x => { said.textContent = x.message; });
}

// An agent was dropped on a machine: start there with what it said last.
export async function carry(from, machine) {
  let text = '';
  try { text = (await A.link.ask('last_words', at(from))).text; } catch (e) { trouble(e); }
  const cwd = foldersOf(machine).find(([, [project]]) => project === from.project)?.[0];
  launch({ machine, cwd, text: text ? `Go on with this. It is what another agent, "${from.title}", said last:\n\n${text}` : '' });
}

export function talking() {
  const list = A.talks || [];
  return { mark: list.map(t => [t.id, t.left, t.state, t.error, t.turn]), build: () => list.map(t => {
    const side = x => { const s = A.by.get(x.machine + '/' + x.session); return h('div', { class: 'who' }, s ? glyph(s.tool) : null, s ? h('button', { onclick: () => openSession(s) }, h('b', null, s.title), place(s)) : h('span', null, x.title)); }, on = t.state === 'talking', done = t.of - t.left;
    return h('div', { class: 'p q ' + (on ? 'live' : '') }, h('h3', null, on ? 'Two agents are talking' : t.state === 'done' ? 'Two agents have talked' : 'The talk has stopped'), side(t.a), side(t.b), h('p', { class: 'words' + (t.error ? ' bad' : '') }, t.error || `${done} of ${t.of} messages${t.state === 'done' ? '. The last one sums it up for you.' : ''}`),
      h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => A.link.ask('pass_stop', { talk: t.id }).catch(trouble) }, on ? 'Stop them' : 'Done')));
  }) };
}
