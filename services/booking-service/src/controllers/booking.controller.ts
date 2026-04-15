// Booking Controller - REST API (JWT Protected)

import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Logger,
  UseGuards,
  Req,
} from '@nestjs/common';
import { BookingService, CreateBookingDto } from '../services/booking.service';
import { JwtAuthGuard, JwtPayload } from '@app/common';
import { Request } from 'express';

@Controller()
export class BookingController {
  private readonly logger = new Logger(BookingController.name);

  constructor(private readonly bookingService: BookingService) { }

  @Get('health')
  healthCheck() {
    return { status: 'ok', service: 'booking-service' };
  }

  @UseGuards(JwtAuthGuard)
  @Get('bookings')
  async listBookings(@Req() req: Request) {
    const user = (req as any).user as JwtPayload;

    return this.bookingService.findAllByUser(user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Get('bookings/:id')
  async getBookingById(@Param('id') id: string, @Req() req: Request) {
    const user = (req as any).user as JwtPayload;
    return this.bookingService.findByIdForUser(id, user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Post('bookings')
  async createBooking(@Body() dto: CreateBookingDto, @Req() req: Request) {
    const user = (req as any).user as JwtPayload;
    this.logger.log(`-------------- Tạo đơn đặt vé cho user ${user.sub} (khởi tạo saga) --------------`);
    // userId lấy từ JWT token, không từ body
    return this.bookingService.createBooking({
      ...dto,
      userId: user.sub,
    });
  }
}
