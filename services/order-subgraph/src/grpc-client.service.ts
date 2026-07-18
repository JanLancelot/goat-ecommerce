import { Injectable, OnModuleInit } from '@nestjs/common';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { join } from 'path';

@Injectable()
export class GrpcClientService implements OnModuleInit {
  private orderClient: any;
  private paymentClient: any;

  onModuleInit() {
    // --- Order Service gRPC Client ---
    const orderProtoPath = join(__dirname, '../../../shared/proto/order.proto');
    const orderPkgDef = protoLoader.loadSync(orderProtoPath, {
      keepCase: false,
      longs: String,
      enums: String,
      defaults: true,
      oneofs: true,
    });
    const orderProto = grpc.loadPackageDefinition(orderPkgDef) as any;
    const orderAddr = process.env.ORDER_SERVICE_ADDR || 'localhost:50051';
    this.orderClient = new orderProto.order.OrderService(
      orderAddr,
      grpc.credentials.createInsecure(),
    );
    console.log(`Connected to Order Service gRPC at ${orderAddr}`);

    // --- Payment Service gRPC Client ---
    const paymentProtoPath = join(__dirname, '../../../shared/proto/payment.proto');
    const paymentPkgDef = protoLoader.loadSync(paymentProtoPath, {
      keepCase: false,
      longs: String,
      enums: String,
      defaults: true,
      oneofs: true,
    });
    const paymentProto = grpc.loadPackageDefinition(paymentPkgDef) as any;
    const paymentAddr = process.env.PAYMENT_SERVICE_ADDR || 'localhost:50052';
    this.paymentClient = new paymentProto.payment.PaymentService(
      paymentAddr,
      grpc.credentials.createInsecure(),
    );
    console.log(`Connected to Payment Service gRPC at ${paymentAddr}`);
  }

  createOrder(userId: string, itemId: string, price: number, sellerId?: string): Promise<any> {
    return new Promise((resolve, reject) => {
      this.orderClient.CreateOrder({ userId, itemId, price, sellerId }, (err: any, res: any) => {
        if (err) return reject(err);
        resolve(res);
      });
    });
  }

  getOrder(orderId: string): Promise<any> {
    return new Promise((resolve, reject) => {
      this.orderClient.GetOrder({ orderId }, (err: any, res: any) => {
        if (err) return reject(err);
        resolve(res);
      });
    });
  }

  receiveItem(orderId: string): Promise<any> {
    return new Promise((resolve, reject) => {
      this.orderClient.SignalOrderReceived({ orderId }, (err: any, res: any) => {
        if (err) return reject(err);
        resolve(res);
      });
    });
  }

  signalOrderInspected(orderId: string, decision: string): Promise<any> {
    return new Promise((resolve, reject) => {
      this.orderClient.SignalOrderInspected({ orderId, decision }, (err: any, res: any) => {
        if (err) return reject(err);
        resolve(res);
      });
    });
  }

  processPayment(orderId: string, userId: string, amount: number): Promise<any> {
    return new Promise((resolve, reject) => {
      this.paymentClient.ProcessPayment(
        { orderId, userId, amount, paymentMethodId: 'card_default' },
        (err: any, res: any) => {
          if (err) return reject(err);
          resolve(res);
        },
      );
    });
  }
}
