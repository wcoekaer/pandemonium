// The first officer: your rules, what it may never do, and what it did.
import { h } from './util.js';
import { A, toast } from './app.js';
import { open, shut } from './panels.js';
import { log } from './log.js';

export async function officer() {
  const root = h('div', { class: 'p', style: 'width:min(820px,94vw)' }, shut(), h('h1', null, 'First officer'), h('p', { class: 'none' }, 'Looking it up…')), wrong = h('p', { class: 'bad', role: 'alert' });
  open(root);
  let set, notes = [];
  try { [set, { notes }] = await Promise.all([A.link.ask('officer'), A.link.ask('log', { since: A.now() - 7 * 86400, most: 5000 })]); } catch (e) { root.lastChild.replaceWith(h('p', { class: 'bad' }, e.message)); return; }
  const said = notes.filter(n => n.by === 'officer' && n.do === 'answer' && !n.error).length;
  const rules = h('textarea', { id: 'rules', value: set.rules, style: 'height:130px', maxlength: 8000 }), scope = new Set(set.projects);
  const save = async on => {
    wrong.textContent = '';
    try { await A.link.ask('officer_set', { on, rules: rules.value, projects: [...scope] }); toast(on ? 'The first officer is on duty.' : 'The first officer is off duty. Every question comes to you.'); officer(); } catch (e) { wrong.textContent = e.message; }
  };
  const projects = [...new Set([...A.projects, ...A.sessions.map(s => s.project)])], chips = h('div', { class: 'chips' });
  const draw = () => chips.replaceChildren(h('button', { type: 'button', 'aria-pressed': String(!scope.size), onclick: () => { scope.clear(); draw(); } }, 'All projects'), ...projects.map(p => h('button', { type: 'button', 'aria-pressed': String(scope.has(p)), onclick: () => { scope.has(p) ? scope.delete(p) : scope.add(p); draw(); } }, p)));
  draw();
  root.replaceChildren(shut(), h('h1', null, 'First officer'),
    h('p', { style: 'margin:8px 0 16px;color:#c9dadb' }, set.on ? `On duty. It answered ${said === 1 ? 'one question' : said + ' questions'} for you in the last 7 days.` : 'Off duty. When it is on, it answers routine questions of your agents by the rules you write here. You get five seconds to answer first.'),
    h('label', { for: 'rules' }, 'Your rules'), h('div', { style: 'margin:6px 0 16px' }, rules), h('label', null, 'Where'), chips,
    h('div', { class: 'line wrong', style: 'margin-top:18px' }, h('b', null, 'Always yours, whatever the rules say'), h('p', { style: 'color:#c9dadb' }, 'Commands that do more than read, build or test. Edits, trust, sign-ins, network access. Anything about merging, pushing, deploying, deleting, money, accounts or secrets. Answers that count for longer than this once.')),
    wrong, h('div', { class: 'fire' }, h('span', null, h('button', { class: 'more', onclick: () => log('first officer') }, 'See its answers')), h('div', { class: 'btns', style: 'margin:0' }, set.on && h('button', { class: 'b', onclick: () => save(false) }, 'Off duty'), h('button', { class: 'b holo', onclick: () => save(true) }, set.on ? 'Save the rules' : 'Put it on duty'))));
  rules.focus();
}
