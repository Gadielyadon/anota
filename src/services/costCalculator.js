// Montos en centavos. Margen = ganancia / precio de venta (sin IVA).
//   precio = costo / (1 - margen - comisión - IIBB)
// Los costos fijos se reparten por unidad según las ventas mensuales estimadas de todos los productos.
function calcular(p, ingredientes, aj, fijosTotal, unidadesTotales) {
  const materiales = ingredientes.reduce((a, i) => a + i.cantidad * i.costo_unitario_cents, 0);
  const merma = materiales * ((p.merma_pct || 0) / 100);
  const lote = materiales + merma + (p.mano_obra_cents || 0);
  const directo = lote / (p.unidades_por_lote || 1);
  const fijoU = unidadesTotales > 0 ? fijosTotal / unidadesTotales : 0;
  const costo = directo + fijoU;
  const m = (p.margen_pct ?? aj.margen_pct) / 100, c = aj.comision_pct / 100, ib = aj.iibb_pct / 100;
  const den = 1 - m - c - ib;
  const r = { materiales, merma, manoObra: p.mano_obra_cents || 0, directo, fijoU, costo, margen: m * 100, valido: den > 0, precio: null };
  if (!r.valido) return r;
  r.precio = costo / den;
  r.final = r.precio * (1 + aj.iva_pct / 100);
  r.ganancia = r.precio * (1 - c - ib) - costo;
  r.markup = costo > 0 ? (r.precio / costo - 1) * 100 : null;
  const contrib = r.precio * (1 - c - ib) - directo;
  r.equilibrio = contrib > 0 && fijosTotal > 0 ? Math.ceil(fijosTotal / contrib) : null;
  return r;
}
module.exports = { calcular };
