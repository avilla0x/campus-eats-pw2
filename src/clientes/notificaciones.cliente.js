// src/clientes/notificaciones.cliente.js — cliente HTTP hacia servicios/notificaciones (puerto 4002)
// Mismos nombres y parámetros que antes (enviarConfirmacionPedido, enviarSms): a pedidos.service.js
// no le importa si es una llamada local o de red, solo que las promesas se resuelvan o rechacen.

const NOTIFICACIONES_URL = process.env.NOTIFICACIONES_URL ?? 'http://localhost:4002';
const TOKEN_INTERNO = process.env.TOKEN_INTERNO;
const TIEMPO_LIMITE_MS = 3000;

async function post(ruta, cuerpo) {
  const control = new AbortController();
  const limite = setTimeout(() => control.abort(), TIEMPO_LIMITE_MS);

  try {
    const respuesta = await fetch(`${NOTIFICACIONES_URL}${ruta}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-servicio-token': TOKEN_INTERNO,
      },
      body: JSON.stringify(cuerpo),
      signal: control.signal,
    });

    if (!respuesta.ok) {
      throw new Error(`notificaciones respondió ${respuesta.status}`);
    }
    return respuesta.json();
  } finally {
    clearTimeout(limite);
  }
}

export function enviarConfirmacionPedido(destinatario, pedido) {
  return post('/notificaciones/email-pedido', { destinatario, pedido });
}

export function enviarSms(telefono, mensaje) {
  return post('/notificaciones/sms', { telefono, mensaje });
}
