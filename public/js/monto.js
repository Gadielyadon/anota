// Campos de plata: agrega los puntos de miles mientras se escribe (7800 -> 7.800). Los centavos van con coma.
(() => {
  const NOMBRES = new Set(['monto', 'cuota', 'total', 'meta', 'costo', 'mano']);
  const formatear = (v) => {
    const partes = String(v).replace(/[^\d,]/g, '').split(',');
    let ent = partes[0].replace(/^0+(?=\d)/, '');
    const miles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    if (partes.length === 1) return miles;
    return (miles || '0') + ',' + partes.slice(1).join('').slice(0, 2);
  };
  const campos = () => document.querySelectorAll('input[inputmode="decimal"]');
  const esMonto = (el) => NOMBRES.has(el.name) && el.type === 'text';
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || !esMonto(el)) return;
    const pos = el.selectionStart ?? el.value.length;
    const antes = el.value.slice(0, pos).replace(/[^\d,]/g, '').length;
    const nuevo = formatear(el.value);
    if (nuevo === el.value) return;
    el.value = nuevo;
    let cuenta = 0, i = 0;
    while (i < nuevo.length && cuenta < antes) { if (/[\d,]/.test(nuevo[i])) cuenta++; i++; }
    try { el.setSelectionRange(i, i); } catch (err) { /* sin cursor */ }
  });
  document.addEventListener('focusout', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || !esMonto(el) || !el.value) return;
    const [ent, dec] = el.value.split(',');
    el.value = dec === undefined ? ent : dec === '' ? ent : ent + ',' + dec.padEnd(2, '0');
  });
  campos().forEach((el) => { if (esMonto(el) && el.value) el.value = formatear(el.value); });
})();
