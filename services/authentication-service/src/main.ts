import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { join } from 'path';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Hybrid Application: Start gRPC microservice along with HTTP/GraphQL server
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.GRPC,
    options: {
      package: 'authentication',
      protoPath: join(__dirname, '../../../shared/proto/authentication.proto'),
      url: `0.0.0.0:${process.env.GRPC_PORT || '50054'}`,
    },
  });

  await app.startAllMicroservices();
  
  const port = process.env.PORT || 3005;
  await app.listen(port);
  console.log(`🚀 Authentication Service Subgraph ready on http://localhost:${port}/graphql`);
  console.log(`🔊 Authentication Service gRPC listening on port ${process.env.GRPC_PORT || '50054'}`);
}
bootstrap();
