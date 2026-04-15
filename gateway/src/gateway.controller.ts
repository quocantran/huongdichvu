// Gateway Controller — HTTP Proxy + Auth routes

import { Controller, All, Req, Res, Get, Logger } from '@nestjs/common';
import { Request, Response } from 'express';

@Controller()
export class GatewayController {
  private readonly logger = new Logger(GatewayController.name);

  private readonly bookingServiceUrl =
    process.env.BOOKING_SERVICE_URL || 'http://booking-service:5001';
  private readonly movieServiceUrl =
    process.env.MOVIE_SERVICE_URL || 'http://movie-service:5003';
  private readonly authServiceUrl =
    process.env.AUTH_SERVICE_URL || 'http://auth-service:5005';
  private readonly seatServiceUrl =
    process.env.SEAT_SERVICE_URL || 'http://seat-service:5002';
  private readonly paymentServiceUrl =
    process.env.PAYMENT_SERVICE_URL || 'http://payment-service:5004';
  private readonly aiRecommenderServiceUrl =
    process.env.AI_RECOMMENDER_SERVICE_URL || 'http://ai-recommender-service:5006';

  @Get('health')
  healthCheck() {
    return { status: 'ok', service: 'gateway' };
  }

  // --- Auth routes (→ Auth Service) ---
  @All('auth/login')
  async proxyLogin(@Req() req: Request, @Res() res: Response) {
    await this.proxy(req, res, this.authServiceUrl, '/auth/login');
  }

  @All('auth/register')
  async proxyRegister(@Req() req: Request, @Res() res: Response) {
    await this.proxy(req, res, this.authServiceUrl, '/auth/register');
  }

  @All('auth/me')
  async proxyMe(@Req() req: Request, @Res() res: Response) {
    await this.proxy(req, res, this.authServiceUrl, '/auth/me');
  }

  // --- Booking Service routes ---
  @All('bookings')
  async proxyBookings(@Req() req: Request, @Res() res: Response) {
    await this.proxy(req, res, this.bookingServiceUrl, '/bookings');
  }

  @All('bookings/:id')
  async proxyBookingById(@Req() req: Request, @Res() res: Response) {
    const id = req.params.id;
    await this.proxy(req, res, this.bookingServiceUrl, `/bookings/${id}`);
  }

  // --- Movie Service routes ---
  @All('movies')
  async proxyMovies(@Req() req: Request, @Res() res: Response) {
    await this.proxy(req, res, this.movieServiceUrl, '/movies');
  }

  @All('movies/:id')
  async proxyMovieById(@Req() req: Request, @Res() res: Response) {
    const id = req.params.id;
    await this.proxy(req, res, this.movieServiceUrl, `/movies/${id}`);
  }

  @All('movies/:id/showtimes')
  async proxyMovieShowtimes(@Req() req: Request, @Res() res: Response) {
    const id = req.params.id;
    await this.proxy(req, res, this.movieServiceUrl, `/movies/${id}/showtimes`);
  }

  // --- Seat Service routes ---
  @All('seats')
  async proxySeats(@Req() req: Request, @Res() res: Response) {
    const queryString = req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : '';
    await this.proxy(req, res, this.seatServiceUrl, `/seats${queryString}`);
  }

  // --- Payment Service routes (wallet) ---
  @All('wallets/me')
  async proxyWalletMe(@Req() req: Request, @Res() res: Response) {
    await this.proxy(req, res, this.paymentServiceUrl, '/wallets/me');
  }

  // --- AI Recommender Service routes ---
  @All('recommendations/grouped')
  async proxyRecommendationsGrouped(@Req() req: Request, @Res() res: Response) {
    const queryString = req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : '';
    await this.proxy(req, res, this.aiRecommenderServiceUrl, `/recommendations/grouped${queryString}`);
  }

  // --- Generic proxy method ---
  private async proxy(
    req: Request,
    res: Response,
    targetBaseUrl: string,
    targetPath: string,
  ) {
    const url = `${targetBaseUrl}${targetPath}`;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      // Forward Authorization header (JWT)
      if (req.headers.authorization) {
        headers['Authorization'] = req.headers.authorization;
      }

      const fetchOptions: RequestInit = {
        method: req.method,
        headers,
      };

      if (['POST', 'PUT', 'PATCH'].includes(req.method) && req.body) {
        fetchOptions.body = JSON.stringify(req.body);
      }

      const response = await fetch(url, fetchOptions);
      const data = await response.json().catch(() => null);

      res.status(response.status).json(data);
    } catch (error) {
      this.logger.error(`Proxy lỗi: ${(error as Error).message}`);
      res.status(502).json({
        statusCode: 502,
        message: `Không thể kết nối đến dịch vụ: ${(error as Error).message}`,
        error: 'Bad Gateway',
      });
    }
  }
}
