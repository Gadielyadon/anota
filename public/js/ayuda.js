(() => {
  const btn = document.getElementById('ayuda-btn'), panel = document.getElementById('ayuda-panel');
  if (!btn) return;
  const log = panel.querySelector('.ayuda-log'), form = panel.querySelector('form'), input = form.querySelector('input');
  let iniciado = false;
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const bajar = () => { log.scrollTop = log.scrollHeight; };
  const burbuja = (cls, txt) => { log.appendChild(el('div', 'burbuja ' + cls, txt)); bajar(); };
  const chips = (lista) => {
    if (!lista.length) return;
    const w = el('div', 'chips');
    lista.forEach((a) => { const b = el('button', 'chip', a.titulo); b.type = 'button'; b.onclick = () => abrir(a); w.appendChild(b); });
    log.appendChild(w); bajar();
  };
  const respuesta = (a) => {
    const b = el('div', 'burbuja bot'); b.appendChild(el('b', null, a.titulo));
    const ol = el('ol'); a.pasos.forEach((p) => ol.appendChild(el('li', null, p))); b.appendChild(ol);
    if (a.enlace) { const l = el('a', 'chico', a.enlace.texto); l.href = a.enlace.url; b.appendChild(l); }
    log.appendChild(b); bajar();
  };
  const api = (url, opts) => fetch(url, opts).then((r) => { if (!r.ok) throw new Error(); return r.json(); });
  const fallo = () => burbuja('bot', 'No pude responder ahora. Probá de nuevo en un momento.');
  const abrir = (a) => { burbuja('yo', a.titulo); api('/ayuda/articulo/' + a.id).then(respuesta).catch(fallo); };
  const preguntar = (q) => {
    burbuja('yo', q);
    api('/ayuda/preguntar', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': document.body.dataset.csrf }, body: JSON.stringify({ q }) }).then((r) => {
      if (r.respuestas.length) {
        respuesta(r.respuestas[0]);
        if (r.respuestas.length > 1) { burbuja('bot', 'También puede servirte:'); chips(r.respuestas.slice(1)); }
      } else { burbuja('bot', 'No encontré una respuesta a eso. Probá con otras palabras o elegí un tema:'); chips(r.populares); }
    }).catch(fallo);
  };
  const alternar = (abrirlo) => {
    panel.hidden = !abrirlo; btn.setAttribute('aria-expanded', String(abrirlo));
    if (!abrirlo) return;
    if (!iniciado) {
      iniciado = true; burbuja('bot', 'Hola, soy la guía de Anotá. Preguntame cómo hacer algo o elegí un tema. Consejo: para cargar con la voz, hablá claro y de corrido, y decí qué, cuánto y cuándo.');
      api('/ayuda/inicio?p=' + encodeURIComponent(location.pathname)).then((r) => chips(r.sugeridas)).catch(() => {});
    }
    input.focus();
  };
  btn.onclick = () => alternar(panel.hidden);
  document.getElementById('ayuda-cerrar').onclick = () => { alternar(false); btn.focus(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { alternar(false); btn.focus(); } });
  form.onsubmit = (e) => { e.preventDefault(); const q = input.value.trim(); if (q) { input.value = ''; preguntar(q); } };
})();
