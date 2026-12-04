# CampusEats

API REST para el proyecto de Programación Web 2 (hasta semana 12: microservicios, Docker y Redis). Node.js + Express + Prisma 7 + PostgreSQL.

## Cómo levantarlo

Requisitos: Docker Desktop abierto y los puertos **3000** (gateway) y **8080** (Adminer) libres. No hace falta instalar Node ni PostgreSQL.

1. Crear los archivos de entorno a partir de los ejemplos (sirven tal cual para probar):
   ```
   cp .env.example .env
   cp servicios/notificaciones/.env.example servicios/notificaciones/.env
   cp servicios/pagos/.env.example servicios/pagos/.env
   cp servicios/gateway/.env.example servicios/gateway/.env
   ```
2. Levantar todo:
   ```
   docker compose up --build -d
   ```
3. Sembrar la base (la de compose nace vacía):
   ```
   docker compose exec core npx prisma db seed
   ```
4. La API queda en http://localhost:3000. Usuarios de prueba: `admin@campuseats.co` / `admin1234` (ADMIN) y `ana@ucaldas.edu.co` / `ana12345` (CLIENTE). Salud del sistema: http://localhost:3000/salud
5. Páginas de tiempo real: http://localhost:3000/cliente.html y http://localhost:3000/admin.html
6. Adminer: http://localhost:8080 (Sistema PostgreSQL, Servidor `db`, Usuario, Contraseña y Base: `campuseats`).

Apagar: `docker compose down` · Borrar también los datos: `docker compose down -v` · Ver la consola de un servicio: `docker compose logs -f core`

Correo: con las credenciales de ejemplo el envío falla (queda registrado en `docker compose logs notificaciones`) y el pedido se crea igual. Para ver la vista previa, pon en `servicios/notificaciones/.env` credenciales de https://ethereal.email y ejecuta `docker compose up -d`.

### Sin Docker (desarrollo con nodemon)

Necesita Node 24 y un PostgreSQL propio:

```
docker run --name campuseats-db -e POSTGRES_USER=campuseats -e POSTGRES_PASSWORD=campuseats -e POSTGRES_DB=campuseats -p 5433:5432 -d postgres:16
npm install
npx prisma migrate deploy
npx prisma db seed
```

Después, en 4 terminales (cada servicio con su `npm install` y su `.env`):

```
npm run dev                                    # core, puerto 4001
cd servicios/notificaciones && npm run dev      # puerto 4002
cd servicios/pagos && npm run dev               # puerto 4003
cd servicios/gateway && npm run dev             # puerto 3000
```

Redis es opcional en este modo: sin él, el reporte se lee de PostgreSQL.

## Docker y Redis (semana 12)

| Pieza | Imagen / carpeta | Puerto | Publicado | Guarda datos |
|---|---|---|---|---|
| gateway | `servicios/gateway` | 3000 | **sí** | no |
| core | raíz | 4001 | no | volumen `fotos` |
| notificaciones | `servicios/notificaciones` | 4002 | no | no |
| pagos | `servicios/pagos` | 4003 | no | no |
| db | `postgres:16` | 5432 | no | volumen `datos_pg` |
| cache | `redis:7-alpine` | 6379 | no | no |
| adminer | `adminer` | 8080 | sí | no |

- Dentro de la red de compose cada servicio se llama por su nombre (`db`, `cache`, `core`...); esas URLs se sobrescriben en `environment`, así el `.env` sigue sirviendo para `npm run dev`.
- El core espera a que `db` esté *healthy* y el gateway a que el core esté *healthy* (usa `GET /salud`).
- `GET /api/reportes/ventas-dia` se guarda 60 s en Redis (`origen: "cache"` o `"postgres"`). Crear un pedido borra esa clave. Cancelar un pedido no la borra: el reporte puede tardar hasta 60 s en reflejarlo.
- Experimentos, tiempos y respuestas: [docs/semana12-notas.md](docs/semana12-notas.md).

## Estructura

```
src/
├── server.js        # arranca el servidor
├── app.js           # configura Express (middlewares y rutas)
├── db.js            # instancia única de PrismaClient
├── errores.js       # ErrorHttp y fábricas (noEncontrado, conflicto, datosInvalidos)
├── routes/          # mapa de URLs -> controllers
├── controllers/     # traduce HTTP <-> negocio, siempre con next(error)
├── services/        # reglas de negocio, no conocen req/res
└── middlewares/      # validar.js (express-validator) y errores.js (manejador central)
```

## Endpoints

- `POST /api/auth/registro`, `POST /api/auth/login` (público)
- `GET /api/productos`, `GET /api/productos/:id` (público) · `POST/PUT/DELETE /api/productos/:id`, `PATCH /api/productos/:id/stock` (ADMIN)
- `POST /api/pedidos` (autenticado) · `GET /api/pedidos/mios` (autenticado) · `GET /api/pedidos` (ADMIN) · `GET /api/pedidos/:id` (dueño o ADMIN) · `PATCH /api/pedidos/:id/estado` (ADMIN)
- `GET/POST /api/usuarios`, `GET /api/usuarios/:id` (ADMIN)
- `GET /api/reportes/ventas-dia` (ADMIN)
- `POST /api/productos/:id/imagen` (ADMIN, `multipart/form-data` con campo `imagen`)
- `GET /api/productos/:id/precio-usd` (público)

## Microservicios (semana 11)

El monolito se partió en 4 procesos independientes, cada uno con su propio `package.json` y `.env`:

```
                         INTERNET
                            │
                            ▼
                    ┌───────────────┐
                    │    GATEWAY    │  puerto 3000 (el público de siempre)
                    │ servicios/gateway │  único punto de entrada: Postman,
                    └───────┬───────┘  cliente.html, admin.html hablan aquí
                            │  reenvía SOLO /api, /socket.io, /imagenes,
                            │  /cliente.html, /admin.html (+ upgrade de WS)
                            ▼
                    ┌───────────────┐
                    │     CORE      │  puerto 4001
                    │   (src/)      │  Express + Socket.IO + Prisma + Postgres
                    └───┬───────┬───┘
            TOKEN_INTERNO│       │TOKEN_INTERNO
            x-servicio-token     x-servicio-token
                    ▼               ▼
         ┌─────────────────┐  ┌─────────────────┐
         │  NOTIFICACIONES │  │      PAGOS      │
         │  puerto 4002    │  │   puerto 4003   │
         │  (fire-and-     │  │  (SE ESPERA la  │
         │   forget, con   │  │   respuesta:    │
         │   .catch())     │  │  sin cobro no   │
         │                 │  │   hay venta)    │
         └─────────────────┘  └─────────────────┘
```

Notificaciones y pagos **nunca** se exponen al público: el gateway no tiene rutas que los reenvíen, así que no existen desde afuera aunque estén corriendo. Lo único que de verdad los protege no es el `TOKEN_INTERNO` (que protege poco: basta con que se filtre una vez) sino que sus puertos no sean alcanzables desde internet.

### Qué pasa si cada servicio cae

| Si se cae... | Pasa esto | Por qué |
|---|---|---|
| **Notificaciones** | El pedido se crea igual (`201`). El correo/SMS simplemente no sale; el core registra el error en su consola y sigue. | La llamada es *fire-and-forget* con `.catch()` — nunca se espera su respuesta para responderle a Ana (paso 3, experimento 1). |
| **Pagos** | Ningún pedido nuevo se puede crear: el cliente recibe `503` ("No se pudo procesar el pago en este momento"). Los pedidos que ya existían siguen consultándose sin problema. | Al contrario que notificaciones, aquí **sí se espera** la respuesta — sin cobro no hay venta (paso 5). |
| **Core** | Todo responde `404`/error de conexión desde el gateway; notificaciones y pagos quedan vivos pero sin nadie que los llame. `GET /salud` del gateway marca `core: "caido"` y responde `503` general. | El core es el único que toca la base de datos y el único al que el gateway le reenvía `/api`. |
| **Gateway** | Nada entra desde afuera (Postman, `cliente.html`, `admin.html` dejan de conectar), aunque los otros tres sigan corriendo perfectamente entre ellos. | Es la única puerta pública; sin él, el sistema queda vivo pero inalcanzable. |

Un pedido que cobra bien pero no se puede crear (por ejemplo, stock insuficiente) **no se queda con la plata cobrada**: `pedidos.service.js` pide el reembolso automáticamente a `pagos` en el `catch` de la transacción (paso 8, reto 2) — probado en vivo pidiendo 36 empanadas cuando había 35: cobro aprobado, pedido rechazado con `409`, reembolso silencioso.

### Lo que se probó a propósito (y se restauró después)

- **Paso 3** (fallas de red con notificaciones): servicio apagado → `201` igual, error solo en consola. Token interno distinto → `201` igual, el core registra que notificaciones respondió `401`. Servicio que nunca responde (`experimentos/hoyo-negro.mjs`) → con el timeout de 3 s, el core se libera solo y Ana nunca lo nota; sin el timeout, las peticiones se quedan colgadas indefinidamente (conexiones y memoria que no se liberan). Promesa sin `.catch()` → Ana recibe su `201`, pero el proceso del core se cae un instante después por un rechazo no manejado.
- **Paso 7** (trampas del gateway): agregar `express.json()` antes del proxy rompe cualquier petición con cuerpo (se queda colgada) porque el stream del body ya se consumió. Comentar el `servidor.on('upgrade', ...)` hace que el WebSocket nunca pase — Socket.IO cae en silencio a `polling` por HTTP, que sigue funcionando pero es más lento y no se nota a simple vista. Pegarle directo a `notificaciones` sin pasar por el gateway sí funciona con el token correcto (`202`) y se rechaza sin él (`401`) — pero por el gateway esa ruta ni existe (`404`), que es la protección real.

## Tiempo real (semana 10)

- **Socket.IO montado en el mismo servidor** (`src/server.js` + `src/tiemporeal.js`): el servidor HTTP se crea manualmente con `http.createServer(app)` y Express y Socket.IO comparten el mismo puerto.
- **Autenticación en el handshake**: el JWT de la semana 8 viaja en `auth.token` (sin el prefijo `Bearer`) y se verifica en `io.use` antes de aceptar la conexión. Sin token o con token inválido, la conexión se rechaza (`connect_error`).
- **Salas (rooms)**, decididas siempre por el servidor a partir del token, nunca por un dato que mande el cliente: `usuario:<id>` (uno por cliente) y `admins` (todos los ADMIN).
- **Eventos emitidos desde `pedidos.service.js`**, siempre después de guardar en la base de datos:
  - `pedido:nuevo` → sala `admins`. Lo recibe la cocina cuando se crea un pedido. **Quién NO debe recibirlo:** el cliente que lo creó ni ningún otro cliente — solo quienes el servidor unió a la sala `admins` por tener `rol: ADMIN` en su token.
  - `pedido:estado` → sala `usuario:<id>` del dueño del pedido. **Quién NO debe recibirlo:** cualquier otro cliente distinto del dueño, aunque esté conectado al mismo tiempo (por ejemplo, Beto nunca ve los cambios de los pedidos de Ana).
- **Páginas de demostración** en `public/` (servidas como estáticos por Express): `cliente.html` carga el estado inicial por REST (`GET /api/pedidos/mios`) y usa el socket solo para actualizar lo que ya está en pantalla; `admin.html` escucha `pedido:nuevo`, `pedido:estado` y `mensaje-cliente` para el tablero de cocina. Socket.IO no guarda historial: lo que pasó mientras el cliente estaba desconectado solo se recupera por REST, nunca por el socket.
- **Reto 1 (preguntar a la cocina)**: desde `cliente.html` se emite `ping-cocina` con el texto; el servidor (`src/tiemporeal.js`) valida que sea texto no vacío, toma el `de` del token (nunca del navegador) y reenvía `mensaje-cliente` a la sala `admins`.
- **Reto 2 (tablero completo del admin)**: al cambiar el estado de un pedido, además de avisar al dueño también se avisa a la sala `admins` (incluyendo el `usuarioId`, que el admin necesita para saber de quién es el pedido; Ana no lo necesita porque su propia sala ya la identifica).

## Servicios externos (semana 9)

- **Correo de confirmación**: al crear un pedido, se envía fuera de la transacción y sin bloquear la respuesta (`.catch()`, nunca `await`). Usa Ethereal en desarrollo — variables `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`. Desde la semana 11 este código vive en `servicios/notificaciones/`, no en el core (ver [Microservicios](#microservicios-semana-11)). La vista previa del correo queda en la consola de ese servicio.
- **Fotos de producto** (`src/middlewares/subirImagen.js`): `POST /api/productos/:id/imagen`, máximo 2 MB, solo JPG/PNG/WebP. Se guardan en `uploads/productos` (fuera de git) y se sirven en `/imagenes/productos/<archivo>`.
- **SMS cuando el pedido pasa a LISTO**: requiere que el usuario tenga `telefono`. `SMS_PROVIDER=simulado` (por defecto) solo imprime en consola; `SMS_PROVIDER=twilio` usa `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` y `TWILIO_FROM_NUMBER`. Desde la semana 11 también vive en `servicios/notificaciones/`.
- **Precio en dólares** (`src/services/tasas.service.js`): `GET /api/productos/:id/precio-usd` consulta `TASAS_API_URL` (por defecto `open.er-api.com`) con timeout de 3 s; si el tercero falla o se demora, responde `usd: null, fuente: "no-disponible"` en vez de un 500. `tercero-lento.mjs` simula un tercero lento en el puerto 4001 para probar el timeout (no confundir con el core, que desde la semana 11 también usa el 4001 — no se corren al mismo tiempo).

## Autenticación (semana 8)

- JWT por header `Authorization: Bearer <token>`. El token se firma con `JWT_SECRET` y expira según `JWT_EXPIRA` (ver `.env.example`).
- Las contraseñas se guardan con `bcrypt` (nunca en texto plano); el `passwordHash` nunca sale en una respuesta.
- La identidad de quien hace la petición sale siempre del token (`req.usuario`), nunca del body.
- Usuarios de ejemplo tras el seed: `admin@campuseats.co` / `admin1234` (ADMIN) y `ana@ucaldas.edu.co` / `ana12345` (CLIENTE).

Las colecciones de Postman están en `docs/postman/`. La de las semanas 11 y 12 (`CampusEats-Semana11-12-Gateway`) recorre el sistema entero por el gateway.
