// src/controllers/reportes.controller.js
import * as servicio from '../services/reportes.service.js';

export async function ventasDia(req, res, next) {
  try {
    res.json(await servicio.ventasDelDiaConCache()); // semana 12: primero Redis
  } catch (error) {
    next(error);
  }
}
