# ---- Builder Stage ----
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files and install dependencies
COPY services/recommendation-subgraph/package.json services/recommendation-subgraph/package-lock.json ./services/recommendation-subgraph/
RUN cd services/recommendation-subgraph && npm ci

# Copy source code and build
COPY services/recommendation-subgraph/tsconfig.json ./services/recommendation-subgraph/
COPY services/recommendation-subgraph/src/ ./services/recommendation-subgraph/src/
RUN cd services/recommendation-subgraph && npm run build

# ---- Production Stage ----
FROM node:20-alpine

WORKDIR /app

# Copy package files and install production dependencies
COPY services/recommendation-subgraph/package.json services/recommendation-subgraph/package-lock.json ./services/recommendation-subgraph/
RUN cd services/recommendation-subgraph && npm ci --omit=dev

# Copy build output
COPY --from=builder /app/services/recommendation-subgraph/dist/ ./services/recommendation-subgraph/dist/

EXPOSE 3004

CMD ["node", "services/recommendation-subgraph/dist/main.js"]
