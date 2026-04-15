# Movie Service

> Dịch vụ quản lý danh mục phim và suất chiếu — **CRUD + Admin tạo phim (Outbox CDC)**

## API Endpoints

| Endpoint | Method | Auth | Mô tả |
|----------|--------|------|-------|
| `/health` | GET | ❌ | Kiểm tra sức khỏe |
| `/movies` | GET | ❌ | Danh sách tất cả phim |
| `/movies` | POST | ✅ ADMIN | Tạo phim mới (phát MOVIE_CREATED qua outbox → CDC → Kafka) |
| `/movies/:id` | GET | ❌ | Chi tiết phim |
| `/movies/:id/showtimes` | GET | ❌ | Suất chiếu của phim |

> Khi Admin tạo phim mới (POST /movies), sự kiện `MOVIE_CREATED` được ghi vào outbox → Debezium CDC → Kafka `movie.events` → AI Recommender Service sinh embedding.

## Tech Stack

- **Runtime**: NestJS + TypeORM
- **Database**: MySQL (`movie_db`)
- **Port**: 5003
- **Outbox CDC**: Phát sự kiện `MOVIE_CREATED` cho AI Recommender

## Cấu trúc

```
src/
├── main.ts
├── app.module.ts
├── movie.module.ts
├── entities/
│   ├── movie.entity.ts
│   └── showtime.entity.ts
├── controllers/
│   └── movie.controller.ts    # REST API + Admin create
└── services/
    └── movie.service.ts       # CRUD + outbox
```
