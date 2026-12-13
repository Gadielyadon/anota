const router = require('express').Router();
const db = require('../db');
const { calcular } = require('../services/costCalculator');
const { parseMonto } = require('../lib/util');
const charts = require('../services/charts');

router.use((req, res, next) => (res.locals.user ? next() : res.redirect('/login')));
router.use((req, res, next) => (res.locals.modulos.includes('costos') ? next() : res.redirect('/config')));
router.use((req, res, next) => { res.locals.seccion = req.path.startsWith('/graficos') ? 'graficos' : req.path.startsWith('/fijos') ? 'fijos' : req.path.startsWith('/precios') ? 'precios' : 'productos'; next(); });

const dec = (s) => Number(String(s || '').trim().replace(',', '.'));
const ajustes = (uid) => db.prepare('SELECT * FROM pricing_settings WHERE user_id = ?').get(uid) || { margen_pct: 30, iva_pct: 0, iibb_pct: 0, comision_pct: 0 };
const fijosTotal = (uid) => db.prepare('SELECT COALESCE(SUM(monto_mensual_cents),0) t FROM fixed_costs WHERE user_id = ?').get(uid).t;
const unidades = (uid) => db.prepare('SELECT COALESCE(SUM(ventas_mes),0) t FROM products WHERE user_id = ?').get(uid).t;
const producto = (req) => db.prepare('SELECT * FROM products WHERE id = ? AND user_id = ?').get(req.params.id, req.res.locals.user.id);

router.get('/', (req, res) => {
  const uid = res.locals.user.id, aj = ajustes(uid), ft = fijosTotal(uid), ut = unidades(uid);
  const ings = db.prepare('SELECT pi.* FROM product_ingredients pi JOIN products p ON p.id = pi.product_id WHERE p.user_id = ?').all(uid);
  const lista = db.prepare('SELECT * FROM products WHERE user_id = ? ORDER BY nombre').all(uid)
    .map((p) => ({ p, r: calcular(p, ings.filter((i) => i.product_id === p.id), aj, ft, ut) }));
  const ganancia = lista.reduce((a, x) => a + (x.r.ganancia != null ? x.r.ganancia * x.p.ventas_mes : 0), 0);
  res.render('costos/index', { titulo: 'Costos y precios', lista, ft, ganancia, ut });
});

const form = (res, vista, extra) => res.render(vista, { titulo: 'Producto', error: null, ...extra });
const leer = (b) => ({ nombre: String(b.nombre || '').trim().slice(0, 80), unidades: dec(b.unidades), merma: dec(b.merma || '0'),
  mano: b.mano ? parseMonto(b.mano) : 0, ventas: dec(b.ventas || '0'), margen: String(b.margen || '').trim() === '' ? null : dec(b.margen) });
const valido = (d) => d.nombre && d.unidades > 0 && d.merma >= 0 && d.merma <= 100 && d.mano !== null && d.ventas >= 0 && (d.margen === null || (d.margen >= 0 && d.margen < 100));

router.get('/productos/nuevo', (req, res) => form(res, 'costos/producto_form', { p: {}, accion: '/costos/productos' }));
router.post('/productos', (req, res) => {
  const d = leer(req.body);
  if (!valido(d)) return res.status(400).render('costos/producto_form', { titulo: 'Producto', p: req.body, accion: '/costos/productos', error: 'Revisá los datos: el nombre y las unidades por tanda son obligatorios.' });
  const { lastInsertRowid } = db.prepare('INSERT INTO products (user_id, nombre, unidades_por_lote, merma_pct, mano_obra_cents, ventas_mes, margen_pct) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(res.locals.user.id, d.nombre, d.unidades, d.merma, d.mano, d.ventas, d.margen);
  res.redirect('/costos/productos/' + lastInsertRowid);
});
router.get('/productos/:id', (req, res, next) => {
  const p = producto(req); if (!p) return next();
  const uid = res.locals.user.id, aj = ajustes(uid), ft = fijosTotal(uid), ut = unidades(uid);
  const ings = db.prepare('SELECT * FROM product_ingredients WHERE product_id = ? ORDER BY id').all(p.id);
  const r = calcular(p, ings, aj, ft, ut), u = p.unidades_por_lote || 1;
  const donutCosto = charts.donut({ id: 'costo', titulo: 'Composición del costo por unidad', centro: { t: 'costo por unidad' },
    partes: [{ nombre: 'Materiales', valor: Math.round(r.materiales / u) }, { nombre: 'Merma', valor: Math.round(r.merma / u) }, { nombre: 'Mano de obra', valor: Math.round(r.manoObra / u) }, { nombre: 'Costos fijos', valor: Math.round(r.fijoU) }] });
  let equilibrio = '';
  if (r.valido && r.equilibrio) {
    const xs = [...Array(9)].map((_, i) => Math.round((r.equilibrio * 2 * i) / 8)), v = (aj.comision_pct + aj.iibb_pct) / 100;
    equilibrio = charts.linea({ id: 'eq', titulo: 'Punto de equilibrio', recta: true, xs, etiquetas: xs.map(String), sufijoX: ' unidades',
      series: [{ nombre: 'Ventas', color: '#20B486', area: false, valores: xs.map((x) => r.precio * x) }, { nombre: 'Costos totales', color: '#F2677A', area: false, valores: xs.map((x) => ft + (r.directo + r.precio * v) * x) }],
      marca: { x: r.equilibrio, y: r.precio * r.equilibrio, texto: `Equilibrio: ${r.equilibrio} u/mes` } });
  }
  res.render('costos/producto', { titulo: p.nombre, p, ings, aj, ft, ut, r, donutCosto, equilibrio });
});
router.get('/productos/:id/editar', (req, res, next) => {
  const p = producto(req); if (!p) return next();
  form(res, 'costos/producto_form', { p: { nombre: p.nombre, unidades: p.unidades_por_lote, merma: p.merma_pct, mano: p.mano_obra_cents ? (p.mano_obra_cents / 100).toFixed(2).replace('.', ',') : '', ventas: p.ventas_mes, margen: p.margen_pct ?? '' }, accion: '/costos/productos/' + p.id });
});
router.post('/productos/:id', (req, res, next) => {
  const p = producto(req); if (!p) return next();
  const d = leer(req.body);
  if (!valido(d)) return res.status(400).render('costos/producto_form', { titulo: 'Producto', p: req.body, accion: '/costos/productos/' + p.id, error: 'Revisá los datos ingresados.' });
  db.prepare('UPDATE products SET nombre = ?, unidades_por_lote = ?, merma_pct = ?, mano_obra_cents = ?, ventas_mes = ?, margen_pct = ? WHERE id = ?').run(d.nombre, d.unidades, d.merma, d.mano, d.ventas, d.margen, p.id);
  res.redirect('/costos/productos/' + p.id);
});
router.post('/productos/:id/borrar', (req, res) => {
  db.prepare('DELETE FROM products WHERE id = ? AND user_id = ?').run(req.params.id, res.locals.user.id);
  res.redirect('/costos');
});
router.post('/productos/:id/ingredientes', (req, res, next) => {
  const p = producto(req); if (!p) return next();
  const cant = dec(req.body.cantidad), costo = parseMonto(req.body.costo), nombre = String(req.body.nombre || '').trim();
  if (nombre && cant > 0 && costo) db.prepare('INSERT INTO product_ingredients (product_id, nombre, cantidad, unidad, costo_unitario_cents) VALUES (?, ?, ?, ?, ?)')
    .run(p.id, nombre.slice(0, 80), cant, String(req.body.unidad || '').trim().slice(0, 12), costo);
  res.redirect('/costos/productos/' + p.id);
});
router.post('/ingredientes/:id/borrar', (req, res) => {
  const i = db.prepare('SELECT pi.product_id FROM product_ingredients pi JOIN products p ON p.id = pi.product_id WHERE pi.id = ? AND p.user_id = ?').get(req.params.id, res.locals.user.id);
  if (i) db.prepare('DELETE FROM product_ingredients WHERE id = ?').run(req.params.id);
  res.redirect(i ? '/costos/productos/' + i.product_id : '/costos');
});

router.get('/fijos', (req, res) => res.render('costos/fijos', { titulo: 'Costos fijos', lista: db.prepare('SELECT * FROM fixed_costs WHERE user_id = ? ORDER BY nombre').all(res.locals.user.id), total: fijosTotal(res.locals.user.id) }));
router.post('/fijos', (req, res) => {
  const monto = parseMonto(req.body.monto), nombre = String(req.body.nombre || '').trim();
  if (nombre && monto) db.prepare('INSERT INTO fixed_costs (user_id, nombre, monto_mensual_cents) VALUES (?, ?, ?)').run(res.locals.user.id, nombre.slice(0, 80), monto);
  res.redirect('/costos/fijos');
});
router.post('/fijos/:id/borrar', (req, res) => {
  db.prepare('DELETE FROM fixed_costs WHERE id = ? AND user_id = ?').run(req.params.id, res.locals.user.id);
  res.redirect('/costos/fijos');
});

router.get('/precios', (req, res) => res.render('costos/precios', { titulo: 'Impuestos y margen', aj: ajustes(res.locals.user.id), error: null }));
router.post('/precios', (req, res) => {
  const v = ['margen', 'iva', 'iibb', 'comision'].map((k) => dec(req.body[k] || '0'));
  if (v.some((n) => !(n >= 0 && n < 100)) || v[0] + v[2] + v[3] >= 100)
    return res.status(400).render('costos/precios', { titulo: 'Impuestos y margen', aj: { margen_pct: v[0], iva_pct: v[1], iibb_pct: v[2], comision_pct: v[3] }, error: 'Revisá los porcentajes: margen, Ingresos Brutos y comisión no pueden sumar 100% o más.' });
  db.prepare(`INSERT INTO pricing_settings (user_id, margen_pct, iva_pct, iibb_pct, comision_pct) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET margen_pct = excluded.margen_pct, iva_pct = excluded.iva_pct, iibb_pct = excluded.iibb_pct, comision_pct = excluded.comision_pct`).run(res.locals.user.id, ...v);
  res.redirect('/costos');
});
router.get('/graficos', (req, res) => {
  const uid = res.locals.user.id, aj = ajustes(uid), ft = fijosTotal(uid), ut = unidades(uid);
  const ings = db.prepare('SELECT pi.* FROM product_ingredients pi JOIN products p ON p.id = pi.product_id WHERE p.user_id = ?').all(uid);
  const lista = db.prepare('SELECT * FROM products WHERE user_id = ? ORDER BY nombre').all(uid)
    .map((p) => ({ p, r: calcular(p, ings.filter((i) => i.product_id === p.id), aj, ft, ut) })).filter((x) => x.r.precio != null);
  const top = lista.slice(0, 8);
  const mejor = [...lista].sort((a, b) => b.r.ganancia - a.r.ganancia)[0];
  const aporte = ut > 0 ? [...lista].sort((a, b) => b.r.ganancia * b.p.ventas_mes - a.r.ganancia * a.p.ventas_mes)[0] : null;
  res.render('costos/graficos', { titulo: 'Gráficos', nota1: mejor ? `${mejor.p.nombre} es el producto que más ganancia te deja por unidad: ${charts.peso(Math.round(mejor.r.ganancia))}.` : null,
    nota2: aporte && aporte.r.ganancia * aporte.p.ventas_mes > 0 ? `${aporte.p.nombre} es el que más aporta a tu ganancia mensual, por lo que vendés.` : null,
    precios: charts.barras({ id: 'precios', titulo: 'De cada precio, cuánto es costo y cuánto ganancia', apilado: true, etiquetas: top.map((x) => x.p.nombre),
      series: [{ nombre: 'Costo', color: '#5848CF', valores: top.map((x) => Math.round(x.r.costo)) }, { nombre: 'Ganancia', color: '#20B486', valores: top.map((x) => Math.max(0, Math.round(x.r.ganancia))) }] }),
    fijos: charts.donut({ id: 'fijos', titulo: 'Costos fijos por mes', centro: { t: 'por mes' },
      partes: charts.agrupar(db.prepare('SELECT nombre, monto_mensual_cents v FROM fixed_costs WHERE user_id = ?').all(uid).map((f) => ({ nombre: f.nombre, valor: f.v }))) }) });
});
module.exports = router;
