import { describe, it, expect } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { verifyWebhookSignature } from '../src/services/integrations';

describe('Booking Security & Auth Controls (Assessment 04)', () => {
  const app = createApp();

  it('returns /health without exposing internal secrets', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', service: 'booking-api' });
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('rejects unauthenticated access to protected reservation endpoints', async () => {
    const res = await request(app).get('/api/v1/reservations');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.body.stack).toBeUndefined();
  });

  it('enforces RBAC on staff-only failed-jobs endpoint', async () => {
    const travelerToken = jwt.sign(
      { sub: '11111111-1111-1111-1111-111111111111', email: 't@tripsphere.dev', role: 'traveler' },
      env.jwtAccessSecret,
      { expiresIn: '5m' }
    );
    const res = await request(app)
      .get('/api/v1/admin/failed-jobs')
      .set('Authorization', `Bearer ${travelerToken}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('verifies HMAC-SHA256 payment webhook signatures safely', () => {
    const payload = JSON.stringify({ providerPaymentId: 'pay_123', status: 'succeeded' });
    const validSig = crypto
      .createHmac('sha256', env.paymentWebhookSecret)
      .update(payload)
      .digest('hex');

    expect(verifyWebhookSignature(payload, validSig)).toBe(true);
    expect(verifyWebhookSignature(payload, 'invalid_signature')).toBe(false);
    expect(verifyWebhookSignature(payload, undefined)).toBe(false);
  });

  it('rejects invalid webhook signatures at HTTP boundary', async () => {
    const res = await request(app)
      .post('/api/v1/payments/webhook')
      .set('x-webhook-signature', 'bad_sig')
      .send({ providerPaymentId: 'pay_123', status: 'succeeded' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_WEBHOOK_SIGNATURE');
  });
});
