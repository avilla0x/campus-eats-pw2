// servicios/pagos/src/server.js — pasarela de pagos simulada (puerto 4003)
// Reglas fijas para poder probar los dos caminos: aprobado y rechazado.
import 'dotenv/config';
import express from 'express';

const app = express();
app.use(express.json());

const CUPO = 100000; // cobros por encima de esto: el "banco" los rechaza (simulado)
const LATENCIA_MS = Number(process.env.LATENCIA_MS ?? 300); // una pasarela real tarda entre 300 y 800 ms

// En memoria: se pierde al reiniciar. Suficiente para el reto del reembolso.
const transacciones = new Map();

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ¿Estás vivo? Sin token: lo consulta el gateway
app.get('/salud', (req, res) => res.json({ servicio: 'pagos', ok: true }));

// Seguridad entre servicios: mismo secreto compartido que notificaciones
app.use((req, res, next) => {
  if (req.headers['x-servicio-token'] !== process.env.TOKEN_INTERNO) {
    return res.status(401).json({ error: 'Servicio no autorizado' });
  }
  next();
});

app.post('/pagos/cobrar', async (req, res) => {
  const { monto, referencia } = req.body ?? {};
  if (!Number.isInteger(monto) || monto <= 0 || !referencia) {
    return res.status(400).json({ error: 'monto (entero positivo) y referencia son obligatorios' });
  }

  await esperar(LATENCIA_MS); // simula el viaje de ida y vuelta al banco real

  // 402: el banco dijo que no. No es que el servicio falló (eso sería un 5xx).
  if (monto > CUPO) {
    console.log(`💳 RECHAZADO ${referencia}: $${monto}`);
    return res.status(402).json({ estado: 'RECHAZADO', motivo: 'Cupo insuficiente (simulado)' });
  }

  const transaccionId = `tx-${Date.now()}`;
  transacciones.set(transaccionId, { estado: 'APROBADO', monto, referencia });

  console.log(`💳 APROBADO ${referencia}: $${monto} → ${transaccionId}`);
  res.status(200).json({ estado: 'APROBADO', referencia, transaccionId });
});

app.post('/pagos/reembolsar', (req, res) => {
  const { transaccionId } = req.body ?? {};
  const transaccion = transacciones.get(transaccionId);

  if (!transaccion) return res.status(404).json({ error: 'Transacción no encontrada' });
  if (transaccion.estado === 'REEMBOLSADO') {
    return res.status(409).json({ error: 'La transacción ya estaba reembolsada' });
  }

  transaccion.estado = 'REEMBOLSADO';
  console.log(`↩️  REEMBOLSADO ${transaccionId}: $${transaccion.monto}`);
  res.status(200).json({ estado: 'REEMBOLSADO', transaccionId });
});

const PUERTO = process.env.PORT ?? 4003;
app.listen(PUERTO, (error) => {
  if (error) throw error; // Express 5: si el puerto está ocupado, el error llega aquí
  console.log(`Pagos en http://localhost:${PUERTO}`);
});
