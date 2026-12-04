// servicios/gateway/src/server.js — única puerta pública (puerto 3000, el de siempre en este proyecto)
import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import morgan from 'morgan';
import { createProxyMiddleware } from 'http-proxy-middleware';

const CORE = process.env.CORE_URL ?? 'http://localhost:4001';
const NOTIFICACIONES = process.env.NOTIFICACIONES_URL ?? 'http://localhost:4002';
const PAGOS = process.env.PAGOS_URL ?? 'http://localhost:4003';

const app = express();
app.use(morgan('dev'));

async function consultarSalud(url) {
  const control = new AbortController();
  const limite = setTimeout(() => control.abort(), 2000);
  try {
    const respuesta = await fetch(`${url}/salud`, { signal: control.signal });
    if (!respuesta.ok) throw new Error(`status ${respuesta.status}`);
    return true;
  } finally {
    clearTimeout(limite);
  }
}

// Paso 8, reto 1: la salud de TODO el sistema. Promise.allSettled, nunca Promise.all,
// para que un servicio caído no tumbe la respuesta de los otros dos. Los monitores
// leen el código de estado, no el cuerpo: por eso el 503 cuando falta alguno.
app.get('/salud', async (req, res) => {
  const [core, notificaciones, pagos] = await Promise.allSettled([
    consultarSalud(CORE),
    consultarSalud(NOTIFICACIONES),
    consultarSalud(PAGOS),
  ]);

  const servicios = {
    core: core.status === 'fulfilled' ? 'ok' : 'caido',
    notificaciones: notificaciones.status === 'fulfilled' ? 'ok' : 'caido',
    pagos: pagos.status === 'fulfilled' ? 'ok' : 'caido',
  };

  const todoBien = Object.values(servicios).every((estado) => estado === 'ok');
  res.status(todoBien ? 200 : 503).json({ gateway: 'ok', servicios });
});

app.get('/', (req, res) => res.json({ nombre: 'CampusEats Gateway', core: CORE }));

// Sin express.json(): un proxy reenvía el cuerpo tal cual llega. Leerlo aquí
// dejaría al core con una petición vacía.
const haciaCore = createProxyMiddleware({
  target: CORE,
  changeOrigin: true,
  pathFilter: ['/api', '/socket.io', '/imagenes', '/cliente.html', '/admin.html'],
});

app.use(haciaCore);

// Notificaciones y pagos nunca se exponen aquí: desde afuera no existen.
app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada en el gateway' }));

const PUERTO = process.env.PORT ?? 3000;
const servidor = http.createServer(app);

// El upgrade de WebSocket no pasa por Express: hay que entregárselo al proxy a mano,
// o Socket.IO se queda pegado en polling.
servidor.on('upgrade', haciaCore.upgrade);

servidor.listen(PUERTO, () => {
  console.log(`Gateway en http://localhost:${PUERTO} → core en ${CORE}`);
});
