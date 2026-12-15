const router = require('express').Router();
const db = require('../db');
const rec = require('../services/recordatorios');
const compromisos = require('../services/compromisos');
const { ahoraLocal, fechaLarga, difDias, MESES, pad } = require('../lib/tiempo');
const { fecha } = require('../lib/util');

router.use((req, res, next) => (res.locals.user ? next() : res.redirect('/login')));

const FECHA = /^\d{4}-\d{2}-\d{2}$/, HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const VALIDOS = new Set(rec.OPCIONES_AVISO.map((o) => o[0]));
function leer(b) {
  const titulo = String(b.titulo || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  const hora = HORA.test(b.hora || '') ? b.hora : '';
  const avisos = [...new Set([].concat(b.avisos || []).map(Number).filter((n) => VALIDOS.has(n)))].sort((a, c) => c - a);
  return { titulo, f: FECHA.test(b.fecha || '') ? b.fecha : '', hora, avisos,
    lugar: String(b.lugar || '').trim().slice(0, 120) || null, nota: String(b.nota || '').trim().slice(0, 500) || null,
    repetir: rec.REPETIR.some((r) => r[0] === b.repetir) ? b.repetir : 'no', importante: b.importante ? 1 : 0 };
}
const error = (d) => (!d.titulo ? 'Escribí qué tenés que hacer.' : !d.f ? 'Elegí la fecha.' : null);
// Sin hora = todo el día: se guarda a las 09:00 para que los avisos tengan un horario.
const guardable = (d) => ({ ...d, fh: d.f + 'T' + (d.hora || '09:00'), todo: d.hora ? 0 : 1, av: (d.avisos.length ? d.avisos : [d.hora ? 60 : 0]).join(',') });
const form = (res, extra) => res.render('agenda/form', { titulo: extra.r.id ? 'Editar recordatorio' : 'Nuevo recordatorio', OPC: rec.OPCIONES_AVISO, REP: rec.REPETIR, ...extra });

// La vista elegida (lista o calendario) se recuerda en este dispositivo.
const VISTA = 'ax_vista', AÑO = 365 * 86400000;
const prefiereCal = (req) => new RegExp(`(^|;\\s*)${VISTA}=cal`).test(req.get('cookie') || '');
const diaOk = (d) => (FECHA.test(d || '') ? d : '');
const volver = (req) => '/agenda' + (diaOk(req.body.dia) ? '?dia=' + req.body.dia : '');

router.get('/', (req, res) => {
  if (req.query.vista === 'lista') res.cookie(VISTA, 'lista', { maxAge: AÑO, sameSite: 'lax', httpOnly: true });
  else if (prefiereCal(req)) {
    const q = new URLSearchParams();
    if (diaOk(req.query.dia)) q.set('dia', req.query.dia);
    if (req.query.ok) q.set('ok', req.query.ok);
    return res.redirect('/agenda/calendario' + (String(q) ? '?' + q : ''));
  }
  const uid = res.locals.user.id, ahora = ahoraLocal(), hoy = ahora.slice(0, 10);
  const items = rec.pendientes(db, uid, ahora).map((r) => ({ ...r, clase: 'rec' }));
  // Los vencimientos de pagos también aparecen en la agenda (de este mes y del próximo).
  const prox = new Date(Date.parse(hoy + 'T12:00:00Z') + 32 * 86400000).toISOString().slice(0, 10);
  const vistos = new Set();
  [hoy, prox].forEach((d) => compromisos(db, uid, d).items.filter((i) => !i.pagado).forEach((i) => {
    if (vistos.has(i.url + i.vence) || difDias(i.vence, hoy) > 45) return;
    vistos.add(i.url + i.vence);
    items.push({ clase: 'pago', titulo: i.nombre, tipo: i.tipo, fecha: i.vence, occ: i.vence + 'T00:00', monto: i.monto, url: i.url, atrasado: i.vence < hoy, hora: '' });
  }));
  items.sort((a, b) => (a.fecha === b.fecha ? (a.clase === 'pago') - (b.clase === 'pago') || a.occ.localeCompare(b.occ) : a.fecha.localeCompare(b.fecha)));
  const grupos = [];
  items.forEach((i) => {
    const clave = i.atrasado ? 'atrasados' : i.fecha;
    let g = grupos.find((x) => x.clave === clave);
    if (!g) grupos.push(g = { clave, titulo: i.atrasado ? 'Atrasados' : fechaLarga(i.fecha, hoy), items: [] });
    g.items.push(i);
  });
  const hechos = db.prepare('SELECT * FROM recordatorios WHERE user_id = ? AND hecho = 1 ORDER BY fecha_hora DESC LIMIT 10').all(uid);
  const hoyN = items.filter((i) => i.fecha === hoy && i.clase === 'rec').length;
  res.render('agenda/index', { titulo: 'Agenda', grupos, hechos, hoyN, total: items.filter((i) => i.clase === 'rec').length, ok: req.query.ok, fecha, etiquetaAviso: rec.etiquetaAviso, avisosDe: rec.avisosDe,
    push: require('../services/notifier').activo, key: process.env.VAPID_PUBLIC_KEY || '' });
});
// Calendario del mes: cada día con sus recordatorios y vencimientos.
router.get('/calendario', (req, res) => {
  res.cookie(VISTA, 'cal', { maxAge: AÑO, sameSite: 'lax', httpOnly: true });
  const uid = res.locals.user.id, ahora = ahoraLocal(), hoy = ahora.slice(0, 10);
  const pedido = diaOk(req.query.dia);
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.mes || '') ? req.query.mes : (pedido || hoy).slice(0, 7);
  const [y, m] = mes.split('-').map(Number), ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ini = mes + '-01', fin = mes + '-' + pad(ultimo);
  const porDia = {};
  const poner = (f, i) => (porDia[f] = porDia[f] || []).push(i);
  // Recordatorios pendientes, con todas sus repeticiones dentro del mes.
  for (const p of rec.pendientes(db, uid, ahora)) {
    let occ = p.occ, n = 0;
    if (occ.slice(0, 10) < ini) occ = rec.proxima(p, ini + 'T00:00');
    while (occ.slice(0, 10) <= fin && n++ < 40) {
      if (occ.slice(0, 10) >= ini) poner(occ.slice(0, 10), { ...p, clase: 'rec', occ, fecha: occ.slice(0, 10), hora: p.todo_el_dia ? '' : occ.slice(11, 16),
        futura: occ !== p.occ, atrasado: occ === p.occ && p.atrasado });
      if (p.repetir === 'no') break;
      occ = rec.siguienteDespues(p, occ);
    }
  }
  // Hechos de este mes (en gris, para ver lo que ya resolviste).
  db.prepare("SELECT * FROM recordatorios WHERE user_id = ? AND hecho = 1 AND substr(fecha_hora, 1, 10) BETWEEN ? AND ?").all(uid, ini, fin)
    .forEach((h) => poner(h.fecha_hora.slice(0, 10), { ...h, clase: 'hecho', hora: h.todo_el_dia ? '' : h.fecha_hora.slice(11, 16) }));
  // Vencimientos de pagos del mes.
  const vistos = new Set();
  compromisos(db, uid, ini).items.forEach((i) => {
    if (i.vence < ini || i.vence > fin || vistos.has(i.url + i.vence)) return;
    vistos.add(i.url + i.vence);
    poner(i.vence, { clase: 'pago', titulo: i.nombre, tipo: i.tipo, fecha: i.vence, monto: i.monto, pagado: i.pagado, atrasado: !i.pagado && i.vence < hoy, occ: i.vence + 'T00:00' });
  });
  const orden = { rec: 0, pago: 1, hecho: 2 };
  Object.values(porDia).forEach((l) => l.sort((a, b) => orden[a.clase] - orden[b.clase] || (a.hora || '00').localeCompare(b.hora || '00')));
  // Grilla de lunes a domingo.
  const primero = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, celdas = [];
  for (let k = 0; k < primero; k++) celdas.push(null);
  for (let d = 1; d <= ultimo; d++) {
    const f = mes + '-' + pad(d), l = porDia[f] || [];
    celdas.push({ f, d, hoy: f === hoy, pasado: f < hoy, l,
      puntos: l.slice(0, 3).map((i) => (i.clase === 'hecho' || i.pagado ? 'p-gris' : i.clase === 'pago' ? 'p-pago' : i.importante ? 'p-urg' : 'p-rec')), mas: Math.max(0, l.length - 3) });
  }
  while (celdas.length % 7) celdas.push(null);
  const sel = pedido && pedido.startsWith(mes) ? pedido : hoy.startsWith(mes) ? hoy : ini;
  const mover = (n) => { const t = new Date(Date.UTC(y, m - 1 + n, 1)); return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1); };
  const pendMes = Object.values(porDia).flat().filter((i) => i.clase === 'rec').length;
  res.render('agenda/calendario', { titulo: 'Agenda', mes, nombreMes: MESES[m - 1].charAt(0).toUpperCase() + MESES[m - 1].slice(1) + ' ' + y,
    ant: mover(-1), sig: mover(1), esHoy: hoy.startsWith(mes), celdas, sel, hoy, pendMes, ok: req.query.ok,
    largo: (f) => fechaLarga(f, hoy), etiquetaAviso: rec.etiquetaAviso, avisosDe: rec.avisosDe, fecha });
});
router.get('/nuevo', (req, res) => {
  const f = FECHA.test(req.query.fecha || '') ? req.query.fecha : ahoraLocal().slice(0, 10);
  form(res, { r: { titulo: '', fecha: f, hora: '', lugar: '', nota: '', repetir: 'no', avisos: [1440, 60], importante: 0 } });
});
router.post('/', (req, res) => {
  const d = leer(req.body), e = error(d);
  if (e) return res.status(400), form(res, { r: { ...d, fecha: d.f }, error: e });
  const g = guardable(d);
  db.prepare('INSERT INTO recordatorios (user_id, titulo, lugar, nota, fecha_hora, todo_el_dia, avisos, repetir, importante) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(res.locals.user.id, g.titulo, g.lugar, g.nota, g.fh, g.todo, g.av, g.repetir, g.importante);
  res.redirect('/agenda?ok=' + (req.body.volver === 'voz' ? 'voz' : '1') + '&dia=' + g.f);
});
const propio = (req) => db.prepare('SELECT * FROM recordatorios WHERE id = ? AND user_id = ?').get(req.params.id, req.res.locals.user.id);
router.get('/:id/editar', (req, res, next) => {
  const r = propio(req);
  if (!r) return next();
  form(res, { r: { ...r, fecha: r.fecha_hora.slice(0, 10), hora: r.todo_el_dia ? '' : r.fecha_hora.slice(11, 16), avisos: rec.avisosDe(r) } });
});
router.post('/:id', (req, res, next) => {
  const r = propio(req);
  if (!r) return next();
  const d = leer(req.body), e = error(d);
  if (e) return res.status(400), form(res, { r: { ...d, id: r.id, fecha: d.f }, error: e });
  const g = guardable(d);
  db.prepare('UPDATE recordatorios SET titulo = ?, lugar = ?, nota = ?, fecha_hora = ?, todo_el_dia = ?, avisos = ?, repetir = ?, importante = ?, hecho = 0, pospuesto_hasta = NULL, pospuesto_occ = NULL WHERE id = ?')
    .run(g.titulo, g.lugar, g.nota, g.fh, g.todo, g.av, g.repetir, g.importante, r.id);
  res.redirect('/agenda?dia=' + g.f);
});
// Marcar como hecho: si se repite, pasa a la próxima fecha; si no, queda en "Hechos". Volver a tocarlo lo reactiva.
router.post('/:id/hecho', (req, res) => {
  const r = propio(req);
  if (r) {
    if (r.hecho) db.prepare('UPDATE recordatorios SET hecho = 0 WHERE id = ?').run(r.id);
    else rec.marcarHecho(db, r);
  }
  res.redirect(volver(req));
});
router.post('/:id/borrar', (req, res) => {
  db.prepare('DELETE FROM recordatorios WHERE id = ? AND user_id = ?').run(req.params.id, res.locals.user.id);
  res.redirect(volver(req));
});
module.exports = router;
