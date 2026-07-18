# ---- Builder Stage ----
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files and install dependencies
COPY services/authentication-service/package.json services/authentication-service/package-lock.json ./services/authentication-service/
RUN cd services/authentication-service && npm ci

# Copy source code and build
COPY services/authentication-service/tsconfig.json ./services/authentication-service/
COPY services/authentication-service/src/ ./services/authentication-service/src/
RUN cd services/authentication-service && npm run build

# ---- Production Stage ----
FROM node:20-alpine

WORKDIR /app

# Copy package files and install production dependencies
COPY services/authentication-service/package.json services/authentication-service/package-lock.json ./services/authentication-service/
RUN cd services/authentication-service && npm ci --omit=dev

# Copy build output
COPY --from=builder /app/services/authentication-service/dist/ ./services/authentication-service/dist/

# Copy shared proto files
COPY shared/proto/ ./shared/proto/

EXPOSE 3005
EXPOSE 50054

CMD ["node", "services/authentication-service/dist/main.js"]
