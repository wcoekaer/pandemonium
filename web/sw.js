// Receives notifications while no page is open. It keeps nothing and changes no request.
// On a computer the open page has told you already, so there a second message only replaces the first one.
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch { /* shown without words */ }
  e.waitUntil(registration.showNotification(d.title || 'An agent needs you', { body: 'Open it to answer.', tag: d.tag || d.key || 'pandemonium', renotify: /iPhone|iPad|Android/.test(navigator.userAgent), icon: '/web/icon-192.png', data: { key: d.key || '' } }));
});
addEventListener('notificationclick', e => {
  e.notification.close();
  const key = e.notification.data?.key || '';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async all => {
    const page = all.find(c => new URL(c.url).pathname === '/');
    if (!page) return clients.openWindow('/#to=' + encodeURIComponent(key));
    await page.focus();
    page.postMessage({ to: key });
  }));
});
