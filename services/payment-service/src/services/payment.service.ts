// Payment Service — Business Logic
// Xử lý thanh toán dựa trên số dư ví (wallet) của user

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { WalletEntity } from '../entities/wallet.entity';
import { PaymentEntity, PaymentStatus } from '../entities/payment.entity';
import {
  OutboxService,
  AGGREGATE_TYPES,
  EVENT_TYPES,
  SeatsReservedPayload,
} from '@app/common';

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    @InjectRepository(WalletEntity)
    private readonly walletRepository: Repository<WalletEntity>,
    @InjectRepository(PaymentEntity)
    private readonly paymentRepository: Repository<PaymentEntity>,
    private readonly outboxService: OutboxService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Xử lý thanh toán — nhận từ SEATS_RESERVED event
   * Kiểm tra số dư wallet → trừ tiền hoặc từ chối
   */
  async processPayment(payload: SeatsReservedPayload): Promise<void> {
    const { bookingId, userId, showtimeId, seatIds, totalAmount } = payload;

    this.logger.log(`💳 Xử lý thanh toán cho đơn ${bookingId}: ${totalAmount} VNĐ`);

    await this.dataSource.transaction(async (manager) => {
      const walletRepo = manager.getRepository(WalletEntity);
      const paymentRepo = manager.getRepository(PaymentEntity);

      // Tìm wallet của user
      const wallet = await walletRepo.findOne({ where: { userId } });

      if (!wallet) {
        this.logger.warn(`⚠️ Không tìm thấy ví của user ${userId}`);

        // Tạo bản ghi thanh toán FAILED
        const payment = paymentRepo.create({
          id: uuidv4(),
          bookingId,
          userId,
          amount: totalAmount,
          status: PaymentStatus.FAILED,
          failureReason: `Không tìm thấy ví tài khoản người dùng: ${userId}`,
        });
        await paymentRepo.save(payment);

        // Ghi PAYMENT_FAILED vào outbox
        await this.outboxService.createEventInTransaction(manager, {
          aggregateType: AGGREGATE_TYPES.PAYMENT,
          aggregateId: bookingId,
          eventType: EVENT_TYPES.PAYMENT_FAILED,
          payload: {
            bookingId,
            showtimeId,
            seatIds,
            reason: `Không tìm thấy ví tài khoản người dùng: ${userId}`,
          },
        });
        return;
      }

      // Kiểm tra số dư
      const balance = Number(wallet.balance);
      if (balance < totalAmount) {
        this.logger.warn(
          `⚠️ User ${userId} không đủ số dư: ${balance} < ${totalAmount}`,
        );

        // Tạo bản ghi thanh toán FAILED
        const payment = paymentRepo.create({
          id: uuidv4(),
          bookingId,
          userId,
          amount: totalAmount,
          status: PaymentStatus.FAILED,
          failureReason: `Tài khoản không đủ số dư để thanh toán. Số dư: ${balance} VNĐ, Yêu cầu: ${totalAmount} VNĐ`,
        });
        await paymentRepo.save(payment);

        // Ghi PAYMENT_FAILED vào outbox
        await this.outboxService.createEventInTransaction(manager, {
          aggregateType: AGGREGATE_TYPES.PAYMENT,
          aggregateId: bookingId,
          eventType: EVENT_TYPES.PAYMENT_FAILED,
          payload: {
            bookingId,
            showtimeId,
            seatIds,
            reason: `Tài khoản không đủ số dư để thanh toán. Số dư: ${balance} VNĐ, Yêu cầu: ${totalAmount} VNĐ`,
          },
        });
        return;
      }

      // Đủ tiền → trừ số dư
      const newBalance = balance - totalAmount;
      await walletRepo.update(userId, { balance: newBalance });

      // Tạo bản ghi thanh toán PROCESSED
      const paymentId = uuidv4();
      const payment = paymentRepo.create({
        id: paymentId,
        bookingId,
        userId,
        amount: totalAmount,
        status: PaymentStatus.PROCESSED,
      });
      await paymentRepo.save(payment);

      // Ghi PAYMENT_PROCESSED vào outbox
      await this.outboxService.createEventInTransaction(manager, {
        aggregateType: AGGREGATE_TYPES.PAYMENT,
        aggregateId: bookingId,
        eventType: EVENT_TYPES.PAYMENT_PROCESSED,
        payload: {
          bookingId,
          paymentId,
          amount: totalAmount,
        },
      });

      this.logger.log(
        `✅ Thanh toán thành công: ${totalAmount} VNĐ. Số dư còn lại: ${newBalance} VNĐ`,
      );
    });
  }
}
