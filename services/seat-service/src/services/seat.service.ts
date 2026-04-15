// Seat Service — Business Logic
// Giữ ghế với pessimistic locking (SELECT FOR UPDATE)

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { SeatEntity, SeatStatus } from '../entities/seat.entity';
import {
  OutboxService,
  AGGREGATE_TYPES,
  EVENT_TYPES,
  BookingCreatedPayload,
  PaymentFailedPayload,
} from '@app/common';

@Injectable()
export class SeatService {
  private readonly logger = new Logger(SeatService.name);

  constructor(
    @InjectRepository(SeatEntity)
    private readonly seatRepository: Repository<SeatEntity>,
    private readonly outboxService: OutboxService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Giữ ghế cho đơn đặt vé — sử dụng SELECT FOR UPDATE
   * Nhận từ BOOKING_CREATED event
   */
  async reserveSeats(payload: BookingCreatedPayload): Promise<void> {
    const { bookingId, userId, showtimeId, seatIds, totalAmount } = payload;

    this.logger.log(`🪑 Bắt đầu giữ ghế cho đơn ${bookingId}: [${seatIds.join(', ')}]`);

    await this.dataSource.transaction(async (manager) => {
      // Pessimistic locking — SELECT FOR UPDATE
      const seats = await manager
        .getRepository(SeatEntity)
        .createQueryBuilder('seat')
        .setLock('pessimistic_write')
        .where('seat.showtime_id = :showtimeId', { showtimeId })
        .andWhere('seat.id IN (:...seatIds)', { seatIds })
        .getMany();

      // Kiểm tra tất cả ghế có tồn tại không
      if (seats.length !== seatIds.length) {
        const foundIds = seats.map((s) => s.id);
        const missingIds = seatIds.filter((id) => !foundIds.includes(id));
        this.logger.warn(`⚠️ Không tìm thấy ghế: [${missingIds.join(', ')}]`);

        await this.outboxService.createEventInTransaction(manager, {
          aggregateType: AGGREGATE_TYPES.SEAT,
          aggregateId: bookingId,
          eventType: EVENT_TYPES.SEAT_RESERVATION_FAILED,
          payload: {
            bookingId,
            showtimeId,
            seatIds,
            reason: `Không tìm thấy ghế: [${missingIds.join(', ')}]`,
          },
        });
        return;
      }

      // Kiểm tra tất cả ghế có AVAILABLE không
      const unavailable = seats.filter((s) => s.status !== SeatStatus.AVAILABLE);
      if (unavailable.length > 0) {
        const unavailableInfo = unavailable.map((s) => `${s.seatNumber}(${s.status})`).join(', ');
        this.logger.warn(`⚠️ Ghế không khả dụng: [${unavailableInfo}]`);

        await this.outboxService.createEventInTransaction(manager, {
          aggregateType: AGGREGATE_TYPES.SEAT,
          aggregateId: bookingId,
          eventType: EVENT_TYPES.SEAT_RESERVATION_FAILED,
          payload: {
            bookingId,
            showtimeId,
            seatIds,
            reason: `Ghế không khả dụng: [${unavailableInfo}]`,
          },
        });
        return;
      }

      // Tất cả ghế khả dụng → đánh dấu HELD
      await manager
        .getRepository(SeatEntity)
        .createQueryBuilder()
        .update(SeatEntity)
        .set({ status: SeatStatus.HELD, bookingId })
        .whereInIds(seatIds)
        .execute();

      // Ghi SEATS_RESERVED vào outbox
      await this.outboxService.createEventInTransaction(manager, {
        aggregateType: AGGREGATE_TYPES.SEAT,
        aggregateId: bookingId,
        eventType: EVENT_TYPES.SEATS_RESERVED,
        payload: {
          bookingId,
          userId,
          showtimeId,
          seatIds,
          totalAmount,
        },
      });

      this.logger.log(`✅ Đã giữ ${seatIds.length} ghế cho đơn ${bookingId}`);
    });
  }

  /**
   * Giải phóng ghế (bù trừ) — khi nhận PAYMENT_FAILED
   */
  async compensateSeats(payload: PaymentFailedPayload): Promise<void> {
    const { bookingId, showtimeId, seatIds, reason } = payload;

    this.logger.log(`🔄 Bù trừ: giải phóng ghế cho đơn ${bookingId}`);

    await this.dataSource.transaction(async (manager) => {
      // Giải phóng ghế đang HELD cho booking này
      await manager
        .getRepository(SeatEntity)
        .createQueryBuilder()
        .update(SeatEntity)
        .set({ status: SeatStatus.AVAILABLE, bookingId: null })
        .where('booking_id = :bookingId', { bookingId })
        .andWhere('status = :status', { status: SeatStatus.HELD })
        .execute();

      // Ghi SEATS_COMPENSATED vào outbox
      await this.outboxService.createEventInTransaction(manager, {
        aggregateType: AGGREGATE_TYPES.SEAT,
        aggregateId: bookingId,
        eventType: EVENT_TYPES.SEATS_COMPENSATED,
        payload: {
          bookingId,
          showtimeId,
          seatIds,
          reason,
        },
      });

      this.logger.log(`✅ Đã giải phóng ghế cho đơn ${bookingId} (bù trừ)`);
    });
  }

  /**
   * Xác nhận ghế đã đặt (HELD → BOOKED) — khi nhận PAYMENT_PROCESSED
   */
  async confirmSeats(bookingId: string): Promise<void> {
    await this.seatRepository
      .createQueryBuilder()
      .update(SeatEntity)
      .set({ status: SeatStatus.BOOKED })
      .where('booking_id = :bookingId', { bookingId })
      .andWhere('status = :status', { status: SeatStatus.HELD })
      .execute();

    this.logger.log(`✅ Ghế cho đơn ${bookingId} đã chuyển sang BOOKED`);
  }

  /**
   * Lấy danh sách ghế theo suất chiếu — dùng cho REST API
   * Trả về tất cả ghế kèm trạng thái (AVAILABLE / HELD / BOOKED)
   */
  async findSeatsByShowtime(showtimeId: string): Promise<SeatEntity[]> {
    return this.seatRepository.find({
      where: { showtimeId },
      order: { seatRow: 'ASC', seatNumber: 'ASC' },
    });
  }
}
