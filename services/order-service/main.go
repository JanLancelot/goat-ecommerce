package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"net"
	"os"

	_ "github.com/lib/pq"
	pbAuth "github.com/janlancelot/goat-ecommerce/shared/proto/authentication"
	pbCatalog "github.com/janlancelot/goat-ecommerce/shared/proto/catalog"
	pb "github.com/janlancelot/goat-ecommerce/shared/proto/order"
	pbPayment "github.com/janlancelot/goat-ecommerce/shared/proto/payment"
	"go.temporal.io/sdk/client"
	"go.temporal.io/sdk/worker"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
)

type server struct {
	pb.UnimplementedOrderServiceServer
	db         *sql.DB
	payClient  pbPayment.PaymentServiceClient
	tempClient client.Client
}

func (s *server) CreateOrder(ctx context.Context, req *pb.CreateOrderRequest) (*pb.CreateOrderResponse, error) {
	log.Printf("Received CreateOrder request: User=%s, Item=%s, Price=%.2f, Seller=%s", req.UserId, req.ItemId, req.Price, req.SellerId)

	// 1. Generate Order ID
	orderID := fmt.Sprintf("ord_%s_%d", req.ItemId, os.Getpid())

	// 2. Dispatch Saga Workflow via Temporal
	workflowOptions := client.StartWorkflowOptions{
		ID:        "order-wf-" + orderID,
		TaskQueue: "order-fulfillment-tasks",
	}

	log.Printf("Saga Orchestration: Starting Temporal FulfillOrderWorkflow for order %s...", orderID)
	we, err := s.tempClient.ExecuteWorkflow(ctx, workflowOptions, FulfillOrderWorkflow, FulfillOrderParams{
		OrderID:  orderID,
		UserID:   req.UserId,
		ItemID:   req.ItemId,
		Price:    req.Price,
		SellerID: req.SellerId,
	})
	if err != nil {
		log.Printf("Error triggering Temporal workflow: %v", err)
		return nil, err
	}

	log.Printf("Saga workflow successfully started: WorkflowID=%s, RunID=%s", we.GetID(), we.GetRunID())

	// Return immediately so the client can begin polling and the workflow runs asynchronously
	return &pb.CreateOrderResponse{
		OrderId: orderID,
		Status:  "PENDING",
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

func (s *server) SignalOrderReceived(ctx context.Context, req *pb.SignalOrderReceivedRequest) (*pb.SignalOrderReceivedResponse, error) {
	log.Printf("Received SignalOrderReceived: OrderID=%s", req.OrderId)
	err := s.tempClient.SignalWorkflow(ctx, "order-wf-"+req.OrderId, "", "ShipToPlatformSignal", nil)
	if err != nil {
		log.Printf("Failed to signal ShipToPlatformSignal: %v", err)
		return &pb.SignalOrderReceivedResponse{Success: false}, err
	}
	return &pb.SignalOrderReceivedResponse{Success: true}, nil
}

func (s *server) SignalOrderInspected(ctx context.Context, req *pb.SignalOrderInspectedRequest) (*pb.SignalOrderInspectedResponse, error) {
	log.Printf("Received SignalOrderInspected: OrderID=%s, Decision=%s", req.OrderId, req.Decision)
	err := s.tempClient.SignalWorkflow(ctx, "order-wf-"+req.OrderId, "", "InspectionDecisionSignal", req.Decision)
	if err != nil {
		log.Printf("Failed to signal InspectionDecisionSignal: %v", err)
		return &pb.SignalOrderInspectedResponse{Success: false}, err
	}
	return &pb.SignalOrderInspectedResponse{Success: true}, nil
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

	authServiceAddr := os.Getenv("AUTHENTICATION_SERVICE_ADDR")
	if authServiceAddr == "" {
		authServiceAddr = "localhost:50054"
	}

	catalogServiceAddr := os.Getenv("CATALOG_SERVICE_ADDR")
	if catalogServiceAddr == "" {
		catalogServiceAddr = "localhost:50055"
	}

	temporalHost := os.Getenv("TEMPORAL_HOST")
	if temporalHost == "" {
		temporalHost = "localhost:7234"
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
			order_id VARCHAR(255) PRIMARY KEY,
			user_id VARCHAR(50) NOT NULL,
			item_id VARCHAR(255) NOT NULL,
			price NUMERIC(10, 2) NOT NULL,
			status VARCHAR(30) NOT NULL,
			seller_id VARCHAR(255),
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
		)
	`)
	if err != nil {
		log.Fatalf("Failed to initialize orders schema: %v", err)
	}
	// Dynamic database schema migration: ensure column exists
	_, _ = db.Exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS seller_id VARCHAR(255)")
	log.Println("Database schema initialized.")

	// Connect to Payment Service gRPC
	log.Printf("Connecting to Payment Service at %s...", payServiceAddr)
	conn, err := grpc.Dial(payServiceAddr, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		log.Fatalf("Failed to connect to Payment Service: %v", err)
	}
	defer conn.Close()
	payClient := pbPayment.NewPaymentServiceClient(conn)

	// Connect to Authentication Service gRPC
	log.Printf("Connecting to Authentication Service at %s...", authServiceAddr)
	authConn, err := grpc.Dial(authServiceAddr, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		log.Fatalf("Failed to connect to Authentication Service: %v", err)
	}
	defer authConn.Close()
	authClient := pbAuth.NewAuthenticationServiceClient(authConn)

	// Connect to Catalog Service gRPC
	log.Printf("Connecting to Catalog Service at %s...", catalogServiceAddr)
	catalogConn, err := grpc.Dial(catalogServiceAddr, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		log.Fatalf("Failed to connect to Catalog Service: %v", err)
	}
	defer catalogConn.Close()
	catalogClient := pbCatalog.NewCatalogServiceClient(catalogConn)

	// Connect to Temporal Server
	log.Printf("Connecting to Temporal Server at %s...", temporalHost)
	tempClient, err := client.Dial(client.Options{
		HostPort: temporalHost,
	})
	if err != nil {
		log.Fatalf("Failed to dial Temporal client: %v", err)
	}
	defer tempClient.Close()
	log.Println("Connected to Temporal successfully.")

	// Initialize and start background Temporal Worker
	go func() {
		w := worker.New(tempClient, "order-fulfillment-tasks", worker.Options{})
		
		// Register workflows and activities
		w.RegisterWorkflow(FulfillOrderWorkflow)
		
		acts := &OrderActivities{db: db, payClient: payClient, authClient: authClient, catalogClient: catalogClient}
		w.RegisterActivity(acts)

		log.Println("Starting background Temporal Worker...")
		if err := w.Run(worker.InterruptCh()); err != nil {
			log.Fatalf("Failed to start worker: %v", err)
		}
	}()

	// Listen on TCP port
	lis, err := net.Listen("tcp", port)
	if err != nil {
		log.Fatalf("Failed to listen on %s: %v", err)
	}

	s := grpc.NewServer()
	pb.RegisterOrderServiceServer(s, &server{
		db:         db,
		payClient:  payClient,
		tempClient: tempClient,
	})

	log.Printf("Order Service listening on port %s", port)
	if err := s.Serve(lis); err != nil {
		log.Fatalf("Failed to serve: %v", err)
	}
}
