package main

import (
	"bytes"
	"context"
	"io"
	"log"
	"net/http"
	"time"

	pbOrder "github.com/janlancelot/goat-ecommerce/shared/proto/order"
	pbUser "github.com/janlancelot/goat-ecommerce/shared/proto/user"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
)

func main() {
	log.Println("==================================================================")
	log.Println("🚀 Starting End-to-End Marketplace Flow Verification")
	log.Println("==================================================================")

	// 1. Register User via API Gateway GraphQL Mutation
	log.Println("Step 1: Registering user 'user_john' via Apollo Gateway GraphQL Mutation...")
	graphqlMutation := `{"query": "mutation { registerUser(id: \"user_john\", email: \"john@example.com\", name: \"John Doe\", isSeller: false) { id email name } }"}`
	
	resp, err := http.Post("http://localhost:4000/", "application/json", bytes.NewBuffer([]byte(graphqlMutation)))
	if err != nil {
		log.Fatalf("Failed to send GraphQL mutation to Gateway: %v", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		log.Fatalf("Failed to read Gateway response: %v", err)
	}
	log.Printf("Gateway GraphQL Response: %s", string(body))

	// 2. Connect to User Service gRPC to verify validation
	log.Println("\nStep 2: Connecting to User Service gRPC (port 50053) for verification...")
	userConn, err := grpc.Dial("localhost:50053", grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		log.Fatalf("Failed to connect to User Service gRPC: %v", err)
	}
	defer userConn.Close()
	userClient := pbUser.NewUserServiceClient(userConn)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	valResp, err := userClient.ValidateUser(ctx, &pbUser.ValidateUserRequest{UserId: "user_john"})
	if err != nil {
		log.Fatalf("gRPC User Validation request failed: %v", err)
	}
	log.Printf("User validation result: Valid=%t, ErrorMessage='%s'", valResp.IsValid, valResp.ErrorMessage)

	// 3. Connect to Order Service gRPC to place orders
	log.Println("\nStep 3: Connecting to Order Service gRPC (port 50051) to place orders...")
	orderConn, err := grpc.Dial("localhost:50051", grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		log.Fatalf("Failed to connect to Order Service gRPC: %v", err)
	}
	defer orderConn.Close()
	orderClient := pbOrder.NewOrderServiceClient(orderConn)

	// Place order 1: Yeezy Boost (Success flow)
	log.Println("Placing order for item 'Adidas Yeezy Boost 350' (Price: $220.00)...")
	orderResp1, err := orderClient.CreateOrder(ctx, &pbOrder.CreateOrderRequest{
		UserId: "user_john",
		ItemId: "sneaker_yeezy_350",
		Price:  220.00,
	})
	if err != nil {
		log.Fatalf("Failed to create order 1: %v", err)
	}
	log.Printf("Order 1 response: OrderID=%s, Status=%s", orderResp1.OrderId, orderResp1.Status)

	// Place order 2: Nike Air Mag (Failure flow - $999.00 mock payment decline)
	log.Println("Placing order for item 'Nike Air Mag' (Price: $999.00 - triggers payment decline)...")
	orderResp2, err := orderClient.CreateOrder(ctx, &pbOrder.CreateOrderRequest{
		UserId: "user_john",
		ItemId: "sneaker_air_mag",
		Price:  999.00,
	})
	if err != nil {
		log.Fatalf("Failed to create order 2: %v", err)
	}
	log.Printf("Order 2 response: OrderID=%s, Status=%s", orderResp2.OrderId, orderResp2.Status)

	// 4. Wait for Debezium CDC and Kafka notification delivery
	log.Println("\nStep 4: Waiting 6 seconds for Postgres WAL -> Debezium CDC -> Kafka -> Notification Service...")
	time.Sleep(6 * time.Second)

	log.Println("==================================================================")
	log.Println("✅ Verification script execution complete!")
	log.Println("Please inspect logs/notification-service.log to verify CDC notifications.")
	log.Println("==================================================================")
}
