// Gráficos SVG generados en el servidor (sin librerías externas). Todos los montos entran en centavos.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const PALETA = ['#6D5DFC', '#12C39A', '#FFB020', '#FF5C7A', '#3BA7FF', '#B15CFF', '#FF8A4C', '#8A94AD'];
const VACIO = '<p class="vacio-txt">Todavía no hay datos suficientes para mostrar este gráfico.</p>';
const peso = (c) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(c / 100);
const corto = (c) => {
  const v = c / 100, a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace('.', ',') + ' M';
  return a >= 1e3 ? Math.round(v / 1e3) + ' k' : String(Math.round(v));
};
const escala = (max) => {
  const p = Math.pow(10, Math.floor(Math.log10(max))), f = max / p;
  const tope = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  return { max: tope, paso: tope / 4 };
};
const sw = (c) => `<svg class="sw" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="5" fill="${c}"/></svg>`;
const leyenda = (series) => `<ul class="leyenda">${series.map((s) => `<li>${sw(s.color)}<span>${esc(s.nombre)}</span></li>`).join('')}</ul>`;
const cortar = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const W = 640, H = 300, L = 54, R = 18, T = 20, B = 40, iw = W - L - R, ih = H - T - B;
const grilla = (tope, paso, Y) => [0, 1, 2, 3, 4].map((k) => `<line class="gl" x1="${L}" x2="${W - R}" y1="${Y(paso * k)}" y2="${Y(paso * k)}"/><text class="ax" x="${L - 8}" y="${Y(paso * k) + 4}" text-anchor="end">${corto(paso * k)}</text>`).join('');
const figura = (id, titulo, defs, cuerpo, pie) => `<figure class="grafico" id="${id}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titulo)}"><defs>${defs}</defs>${cuerpo}</svg>${pie}</figure>`;

// Líneas con área suave. xs (opcional) = posiciones numéricas en x; marca = punto destacado (ej. equilibrio).
function linea({ id, titulo, etiquetas, series, xs, marca, recta, sufijoX = '' }) {
  const max = Math.max(0, ...series.flatMap((s) => s.valores));
  if (!(max > 0)) return VACIO;
  const { max: tope, paso } = escala(max);
  const x0 = xs ? xs[0] : 0, x1 = xs ? xs[xs.length - 1] : etiquetas.length - 1;
  const px = (v) => L + (x1 === x0 ? iw / 2 : ((v - x0) / (x1 - x0)) * iw);
  const X = (i) => px(xs ? xs[i] : i), Y = (v) => T + ih - (v / tope) * ih;
  let g = grilla(tope, paso, Y), defs = '';
  const salto = Math.ceil(etiquetas.length / 7);
  etiquetas.forEach((e, i) => { if (i % salto === 0 || i === etiquetas.length - 1) g += `<text class="ax" x="${X(i)}" y="${H - 14}" text-anchor="middle">${esc(e)}</text>`; });
  series.forEach((s, si) => {
    const p = s.valores.map((v, i) => [X(i), Y(v)]);
    let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
    for (let i = 1; i < p.length; i++) {
      const [xa, ya] = p[i - 1], [xb, yb] = p[i], xm = ((xa + xb) / 2).toFixed(1);
      d += recta ? ` L${xb.toFixed(1)},${yb.toFixed(1)}` : ` C${xm},${ya.toFixed(1)} ${xm},${yb.toFixed(1)} ${xb.toFixed(1)},${yb.toFixed(1)}`;
    }
    if (s.area !== false) {
      defs += `<linearGradient id="${id}-g${si}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".2"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`;
      g += `<path class="area" d="${d} L${p[p.length - 1][0].toFixed(1)},${Y(0)} L${p[0][0].toFixed(1)},${Y(0)} Z" fill="url(#${id}-g${si})"/>`;
    }
    g += `<path class="linea" pathLength="1" d="${d}" stroke="${s.color}"/>`;
    if (etiquetas.length <= 14) p.forEach(([x, y], i) => {
      g += `<circle class="pt" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="#fff" stroke="${s.color}" stroke-width="2.5"/>`
        + `<circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="16" data-tip="${esc(etiquetas[i] + sufijoX)} · ${esc(s.nombre)}: ${peso(s.valores[i])}"/>`;
    });
  });
  if (marca) {
    const mx = px(marca.x), my = Y(marca.y);
    g += `<line class="marca" x1="${mx}" x2="${mx}" y1="${T}" y2="${Y(0)}"/><circle cx="${mx}" cy="${my}" r="7" fill="#F5B63A" stroke="#fff" stroke-width="3"/>`
      + `<text class="mt" x="${mx + (mx > W * 0.6 ? -10 : 10)}" y="${T + 12}" text-anchor="${mx > W * 0.6 ? 'end' : 'start'}">${esc(marca.texto)}</text>`;
  }
  return figura(id, titulo, defs, g, leyenda(series));
}

// Barras agrupadas o apiladas.
function barras({ id, titulo, etiquetas, series, apilado }) {
  const n = etiquetas.length, tot = etiquetas.map((_, i) => series.reduce((a, s) => a + s.valores[i], 0));
  const max = apilado ? Math.max(0, ...tot) : Math.max(0, ...series.flatMap((s) => s.valores));
  if (!(max > 0)) return VACIO;
  const { max: tope, paso } = escala(max), Y = (v) => T + ih - (v / tope) * ih, gw = iw / n;
  let g = grilla(tope, paso, Y);
  etiquetas.forEach((e, i) => {
    const cx = L + gw * i + gw / 2;
    g += `<text class="ax" x="${cx}" y="${H - 16}" text-anchor="middle">${esc(cortar(e, 10))}</text>`;
    if (apilado) {
      const bw = Math.min(48, gw * 0.62); let acum = 0;
      series.forEach((s) => {
        const v = s.valores[i]; if (v <= 0) return;
        const y = Y(acum + v), h = Y(acum) - y; acum += v;
        g += `<rect class="barra" x="${cx - bw / 2}" y="${y}" width="${bw}" height="${Math.max(h, 1)}" rx="4" fill="${s.color}" stroke="#fff" stroke-width="1.5" data-tip="${esc(e)} · ${esc(s.nombre)}: ${peso(v)} (total ${peso(tot[i])})"/>`;
      });
    } else {
      const bw = Math.min(30, (gw * 0.7) / series.length), tw = bw * series.length + 4 * (series.length - 1);
      series.forEach((s, k) => {
        const v = s.valores[i], y = Y(v);
        g += `<rect class="barra" x="${cx - tw / 2 + k * (bw + 4)}" y="${y}" width="${bw}" height="${Math.max(Y(0) - y, 1)}" rx="5" fill="${s.color}" data-tip="${esc(e)} · ${esc(s.nombre)}: ${peso(v)}"/>`;
      });
    }
  });
  return figura(id, titulo, '', g, leyenda(series));
}

// Agrupa las partes más chicas en "Otros" para que el gráfico se entienda.
function agrupar(partes, n = 7) {
  const o = partes.filter((p) => p.valor > 0).sort((a, b) => b.valor - a.valor);
  if (o.length <= n) return o;
  return [...o.slice(0, n - 1), { nombre: 'Otros', valor: o.slice(n - 1).reduce((a, p) => a + p.valor, 0) }];
}

// Anillo con leyenda de montos y porcentajes.
function donut({ id, titulo, partes, centro = {}, sinLeyenda }) {
  const lista = partes.filter((p) => p.valor > 0).map((p, i) => ({ ...p, color: p.color || PALETA[i % PALETA.length] }));
  const total = lista.reduce((a, p) => a + p.valor, 0);
  if (!(total > 0)) return VACIO;
  const r = 84, C = 2 * Math.PI * r, gap = lista.length > 1 ? 3 : 0;
  let acum = 0, seg = '';
  lista.forEach((p) => {
    const len = (p.valor / total) * C;
    seg += `<circle class="seg" cx="120" cy="120" r="${r}" stroke="${p.color}" stroke-dasharray="${Math.max(len - gap, 0.5).toFixed(2)} ${(C - len + gap).toFixed(2)}" stroke-dashoffset="${(-acum).toFixed(2)}" transform="rotate(-90 120 120)" data-tip="${esc(p.nombre)}: ${peso(p.valor)} (${Math.round((p.valor / total) * 100)}%)"/>`;
    acum += len;
  });
  const cv = centro.v || '$ ' + corto(total);
  const svg = `<svg viewBox="0 0 240 240" role="img" aria-label="${esc(titulo)}">${seg}<text class="dc-v" x="120" y="123" text-anchor="middle">${esc(cv)}</text><text class="dc-t" x="120" y="144" text-anchor="middle">${esc(centro.t || 'Total')}</text></svg>`;
  const items = lista.map((p) => `<li>${sw(p.color)}<span>${esc(p.nombre)}</span><b>${peso(p.valor)}</b><small>${Math.round((p.valor / total) * 100)}%</small></li>`).join('');
  return `<figure class="grafico${sinLeyenda ? '' : ' donutbox'}" id="${id}">${svg}${sinLeyenda ? '' : `<ul class="leyenda lv">${items}</ul>`}</figure>`;
}
module.exports = { linea, barras, donut, agrupar, peso, PALETA };
