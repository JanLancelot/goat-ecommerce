# ---- Builder Stage ----
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files and install dependencies
COPY services/order-subgraph/package.json services/order-subgraph/package-lock.json ./services/order-subgraph/
RUN cd services/order-subgraph && npm ci

# Copy source code and build
COPY services/order-subgraph/tsconfig.json ./services/order-subgraph/
COPY services/order-subgraph/src/ ./services/order-subgraph/src/
RUN cd services/order-subgraph && npm run build

# ---- Production Stage ----
FROM node:20-alpine

WORKDIR /app

# Copy package files and install production dependencies
COPY services/order-subgraph/package.json services/order-subgraph/package-lock.json ./services/order-subgraph/
RUN cd services/order-subgraph && npm ci --omit=dev

# Copy build output
COPY --from=builder /app/services/order-subgraph/dist/ ./services/order-subgraph/dist/

# Copy shared proto files
COPY shared/proto/ ./shared/proto/

EXPOSE 3003

CMD ["node", "services/order-subgraph/dist/main.js"]
