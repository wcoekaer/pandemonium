// What opens on top: starting sessions, accounts, settings, jumping, and short questions.
import { $, TOUCH, h, svg, glyph, ago, clock, store } from './util.js';
import { A, go, openSession, toast, trouble, left, calm, place, status, stop } from './app.js';
import { log, newKey } from './log.js';
import { newMission } from './missions.js';
import { officer } from './officer.js';
import { replay } from './replay.js';
import { nightShift } from './night.js';
import { reach } from './reach.js';
import { today, services, effort, asking, shells, room } from './reports.js';
import { gateway, OUTSIDE, doorSwitch } from './outside.js';
import { looseEnds } from './ends.js';
import { lessons } from './lessons.js';
import { patrol } from './patrol.js';
import { THEMES, C, wear } from './themes.js';

const over = $('#over');
let closing = null;
export function open(node, { closed, focus } = {}) {
  close();
  const back = document.activeElement;
  over.replaceChildren(node); over.className = 'over open';
  node.setAttribute('role', 'dialog'); node.setAttribute('aria-modal', 'true');
  closing = () => { over.className = 'over'; over.replaceChildren(); closing = null; closed?.(); back?.isConnected && back.focus?.(); };
  // On a phone, a chosen field would open the keyboard and scroll the dialog away.
  if (TOUCH && !node.querySelector('input[type=search]')) { node.tabIndex = -1; node.style.outline = 'none'; node.focus({ preventScroll: true }); } else (focus || node.querySelector('input,textarea,button:not(.x)'))?.focus();
}
export function close() { closing?.(); }
over.addEventListener('mousedown', e => { if (e.target === over) close(); });
addEventListener('keydown', e => {
  if (!closing) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  if (e.key === 'Tab') { const all = [...over.querySelectorAll('button,input,textarea,select,a[href]')].filter(x => !x.disabled && x.offsetParent), i = all.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === all.length - 1) { e.preventDefault(); all.at(e.shiftKey ? -1 : 0)?.focus(); } }
}, true);
export const shut = () => h('button', { class: 'x', onclick: close }, 'Close');

// ---- a short question; resolves to true, a text, or null ----

export function sure({ title, text, input, options, long, yes = 'Yes' }) {
  return new Promise(done => {
    const field = options ? h('select', { 'aria-label': title, style: 'margin-top:14px;width:100%;background:#000;border:1px solid var(--edge);padding:11px 14px' }, options.map(([v, n]) => h('option', { value: v }, n))) : long ? h('textarea', { value: input || '', 'aria-label': title, style: 'margin-top:14px;height:150px', onkeydown: e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) form.requestSubmit(); } }) : input !== undefined && h('input', { type: 'text', value: input, 'aria-label': title, style: 'margin-top:14px' }), ok = h('button', { class: 'b holo' }, yes);
    let result = null;
    const form = h('form', { class: 'p', style: `width:min(${long ? 680 : 520}px,94vw)`, onsubmit: e => { e.preventDefault(); result = field ? field.value.trim() : true; close(); } }, h('h1', { style: 'font-size:22px' }, title), text && h('p', { style: 'margin-top:10px;color:#c9dadb' }, text), field, h('div', { class: 'btns', style: 'margin-top:20px' }, ok, h('button', { class: 'b', type: 'button', onclick: close }, 'Cancel')));
    open(form, { closed: () => done(result), focus: field || ok });
    field && field.select?.();
  });
}

// ---- closed sessions, shared by two panels ----

let closed = null, closedAt = 0;
async function closedOnes(force) {
  if (!closed || force || Date.now() - closedAt > 60000) { closed = (await A.link.ask('closed')).sessions.map(s => ({ ...s, key: s.machine + '/' + s.id, state: 'closed', helpers: [], ask: null, write: true, model: '', context: 0 })); closedAt = Date.now(); }
  return closed.filter(s => !A.by.has(s.key));
}
const line = (s, onclick) => h('button', { onclick }, glyph(s.tool), h('span', null, h('b', null, s.title), h('small', null, place(s) + (s.say ? ': ' + s.say.slice(0, 120) : ''))), h('em', null, s.state === 'closed' ? (ago(A.now() - s.last) + ' ago').replace('now ago', 'now') : status(s)));
const matches = (s, words) => words.every(w => `${s.title} ${s.project} ${s.folder} ${s.machine} ${s.tool} ${A.machine(s.machine).name} ${s.say || ''}`.toLowerCase().includes(w));
const split = t => t.toLowerCase().split(/\s+/).filter(Boolean);

// ---- jump anywhere ----

// Your choice counts on every computer.
const choose = t => { wear(t.id); A.remember('theme', t.id === 'scifi' ? null : t.id); };

// An optional part brings its own page along, and it is only fetched when somebody opens it.
const module = m => import(m.script).then(x => x.show()).catch(trouble);

export function jump() {
  const field = h('input', { type: 'search', placeholder: 'Jump to a session, or find what was said', 'aria-label': 'Jump to a session, or find what was said' }), found = h('div', { class: 'found', role: 'listbox' });
  const here = document.body.dataset.view === 'session' && A.by.get(A.cur);
  const actions = [['New session', () => launch()], ...(here && A.machine(here.machine).up ? [['Close this session: ' + here.title, () => stop(here)]] : []), ['Bridge', () => go('bridge')], ['Side by side', () => go('wall')], ['Missions', () => go('missions')], ['New mission', () => newMission()], ['Accounts and budget', () => accounts()], ['What happened', () => log()], ['Patrol', () => patrol()], ['Replay', () => { go('bridge'); replay.open(); }], ['The day', () => today()], ['Live services', () => services()], ['Where the effort goes', () => effort()], ['Why agents keep asking', () => asking()], ['Claude in every shell', () => shells()], ['First officer', () => officer()], ['Night shift', () => nightShift()], ...A.modules.map(m => [m.title, () => module(m)]), ['Settings', () => settings()], ...Object.values(THEMES).map(t => ['Theme: ' + t.name, () => choose(t)])];
  let old = [], at = 0, rows = [], said = { text: '', found: [], back: new Map(), busy: 0 }, timer;
  const draw = () => {
    const words = split(field.value);
    const live = A.sessions.filter(s => matches(s, words)).sort((a, b) => (b.state === 'asks') - (a.state === 'asks') || b.last - a.last), past = words.length ? old.filter(s => matches(s, words)).slice(0, 20) : [];
    rows = [...live, ...past].map(s => line(s, () => { close(); openSession(s); }));
    rows.push(...actions.filter(([n]) => words.every(w => n.toLowerCase().includes(w))).map(([n, f]) => h('button', { onclick: () => { close(); f(); } }, h('span'), h('b', null, n))));
    const n = rows.length, more = said.text === field.value ? said : null, nodes = [...rows];
    if (more && (more.found.length || more.busy || more.back.size)) {
      nodes.push(h('h3', null, more.busy ? 'Said in conversations, still looking…' : more.found.length ? 'Said in conversations' : 'Nobody said that in the newest conversations'));
      for (const s of more.found) { const x = s.hits[0], b = h('button', { onclick: () => { close(); openSession(A.by.get(s.key) || s, { find: x?.id }); } }, glyph(s.tool), h('span', null, h('b', null, s.title), h('small', null, `${place(s)}. ${x ? (x.who === 'you' ? 'You: ' : '') + x.text : ''}`)), h('em', null, (ago(A.now() - s.last) + ' ago').replace('now ago', 'now'))); rows.push(b); nodes.push(b); }
      if (!more.busy) for (const [id, back] of more.back) nodes.push(h('p', { class: 'none' }, `${A.machine(id).name}: looked at everything since ${clock(back)}. `, h('button', { class: 'more', onclick: () => seek(id, back) }, 'Look further back')));
    } else if (!n) nodes.push(h('p', { class: 'none' }, field.value.trim().length > 2 ? 'Nothing by that name. Looking at what was said…' : 'Nothing by that name.'));
    at = 0; mark();
    found.replaceChildren(...nodes);
  };
  // What was said: each machine answers when it is done, so a slow one does not hold up the others.
  const seek = (only, before) => {
    const text = field.value;
    if (!only) said = { text, found: [], back: new Map(), busy: 0 };
    const mine = said;
    for (const m of A.machines.filter(m => m.up && (!only || m.id === only))) {
      mine.busy++; mine.back.delete(m.id);
      A.link.ask('search', { text, machine: m.id, before }).then(r => {
        mine.found.push(...r.found.map(s => ({ helpers: [], ask: null, write: true, model: '', context: 0, state: 'closed', ...s, key: s.machine + '/' + s.id })).filter(s => !mine.found.some(o => o.key === s.key)));
        mine.found.sort((a, b) => b.last - a.last);
        for (const p of r.partly) if (p.back) mine.back.set(m.id, p.back);
      }).catch(() => {}).finally(() => { mine.busy--; if (mine === said && root.isConnected) draw(); });
    }
    draw();
  };
  const mark = () => rows.forEach((r, i) => { r.setAttribute('aria-selected', i === at); if (i === at && r.isConnected) r.scrollIntoView({ block: 'nearest' }); });
  field.addEventListener('input', () => { draw(); clearTimeout(timer); if (field.value.trim().length > 2) timer = setTimeout(seek, 450); });
  field.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % (rows.length || 1); mark(); }
    if (e.key === 'Enter') { e.preventDefault(); rows[at]?.click(); }
  });
  const root = h('div', { class: 'p live', style: 'width:min(720px,94vw);align-self:start;margin-top:12vh;padding:18px 20px' }, field, found);
  open(root, { focus: field, closed: () => clearTimeout(timer) });
  draw();
  closedOnes().then(x => { old = x; if (field.value) draw(); }, () => {});
}

// ---- start a session ----

// Places to work in on a machine, the ones used last first.
export function foldersOf(machine, old = closed || []) {
  const seen = new Map(), add = (cwd, project, at) => { if (cwd && !seen.has(cwd)) seen.set(cwd, [project, at]); };
  for (const f of A.machine(machine).folders) add(f, f.split('/').pop(), Infinity);
  for (const s of [...A.sessions, ...old].filter(s => s.machine === machine && !/^(\/(private\/)?(tmp|var)\/|~\/\.)|\/\.claude\/worktrees\//.test(s.folder)).sort((a, b) => b.last - a.last)) add(s.folder, s.project, s.last);
  return [...seen].slice(0, 14);
}

export const RULES = {
  claude: [['', 'As set up there', 'What Claude does by itself on that machine'], ['ask', 'Ask before commands', 'You approve each one'], ['edits', 'Accept edits', 'Asks for the rest'], ['plan', 'Plan first', 'Nothing changes yet'], ['auto', 'Auto', 'Claude checks its own actions'], ['all', 'Never ask', 'Everything is allowed']],
  codex: [['', 'As set up there', 'What Codex does by itself on that machine'], ['ask', 'Ask before commands', 'Reads only until you say yes'], ['edits', 'Work in the folder', 'Asks to go beyond it'], ['all', 'Never ask', 'Everything is allowed']],
};
const CLAUDE = [['', 'Its default model'], ['fable', 'Fable'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']];

export function launch({ text = '', machine, cwd, tool } = {}) {
  let last = {};
  try { last = JSON.parse(store.get('launch')) || {}; } catch { /* first time */ }
  const here = A.by.get(A.cur), up = A.machines.filter(m => m.up);
  const pick = { machine: up.some(m => m.id === last.machine) ? last.machine : here && A.machine(here.machine).up ? here.machine : up[0]?.id, tool: last.tool || 'claude', mode: last.mode && last.mode !== 'all' ? last.mode : '', model: '', cwd: '', profile: last.profile || '' };
  if (machine && up.some(m => m.id === machine)) pick.machine = machine;
  if (tool && tool !== pick.tool) Object.assign(pick, { tool, mode: '', model: '', profile: '' });
  if (cwd) pick.cwd = cwd; else if (last.cwd && last.machine === pick.machine) pick.cwd = last.cwd;
  let old = [], tab = 'new';
  const words = h('textarea', { 'aria-label': 'First message', placeholder: 'What should it do? You can also leave this empty and start talking later.', value: text });
  const folder = h('input', { type: 'text', 'aria-label': 'Another folder', placeholder: 'Another folder', list: 'folders', autocomplete: 'off', spellcheck: false }), known = h('datalist', { id: 'folders' });
  const root = h('div', { class: 'p live' }), body = h('div'), fire = h('button', { class: 'b holo' }, 'Launch'), wrong = h('p', { class: 'bad', role: 'alert' });
  const tabs = h('div', { class: 'tabs' }, [['new', 'One session'], A.missions && ['mission', 'A mission for several agents'], ['closed', 'Open a closed one']].filter(Boolean).map(([id, name]) => h('button', { data: { id }, onclick: () => { if (id === 'mission') return newMission({ text: words.value }); tab = id; draw(); } }, name)));

  const option = (on, label, small, onclick, more) => h('button', { 'aria-pressed': String(on), onclick, ...more }, label, small && h('small', null, small));
  const set = more => { Object.assign(pick, more); draw(); };
  const draw = () => {
    [...tabs.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.id === tab));
    if (tab === 'closed') return drawClosed();
    const m = A.machine(pick.machine), list = foldersOf(pick.machine, old), can = { claude: m.claude && m.tmux, codex: m.codex };
    if (!can[pick.tool] && (can.claude || can.codex)) { pick.tool = can.claude ? 'claude' : 'codex'; pick.model = ''; }
    if (!RULES[pick.tool].some(([id]) => id === pick.mode)) pick.mode = '';
    if (!folder.value && !pick.cwd) pick.cwd = here?.machine === pick.machine ? here.folder : list[0]?.[0] || '~';
    const whose = m.accounts.filter(a => a.tool === pick.tool);
    if (!whose.some(a => (a.profile || '') === pick.profile)) pick.profile = '';
    const models = pick.tool === 'claude' ? CLAUDE : [['', 'Its default model'], ...m.models.map(x => [x.id, x.name])];
    const tip = room(pick, left), advice = h('p', { class: 'room', hidden: !tip }, tip?.text, tip?.set && h('button', { class: 'more', onclick: () => set(tip.set) }, tip.label));
    body.replaceChildren(h('div', { class: 'pick' },
      h('div', null, h('h2', null, 'Machine'), A.machines.map(x => option(x.id === pick.machine, x.name, x.up ? `load ${Math.round(100 * x.load)}%, ${A.sessions.filter(s => s.machine === x.id).length} open` : 'not connected', () => { folder.value = ''; set({ machine: x.id, cwd: '' }); }, { disabled: !x.up }))),
      h('div', null, h('h2', null, 'Folder'), h('div', { class: 'many' }, list.map(([cwd, [project]]) => option(!folder.value && cwd === pick.cwd, project, cwd, () => { folder.value = ''; set({ cwd }); }))), folder, known),
      h('div', null, h('h2', null, 'Agent'), [['claude', 'Claude', can.claude ? 'Claude Code, in tmux' : m.claude ? 'tmux is not installed there' : 'not installed there'], ['codex', 'Codex', can.codex ? 'in its own service' : 'its service does not run there']].map(([id, n, d]) => option(pick.tool === id, n, d, () => set({ tool: id, model: '' }), { disabled: !can[id] })),
        h('select', { 'aria-label': 'Model', onchange: e => { pick.model = e.target.value; } }, models.map(([id, n]) => h('option', { value: id, selected: id === pick.model }, n))),
        A.team && h('select', { 'aria-label': 'May it direct other agents?', style: 'margin-top:8px', onchange: e => { pick.direct = e.target.value; } }, [['', 'Works alone'], ['here', `May start agents on ${m.name}`], ['all', 'May start agents on every machine']].map(([v, n]) => h('option', { value: v, selected: v === (pick.direct || '') }, n))),
        whose.length > 1 && h('select', { 'aria-label': 'Account', style: 'margin-top:8px', onchange: e => { pick.profile = e.target.value; } }, whose.map(a => h('option', { value: a.profile || '', selected: (a.profile || '') === pick.profile, disabled: !a.id }, whoIs(a))))),
      h('div', null, h('h2', null, 'Rules'), RULES[pick.tool].map(([id, n, d]) => option(pick.mode === id, n, d, () => set({ mode: id }))))),
    advice, words, h('div', { class: 'fire' }, h('span', null, 'It keeps running when you close the laptop.', wrong), fire));
  };
  const drawClosed = () => {
    const field = h('input', { type: 'search', placeholder: 'Search closed sessions on every machine', 'aria-label': 'Search closed sessions', style: 'margin-top:18px' }), found = h('div', { class: 'found' });
    const show = () => { const w = split(field.value), list = old.filter(s => matches(s, w)); found.replaceChildren(...(list.length ? list.slice(0, 80).map(s => line(s, () => { close(); openSession(s); })) : [h('p', { class: 'none' }, old.length ? 'Nothing by that name.' : 'Looking for closed sessions…')])); };
    field.addEventListener('input', show); show();
    body.replaceChildren(field, found); field.focus();
  };
  let typing;
  folder.addEventListener('input', () => {
    clearTimeout(typing);
    typing = setTimeout(() => A.link.ask('folders', { machine: pick.machine, path: folder.value || '~/' }).then(r => known.replaceChildren(...r.folders.map(f => h('option', { value: f.path })))).catch(() => {}), 150);
    body.querySelectorAll('.many button').forEach(b => b.setAttribute('aria-pressed', 'false'));
  });
  fire.addEventListener('click', async () => {
    const cwd = folder.value.trim() || pick.cwd, first = words.value.trim();
    fire.disabled = true; fire.textContent = 'Launching…'; wrong.textContent = '';
    try {
      const got = await A.link.ask('start', { machine: pick.machine, tool: pick.tool, cwd, model: pick.model, mode: pick.mode, profile: pick.profile, text: first, direct: pick.direct || undefined });
      store.set('launch', JSON.stringify({ ...pick, cwd, model: '', direct: '' }));
      const key = pick.machine + '/' + got.session, repo = cwd.split('/').filter(Boolean).pop() || cwd;
      close();
      openSession(A.by.get(key) || { key, id: got.session, machine: pick.machine, tool: pick.tool, title: first.slice(0, 60) || 'New session', project: repo, folder: cwd, state: 'working', doing: 'Starting', since: A.now(), last: A.now(), write: true, helpers: [], ask: null, model: pick.model, context: 0, branch: '' });
    } catch (e) { wrong.textContent = ' ' + e.message; fire.disabled = false; fire.textContent = 'Launch'; }
  });
  words.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) fire.click(); });
  root.append(shut(), h('h1', null, 'Launch a session'), tabs, body);
  draw(); open(root, { focus: words });
  closedOnes().then(x => { old = x; if (over.contains(root)) { const f = document.activeElement; draw(); f?.isConnected && f.focus(); } }, () => {});
}

// ---- accounts ----

export const whoIs = a => (a.name || 'Not signed in') + (a.profile ? `, ${a.profile}` : '') + (a.id && a.windows.length ? `, ${Math.round(left(a))}% left` : '');

// When it runs out, if it goes on as it did since the last reset.
function pace(a, w) {
  const m = w.label.match(/(\d+)?\s*(hour|day|week)/), len = m ? (+m[1] || 1) * { hour: 3600, day: 86400, week: 604800 }[m[2]] : 0, spent = (a.at || 0) - (w.resets - len);
  if (!len || !w.resets || w.used < 3 || spent < len * .04) return '';
  const out = a.at + (100 - w.used) * spent / w.used;
  return out < w.resets ? h('span', { class: 'soon' }, w.used >= 100 ? `Used up until ${clock(w.resets)}` : `At this pace empty ${clock(out)}, resets ${clock(w.resets)}`) : `Lasts until it resets ${clock(w.resets)}`;
}

function core(a, i, where) {
  const v = a.windows.length ? left(a) / 100 : 0, c = a.tool === 'claude' ? '#ff7a3d' : '#7f8cff', top = 190 - 150 * v, id = 'core' + i;
  const tight = a.windows.filter(w => !w.resets || w.resets > A.now()).sort((x, y) => y.used - x.used)[0];
  const stop = (o, a_) => svg('stop', { offset: o, 'stop-color': c, 'stop-opacity': a_ }), ring = (y, r, ry, more) => svg('ellipse', { cx: 80, cy: y, rx: r, ry, ...more });
  const label = svg('text', { x: 80, y: v > .55 ? 166 : top - 22, 'text-anchor': 'middle', fill: '#fff', style: 'font:700 30px Saira,sans-serif;paint-order:stroke;stroke:#04060b;stroke-width:5px' }, a.windows.length ? Math.round(v * 100) + '%' : '?');
  return h('div', { class: 'core' + (where ? '' : ' away') }, svg('svg', { viewBox: '0 0 160 210', role: 'img', 'aria-label': Math.round(v * 100) + '% left' }, svg('defs', {}, svg('linearGradient', { id, x1: 0, x2: 1 }, stop(0, .25), stop(.5, 1), stop(1, .25))),
    svg('path', { d: 'M34 34v152a46 13 0 0 0 92 0V34', fill: '#ffffff08', style: 'stroke:var(--wire)' }), svg('path', { d: `M34 ${top}V186a46 13 0 0 0 92 0V${top}z`, fill: `url(#${id})`, opacity: .8 }), ring(top, 46, 13, { fill: c }), ring(top, 30, 8, { fill: '#fff', opacity: .55 }), ring(34, 46, 13, { fill: 'none', stroke: '#5d879f' }),
    ...[70, 106, 142].map(y => svg('path', { d: `M34 ${y}a46 13 0 0 0 92 0`, fill: 'none', style: 'stroke:rgb(var(--t)/.19)' })), label),
  h('h2', null, a.name.split(/(?=@)/).flatMap((x, i) => i ? [h('wbr'), x] : [x])), h('p', null, (a.tool === 'claude' ? 'Claude' : 'Codex') + (a.plan ? ' ' + a.plan : '')), h('p', null, tight ? pace(a, tight) || `${tight.label}, resets ${clock(tight.resets)}` : a.windows.length ? 'Reset since you last used it' : 'No figures yet'), h('p', null, where ? 'In use on ' + where : 'Last seen ' + (a.at ? clock(a.at) : 'a while ago')));
}

export function accounts() {
  const root = h('div', { class: 'p' });
  const draw = () => {
    const use = new Map();
    for (const m of A.machines) for (const a of m.accounts) if (a.id) use.set(a.tool + ':' + a.id, [...(use.get(a.tool + ':' + a.id) || []), m.name]);
    const list = [...A.accounts].sort((a, b) => use.has(b.tool + ':' + b.id) - use.has(a.tool + ':' + a.id) || a.tool.localeCompare(b.tool));
    root.replaceChildren(shut(), h('h1', null, 'Accounts and budget'), h('div', { class: 'cores' }, list.map((a, i) => core(a, i, use.get(a.tool + ':' + a.id)?.join(', ')))),
      h('div', { class: 'hosts' }, A.machines.flatMap(m => ['claude', 'codex'].filter(t => m[t] || m.accounts.some(a => a.tool === t && a.id)).flatMap(t => {
        const mine = m.accounts.filter(x => x.tool === t), name = t === 'claude' ? 'Claude' : 'Codex';
        return (mine.length ? mine : [{ profile: '' }]).map(x => { const p = x.profile || '', a = x.id ? x : null; return h('div', { class: 'host' }, h('b', null, `${name} on ${m.name}`, p && h('i', { class: 'tag' }, p)), h('span', null, a ? a.name : 'Nobody is signed in'), h('div', { class: 'btns' }, h('button', { class: a ? 'b' : 'b holo', disabled: !m.up, onclick: () => signIn(m, t, a, p) }, a ? 'Switch account' : 'Sign in'), a && h('button', { class: 'b', disabled: !m.up, onclick: () => signOut(m, t, a, p) }, 'Sign out'))); });
      }))), h('div', { class: 'fire' }, h('span', null, 'The figures are the last ones each tool wrote down. Switching changes that one account; a second one next to it leaves the first alone.'), h('button', { class: 'b holo', style: 'font-size:16px', onclick: () => another() }, 'Add a second account')));
  };
  draw(); open(root);
}

// A profile: another account next to the first one, both usable at the same time.
function another() {
  const up = A.machines.filter(m => m.up && (m.claude || m.codex)), pick = { machine: A.by.get(A.cur)?.machine || up[0]?.id, tool: 'claude' };
  if (!up.some(m => m.id === pick.machine)) pick.machine = up[0]?.id;
  const name = h('input', { type: 'text', value: 'work', maxlength: 24, 'aria-label': 'Name', autocomplete: 'off', spellcheck: false }), ok = h('button', { class: 'b holo' }, 'Add it'), wrong = h('p', { class: 'bad', role: 'alert' }), body = h('div', { class: 'pick', style: 'grid-template-columns:repeat(auto-fit,minmax(170px,1fr))' });
  const draw = () => {
    const m = A.machine(pick.machine), option = (on, label, small, onclick, off) => h('button', { type: 'button', 'aria-pressed': String(on), disabled: off, onclick }, label, h('small', null, small));
    if (!m[pick.tool]) pick.tool = m.claude ? 'claude' : 'codex';
    body.replaceChildren(h('div', null, h('h2', null, 'Machine'), up.map(x => option(x.id === pick.machine, x.name, '', () => { pick.machine = x.id; draw(); }))),
      h('div', null, h('h2', null, 'Agent'), option(pick.tool === 'claude', 'Claude', 'Shares history and settings with the first', () => { pick.tool = 'claude'; draw(); }, !m.claude), option(pick.tool === 'codex', 'Codex', 'Has a history of its own', () => { pick.tool = 'codex'; draw(); }, !m.codex)),
      h('div', null, h('h2', null, 'Name'), name));
  };
  draw();
  open(h('form', { class: 'p', style: 'width:min(760px,94vw)', onsubmit: async e => {
    e.preventDefault(); ok.disabled = true; ok.textContent = 'Setting it up…'; wrong.textContent = '';
    try { const r = await A.link.ask('add_profile', { machine: pick.machine, tool: pick.tool, name: name.value.trim().toLowerCase() }); signIn(A.machine(pick.machine), pick.tool, null, r.profile); } catch (x) { wrong.textContent = x.message; ok.disabled = false; ok.textContent = 'Add it'; }
  } }, shut(), h('h1', null, 'Add a second account'), h('p', { style: 'margin-top:8px;color:#c9dadb' }, 'It gets a sign-in and a budget of its own, and works at the same time as the first. Everything else on the machine stays the same.'), body, wrong, h('div', { class: 'fire' }, h('span', null, 'Next you sign in to it.'), ok)), { focus: name });
  name.select();
}

async function signOut(m, tool, a, profile) {
  if (!await sure({ title: `Sign ${tool === 'claude' ? 'Claude' : 'Codex'} out on ${m.name}?`, text: `${a.name} is signed out there. Its sessions on ${m.name} cannot go on until you sign in again.`, yes: 'Sign out' })) return accounts();
  toast('Signing out…');
  A.link.ask('sign_out', { machine: m.id, tool, profile }).then(() => { toast('Signed out.'); accounts(); }).catch(trouble);
}

async function signIn(m, tool, before, profile = '') {
  const name = (tool === 'claude' ? 'Claude' : 'Codex') + (profile && ` (${profile})`), wrong = h('p', { class: 'bad', role: 'alert' }), body = h('div', null, h('p', { class: 'none', style: 'margin:18px 0' }, `Asking ${name} on ${m.name} for a sign-in page…`));
  let on = true, timer;
  open(h('div', { class: 'p', style: 'width:min(640px,94vw)' }, shut(), h('h1', null, before ? 'Switch account' : 'Sign in'), h('p', { style: 'margin-top:8px;color:#c9dadb' }, `This signs ${name} in on ${m.name}${before ? `, in place of ${before.name}` : ''}. Nothing changes until you finish.`), body, wrong), { closed: () => { on = false; clearTimeout(timer); A.link.ask('sign_in_cancel', { machine: m.id, tool }).catch(() => {}); } });
  const done = who => { on = false; toast(who ? `${name} on ${m.name} now uses ${who}.` : `${name} on ${m.name} is signed in.`); setTimeout(accounts, 900); };
  try {
    const got = await A.link.ask('sign_in', { machine: m.id, tool, profile });
    if (!on) return;
    if (!/^https:\/\//.test(got.url)) throw new Error('The sign-in page has an odd address.');
    const page = h('a', { class: 'b holo', href: got.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open the sign-in page');
    if (got.paste) {
      const field = h('input', { type: 'text', 'aria-label': 'Code from the page', autocomplete: 'off', spellcheck: false }), ok = h('button', { class: 'b holo' }, 'Finish');
      body.replaceChildren(h('form', { onsubmit: async e => {
        e.preventDefault(); ok.disabled = true; ok.textContent = 'Checking…'; wrong.textContent = '';
        try { const r = await A.link.ask('sign_in_code', { machine: m.id, tool, profile, code: field.value }); done(r.account?.name); } catch (x) { wrong.textContent = x.message; ok.disabled = false; ok.textContent = 'Finish'; }
      } }, h('ol', { class: 'stepn' }, h('li', null, 'Sign in with the account you want to use, on this computer.', page), h('li', null, 'Copy the code the page gives you and paste it here.', field), h('li', null, ok))));
    } else {
      body.replaceChildren(h('ol', { class: 'stepn' }, h('li', null, 'Copy this code.', h('span', { class: 'bigcode' }, got.code)), h('li', null, 'Open the page, sign in with the account you want to use, and type the code.', page), h('li', null, 'Wait here. This closes by itself.')));
      const poll = async () => {
        if (!on) return;
        try { const r = await A.link.ask('sign_in_state', { machine: m.id, tool, profile }); if (r.login?.done) return done(); if (r.login?.error) { wrong.textContent = r.login.error; return; } } catch (x) { wrong.textContent = x.message; }
        timer = setTimeout(poll, 2000);
      };
      poll();
    }
  } catch (x) { if (on) { body.replaceChildren(); wrong.textContent = x.message; } }
}

// ---- settings ----

export function settings() {
  const list = h('div', { class: 'hosts' }, h('p', { class: 'none' }, 'Looking up…')), root = h('div', { class: 'p' });
  const quiet = h('button', { class: 'b', onclick: () => { const on = !document.body.classList.contains('calm'); calm(on); A.remember('calm', on || null); quiet.textContent = on ? 'Bring the effects back' : 'Calm the effects'; } }, document.body.classList.contains('calm') ? 'Bring the effects back' : 'Calm the effects');
  const keys = [['⌘K', 'Jump to a session'], ['⌘J', 'Conversation or terminal'], [A.native ? '⌘N' : '⌥N', 'New session'], ['⌥1  ⌥2  ⌥3  ⌥4', 'Bridge, session, side by side, missions'], ['⏎  ⇧⏎', 'Send, new line']];
  const looks = h('div', { class: 'looks', role: 'group', 'aria-label': 'Theme' }, Object.values(THEMES).map(t => h('button', { 'aria-pressed': String(t === C), style: `--lv:${t.void};--li:${t.ink};--lf:${t.wide},sans-serif`, onclick: e => { choose(t); [...looks.children].forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } },
    h('b', null, t.name), h('small', null, t.about), [t.holo, t.claude, t.codex, t.ask].map(c => h('i', { style: `background:rgb(${c})` })))));
  root.append(shut(), h('h1', null, 'Settings'), h('div', { class: 'btns', style: 'margin:18px 0' }, h('button', { class: 'b', onclick: () => accounts() }, 'Accounts and budget'), quiet, A.app && !A.native && h('a', { class: 'b', href: '/app.zip' }, 'Get the Mac app'), !OUTSIDE && h('a', { class: 'b', href: '/pandemonium.crt' }, 'Get the certificate'), A.outside && h('button', { class: 'b', onclick: () => gateway() }, 'From outside'), A.officer && h('button', { class: 'b', onclick: () => officer() }, 'First officer'), A.night && h('button', { class: 'b', onclick: () => nightShift() }, 'Night shift'), h('button', { class: 'b', onclick: () => shells() }, 'Claude in every shell'), A.lessons && h('button', { class: 'b', onclick: () => lessons() }, 'Shared memory'), A.modules.map(m => h('button', { class: 'b', onclick: () => module(m) }, m.title)), !OUTSIDE && h('button', { class: 'b', onclick: () => newKey(true) }, 'Ask Siri'), !OUTSIDE && h('button', { class: 'b', onclick: () => newKey() }, 'New key for a script')), h('h2', { class: 'sub' }, 'Reports'), h('div', { class: 'btns', style: 'margin:8px 0 18px' }, [['The day', today], ['Patrol', patrol], ['Loose ends', looseEnds], ['Live services', services], ['Where the effort goes', effort], ['Why agents keep asking', asking], ['What happened', log]].map(([n, f]) => h('button', { class: 'b', onclick: () => f() }, n))), doorSwitch() || '', reach() || '',
    looks,
    h('div', { class: 'pick keys' }, h('div', { class: 'desk' }, h('h2', null, 'Keys'), keys.map(([k, n]) => h('div', { class: 'kv' }, h('span', null, n), h('b', null, k)))), h('div', null, h('h2', null, 'Signed-in computers and keys'), list)),
    h('div', { class: 'fire' }, h('span', null, `Pandemonium ${A.version}, signed in as ${A.user}`), h('button', { class: 'b', style: 'font-size:15px', onclick: () => fetch('/api/logout', { method: 'POST' }).catch(trouble) }, 'Sign out here')));
  const draw = () => A.link.ask('devices').then(r => list.replaceChildren(...r.devices.map(d => h('div', { class: 'host', style: 'grid-template-columns:minmax(0,1fr) auto' }, h('span', null, h('b', null, d.name), h('small', { style: 'display:block;color:var(--dim)' }, `${d.id === r.this ? 'This one' : d.kind === 'key' ? { brief: 'Key, only asks what needs you', house: 'Key, brings back spoken answers', look: 'Key, only looks', work: 'Key, works with sessions', all: 'Key for everything with sessions' }[d.may || 'look'] + ', last used ' + clock(d.seen) : 'Last seen ' + clock(d.seen)}${d.address ? ', ' + d.address : ''}${d.door ? ', from outside' : ''}`)),
    d.id !== r.this && h('button', { class: 'b', onclick: () => A.link.ask('sign_off', { device: d.id }).then(() => { toast(d.kind === 'key' ? 'The key is gone.' : 'Signed out.'); draw(); }).catch(trouble) }, d.kind === 'key' ? 'Delete' : 'Sign out'))))).catch(e => list.replaceChildren(h('p', { class: 'bad' }, e.message)));
  open(root); draw();
}
