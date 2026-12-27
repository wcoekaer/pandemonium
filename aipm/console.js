// AI-PM: who may ask questions about your projects, on the machine that was set up for that, and which projects exist for them.
import { h, ago } from '/web/js/util.js';
import { A, toast, trouble } from '/web/js/app.js';
import { open, shut, sure } from '/web/js/panels.js';
import { OUTSIDE } from '/web/js/outside.js';

const soft = 'color:var(--soft)', usd = n => '$' + (n || 0).toFixed(2), many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
const when = (now, t) => t ? (ago(now - t) + ' ago').replace('now ago', 'just now') : 'never';

export async function show(news) {
  const root = h('div', { class: 'p', style: 'width:min(820px,94vw)' }, shut(), h('h1', null, 'AI-PM'), h('p', { class: 'none', style: 'margin-top:14px' }, 'Asking its machine…'));
  open(root);
  let got;
  try { got = await A.link.ask('pm_list'); } catch (e) { root.lastChild.replaceWith(h('p', { class: 'bad', style: 'margin-top:14px' }, e.message)); return; }
  const fresh = (what, d) => A.link.ask(what, d).then(r => show({ token: r.token, person: r.person, address: r.address }), e => { trouble(e); });
  const renew = async x => { if (await sure({ title: `A new token for ${x.name}?`, text: 'The old token stops working at once, and so does every browser that signed in with it. Conversations and files stay.', yes: 'Make a new one' })) fresh('pm_renew', { person: x.id }); else show(); };
  const remove = async x => { if (await sure({ title: `Remove ${x.name}?`, text: 'Their token stops working at once, and they are signed out everywhere. What they asked and what was made for them is deleted.', yes: 'Remove them' })) await A.link.ask('pm_remove', { person: x.id }).then(() => toast('Removed.'), trouble); show(); };
  const behind = got.projects.filter(p => p.error), none = got.projects.filter(p => !p.commit), about = new Map(got.projects.map(p => [p.name, p]));
  const person = x => h('div', { class: 'host', style: 'display:flex;flex-wrap:wrap;gap:8px 14px' }, h('span', { style: 'flex:1 1 300px' }, h('b', null, x.name),
      h('small', { style: 'display:block;color:var(--dim)', title: x.projects.join(', ') }, `${x.projects.length === got.projects.length ? 'All ' + many(got.projects.length, 'project') : x.projects.length <= 4 ? x.projects.join(', ') : many(x.projects.length, 'project')}. Last here: ${when(got.now, x.seen)}. ${usd(x.today)} today of ${usd(x.day_usd || got.day_usd)}, ${usd(x.spent)} so far.`)),
    h('div', { class: 'btns' }, !OUTSIDE && h('button', { class: 'b', 'aria-label': `Change ${x.name}`, onclick: () => form(got, x) }, 'Change'), !OUTSIDE && h('button', { class: 'b', 'aria-label': `New token for ${x.name}`, onclick: () => renew(x) }, 'New token'), h('button', { class: 'b', 'aria-label': `Remove ${x.name}`, onclick: () => remove(x) }, 'Remove')));
  const copy = (text, said) => navigator.clipboard.writeText(text).then(() => toast(said), trouble);
  root.replaceChildren(...[shut(), h('h1', null, 'AI-PM'),
    h('p', { style: 'margin:8px 0 14px;' + soft }, 'People you trust ask Claude about your projects, on a machine of its own. They get answers, PDFs, slides and pages, and can change nothing. Everyone sees only the projects you choose.'),
    news && h('div', { class: 'reach', style: 'margin:0 0 16px' }, h('p', null, h('b', null, `Send this to ${news.person.name}. `), 'It is shown only this once. Whoever has it can come in, so send it the way you would send a password.'),
      h('button', { class: 'b holo', onclick: () => copy(`${news.address}/#t=${news.token}`, 'The link is copied.') }, 'Copy the sign-in link'), h('button', { class: 'b', onclick: () => copy(news.token, 'The token is copied.') }, 'Copy only the token'),
      h('code', { style: 'flex:1 1 100%;font:13px var(--mono);overflow-wrap:anywhere;user-select:all;' + soft }, news.token)),
    h('div', { class: 'hosts' }, got.people.length ? got.people.map(person) : h('p', { class: 'none' }, 'Nobody can come in yet.')),
    h('div', { class: 'btns', style: 'margin:16px 0' }, !OUTSIDE && h('button', { class: 'b' + (news ? '' : ' holo'), onclick: () => form(got) }, 'Invite somebody'), h('a', { class: 'b', href: got.address, target: '_blank', rel: 'noopener' }, 'Open AI-PM')),
    OUTSIDE && h('p', { class: 'none' }, 'People can only be invited or changed at home, or over your VPN.'),
    h('p', { class: 'none' }, `${none.length ? `${got.projects.length - none.length} of ${many(got.projects.length, 'project')} are on its machine` : `${many(got.projects.length, 'project')} on its machine`}, compared with GitHub ${when(got.now, got.at)}.`),
    behind.length > 0 && h('details', { style: 'margin-top:6px' }, h('summary', { style: 'cursor:pointer;' + soft }, `${many(behind.length, 'project')} could not be fetched the last time`), h('p', { class: 'none', style: 'margin-top:6px' }, behind.map(p => `${p.name}: ${p.error}`).join(' ')))].filter(Boolean));

  function form(got, x) {
    const name = h('input', { type: 'text', value: x?.name || '', maxlength: 60, autocomplete: 'off', placeholder: 'Their name', 'aria-label': 'Their name' }), most = h('input', { type: 'number', min: 1, max: 1000, step: 1, value: x?.day_usd || '', placeholder: String(got.day_usd), 'aria-label': 'Dollars a day at most', style: 'width:120px;background:var(--well);border:1px solid var(--edge);padding:11px 14px;font-size:16px' });
    const on = new Set((x?.projects || []).filter(p => about.has(p))), groups = [...new Set(got.projects.map(p => p.group || 'Other'))], ok = h('button', { class: 'b holo' }, x ? 'Save' : 'Make their token'), wrong = h('p', { class: 'bad', role: 'alert' }), count = h('span', { style: soft });
    const boxes = new Map(got.projects.map(p => [p.name, h('button', { type: 'button', title: p.about || '', onclick: () => { on.has(p.name) ? on.delete(p.name) : on.add(p.name); draw(); } }, p.name, h('small', null, p.commit ? p.about || '' : 'Not on the machine yet'))]));
    const draw = () => { for (const [n, b] of boxes) b.setAttribute('aria-pressed', String(on.has(n))); count.textContent = on.size ? `${on.size} of ${got.projects.length} chosen` : 'None chosen'; ok.disabled = !on.size; };
    const flip = names => { const all = names.every(n => on.has(n)); names.forEach(n => all ? on.delete(n) : on.add(n)); draw(); };
    const f = h('form', { class: 'p', style: 'width:min(900px,94vw)', onsubmit: async e => {
      e.preventDefault(); wrong.textContent = ''; ok.disabled = true;
      const d = { name: name.value.trim(), projects: [...on], day_usd: +most.value || 0 };
      try { if (!d.name) throw new Error('Say who it is for.'); const r = await A.link.ask(x ? 'pm_change' : 'pm_add', x ? { ...d, person: x.id } : d); x ? (toast('Saved. It counts from their next question.'), show()) : show({ token: r.token, person: r.person, address: r.address }); }
      catch (y) { wrong.textContent = y.message; ok.disabled = false; }
    } }, shut(), h('h1', null, x ? x.name : 'Invite somebody'),
      h('div', { style: 'display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;margin:16px 0' }, h('label', null, 'Name', name), h('label', null, 'Dollars a day', h('br'), most)),
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:12px;align-items:center' }, h('label', { style: 'margin-right:auto' }, 'Projects that exist for them'), count, h('button', { class: 'b', type: 'button', onclick: () => flip([...boxes.keys()]) }, 'All or none')),
      h('div', { class: 'pick', style: 'display:block;max-height:46vh;overflow:auto;margin:10px 0' }, groups.map(g => { const names = got.projects.filter(p => (p.group || 'Other') === g).map(p => p.name); return h('div', { class: 'group', style: 'margin-bottom:12px' },
        h('div', { style: 'display:flex;align-items:baseline;gap:12px;margin-bottom:6px' }, h('h2', { style: 'margin:0' }, g), h('a', { href: '#', role: 'button', style: 'font-size:13px;' + soft, onclick: e => { e.preventDefault(); flip(names); } }, 'All or none')),
        h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px;align-items:stretch' }, names.map(n => boxes.get(n)))); })),
      wrong, h('div', { class: 'btns' }, ok, h('button', { class: 'b', type: 'button', onclick: () => show() }, 'Back')));
    open(f, { focus: name }); draw();
  }
}
