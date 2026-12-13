// Tooltips de los gráficos: al pasar el mouse o tocar un punto, barra o sector.
document.querySelectorAll('.grafico').forEach((fig) => {
  const tip = document.createElement('div');
  tip.className = 'tip'; tip.hidden = true; fig.appendChild(tip);
  const mover = (e) => {
    const t = e.target.closest('[data-tip]');
    if (!t) { tip.hidden = true; return; }
    const r = fig.getBoundingClientRect();
    tip.textContent = t.dataset.tip; tip.hidden = false;
    tip.style.left = Math.min(Math.max(e.clientX - r.left, 70), r.width - 70) + 'px';
    tip.style.top = e.clientY - r.top + 'px';
  };
  fig.addEventListener('pointermove', mover);
  fig.addEventListener('pointerdown', mover);
  fig.addEventListener('pointerleave', () => { tip.hidden = true; });
});
