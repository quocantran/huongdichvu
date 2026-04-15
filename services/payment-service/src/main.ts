// Payment Service - Main Entry Point
// Kafka Consumer only (tiêu thụ seat.events)

import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('PaymentService');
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
        clientId: 'payment-service',
        brokers: [kafkaBroker],
      },
      consumer: {
        groupId: 'payment-service-group',
      },
    },
  });

  await app.startAllMicroservices();

  const port = process.env.PAYMENT_SERVICE_PORT || 5004;
  await app.listen(port);

  logger.log(`================================================`);
  logger.log(`💳 PAYMENT SERVICE khởi động thành công`);
  logger.log(`------------------------------------------------`);
  logger.log(`Cổng HTTP: ${port} (chỉ health check)`);
  logger.log(`Kafka Broker: ${kafkaBroker}`);
  logger.log(`Cơ sở dữ liệu: payment_db`);
  logger.log(`Nhóm consumer: payment-service-group`);
  logger.log(`Đăng ký topic: seat.events`);
  logger.log(`Vai trò: Kiểm tra số dư ví, trừ tiền hoặc từ chối`);
  logger.log(`⚠️  Auth đã chuyển sang auth-service (port 5005)`);
  logger.log(`================================================`);
}

bootstrap();
