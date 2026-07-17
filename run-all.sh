#!/bin/bash

# Create logs directory
mkdir -p logs

echo "Starting microservices on host..."

# 1. User Service (NestJS)
# Listen: GraphQL port 3001, gRPC port 50053
echo "Starting User Service (NestJS)..."
cd services/user-service
npm run start:dev > ../../logs/user-service.log 2>&1 &
USER_PID=$!
cd ../..

# 2. Payment Service (Go)
# Listen: gRPC port 50052
echo "Starting Payment Service (Go)..."
cd services/payment-service
DB_SOURCE="postgres://postgres:password@localhost:5435/payments_db?sslmode=disable" PORT=":50052" go run . > ../../logs/payment-service.log 2>&1 &
PAYMENT_PID=$!
cd ../..

# 3. Order Service (Go)
# Listen: gRPC port 50051
echo "Starting Order Service (Go)..."
cd services/order-service
DB_SOURCE="postgres://postgres:password@localhost:5435/orders_db?sslmode=disable" PAYMENT_SERVICE_ADDR="localhost:50052" CATALOG_SERVICE_ADDR="localhost:50055" PORT=":50051" go run . > ../../logs/order-service.log 2>&1 &
ORDER_PID=$!
cd ../..

# 4. Recommendation Service (Python)
# Listen: REST port 8000
echo "Starting Recommendation Service (Python)..."
cd services/recommendation-service
QDRANT_HOST="localhost" QDRANT_PORT=6335 ./venv/bin/uvicorn main:app --port 8000 > ../../logs/recommendation-service.log 2>&1 &
REC_PID=$!
cd ../..

# 5. Notification Service (NestJS)
# Listen: Kafka Consumer
echo "Starting Notification Service (NestJS)..."
cd services/notification-service
KAFKA_BROKER="localhost:29093" npm run start:dev > ../../logs/notification-service.log 2>&1 &
NOTIFY_PID=$!
cd ../..

# 5a. Order Subgraph (NestJS -> gRPC adapter)
echo "Starting Order Subgraph..."
cd services/order-subgraph
ORDER_SERVICE_ADDR="localhost:50051" PAYMENT_SERVICE_ADDR="localhost:50052" npm run start:dev > ../../logs/order-subgraph.log 2>&1 &
ORDER_SUB_PID=$!
cd ../..

# 5b. Recommendation Subgraph (NestJS -> REST adapter)
echo "Starting Recommendation Subgraph..."
cd services/recommendation-subgraph
RECOMMENDATION_SERVICE_URL="http://localhost:8000" npm run start:dev > ../../logs/recommendation-subgraph.log 2>&1 &
REC_SUB_PID=$!
cd ../..

# 5c. Authentication Service (NestJS)
# Listen: GraphQL port 3005, gRPC port 50054
echo "Starting Authentication Service (NestJS)..."
cd services/authentication-service
PORT=3005 GRPC_PORT=50054 ORDER_SERVICE_ADDR="localhost:50051" npm run start:dev > ../../logs/authentication-service.log 2>&1 &
AUTH_PID=$!
cd ../..

# 5d. Product Catalog Service (NestJS)
# Listen: GraphQL port 3006
echo "Starting Product Catalog Service (NestJS)..."
cd services/catalog-service
PORT=3006 DB_HOST="localhost" DB_PORT="5435" DB_NAME="catalog_db" npm run start:dev > ../../logs/catalog-service.log 2>&1 &
CATALOG_PID=$!
cd ../..

# Wait a few seconds for sub-services to boot up
echo "Waiting 8 seconds for services to warm up..."
sleep 8

# 6. Gateway Service (Node)
# Listen: GraphQL port 4000
echo "Starting Edge API Gateway (Node)..."
cd services/gateway
PORT=4000 USER_SERVICE_URL="http://localhost:3001/graphql" ORDER_SUBGRAPH_URL="http://localhost:3003/graphql" RECOMMENDATION_SUBGRAPH_URL="http://localhost:3004/graphql" AUTHENTICATION_SERVICE_URL="http://localhost:3005/graphql" CATALOG_SERVICE_URL="http://localhost:3006/graphql" npm start > ../../logs/gateway.log 2>&1 &
GATEWAY_PID=$!
cd ../..

# 7. Web Frontend (Vite)
# Listen: port 3000
echo "Starting Web Frontend (Vite)..."
cd services/web-frontend
npm run dev -- --port 3000 > ../../logs/web-frontend.log 2>&1 &
FRONTEND_PID=$!
cd ../..

echo ""
echo "=========================================================="
echo "All services launched successfully in the background!"
echo "PIDs: User=$USER_PID, Payment=$PAYMENT_PID, Order=$ORDER_PID, Rec=$REC_PID, Notify=$NOTIFY_PID, OrderSub=$ORDER_SUB_PID, RecSub=$REC_SUB_PID, Auth=$AUTH_PID, Catalog=$CATALOG_PID, Gateway=$GATEWAY_PID, Frontend=$FRONTEND_PID"
echo "Edge API Gateway is running at http://localhost:4000"
echo "Web Frontend is running at http://localhost:3000"
echo "View logs in the 'logs/' folder."
echo "To terminate all services, run: ./stop-services.sh"
echo "=========================================================="

# Create stop-services.sh script
echo "#!/bin/bash" > stop-services.sh
echo "echo 'Stopping all microservices...'" >> stop-services.sh
echo "kill $USER_PID $PAYMENT_PID $ORDER_PID $REC_PID $NOTIFY_PID $ORDER_SUB_PID $REC_SUB_PID $AUTH_PID $CATALOG_PID $GATEWAY_PID $FRONTEND_PID 2>/dev/null || true" >> stop-services.sh
echo "kill -9 \$(lsof -t -i:50051) \$(lsof -t -i:50052) \$(lsof -t -i:50054) \$(lsof -t -i:3001) \$(lsof -t -i:3005) \$(lsof -t -i:3006) \$(lsof -t -i:4000) \$(lsof -t -i:8000) \$(lsof -t -i:3003) \$(lsof -t -i:3004) \$(lsof -t -i:3000) 2>/dev/null || true" >> stop-services.sh
echo "pkill -f 'ts-node-dev' || true" >> stop-services.sh
echo "pkill -f 'uvicorn' || true" >> stop-services.sh
echo "pkill -f 'vite' || true" >> stop-services.sh
echo "rm -f stop-services.sh" >> stop-services.sh
echo "echo 'All services stopped.'" >> stop-services.sh
chmod +x stop-services.sh
