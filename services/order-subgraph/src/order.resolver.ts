import { Resolver, Query, Mutation, Args, ID, Float, ObjectType, Field } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GrpcClientService } from './grpc-client.service';
import { RolesGuard } from './auth/roles.guard';
import { Roles } from './auth/roles.decorator';

@ObjectType()
export class Order {
  @Field(() => ID)
  orderId: string;

  @Field()
  userId: string;

  @Field()
  itemId: string;

  @Field(() => Float)
  price: number;

  @Field()
  status: string;
}

@ObjectType()
export class CreateOrderResult {
  @Field(() => ID)
  orderId: string;

  @Field()
  status: string;
}

@ObjectType()
export class PaymentResult {
  @Field(() => ID)
  transactionId: string;

  @Field()
  status: string;

  @Field({ nullable: true })
  errorMessage?: string;
}

@Resolver()
@UseGuards(RolesGuard)
export class OrderResolver {
  constructor(private readonly grpcClient: GrpcClientService) {}

  @Mutation(() => CreateOrderResult, { description: 'Place a new order — triggers Temporal Saga checkout workflow' })
  @Roles('buyer', 'admin')
  async createOrder(
    @Args('userId') userId: string,
    @Args('itemId') itemId: string,
    @Args('price', { type: () => Float }) price: number,
    @Args('sellerId', { nullable: true }) sellerId?: string,
  ): Promise<CreateOrderResult> {
    console.log(`[Order Subgraph] createOrder mutation: user=${userId}, item=${itemId}, price=${price}, seller=${sellerId}`);
    const res = await this.grpcClient.createOrder(userId, itemId, price, sellerId);
    return { orderId: res.orderId, status: res.status };
  }

  @Query(() => Order, { nullable: true, description: 'Retrieve an order by ID' })
  async order(@Args('orderId', { type: () => ID }) orderId: string): Promise<Order | null> {
    console.log(`[Order Subgraph] order query: orderId=${orderId}`);
    try {
      const res = await this.grpcClient.getOrder(orderId);
      return {
        orderId: res.orderId,
        userId: res.userId,
        itemId: res.itemId,
        price: res.price,
        status: res.status,
      };
    } catch (err) {
      console.error(`[Order Subgraph] GetOrder failed:`, err.message);
      return null;
    }
  }

  @Mutation(() => PaymentResult, { description: 'Process a standalone payment' })
  async processPayment(
    @Args('orderId') orderId: string,
    @Args('userId') userId: string,
    @Args('amount', { type: () => Float }) amount: number,
  ): Promise<PaymentResult> {
    console.log(`[Order Subgraph] processPayment mutation: order=${orderId}, amount=${amount}`);
    const res = await this.grpcClient.processPayment(orderId, userId, amount);
    return {
      transactionId: res.transactionId,
      status: res.status,
      errorMessage: res.errorMessage || null,
    };
  }

  @Mutation(() => Boolean, { description: 'Signal that an order physical item has been received at the hub' })
  @Roles('admin')
  async receiveItem(@Args('orderId') orderId: string): Promise<boolean> {
    console.log(`[Order Subgraph] receiveItem mutation: order=${orderId}`);
    const res = await this.grpcClient.receiveItem(orderId);
    return res.success;
  }

  @Mutation(() => Boolean, { description: 'Signal that an order physical item has been inspected' })
  @Roles('admin')
  async signalOrderInspected(
    @Args('orderId') orderId: string,
    @Args('decision') decision: string,
  ): Promise<boolean> {
    console.log(`[Order Subgraph] signalOrderInspected mutation: order=${orderId}, decision=${decision}`);
    const res = await this.grpcClient.signalOrderInspected(orderId, decision);
    return res.success;
  }
}
