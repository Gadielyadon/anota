const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('../db');
const resumen = require('../services/resumen');
const charts = require('../services/charts');
const rec = require('../services/recordatorios');
const cats = require('../lib/categorias');
const { fecha, hoy } = require('../lib/util');
const { ahoraLocal } = require('../lib/tiempo');

// Visitantes sin sesión: página de presentación.
router.get('/', (req, res, next) => {
  if (res.locals.user) return next();
  // Ya tiene cuenta en este dispositivo, o abrió la app instalada: va directo a ingresar.
  if (req.query.ver !== '1' && (/(^|;\s*)ax_cuenta=1/.test(req.get('cookie') || '') || req.query.app === '1')) return res.redirect('/login');
  next();
}, (req, res, next) => (res.locals.user ? next() : res.render('landing', { titulo: 'Gastos y agenda por voz', precio: require('../services/plan').PRECIO, dias: require('../services/plan').DIAS_PRUEBA })));
router.use((req, res, next) => (res.locals.user ? next() : res.redirect('/login')));

router.get('/', (req, res) => {
  const uid = res.locals.user.id, G = resumen.gastosInicio(db, uid, hoy());
  const h = Number(ahoraLocal().slice(11, 13));
  const t = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' });
  const bienvenida = !!req.session.bienvenida; req.session.bienvenida = false;
  res.render('home', { titulo: 'Inicio', G, fecha, hoyTxt: t.charAt(0).toUpperCase() + t.slice(1), bienvenida, guardado: req.query.guardado === '1',
    saludo: h >= 5 && h < 12 ? 'Buenos días' : h >= 12 && h < 20 ? 'Buenas tardes' : 'Buenas noches',
    recs: rec.pendientes(db, uid).filter((r) => !r.atrasado).slice(0, 4), pres: require('../services/presupuestos').lista(db, uid, hoy().slice(0, 7), hoy()).slice(0, 3),
    donut: G.cats.length ? charts.donut({ id: 'hcat', titulo: 'Gastos por categoría', sinLeyenda: true, centro: { t: 'gastaste' }, partes: G.cats.map((c) => ({ nombre: c.cat, valor: c.t, color: c.color })) }) : '' });
});
router.get('/resumen', (req, res) => res.redirect('/'));
router.get('/precios', (req, res) => res.redirect('/suscripcion'));
router.get('/guia', (req, res) => res.render('guia', { titulo: 'Guía de uso' }));
router.get('/nuevo', (req, res) => {
  res.render('nuevo', { titulo: 'Nuevo movimiento', tipo: ['gasto', 'ingreso', 'ahorro'].includes(req.query.tipo) ? req.query.tipo : 'gasto', ok: req.query.ok === '1',
    hoy: hoy(), CG: cats.GASTO, CI: cats.INGRESO, metasForm: resumen.metasDe(db, res.locals.user.id, hoy().slice(0, 7)) });
});
// Datos que usa la carga por voz para completar la tarjeta de confirmación.
router.get('/voz/datos', (req, res) => res.json({ hoy: hoy(), ahora: ahoraLocal(), gasto: cats.GASTO, ingreso: cats.INGRESO,
  metas: db.prepare('SELECT id, nombre, emoji FROM goals WHERE user_id = ? ORDER BY id').all(res.locals.user.id).map((m) => ({ ...m, icono: cats.metaIcono(m.emoji) })) }));

router.get('/config', (req, res) => {
  const uid = res.locals.user.id;
  const ns = db.prepare('SELECT * FROM notification_settings WHERE user_id = ?').get(uid) || { dias_anticipacion: 3, aviso_mismo_dia: 1 };
  res.render('config', { titulo: 'Ajustes', errorPass: { actual: 'La contraseña actual no es correcta.', corta: 'La nueva contraseña debe tener al menos 8 caracteres.', borrar: 'La contraseña no es correcta.' }[req.query.e], okPass: req.query.ok === 'pass', ns, push: require('../services/notifier').activo, key: process.env.VAPID_PUBLIC_KEY || '',
    dispositivos: db.prepare('SELECT COUNT(*) n FROM push_subscriptions WHERE user_id = ?').get(uid).n });
});
router.post('/config/password', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(res.locals.user.id), nueva = String(req.body.nueva || '');
  if (!bcrypt.compareSync(String(req.body.actual || ''), u.password_hash)) return res.redirect('/config?e=actual');
  if (nueva.length < 8) return res.redirect('/config?e=corta');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(nueva, 10), u.id);
  db.prepare("DELETE FROM sessions WHERE json_extract(sess, '$.userId') = ? AND sid != ?").run(u.id, req.sessionID);
  res.redirect('/config?ok=pass');
});
router.get('/config/exportar', (req, res) => {
  const uid = res.locals.user.id, all = (sql) => db.prepare(sql).all(uid);
  const datos = { exportado: new Date().toISOString(), usuario: res.locals.user.email,
    movimientos: all('SELECT * FROM transactions WHERE user_id = ?'), prestamos: all('SELECT * FROM loans WHERE user_id = ?'),
    cuotas_prestamos: all('SELECT li.* FROM loan_installments li JOIN loans l ON l.id = li.loan_id WHERE l.user_id = ?'),
    compras_en_cuotas: all('SELECT * FROM installment_plans WHERE user_id = ?'), gastos_fijos: all('SELECT * FROM recurring_expenses WHERE user_id = ?'),
    metas: all('SELECT * FROM goals WHERE user_id = ?'), aportes_ahorro: all('SELECT * FROM goal_deposits WHERE user_id = ?'),
    recordatorios: all('SELECT * FROM recordatorios WHERE user_id = ?') };
  res.set('Content-Disposition', 'attachment; filename="mis-datos-anota.json"').json(datos);
});
router.post('/config/eliminar', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(res.locals.user.id);
  if (!bcrypt.compareSync(String(req.body.password || ''), u.password_hash)) return res.redirect('/config?e=borrar');
  db.prepare("DELETE FROM sessions WHERE json_extract(sess, '$.userId') = ?").run(u.id);
  db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
  req.session.destroy(() => res.redirect('/registro'));
});
module.exports = router;
