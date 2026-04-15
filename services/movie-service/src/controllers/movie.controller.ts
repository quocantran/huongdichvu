// Movie Controller - REST API (với Admin Create)

import { Controller, Get, Post, Body, Param, Logger, UseGuards } from '@nestjs/common';
import { MovieService, CreateMovieDto } from '../services/movie.service';
import { JwtAuthGuard, RolesGuard, Roles } from '@app/common';

@Controller()
export class MovieController {
  private readonly logger = new Logger(MovieController.name);

  constructor(private readonly movieService: MovieService) {}

  @Get('health')
  healthCheck() {
    return { status: 'ok', service: 'movie-service' };
  }

  @Get('movies')
  async listMovies() {
    this.logger.log('📋 Lấy danh sách phim');
    return this.movieService.findAllMovies();
  }

  @Get('movies/:id')
  async getMovieById(@Param('id') id: string) {
    this.logger.log(`🎬 Lấy chi tiết phim: ${id}`);
    return this.movieService.findMovieById(id);
  }

  @Get('movies/:id/showtimes')
  async getShowtimesByMovie(@Param('id') id: string) {
    this.logger.log(`🕐 Lấy suất chiếu của phim: ${id}`);
    return this.movieService.findShowtimesByMovieId(id);
  }

  /**
   * POST /movies — Tạo phim mới (chỉ ADMIN)
   * Ghi MOVIE_CREATED vào outbox → CDC → Kafka → AI Recommender sinh embedding
   */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('movies')
  async createMovie(@Body() dto: CreateMovieDto) {
    this.logger.log(`🎬 [ADMIN] Tạo phim mới: ${dto.title}`);
    return this.movieService.createMovie(dto);
  }
}
