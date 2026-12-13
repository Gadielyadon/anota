(() => {
  const cajas = document.querySelectorAll('[data-instalar-caja]');
  if (!cajas.length || matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  let evento = null;
  const oculto = () => { try { return !!localStorage.getItem('instalar-oculto'); } catch (e) { return false; } };
  const pintar = () => cajas.forEach((c) => {
    if (c.hasAttribute('data-cerrable') && oculto()) return;
    const b = c.querySelector('[data-instalar]'), i = c.querySelector('[data-instalar-ios]');
    if (b) b.hidden = !evento; if (i) i.hidden = !(ios && !evento);
    c.hidden = !(evento || ios);
  });
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); evento = e; pintar(); });
  addEventListener('appinstalled', () => { evento = null; cajas.forEach((c) => { c.hidden = true; }); });
  document.addEventListener('click', async (e) => {
    if (e.target.closest('[data-instalar]') && evento) { evento.prompt(); await evento.userChoice; evento = null; pintar(); }
    const x = e.target.closest('[data-instalar-cerrar]');
    if (x) { try { localStorage.setItem('instalar-oculto', '1'); } catch (err) { /* sin storage */ } x.closest('[data-instalar-caja]').hidden = true; }
  });
  pintar();
})();
