// What only looks: the summary of the day, live services, where the effort goes, and why agents keep asking.
import { h, svg, ago, clock } from './util.js';
import { A, openSession, render, toast, trouble } from './app.js';
import { open, shut, close } from './panels.js';
import { officer } from './officer.js';

const soft = 'color:var(--soft)', wide = n => ({ class: 'p', style: `width:min(${n}px,94vw)` });
export const long = s => s < 60 ? 'under a minute' : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min`.replace(' 0 min', '');
const copy = text => h('div', { class: 'with copy' }, h('pre', { class: 'cmd' }, text), h('button', { class: 'b', onclick: () => navigator.clipboard.writeText(text).then(() => toast('Copied.'), trouble) }, 'Copy'));
// A dialog that fills itself: `draw(got)` returns what to show.
async function fill(root, title, ask, draw) {
  root.replaceChildren(shut(), h('h1', null, title), h('p', { class: 'none' }, 'Looking it up…'));
  if (!root.isConnected) open(root);
  try { const got = await ask(); root.replaceChildren(shut(), h('h1', null, title), ...[draw(got)].flat(9).filter(Boolean)); } catch (e) { root.lastChild.replaceWith(h('p', { class: 'bad' }, e.message)); }
}

// ---- the end of the day ----

const STATE = { asks: 'waits for you', working: 'works', command: 'works', turn: 'finished its turn', failed: 'stopped with an error', closed: 'closed' };
const nameOf = day => new Date(day + 'T12:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
export function today(day) {
  const root = h('div', wide(860));
  const draw = got => {
    const r = got.report, now = got.day === got.today, make = h('button', { class: 'b' + (now && r ? '' : ' holo'), onclick: async () => {
      make.disabled = true; make.textContent = 'Reading what they said…';
      try { await A.link.ask('evening_make', {}, 180); today(); } catch (e) { trouble(e); make.disabled = false; make.textContent = 'Try again'; }
    } }, now && r ? 'Write it again' : 'Write the summary of today');
    return [got.days.length > 1 && h('div', { class: 'chips', style: 'margin-top:14px' }, got.days.slice(0, 7).map(d => h('button', { 'aria-pressed': String(d === got.day), onclick: () => today(d) }, d === got.today ? 'Today' : new Date(d + 'T12:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })))),
      r ? h('p', { style: 'margin:10px 0 4px;' + soft }, `${nameOf(got.day)}, written at ${clock(r.at)}.${r.by ? '' : ' The small model did not answer, so these are the last words of the agents themselves.'}`) : h('p', { style: 'margin:10px 0;' + soft }, 'It says for each project what the agents finished, what is still open and what waits for you.'),
      r && !r.projects.length && h('p', { class: 'none' }, 'No agent worked in this time.'),
      r && r.projects.map(p => h('div', { class: 'dayof' }, h('h2', null, p.name, h('small', null, long(p.worked) + ' of work')),
        [['you', 'Waits for you'], ['done', 'Finished'], ['open', 'Still open']].map(([k, n]) => p[k].length ? h('div', { class: 'line' + (k === 'you' ? ' yours' : k === 'done' ? ' good' : '') }, h('b', null, n), h('ul', null, p[k].map(x => h('li', null, x)))) : null),
        !p.you.length && !p.done.length && !p.open.length ? p.sessions.map(s => h('div', { class: 'line' }, h('b', null, s.title), h('p', { style: soft }, s.say || STATE[s.state] || ''))) : null,
        h('p', { class: 'none from' }, p.sessions.map(s => { const x = A.session(s.key); return x ? h('button', { class: 'more', onclick: () => { close(); openSession(x); } }, s.title) : h('span', null, s.title); })))),
      h('div', { class: 'fire' }, h('span', null, got.at ? `It comes every day at ${got.at}.` : 'For one every day, set evening: "18:00" in config.yaml.'), make)];
  };
  return fill(root, 'The day', () => A.link.ask('evening', { day }), draw);
}

// ---- live services ----

const HOW = `services:
  - name: Shop
    machine: ${'studio'}
    unit: shop.service
    health: http://127.0.0.1:8080/healthz
    program: /opt/shop/bin/shop      # or file, link, url or command
    repo: ~/git/shop`;
const why = s => s.run && !s.run.up ? s.run.why : s.health && !s.health.ok ? s.health.code ? `It answers with ${s.health.code}.` : s.health.why : '';
function service(s) {
  const b = s.behind, n = b?.count, state = s.well === null ? ['', s.up ? 'Not looked at yet' : 'Not connected'] : s.well ? ['well', 'Runs'] : s.sure ? ['ill', 'Not well'] : ['', 'Looking again'];
  return h('div', { class: 'serv ' + state[0] }, h('div', { class: 'how' }, h('i', { 'aria-hidden': 'true' }), state[1]),
    h('div', null, h('b', null, s.name), h('small', null, [A.machine(s.machine).name, s.run?.up && s.run.since && `up ${ago(A.now() - s.run.since).replace('now', 'just now')}`, s.run?.restarts > 5 && `restarted ${s.run.restarts} times`, s.health?.ok && `answers in ${s.health.ms} ms`].filter(Boolean).join(', ')), why(s) && h('small', { class: 'bad' }, why(s))),
    h('div', null, h('b', { class: 'ver' }, s.version || (s.trouble ? 'Version unknown' : '')), h('small', null, s.trouble || b?.why || (b ? n ? `${n} ${n === 1 ? 'change' : 'changes'} behind ${b.branch}` : `Up to date with ${b.branch}` : '')),
      n ? h('details', null, h('summary', null, 'What it does not have yet'), h('ul', null, b.list.map(c => h('li', null, c.text, h('small', null, `${c.commit}, ${ago(A.now() - c.at)} old`)))), n > b.list.length && h('p', { class: 'none' }, `And ${n - b.list.length} more.`)) : null),
    s.page ? h('a', { class: 'b', href: s.page, target: '_blank', rel: 'noopener noreferrer' }, 'Open') : null);
}
export function services(how = 'services') {
  const order = s => s.well === false ? 0 : s.behind?.count ? 1 : 2, root = h('div', wide(940));
  return fill(root, 'Live services', () => A.link.ask(how, {}, 120), ({ services: list }) => {
    if (!list.length) return [h('p', { style: 'margin:8px 0 14px;' + soft }, 'It shows whether your services run, which version each one is, and what is on the main branch that it does not have yet. Name them in config.yaml, and start Pandemonium again:'), copy(HOW)];
    const ill = list.filter(s => s.well === false && s.sure).length, late = list.filter(s => s.behind?.count).length, at = Math.max(0, ...list.map(s => s.at || 0)), heard = Math.min(...list.map(s => s.behind?.at || Infinity));
    return [h('p', { style: 'margin:8px 0 14px;' + soft }, `${ill ? `${ill} of ${list.length} ${ill === 1 ? 'is' : 'are'} not well` : `All ${list.length} run`}${late ? `, and ${late} ${late === 1 ? 'is' : 'are'} behind` : ''}. Pandemonium looks every two minutes. It never starts, stops or updates them.`),
      h('div', { class: 'servs' }, [...list].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name)).map(service)),
      h('div', { class: 'fire' }, h('span', null, `${at ? `Looked at ${clock(at)}.` : ''}${heard < Infinity ? ` The repositories there last heard from their server at ${clock(heard)}.` : ''}`), h('button', { class: 'b', onclick: e => { e.target.disabled = true; e.target.textContent = 'Looking…'; services('services_now'); } }, 'Look again'))];
  });
}

// ---- where the effort goes ----

let span = 7;
export function effort() {
  const root = h('div', wide(980));
  const draw = got => {
    const list = got.projects.filter(p => p.work >= 60 || p.asks >= 60), most = Math.max(1, ...list.map(p => p.work)), high = Math.max(1, ...list.flatMap(p => p.days)), all = list.reduce((n, p) => n + p.work, 0), used = (p, t) => { const b = p.tools[t]?.budget; return b ? b < 1 ? 'under 1%' : Math.round(b) + '%' : ''; };
    const days = p => svg('svg', { class: 'days', viewBox: `0 0 ${p.days.length * 10} 30`, preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Work by day' }, ...p.days.map((d, i) => { const y = d ? Math.max(2, 28 * d / high) : 0, r = svg('rect', { x: i * 10 + 1, y: 30 - y, width: 8, height: y }), hit = svg('rect', { x: i * 10, y: 0, width: 10, height: 30, class: 'hit' }), t = svg('title', {}); t.textContent = `${nameOf(got.days[i])}: ${d ? long(d) : 'nothing'}`; hit.append(t); return svg('g', {}, r, hit); }));
    return [h('div', { class: 'chips', style: 'margin:14px 0' }, [[1, 'Today'], [7, '7 days'], [30, '30 days']].map(([n, t]) => h('button', { 'aria-pressed': String(n === span), onclick: () => { span = n; effort(); } }, t))),
      list.length ? h('p', { style: 'margin-bottom:12px;' + soft }, `Your agents worked ${long(all)} for ${list.length === 1 ? 'one project' : list.length + ' projects'}. Agents that work at the same time all count.`) : h('p', { class: 'none' }, 'No agent worked in this time.'),
      list.length ? h('div', { class: 'scroll' }, h('table', { class: 'effort' }, h('thead', null, h('tr', null, h('th', null, 'Project'), h('th', null, 'Agents worked'), span > 1 && h('th', { class: 'desk' }, 'By day'), h('th', null, 'Waited for you'), h('th', null, 'Claude budget'), h('th', null, 'Codex budget'))),
        h('tbody', null, list.map(p => h('tr', null, h('th', { scope: 'row' }, p.name), h('td', { class: 'bar', title: `${p.name}: ${long(p.work)}, ${Math.round(100 * p.work / Math.max(all, 1))}% of all` }, h('div', null, h('span', { class: 'track' }, h('i', { style: `width:${Math.max(.6, 100 * p.work / most)}%` })), h('span', null, long(p.work)))), span > 1 && h('td', { class: 'desk' }, days(p)), h('td', null, p.asks >= 60 ? long(p.asks) : ''), h('td', null, used(p, 'claude')), h('td', null, used(p, 'codex'))))))) : null,
      h('p', { class: 'none', style: 'margin-top:14px' }, `Budget is an estimate: what your accounts used, divided by how long each project worked with them. 100% is one full week of an account.${got.since && got.days[0] < got.since ? ` Counted since ${nameOf(got.since)}.` : ''}`)];
  };
  return fill(root, 'Where the effort goes', () => A.link.ask('effort', { days: span }), draw);
}

// ---- why agents keep asking ----

const ACT = { shell: ['Set it up', () => shells()], services: ['How to name them', () => services()], officer: ['First officer', () => officer()] };
export function asking() {
  const root = h('div', wide(860)), list = A.why || [];
  root.append(shut(), h('h1', null, 'Why agents keep asking'), h('p', { style: 'margin:8px 0 14px;' + soft }, list.length ? 'What came back most in the last 7 days, and what would end it. Nothing here changes a setting by itself.' : 'Nothing came back often enough in the last 7 days to be worth a change.'),
    ...list.map(w => h('div', { class: 'advice' }, h('h2', null, w.title, h('small', null, `${w.count} times${w.machine ? `, on ${A.machine(w.machine).name}` : ''}`)), h('p', { style: soft }, w.text), h('p', null, w.fix), w.copy && copy(w.copy), w.sessions.length ? h('p', { class: 'none' }, 'Asked by ' + w.sessions.join(', ') + '.') : null,
      h('div', { class: 'btns' }, w.act && h('button', { class: 'b go', onclick: ACT[w.act][1] }, ACT[w.act][0]), h('button', { class: 'b', onclick: () => A.link.ask('why_hide', { advice: w.id }).then(() => { A.why = list.filter(x => x !== w); asking(); }, trouble) }, 'Not now')))));
  open(root);
}

// ---- claude in every shell ----

export function shells() {
  const root = h('div', wide(760)), rows = h('div', { class: 'hosts' });
  const row = async (m, on) => {
    const box = rows.querySelector(`[data-m="${CSS.escape(m.id)}"]`) || rows.appendChild(h('div', { class: 'host shellrow', data: { m: m.id } }));
    const say = (text, button) => box.replaceChildren(h('b', null, m.name), h('span', null, text), button || h('span'));
    if (!m.up) return say('Not connected.');
    say(on === undefined ? 'Looking…' : 'One moment…');
    try {
      const r = await (on === undefined ? A.link.ask('shell', { machine: m.id }) : A.link.ask('shell_set', { machine: m.id, on }));
      say(r.why || (r.on ? `On, by one line in ${r.file}. It counts in shells you open from now on.` : `Off. Turning it on adds one line to ${r.file}, and keeps a copy of the file.`), (r.on || !r.why) && h('button', { class: 'b' + (r.on ? '' : ' go'), onclick: () => row(m, !r.on) }, r.on ? 'Turn it off' : 'Turn it on'));
    } catch (e) { say(e.message, h('button', { class: 'b', onclick: () => row(m) }, 'Try again')); }
  };
  root.append(shut(), h('h1', null, 'Claude in every shell'),
    h('p', { style: 'margin:8px 0 14px;' + soft }, 'When it is on, a session that you start by typing claude in any shell there is one you can answer and write to from here, and it goes on when your connection breaks.'), rows,
    h('div', { class: 'line' }, h('b', null, 'What is different'), h('p', { style: soft }, 'It runs inside tmux. To leave it running, press Ctrl-B and then D. To select text with the mouse, hold Option on a Mac, or Shift elsewhere. For a plain one, type command claude.')));
  open(root);
  for (const m of A.machines) row(m);
}

// ---- cards on the bridge ----

export function reports() {
  const ill = (A.services?.ill || []).filter(s => A.memory['ill:' + s.id] !== s.why), day = A.evening?.ready, w = (A.why || [])[0], told = A.memory.why || 0, tip = w && A.now() - told > 86400 ? w : null;
  return { mark: [ill.map(s => [s.id, s.why]), day, tip && [tip.id, tip.count > 9]], build: () => [
    ...ill.map(s => h('div', { class: 'p q' }, h('h3', null, `${s.name} is not well`), h('p', { class: 'words' }, `${s.why || 'It does not answer as it should.'} On ${A.machine(s.machine).name}.`), h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => services() }, 'Look at it'), h('button', { class: 'b', onclick: () => { A.remember('ill:' + s.id, s.why); render(); } }, 'I know')))),
    day && h('div', { class: 'p q' }, h('h3', null, 'The summary of today is ready'), h('p', { class: 'words' }, 'What your agents finished, what is open and what waits for you.'), h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => { A.link.ask('evening_thanks').catch(trouble); today(); } }, 'Read it'), h('button', { class: 'b', onclick: () => A.link.ask('evening_thanks').catch(trouble) }, 'Not now'))),
    tip && h('div', { class: 'p q' }, h('h3', null, tip.title), h('p', { class: 'words' }, `${tip.count} times in 7 days. ${tip.text}`), h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => { A.remember('why', Math.floor(A.now())); render(); asking(); } }, 'What would end it'), h('button', { class: 'b', onclick: () => { A.remember('why', Math.floor(A.now())); render(); } }, 'Not now'))),
  ] };
}

// ---- which account has room ----

// One line for the launch dialog: a better place for this work, or nothing.
export function room(pick, left) {
  const m = A.machine(pick.machine), of = tool => m.accounts.filter(a => a.tool === tool && a.id && a.windows.length), mine = of(pick.tool).find(a => (a.profile || '') === pick.profile);
  if (!mine) return null;
  const have = left(mine), best = list => [...list].sort((a, b) => left(b) - left(a))[0], other = best(of(pick.tool).filter(a => a !== mine && a.id !== mine.id)), title = t => t === 'claude' ? 'Claude' : 'Codex';
  if (other && left(other) >= have + 15) return { text: `${other.name} has ${left(other)}% left, this account ${have}%.`, label: 'Use that one', set: { profile: other.profile || '' } };
  if (have >= 20) return null;
  const tool = pick.tool === 'claude' ? 'codex' : 'claude', else_ = best(of(tool));
  if (else_ && left(else_) >= 50) return { text: `This account has only ${have}% left. ${title(tool)} has ${left(else_)}% here.`, label: `Use ${title(tool)}`, set: { tool, model: '', profile: else_.profile || '' } };
  const away = best(A.machines.filter(x => x.up && x !== m).flatMap(x => x.accounts.filter(a => a.tool === pick.tool && a.id && a.id !== mine.id && a.windows.length).map(a => ({ ...a, on: x }))));
  if (away && left(away) >= 50) return { text: `This account has only ${have}% left. ${away.name} on ${away.on.name} has ${left(away)}%.`, label: '', set: null };
  return { text: `This account has only ${have}% left.`, label: '', set: null };
}
