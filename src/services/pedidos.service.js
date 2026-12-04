// src/services/pedidos.service.js
// Capa de negocio: pedidos, sus items y la transacción que los crea.
import { prisma } from '../db.js';
import { borrar, claveVentasHoy } from '../cache.js';
import { conflicto, noEncontrado, ErrorHttp } from '../errores.js';
import { cobrar, reembolsar } from '../clientes/pagos.cliente.js';
import { notificarUsuario, notificarAdmins } from '../tiemporeal.js';
// Semana 11: mismos nombres, otra procedencia. Ahora son peticiones HTTP al servicio de notificaciones
import { enviarConfirmacionPedido, enviarSms } from '../clientes/notificaciones.cliente.js';

const ESTADOS = ['RECIBIDO', 'PREPARANDO', 'LISTO', 'ENTREGADO', 'CANCELADO'];
const ESTADOS_FINALES = ['ENTREGADO', 'CANCELADO'];

const resumenPedido = {
  usuario: { select: { nombre: true, email: true, telefono: true } },
  items: { include: { producto: { select: { nombre: true } } } },
};

// Semana 11, paso 5: el total se calcula con los precios de la base ANTES de cobrar.
// Si cambia el stock entre este cálculo y la transacción, la transacción es la que decide
// (su updateMany con condición en el WHERE sigue siendo la única fuente de verdad del stock).
async function calcularTotal(items) {
  let total = 0;
  for (const { productoId, cantidad } of items) {
    const producto = await prisma.producto.findUnique({ where: { id: productoId } });
    if (!producto) throw noEncontrado(`Producto ${productoId}`);
    total += producto.precio * cantidad;
  }
  return total;
}

// Traduce las dos formas de "no se puede cobrar" a códigos que el cliente entienda:
// 402 = el banco dijo que no. 503 = pagos no contestó (caído, lento, o cualquier otra rareza).
async function cobrarPedido(usuarioId, total) {
  const referencia = `u${usuarioId}-${Date.now()}`;
  let pago;
  try {
    pago = await cobrar({ monto: total, referencia });
  } catch (error) {
    console.error('El servicio de pagos no respondió:', error.message);
    throw new ErrorHttp(503, 'No se pudo procesar el pago en este momento, intenta de nuevo');
  }

  if (!pago.aprobado) {
    throw new ErrorHttp(402, pago.motivo ?? 'El pago fue rechazado');
  }

  return pago;
}

export async function crear({ usuarioId, items }) {
  const total = await calcularTotal(items);
  const pago = await cobrarPedido(usuarioId, total);

  let pedido;
  try {
    pedido = await prisma.$transaction(async (tx) => {
      const itemsCreados = [];
      let totalTransaccion = 0;

      for (const { productoId, cantidad } of items) {
        const producto = await tx.producto.findUnique({ where: { id: productoId } });
        if (!producto) throw noEncontrado(`Producto ${productoId}`);

        const resultado = await tx.producto.updateMany({
          where: { id: productoId, stock: { gte: cantidad } }, // condición en el WHERE: evita la carrera
          data: { stock: { decrement: cantidad } },
        });
        if (resultado.count === 0) {
          throw conflicto(`Stock insuficiente de "${producto.nombre}": hay ${producto.stock} y se piden ${cantidad}`);
        }

        totalTransaccion += producto.precio * cantidad;
        itemsCreados.push({ productoId, cantidad, precioUnitario: producto.precio });
      }

      return tx.pedido.create({
        data: { usuarioId, total: totalTransaccion, pagoRef: pago.transaccionId, items: { create: itemsCreados } },
        include: resumenPedido,
      });
    });
  } catch (error) {
    // Reto 2: el cobro sí pasó, pero el pedido no se pudo crear (p. ej. 41 empanadas y hay 40).
    // Se pide la devolución sin bloquear el error original: Ana sigue viendo su 409 de siempre.
    reembolsar(pago.transaccionId).catch((errorReembolso) => {
      console.error('No se pudo reembolsar un cobro de un pedido fallido:', errorReembolso.message);
    });
    throw error;
  }

  // Semana 12, reto 2: con un pedido nuevo el reporte guardado deja de ser verdad.
  // Después del commit, sin await: si Redis falla, la venta no se entera.
  borrar(claveVentasHoy()).catch((error) => {
    console.error('No se pudo invalidar la caché de ventas:', error.message);
  });

  // Fuera de la transacción: si el correo falla, el pedido ya quedó creado (no se revierte por esto).
  enviarConfirmacionPedido(pedido.usuario.email, pedido).catch((error) => {
    console.error('No se pudo enviar el email de confirmación:', error.message || error.code);
  });

  // Aviso en tiempo real: solo la cocina (sala "admins") se entera de que hay un pedido nuevo.
  notificarAdmins('pedido:nuevo', pedido);

  return pedido;
}

export async function listar({ estado, pagina = 1, porPagina = 10, desde, usuarioId }) {
  const where = {
    ...(estado && { estado }),
    ...(desde && { creadoEn: { gte: new Date(desde) } }),
    ...(usuarioId && { usuarioId }),
  };

  const [datos, total] = await Promise.all([
    prisma.pedido.findMany({
      where,
      include: resumenPedido,
      orderBy: { creadoEn: 'desc' },
      skip: (pagina - 1) * porPagina,
      take: porPagina,
    }),
    prisma.pedido.count({ where }),
  ]);

  return { datos, paginacion: { pagina, porPagina, total, totalPaginas: Math.ceil(total / porPagina) } };
}

export async function buscarPorId(id) {
  const pedido = await prisma.pedido.findUnique({ where: { id }, include: resumenPedido });
  if (!pedido) throw noEncontrado('Pedido');
  return pedido;
}

export async function cambiarEstado(id, estado) {
  const pedido = await buscarPorId(id);
  if (ESTADOS_FINALES.includes(pedido.estado)) {
    throw conflicto(`Un pedido ${pedido.estado} ya no puede cambiar de estado`);
  }

  const actualizado = await prisma.pedido.update({ where: { id }, data: { estado }, include: resumenPedido });

  // Igual que el correo: fuera del flujo principal, no revierte el cambio de estado si falla.
  if (estado === 'LISTO' && actualizado.usuario.telefono) {
    enviarSms(actualizado.usuario.telefono, `¡Tu pedido #${actualizado.id} está listo para recoger!`).catch((error) => {
      console.error('No se pudo enviar el SMS de pedido listo:', error.message || error.code);
    });
  }

  // Aviso en tiempo real: el dueño del pedido (sala "usuario:<id>") lo recibe para actualizar su pantalla...
  notificarUsuario(actualizado.usuarioId, 'pedido:estado', actualizado);
  // ...y la cocina (sala "admins") también, para su tablero (reto 2). Ana no necesita el usuarioId
  // porque la sala ya la identifica; el admin sí, porque un solo evento le llega de cualquier cliente.
  notificarAdmins('pedido:estado', actualizado);

  return actualizado;
}

export async function ventasDia() {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  const filtroHoy = { creadoEn: { gte: hoy }, estado: { not: 'CANCELADO' } };

  const resumen = await prisma.pedido.aggregate({
    where: filtroHoy,
    _sum: { total: true },
    _count: { id: true },
  });

  const porProducto = await prisma.pedidoItem.groupBy({
    by: ['productoId'],
    where: { pedido: filtroHoy },
    _sum: { cantidad: true },
  });

  const productos = await prisma.producto.findMany({
    where: { id: { in: porProducto.map((p) => p.productoId) } },
    select: { id: true, nombre: true },
  });
  const nombrePorId = new Map(productos.map((p) => [p.id, p.nombre]));

  return {
    fecha: hoy.toISOString().slice(0, 10),
    totalVendido: resumen._sum.total ?? 0,
    pedidos: resumen._count.id,
    unidadesPorProducto: porProducto.map((p) => ({
      productoId: p.productoId,
      nombre: nombrePorId.get(p.productoId),
      unidades: p._sum.cantidad,
    })),
  };
}

export const ESTADOS_VALIDOS = ESTADOS;
export const TRANSICIONES_VALIDAS = ESTADOS.slice(1);
