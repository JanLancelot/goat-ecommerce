# ---- Build Stage ----
FROM golang:1.23-alpine AS builder

RUN apk add --no-cache git

WORKDIR /workspace

# Copy shared proto dependency first (for layer caching)
COPY shared/proto/ shared/proto/

# Copy service module files and download deps
COPY services/payment-service/go.mod services/payment-service/go.sum services/payment-service/
WORKDIR /workspace/services/payment-service
RUN go mod download

# Copy service source and compile a static binary
COPY services/payment-service/ .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /payment-service .

# ---- Runtime Stage ----
FROM gcr.io/distroless/static-debian12:nonroot

COPY --from=builder /payment-service /payment-service

EXPOSE 50052

ENTRYPOINT ["/payment-service"]
