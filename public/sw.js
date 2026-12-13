self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  const opciones = {
    body: d.cuerpo || '', icon: d.urgente ? '/icon-urgente.png' : '/icon-192.png', badge: '/icon-192.png',
    tag: d.tag, renotify: !!d.tag,
    // Urgente: vibración larga y queda fija en pantalla hasta que la toquen (Android y computadora).
    vibrate: d.urgente ? [400, 150, 400, 150, 900] : [120, 60, 120], requireInteraction: !!d.urgente,
    data: { url: d.url || '/', id: d.id, occ: d.occ, token: d.token },
  };
  if (d.acciones) opciones.actions = [{ action: 'hecho', title: '✓ Hecho' }, { action: 'posponer', title: 'Posponer 10 min' }];
  e.waitUntil(self.registration.showNotification(d.titulo || 'Anotá', opciones));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const d = e.notification.data || {};
  // Botones de la notificación: se resuelven sin abrir la app.
  if ((e.action === 'hecho' || e.action === 'posponer') && d.id) {
    e.waitUntil(fetch('/agenda/accion', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: d.id, occ: d.occ, token: d.token, accion: e.action }) }).catch(() => {}));
    return;
  }
  const url = d.url || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    const w = ws.find((c) => 'focus' in c);
    if (w) { w.navigate(url).catch(() => {}); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
