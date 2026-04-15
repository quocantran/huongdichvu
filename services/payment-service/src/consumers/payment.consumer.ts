// Payment Kafka Consumer
// Tiêu thụ sự kiện từ seat.events

import { Controller, Logger } from '@nestjs/common';
import { Ctx, EventPattern, KafkaContext, Payload } from '@nestjs/microservices';
import { PaymentService } from '../services/payment.service';
import {
  KAFKA_TOPICS,
  EVENT_TYPES,
  IdempotencyService,
  SeatsReservedPayload,
} from '@app/common';

@Controller()
export class PaymentKafkaConsumer {
  private readonly logger = new Logger(PaymentKafkaConsumer.name);

  constructor(
    private readonly paymentService: PaymentService,
    private readonly idempotencyService: IdempotencyService,
  ) {}

  @EventPattern(KAFKA_TOPICS.SEAT_EVENTS)
  async handleSeatEvents(@Payload() payload: unknown, @Ctx() context: KafkaContext) {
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

      this.logger.debug(`📨 [Payment] Nhận sự kiện: ${eventType} từ ${topic}`);

      await this.idempotencyService.processWithIdempotency(
        eventId,
        eventType,
        async () => {
          switch (eventType) {
            case EVENT_TYPES.SEATS_RESERVED:
              await this.handleSeatsReserved(payload as SeatsReservedPayload);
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

  private async handleSeatsReserved(payload: SeatsReservedPayload) {
    this.logger.log(`🪑 Nhận SEATS_RESERVED cho đơn ${payload.bookingId} — bắt đầu thanh toán`);
    await this.paymentService.processPayment(payload);
  }
}
