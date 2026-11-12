// src/server.js — solo arranca
import http from 'node:http';
import app from './app.js';
import { iniciarTiempoReal } from './tiemporeal.js';

const servidor = http.createServer(app); // Express atiende las peticiones HTTP…
iniciarTiempoReal(servidor);             // …y Socket.IO, las conexiones /socket.io/ del MISMO servidor

const PUERTO = process.env.PORT ?? 3000;
servidor.listen(PUERTO, () => {
  console.log(`CampusEats API en http://localhost:${PUERTO}`);
});