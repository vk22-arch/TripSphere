from __future__ import annotations

from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Optional

PROMO_DISCOUNTS: dict[str, Decimal] = {
    "WELCOME10": Decimal("0.10"),
    "SUMMER15": Decimal("0.15"),
    "VIP20": Decimal("0.20"),
}

PEAK_MONTHS = {6, 7, 8, 12}
SHOULDER_MONTHS = {4, 5, 9, 10}


def round_cents(amount: Decimal) -> int:
    return int(amount.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def season_factor_for_date(stay_date: date) -> tuple[str, Decimal]:
    """Determine seasonal multiplier using explicit calendar rules."""
    if stay_date.month in PEAK_MONTHS:
        label = "peak"
        factor = Decimal("1.200")
    elif stay_date.month in SHOULDER_MONTHS:
        label = "shoulder"
        factor = Decimal("1.080")
    else:
        label = "off_peak"
        factor = Decimal("0.950")

    # Weekend surcharge (Friday/Saturday nights)
    if stay_date.weekday() in (4, 5):
        label = f"{label}_weekend"
        factor = factor * Decimal("1.100")

    return label, factor


def compute_quote(
    *,
    base_price_cents: int,
    currency: str,
    check_in: date,
    check_out: date,
    units: int,
    guests: int,
    seasonal_multiplier: Decimal,
    promo_code: Optional[str],
    tax_rate_percent: Decimal,
) -> dict:
    if check_out <= check_in:
        raise ValueError("check_out must be strictly after check_in")
    if base_price_cents <= 0:
        raise ValueError("base_price_cents must be positive")

    nights = (check_out - check_in).days
    extra_guests = max(0, guests - (units * 2))
    occupancy_surcharge_per_night = extra_guests * 2500  # $25.00 per extra guest/night

    breakdown = []
    subtotal_cents = 0

    for offset in range(nights):
        stay_date = check_in + timedelta(days=offset)
        season_label, date_factor = season_factor_for_date(stay_date)
        effective_factor = date_factor * seasonal_multiplier
        per_unit_cents = round_cents(Decimal(base_price_cents) * effective_factor)
        nightly_total_cents = (per_unit_cents * units) + occupancy_surcharge_per_night
        subtotal_cents += nightly_total_cents

        breakdown.append(
            {
                "stay_date": stay_date,
                "base_cents": base_price_cents,
                "season_label": season_label,
                "seasonal_rate_cents": per_unit_cents * units,
                "occupancy_surcharge_cents": occupancy_surcharge_per_night,
                "nightly_total_cents": nightly_total_cents,
            }
        )

    discount_cents = 0
    discount_reason: Optional[str] = None

    # Length-of-stay discount (5% for 5+ nights) or promo code (whichever is greater, non-stacking)
    los_rate = Decimal("0.05") if nights >= 5 else Decimal("0.00")
    promo_rate = Decimal("0.00")
    normalized_promo = promo_code.strip().upper() if promo_code else None
    if normalized_promo:
        if normalized_promo not in PROMO_DISCOUNTS:
            raise ValueError(f"Unsupported promo code: {normalized_promo}")
        promo_rate = PROMO_DISCOUNTS[normalized_promo]

    if promo_rate >= los_rate and promo_rate > 0:
        discount_cents = round_cents(Decimal(subtotal_cents) * promo_rate)
        discount_reason = f"Promo code {normalized_promo} ({int(promo_rate * 100)}%)"
    elif los_rate > 0:
        discount_cents = round_cents(Decimal(subtotal_cents) * los_rate)
        discount_reason = "Extended stay discount (5% for 5+ nights)"

    taxable_cents = max(0, subtotal_cents - discount_cents)
    tax_cents = round_cents(Decimal(taxable_cents) * (tax_rate_percent / Decimal("100")))
    total_cents = taxable_cents + tax_cents

    return {
        "currency": currency.upper(),
        "nights": nights,
        "units": units,
        "nightly_breakdown": breakdown,
        "subtotal_cents": subtotal_cents,
        "discount_cents": discount_cents,
        "discount_reason": discount_reason,
        "tax_cents": tax_cents,
        "total_cents": total_cents,
    }


def compute_cancellation_fee(
    *,
    total_cents: int,
    currency: str,
    policy: str,
    free_cancel_hours_before: int,
    cancel_fee_percent: Decimal,
    check_in_utc: datetime,
    cancelled_at_utc: datetime,
) -> dict:
    hours_before = (check_in_utc - cancelled_at_utc).total_seconds() / 3600.0

    if policy == "strict":
        fee_cents = total_cents if cancel_fee_percent >= Decimal("100") else round_cents(
            Decimal(total_cents) * (cancel_fee_percent / Decimal("100"))
        )
        free_cancellation = fee_cents == 0
    elif hours_before >= free_cancel_hours_before:
        fee_cents = 0
        free_cancellation = True
    else:
        effective_pct = cancel_fee_percent if cancel_fee_percent > 0 else Decimal("50.00")
        fee_cents = round_cents(Decimal(total_cents) * (effective_pct / Decimal("100")))
        free_cancellation = False

    fee_cents = min(total_cents, max(0, fee_cents))
    refund_cents = total_cents - fee_cents

    return {
        "currency": currency.upper(),
        "hours_before_check_in": round(hours_before, 2),
        "free_cancellation": free_cancellation,
        "fee_cents": fee_cents,
        "refund_cents": refund_cents,
        "policy_applied": policy,
    }
