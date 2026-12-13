// Categorías con su ícono (ver public/js/iconos.js) y su tono de color (clases .tn1 a .tn11 en app.css).
const GASTO = [['Súper', 'carrito', 'tn2'], ['Comida', 'cubiertos', 'tn7'], ['Cafecito', 'cafe', 'tn10'], ['Delivery', 'moto', 'tn4'], ['Salidas', 'fiesta', 'tn6'],
  ['Transporte', 'colectivo', 'tn5'], ['Auto', 'auto', 'tn9'], ['Casa', 'home', 'tn3'], ['Servicios', 'rayo', 'tn3'], ['Impuestos', 'recibo', 'tn8'],
  ['Salud', 'salud', 'tn4'], ['Gym', 'pesa', 'tn1'], ['Peluquería', 'tijera', 'tn6'], ['Compras', 'bolsa', 'tn11'], ['Ropa', 'remera', 'tn1'],
  ['Celular', 'celular', 'tn5'], ['Streaming', 'tele', 'tn4'], ['Educación', 'birrete', 'tn9'], ['Mascotas', 'pata', 'tn7'], ['Otros', 'otros', 'tn8']];
const INGRESO = [['Sueldo', 'maletin', 'tn2'], ['Ventas', 'etiqueta', 'tn9'], ['Changas', 'herramienta', 'tn7'], ['Alquiler', 'llave', 'tn3'], ['Regalo', 'regalo', 'tn11'], ['Otros ingresos', 'billetes', 'tn2']];
const EXTRA = [['Préstamos', 'banco', 'tn3'], ['Compras en cuotas', 'tarjeta', 'tn6'], ['Gastos fijos', 'pin', 'tn5'], ['Sin categoría', 'otros', 'tn8'], ['Hogar', 'home', 'tn3'], ['Ocio', 'joystick', 'tn6'], ['Ahorro', 'chancho', 'tn2']];
const mapa = Object.fromEntries([...GASTO, ...INGRESO, ...EXTRA].map(([c, i, t]) => [c, { i, t }]));
const icono = (c) => (mapa[c] || { i: 'etiqueta' }).i;
const tono = (c) => (mapa[c] || { t: 'tn8' }).t;

// Íconos para metas de ahorro. Las metas viejas guardaban un emoji: se traducen al ícono equivalente.
const ICONOS_META = [['meta', 'Meta'], ['auto', 'Auto'], ['home', 'Casa'], ['avion', 'Viaje'], ['celular', 'Celular'], ['joya', 'Anillo'], ['birrete', 'Estudio'], ['salvavidas', 'Emergencia'], ['palmera', 'Vacaciones'], ['compu', 'Compu']];
const DE_EMOJI = { '🎯': 'meta', '🚗': 'auto', '🏠': 'home', '✈️': 'avion', '✈': 'avion', '📱': 'celular', '💍': 'joya', '🎓': 'birrete', '🛟': 'salvavidas', '🏖️': 'palmera', '🏖': 'palmera', '💻': 'compu' };
const metaIcono = (v) => (ICONOS_META.some((m) => m[0] === v) ? v : DE_EMOJI[v] || 'meta');
// Mismos colores que las clases .tnN de app.css, para que gráfico e ícono coincidan.
const TONOS = { tn1: '#6D5DFC', tn2: '#12B886', tn3: '#F59E0B', tn4: '#F0466A', tn5: '#2F8CF0', tn6: '#A855F7', tn7: '#F97316', tn8: '#64748B', tn9: '#0EA5B7', tn10: '#B7793F', tn11: '#EC4899' };
const color = (c) => TONOS[tono(c)];
module.exports = { GASTO, INGRESO, icono, tono, color, emoji: icono, ICONOS_META, metaIcono };
