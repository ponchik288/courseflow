# Образ усього застосунку: сервер Express віддає і API, і зібраний клієнт.

# Етап 1: збирання клієнта (React + Vite)
FROM node:22-slim AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# Етап 2: сервер разом зі зібраним клієнтом
FROM node:22-slim
# Prisma потребує OpenSSL, щоб зʼєднуватися з базою даних.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
COPY server/prisma ./prisma
RUN npm ci && npx prisma generate
COPY server/ ./
COPY --from=client /app/client/dist /app/client/dist

ENV PORT=3001 \
    CLIENT_DIST=/app/client/dist \
    TZ=Europe/Kyiv
EXPOSE 3001
# Перед запуском застосовуються міграції: база даних завжди відповідає версії коду.
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
