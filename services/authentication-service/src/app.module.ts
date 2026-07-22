import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloFederationDriver, ApolloFederationDriverConfig } from '@nestjs/apollo';
import { InspectionEntity } from './inspection.entity';
import { InspectionService } from './inspection.service';
import { InspectionResolver } from './inspection.resolver';
import { InspectionController } from './inspection.controller';

/**
 * Physical Item Authenticity Verification & Inspection Service Module
 * Note: User identity authentication (JWT, logins, Keycloak) is managed separately via User Service and Edge Gateway.
 */
@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5435', 10),
      username: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASS || 'password',
      database: process.env.DB_NAME || 'authentications_db',
      entities: [InspectionEntity],
      synchronize: true, // Auto-create schema in dev environment
    }),
    TypeOrmModule.forFeature([InspectionEntity]),
    GraphQLModule.forRoot<ApolloFederationDriverConfig>({
      driver: ApolloFederationDriver,
      autoSchemaFile: {
        federation: 2,
      },
    }),
  ],
  controllers: [InspectionController],
  providers: [InspectionService, InspectionResolver],
})
export class AppModule {}
