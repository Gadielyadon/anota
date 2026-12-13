// Todo en centavos enteros. La última cuota ajusta el capital para cerrar el saldo en cero.
function addMonths(iso, k) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + k, 1));
  const dias = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, dias));
  return t.toISOString().slice(0, 10);
}
// sistema: 'frances' (cuota fija) | 'aleman' (capital fijo) | 'directo' (interés simple sobre capital original)
function cronograma({ capital, tna, plazo, sistema, inicio, ivaPct = 0 }) {
  const i = tna / 100 / 12;
  const cuotaFija = i === 0 ? capital / plazo : (capital * i) / (1 - Math.pow(1 + i, -plazo));
  let saldo = capital;
  const filas = [];
  for (let k = 1; k <= plazo; k++) {
    const interes = Math.round((sistema === 'directo' ? capital : saldo) * i);
    let cap = sistema === 'frances' ? Math.round(cuotaFija) - interes : Math.round(capital / plazo);
    if (k === plazo) cap = saldo;
    saldo -= cap;
    const iva = Math.round((interes * ivaPct) / 100);
    filas.push({ numero: k, vence: addMonths(inicio, k), capital: cap, interes, iva, total: cap + interes + iva });
  }
  return filas;
}
module.exports = { cronograma, addMonths };
