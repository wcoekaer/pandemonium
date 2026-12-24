// Missions: one goal, several agents. A map of the tasks, the plan you approve, the proof of each task, and your click at the end.
import { $, h, svg, glyph, store } from './util.js';
import { A, go, put, openSession, toast, trouble, gateOf } from './app.js';
import { open, shut, close, sure, whoIs, foldersOf } from './panels.js';
import { patch } from './view.js';
import { markdown } from './markdown.js';

const NAME = { claude: 'Claude', codex: 'Codex' }, BUSY = new Set(['working', 'proof', 'review', 'fixing']);
const over = m => m.state === 'delivered' || m.state === 'stopped';
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
const leadOf = m => m.lead && A.by.get(m.lead.machine + '/' + m.lead.session);
const with_ = (m, t, id) => id && A.by.get(m.places[t.place].machine + '/' + id);
const asking = (m, t) => t.runs.flatMap(r => [with_(m, t, r.session), with_(m, t, r.reviewer)]).find(s => s?.state === 'asks');

// Which sessions belong to which mission.
export function members(list) {
  const out = new Map();
  for (const m of list) {
    if (m.lead?.session) out.set(m.lead.machine + '/' + m.lead.session, m.id);
    for (const t of m.tasks) for (const r of t.runs) for (const s of [r.session, r.reviewer]) if (s) out.set(m.places[t.place].machine + '/' + s, m.id);
  }
  return out;
}

export function needs(m) {
  return m.state === 'ready' || m.state === 'done' || !over(m) && (!!m.error || m.places.some(p => p.state === 'failed')) || m.state === 'running' && m.tasks.some(t => t.state === 'choose');
}

export function says(m) {
  if (!over(m) && (m.error || m.places.some(p => p.state === 'failed'))) return 'Something went wrong';
  if (m.state === 'planning') return leadOf(m)?.state === 'asks' || leadOf(m)?.asks_you ? 'The lead has a question' : 'The lead makes a plan';
  if (m.state === 'ready') return 'The plan is ready for you';
  if (m.state === 'done') return 'Finished, waits for your merge';
  if (m.state === 'delivered') return m.places.some(p => p.state === 'delivered') ? 'Merged' : 'Finished, nothing had to change';
  if (m.state === 'stopped') return 'Stopped';
  const you = m.tasks.filter(t => t.state === 'choose').length, busy = m.tasks.flatMap(t => t.runs).filter(r => BUSY.has(r.state)).length, done = m.tasks.filter(t => /done|skipped/.test(t.state)).length;
  return you ? `You decide about ${many(you, 'task')}` : `${done} of ${m.tasks.length} done, ${many(busy, 'agent')} at work`;
}

function runSays(m, t, r) {
  const s = with_(m, t, r.session), v = with_(m, t, r.reviewer);
  if (s?.state === 'asks' || v?.state === 'asks') return 'needs you';
  return { new: r.path === undefined ? 'is next' : 'gets its copy ready', working: s?.live || s?.doing || 'works', fixing: 'fixes what was found', proof: 'is being checked', review: `${NAME[r.reviewer_tool] || 'Another agent'} reviews it`, ready: 'is ready', stuck: 'is stuck', failed: 'is stuck', chosen: 'is merged', dropped: 'was not used' }[r.state] || r.state;
}
function taskSays(m, t) {
  if (t.state === 'choose') return 'You decide';
  if (t.state === 'done') return 'Merged';
  if (t.state === 'skipped') return 'Left out';
  if (t.state === 'waiting') { const left = t.needs.filter(n => !/done|skipped/.test(m.tasks.find(x => x.id === n)?.state)); return m.state === 'ready' ? '' : left.length ? `Waits for ${many(left.length, 'task')}` : 'Is next'; }
  const w = runSays(m, t, t.runs.find(r => with_(m, t, r.session)?.state === 'asks') || t.runs.find(r => BUSY.has(r.state)) || t.runs[0]);
  return w[0].toUpperCase() + w.slice(1);
}
const tone = (m, t) => t.state === 'choose' || asking(m, t) ? 'asks' : t.runs.some(r => BUSY.has(r.state)) && t.state === 'working' ? 'live' : t.state === 'done' ? 'done' : t.state === 'waiting' && m.state !== 'ready' || t.state === 'skipped' ? 'dim' : '';

// What waits for you, on the bridge.
export function cards() {
  const list = (A.missions || []).filter(needs);
  return { mark: list.map(m => [m.id, m.title, says(m), m.error]), build: () => list.map(m => h('div', { class: 'p q asks' }, h('div', { class: 'who' }, missions.sign(m), h('button', { onclick: () => missions.open(m.id) }, h('b', null, m.title), 'Mission')),
    h('h3', null, says(m)), m.error && h('p', { class: 'words bad' }, m.error), h('div', { class: 'btns' }, h('button', { class: 'b go', onclick: () => missions.open(m.id) }, m.state === 'ready' ? 'Read the plan' : m.state === 'done' ? 'See the result' : 'Look at it')))) };
}

export const missions = {
  id: null, at: null, full: null,
  sign: () => svg('svg', { class: 'g', viewBox: '0 0 18 18', 'aria-hidden': 'true' }, svg('path', { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, d: 'M3 9h4M7 9l5-5M7 9l5 5' }), ...[[3, 9], [13, 4], [13, 14]].map(([x, y]) => svg('circle', { cx: x, cy: y, r: 2.6, fill: 'currentColor' }))),
  links: () => (A.missions || []).flatMap(m => m.tasks.flatMap(t => t.runs.filter(r => r.session && r.reviewer).map(r => ({ machine: m.places[t.place].machine, from: r.session, to: r.reviewer, at: A.now(), text: '' })))),
  open(id) { this.want = id; this.turn(id); go('missions'); },
  turn(id) { if (this.id !== id) { this.id = id; this.at = null; this.full = null; } },
  show() { this.update(); },

  update() {
    const list = A.missions || [];
    if (this.want && list.some(m => m.id === this.want)) { this.turn(this.want); this.want = null; }      // a new one arrives a moment after its number
    if (!list.some(m => m.id === this.id)) this.turn((list.find(needs) || list.find(m => !over(m)) || list[0])?.id || null);
    const m = list.find(x => x.id === this.id), root = $('#mission');
    put($('#fleet'), JSON.stringify([list.map(x => [x.id, x.title, says(x), needs(x)]), this.id]), () => [h('button', { class: 'b holo', onclick: () => newMission() }, 'New mission'), list.map(x => h('button', { class: 'p ship ' + (needs(x) ? 'asks' : ''), 'aria-pressed': String(x.id === this.id), data: { s: x.id }, onclick: () => this.open(x.id) }, h('b', null, x.title), h('small', null, says(x))))]);
    if (!m) return put(root, 'none', () => h('div', { class: 'empty' }, h('h1', null, 'One goal, several agents'), h('p', { style: 'max-width:620px' }, 'A lead agent reads the code and splits your goal into tasks. You approve the plan. Agents then work at the same time, each in its own copy of the code. Every result is checked, and reviewed by the other kind of agent. Nothing reaches your branch without your click.'), h('div', null, h('button', { class: 'b holo', onclick: () => newMission() }, 'Start a mission'))));
    const mark = JSON.stringify(m);
    if (this.mark !== mark) { this.mark = mark; this.fetch(m.id); }
    if (this.for !== m.id) { this.for = m.id; this.head = h('div', { class: 'top' }); this.map = h('div', { class: 'chart' }); this.body = h('div', { class: 'proofs' }); this.fits = ''; put(root, 'm' + m.id, () => [this.head, h('div', { class: 'deckscroll' }, this.map, this.body)]); }
    put(this.head, JSON.stringify([m.title, says(m), m.goal, m.state]), () => [h('div', null, h('h1', null, m.title), h('p', null, says(m))), h('div', { class: 'acts' }, leadOf(m) && h('button', { class: 'b', onclick: () => openSession(leadOf(m)) }, 'Talk to the lead'), h('button', { class: 'b', onclick: () => this.goal(m) }, 'The goal'),
      over(m) ? h('button', { class: 'b', onclick: () => this.discard(m) }, m.state === 'stopped' ? 'Throw it away' : 'Remove it from the list') : h('button', { class: 'b', onclick: () => this.stop(m) }, 'Stop it'))]);
    if (!this.at || this.at !== 'end' && !m.tasks.some(t => t.id === this.at)) this.at = null;
    const chosen = this.at || (m.state === 'ready' ? null : m.state === 'done' || m.state === 'delivered' ? 'end' : (m.tasks.find(t => t.state === 'choose') || m.tasks.find(t => asking(m, t)) || m.tasks.find(t => t.state === 'working') || m.tasks[0])?.id);
    this.chart(m, chosen);
    this.detail(m, chosen);
  },

  async fetch(id) {
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    try { const r = await A.link.ask('mission_get', { mission: id }); if (id === this.id) { this.full = r.mission; this.update(); } } catch { /* the next change tries again */ }
    this.busy = false;
    if (this.again) { this.again = false; this.fetch(this.id); }
  },

  async act(m, what, more, said) {
    try { await A.link.ask('mission_' + what, { mission: m.id, ...more }); if (said) toast(said); return true; } catch (e) { trouble(e); return false; }
  },
  async stop(m) { if (await sure({ title: `Stop ${m.title}?`, text: 'Its agents end now. What they made stays in their copies until you throw it away.', yes: 'Stop it' })) this.act(m, 'stop', {}, 'Stopped.'); },
  async discard(m) { if (m.state === 'delivered' || await sure({ title: `Throw ${m.title} away?`, text: 'The copies and branches of this mission are deleted, with everything in them that you have not merged. Your own folder and branch stay as they are.', yes: 'Throw it away' })) if (await this.act(m, 'discard')) { this.id = null; this.update(); } },
  goal(m) { open(h('div', { class: 'p', style: 'width:min(720px,94vw)' }, shut(), h('h1', null, 'The goal'), h('p', { style: 'white-space:pre-wrap;margin:14px 0' }, this.full?.goal || m.goal), m.places.map(p => h('div', { class: 'kv' }, h('span', null, `${p.name}, on ${A.machine(p.machine).name}`), h('b', null, `${p.into}${p.check ? ', checked with ' + p.check : ''}`))))); },

  // The tasks from left to right, in the order they depend on each other.
  chart(m, chosen) {
    const depth = {}, find = id => m.tasks.find(t => t.id === id), deep = t => depth[t.id] ??= t.needs.length ? 1 + Math.max(...t.needs.map(n => find(n) ? deep(find(n)) : 0)) : 0;
    m.tasks.forEach(deep);
    const cols = [];
    m.tasks.forEach(t => (cols[depth[t.id]] ||= []).push(t));
    const W = 216, G = 56, H = 78, V = 16, rows = Math.max(1, ...cols.map(c => c.length)), high = rows * (H + V) - V, first = m.kind === 'plan' ? 1 : 0, x = i => i * (W + G), y = (i, n) => (high - n * (H + V) + V) / 2 + i * (H + V);
    const at = new Map(), nodes = [], lines = [], lead = leadOf(m);
    if (first) at.set('lead', [0, y(0, 1)]);
    cols.forEach((c, i) => c.forEach((t, j) => at.set(t.id, [x(i + first), y(j, c.length)])));
    const last = cols.length + first;
    if (m.tasks.length) at.set('end', [x(last), y(0, 1)]);
    const bend = (a, b, on) => { const p = at.get(a), q = at.get(b), x0 = p[0] + W, y0 = p[1] + H / 2, x1 = q[0], y1 = q[1] + H / 2, c = Math.max(36, (x1 - x0) / 2); lines.push(svg('path', { d: `M${x0} ${y0}C${x0 + c} ${y0} ${x1 - c} ${y1} ${x1} ${y1}`, class: on })); };
    const used = new Set(m.tasks.flatMap(t => t.needs));
    for (const t of m.tasks) {
      const on = t.state === 'working' || t.state === 'choose' ? 'flow' : t.state === 'done' ? 'full' : '';
      if (t.needs.length) for (const n of t.needs) at.has(n) && bend(n, t.id, on || (find(n).state === 'done' ? 'full' : '')); else if (first) bend('lead', t.id, on);
      if (!used.has(t.id)) bend(t.id, 'end', t.state === 'done' ? 'full' : '');
    }
    const node = (id, cls, icon, title, line, click, small) => { const [a, b] = at.get(id); nodes.push({ mark: [id, a, b, cls, title, line, id === chosen, small], build: () => h('button', { class: 'p node ' + cls, 'aria-pressed': String(id === chosen), data: { s: 'n' + id }, style: `left:${a}px;top:${b}px;width:${W}px;height:${H}px`, onclick: click }, icon(), h('span', null, h('b', null, title), h('small', null, line))) }); };
    const pick = id => () => { this.at = id; this.update(); };
    if (first) node('lead', m.state === 'planning' ? (lead?.state === 'asks' || lead?.asks_you ? 'asks' : 'live') : m.state === 'ready' ? 'asks' : 'done', () => glyph(m.lead.tool), 'The plan', m.state === 'planning' ? lead?.live || lead?.doing || (lead?.state === 'turn' ? 'Waits for you' : 'Starts') : m.state === 'ready' ? 'Waits for your yes' : 'Approved', () => lead ? openSession(lead) : this.goal(m));
    for (const t of m.tasks) node(t.id, tone(m, t), () => h('span', { class: 'who2' }, (t.runs.length ? t.runs.map(r => r.tool) : t.rivals.length ? t.rivals : [t.tool]).map(glyph)), t.title, taskSays(m, t) || (m.places.length > 1 ? m.places[t.place].name : t.rivals.length ? 'They compete' : NAME[t.tool]), pick(t.id));
    if (m.tasks.length) node('end', m.state === 'done' ? 'asks' : m.state === 'delivered' ? 'done' : 'dim', () => missions.sign(m), m.places.length > 1 ? 'Your branches' : `Your branch ${m.places[0].into}`, m.state === 'done' ? 'Waits for your click' : m.state === 'delivered' ? 'Merged' : 'Nothing changes yet', pick('end'));
    const width = at.size ? Math.max(...[...at.values()].map(p => p[0])) + W : W;
    put(this.map, JSON.stringify([nodes.map(n => n.mark), lines.map(l => l.getAttribute('d') + l.getAttribute('class'))]), () => h('div', { style: `position:relative;width:${width}px;height:${high}px;margin-inline:auto` }, svg('svg', { width, height: high, 'aria-hidden': 'true' }, ...lines), nodes.map(n => n.build())));
  },

  detail(m, chosen) {
    const f = this.full?.id === m.id ? this.full : null;
    const broken = !over(m) && (m.error || m.places.find(p => p.state === 'failed')?.error);
    if (broken) return put(this.body, 'bad' + broken, () => h('div', { class: 'p proof' }, h('h2', null, 'Something went wrong'), h('p', { class: 'bad', style: 'white-space:pre-wrap' }, broken), h('div', { class: 'btns' }, h('button', { class: 'b go', onclick: () => this.act(m, 'retry') }, 'Try again'))));
    if (m.state === 'planning') { const s = leadOf(m); return put(this.body, 'plan' + JSON.stringify([s?.ask, s?.state, s?.say]), () => s?.state === 'asks' && s.ask ? gateOf(s) : h('div', { class: 'p proof' }, h('h2', null, s?.state === 'turn' ? 'The lead waits for you' : 'The lead reads the code'), h('p', null, s?.state === 'turn' ? s.say : 'When the plan is ready, it shows up here and waits for your yes. This takes a few minutes.'), s && h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => openSession(s) }, s.state === 'turn' ? 'Answer it' : 'Watch it')))); }
    if (!f) return put(this.body, 'wait', () => h('p', { class: 'none' }, 'Loading…'));
    if (m.state === 'ready') { if (f.state === 'ready') put(this.body, 'edit' + m.id + f.since, () => this.plan(f)); if (this.fits !== chosen) { this.fits = chosen; if (this.at) this.body.querySelector(`[data-task="${CSS.escape(chosen)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } return; }
    if (chosen === 'end') return put(this.body, 'end' + JSON.stringify([m.state, f.places]), () => f.places.map((p, i) => this.end(m, p, i)));
    const t = f.tasks.find(x => x.id === chosen);
    if (!t) return put(this.body, 'none', () => []);
    const small = m.tasks.find(x => x.id === chosen), asks = small.runs.map(r => { const s = [with_(m, t, r.session), with_(m, t, r.reviewer)].find(s => s?.state === 'asks'); return s ? [s.key, s.ask] : null; });
    put(this.body, 'task' + JSON.stringify([m.state, t, asks, small.runs.map(r => [!!with_(m, t, r.session), !!with_(m, t, r.reviewer), r.state === 'working' ? '' : runSays(m, t, r)])]), () => [
      h('div', { class: 'p proof wide' }, h('h2', null, t.title), t.state === 'choose' && h('p', { class: 'soon' }, t.runs.length > 1 ? 'Compare them and pick one. The mission goes on with it.' : 'This one needs your decision.'), h('details', null, h('summary', null, 'What it was asked to do'), h('div', { class: 'say' }, markdown(t.text))),
        t.runs.length === 0 && h('p', { class: 'none' }, taskSays(m, small)),
        t.state !== 'done' && t.state !== 'skipped' && m.state === 'running' && h('div', { class: 'btns' }, h('button', { class: 'b', onclick: async () => await sure({ title: 'Leave this task out?', text: 'Its agents end, and tasks that need it start without it.', yes: 'Leave it out' }) && this.act(m, 'skip', { task: t.id }) }, 'Leave it out'))),
      h('div', { class: 'runs', data: { n: t.runs.length } }, t.runs.map((r, i) => this.run(m, t, small, r, i)))]);
  },

  // One attempt at a task: what the agent says, and what the console found.
  run(m, t, small, r, i) {
    const s = with_(m, t, r.session), v = with_(m, t, r.reviewer), ask = [s, v].find(x => x?.state === 'asks' && x.ask), p = r.proof, rv = r.review, live = m.state === 'running' && t.state !== 'done' && t.state !== 'skipped';
    const machine = m.places[t.place].machine, talk = id => id && h('button', { class: 'b', onclick: () => { const key = machine + '/' + id; openSession(A.by.get(key) || { key, id, machine, tool: r.tool, title: t.title, project: m.title, folder: r.path || '', state: 'closed', since: 0, last: 0, write: true, helpers: [], ask: null, model: '', context: 0, branch: '' }); } }, 'Open its conversation');
    return h('div', { class: 'p proof ' + (r.state === 'chosen' ? 'won' : '') }, h('div', { class: 'who' }, glyph(r.tool), h('div', null, h('b', null, NAME[r.tool] + (t.runs.length > 1 ? ' ' + 'ABCD'[i] : '')), r.state === 'working' && !ask ? 'works' : runSays(m, t, small.runs[i] || r))),
      ask && gateOf(ask, ask === v && h('p', { class: 'kind' }, 'The reviewer asks')), r.error && h('p', { class: 'bad', style: 'white-space:pre-wrap' }, r.error), r.summary && h('div', { class: 'say' }, markdown(r.summary)),
      p && this.checks(p, m.places[t.place], () => A.link.ask('mission_patch', { mission: m.id, task: t.id, run: r.n })),
      rv && h('div', { class: 'line ' + (rv.ok ? 'good' : 'wrong') }, h('b', null, rv.ok ? `${NAME[rv.tool]} reviewed it and found nothing wrong` : rv.ok === false ? `${NAME[rv.tool]} reviewed it and has findings` : 'There is no review'), rv.findings && h('details', { open: !rv.ok }, h('summary', null, 'The review'), h('div', { class: 'say' }, markdown(rv.findings)))),
      r.pictures?.length ? h('div', { class: 'shots' }, r.pictures.map(x => { const src = `data:image/${x.kind};base64,${x.data}`; return h('button', { title: x.name, onclick: () => open(h('div', { class: 'p', style: 'width:auto;max-width:94vw' }, shut(), h('h1', null, x.name), h('img', { src, alt: x.name, style: 'max-width:100%;margin-top:14px' }))) }, h('img', { src, alt: x.name })); })) : null,
      h('div', { class: 'btns' }, live && /ready|stuck|failed/.test(r.state) && t.state === 'choose' && r.path && h('button', { class: 'b go', onclick: () => this.act(m, 'pick', { task: t.id, run: r.n }, 'The mission goes on with it.') }, t.runs.length > 1 ? 'Use this one' : 'Use it as it is'),
        live && (/ready|stuck|failed/.test(r.state) && t.state === 'choose' || /working|fixing/.test(r.state)) && h('button', { class: 'b', onclick: async () => { const text = await sure({ title: 'What should change?', long: true, yes: 'Send it' }); if (text) this.act(m, 'tell', { task: t.id, run: r.n, text }, 'Sent.'); } }, r.state === 'working' ? 'Tell it something' : 'Send it back'), talk(r.session)));
  },

  // The check and the changes, the same for one task and for the whole.
  checks(p, place, get) {
    const before = place.before?.ok === false, box = h('div', { class: 'patch' }), button = p.count > 0 && h('button', { class: 'more', onclick: async () => {
      if (box.childNodes.length) { box.replaceChildren(); button.textContent = 'Show the changes'; return; }
      button.textContent = 'Loading…';
      try { const r = await get(); box.replaceChildren(...patch(r.patch), ...(r.cut ? [h('p', { class: 'none' }, 'There is more than fits here. Look in the copy for the rest.')] : [])); button.textContent = 'Hide the changes'; } catch (e) { trouble(e); button.textContent = 'Show the changes'; }
    } }, 'Show the changes');
    return [p.ok === undefined ? null : h('div', { class: 'line ' + (p.ok ? 'good' : 'wrong') }, h('b', null, p.ok ? `The check passed in ${p.seconds < 1 ? 'under a second' : many(Math.round(p.seconds), 'second')}` : p.late ? 'The check took too long' : 'The check failed' + (before ? ', as it did before anything was changed' : '')), h('details', { open: !p.ok && !before }, h('summary', null, place.check), h('pre', { class: 'out', tabindex: '0' }, p.output || 'No output.'))),
      h('div', { class: 'line ' + (p.count ? 'good' : '') }, h('b', null, p.count ? `${many(p.count, 'file')} changed, +${p.add} −${p.del}` : 'Nothing was changed'), button), box];
  },

  end(m, p, i) {
    const name = `${p.name}, on ${A.machine(p.machine).name}`;
    return h('div', { class: 'p proof wide' }, h('h2', null, m.places.length > 1 ? name : 'The whole result'), p.proof ? this.checks(p.proof, p, () => A.link.ask('mission_patch', { mission: m.id, place: i })) : h('p', null, `Finished tasks come together on a branch of the mission. When all are done, the check runs again, and you decide whether it goes into ${p.into}.`),
      p.proof?.commits?.length ? h('details', null, h('summary', null, many(p.proof.commits.length, 'commit')), h('pre', { class: 'out' }, p.proof.commits.join('\n'))) : null,
      p.state === 'done' && p.path && h('p', { class: 'none', style: 'margin-top:12px' }, 'To try it yourself, open the copy: ', h('button', { class: 'more', onclick: () => navigator.clipboard.writeText(`cd ${p.path}`).then(() => toast(`Copied. Run it in a shell on ${A.machine(p.machine).name}.`), trouble) }, 'copy the command')),
      p.state === 'delivered' ? h('p', { class: 'good', style: 'margin-top:12px' }, `It is merged into ${p.into}. Nothing was pushed.`) : p.state === 'done' && m.state === 'done' ? h('div', { class: 'btns' }, h('button', { class: 'b go', onclick: async () => await sure({ title: `Merge it into ${p.into}?`, text: `${many(p.proof.count, 'file')} change in ${p.folder} on ${A.machine(p.machine).name}. Nothing is pushed.`, yes: 'Merge it' }) && this.act(m, 'deliver', { place: i }, `Merged into ${p.into}.`) }, `Merge it into ${p.into}`)) : null);
  },

  // The plan, which you can change before you say yes.
  plan(f) {
    const tasks = f.tasks.map(t => ({ ...t })), list = h('div', { class: 'plan' });
    const names = f.places.map(p => p.name), can = f.tools;
    const draw = () => list.replaceChildren(...tasks.map((t, i) => {
      const both = t.rivals.length > 1, who = h('select', { 'aria-label': 'Agent', onchange: () => { const v = who.value; t.rivals = v === 'both' ? ['claude', 'codex'] : v === 'twice' ? [t.tool, t.tool] : []; if (NAME[v]) t.tool = v; } }, [...can.map(c => [c, NAME[c]]), can.length > 1 ? ['both', 'Claude and Codex compete, I pick'] : ['twice', 'Two compete, I pick']].map(([v, n]) => h('option', { value: v, selected: both ? v === 'both' || v === 'twice' : v === t.tool }, n)));
      return h('div', { class: 'p step1', data: { task: t.id } }, h('div', { class: 'row1' }, h('b', { class: 'num' }, i + 1), h('input', { type: 'text', value: t.title, 'aria-label': 'Title', oninput: e => { t.title = e.target.value; } }), names.length > 1 && h('select', { 'aria-label': 'Place', onchange: e => { t.place = +e.target.value; } }, names.map((n, k) => h('option', { value: String(k), selected: k === t.place }, n))), who,
        h('button', { class: 'more', 'aria-label': `Remove ${t.title}`, onclick: () => { tasks.splice(i, 1); for (const o of tasks) o.needs = o.needs.filter(n => n !== t.id); draw(); } }, 'Remove')),
      h('textarea', { 'aria-label': 'What it should do', value: t.text, oninput: e => { t.text = e.target.value; } }),
      tasks.length > 1 && h('div', { class: 'after' }, h('span', null, 'Starts after'), tasks.map((o, k) => o !== t && h('button', { type: 'button', 'aria-pressed': String(t.needs.includes(o.id)), title: o.title, onclick: () => { t.needs = t.needs.includes(o.id) ? t.needs.filter(n => n !== o.id) : [...t.needs, o.id]; draw(); } }, String(k + 1)))));
    }));
    draw();
    const yes = h('button', { class: 'b go', onclick: async () => { yes.disabled = true; if (!await this.act(f, 'approve', { tasks }, 'The agents start.')) yes.disabled = false; } }, 'Approve and start');
    return [h('div', { class: 'p proof wide' }, h('h2', null, 'The plan'), f.note && h('div', { class: 'say' }, markdown(f.note)), h('p', { class: 'none' }, `Change what you like. ${f.atonce === 1 ? 'One agent works' : `Up to ${f.atonce} agents work`} at a time.`)), list,
      h('div', { class: 'btns' }, yes, h('button', { class: 'b', onclick: () => { let n = tasks.length + 1; while (tasks.some(t => t.id === 'task-' + n)) n++; tasks.push({ id: 'task-' + n, title: '', text: '', place: 0, tool: can[0], needs: [], rivals: [] }); draw(); list.lastChild.querySelector('input').focus(); } }, 'Add a task'), leadOf(f) && h('button', { class: 'b', onclick: () => openSession(leadOf(f)) }, 'Ask the lead for changes'))];
  },
};

// ---- a new mission ----

const RULES = [['edits', 'Accept edits', 'They ask you before other commands'], ['auto', 'Auto', 'Claude checks its own actions; Codex works in its folder'], ['all', 'Never ask', 'Everything is allowed, also outside the copy']];
const TEAMS = [[['claude', 'codex'], 'Claude against Codex'], [['claude', 'claude'], 'Two times Claude'], [['codex', 'codex'], 'Two times Codex'], [['claude', 'codex', 'claude'], 'Two times Claude, one Codex']];

// form: how it was filled in before a pathfinder went ahead; route: what that one brought back, {id, way, title}.
export function newMission({ text = '', form, route } = {}) {
  let last = {};
  try { last = JSON.parse(store.get('mission')) || {}; } catch { /* first time */ }
  const here = A.by.get(A.cur), able = m => m.up && (m.claude && m.tmux || m.codex), up = A.machines.filter(able), can = m => ({ claude: m.claude && m.tmux, codex: m.codex });
  const pick = { kind: 'plan', machine: here && up.some(m => m.id === here.machine) ? here.machine : up[0]?.id, tools: ['claude', 'codex'], rivals: 0, rules: last.rules === 'all' ? 'edits' : last.rules || 'edits', atonce: last.atonce || 3 }, places = [];
  if (form) { for (const k of ['kind', 'rules', 'atonce', 'rivals']) if (form[k] !== undefined) pick[k] = form[k]; if (form.tools?.length) pick.tools = form.tools; if (!TEAMS[pick.rivals]) pick.rivals = 0; if (up.some(m => m.id === form.places[0]?.machine)) pick.machine = form.places[0].machine; }
  const words = h('textarea', { 'aria-label': 'The goal', placeholder: 'What should be achieved? Say how you will know that it is right.', value: text, style: 'height:110px' }), folder = h('input', { type: 'text', 'aria-label': 'Another folder', placeholder: 'Another folder, then Return', autocomplete: 'off', spellcheck: false });
  const root = h('div', { class: 'p live' }), body = h('div'), where = h('div', { class: 'spots' }), fire = h('button', { class: 'b holo' }, 'Start the mission'), ahead = h('button', { class: 'b' }, 'Send a pathfinder first'), wrong = h('p', { class: 'bad', role: 'alert' });
  const option = (on, label, small, onclick, more) => h('button', { type: 'button', 'aria-pressed': String(on), onclick, ...more }, label, small && h('small', null, small));
  const set = more => { Object.assign(pick, more); draw(); };

  async function add(machine, cwd) {
    const known = places.find(p => p.machine === machine && p.folder === cwd);
    if (known) { places.splice(places.indexOf(known), 1); return draw(); }
    const p = { machine, folder: cwd, check: '', setup: '' };
    places.push(p); draw();
    try {
      Object.assign(p, await A.link.ask('place', { machine, folder: cwd }));
      if (places.some(o => o !== p && o.machine === machine && o.root === p.root)) places.splice(places.indexOf(p), 1);
      const old = A.memory['place:' + machine + ':' + p.root] || {};
      p.check ||= old.check || ''; p.setup ||= old.setup || '';
    } catch (e) { p.bad = e.message; }
    if (root.isConnected) draw();
  }
  const spots = () => where.replaceChildren(...places.map(p => h('div', { class: 'spot' }, h('div', null, h('b', null, `${p.folder.split('/').pop()}, on ${A.machine(p.machine).name}`), h('small', null, p.bad || (p.root ? `branch ${p.branch}${p.root !== p.folder ? ', all of ' + p.root : ''}` : 'Looking at it…')),
    p.changed > 0 && h('small', { class: 'soon' }, `${p.changed === 1 ? 'One file there is' : p.changed + ' files there are'} not committed. The agents will not see that.`), p.room === false && h('small', { class: 'soon' }, `Only ${(p.free / 1e9).toFixed(1)} GB are free there. That is not enough for copies.`)),
  !p.bad && h('input', { type: 'text', 'aria-label': 'Command that checks the work', placeholder: 'Command that checks the work, such as make test', value: p.check, autocomplete: 'off', spellcheck: false, oninput: e => { p.check = e.target.value; } }),
  !p.bad && h('input', { type: 'text', 'aria-label': 'Command that prepares a copy', placeholder: 'Command that prepares a copy, such as npm ci', value: p.setup, autocomplete: 'off', spellcheck: false, oninput: e => { p.setup = e.target.value; } }),
  h('button', { type: 'button', class: 'more', onclick: () => { places.splice(places.indexOf(p), 1); draw(); } }, 'Remove'))));
  const draw = () => {
    const m = A.machine(pick.machine), c = can(m), list = foldersOf(pick.machine), chosen = cwd => places.some(p => p.machine === pick.machine && p.folder === cwd);
    const team = places.length ? places.every(p => can(A.machine(p.machine)).claude) : c.claude, other = places.length ? places.every(p => can(A.machine(p.machine)).codex) : c.codex;
    body.replaceChildren(words, h('div', { class: 'pick', style: 'grid-template-columns:1.15fr 1fr 1.35fr 1.15fr' },
      h('div', null, h('h2', null, 'How'), option(pick.kind === 'plan', 'Plan first', 'A lead splits it into tasks, and you approve them', () => set({ kind: 'plan' })), option(pick.kind === 'rivals', 'Rival solutions', 'Several agents solve all of it, and you pick the best', () => set({ kind: 'rivals' })),
        h('h2', { style: 'margin-top:14px' }, 'Agents'), pick.kind === 'plan' ? ['claude', 'codex'].map(t => option(pick.tools.includes(t), NAME[t], whose(places[0]?.machine || pick.machine, t), () => { const x = pick.tools.includes(t) ? pick.tools.filter(o => o !== t) : [...pick.tools, t]; if (x.length) set({ tools: x }); }, { disabled: t === 'claude' ? !team : !other }))
          : TEAMS.map(([w, n], i) => option(pick.rivals === i, n, '', () => set({ rivals: i }), { disabled: w.includes('claude') && !team || w.includes('codex') && !other }))),
      h('div', null, h('h2', null, 'Machine'), A.machines.map(x => option(x.id === pick.machine, x.name, x.up ? `load ${Math.round(100 * x.load)}%` : 'not connected', () => set({ machine: x.id }), { disabled: !able(x) }))),
      h('div', null, h('h2', null, 'Folder'), h('div', { class: 'many' }, list.map(([cwd, [project]]) => option(chosen(cwd), project, cwd, () => add(pick.machine, cwd)))), folder),
      h('div', null, h('h2', null, 'Rules'), RULES.map(([id, n, d]) => option(pick.rules === id, n, d, () => set({ rules: id }))), pick.kind === 'plan' && h('select', { 'aria-label': 'How many at a time', onchange: e => { pick.atonce = +e.target.value; } }, [1, 2, 3, 4, 5, 6, 8].map(n => h('option', { value: String(n), selected: n === pick.atonce }, n === 1 ? 'One agent at a time' : `Up to ${n} agents at a time`))))),
    where, ...(route ? [h('div', { class: 'line yours' }, h('b', null, 'With the route of a pathfinder'), h('p', { style: 'color:var(--soft)' }, `${route.title}. ${pick.kind === 'plan' ? 'The lead gets' : 'The agents get'} it as information.`), h('button', { class: 'more', onclick: () => { route = null; draw(); } }, 'Leave it out'))] : []),
    h('div', { class: 'fire' }, h('span', null, 'They work in copies. Your branch changes only when you say so.', wrong), h('div', { class: 'btns', style: 'margin:0' }, A.paths && !route && ahead, fire)));
    spots();
  };
  folder.addEventListener('keydown', e => { if (e.key === 'Enter' && folder.value.trim()) { e.preventDefault(); add(pick.machine, folder.value.trim()); folder.value = ''; } });
  // What is filled in, when that is enough.
  const ready = async () => {
    wrong.textContent = '';
    if (folder.value.trim()) { const f = folder.value.trim(); folder.value = ''; await add(pick.machine, f); }
    const ok = places.filter(p => !p.bad);
    if (!words.value.trim()) { wrong.textContent = 'Say what should be achieved.'; words.focus(); return null; }
    if (!ok.length) { wrong.textContent = 'Choose the folder with the code.'; return null; }
    return ok;
  };
  const known = ok => { for (const p of ok) if (p.root) A.remember('place:' + p.machine + ':' + p.root, p.check || p.setup ? { check: p.check, setup: p.setup } : null); };
  ahead.addEventListener('click', async () => {
    const ok = await ready();
    if (!ok) return;
    ahead.disabled = true;
    try {
      await A.link.ask('path_send', { machine: ok[0].machine, text: words.value.trim(), form: { kind: pick.kind, tools: pick.tools, rivals: pick.rivals, rules: pick.rules, atonce: pick.atonce, places: ok.map(p => ({ machine: p.machine, folder: p.folder })) } });
      known(ok); close(); toast('A pathfinder is on its way. When it is back, you can start the mission with its route.');
    } catch (e) { wrong.textContent = e.message; ahead.disabled = false; }
  });
  fire.addEventListener('click', async () => {
    const ok = await ready();
    if (!ok) return;
    fire.disabled = true; fire.textContent = 'Starting…';
    try {
      const got = await A.link.ask('mission_new', { goal: words.value.trim(), kind: pick.kind, tools: pick.tools, rivals: TEAMS[pick.rivals][0], rules: pick.rules, atonce: pick.kind === 'plan' ? pick.atonce : 4, places: ok.map(p => ({ machine: p.machine, folder: p.folder, check: p.check, setup: p.setup })), path: route?.id, way: route?.way });
      store.set('mission', JSON.stringify({ rules: pick.rules, atonce: pick.atonce }));
      known(ok); close(); missions.open(got.mission);
    } catch (e) { wrong.textContent = e.message; fire.disabled = false; fire.textContent = 'Start the mission'; }
  });
  words.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) fire.click(); });
  root.append(shut(), h('h1', { style: 'margin-bottom:16px' }, 'Start a mission'), body);
  draw(); open(root, { focus: words });
  for (const p of form?.places || []) if (A.machine(p.machine).up) add(p.machine, p.folder);
}

const whose = (machine, tool) => { const a = A.machine(machine).accounts.find(x => x.tool === tool && !x.profile); return a ? whoIs(a) : ''; };
