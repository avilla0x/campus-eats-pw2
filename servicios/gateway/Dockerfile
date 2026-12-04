# servicios/gateway/Dockerfile — igual al del core, sin Prisma (este servicio no tiene base)
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
EXPOSE 3000
CMD ["node", "src/server.js"]
