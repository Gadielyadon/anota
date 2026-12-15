const cron = require('node-cron');
const db = require('../db');
const compromisos = require('./compromisos');
const TZ = 'America/Argentina/Buenos_Aires';
const rec = require('./recordatorios');
const { ahoraLocal, epoch, sumarMin } = require('../lib/tiempo');
const activo = !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
const webpush = activo ? require('web-push') : null;
if (activo) webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);

async function enviar(sub, payload) {
  try {
    if (!webpush) return false;
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload));
    return true;
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(sub.id);
    return false;
  }
}
const dias = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
const money = (c) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(c / 100);

// Un solo aviso por día y por usuario: vencimientos de hoy, los que faltan N días y los atrasados.
async function enviarAvisos() {
  const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: TZ });
  const lista = db.prepare('SELECT ns.* FROM notification_settings ns JOIN users u ON u.id = ns.user_id WHERE ns.push_enabled = 1 AND u.suspendido = 0').all();
  for (const ns of lista) {
    if (db.prepare('SELECT 1 FROM notificaciones_enviadas WHERE user_id = ? AND dia = ?').get(ns.user_id, hoy)) continue;
    const subs = db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(ns.user_id);
    if (!subs.length) continue;
    const fut = new Date(Date.parse(hoy) + ns.dias_anticipacion * 86400000).toISOString().slice(0, 10);
    const vistos = new Set(), items = [];
    for (const f of new Set([hoy, fut])) compromisos(db, ns.user_id, f).items.forEach((i) => {
      const k = i.url + i.vence;
      if (!i.pagado && !vistos.has(k)) { vistos.add(k); items.push(i); }
    });
    const venc = items.filter((i) => { const d = dias(i.vence, hoy); return d < 0 || d === ns.dias_anticipacion || (ns.aviso_mismo_dia && d === 0); });
    if (!venc.length) continue;
    const total = venc.reduce((a, i) => a + i.monto, 0);
    const payload = { titulo: venc.length === 1 ? 'Tenés un pago por vencer' : `Tenés ${venc.length} pagos por vencer`,
      cuerpo: venc.slice(0, 3).map((i) => i.nombre).join(', ') + (venc.length > 3 ? '…' : '') + `. Total ${money(total)}`, url: '/gastos/pagos' };
    const res = await Promise.all(subs.map((s) => enviar(s, payload)));
    if (res.some(Boolean)) db.prepare('INSERT OR IGNORE INTO notificaciones_enviadas (user_id, dia) VALUES (?, ?)').run(ns.user_id, hoy);
  }
}
// Recordatorios de la agenda: se revisan cada minuto. Cada aviso (ej. "2 horas antes") se manda una sola vez por ocurrencia.
// Si el servidor estuvo apagado, un aviso atrasado se manda hasta 10 minutos tarde; después se descarta.
const MARGEN = 10 * 60000;
async function enviarRecordatorios(ms = Date.now()) {
  const ahora = ahoraLocal(ms), desde = sumarMin(ahora, -1);
  const usuarios = db.prepare('SELECT DISTINCT ps.user_id FROM push_subscriptions ps JOIN users u ON u.id = ps.user_id WHERE u.suspendido = 0').all();
  const marcar = db.prepare('INSERT OR IGNORE INTO recordatorio_envios (recordatorio_id, ocurrencia, minutos) VALUES (?, ?, ?)');
  const desmarcar = db.prepare('DELETE FROM recordatorio_envios WHERE recordatorio_id = ? AND ocurrencia = ? AND minutos = ?');
  let enviados = 0;
  for (const { user_id: uid } of usuarios) {
    const lista = db.prepare('SELECT * FROM recordatorios WHERE user_id = ? AND hecho = 0').all(uid);
    if (!lista.length) continue;
    const subs = db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(uid);
    const aj = db.prepare('SELECT insistir_cada, insistir_veces, todos_importantes FROM notification_settings WHERE user_id = ?').get(uid) || {};
    const cada = [5, 10, 15].includes(aj.insistir_cada) ? aj.insistir_cada : 5, veces = [2, 3, 5].includes(aj.insistir_veces) ? aj.insistir_veces : 3;
    const mandar = async (r, clave, m, occ, datos) => {
      if (!marcar.run(r.id, clave, m).changes) return;
      const ok = (await Promise.all(subs.map((s) => enviar(s, datos)))).some(Boolean);
      if (ok) enviados++; else desmarcar.run(r.id, clave, m);
    };
    for (const r of lista) {
      const urgente = !!(r.importante || aj.todos_importantes);
      // 1) Avisos elegidos (1 día antes, 2 horas antes, a la hora...). Los importantes siempre avisan también a la hora.
      const occ = rec.proxima(r, desde), t = epoch(occ);
      const avisos = rec.avisosDe(r);
      if (urgente && !avisos.includes(0)) avisos.push(0);
      for (const m of avisos) {
        const momento = t - m * 60000;
        if (ms < momento || ms - momento > MARGEN) continue;
        await mandar(r, occ, m, occ, rec.payload(r, occ, Math.max(0, Math.round((t - ms) / 60000)), ms, { urgente }));
      }
      // 2) Insistencia: si ya pasó la hora (o terminó un "posponer") y no lo marcó como hecho, se repite cada X minutos.
      let base = null, clave = null, desdeK = 1, occI = null;
      if (r.pospuesto_hasta && r.pospuesto_occ && rec.proxima(r, r.pospuesto_occ) === r.pospuesto_occ) {
        occI = r.pospuesto_occ; base = epoch(r.pospuesto_hasta); clave = occI + '|P' + r.pospuesto_hasta; desdeK = 0;
      } else if (urgente) {
        occI = rec.proxima(r, sumarMin(ahora, -(cada * veces + 15)));
        if (occI <= ahora) { base = epoch(occI); clave = occI; }
      }
      if (base == null) continue;
      for (let k = desdeK; k <= (urgente ? veces : 0); k++) {
        const momento = base + k * cada * 60000;
        if (ms < momento || ms - momento > MARGEN) continue;
        await mandar(r, clave, -1 - k, occI, rec.payload(r, occI, 0, ms, { urgente, insistencia: k }));
      }
    }
  }
  return enviados;
}
// Aviso diario: a la hora elegida, si no cargó ningún movimiento hoy, le preguntamos si gastó algo.
async function enviarEmpujon(ms = Date.now()) {
  const ahora = ahoraLocal(ms), hoy = ahora.slice(0, 10), hora = Number(ahora.slice(11, 13));
  const lista = db.prepare(`SELECT ns.user_id FROM notification_settings ns JOIN users u ON u.id = ns.user_id
    WHERE u.suspendido = 0 AND ns.recordar_carga = 1 AND ns.hora_carga = ? AND (ns.ultimo_empujon IS NULL OR ns.ultimo_empujon != ?)
      AND EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.user_id = u.id AND t.fecha = ? AND t.origen IS NULL)`).all(hora, hoy, hoy);
  const ejemplos = ['«Gasté 3 mil en el kiosco»', '«Pagué 12 mil de nafta»', '«Gasté 8 mil en la verdulería»', '«Cobré 50 mil de una changa»'];
  for (const { user_id: uid } of lista) {
    db.prepare('UPDATE notification_settings SET ultimo_empujon = ? WHERE user_id = ?').run(hoy, uid);
    const cuerpo = 'Tocá y contalo en 5 segundos. Por ejemplo: ' + ejemplos[Number(hoy.slice(8)) % ejemplos.length];
    for (const s of db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(uid)) await enviar(s, { titulo: '¿Gastaste algo hoy?', cuerpo, url: '/?hablar=1', tag: 'empujon' });
  }
  return lista.length;
}
// Avisos de fin de prueba: 3 días antes y 1 día antes.
async function avisarFinPrueba(ms = Date.now()) {
  const d3 = new Date(ms + 36 * 3600000).toISOString(), h3 = new Date(ms + 84 * 3600000).toISOString();
  for (const { id } of db.prepare("SELECT id FROM users WHERE suspendido = 0 AND plan_estado IN ('prueba','pending') AND prueba_hasta > ? AND prueba_hasta <= ? AND aviso_prueba_3 IS NULL").all(d3, h3)) {
    db.prepare('UPDATE users SET aviso_prueba_3 = ? WHERE id = ?').run(new Date(ms).toISOString(), id);
    for (const s of db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(id))
      await enviar(s, { titulo: 'Te quedan 3 días de prueba gratis', cuerpo: 'Si Anotá te está sirviendo, suscribite desde Más › Tu plan. Tus datos quedan guardados.', url: '/suscripcion', tag: 'prueba' });
  }
  const desde = new Date(ms).toISOString(), hasta = new Date(ms + 36 * 3600000).toISOString();
  const lista = db.prepare("SELECT id FROM users WHERE suspendido = 0 AND plan_estado IN ('prueba','pending') AND prueba_hasta > ? AND prueba_hasta <= ? AND aviso_fin_prueba IS NULL").all(desde, hasta);
  for (const { id } of lista) {
    db.prepare('UPDATE users SET aviso_fin_prueba = ? WHERE id = ?').run(desde, id);
    for (const s of db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(id))
      await enviar(s, { titulo: 'Mañana termina tu prueba gratis', cuerpo: 'Suscribite para seguir usando Anotá. Tus datos quedan guardados.', url: '/suscripcion', tag: 'prueba' });
  }
}
function iniciar() {
  const plan = require('./plan');
  cron.schedule('15 4 * * *', () => plan.sincronizarTodas().catch(console.error), { timezone: TZ });
  if (!activo) return console.log('Notificaciones push desactivadas: faltan las claves VAPID en .env');
  cron.schedule('0 * * * *', () => enviarEmpujon().catch(console.error), { timezone: TZ });
  cron.schedule('0 11 * * *', () => avisarFinPrueba().catch(console.error), { timezone: TZ });
  cron.schedule('0 9 * * *', () => enviarAvisos().catch(console.error), { timezone: TZ });
  cron.schedule('* * * * *', () => enviarRecordatorios().catch(console.error), { timezone: TZ });
  cron.schedule('30 3 * * *', () => db.prepare("DELETE FROM recordatorio_envios WHERE ocurrencia < ?").run(sumarMin(ahoraLocal(), -60 * 1440)), { timezone: TZ });
}
module.exports = { iniciar, enviar, enviarAvisos, enviarRecordatorios, enviarEmpujon, avisarFinPrueba, activo };
