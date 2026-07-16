import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';

async function bootstrap() {
  const kafkaBroker = process.env.KAFKA_BROKER || 'localhost:29093';
  console.log('Connecting Notification Service to Kafka broker:', kafkaBroker);

  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    transport: Transport.KAFKA,
    options: {
      client: {
        brokers: [kafkaBroker],
      },
      consumer: {
        groupId: 'notification-service-group',
      },
    },
  });

  await app.listen();
  console.log('Notification Service is listening to Kafka events...');
}
bootstrap();
