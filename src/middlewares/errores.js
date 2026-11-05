// src/middlewares/errores.js
// Manejador central de errores. Tiene 4 parámetros: así Express lo reconoce
// como middleware de errores. Se registra al FINAL de app.js.
import multer from 'multer';
import { ErrorHttp } from '../errores.js';

// eslint-disable-next-line no-unused-vars
export function manejarErrores(error, req, res, next) {
  // 1) Errores "nuestros": ya traen su código HTTP
  if (error instanceof ErrorHttp) {
    const cuerpo = { error: error.message };
    if (error.detalles) cuerpo.detalles = error.detalles;
    return res.status(error.codigo).json(cuerpo);
  }

  // 1.b) Errores de Multer (reto semana 9, paso 7): archivo grande -> 413,
  // campo/MIME equivocado (p. ej. PDF disfrazado de PNG) -> 400. Nunca deben
  // caer al catch-all de abajo como "error no controlado".
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'El archivo supera el tamaño máximo permitido (2 MB)' });
    }
    return res.status(400).json({ error: `Archivo inválido: ${error.message}` });
  }

  // 2) JSON malformado: lo lanza express.json() antes de llegar a las rutas
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON malformado' });
  }

  // 3) Cualquier otro error es inesperado: se registra en el servidor y
  //    al cliente se le da un mensaje genérico (nunca el stack trace)
  console.error(error);
  res.status(500).json({ error: 'Error interno del servidor' });
}
