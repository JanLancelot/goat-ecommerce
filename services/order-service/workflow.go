package main

import (
	"context"
	"database/sql"
	"log"
	"time"

	pbPayment "github.com/janlancelot/goat-ecommerce/shared/proto/payment"
	"go.temporal.io/sdk/workflow"
)

// FulfillOrderParams defines the inputs required to trigger the checkout workflow
type FulfillOrderParams struct {
	OrderID string
	UserID  string
	ItemID  string
	Price   float64
}

// FulfillOrderResult defines the workflow output schema
type FulfillOrderResult struct {
	Status        string
	TransactionID string
}

// ProcessPaymentActivityResult defines the serialization schema for the payment activity return
type ProcessPaymentActivityResult struct {
	TransactionID string
	Status        string
	ErrorMessage  string
}

// OrderActivities holds connections required to run transactional database and gRPC activities
type OrderActivities struct {
	db        *sql.DB
	payClient pbPayment.PaymentServiceClient
}

// FulfillOrderWorkflow orchestrates the Order Checkout Saga
func FulfillOrderWorkflow(ctx workflow.Context, params FulfillOrderParams) (FulfillOrderResult, error) {
	// 10-second timeout for each activity step
	ao := workflow.ActivityOptions{
		StartToCloseTimeout: 10 * time.Second,
	}
	ctx = workflow.WithActivityOptions(ctx, ao)

	logger := workflow.GetLogger(ctx)
	logger.Info("Starting FulfillOrderWorkflow", "OrderID", params.OrderID)

	var activities *OrderActivities

	// Step 1: Create Order in database (PENDING status)
	err := workflow.ExecuteActivity(ctx, activities.CreateOrderActivity, params).Get(ctx, nil)
	if err != nil {
		logger.Error("Saga CreateOrderActivity failed", "Error", err)
		return FulfillOrderResult{Status: "FAILED_DATABASE_ERROR"}, err
	}

	// Step 2: Authorize & Process Payment via gRPC client
	var payResp ProcessPaymentActivityResult
	err = workflow.ExecuteActivity(ctx, activities.ProcessPaymentActivity, params).Get(ctx, &payResp)
	if err != nil {
		logger.Error("Saga ProcessPaymentActivity failed. Triggering CancelOrder compensation...", "Error", err)
		// Compensation: Cancel the order in database
		_ = workflow.ExecuteActivity(ctx, activities.CancelOrderActivity, params.OrderID).Get(ctx, nil)
		return FulfillOrderResult{Status: "FAILED_PAYMENT_ERROR"}, err
	}

	if payResp.Status != "SUCCESS" {
		logger.Warn("Payment declined by payment engine. Triggering CancelOrder compensation...", "Error", payResp.ErrorMessage)
		// Compensation: Cancel the order in database
		_ = workflow.ExecuteActivity(ctx, activities.CancelOrderActivity, params.OrderID).Get(ctx, nil)
		return FulfillOrderResult{Status: "FAILED_PAYMENT_DECLINED"}, nil
	}

	// Step 3: Confirm Order in database (PAID status)
	err = workflow.ExecuteActivity(ctx, activities.ConfirmOrderActivity, params.OrderID).Get(ctx, nil)
	if err != nil {
		logger.Error("Saga ConfirmOrderActivity failed. Triggering Refund and CancelOrder compensations...", "Error", err)
		// Compounding Compensations: Refund the charge and mark the order as failed
		_ = workflow.ExecuteActivity(ctx, activities.RefundPaymentActivity, payResp.TransactionID, params.Price).Get(ctx, nil)
		_ = workflow.ExecuteActivity(ctx, activities.CancelOrderActivity, params.OrderID).Get(ctx, nil)
		return FulfillOrderResult{Status: "FAILED_CONFIRMATION_ERROR"}, err
	}

	logger.Info("FulfillOrderWorkflow completed successfully", "OrderID", params.OrderID)
	return FulfillOrderResult{
		Status:        "PAID",
		TransactionID: payResp.TransactionID,
	}, nil
}

// CreateOrderActivity inserts a new PENDING order in PostgreSQL
func (a *OrderActivities) CreateOrderActivity(ctx context.Context, params FulfillOrderParams) error {
	log.Printf("[Activity] CreateOrderActivity: Inserting order %s as PENDING", params.OrderID)
	_, err := a.db.ExecContext(ctx,
		"INSERT INTO orders (order_id, user_id, item_id, price, status) VALUES ($1, $2, $3, $4, $5)",
		params.OrderID, params.UserID, params.ItemID, params.Price, "PENDING",
	)
	return err
}

// ProcessPaymentActivity invokes the Payment Service over gRPC to charge the buyer
func (a *OrderActivities) ProcessPaymentActivity(ctx context.Context, params FulfillOrderParams) (ProcessPaymentActivityResult, error) {
	log.Printf("[Activity] ProcessPaymentActivity: Calling Payment Service gRPC to charge $%.2f for order %s", params.Price, params.OrderID)
	resp, err := a.payClient.ProcessPayment(ctx, &pbPayment.ProcessPaymentRequest{
		OrderId:         params.OrderID,
		UserId:          params.UserID,
		Amount:          params.Price,
		PaymentMethodId: "temporal_saga_token",
	})
	if err != nil {
		return ProcessPaymentActivityResult{}, err
	}
	return ProcessPaymentActivityResult{
		TransactionID: resp.TransactionId,
		Status:        resp.Status,
		ErrorMessage:  resp.ErrorMessage,
	}, nil
}

// ConfirmOrderActivity updates the order status to PAID in PostgreSQL
func (a *OrderActivities) ConfirmOrderActivity(ctx context.Context, orderID string) error {
	log.Printf("[Activity] ConfirmOrderActivity: Setting order %s status to PAID", orderID)
	_, err := a.db.ExecContext(ctx, "UPDATE orders SET status = $1 WHERE order_id = $2", "PAID", orderID)
	return err
}

// CancelOrderActivity is a compensating activity to mark an order as FAILED in PostgreSQL
func (a *OrderActivities) CancelOrderActivity(ctx context.Context, orderID string) error {
	log.Printf("[Activity] CancelOrderActivity (Compensating): Setting order %s status to FAILED", orderID)
	_, err := a.db.ExecContext(ctx, "UPDATE orders SET status = $1 WHERE order_id = $2", "FAILED", orderID)
	return err
}

// RefundPaymentActivity is a compensating activity to refund a charge via the Payment Service gRPC
func (a *OrderActivities) RefundPaymentActivity(ctx context.Context, transactionID string, amount float64) error {
	log.Printf("[Activity] RefundPaymentActivity (Compensating): Refunding transaction %s ($%.2f)", transactionID, amount)
	_, err := a.payClient.RefundPayment(ctx, &pbPayment.RefundPaymentRequest{
		TransactionId: transactionID,
		Amount:        amount,
	})
	return err
}
