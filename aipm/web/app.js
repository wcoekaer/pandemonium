// AI-PM: ask in front, read on the sheet, and see behind it where Claude is looking.
import { $, $$, ago, h, TOUCH } from './util.js';
import { markdown } from './markdown.js';
import { Stage } from './world.js';
import { WORLDS, colors, keep, light, look, paint, wear, world } from './look.js';

const app = $('#app'), KINDS = [['', 'Answer', 'chat'], ['pdf', 'PDF', 'file-document'], ['slides', 'Slides', 'play'], ['document', 'Document', 'edit'], ['page', 'Page', 'widgets']];
const KIND = { pdf: 'PDF', page: 'Page', document: 'Word document', slides: 'Slides', table: 'Table', text: 'Text', archive: 'Archive', picture: 'Picture' };
const S = { me: null, talk: null, view: '', want: '', focus: new Set(), file: null, shown: new Map() };
const ico = (name, label) => h('i', { class: 'aw-ico aw-ico-' + name, 'aria-hidden': label ? null : 'true', 'aria-label': label });
const button = (icon, text, go, props = {}) => h('button', { type: 'button', onclick: go, ...props, class: 'btn ' + (props.class || '') }, icon && ico(icon), text && h('span', null, text));
const pretty = name => name.replace(/-/g, ' ');
const when = at => { const x = ago(Date.now() / 1000 - at); return x === 'now' ? 'just now' : x + ' ago'; };
const size = n => n < 1000 ? n + ' bytes' : n < 1e6 ? Math.round(n / 1000) + ' KB' : (n / 1e6).toFixed(1) + ' MB';
const stage = new Stage($('#stage'), { pick: name => { S.focus.has(name) ? S.focus.delete(name) : S.focus.add(name); focused(); } });

async function api(path, body, method) {
  let r;
  try { r = await fetch(path, body || method ? { method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) } : undefined); } catch { throw new Error('AI-PM cannot be reached. Check your connection.'); }
  if (r.status === 401 && path !== '/api/enter') { if (S.me) out(); throw Object.assign(new Error('Your sign-in has ended.'), { out: true }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'That did not work. Try again.');
  return d;
}
let quiet;
function tell(text, bad) { const t = $('#tell'); t.textContent = text; t.className = bad ? 'on bad' : 'on'; clearTimeout(quiet); quiet = setTimeout(() => { t.className = ''; }, 5000); }
const go = f => async (...a) => { try { await f(...a); } catch (e) { tell(e.message, true); } };

// A change of the page that the browser may smooth: the box to ask in moves, the sheet slides in.
function change(f) {
  if (!document.startViewTransition || document.hidden || stage.calm) return f();
  document.startViewTransition(f).ready.catch(() => {});
}

// ---- signing in ----

function enter(error) {
  S.view = 'enter'; document.body.dataset.view = 'enter'; stage.open = false; stage.set([]);
  const field = h('input', { type: 'password', name: 'token', autocomplete: 'current-password', placeholder: 'pm_…', 'aria-label': 'Token', spellcheck: false, autocapitalize: 'off', required: true });
  const form = h('form', { class: 'door', onsubmit: async e => { e.preventDefault(); await use(field.value); } },
    h('h1', null, 'Ask your products anything.'),
    h('p', null, 'AI-PM reads the source, and answers in plain words, documents and slides.'),
    h('div', { class: 'key' }, ico('key'), field, h('button', { class: 'btn main', type: 'submit' }, 'Sign in')),
    h('p', { class: 'no', role: 'alert' }, error || ''),
    h('p', { class: 'hint' }, 'Your token came with your invitation. It works like a password, so keep it to yourself.'));
  app.replaceChildren(head(true), form);
  if (!TOUCH) field.focus();
  const use = async token => {
    form.classList.add('busy');
    try { await api('/api/enter', { token: token.trim() }); await start(); } catch (e) { $('.no', form).textContent = e.message; form.classList.remove('busy'); field.select(); }
  };
  return use;
}

function out() { events?.close(); events = null; S.me = S.talk = null; S.focus.clear(); enter('Your sign-in has ended. Use your token again.'); }

async function start() {
  S.me = await api('/api/me');
  stage.set(S.me.projects); stage.open = true;
  listen();
  const at = location.hash.match(/^#(talk|file)=([0-9a-f]{16})$/);
  if (at?.[1] === 'talk') await open(at[2]).catch(() => home());
  else if (at) { const f = S.me.files.find(f => f.id === at[2]); f ? (await open(f.talk).catch(() => home()), view(f)) : home(); }
  else home();
}

// ---- the parts that are always there ----

function head(bare) {
  return h('header', null, h('button', { class: 'logo', type: 'button', 'aria-label': 'AI-PM, a new question', onclick: () => S.me && home() }, h('img', { src: '/ui/icon.svg', alt: '' }), h('span', null, 'AI-PM')), h('nav', null,
    !bare && button('plus', 'New question', () => home(), { class: 'only-talk', title: 'New question' }),
    !bare && button('search', 'Find', find, { title: 'Find (⌘K)' }),
    !bare && button('layers', 'Results', () => results(), { title: 'Everything that was made for you' }),
    button('theme', 'Look', looks, { title: 'Worlds, light and dark' }),
    !bare && button('logout', '', go(async () => { await api('/api/leave', {}); events?.close(); events = null; S.me = S.talk = null; S.focus.clear(); history.replaceState(null, '', '/'); enter(); }), { title: 'Sign out', 'aria-label': 'Sign out' })));
}

function dock() {
  const busy = S.talk?.busy, text = h('textarea', { rows: 1, 'aria-label': 'Your question', placeholder: S.talk ? 'Ask more about this' : 'Ask about your products', maxLength: 20000, enterKeyHint: 'send', oninput: grow, onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !TOUCH) { e.preventDefault(); ask(); } } });
  text.value = S.draft || '';
  const box = h('form', { class: 'dock', onsubmit: e => { e.preventDefault(); ask(); } }, text,
    h('div', { class: 'tools' }, h('div', { class: 'wants', role: 'radiogroup', 'aria-label': 'What you want back' }, KINDS.map(([id, name, icon]) => h('button', { type: 'button', role: 'radio', class: 'want', 'aria-checked': String(S.want === id), data: { want: id }, onclick: () => want(id) }, ico(icon), h('span', null, name)))),
      h('button', { type: 'button', class: 'want which', onclick: projects }, ico('filter'), h('span')),
      busy ? h('button', { type: 'button', class: 'send stop', 'aria-label': 'Stop', title: 'Stop', onclick: go(() => api(`/api/talk/${S.talk.id}/stop`, {})) }, ico('stop'), h('span', null, 'Stop')) : h('button', { type: 'submit', class: 'send', 'aria-label': 'Ask', title: 'Ask' }, ico('send'), h('span', null, 'Ask'))));
  function grow() { S.draft = text.value; text.style.height = 'auto'; text.style.height = Math.min(text.scrollHeight, innerHeight * .32) + 'px'; box.classList.toggle('ready', !!text.value.trim()); }
  requestAnimationFrame(grow);
  return box;
}
function want(id) { S.want = id; $$('.want[role=radio]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.want === id))); }

function focused() {
  stage.focus(S.focus);
  const s = $('.which span'), n = S.me?.projects.length || 0, f = [...S.focus];
  if (s) { s.parentNode.dataset.n = f.length || ''; s.parentNode.title = 'Choose projects'; s.textContent = !f.length ? n === 1 ? pretty(S.me.projects[0].name) : `All ${n} projects` : f.length < 3 ? 'Only ' + f.map(pretty).join(' and ') : `Only ${f.length} projects`; s.parentNode.classList.toggle('on', f.length > 0); }
}

// Tells the world which part of the window is free for it, and where questions start from.
function room() {
  const r = $('.room')?.getBoundingClientRect(), d = $('.dock')?.getBoundingClientRect();
  if (r) stage.into({ x: r.x, y: r.y, w: Math.max(40, r.width), h: Math.max(40, r.height) }, d ? { x: d.x + d.width * .5, y: d.y + 10 } : { x: innerWidth / 2, y: innerHeight });
}
addEventListener('resize', () => { room(); });

// ---- the first page ----

function starters() {
  const p = [...S.me.projects].sort((a, b) => (b.when || 0) - (a.when || 0)), a = p[0], b = p[1] || a, any = p[Math.floor(Math.random() * p.length)];
  if (!a) return [];
  return [['', `What changed in ${pretty(a.name)} in the last two weeks?`], ['pdf', `Explain how ${pretty(b.name)} works, for somebody new`], ['slides', `Introduce ${pretty(any.name)} to a customer`], ...p.length > 2 ? [['', 'Which of my products can people sign in to, and how?']] : [['page', `Draw a map of ${pretty(a.name)}: its parts and how they talk`]]];
}

function home() {
  const show = () => {
    S.view = 'home'; S.talk = null; S.file = null; document.body.dataset.view = 'home'; document.title = 'AI-PM'; history.replaceState(null, '', '/');
    stage.rest(); stage.think(S.me.talks.some(t => t.busy));
    const talks = S.me.talks, none = !S.me.projects.length;
    app.replaceChildren(head(), h('div', { class: 'room' }), h('main', { class: 'front' }, h('h1', null, `What do you want to know, ${S.me.name.split(' ')[0]}?`),
      h('div', { class: 'ask' }, dock(),
        none ? h('p', { class: 'hint' }, 'None of your projects has arrived here yet. They are fetched every five minutes.') : h('div', { class: 'starters' }, starters().map(([w, t]) => h('button', { type: 'button', onclick: () => { S.draft = t; want(w); const x = $('.dock textarea'); x.value = t; x.dispatchEvent(new Event('input')); x.focus(); } }, ico(KINDS.find(k => k[0] === w)[2]), t)))),
      talks.length > 0 && h('aside', null, h('h2', null, 'Earlier'), h('ul', null, talks.slice(0, 4).map(t => h('li', null, h('button', { type: 'button', onclick: go(() => open(t.id)) }, h('span', null, t.title), h('time', null, t.busy ? 'answering now' : when(t.last)))))), talks.length > 4 && button('', `All ${talks.length}`, find, { class: 'more' }))));
    focused(); room(); allowance();
    if (!TOUCH) $('.dock textarea').focus();
  };
  document.body.dataset.view && document.body.dataset.view !== 'enter' ? change(show) : show();
}
function allowance() { if (S.me.used >= .8) $('.dock')?.after(h('p', { class: 'hint' }, S.me.used >= 1 ? 'You have used what you have for today. It starts again at midnight UTC.' : `You have used ${Math.round(S.me.used * 100)}% of what you have for today.`)); }

// ---- a conversation ----

async function ask() {
  const text = (S.draft || '').trim();
  if (!text || S.asking || S.talk?.busy) return;
  S.asking = true;
  try {
    const got = await api('/api/ask', { text, want: S.want, focus: [...S.focus], ...S.talk ? { talk: S.talk.id } : {} });
    S.draft = ''; want('');
    if (S.talk?.id !== got.talk) await open(got.talk); else { const x = $('.dock textarea'); if (x) { x.value = ''; x.dispatchEvent(new Event('input')); } }
  } catch (e) { tell(e.message, true); } finally { S.asking = false; }
}

async function open(id) {
  const t = await api('/api/talk/' + id);
  const show = () => {
    S.view = 'talk'; S.talk = t; S.file = null; S.shown.clear(); document.body.dataset.view = 'talk'; document.title = t.title; history.replaceState(null, '', '#talk=' + id);
    app.replaceChildren(head(), h('div', { class: 'room' }), h('div', { class: 'side' }, dock()), h('main', { class: 'sheet' }, bar(), h('div', { class: 'scroll', onscroll: e => { const x = e.target; S.stick = x.scrollHeight - x.scrollTop - x.clientHeight < 90; } }, h('div', { class: 'paper' }))));
    S.stick = true; stage.rest(); draw(true); focused(); room(); stage.think(t.busy);
    for (const e of t.entries) if (e.kind === 'step') looked(e, true);
    const last = $$('.paper article').at(-1), box = $('.scroll'); if (t.busy) box.scrollTop = box.scrollHeight; else if (last) box.scrollTop = Math.max(0, last.offsetTop - 24);
  };
  change(show);
}

function bar() {
  const t = S.talk, title = h('button', { type: 'button', class: 'title', title: 'Rename', onclick: () => { const i = h('input', { value: t.title, 'aria-label': 'Title', maxLength: 120, onkeydown: e => { if (e.key === 'Enter') i.blur(); if (e.key === 'Escape') { i.value = t.title; i.blur(); } }, onblur: go(async () => { const v = i.value.trim(); i.replaceWith(title); if (v && v !== t.title) { await api('/api/talk/' + t.id, { title: v }); t.title = title.textContent = v; } }) }); title.replaceWith(i); i.select(); } }, t.title);
  return h('div', { class: 'bar' }, title, h('span', { class: 'grow' }), button('trash', '', () => sure('Delete this conversation?', 'Its answers and the files it made are removed for good.', 'Delete', async () => { await api('/api/talk/' + t.id, {}, 'DELETE'); S.me.talks = S.me.talks.filter(x => x.id !== t.id); S.me.files = S.me.files.filter(f => f.talk !== t.id); home(); }), { 'aria-label': 'Delete this conversation', title: 'Delete' }),
    button('close', '', () => home(), { 'aria-label': 'Close', title: 'Close' }));
}

const LINE = { read: ['eye', 'Reading'], search: ['search', 'Looking for'], write: ['edit', 'Writing'], run: ['command', ''], plan: ['list', ''] };
function step(e, now) { const [icon, verb] = LINE[e.icon] || LINE.run; return h('div', { class: 'step' }, ico(icon), h('span', null, verb && (now ? verb : { Reading: 'Read', 'Looking for': 'Looked for', Writing: 'Wrote' }[verb]) + ' ', h('q', null, e.text))); }
function looked(e, quiet) { for (const p of e.in || []) stage.read(p, e.icon === 'read' ? e.text : p + '/' + e.text, quiet); }

// Splits what happened into questions, and each into blocks: a run of steps, a text, files, a remark.
function turns(entries) {
  const all = [];
  entries.forEach((e, n) => {
    if (e.kind === 'you') return all.push({ n, you: e, blocks: [] });
    const t = all.at(-1), last = t?.blocks.at(-1);
    if (!t) return;
    const kind = e.kind === 'step' || e.kind === 'think' ? 'steps' : e.kind;
    if (kind === last?.kind && kind !== 'say') last.list.push(e); else t.blocks.push({ kind, n, list: [e] });
  });
  return all;
}

function draw(all) {
  const read = $('.paper'), t = S.talk;
  if (!read || !t) return;
  const list = turns(t.entries), have = $$('article', read);
  list.forEach((x, i) => { if (all || !have[i] || i === list.length - 1) { const a = article(x, t.busy && i === list.length - 1, have[i]); have[i] ? have[i] !== a && have[i].replaceWith(a) : read.append(a); } });
  if (S.stick) { const b = $('.scroll'); b.scrollTop = b.scrollHeight; }
}

function article(x, busy, was) {
  const e = x.you, tags = [...(e.focus || []).map(f => 'Only ' + pretty(f)), ...e.want ? [KIND[e.want] || e.want] : []];
  const key = b => b.kind === 'say' ? `say${b.n}` : `${b.kind}${b.n}:${b.list.length}:${busy && b === x.blocks.at(-1)}:${b.list.at(-1).text?.length || 0}`;
  // Blocks that are the same stay as they are: so nothing jumps, and what was opened stays open.
  const old = new Map(was ? [...$('.body', was).children].map(n => [n.dataset.key, n]) : []);
  const nodes = x.blocks.map(b => {
    const k = key(b), n = old.get(k), opened = old.size && [...old.values()].find(o => o.dataset.n === String(b.n))?.open;
    if (b.kind === 'say') { const live = busy && b === x.blocks.at(-1); return words(n || h('div', { class: 'words', data: { key: k } }), b.n, b.list[0].text, live); }
    if (n) return n;
    const m = block(b, busy && b === x.blocks.at(-1)); m.dataset.key = k; m.dataset.n = b.n; if (opened) m.open = true;
    return m;
  });
  const waits = busy && (!x.blocks.length || x.blocks.at(-1).kind === 'file') && h('div', { class: 'live', data: { key: 'live' } }, h('span', { class: 'orb' }), h('span', { class: 'shine' }, 'Thinking'));
  const body = was ? $('.body', was) : h('div', { class: 'body' }), next = [...nodes, ...waits ? [old.get('live') || waits] : []];
  next.forEach((n, i) => { if (body.children[i] !== n) body.insertBefore(n, body.children[i] || null); });
  while (body.children.length > next.length) body.lastChild.remove();
  const said = x.blocks.filter(b => b.kind === 'say').map(b => b.list[0].text).join('\n\n');
  if (was) { $('.after', was)?.remove(); if (!busy && said) was.append(after(said)); was.classList.toggle('busy', busy); return was; }
  return h('article', { class: busy ? 'busy' : '' }, h('h2', { class: e.text.length > 160 ? 'long' : '' }, e.text), tags.length > 0 && h('p', { class: 'tags' }, tags.map(t => h('span', null, t))), body, !busy && said && after(said));
}
const after = text => h('div', { class: 'after' }, button('copy', 'Copy answer', go(async () => { await navigator.clipboard.writeText(text); tell('Copied'); })));

function block(b, live) {
  if (b.kind === 'file') return h('div', { class: 'files' }, b.list.map(e => tile(e.file)));
  if (b.kind === 'error') return h('p', { class: 'trouble', role: 'alert' }, ico('warning'), h('span', null, b.list.at(-1).text));
  if (b.kind === 'note') return h('p', { class: 'note' }, b.list.at(-1).text);
  const steps = b.list.filter(e => e.kind === 'step'), last = b.list.at(-1), at = [...new Set(steps.flatMap(e => e.in || []))].map(pretty);
  const line = live ? h('div', { class: 'live' }, h('span', { class: 'orb' }), last.kind === 'step' ? h('span', { class: 'shine' }, step(last, true)) : h('span', { class: 'shine' }, last.text.replace(/[*_#`]/g, '').split('\n').filter(Boolean).at(-1)?.slice(0, 140) || 'Thinking'))
    : h('span', { class: 'sum' }, ico('list'), steps.length ? `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}${at.length ? ' in ' + (at.length > 3 ? at.length + ' projects' : at.join(', ')) : ''}` : 'What it thought');
  return h('details', { class: 'trace' }, h('summary', null, line), h('div', { class: 'steps' }, b.list.map(e => e.kind === 'step' ? step(e) : h('p', { class: 'thought' }, e.text))));
}

// Text arrives in pushes; it is shown at an even pace, so that it can be read along.
function words(node, n, text, live) {
  let s = S.shown.get(n);
  if (!s) S.shown.set(n, s = { at: live && !stage.calm ? 0 : text.length, node });
  Object.assign(s, { text, node, live });
  if (!live && !s.run) s.at = text.length;
  if (s.drawn !== s.at + ':' + text.length) { if (s.at < text.length && !s.run) flow(s); else if (!s.run) put(s); }
  return node;
}
function put(s) { const t = s.text.slice(0, Math.floor(s.at)); s.node.replaceChildren(...markdown(t)); s.node.classList.toggle('typing', !!s.live && s.at < s.text.length); s.drawn = s.at + ':' + s.text.length; if (S.stick && s.live) { const b = $('.scroll'); if (b) b.scrollTop = b.scrollHeight; } }
function flow(s) {
  s.run = true;
  let last = 0;
  const tick = now => {
    if (!s.node.isConnected && last) { s.run = false; s.at = s.text.length; return; }
    if (now - last > 32) { s.at = Math.min(s.text.length, s.at + Math.max(2, (s.text.length - s.at) / 14)); put(s); last = now; }
    if (s.at < s.text.length) requestAnimationFrame(tick); else { s.run = false; put(s); }
  };
  requestAnimationFrame(tick);
}

// ---- results ----

function tile(f) {
  const icon = { pdf: 'file-document', page: 'widgets', document: 'edit', slides: 'play', table: 'bars', picture: 'photo-camera' }[f.kind] || 'file';
  return h('div', { class: 'tile', data: { kind: f.kind } }, h('button', { type: 'button', class: 'face', onclick: () => view(f), 'aria-label': 'Open ' + f.title }, f.thumb ? h('img', { src: `/thumb/${f.id}?v=${f.version}`, alt: '', loading: 'lazy' }) : h('span', { class: 'blank' }, ico(icon))),
    h('div', { class: 'cap' }, h('b', null, f.title), h('span', null, `${KIND[f.kind] || 'File'}, ${size(f.size)}${f.version > 1 ? ', version ' + f.version : ''}`)), h('a', { class: 'btn', href: '/load/' + f.id, download: f.name, 'aria-label': 'Download ' + f.name, title: 'Download' }, ico('download')));
}

function results() {
  change(() => {
    S.view = 'results'; S.file = null; S.talk = null; document.body.dataset.view = 'results'; document.title = 'Results'; history.replaceState(null, '', '/');
    const files = S.me.files, kinds = [...new Set(files.map(f => f.kind))];
    const grid = h('div', { class: 'grid' }, files.map(tile));
    app.replaceChildren(head(), h('div', { class: 'room' }), h('div', { class: 'side' }, dock()), h('main', { class: 'sheet' }, h('div', { class: 'bar' }, h('b', { class: 'title' }, 'Results'), h('span', { class: 'grow' }), button('close', '', () => home(), { 'aria-label': 'Close' })),
      h('div', { class: 'scroll' }, files.length ? [kinds.length > 1 && h('div', { class: 'wants sift' }, ['', ...kinds].map(k => h('button', { type: 'button', class: 'want', 'aria-pressed': String(!k), onclick: e => { $$('.sift .want').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); $$('.tile', grid).forEach(t => { t.hidden = !!k && t.dataset.kind !== k; }); } }, k ? KIND[k] : 'All'))), grid]
        : h('div', { class: 'empty' }, h('h2', null, 'Nothing here yet'), h('p', null, 'Ask for a PDF, slides, a document or a page. What Claude makes for you is kept here.')))));
    stage.rest(); stage.think(false); focused(); room();
  });
}

function view(f) {
  S.file = f;
  const twin = ['slides', 'document', 'table'].includes(f.kind) && S.me.files.find(x => x.talk === f.talk && x.kind === 'pdf' && x.name.replace(/\.\w+$/, '') === f.name.replace(/\.\w+$/, '')), show = twin || f, can = ['pdf', 'page', 'picture', 'text'].includes(show.kind) || show.name.endsWith('.csv');
  const close = () => change(() => { S.file = null; d.remove(); removeEventListener('keydown', esc); });
  const esc = e => { if (e.key === 'Escape' && !$('dialog[open]')) close(); };
  const frame = can ? h('iframe', { src: '/show/' + show.id, title: f.title, ...show.kind === 'page' || show.name.endsWith('.svg') ? { sandbox: '' } : {} }) : h('div', { class: 'empty' }, h('h2', null, f.title), h('p', null, 'This kind of file opens in its own program.'), h('a', { class: 'btn main', href: '/load/' + f.id, download: f.name }, ico('download'), h('span', null, 'Download')));
  const d = h('section', { class: 'viewer', 'aria-label': f.title }, h('div', { class: 'bar' }, h('b', { class: 'title' }, f.title), h('span', { class: 'grow' }), S.talk?.id !== f.talk && button('chat', 'Conversation', go(() => open(f.talk))), ['pdf', 'picture'].includes(show.kind) && !show.name.endsWith('.svg') && h('a', { class: 'btn', href: '/show/' + show.id, target: '_blank', rel: 'noopener', title: 'Open in a new tab', 'aria-label': 'Open in a new tab' }, ico('external-link')),
    h('a', { class: 'btn', href: '/load/' + f.id, download: f.name }, ico('download'), h('span', null, 'Download')), button('panel-widen', '', () => d.classList.toggle('wide'), { class: 'widen', 'aria-label': 'Wider or narrower', title: 'Wider or narrower' }), button('close', '', close, { 'aria-label': 'Close', title: 'Close' })), frame);
  change(() => { $('.viewer')?.remove(); document.body.append(d); });
  addEventListener('keydown', esc);
}

// ---- panels ----

function panel(cls, label, ...inner) {
  const d = h('dialog', { class: 'panel ' + cls, 'aria-label': label, onclick: e => { if (e.target === d) d.close(); }, onclose: () => { d.dispatchEvent(new Event('gone')); d.remove(); } }, h('div', { class: 'inner' }, inner));
  document.body.append(d); d.showModal();
  return d;
}

function sure(title, text, yes, f) {
  const d = panel('sure', title, h('h2', null, title), h('p', null, text), h('div', { class: 'row' }, button('', 'Cancel', () => d.close()), button('', yes, go(async () => { d.close(); await f(); }), { class: 'main' })));
}

function projects() {
  const groups = new Map();
  for (const p of S.me.projects) (groups.get(p.group || '') || groups.set(p.group || '', []).get(p.group || '')).push(p);
  const flip = names => { const all = names.every(n => S.focus.has(n)); names.forEach(n => all ? S.focus.delete(n) : S.focus.add(n)); focused(); mark(); };
  const mark = () => $$('.p', d).forEach(b => b.setAttribute('aria-pressed', String(S.focus.has(b.dataset.name))));
  const d = panel('which-ones', 'Projects', h('h2', null, 'Your projects'), h('p', null, 'Choose some to keep the question to them. With none chosen, all of them count.'),
    [...groups].map(([g, list]) => h('section', null, g && h('button', { type: 'button', class: 'group', onclick: () => flip(list.map(p => p.name)) }, g), h('div', { class: 'ps' }, list.map(p => h('button', { type: 'button', class: 'p', data: { name: p.name }, onclick: () => flip([p.name]) }, h('b', null, pretty(p.name)), h('span', null, p.about), p.when > 0 && h('time', null, 'Changed ' + when(p.when))))))),
    h('div', { class: 'row' }, button('', 'Use all', () => { S.focus.clear(); focused(); mark(); }), button('', 'Done', () => d.close(), { class: 'main' })));
  mark();
}

async function looks(e) {
  const small = [], at = b => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const wearing = async b => { mark(); await wear(stage, at(b)); if (stage.items.length) stage.settle(true); small.forEach(s => s.wear(s.World, colors(s.id), light())); };
  const mark = () => { $$('.w', d).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === look.world))); $$('.m', d).forEach(b => b.setAttribute('aria-checked', String(b.dataset.id === look.mode))); $('.listen', d).hidden = look.world !== 'strings'; };
  const listen = h('button', { type: 'button', class: 'want listen', 'aria-pressed': String(look.sound), onclick: async () => { look.sound = !look.sound; (await import('./strings.js')).sound.on = look.sound; listen.setAttribute('aria-pressed', String(look.sound)); if (look.sound) stage.items.slice(0, 5).forEach((i, n) => setTimeout(() => stage.world.pluck?.(i, .3, .7), n * 110)); } }, ico('wave-form'), h('span', null, 'Play sound'));
  const d = panel('looks', 'Look', h('div', { class: 'row' }, h('h2', null, 'Look'), h('div', { class: 'wants', role: 'radiogroup', 'aria-label': 'Light or dark' }, [['auto', 'Automatic', 'refresh'], ['light', 'Light', 'eye'], ['dark', 'Dark', 'theme']].map(([id, name, icon]) => h('button', { type: 'button', role: 'radio', class: 'want m', data: { id }, onclick: ev => { look.mode = id; keep('mode', id); wearing(ev.currentTarget); } }, ico(icon), h('span', null, name)))), listen),
    h('div', { class: 'worlds' }, Object.entries(WORLDS).map(([id, w]) => h('button', { type: 'button', class: 'w', data: { id }, onclick: ev => { look.world = id; keep('world', id); wearing(ev.currentTarget); } }, h('span', { class: 'pic' }), h('b', null, w.name), h('span', { class: 'about' }, w.about)))));
  mark();
  // Each world shows itself in small, and something is always being read there.
  const some = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name, i) => ({ name, group: 'xy'[i % 2], files: [900, 60, 4000, 300, 25, 1500, 200][i] }));
  let turn = 0;
  for (const id of Object.keys(WORLDS)) {
    try {
      const W = await world(id), box = $(`.w[data-id=${id}] .pic`, d), s = new Stage(box, { small: true });
      if (!d.open) return s.end();
      s.id = id; small.push(s); s.set(some); s.wear(W, colors(id), light()); s.into({ x: 0, y: 0, w: s.w, h: s.h }, { x: s.w / 2, y: s.h }); s.settle(true); s.think(true);
    } catch { /* this one has no picture here */ }
  }
  const play = setInterval(() => small.forEach((s, i) => (turn + i) % 3 === 0 && s.read(some[(turn * 3 + i) % 7].name, 'f' + turn), turn++), 520);
  d.addEventListener('gone', () => { clearInterval(play); small.forEach(s => s.end()); });
  if (!d.open) d.dispatchEvent(new Event('gone'));
}

function find() {
  if ($('.finder')) return;
  const all = [...S.me.talks.map(t => ['Conversations', 'chat', t.title, t.busy ? 'answering now' : when(t.last), () => open(t.id)]), ...S.me.files.map(f => ['Results', 'file-document', f.title, KIND[f.kind], () => view(f)]),
    ...S.me.projects.map(p => ['Projects', 'filter', pretty(p.name), p.about, () => { S.focus.clear(); S.focus.add(p.name); if (S.view !== 'home') home(); focused(); $('.dock textarea')?.focus(); }]), ...Object.entries(WORLDS).map(([id, w]) => ['Worlds', 'theme', w.name, w.about, () => { look.world = id; keep('world', id); return wear(stage, [innerWidth / 2, innerHeight / 2]).then(() => stage.settle(true)); }]),
    ['Do', 'plus', 'New question', '', home], ['Do', 'layers', 'All results', '', results], ['Do', 'theme', 'Light or dark', '', () => { look.mode = light() ? 'dark' : 'light'; keep('mode', look.mode); return wear(stage, [innerWidth / 2, 60]); }]];
  let hits = [], n = 0;
  const list = h('div', { class: 'hits', role: 'listbox', id: 'hits' }), run = i => { const x = hits[i]; d.close(); x && go(async () => x[4]())(); };
  const input = h('input', { type: 'search', placeholder: 'Find a conversation, a result, a project', 'aria-label': 'Find', 'aria-controls': 'hits', oninput: sift, onkeydown: e => { const m = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (m) { e.preventDefault(); n = (n + m + hits.length) % Math.max(1, hits.length); mark(); } if (e.key === 'Enter') { e.preventDefault(); run(n); } } });
  function sift() {
    const q = input.value.toLowerCase().split(/\s+/).filter(Boolean), seen = {};
    hits = all.filter(x => q.every(w => (x[2] + ' ' + x[3] + ' ' + x[0]).toLowerCase().includes(w))).filter(x => (seen[x[0]] = (seen[x[0]] || 0) + 1) <= (q.length ? 6 : 5)); n = 0;
    let group;
    list.replaceChildren(...hits.flatMap((x, i) => [x[0] !== group && h('p', null, group = x[0]), h('button', { type: 'button', role: 'option', tabindex: -1, onclick: () => run(i), onpointermove: () => { if (n !== i) { n = i; mark(); } } }, ico(x[1]), h('b', null, x[2]), h('span', null, x[3]))].filter(Boolean)), ...hits.length ? [] : [h('p', null, 'Nothing has these words in it.')]);
    mark();
  }
  const mark = () => $$('button', list).forEach((b, i) => { b.setAttribute('aria-selected', String(i === n)); if (i === n) b.scrollIntoView({ block: 'nearest' }); });
  const d = panel('finder', 'Find', h('div', { class: 'field' }, ico('search'), input), list);
  sift(); input.focus();
}

// ---- news ----

let events, queued;
function listen() {
  events?.close();
  events = new EventSource('/api/events');
  let first = true;
  events.onmessage = go(async e => {
    const m = JSON.parse(e.data);
    if (m.out) return out();
    if (m.hello) { if (!first) { S.me = await api('/api/me'); if (S.talk) { const t = await api('/api/talk/' + S.talk.id).catch(() => null); if (t && S.talk?.id === t.id) { Object.assign(S.talk, t); draw(true); working(); } } } first = false; return; }
    if (m.dropped) { S.me.talks = S.me.talks.filter(t => t.id !== m.dropped); if (S.talk?.id === m.dropped) home(); return; }
    if (m.file) { S.me.files = [m.file, ...S.me.files.filter(f => f.id !== m.file.id)]; return; }
    if (m.used !== undefined) S.me.used = m.used;
    const t = m.talk, known = S.me.talks.find(x => x.id === t.id);
    if (t.title) { if (known) Object.assign(known, t); else S.me.talks.unshift(t); S.me.talks.sort((a, b) => b.last - a.last); }
    if (S.talk?.id !== t.id) { if (m.entry?.kind === 'step' && S.view === 'home') looked(m.entry); if (t.busy !== undefined && S.view === 'home') stage.think(S.me.talks.some(x => x.busy)); return; }
    if (m.entry && m.at >= S.talk.entries.length) { S.talk.entries[m.at] = m.entry; if (m.entry.kind === 'step') looked(m.entry); }
    if (m.more && S.talk.entries[m.at]) S.talk.entries[m.at].text += m.more;
    if (t.busy !== undefined && t.busy !== S.talk.busy) { Object.assign(S.talk, t); working(); }
    if (!queued) queued = requestAnimationFrame(() => { queued = 0; draw(); });
  });
  events.onerror = () => { if (events?.readyState === 2) setTimeout(() => S.me && listen(), 4000); };
}
function working() { stage.think(S.talk.busy); if (S.talk.busy) { stage.rest(); S.stick = true; } $('.dock')?.replaceWith(dock()); focused(); draw(); if (!TOUCH && !S.talk.busy) $('.dock textarea').focus({ preventScroll: true }); }

// A link in an answer leads out of here: the whole address is shown first, because it can carry something along.
for (const kind of ['click', 'auxclick']) addEventListener(kind, e => {
  const a = e.button !== 2 && e.target.closest?.('.words a[href]');
  if (!a) return;
  e.preventDefault();
  const d = panel('sure', 'Open this address?', h('h2', null, 'Open this address?'), h('p', null, 'It leads out of AI-PM.'), h('code', { class: 'whole' }, a.href), h('div', { class: 'row' }, button('', 'Cancel', () => d.close()), h('a', { class: 'btn main', href: a.href, target: '_blank', rel: 'noopener noreferrer', onclick: () => d.close() }, 'Open')));
});
addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 'k' && S.me) { e.preventDefault(); find(); } });
addEventListener('aipm-look', () => wear(stage));
// An address that is typed or pasted while this page is open begins anew, so that a token does not stay in it.
addEventListener('hashchange', () => { if (/^#(t|talk|file)=/.test(location.hash)) location.reload(); });

paint();
await wear(stage);
document.body.classList.add('here');
const token = location.hash.match(/^#t=([\w-]{20,80})$/)?.[1];
if (token) {
  history.replaceState(null, '', '/');
  // Somebody who is signed in is asked first: a link can be somebody else's, who could then read what is asked.
  const was = await api('/api/me').catch(() => null);
  if (!was) await enter()(token);
  else { await start(); sure('Sign in with this link?', `You are signed in as ${was.name}. If the link is not yours, whoever sent it can read what you ask from then on.`, 'Use the link', async () => { events?.close(); await enter()(token); }); }
} else await start().catch(e => enter(e.out ? '' : e.message));
