// Seat Controller — REST API cho lấy danh sách ghế + health check

import { Controller, Get, Query, Logger } from '@nestjs/common';
import { SeatService } from '../services/seat.service';

@Controller()
export class SeatController {
  private readonly logger = new Logger(SeatController.name);

  constructor(private readonly seatService: SeatService) {}

  @Get('health')
  healthCheck() {
    return { status: 'ok', service: 'seat-service' };
  }

  /**
   * GET /seats?showtimeId=xxx
   * Trả về danh sách ghế cho một suất chiếu kèm trạng thái (AVAILABLE / HELD / BOOKED)
   */
  @Get('seats')
  async getSeatsByShowtime(@Query('showtimeId') showtimeId: string) {
    this.logger.log(`🪑 Lấy danh sách ghế cho suất chiếu: ${showtimeId}`);
    return this.seatService.findSeatsByShowtime(showtimeId);
  }
}
