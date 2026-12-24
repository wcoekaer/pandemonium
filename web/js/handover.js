// Hand the work of a session over to the other tool. The agent writes it, or it is put together without one. You read it, and start the new session yourself.
import { h, glyph } from './util.js';
import { A, left, openSession, place, render, trouble } from './app.js';
import { open, shut, launch } from './panels.js';
import { isScout } from './pathfinder.js';
import { stuck } from './patrol.js';

const soft = 'color:var(--soft)', NAME = { claude: 'Claude', codex: 'Codex' }, at = s => ({ machine: s.machine, session: s.id });
const account = (s, tool = s.tool) => A.machine(s.machine).accounts.find(a => a.tool === tool && (tool !== s.tool || (a.profile || '') === (s.profile || '')) && a.id && a.windows.length);
export const other = s => { const to = s.tool === 'claude' ? 'codex' : 'claude', m = A.machine(s.machine); return m.up && (to === 'claude' ? m.claude && m.tmux : m.codex) ? to : ''; };
// What the account of a session has left, when that is little and the other tool has more there.
export const nearly = s => { const a = account(s), to = other(s), b = to && account(s, to); return a && b && left(a) <= 10 && left(b) >= 25 ? left(a) : null; };

export async function handOver(s) {
  const to = other(s), body = h('div'), root = h('div', { class: 'p', style: 'width:min(760px,94vw)' }, shut(), h('h1', null, 'Hand over to ' + NAME[to]), body);
  let timer;
  const write = plain => { body.replaceChildren(h('p', { class: 'none', style: 'margin-top:14px' }, 'One moment…')); A.link.ask('handover_write', { ...at(s), to, plain }).then(look, wrong); };
  const wrong = e => body.replaceChildren(h('p', { class: 'bad', style: 'margin-top:14px' }, e.message));
  const begin = () => body.replaceChildren(h('p', { style: 'margin:8px 0 16px;' + soft }, `${NAME[to]} goes on in the same folder, ${s.folder}. It gets a text that says what this is about. You read it first and can change it. This session stays open as it is.`),
    h('div', { class: 'btns' }, h('button', { class: 'b holo', onclick: () => write(false) }, `Let ${NAME[s.tool]} write it`), h('button', { class: 'b', onclick: () => write(true) }, 'Put it together without it')),
    h('p', { class: 'none', style: 'margin-top:12px' }, `${NAME[s.tool]} knows best what matters, and uses a little of its budget for it. Without it, the text has your last messages, its last words and what git says.`));
  const ready = o => {
    const words = h('textarea', { 'aria-label': 'The handover', style: 'height:min(46vh,420px);margin-top:12px', value: o.text });
    body.replaceChildren(h('p', { style: 'margin-top:8px;' + soft }, o.by === 'agent' ? `${NAME[s.tool]} wrote this. Read it before it goes on.` : `${NAME[s.tool]} was not asked, because ${o.why}. This was put together from the conversation and from git.`), words,
      h('div', { class: 'fire' }, h('button', { class: 'more', onclick: () => begin() }, 'Do it again'), h('button', { class: 'b holo', onclick: () => launch({ machine: s.machine, cwd: s.cwd, tool: to, text: words.value }) }, 'Choose how it starts')));
  };
  const look = async () => {
    clearTimeout(timer);
    if (!root.isConnected) return;
    try {
      const o = await A.link.ask('handover_get', at(s));
      if (o.to !== to) return begin();
      if (o.state === 'ready') return o.text ? ready(o) : wrong(new Error(o.why));
      body.replaceChildren(h('p', { style: 'margin:14px 0;' + soft }, `${NAME[s.tool]} writes the handover. This can take a minute or two. You can close this and come back.`), h('button', { class: 'b', onclick: () => write(true) }, 'Do not wait for it'));
      timer = setTimeout(look, 1500);
    } catch { begin(); }
  };
  open(root, { closed: () => clearTimeout(timer) });
  if ((A.handover || []).some(o => o.key === s.key)) look(); else begin();
}

export function handoverCard() {
  const found = new Map(), told = stuck();
  for (const s of [...A.sessions].sort((a, b) => b.last - a.last)) { const n = A.now() - s.last < 86400 && !A.members.has(s.key) && !isScout(s) && told.get(s.key) !== 'stopped' ? nearly(s) : null, id = n !== null && account(s).id; if (id && !found.has(id) && A.now() - (A.memory['hand:' + id] || 0) > 43200) found.set(id, [s, n]); }
  const list = [...found];
  return { mark: list.map(([id, [s, n]]) => [id, s.key, s.title, n]), build: () => list.map(([id, [s, n]]) => { const later = () => { A.remember('hand:' + id, Math.floor(A.now())); render(); }; return h('div', { class: 'p q' }, h('h3', null, `This account has ${n}% left`), h('div', { class: 'who' }, glyph(s.tool), h('button', { onclick: () => openSession(s) }, h('b', null, s.title), place(s))),
    h('p', { class: 'words' }, `${NAME[other(s)]} has more there, and could go on with the work.`), h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => handOver(s).catch(trouble) }, 'Hand over'), h('button', { class: 'b', onclick: later }, 'Not now'))); }) };
}
