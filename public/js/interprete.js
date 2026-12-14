// Intérprete de frases dichas por voz, sin IA: reglas y palabras clave en español rioplatense.
// Recibe el texto transcripto y devuelve qué quiso cargar la persona (gasto, ingreso, recordatorio, préstamo...)
// con los datos que pudo encontrar. Lo que no entiende lo deja vacío para que la persona lo complete.
// Funciona en el navegador (window.Interprete) y en Node (require) para las pruebas.
(function (root, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else root.Interprete = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  const ACENTOS = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u', ñ: 'n' };
  // Normaliza sin cambiar el largo del texto, así las posiciones sirven también sobre el original.
  const normal = (s) => s.toLowerCase().replace(/[áéíóúüñ]/g, (c) => ACENTOS[c]);
  const pad = (n) => String(n).padStart(2, '0');

  const UNI = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
    trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21,
    veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40,
    cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
    cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700,
    ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900 };
  const MULT = { mil: 1e3, luca: 1e3, lucas: 1e3, k: 1e3, millon: 1e6, millones: 1e6, palo: 1e6, palos: 1e6, mill: 1e6 };
  const HORA_PAL = 'una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|\\d{1,2}';
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

  // Categorías de la app y palabras que las delatan (sin acentos).
  const CAT_GASTO = [
    ['Delivery', 'delivery pedidosya pedidos rappi'],
    ['Súper', 'super supermercado chino almacen mercado verduleria carniceria fiambreria dietetica coto carrefour dia jumbo disco vea changomas kiosco despensa'],
    ['Cafecito', 'cafe cafecito medialunas cafeteria'],
    ['Comida', 'comida almuerzo almorce cena cene restaurante resto pizza pizzeria empanadas hamburguesa hamburguesas panaderia sushi helado heladeria parrilla asado facturas comi milanesa'],
    ['Salidas', 'salida salidas boliche bar cerveza birra fiesta cine teatro recital entradas'],
    ['Auto', 'nafta combustible gasoil estacionamiento peaje mecanico taller cochera patente ypf shell axion lavadero gomeria'],
    ['Transporte', 'colectivo bondi sube taxi uber remis cabify didi tren subte pasaje pasajes micro'],
    ['Servicios', 'luz gas agua internet cable wifi edesur edenor metrogas aysa expensas telefono fibertel telecentro'],
    ['Impuestos', 'impuesto impuestos abl monotributo afip arba arca rentas municipal tasa'],
    ['Salud', 'farmacia medico remedio remedios medicamentos dentista odontologo prepaga obra social analisis kinesiologo psicologo consulta clinica'],
    ['Gym', 'gimnasio gym crossfit pilates yoga natacion'],
    ['Peluquería', 'peluqueria peluquero corte barberia barbero manicura'],
    ['Ropa', 'ropa zapatillas remera remeras pantalon jean campera buzo zapatos medias vestido camisa'],
    ['Celular', 'celular recarga carga chip personal claro movistar'],
    ['Streaming', 'netflix spotify disney hbo max prime youtube paramount streaming'],
    ['Educación', 'colegio escuela cuota curso facultad universidad libros libro utiles clases profesor'],
    ['Mascotas', 'veterinaria veterinario perro gato mascota balanceado alimento'],
    ['Casa', 'ferreteria muebles mueble limpieza lavandina hogar casa pintura bazar alquiler'],
    ['Compras', 'compras mercadolibre shopping regalo regalos electronica'],
  ].map(([c, k]) => [c, k.split(' ')]);
  const CAT_INGRESO = [['Sueldo', 'sueldo salario aguinaldo quincena laburo trabajo'], ['Ventas', 'venta ventas vendi'], ['Changas', 'changa changas extra'],
    ['Alquiler', 'alquiler inquilino'], ['Regalo', 'regalo regalaron regalo']].map(([c, k]) => [c, k.split(' ')]);

  const STOP = new Set('a al de del el la las los lo en un una unos unas y o que con para por pesos peso mango mangos $ me mi mis te se le es fue hoy son total'.split(' '));
  const COMANDOS = new Set(('gaste gastamos gasto pague pago compre compramos compra comprar carga cargar cargame cargue anota anotar anotame registra registrar agrega agregar sumar suma ' +
    'cobraron empieza empezando arranca comienza primera cobre cobro cobrar me pagaron depositaron transfirieron entro entraron ingrese ingreso recibi gane vendi ahorre guarde separe aparte ahorro ' +
    'recordame recorda recordar recordatorio avisame avisa avisar agendame agenda agendar acordate no olvide olvidar olvides tengo tenemos hay que ' +
    'prestamo credito cuotas cuota todos meses cada mes mensual fijo gasto fijos ingreso nuevo quiero necesito por favor dale bueno').split(' '));

  function crearTexto(t) {
    const limpio = String(t || '').replace(/[¿?¡!;:"“”()]/g, (c, i, s) => (c === ':' && /\d/.test(s[i - 1] || '') && /\d/.test(s[i + 1] || '') ? c : ' '))
      .replace(/,(?!\d)|\.(?!\d)/g, ' ').replace(/\$/g, ' ');
    return { o: limpio.split(''), n: normal(limpio).split('') };
  }
  const str = (T) => T.n.join('');
  const borrar = (T, i, len) => { for (let k = i; k < i + len; k++) { T.n[k] = ' '; T.o[k] = '\u0000'; } };
  // Busca un patrón en el texto que queda, lo borra y devuelve las coincidencias.
  function quitar(T, re, fn) {
    const res = [];
    let m;
    const s = str(T), r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    while ((m = r.exec(s))) {
      const v = fn ? fn(m) : m;
      if (v === false) continue;
      res.push(v); borrar(T, m.index, m[0].length);
    }
    return res;
  }
  const palabraNum = (w) => (w in UNI ? UNI[w] : /^\d+$/.test(w) ? Number(w) : null);

  // Fechas relativas a "hoy" (AAAA-MM-DD), hacia adelante o hacia atrás según lo que se carga.
  const sumarDias = (f, d) => { const t = new Date(Date.parse(f + 'T12:00:00Z') + d * 86400000); return t.toISOString().slice(0, 10); };
  const diaSem = (f) => new Date(f + 'T12:00:00Z').getUTCDay();
  const ultimo = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  function fechaDeDia(hoy, dia, mes, anio, futuro) {
    const [y, m, d] = hoy.split('-').map(Number);
    if (mes) {
      let yy = anio || y;
      const f = `${yy}-${pad(mes)}-${pad(Math.min(dia, ultimo(yy, mes)))}`;
      if (!anio && futuro && f < hoy) yy++;
      if (!anio && !futuro && f > hoy) yy--;
      return `${yy}-${pad(mes)}-${pad(Math.min(dia, ultimo(yy, mes)))}`;
    }
    let yy = y, mm = m;
    if (futuro && dia < d) { mm++; if (mm > 12) { mm = 1; yy++; } }
    if (!futuro && dia > d) { mm--; if (mm < 1) { mm = 12; yy--; } }
    return `${yy}-${pad(mm)}-${pad(Math.min(dia, ultimo(yy, mm)))}`;
  }

  function extraerAvisos(T) {
    const avisos = [];
    const unidad = (u) => (/^min/.test(u) ? 1 : /^(hora|hs|h$)/.test(u) ? 60 : /^dia/.test(u) ? 1440 : 10080);
    quitar(T, /\b(?:y\s+)?(?:(?:que\s+)?me\s+)?(?:avis(?:a|e|ame|ar|ame)|record(?:a|ame|ar))?\s*(?:con\s+)?(\d+|un|una|uno|dos|tres|cuatro|cinco|seis|diez|quince|veinte|treinta|cuarenta|media|medio)\s+(minutos?|min|horas?|hs|dias?|semanas?)\s+(?:de\s+)?antes\b/, (m) => {
      const v = m[1] === 'media' || m[1] === 'medio' ? 0.5 : palabraNum(m[1]);
      avisos.push(Math.round(v * unidad(m[2])));
    });
    quitar(T, /\b(?:y\s+)?(?:(?:que\s+)?me\s+)?(?:avis\w*|record\w*)?\s*(?:el\s+)?dia\s+(?:anterior|antes)\b/, () => { avisos.push(1440); });
    quitar(T, /\b(?:y\s+)?(?:(?:que\s+)?me\s+)?(?:avis\w*|record\w*)?\s*(?:a\s+la\s+hora|en\s+el\s+momento|justo)\b/, () => { avisos.push(0); });
    return [...new Set(avisos)].sort((a, b) => b - a);
  }
  function extraerHora(T) {
    let hora = null;
    const armar = (h, min, extra) => {
      let hh = palabraNum(h); if (hh == null || hh > 23) return false;
      let mm = min ? (min === 'media' ? 30 : min === 'cuarto' ? 15 : Number(min)) : 0;
      if (/tarde|noche|pm/.test(extra || '') && hh < 12) hh += 12;
      else if (!/manana|am/.test(extra || '') && hh >= 1 && hh <= 6) hh += 12; // "a las 5" suele ser a la tarde
      if (/noche/.test(extra || '') && hh === 24) hh = 0;
      if (mm > 59) return false;
      hora = `${pad(hh)}:${pad(mm)}`;
    };
    const EXTRA = '(?:\\s+(?:hs|horas?|h))?(\\s+(?:de\\s+la\\s+|a\\s+la\\s+|por\\s+la\\s+)?(?:manana|tarde|noche)|\\s*(?:am|pm|a\\s*m|p\\s*m))?';
    quitar(T, new RegExp(`\\b(?:a\\s+)?las?\\s+(${HORA_PAL})(?::(\\d{2})|\\s+y\\s+(media|cuarto|\\d{1,2}))?${EXTRA}\\b`), (m) => (hora ? false : armar(m[1], m[2] || m[3], m[4])));
    if (!hora) quitar(T, new RegExp(`\\b(\\d{1,2}):(\\d{2})${EXTRA}\\b`), (m) => (hora ? false : armar(m[1], m[2], m[3])));
    if (!hora) quitar(T, /\b(\d{1,2})\s*(am|pm|hs)\b/, (m) => (hora ? false : armar(m[1], null, m[2])));
    if (!hora) quitar(T, /\b(?:al|a\s+el)\s+mediodia\b/, () => { hora = '12:00'; });
    if (!hora) quitar(T, /\b(?:a\s+la\s+)?medianoche\b/, () => { hora = '00:00'; });
    return hora;
  }
  function extraerFecha(T, hoy, futuro) {
    let fecha = null, dia = null;
    const set = (f) => { if (!fecha) fecha = f; };
    quitar(T, /\bpasado\s+manana\b/, () => set(sumarDias(hoy, 2)));
    quitar(T, /\b(?:anteayer|antes\s+de\s+ayer|antier)\b/, () => set(sumarDias(hoy, -2)));
    quitar(T, /\bayer\b/, () => set(sumarDias(hoy, -1)));
    quitar(T, /\b(?:para\s+)?manana\b/, () => set(sumarDias(hoy, 1)));
    quitar(T, /\b(?:para\s+)?hoy\b/, () => set(hoy));
    const ME = MESES.join('|');
    // "el lunes 17", "el próximo viernes", "este sábado", "el martes que viene"
    quitar(T, new RegExp(`\\b(?:el\\s+|este\\s+|esta\\s+|para\\s+el\\s+)?(?:proximo\\s+|pasado\\s+)?(${DIAS.join('|')})(\\s+(?:que\\s+viene|proximo|pasado))?(?:\\s+(\\d{1,2})(?:\\s+de\\s+(${ME}))?)?\\b`), (m) => {
      if (m[3]) { dia = Number(m[3]); return set(fechaDeDia(hoy, dia, m[4] ? MESES.indexOf(m[4]) + 1 : null, null, futuro)); }
      const objetivo = DIAS.indexOf(m[1]), actual = diaSem(hoy);
      let d = futuro ? (objetivo - actual + 7) % 7 || 7 : -((actual - objetivo + 7) % 7);
      if (/pasado/.test(m[0]) && !futuro) d = d || -7;
      set(sumarDias(hoy, d));
    });
    quitar(T, /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => {
      const d = Number(m[1]), mo = Number(m[2]); if (!(d >= 1 && d <= 31 && mo >= 1 && mo <= 12)) return false;
      dia = d; set(fechaDeDia(hoy, d, mo, m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : null, futuro));
    });
    quitar(T, new RegExp(`\\b(?:el\\s+)?(?:dia\\s+)?(\\d{1,2}|primero)\\s+de\\s+(${ME})(?:\\s+(?:de|del)\\s+(\\d{4}))?\\b`), (m) => {
      dia = m[1] === 'primero' ? 1 : Number(m[1]); if (dia < 1 || dia > 31) return false;
      set(fechaDeDia(hoy, dia, MESES.indexOf(m[2]) + 1, m[3] ? Number(m[3]) : null, futuro));
    });
    quitar(T, /\b(?:el|para\s+el|los|cada)\s+(?:dia\s+)?(\d{1,2}|primero)\b(?!\s*(?:cuotas?|mil|lucas?|palos?|millon|millones|pesos|k)\b)/, (m) => {
      const d = m[1] === 'primero' ? 1 : Number(m[1]); if (d < 1 || d > 31) return false;
      dia = d; set(fechaDeDia(hoy, d, null, null, futuro));
    });
    quitar(T, /\bdia\s+(\d{1,2})\b(?!\s*(?:cuotas?|mil|lucas?)\b)/, (m) => {
      const d = Number(m[1]); if (d < 1 || d > 31) return false;
      dia = d; set(fechaDeDia(hoy, d, null, null, futuro));
    });
    return { fecha, dia };
  }

  // Números en el texto que queda: "15.000", "15 mil", "quince mil quinientos", "1 palo y medio", "2,5 millones".
  function extraerNumeros(T) {
    const s = str(T), toks = [];
    let m; const re = /\S+/g;
    while ((m = re.exec(s))) toks.push({ w: m[0], i: m.index, f: m.index + m[0].length });
    const esNum = (w) => /^\d[\d.,]*$/.test(w) || w in UNI || w in MULT;
    const valorDig = (w) => {
      if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(w)) return Number(w.replace(/\./g, '').replace(',', '.'));
      if (/^\d{1,3}(,\d{3})+$/.test(w)) return Number(w.replace(/,/g, ''));
      if (/^\d+,\d+$/.test(w)) return Number(w.replace(',', '.'));
      if (/^\d+\.\d{1,2}$/.test(w)) return Number(w);
      return Number(w.replace(/[.,]/g, ''));
    };
    const grupos = [];
    for (let k = 0; k < toks.length; k++) {
      if (!esNum(toks[k].w)) continue;
      let total = 0, cur = 0, ult = 1, j = k, soloUn = true, tieneMult = false;
      for (; j < toks.length; j++) {
        const w = toks[j].w;
        if (w === 'y' && j + 1 < toks.length && (esNum(toks[j + 1].w) || /^medi[oa]$/.test(toks[j + 1].w)) && j > k) continue;
        if (/^medi[oa]$/.test(w) && j > k && toks[j - 1].w === 'y') { if (ult > 1) total += ult / 2; else cur += 0.5; continue; }
        if (/^\d[\d.,]*$/.test(w)) { if (j > k && cur > 0 && !(toks[j - 1].w in MULT) && toks[j - 1].w !== 'y') break; cur += valorDig(w); soloUn = false; }
        else if (w in UNI) { cur += UNI[w]; if (!/^(un|una|uno)$/.test(w)) soloUn = false; }
        else if (w in MULT) {
          const v = MULT[w]; tieneMult = true;
          if (v >= 1e6) { total = (total + (cur || 1)) * v; } else { total += (cur || 1) * v; }
          cur = 0; ult = v;
        } else break;
      }
      const usados = toks.slice(k, j);
      const ultimoUsado = usados[usados.length - 1];
      grupos.push({ v: total + cur, i: toks[k].i, f: ultimoUsado.f, soloUn: soloUn && !tieneMult, antes: toks.slice(Math.max(0, k - 2), k).map((t) => t.w), despues: toks.slice(j, j + 2).map((t) => t.w) });
      k = j - 1;
    }
    return grupos;
  }

  function buscarCategoria(palabras, lista) {
    for (const [cat, claves] of lista) if (palabras.some((p) => claves.includes(p) || claves.some((c) => c.length >= 5 && p.startsWith(c)))) return cat;
    return null;
  }
  // Lo que queda del texto original (sin montos, fechas ni palabras de comando), en fragmentos.
  // soloExtra: para títulos de recordatorios no se sacan verbos como "pagar" o "comprar", que son parte de lo que hay que hacer.
  function sobrante(T, extraQuitar, soloExtra) {
    const frag = T.o.join('').split(/\u0000+/).map((f) => {
      let ws = f.trim().split(/\s+/).filter(Boolean);
      const nw = (w) => normal(w);
      ws = ws.filter((w) => !(soloExtra ? false : COMANDOS.has(nw(w))) && !(extraQuitar || []).includes(nw(w)));
      while (ws.length && STOP.has(nw(ws[0]))) ws.shift();
      while (ws.length && STOP.has(nw(ws[ws.length - 1]))) ws.pop();
      return ws.join(' ');
    }).filter(Boolean);
    return frag.join(' ').replace(/\s+/g, ' ').trim();
  }
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

  function interpretar(texto, opciones) {
    const op = opciones || {};
    const hoy = op.hoy || new Date().toISOString().slice(0, 10);
    const original = String(texto || '').trim().replace(/\s+/g, ' ');
    const r = { importante: false, texto: original, tipo: null, monto: null, categoria: null, descripcion: '', fecha: null, hora: null, avisos: [], titulo: '', cuotas: null, valorCuota: null, dia: null, meta: null, repetir: 'no' };
    if (!original) return r;
    const T = crearTexto(original), N = str(T);
    const tiene = (re) => re.test(N);

    const PASADO_GASTO = /\b(gaste|gastamos|pague|pagamos|compre|compramos|me\s+cobraron|me\s+salio|salio|cargue|puse|deje|invite)\b/;
    const INGRESO = /\b(cobre|cobramos|me\s+pagaron|me\s+depositaron|me\s+transfirieron|me\s+(?:entro|entraron|llego|llegaron)|ingrese|ingresaron|recibi|gane|vendi|me\s+regalaron|(?:un|el)\s+ingreso|sueldo|aguinaldo)\b/;
    const AHORRO = /\b(ahorre|ahorramos|guarde|separe|aparte|ahorro|ahorrar|meta)\b/;
    const RECORDAR = /\b(recordame|recordarme|recorda(?:me)?|recordar|recordatorio|avisame|avisarme|agendame|agenda(?:r|me)?|acordate|no\s+me\s+(?:olvide|dejes\s+olvidar)|no\s+olvidar|anotame\s+que)\b/;
    const EVENTO = /\b(tengo\s+(?:que|una?|turno|reunion|cita)|turno|reunion|cita|cumple(?:anos)?|vencimiento|vence|entrega|examen|partido|cena\s+con|llamar|ir\s+a|buscar\s+a)\b/;
    const PRESTAMO = /\b(prestamo|credito)\b/;
    const FIJO = /\b(todos\s+los\s+meses|cada\s+mes|por\s+mes|mensual(?:mente)?|gasto\s+fijo|fijo\s+mensual)\b/;
    const CUOTAS = /\b(\d+|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|dieciocho|veinticuatro|treinta\s+y\s+seis)\s+cuotas\b/;

    const PRESUPUESTO = /\b(presupuesto|como\s+maximo|como\s+mucho|tope|limite|no\s+(?:quiero\s+)?gastar\s+mas\s+de|maximo)\b/;
    if (tiene(RECORDAR)) r.tipo = 'recordatorio';
    else if (tiene(PRESUPUESTO) && !tiene(PASADO_GASTO)) r.tipo = 'presupuesto';
    else if (tiene(PRESTAMO)) r.tipo = 'prestamo';
    else if (tiene(FIJO) && !tiene(PASADO_GASTO)) r.tipo = 'fijo';
    else if (tiene(CUOTAS)) r.tipo = 'cuotas';
    else if (tiene(/\bme\s+cobraron\b/)) r.tipo = 'gasto';
    else if (tiene(INGRESO)) r.tipo = 'ingreso';
    else if (tiene(/\b(ahorre|ahorramos|guarde|separe|aparte)\b/) || (tiene(AHORRO) && !tiene(PASADO_GASTO))) r.tipo = 'ahorro';
    else if (tiene(PASADO_GASTO)) r.tipo = 'gasto';
    else if (tiene(EVENTO)) r.tipo = 'recordatorio';
    if (r.tipo === 'presupuesto') quitar(T, /\b(?:por|al|cada)\s+mes\b|\bmensual(?:es)?\b|\b(?:este|el)\s+mes\b/);
    const futuro = r.tipo === 'recordatorio' || r.tipo === 'prestamo' || r.tipo === 'cuotas' || r.tipo === 'fijo';

    if (r.tipo === 'recordatorio' || tiene(/\bantes\b/)) r.avisos = extraerAvisos(T);
    // "es importante", "urgente", "no me dejes olvidar", "sí o sí": recordatorio que insiste.
    if (r.tipo === 'recordatorio' || r.tipo === null) {
      quitar(T, /\b(?:(?:y\s+)?(?:es|que\s+es|esto\s+es)\s+)?(?:muy\s+)?(?:importante|urgente)\b|\bno\s+me\s+dejes\s+olvidar\b|\bsi\s+o\s+si\b|\bsin\s+falta\b/, () => { r.importante = true; });
    }
    // Repetición del recordatorio
    if (r.tipo === 'recordatorio') {
      quitar(T, /\b(?:todos\s+los\s+dias|cada\s+dia|diariamente|a\s+diario)\b/, () => { r.repetir = 'diario'; });
      quitar(T, /\b(?:todas\s+las\s+semanas|cada\s+semana|semanalmente)\b/, () => { r.repetir = 'semanal'; });
      quitar(T, new RegExp(`\\btodos\\s+los\\s+(${DIAS.join('|')})\\b`), (m) => { r.repetir = 'semanal'; T._diaRep = DIAS.indexOf(m[1]); });
      quitar(T, /\b(?:todos\s+los\s+meses|cada\s+mes|mensualmente)\b/, () => { r.repetir = 'mensual'; });
    }
    // Tiempo relativo: "en 5 minutos", "dentro de 2 horas", "en media hora", "en un rato".
    let relativo = null;
    if (op.ahora && (r.tipo === 'recordatorio' || r.tipo === null)) {
      quitar(T, /\b(?:en|dentro\s+de)\s+(\d+|un|una|uno|dos|tres|cuatro|cinco|diez|quince|veinte|treinta|cuarenta|media|medio)\s+(minutos?|min|horas?|hs)\b/, (m) => {
        if (relativo != null) return false;
        const v = /^medi/.test(m[1]) ? 0.5 : palabraNum(m[1]);
        relativo = Math.round(v * (/^h/.test(m[2]) ? 60 : 1));
      });
      if (relativo == null) quitar(T, /\ben\s+un\s+rato\b/, () => { relativo = 30; });
      if (relativo != null) {
        const t = new Date(Date.parse(op.ahora + ':00Z') + relativo * 60000).toISOString();
        r.fecha = t.slice(0, 10); r.hora = t.slice(11, 16); r.relativo = relativo;
        if (r.tipo === null) r.tipo = 'recordatorio';
      }
    }
    if (relativo == null) r.hora = r.tipo === 'recordatorio' || r.tipo === null ? extraerHora(T) : null;
    const fd = extraerFecha(T, hoy, futuro);
    if (relativo == null) r.fecha = fd.fecha;
    r.dia = fd.dia;
    if (T._diaRep != null && !r.fecha) { const d = (T._diaRep - diaSem(hoy) + 7) % 7; r.fecha = sumarDias(hoy, d); }
    if (r.tipo === null && (r.hora || r.fecha)) r.tipo = 'recordatorio';

    // Montos y cantidades de cuotas
    const nums = extraerNumeros(T);
    const candidatos = [];
    nums.forEach((g) => {
      const sig = g.despues[0] || '', ant = g.antes.join(' ');
      if (/^cuotas?$/.test(sig) && g.v >= 1 && g.v <= 360 && !/cuotas?\s+de$/.test(ant)) { r.cuotas = g.v; borrar(T, g.i, g.f - g.i); return; }
      if (/cuotas?(\s+de)?$/.test(ant) || /^(cada|por)$/.test(g.antes[g.antes.length - 1] || '') && /^(una|cuota)$/.test(sig)) { r.valorCuota = g.v; borrar(T, g.i, g.f - g.i); return; }
      if (g.soloUn) return;
      if (r.tipo === 'recordatorio' && /^(personas?|veces|cosas?)$/.test(sig)) return;
      candidatos.push(g);
    });
    // Si dicen "dos préstamos" o "un café", no es plata. El monto es el número más grande que queda.
    candidatos.sort((a, b) => b.v - a.v);
    if (candidatos.length) { const g = candidatos[0]; r.monto = Math.round(g.v * 100) / 100; borrar(T, g.i, g.f - g.i); }
    if (r.tipo === null && r.monto) r.tipo = 'gasto';

    const palabras = N.split(/[^a-z0-9]+/).filter(Boolean);
    if (r.tipo === 'gasto' || r.tipo === 'presupuesto') r.categoria = buscarCategoria(palabras, CAT_GASTO) || (r.tipo === 'gasto' ? 'Otros' : null);
    if (r.tipo === 'ingreso') r.categoria = buscarCategoria(palabras, CAT_INGRESO) || 'Otros ingresos';

    if (r.tipo === 'recordatorio') {
      quitar(T, /\b(?:recordame|recordarme|recorda(?:me)?|recordar|avisame|avisarme|agendame|agenda(?:r|me)?|acordate|anotame|no\s+me\s+(?:olvide|dejes\s+olvidar)|no\s+olvidar)(?:\s+(?:que|de|el|la))?\b/);
      quitar(T, /\b(?:tengo|tenemos)\s+que\b/);
      quitar(T, /\b(?:tengo|tenemos|hay)\b(?:\s+(?:un|una))?/);
      quitar(T, /\b(?:y\s+)?(?:que\s+)?(?:me\s+)?avis\w*\b/);
      r.titulo = cap(sobrante(T, ['recordatorio', 'recordame', 'recorda', 'avisame', 'agendame', 'anotame'], true)).replace(/^(De|Que|El|La)\s+/, '');
      if (!r.titulo) r.titulo = 'Recordatorio';
      if (!r.fecha) r.fecha = r.hora ? hoy : null;
      if (!r.avisos.length) r.avisos = r.relativo != null && r.relativo <= 60 ? [0] : r.hora ? [60] : [0];
    } else if (r.tipo === 'prestamo') {
      const resto = sobrante(T, ['cuotas', 'cuota']);
      r.titulo = 'Préstamo' + (resto ? ' ' + resto.replace(/^(?:un\s+)?pr[eé]stamo\s*/i, '') : '');
      r.titulo = r.titulo.trim();
      if (!r.valorCuota && r.monto && r.cuotas) r.valorCuota = Math.round((r.monto / r.cuotas) * 100) / 100, r.cuotaEstimada = true;
      if (!r.valorCuota && r.monto && !r.cuotas) r.valorCuota = r.monto;
    } else if (r.tipo === 'cuotas') {
      r.titulo = cap(sobrante(T, ['cuotas', 'cuota', 'compra'])) || 'Compra en cuotas';
      if (!r.monto && r.valorCuota && r.cuotas) r.monto = r.valorCuota * r.cuotas;
    } else if (r.tipo === 'fijo') {
      r.titulo = cap(sobrante(T, ['vence', 'vencimiento', 'paga', 'pagar'])) || '';
      if (!r.dia && r.fecha) r.dia = Number(r.fecha.slice(8));
    } else if (r.tipo === 'ahorro') {
      const resto = sobrante(T, ['meta', 'ahorro', 'ahorre', 'guarde', 'separe', 'para']);
      r.descripcion = cap(resto);
      if (op.metas && op.metas.length) {
        const pn = normal(resto);
        const mt = op.metas.find((m) => normal(m.nombre).split(/\s+/).some((w) => w.length >= 3 && pn.includes(w)));
        if (mt) r.meta = mt.id;
      }
    } else if (r.tipo === 'gasto' || r.tipo === 'ingreso') {
      r.descripcion = cap(sobrante(T));
    }
    if ((r.tipo === 'gasto' || r.tipo === 'ingreso' || r.tipo === 'ahorro') && !r.fecha) r.fecha = hoy;
    return r;
  }
  // ---------- Respuestas sueltas del asistente (una pregunta por vez) ----------
  const monto = (t) => { const g = extraerNumeros(crearTexto(t)).filter((x) => !x.soloUn).sort((a, b) => b.v - a.v)[0]; return g ? Math.round(g.v * 100) / 100 : null; };
  const entero = (t) => { const g = extraerNumeros(crearTexto(t))[0]; return g && Number.isInteger(g.v) && g.v > 0 ? g.v : null; };
  function fecha(t, hoy, futuro = true) {
    const f = extraerFecha(crearTexto(t), hoy, futuro);
    if (f.fecha) return f;
    const n = extraerNumeros(crearTexto(t))[0]; // "el 17" dicho solo como "17"
    if (n && Number.isInteger(n.v) && n.v >= 1 && n.v <= 31) return { fecha: fechaDeDia(hoy, n.v, null, null, futuro), dia: n.v };
    return { fecha: null, dia: null };
  }
  function hora(t) {
    const h = extraerHora(crearTexto(t));
    return h || extraerHora(crearTexto('a las ' + t)); // "10", "5 y media", "8 de la noche"
  }
  function categoria(t, tipo) {
    const pal = normal(t).split(/[^a-z0-9]+/).filter(Boolean);
    return { categoria: buscarCategoria(pal, tipo === 'ingreso' ? CAT_INGRESO : CAT_GASTO), descripcion: cap(sobrante(crearTexto(t))) };
  }
  const TIPOS_PAL = [['fijo', /\b(gasto\s+fijo|fijo|todos\s+los\s+meses|mensual)\b/], ['cuotas', /\b(en\s+cuotas|cuotas)\b/], ['prestamo', /\b(prestamo|credito)\b/],
    ['presupuesto', /\b(presupuesto|tope|limite|maximo)\b/], ['recordatorio', /\b(recordatorio|recordar|recordame|turno|reunion|cita|evento|agenda|agendar|tarea|cumple\w*)\b/],
    ['ahorro', /\b(ahorro|ahorrar|ahorre|meta)\b/], ['ingreso', /\b(ingreso|cobre|cobro|cobrar|sueldo|me\s+pagaron|venta)\b/], ['gasto', /\b(gasto|gaste|gastar|pague|compra|compre)\b/]];
  const tipo = (t) => { const n = normal(t); const x = TIPOS_PAL.find(([, re]) => re.test(n)); return x ? x[0] : null; };
  const siNo = (t) => { const n = normal(t); if (/\b(si|dale|obvio|claro|importante|urgente|re)\b/.test(n)) return true; if (/\b(no|nah|nada)\b/.test(n)) return false; return null; };
  const limpiar = (t) => cap(sobrante(crearTexto(t), ['recordatorio', 'recordame', 'avisame'], true));
  return { interpretar, normal, monto, entero, fecha, hora, categoria, tipo, siNo, limpiar };
});
