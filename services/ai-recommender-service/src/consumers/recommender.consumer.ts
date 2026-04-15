// Recommender Kafka Consumer
// Tiêu thụ sự kiện từ 2 topic:
// 1. movie.events → MOVIE_CREATED → sinh embedding
// 2. booking.events → BOOKING_CONFIRMED → lưu user behavior

import { Controller, Logger } from '@nestjs/common';
import { Ctx, EventPattern, KafkaContext, Payload } from '@nestjs/microservices';
import { RecommenderService } from '../services/recommender.service';
import {
  KAFKA_TOPICS,
  EVENT_TYPES,
  IdempotencyService,
} from '@app/common';

interface MovieCreatedPayload {
  movieId: string;
  title: string;
  genre: string;
  description: string;
  duration: number;
  posterUrl?: string;
}

interface BookingConfirmedPayload {
  bookingId: string;
  userId: string;
  movieId: string;
  showtimeId: string;
  seatIds: string[];
  status: string;
}

@Controller()
export class RecommenderKafkaConsumer {
  private readonly logger = new Logger(RecommenderKafkaConsumer.name);

  constructor(
    private readonly recommenderService: RecommenderService,
    private readonly idempotencyService: IdempotencyService,
  ) {}

  // --- Listen: movie.events ---
  @EventPattern(KAFKA_TOPICS.MOVIE_EVENTS)
  async handleMovieEvents(
    @Payload() payload: unknown,
    @Ctx() context: KafkaContext,
  ) {
    await this.handleMessage(payload, context);
  }

  // --- Listen: booking.events ---
  @EventPattern(KAFKA_TOPICS.BOOKING_EVENTS)
  async handleBookingEvents(
    @Payload() payload: unknown,
    @Ctx() context: KafkaContext,
  ) {
    await this.handleMessage(payload, context);
  }

  private async handleMessage(rawPayload: unknown, context: KafkaContext) {
    const topic = context.getTopic();
    const message = context.getMessage();

    try {
      const messageBody = this.normalizePayload(rawPayload);
      const headers = Object.fromEntries(
        Object.entries(message.headers || {}).map(([key, value]) => [
          key,
          value == null
            ? undefined
            : Buffer.isBuffer(value)
              ? value.toString()
              : String(value),
        ]),
      ) as Record<string, string | undefined>;

      const eventType = headers['eventType'] as string;
      const eventId = headers['id'];
      const payload = messageBody.payload || messageBody;

      if (!eventType || !eventId) {
        return;
      }

      // Chỉ xử lý MOVIE_CREATED và BOOKING_CONFIRMED
      if (
        eventType !== EVENT_TYPES.MOVIE_CREATED &&
        eventType !== EVENT_TYPES.BOOKING_CONFIRMED
      ) {
        return;
      }

      this.logger.debug(
        `📨 [AIRecommender] Nhận: ${eventType} từ ${topic}`,
      );

      await this.idempotencyService.processWithIdempotency(
        eventId,
        eventType,
        async () => {
          if (eventType === EVENT_TYPES.MOVIE_CREATED) {
            await this.handleMovieCreated(payload as MovieCreatedPayload);
          } else if (eventType === EVENT_TYPES.BOOKING_CONFIRMED) {
            await this.handleBookingConfirmed(payload as BookingConfirmedPayload);
          }
        },
      );
    } catch (error) {
      this.logger.error(
        `Lỗi xử lý message: ${(error as Error).message}`,
        (error as Error).stack,
      );
    }
  }

  private normalizePayload(rawPayload: unknown): Record<string, any> {
    if (Buffer.isBuffer(rawPayload)) {
      return JSON.parse(rawPayload.toString());
    }
    if (typeof rawPayload === 'string') {
      return JSON.parse(rawPayload);
    }
    if (rawPayload && typeof rawPayload === 'object') {
      return rawPayload as Record<string, any>;
    }
    return {};
  }

  // --- Handlers ---

  /**
   * MOVIE_CREATED → sinh embedding cho phim mới
   */
  private async handleMovieCreated(payload: MovieCreatedPayload) {
    this.logger.log(`🎬 Phim mới: "${payload.title}" (${payload.movieId})`);

    await this.recommenderService.generateAndSaveEmbedding(
      payload.movieId,
      payload.title,
      payload.genre,
      payload.description,
    );
  }

  /**
   * BOOKING_CONFIRMED → lưu user behavior
   */
  private async handleBookingConfirmed(payload: BookingConfirmedPayload) {
    const { userId, movieId, bookingId } = payload;

    if (!userId) {
      this.logger.warn(`⚠️ BOOKING_CONFIRMED thiếu userId (booking=${bookingId})`);
      return;
    }

    this.logger.log(`🎟️ Đặt vé thành công: user=${userId} → movie=${movieId}`);

    await this.recommenderService.saveUserBehavior(userId, movieId);
  }
}
