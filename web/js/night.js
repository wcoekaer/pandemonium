// The night shift: rules that start missions while you are away, and what came of them in the morning.
import { h } from './util.js';
import { A, toast, trouble } from './app.js';
import { open, shut, close, foldersOf } from './panels.js';
import { missions, says } from './missions.js';

const WHEN = { time: 'At a time', fails: 'When a command fails', new: 'When a command prints something new' };
const field = (label, input) => h('label', { class: 'fld' }, h('span', null, label), input);
const select = (value, list, onchange, label) => h('select', { 'aria-label': label, onchange: e => onchange(e.target.value) }, list.map(([v, n]) => h('option', { value: v, selected: v === value }, n)));
const about = r => (r.when === 'time' ? `At ${r.at}` : `${r.when === 'fails' ? 'When this fails' : 'When this prints something new'}: ${r.command}`) + `, on ${A.machine(r.machine).name} in ${r.folder}`;

export async function nightShift() {
  let set;
  try { set = await A.link.ask('night'); } catch (e) { return trouble(e); }
  const wrong = h('p', { class: 'bad', role: 'alert' }), list = h('div', { class: 'rules' }), num = (key, min, max, label) => h('input', { type: 'number', min, max, value: set[key], 'aria-label': label, oninput: e => { set[key] = Math.round(+e.target.value); } }), time = (key, label) => h('input', { type: 'time', value: set[key], 'aria-label': label, oninput: e => { set[key] = e.target.value; } });
  const save = async (more, done) => {
    wrong.textContent = '';
    try { await A.link.ask('night_set', { ...set, ...more }); Object.assign(set, await A.link.ask('night')); draw(); toast(done); return true; } catch (e) { wrong.textContent = e.message; return false; }
  };
  const duty = h('div', { class: 'btns', style: 'margin:0' });
  const draw = () => {
    list.replaceChildren(...(set.rules.length ? set.rules.map((r, i) => h('div', { class: 'rule' + (r.on ? '' : ' off') }, h('div', null, h('b', null, r.name), h('small', null, about(r))), h('div', { class: 'btns', style: 'margin:0' },
      h('button', { class: 'b', onclick: () => edit(set, i, save) }, 'Change'), h('button', { class: 'b', onclick: async e => { e.target.disabled = true; try { const g = await A.link.ask('night_now', { rule: r.id }, 120); close(); missions.open(g.mission); } catch (x) { wrong.textContent = x.message; e.target.disabled = false; } } }, 'Start it now')))) : [h('p', { class: 'none' }, 'No rules yet. A rule says when an agent starts, where, and what it should do.')]));
    duty.replaceChildren(...[set.on && h('button', { class: 'b', onclick: () => save({ on: false }, 'The night shift is off.') }, 'Turn it off'), h('button', { class: 'b holo', onclick: () => save({ on: true }, 'The night shift is on.') }, set.on ? 'Save' : 'Turn it on')].filter(Boolean));
  };
  draw();
  open(h('div', { class: 'p', style: 'width:min(860px,94vw)' }, shut(), h('h1', null, 'Night shift'),
    h('p', { style: 'margin:8px 0 16px;color:#c9dadb' }, 'Agents start by themselves in these hours. Each one works in its own copy of the code, its result is checked and reviewed by the other kind of agent, and nothing reaches your branch without your click.'),
    h('div', { class: 'in4' }, field('From', time('from', 'From')), field('To', time('to', 'To')), field('Missions a night, at most', num('most', 1, 20, 'Missions a night, at most')), field('Stop when less than this % of the account is left', num('floor', 0, 90, 'Percent that must be left'))),
    list, h('button', { class: 'b', onclick: () => edit(set, -1, save) }, 'New rule'), wrong, h('div', { class: 'fire' }, h('span', null, 'Building and testing runs code on your machines. The commands of your rules run as you.'), duty)));
}

function edit(set, i, save) {
  const up = A.machines.filter(m => m.up), r = i < 0 ? { name: '', on: true, when: 'fails', at: '01:00', command: '', every: 30, machine: up[0]?.id, folder: '', check: '', tool: 'claude', rules: 'edits', kind: 'one', text: '' } : { ...set.rules[i], at: set.rules[i].at || '01:00', every: set.rules[i].every || 30 };
  if (!A.machines.some(m => m.id === r.machine)) r.machine = up[0]?.id;
  const wrong = h('p', { class: 'bad', role: 'alert' }), body = h('div', { class: 'rulebox' }), seen = h('pre', { class: 'cmd', hidden: true }), ok = h('button', { class: 'b holo' }, 'Save the rule');
  const text = (key, label, more) => field(label, h('input', { type: 'text', value: r[key], autocomplete: 'off', spellcheck: false, oninput: e => { r[key] = e.target.value; }, ...more }));
  const probe = async b => {
    b.disabled = true; seen.hidden = false; seen.textContent = 'It runs…';
    try { const g = await A.link.ask('night_probe', { machine: r.machine, folder: r.folder, command: r.command }, 330); seen.textContent = `${g.late ? 'It took too long.' : g.ok ? 'It worked.' : 'It failed.'} ${r.when === 'fails' ? g.ok ? 'Nothing would start.' : 'An agent would start.' : ''}\n${g.output || '(no output)'}`; } catch (e) { seen.textContent = e.message; }
    b.disabled = false;
  };
  const draw = () => body.replaceChildren(
    h('div', { class: 'in3' }, text('name', 'Name', { maxlength: 60, placeholder: 'Keep the tests green' }), field('Begins', select(r.when, Object.entries(WHEN), v => { r.when = v; draw(); }, 'Begins')), r.when === 'time' ? field('Time', h('input', { type: 'time', value: r.at, oninput: e => { r.at = e.target.value; } })) : field('Looks every … minutes', h('input', { type: 'number', min: 5, max: 720, value: r.every, oninput: e => { r.every = Math.round(+e.target.value); } }))),
    h('div', { class: 'in2' }, field('Machine', select(r.machine, A.machines.map(m => [m.id, m.name]), v => { r.machine = v; draw(); }, 'Machine')), text('folder', 'Folder', { list: 'nightfolders', placeholder: '~/git/shop' })), h('datalist', { id: 'nightfolders' }, foldersOf(r.machine).map(([f]) => h('option', { value: f }))),
    ...(r.when === 'time' ? [] : [h('div', { class: 'with' }, text('command', 'Command to look with', { placeholder: r.when === 'fails' ? 'make test' : 'gh issue list --label bug' }), h('button', { class: 'b', type: 'button', onclick: e => probe(e.target) }, 'Try it')), seen]),
    field('What the agent should do', h('textarea', { value: r.text, style: 'height:96px', oninput: e => { r.text = e.target.value; }, placeholder: r.when === 'time' ? 'Go through the open TODO notes and settle one that is small and clear.' : 'Find out why, and fix it. Add a test if there was none.' })),
    text('check', 'Command that proves the result', { placeholder: 'make test' }),
    h('div', { class: 'in3' }, field('Agent', select(r.tool, [['claude', 'Claude'], ['codex', 'Codex']], v => { r.tool = v; }, 'Agent')), field('How', select(r.kind, [['one', 'One agent does it'], ['plan', 'Make a plan that waits for me']], v => { r.kind = v; }, 'How')), field('Rules', select(r.rules, [['edits', 'Accept edits, ask for the rest'], ['auto', 'Auto: Claude checks its own actions']], v => { r.rules = v; }, 'Rules'))));
  draw();
  const keep = async rules => { wrong.textContent = ''; ok.disabled = true; try { await A.link.ask('night_set', { ...set, rules }); nightShift(); } catch (e) { wrong.textContent = e.message; ok.disabled = false; } };
  open(h('form', { class: 'p', style: 'width:min(760px,94vw)', onsubmit: e => { e.preventDefault(); keep(i < 0 ? [...set.rules, r] : set.rules.map((o, n) => n === i ? r : o)); } }, h('button', { class: 'x', type: 'button', onclick: () => nightShift() }, 'Back'), h('h1', null, i < 0 ? 'New rule' : 'Change the rule'), body, wrong,
    h('div', { class: 'fire' }, h('div', { class: 'btns', style: 'margin:0' }, i >= 0 && h('button', { class: 'b', type: 'button', onclick: () => keep(set.rules.filter((_, n) => n !== i)) }, 'Delete it'), i >= 0 && h('button', { class: 'b', type: 'button', onclick: () => keep(set.rules.map((o, n) => n === i ? { ...o, on: !o.on } : o)) }, r.on ? 'Pause it' : 'Use it again')), ok)));
}

// The card on the bridge, until you have seen it.
export function morning() {
  const n = A.night, list = n && !n.now ? n.report : [];
  if (!list.length) return { mark: '', build: () => [] };
  const by = new Map((A.missions || []).map(m => [m.id, m]));
  return { mark: list.map(x => [x.name, x.state, by.has(x.mission) && says(by.get(x.mission))]), build: () => [h('div', { class: 'p q' }, h('h3', null, 'The night shift'), list.map(x => { const m = by.get(x.mission); return m ? h('button', { class: 'net', onclick: () => missions.open(m.id) }, h('b', null, x.name), h('small', null, `Started because ${x.why}. ${says(m)}`)) : h('div', { class: 'net' }, h('b', null, x.name), h('small', null, x.mission ? 'The mission was thrown away.' : `Did not start: ${x.why}.`)); }), h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => A.link.ask('night_thanks').catch(trouble) }, 'I have seen it')))] };
}
