// Payment Controller — health check + wallet balance API + wallet creation

import { Controller, Get, Post, Body, UseGuards, Req, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard, JwtPayload } from '@app/common';
import { WalletEntity } from '../entities/wallet.entity';
import { Request } from 'express';

const DEFAULT_WALLET_BALANCE = 200000; // 200,000 VNĐ

@Controller()
export class PaymentController {
  private readonly logger = new Logger(PaymentController.name);

  constructor(
    @InjectRepository(WalletEntity)
    private readonly walletRepository: Repository<WalletEntity>,
  ) { }

  @Get('health')
  healthCheck() {
    return { status: 'ok', service: 'payment-service' };
  }

  @UseGuards(JwtAuthGuard)
  @Get('wallets/me')
  async getMyWallet(@Req() req: Request) {
    const user = (req as any).user as JwtPayload;

    const wallet = await this.walletRepository.findOne({
      where: { userId: user.sub },
    });

    return {
      userId: user.sub,
      balance: wallet ? Number(wallet.balance) : 0,
    };
  }

  /**
   * Tạo ví cho user mới — được gọi bởi auth-service sau khi đăng ký
   * POST /wallets { userId, initialBalance? }
   */
  @Post('wallets')
  async createWallet(@Body() body: { userId: string; initialBalance?: number }) {
    const { userId, initialBalance } = body;
    const balance = initialBalance ?? DEFAULT_WALLET_BALANCE;

    // Kiểm tra ví đã tồn tại chưa
    const existing = await this.walletRepository.findOne({ where: { userId } });
    if (existing) {
      this.logger.warn(`⚠️ Ví đã tồn tại cho user ${userId}`);
      return { userId, balance: Number(existing.balance), created: false };
    }

    const wallet = this.walletRepository.create({ userId, balance });
    await this.walletRepository.save(wallet);

    this.logger.log(`✅ Tạo ví mới cho user ${userId}: ${balance} VNĐ`);
    return { userId, balance, created: true };
  }
}
