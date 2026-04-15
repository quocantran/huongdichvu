// Recommender Controller — REST API (JWT Protected)
// API gợi ý phim cho user dựa trên semantic similarity

import {
  Controller,
  Get,
  Query,
  Logger,
  UseGuards,
  Req,
} from '@nestjs/common';
import { RecommenderService } from '../services/recommender.service';
import { JwtAuthGuard, JwtPayload } from '@app/common';
import { Request } from 'express';

@Controller()
export class RecommenderController {
  private readonly logger = new Logger(RecommenderController.name);

  constructor(private readonly recommenderService: RecommenderService) {}

  @Get('health')
  healthCheck() {
    return { status: 'ok', service: 'ai-recommender-service' };
  }

  @UseGuards(JwtAuthGuard)
  @Get('recommendations/grouped')
  async getRecommendationsGrouped(
    @Req() req: Request,
    @Query('limit') limitStr?: string,
  ) {
    const user = (req as any).user as JwtPayload;
    const limit = limitStr ? parseInt(limitStr, 10) : 10;

    this.logger.log(
      `🎯 Lấy gợi ý phim (grouped) cho user ${user.sub} (limit=${limit})`,
    );

    const grouped = await this.recommenderService.getRecommendationsGrouped(
      user.sub,
      limit,
    );

    return {
      userId: user.sub,
      ...grouped,
    };
  }
}

