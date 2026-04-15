// Movie Service — Business Logic (với Admin Create Movie + Outbox)

import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { MovieEntity } from '../entities/movie.entity';
import { ShowtimeEntity } from '../entities/showtime.entity';
import {
  OutboxService,
  AGGREGATE_TYPES,
  EVENT_TYPES,
  MovieCreatedPayload,
} from '@app/common';

export interface CreateMovieDto {
  title: string;
  genre: string;
  duration: number;
  posterUrl?: string;
  description?: string;
}

@Injectable()
export class MovieService {
  private readonly logger = new Logger(MovieService.name);

  constructor(
    @InjectRepository(MovieEntity)
    private readonly movieRepository: Repository<MovieEntity>,
    @InjectRepository(ShowtimeEntity)
    private readonly showtimeRepository: Repository<ShowtimeEntity>,
    private readonly outboxService: OutboxService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Tạo phim mới (ADMIN only)
   * Ghi movie + sự kiện MOVIE_CREATED vào outbox trong cùng transaction
   */
  async createMovie(dto: CreateMovieDto): Promise<MovieEntity> {
    if (!dto.title || !dto.genre || !dto.duration) {
      throw new BadRequestException('Thiếu thông tin bắt buộc: title, genre, duration');
    }

    const movieId = uuidv4();

    this.logger.log(`📝 Tạo phim mới: ${dto.title} (${movieId})`);

    const result: MovieEntity = await this.dataSource.transaction(async (manager) => {
      const movieRepo = manager.getRepository(MovieEntity);
      const newMovie = new MovieEntity();
      newMovie.id = movieId;
      newMovie.title = dto.title;
      newMovie.genre = dto.genre;
      newMovie.duration = dto.duration;
      newMovie.posterUrl = dto.posterUrl || '';
      newMovie.description = dto.description || '';
      await movieRepo.save(newMovie);

      // Ghi MOVIE_CREATED vào outbox (cùng transaction!)
      const payload: MovieCreatedPayload = {
        movieId: newMovie.id,
        title: newMovie.title,
        genre: newMovie.genre,
        description: newMovie.description || '',
        duration: newMovie.duration,
        posterUrl: newMovie.posterUrl || undefined,
      };

      await this.outboxService.createEventInTransaction(manager, {
        aggregateType: AGGREGATE_TYPES.MOVIE,
        aggregateId: newMovie.id,
        eventType: EVENT_TYPES.MOVIE_CREATED,
        payload,
      });

      return newMovie;
    });

    this.logger.log(`✅ Phim "${dto.title}" đã tạo (${movieId}) — event MOVIE_CREATED đã ghi outbox`);
    return result;
  }

  async findAllMovies(): Promise<MovieEntity[]> {
    return this.movieRepository.find({ order: { createdAt: 'DESC' } });
  }

  async findMovieById(id: string): Promise<MovieEntity> {
    const movie = await this.movieRepository.findOne({ where: { id } });
    if (!movie) {
      throw new NotFoundException(`Không tìm thấy phim với ID: ${id}`);
    }
    return movie;
  }

  async findShowtimesByMovieId(movieId: string): Promise<ShowtimeEntity[]> {
    // Kiểm tra phim tồn tại
    await this.findMovieById(movieId);
    return this.showtimeRepository.find({
      where: { movieId },
      order: { startTime: 'ASC' },
    });
  }
}
