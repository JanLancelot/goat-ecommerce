module github.com/janlancelot/goat-ecommerce/services/payment-service

go 1.25.0

replace github.com/janlancelot/goat-ecommerce/shared/proto => ../../shared/proto

require (
	github.com/janlancelot/goat-ecommerce/shared/proto v0.0.0-00010101000000-000000000000
	github.com/lib/pq v1.12.3
	google.golang.org/grpc v1.82.1
)

require (
	github.com/stripe/stripe-go/v72 v72.122.0 // indirect
	golang.org/x/net v0.53.0 // indirect
	golang.org/x/sys v0.43.0 // indirect
	golang.org/x/text v0.36.0 // indirect
	google.golang.org/genproto/googleapis/rpc v0.0.0-20260414002931-afd174a4e478 // indirect
	google.golang.org/protobuf v1.36.11 // indirect
)
