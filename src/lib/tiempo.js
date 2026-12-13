// Fechas y horas en la zona de Argentina (UTC-3, sin horario de verano), sin depender de la zona del servidor.
const TZ = 'America/Argentina/Buenos_Aires';
const OFFSET = '-03:00';
const pad = (n) => String(n).padStart(2, '0');
// 'AAAA-MM-DDTHH:MM' de ahora, en hora argentina.
function ahoraLocal(ms = Date.now()) {
  const d = new Date(ms - 3 * 3600000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
const epoch = (local) => Date.parse(local + ':00' + OFFSET);
const sumarMin = (local, min) => ahoraLocal(epoch(local) + min * 60000);
function sumarMeses(local, n) {
  const [f, h] = local.split('T'), [y, m, d] = f.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1)), ult = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(Math.min(d, ult))}T${h}`;
}
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const diaSemana = (fecha) => DIAS[new Date(fecha + 'T12:00:00Z').getUTCDay()];
const difDias = (a, b) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 86400000);
// "Hoy", "Mañana", "Ayer", "Lunes 17 de diciembre"
function fechaLarga(fecha, hoy = ahoraLocal().slice(0, 10)) {
  const d = difDias(fecha, hoy);
  if (d === 0) return 'Hoy';
  if (d === 1) return 'Mañana';
  if (d === -1) return 'Ayer';
  const [y, m, dd] = fecha.split('-').map(Number), t = diaSemana(fecha);
  return `${t.charAt(0).toUpperCase() + t.slice(1)} ${dd} de ${MESES[m - 1]}${y !== Number(hoy.slice(0, 4)) ? ' de ' + y : ''}`;
}
module.exports = { TZ, ahoraLocal, epoch, sumarMin, sumarMeses, fechaLarga, diaSemana, difDias, DIAS, MESES, pad };
