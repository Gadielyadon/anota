// Límite simple en memoria: máximo de intentos por IP en una ventana de minutos.
module.exports = (max, minutos, vista, mensaje, extra = {}) => {
  const hits = new Map();
  return (req, res, next) => {
    const ahora = Date.now(), ventana = minutos * 60000;
    for (const [k, v] of hits) if (ahora - v.t > ventana) hits.delete(k);
    const h = hits.get(req.ip) || { n: 0, t: ahora };
    h.n++; hits.set(req.ip, h);
    if (h.n > max) return res.status(429).render(vista, { error: mensaje, ...extra });
    next();
  };
};
