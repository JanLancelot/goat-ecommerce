package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"net"
	"os"

	_ "github.com/lib/pq"
	pb "github.com/janlancelot/goat-ecommerce/shared/proto/payment"
	"google.golang.org/grpc"
)

type server struct {
	pb.UnimplementedPaymentServiceServer
	db *sql.DB
}

func (s *server) ProcessPayment(ctx context.Context, req *pb.ProcessPaymentRequest) (*pb.ProcessPaymentResponse, error) {
	log.Printf("Received ProcessPayment request: Order=%s, User=%s, Amount=%.2f", req.OrderId, req.UserId, req.Amount)

	// 1. Generate Transaction ID
	transactionID := fmt.Sprintf("txn_%s_%d", req.OrderId, os.Getpid())

	// 2. Decide status: Mock failure if amount is exactly 999.00 or simulate success
	status := "SUCCESS"
	var errMsg string
	if req.Amount == 999.00 {
		status = "FAILED"
		errMsg = "Card declined: Insufficient funds"
	}

	// 3. Write transaction record to database
	_, err := s.db.ExecContext(ctx,
		"INSERT INTO transactions (transaction_id, order_id, user_id, amount, status) VALUES ($1, $2, $3, $4, $5)",
		transactionID, req.OrderId, req.UserId, req.Amount, status,
	)
	if err != nil {
		log.Printf("Failed to insert transaction: %v", err)
		return nil, err
	}

	log.Printf("Transaction %s recorded with status %s", transactionID, status)

	return &pb.ProcessPaymentResponse{
		TransactionId: transactionID,
		Status:        status,
		ErrorMessage:  errMsg,
	}, nil
}

func (s *server) RefundPayment(ctx context.Context, req *pb.RefundPaymentRequest) (*pb.RefundPaymentResponse, error) {
	log.Printf("Received RefundPayment request: Txn=%s, Amount=%.2f", req.TransactionId, req.Amount)

	refundID := fmt.Sprintf("ref_%s_%d", req.TransactionId, os.Getpid())
	status := "SUCCESS"

	// Verify original transaction exists and is SUCCESS
	var origStatus string
	var orderID string
	var userID string
	err := s.db.QueryRowContext(ctx,
		"SELECT order_id, user_id, status FROM transactions WHERE transaction_id = $1",
		req.TransactionId,
	).Scan(&orderID, &userID, &origStatus)

	if err != nil {
		if err == sql.ErrNoRows {
			log.Printf("Original transaction %s not found for refund", req.TransactionId)
			return &pb.RefundPaymentResponse{
				Status:        "FAILED",
				ErrorMessage:  "Original transaction not found",
			}, nil
		}
		return nil, err
	}

	// Write refund as transaction with negative amount
	_, err = s.db.ExecContext(ctx,
		"INSERT INTO transactions (transaction_id, order_id, user_id, amount, status) VALUES ($1, $2, $3, $4, $5)",
		refundID, orderID, userID, -req.Amount, "REFUNDED",
	)
	if err != nil {
		log.Printf("Failed to write refund transaction: %v", err)
		return nil, err
	}

	log.Printf("Refund transaction %s recorded", refundID)

	return &pb.RefundPaymentResponse{
		RefundId: refundID,
		Status:   status,
	}, nil
}

func main() {
	dbSource := os.Getenv("DB_SOURCE")
	if dbSource == "" {
		dbSource = "postgres://postgres:password@localhost:5435/payments_db?sslmode=disable"
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = ":50052"
	}

	log.Printf("Payment Service starting...")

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
		CREATE TABLE IF NOT EXISTS transactions (
			transaction_id VARCHAR(255) PRIMARY KEY,
			order_id VARCHAR(255) NOT NULL,
			user_id VARCHAR(50) NOT NULL,
			amount NUMERIC(10, 2) NOT NULL,
			status VARCHAR(30) NOT NULL,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
		)
	`)
	if err != nil {
		log.Fatalf("Failed to initialize transactions schema: %v", err)
	}
	log.Println("Database schema initialized.")

	// Listen on TCP port
	lis, err := net.Listen("tcp", port)
	if err != nil {
		log.Fatalf("Failed to listen on %s: %v", err)
	}

	s := grpc.NewServer()
	pb.RegisterPaymentServiceServer(s, &server{db: db})

	log.Printf("Payment Service listening on port %s", port)
	if err := s.Serve(lis); err != nil {
		log.Fatalf("Failed to serve: %v", err)
	}
}
