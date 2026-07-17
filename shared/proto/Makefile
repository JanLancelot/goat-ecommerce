.PHONY: all gen-go gen-python clean

all: gen-go gen-python

gen-go:
	mkdir -p user order payment authentication catalog
	protoc --proto_path=. \
		--go_out=. --go_opt=module=github.com/janlancelot/goat-ecommerce/shared/proto \
		--go-grpc_out=. --go-grpc_opt=module=github.com/janlancelot/goat-ecommerce/shared/proto \
		*.proto

gen-python:
	mkdir -p python
	python3 -m pip install grpcio-tools --quiet
	python3 -m grpc_tools.protoc --proto_path=. --python_out=python --grpc_python_out=python *.proto

clean:
	rm -rf user/ order/ payment/ authentication/ catalog/ python/
