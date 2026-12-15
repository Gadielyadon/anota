const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const file = path.resolve(process.env.DB_PATH || './data/app.db');
fs.mkdirSync(path.dirname(file), { recursive: true });
const db = new Database(file);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
// Todos los montos se guardan en centavos (enteros).
db.exec(`
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS user_modules (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, modulo TEXT NOT NULL CHECK (modulo IN ('gastos','costos')), activo INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (user_id, modulo));
CREATE TABLE IF NOT EXISTS notification_settings (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, push_enabled INTEGER DEFAULT 0, dias_anticipacion INTEGER DEFAULT 3, aviso_mismo_dia INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS push_subscriptions (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, nombre TEXT NOT NULL, tipo TEXT NOT NULL CHECK (tipo IN ('ingreso','gasto')), color TEXT);
CREATE TABLE IF NOT EXISTS transactions (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, category_id INTEGER REFERENCES categories(id), tipo TEXT NOT NULL CHECK (tipo IN ('ingreso','gasto')), monto_cents INTEGER NOT NULL, fecha TEXT NOT NULL, descripcion TEXT);
CREATE TABLE IF NOT EXISTS loans (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, nombre TEXT NOT NULL, capital_cents INTEGER NOT NULL, tna REAL NOT NULL, plazo_meses INTEGER NOT NULL, sistema TEXT NOT NULL CHECK (sistema IN ('frances','aleman','directo')), fecha_inicio TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS loan_installments (id INTEGER PRIMARY KEY, loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE, numero INTEGER NOT NULL, vence TEXT NOT NULL, capital_cents INTEGER NOT NULL, interes_cents INTEGER NOT NULL, iva_cents INTEGER NOT NULL DEFAULT 0, total_cents INTEGER NOT NULL, pagada INTEGER NOT NULL DEFAULT 0, fecha_pago TEXT);
CREATE TABLE IF NOT EXISTS installment_plans (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, nombre TEXT NOT NULL, total_cents INTEGER NOT NULL, cuotas INTEGER NOT NULL, cuota_cents INTEGER NOT NULL, primera_cuota TEXT NOT NULL, cuotas_pagas INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS recurring_expenses (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, nombre TEXT NOT NULL, monto_cents INTEGER NOT NULL, dia_mes INTEGER NOT NULL, activo INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, nombre TEXT NOT NULL, unidades_por_lote REAL NOT NULL DEFAULT 1, margen_pct REAL);
CREATE TABLE IF NOT EXISTS product_ingredients (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, nombre TEXT NOT NULL, cantidad REAL NOT NULL, unidad TEXT, costo_unitario_cents INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS fixed_costs (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, nombre TEXT NOT NULL, monto_mensual_cents INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pricing_settings (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, margen_pct REAL DEFAULT 30, iva_pct REAL DEFAULT 21, iibb_pct REAL DEFAULT 0, comision_pct REAL DEFAULT 0);
`);
try { db.exec('ALTER TABLE transactions ADD COLUMN origen TEXT'); } catch (e) { /* ya existe */ }
try { db.exec('ALTER TABLE transactions ADD COLUMN categoria TEXT'); } catch (e) { /* ya existe */ }
for (const c of ['mano_obra_cents INTEGER DEFAULT 0', 'merma_pct REAL DEFAULT 0', 'ventas_mes REAL DEFAULT 0']) {
  try { db.exec('ALTER TABLE products ADD COLUMN ' + c); } catch (e) { /* ya existe */ }
}
db.exec('CREATE TABLE IF NOT EXISTS notificaciones_enviadas (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, dia TEXT NOT NULL, PRIMARY KEY (user_id, dia))');
for (const c of ['last_seen_at TEXT', 'suspendido INTEGER NOT NULL DEFAULT 0']) {
  try { db.exec('ALTER TABLE users ADD COLUMN ' + c); } catch (e) { /* ya existe */ }
}
db.exec("CREATE TABLE IF NOT EXISTS password_resets (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL, usado INTEGER NOT NULL DEFAULT 0)");
db.exec('CREATE TABLE IF NOT EXISTS ayuda_preguntas (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, pregunta TEXT NOT NULL, respondida INTEGER NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
db.exec(`CREATE TABLE IF NOT EXISTS goals (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, nombre TEXT NOT NULL, emoji TEXT, meta_cents INTEGER NOT NULL, fecha_objetivo TEXT);
CREATE TABLE IF NOT EXISTS goal_deposits (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, goal_id INTEGER REFERENCES goals(id) ON DELETE SET NULL, monto_cents INTEGER NOT NULL, fecha TEXT NOT NULL, nota TEXT);`);
// Agenda de recordatorios. fecha_hora en hora local de Argentina: 'AAAA-MM-DDTHH:MM'. avisos = minutos de anticipación separados por coma.
db.exec(`CREATE TABLE IF NOT EXISTS recordatorios (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, titulo TEXT NOT NULL, lugar TEXT, nota TEXT,
  fecha_hora TEXT NOT NULL, todo_el_dia INTEGER NOT NULL DEFAULT 0, avisos TEXT NOT NULL DEFAULT '60', repetir TEXT NOT NULL DEFAULT 'no' CHECK (repetir IN ('no','diario','semanal','mensual')),
  hecho INTEGER NOT NULL DEFAULT 0, origen TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_record_user ON recordatorios (user_id, hecho, fecha_hora);
CREATE TABLE IF NOT EXISTS recordatorio_envios (recordatorio_id INTEGER NOT NULL REFERENCES recordatorios(id) ON DELETE CASCADE, ocurrencia TEXT NOT NULL, minutos INTEGER NOT NULL, PRIMARY KEY (recordatorio_id, ocurrencia, minutos));`);
// La sección Costos se quitó de la app. Sus tablas quedan en la base para no perder datos, pero ya no se usan.
db.exec("INSERT OR IGNORE INTO user_modules (user_id, modulo, activo) SELECT id, 'gastos', 1 FROM users");
db.exec("UPDATE user_modules SET activo = 1 WHERE modulo = 'gastos'");
// Presupuestos por categoría (tope mensual) y alertas ya enviadas (una por nivel y por mes).
db.exec(`CREATE TABLE IF NOT EXISTS presupuestos (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, categoria TEXT NOT NULL, monto_cents INTEGER NOT NULL, PRIMARY KEY (user_id, categoria));
CREATE TABLE IF NOT EXISTS presupuesto_alertas (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, categoria TEXT NOT NULL, mes TEXT NOT NULL, nivel INTEGER NOT NULL, PRIMARY KEY (user_id, categoria, mes, nivel));
CREATE TABLE IF NOT EXISTS mp_eventos (id INTEGER PRIMARY KEY, user_id INTEGER, tipo TEXT, estado TEXT, detalle TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
// Aviso diario para cargar gastos.
for (const c of ['recordar_carga INTEGER NOT NULL DEFAULT 1', 'hora_carga INTEGER NOT NULL DEFAULT 21', 'ultimo_empujon TEXT']) {
  try { db.exec('ALTER TABLE notification_settings ADD COLUMN ' + c); } catch (e) { /* ya existe */ }
}
// Recordatorios importantes: insisten hasta que se marcan como hechos. "Posponer" guarda la nueva hora y la ocurrencia.
for (const c of ['importante INTEGER NOT NULL DEFAULT 0', 'pospuesto_hasta TEXT', 'pospuesto_occ TEXT']) {
  try { db.exec('ALTER TABLE recordatorios ADD COLUMN ' + c); } catch (e) { /* ya existe */ }
}
for (const c of ['insistir_cada INTEGER NOT NULL DEFAULT 5', 'insistir_veces INTEGER NOT NULL DEFAULT 3', 'todos_importantes INTEGER NOT NULL DEFAULT 0']) {
  try { db.exec('ALTER TABLE notification_settings ADD COLUMN ' + c); } catch (e) { /* ya existe */ }
}
// Plan: prueba gratis y suscripción con Mercado Pago. Fechas en ISO (UTC).
for (const c of ["plan_estado TEXT NOT NULL DEFAULT 'prueba'", 'prueba_hasta TEXT', 'pagado_hasta TEXT', 'mp_preapproval_id TEXT', 'mp_init_point TEXT', 'mp_email TEXT', 'aviso_fin_prueba TEXT', 'regalo_hasta TEXT']) {
  try { db.exec('ALTER TABLE users ADD COLUMN ' + c); } catch (e) { /* ya existe */ }
}
// A quienes ya tenían cuenta antes de los planes se les dan los días de prueba desde hoy.
const DIAS = Number(process.env.DIAS_PRUEBA) || 30;
db.prepare('UPDATE users SET prueba_hasta = ? WHERE prueba_hasta IS NULL').run(new Date(Date.now() + DIAS * 86400000).toISOString());
// Si se alarga la prueba (por ejemplo de 7 a 30 días), quienes todavía no se suscribieron reciben los días nuevos contados desde que se registraron.
try { db.exec('ALTER TABLE users ADD COLUMN aviso_prueba_3 TEXT'); } catch (e) { /* ya existe */ }
for (const u of db.prepare("SELECT id, created_at, prueba_hasta FROM users WHERE plan_estado IN ('prueba','pending') AND created_at IS NOT NULL").all()) {
  const nueva = new Date(Date.parse(String(u.created_at).replace(' ', 'T') + 'Z') + DIAS * 86400000).toISOString();
  if (nueva > (u.prueba_hasta || '')) db.prepare('UPDATE users SET prueba_hasta = ?, aviso_fin_prueba = NULL, aviso_prueba_3 = NULL WHERE id = ?').run(nueva, u.id);
}
module.exports = db;
