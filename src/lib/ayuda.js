// Base de conocimiento de la guía de ayuda. Cada artículo: [id, sección, título, palabras clave, pasos, enlace opcional].
const E = { mov: ['Ir a Movimientos', '/gastos'], pagos: ['Ir a Pagos', '/gastos/pagos'], conf: ['Ir a Más', '/config'] };
const A = [
  ['cargar-gasto', 'gastos', 'Cómo cargo un gasto o un ingreso', 'gasto gastos ingreso ingresos cargar cargo cargue carga agregar anotar registrar sumar movimiento movimientos plata', [
    'Lo más rápido: tocá Hablar y decí «Gasté 12 mil en el súper».', 'A mano: en Inicio tocá «Gasto» o «Ingreso», escribí el monto y tocá la categoría.', 'Si querés, abrí «Detalle, otra categoría y fecha» para sumar más datos.', 'Tocá «Guardar». Aparece en Movimientos y se suma a tu resumen.'], ['Anotar un gasto', '/nuevo?tipo=gasto']],
  ['categorias', 'gastos', 'Cómo funcionan las categorías', 'categoria categorias rubro clasificar comida transporte', [
    'Al cargar un gasto tocá una categoría, por ejemplo Súper o Transporte.', 'Si no está en la lista, abrí «Detalle, otra categoría y fecha» y escribí la tuya.', 'Los pagos de préstamos, cuotas y gastos fijos se categorizan solos.', 'Mirá el reparto en el gráfico de anillo de Movimientos.'], E.mov],
  ['editar-mov', 'gastos', 'Cómo edito o borro un movimiento', 'editar modificar corregir cambiar borrar eliminar equivoque error movimiento gasto', [
    'En la lista de Movimientos tocá «Editar» al lado del movimiento.', 'Cambiá lo que necesites y guardá.', 'Para eliminarlo tocá «Borrar».', 'Los movimientos creados al marcar un pago no se editan: desmarcá el pago y volvelo a marcar.'], E.mov],
  ['ver-mes', 'gastos', 'Cómo veo otros meses y cuánto me queda', 'mes meses anterior pasado resumen queda balance saldo historial ver', [
    'En Movimientos usá las flechas de arriba para cambiar de mes.', 'El mes actual muestra ingresos, gastos, pagos pendientes y «Te queda».', '«Te queda» es lo que ingresó, menos lo gastado, menos lo que todavía falta pagar.', 'Los meses anteriores muestran el balance.'], E.mov],
  ['prestamo-nuevo', 'gastos', 'Cómo cargo un préstamo y veo el cronograma', 'prestamo prestamos credito cronograma banco cuotas cuota cargar nuevo agregar deuda', [
    'Decí «Cargá un préstamo de 500 mil en 12 cuotas de 60 mil», o entrá a Gastos > Préstamos > «Agregar préstamo».', 'Poné el nombre, el valor de la cuota y la cantidad de cuotas: son los datos que te da el banco.', 'Elegí la fecha de la primera cuota e indicá cuántas ya pagaste.', 'Tocá «Crear cronograma»: ves todas las cuotas con su fecha y las vas marcando como pagas mes a mes.'], ['Cargar un préstamo', '/gastos/prestamos/nuevo']],
  ['cuota-pagar', 'gastos', 'Cómo marco una cuota de préstamo como paga', 'pagar pague pagado pagada pago marcar cuota prestamo vencida', [
    'Entrá al préstamo desde Gastos > Préstamos.', 'En la tabla tocá «Marcar paga» en la cuota que pagaste.', 'Se registra sola como gasto del mes. Si te equivocás, tocá «Pagada» para deshacerlo.'], ['Ver préstamos', '/gastos/prestamos']],
  ['compra-cuotas', 'gastos', 'Cómo cargo una compra en cuotas', 'compra compras cuotas tarjeta vehiculo auto moto heladera financiacion interes cargar', [
    'Entrá a Gastos > Pagos y bajá a «Nueva compra en cuotas».', 'Escribí qué compraste, el precio total y la cantidad de cuotas.', 'Si tiene interés, poné el valor de la cuota; si no, se calcula sola.', 'Elegí la fecha de la primera cuota y cuántas ya pagaste. Cada mes aparece en «Pagos del mes».'], E.pagos],
  ['gasto-fijo', 'gastos', 'Cómo cargo un gasto fijo (alquiler, luz, internet)', 'fijo fijos alquiler luz internet servicio servicios mensual recurrente suscripcion', [
    'Entrá a Gastos > Pagos y bajá a «Nuevo gasto fijo».', 'Poné el nombre, el monto y el día del mes en que vence.', 'Aparece solo cada mes en «Pagos del mes». Cuando lo pagues, tocá «Marcar pago».', 'Podés editarlo o borrarlo desde la lista de gastos fijos.'], E.pagos],
  ['pagos-mes', 'gastos', 'Qué es «Pagos del mes» y «Para pagar este mes»', 'pagos mes pagar vence vencimiento vencimientos pendiente pendientes total debo', [
    'Es la lista de todo lo que tenés que pagar este mes: cuotas de préstamos, compras en cuotas y gastos fijos.', 'Las cuotas atrasadas se marcan en rojo.', 'Al tocar «Marcar pago» se descuenta del total pendiente y queda registrado como gasto.', 'El bloque de Inicio «Para pagar este mes» muestra el total que falta.'], E.pagos],
  ['graficos-gastos', 'gastos', 'Cómo leo los gráficos de gastos', 'grafico graficos linea barras anillo evolucion comprometido proyeccion ver', [
    '«Ingresos y gastos»: dos líneas con los últimos 6 meses para ver si gastás más de lo que ingresa.', '«Lo que ya tenés comprometido»: barras con lo que vas a pagar en los próximos 6 meses.', 'Pasá el dedo o el mouse por un punto o una barra para ver el monto exacto.'], ['Ver gráficos', '/gastos/graficos']],
  ['equivoque-prestamo', 'gastos', 'Me equivoqué al cargar un préstamo o una compra en cuotas', 'equivoque error corregir editar cambiar borrar eliminar prestamo compra cuotas mal', [
    'Los préstamos y las compras en cuotas no se editan, para no desordenar las cuotas ya pagas.', 'Entrá al préstamo y tocá «Eliminar préstamo» (en las compras, «Borrar»).', 'Volvé a cargarlo con los datos correctos e indicá cuántas cuotas ya pagaste.']],
  ['voz-como', 'general', 'Cómo cargo algo hablando', 'voz hablar hablando audio microfono dictar decir grabar cargar rapido boton', [
    'Tocá el botón Hablar (el micrófono del medio, abajo; en la computadora está arriba a la izquierda).', 'La app te pregunta «¿Qué querés anotar?». Decí «un gasto», «un recordatorio»… y te va pidiendo de a un dato, con el micrófono abierto solo.', 'Si querés ir más rápido, decilo todo junto: «Gasté 15 mil en nafta ayer». También podés tocar las opciones o escribir.', 'Al final te mostramos todo. Si está bien, tocá «Sí, guardar». Si algo está mal, corregilo ahí mismo.'], ['Ver la guía', '/guia']],
  ['voz-frases', 'general', 'Qué frases entiende la voz', 'frases ejemplos que digo decir entiende voz como hablo palabras', [
    'Gastos: «Gasté 15 mil en el súper», «Pagué la luz 25.000 ayer».', 'Ingresos: «Cobré el sueldo, 850 mil». Ahorro: «Ahorré 50 mil para el viaje».', 'Recordatorios: «El lunes 17 tengo reunión en el banco a las 10, avisame dos horas antes».', 'Préstamos y cuotas: «Cargá un préstamo de 500 mil en 12 cuotas de 60 mil», «Compré una heladera de 900 mil en 6 cuotas».', 'Gastos fijos: «Pago 80 mil de alquiler todos los meses el día 10».'], ['Ver todas las frases', '/guia']],
  ['voz-mal', 'general', 'La voz no me entendió bien', 'entendio mal equivoco error voz corregir no entiende mal escrito', [
    'No pasa nada: nada se guarda hasta que tocás «Sí, guardar».', 'En la tarjeta «¿Está correcto?» tocá el dato equivocado y corregilo.', 'Si eligió mal el tipo (por ejemplo gasto en vez de recordatorio), tocá el tipo correcto arriba de los datos.', 'También podés tocar «Repetir» y decirlo de nuevo, más despacio y de corrido.']],
  ['voz-microfono', 'general', 'El micrófono no funciona', 'microfono permiso permitir bloqueado no anda funciona escucha navegador safari chrome firefox', [
    'Cuando el navegador lo pregunte, tocá «Permitir» el micrófono.', 'Si lo rechazaste, tocá el candado de la barra de direcciones y habilitá el micrófono.', 'El dictado funciona en Chrome (Android y computadora) y en Safari (iPhone), y necesita internet.', 'Si tu navegador no lo permite, escribí la frase en el cuadro o usá el micrófono del teclado del celular.']],
  ['plan-suscribirme', 'general', 'Cómo me suscribo y cuánto cuesta', 'suscripcion suscribir pagar pago precio cuesta plan prueba gratis mercado pago tarjeta mensual abono', [
    `Tenés ${Number(process.env.DIAS_PRUEBA) || 30} días de prueba gratis, sin poner la tarjeta.`, 'Para seguir, entrá a Más > Tu plan y tocá «Suscribirme con Mercado Pago».', 'Pagás con tarjeta o dinero en cuenta y se renueva solo cada mes.', 'Si te suscribís durante la prueba, el primer cobro es cuando termina.'], ['Ver mi plan', '/suscripcion']],
  ['plan-cancelar', 'general', 'Cómo cancelo la suscripción', 'cancelar baja suscripcion dejar de pagar cobro debito', [
    'Entrá a Más > Tu plan.', 'Tocá «Cancelar suscripción» y confirmá.', 'No se te cobra más, y lo que ya pagaste lo seguís usando hasta el final del período.', 'Tus datos quedan guardados por si volvés.'], ['Ver mi plan', '/suscripcion']],
  ['presupuesto', 'general', 'Cómo pongo un presupuesto', 'presupuesto tope limite maximo gastar categoria alerta pasarme', [
    'Entrá a Gastos > Presupuestos.', 'Elegí la categoría y cuánto querés gastar como máximo por mes.', 'O decilo con la voz: «Quiero gastar como máximo 100 mil en delivery».', 'Te avisamos cuando llegues al 80% y si te pasás.'], ['Ir a presupuestos', '/gastos/presupuestos']],
  ['empujon', 'general', 'Cómo funciona el recordatorio diario', 'recordatorio diario noche aviso cargar gastos olvido todos los dias hora', [
    'Si un día no cargaste ningún movimiento, a la noche te preguntamos «¿Gastaste algo hoy?».', 'Tocás el aviso y se abre directo el micrófono.', 'Lo activás, lo apagás o cambiás la hora en Más > Avisos.'], E.conf],
  ['agenda-calendario', 'general', 'Cómo veo mis recordatorios en un calendario', 'calendario mes dia dias ver vista lista semana mensual agenda puntos', [
    'En Agenda, arriba, tocá «Calendario» (o «Lista» para volver). La app recuerda cuál elegiste.', 'Los días con puntitos tienen algo: violeta es un recordatorio, rojo es urgente, naranja es un vencimiento de pago y gris es algo ya hecho.', 'Tocá un día para ver lo que tenés. Desde ahí podés tocar «Agregar este día» o «Hablar», y la fecha ya queda puesta.', 'Con las flechas pasás de mes.'], ['Ver el calendario', '/agenda/calendario']],
  ['recordatorio-nuevo', 'general', 'Cómo agendo un recordatorio', 'recordatorio recordatorios agenda agendar reunion turno cita recordar olvidar evento nota apunte', [
    'Tocá Hablar y decí, por ejemplo: «Recordame mañana a las 9 llamar al banco».', 'O entrá a Agenda y tocá «Nuevo a mano».', 'Elegí fecha, hora (o dejala vacía para todo el día) y cuándo querés el aviso.', 'Si se repite, elegí «Todas las semanas» o «Todos los meses».'], ['Ir a la agenda', '/agenda']],
  ['recordatorio-avisos', 'general', 'Cómo me avisa la app de un recordatorio', 'aviso avisos avisar antes horas dia notificacion recordatorio llega suena', [
    'En cada recordatorio elegí cuándo te avisamos: a la hora, 30 minutos, 1 hora, 2 horas, 1 día antes… podés marcar varios.', 'Por voz: «avisame dos horas antes» o «avisame un día antes».', 'Para que lleguen, activá los avisos en este dispositivo desde Agenda o desde Más.', 'En iPhone, primero instalá la app en la pantalla de inicio.'], ['Ir a la agenda', '/agenda']],
  ['recordatorio-importante', 'general', 'Recordatorios importantes (urgentes)', 'importante urgente insistir insiste rojo no olvidar repetir aviso posponer hecho', [
    'Al crear el recordatorio activá «Importante», o decí «es importante» o «no me dejes olvidar».', 'El aviso llega como 🔴 URGENTE y, si no lo marcás como hecho, se repite cada 5 minutos (hasta 3 veces).', 'Desde la notificación podés tocar «Hecho» o «Posponer 10 min» sin abrir la app (en iPhone, abrís la app y tocás Hecho).', 'En Más > Avisos elegís cada cuánto insiste, cuántas veces, o que todos sean importantes.'], ['Ir a la agenda', '/agenda']],
  ['recordatorio-hecho', 'general', 'Cómo marco un recordatorio como hecho', 'hecho listo terminado completar marcar borrar recordatorio repetido', [
    'En la Agenda tocá «Hecho» en el recordatorio.', 'Si se repite (por ejemplo todos los martes), pasa solo a la próxima fecha.', 'Si te equivocaste, abrí «Hechos recientemente» y tocá «Deshacer».', 'Para eliminarlo, tocá el tachito.'], ['Ir a la agenda', '/agenda']],
  ['notificaciones', 'general', 'Cómo activo las notificaciones', 'notificacion notificaciones aviso avisos alerta alertas vencimiento push activar', [
    'Entrá a Más > Avisos (o a la Agenda).', 'Tocá «Activar en este dispositivo» y aceptá el permiso del navegador.', 'Para los pagos elegí con cuántos días de anticipación querés el aviso.', 'En iPhone, primero instalá la app en la pantalla de inicio.'], E.conf],
  ['password', 'general', 'Cómo cambio o recupero mi contraseña', 'contrasena clave password cambiar recuperar olvide restablecer', [
    'Si estás dentro: Más > Contraseña, poné la actual y la nueva.', 'Si la olvidaste: en la pantalla de ingreso tocá «¿Olvidaste tu contraseña?» y seguí el enlace que te llega por email.'], E.conf],
  ['datos', 'general', 'Cómo descargo mis datos o elimino mi cuenta', 'datos descargar exportar eliminar borrar cuenta baja privacidad', [
    'Entrá a Más > Tus datos.', '«Descargar mis datos» te baja un archivo con toda tu información.', '«Eliminar mi cuenta» pide tu contraseña y borra todo de forma definitiva.'], E.conf],
  ['instalar', 'general', 'Cómo instalo la app en el celular', 'instalar instalacion app aplicacion celular telefono pantalla inicio icono descargar', [
    'Android (Chrome): tocá el botón «Instalar la app» o el menú de los tres puntos y elegí «Instalar aplicación».', 'iPhone (Safari): tocá Compartir y elegí «Agregar a pantalla de inicio».', 'Queda con su ícono como cualquier app y abre a pantalla completa.']],
].map(([id, modulo, titulo, k, pasos, e]) => ({ id, modulo, titulo, pasos, enlace: e ? { texto: e[0], url: e[1] } : null, claves: norm(k + ' ' + titulo).split(' ') }));

function norm(s) { return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
const STOP = new Set('como que hago puedo quiero para por con una uno los las del mis mas este esta donde cuando cual cuales hay hacer quien'.split(' '));
const iguales = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));
const visibles = (mods) => A.filter((a) => a.modulo === 'general' || mods.includes(a.modulo));
const porId = (id) => A.find((a) => a.id === id);

function buscar(q, mods) {
  const tokens = norm(q).split(' ').filter((t) => t.length >= 3 && !STOP.has(t));
  return visibles(mods).map((a) => ({ a, s: tokens.reduce((n, t) => n + (a.claves.some((k) => iguales(k, t)) ? 3 : 0), 0) }))
    .filter((x) => x.s >= 3).sort((x, y) => y.s - x.s).slice(0, 3).map((x) => x.a);
}
const PANTALLAS = { '/': ['voz-como', 'recordatorio-nuevo', 'cargar-gasto', 'instalar'], '/nuevo': ['cargar-gasto', 'categorias', 'voz-como'], '/gastos': ['cargar-gasto', 'editar-mov', 'ver-mes', 'voz-como'],
  '/gastos/pagos': ['compra-cuotas', 'gasto-fijo', 'pagos-mes'], '/gastos/prestamos': ['prestamo-nuevo', 'cuota-pagar'], '/gastos/graficos': ['graficos-gastos'],
  '/agenda': ['agenda-calendario', 'recordatorio-nuevo', 'recordatorio-importante', 'recordatorio-avisos', 'recordatorio-hecho', 'notificaciones'], '/guia': ['voz-frases', 'voz-mal', 'voz-microfono'],
  '/config': ['notificaciones', 'empujon', 'plan-suscribirme', 'password'], '/gastos/presupuestos': ['presupuesto'], '/suscripcion': ['plan-suscribirme', 'plan-cancelar'] };
function sugeridas(path, mods) {
  const clave = Object.keys(PANTALLAS).filter((k) => path === k || (k !== '/' && path.startsWith(k + '/'))).sort((a, b) => b.length - a.length)[0] || '/';
  const ok = new Set(visibles(mods).map((a) => a.id));
  const ids = [...PANTALLAS[clave], ...PANTALLAS['/'], ...A.map((a) => a.id)].filter((id, i, arr) => ok.has(id) && arr.indexOf(id) === i);
  return ids.slice(0, 4).map(porId);
}
module.exports = { buscar, sugeridas, porId };
