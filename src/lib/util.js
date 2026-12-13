// "12.500,50" -> 1250050 (centavos). Devuelve null si no es válido.
exports.parseMonto = (s) => {
  const n = Number(String(s || '').trim().replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
};
exports.hoy = () => require('./tiempo').ahoraLocal().slice(0, 10);
exports.fecha = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
exports.montoInput = (c) => (c / 100).toFixed(2).replace('.', ',');
// Categoría libre: reutiliza la grafía que el usuario ya usó (ignorando mayúsculas) para no duplicar.
exports.normCat = (db, uid, s) => {
  const t = String(s || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!t) return null;
  const ex = db.prepare('SELECT categoria FROM transactions WHERE user_id = ? AND categoria IS NOT NULL AND lower(categoria) = lower(?) LIMIT 1').get(uid, t);
  return ex ? ex.categoria : t.charAt(0).toUpperCase() + t.slice(1);
};
exports.fechaHora = (s) => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString('es-AR', { timeZone: 'America/Argentina/Catamarca', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Nunca');
