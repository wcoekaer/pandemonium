// The door to the internet: signing in with a passkey, making one with a link from home, and who may come in.
import { $, h, ago } from './util.js';
import { A, toast, trouble } from './app.js';
import { open, shut, sure } from './panels.js';

export const OUTSIDE = document.body.dataset.door === 'outside';

const text = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const bytes = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export function thisDevice() {
  const ua = navigator.userAgent, os = navigator.userAgentData?.platform || (/iPhone|iPad/.test(ua) || /Mac/.test(ua) && navigator.maxTouchPoints > 1 ? 'iPhone or iPad' : /Mac/.test(ua) ? 'Mac' : /Android/.test(ua) ? 'Android' : 'Computer');
  return A.native ? 'Mac app' : os + ' browser';
}

async function post(what, d) {
  const r = await fetch('/api/pass/' + what, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
  const got = await r.json().catch(() => null);
  if (!r.ok) throw new Error(got?.error || (r.status === 503 ? 'The door to the outside is closed. Open it at home, in Settings.' : 'The console does not answer.'));
  return got;
}

const why = e => e.name === 'NotAllowedError' ? 'The passkey was not used. Try again.' : e.name === 'InvalidStateError' ? 'This device has a passkey for Pandemonium already. Sign in with it.'
  : e.name === 'TypeError' || e.message === 'Failed to fetch' ? 'The console does not answer.' : e.message;

// The sign-in for visitors from outside. `done` is called when you are in.
export function passForm(done) {
  const form = $('#login'), invitation = location.hash.match(/^#pass=([\w-]{20,100})$/)?.[1];
  if (invitation) history.replaceState(null, '', '/');
  let making = invitation, asked, since = 0;
  const wrong = h('p', { class: 'bad', id: 'wrong', role: 'alert' }), b = h('button', { class: 'b holo' });
  const ask = () => { since = Date.now(); return asked = post('options', making ? { invitation: making } : {}); };
  const draw = () => {
    form.replaceChildren(...[h('h1', null, 'Pandemonium'), h('p', null, making ? 'Make a passkey, so that this device can sign in from anywhere. It is asked for with your face, finger or device code.' : 'Sign in with your passkey.'),
      h('p', { class: 'keep' }, making ? 'Devices that share their passkeys, such as those with your Apple Account, need only one.' : 'You stay signed in for 12 hours.'), wrong, b,
      making && h('button', { class: 'b', type: 'button', style: 'margin-top:10px', onclick: () => { making = null; wrong.textContent = ''; draw(); } }, 'I have a passkey already')].filter(Boolean));
    b.textContent = making ? 'Make a passkey' : 'Use my passkey';
    ask().catch(() => {});                              // ahead of the click, because some browsers want the passkey right after it
  };
  form.onsubmit = async e => {
    e.preventDefault();
    wrong.textContent = ''; b.disabled = true;
    try {
      if (!window.PublicKeyCredential) throw new Error('This browser has no passkeys.');
      const o = await (Date.now() - since > 120e3 || !asked ? ask() : asked);
      since = 0;                                        // a question is answered only once
      o.challenge = bytes(o.challenge);
      if (making) {
        o.user.id = bytes(o.user.id); o.excludeCredentials = o.excludeCredentials.map(x => ({ ...x, id: bytes(x.id) }));
        const c = await navigator.credentials.create({ publicKey: o }), r = c.response, key = r.getPublicKey?.();
        if (!key) throw new Error('This browser makes a kind of passkey that is not known here.');
        await post('add', { invitation: making, id: c.id, client: text(r.clientDataJSON), device: text(r.getAuthenticatorData()), key: text(key), kind: r.getPublicKeyAlgorithm(), name: thisDevice() });
      } else {
        const c = await navigator.credentials.get({ publicKey: o }), r = c.response;
        await post('enter', { id: c.id, client: text(r.clientDataJSON), device: text(r.authenticatorData), signature: text(r.signature), name: thisDevice() });
      }
      making = null; done(); draw();
    } catch (x) { wrong.textContent = why(x); asked = null; } finally { b.disabled = false; }
  };
  draw();
}

// Whether the door is open, and which passkeys open it.
export function gateway() {
  const body = h('div', { style: 'margin-top:14px' }), at = t => A.now() - t < 60 ? 'just now' : ago(A.now() - t) + ' ago';
  let link = null;
  const again = work => work.then(() => gateway(), e => { trouble(e); gateway(); });
  const invite = e => { e.target.disabled = true; A.link.ask('pass_invite').then(r => { link = r.link; draw(); }).catch(trouble); };
  const remove = async k => { if (await sure({ title: 'Remove this passkey?', text: `Whoever signed in with the passkey of “${k.name}” is signed out, and it opens nothing anymore.`, yes: 'Remove it' })) again(A.link.ask('pass_remove', { passkey: k.id })); else gateway(); };
  const shutIt = async () => { if (await sure({ title: 'Close the door to the outside?', text: OUTSIDE ? 'You are cut off here at once, and can open it again only at home or over your VPN.' : 'Everyone who signed in from outside is cut off at once. The passkeys stay.', yes: 'Close it' })) again(A.link.ask('pass_open', { on: false })); else gateway(); };
  const draw = () => A.link.ask('pass_list').then(r => body.replaceChildren(...[
    h('p', { style: 'color:#c9dadb' }, r.open ? h('span', null, 'Open at ', h('b', null, r.address), `, only with a passkey. You stay signed in for ${r.hours} hours, then it asks for the passkey again.`) : r.shut ? 'Shut in a hurry. Nobody can come in from the internet, and everyone there was signed out.' : 'Closed. Nobody can sign in from the internet.'),
    h('div', { class: 'hosts', style: 'margin-top:14px' }, r.keys.length ? r.keys.map(k => h('div', { class: 'host', style: 'grid-template-columns:minmax(0,1fr) auto' }, h('span', null, h('b', null, k.name), h('small', { style: 'display:block;color:var(--dim)' }, `Passkey made ${at(k.since)}, used ${at(k.seen)}`)),
      h('button', { class: 'b', onclick: () => remove(k) }, 'Remove'))) : h('p', { class: 'none' }, 'There is no passkey yet, so nobody can come in.')),
    link && h('div', { class: 'reach', style: 'margin:16px 0 0' }, h('p', null, 'Open this link on the device that should get in, within 10 minutes. It works once. Devices that share their passkeys, such as those with your Apple Account, need only one.'),
      h('a', { class: 'b holo', href: link, target: '_blank', rel: 'noopener' }, 'Open it here'), h('button', { class: 'b', onclick: () => navigator.clipboard.writeText(link).then(() => toast('Copied. Open it on the other device.'), trouble) }, 'Copy the link')),
    OUTSIDE && h('p', { class: 'none', style: 'margin-top:12px' }, 'Passkeys can only be added at home or over your VPN.'),
    h('div', { class: 'btns', style: 'margin-top:18px' }, r.open && !OUTSIDE && !link && h('button', { class: 'b' + (r.keys.length ? '' : ' holo'), onclick: invite }, 'Add a passkey'),
      r.open ? h('button', { class: 'b', onclick: shutIt }, 'Close the door') : h('button', { class: 'b holo', onclick: () => again(A.link.ask('pass_open', { on: true })) }, 'Open the door'))].filter(Boolean))).catch(e => body.replaceChildren(h('p', { class: 'bad' }, e.message)));
  open(h('div', { class: 'p', style: 'width:min(640px,94vw)' }, shut(), h('h1', null, 'From outside'), body)); draw();
}

// Shut in a hurry, here or by a voice at home. Only devices at home can do it, or lift it.
const turnDoor = on => A.link.ask('door_shut', { shut: on }).catch(trouble);
export function doorSwitch() {
  if (OUTSIDE || !A.door) return null;
  const box = h('div', { class: 'reach' }), draw = () => box.replaceChildren(h('p', null, A.door.shut ? 'The door to the outside is shut. Nobody can come in from the internet.' : 'The door to the outside is open, for your passkeys.'),
    h('button', { class: 'b' + (A.door.shut ? ' holo' : ''), onclick: async e => { e.target.disabled = true; const on = !A.door.shut; await (on ? turnDoor(true) : A.link.ask('pass_open', { on: true }).catch(trouble)); A.door = { ...A.door, shut: on }; draw(); } }, A.door.shut ? 'Open it again' : 'Shut it now'));
  draw();
  return box;
}
export function doorCard() {
  if (A.memory.doorshut && A.door && !A.door.shut) A.remember('doorshut', null);
  const on = !OUTSIDE && A.door?.shut && !A.memory.doorshut;
  return { mark: !!on, build: () => on ? [h('div', { class: 'p q' }, h('h3', null, 'The door to the outside is shut'), h('p', { class: 'words' }, 'Nobody can come in from the internet, not even you.'), h('div', { class: 'btns' }, h('button', { class: 'b', onclick: () => A.link.ask('pass_open', { on: true }).catch(trouble) }, 'Open it again'), h('button', { class: 'b', onclick: () => A.remember('doorshut', true) }, 'Leave it shut')))] : [] };
}
