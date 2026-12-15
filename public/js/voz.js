// Carga por voz: el navegador pasa la voz a texto, el intérprete arma los datos y la persona confirma antes de guardar.
(() => {
  const csrf = document.body.dataset.csrf;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const ic = (n, c) => window.AxIconos.svg(n, c);
  const ICO = new Proxy({}, { get: (_, n) => ic(n === 'enviar' ? 'flecha' : n) });
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => (n == null || n === '' ? '' : new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(n));
  const fechaTxt = (f) => (f ? f.split('-').reverse().join('/') : '');

  const TIPOS = [['gasto', 'Gasto'], ['ingreso', 'Ingreso'], ['recordatorio', 'Recordatorio'], ['ahorro', 'Ahorro'], ['prestamo', 'Préstamo'], ['cuotas', 'En cuotas'], ['fijo', 'Gasto fijo'], ['presupuesto', 'Presupuesto']];
  const AVISOS = [[0, 'A la hora'], [15, '15 min antes'], [30, '30 min antes'], [60, '1 hora antes'], [120, '2 horas antes'], [180, '3 horas antes'], [1440, '1 día antes'], [2880, '2 días antes']];
  const REPETIR = [['no', 'No se repite'], ['diario', 'Todos los días'], ['semanal', 'Todas las semanas'], ['mensual', 'Todos los meses']];
  const AV = { gasto: ['tn4', 'abajo'], ingreso: ['tn2', 'arriba'], recordatorio: ['tn1', 'campana'], ahorro: ['tn2', 'chancho'], prestamo: ['tn3', 'banco'], cuotas: ['tn6', 'tarjeta'], fijo: ['tn5', 'pin'], presupuesto: ['tn5', 'torta'] };

  let datos = null;
  const cargarDatos = () => (datos ? Promise.resolve(datos) : fetch('/voz/datos', { credentials: 'same-origin' }).then((r) => r.json()).then((d) => (datos = d)).catch(() => (datos = { hoy: new Date().toISOString().slice(0, 10), gasto: [], ingreso: [], metas: [] })));

  let hoja = null, rec = null, alTerminar = null;
  function abrir(opc = {}) {
    if (hoja) hoja.cerrar();
    hoja = window.axSheet('', { onClose: () => { parar(); callar(); hoja = null; } });
    datos = null; // se recargan para tener la hora actual
    cargarDatos().then(() => (opc.texto ? procesar(opc.texto) : asistente(opc.tipo, opc.fecha)));
  }
  window.axVoz = abrir;

  // ---------- La app habla (lectura en voz alta del navegador, gratis) ----------
  let vozApp = true;
  try { vozApp = localStorage.getItem('ax-voz') !== '0'; } catch (e) { /* sin storage */ }
  const TTS = 'speechSynthesis' in window;
  function elegirVoz() {
    const vs = TTS ? speechSynthesis.getVoices().filter((v) => /^es/i.test(v.lang)) : [];
    return ['es-AR', 'es-US', 'es-419', 'es-MX', 'es-ES'].map((l) => vs.find((v) => v.lang.replace('_', '-') === l)).find(Boolean) || vs[0] || null;
  }
  function decir(texto, despues) {
    if (!vozApp || !TTS) return despues && despues();
    callar();
    const u = new SpeechSynthesisUtterance(texto.replace(/[«»"]/g, ''));
    u.lang = 'es-AR'; u.rate = 1.05; const v = elegirVoz(); if (v) u.voice = v;
    let listo = false; const fin = () => { if (!listo) { listo = true; if (despues) setTimeout(despues, 250); } };
    u.onend = fin; u.onerror = fin;
    setTimeout(fin, 1200 + texto.length * 85); // por si el navegador no avisa que terminó
    speechSynthesis.speak(u);
  }
  const callar = () => { if (TTS) speechSynthesis.cancel(); };

  // ---------- 1. Asistente: pregunta lo que falta, de a un dato ----------
  const I = () => window.Interprete;
  const CHIPS_TIPO = [['gasto', 'Un gasto'], ['recordatorio', 'Un recordatorio'], ['ingreso', 'Un ingreso'], ['prestamo', 'Un préstamo'], ['cuotas', 'Compra en cuotas'], ['fijo', 'Gasto fijo'], ['presupuesto', 'Presupuesto'], ['ahorro', 'Ahorro']];
  const CATS = ['Súper', 'Comida', 'Transporte', 'Auto', 'Servicios', 'Salud', 'Delivery', 'Otros'];
  const hayHora = (t) => /\blas?\s+\d|\d:\d|\bhs\b|mediodia|medianoche|de la (manana|tarde|noche)/.test(I().normal(t));
  const mesQueViene = () => { const d = new Date(datos.hoy + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); };
  const montoPaso = (k, q, ej) => ({ k, q, ej, lleno: (r) => !!r[k], err: 'No entendí el número. Decímelo así: «quince mil» o «dos mil quinientos».',
    aplicar: (r, t) => { const m = I().monto(t); if (!m) return false; r[k] = m; return true; } });
  const PASOS = {
    gasto: [
      { ...montoPaso('monto', '¿Cuánto gastaste?', 'Por ejemplo: «quince mil»'),
        aplicar: (r, t) => { const m = I().monto(t); if (!m) return false; r.monto = m; const c = I().categoria(t, 'gasto'); if (c.categoria) { r.categoria = c.categoria; r.descripcion = r.descripcion || c.descripcion; } return true; } },
      { k: 'categoria', q: '¿En qué lo gastaste?', ej: 'Por ejemplo: «en el súper», «nafta», «la farmacia»', chips: CATS,
        lleno: (r) => !!r.categoria && (r.categoria !== 'Otros' || !!r.descripcion),
        chip: (r, t) => { r.categoria = t; return true; },
        aplicar: (r, t) => { const c = I().categoria(t, 'gasto'); r.categoria = c.categoria || 'Otros'; r.descripcion = c.descripcion || r.descripcion; return true; } },
    ],
    ingreso: [
      montoPaso('monto', '¿Cuánto cobraste?', 'Por ejemplo: «ochocientos mil»'),
      { k: 'categoria', q: '¿De qué es esa plata?', ej: 'Por ejemplo: «el sueldo», «una venta», «una changa»', opcional: true, chips: ['Sueldo', 'Ventas', 'Changas', 'Regalo', 'Otros ingresos'],
        lleno: (r) => !!r.categoria && r.categoria !== 'Otros ingresos', chip: (r, t) => { r.categoria = t; return true; },
        aplicar: (r, t) => { const c = I().categoria(t, 'ingreso'); r.categoria = c.categoria || 'Otros ingresos'; r.descripcion = c.descripcion || r.descripcion; return true; } },
    ],
    ahorro: [
      montoPaso('monto', '¿Cuánto ahorraste?', 'Por ejemplo: «cincuenta mil»'),
      { k: 'meta', q: '¿Para qué meta es?', ej: 'Decí el nombre de la meta, o «ahorro libre»', opcional: true, chips: () => [...datos.metas.map((m) => m.nombre), 'Ahorro libre'],
        lleno: (r) => r.meta != null && r.meta !== '' || r.metaLista,
        chip: (r, t) => { const m = datos.metas.find((x) => x.nombre === t); r.meta = m ? m.id : ''; r.metaLista = true; return true; },
        aplicar: (r, t) => { const n = I().normal(t); const m = datos.metas.find((x) => I().normal(x.nombre).split(/\s+/).some((w) => w.length >= 3 && n.includes(w))); r.meta = m ? m.id : ''; r.metaLista = true; return true; } },
    ],
    recordatorio: [
      { k: 'titulo', q: '¿Qué tenés que hacer?', ej: 'Por ejemplo: «turno con el médico» o «pagar la tarjeta»', lleno: (r) => !!r.titulo && r.titulo !== 'Recordatorio',
        aplicar: (r, t) => {
          const x = I().interpretar('recordame ' + t, { hoy: datos.hoy, ahora: datos.ahora });
          r.titulo = x.titulo && x.titulo !== 'Recordatorio' ? x.titulo : I().limpiar(t);
          if (x.fecha && !r.fecha) r.fecha = x.fecha;
          if (x.hora && !r.hora) { r.hora = x.hora; r.horaLista = true; }
          if (x.importante) { r.importante = true; r.importanteListo = true; }
          if (x.repetir && x.repetir !== 'no') r.repetir = x.repetir;
          return !!r.titulo;
        } },
      { k: 'fecha', q: '¿Qué día?', ej: 'Por ejemplo: «mañana», «el viernes», «el 20»', chips: ['Hoy', 'Mañana', 'Pasado mañana'], lleno: (r) => !!r.fecha,
        err: 'No entendí el día. Decime, por ejemplo: «mañana» o «el viernes».',
        aplicar: (r, t) => { const f = I().fecha(t, datos.hoy, true); if (!f.fecha) return false; r.fecha = f.fecha; if (hayHora(t)) { const h = I().hora(t); if (h) { r.hora = h; r.horaLista = true; } } return true; } },
      { k: 'hora', q: '¿A qué hora?', ej: 'Por ejemplo: «a las diez» o «cinco y media de la tarde»', chips: ['Todo el día'], lleno: (r) => r.horaLista || !!r.hora,
        err: 'No entendí la hora. Decime, por ejemplo: «a las diez», o tocá «Todo el día».',
        chip: (r) => { r.hora = ''; r.horaLista = true; return true; },
        aplicar: (r, t) => { if (/todo el dia|sin hora|no se/.test(I().normal(t))) { r.hora = ''; r.horaLista = true; return true; } const h = I().hora(t); if (!h) return false; r.hora = h; r.horaLista = true; return true; } },
      { k: 'importante', q: '¿Es importante?', ej: 'Si me decís que sí, te aviso en rojo y te insisto hasta que lo hagas.', opcional: true, chips: ['Sí', 'No'], lleno: (r) => !!r.importanteListo,
        err: 'Decime «sí» o «no».', aplicar: (r, t) => { const v = I().siNo(t); if (v == null) return false; r.importante = v; r.importanteListo = true; return true; } },
    ],
    prestamo: [
      montoPaso('valorCuota', '¿Cuánto pagás de cada cuota?', 'Por ejemplo: «sesenta mil»'),
      { k: 'cuotas', q: '¿Cuántas cuotas son en total?', ej: 'Por ejemplo: «doce»', lleno: (r) => !!r.cuotas, err: 'Decime solo la cantidad, por ejemplo: «doce».',
        aplicar: (r, t) => { const n = I().entero(t); if (!n || n > 360) return false; r.cuotas = n; return true; } },
      { k: 'fecha', q: '¿Cuándo vence la primera cuota?', ej: 'Por ejemplo: «el 10 de enero»', opcional: true, chips: ['Este mes', 'El mes que viene'], lleno: (r) => !!r.fecha,
        chip: (r, t) => { r.fecha = t === 'Este mes' ? datos.hoy : mesQueViene(); return true; },
        aplicar: (r, t) => { const f = I().fecha(t, datos.hoy, true); if (!f.fecha) return false; r.fecha = f.fecha; return true; } },
    ],
    cuotas: [
      { k: 'titulo', q: '¿Qué compraste?', ej: 'Por ejemplo: «una heladera»', lleno: (r) => !!r.titulo && r.titulo !== 'Compra en cuotas', aplicar: (r, t) => { r.titulo = I().limpiar(t); return !!r.titulo; } },
      montoPaso('monto', '¿Cuánto salió en total?', 'Por ejemplo: «novecientos mil»'),
      { k: 'cuotas', q: '¿En cuántas cuotas?', ej: 'Por ejemplo: «seis»', lleno: (r) => !!r.cuotas, err: 'Decime solo la cantidad, por ejemplo: «seis».',
        aplicar: (r, t) => { const n = I().entero(t); if (!n || n > 120) return false; r.cuotas = n; return true; } },
    ],
    fijo: [
      { k: 'titulo', q: '¿Qué gasto fijo es?', ej: 'Por ejemplo: «el alquiler», «la luz», «internet»', lleno: (r) => !!r.titulo, aplicar: (r, t) => { r.titulo = I().limpiar(t); return !!r.titulo; } },
      montoPaso('monto', '¿Cuánto pagás por mes?', 'Por ejemplo: «ochenta mil»'),
      { k: 'dia', q: '¿Qué día del mes vence?', ej: 'Por ejemplo: «el 10»', lleno: (r) => !!r.dia, err: 'Decime el número del día, por ejemplo: «el diez».',
        aplicar: (r, t) => { const f = I().fecha(t, datos.hoy, true), n = f.dia || I().entero(t); if (!n || n > 31) return false; r.dia = n; return true; } },
    ],
    presupuesto: [
      { k: 'categoria', q: '¿Para qué categoría querés el tope?', ej: 'Por ejemplo: «el súper» o «delivery»', chips: CATS.filter((c) => c !== 'Otros'), lleno: (r) => !!r.categoria,
        err: 'No reconocí la categoría. Tocá una de las opciones.', chip: (r, t) => { r.categoria = t; return true; },
        aplicar: (r, t) => { const c = I().categoria(t, 'gasto'); if (!c.categoria) return false; r.categoria = c.categoria; return true; } },
      montoPaso('monto', '¿Cuánto querés gastar como máximo por mes?', 'Por ejemplo: «cien mil»'),
    ],
  };
  let pasos = [], paso = 0, dichos = [];
  // fechaDia: el día que se tocó en el calendario; se usa si la persona no dice otro.
  function asistente(tipoInicial, fechaDia) {
    R = null; dichos = [];
    if (tipoInicial && PASOS[tipoInicial]) { R = nuevo(tipoInicial, fechaDia ? { fechaDia } : {}); return siguiente(); }
    preguntar({ k: 'tipo', q: '¿Qué querés anotar?', ej: 'Decí, por ejemplo: «un gasto» o «un recordatorio». También podés contármelo todo junto.',
      chips: CHIPS_TIPO.map((c) => c[1]), primero: true });
  }
  function nuevo(tipo, base = {}) {
    const r = { tipo, texto: '', avisos: [], repetir: 'no', ...base };
    if (r.titulo === 'Recordatorio' || r.titulo === 'Compra en cuotas') r.titulo = '';
    if (tipo === 'gasto' && !r.categoria) r.categoria = 'Otros';
    if (tipo === 'ingreso' && !r.categoria) r.categoria = 'Otros ingresos';
    return r;
  }
  function primeraRespuesta(t, chip) {
    const elegido = chip ? CHIPS_TIPO.find((c) => c[1] === t) : null;
    if (elegido) { R = nuevo(elegido[0]); return siguiente(); }
    const x = I().interpretar(t, { hoy: datos.hoy, ahora: datos.ahora, metas: datos.metas });
    const tp = x.tipo || I().tipo(t);
    if (!tp) return reintentar('No te entendí. Decime qué querés anotar: «un gasto», «un recordatorio»… o tocá una opción.');
    R = nuevo(tp, x.tipo ? x : {});
    R.avisosDichos = /antes|a la hora/.test(I().normal(t));
    if (R.tipo === 'recordatorio' && x.importante) R.importanteListo = true;
    if (R.tipo === 'recordatorio' && x.hora) R.horaLista = true;
    // Si lo dijo todo junto y no falta nada obligatorio, va directo a confirmar (lo opcional se ajusta en la tarjeta).
    if (x.tipo && !PASOS[R.tipo].some((p) => !p.opcional && !p.lleno(R))) return terminar();
    siguiente();
  }
  function siguiente() {
    pasos = PASOS[R.tipo].filter((p) => !p.lleno(R));
    if (!pasos.length) return terminar();
    paso = 0; preguntar(pasos[0]);
  }
  function terminar() {
    R.texto = dichos.join(' · ') || R.texto;
    if (['gasto', 'ingreso', 'ahorro'].includes(R.tipo) && !R.fecha) R.fecha = datos.hoy;
    if (R.tipo === 'recordatorio' && !R.avisosDichos) R.avisos = R.hora ? (R.importante ? [60] : [60]) : [0];
    if (R.tipo === 'prestamo' && !R.titulo) R.titulo = 'Préstamo';
    decir('Listo. Fijate si está todo bien y guardá.');
    confirmar();
  }
  let pActual = null, intentos = 0;
  function preguntar(p, error) {
    pActual = p; if (!error) intentos = 0;
    const total = pasos.length, n = pasos.indexOf(p) + 1;
    const chips = typeof p.chips === 'function' ? p.chips() : (p.chips || []);
    hoja.body.innerHTML = `
      <div class="asis-q"><span class="av tn1">${ic('chispa')}</span><div><b>${esc(error || p.q)}</b><small>${esc(error ? p.q : p.ej || '')}</small></div>
        ${TTS ? `<button type="button" class="icon-btn asis-voz" data-voz-app aria-label="${vozApp ? 'Silenciar la voz de la app' : 'Activar la voz de la app'}">${ic(vozApp ? 'volumen' : 'silencio')}</button>` : ''}</div>
      ${R && R.tipo ? `<div class="asis-res"><span class="av ${AV[R.tipo][0]}">${ic(AV[R.tipo][1])}</span><span>${esc(resumen(R) || '')}</span>${total > 1 && !p.primero ? `<small>${n} de ${total}</small>` : ''}</div>` : ''}
      <div class="voz-escucha" data-escucha>
        <button type="button" class="mic-big" data-mic aria-label="Responder hablando">${ICO.mic}</button>
        <p class="voz-estado" data-estado aria-live="polite">${SR ? 'Tocá el micrófono y respondé' : 'Escribí tu respuesta'}</p>
        <div class="voz-texto" data-texto data-ph="Acá vas a ver lo que vas diciendo…"></div>
        ${chips.length ? `<div class="resp-chips">${chips.map((c) => `<button type="button" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
        <form class="escribir" data-escribir><input name="frase" placeholder="O escribí la respuesta" autocomplete="off" aria-label="Escribí tu respuesta"><button class="btn" aria-label="Seguir">${ICO.enviar}</button></form>
        <div class="asis-acc">${p.opcional ? '<button type="button" class="btn ghost sm" data-saltar>Saltar</button>' : ''}<button type="button" class="btn ghost sm" data-cerrar>Cancelar</button></div>
        ${p.primero ? `<p class="asis-tip">${ICO.idea}<span>Hablá <b>claro y de corrido</b>, como un audio de WhatsApp.</span></p>` : ''}
        ${SR ? '' : '<p class="alert info small">Tu navegador no permite el dictado. Escribí, o usá el micrófono del teclado del celular.</p>'}
      </div>`;
    const b = hoja.body;
    alTerminar = responder;
    b.querySelector('[data-mic]').onclick = () => (rec ? parar() : (callar(), iniciar(true)));
    b.querySelectorAll('[data-chip]').forEach((x) => { x.onclick = () => { parar(); callar(); responder(x.dataset.chip, true); }; });
    b.querySelector('[data-escribir]').onsubmit = (e) => { e.preventDefault(); const v = e.target.frase.value.trim(); if (v) { parar(); callar(); responder(v); } };
    const sal = b.querySelector('[data-saltar]'); if (sal) sal.onclick = () => { parar(); callar(); if (p.k === 'importante') R.importanteListo = true; if (p.k === 'categoria' || p.k === 'meta') R.metaLista = true; avanzar(); };
    const va = b.querySelector('[data-voz-app]'); if (va) va.onclick = () => { vozApp = !vozApp; try { localStorage.setItem('ax-voz', vozApp ? '1' : '0'); } catch (e) { /* */ } if (!vozApp) callar(); va.innerHTML = ic(vozApp ? 'volumen' : 'silencio'); };
    if (!SR) { b.querySelector('[data-mic]').disabled = true; b.querySelector('[data-mic]').style.opacity = '.4'; }
    // La app hace la pregunta en voz alta y después abre el micrófono, para no escucharse a sí misma.
    decir(error || p.q, () => { if (SR && hoja && pActual === p) iniciar(); else if (!SR) setTimeout(() => b.querySelector('[name=frase]') && b.querySelector('[name=frase]').focus(), 100); });
  }
  function reintentar(msg) {
    intentos++;
    preguntar(pActual, intentos > 2 ? msg + ' También podés escribirlo.' : msg);
  }
  function responder(t, chip) {
    const p = pActual; if (!p) return;
    if (p.primero) { dichos.push(t); return primeraRespuesta(t, chip); }
    const ok = chip && p.chip ? p.chip(R, t) : p.aplicar(R, t);
    if (!ok) return reintentar(p.err || 'No te entendí. Probá de nuevo.');
    dichos.push(t);
    avanzar();
  }
  function avanzar() {
    if (R.fechaDia && !R.fecha && R.titulo) R.fecha = R.fechaDia;
    const resto = pasos.slice(pasos.indexOf(pActual) + 1).filter((x) => !x.lleno(R));
    if (!resto.length) return terminar();
    preguntar(resto[0]);
  }

  function estado(t) { const e = hoja && hoja.body.querySelector('[data-estado]'); if (e) e.textContent = t; }
  // porToque: lo pidió la persona tocando el micrófono (si falla ahí, es un problema de permisos).
  function iniciar(porToque) {
    if (!SR || !hoja) return;
    const caja = hoja.body.querySelector('[data-escucha]'), out = hoja.body.querySelector('[data-texto]');
    if (!caja) return;
    let final = '', huboError = false;
    rec = new SR();
    rec.lang = 'es-AR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    rec.onstart = () => { caja.classList.add('escuchando'); estado('Te escucho… hablá ahora'); };
    rec.onresult = (e) => {
      let interino = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript; else interino += e.results[i][0].transcript;
      }
      out.textContent = (final + ' ' + interino).trim();
    };
    rec.onerror = (e) => {
      huboError = true;
      const m = { 'not-allowed': porToque ? 'No tenemos permiso para usar el micrófono. Permitilo desde el candado de la barra de direcciones, o escribí la respuesta.' : 'Tocá el micrófono para responder.',
        'service-not-allowed': 'El navegador no deja usar el micrófono. Escribí la respuesta abajo.', 'no-speech': 'No te escuché. Tocá el micrófono y probá de nuevo, un poco más cerca.',
        'audio-capture': 'No encontramos un micrófono en este dispositivo. Escribí la respuesta abajo.', network: 'Para dictar hace falta internet. Revisá la conexión o escribí.', aborted: 'Tocá el micrófono para responder.' };
      estado(m[e.error] || 'No pudimos escucharte. Probá de nuevo o escribí.');
    };
    rec.onend = () => {
      caja.classList.remove('escuchando'); rec = null;
      const txt = (final || out.textContent).trim();
      if (txt && alTerminar) alTerminar(txt);
      else if (!huboError) estado('No te escuché. Tocá el micrófono y probá de nuevo.');
    };
    try { rec.start(); } catch (e) { rec = null; estado('Tocá el micrófono para responder.'); }
  }
  function parar() { if (rec) { try { rec.onend = null; rec.abort(); } catch (e) { /* ya terminó */ } rec = null; } }

  // ---------- 2. Confirmar ----------
  let R = null;
  function procesar(texto) {
    if (!hoja) return;
    R = window.Interprete.interpretar(texto, { hoy: datos.hoy, ahora: datos.ahora, metas: datos.metas });
    if (!R.tipo) R.tipo = 'gasto', R.noEntendi = true;
    if ((R.tipo === 'gasto' || R.tipo === 'ingreso') && !R.categoria) R.categoria = R.tipo === 'gasto' ? 'Otros' : 'Otros ingresos';
    confirmar();
  }
  const campo = (lbl, name, val, extra = '', falta = false, ayuda = '') => `<label class="field">${lbl}${ayuda ? ` <small>${ayuda}</small>` : ''}<input name="${name}" value="${esc(val)}" ${extra} class="${falta ? 'falta' : ''}" ${falta ? 'placeholder="Falta este dato"' : ''}></label>`;
  const opciones = (lista, sel) => lista.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(t)}</option>`).join('');
  function campos(r) {
    const hoy = datos.hoy;
    switch (r.tipo) {
      case 'gasto': case 'ingreso': {
        const lista = (r.tipo === 'gasto' ? datos.gasto : datos.ingreso).map(([c]) => [c, c]);
        return campo('Monto', 'monto', fmt(r.monto), 'inputmode="decimal" autocomplete="off"', !r.monto)
          + `<label class="field">Categoría<select name="categoria">${opciones(lista, r.categoria)}</select></label>`
          + campo('Detalle', 'descripcion', r.descripcion, 'maxlength="120"', false, 'Opcional')
          + campo('Fecha', 'fecha', r.fecha || hoy, 'type="date"');
      }
      case 'ahorro':
        return campo('Monto', 'monto', fmt(r.monto), 'inputmode="decimal" autocomplete="off"', !r.monto)
          + `<label class="field">¿Para qué meta?<select name="meta">${opciones([['', 'Ahorro libre'], ...datos.metas.map((m) => [m.id, m.nombre])], r.meta || '')}</select></label>`
          + campo('Detalle', 'descripcion', r.descripcion, 'maxlength="120"', false, 'Opcional') + campo('Fecha', 'fecha', r.fecha || hoy, 'type="date"');
      case 'recordatorio':
        return campo('¿Qué tenés que hacer?', 'titulo', r.titulo, 'maxlength="120"', !r.titulo)
          + `<div class="row2">${campo('Fecha', 'fecha', r.fecha || '', 'type="date"', !r.fecha)}${campo('Hora', 'hora', r.hora || '', 'type="time"', false, r.hora ? '' : 'Vacío = todo el día')}</div>`
          + campo('Lugar', 'lugar', r.lugar || '', 'maxlength="120"', false, 'Opcional')
          + `<fieldset><legend class="h-ic">${ic('campana')}¿Cuándo te avisamos?</legend><div class="checks">${AVISOS.map(([m, t]) => `<label class="check"><input type="checkbox" name="avisos" value="${m}" ${(r.avisos || []).includes(m) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`
          + `<label class="field"><span class="h-ic">${ic('repetir')}Repetir</span><select name="repetir">${opciones(REPETIR, r.repetir || 'no')}</select></label>`
          + `<label class="switch urgente-sw"><span><b class="h-ic">${ic('campana')}Importante</b><br><small class="muted">Aviso en rojo que insiste hasta que lo marques como hecho</small></span><input type="checkbox" name="importante" value="1" ${r.importante ? 'checked' : ''}></label>`;
      case 'prestamo':
        return campo('Nombre', 'nombre', r.titulo || 'Préstamo', 'maxlength="80"')
          + `<div class="row2">${campo('Valor de la cuota', 'cuota', fmt(r.valorCuota), 'inputmode="decimal" autocomplete="off"', !r.valorCuota)}${campo('Cantidad de cuotas', 'plazo', r.cuotas || '', 'type="number" min="1" max="360"', !r.cuotas)}</div>`
          + (r.cuotaEstimada ? `<p class="alert warn small">${ICO.idea}<span>Dividimos ${'$' + fmt(r.monto)} en ${r.cuotas} cuotas. Si el préstamo tiene interés, poné el valor real de la cuota.</span></p>` : '')
          + `<div class="row2">${campo('Primera cuota', 'inicio', r.fecha || hoy, 'type="date"')}${campo('Ya pagaste', 'pagas', 0, 'type="number" min="0"')}</div>`;
      case 'cuotas':
        return campo('¿Qué compraste?', 'nombre', r.titulo, 'maxlength="80"', !r.titulo)
          + `<div class="row2">${campo('Precio total', 'total', fmt(r.monto), 'inputmode="decimal" autocomplete="off"', !r.monto)}${campo('Cuotas', 'cuotas', r.cuotas || '', 'type="number" min="1" max="120"', !r.cuotas)}</div>`
          + campo('Valor de la cuota', 'cuota', fmt(r.valorCuota), 'inputmode="decimal" autocomplete="off"', false, 'Si tiene interés. Si no, se calcula sola.')
          + campo('Primera cuota', 'primera', r.fecha || hoy, 'type="date"');
      case 'presupuesto':
        return `<label class="field">Categoría<select name="categoria" class="${r.categoria ? '' : 'falta'}">${r.categoria ? '' : '<option value="">Elegí una categoría</option>'}${opciones(datos.gasto.map(([c]) => [c, c]), r.categoria)}</select></label>`
          + campo('Máximo por mes', 'monto', fmt(r.monto), 'inputmode="decimal" autocomplete="off"', !r.monto)
          + `<p class="muted small">Te avisamos cuando llegues al 80% y si te pasás.</p>`;
      case 'fijo':
        return campo('Nombre', 'nombre', r.titulo, 'maxlength="80" placeholder="Ej: Alquiler"', !r.titulo)
          + `<div class="row2">${campo('Monto', 'monto', fmt(r.monto), 'inputmode="decimal" autocomplete="off"', !r.monto)}${campo('Vence el día', 'dia', r.dia || '', 'type="number" min="1" max="31"', !r.dia)}</div>`;
    }
    return '';
  }
  const resumen = (r) => {
    const m = r.monto ? '$' + fmt(r.monto) : '';
    switch (r.tipo) {
      case 'gasto': return `Gasto ${m} · ${r.categoria}${r.fecha && r.fecha !== datos.hoy ? ' · ' + fechaTxt(r.fecha) : ''}`;
      case 'ingreso': return `Ingreso ${m} · ${r.categoria}`;
      case 'ahorro': return `Ahorro ${m}`;
      case 'recordatorio': return `${r.importante ? 'URGENTE · ' : ''}${r.titulo || 'Recordatorio'}${r.fecha ? ' · ' + fechaTxt(r.fecha) : ''}${r.hora ? ' · ' + r.hora + ' hs' : ''}`;
      case 'prestamo': return `${r.titulo || 'Préstamo'}${r.cuotas ? ' · ' + r.cuotas + ' cuotas' : ''}${r.valorCuota ? ' de $' + fmt(r.valorCuota) : ''}`;
      case 'cuotas': return `${r.titulo || 'Compra'} · ${m}${r.cuotas ? ' en ' + r.cuotas + ' cuotas' : ''}`;
      case 'presupuesto': return `Presupuesto${r.categoria ? ' de ' + r.categoria : ''}${m ? ' · máximo ' + m + ' por mes' : ''}`;
      case 'fijo': return `${r.titulo || 'Gasto fijo'} · ${m}${r.dia ? ' · vence el día ' + r.dia : ''}`;
    }
    return '';
  };
  function leerForm() {
    const f = hoja.body.querySelector('[data-conf]'); if (!f) return;
    const v = (n) => (f.elements[n] ? f.elements[n].value.trim() : undefined);
    const num = (s) => { if (!s) return null; const n = Number(s.replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
    if (f.elements.monto) R.monto = num(v('monto'));
    if (f.elements.total) R.monto = num(v('total'));
    if (f.elements.cuota) R.valorCuota = num(v('cuota'));
    ['categoria', 'descripcion', 'fecha', 'hora', 'lugar', 'repetir', 'meta'].forEach((k) => { if (f.elements[k]) R[k] = v(k); });
    if (f.elements.titulo) R.titulo = v('titulo');
    if (f.elements.nombre) R.titulo = v('nombre');
    if (f.elements.plazo) R.cuotas = Number(v('plazo')) || null;
    if (f.elements.cuotas) R.cuotas = Number(v('cuotas')) || null;
    if (f.elements.inicio) R.fecha = v('inicio');
    if (f.elements.primera) R.fecha = v('primera');
    if (f.elements.dia) R.dia = Number(v('dia')) || null;
    if (f.elements.importante) R.importante = f.elements.importante.checked;
    if (f.querySelector('[name=avisos]')) R.avisos = [...f.querySelectorAll('[name=avisos]:checked')].map((x) => Number(x.value));
  }
  function confirmar() {
    const [c0, e] = AV[R.tipo], c = R.tipo === 'recordatorio' && R.importante ? 'tn4' : c0;
    hoja.body.innerHTML = `<h2>¿Está correcto?</h2>
      <div class="dijiste">${ic('onda')}<span>Dijiste: <b>«${esc(R.texto)}»</b></span></div>
      ${R.noEntendi ? '<p class="alert warn small" style="margin-bottom:12px">No terminé de entender. Elegí qué querés cargar y completá los datos, o tocá <b>Repetir</b>.</p>' : ''}
      <div class="conf-h"><span class="av ${c}">${ic(e)}</span><div><b data-resumen>${esc(resumen(R))}</b><br><small class="muted">Tocá un dato para corregirlo</small></div></div>
      <div class="tipo-sel" role="tablist" aria-label="Qué querés cargar">${TIPOS.map(([t, l]) => `<button type="button" data-tipo="${t}" class="${t === R.tipo ? 'on' : ''}">${ic(AV[t][1])}${l}</button>`).join('')}</div>
      <form class="form" data-conf novalidate>${campos(R)}</form>
      <p class="alert err small" data-err hidden style="margin-top:12px"></p>
      <div class="conf-acc"><button type="button" class="btn ok" data-ok>${ICO.check} Sí, guardar</button><button type="button" class="btn sec" data-repetir>${ICO.mic} Repetir</button><button type="button" class="btn ghost" data-cerrar>Cancelar</button></div>`;
    const b = hoja.body;
    b.querySelectorAll('[data-tipo]').forEach((x) => { x.onclick = () => {
      leerForm(); R.tipo = x.dataset.tipo; R.noEntendi = false;
      if (R.tipo === 'gasto' && !datos.gasto.some((g) => g[0] === R.categoria)) R.categoria = 'Otros';
      if (R.tipo === 'ingreso' && !datos.ingreso.some((g) => g[0] === R.categoria)) R.categoria = 'Otros ingresos';
      if (R.tipo === 'recordatorio' && !R.titulo) R.titulo = R.descripcion || R.texto;
      if (['prestamo', 'cuotas', 'fijo'].includes(R.tipo) && !R.titulo) R.titulo = R.descripcion || '';
      if (R.tipo === 'prestamo' && !R.valorCuota) R.valorCuota = R.monto;
      confirmar();
    }; });
    b.querySelector('[data-conf]').addEventListener('input', () => { leerForm(); b.querySelector('[data-resumen]').textContent = resumen(R); });
    b.querySelector('[data-conf]').addEventListener('change', () => { leerForm(); b.querySelector('[data-resumen]').textContent = resumen(R); });
    b.querySelector('[data-repetir]').onclick = () => { callar(); asistente(); };
    b.querySelector('[data-ok]').onclick = guardar;
    b.querySelector('[data-conf]').onsubmit = (ev) => { ev.preventDefault(); guardar(); };
  }

  // ---------- 3. Guardar ----------
  function guardar() {
    leerForm();
    const err = (t) => { const p = hoja.body.querySelector('[data-err]'); p.textContent = t; p.hidden = false; };
    const m = (n) => (n ? String(n).replace('.', ',') : '');
    let action, campos = {};
    switch (R.tipo) {
      case 'gasto': case 'ingreso': case 'ahorro':
        if (!R.monto) return err('Falta el monto. Escribilo en el campo «Monto».');
        action = '/gastos/movimientos';
        campos = { tipo: R.tipo, monto: m(R.monto), descripcion: R.descripcion || '', fecha: R.fecha || datos.hoy, volver: 'voz' };
        if (R.tipo === 'ahorro') campos.meta = R.meta || ''; else campos.categoria = R.categoria || '';
        break;
      case 'recordatorio':
        if (!R.titulo) return err('Escribí qué tenés que hacer.');
        if (!R.fecha) return err('Elegí la fecha del recordatorio.');
        action = '/agenda';
        campos = { titulo: R.titulo, fecha: R.fecha, hora: R.hora || '', lugar: R.lugar || '', repetir: R.repetir || 'no', volver: 'voz', avisos: R.avisos || [] };
        if (R.importante) campos.importante = '1';
        break;
      case 'prestamo':
        if (!R.valorCuota) return err('Falta el valor de la cuota.');
        if (!R.cuotas) return err('Falta la cantidad de cuotas.');
        action = '/gastos/prestamos';
        campos = { nombre: R.titulo || 'Préstamo', cuota: m(R.valorCuota), plazo: R.cuotas, inicio: R.fecha || datos.hoy, pagas: hoja.body.querySelector('[name=pagas]').value || 0 };
        break;
      case 'cuotas':
        if (!R.titulo) return err('Escribí qué compraste.');
        if (!R.monto) return err('Falta el precio total.');
        if (!R.cuotas) return err('Falta la cantidad de cuotas.');
        action = '/gastos/planes';
        campos = { nombre: R.titulo, total: m(R.monto), cuotas: R.cuotas, cuota: m(R.valorCuota), primera: R.fecha || datos.hoy, pagas: 0 };
        break;
      case 'presupuesto':
        if (!R.categoria) return err('Elegí la categoría.');
        if (!R.monto) return err('Falta el monto máximo.');
        action = '/gastos/presupuestos';
        campos = { categoria: R.categoria, monto: m(R.monto) };
        break;
      case 'fijo':
        if (!R.titulo) return err('Escribí el nombre del gasto fijo.');
        if (!R.monto) return err('Falta el monto.');
        if (!R.dia) return err('Falta el día del mes en que vence.');
        action = '/gastos/fijos';
        campos = { nombre: R.titulo, monto: m(R.monto), dia: R.dia };
        break;
    }
    const f = document.createElement('form');
    f.method = 'post'; f.action = action; f.hidden = true;
    const add = (k, val) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = val; f.appendChild(i); };
    add('_csrf', csrf);
    Object.entries(campos).forEach(([k, val]) => (Array.isArray(val) ? val.forEach((x) => add(k, x)) : add(k, val)));
    document.body.appendChild(f);
    const ok = hoja.body.querySelector('[data-ok]'); ok.disabled = true; ok.textContent = 'Guardando…';
    f.submit();
  }

  document.addEventListener('click', (e) => {
    const p = e.target.closest('[data-voz-probar]');
    if (p) { e.preventDefault(); abrir({ texto: p.dataset.vozProbar }); return; }
    const b = e.target.closest('[data-voz]');
    if (b) { e.preventDefault(); const panel = document.getElementById('ayuda-panel'); if (panel && !panel.hidden && b.closest('#ayuda-panel')) document.getElementById('ayuda-cerrar').click(); abrir({ tipo: b.dataset.vozTipo, fecha: b.dataset.vozFecha }); }
  });
  // Acceso directo "Hablar" desde el ícono de la app instalada
  if (/[?&]hablar=1/.test(location.search)) { history.replaceState(null, '', location.pathname); setTimeout(() => abrir(), 300); }
})();
