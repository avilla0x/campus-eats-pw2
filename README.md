# CampusEats

API REST para el proyecto de Programación Web 2 (hasta semana 10: tiempo real con Socket.IO). Node.js + Express + Prisma 7 + PostgreSQL.

## Arranque desde cero

1. Instalar dependencias:
   ```
   npm install
   ```
2. Crear el contenedor de PostgreSQL (puerto 5433 → 5432):
   ```
   docker run --name campuseats-db -e POSTGRES_USER=campuseats -e POSTGRES_PASSWORD=campuseats -e POSTGRES_DB=campuseats -p 5433:5432 -d postgres:16
   ```
3. Copiar `.env.example` a `.env` y ajustar usuario/clave/puerto si es necesario.
4. Aplicar las migraciones:
   ```
   npx prisma migrate deploy
   ```
5. Cargar los datos de ejemplo (re-ejecutable, usa `upsert`):
   ```
   npx prisma db seed
   ```
6. Levantar la API en modo desarrollo (http://localhost:3000):
   ```
   npm run dev
   ```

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

- **Correo de confirmación** (`src/services/email.service.js`): al crear un pedido, se envía fuera de la transacción y sin bloquear la respuesta (`.catch()`, nunca `await`). Usa Ethereal en desarrollo — variables `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` (ver `.env.example`). La vista previa del correo queda en la consola del servidor.
- **Fotos de producto** (`src/middlewares/subirImagen.js`): `POST /api/productos/:id/imagen`, máximo 2 MB, solo JPG/PNG/WebP. Se guardan en `uploads/productos` (fuera de git) y se sirven en `/imagenes/productos/<archivo>`.
- **SMS cuando el pedido pasa a LISTO** (`src/services/sms.service.js`): requiere que el usuario tenga `telefono`. `SMS_PROVIDER=simulado` (por defecto) solo imprime en consola; `SMS_PROVIDER=twilio` usa `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` y `TWILIO_FROM_NUMBER`.
- **Precio en dólares** (`src/services/tasas.service.js`): `GET /api/productos/:id/precio-usd` consulta `TASAS_API_URL` (por defecto `open.er-api.com`) con timeout de 3 s; si el tercero falla o se demora, responde `usd: null, fuente: "no-disponible"` en vez de un 500. `tercero-lento.mjs` simula un tercero lento en el puerto 4001 para probar el timeout.

## Autenticación (semana 8)

- JWT por header `Authorization: Bearer <token>`. El token se firma con `JWT_SECRET` y expira según `JWT_EXPIRA` (ver `.env.example`).
- Las contraseñas se guardan con `bcrypt` (nunca en texto plano); el `passwordHash` nunca sale en una respuesta.
- La identidad de quien hace la petición sale siempre del token (`req.usuario`), nunca del body.
- Usuarios de ejemplo tras el seed: `admin@campuseats.co` / `admin1234` (ADMIN) y `ana@ucaldas.edu.co` / `ana12345` (CLIENTE).

La colección de Postman está en `docs/postman/` (productos, pedidos, auth y servicios externos).
