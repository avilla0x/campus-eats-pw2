// tercero-lento.mjs — simula la API de tasas de cambio pero tardando de más.
// Ejercicio (semana 9, parte C): corre esto con `node tercero-lento.mjs` y en otra
// terminal pon TASAS_API_URL=http://localhost:4001 en el .env antes de levantar la API.
//   - Con AbortSignal.timeout(3000) en tasas.service.js: a los 3s responde usd: null.
//   - Comentando esa línea (tercero lento SIN timeout): la petición se queda colgada
//     hasta que este servidor responda (10s) — así se ve por qué el timeout es obligatorio.
import http from 'node:http';

const RETRASO_MS = 10_000;

const servidor = http.createServer((req, res) => {
  console.log(`[tercero-lento] petición recibida, respondiendo en ${RETRASO_MS / 1000}s...`);
  setTimeout(() => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ rates: { COP: 4000 } }));
  }, RETRASO_MS);
});

servidor.listen(4001, () => console.log('Tercero lento escuchando en http://localhost:4001'));
