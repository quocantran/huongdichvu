// Gateway - Main Entry Point
// HTTP Proxy: định tuyến yêu cầu đến các dịch vụ

import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Gateway');
  const app = await NestFactory.create(AppModule);

  app.enableCors({
    origin: '*',
    credentials: true,
  });

  const port = process.env.GATEWAY_PORT || 8080;
  await app.listen(port);

  logger.log(`================================================`);
  logger.log(`🌐 API GATEWAY khởi động thành công`);
  logger.log(`------------------------------------------------`);
  logger.log(`Cổng: ${port}`);
  logger.log(`Định tuyến:`);
  logger.log(`  /auth/*      → Auth Service`);
  logger.log(`  /bookings/*  → Booking Service`);
  logger.log(`  /movies/*    → Movie Service`);
  logger.log(`  /seats*      → Seat Service`);
  logger.log(`  /wallets/me  → Payment Service`);
  logger.log(`  /recommendations* → AI Recommender Service`);
  logger.log(`================================================`);
}

bootstrap();
