# ---- Builder Stage ----
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files and install dependencies
COPY services/catalog-service/package.json services/catalog-service/package-lock.json ./services/catalog-service/
RUN cd services/catalog-service && npm ci --legacy-peer-deps

# Copy source code and build
COPY services/catalog-service/tsconfig.json ./services/catalog-service/
COPY services/catalog-service/src/ ./services/catalog-service/src/
RUN cd services/catalog-service && npm run build

# ---- Production Stage ----
FROM node:20-alpine

WORKDIR /app

# Copy package files and install production dependencies
COPY services/catalog-service/package.json services/catalog-service/package-lock.json ./services/catalog-service/
RUN cd services/catalog-service && npm ci --omit=dev --legacy-peer-deps

# Copy build output
COPY --from=builder /app/services/catalog-service/dist/ ./services/catalog-service/dist/

# Copy shared proto files
COPY shared/proto/ ./shared/proto/

EXPOSE 3006

CMD ["node", "services/catalog-service/dist/main.js"]
