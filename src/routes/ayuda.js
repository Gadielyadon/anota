const router = require('express').Router();
const db = require('../db');
const { buscar, sugeridas, porId } = require('../lib/ayuda');

router.use((req, res, next) => (res.locals.user ? next() : res.status(401).json({ error: 'No autorizado' })));
const lim = new Map();
const pub = (a) => ({ id: a.id, titulo: a.titulo, pasos: a.pasos, enlace: a.enlace });
router.get('/inicio', (req, res) => res.json({ sugeridas: sugeridas(String(req.query.p || '/'), res.locals.modulos).map((a) => ({ id: a.id, titulo: a.titulo })) }));
router.get('/articulo/:id', (req, res) => {
  const a = porId(req.params.id);
  a ? res.json(pub(a)) : res.status(404).json({ error: 'No existe' });
});
router.post('/preguntar', (req, res) => {
  const uid = res.locals.user.id, ahora = Date.now(), h = lim.get(uid) || { n: 0, t: ahora };
  if (ahora - h.t > 60000) { h.n = 0; h.t = ahora; }
  if (++h.n > 30) return res.status(429).json({ error: 'Muchas preguntas seguidas. Esperá un momento.' });
  lim.set(uid, h);
  const q = String((req.body || {}).q || '').trim().slice(0, 200);
  if (!q) return res.status(400).json({ error: 'Escribí tu pregunta.' });
  const r = buscar(q, res.locals.modulos);
  db.prepare('INSERT INTO ayuda_preguntas (user_id, pregunta, respondida) VALUES (?, ?, ?)').run(uid, q, r.length ? 1 : 0);
  res.json({ respuestas: r.map(pub), populares: sugeridas('/', res.locals.modulos).map((a) => ({ id: a.id, titulo: a.titulo })) });
});
module.exports = router;
