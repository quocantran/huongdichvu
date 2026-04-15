// Outbox Service - Core Outbox Pattern Implementation
// Ghi sự kiện vào bảng outbox trong cùng transaction với logic nghiệp vụ

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { OutboxEntity } from '../entities/outbox.entity';

export interface OutboxEventData {
  aggregateType: string; // 'booking', 'seat', 'payment'
  aggregateId: string;   // bookingId — correlation ID
  eventType: string;     // 'BOOKING_CREATED', v.v.
  payload: Record<string, any>;
}

@Injectable()
export class OutboxService {
  constructor(
    @InjectRepository(OutboxEntity)
    private readonly outboxRepository: Repository<OutboxEntity>,
  ) {}

  /**
   * Tạo sự kiện outbox. Nếu truyền entityManager, sử dụng trong transaction đó.
   */
  async createEvent(
    eventData: OutboxEventData,
    entityManager?: EntityManager,
  ): Promise<OutboxEntity> {
    const repo = entityManager
      ? entityManager.getRepository(OutboxEntity)
      : this.outboxRepository;

    const event = repo.create({
      id: uuidv4(),
      aggregateType: eventData.aggregateType,
      aggregateId: eventData.aggregateId,
      eventType: eventData.eventType,
      payload: {
        ...eventData.payload,
        timestamp: new Date().toISOString(),
      },
      processed: false,
    });

    const saved = await repo.save(event);
    return saved;
  }

  /**
   * Tạo sự kiện outbox trong transaction (đảm bảo atomicity với logic nghiệp vụ)
   */
  async createEventInTransaction(
    entityManager: EntityManager,
    eventData: OutboxEventData,
  ): Promise<OutboxEntity> {
    return this.createEvent(eventData, entityManager);
  }
}
