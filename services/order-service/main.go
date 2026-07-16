package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"net"
	"os"

	_ "github.com/lib/pq"
	pb "github.com/janlancelot/goat-ecommerce/shared/proto/order"
	pbPayment "github.com/janlancelot/goat-ecommerce/shared/proto/payment"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
)

type server struct {
	pb.UnimplementedOrderServiceServer
	db         *sql.DB
	payClient  pbPayment.PaymentServiceClient
}

func (s *server) CreateOrder(ctx context.Context, req *pb.CreateOrderRequest) (*pb.CreateOrderResponse, error) {
	log.Printf("Received CreateOrder request: User=%s, Item=%s, Price=%.2f", req.UserId, req.ItemId, req.Price)

	// 1. Generate Order ID
	orderID := fmt.Sprintf("ord_%s_%d", req.ItemId, os.Getpid())

	// 2. Write order to Postgres as PENDING
	status := "PENDING"
	_, err := s.db.ExecContext(ctx, 
		"INSERT INTO orders (order_id, user_id, item_id, price, status) VALUES ($1, $2, $3, $4, $5)",
		orderID, req.UserId, req.ItemId, req.Price, status,
	)
	if err != nil {
		log.Printf("Failed to insert order: %v", err)
		return nil, err
	}

	log.Printf("Order %s written to database with status PENDING", orderID)

	// 3. Process payment via synchronous gRPC call to Payment Service
	log.Printf("Calling Payment Service to process payment for order %s...", orderID)
	payResp, err := s.payClient.ProcessPayment(ctx, &pbPayment.ProcessPaymentRequest{
		OrderId:         orderID,
		UserId:          req.UserId,
		Amount:          req.Price,
		PaymentMethodId: "mock_card_token",
	})

	if err != nil {
		log.Printf("Payment service RPC failed for order %s: %v", orderID, err)
		s.updateOrderStatus(orderID, "FAILED")
		return &pb.CreateOrderResponse{
			OrderId: orderID,
			Status:  "FAILED_PAYMENT_ERROR",
		}, nil
	}

	if payResp.Status == "SUCCESS" {
		log.Printf("Payment succeeded for order %s. Transaction ID: %s", orderID, payResp.TransactionId)
		s.updateOrderStatus(orderID, "PAID")
		return &pb.CreateOrderResponse{
			OrderId: orderID,
			Status:  "PAID",
		}, nil
	}

	log.Printf("Payment declined for order %s: %s", orderID, payResp.ErrorMessage)
	s.updateOrderStatus(orderID, "FAILED")
	return &pb.CreateOrderResponse{
		OrderId: orderID,
		Status:  "FAILED_PAYMENT_DECLINED",
	}, nil
}

func (s *server) GetOrder(ctx context.Context, req *pb.GetOrderRequest) (*pb.GetOrderResponse, error) {
	log.Printf("Received GetOrder request: ID=%s", req.OrderId)

	var o pb.GetOrderResponse
	err := s.db.QueryRowContext(ctx,
		"SELECT order_id, user_id, item_id, price, status FROM orders WHERE order_id = $1",
		req.OrderId,
	).Scan(&o.OrderId, &o.UserId, &o.ItemId, &o.Price, &o.Status)

	if err != nil {
		if err == sql.ErrNoRows {
			log.Printf("Order %s not found", req.OrderId)
			return nil, fmt.Errorf("order not found")
		}
		log.Printf("Failed to query order: %v", err)
		return nil, err
	}

	return &o, nil
}

func (s *server) updateOrderStatus(orderID string, status string) {
	_, err := s.db.Exec("UPDATE orders SET status = $1 WHERE order_id = $2", status, orderID)
	if err != nil {
		log.Printf("Warning: Failed to update order %s status to %s: %v", orderID, status, err)
	} else {
		log.Printf("Order %s status updated to %s", orderID, status)
	}
}

func main() {
	dbSource := os.Getenv("DB_SOURCE")
	if dbSource == "" {
		dbSource = "postgres://postgres:password@localhost:5435/orders_db?sslmode=disable"
	}

	payServiceAddr := os.Getenv("PAYMENT_SERVICE_ADDR")
	if payServiceAddr == "" {
		payServiceAddr = "localhost:50052"
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = ":50051"
	}

	log.Printf("Order Service starting...")

	// Connect to DB
	db, err := sql.Open("postgres", dbSource)
	if err != nil {
		log.Fatalf("Failed to open DB: %v", err)
	}
	defer db.Close()

	if err := db.Ping(); err != nil {
		log.Fatalf("Failed to ping DB: %v", err)
	}
	log.Println("Connected to Postgres successfully.")

	// Create table if not exists
	_, err = db.Exec(`
		CREATE TABLE IF NOT EXISTS orders (
			order_id VARCHAR(50) PRIMARY KEY,
			user_id VARCHAR(50) NOT NULL,
			item_id VARCHAR(50) NOT NULL,
			price NUMERIC(10, 2) NOT NULL,
			status VARCHAR(30) NOT NULL,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
		)
	`)
	if err != nil {
		log.Fatalf("Failed to initialize orders schema: %v", err)
	}
	log.Println("Database schema initialized.")

	// Set up gRPC connection to Payment Service
	log.Printf("Connecting to Payment Service at %s...", payServiceAddr)
	conn, err := grpc.Dial(payServiceAddr, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		log.Fatalf("Failed to connect to Payment Service: %v", err)
	}
	defer conn.Close()
	payClient := pbPayment.NewPaymentServiceClient(conn)

	// Listen on TCP port
	lis, err := net.Listen("tcp", port)
	if err != nil {
		log.Fatalf("Failed to listen on %s: %v", err)
	}

	s := grpc.NewServer()
	pb.RegisterOrderServiceServer(s, &server{db: db, payClient: payClient})

	log.Printf("Order Service listening on port %s", port)
	if err := s.Serve(lis); err != nil {
		log.Fatalf("Failed to serve: %v", err)
	}
}
