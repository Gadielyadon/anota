// Arma la lista de "qué hay que pagar este mes": cuotas de préstamos, compras en cuotas y gastos fijos.
const { addMonths } = require('./loanCalculator');
module.exports = function compromisos(db, uid, hoy) {
  const mes = hoy.slice(0, 7), fin = mes + '-31', items = [];
  db.prepare(`SELECT li.id, li.numero, li.vence, li.total_cents, li.pagada, l.nombre, l.plazo_meses FROM loan_installments li
    JOIN loans l ON l.id = li.loan_id WHERE l.user_id = ? AND ((li.pagada = 0 AND li.vence <= ?) OR (li.pagada = 1 AND substr(li.vence,1,7) = ?))`)
    .all(uid, fin, mes).forEach((c) => items.push({ tipo: 'Préstamo', nombre: `${c.nombre} · cuota ${c.numero}/${c.plazo_meses}`,
      vence: c.vence, monto: c.total_cents, pagado: !!c.pagada, url: `/gastos/cuotas/${c.id}/pagar` }));
  db.prepare('SELECT * FROM installment_plans WHERE user_id = ?').all(uid).forEach((p) => {
    const due = (n) => addMonths(p.primera_cuota, n - 1);
    if (p.cuotas_pagas < p.cuotas && due(p.cuotas_pagas + 1) <= fin)
      items.push({ tipo: 'Compra en cuotas', nombre: `${p.nombre} · cuota ${p.cuotas_pagas + 1}/${p.cuotas}`, vence: due(p.cuotas_pagas + 1), monto: p.cuota_cents, pagado: false, url: `/gastos/planes/${p.id}/pagar` });
    if (p.cuotas_pagas > 0 && due(p.cuotas_pagas).slice(0, 7) === mes)
      items.push({ tipo: 'Compra en cuotas', nombre: `${p.nombre} · cuota ${p.cuotas_pagas}/${p.cuotas}`, vence: due(p.cuotas_pagas), monto: p.cuota_cents, pagado: true, url: `/gastos/planes/${p.id}/deshacer` });
  });
  const [y, m] = mes.split('-').map(Number);
  db.prepare('SELECT * FROM recurring_expenses WHERE user_id = ? AND activo = 1').all(uid).forEach((r) => {
    const dia = Math.min(r.dia_mes, new Date(y, m, 0).getDate());
    const pagado = !!db.prepare('SELECT 1 FROM transactions WHERE user_id = ? AND origen = ?').get(uid, `fijo:${r.id}:${mes}`);
    items.push({ tipo: 'Gasto fijo', nombre: r.nombre, vence: `${mes}-${String(dia).padStart(2, '0')}`, monto: r.monto_cents, pagado, url: `/gastos/fijos/${r.id}/pagar` });
  });
  items.sort((a, b) => a.vence.localeCompare(b.vence));
  const pend = items.filter((i) => !i.pagado);
  return { items, pendientes: pend.length, totalPendiente: pend.reduce((a, i) => a + i.monto, 0) };
};
