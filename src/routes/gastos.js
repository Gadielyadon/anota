const router = require('express').Router();
const db = require('../db');
const compromisos = require('../services/compromisos');
const charts = require('../services/charts');
const { metasDe } = require('../services/resumen');
const { GASTO, INGRESO, ICONOS_META, color: colorCat } = require('../lib/categorias');
const { addMonths } = require('../services/loanCalculator');
const { parseMonto, hoy, fecha, montoInput, normCat } = require('../lib/util');

router.use((req, res, next) => (res.locals.user ? next() : res.redirect('/login')));
router.use((req, res, next) => { res.locals.fecha = fecha; res.locals.seccion = req.path.startsWith('/metas') ? 'metas' : req.path.startsWith('/graficos') ? 'graficos' : req.path.startsWith('/prestamos') ? 'prestamos' : req.path.startsWith('/pagos') ? 'pagos' : 'movimientos'; next(); });

const MES = `strftime('%Y-%m', %s) = strftime('%Y-%m', 'now', 'localtime')`;

const CAT = `COALESCE(categoria, CASE WHEN origen LIKE 'loan:%' THEN 'Préstamos' WHEN origen LIKE 'plan:%' THEN 'Compras en cuotas' WHEN origen LIKE 'fijo:%' THEN 'Gastos fijos' ELSE 'Sin categoría' END)`;
const sugerencias = (uid) => [...new Set([...db.prepare('SELECT DISTINCT categoria c FROM transactions WHERE user_id = ? AND categoria IS NOT NULL ORDER BY c').all(uid).map((x) => x.c),
  'Comida', 'Transporte', 'Servicios', 'Salud', 'Educación', 'Hogar', 'Ocio', 'Ropa'])];
const mesMov = (m, k) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + k, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
const mesTxt = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }); };

router.get('/', (req, res) => {
  const uid = res.locals.user.id, actual = hoy().slice(0, 7);
  const mes = /^\d{4}-\d{2}$/.test(req.query.mes || '') ? req.query.mes : actual;
  const tot = (tipo) => db.prepare('SELECT COALESCE(SUM(monto_cents),0) t FROM transactions WHERE user_id = ? AND tipo = ? AND substr(fecha,1,7) = ?').get(uid, tipo, mes).t;
  const esActual = mes === actual;
  const movs = db.prepare(`SELECT *, ${CAT} cat FROM transactions WHERE user_id = ? AND substr(fecha,1,7) = ? ORDER BY fecha DESC, id DESC LIMIT 100`).all(uid, mes);
  const cats = db.prepare(`SELECT ${CAT} cat, SUM(monto_cents) t FROM transactions WHERE user_id = ? AND tipo = 'gasto' AND substr(fecha,1,7) = ? GROUP BY cat ORDER BY t DESC`).all(uid, mes);
  res.render('gastos/movimientos', { titulo: 'Mis gastos', ingresos: tot('ingreso'), gastos: tot('gasto'), esActual, cats, movs, hoy: hoy(),
    donut: charts.donut({ id: 'cats', titulo: 'Gastos por categoría', partes: charts.agrupar(cats.map((c) => ({ nombre: c.cat, valor: c.t }))).map((p) => ({ ...p, color: colorCat(p.nombre) })), centro: { t: 'gastado' } }),
    cuotas: esActual ? compromisos(db, uid, hoy()).totalPendiente : 0, mes, mesTxt: mesTxt(mes), prev: mesMov(mes, -1), next: esActual ? null : mesMov(mes, 1), sug: sugerencias(uid) });
});

const leerMov = (req) => ({ monto: parseMonto(req.body.monto), tipo: req.body.tipo === 'ingreso' ? 'ingreso' : 'gasto',
  f: /^\d{4}-\d{2}-\d{2}$/.test(req.body.fecha) ? req.body.fecha : hoy(), desc: String(req.body.descripcion || '').trim().slice(0, 120),
  cat: normCat(db, req.res.locals.user.id, req.body.categoria) });

router.post('/movimientos', (req, res) => {
  const uid = res.locals.user.id, b = req.body, monto = parseMonto(b.monto), home = ['inicio', 'nuevo', 'voz'].includes(b.volver), irNuevo = b.volver === 'nuevo';
  const f = /^\d{4}-\d{2}-\d{2}$/.test(b.fecha) ? b.fecha : hoy();
  if (!monto) return res.redirect(irNuevo ? '/nuevo' : home ? '/' : '/gastos');
  const destino = b.volver === 'voz' ? '/?guardado=1' : irNuevo ? '/nuevo?ok=1&tipo=' + (['ingreso', 'ahorro'].includes(b.tipo) ? b.tipo : 'gasto') : home ? '/' : '/gastos?mes=' + f.slice(0, 7), desc = String(b.descripcion || '').trim().slice(0, 120);
  if (b.tipo === 'ahorro') {
    const meta = db.prepare('SELECT id FROM goals WHERE id = ? AND user_id = ?').get(parseInt(b.meta, 10) || 0, uid);
    db.prepare('INSERT INTO goal_deposits (user_id, goal_id, monto_cents, fecha, nota) VALUES (?, ?, ?, ?, ?)').run(uid, meta ? meta.id : null, monto, f, desc);
    return res.redirect(destino);
  }
  const tipo = b.tipo === 'ingreso' ? 'ingreso' : 'gasto';
  let cat = normCat(db, uid, b.otra) || normCat(db, uid, b.categoria);
  if (home && !b.otra && !(tipo === 'ingreso' ? INGRESO : GASTO).some((c) => c[0] === cat)) cat = null;
  if (home && !cat) cat = tipo === 'ingreso' ? 'Otros ingresos' : 'Otros';
  db.prepare('INSERT INTO transactions (user_id, tipo, monto_cents, fecha, descripcion, categoria) VALUES (?, ?, ?, ?, ?, ?)').run(uid, tipo, monto, f, desc, cat);
  if (tipo === 'gasto' && cat) avisarPresupuesto(req, res, cat, f.slice(0, 7));
  res.redirect(destino);
});
router.get('/movimientos/:id/editar', (req, res, next) => {
  const m = db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ? AND origen IS NULL').get(req.params.id, res.locals.user.id);
  if (!m) return next();
  res.render('gastos/movimiento_editar', { titulo: 'Editar movimiento', m, valor: montoInput(m.monto_cents), sug: sugerencias(res.locals.user.id) });
});
router.post('/movimientos/:id', (req, res) => {
  const m = leerMov(req);
  if (m.monto) db.prepare('UPDATE transactions SET tipo = ?, monto_cents = ?, fecha = ?, descripcion = ?, categoria = ? WHERE id = ? AND user_id = ? AND origen IS NULL')
    .run(m.tipo, m.monto, m.f, m.desc, m.tipo === 'gasto' ? m.cat : null, req.params.id, res.locals.user.id);
  res.redirect('/gastos?mes=' + m.f.slice(0, 7));
});
router.post('/movimientos/:id/borrar', (req, res) => {
  db.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?').run(req.params.id, res.locals.user.id);
  res.redirect(req.get('Referer') || '/gastos');
});

router.get('/prestamos', (req, res) => {
  const lista = db.prepare(`SELECT l.*, (SELECT COUNT(*) FROM loan_installments WHERE loan_id = l.id AND pagada = 1) pagas,
    (SELECT MIN(vence) FROM loan_installments WHERE loan_id = l.id AND pagada = 0) proxima,
    (SELECT total_cents FROM loan_installments WHERE loan_id = l.id AND pagada = 0 ORDER BY numero LIMIT 1) proxima_cents
    FROM loans l WHERE l.user_id = ? ORDER BY l.id DESC`).all(res.locals.user.id);
  res.render('gastos/prestamos', { titulo: 'Préstamos', lista });
});
router.get('/prestamos/nuevo', (req, res) => res.render('gastos/prestamo_nuevo', { titulo: 'Nuevo préstamo', f: { pagas: '0', inicio: hoy() } }));
router.post('/prestamos', (req, res) => {
  const b = req.body, f = { ...b };
  const cuota = parseMonto(b.cuota), plazo = parseInt(b.plazo, 10), pagas = Math.max(0, parseInt(b.pagas || '0', 10) || 0);
  const fail = (error) => res.status(400).render('gastos/prestamo_nuevo', { titulo: 'Nuevo préstamo', f, error });
  if (!String(b.nombre || '').trim()) return fail('Ponele un nombre al préstamo.');
  if (!cuota) return fail('Escribí el valor de la cuota.');
  if (!(plazo >= 1 && plazo <= 360)) return fail('La cantidad de cuotas va de 1 a 360.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.inicio)) return fail('Elegí la fecha de la primera cuota.');
  if (pagas > plazo) return fail('Las cuotas pagas no pueden superar la cantidad de cuotas.');
  const id = db.transaction(() => {
    const { lastInsertRowid } = db.prepare('INSERT INTO loans (user_id, nombre, capital_cents, tna, plazo_meses, sistema, fecha_inicio) VALUES (?, ?, ?, 0, ?, ?, ?)')
      .run(res.locals.user.id, b.nombre.trim().slice(0, 80), cuota * plazo, plazo, 'directo', b.inicio);
    const ins = db.prepare('INSERT INTO loan_installments (loan_id, numero, vence, capital_cents, interes_cents, iva_cents, total_cents, pagada, fecha_pago) VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?)');
    for (let k = 1; k <= plazo; k++) { const v = addMonths(b.inicio, k - 1); ins.run(lastInsertRowid, k, v, cuota, cuota, k <= pagas ? 1 : 0, k <= pagas ? v : null); }
    return lastInsertRowid;
  })();
  res.redirect('/gastos/prestamos/' + id);
});
router.get('/prestamos/:id', (req, res, next) => {
  const loan = db.prepare('SELECT * FROM loans WHERE id = ? AND user_id = ?').get(req.params.id, res.locals.user.id);
  if (!loan) return next();
  const cuotas = db.prepare('SELECT * FROM loan_installments WHERE loan_id = ? ORDER BY numero').all(loan.id);
  const sum = (k, f = () => true) => cuotas.filter(f).reduce((a, c) => a + c[k], 0);
  res.render('gastos/prestamo', { titulo: loan.nombre, loan, cuotas, totalPagar: sum('total_cents'), totalInteres: sum('interes_cents') + sum('iva_cents'),
    restante: sum('total_cents', (c) => !c.pagada), pagas: cuotas.filter((c) => c.pagada).length, hoy: hoy() });
});
router.post('/cuotas/:id/pagar', (req, res) => {
  const c = db.prepare('SELECT li.*, l.nombre, l.plazo_meses FROM loan_installments li JOIN loans l ON l.id = li.loan_id WHERE li.id = ? AND l.user_id = ?').get(req.params.id, res.locals.user.id);
  if (!c) return res.redirect('/gastos/prestamos');
  const origen = 'loan:' + c.id;
  db.transaction(() => {
    db.prepare('UPDATE loan_installments SET pagada = ?, fecha_pago = ? WHERE id = ?').run(c.pagada ? 0 : 1, c.pagada ? null : hoy(), c.id);
    if (c.pagada) db.prepare('DELETE FROM transactions WHERE user_id = ? AND origen = ?').run(res.locals.user.id, origen);
    else db.prepare('INSERT INTO transactions (user_id, tipo, monto_cents, fecha, descripcion, origen) VALUES (?, ?, ?, ?, ?, ?)')
      .run(res.locals.user.id, 'gasto', c.total_cents, hoy(), `${c.nombre} · cuota ${c.numero}/${c.plazo_meses}`, origen);
  })();
  res.redirect(req.body.volver === 'pagos' ? '/gastos/pagos' : '/gastos/prestamos/' + c.loan_id);
});
router.post('/prestamos/:id/borrar', (req, res) => {
  db.prepare('DELETE FROM loans WHERE id = ? AND user_id = ?').run(req.params.id, res.locals.user.id);
  res.redirect('/gastos/prestamos');
});

// ---- Pagos del mes, compras en cuotas y gastos fijos ----
const ERR = { plan: 'Revisá los datos de la compra en cuotas.', fijo: 'Revisá los datos del gasto fijo.' };
const pagoTx = (uid, origen, desc, monto) => db.prepare('INSERT INTO transactions (user_id, tipo, monto_cents, fecha, descripcion, origen) VALUES (?, ?, ?, ?, ?, ?)').run(uid, 'gasto', monto, hoy(), desc, origen);
const delTx = (uid, origen) => db.prepare('DELETE FROM transactions WHERE user_id = ? AND origen = ?').run(uid, origen);

router.get('/pagos', (req, res) => {
  const uid = res.locals.user.id;
  res.render('gastos/pagos', { titulo: 'Pagos del mes', c: compromisos(db, uid, hoy()), error: ERR[req.query.error],
    planes: db.prepare('SELECT * FROM installment_plans WHERE user_id = ? ORDER BY id DESC').all(uid),
    fijos: db.prepare('SELECT * FROM recurring_expenses WHERE user_id = ? ORDER BY dia_mes').all(uid), hoy: hoy() });
});
router.post('/planes', (req, res) => {
  const b = req.body, total = parseMonto(b.total), cuotas = parseInt(b.cuotas, 10), pagas = parseInt(b.pagas || '0', 10) || 0;
  const cuota = b.cuota ? parseMonto(b.cuota) : total && cuotas ? Math.round(total / cuotas) : null;
  if (!String(b.nombre || '').trim() || !total || !(cuotas >= 1 && cuotas <= 120) || !cuota || !/^\d{4}-\d{2}-\d{2}$/.test(b.primera) || pagas < 0 || pagas > cuotas)
    return res.redirect('/gastos/pagos?error=plan');
  db.prepare('INSERT INTO installment_plans (user_id, nombre, total_cents, cuotas, cuota_cents, primera_cuota, cuotas_pagas) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(res.locals.user.id, b.nombre.trim().slice(0, 80), total, cuotas, cuota, b.primera, pagas);
  res.redirect('/gastos/pagos');
});
router.post('/planes/:id/pagar', (req, res) => {
  const p = db.prepare('SELECT * FROM installment_plans WHERE id = ? AND user_id = ?').get(req.params.id, res.locals.user.id);
  if (p && p.cuotas_pagas < p.cuotas) db.transaction(() => {
    const n = p.cuotas_pagas + 1;
    db.prepare('UPDATE installment_plans SET cuotas_pagas = ? WHERE id = ?').run(n, p.id);
    pagoTx(p.user_id, `plan:${p.id}:${n}`, `${p.nombre} · cuota ${n}/${p.cuotas}`, p.cuota_cents);
  })();
  res.redirect('/gastos/pagos');
});
router.post('/planes/:id/deshacer', (req, res) => {
  const p = db.prepare('SELECT * FROM installment_plans WHERE id = ? AND user_id = ?').get(req.params.id, res.locals.user.id);
  if (p && p.cuotas_pagas > 0) db.transaction(() => {
    delTx(p.user_id, `plan:${p.id}:${p.cuotas_pagas}`);
    db.prepare('UPDATE installment_plans SET cuotas_pagas = ? WHERE id = ?').run(p.cuotas_pagas - 1, p.id);
  })();
  res.redirect('/gastos/pagos');
});
router.post('/planes/:id/borrar', (req, res) => {
  db.prepare('DELETE FROM installment_plans WHERE id = ? AND user_id = ?').run(req.params.id, res.locals.user.id);
  res.redirect('/gastos/pagos');
});
router.post('/fijos', (req, res) => {
  const monto = parseMonto(req.body.monto), dia = parseInt(req.body.dia, 10), nombre = String(req.body.nombre || '').trim();
  if (!nombre || !monto || !(dia >= 1 && dia <= 31)) return res.redirect('/gastos/pagos?error=fijo');
  db.prepare('INSERT INTO recurring_expenses (user_id, nombre, monto_cents, dia_mes) VALUES (?, ?, ?, ?)').run(res.locals.user.id, nombre.slice(0, 80), monto, dia);
  res.redirect('/gastos/pagos');
});
router.post('/fijos/:id/pagar', (req, res) => {
  const r = db.prepare('SELECT * FROM recurring_expenses WHERE id = ? AND user_id = ?').get(req.params.id, res.locals.user.id);
  if (r) {
    const origen = `fijo:${r.id}:${hoy().slice(0, 7)}`;
    if (db.prepare('SELECT 1 FROM transactions WHERE user_id = ? AND origen = ?').get(r.user_id, origen)) delTx(r.user_id, origen);
    else pagoTx(r.user_id, origen, r.nombre, r.monto_cents);
  }
  res.redirect('/gastos/pagos');
});
router.post('/fijos/:id/borrar', (req, res) => {
  db.prepare('DELETE FROM recurring_expenses WHERE id = ? AND user_id = ?').run(req.params.id, res.locals.user.id);
  res.redirect('/gastos/pagos');
});
router.get('/fijos/:id/editar', (req, res, next) => {
  const f = db.prepare('SELECT * FROM recurring_expenses WHERE id = ? AND user_id = ?').get(req.params.id, res.locals.user.id);
  if (!f) return next();
  res.render('gastos/fijo_editar', { titulo: 'Editar gasto fijo', f, valor: montoInput(f.monto_cents) });
});
router.post('/fijos/:id', (req, res) => {
  const monto = parseMonto(req.body.monto), dia = parseInt(req.body.dia, 10), nombre = String(req.body.nombre || '').trim();
  if (nombre && monto && dia >= 1 && dia <= 31)
    db.prepare('UPDATE recurring_expenses SET nombre = ?, monto_cents = ?, dia_mes = ? WHERE id = ? AND user_id = ?').run(nombre.slice(0, 80), monto, dia, req.params.id, res.locals.user.id);
  res.redirect('/gastos/pagos');
});
const lbl = (m) => { const [y, mo] = m.split('-').map(Number); const t = new Date(y, mo - 1, 1).toLocaleDateString('es-AR', { month: 'short' }).replace('.', ''); return t.charAt(0).toUpperCase() + t.slice(1); };
router.get('/graficos', (req, res) => {
  const uid = res.locals.user.id, actual = hoy().slice(0, 7);
  const pasados = [-5, -4, -3, -2, -1, 0].map((k) => mesMov(actual, k)), futuros = [0, 1, 2, 3, 4, 5].map((k) => mesMov(actual, k));
  const rows = db.prepare('SELECT substr(fecha,1,7) m, tipo, SUM(monto_cents) t FROM transactions WHERE user_id = ? AND substr(fecha,1,7) >= ? GROUP BY m, tipo').all(uid, pasados[0]);
  const val = (m, tipo) => (rows.find((r) => r.m === m && r.tipo === tipo) || { t: 0 }).t;
  const ing = pasados.map((m) => val(m, 'ingreso')), gas = pasados.map((m) => val(m, 'gasto'));
  let nota1 = null;
  if (gas[4] > 0 && gas[5] > 0) { const p = Math.round(((gas[5] - gas[4]) / gas[4]) * 100); nota1 = p === 0 ? 'Este mes gastaste lo mismo que el mes pasado.' : `Este mes gastaste un ${Math.abs(p)}% ${p > 0 ? 'más' : 'menos'} que el mes pasado.`; }
  const pres = futuros.map(() => 0), comp = futuros.map(() => 0), fij = futuros.map(() => 0);
  db.prepare("SELECT substr(li.vence,1,7) m, SUM(li.total_cents) t FROM loan_installments li JOIN loans l ON l.id = li.loan_id WHERE l.user_id = ? AND li.pagada = 0 AND substr(li.vence,1,7) BETWEEN ? AND ? GROUP BY m").all(uid, futuros[0], futuros[5]).forEach((r) => { pres[futuros.indexOf(r.m)] += r.t; });
  db.prepare('SELECT * FROM installment_plans WHERE user_id = ?').all(uid).forEach((p) => {
    for (let n = p.cuotas_pagas + 1; n <= p.cuotas; n++) { const i = futuros.indexOf(addMonths(p.primera_cuota, n - 1).slice(0, 7)); if (i >= 0) comp[i] += p.cuota_cents; }
  });
  const fijoMes = db.prepare('SELECT COALESCE(SUM(monto_cents),0) t FROM recurring_expenses WHERE user_id = ? AND activo = 1').get(uid).t;
  futuros.forEach((_, i) => { fij[i] = fijoMes; });
  const totales = futuros.map((_, i) => pres[i] + comp[i] + fij[i]), mayor = Math.max(...totales);
  const nota2 = mayor > 0 ? `El mes más pesado va a ser ${lbl(futuros[totales.indexOf(mayor)]).toLowerCase()}, con ${charts.peso(mayor)} de pagos comprometidos.` : null;
  res.render('gastos/graficos', { titulo: 'Gráficos', nota1, nota2,
    evol: charts.linea({ id: 'evol', titulo: 'Ingresos y gastos de los últimos 6 meses', etiquetas: pasados.map(lbl), series: [{ nombre: 'Ingresos', color: '#12C39A', valores: ing }, { nombre: 'Gastos', color: '#FF5C7A', valores: gas }] }),
    futuro: charts.barras({ id: 'fut', titulo: 'Pagos comprometidos por mes', apilado: true, etiquetas: futuros.map(lbl), series: [{ nombre: 'Préstamos', color: '#6D5DFC', valores: pres }, { nombre: 'Compras en cuotas', color: '#B15CFF', valores: comp }, { nombre: 'Gastos fijos', color: '#FFB020', valores: fij }] }) });
});
router.get('/metas', (req, res) => {
  const uid = res.locals.user.id;
  res.render('gastos/metas', { titulo: 'Metas de ahorro', metas: metasDe(db, uid, hoy().slice(0, 7)), iconosMeta: ICONOS_META,
    libre: db.prepare('SELECT COALESCE(SUM(monto_cents),0) t FROM goal_deposits WHERE user_id = ? AND goal_id IS NULL').get(uid).t });
});
router.post('/metas', (req, res) => {
  const monto = parseMonto(req.body.meta), nombre = String(req.body.nombre || '').trim();
  const fo = /^\d{4}-\d{2}$/.test(req.body.fecha || '') ? req.body.fecha + '-01' : null;
  if (nombre && monto) db.prepare('INSERT INTO goals (user_id, nombre, emoji, meta_cents, fecha_objetivo) VALUES (?, ?, ?, ?, ?)')
    .run(res.locals.user.id, nombre.slice(0, 60), ICONOS_META.some((m) => m[0] === req.body.emoji) ? req.body.emoji : 'meta', monto, fo);
  res.redirect('/gastos/metas');
});
router.post('/metas/:id/borrar', (req, res) => {
  db.prepare('DELETE FROM goals WHERE id = ? AND user_id = ?').run(req.params.id, res.locals.user.id);
  res.redirect('/gastos/metas');
});
// ---------- Presupuestos ----------
const presupuestos = require('../services/presupuestos');
function avisarPresupuesto(req, res, cat, mes) {
  const a = presupuestos.revisar(db, res.locals.user.id, cat, mes, res.locals.money);
  if (!a) return;
  req.session.flash = { tipo: a.nivel >= 100 ? 'err' : 'warn', titulo: a.titulo, texto: a.texto };
  const notifier = require('../services/notifier');
  if (notifier.activo) db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(res.locals.user.id)
    .forEach((s) => notifier.enviar(s, { titulo: a.titulo, cuerpo: a.texto, url: '/gastos/presupuestos', tag: 'pres-' + cat }).catch(() => {}));
}
router.get('/presupuestos', (req, res) => {
  const mes = hoy().slice(0, 7), lista = presupuestos.lista(db, res.locals.user.id, mes, hoy());
  const usadas = new Set(lista.map((p) => p.cat));
  res.render('gastos/presupuestos', { titulo: 'Presupuestos', seccion: 'presupuestos', lista, mesTxt: new Date(mes + '-15T12:00:00Z').toLocaleDateString('es-AR', { month: 'long', timeZone: 'UTC' }), libres: GASTO.filter((c) => !usadas.has(c[0])), GASTO,
    total: lista.reduce((a, p) => a + p.tope, 0), gastadoTotal: lista.reduce((a, p) => a + p.gastado, 0), editar: req.query.editar || '' });
});
router.post('/presupuestos', (req, res) => {
  const uid = res.locals.user.id, cat = String(req.body.categoria || ''), monto = parseMonto(req.body.monto);
  if (GASTO.some((c) => c[0] === cat) && monto) {
    db.prepare('INSERT INTO presupuestos (user_id, categoria, monto_cents) VALUES (?, ?, ?) ON CONFLICT(user_id, categoria) DO UPDATE SET monto_cents = excluded.monto_cents').run(uid, cat, monto);
    // Con un tope nuevo, las alertas de este mes vuelven a empezar.
    db.prepare('DELETE FROM presupuesto_alertas WHERE user_id = ? AND categoria = ? AND mes = ?').run(uid, cat, hoy().slice(0, 7));
    req.session.flash = { tipo: 'ok', titulo: 'Presupuesto guardado', texto: `Te avisamos cuando llegues al 80% de ${cat}.` };
  }
  res.redirect('/gastos/presupuestos');
});
router.post('/presupuestos/borrar', (req, res) => {
  db.prepare('DELETE FROM presupuestos WHERE user_id = ? AND categoria = ?').run(res.locals.user.id, String(req.body.categoria || ''));
  res.redirect('/gastos/presupuestos');
});
module.exports = router;
