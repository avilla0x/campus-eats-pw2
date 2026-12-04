// servicios/notificaciones/src/sms.service.js — avisa por SMS cuando el pedido pasa a LISTO (movido del core en la semana 11).
// Dos implementaciones de la misma interfaz enviarSms(telefono, mensaje):
// simulada (siempre disponible, no requiere cuenta) y Twilio (real).
// Cuál se usa lo decide SMS_PROVIDER en .env, igual que el correo decide por SMTP_*.

async function enviarSmsSimulado(telefono, mensaje) {
  console.log(`[SMS simulado] a ${telefono}: ${mensaje}`);
  return { proveedor: 'simulado', telefono, mensaje };
}

async function enviarSmsTwilio(telefono, mensaje) {
  // Import perezoso: así el proyecto no necesita el paquete 'twilio' instalado
  // cuando SMS_PROVIDER no es 'twilio' (que es el caso por defecto en clase).
  const { default: Twilio } = await import('twilio');
  const cliente = Twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  return cliente.messages.create({
    from: process.env.TWILIO_FROM_NUMBER,
    to: telefono,
    body: mensaje,
  });
}

export async function enviarSms(telefono, mensaje) {
  const implementacion = process.env.SMS_PROVIDER === 'twilio' ? enviarSmsTwilio : enviarSmsSimulado;
  return implementacion(telefono, mensaje);
}
