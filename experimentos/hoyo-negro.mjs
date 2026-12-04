// experimentos/hoyo-negro.mjs — simula un servicio que acepta la conexión pero nunca responde.
// Semana 11, paso 3, experimento 3: para ver qué protege (y qué no) el timeout del cliente HTTP.
import net from 'node:net';

const PUERTO = Number(process.argv[2] ?? 4002);

const servidor = net.createServer((socket) => {
  // Acepta la conexión TCP y no hace NADA: ni headers, ni body, ni cierre.
  // Así el fetch del core se queda esperando una respuesta que nunca llega.
});

servidor.listen(PUERTO, () => {
  console.log(`Hoyo negro escuchando en el puerto ${PUERTO} (nunca responde)`);
});
