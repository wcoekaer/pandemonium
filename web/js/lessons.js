// The memory your agents share: what they wrote down, a switch, and a way to throw a lesson away.
import { h, ago } from './util.js';
import { A, trouble } from './app.js';
import { open, shut, sure } from './panels.js';

const soft = 'color:var(--soft)';
export async function lessons() {
  const root = h('div', { class: 'p', style: 'width:min(820px,94vw)' }, shut(), h('h1', null, 'Shared memory'), h('p', { class: 'none' }, 'Looking it up…'));
  open(root);
  let got;
  try { got = await A.link.ask('lessons'); } catch (e) { root.lastChild.replaceWith(h('p', { class: 'bad' }, e.message)); return; }
  const field = h('input', { type: 'search', placeholder: 'Search the lessons', 'aria-label': 'Search the lessons', style: 'margin:14px 0 4px' }), list = h('div'), say = h('p', { style: 'margin:0;' + soft }), flip = h('button', { class: 'b' });
  const drop = async x => { if (!await sure({ title: 'Throw this lesson away?', text: x.problem, yes: 'Throw it away' })) return lessons(); try { await A.link.ask('lesson_drop', { lesson: x.id }); } catch (e) { trouble(e); } lessons(); };
  const draw = () => {
    const w = field.value.toLowerCase().split(/\s+/).filter(Boolean), found = got.lessons.filter(x => w.every(y => `${x.problem} ${x.solution} ${x.project} ${x.title}`.toLowerCase().includes(y)));
    flip.textContent = got.on ? 'Turn it off' : 'Turn it on'; flip.className = 'b' + (got.on ? '' : ' holo');
    say.textContent = got.on ? 'It is on. Sessions that you start or open again from here can ask it, and write to it.' : 'It is off. No agent can ask it or write to it.';
    list.replaceChildren(...found.map(x => { const s = A.session(x.machine + '/' + x.session); return h('div', { class: 'dayof lesson' }, h('p', null, h('b', null, x.problem)), h('p', { style: 'margin-top:4px;' + soft }, x.solution),
      h('div', { class: 'with' }, h('p', { class: 'none', style: 'flex:1' }, [x.project, s?.title || x.title, A.machine(x.machine).name, (ago(A.now() - x.at) + ' ago').replace('now ago', 'just now')].filter(Boolean).join(', ')), h('button', { class: 'b', onclick: () => drop(x) }, 'Throw away'))); }),
      ...(found.length ? [] : [h('p', { class: 'none', style: 'margin-top:14px' }, got.lessons.length ? 'Nothing like that.' : 'No lessons yet.')]));
  };
  flip.addEventListener('click', () => A.link.ask('lessons_set', { on: !got.on }).then(() => { got.on = !got.on; draw(); }, trouble));
  field.addEventListener('input', draw);
  root.replaceChildren(shut(), h('h1', null, 'Shared memory'), h('p', { style: 'margin:8px 0 14px;' + soft }, 'Agents can ask whether a problem was solved before, and write down what solved it. They find these lessons, and short pieces of past conversations from every machine and project. What looks like a password or a key is not written down, and is left out of what they read.'),
    h('div', { class: 'reach', style: 'margin:0' }, say, flip), got.lessons.length > 0 && field, list);
  draw();
}
