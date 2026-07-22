package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"net"
	"os"
	"strings"

	_ "github.com/lib/pq"
	pb "github.com/janlancelot/goat-ecommerce/shared/proto/payment"
	"github.com/stripe/stripe-go/v72"
	"github.com/stripe/stripe-go/v72/charge"
	"github.com/stripe/stripe-go/v72/refund"
	"github.com/stripe/stripe-go/v72/transfer"
	"google.golang.org/grpc"
)

type server struct {
	pb.UnimplementedPaymentServiceServer
	db *sql.DB
}

func (s *server) ProcessPayment(ctx context.Context, req *pb.ProcessPaymentRequest) (*pb.ProcessPaymentResponse, error) {
	log.Printf("Received ProcessPayment request: Order=%s, User=%s, Amount=%.2f", req.OrderId, req.UserId, req.Amount)

	transactionID := fmt.Sprintf("txn_%s_%d", req.OrderId, os.Getpid())
	status := "SUCCESS"
	var errMsg string

	// Decision status: Mock decline if explicit decline test token is provided
	if req.PaymentMethodId == "tok_chargeDeclined" || req.PaymentMethodId == "mock_decline_token" {
		status = "FAILED"
		errMsg = "Card declined: Insufficient funds"
	} else if stripe.Key != "" {
		// Real Stripe Charge API Execution
		cents := int64(req.Amount * 100)
		chargeParams := &stripe.ChargeParams{
			Amount:      stripe.Int64(cents),
			Currency:    stripe.String(string(stripe.CurrencyUSD)),
			Description: stripe.String("Driplock Order " + req.OrderId),
		}

		token := req.PaymentMethodId
		if token == "" || token == "temporal_saga_token" {
			token = "tok_visa" // Fallback to Stripe's Visa test card token
		}
		chargeParams.Source = &stripe.SourceParams{
			Token: stripe.String(token),
		}

		ch, err := charge.New(chargeParams)
		if err != nil {
			log.Printf("Stripe charge creation failed: %v", err)
			status = "FAILED"
			errMsg = err.Error()
		} else {
			transactionID = ch.ID
			log.Printf("Stripe charge processed successfully: ChargeID=%s", ch.ID)
		}
	} else {
		log.Printf("[DRY-RUN] Simulating buyer payment of $%.2f via token %s", req.Amount, req.PaymentMethodId)
	}

	// Write transaction record to database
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
	var errMsg string

	// Verify original transaction exists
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

	if stripe.Key != "" && strings.HasPrefix(req.TransactionId, "ch_") {
		// Real Stripe Refund Execution
		refundParams := &stripe.RefundParams{
			Charge: stripe.String(req.TransactionId),
			Amount: stripe.Int64(int64(req.Amount * 100)),
		}
		re, err := refund.New(refundParams)
		if err != nil {
			log.Printf("Stripe refund failed: %v", err)
			status = "FAILED"
			errMsg = err.Error()
		} else {
			refundID = re.ID
			log.Printf("Stripe refund processed successfully: RefundID=%s", re.ID)
		}
	} else {
		log.Printf("[DRY-RUN] Simulating buyer refund of $%.2f for transaction %s", req.Amount, req.TransactionId)
	}

	if status == "SUCCESS" {
		// Write refund transaction record
		_, err = s.db.ExecContext(ctx,
			"INSERT INTO transactions (transaction_id, order_id, user_id, amount, status) VALUES ($1, $2, $3, $4, $5)",
			refundID, orderID, userID, -req.Amount, "REFUNDED",
		)
		if err != nil {
			log.Printf("Failed to write refund transaction: %v", err)
			return nil, err
		}
		log.Printf("Refund transaction %s recorded", refundID)
	}

	return &pb.RefundPaymentResponse{
		RefundId:     refundID,
		Status:       status,
		ErrorMessage: errMsg,
	}, nil
}

func (s *server) ReleasePayout(ctx context.Context, req *pb.ReleasePayoutRequest) (*pb.ReleasePayoutResponse, error) {
	log.Printf("Received ReleasePayout request: Txn=%s, Seller=%s, Amount=%.2f", req.TransactionId, req.SellerId, req.Amount)

	payoutID := fmt.Sprintf("pay_%s_%d", req.TransactionId, os.Getpid())
	status := "SUCCESS"
	var errMsg string

	if stripe.Key != "" {
		// Real Stripe Connect Transfer (Payout Release)
		cents := int64(req.Amount * 100)
		transferParams := &stripe.TransferParams{
			Amount:      stripe.Int64(cents),
			Currency:    stripe.String(string(stripe.CurrencyUSD)),
			Destination: stripe.String(req.SellerId),
			Description: stripe.String("Driplock Escrow Release for Txn " + req.TransactionId),
		}

		tr, err := transfer.New(transferParams)
		if err != nil {
			log.Printf("Stripe Connect payout transfer failed for account %s: %v", req.SellerId, err)
			status = "FAILED"
			errMsg = err.Error()
		} else {
			payoutID = tr.ID
			log.Printf("Stripe Connect payout processed successfully: TransferID=%s", tr.ID)
		}
	} else {
		log.Printf("[DRY-RUN] Simulating Stripe Connect payout release of $%.2f to seller %s", req.Amount, req.SellerId)
	}

	if status == "SUCCESS" {
		// Record escrow release in transactions table as negative amount
		_, err := s.db.ExecContext(ctx,
			"INSERT INTO transactions (transaction_id, order_id, user_id, amount, status) VALUES ($1, $2, $3, $4, $5)",
			payoutID, req.TransactionId, req.SellerId, -req.Amount, "RELEASED_TO_SELLER",
		)
		if err != nil {
			log.Printf("Failed to write payout transaction: %v", err)
			return nil, err
		}
		log.Printf("Payout transaction %s recorded", payoutID)
	}

	return &pb.ReleasePayoutResponse{
		PayoutId:     payoutID,
		Status:       status,
		ErrorMessage: errMsg,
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

	// Initialize Stripe API Key
	stripeKey := os.Getenv("STRIPE_SECRET_KEY")
	if stripeKey != "" {
		stripe.Key = stripeKey
		log.Println("Stripe client initialized with secret API key.")
	} else {
		log.Println("WARNING: STRIPE_SECRET_KEY is empty. Running in DRY-RUN/mock mode.")
	}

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
