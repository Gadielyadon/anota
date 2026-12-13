const compromisos = require('./compromisos');
const charts = require('./charts');
const { emoji, color: colorCat } = require('../lib/categorias');
const CAT = `COALESCE(categoria, CASE WHEN origen LIKE 'loan:%' THEN 'Préstamos' WHEN origen LIKE 'plan:%' THEN 'Compras en cuotas' WHEN origen LIKE 'fijo:%' THEN 'Gastos fijos' ELSE 'Sin categoría' END)`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const lbl = (m) => { const [y, mo] = m.split('-').map(Number); return cap(new Date(y, mo - 1, 1).toLocaleDateString('es-AR', { month: 'short' }).replace('.', '')); };

function metasDe(db, uid, mes) {
  return db.prepare('SELECT g.*, COALESCE((SELECT SUM(monto_cents) FROM goal_deposits WHERE goal_id = g.id), 0) ahorrado FROM goals g WHERE g.user_id = ? ORDER BY g.id').all(uid).map((g) => {
    const falta = Math.max(0, g.meta_cents - g.ahorrado);
    let porMes = null, hasta = null;
    if (g.fecha_objetivo && falta > 0) {
      const [y1, m1] = mes.split('-').map(Number), [y2, m2] = g.fecha_objetivo.slice(0, 7).split('-').map(Number);
      porMes = Math.ceil(falta / Math.max(1, (y2 - y1) * 12 + (m2 - m1)));
      hasta = lbl(g.fecha_objetivo.slice(0, 7)) + ' ' + y2;
    }
    return { ...g, pct: Math.min(100, Math.round((g.ahorrado * 100) / g.meta_cents)), falta, porMes, hasta };
  });
}

function gastosInicio(db, uid, hoy) {
  const mes = hoy.slice(0, 7), c = compromisos(db, uid, hoy);
  const suma = (tipo) => db.prepare('SELECT COALESCE(SUM(monto_cents),0) t FROM transactions WHERE user_id = ? AND tipo = ? AND substr(fecha,1,7) = ?').get(uid, tipo, mes).t;
  const ingresos = suma('ingreso'), gastos = suma('gasto');
  const ahorroMes = db.prepare('SELECT COALESCE(SUM(monto_cents),0) t FROM goal_deposits WHERE user_id = ? AND substr(fecha,1,7) = ?').get(uid, mes).t;
  const ahorroTotal = db.prepare('SELECT COALESCE(SUM(monto_cents),0) t FROM goal_deposits WHERE user_id = ?').get(uid).t;
  const usado = ingresos > 0 ? Math.min(100, Math.round(((gastos + ahorroMes) * 100) / ingresos)) : gastos > 0 ? 100 : 0;
  const chips = [];
  if (!ingresos && !gastos) chips.push('Arrancaste el mes de cero');
  else if (ingresos > 0) chips.push(`Ya usaste el ${Math.round(((gastos + ahorroMes) * 100) / ingresos)}% de lo que entró`);
  if (c.totalPendiente > 0) chips.push(`Te faltan pagar ${charts.peso(c.totalPendiente)} este mes`);
  const cats = db.prepare(`SELECT ${CAT} cat, SUM(monto_cents) t FROM transactions WHERE user_id = ? AND tipo = 'gasto' AND substr(fecha,1,7) = ? GROUP BY cat ORDER BY t DESC LIMIT 8`).all(uid, mes)
    .map((r, i) => ({ cat: r.cat, t: r.t, emoji: emoji(r.cat), pct: gastos ? Math.round((r.t * 100) / gastos) : 0, color: colorCat(r.cat) }));
  const recientes = db.prepare(`SELECT *, ${CAT} cat FROM transactions WHERE user_id = ? ORDER BY fecha DESC, id DESC LIMIT 6`).all(uid).map((m) => ({ ...m, emoji: emoji(m.cat) }));
  const [y, mo] = mes.split('-').map(Number);
  return { mesTxt: cap(new Date(y, mo - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })), ingresos, gastos, ahorroMes, ahorroTotal, usado, chips,
    pendiente: c.totalPendiente, n: c.pendientes, disponible: ingresos - gastos - ahorroMes - c.totalPendiente, cats, recientes, metas: metasDe(db, uid, mes),
    proximos: c.items.filter((i) => !i.pagado).slice(0, 5).map((i) => ({ ...i, dia: i.vence.slice(8), mes: lbl(i.vence.slice(0, 7)).toLowerCase(), atrasado: i.vence < hoy })) };
}

module.exports = { gastosInicio, metasDe, lbl };
