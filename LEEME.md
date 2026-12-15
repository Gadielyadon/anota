# Anotá (by Axsoft) — versión 2

Antes se llamaba *Axsoft Cuentas*.

## Qué cambió
- **Se quitó la sección Costos.** Sus tablas siguen en la base de datos para no perder información, pero la app ya no las usa.
- **Diseño nuevo**, pensado primero para el celular: barra inferior con botón de micrófono, modo claro/oscuro automático. En tablet se acomoda en dos columnas y en computadora aparece un menú lateral.
- **Carga por voz** (botón *Hablar*): el navegador pasa la voz a texto, la app interpreta la frase con reglas propias (sin IA y sin costo) y muestra una tarjeta **«¿Está correcto?»** para confirmar o corregir antes de guardar.
  Entiende gastos, ingresos, ahorros, recordatorios, préstamos, compras en cuotas y gastos fijos.
- **Agenda de recordatorios** con avisos (a la hora, 15/30 min, 1/2/3 horas, 1/2 días antes), repetición diaria/semanal/mensual y botón *Hecho*. Los vencimientos de pagos también aparecen en la agenda.
- **Ayuda siempre a mano:** botón *Ayuda* arriba en todas las pantallas, página **Guía de uso** con consejos para hablar claro, presentación de bienvenida la primera vez y consejos dentro de la pantalla de voz.

## Cómo actualizar
1. Hacé una copia de seguridad de la carpeta `data` (ahí está la base).
2. Reemplazá las carpetas `src`, `views` y `public` por las nuevas, y copiá también este archivo y `package.json`.
3. Dejá como están tu `.env`, la carpeta `data` y `node_modules` (no hay dependencias nuevas).
4. Iniciá con `npm start`. Las tablas nuevas se crean solas.

## Para que lleguen las notificaciones (importante)
1. Generá las claves una sola vez: `npx web-push generate-vapid-keys`
2. Pegalas en `.env` en `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT=mailto:tu@email.com`.
3. El servidor tiene que estar **prendido las 24 horas** (revisa los recordatorios cada minuto) y publicado con **HTTPS**.
4. Cada persona activa los avisos en su dispositivo desde *Agenda* o *Más*. En **iPhone** solo funcionan con la app instalada en la pantalla de inicio (iOS 16.4 o más nuevo).

## Sobre la voz
- Funciona en Chrome (Android y computadora), Edge y Safari (iPhone/Mac). Necesita internet y permiso de micrófono. El sitio tiene que estar en **HTTPS** (o en `localhost`).
- En navegadores sin dictado (por ejemplo Firefox) la persona puede escribir la frase o usar el micrófono del teclado del celular, y se interpreta igual.
- El intérprete está en `public/js/interprete.js`. Ahí se pueden sumar palabras clave de categorías o expresiones nuevas.

## Novedades de esta versión
- **Página de presentación** en la dirección principal para quien no inició sesión: funciones, precio y preguntas frecuentes.
- **Presupuestos** por categoría (Gastos > Presupuestos, o por voz: «Quiero gastar como máximo 100 mil en delivery»). Avisa al 80% y al 100%.
- **Recordatorio diario**: si ese día no se cargó nada, a la hora elegida (21 hs por defecto) llega «¿Gastaste algo hoy?». Se configura en Más > Avisos.
- **Prueba gratis de 30 días y suscripción mensual con Mercado Pago.**

## Cómo activar los cobros con Mercado Pago
1. Entrá a https://www.mercadopago.com.ar/developers, creá una aplicación (tipo *Suscripciones*) y copiá el **Access Token de producción**.
2. En `.env` completá `MP_ACCESS_TOKEN`, y si querés cambialos `PRECIO_MENSUAL` y `DIAS_PRUEBA`. `BASE_URL` tiene que ser la dirección pública real, con https (por ejemplo `https://anota.com.ar`).
3. En tu aplicación de Mercado Pago, en **Webhooks**, cargá la URL `https://TU-DOMINIO/mp/webhook`, marcá los eventos de *Planes y suscripciones* y copiá la **clave secreta** en `MP_WEBHOOK_SECRET`.
4. Probá primero con las **credenciales de prueba** y usuarios de prueba de Mercado Pago antes de pasar a producción.

Cómo funciona:
- Al registrarse, cada persona tiene 30 días gratis sin tarjeta (`DIAS_PRUEBA`). Si se alarga la prueba, quienes todavía no se suscribieron reciben los días nuevos contados desde su registro.
- En *Más > Tu plan* se suscribe: la app crea la suscripción y la lleva a Mercado Pago. Ahí paga y queda el débito automático mensual. Si se suscribe durante la prueba, el primer cobro es cuando termina la prueba.
- Mercado Pago avisa a la app (webhook) cuando el pago se aprueba, se pausa o se cancela. Además, la app revisa todas las suscripciones una vez por día.
- Si la prueba termina sin suscripción, la app solo deja entrar a *Tu plan*, Ajustes y la ayuda. Los datos no se borran.
- La persona cancela desde la app y sigue usándola hasta la fecha del próximo cobro.
- Los emails de `ADMIN_EMAILS` no pagan. Si `MP_ACCESS_TOKEN` está vacío, nadie paga ni se bloquea.
- En el panel /admin ves cuántos están en prueba, cuántos suscriptos y el ingreso mensual estimado.
- Mercado Pago cobra una comisión por cada pago. Consultá el valor vigente en tu cuenta.
