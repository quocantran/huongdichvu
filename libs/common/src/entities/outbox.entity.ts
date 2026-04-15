// Outbox Entity - Core of Outbox Pattern
// Mỗi dịch vụ saga (Booking, Seat, Payment) đều có bảng outbox giống nhau.
// Debezium CDC giám sát bảng này và phát sự kiện lên Kafka.

import {
  Entity,
  PrimaryColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

@Entity('outbox')
@Index(['aggregateType', 'aggregateId'])
@Index(['eventType'])
@Index(['processed'])
export class OutboxEntity {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id!: string;

  @Column({ name: 'aggregate_type', type: 'varchar', length: 255 })
  aggregateType!: string; // 'booking', 'seat', 'payment'

  @Column({ name: 'aggregate_id', type: 'varchar', length: 36 })
  aggregateId!: string; // bookingId — dùng làm correlation ID xuyên suốt saga

  @Column({ name: 'event_type', type: 'varchar', length: 255 })
  eventType!: string; // 'BOOKING_CREATED', 'SEATS_RESERVED', v.v.

  @Column({ type: 'json' })
  payload!: Record<string, any>; // Dữ liệu sự kiện đầy đủ

  @CreateDateColumn({ name: 'created_at', type: 'timestamp', precision: 6 })
  createdAt!: Date;

  @Column({ type: 'boolean', default: false })
  processed!: boolean;
}
