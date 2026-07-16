import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { join } from 'path';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Load proto file dynamically from the shared/proto directory
  const protoPath = process.env.PROTO_PATH || join(__dirname, '../../../shared/proto/user.proto');
  console.log('Loading user proto from:', protoPath);

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.GRPC,
    options: {
      package: 'user',
      protoPath: protoPath,
      url: '0.0.0.0:50053',
    },
  });

  await app.startAllMicroservices();
  await app.listen(3001);
  console.log('User Service GraphQL Subgraph running on http://localhost:3001/graphql');
  console.log('User Service gRPC running on port 50053');
}
bootstrap();
