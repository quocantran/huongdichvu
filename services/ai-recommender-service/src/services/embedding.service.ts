// Embedding Service — Tham khảo ai-matching.service.ts
// Sử dụng @xenova/transformers (all-MiniLM-L6-v2) cho semantic embedding
// Tính cosine similarity giữa các vector embedding

import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

// Dynamic import for @xenova/transformers (ESM module)
let pipeline: any;
let env: any;
const dynamicImport = new Function(
  'modulePath',
  'return import(modulePath)',
) as (modulePath: string) => Promise<any>;

@Injectable()
export class EmbeddingService implements OnModuleInit {
  private readonly logger = new Logger(EmbeddingService.name);
  private embedder: any = null;
  private isModelLoading = false;
  private modelLoadPromise: Promise<void> | null = null;

  async onModuleInit() {
    // Preload the model on startup
    await this.loadModel().catch((error) => {
      this.logger.error('Model preload failed during startup:', error);
    });
  }

  /**
   * Load the embedding model (all-MiniLM-L6-v2)
   */
  private async loadModel(): Promise<void> {
    if (this.embedder) return;
    if (this.isModelLoading && this.modelLoadPromise) {
      await this.modelLoadPromise;
      return;
    }

    this.isModelLoading = true;
    this.modelLoadPromise = (async () => {
      try {
        this.logger.log('🧠 Loading AI embedding model (all-MiniLM-L6-v2)...');

        // Use runtime dynamic import so CommonJS build won't rewrite it to require()
        const transformers = await dynamicImport('@xenova/transformers');
        pipeline = transformers.pipeline;
        env = transformers.env;

        // Disable local model check, use remote
        env.allowLocalModels = false;

        this.embedder = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
        this.logger.log('✅ AI embedding model loaded successfully');
      } catch (error) {
        this.logger.error('❌ Failed to load AI model:', error);
        throw error;
      } finally {
        this.isModelLoading = false;
      }
    })();

    await this.modelLoadPromise;
  }

  /**
   * Generate embedding vector cho text
   * Trả về vector 384 dimensions
   */
  async generateEmbedding(text: string): Promise<number[]> {
    await this.loadModel();

    if (!text || text.trim().length === 0) {
      return [];
    }

    try {
      // Truncate text to avoid token limit (max ~512 tokens)
      const truncatedText = text.slice(0, 5000);

      const output = await this.embedder(truncatedText, {
        pooling: 'mean',
        normalize: true,
      });

      // Convert to array
      return Array.from(output.data) as number[];
    } catch (error) {
      this.logger.error('Embedding generation failed:', error);
      return [];
    }
  }

  /**
   * Tạo text đại diện cho phim — description có WEIGHT CAO NHẤT
   * Format: genre chỉ dùng làm context, description chiếm phần lớn
   */
  createMovieText(movie: {
    title: string;
    genre?: string;
    description?: string;
  }): string {
    const parts: string[] = [];

    if (movie.title) {
      parts.push(movie.title);
    }

    if (movie.genre) {
      parts.push(`Thể loại: ${movie.genre}`);
    }

    if (movie.description) {
      // Description được lặp 3 lần để tăng weight trong embedding
      parts.push(movie.description);
      parts.push(movie.description);
      parts.push(movie.description);
    }

    return parts.join('. ');
  }

  /**
   * Tính cosine similarity giữa 2 vector
   */
  cosineSimilarity(vecA: number[], vecB: number[]): number {
    if (vecA.length === 0 || vecB.length === 0 || vecA.length !== vecB.length) {
      return 0;
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < vecA.length; i++) {
      dotProduct += vecA[i] * vecB[i];
      normA += vecA[i] * vecA[i];
      normB += vecB[i] * vecB[i];
    }

    const magnitude = Math.sqrt(normA) * Math.sqrt(normB);
    if (magnitude === 0) return 0;

    return dotProduct / magnitude;
  }
}
