// Inicio: los botones de acción abren «Nuevo movimiento» con la pestaña correcta y el cursor en el monto.
(() => {
  const form = document.getElementById('nuevo');
  if (!form) return;
  const abrir = (tipo) => {
    const radio = document.getElementById('t-' + (tipo || 'gasto'));
    if (radio) radio.checked = true;
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => { const m = form.querySelector('input[name="monto"]'); if (m) m.focus({ preventScroll: true }); }, 350);
  };
  const desdeHash = () => { const m = /^#nuevo(?:-(gasto|ingreso|ahorro))?$/.exec(location.hash); if (m) abrir(m[1]); };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-nuevo]');
    if (b) { e.preventDefault(); history.replaceState(null, '', '#nuevo-' + b.dataset.nuevo); abrir(b.dataset.nuevo); }
  });
  addEventListener('hashchange', desdeHash);
  desdeHash();
})();
