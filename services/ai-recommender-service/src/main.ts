// AI Recommender Service - Main Entry Point
// REST API + Kafka Consumer (movie.events + booking.events)

import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('AIRecommenderService');
  const app = await NestFactory.create(AppModule);
  const kafkaBroker = process.env.KAFKA_BROKER || 'localhost:9094';

  app.enableCors({
    origin: '*',
    credentials: true,
  });

  // Kết nối Kafka microservice transport
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.KAFKA,
    options: {
      client: {
        clientId: 'ai-recommender-service',
        brokers: [kafkaBroker],
      },
      consumer: {
        groupId: 'ai-recommender-service-group',
      },
    },
  });

  await app.startAllMicroservices();

  const port = process.env.AI_RECOMMENDER_SERVICE_PORT || 5006;
  await app.listen(port);

  logger.log(`================================================`);
  logger.log(`🤖 AI RECOMMENDER SERVICE khởi động thành công`);
  logger.log(`------------------------------------------------`);
  logger.log(`Cổng HTTP: ${port}`);
  logger.log(`Kafka Broker: ${kafkaBroker}`);
  logger.log(`Cơ sở dữ liệu: ai_db`);
  logger.log(`Model: Xenova/all-MiniLM-L6-v2`);
  logger.log(`Nhóm consumer: ai-recommender-service-group`);
  logger.log(`Đăng ký topic: movie.events, booking.events`);
  logger.log(`Vai trò: Gợi ý phim dựa trên semantic similarity`);
  logger.log(`================================================`);
}

bootstrap();
