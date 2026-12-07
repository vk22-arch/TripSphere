import { describe, it, expect } from 'vitest';
import { formatMoney } from '../../src/lib/api';

describe('TripSphere Frontend Utilities', () => {
  it('formats integer cents into USD currency strings accurately', () => {
    expect(formatMoney(24000, 'USD')).toBe('$240.00');
    expect(formatMoney(0, 'USD')).toBe('$0.00');
  });
});
