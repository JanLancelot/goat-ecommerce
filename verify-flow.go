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
	log.Println("🚀 Starting End-to-End Driplock Physical Authentication Verification")
	log.Println("==================================================================")

	// 1. Register User via API Gateway GraphQL Mutation
	log.Println("Step 1: Registering user 'user_john' via Apollo Gateway GraphQL Mutation...")
	graphqlMutation := `{"query": "mutation { registerUser(id: \"user_john\", email: \"john@example.com\", name: \"John Doe\", isSeller: false) { id email name } }"}`
	
	reqReg, err := http.NewRequest("POST", "http://localhost:4000/", bytes.NewBuffer([]byte(graphqlMutation)))
	if err != nil {
		log.Fatalf("Failed to create request: %v", err)
	}
	reqReg.Header.Set("Content-Type", "application/json")
	reqReg.Header.Set("Authorization", "Bearer mock_buyer_token")

	client := &http.Client{}
	resp, err := client.Do(reqReg)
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

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	valResp, err := userClient.ValidateUser(ctx, &pbUser.ValidateUserRequest{UserId: "user_john"})
	if err != nil {
		log.Fatalf("gRPC User Validation request failed: %v", err)
	}
	log.Printf("User validation result: Valid=%t, ErrorMessage='%s'", valResp.IsValid, valResp.ErrorMessage)

	// Place order: Yeezy Boost with SKU binding
	log.Println("\nStep 2a: Acquiring secure inventory hold for user_john on sku_prod_yeezy_350_10...")
	holdMutation := `{"query": "mutation { createHold(userId: \"user_john\", skuId: \"sku_prod_yeezy_350_10\", durationSec: 60) { success holdId } }"}`
	
	reqHold, err := http.NewRequest("POST", "http://localhost:4000/", bytes.NewBuffer([]byte(holdMutation)))
	if err != nil {
		log.Fatalf("Failed to create request: %v", err)
	}
	reqHold.Header.Set("Content-Type", "application/json")
	reqHold.Header.Set("Authorization", "Bearer mock_buyer_token")

	holdResp, err := client.Do(reqHold)
	if err != nil {
		log.Fatalf("Failed to secure inventory hold: %v", err)
	}
	defer holdResp.Body.Close()
	holdBody, _ := io.ReadAll(holdResp.Body)
	log.Printf("GraphQL Hold Response: %s", string(holdBody))

	log.Println("\nStep 3: Connecting to Order Service gRPC (port 50051) to run Saga...")
	orderConn, err := grpc.Dial("localhost:50051", grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		log.Fatalf("Failed to connect to Order Service gRPC: %v", err)
	}
	defer orderConn.Close()
	orderClient := pbOrder.NewOrderServiceClient(orderConn)

	log.Println("Placing order for item 'Adidas Yeezy Boost 350 V2 - US 10 (sku: sku_prod_yeezy_350_10)' (Price: $220.00)...")
	orderResp, err := orderClient.CreateOrder(ctx, &pbOrder.CreateOrderRequest{
		UserId:   "user_john",
		ItemId:   "Adidas Yeezy Boost 350 V2 - US 10 (sku: sku_prod_yeezy_350_10)",
		Price:    220.00,
		SellerId: "acct_verify_flow_seller",
	})
	if err != nil {
		log.Fatalf("Failed to create order: %v", err)
	}
	orderID := orderResp.OrderId
	log.Printf("Order created successfully: OrderID=%s, Status=%s", orderID, orderResp.Status)

	// Poll status until it transitions to AWAITING_SHIPMENT_TO_PLATFORM
	log.Println("Waiting for order status to transition to AWAITING_SHIPMENT_TO_PLATFORM (payment processed)...")
	for i := 0; i < 5; i++ {
		time.Sleep(1 * time.Second)
		getResp, err := orderClient.GetOrder(ctx, &pbOrder.GetOrderRequest{OrderId: orderID})
		if err != nil {
			log.Fatalf("Failed to query order: %v", err)
		}
		log.Printf("Polled status: %s", getResp.Status)
		if getResp.Status == "AWAITING_SHIPMENT_TO_PLATFORM" {
			break
		}
	}

	// 4. Simulate Shipping and Receipt at Hub (Signal: ShipToPlatformSignal)
	log.Println("\nStep 4: Signaling Order received at hub (ShipToPlatformSignal)...")
	sigResp, err := orderClient.SignalOrderReceived(ctx, &pbOrder.SignalOrderReceivedRequest{OrderId: orderID})
	if err != nil {
		log.Fatalf("Failed to signal order receipt: %v", err)
	}
	log.Printf("SignalOrderReceived response: Success=%t", sigResp.Success)

	// Poll status to verify it transitions to AUTHENTICATING
	log.Println("Waiting for order status to transition to AUTHENTICATING...")
	for i := 0; i < 5; i++ {
		time.Sleep(1 * time.Second)
		getResp, err := orderClient.GetOrder(ctx, &pbOrder.GetOrderRequest{OrderId: orderID})
		if err != nil {
			log.Fatalf("Failed to query order: %v", err)
		}
		log.Printf("Polled status: %s", getResp.Status)
		if getResp.Status == "AUTHENTICATING" {
			break
		}
	}

	// 5. Simulate physical authentication approval (Signal: InspectionDecisionSignal with PASS)
	log.Println("\nStep 5: Signaling physical inspection PASS (InspectionDecisionSignal)...")
	inspResp, err := orderClient.SignalOrderInspected(ctx, &pbOrder.SignalOrderInspectedRequest{
		OrderId:  orderID,
		Decision: "PASS",
	})
	if err != nil {
		log.Fatalf("Failed to signal inspection decision: %v", err)
	}
	log.Printf("SignalOrderInspected response: Success=%t", inspResp.Success)

	// Poll status to verify it transitions to AUTH_PASSED, SHIPPED_TO_BUYER, and finally COMPLETE
	log.Println("Polling for final state transition to COMPLETE...")
	for i := 0; i < 10; i++ {
		time.Sleep(1 * time.Second)
		getResp, err := orderClient.GetOrder(ctx, &pbOrder.GetOrderRequest{OrderId: orderID})
		if err != nil {
			log.Fatalf("Failed to query order: %v", err)
		}
		log.Printf("Polled status: %s", getResp.Status)
		if getResp.Status == "COMPLETE" {
			break
		}
	}

	log.Println("==================================================================")
	log.Println("✅ Verification script execution complete!")
	log.Println("Please check logs/notification-service.log and logs/order-service.log.")
	log.Println("==================================================================")
}
