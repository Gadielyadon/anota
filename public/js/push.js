(async () => {
  const act = document.getElementById('push-activar'), des = document.getElementById('push-desactivar'), est = document.getElementById('push-estado'), caja = document.getElementById('push-caja');
  if (!act) return;
  const csrf = document.body.dataset.csrf;
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    if (caja) caja.hidden = false;
    est.textContent = 'Este navegador no permite notificaciones. En iPhone, primero instalá la app en la pantalla de inicio (Compartir › Agregar a inicio).';
    act.hidden = true; return;
  }
  const b64 = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  const pintar = () => {
    act.hidden = !!sub; if (des) des.hidden = !sub;
    est.textContent = sub ? 'Avisos activados en este dispositivo.' : Notification.permission === 'denied' ? 'Bloqueaste las notificaciones. Habilitalas desde el candado de la barra de direcciones.' : '';
    if (caja) caja.hidden = !!sub;
  };
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(body) });
  act.onclick = async () => {
    try {
      if ((await Notification.requestPermission()) !== 'granted') { est.textContent = 'Permiso denegado. Habilitalo en los ajustes del navegador.'; return; }
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(act.dataset.key) });
      await post('/push/suscribir', sub.toJSON()); pintar();
      if (window.axToast) window.axToast('¡Listo! Te vamos a avisar a tiempo.');
    } catch (e) { est.textContent = 'No se pudo activar. Probá de nuevo.'; }
  };
  if (des) des.onclick = async () => { if (sub) { await post('/push/baja', { endpoint: sub.endpoint }); await sub.unsubscribe(); sub = null; } pintar(); };
  pintar();
})();
