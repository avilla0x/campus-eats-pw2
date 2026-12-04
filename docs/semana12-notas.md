# Semana 12 · Docker, compose y Redis (notas para sustentar)

Medido el 3-dic-2026 en Windows 11 con Docker 29.8.1. En este proyecto el gateway usa el puerto **3000** (la guía usa 4000) y la clave de la base de compose es `campuseats`.

## Ideas centrales

La imagen es la receta, el contenedor es el plato y el volumen es la nevera. Dentro de un contenedor, `localhost` es el contenedor. En el Dockerfile, lo que menos cambia va arriba. En compose los servicios se llaman por su nombre y solo la puerta publica un puerto. Una caché es más rápida, pero puede mentir.

## Paso 0 · Antes de Docker

Para ver un pedido había que encender 5 cosas: la base (`docker start campuseats-db`) y 4 terminales con `npm run dev` (core, notificaciones, pagos, gateway). Con compose es un comando. (Conteo según el README; no se volvió a arrancar en modo nodemon.)

## Paso 1 · El `localhost` que no es tu máquina

| Prueba | Resultado |
|---|---|
| `DATABASE_URL` con `localhost:5433` | `P1001: Can't reach database server`: no arranca (predicción C) |
| Con `host.docker.internal:5433` | **En esta máquina también dio P1001** |
| Con la IPv4 de `host.docker.internal` (192.168.65.254) y la clave real | Arranca: `No pending migrations to apply` y `/salud` ok |
| `--env-file .env` | `P1013: The provided database string is invalid` (no quita las comillas) |

Por qué falló `host.docker.internal`: resuelve a una IPv4 y a una IPv6; por TCP simple conecta, pero Prisma no llegó por la IPv6. Además, la clave de la base local no es la de `.env.example`. En compose no pasa: el core usa `db:5432`.

## Paso 2 · Caché de capas

| Caso | Guía | Aquí |
|---|---|---|
| Desde cero (`--no-cache`) | 27 s | 122,7 s |
| Sin cambios | 1 s | 1,4 s |
| Controller cambiado, orden correcto (`npm ci` CACHED) | < 1 s | 5,8 s |
| Controller cambiado, `COPY . .` arriba | 58–63 s | 81,4 s y 87,2 s |

Regla: lo que cambia menos va arriba; al cambiar una capa se rehacen todas las siguientes.

## Paso 3 · Tamaños

| Imagen | Disco | Contenido comprimido |
|---|---|---|
| core | 1,02 GB | 269 MB |
| notificaciones | 259 MB | 65,6 MB |
| gateway | 258 MB | 65,2 MB |
| pagos | 256 MB | 64,8 MB |

¿Por qué el core pesa casi cuatro veces más? Lleva Prisma (CLI y motor) y todas las dependencias, incluidas las de desarrollo, porque `prisma` está en `devDependencies` y se necesita al arrancar (`migrate deploy`). Los servicios usan `npm ci --omit=dev`.

## Paso 4 · Compose

`docker compose ps`: `db` y `core` *healthy*; solo `gateway` (3000) y `adminer` (8080) publican puertos. Por el gateway: `/salud` con todo ok; pedido de 2 almuerzos + 3 empanadas → 201, total 30000 y `pagoRef`; 9 almuerzos → 402; eventos `pedido:nuevo` (admin) y `pedido:estado` (Ana y admin); con `pagos` detenido → 503.

## Paso 5 · Experimentos

1. **Quién ve a quién.** Desde el core, `http://notificaciones:4002/salud` responde; `http://localhost:4002` desde el core da *Connection refused*; desde la máquina no responde porque notificaciones no tiene `ports`.
2. **`down` y `down -v`.** Tras `down` + `up` siguen los 5 productos (volumen `datos_pg`). Tras `down -v` + `up` → `[]`: las migraciones crean las tablas, pero nadie sembró.
3. **La foto.** Con el volumen `fotos`, tras `--force-recreate` responde 200. Sin volumen, 404: el archivo vivía en la capa escribible del contenedor.
4. **La hora** (predicción B). Core con `TZ`: `18:51:19 GMT-0500`. Contenedor sin `TZ`: `23:51:19 GMT+0000`. `date` dice UTC aunque exista `TZ`, porque Alpine no trae la tabla de zonas del sistema y Node sí trae la suya. Importa porque el "hoy" del reporte cambiaría a las 7 p. m.

## Paso 6 · Redis

| Llamada | origen | Tiempo |
|---|---|---|
| 1ª | postgres | 35 ms |
| 2ª | cache | 19 ms (6 ms en otra corrida) |

`KEYS` → `ventas:2026-12-03`; `TTL` → 59. Con `cache` detenido el reporte sigue respondiendo (`origen: postgres`) y el log dice `[redis] no disponible`.

Sin invalidación, un pedido nuevo antes de 60 s seguiría mostrando el número viejo (predicción B). No se reprodujo aquí porque el reto 2 ya está aplicado.

La clave usa la fecha en UTC (`toISOString`), como en la guía: después de las 7 p. m. de Colombia lleva la fecha del día siguiente. Solo afecta el nombre de la clave durante los 60 s que vive.

**¿Qué no tiene Redis que sí tiene PostgreSQL?** Tablas con relaciones, SQL, JOIN, restricciones y las transacciones con las que garantizamos stock y pedido juntos. Redis aquí solo responde "dame el valor de esta clave", desde memoria.

**Si borras el contenedor `cache`, ¿pierdes datos del negocio?** No. Todo lo que hay en la caché se vuelve a calcular desde PostgreSQL.

**¿Y si borras el volumen de `db`?** Sí: se pierden usuarios, productos y pedidos. El seed solo recupera los datos de ejemplo.

## Paso 7 · Retos

- **Core sano:** healthcheck con `node -e fetch(.../salud)` y `start_period`; el gateway arranca después de `core Healthy`.
- **Caché honesta:** `borrar()` después del commit, sin `await` y con `.catch`. Verificado: postgres → cache → pedido → postgres (un pedido más) → cache.

## Taller T0 · Inventario

| Pieza | Carpeta | Puerto | ¿Prisma? | Variables del `.env` | Qué cambia en la red |
|---|---|---|---|---|---|
| core | raíz | 4001 | sí | DATABASE_URL, PORT, JWT_SECRET, JWT_EXPIRA, NOTIFICACIONES_URL, PAGOS_URL, TOKEN_INTERNO, TASAS_API_URL, REDIS_URL | `localhost:5433` → `db:5432`; 4002 → `notificaciones:4002`; 4003 → `pagos:4003`; 6379 → `cache:6379` |
| notificaciones | servicios/notificaciones | 4002 | no | PORT, TOKEN_INTERNO, SMTP_*, SMS_PROVIDER, TWILIO_* | nada |
| pagos | servicios/pagos | 4003 | no | PORT, TOKEN_INTERNO, LATENCIA_MS | nada |
| gateway | servicios/gateway | 3000 | no | PORT, CORE_URL, NOTIFICACIONES_URL, PAGOS_URL | `localhost` → `core`, `notificaciones`, `pagos` |

## Pendiente antes de entregar

- [ ] T8 con un clon real desde GitHub, hecho por alguien que no escribió el README.
- [ ] Correr la colección de Postman por el gateway.
- [ ] Credenciales de Ethereal válidas (las actuales dan `535 Authentication failed`).
- [ ] Bingo de errores: provocados aquí P1001, P1013, capas perdidas, puerta cerrada, base vacía. Faltan: sin lockfile, puerto ocupado, falta un `.env`, caché vieja.
