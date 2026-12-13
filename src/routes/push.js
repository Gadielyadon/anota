const router = require('express').Router();
const db = require('../db');
const notifier = require('../services/notifier');

router.use((req, res, next) => (res.locals.user ? next() : res.status(401).json({ error: 'No autorizado' })));
router.post('/suscribir', (req, res) => {
  const { endpoint, keys } = req.body || {};
  if (typeof endpoint !== 'string' || !endpoint.startsWith('https://') || !keys || !keys.p256dh || !keys.auth) return res.status(400).json({ error: 'Datos inválidos' });
  const uid = res.locals.user.id;
  db.prepare(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`).run(uid, endpoint, keys.p256dh, keys.auth);
  db.prepare('INSERT OR IGNORE INTO notification_settings (user_id) VALUES (?)').run(uid);
  db.prepare('UPDATE notification_settings SET push_enabled = 1 WHERE user_id = ?').run(uid);
  res.json({ ok: true });
});
router.post('/baja', (req, res) => {
  const uid = res.locals.user.id;
  db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').run(String((req.body || {}).endpoint || ''), uid);
  if (!db.prepare('SELECT 1 FROM push_subscriptions WHERE user_id = ?').get(uid)) db.prepare('UPDATE notification_settings SET push_enabled = 0 WHERE user_id = ?').run(uid);
  res.json({ ok: true });
});
router.post('/ajustes', (req, res) => {
  const d = Math.min(7, Math.max(0, parseInt(req.body.dias, 10) || 0));
  const h = Math.min(23, Math.max(8, parseInt(req.body.hora_carga, 10) || 21));
  const cada = [5, 10, 15].includes(Number(req.body.insistir_cada)) ? Number(req.body.insistir_cada) : 5, veces = [2, 3, 5].includes(Number(req.body.insistir_veces)) ? Number(req.body.insistir_veces) : 3;
  db.prepare('UPDATE notification_settings SET dias_anticipacion = ?, aviso_mismo_dia = ?, recordar_carga = ?, hora_carga = ?, insistir_cada = ?, insistir_veces = ?, todos_importantes = ? WHERE user_id = ?')
    .run(d, req.body.mismo_dia ? 1 : 0, req.body.recordar_carga ? 1 : 0, h, cada, veces, req.body.todos_importantes ? 1 : 0, res.locals.user.id);
  res.redirect('/config');
});
router.post('/prueba', async (req, res) => {
  if (notifier.activo) for (const s of db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(res.locals.user.id))
    await notifier.enviar(s, { titulo: 'Anotá', cuerpo: 'Las notificaciones funcionan correctamente.', url: '/config' });
  res.redirect('/config');
});
module.exports = router;
