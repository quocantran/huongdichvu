// Booking Service - Main Entry Point
// REST API + Kafka Consumer (tiêu thụ seat.events, payment.events)

import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('BookingService');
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
        clientId: 'booking-service',
        brokers: [kafkaBroker],
      },
      consumer: {
        groupId: 'booking-service-group',
      },
    },
  });

  await app.startAllMicroservices();

  const port = process.env.BOOKING_SERVICE_PORT || 5001;
  await app.listen(port);

  logger.log(`================================================`);
  logger.log(`🎫 BOOKING SERVICE khởi động thành công`);
  logger.log(`------------------------------------------------`);
  logger.log(`Cổng HTTP: ${port}`);
  logger.log(`Kafka Broker: ${kafkaBroker}`);
  logger.log(`Cơ sở dữ liệu: booking_db`);
  logger.log(`Nhóm consumer: booking-service-group`);
  logger.log(`Đăng ký topic: seat.events, payment.events`);
  logger.log(`Vai trò: Khởi tạo saga, tiêu thụ sự kiện kết quả`);
  logger.log(`================================================`);
}

bootstrap();
