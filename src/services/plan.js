// Prueba gratis y suscripción mensual con Mercado Pago (Suscripciones sin plan asociado, API /preapproval).
// Flujo: la app crea la suscripción "pending" y manda a la persona al link de Mercado Pago (init_point).
// Ahí elige cómo pagar y queda adherida al débito automático. Mercado Pago avisa los cambios por webhook
// y además se sincroniza todos los días, así nadie tiene que avisar a mano que pagó o que dejó de pagar.
const crypto = require('crypto');
const db = require('../db');

const PRECIO = Number(process.env.PRECIO_MENSUAL) || 5999;
const DIAS_PRUEBA = Number(process.env.DIAS_PRUEBA) || 30;
const GRACIA_DIAS = 3; // días extra después de la fecha de cobro, por si el cobro se demora o se reintenta
const TOKEN = process.env.MP_ACCESS_TOKEN || '';
const activo = !!TOKEN; // sin token de Mercado Pago, los planes quedan apagados y nadie se bloquea
const API = process.env.MP_API_URL || 'https://api.mercadopago.com'; // MP_API_URL solo para pruebas
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const ADMIN = (process.env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);

const ahora = () => Date.now();
const fecha = (iso) => (iso ? Date.parse(iso) : 0);

// Estado del plan de un usuario, para mostrar y para decidir si puede usar la app.
function estado(u) {
  const t = ahora(), prueba = fecha(u.prueba_hasta), pagado = fecha(u.pagado_hasta);
  const esAdmin = ADMIN.includes(String(u.email || '').toLowerCase());
  // Acceso de regalo que da el administrador (con fecha, o "para siempre" = año 9999).
  const regalo = t < fecha(u.regalo_hasta);
  const suscripto = u.plan_estado === 'authorized';
  const enPrueba = t < prueba && !suscripto && !regalo;
  const conAcceso = esAdmin || !activo || regalo || enPrueba || suscripto || t < pagado;
  return {
    precio: PRECIO, diasPrueba: DIAS_PRUEBA, cobrosActivos: activo, esAdmin, enPrueba, suscripto, conAcceso,
    regalo, regaloHasta: u.regalo_hasta, regaloPermanente: regalo && String(u.regalo_hasta).startsWith('9999'),
    estado: u.plan_estado, diasRestantes: enPrueba ? Math.max(1, Math.ceil((prueba - t) / 86400000)) : 0,
    pruebaHasta: u.prueba_hasta, pagadoHasta: u.pagado_hasta, pendiente: u.plan_estado === 'pending' && !!u.mp_init_point,
    initPoint: u.mp_init_point, mpEmail: u.mp_email || u.email,
  };
}

async function mp(metodo, ruta, cuerpo) {
  const r = await fetch(API + ruta, {
    method: metodo, signal: AbortSignal.timeout(15000),
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json', 'X-Idempotency-Key': crypto.randomUUID() },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(`Mercado Pago ${r.status}: ${datos.message || JSON.stringify(datos).slice(0, 200)}`); e.datos = datos; throw e; }
  return datos;
}
const registrar = (uid, tipo, est, detalle) => db.prepare('INSERT INTO mp_eventos (user_id, tipo, estado, detalle) VALUES (?, ?, ?, ?)').run(uid || null, tipo, est || null, detalle ? String(detalle).slice(0, 500) : null);

// Crea la suscripción y devuelve el link de pago de Mercado Pago.
async function crear(u, emailPago) {
  const cuerpo = {
    reason: `${process.env.APP_NAME && !/axsoft cuentas/i.test(process.env.APP_NAME) ? process.env.APP_NAME : 'Anotá'} · suscripción mensual`,
    external_reference: 'user-' + u.id, payer_email: emailPago, back_url: BASE + '/suscripcion/vuelta', status: 'pending',
    auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: PRECIO, currency_id: 'ARS' },
  };
  // Si todavía le quedan días de prueba, el primer cobro se hace cuando termina la prueba.
  const prueba = fecha(u.prueba_hasta);
  if (prueba - ahora() > 86400000) cuerpo.auto_recurring.start_date = new Date(prueba).toISOString();
  const r = await mp('POST', '/preapproval', cuerpo);
  db.prepare("UPDATE users SET mp_preapproval_id = ?, mp_init_point = ?, mp_email = ?, plan_estado = CASE WHEN plan_estado = 'authorized' THEN plan_estado ELSE 'pending' END WHERE id = ?")
    .run(r.id, r.init_point, emailPago, u.id);
  registrar(u.id, 'crear', r.status, r.id);
  return r.init_point;
}

// Lee el estado real en Mercado Pago y lo guarda.
async function sincronizar(preapprovalId) {
  const r = await mp('GET', '/preapproval/' + encodeURIComponent(preapprovalId));
  const uid = Number(String(r.external_reference || '').replace('user-', '')) || (db.prepare('SELECT id FROM users WHERE mp_preapproval_id = ?').get(r.id) || {}).id;
  if (!uid) return null;
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
  if (!u) return null;
  // Si la persona generó un link nuevo, ignoramos avisos de suscripciones viejas salvo que estén activas.
  if (u.mp_preapproval_id && u.mp_preapproval_id !== r.id && r.status !== 'authorized') return u;
  const est = ['pending', 'authorized', 'paused', 'cancelled'].includes(r.status) ? r.status : u.plan_estado;
  let pagadoHasta = u.pagado_hasta;
  if (r.status === 'authorized' && r.next_payment_date) {
    const hasta = new Date(fecha(r.next_payment_date) + GRACIA_DIAS * 86400000).toISOString();
    if (fecha(hasta) > fecha(pagadoHasta)) pagadoHasta = hasta;
  }
  db.prepare('UPDATE users SET plan_estado = ?, pagado_hasta = ?, mp_preapproval_id = ?, mp_init_point = CASE WHEN ? = \'pending\' THEN mp_init_point ELSE NULL END WHERE id = ?')
    .run(est, pagadoHasta, r.id, est, uid);
  if (est !== u.plan_estado) registrar(uid, 'estado', est, r.id);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
}

async function cancelar(u) {
  if (!u.mp_preapproval_id) return;
  const r = await mp('PUT', '/preapproval/' + encodeURIComponent(u.mp_preapproval_id), { status: 'cancelled' });
  // Lo que ya pagó lo puede seguir usando hasta la fecha del próximo cobro.
  const hasta = r.next_payment_date && fecha(r.next_payment_date) > ahora() ? new Date(fecha(r.next_payment_date)).toISOString() : u.pagado_hasta;
  db.prepare("UPDATE users SET plan_estado = 'cancelled', pagado_hasta = ?, mp_init_point = NULL WHERE id = ?").run(hasta, u.id);
  registrar(u.id, 'cancelar', 'cancelled', u.mp_preapproval_id);
}

// Aviso de Mercado Pago (webhook). Nunca confía en el contenido: siempre vuelve a consultar la API.
function firmaValida(req, dataId) {
  const secreto = process.env.MP_WEBHOOK_SECRET;
  if (!secreto) return true;
  const partes = Object.fromEntries(String(req.get('x-signature') || '').split(',').map((p) => p.trim().split('=')));
  if (!partes.ts || !partes.v1) return false;
  const id = /^[a-z0-9]+$/i.test(dataId) ? String(dataId).toLowerCase() : dataId;
  const manifiesto = `id:${id};request-id:${req.get('x-request-id') || ''};ts:${partes.ts};`;
  const esperado = crypto.createHmac('sha256', secreto).update(manifiesto).digest('hex');
  return esperado.length === partes.v1.length && crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(partes.v1));
}
async function webhook(req) {
  const tipo = req.query.type || req.query.topic || (req.body || {}).type || (req.body || {}).topic;
  const dataId = req.query['data.id'] || req.query.id || ((req.body || {}).data || {}).id;
  if (!tipo || !dataId) return 'ignorado';
  if (!firmaValida(req, String(dataId))) { registrar(null, 'webhook', 'firma-invalida', tipo + ' ' + dataId); return 'firma'; }
  if (/preapproval/.test(tipo)) await sincronizar(String(dataId));
  else if (tipo === 'subscription_authorized_payment') {
    const pago = await mp('GET', '/authorized_payments/' + encodeURIComponent(dataId));
    if (pago.preapproval_id) await sincronizar(pago.preapproval_id);
  }
  return 'ok';
}

// Una vez por día: revisa todas las suscripciones por si se perdió algún aviso.
async function sincronizarTodas() {
  if (!activo) return;
  for (const u of db.prepare("SELECT mp_preapproval_id FROM users WHERE mp_preapproval_id IS NOT NULL AND plan_estado IN ('pending','authorized','paused')").all()) {
    try { await sincronizar(u.mp_preapproval_id); } catch (e) { console.error('Sincronizar suscripción:', e.message); }
  }
}
module.exports = { PRECIO, DIAS_PRUEBA, activo, estado, crear, sincronizar, cancelar, webhook, sincronizarTodas };
