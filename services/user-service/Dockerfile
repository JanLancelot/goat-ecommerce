# ---- Builder Stage ----
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files and install dependencies
COPY services/user-service/package.json services/user-service/package-lock.json ./services/user-service/
RUN cd services/user-service && npm ci

# Copy source code and build
COPY services/user-service/tsconfig.json ./services/user-service/
COPY services/user-service/src/ ./services/user-service/src/
RUN cd services/user-service && npm run build

# ---- Production Stage ----
FROM node:20-alpine

WORKDIR /app

# Copy package files and install production dependencies
COPY services/user-service/package.json services/user-service/package-lock.json ./services/user-service/
RUN cd services/user-service && npm ci --omit=dev

# Copy build output
COPY --from=builder /app/services/user-service/dist/ ./services/user-service/dist/

# Copy shared proto files
COPY shared/proto/ ./shared/proto/

EXPOSE 3001

CMD ["node", "services/user-service/dist/main.js"]
