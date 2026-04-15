// Event Types - Saga Event Definitions cho Hệ thống Đặt vé Xem phim

// Aggregate types (dùng cho Debezium routing → topic Kafka)
export const AGGREGATE_TYPES = {
  BOOKING: 'booking',
  SEAT: 'seat',
  PAYMENT: 'payment',
  MOVIE: 'movie',
} as const;

// Event types trong saga
export const EVENT_TYPES = {
  // Booking events
  BOOKING_CREATED: 'BOOKING_CREATED',
  BOOKING_CONFIRMED: 'BOOKING_CONFIRMED',
  BOOKING_CANCELLED: 'BOOKING_CANCELLED',

  // Seat events
  SEATS_RESERVED: 'SEATS_RESERVED',
  SEAT_RESERVATION_FAILED: 'SEAT_RESERVATION_FAILED',
  SEATS_COMPENSATED: 'SEATS_COMPENSATED',

  // Payment events
  PAYMENT_PROCESSED: 'PAYMENT_PROCESSED',
  PAYMENT_FAILED: 'PAYMENT_FAILED',

  // Movie events
  MOVIE_CREATED: 'MOVIE_CREATED',
} as const;

// Kafka topics
export const KAFKA_TOPICS = {
  BOOKING_EVENTS: 'booking.events',
  SEAT_EVENTS: 'seat.events',
  PAYMENT_EVENTS: 'payment.events',
  MOVIE_EVENTS: 'movie.events',
} as const;

// --- Event Payloads ---

export interface BookingCreatedPayload {
  bookingId: string;
  userId: string;
  movieId: string;
  showtimeId: string;
  seatIds: string[];
  totalAmount: number;
}

export interface SeatsReservedPayload {
  bookingId: string;
  userId: string;
  showtimeId: string;
  seatIds: string[];
  totalAmount: number;
}

export interface SeatReservationFailedPayload {
  bookingId: string;
  showtimeId: string;
  seatIds: string[];
  reason: string;
}

export interface PaymentProcessedPayload {
  bookingId: string;
  paymentId: string;
  amount: number;
}

export interface PaymentFailedPayload {
  bookingId: string;
  showtimeId: string;
  seatIds: string[];
  reason: string;
}

export interface SeatsCompensatedPayload {
  bookingId: string;
  showtimeId: string;
  seatIds: string[];
  reason: string;
}

export interface BookingConfirmedPayload {
  bookingId: string;
  userId: string;
  movieId: string;
  showtimeId: string;
  seatIds: string[];
  status: 'CONFIRMED';
}

export interface MovieCreatedPayload {
  movieId: string;
  title: string;
  genre: string;
  description: string;
  duration: number;
  posterUrl?: string;
}

export interface BookingCancelledPayload {
  bookingId: string;
  reason: string;
  status: 'CANCELLED';
}

// Type helper for Debezium event format
export interface DebeziumOutboxEvent {
  id: string;
  eventType: string;
  aggregateId: string;
  aggregateType: string;
  payload: any;
  timestamp?: string;
}
