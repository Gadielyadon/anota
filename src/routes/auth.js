const router = require('express').Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../db');
const limitar = require('../lib/rateLimit');
const { enviarMail } = require('../services/mailer');
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
const limLogin = limitar(10, 15, 'login', 'Demasiados intentos. Esperá unos minutos y probá de nuevo.', { email: '' });
const limRegistro = limitar(8, 60, 'registro', 'Demasiados intentos. Probá de nuevo más tarde.', { form: {} });
const limRecuperar = limitar(5, 60, 'recuperar', 'Demasiados pedidos. Probá de nuevo más tarde.', { enviado: false });
const tokenValido = (t) => db.prepare("SELECT * FROM password_resets WHERE token_hash = ? AND usado = 0 AND expires_at > datetime('now')").get(hash(String(t)));

// Marca que en este dispositivo ya hay una cuenta: la próxima vez se muestra el inicio de sesión y no la presentación.
const recordarCuenta = (res) => res.cookie('ax_cuenta', '1', { maxAge: 1000 * 60 * 60 * 24 * 365 * 2, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
router.get('/login', (req, res) => res.render('login', { email: '', info: req.query.ok ? 'Contraseña actualizada. Ya podés ingresar.' : null }));
router.post('/login', limLogin, (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!u || !bcrypt.compareSync(String(req.body.password || ''), u.password_hash))
    return res.status(401).render('login', { email, error: 'El email o la contraseña no coinciden.' });
  if (u.suspendido) return res.status(403).render('login', { email, error: 'Tu cuenta está suspendida. Contactá al administrador.' });
  recordarCuenta(res);
  req.session.regenerate(() => { req.session.userId = u.id; res.redirect('/'); });
});

router.get('/registro', (req, res) => res.render('registro', { form: {} }));
router.post('/registro', limRegistro, (req, res) => {
  const nombre = String(req.body.nombre || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const pass = String(req.body.password || '');
  const form = { nombre, email };
  const fail = (error) => res.status(400).render('registro', { form, error });
  if (!nombre) return fail('Escribí tu nombre.');
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail('Revisá el email, parece incompleto.');
  if (pass.length < 8) return fail('La contraseña debe tener al menos 8 caracteres.');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return fail('Ya hay una cuenta con ese email.');
  const id = db.transaction(() => {
    const prueba = new Date(Date.now() + require('../services/plan').DIAS_PRUEBA * 86400000).toISOString();
    const { lastInsertRowid } = db.prepare("INSERT INTO users (nombre, email, password_hash, plan_estado, prueba_hasta) VALUES (?, ?, ?, 'prueba', ?)").run(nombre, email, bcrypt.hashSync(pass, 10), prueba);
    db.prepare("INSERT INTO user_modules (user_id, modulo, activo) VALUES (?, 'gastos', 1)").run(lastInsertRowid);
    db.prepare('INSERT INTO notification_settings (user_id) VALUES (?)').run(lastInsertRowid);
    return lastInsertRowid;
  })();
  recordarCuenta(res);
  req.session.regenerate(() => { req.session.userId = id; req.session.bienvenida = true; res.redirect('/'); });
});

router.get('/recuperar', (req, res) => res.render('recuperar', { enviado: false }));
router.post('/recuperar', limRecuperar, (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const u = db.prepare('SELECT id, email, suspendido FROM users WHERE email = ?').get(email);
  db.prepare("DELETE FROM password_resets WHERE expires_at < datetime('now')").run();
  if (u && !u.suspendido) {
    const t = crypto.randomBytes(32).toString('hex');
    db.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', '+1 hour'))").run(hash(t), u.id);
    const base = process.env.BASE_URL || (process.env.NODE_ENV === 'production' ? '' : `http://localhost:${process.env.PORT || 3000}`);
    if (!base) console.error('Falta BASE_URL en .env: no se puede armar el enlace de recuperación.');
    else enviarMail(u.email, 'Restablecé tu contraseña', `Hola. Para elegir una contraseña nueva entrá a este enlace (vale 1 hora):\n\n${base}/restablecer/${t}\n\nSi no lo pediste vos, ignorá este mensaje.`).catch(console.error);
  }
  res.render('recuperar', { enviado: true }); // misma respuesta exista o no el email
});
router.get('/restablecer/:token', (req, res) => res.render('restablecer', { token: req.params.token, invalido: !tokenValido(req.params.token) }));
router.post('/restablecer/:token', (req, res) => {
  const r = tokenValido(req.params.token);
  if (!r) return res.render('restablecer', { token: req.params.token, invalido: true });
  const p = String(req.body.password || '');
  if (p.length < 8 || p !== req.body.confirmar) return res.status(400).render('restablecer', { token: req.params.token, invalido: false, error: 'La contraseña debe tener al menos 8 caracteres y coincidir en los dos campos.' });
  db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(p, 10), r.user_id);
    db.prepare('UPDATE password_resets SET usado = 1 WHERE user_id = ?').run(r.user_id);
    db.prepare("DELETE FROM sessions WHERE json_extract(sess, '$.userId') = ?").run(r.user_id);
  })();
  res.redirect('/login?ok=1');
});

router.post('/logout', (req, res) => req.session.destroy(() => res.redirect('/login')));
module.exports = router;
