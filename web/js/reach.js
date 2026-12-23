// "Notify me": messages to this device while no page is open.
import { h } from './util.js';
import { A, toast, trouble } from './app.js';

const bytes = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

const within = (work, seconds) => Promise.race([work, new Promise((_, no) => setTimeout(() => no(new Error('This browser could not reach its push service.')), seconds * 1000))]);

// A button for the settings that shows and changes whether this device hears about questions.
export function reach() {
  if (A.native) return null;
  const phone = /iPhone|iPad|Android/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent), root = h('div', { class: 'reach' }), say = (text, ...more) => root.replaceChildren(h('p', null, text), h('div', { class: 'btns', style: 'margin:0' }, more));
  const on = async e => {
    e.target.disabled = true; e.target.textContent = 'One moment…';
    try {
      if (await Notification.requestPermission() !== 'granted') throw new Error('The browser does not allow notifications. You can change that in its settings for this page.');
      const { key } = await A.link.ask('push'), sw = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      await (await sw.pushManager.getSubscription())?.unsubscribe();
      await A.link.ask('push_on', { to: (await within(sw.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }), 40)).toJSON() });
      await A.link.ask('push_try'); toast('Done. A first notification is on its way.');
    } catch (e) { trouble(/push service|not (been )?registered|AbortError/i.test(e.name + e.message) && !/did not take/.test(e.message) ? new Error('This browser could not reach its push service.') : e); }
    draw();
  };
  const off = () => A.link.ask('push_off').then(draw, trouble);
  const draw = () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !window.Notification) return say(phone ? 'To be notified on this device: use Share, Add to Home Screen, open Pandemonium from there, and come back to this place.' : 'This browser cannot receive notifications.');
    A.link.ask('push').then(r => r.on
      ? say('This device is told when an agent needs you and you are not looking.', h('button', { class: 'b', onclick: () => A.link.ask('push_try').then(() => toast('Sent.'), trouble) }, 'Send a test'), h('button', { class: 'b', onclick: off }, 'Stop notifying me'))
      : say('Be told on this device when an agent needs you, also while no page is open. It says which session, and no more.', h('button', { class: 'b holo', onclick: on }, 'Notify me')), trouble);
  };
  draw();
  return root;
}
