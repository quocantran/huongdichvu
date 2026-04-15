// Seat Kafka Consumer
// Tiêu thụ sự kiện từ booking.events và payment.events

import { Controller, Logger } from '@nestjs/common';
import { Ctx, EventPattern, KafkaContext, Payload } from '@nestjs/microservices';
import { SeatService } from '../services/seat.service';
import {
  KAFKA_TOPICS,
  EVENT_TYPES,
  IdempotencyService,
  BookingCreatedPayload,
  PaymentFailedPayload,
  PaymentProcessedPayload,
} from '@app/common';

@Controller()
export class SeatKafkaConsumer {
  private readonly logger = new Logger(SeatKafkaConsumer.name);

  constructor(
    private readonly seatService: SeatService,
    private readonly idempotencyService: IdempotencyService,
  ) {}

  @EventPattern(KAFKA_TOPICS.BOOKING_EVENTS)
  async handleBookingEvents(@Payload() payload: unknown, @Ctx() context: KafkaContext) {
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

      this.logger.debug(`📨 [Seat] Nhận sự kiện: ${eventType} từ ${topic}`);

      await this.idempotencyService.processWithIdempotency(
        eventId,
        eventType,
        async () => {
          switch (eventType) {
            case EVENT_TYPES.BOOKING_CREATED:
              await this.handleBookingCreated(payload as BookingCreatedPayload);
              break;

            case EVENT_TYPES.PAYMENT_FAILED:
              await this.handlePaymentFailed(payload as PaymentFailedPayload);
              break;

            case EVENT_TYPES.PAYMENT_PROCESSED:
              await this.handlePaymentProcessed(payload as PaymentProcessedPayload);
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

  private async handleBookingCreated(payload: BookingCreatedPayload) {
    this.logger.log(`🎫 Nhận BOOKING_CREATED cho đơn ${payload.bookingId}`);
    await this.seatService.reserveSeats(payload);
  }

  private async handlePaymentFailed(payload: PaymentFailedPayload) {
    this.logger.log(`❌ Nhận PAYMENT_FAILED cho đơn ${payload.bookingId} — bắt đầu bù trừ`);
    await this.seatService.compensateSeats(payload);
  }

  private async handlePaymentProcessed(payload: PaymentProcessedPayload) {
    this.logger.log(`💳 Nhận PAYMENT_PROCESSED cho đơn ${payload.bookingId} — xác nhận ghế`);
    await this.seatService.confirmSeats(payload.bookingId);
  }
}
