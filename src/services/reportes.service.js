// src/services/reportes.service.js
import { claveVentasHoy, leer, guardar } from '../cache.js';
import { ventasDia } from './pedidos.service.js';

// Semana 12: el reporte es la consulta más pesada (agrega y agrupa) y se pide mucho.
// Se guarda en Redis 60 segundos: mientras tanto, nadie vuelve a molestar a PostgreSQL
export async function ventasDelDiaConCache() {
  const clave = claveVentasHoy();
  const guardado = await leer(clave);
  if (guardado) return { ...JSON.parse(guardado), origen: 'cache' };

  const datos = await ventasDia();
  await guardar(clave, JSON.stringify(datos), 60);
  return { ...datos, origen: 'postgres' };
}
