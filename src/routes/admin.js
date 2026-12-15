const router = require('express').Router();
const fs = require('fs');
const db = require('../db');
const { fechaHora } = require('../lib/util');

// Solo para los emails listados en ADMIN_EMAILS. Para cualquier otro usuario la ruta "no existe".
router.use((req, res, next) => (res.locals.user && res.locals.esAdmin ? next()
  : res.status(404).render('error', { titulo: 'No encontramos esa página', mensaje: 'Revisá la dirección o volvé al inicio.' })));
const n = (sql, ...a) => db.prepare(sql).get(...a).n;
const desde = (col, mod) => n(`SELECT COUNT(*) n FROM users WHERE ${col} >= datetime('now', ?)`, mod);

router.get('/', (req, res) => {
  const q = '%' + String(req.query.q || '').trim() + '%';
  const grupos = [
    { t: 'Usuarios', items: [['Total registrados', n('SELECT COUNT(*) n FROM users')], ['Nuevos hoy', desde('created_at', '-1 day')], ['Nuevos en 7 días', desde('created_at', '-7 days')], ['Nuevos en 30 días', desde('created_at', '-30 days')]] },
    { t: 'Actividad', items: [['En línea ahora (5 min)', desde('last_seen_at', '-5 minutes')], ['Activos en 24 horas', desde('last_seen_at', '-1 day')], ['Activos en 7 días', desde('last_seen_at', '-7 days')], ['Activos en 30 días', desde('last_seen_at', '-30 days')]] },
    { t: 'Suscripciones', items: [['En prueba', n("SELECT COUNT(*) n FROM users WHERE plan_estado IN ('prueba','pending') AND prueba_hasta > strftime('%Y-%m-%dT%H:%M:%fZ','now')")], ['Suscripciones activas', n("SELECT COUNT(*) n FROM users WHERE plan_estado = 'authorized'")],
      ['Canceladas', n("SELECT COUNT(*) n FROM users WHERE plan_estado = 'cancelled'")], ['Con acceso de regalo', n("SELECT COUNT(*) n FROM users WHERE regalo_hasta > strftime('%Y-%m-%dT%H:%M:%fZ','now')")], ['Ingreso mensual estimado', '$ ' + (n("SELECT COUNT(*) n FROM users WHERE plan_estado = 'authorized'") * require('../services/plan').PRECIO).toLocaleString('es-AR')]] },
    { t: 'Uso de la agenda', items: [['Usan recordatorios', n('SELECT COUNT(DISTINCT user_id) n FROM recordatorios')], ['Recordatorios pendientes', n('SELECT COUNT(*) n FROM recordatorios WHERE hecho = 0')], ['Avisos enviados', n('SELECT COUNT(*) n FROM recordatorio_envios')], ['Suspendidos', n('SELECT COUNT(*) n FROM users WHERE suspendido = 1')]] },
    { t: 'Registros cargados', items: [['Movimientos', n('SELECT COUNT(*) n FROM transactions')], ['Préstamos', n('SELECT COUNT(*) n FROM loans')], ['Compras en cuotas', n('SELECT COUNT(*) n FROM installment_plans')], ['Gastos fijos', n('SELECT COUNT(*) n FROM recurring_expenses')], ['Metas de ahorro', n('SELECT COUNT(*) n FROM goals')]] },
    { t: 'Sistema', items: [['Con avisos activados', n('SELECT COUNT(DISTINCT user_id) n FROM push_subscriptions')], ['Dispositivos con avisos', n('SELECT COUNT(*) n FROM push_subscriptions')], ['Tamaño de la base', (fs.statSync(db.name).size / 1048576).toFixed(2).replace('.', ',') + ' MB']] },
  ];
  const dias = db.prepare("SELECT substr(created_at,1,10) d, COUNT(*) c FROM users WHERE created_at >= datetime('now','-14 days') GROUP BY d ORDER BY d DESC").all();
  const plan = require('../services/plan');
  const usuarios = db.prepare(`SELECT u.*,
    (SELECT COUNT(*) FROM recordatorios WHERE user_id = u.id) recs,
    (SELECT COUNT(*) FROM transactions WHERE user_id = u.id) movs
    FROM users u WHERE u.email LIKE ? OR u.nombre LIKE ? ORDER BY COALESCE(u.last_seen_at, u.created_at) DESC LIMIT 200`).all(q, q).map((u) => ({ ...u, p: plan.estado(u) }));
  res.render('admin', { titulo: 'Panel de administración',
    sinRespuesta: db.prepare("SELECT lower(pregunta) p, COUNT(*) c, MAX(created_at) u FROM ayuda_preguntas WHERE respondida = 0 GROUP BY p ORDER BY c DESC, u DESC LIMIT 15").all(), grupos, dias, usuarios, busqueda: req.query.q || '', fechaHora, max: Math.max(1, ...dias.map((d) => d.c)) });
});
router.post('/usuarios/:id/suspender', (req, res) => {
  if (Number(req.params.id) !== res.locals.user.id) db.prepare('UPDATE users SET suspendido = 1 - suspendido WHERE id = ?').run(req.params.id);
  res.redirect(req.body.volver === 'ficha' ? `/admin/usuarios/${req.params.id}` : '/admin');
});
// ---------- Gestionar un usuario: regalar acceso, extender la prueba ----------
const OPC_REGALO = [['1m', '1 mes', 1], ['3m', '3 meses', 3], ['6m', '6 meses', 6], ['12m', '1 año', 12], ['siempre', 'Para siempre', 0]];
const usuario = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
const anotar = (uid, txt) => db.prepare("INSERT INTO mp_eventos (user_id, tipo, estado, detalle) VALUES (?, 'admin', NULL, ?)").run(uid, txt);
router.get('/usuarios/:id', (req, res, next) => {
  const u = usuario(req.params.id);
  if (!u) return next();
  res.render('admin_usuario', { titulo: u.nombre, volver: '/admin', u, p: require('../services/plan').estado(u), OPC_REGALO, fechaHora, ok: req.query.ok,
    historial: db.prepare('SELECT * FROM mp_eventos WHERE user_id = ? ORDER BY id DESC LIMIT 15').all(u.id),
    datos: { movs: n('SELECT COUNT(*) n FROM transactions WHERE user_id = ?', u.id), recs: n('SELECT COUNT(*) n FROM recordatorios WHERE user_id = ?', u.id), avisos: n('SELECT COUNT(*) n FROM push_subscriptions WHERE user_id = ?', u.id) } });
});
router.post('/usuarios/:id/regalo', (req, res, next) => {
  const u = usuario(req.params.id), o = OPC_REGALO.find((x) => x[0] === req.body.duracion);
  if (!u || !o) return next();
  let hasta = '9999-12-31T00:00:00.000Z';
  if (o[2]) { const base = new Date(Math.max(Date.now(), Date.parse(u.regalo_hasta || 0) || 0)); base.setMonth(base.getMonth() + o[2]); hasta = base.toISOString(); }
  db.prepare('UPDATE users SET regalo_hasta = ? WHERE id = ?').run(hasta, u.id);
  anotar(u.id, 'Acceso de regalo: ' + o[1]);
  res.redirect(`/admin/usuarios/${u.id}?ok=regalo`);
});
router.post('/usuarios/:id/quitar-regalo', (req, res) => {
  db.prepare('UPDATE users SET regalo_hasta = NULL WHERE id = ?').run(req.params.id);
  anotar(Number(req.params.id), 'Se quitó el acceso de regalo');
  res.redirect(`/admin/usuarios/${req.params.id}?ok=quitado`);
});
router.post('/usuarios/:id/prueba', (req, res, next) => {
  const u = usuario(req.params.id), dias = [7, 15, 30].includes(Number(req.body.dias)) ? Number(req.body.dias) : 7;
  if (!u) return next();
  const hasta = new Date(Math.max(Date.now(), Date.parse(u.prueba_hasta || 0) || 0) + dias * 86400000).toISOString();
  db.prepare("UPDATE users SET prueba_hasta = ?, aviso_fin_prueba = NULL, aviso_prueba_3 = NULL, plan_estado = CASE WHEN plan_estado IN ('authorized','pending') THEN plan_estado ELSE 'prueba' END WHERE id = ?").run(hasta, u.id);
  anotar(u.id, `Prueba extendida ${dias} días`);
  res.redirect(`/admin/usuarios/${u.id}?ok=prueba`);
});
module.exports = router;
