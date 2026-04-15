// Seat Service - Main Entry Point
// Kafka Consumer only (tiêu thụ booking.events, payment.events)

import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('SeatService');
  const app = await NestFactory.create(AppModule);
  const kafkaBroker = process.env.KAFKA_BROKER || 'localhost:9094';

  app.enableCors({
    origin: '*',
    credentials: true,
  });

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.KAFKA,
    options: {
      client: {
        clientId: 'seat-service',
        brokers: [kafkaBroker],
      },
      consumer: {
        groupId: 'seat-service-group',
      },
    },
  });

  await app.startAllMicroservices();

  const port = process.env.SEAT_SERVICE_PORT || 5002;
  await app.listen(port);

  logger.log(`================================================`);
  logger.log(`🪑 SEAT SERVICE khởi động thành công`);
  logger.log(`------------------------------------------------`);
  logger.log(`Cổng HTTP: ${port} (chỉ health check)`);
  logger.log(`Kafka Broker: ${kafkaBroker}`);
  logger.log(`Cơ sở dữ liệu: seat_db`);
  logger.log(`Nhóm consumer: seat-service-group`);
  logger.log(`Đăng ký topic: booking.events, payment.events`);
  logger.log(`Vai trò: Giữ/giải phóng ghế (SELECT FOR UPDATE)`);
  logger.log(`================================================`);
}

bootstrap();
