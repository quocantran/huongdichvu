// Booking Kafka Consumer
// Tiêu thụ sự kiện từ seat.events và payment.events

import { Controller, Logger } from '@nestjs/common';
import { Ctx, EventPattern, KafkaContext, Payload } from '@nestjs/microservices';
import { BookingService } from '../services/booking.service';
import {
  KAFKA_TOPICS,
  EVENT_TYPES,
  IdempotencyService,
  SeatsReservedPayload,
  SeatReservationFailedPayload,
  SeatsCompensatedPayload,
  PaymentProcessedPayload,
} from '@app/common';

@Controller()
export class BookingKafkaConsumer {
  private readonly logger = new Logger(BookingKafkaConsumer.name);

  constructor(
    private readonly bookingService: BookingService,
    private readonly idempotencyService: IdempotencyService,
  ) {}

  @EventPattern(KAFKA_TOPICS.SEAT_EVENTS)
  async handleSeatEvents(@Payload() payload: unknown, @Ctx() context: KafkaContext) {
    await this.handleMessage(payload, context);
  }

  @EventPattern(KAFKA_TOPICS.PAYMENT_EVENTS)
  async handlePaymentEvents(@Payload() payload: unknown, @Ctx() context: KafkaContext) {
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

      const eventType: string = headers['eventType'] as string;
      const payload = messageBody.payload || messageBody;
      const eventId = headers['id'];

      if (!eventType) {
        this.logger.warn(`Bỏ qua message từ ${topic}: thiếu eventType`);
        return;
      }

      if (!eventId) {
        this.logger.warn(`Bỏ qua ${eventType} từ ${topic}: thiếu eventId`);
        return;
      }

      this.logger.debug(`📨 [Booking] Nhận sự kiện: ${eventType} từ ${topic}`);

      await this.idempotencyService.processWithIdempotency(
        eventId,
        eventType,
        async () => {
          switch (eventType) {
            case EVENT_TYPES.SEATS_RESERVED:
              await this.handleSeatsReserved(payload as SeatsReservedPayload);
              break;

            case EVENT_TYPES.SEAT_RESERVATION_FAILED:
              await this.handleSeatReservationFailed(payload as SeatReservationFailedPayload);
              break;

            case EVENT_TYPES.PAYMENT_PROCESSED:
              await this.handlePaymentProcessed(payload as PaymentProcessedPayload);
              break;

            case EVENT_TYPES.SEATS_COMPENSATED:
              await this.handleSeatsCompensated(payload as SeatsCompensatedPayload);
              break;

            default:
              break;
          }
        },
      );
    } catch (error) {
      this.logger.error(`Lỗi xử lý message: ${(error as Error).message}`, (error as Error).stack);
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

  // --- Event Handlers ---

  private async handleSeatsReserved(payload: SeatsReservedPayload) {
    this.logger.log(`🪑 Ghế đã được giữ cho đơn ${payload.bookingId}`);
    await this.bookingService.markSeatsReserved(payload.bookingId);
  }

  private async handleSeatReservationFailed(payload: SeatReservationFailedPayload) {
    this.logger.log(`❌ Giữ ghế thất bại cho đơn ${payload.bookingId}: ${payload.reason}`);
    await this.bookingService.cancelBooking(payload.bookingId, payload.reason);
  }

  private async handlePaymentProcessed(payload: PaymentProcessedPayload) {
    this.logger.log(`💳 Thanh toán thành công cho đơn ${payload.bookingId}`);
    await this.bookingService.confirmBooking(payload.bookingId);
  }

  private async handleSeatsCompensated(payload: SeatsCompensatedPayload) {
    this.logger.log(`🔄 Ghế đã được hoàn trả cho đơn ${payload.bookingId}`);
    await this.bookingService.cancelBooking(payload.bookingId, payload.reason);
  }
}
