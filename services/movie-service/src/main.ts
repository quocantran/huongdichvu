// Movie Service - Main Entry Point

import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('MovieService');
  const app = await NestFactory.create(AppModule);

  app.enableCors({
    origin: '*',
    credentials: true,
  });

  const port = process.env.MOVIE_SERVICE_PORT || 5003;
  await app.listen(port);

  logger.log(`================================================`);
  logger.log(`🎬 MOVIE SERVICE khởi động thành công`);
  logger.log(`------------------------------------------------`);
  logger.log(`Cổng HTTP: ${port}`);
  logger.log(`Cơ sở dữ liệu: movie_db`);
  logger.log(`Vai trò: Danh mục phim & suất chiếu (CRUD)`);
  logger.log(`================================================`);
}

bootstrap();
