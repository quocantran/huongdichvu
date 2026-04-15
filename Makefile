# Makefile — Movie Ticket Booking System

.PHONY: help init up down logs clean build restart

help: ## Hiện danh sách lệnh
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2}'

init: ## Khởi tạo project (copy .env)
	cp .env.example .env
	@echo "✅ Đã tạo file .env từ .env.example"

up: ## Build và khởi chạy toàn bộ hệ thống
	docker compose up --build -d
	@echo "✅ Hệ thống đang khởi chạy..."
	@echo "   Frontend:  http://localhost:3000"
	@echo "   Gateway:   http://localhost:8080"
	@echo "   Kafka UI:  http://localhost:8099"

down: ## Dừng toàn bộ hệ thống
	docker compose down
	@echo "✅ Đã dừng toàn bộ services"

logs: ## Xem logs xuất ra
	docker compose logs -f

logs-booking: ## Xem logs Booking Service
	docker compose logs -f booking-service

logs-seat: ## Xem logs Seat Service
	docker compose logs -f seat-service

logs-payment: ## Xem logs Payment Service
	docker compose logs -f payment-service

logs-saga: ## Xem logs tất cả services trong saga
	docker compose logs -f booking-service seat-service payment-service auth-service

build: ## Build lại services
	docker compose build

restart: ## Restart toàn bộ services
	docker compose restart

clean: ## Xóa sạch (containers, volumes, images)
	docker compose down -v --rmi local
	@echo "✅ Đã xóa sạch containers, volumes, và images"

health: ## Kiểm tra sức khỏe các services
	@echo "--- Health Check ---"
	@curl -sf http://localhost:8080/health && echo " ✅ Gateway" || echo " ❌ Gateway"
	@curl -sf http://localhost:5001/health && echo " ✅ Booking Service" || echo " ❌ Booking Service"
	@curl -sf http://localhost:5002/health && echo " ✅ Seat Service" || echo " ❌ Seat Service"
	@curl -sf http://localhost:5003/health && echo " ✅ Movie Service" || echo " ❌ Movie Service"
	@curl -sf http://localhost:5004/health && echo " ✅ Payment Service" || echo " ❌ Payment Service"
	@curl -sf http://localhost:5005/health && echo " ✅ Auth Service" || echo " ❌ Auth Service"

infra: ## Chạy chỉ infrastructure (MySQL, Kafka, Debezium) cho local dev
	docker compose up mysql kafka debezium kafka-ui -d
	@echo "✅ Infrastructure đang chạy (MySQL, Kafka, Debezium, Kafka UI)"

login-user1: ## Đăng nhập user-001 (Nguyễn Văn A, 500k ₫)
	@echo "--- Đăng nhập: nguyenvana@email.com ---"
	@curl -s -X POST http://localhost:8080/auth/login \
		-H "Content-Type: application/json" \
		-d '{"email":"nguyenvana@email.com","password":"123456"}' | python3 -m json.tool

login-user2: ## Đăng nhập user-002 (Trần Thị B, 50k ₫ — test thất bại)
	@echo "--- Đăng nhập: tranthib@email.com ---"
	@curl -s -X POST http://localhost:8080/auth/login \
		-H "Content-Type: application/json" \
		-d '{"email":"tranthib@email.com","password":"123456"}' | python3 -m json.tool

test-success: ## Test đặt vé thành công (lấy token → đặt vé)
	@echo "--- Test: Đặt vé thành công (nguyenvana, 200k ₫) ---"
	@echo "Bước 1: Đăng nhập lấy token..."
	$(eval TOKEN := $(shell curl -s -X POST http://localhost:8080/auth/login \
		-H "Content-Type: application/json" \
		-d '{"email":"nguyenvana@email.com","password":"123456"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['access_token'])"))
	@echo "Token: $(TOKEN)"
	@echo "Bước 2: Tạo đơn đặt vé..."
	curl -s -X POST http://localhost:8080/bookings \
		-H "Content-Type: application/json" \
		-H "Authorization: Bearer $(TOKEN)" \
		-d '{"movieId":"movie-001","showtimeId":"showtime-001","seatIds":["seat-showtime-001-A1","seat-showtime-001-A2"],"totalAmount":200000}' | python3 -m json.tool

test-fail: ## Test đặt vé thất bại (user không đủ tiền → compensation)
	@echo "--- Test: Thanh toán thất bại (tranthib, chỉ có 50k ₫) ---"
	@echo "Bước 1: Đăng nhập lấy token..."
	$(eval TOKEN := $(shell curl -s -X POST http://localhost:8080/auth/login \
		-H "Content-Type: application/json" \
		-d '{"email":"tranthib@email.com","password":"123456"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['access_token'])"))
	@echo "Token: $(TOKEN)"
	@echo "Bước 2: Tạo đơn đặt vé..."
	curl -s -X POST http://localhost:8080/bookings \
		-H "Content-Type: application/json" \
		-H "Authorization: Bearer $(TOKEN)" \
		-d '{"movieId":"movie-001","showtimeId":"showtime-003","seatIds":["seat-showtime-003-C1"],"totalAmount":150000}' | python3 -m json.tool

test-bookings: ## Xem danh sách đơn đặt vé (cần token)
	@echo "--- Danh sách đơn đặt vé ---"
	$(eval TOKEN := $(shell curl -s -X POST http://localhost:8080/auth/login \
		-H "Content-Type: application/json" \
		-d '{"email":"nguyenvana@email.com","password":"123456"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['access_token'])"))
	curl -s http://localhost:8080/bookings \
		-H "Authorization: Bearer $(TOKEN)" | python3 -m json.tool
