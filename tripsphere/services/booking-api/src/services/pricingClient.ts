import { env } from '../config/env';

export interface QuoteInput {
  base_price_cents: number;
  currency: string;
  check_in: string;
  check_out: string;
  units: number;
  guests: number;
  max_guests_per_unit: number;
  seasonal_multiplier: string;
  promo_code?: string | null;
  tax_rate_percent?: string;
}

export interface QuoteOutput {
  currency: string;
  nights: number;
  units: number;
  subtotal_cents: number;
  discount_cents: number;
  discount_reason?: string | null;
  tax_cents: number;
  total_cents: number;
  nightly_breakdown?: Array<Record<string, unknown>>;
}

async function fetchWithTimeoutRetry(
  url: string,
  options: RequestInit,
  retries = 1,
  timeoutMs = 3000
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

export async function getPricingQuote(input: QuoteInput): Promise<QuoteOutput> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (env.internalServiceToken) {
      headers['x-internal-token'] = env.internalServiceToken;
    }
    const resp = await fetchWithTimeoutRetry(`${env.pythonServiceUrl}/v1/pricing/quote`, {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    if (resp.ok) {
      return (await resp.json()) as QuoteOutput;
    }
  } catch {
    // Graceful fallback if pricing service is temporarily unavailable
  }

  const checkInDate = new Date(input.check_in);
  const checkOutDate = new Date(input.check_out);
  const nights = Math.max(
    1,
    Math.round((checkOutDate.getTime() - checkInDate.getTime()) / (1000 * 60 * 60 * 24))
  );
  const multiplier = Number(input.seasonal_multiplier || 1);
  const subtotal_cents = Math.round(input.base_price_cents * multiplier * nights * input.units);
  const tax_cents = Math.round(subtotal_cents * 0.12);
  return {
    currency: input.currency,
    nights,
    units: input.units,
    subtotal_cents,
    discount_cents: 0,
    discount_reason: null,
    tax_cents,
    total_cents: subtotal_cents + tax_cents,
  };
}

export async function getCancellationFee(input: {
  total_cents: number;
  currency: string;
  policy: 'flexible' | 'moderate' | 'strict';
  free_cancel_hours_before: number;
  cancel_fee_percent: string;
  check_in_utc: string;
  cancelled_at_utc: string;
}): Promise<{ free_cancellation: boolean; fee_cents: number; refund_cents: number }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (env.internalServiceToken) {
      headers['x-internal-token'] = env.internalServiceToken;
    }
    const resp = await fetchWithTimeoutRetry(
      `${env.pythonServiceUrl}/v1/pricing/cancellation-fee`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
      }
    );
    if (resp.ok) {
      return (await resp.json()) as {
        free_cancellation: boolean;
        fee_cents: number;
        refund_cents: number;
      };
    }
  } catch {
    // Fallback below
  }

  const hoursBefore =
    (new Date(input.check_in_utc).getTime() - new Date(input.cancelled_at_utc).getTime()) /
    (1000 * 60 * 60);
  if (input.policy !== 'strict' && hoursBefore >= input.free_cancel_hours_before) {
    return { free_cancellation: true, fee_cents: 0, refund_cents: input.total_cents };
  }
  const pct = input.policy === 'strict' ? 100 : Number(input.cancel_fee_percent || 50);
  const fee_cents = Math.round((input.total_cents * pct) / 100);
  return {
    free_cancellation: fee_cents === 0,
    fee_cents,
    refund_cents: Math.max(0, input.total_cents - fee_cents),
  };
}
