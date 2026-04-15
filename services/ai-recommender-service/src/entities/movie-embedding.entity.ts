// Movie Embedding Entity — Lưu vector embedding cho mỗi phim
// Dùng để tính cosine similarity khi gợi ý

import {
  Entity,
  PrimaryColumn,
  Column,
  UpdateDateColumn,
} from 'typeorm';

@Entity('movie_embeddings')
export class MovieEmbeddingEntity {
  @PrimaryColumn({ name: 'movie_id', type: 'varchar', length: 36 })
  movieId!: string;

  @Column({ type: 'varchar', length: 255 })
  title!: string;

  @Column({ type: 'json' })
  genres!: string[]; // ["Hành động", "Khoa học viễn tưởng"]

  @Column({ type: 'json' })
  embedding!: number[]; // Vector 384 dimensions (all-MiniLM-L6-v2)

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
