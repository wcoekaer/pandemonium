// After a machine restarted: the sessions that were open there, opened again when you say so.
import { h, glyph, ago } from './util.js';
import { A, render, toast, trouble } from './app.js';
import { open, shut, close, RULES } from './panels.js';

const soft = 'color:var(--soft)', many = n => n === 1 ? 'One session was' : `${n} sessions were`, rule = (s, id) => (RULES[s.tool].find(r => r[0] === id) || [])[1] || 'Rules that are not known';
const why = o => o.why === 'tmux' ? `The tmux server on ${A.machine(o.machine).name} ended` : `${A.machine(o.machine).name} restarted`;
const go = (o, sessions) => A.link.ask('revive_open', { machine: o.machine, ...(sessions ? { sessions } : {}) }).then(() => toast('Opening them, one after another.'), trouble);
const drop = o => A.link.ask('revive_drop', { machine: o.machine }).then(() => toast('They are still in the list of closed sessions.'), trouble);

function choose(o) {
  const picked = new Map(o.sessions.map(s => [s.id, { on: true, mode: s.back }])), rows = h('div', { class: 'hosts' }), ok = h('button', { class: 'b holo', onclick: () => { const list = [...picked].filter(([, p]) => p.on).map(([id, p]) => ({ id, mode: p.mode })); close(); go(o, list); } });
  const draw = () => {
    const n = [...picked.values()].filter(p => p.on).length, free = o.sessions.filter(s => { const p = picked.get(s.id); return p.on && ['all', 'auto'].includes(p.mode); }).length;
    ok.disabled = !n; ok.textContent = n === 1 ? 'Open it' : `Open ${n}`; note.textContent = free ? `${free === 1 ? 'One of them' : free + ' of them'} will do things without asking you.` : 'They come back with their conversation, folder and account.';
    rows.replaceChildren(...o.sessions.map(s => { const p = picked.get(s.id); return h('div', { class: 'host revive' + (p.on ? '' : ' off') },
      h('button', { class: 'pickone', role: 'checkbox', 'aria-checked': String(p.on), onclick: () => { p.on = !p.on; draw(); } }, glyph(s.tool), h('span', null, h('b', null, s.title), h('small', null, `${s.folder}, ${ago(A.now() - s.last).replace('now', 'less than a minute')} ago`), s.wrong && h('small', { class: 'bad' }, s.wrong))),
      h('span', null, h('select', { 'aria-label': 'Rules for ' + s.title, onchange: e => { p.mode = e.target.value; draw(); } }, RULES[s.tool].map(([id, name]) => h('option', { value: id, selected: id === p.mode }, name))), s.mode !== p.mode && h('small', null, 'It had: ' + rule(s, s.mode)))); }));
  };
  const note = h('span'), had = o.sessions.filter(s => s.mode && s.mode !== s.back);
  open(h('div', { class: 'p', style: 'width:min(820px,94vw)' }, shut(), h('h1', null, why(o)), h('p', { style: 'margin:8px 0 14px;' + soft }, `${many(o.sessions.length)} open there. Choose which ones to open again, and with which rules.`),
    had.length > 0 && h('p', { style: 'margin:0 0 14px' }, `${had.length === 1 ? 'One did' : had.length + ' did'} things without asking. They come back asking, unless you give that back. `, h('button', { class: 'more', onclick: () => { for (const s of had) picked.get(s.id).mode = s.mode; draw(); } }, 'Give back the rules they had')),
    rows, h('div', { class: 'fire' }, note, ok)));
  draw();
}

export function reviveCard() {
  const list = A.revive || [];
  return { mark: list.map(o => [o.machine, o.at, o.opens, o.sessions.map(s => [s.id, s.wrong]), A.machine(o.machine).up]), build: () => list.map(o => {
    const n = o.sessions.length, busy = o.sessions.find(s => s.id === o.opens), wrong = o.sessions.filter(s => s.wrong), free = o.sessions.filter(s => s.back !== s.mode && s.mode).length, up = A.machine(o.machine).up;
    return h('div', { class: 'p q' }, h('h3', null, why(o)), h('p', { class: 'words' }, `${many(n)} open there: ${o.sessions.slice(0, 4).map(s => s.title).join(', ')}${n > 4 ? ` and ${n - 4} more` : ''}.${free ? ` ${free === 1 ? 'One' : free} did things without asking, and will ask you again.` : ''}`),
      wrong.length > 0 && !o.opens && h('p', { class: 'words bad' }, `${wrong[0].title}: ${wrong[0].wrong}`),
      o.opens ? h('p', { class: 'words' }, `Opening ${busy ? busy.title : 'the next one'}…`) : h('div', { class: 'btns' }, up && h('button', { class: 'b go', onclick: e => { e.target.disabled = true; go(o).finally(render); } }, n === 1 ? 'Open it again' : 'Open them all again'), up && h('button', { class: 'b', onclick: () => choose(o) }, 'Choose'), h('button', { class: 'b', onclick: () => drop(o) }, 'Not now')));
  }) };
}
