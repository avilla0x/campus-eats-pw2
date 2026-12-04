// src/cache.js — Redis como caché: una base clave → valor que vive en memoria
// Una sola conexión para toda la app, como con Prisma. La caché es una AYUDA:
// si Redis no está, la app sigue funcionando y lee de PostgreSQL (la fuente de verdad).
import 'dotenv/config';
import { createClient } from 'redis';

const cliente = createClient({ url: process.env.REDIS_URL ?? 'redis://localhost:6379' });

let avisado = false;
cliente.on('error', (err) => {
  if (!avisado) console.error('[redis] no disponible, se sigue sin caché:', err.message);
  avisado = true;
});
cliente.on('ready', () => {
  console.log('[redis] conectado');
  avisado = false;
});

cliente.connect().catch(() => {}); // sin await: el servidor no espera a Redis para arrancar

// La usan quien guarda (reportes) y quien invalida (pedidos): una sola definición
export const claveVentasHoy = () => `ventas:${new Date().toISOString().slice(0, 10)}`;

export async function leer(clave) {
  if (!cliente.isReady) return null; // sin Redis = "no está en caché"
  return cliente.get(clave);
}

export async function guardar(clave, valor, segundos) {
  if (!cliente.isReady) return;
  await cliente.set(clave, valor, { expiration: { type: 'EX', value: segundos } }); // caduca sola
}

export async function borrar(clave) {
  if (!cliente.isReady) return;
  await cliente.del(clave);
}
