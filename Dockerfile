# One image for both processes: `node dist/main.js` (API) and `node dist/worker.js`.
FROM node:24-slim AS base
WORKDIR /app
# Prisma's migration engine needs OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build

FROM base
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY prisma/schema ./prisma/schema
COPY prisma/migrations ./prisma/migrations
COPY prisma.config.ts ./
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
