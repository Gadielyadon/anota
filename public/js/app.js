// Comportamiento general: service worker, avisos tipo "toast", confirmaciones y la presentación de bienvenida.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
(() => {
  const ic = (n) => window.AxIconos.svg(n);
  const ICO = { x: ic('cerrar') };

  // Toast
  const toast = document.getElementById('toast');
  window.axToast = (txt) => {
    if (!toast) return;
    toast.querySelector('span').textContent = txt;
    toast.classList.add('on');
    clearTimeout(toast._t); toast._t = setTimeout(() => toast.classList.remove('on'), 3200);
  };
  const t = document.querySelector('[data-toast]');
  if (t) setTimeout(() => window.axToast(t.dataset.toast), 300);
  if (/[?&](ok|guardado)=/.test(location.search)) history.replaceState(null, '', location.pathname);

  // Salto automático a Mercado Pago
  const ir = document.querySelector('[data-ir]');
  if (ir) setTimeout(() => { location.href = ir.href; }, 900);

  // Confirmar antes de borrar
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('form[data-confirmar]');
    if (f && !confirm(f.dataset.confirmar)) e.preventDefault();
  });

  // Hoja inferior reutilizable
  window.axSheet = (html, { onClose } = {}) => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg';
    bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grip"></div><button type="button" class="icon-btn x" data-cerrar aria-label="Cerrar">${ICO.x}</button><div class="sheet-body"></div></div>`;
    bg.querySelector('.sheet-body').innerHTML = html;
    document.body.appendChild(bg);
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => bg.classList.add('on'));
    const cerrar = () => {
      bg.classList.remove('on'); document.body.style.overflow = '';
      document.removeEventListener('keydown', esc);
      setTimeout(() => bg.remove(), 220); if (onClose) onClose();
    };
    const esc = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', esc);
    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-cerrar]')) cerrar(); });
    return { bg, body: bg.querySelector('.sheet-body'), cerrar };
  };

  // Presentación de bienvenida (la primera vez, o desde la Guía)
  const SLIDES = [
    ['mic', 'Hablale a la app', 'Tocá el micrófono y contá lo que gastaste o lo que tenés que hacer. Es como mandar un audio de WhatsApp.'],
    ['onda', 'Hablá claro y de corrido', 'Decí qué, cuánto y cuándo, todo junto: «Gasté 15 mil en el súper» o «El lunes a las 10 tengo turno con el médico».'],
    ['ok', 'Siempre confirmás vos', 'Antes de guardar te mostramos lo que entendimos. Si algo está mal, lo corregís en el momento.'],
    ['campana', 'Te avisamos a tiempo', 'Agendá reuniones, turnos y pagos. Te llega una notificación un día antes, dos horas antes o cuando elijas.'],
  ];
  function bienvenida() {
    const s = window.axSheet(`<div class="slides">${SLIDES.map(([e, h, p]) => `<div class="slide"><div class="ilus">${ic(e)}</div><h3>${h}</h3><p>${p}</p></div>`).join('')}</div>
      <div class="puntos">${SLIDES.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>
      <div class="btn-row"><button type="button" class="btn ghost" data-saltar>Saltar</button><button type="button" class="btn" data-sig>Siguiente</button></div>`,
    { onClose: () => { try { localStorage.setItem('ax-bienvenida', '1'); } catch (e) { /* sin storage */ } } });
    const cont = s.body.querySelector('.slides'), puntos = [...s.body.querySelectorAll('.puntos i')], sig = s.body.querySelector('[data-sig]');
    const actual = () => Math.round(cont.scrollLeft / cont.clientWidth);
    const pintar = () => { const i = actual(); puntos.forEach((p, k) => p.classList.toggle('on', k === i)); sig.textContent = i === SLIDES.length - 1 ? 'Probar ahora' : 'Siguiente'; };
    cont.addEventListener('scroll', () => requestAnimationFrame(pintar), { passive: true });
    sig.onclick = () => {
      const i = actual();
      if (i < SLIDES.length - 1) cont.scrollTo({ left: (i + 1) * cont.clientWidth, behavior: 'smooth' });
      else { s.cerrar(); setTimeout(() => window.axVoz && window.axVoz(), 250); }
    };
    s.body.querySelector('[data-saltar]').onclick = s.cerrar;
  }
  let vista = false;
  try { vista = !!localStorage.getItem('ax-bienvenida'); } catch (e) { vista = true; }
  if (document.body.classList.contains('con-menu') && (document.querySelector('[data-bienvenida]') || (!vista && location.pathname === '/'))) setTimeout(bienvenida, 400);
  document.addEventListener('click', (e) => { if (e.target.closest('[data-bienvenida-ver]')) bienvenida(); });
})();

// Calendario de la agenda: tocar un día muestra sus cosas sin recargar.
(() => {
  const cal = document.querySelector('[data-cal]');
  if (!cal) return;
  cal.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-dia]');
    if (!a) return;
    const panel = document.querySelector(`[data-panel="${a.dataset.dia}"]`);
    if (!panel) return;
    e.preventDefault();
    cal.querySelectorAll('.cal-d.sel').forEach((x) => x.classList.remove('sel'));
    a.classList.add('sel');
    document.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p !== panel; });
    try { history.replaceState(null, '', a.getAttribute('href')); } catch (err) { /* nada */ }
    if (window.innerWidth < 700) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
})();
