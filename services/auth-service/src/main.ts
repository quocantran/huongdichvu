// Auth Service - Main Entry Point
// REST API cho đăng nhập / đăng ký / thông tin user

import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('AuthService');
  const app = await NestFactory.create(AppModule);

  app.enableCors({
    origin: '*',
    credentials: true,
  });

  const port = process.env.AUTH_SERVICE_PORT || 5005;
  await app.listen(port);

  logger.log(`================================================`);
  logger.log(`🔐 AUTH SERVICE khởi động thành công`);
  logger.log(`------------------------------------------------`);
  logger.log(`Cổng HTTP: ${port}`);
  logger.log(`Cơ sở dữ liệu: auth_db`);
  logger.log(`Vai trò: Xác thực JWT (đăng nhập/đăng ký/profile)`);
  logger.log(`================================================`);
}

bootstrap();
