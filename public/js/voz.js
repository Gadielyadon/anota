// Carga por voz: el navegador pasa la voz a texto, el intérprete arma los datos y la persona confirma antes de guardar.
(() => {
  const csrf = document.body.dataset.csrf;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const ic = (n, c) => window.AxIconos.svg(n, c);
  const ICO = new Proxy({}, { get: (_, n) => ic(n === 'enviar' ? 'flecha' : n) });
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => (n == null || n === '' ? '' : new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(n));
  const fechaTxt = (f) => (f ? f.split('-').reverse().join('/') : '');

  const EJEMPLOS = ['Gasté 15 mil en el súper', 'Cobré el sueldo, 850 mil', 'Mañana a las 10 tengo turno con el médico, avisame 2 horas antes', 'Cargá un préstamo de 500 mil en 12 cuotas de 60 mil'];
  const TIPOS = [['gasto', 'Gasto'], ['ingreso', 'Ingreso'], ['recordatorio', 'Recordatorio'], ['ahorro', 'Ahorro'], ['prestamo', 'Préstamo'], ['cuotas', 'En cuotas'], ['fijo', 'Gasto fijo'], ['presupuesto', 'Presupuesto']];
  const AVISOS = [[0, 'A la hora'], [15, '15 min antes'], [30, '30 min antes'], [60, '1 hora antes'], [120, '2 horas antes'], [180, '3 horas antes'], [1440, '1 día antes'], [2880, '2 días antes']];
  const REPETIR = [['no', 'No se repite'], ['diario', 'Todos los días'], ['semanal', 'Todas las semanas'], ['mensual', 'Todos los meses']];
  const AV = { gasto: ['tn4', 'abajo'], ingreso: ['tn2', 'arriba'], recordatorio: ['tn1', 'campana'], ahorro: ['tn2', 'chancho'], prestamo: ['tn3', 'banco'], cuotas: ['tn6', 'tarjeta'], fijo: ['tn5', 'pin'], presupuesto: ['tn5', 'torta'] };

  let datos = null;
  const cargarDatos = () => (datos ? Promise.resolve(datos) : fetch('/voz/datos', { credentials: 'same-origin' }).then((r) => r.json()).then((d) => (datos = d)).catch(() => (datos = { hoy: new Date().toISOString().slice(0, 10), gasto: [], ingreso: [], metas: [] })));

  let hoja = null, rec = null;
  function abrir(opc = {}) {
    if (hoja) hoja.cerrar();
    hoja = window.axSheet('', { onClose: () => { parar(); hoja = null; } });
    datos = null; // se recargan para tener la hora actual
    cargarDatos().then(() => (opc.texto ? procesar(opc.texto) : escuchar(opc.sugerencia)));
  }
  window.axVoz = abrir;

  // ---------- 1. Escuchar ----------
  function escuchar(sugerencia) {
    const ejemplos = sugerencia ? [sugerencia, ...EJEMPLOS.filter((e) => e !== sugerencia)].slice(0, 4) : EJEMPLOS;
    hoja.body.innerHTML = `<h2>Hablale a la app</h2>
      <div class="voz-escucha" data-escucha>
        <button type="button" class="mic-big" data-mic aria-label="Empezar a hablar">${ICO.mic}</button>
        <p class="voz-estado" data-estado aria-live="polite">${SR ? 'Tocá el micrófono y hablá' : 'Escribí lo que querés cargar'}</p>
        <div class="voz-texto" data-texto data-ph="Acá vas a ver lo que vas diciendo…"></div>
        <form class="escribir" data-escribir><input name="frase" placeholder="${SR ? 'O escribí la frase acá' : 'Ej: Gasté 15 mil en el súper'}" autocomplete="off" aria-label="Escribí la frase"><button class="btn" aria-label="Interpretar">${ICO.enviar}</button></form>
        <div class="tips"><b>${ICO.idea} Para que te entienda bien</b><ul>
          <li>Hablá <b>claro y de corrido</b>, como un audio de WhatsApp.</li>
          <li>Decí <b>qué, cuánto y cuándo</b>, todo en una frase.</li>
          <li>Buscá un lugar sin ruido. Al terminar, quedate un segundo en silencio.</li></ul></div>
        <p class="small muted" style="justify-self:start">Ejemplos (tocá uno para probar):</p>
        <div class="ejemplos">${ejemplos.map((e) => `<button type="button" data-ej="${esc(e)}">«${esc(e)}»</button>`).join('')}</div>

        ${SR ? '' : '<p class="alert info small">Tu navegador no permite el dictado. Podés escribir, o tocar el micrófono del teclado de tu celular y dictar la frase en el cuadro.</p>'}
      </div>`;
    const b = hoja.body;
    b.querySelector('[data-mic]').onclick = () => (rec ? parar() : iniciar());
    b.querySelectorAll('[data-ej]').forEach((x) => { x.onclick = () => { parar(); procesar(x.dataset.ej); }; });
    b.querySelector('[data-escribir]').onsubmit = (e) => { e.preventDefault(); const v = e.target.frase.value.trim(); if (v) { parar(); procesar(v); } };
    if (SR) iniciar(); else { b.querySelector('[data-mic]').disabled = true; b.querySelector('[data-mic]').style.opacity = '.4'; setTimeout(() => b.querySelector('[name=frase]').focus(), 300); }
  }
  function estado(t) { const e = hoja && hoja.body.querySelector('[data-estado]'); if (e) e.textContent = t; }
  function iniciar() {
    if (!SR || !hoja) return;
    const caja = hoja.body.querySelector('[data-escucha]'), out = hoja.body.querySelector('[data-texto]');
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
      const m = { 'not-allowed': 'No tenemos permiso para usar el micrófono. Tocá el candado de la barra de direcciones y permitilo, o escribí la frase.',
        'service-not-allowed': 'El navegador no deja usar el micrófono. Escribí la frase abajo.', 'no-speech': 'No te escuché. Tocá el micrófono y probá de nuevo, un poco más cerca.',
        'audio-capture': 'No encontramos un micrófono en este dispositivo. Escribí la frase abajo.', network: 'Para dictar hace falta internet. Revisá la conexión o escribí la frase.', aborted: 'Tocá el micrófono para hablar.' };
      estado(m[e.error] || 'No pudimos escucharte. Probá de nuevo o escribí la frase.');
    };
    rec.onend = () => {
      caja.classList.remove('escuchando'); rec = null;
      const txt = (final || out.textContent).trim();
      if (txt) procesar(txt);
      else if (!huboError) estado('No te escuché. Tocá el micrófono y probá de nuevo.');
    };
    try { rec.start(); } catch (e) { rec = null; estado('Tocá el micrófono para hablar.'); }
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
      case 'fijo': return `${r.titulo || 'Gasto fijo'} · ${m}${r.dia ? ' · todos los días ' + r.dia : ''}`;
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
    const [c, e] = AV[R.tipo];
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
    b.querySelector('[data-repetir]').onclick = () => escuchar();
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
    if (b) { e.preventDefault(); const panel = document.getElementById('ayuda-panel'); if (panel && !panel.hidden && b.closest('#ayuda-panel')) document.getElementById('ayuda-cerrar').click(); abrir({ sugerencia: b.dataset.vozEj }); }
  });
  // Acceso directo "Hablar" desde el ícono de la app instalada
  if (/[?&]hablar=1/.test(location.search)) { history.replaceState(null, '', location.pathname); setTimeout(() => abrir(), 300); }
})();
