// Shows a conversation: messages, steps, changes, and the question an agent waits with.
import { h, clock, glyph } from './util.js';
import { markdown, code } from './markdown.js';

const STEP = new Set(['tool', 'helper']);
const verbs = [['Edit', 'Edited', 'file'], ['Read', 'Read', 'file'], ['Command', 'Ran', 'command'], ['Search', 'Searched', 'time'], ['Tool', 'Used', 'tool'], ['helper', 'Started', 'helper']];
const sort = e => e.kind === 'helper' ? 'helper' : /^(Edit|MultiEdit|Write|NotebookEdit)$/.test(e.name) ? 'Edit' : e.name === 'Read' ? 'Read' : /^(Bash|Command)$/.test(e.name) ? 'Command' : /^(Grep|Glob|WebSearch|WebFetch)$/.test(e.name) ? 'Search' : 'Tool';

export function counts(diff) {
  let add = 0, del = 0;
  for (const d of diff || []) for (const l of d.lines) l[0] === '+' ? add++ : l[0] === '-' && del++;
  return [add, del];
}

function summary(steps) {
  const n = {};
  for (const e of steps) n[sort(e)] = (n[sort(e)] || 0) + 1;
  const parts = verbs.filter(([k]) => n[k]).map(([k, verb, noun]) => `${verb.toLowerCase()} ${n[k]} ${noun}${n[k] > 1 ? 's' : ''}`);
  const text = parts.join(', ');
  return text[0].toUpperCase() + text.slice(1);
}

function diff(d) {
  const [add, del] = counts([d]);
  return h('div', { class: 'diff' }, h('div', { class: 'f' }, h('span', null, d.file.split('/').slice(-3).join('/')), h('span', null, `+${add} −${del}`)),
    h('div', { class: 'lines', tabindex: '0' }, d.lines.map(l => h('div', { class: l[0] === '+' ? 'add' : l[0] === '-' ? 'del' : l.startsWith('@@') ? 'at' : null }, l || ' '))));
}

// A patch as git writes it, one part for each file. Long ones start folded.
export function patch(text) {
  const files = [];
  let d = null, head = true;
  for (const l of text.replace(/\n$/, '').split('\n')) {
    if (l.startsWith('diff --git ')) { head = true; files.push(d = { file: l.slice(l.lastIndexOf(' b/') + 3), lines: [] }); } else if (d) {
      if (l.startsWith('@@')) head = false;
      if (!head) d.lines.push(l); else if (/^(new file|deleted file|Binary)/.test(l)) d.lines.push(l);
    }
  }
  const few = files.reduce((n, f) => n + f.lines.length, 0) < 500;
  return files.map(f => {
    const [add, del] = counts([f]), row = h('details', { class: 'step' }, h('summary', { class: 'tool' }, h('b', null, f.file), h('span', { class: 'n' }, `+${add} −${del}`)));
    const fill = () => row.childElementCount < 2 && row.append(h('div', { class: 'inside' }, diff(f)));
    row.addEventListener('toggle', () => row.open && fill());
    if (few) { fill(); row.open = true; }
    return row;
  });
}

export class View {
  // opened: which steps are unfolded, kept here so that new entries do not fold them again
  constructor(talk, { compact = false, back = null } = {}) {
    Object.assign(this, { talk, compact, back, blocks: new Map(), opened: new Set(), stick: true, pending: null });
    this.inner = h('div', { class: 'flow' });
    this.tail = h('div', { class: 'flow tail' });
    this.down = h('button', { class: 'b holo down', hidden: true, onclick: () => this.bottom(true) }, 'New below');
    this.root = h('div', { class: 'msgs' + (compact ? ' compact' : ''), tabindex: '0', role: 'log', 'aria-label': 'Conversation' }, this.inner, this.tail);
    this.box = h('div', { class: 'scroll' }, this.root, this.down);
    this.root.addEventListener('scroll', () => {
      this.stick = this.root.scrollHeight - this.root.scrollTop - this.root.clientHeight < 90;
      if (this.stick) this.down.hidden = true;
      if (this.root.scrollTop < 500 && this.ready) talk.older();
    }, { passive: true });
    this.sized = new ResizeObserver(() => { if (this.stick) this.bottom(); });
    this.sized.observe(this.root); this.sized.observe(this.inner);
    this.listen = e => this.draw(e.detail);
    talk.addEventListener('change', this.listen);
    this.draw('all');
  }

  close() { this.talk.removeEventListener('change', this.listen); this.sized.disconnect(); this.box.remove(); }

  bottom(smooth) { this.stick = true; this.down.hidden = true; this.root.scrollTo({ top: this.root.scrollHeight, behavior: smooth ? 'smooth' : 'instant' }); }

  // What stands below the conversation: a message on its way, the question, or what it is doing.
  foot(...nodes) { this.tail.replaceChildren(...nodes.filter(Boolean)); if (this.stick) this.bottom(); }

  draw(what) {
    const { talk, root } = this;
    const height = root.scrollHeight, top = root.scrollTop;
    const list = this.compact ? talk.list.slice(-40) : talk.list, groups = [];
    for (const e of list) {
      const last = groups.at(-1);
      if (STEP.has(e.kind) && last && STEP.has(last[0].kind)) last.push(e); else groups.push([e]);
    }
    const next = new Map(), nodes = [];
    for (const g of groups) {
      const key = STEP.has(g[0].kind) ? 's' + g.at(-1).id + g[0].id : g[0].id, mark = g.map(e => e.v).join() + (g === groups.at(-1));
      const old = this.blocks.get(key);
      const node = old && old.mark === mark ? old.node : STEP.has(g[0].kind) ? this.steps(g, g === groups.at(-1)) : this.entry(g[0]);
      next.set(key, { mark, node });
      nodes.push(node);
    }
    if (!list.length && talk.loaded) nodes.push(h('p', { class: 'none' }, talk.error || 'Nothing has been said here yet.'));
    this.blocks = next;
    if (talk.more && !this.compact) nodes.unshift(h('p', { class: 'none' }, 'Earlier messages load as you scroll up.'));
    // Replace only what differs, so that selected text and scroll positions inside survive.
    const now = this.inner.childNodes;
    let i = 0;
    for (const n of nodes) { if (now[i] !== n) this.inner.insertBefore(n, now[i] || null); i++; }
    while (this.inner.childNodes.length > nodes.length) this.inner.lastChild.remove();
    if (what === 'older') root.scrollTop = top + root.scrollHeight - height;
    else if (this.stick) this.bottom();
    else if (what === 'news') this.down.hidden = false;
    this.ready = talk.loaded && talk.list.length > 0;
  }

  // Shows an entry that may be further up than what is loaded.
  async reveal(id) {
    const { talk } = this, find = () => talk.list.find(e => e.id === id || e.id.startsWith(id + ':'));
    for (let i = 0; i < 60 && !talk.loaded; i++) await new Promise(r => setTimeout(r, 100));
    this.stick = false;
    for (let i = 0; i < 40 && !find() && talk.more; i++) await talk.older();
    const e = find();
    if (!e) return false;
    this.draw('all');
    const node = [...this.blocks].find(([k]) => k === e.id)?.[1].node;
    if (!node) return false;
    this.stick = false;
    node.scrollIntoView({ block: 'center' });
    node.classList.add('found-it');
    return true;
  }

  entry(e) {
    const when = e.at ? { title: clock(e.at) } : {};
    if (e.kind === 'you') {
      const said = h('div', { class: 'you', ...when }, clip(e.text), e.pictures ? h('small', null, e.pictures > 1 ? `${e.pictures} pictures` : 'A picture') : null);
      return this.back ? h('div', { class: 'mine' }, h('button', { class: 'back', title: 'Start again from before this message, in a new session', onclick: () => this.back(e) }, 'Go back to here'), said) : said;
    }
    if (e.kind === 'say') return h('div', { class: 'say' + (e.partial ? ' partial' : ''), ...when }, markdown(e.text));
    if (e.kind === 'from' || e.kind === 'to') return h('div', { class: 'wire', ...when }, h('b', null, e.kind === 'from' ? `Message from ${name(e.who)}` : `Message to ${name(e.who)}`), h('div', null, markdown(e.text.slice(0, 6000))));
    if (e.kind === 'asked') return h('div', { class: 'asked', ...when }, h('b', null, e.title), e.answer ? h('span', null, 'You answered: ' + e.answer) : null);
    return h('div', { class: 'note', ...when }, e.more ? h('details', null, h('summary', null, e.text), h('div', { class: 'say' }, markdown(e.more))) : e.text);
  }

  steps(list, last) {
    const root = h('div', { class: 'steps' }), key = 'g' + list[0].id;
    const rows = list.map(e => this.step(e));
    const keep = last ? 3 : list.length > 3 ? 0 : 3, hide = list.length - keep;
    if (hide > 0) {
      const early = h('div', { class: 'early' }, rows.slice(0, hide)), open = this.opened.has(key);
      early.hidden = !open;
      const label = summary(keep ? list.slice(0, hide) : list), fold = h('button', { class: 'tool fold', 'aria-expanded': String(open), onclick: () => {
        early.hidden = !early.hidden; fold.setAttribute('aria-expanded', String(!early.hidden)); early.hidden ? this.opened.delete(key) : this.opened.add(key);
      } }, h('b', null, label));
      root.append(fold, early);
    }
    root.append(...rows.slice(Math.max(0, hide)));
    return root;
  }

  step(e) {
    const [add, del] = counts(e.diff), body = [];
    const row = h('details', { class: 'step ' + e.state }, h('summary', { class: 'tool' }, h('b', null, e.title), add + del ? h('span', { class: 'n' }, `+${add} −${del}`) : null, e.state === 'failed' ? h('span', { class: 'bad' }, 'failed') : null));
    const fill = () => {
      if (body.length) return;
      if (e.detail && e.detail !== e.title) body.push(e.kind === 'helper' ? h('div', { class: 'say' }, markdown(e.detail)) : h('p', { class: 'cmd' }, e.detail));
      for (const d of e.diff || []) body.push(diff(d));
      if (e.output) body.push(h('pre', { class: 'out', tabindex: '0' }, e.output));
      if (!body.length) body.push(h('p', { class: 'none' }, e.state === 'running' ? 'No output yet.' : 'No output.'));
      row.append(h('div', { class: 'inside' }, body));
    };
    row.addEventListener('toggle', () => { if (row.open) { fill(); this.opened.add(e.id); } else this.opened.delete(e.id); });
    const small = !this.compact && e.diff && add + del > 0 && add + del <= 16 && e.diff.length === 1 && !this.opened.has('-' + e.id);
    if (this.opened.has(e.id) || small) { row.open = true; fill(); }
    return row;
  }
}

const name = who => /^(uds:|a[0-9a-f]{8,})/.test(who) ? 'a helper' : who;

function clip(text) {
  if (text.length < 2400) return text;
  const more = h('button', { class: 'more', onclick: () => more.parentNode.replaceChildren(text) }, 'Show all');
  return [text.slice(0, 1500) + '… ', more];
}

// What it wants to run. When not all of it fits, that must be plain to see.
function whole(text) {
  const p = h('p', { class: 'cmd', tabindex: -1 }, text), more = h('button', { class: 'more', hidden: true, onclick: () => { p.style.maxHeight = 'none'; more.hidden = true; } }, 'There is more. Show all of it');
  requestAnimationFrame(() => { more.hidden = p.scrollHeight <= p.clientHeight + 2; });
  return [p, more];
}

// The question an agent waits with. `answer(index)` returns a promise.
export function gate(s, { answer, terminal, title, officer, kind }) {
  const q = s.ask, trouble = h('p', { class: 'bad', role: 'alert' });
  const pick = async (i, words) => {
    root.querySelectorAll('button,input').forEach(b => { b.disabled = true; });
    trouble.textContent = '';
    try { await answer(q, i, words); } catch (e) { trouble.textContent = e.message; root.querySelectorAll('button,input').forEach(b => { b.disabled = false; }); }
  };
  const first = q.options.findIndex(o => !/^No\b/.test(o.label)), detailed = q.options.some(o => o.detail || o.checked !== null && o.checked !== undefined);
  const input = q.free && h('input', { class: 'free', 'aria-label': 'Your own answer', placeholder: 'Your own answer', onkeydown: e => { if (e.key === 'Enter' && input.value.trim()) pick(-1, input.value.trim()); } });
  const root = h('div', { class: 'p gate asks' }, h('div', { class: 'tape' }), title,
    q.title && h('p', { class: 'kind' }, q.title), q.cut && !q.whole && h('p', { class: 'hint' }, 'The beginning of this does not fit on its screen. Look in the terminal before you answer.'), q.body && whole(q.body), h('h3', null, q.question || 'It waits for you'),
    q.options.length ? h('div', { class: 'btns' + (detailed ? ' tall' : '') }, q.options.map((o, i) => h('button', { class: 'b' + (i === first && !detailed || /^(Next|Submit|Done|Continue)$/.test(o.label) ? ' go' : ''), disabled: !q.ready, onclick: () => pick(i) },
      o.checked === true ? '☑ ' : o.checked === false ? '☐ ' : '', o.label, o.detail && h('small', null, o.detail)))) : null, input,
    q.hint && !q.ready ? h('p', { class: 'hint' }, q.hint) : null, officer && h('p', { class: 'hint officer' }, { looking: 'The first officer reads your rules…', left: 'The first officer left it to you. ' + officer.why, answered: 'The first officer answered: ' + officer.why }[officer.state]), kind && h('button', { class: 'more', onclick: kind }, 'Yes to this kind for an hour…'), trouble,
    terminal && (!q.options.length || !q.ready || q.cut && !q.whole) ? h('div', { class: 'btns' }, h('button', { class: 'b', onclick: terminal }, 'Open the terminal')) : null);
  root.dataset.ask = q.id + q.ready + !!kind + q.options.map(o => o.checked).join();
  return root;
}

export { glyph, code };
