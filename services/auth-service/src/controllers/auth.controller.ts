// Auth Controller — REST API cho đăng nhập / đăng ký

import { Controller, Post, Get, Body, Logger, UseGuards, Req } from '@nestjs/common';
import { AuthService, LoginDto, RegisterDto } from '../services/auth.service';
import { JwtAuthGuard, JwtPayload } from '@app/common';
import { Request } from 'express';

@Controller()
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(private readonly authService: AuthService) {}

  @Get('health')
  healthCheck() {
    return { status: 'ok', service: 'auth-service' };
  }

  @Post('auth/login')
  async login(@Body() dto: LoginDto) {
    this.logger.log(`🔐 Đăng nhập: ${dto.email}`);
    return this.authService.login(dto);
  }

  @Post('auth/register')
  async register(@Body() dto: RegisterDto) {
    this.logger.log(`📝 Đăng ký: ${dto.email}`);
    return this.authService.register(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('auth/me')
  async getProfile(@Req() req: Request) {
    const user = (req as any).user as JwtPayload;
    return this.authService.getProfile(user.sub);
  }
}
