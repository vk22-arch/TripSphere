import dotenv from 'dotenv';

dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.API_PORT || 4000),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://tripsphere_app:change_me_postgres_password@localhost:5432/tripsphere',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || 'dev_only_access_secret_replace_in_production_32c',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || 'dev_only_refresh_secret_replace_in_production_32c',
  jwtAccessTtl: process.env.JWT_ACCESS_TTL || '15m',
  jwtRefreshTtlDays: 7,
  bookingRefHmacSecret:
    process.env.BOOKING_REF_HMAC_SECRET || 'dev_only_booking_ref_hmac_secret',
  pythonServiceUrl: process.env.PYTHON_SERVICE_URL || 'http://localhost:8000',
  internalServiceToken: process.env.INTERNAL_SERVICE_TOKEN || '',
  paymentWebhookSecret:
    process.env.PAYMENT_WEBHOOK_SECRET || 'dev_only_webhook_hmac_secret',
  holdTtlMinutes: Number(process.env.HOLD_TTL_MINUTES || 15),
};
