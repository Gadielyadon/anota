const router = require('express').Router();
const db = require('../db');
const plan = require('../services/plan');

router.use((req, res, next) => (res.locals.user ? next() : res.redirect('/login')));
const usuario = (res) => db.prepare('SELECT * FROM users WHERE id = ?').get(res.locals.user.id);
const ver = (res, extra = {}) => {
  const u = usuario(res);
  res.render('suscripcion', { titulo: 'Tu plan', p: plan.estado(u), ...extra });
};

router.get('/', (req, res) => ver(res, { ok: req.query.ok, error: req.query.e === 'mp' ? 'No pudimos conectar con Mercado Pago. Probá de nuevo en un momento.' : null }));
router.post('/', async (req, res) => {
  const u = usuario(res), email = String(req.body.email || '').trim().toLowerCase();
  if (!plan.activo) return ver(res, { error: 'Los pagos todavía no están habilitados.' });
  if (!/^\S+@\S+\.\S+$/.test(email)) return ver(res, { error: 'Escribí el email de tu cuenta de Mercado Pago.' });
  // Se pasa por una página propia antes de ir a Mercado Pago: una redirección directa desde el formulario la bloquea la política de seguridad (form-action).
  try { await plan.crear(u, email); res.redirect('/suscripcion/ir'); }
  catch (e) { console.error(e.message); ver(res, { error: 'Mercado Pago no aceptó la suscripción. Revisá que el email sea el de tu cuenta de Mercado Pago y probá de nuevo.' }); }
});
router.get('/ir', (req, res) => {
  const u = usuario(res);
  if (!u.mp_init_point) return res.redirect('/suscripcion');
  res.render('suscripcion_ir', { titulo: 'Ir a Mercado Pago', url: u.mp_init_point });
});
// Mercado Pago vuelve acá después de pagar.
router.get('/vuelta', async (req, res) => {
  const u = usuario(res), id = String(req.query.preapproval_id || u.mp_preapproval_id || '');
  if (id && plan.activo) { try { await plan.sincronizar(id); } catch (e) { console.error(e.message); return res.redirect('/suscripcion?e=mp'); } }
  res.redirect('/suscripcion?ok=vuelta');
});
router.post('/actualizar', async (req, res) => {
  const u = usuario(res);
  if (u.mp_preapproval_id && plan.activo) { try { await plan.sincronizar(u.mp_preapproval_id); } catch (e) { console.error(e.message); return res.redirect('/suscripcion?e=mp'); } }
  res.redirect('/suscripcion');
});
router.post('/cancelar', async (req, res) => {
  try { await plan.cancelar(usuario(res)); } catch (e) { console.error(e.message); return res.redirect('/suscripcion?e=mp'); }
  res.redirect('/suscripcion?ok=cancelada');
});
module.exports = router;
