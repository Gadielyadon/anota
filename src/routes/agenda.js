const router = require('express').Router();
const db = require('../db');
const rec = require('../services/recordatorios');
const compromisos = require('../services/compromisos');
const { ahoraLocal, fechaLarga, difDias } = require('../lib/tiempo');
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
    repetir: rec.REPETIR.some((r) => r[0] === b.repetir) ? b.repetir : 'no' };
}
const error = (d) => (!d.titulo ? 'Escribí qué tenés que hacer.' : !d.f ? 'Elegí la fecha.' : null);
// Sin hora = todo el día: se guarda a las 09:00 para que los avisos tengan un horario.
const guardable = (d) => ({ ...d, fh: d.f + 'T' + (d.hora || '09:00'), todo: d.hora ? 0 : 1, av: (d.avisos.length ? d.avisos : [d.hora ? 60 : 0]).join(',') });
const form = (res, extra) => res.render('agenda/form', { titulo: extra.r.id ? 'Editar recordatorio' : 'Nuevo recordatorio', OPC: rec.OPCIONES_AVISO, REP: rec.REPETIR, ...extra });

router.get('/', (req, res) => {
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
router.get('/nuevo', (req, res) => {
  const f = FECHA.test(req.query.fecha || '') ? req.query.fecha : ahoraLocal().slice(0, 10);
  form(res, { r: { titulo: '', fecha: f, hora: '', lugar: '', nota: '', repetir: 'no', avisos: [1440, 60] } });
});
router.post('/', (req, res) => {
  const d = leer(req.body), e = error(d);
  if (e) return res.status(400), form(res, { r: { ...d, fecha: d.f }, error: e });
  const g = guardable(d);
  db.prepare('INSERT INTO recordatorios (user_id, titulo, lugar, nota, fecha_hora, todo_el_dia, avisos, repetir) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(res.locals.user.id, g.titulo, g.lugar, g.nota, g.fh, g.todo, g.av, g.repetir);
  res.redirect('/agenda?ok=' + (req.body.volver === 'voz' ? 'voz' : '1'));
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
  db.prepare('UPDATE recordatorios SET titulo = ?, lugar = ?, nota = ?, fecha_hora = ?, todo_el_dia = ?, avisos = ?, repetir = ?, hecho = 0 WHERE id = ?')
    .run(g.titulo, g.lugar, g.nota, g.fh, g.todo, g.av, g.repetir, r.id);
  res.redirect('/agenda');
});
// Marcar como hecho: si se repite, pasa a la próxima fecha; si no, queda en "Hechos". Volver a tocarlo lo reactiva.
router.post('/:id/hecho', (req, res) => {
  const r = propio(req);
  if (r) {
    if (r.hecho) db.prepare('UPDATE recordatorios SET hecho = 0 WHERE id = ?').run(r.id);
    else if (r.repetir === 'no') db.prepare('UPDATE recordatorios SET hecho = 1 WHERE id = ?').run(r.id);
    else {
      const ahora = ahoraLocal(), actual = rec.proxima(r, r.fecha_hora < ahora ? ahora.slice(0, 10) + 'T00:00' : r.fecha_hora);
      db.prepare('UPDATE recordatorios SET fecha_hora = ? WHERE id = ?').run(rec.siguienteDespues(r, actual), r.id);
    }
  }
  res.redirect('/agenda');
});
router.post('/:id/borrar', (req, res) => {
  db.prepare('DELETE FROM recordatorios WHERE id = ? AND user_id = ?').run(req.params.id, res.locals.user.id);
  res.redirect('/agenda');
});
module.exports = router;
