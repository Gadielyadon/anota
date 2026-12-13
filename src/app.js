require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const SqliteStore = require('better-sqlite3-session-store')(session);
const helmet = require('helmet');
const db = require('./db');

const app = express();
const prod = process.env.NODE_ENV === 'production';
const ADMIN = (process.env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
// Si en .env quedó el nombre viejo, se usa el nuevo.
const APP_NAME = !process.env.APP_NAME || /axsoft cuentas/i.test(process.env.APP_NAME) ? 'Anotá' : process.env.APP_NAME;
if (prod) app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../views'));
app.use(helmet({ contentSecurityPolicy: { directives: {
  defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'], fontSrc: ["'self'", 'https://fonts.gstatic.com'],
  imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"], formAction: ["'self'"], upgradeInsecureRequests: prod ? [] : null } } }));
app.use(express.static(path.join(__dirname, '../public')));
app.use(express.urlencoded({ extended: false }));
app.use(express.json({ limit: '10kb' }));
app.use(session({
  store: new SqliteStore({ client: db, expired: { clear: true, intervalMs: 900000 } }),
  secret: process.env.SESSION_SECRET || 'dev-secret', resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: prod, maxAge: 1000 * 60 * 60 * 24 * 30 },
}));

// Avisos de Mercado Pago: van antes del control CSRF porque llegan desde sus servidores, no desde la app.
app.post('/mp/webhook', async (req, res) => {
  try { await require('./services/plan').webhook(req); res.sendStatus(200); } catch (e) { console.error('Webhook Mercado Pago:', e.message); res.sendStatus(500); }
});

// Botones "Hecho" y "Posponer" de las notificaciones: llegan desde el service worker, sin token CSRF; se validan con un token propio del recordatorio.
app.post('/agenda/accion', (req, res) => {
  const rec = require('./services/recordatorios'), b = req.body || {};
  const r = db.prepare('SELECT * FROM recordatorios WHERE id = ?').get(Number(b.id));
  if (!r || !rec.tokenValido(r, b.token)) return res.sendStatus(404);
  const occ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(b.occ || '') ? b.occ : null;
  if (b.accion === 'hecho' && !r.hecho) rec.marcarHecho(db, r, occ);
  else if (b.accion === 'posponer' && occ) rec.posponer(db, r, occ, 10);
  res.sendStatus(204);
});

// CSRF simple: token por sesión, se valida en todo POST.
app.use((req, res, next) => {
  req.session.csrf ||= crypto.randomBytes(24).toString('hex');
  if (req.method === 'POST' && (req.body._csrf || req.get('x-csrf-token')) !== req.session.csrf)
    return res.status(403).render('error', { titulo: 'Sesión vencida', mensaje: 'Volvé a intentarlo.' });
  next();
});

const { ICONOS, svg: iconoSvg } = require('../public/js/iconos');
app.use((req, res, next) => {
  Object.assign(res.locals, { appName: APP_NAME, csrf: req.session.csrf, path: req.path, user: null, esAdmin: false, modulos: [], error: null });
  res.locals.icon = (n, cls) => iconoSvg(n, cls);
  let nLogo = 0;
  res.locals.logo = () => { const id = 'lg' + (++nLogo); return '<svg class="logo-mark" viewBox="0 0 96 96" role="img" aria-label="Anotá"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5B4BFF"/><stop offset=".5" stop-color="#7A4DFF"/><stop offset="1" stop-color="#B04DFF"/></linearGradient></defs><rect class="fondo" width="96" height="96" rx="28" fill="url(#' + id + ')"/><path class="bur" fill="#fff" d="M34 22h28a14 14 0 0 1 14 14v16a14 14 0 0 1-14 14H45l-14 11.5V65.2A14 14 0 0 1 20 52V36a14 14 0 0 1 14-14z"/><path class="tilde" fill="none" stroke="#5B4BFF" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" d="m36.5 44.5 8 8 15-15"/></svg>'; };
  const cats = require('./lib/categorias');
  res.locals.catIcon = (c, cls) => `<span class="av ${cats.tono(c)}${cls ? ' ' + cls : ''}">${iconoSvg(cats.icono(c))}</span>`;
  res.locals.metaIcon = (v, cls) => `<span class="av tn2${cls ? ' ' + cls : ''}">${iconoSvg(cats.metaIcono(v))}</span>`;
  res.locals.emoji = cats.icono;
  res.locals.metaIco = cats.metaIcono;
  res.locals.money = (c) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: (c || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 }).format((c || 0) / 100);
  if (req.session.userId) {
    const u = db.prepare('SELECT id, nombre, email, suspendido, plan_estado, prueba_hasta, pagado_hasta, mp_init_point, mp_email, regalo_hasta FROM users WHERE id = ?').get(req.session.userId);
    if (u && !u.suspendido) {
      res.locals.user = u;
      res.locals.esAdmin = ADMIN.includes(u.email.toLowerCase());
      if (Date.now() - (req.session.visto || 0) > 300000) {
        db.prepare("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?").run(u.id);
        req.session.visto = Date.now();
      }
      res.locals.modulos = ['gastos'];
      res.locals.plan = require('./services/plan').estado(u);
      // Mensaje de una sola vez (por ejemplo, la alerta de un presupuesto).
      if (req.session.flash) { res.locals.flash = req.session.flash; delete req.session.flash; }
    }
  }
  next();
});
// Si terminó la prueba y no hay suscripción, solo se puede entrar a la página del plan (y exportar o borrar los datos).
const LIBRES = /^\/(suscripcion|logout|config|ayuda|guia)(\/|$)/;
app.use((req, res, next) => {
  const p = res.locals.plan;
  if (!res.locals.user || !p || p.conAcceso || LIBRES.test(req.path)) return next();
  res.redirect('/suscripcion');
});

app.use(require('./routes/auth'));
app.use('/gastos', require('./routes/gastos'));
app.use('/agenda', require('./routes/agenda'));
app.use('/admin', require('./routes/admin'));
app.use('/push', require('./routes/push'));
app.use('/ayuda', require('./routes/ayuda'));
app.use('/suscripcion', require('./routes/suscripcion'));
app.use(require('./routes/main'));
app.use((req, res) => res.status(404).render('error', { titulo: 'No encontramos esa página', mensaje: 'Revisá la dirección o volvé al inicio.' }));
app.use((err, req, res, next) => { console.error(err); res.status(500).render('error', { titulo: 'Algo salió mal', mensaje: 'Probá de nuevo en un momento.' }); });

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`${APP_NAME} en http://localhost:${port}`));
require('./services/notifier').iniciar();
