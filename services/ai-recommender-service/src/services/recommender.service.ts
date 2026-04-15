// Recommender Service — Business Logic
// Gợi ý phim dựa trên 60% cosine similarity + 40% Jaccard similarity (genres)

import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { MovieEmbeddingEntity } from '../entities/movie-embedding.entity';
import { UserBehaviorEntity } from '../entities/user-behavior.entity';
import { EmbeddingService } from './embedding.service';

export interface MovieInfo {
  id: string;
  title: string;
  genre: string;
  description: string;
  duration?: number;
  posterUrl?: string;
}

export interface RecommendedMovie {
  movieId: string;
  title: string;
  genres: string[];
  similarityScore: number;      // Combined score (60% cosine + 40% jaccard)
  cosineScore: number;           // Cosine similarity on description embedding
  jaccardScore: number;          // Jaccard similarity on genres
}

export interface GenreSection {
  genre: string;
  movies: RecommendedMovie[];
}

export interface GroupedRecommendations {
  topPicks: RecommendedMovie[];       // Top AI picks (mixed genres, highest combined score)
  genreSections: GenreSection[];      // Per-genre sections based on user's favorite genres
  userGenres: string[];               // Genres user has watched
}

@Injectable()
export class RecommenderService implements OnModuleInit {
  private readonly logger = new Logger(RecommenderService.name);
  private readonly movieServiceUrl =
    process.env.MOVIE_SERVICE_URL || 'http://localhost:5003';

  constructor(
    @InjectRepository(MovieEmbeddingEntity)
    private readonly embeddingRepository: Repository<MovieEmbeddingEntity>,
    @InjectRepository(UserBehaviorEntity)
    private readonly behaviorRepository: Repository<UserBehaviorEntity>,
    private readonly embeddingService: EmbeddingService,
  ) { }

  /**
   * On startup: nếu movie_embeddings trống → fetch movies từ movie-service → generate embeddings
   */
  async onModuleInit() {
    // Delay 10 giây để movie-service khởi động xong
    setTimeout(() => this.seedEmbeddingsIfEmpty(), 10000);
  }

  private async seedEmbeddingsIfEmpty(): Promise<void> {
    const count = await this.embeddingRepository.count();
    if (count > 0) {
      this.logger.log(`📦 Đã có ${count} movie embeddings trong DB, bỏ qua seed`);
      return;
    }

    this.logger.log('🌱 DB trống — bắt đầu seed embeddings cho tất cả phim...');

    try {
      const movies = await this.fetchAllMovies();
      if (movies.length === 0) {
        this.logger.warn('⚠️ Không lấy được phim từ Movie Service để seed');
        return;
      }

      this.logger.log(`📥 Lấy được ${movies.length} phim, bắt đầu sinh embeddings...`);

      for (const movie of movies) {
        try {
          await this.generateAndSaveEmbedding(
            movie.id,
            movie.title,
            movie.genre,
            movie.description,
          );
        } catch (error) {
          this.logger.error(`❌ Seed embedding thất bại cho phim ${movie.title}: ${(error as Error).message}`);
        }
      }

      const finalCount = await this.embeddingRepository.count();
      this.logger.log(`✅ Seed hoàn tất: ${finalCount} movie embeddings`);
    } catch (error) {
      this.logger.error(`❌ Seed embeddings thất bại: ${(error as Error).message}`);
    }
  }

  /**
   * Generate embedding cho 1 phim và lưu vào DB
   */
  async generateAndSaveEmbedding(
    movieId: string,
    title: string,
    genre: string,
    description: string,
  ): Promise<void> {
    const movieText = this.embeddingService.createMovieText({ title, genre, description });
    const embedding = await this.embeddingService.generateEmbedding(movieText);

    if (embedding.length === 0) {
      this.logger.warn(`⚠️ Embedding rỗng cho phim ${title}`);
      return;
    }

    // Parse genres: "Hành động, Khoa học viễn tưởng" → ["Hành động", "Khoa học viễn tưởng"]
    const genres = genre.split(',').map((g) => g.trim()).filter((g) => g.length > 0);

    // Upsert (insert or update)
    const existing = await this.embeddingRepository.findOne({ where: { movieId } });
    if (existing) {
      existing.title = title;
      existing.genres = genres;
      existing.embedding = embedding;
      await this.embeddingRepository.save(existing);
      this.logger.log(`🔄 Cập nhật embedding: "${title}" (${embedding.length} dims)`);
    } else {
      const entity = new MovieEmbeddingEntity();
      entity.movieId = movieId;
      entity.title = title;
      entity.genres = genres;
      entity.embedding = embedding;
      await this.embeddingRepository.save(entity);
      this.logger.log(`✅ Sinh embedding mới: "${title}" (${embedding.length} dims)`);
    }
  }

  /**
   * Lưu user behavior khi đặt vé thành công
   */
  async saveUserBehavior(userId: string, movieId: string): Promise<void> {
    // Kiểm tra đã lưu chưa
    const existing = await this.behaviorRepository.findOne({
      where: { userId, movieId },
    });

    if (existing) {
      this.logger.log(`ℹ️ User ${userId} đã có record cho movie ${movieId}`);
      return;
    }

    const behavior = new UserBehaviorEntity();
    behavior.id = uuidv4();
    behavior.userId = userId;
    behavior.movieId = movieId;
    await this.behaviorRepository.save(behavior);

    this.logger.log(`✅ Lưu user behavior: user=${userId} → movie=${movieId}`);
  }

  /**
   * Lấy lịch sử phim user đã đặt vé
   */
  async getUserHistory(userId: string): Promise<UserBehaviorEntity[]> {
    return this.behaviorRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Tính Jaccard similarity giữa 2 tập genre
   * J(A, B) = |A ∩ B| / |A ∪ B|
   */
  private jaccardSimilarity(genresA: string[], genresB: string[]): number {
    const setA = new Set(genresA.map((g) => g.toLowerCase()));
    const setB = new Set(genresB.map((g) => g.toLowerCase()));

    if (setA.size === 0 && setB.size === 0) return 0;

    let intersection = 0;
    for (const g of setA) {
      if (setB.has(g)) intersection++;
    }

    const union = new Set([...setA, ...setB]).size;
    return union === 0 ? 0 : intersection / union;
  }

  private static readonly COSINE_BONUS_TIERS = [
    { threshold: 0.8, bonus: 0.10 },
    { threshold: 0.6, bonus: 0.05 },
    { threshold: 0.4, bonus: 0.02 },
  ];

  private static readonly JACCARD_BONUS_TIERS = [
    { threshold: 0.6, bonus: 0.08 },
    { threshold: 0.3, bonus: 0.04 },
    { threshold: 0.1, bonus: 0.01 },
  ];

  private static readonly MAX_RAW_SCORE = 1.18; // 1.0 base + 0.10 + 0.08

  private getTierBonus(value: number, tiers: { threshold: number; bonus: number }[]): number {
    for (const tier of tiers) {
      if (value > tier.threshold) return tier.bonus;
    }
    return 0;
  }

  /**
   * Tính combined score cho 1 candidate vs tất cả phim đã xem
   *
   * Score = (0.6 * avgCosine + 0.4 * avgJaccard + cosineBonus + jaccardBonus) / MAX_RAW_SCORE
   *
   * Bonus tiers giúp phân hóa phim có base score gần nhau:
   * - Phim vừa có nội dung tương đồng cao VÀ nhiều genre trùng sẽ bật lên rõ rệt
   * - Phim chỉ khớp 1 trong 2 yếu tố sẽ bị kéo nhẹ xuống
   */
  private calculateCombinedScore(
    candidate: MovieEmbeddingEntity,
    watchedEmbeddings: MovieEmbeddingEntity[],
  ): { combinedScore: number; cosineScore: number; jaccardScore: number } {
    let totalCosine = 0;
    let totalJaccard = 0;

    for (const watched of watchedEmbeddings) {
      // Cosine similarity trên description embedding
      totalCosine += this.embeddingService.cosineSimilarity(
        candidate.embedding,
        watched.embedding,
      );

      // Jaccard similarity trên genres
      totalJaccard += this.jaccardSimilarity(candidate.genres, watched.genres);
    }

    const avgCosine = totalCosine / watchedEmbeddings.length;
    const avgJaccard = totalJaccard / watchedEmbeddings.length;

    // Base score: 60% cosine + 40% jaccard
    const baseScore = 0.6 * avgCosine + 0.4 * avgJaccard;

    // Bonus tiers — phân hóa các phim có base score gần nhau
    const cosineBonus = this.getTierBonus(avgCosine, RecommenderService.COSINE_BONUS_TIERS);
    const jaccardBonus = this.getTierBonus(avgJaccard, RecommenderService.JACCARD_BONUS_TIERS);

    // Raw score = base + bonuses, normalize về [0, 1]
    const rawScore = baseScore + cosineBonus + jaccardBonus;
    const normalizedScore = rawScore / RecommenderService.MAX_RAW_SCORE;

    return {
      combinedScore: Math.round(normalizedScore * 10000) / 10000,
      cosineScore: Math.round(avgCosine * 10000) / 10000,
      jaccardScore: Math.round(avgJaccard * 10000) / 10000,
    };
  }


  async getRecommendationsGrouped(
    userId: string,
    limit: number = 10,
  ): Promise<GroupedRecommendations> {
    this.logger.log(`🎬 Tính toán gợi ý phim cho user ${userId} (grouped)`);

    const emptyResult: GroupedRecommendations = {
      topPicks: [],
      genreSections: [],
      userGenres: [],
    };

    // Step 1: Lấy lịch sử phim user đã đặt vé
    const history = await this.getUserHistory(userId);

    if (history.length === 0) {
      this.logger.log(`ℹ️ User ${userId} chưa có lịch sử đặt vé`);
      return emptyResult;
    }

    const watchedMovieIds = new Set(history.map((h) => h.movieId));

    // Step 2: Lấy embeddings của phim đã xem + xác định genres user thích
    const watchedEmbeddings: MovieEmbeddingEntity[] = [];
    const genreCount = new Map<string, number>(); // đếm tần suất genre

    for (const movieId of watchedMovieIds) {
      const emb = await this.embeddingRepository.findOne({ where: { movieId } });
      if (emb) {
        watchedEmbeddings.push(emb);
        for (const genre of emb.genres) {
          const g = genre.trim();
          genreCount.set(g, (genreCount.get(g) || 0) + 1);
        }
      }
    }

    if (watchedEmbeddings.length === 0) {
      this.logger.warn(`⚠️ Không tìm thấy embeddings cho phim đã xem`);
      return emptyResult;
    }

    // Sắp xếp genres theo tần suất giảm dần
    const sortedGenres = Array.from(genreCount.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([genre]) => genre);

    this.logger.log(
      `📊 User ${userId}: ${watchedMovieIds.size} phim đã xem, genres (theo tần suất): [${sortedGenres.join(', ')}]`,
    );

    // Step 3: Lấy TẤT CẢ movie embeddings
    const allEmbeddings = await this.embeddingRepository.find();

    // Step 4: Tính score cho TẤT CẢ phim chưa xem (KHÔNG lọc genre)
    const allScored: RecommendedMovie[] = [];

    for (const emb of allEmbeddings) {
      // Bỏ qua phim đã xem
      if (watchedMovieIds.has(emb.movieId)) continue;

      const { combinedScore, cosineScore, jaccardScore } =
        this.calculateCombinedScore(emb, watchedEmbeddings);

      allScored.push({
        movieId: emb.movieId,
        title: emb.title,
        genres: emb.genres,
        similarityScore: combinedScore,
        cosineScore,
        jaccardScore,
      });
    }

    this.logger.log(`🔍 ${allScored.length} phim candidate (tất cả chưa xem, không lọc genre)`);

    // Step 5: Sắp xếp theo combined score giảm dần
    allScored.sort((a, b) => b.similarityScore - a.similarityScore);

    // Step 6: Top Picks — top N phim score cao nhất (mix genres)
    const topPicks = allScored.slice(0, limit);

    // Step 7: Genre Sections — cho mỗi genre user thích, lấy top phim cùng genre
    const genreSections: GenreSection[] = [];

    for (const genre of sortedGenres) {
      const genreMovies = allScored
        .filter((m) => {
          // Phim phải thuộc genre này
          const hasGenre = m.genres.some(
            (g) => g.toLowerCase() === genre.toLowerCase(),
          );
          // Ưu tiên ko trùng với top picks (nhưng vẫn cho phép nếu ít phim)
          return hasGenre;
        })
        .slice(0, 8); // tối đa 8 phim/genre

      if (genreMovies.length > 0) {
        genreSections.push({
          genre,
          movies: genreMovies,
        });
      }
    }

    this.logger.log(
      `🎯 Trả về ${topPicks.length} top picks + ${genreSections.length} genre sections cho user ${userId}`,
    );

    return {
      topPicks,
      genreSections,
      userGenres: sortedGenres,
    };
  }

  /**
   * Fetch tất cả phim từ Movie Service (REST)
   */
  private async fetchAllMovies(): Promise<MovieInfo[]> {
    try {
      const response = await fetch(`${this.movieServiceUrl}/movies`);
      if (!response.ok) return [];
      return (await response.json()) as MovieInfo[];
    } catch (error) {
      this.logger.error(`❌ Gọi Movie Service lỗi: ${(error as Error).message}`);
      return [];
    }
  }
}

