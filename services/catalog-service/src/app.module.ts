import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloFederationDriver, ApolloFederationDriverConfig } from '@nestjs/apollo';
import { ProductEntity } from './entities/product.entity';
import { SkuEntity } from './entities/sku.entity';
import { BidEntity } from './entities/bid.entity';
import { AskEntity } from './entities/ask.entity';
import { CatalogService } from './catalog.service';
import { CatalogResolver } from './catalog.resolver';
import { CatalogController } from './catalog.controller';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5435', 10),
      username: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASS || 'password',
      database: process.env.DB_NAME || 'catalog_db',
      entities: [ProductEntity, SkuEntity, BidEntity, AskEntity],
      synchronize: true, // Auto-create schema in dev environment
    }),
    TypeOrmModule.forFeature([ProductEntity, SkuEntity, BidEntity, AskEntity]),
    GraphQLModule.forRoot<ApolloFederationDriverConfig>({
      driver: ApolloFederationDriver,
      autoSchemaFile: {
        federation: 2,
      },
    }),
  ],
  controllers: [CatalogController],
  providers: [CatalogService, CatalogResolver],
})
export class AppModule {}
