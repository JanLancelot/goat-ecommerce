import { Resolver, Query, Mutation, Args, ID, Float, ObjectType, Field, Int } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import { RolesGuard } from './auth/roles.guard';
import { Roles } from './auth/roles.decorator';

@ObjectType()
export class Sku {
  @Field(() => ID)
  id: string;

  @Field()
  productId: string;

  @Field()
  size: string;

  @Field(() => Float)
  price: number;

  @Field()
  inventoryCount: number;
}

@ObjectType()
export class Product {
  @Field(() => ID)
  id: string;

  @Field()
  name: string;

  @Field()
  brand: string;

  @Field()
  model: string;

  @Field({ nullable: true })
  colorway?: string;

  @Field()
  category: string;

  @Field({ nullable: true })
  description?: string;

  @Field({ nullable: true })
  image?: string;

  @Field(() => [Sku])
  skus: Sku[];
}

@Resolver(() => Product)
@UseGuards(RolesGuard)
export class CatalogResolver {
  constructor(private readonly catalogService: CatalogService) {}

  @Query(() => [Product], { description: 'Get all catalog products with size variants' })
  async products(): Promise<Product[]> {
    console.log('[Catalog Service] GraphQL query products called');
    const entities = await this.catalogService.findAll();
    return entities.map((p) => ({
      id: p.id,
      name: p.name,
      brand: p.brand,
      model: p.model,
      colorway: p.colorway || '',
      category: p.category,
      description: p.description || '',
      image: p.image || '',
      skus: p.skus ? p.skus.map((s) => ({
        id: s.id,
        productId: s.productId,
        size: s.size,
        price: parseFloat(s.price as any),
        inventoryCount: s.inventoryCount,
      })) : [],
    }));
  }

  @Query(() => Product, { nullable: true, description: 'Get a product by ID' })
  async product(@Args('id', { type: () => ID }) id: string): Promise<Product | null> {
    console.log('[Catalog Service] GraphQL query product called:', id);
    const p = await this.catalogService.findOne(id);
    if (!p) return null;
    return {
      id: p.id,
      name: p.name,
      brand: p.brand,
      model: p.model,
      colorway: p.colorway || '',
      category: p.category,
      description: p.description || '',
      image: p.image || '',
      skus: p.skus ? p.skus.map((s) => ({
        id: s.id,
        productId: s.productId,
        size: s.size,
        price: parseFloat(s.price as any),
        inventoryCount: s.inventoryCount,
      })) : [],
    };
  }

  @Query(() => [Bid], { description: 'Get active bids for a specific size SKU' })
  async activeBids(@Args('skuId') skuId: string): Promise<Bid[]> {
    console.log('[Catalog Service] GraphQL query activeBids called for SKU:', skuId);
    const entities = await this.catalogService.findBidsBySku(skuId);
    return entities.map((b) => ({
      id: b.id,
      userId: b.userId,
      productId: b.productId,
      skuId: b.skuId,
      price: parseFloat(b.price as any),
      status: b.status,
      createdAt: b.createdAt.toISOString(),
    }));
  }

  @Query(() => [Ask], { description: 'Get active asks for a specific size SKU' })
  async activeAsks(@Args('skuId') skuId: string): Promise<Ask[]> {
    console.log('[Catalog Service] GraphQL query activeAsks called for SKU:', skuId);
    const entities = await this.catalogService.findAsksBySku(skuId);
    return entities.map((a) => ({
      id: a.id,
      userId: a.userId,
      productId: a.productId,
      skuId: a.skuId,
      price: parseFloat(a.price as any),
      status: a.status,
      createdAt: a.createdAt.toISOString(),
    }));
  }

  @Mutation(() => Bid, { description: 'Place a buying bid offer on a shoe SKU size' })
  @Roles('buyer', 'admin')
  async placeBid(
    @Args('userId') userId: string,
    @Args('skuId') skuId: string,
    @Args('price', { type: () => Float }) price: number,
  ): Promise<Bid> {
    console.log(`[Catalog Service] GraphQL mutation placeBid called: User=${userId}, SKU=${skuId}, Price=${price}`);
    const b = await this.catalogService.placeBid(userId, skuId, price);
    return {
      id: b.id,
      userId: b.userId,
      productId: b.productId,
      skuId: b.skuId,
      price: parseFloat(b.price as any),
      status: b.status,
      createdAt: b.createdAt.toISOString(),
    };
  }

  @Mutation(() => Ask, { description: 'Place a selling ask listing on a shoe SKU size' })
  @Roles('seller', 'admin')
  async placeAsk(
    @Args('userId') userId: string,
    @Args('skuId') skuId: string,
    @Args('price', { type: () => Float }) price: number,
  ): Promise<Ask> {
    console.log(`[Catalog Service] GraphQL mutation placeAsk called: User=${userId}, SKU=${skuId}, Price=${price}`);
    const a = await this.catalogService.placeAsk(userId, skuId, price);
    return {
      id: a.id,
      userId: a.userId,
      productId: a.productId,
      skuId: a.skuId,
      price: parseFloat(a.price as any),
      status: a.status,
      createdAt: a.createdAt.toISOString(),
    };
  }

  @Query(() => Int, { description: 'Get live inventory count reflecting locks from Redis' })
  async liveStock(@Args('skuId') skuId: string): Promise<number> {
    return this.catalogService.getLiveStock(skuId);
  }

  @Mutation(() => HoldResponse, { description: 'Create a short-TTL session inventory hold' })
  @Roles('buyer', 'admin')
  async createHold(
    @Args('userId') userId: string,
    @Args('skuId') skuId: string,
    @Args('durationSec', { type: () => Int, defaultValue: 60 }) durationSec: number,
  ): Promise<HoldResponse> {
    console.log(`[Catalog GraphQL] createHold: User=${userId}, SKU=${skuId}, Duration=${durationSec}`);
    const res = await this.catalogService.createInventoryHold(userId, skuId, durationSec);
    return {
      success: res.success,
      holdId: res.success ? `hold_${userId}_${skuId}` : undefined,
      expiresAt: res.expiresAt ? res.expiresAt.toISOString() : undefined,
      error: res.error,
    };
  }

  @Mutation(() => Boolean, { description: 'Release a session inventory hold back to pool' })
  @Roles('buyer', 'admin')
  async releaseHold(
    @Args('userId') userId: string,
    @Args('skuId') skuId: string,
  ): Promise<boolean> {
    console.log(`[Catalog GraphQL] releaseHold: User=${userId}, SKU=${skuId}`);
    return this.catalogService.releaseInventoryHold(userId, skuId);
  }
}

@ObjectType()
export class HoldResponse {
  @Field()
  success: boolean;

  @Field({ nullable: true })
  holdId?: string;

  @Field({ nullable: true })
  expiresAt?: string;

  @Field({ nullable: true })
  error?: string;
}

@ObjectType()
export class Bid {
  @Field(() => ID)
  id: string;

  @Field()
  userId: string;

  @Field()
  productId: string;

  @Field()
  skuId: string;

  @Field(() => Float)
  price: number;

  @Field()
  status: string;

  @Field()
  createdAt: string;
}

@ObjectType()
export class Ask {
  @Field(() => ID)
  id: string;

  @Field()
  userId: string;

  @Field()
  productId: string;

  @Field()
  skuId: string;

  @Field(() => Float)
  price: number;

  @Field()
  status: string;

  @Field()
  createdAt: string;
}
