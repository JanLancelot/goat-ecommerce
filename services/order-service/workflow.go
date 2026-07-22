package main

import (
	"context"
	"database/sql"
	"log"
	"strings"
	"time"

	pbAuth "github.com/janlancelot/goat-ecommerce/shared/proto/authentication"
	pbCatalog "github.com/janlancelot/goat-ecommerce/shared/proto/catalog"
	pbPayment "github.com/janlancelot/goat-ecommerce/shared/proto/payment"
	"go.temporal.io/sdk/workflow"
)

// FulfillOrderParams defines the inputs required to trigger the checkout workflow
type FulfillOrderParams struct {
	OrderID  string
	UserID   string
	ItemID   string
	Price    float64
	SellerID string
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
	db            *sql.DB
	payClient     pbPayment.PaymentServiceClient
	authClient    pbAuth.AuthenticationServiceClient
	catalogClient pbCatalog.CatalogServiceClient
}

// FulfillOrderWorkflow orchestrates the Order Checkout & Physical Authentication Saga
func FulfillOrderWorkflow(ctx workflow.Context, params FulfillOrderParams) (FulfillOrderResult, error) {
	// 30-second timeout for activity steps (higher limit to allow network time)
	ao := workflow.ActivityOptions{
		StartToCloseTimeout: 30 * time.Second,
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
		_ = workflow.ExecuteActivity(ctx, activities.UpdateOrderStatusActivity, params.OrderID, "FAILED").Get(ctx, nil)
		_ = workflow.ExecuteActivity(ctx, activities.ReleaseCatalogHoldActivity, params.UserID, params.ItemID).Get(ctx, nil)
		return FulfillOrderResult{Status: "FAILED_PAYMENT_ERROR"}, err
	}

	if payResp.Status != "SUCCESS" {
		logger.Warn("Payment declined by payment engine. Triggering CancelOrder compensation...", "Error", payResp.ErrorMessage)
		_ = workflow.ExecuteActivity(ctx, activities.UpdateOrderStatusActivity, params.OrderID, "FAILED").Get(ctx, nil)
		_ = workflow.ExecuteActivity(ctx, activities.ReleaseCatalogHoldActivity, params.UserID, params.ItemID).Get(ctx, nil)
		return FulfillOrderResult{Status: "FAILED_PAYMENT_DECLINED"}, nil
	}

	// Step 3: Confirm Order in database (PAID status)
	err = workflow.ExecuteActivity(ctx, activities.UpdateOrderStatusActivity, params.OrderID, "PAID").Get(ctx, nil)
	if err != nil {
		logger.Error("Saga ConfirmOrderActivity failed. Triggering Refund compensation...", "Error", err)
		_ = workflow.ExecuteActivity(ctx, activities.RefundPaymentActivity, payResp.TransactionID, params.Price).Get(ctx, nil)
		_ = workflow.ExecuteActivity(ctx, activities.UpdateOrderStatusActivity, params.OrderID, "FAILED").Get(ctx, nil)
		_ = workflow.ExecuteActivity(ctx, activities.ReleaseCatalogHoldActivity, params.UserID, params.ItemID).Get(ctx, nil)
		return FulfillOrderResult{Status: "FAILED_CONFIRMATION_ERROR"}, err
	}

	// Confirm hold in catalog-service
	_ = workflow.ExecuteActivity(ctx, activities.ConfirmCatalogHoldActivity, params.UserID, params.ItemID).Get(ctx, nil)

	// Step 4: Transition to AWAITING_SHIPMENT_TO_PLATFORM
	logger.Info("Order PAID. Moving to AWAITING_SHIPMENT_TO_PLATFORM", "OrderID", params.OrderID)
	err = workflow.ExecuteActivity(ctx, activities.UpdateOrderStatusActivity, params.OrderID, "AWAITING_SHIPMENT_TO_PLATFORM").Get(ctx, nil)
	if err != nil {
		logger.Error("Failed to update status to AWAITING_SHIPMENT_TO_PLATFORM", "Error", err)
	}

	// Step 5: Wait for Signal from Operator that Item was Received at Driplock Facility (with 7-day timeout)
	logger.Info("Waiting for ShipToPlatformSignal...", "OrderID", params.OrderID)
	signalChan := workflow.GetSignalChannel(ctx, "ShipToPlatformSignal")
	shipReceived := false
	selector := workflow.NewSelector(ctx)
	selector.AddReceive(signalChan, func(c workflow.ReceiveChannel, more bool) {
		c.Receive(ctx, nil)
		shipReceived = true
	})
	shipTimer := workflow.NewTimer(ctx, 7*24*time.Hour)
	selector.AddFuture(shipTimer, func(f workflow.Future) {
		logger.Warn("ShipToPlatformSignal timed out.", "OrderID", params.OrderID)
	})
	selector.Select(ctx)

	if !shipReceived {
		logger.Warn("Seller shipment timed out. Triggering cancellation and buyer refund...", "OrderID", params.OrderID)
		_ = workflow.ExecuteActivity(ctx, activities.UpdateOrderStatusActivity, params.OrderID, "EXPIRED_SELLER_NO_SHIP").Get(ctx, nil)
		_ = workflow.ExecuteActivity(ctx, activities.RefundPaymentActivity, payResp.TransactionID, params.Price).Get(ctx, nil)
		_ = workflow.ExecuteActivity(ctx, activities.ReleaseCatalogHoldActivity, params.UserID, params.ItemID).Get(ctx, nil)
		return FulfillOrderResult{Status: "CANCELLED_SELLER_TIMEOUT", TransactionID: payResp.TransactionID}, nil
	}
	logger.Info("ShipToPlatformSignal received. Product has arrived at hub.", "OrderID", params.OrderID)

	// Step 6: Update status to AUTHENTICATING
	err = workflow.ExecuteActivity(ctx, activities.UpdateOrderStatusActivity, params.OrderID, "AUTHENTICATING").Get(ctx, nil)
	if err != nil {
		logger.Error("Failed to update status to AUTHENTICATING", "Error", err)
	}

	// Step 7: Call Authentication Service gRPC to initialize the inspection task
	logger.Info("Calling Authentication Service to create inspection task", "OrderID", params.OrderID)
	err = workflow.ExecuteActivity(ctx, activities.CreateInspectionActivity, params.OrderID, params.ItemID).Get(ctx, nil)
	if err != nil {
		logger.Error("Failed to create inspection task in Authentication Service", "Error", err)
		// We continue, but this is a critical alert in production
	}

	// Step 8: Wait for InspectionDecisionSignal (PASS or FAIL) (with 3-day timeout)
	logger.Info("Waiting for InspectionDecisionSignal...", "OrderID", params.OrderID)
	var decision string
	decisionChan := workflow.GetSignalChannel(ctx, "InspectionDecisionSignal")
	inspectionReceived := false
	selectorDecision := workflow.NewSelector(ctx)
	selectorDecision.AddReceive(decisionChan, func(c workflow.ReceiveChannel, more bool) {
		c.Receive(ctx, &decision)
		inspectionReceived = true
	})
	inspTimer := workflow.NewTimer(ctx, 3*24*time.Hour)
	selectorDecision.AddFuture(inspTimer, func(f workflow.Future) {
		logger.Warn("InspectionDecisionSignal timed out.", "OrderID", params.OrderID)
	})
	selectorDecision.Select(ctx)

	if !inspectionReceived {
		logger.Warn("Inspection decision timed out. Refunding buyer...", "OrderID", params.OrderID)
		_ = workflow.ExecuteActivity(ctx, activities.UpdateOrderStatusActivity, params.OrderID, "EXPIRED_INSPECTION_TIMEOUT").Get(ctx, nil)
		_ = workflow.ExecuteActivity(ctx, activities.RefundPaymentActivity, payResp.TransactionID, params.Price).Get(ctx, nil)
		return FulfillOrderResult{Status: "CANCELLED_INSPECTION_TIMEOUT", TransactionID: payResp.TransactionID}, nil
	}
	logger.Info("InspectionDecisionSignal received.", "OrderID", params.OrderID, "Decision", decision)

	// Step 9: Handle Decision
	if decision == "PASS" {
		logger.Info("Authentication PASSED. Releasing payout escrow to seller Connect account...", "OrderID", params.OrderID)
		_ = workflow.ExecuteActivity(ctx, activities.UpdateOrderStatusActivity, params.OrderID, "AUTH_PASSED").Get(ctx, nil)

		// Release payout activity calling payment-service ReleasePayout gRPC
		_ = workflow.ExecuteActivity(ctx, activities.ReleasePayoutActivity, payResp.TransactionID, params.SellerID, params.Price).Get(ctx, nil)

		// Transition to SHIPPED_TO_BUYER
		_ = workflow.ExecuteActivity(ctx, activities.UpdateOrderStatusActivity, params.OrderID, "SHIPPED_TO_BUYER").Get(ctx, nil)

		// Sleep for 4 seconds to simulate transport shipping
		workflow.Sleep(ctx, 4*time.Second)

		// Final transition to COMPLETE
		_ = workflow.ExecuteActivity(ctx, activities.UpdateOrderStatusActivity, params.OrderID, "COMPLETE").Get(ctx, nil)

		return FulfillOrderResult{
			Status:        "COMPLETE",
			TransactionID: payResp.TransactionID,
		}, nil
	}

	// decision == "FAIL"
	logger.Warn("Authentication FAILED. Initiating refund to buyer and return shipping...", "OrderID", params.OrderID)
	_ = workflow.ExecuteActivity(ctx, activities.UpdateOrderStatusActivity, params.OrderID, "AUTH_FAILED").Get(ctx, nil)

	// Compensate: Refund payment
	_ = workflow.ExecuteActivity(ctx, activities.RefundPaymentActivity, payResp.TransactionID, params.Price).Get(ctx, nil)

	// Update status to REFUNDED / FAILED
	_ = workflow.ExecuteActivity(ctx, activities.UpdateOrderStatusActivity, params.OrderID, "REFUNDED").Get(ctx, nil)

	return FulfillOrderResult{
		Status:        "REFUNDED",
		TransactionID: payResp.TransactionID,
	}, nil
}

// CreateOrderActivity inserts a new PENDING order in PostgreSQL
func (a *OrderActivities) CreateOrderActivity(ctx context.Context, params FulfillOrderParams) error {
	log.Printf("[Activity] CreateOrderActivity: Inserting order %s as PENDING", params.OrderID)
	_, err := a.db.ExecContext(ctx,
		"INSERT INTO orders (order_id, user_id, item_id, price, status, seller_id) VALUES ($1, $2, $3, $4, $5, $6)",
		params.OrderID, params.UserID, params.ItemID, params.Price, "PENDING", params.SellerID,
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

// UpdateOrderStatusActivity updates the order status in PostgreSQL
func (a *OrderActivities) UpdateOrderStatusActivity(ctx context.Context, orderID string, status string) error {
	log.Printf("[Activity] UpdateOrderStatusActivity: Setting order %s status to %s", orderID, status)
	_, err := a.db.ExecContext(ctx, "UPDATE orders SET status = $1 WHERE order_id = $2", status, orderID)
	return err
}

// CreateInspectionActivity invokes the Authentication Service over gRPC to initialize the inspection task
func (a *OrderActivities) CreateInspectionActivity(ctx context.Context, orderID string, itemID string) error {
	log.Printf("[Activity] CreateInspectionActivity: Calling Authentication Service gRPC to create inspection for order %s", orderID)
	_, err := a.authClient.CreateInspection(ctx, &pbAuth.CreateInspectionRequest{
		OrderId: orderID,
		ItemId:  itemID,
	})
	return err
}

// ReleasePayoutActivity invokes the Payment Service over gRPC to release the Stripe Connect payout
func (a *OrderActivities) ReleasePayoutActivity(ctx context.Context, transactionID string, sellerID string, price float64) error {
	payoutAmount := price * 0.95 // 5% marketplace fee
	log.Printf("[Activity] ReleasePayoutActivity: Calling Payment Service gRPC to release $%.2f to seller Connect account %s (Marketplace fee: $%.2f)", payoutAmount, sellerID, price*0.05)
	
	destinationSeller := sellerID
	if destinationSeller == "" {
		destinationSeller = "acct_mock_fallback_seller"
	}

	_, err := a.payClient.ReleasePayout(ctx, &pbPayment.ReleasePayoutRequest{
		TransactionId: transactionID,
		SellerId:      destinationSeller,
		Amount:        payoutAmount,
	})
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

// ConfirmCatalogHoldActivity invokes the Catalog Service over gRPC to confirm the inventory hold
func (a *OrderActivities) ConfirmCatalogHoldActivity(ctx context.Context, userID string, itemID string) error {
	skuID := extractSkuID(itemID)
	if skuID == "" {
		log.Printf("[Activity] ConfirmCatalogHoldActivity: No catalog sku ID found in itemID '%s'. Skipping.", itemID)
		return nil
	}
	log.Printf("[Activity] ConfirmCatalogHoldActivity: Calling Catalog Service gRPC to confirm hold for User=%s SKU=%s", userID, skuID)
	if a.catalogClient == nil {
		log.Printf("[Activity] ConfirmCatalogHoldActivity error: Catalog client not initialized")
		return nil
	}
	_, err := a.catalogClient.ConfirmHold(ctx, &pbCatalog.ConfirmHoldRequest{
		UserId: userID,
		SkuId:  skuID,
	})
	return err
}

// ReleaseCatalogHoldActivity invokes the Catalog Service over gRPC to release the inventory hold
func (a *OrderActivities) ReleaseCatalogHoldActivity(ctx context.Context, userID string, itemID string) error {
	skuID := extractSkuID(itemID)
	if skuID == "" {
		log.Printf("[Activity] ReleaseCatalogHoldActivity: No catalog sku ID found in itemID '%s'. Skipping.", itemID)
		return nil
	}
	log.Printf("[Activity] ReleaseCatalogHoldActivity (Compensating): Calling Catalog Service gRPC to release hold for User=%s SKU=%s", userID, skuID)
	if a.catalogClient == nil {
		log.Printf("[Activity] ReleaseCatalogHoldActivity error: Catalog client not initialized")
		return nil
	}
	_, err := a.catalogClient.ReleaseHold(ctx, &pbCatalog.ReleaseHoldRequest{
		UserId: userID,
		SkuId:  skuID,
	})
	return err
}

func extractSkuID(itemID string) string {
	if strings.HasPrefix(itemID, "sku_") {
		return strings.Split(itemID, " ")[0]
	}
	idx := strings.Index(itemID, "(sku: ")
	if idx != -1 {
		sub := itemID[idx+6:]
		endIdx := strings.Index(sub, ")")
		if endIdx != -1 {
			return sub[:endIdx]
		}
	}
	return ""
}
