import crypto from 'crypto';
import { env } from '../config/env';

export interface SandboxPaymentResult {
  providerPaymentId: string;
  status: 'succeeded' | 'failed';
  failureReason?: string;
}

/**
 * Sandbox payment gateway with deterministic failure simulation
 * (e.g., cardToken === 'tok_fail' triggers payment_failed).
 */
export async function processSandboxPayment(params: {
  amountCents: number;
  currency: string;
  cardToken: string;
  idempotencyKey: string;
}): Promise<SandboxPaymentResult> {
  if (params.cardToken === 'tok_fail' || params.amountCents <= 0) {
    return {
      providerPaymentId: `pay_fail_${crypto.randomBytes(6).toString('hex')}`,
      status: 'failed',
      failureReason: 'Card declined by sandbox issuer',
    };
  }

  return {
    providerPaymentId: `pay_sbx_${crypto
      .createHash('sha256')
      .update(params.idempotencyKey)
      .digest('hex')
      .slice(0, 16)}`,
    status: 'succeeded',
  };
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined
): boolean {
  if (!signatureHeader) return false;
  const expected = crypto
    .createHmac('sha256', env.paymentWebhookSecret)
    .update(rawBody)
    .digest('hex');

  const sigBuf = Buffer.from(signatureHeader.replace(/^sha256=/, ''), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export async function sendSandboxEmail(params: {
  to: string;
  subject: string;
  template: string;
  data: Record<string, unknown>;
}): Promise<{ messageId: string; mode: string }> {
  const messageId = `msg_sbx_${crypto.randomBytes(6).toString('hex')}`;
  console.log(
    JSON.stringify({
      event: 'sandbox_email_dispatched',
      messageId,
      to: params.to,
      subject: params.subject,
      template: params.template,
    })
  );
  return { messageId, mode: 'sandbox' };
}

export function geocodeCitySandbox(city: string): {
  city: string;
  latitude: number;
  longitude: number;
  provider: string;
} {
  const catalog: Record<string, { latitude: number; longitude: number }> = {
    kyoto: { latitude: 35.0116, longitude: 135.7681 },
    lisbon: { latitude: 38.7223, longitude: -9.1393 },
    'new york': { latitude: 40.7128, longitude: -74.006 },
  };
  const match = catalog[city.trim().toLowerCase()] || { latitude: 0, longitude: 0 };
  return { city, ...match, provider: 'sandbox' };
}
