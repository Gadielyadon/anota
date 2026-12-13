let transporte;
const get = () => {
  if (!process.env.SMTP_HOST) return null;
  transporte ||= require('nodemailer').createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
  return transporte;
};
exports.enviarMail = async (to, subject, text) => {
  const t = get();
  if (!t) return console.log(`[correo sin SMTP configurado]\nPara: ${to}\n${subject}\n${text}\n`);
  await t.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, text });
};
