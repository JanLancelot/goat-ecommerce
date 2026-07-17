import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Transport, MicroserviceOptions } from '@nestjs/microservices';
import * as path from 'path';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.GRPC,
    options: {
      package: 'catalog',
      protoPath: path.resolve(__dirname, '../../../shared/proto/catalog.proto'),
      url: '0.0.0.0:50055',
    },
  });

  await app.startAllMicroservices();

  const port = process.env.PORT || 3006;
  await app.listen(port);
  console.log(`🚀 Product Catalog Service Subgraph ready on http://localhost:${port}/graphql`);
  console.log(`[Catalog Service gRPC] Server listening on port 50055`);
}
bootstrap();
