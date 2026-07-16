# ---- Build Stage ----
FROM golang:1.23-alpine AS builder

RUN apk add --no-cache git

WORKDIR /workspace

# Copy shared proto dependency first (for layer caching)
COPY shared/proto/ shared/proto/

# Copy service module files and download deps
COPY services/order-service/go.mod services/order-service/go.sum services/order-service/
WORKDIR /workspace/services/order-service
RUN go mod download

# Copy service source and compile a static binary
COPY services/order-service/ .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /order-service .

# ---- Runtime Stage ----
FROM gcr.io/distroless/static-debian12:nonroot

COPY --from=builder /order-service /order-service

EXPOSE 50051

ENTRYPOINT ["/order-service"]
