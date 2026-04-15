# Project name: Hệ thống Đặt vé Xem phim (Movie Ticket Booking System)

[![Stars](https://img.shields.io/github/stars/hungdn1701/mid-project-007055056?style=social)](https://github.com/hungdn1701/mid-project-007055056/stargazers)
[![Forks](https://img.shields.io/github/forks/hungdn1701/mid-project-007055056?style=social)](https://github.com/hungdn1701/mid-project-007055056/network/members)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> Hệ thống đặt vé xem phim dựa trên kiến trúc microservices, triển khai **mô hình Saga** (Choreography), **Kafka** cho giao tiếp hướng sự kiện, và **Debezium CDC + Outbox pattern** để phát sự kiện đáng tin cậy.

> **New to this repo?** See [`GETTING_STARTED.md`](GETTING_STARTED.md) for setup instructions and workflow guide.

---

## Team Members

| Name | Student ID | Role | Contribution |
|------|------------|------|-------------|
|      |            |      |             |

---

## Business Process

**Miền nghiệp vụ:** Rạp chiếu phim trực tuyến / Giải trí

Khách hàng đặt vé xem phim thông qua luồng giao dịch phân tán sau:

1. **Duyệt phim** → Khách hàng xem danh sách phim và suất chiếu có sẵn
2. **Chọn ghế** → Khách hàng chọn ghế ngồi cho một suất chiếu cụ thể
3. **Đặt vé** → Hệ thống tạo đơn đặt vé và khởi động luồng Saga:
   - Seat Service giữ các ghế đã chọn
   - Payment Service xử lý thanh toán
   - Booking Service xác nhận vé
4. **Bù trừ** (khi có lỗi) → Hệ thống tự động hoàn tác công việc:
   - Nếu thanh toán thất bại → ghế được giải phóng
   - Nếu ghế không khả dụng → đơn đặt vé bị hủy ngay lập tức

Triển khai dưới dạng **Saga kiểu biên đạo (Choreography)** với **Outbox + CDC** cho việc phát sự kiện đáng tin cậy.

---

## Architecture

```mermaid
graph LR
    U["Khách hàng"] --> FE["Frontend :3000"]
    FE --> GW["API Gateway :8080"]
    GW --> BS["Booking Service :5001"]
    GW --> MS["Movie Service :5003"]
    GW --> AS["Auth Service :5005"]
    GW --> SS["Seat Service :5002"]
    GW --> PS["Payment Service :5004"]
    GW --> AI["AI Recommender :5006"]
    BS --> DB1[("booking_db")]
    SS --> DB2[("seat_db")]
    MS --> DB3[("movie_db")]
    PS --> DB4[("payment_db")]
    AS --> DB5[("auth_db")]
   AI --> DB6[("ai_db")]
    AS -.->|"HTTP: create wallet"| PS
    AI -.->|"HTTP: fetch movies"| MS
    
    DB1 -.->|CDC| DEB["Debezium"]
    DB2 -.->|CDC| DEB
    DB3 -.->|CDC| DEB
    DB4 -.->|CDC| DEB
    DEB --> K["Kafka"]
    
    K -.->|booking.events| SS
    K -.->|booking.events| AI
    K -.->|seat.events| PS
    K -.->|seat.events| BS
    K -.->|payment.events| BS
    K -.->|payment.events| SS
    K -.->|movie.events| AI
```

| Thành phần | Trách nhiệm | Công nghệ | Cổng |
|-----------|-------------|------------|------|
| **Frontend** | Giao diện duyệt phim, đặt vé, xem gợi ý AI | React + Vite | 3000 |
| **Gateway** | Định tuyến API, điểm vào duy nhất | NestJS | 8080 |
| **Booking Service** | Vòng đời đặt vé, khởi tạo saga | NestJS + TypeORM + Kafka | 5001 |
| **Seat Service** | Quản lý kho ghế, kiểm soát đồng thời, API trạng thái ghế | NestJS + TypeORM + Kafka | 5002 |
| **Movie Service** | Danh mục phim, suất chiếu, Admin tạo phim (CDC) | NestJS + TypeORM | 5003 |
| **Payment Service** | Xử lý thanh toán (số dư ví), API xem/tạo ví | NestJS + TypeORM + Kafka + JWT | 5004 |
| **Auth Service** | Xác thực JWT (đăng nhập/đăng ký/profile), tự động tạo ví | NestJS + TypeORM + JWT | 5005 |
| **AI Recommender** | Gợi ý phim AI (Cosine + Jaccard + bonus tiers) | NestJS + TypeORM + Kafka + Transformers | 5006 |
| **Kafka** | Hàng đợi tin nhắn hướng sự kiện | Apache Kafka (KRaft) | 9092/9094 |
| **Debezium** | CDC — bắt thay đổi outbox đẩy vào Kafka | Debezium Connect | 8083 |
| **MySQL** | Cơ sở dữ liệu (một DB cho mỗi dịch vụ) | MySQL 8 | 3306 |

> Tài liệu đầy đủ: [`docs/architecture.md`](docs/architecture.md) · [`docs/analysis-and-design-ddd.md`](docs/analysis-and-design-ddd.md)

---

## Getting Started

```bash
# Sao chép và khởi tạo
git clone <your-repo-url>
cd <project-folder>
npm run env:docker

# Build và chạy
docker compose up --build
```

### Verify

```bash
curl http://localhost:8080/health            # Gateway
curl http://localhost:5001/health            # Booking Service
curl http://localhost:5002/health            # Seat Service
curl http://localhost:5003/health            # Movie Service
curl http://localhost:5004/health            # Payment Service
curl http://localhost:5005/health            # Auth Service
curl http://localhost:5006/health            # AI Recommender Service
```

---

## Documentation

| Document | Description |
|----------|-------------|
| [`GETTING_STARTED.md`](GETTING_STARTED.md) | Hướng dẫn cài đặt, workflow và submission checklist |
| [`docs/analysis-and-design-ddd.md`](docs/analysis-and-design-ddd.md) | Phân tích & Thiết kế — Domain-Driven Design |
| [`docs/architecture.md`](docs/architecture.md) | Kiến trúc hệ thống, mô hình, triển khai |
| [`docs/api-specs/`](docs/api-specs/) | OpenAPI 3.0 specifications cho tất cả dịch vụ |

### API Specs

- [Booking Service](docs/api-specs/booking-service.yaml)
- [Movie Service](docs/api-specs/movie-service.yaml)
- [Seat Service](docs/api-specs/seat-service.yaml)
- [Payment Service](docs/api-specs/payment-service.yaml)
- [Auth Service](docs/api-specs/auth-service.yaml)
- [AI Recommender Service](docs/api-specs/ai-recommender-service.yaml)

---

## Các mô hình kiến trúc chính

| Mô hình | Mục đích |
|---------|----------|
| **Saga (Choreography)** | Quản lý giao dịch phân tán giữa các dịch vụ |
| **Outbox Pattern** | Ghi dữ liệu nghiệp vụ + sự kiện trong cùng một transaction DB |
| **CDC (Debezium)** | Phát sự kiện đáng tin cậy từ outbox vào Kafka qua MySQL binlog |
| **Database per Service** | Cô lập dữ liệu và mở rộng độc lập |
| **Idempotent Consumers** | Ngăn chặn xử lý sự kiện trùng lặp |
| **Pessimistic Locking** | Ngăn chặn đặt ghế trùng (`SELECT FOR UPDATE`) |
| **JWT Authentication** | Xác thực stateless bằng token, mật khẩu hash bcrypt |
| **AI Recommendation** | Gợi ý phim: 60% Cosine Similarity + 40% Jaccard Similarity + bonus tiers |

---

## License

This project uses the [MIT License](LICENSE).

> Template by [Hung Dang](https://github.com/hungdn1701) · [Template guide](GETTING_STARTED.md)