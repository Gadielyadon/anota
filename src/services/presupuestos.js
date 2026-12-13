// Presupuestos: cuánto querés gastar como máximo por categoría en el mes, y avisos al 80% y al 100%.
const { ultimoDia } = require('./util-fechas');
const CAT = `COALESCE(categoria, CASE WHEN origen LIKE 'loan:%' THEN 'Préstamos' WHEN origen LIKE 'plan:%' THEN 'Compras en cuotas' WHEN origen LIKE 'fijo:%' THEN 'Gastos fijos' ELSE 'Sin categoría' END)`;
const NIVELES = [80, 100];

function lista(db, uid, mes, hoy) {
  const gastado = Object.fromEntries(db.prepare(`SELECT ${CAT} cat, SUM(monto_cents) t FROM transactions WHERE user_id = ? AND tipo = 'gasto' AND substr(fecha,1,7) = ? GROUP BY cat`).all(uid, mes).map((r) => [r.cat, r.t]));
  const diasRestan = hoy && hoy.slice(0, 7) === mes ? ultimoDia(mes) - Number(hoy.slice(8, 10)) + 1 : null;
  return db.prepare('SELECT categoria, monto_cents FROM presupuestos WHERE user_id = ? ORDER BY categoria').all(uid).map((p) => {
    const g = gastado[p.categoria] || 0, pct = p.monto_cents ? Math.round((g * 100) / p.monto_cents) : 0, queda = p.monto_cents - g;
    return { cat: p.categoria, tope: p.monto_cents, gastado: g, pct, queda, diasRestan, porDia: diasRestan && queda > 0 ? Math.floor(queda / diasRestan) : 0,
      nivel: pct >= 100 ? 'pasado' : pct >= 80 ? 'cerca' : 'ok' };
  }).sort((a, b) => b.pct - a.pct);
}
// Después de guardar un gasto: si se cruzó un nivel nuevo este mes, lo registra y devuelve el mensaje.
function revisar(db, uid, cat, mes, money) {
  const p = lista(db, uid, mes).find((x) => x.cat === cat);
  if (!p) return null;
  const nivel = [...NIVELES].reverse().find((n) => p.pct >= n);
  if (!nivel) return null;
  if (!db.prepare('INSERT OR IGNORE INTO presupuesto_alertas (user_id, categoria, mes, nivel) VALUES (?, ?, ?, ?)').run(uid, cat, mes, nivel).changes) return null;
  if (nivel === 100) return { nivel, titulo: `Te pasaste del presupuesto de ${cat}`, texto: `Llevás ${money(p.gastado)} de ${money(p.tope)} este mes (${p.pct}%).` };
  return { nivel, titulo: `Ya usaste el ${p.pct}% de ${cat}`, texto: `Te quedan ${money(p.queda)} para lo que resta del mes.` };
}
module.exports = { lista, revisar };
