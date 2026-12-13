// Agenda: próximas ocurrencias de cada recordatorio y textos de los avisos.
const { ahoraLocal, epoch, sumarMin, sumarMeses, fechaLarga } = require('../lib/tiempo');

const OPCIONES_AVISO = [[0, 'A la hora'], [15, '15 minutos antes'], [30, '30 minutos antes'], [60, '1 hora antes'], [120, '2 horas antes'], [180, '3 horas antes'], [1440, '1 día antes'], [2880, '2 días antes']];
const REPETIR = [['no', 'No se repite'], ['diario', 'Todos los días'], ['semanal', 'Todas las semanas'], ['mensual', 'Todos los meses']];
const avisosDe = (r) => String(r.avisos || '').split(',').map(Number).filter((n) => Number.isInteger(n) && n >= 0);
const paso = (local, rep) => (rep === 'diario' ? sumarMin(local, 1440) : rep === 'semanal' ? sumarMin(local, 10080) : sumarMeses(local, 1));

// Primera ocurrencia que no terminó antes de "desde" (local). Para los que no se repiten, la propia fecha.
function proxima(r, desde) {
  if (r.repetir === 'no') return r.fecha_hora;
  let f = r.fecha_hora, n = 0;
  if (r.repetir === 'diario' && f < desde) { // salto directo para no iterar años
    const dias = Math.floor((epoch(desde) - epoch(f)) / 86400000);
    if (dias > 0) f = sumarMin(f, dias * 1440);
  }
  if (r.repetir === 'mensual') { while (f < desde && n++ < 2000) f = sumarMeses(r.fecha_hora, n); return f; } // sin correrse en meses cortos
  while (f < desde && n++ < 2000) f = paso(f, r.repetir);
  return f;
}
const siguienteDespues = (r, actual) => (r.repetir === 'mensual' ? proxima(r, sumarMin(actual, 1)) : paso(actual, r.repetir));

function etiquetaAviso(min) {
  const o = OPCIONES_AVISO.find((x) => x[0] === min);
  if (o) return o[1];
  if (min % 1440 === 0) return `${min / 1440} días antes`;
  if (min % 60 === 0) return `${min / 60} horas antes`;
  return `${min} minutos antes`;
}
// Texto del momento de la ocurrencia: "Hoy a las 10:00", "Mañana todo el día".
const cuando = (r, occ, hoy = ahoraLocal().slice(0, 10)) => fechaLarga(occ.slice(0, 10), hoy) + (r.todo_el_dia ? '' : ' a las ' + occ.slice(11, 16));
function faltaTxt(min) {
  if (min <= 0) return 'Es ahora';
  if (min < 60) return `En ${min} minutos`;
  if (min < 1440) { const h = Math.round(min / 60); return h === 1 ? 'En 1 hora' : `En ${h} horas`; }
  const d = Math.round(min / 1440); return d === 1 ? 'Mañana' : `En ${d} días`;
}
function payload(r, occ, minutosFaltan, ms = Date.now()) {
  const c = cuando(r, occ, ahoraLocal(ms).slice(0, 10));
  return { titulo: r.titulo, cuerpo: [minutosFaltan < 1440 ? faltaTxt(minutosFaltan) : null, c, r.lugar].filter(Boolean).join(' · '), url: '/agenda', tag: `rec-${r.id}-${occ}` };
}

// Lista para la pantalla: pendientes con su próxima fecha, ordenados.
function pendientes(db, uid, ahora = ahoraLocal()) {
  const hoy = ahora.slice(0, 10);
  return db.prepare('SELECT * FROM recordatorios WHERE user_id = ? AND hecho = 0').all(uid).map((r) => {
    // Un recordatorio de hoy sigue en la lista todo el día aunque ya haya pasado su hora.
    const occ = proxima(r, r.repetir === 'no' ? ahora : hoy + 'T00:00');
    return { ...r, occ, fecha: occ.slice(0, 10), hora: r.todo_el_dia ? '' : occ.slice(11, 16), atrasado: occ.slice(0, 10) < hoy, paso: occ < ahora, cuandoTxt: cuando(r, occ, hoy) };
  }).sort((a, b) => a.occ.localeCompare(b.occ));
}
module.exports = { OPCIONES_AVISO, REPETIR, avisosDe, proxima, siguienteDespues, etiquetaAviso, payload, pendientes, cuando, faltaTxt };
