// Loose ends: what sessions left in the folders where they worked, not committed, not pushed, or with tests that failed.
import { h, ago, clock } from './util.js';
import { A, openSession, render, trouble } from './app.js';
import { open, shut, close, launch } from './panels.js';

const soft = 'color:var(--soft)', many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`, old = t => ago(Math.max(0, A.now() - t)).replace('now', 'less than a minute');
export const TESTS = { failed: 'failed', passed: 'passed', unknown: 'ended, but it is not known how' };
// The name of a file is chosen by whoever made it: one line, not too long, and in quotes.
const named = (n, most = 80) => `“${String(n).replace(/["“”„‟«»]/g, '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').slice(0, most)}”`;
const list = (title, rows, more = 0) => h('details', null, h('summary', null, title), h('ul', null, rows.map(([a, b]) => h('li', null, a, b && h('small', null, b)))), more > 0 && h('p', { class: 'none' }, `And ${more} more.`));

// What a new session is asked first. You see it, and can change it, before anything starts.
export function words(r) {
  const what = [r.files && `${many(r.files, 'file')} ${r.files === 1 ? 'is' : 'are'} not committed (${r.names.slice(0, 8).map(n => named(n[0])).join(', ')}${r.files > 8 ? ' and more' : ''})`, r.commits && `${many(r.commits, 'commit')} on ${named(r.branch)} ${r.commits === 1 ? 'is' : 'are'} not pushed`, ...r.branches.map(([n, c]) => `the branch ${named(n)} has ${many(c, 'commit')} that ${c === 1 ? 'is' : 'are'} only here`)].filter(Boolean);
  return `In this folder something was left behind: ${what.join('; ') || 'the last tests failed'}.${r.tests?.state === 'failed' ? ` The last tests failed: ${named(r.tests.command, 200)}${r.tests.said ? ', and their output says ' + named(r.tests.said, 140) : ''}.` : ''} Look at it, and tell me in a few sentences what it is, whether it is finished, and what you suggest. Do not commit, push, change or throw away anything before I say so.`;
}
const past = (r, w) => A.by.get(r.machine + '/' + w.id) || { helpers: [], ask: null, write: true, model: '', context: 0, state: 'closed', say: '', machine: r.machine, id: w.id, key: r.machine + '/' + w.id, tool: w.tool, title: w.title || 'A session', project: r.project, folder: r.folder, cwd: r.cwd, last: w.at };

function place(r) {
  const w = r.who[0], to = x => h('button', { class: 'more', onclick: () => { close(); openSession(past(r, x)); } }, x.title || 'a session'), did = x => [x.files && many(x.files, 'file'), x.commits && many(x.commits, 'commit')].filter(Boolean).join(' and '), t = r.tests;
  return h('div', { class: 'dayof' }, h('h2', null, r.project, h('small', null, `${A.machine(r.machine).name}, ${r.folder}${r.branch && r.branch !== '(detached)' ? ', branch ' + r.branch : ''}`)),
    r.files > 0 && h('div', { class: 'line yours' }, h('b', null, `${many(r.files, 'file')} not committed`), r.newest > 0 && h('span', { style: soft }, `the newest change is ${old(r.newest)} old${r.oldest < r.newest - 3600 ? `, the oldest ${old(r.oldest)}` : ''}`), list('Which ones', r.names.map(([n, at]) => [n, at ? old(at) + ' old' : 'deleted']), r.files - r.names.length)),
    r.commits > 0 && h('div', { class: 'line yours' }, h('b', null, `${many(r.commits, 'commit')} not pushed`), r.last[0] && h('span', { style: soft }, `the last one is ${old(+r.last[0][1])} old`), list('Which ones', r.last.map(c => [c[2], old(+c[1]) + ' old']), r.commits - r.last.length)),
    r.branches.map(([n, c, at]) => h('div', { class: 'line' }, h('b', null, `Branch ${n}`), h('span', { style: soft }, `${many(c, 'commit')} only here, ${old(at)} old`))),
    t && h('div', { class: 'line' + (t.state === 'failed' ? ' wrong' : t.state === 'passed' ? ' good' : '') }, h('b', null, `The last tests ${TESTS[t.state]}`), h('span', { style: soft }, `${old(t.at)} ago, as an agent saw it`), h('p', { class: 'none' }, t.command + (t.said ? ': ' + t.said : ''))),
    r.remote === false && r.files > 0 && h('p', { class: 'none' }, 'It has no server to push to.'),
    r.busy && h('p', { class: 'none' }, 'An agent works there now.'),
    w && h('p', { class: 'none' }, w.sure ? 'Left by ' : 'Probably left by ', r.who.map((x, i) => [i ? ', ' : '', to(x), did(x) && ` (${did(x)})`])),
    h('div', { class: 'btns' }, w && h('button', { class: 'b', onclick: () => { close(); openSession(past(r, w)); } }, 'Open the session'), h('button', { class: 'b', onclick: () => launch({ machine: r.machine, cwd: r.cwd, text: words(r) }) }, 'Start one there')));
}

export async function looseEnds(how = 'ends') {
  const root = h('div', { class: 'p', style: 'width:min(860px,94vw)' }), head = [shut(), h('h1', null, 'Loose ends')];
  root.replaceChildren(...head, h('p', { class: 'none' }, how === 'ends' ? 'Looking it up…' : 'Every machine is looking. This can take a minute…')); open(root);
  try {
    const { machines } = await A.link.ask(how, {}, 180), repos = machines.flatMap(m => m.repos), at = r => Math.max(r.newest || 0, +(r.last?.[0]?.[1] || 0), ...(r.branches || []).map(b => b[2]));
    const loose = repos.filter(r => r.loose).sort((a, b) => a.busy - b.busy || at(b) - at(a)), failed = repos.filter(r => !r.loose && !r.trouble && r.tests?.state === 'failed'), odd = repos.filter(r => r.trouble), tidy = repos.filter(r => !r.loose && !r.trouble && !failed.includes(r)), seen = machines.filter(m => m.at), part = odd.length > 0 || machines.some(m => m.trouble || m.late || !m.up);
    root.replaceChildren(...[...head, h('p', { style: 'margin:8px 0 4px;' + soft }, `${loose.length ? `In ${many(loose.length, 'folder')} something is not committed or not pushed.` : seen.length ? part ? 'Nothing was left in the folders that were looked at, but not all of them could be looked at.' : tidy.some(r => r.remote === false) ? 'Everything is committed where your agents worked, and pushed where there is a server.' : 'Everything is committed and pushed where your agents worked.' : 'No machine has looked yet.'} It covers the folders where agents worked in the last three weeks, without stashes, branches older than a month, and what a Mac keeps in Documents, Desktop, Downloads or Library. Pandemonium only looks: it runs no tests, fetches nothing and changes nothing.`),
      ...loose.map(place), failed.length > 0 && h('h2', { class: 'sub', style: 'margin-top:26px' }, 'Tidy, but the last tests failed'), ...failed.map(place),
      odd.length > 0 && h('div', { class: 'dayof' }, h('h2', null, 'Could not look'), odd.map(r => h('p', { class: 'none' }, `${r.folder} on ${A.machine(r.machine).name}: ${r.trouble}`))),
      tidy.length > 0 && h('div', { class: 'dayof' }, list(`${many(tidy.length, 'more folder')} ${tidy.length === 1 ? 'is' : 'are'} tidy`, tidy.map(r => [`${r.project}, ${r.folder}`, `${A.machine(r.machine).name}${r.tests ? `, last tests ${TESTS[r.tests.state]}` : ''}${r.remote === false ? ', no server to push to' : ''}`]))),
      ...machines.filter(m => m.trouble || !m.up || m.late).map(m => h('p', { class: 'none' }, `${m.name}: ${m.trouble || (m.up ? 'there was too much to look at in one go. It goes on the next time.' : 'not connected.')}`)),
      h('div', { class: 'fire' }, h('span', null, seen.length ? `Looked at ${clock(Math.min(...seen.map(m => m.at)))}.` : ''), h('button', { class: 'b', onclick: () => looseEnds('ends_now') }, 'Look again'))].flat(9).filter(Boolean));
  } catch (e) { root.lastChild.replaceWith(h('p', { class: 'bad' }, e.message)); }
}

// One small card on the bridge, not more often than once a day.
export function endsCard() {
  const e = A.ends, tip = e && A.now() - (A.memory.ends || 0) > 86400 ? e : null, later = () => { A.remember('ends', Math.floor(A.now())); render(); };
  return { mark: tip && [tip.count, tip.names], build: () => tip ? [h('div', { class: 'p q' }, h('h3', null, tip.count === 1 ? `Something was left in ${tip.names[0]}` : `Something was left in ${tip.count} folders`),
    h('p', { class: 'words' }, `${[tip.files && many(tip.files, 'file') + ' not committed', tip.commits && many(tip.commits, 'commit') + ' not pushed'].filter(Boolean).join(', ') || 'A branch that is only there'}${tip.count > 1 ? `: ${tip.names.join(', ')}${tip.count > 3 ? ' and more' : ''}` : ''}.`),
    h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => { later(); looseEnds().catch(trouble); } }, 'Look at it'), h('button', { class: 'b', onclick: later }, 'Not today')))] : [] };
}
