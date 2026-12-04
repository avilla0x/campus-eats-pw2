# Dockerfile — la imagen del core (semana 12)
# 1. Imagen base: Node 24 sobre Alpine, un Linux mínimo
FROM node:24-alpine
# 2. Todo lo que sigue pasa dentro de /app, en el contenedor
WORKDIR /app
# 3. Primero SOLO lo que define las dependencias: si cambia el código pero no esto,
#    Docker reutiliza la capa del npm ci. prisma/ y prisma7.config.ts van aquí
#    porque el postinstall corre "prisma generate"
COPY package.json package-lock.json prisma7.config.ts ./
COPY prisma ./prisma
# 4. Instala exactamente lo del package-lock.json
RUN npm ci
# 5. Ahora sí, el código
COPY . .
# 6. Documenta el puerto en el que escucha el proceso
EXPOSE 4001
# 7. Arranque: aplica las migraciones pendientes y levanta el servidor
CMD ["sh", "-c", "npx prisma migrate deploy && node src/server.js"]
