// src/clientes/pagos.cliente.js — cliente HTTP hacia servicios/pagos (puerto 4003)
// A diferencia de notificaciones, aquí SÍ se espera la respuesta: sin cobro no hay venta.

const PAGOS_URL = process.env.PAGOS_URL ?? 'http://localhost:4003';
const TOKEN_INTERNO = process.env.TOKEN_INTERNO;
const TIEMPO_LIMITE_MS = 5000;

async function post(ruta, cuerpo) {
  const control = new AbortController();
  const limite = setTimeout(() => control.abort(), TIEMPO_LIMITE_MS);

  try {
    return await fetch(`${PAGOS_URL}${ruta}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-servicio-token': TOKEN_INTERNO,
      },
      body: JSON.stringify(cuerpo),
      signal: control.signal,
    });
  } finally {
    clearTimeout(limite);
  }
}

// 402 no es un fallo: es el banco diciendo que no. Solo una respuesta que no sea
// ni 200 ni 402 (caído, timeout, 500 del propio servicio) se trata como error.
export async function cobrar({ monto, referencia }) {
  const respuesta = await post('/pagos/cobrar', { monto, referencia });

  if (respuesta.status === 402) {
    const { motivo } = await respuesta.json();
    return { aprobado: false, motivo };
  }
  if (!respuesta.ok) {
    throw new Error(`pagos respondió ${respuesta.status}`);
  }

  const { transaccionId } = await respuesta.json();
  return { aprobado: true, transaccionId };
}

export async function reembolsar(transaccionId) {
  const respuesta = await post('/pagos/reembolsar', { transaccionId });
  if (!respuesta.ok) {
    throw new Error(`pagos respondió ${respuesta.status} al reembolsar`);
  }
  return respuesta.json();
}
