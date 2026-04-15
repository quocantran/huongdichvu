// Booking Service — Business Logic

import { Injectable, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { BookingEntity, BookingStatus } from '../entities/booking.entity';
import {
  OutboxService,
  OutboxEntity,
  AGGREGATE_TYPES,
  EVENT_TYPES,
  BookingCreatedPayload,
} from '@app/common';

export interface CreateBookingDto {
  userId: string;
  movieId: string;
  showtimeId: string;
  seatIds: string[];
  totalAmount: number;
}

type FailedStep = 'SEATS_RESERVED' | 'PAYMENT_PROCESSED';

export interface BookingView extends BookingEntity {
  failureReason: string | null;
  failedStep: FailedStep | null;
}

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);

  constructor(
    @InjectRepository(BookingEntity)
    private readonly bookingRepository: Repository<BookingEntity>,
    @InjectRepository(OutboxEntity)
    private readonly outboxRepository: Repository<OutboxEntity>,
    private readonly outboxService: OutboxService,
    private readonly dataSource: DataSource,
  ) { }

  private inferFailedStep(reason: string): FailedStep {
    const normalized = reason.toLowerCase();
    if (normalized.includes('số dư') || normalized.includes('thanh toán')) {
      return 'PAYMENT_PROCESSED';
    }
    return 'SEATS_RESERVED';
  }

  private async buildFailureMap(bookingIds: string[]): Promise<Map<string, { reason: string; failedStep: FailedStep }>> {
    if (bookingIds.length === 0) {
      return new Map();
    }

    const cancelEvents = await this.outboxRepository.find({
      where: {
        aggregateType: AGGREGATE_TYPES.BOOKING,
        eventType: EVENT_TYPES.BOOKING_CANCELLED,
        aggregateId: In(bookingIds),
      },
      order: { createdAt: 'DESC' },
    });

    const map = new Map<string, { reason: string; failedStep: FailedStep }>();
    for (const event of cancelEvents) {
      if (map.has(event.aggregateId)) {
        continue;
      }
      const reason = typeof event.payload?.reason === 'string'
        ? event.payload.reason
        : 'Đơn đặt vé bị hủy';
      map.set(event.aggregateId, {
        reason,
        failedStep: this.inferFailedStep(reason),
      });
    }

    return map;
  }

  private async enrichBooking(booking: BookingEntity): Promise<BookingView> {
    if (booking.status !== BookingStatus.CANCELLED) {
      return {
        ...booking,
        failureReason: null,
        failedStep: null,
      };
    }

    const failureMap = await this.buildFailureMap([booking.id]);
    const failure = failureMap.get(booking.id);
    return {
      ...booking,
      failureReason: failure?.reason || 'Đơn đặt vé bị hủy',
      failedStep: failure?.failedStep || 'SEATS_RESERVED',
    };
  }

  /**
   * Tạo đơn đặt vé mới — khởi tạo saga
   * Ghi booking (PENDING) + sự kiện BOOKING_CREATED vào outbox trong cùng transaction
   */
  async createBooking(dto: CreateBookingDto): Promise<BookingEntity> {
    // Validate input
    if (!dto.userId || !dto.movieId || !dto.showtimeId || !dto.seatIds?.length || !dto.totalAmount) {
      throw new BadRequestException('Thiếu thông tin bắt buộc: userId, movieId, showtimeId, seatIds, totalAmount');
    }

    if (dto.totalAmount <= 0) {
      throw new BadRequestException('Tổng tiền phải lớn hơn 0');
    }

    const bookingId = uuidv4();

    this.logger.log(`📝 Tạo đơn đặt vé ${bookingId} cho user ${dto.userId}`);

    // Transaction: tạo booking + ghi outbox
    const booking = await this.dataSource.transaction(async (manager) => {
      const bookingRepo = manager.getRepository(BookingEntity);
      const booking = bookingRepo.create({
        id: bookingId,
        userId: dto.userId,
        movieId: dto.movieId,
        showtimeId: dto.showtimeId,
        seatIds: dto.seatIds,
        totalAmount: dto.totalAmount,
        status: BookingStatus.PENDING,
      });
      await bookingRepo.save(booking);

      // Ghi BOOKING_CREATED vào outbox (cùng transaction!)
      const payload: BookingCreatedPayload = {
        bookingId: booking.id,
        userId: booking.userId,
        movieId: booking.movieId,
        showtimeId: booking.showtimeId,
        seatIds: booking.seatIds,
        totalAmount: booking.totalAmount,
      };

      await this.outboxService.createEventInTransaction(manager, {
        aggregateType: AGGREGATE_TYPES.BOOKING,
        aggregateId: booking.id,
        eventType: EVENT_TYPES.BOOKING_CREATED,
        payload,
      });

      return booking;
    });

    this.logger.log(`✅ Đơn đặt vé ${bookingId} đã tạo (PENDING) — chờ Seat Service giữ ghế`);
    return booking;
  }

  /**
   * Xác nhận đơn đặt vé — khi nhận PAYMENT_PROCESSED
   */
  async confirmBooking(bookingId: string): Promise<void> {
    this.logger.log(`📝 Xác nhận đơn đặt vé ${bookingId}`);

    await this.dataSource.transaction(async (manager) => {
      const bookingRepo = manager.getRepository(BookingEntity);
      const booking = await bookingRepo.findOne({ where: { id: bookingId } });

      if (!booking) {
        this.logger.warn(`⚠️ Không tìm thấy đơn ${bookingId} để xác nhận`);
        return;
      }

      await bookingRepo.update(bookingId, { status: BookingStatus.CONFIRMED });

      await this.outboxService.createEventInTransaction(manager, {
        aggregateType: AGGREGATE_TYPES.BOOKING,
        aggregateId: bookingId,
        eventType: EVENT_TYPES.BOOKING_CONFIRMED,
        payload: {
          bookingId,
          userId: booking.userId,
          movieId: booking.movieId,
          showtimeId: booking.showtimeId,
          seatIds: booking.seatIds,
          status: 'CONFIRMED',
        },
      });
    });

    this.logger.log(`✅ Đơn đặt vé ${bookingId} đã được XÁC NHẬN — vé đã phát hành`);
  }

  /**
   * Hủy đơn đặt vé — khi nhận SEAT_RESERVATION_FAILED hoặc SEATS_COMPENSATED
   */
  async cancelBooking(bookingId: string, reason: string): Promise<void> {
    this.logger.log(`📝 Hủy đơn đặt vé ${bookingId}: ${reason}`);

    await this.dataSource.transaction(async (manager) => {
      const bookingRepo = manager.getRepository(BookingEntity);
      await bookingRepo.update(bookingId, { status: BookingStatus.CANCELLED });

      await this.outboxService.createEventInTransaction(manager, {
        aggregateType: AGGREGATE_TYPES.BOOKING,
        aggregateId: bookingId,
        eventType: EVENT_TYPES.BOOKING_CANCELLED,
        payload: {
          bookingId,
          reason,
          status: 'CANCELLED',
        },
      });
    });

    this.logger.log(`❌ Đơn đặt vé ${bookingId} đã bị HỦY: ${reason}`);
  }

  /**
   * Cập nhật trạng thái khi ghế đã được giữ
   */
  async markSeatsReserved(bookingId: string): Promise<void> {
    await this.bookingRepository.update(bookingId, {
      status: BookingStatus.SEATS_RESERVED,
    });
    this.logger.log(`🪑 Đơn ${bookingId}: ghế đã được giữ`);
  }

  async findByIdForUser(id: string, userId: string): Promise<BookingView> {
    const booking = await this.bookingRepository.findOne({ where: { id, userId } });
    if (!booking) {
      throw new NotFoundException(`Không tìm thấy đơn đặt vé với ID: ${id}`);
    }
    return this.enrichBooking(booking);
  }

  async findAllByUser(userId: string): Promise<BookingView[]> {
    const bookings = await this.bookingRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });

    const cancelledIds = bookings
      .filter((booking) => booking.status === BookingStatus.CANCELLED)
      .map((booking) => booking.id);
    const failureMap = await this.buildFailureMap(cancelledIds);

    return bookings.map((booking) => {
      if (booking.status !== BookingStatus.CANCELLED) {
        return {
          ...booking,
          failureReason: null,
          failedStep: null,
        };
      }

      const failure = failureMap.get(booking.id);
      return {
        ...booking,
        failureReason: failure?.reason || 'Đơn đặt vé bị hủy',
        failedStep: failure?.failedStep || 'SEATS_RESERVED',
      };
    });
  }
}
