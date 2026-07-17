import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProductEntity } from './entities/product.entity';
import { SkuEntity } from './entities/sku.entity';
import { BidEntity } from './entities/bid.entity';
import { AskEntity } from './entities/ask.entity';
import * as path from 'path';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';

@Injectable()
export class CatalogService implements OnModuleInit {
  private orderServiceClient: any;

  constructor(
    @InjectRepository(ProductEntity)
    private readonly productRepository: Repository<ProductEntity>,
    @InjectRepository(SkuEntity)
    private readonly skuRepository: Repository<SkuEntity>,
    @InjectRepository(BidEntity)
    private readonly bidRepository: Repository<BidEntity>,
    @InjectRepository(AskEntity)
    private readonly askRepository: Repository<AskEntity>,
  ) {}

  async onModuleInit() {
    // Self-seed catalog if it is empty!
    const count = await this.productRepository.count();
    if (count === 0) {
      console.log('[Catalog Service] Database is empty. Seeding catalog items...');
      await this.seedCatalog();
    }
    this.initGrpcClient();
  }

  private initGrpcClient() {
    try {
      const PROTO_PATH = path.resolve(__dirname, '../../../shared/proto/order.proto');
      const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
        keepCase: true,
        longs: String,
        enums: String,
        defaults: true,
        oneofs: true,
      });
      const orderProto = grpc.loadPackageDefinition(packageDefinition).order as any;
      const orderSrvAddr = process.env.ORDER_SERVICE_ADDR || 'localhost:50051';
      this.orderServiceClient = new orderProto.OrderService(
        orderSrvAddr,
        grpc.credentials.createInsecure()
      );
      console.log(`[Catalog Service] Connected to Order Service gRPC at ${orderSrvAddr}`);
    } catch (err) {
      console.error('[Catalog Service] Failed to initialize gRPC client:', err);
    }
  }

  async findAll(): Promise<ProductEntity[]> {
    return this.productRepository.find({
      relations: ['skus'],
    });
  }

  async findOne(id: string): Promise<ProductEntity | null> {
    return this.productRepository.findOne({
      where: { id },
      relations: ['skus'],
    });
  }

  async createProduct(
    id: string,
    name: string,
    brand: string,
    model: string,
    colorway: string,
    category: string,
    description: string,
    image: string,
    sizes: { size: string; price: number; inventoryCount: number }[],
  ): Promise<ProductEntity> {
    const product = this.productRepository.create({
      id,
      name,
      brand,
      model,
      colorway,
      category,
      description,
      image,
    });

    const savedProduct = await this.productRepository.save(product);

    const skus = sizes.map((s) => {
      return this.skuRepository.create({
        id: `sku_${id}_${s.size.replace('.', '_')}`,
        productId: savedProduct.id,
        size: s.size,
        price: s.price,
        inventoryCount: s.inventoryCount,
      });
    });

    await this.skuRepository.save(skus);
    
    return this.findOne(savedProduct.id);
  }

  async seedCatalog() {
    const items = [
      {
        id: 'prod_yeezy_350',
        name: 'Adidas Yeezy Boost 350 V2',
        brand: 'Adidas',
        model: 'Yeezy Boost 350',
        colorway: 'Grey/Orange',
        category: 'SNEAKERS',
        description: 'Comfortable lifestyle sneakers designed by Kanye West, primeknit upper',
        image: 'https://images.unsplash.com/photo-1584735935682-2f2b69dff9d2?q=80&w=600',
        sizes: [
          { size: '8', price: 220, inventoryCount: 5 },
          { size: '9', price: 220, inventoryCount: 5 },
          { size: '9.5', price: 220, inventoryCount: 5 },
          { size: '10', price: 220, inventoryCount: 1 }, // scarce!
          { size: '10.5', price: 220, inventoryCount: 5 },
          { size: '11', price: 220, inventoryCount: 5 },
          { size: '12', price: 220, inventoryCount: 5 },
          { size: '13', price: 220, inventoryCount: 1 }, // scarce!
        ],
      },
      {
        id: 'prod_jordan_1',
        name: 'Nike Air Jordan 1 Retro High',
        brand: 'Nike',
        model: 'Jordan 1',
        colorway: 'Red/Black/White',
        category: 'SNEAKERS',
        description: 'Classic basketball high top sneakers in red and black colorway',
        image: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?q=80&w=600',
        sizes: [
          { size: '8', price: 180, inventoryCount: 4 },
          { size: '9', price: 180, inventoryCount: 3 },
          { size: '9.5', price: 180, inventoryCount: 5 },
          { size: '10', price: 180, inventoryCount: 4 },
          { size: '10.5', price: 180, inventoryCount: 2 },
          { size: '11', price: 180, inventoryCount: 2 },
          { size: '12', price: 180, inventoryCount: 4 },
          { size: '13', price: 180, inventoryCount: 2 },
        ],
      },
      {
        id: 'prod_af1',
        name: 'Nike Air Force 1 Low',
        brand: 'Nike',
        model: 'Air Force 1',
        colorway: 'Triple White',
        category: 'SNEAKERS',
        description: 'Iconic low top white leather shoes, comfortable street style staple',
        image: 'https://images.unsplash.com/photo-1608231387042-66d1773070a5?q=80&w=600',
        sizes: [
          { size: '8', price: 110, inventoryCount: 10 },
          { size: '9', price: 110, inventoryCount: 8 },
          { size: '9.5', price: 110, inventoryCount: 12 },
          { size: '10', price: 110, inventoryCount: 12 },
          { size: '10.5', price: 110, inventoryCount: 15 },
          { size: '11', price: 110, inventoryCount: 12 },
          { size: '12', price: 110, inventoryCount: 9 },
          { size: '13', price: 110, inventoryCount: 4 },
        ],
      },
      {
        id: 'prod_jordan_4',
        name: 'Jordan 4 Retro Military Blue',
        brand: 'Jordan',
        model: 'Jordan 4',
        colorway: 'Military Blue',
        category: 'SNEAKERS',
        description: 'Retro style Jordans with blue accents and mesh panels',
        image: 'https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?q=80&w=600',
        sizes: [
          { size: '8', price: 210, inventoryCount: 3 },
          { size: '9', price: 210, inventoryCount: 3 },
          { size: '9.5', price: 210, inventoryCount: 4 },
          { size: '10', price: 210, inventoryCount: 2 },
          { size: '10.5', price: 210, inventoryCount: 3 },
          { size: '11', price: 210, inventoryCount: 2 },
          { size: '12', price: 210, inventoryCount: 1 },
          { size: '13', price: 210, inventoryCount: 2 },
        ],
      },
      {
        id: 'prod_air_mag',
        name: 'Nike Air Mag',
        brand: 'Nike',
        model: 'Air Mag',
        colorway: 'Grey/LED',
        category: 'SNEAKERS',
        description: 'Futuristic self-lacing high tops from Back to the Future Part II (declines payment)',
        image: 'https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?q=80&w=600',
        sizes: [
          { size: '10', price: 999, inventoryCount: 1 },
        ],
      },
      {
        id: 'prod_supreme_hoodie',
        name: 'Supreme Box Logo Hoodie Black',
        brand: 'Supreme',
        model: 'Box Logo Hoodie',
        colorway: 'Black',
        category: 'STREETWEAR',
        description: 'Limited drop supreme streetwear item, heavyweight cotton fleece',
        image: 'https://images.unsplash.com/photo-1606107557195-0e29a4b5b4aa?q=80&w=600',
        sizes: [
          { size: 'S', price: 160, inventoryCount: 2 },
          { size: 'M', price: 160, inventoryCount: 4 },
          { size: 'L', price: 160, inventoryCount: 3 },
          { size: 'XL', price: 160, inventoryCount: 1 },
        ],
      },
    ];

    for (const item of items) {
      await this.createProduct(
        item.id,
        item.name,
        item.brand,
        item.model,
        item.colorway,
        item.category,
        item.description,
        item.image,
        item.sizes,
      );
    }
    console.log('[Catalog Service] Successfully seeded default products.');
  }

  async findBidsBySku(skuId: string): Promise<BidEntity[]> {
    return this.bidRepository.find({
      where: { skuId, status: 'ACTIVE' },
      order: { price: 'DESC', createdAt: 'ASC' },
    });
  }

  async findAsksBySku(skuId: string): Promise<AskEntity[]> {
    return this.askRepository.find({
      where: { skuId, status: 'ACTIVE' },
      order: { price: 'ASC', createdAt: 'ASC' },
    });
  }

  async placeBid(userId: string, skuId: string, price: number): Promise<BidEntity> {
    const sku = await this.skuRepository.findOne({ where: { id: skuId } });
    if (!sku) throw new Error(`SKU size variant ${skuId} not found.`);

    const bid = this.bidRepository.create({
      id: `bid_${Math.random().toString(36).substring(2, 11)}`,
      userId,
      productId: sku.productId,
      skuId,
      price,
      status: 'ACTIVE',
    });

    const savedBid = await this.bidRepository.save(bid);
    console.log(`[Catalog Matcher] New ACTIVE bid placed by ${userId} on SKU ${skuId} for $${price}`);
    
    // Trigger match check asynchronously
    this.matchCrossings(skuId).catch((err) => {
      console.error('[Catalog Matcher] Error in match check:', err);
    });

    return savedBid;
  }

  async placeAsk(userId: string, skuId: string, price: number): Promise<AskEntity> {
    const sku = await this.skuRepository.findOne({ where: { id: skuId } });
    if (!sku) throw new Error(`SKU size variant ${skuId} not found.`);

    const ask = this.askRepository.create({
      id: `ask_${Math.random().toString(36).substring(2, 11)}`,
      userId,
      productId: sku.productId,
      skuId,
      price,
      status: 'ACTIVE',
    });

    const savedAsk = await this.askRepository.save(ask);
    console.log(`[Catalog Matcher] New ACTIVE ask placed by ${userId} on SKU ${skuId} for $${price}`);
    
    // Trigger match check asynchronously
    this.matchCrossings(skuId).catch((err) => {
      console.error('[Catalog Matcher] Error in match check:', err);
    });

    return savedAsk;
  }

  async matchCrossings(skuId: string): Promise<void> {
    const activeBids = await this.bidRepository.find({
      where: { skuId, status: 'ACTIVE' },
      order: { price: 'DESC', createdAt: 'ASC' },
    });

    const activeAsks = await this.askRepository.find({
      where: { skuId, status: 'ACTIVE' },
      order: { price: 'ASC', createdAt: 'ASC' },
    });

    if (activeBids.length === 0 || activeAsks.length === 0) return;

    const highestBid = activeBids[0];
    const lowestAsk = activeAsks[0];

    const bidPrice = parseFloat(highestBid.price as any);
    const askPrice = parseFloat(lowestAsk.price as any);

    if (bidPrice >= askPrice) {
      console.log(`[Catalog Matcher] Crossing crossed! Bid $${bidPrice} >= Ask $${askPrice} for SKU ${skuId}`);
      
      // Determine match execution price: match older listing
      const matchPrice = highestBid.createdAt < lowestAsk.createdAt ? bidPrice : askPrice;

      highestBid.status = 'COMPLETED';
      lowestAsk.status = 'COMPLETED';

      await this.bidRepository.save(highestBid);
      await this.askRepository.save(lowestAsk);

      console.log(`[Catalog Matcher] Order matched at $${matchPrice}. Spawning Temporal Order Saga...`);

      if (this.orderServiceClient) {
        this.orderServiceClient.CreateOrder({
          user_id: highestBid.userId,
          item_id: `${skuId} matched (Bid: ${highestBid.id}, Ask: ${lowestAsk.id})`,
          price: matchPrice,
        }, (err: any, response: any) => {
          if (err) {
            console.error('[Catalog Matcher] Failed to trigger CreateOrder gRPC:', err);
          } else {
            console.log(`[Catalog Matcher] Successfully created matched order ${response.order_id} for match price $${matchPrice}`);
          }
        });
      } else {
        console.error('[Catalog Matcher] Order Service gRPC client not initialized! Cannot create order.');
      }

      // Check again recursively for remaining crossings
      await this.matchCrossings(skuId);
    }
  }
}
