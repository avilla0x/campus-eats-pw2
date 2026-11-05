// src/services/tasas.service.js — convierte un precio en pesos a dólares
// consultando una API de terceros. TASAS_API_URL es configurable (ver .env.example)
// para el ejercicio del "tercero lento": apúntalo a http://localhost:4001 sin tocar este archivo.
const URL_TASAS = process.env.TASAS_API_URL || 'https://open.er-api.com/v6/latest/USD';

export async function precioEnDolares(precioCop) {
  try {
    const respuesta = await fetch(URL_TASAS, { signal: AbortSignal.timeout(3000) });
    if (!respuesta.ok) throw new Error(`La API de tasas respondió ${respuesta.status}`);

    const datos = await respuesta.json();
    const copPorUsd = datos.rates?.COP;
    if (!copPorUsd) throw new Error('La API de tasas no trajo la tasa COP');

    return { usd: Number((precioCop / copPorUsd).toFixed(2)), fuente: 'open.er-api.com' };
  } catch (error) {
    // Degradamos en vez de romper la respuesta: el tercero no está bajo nuestro control.
    console.error('No se pudo consultar la tasa de cambio:', error.message);
    return { usd: null, fuente: 'no-disponible' };
  }
}
