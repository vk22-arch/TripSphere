from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Literal, Optional
from pydantic import BaseModel, Field, model_validator


class PricingQuoteRequest(BaseModel):
    base_price_cents: int = Field(..., gt=0, description="Base nightly rate in integer cents")
    currency: str = Field(default="USD", min_length=3, max_length=3)
    check_in: date
    check_out: date
    units: int = Field(default=1, ge=1, le=20)
    guests: int = Field(default=1, ge=1, le=20)
    max_guests_per_unit: int = Field(default=2, ge=1, le=12)
    seasonal_multiplier: Decimal = Field(default=Decimal("1.000"), gt=Decimal("0"))
    promo_code: Optional[str] = Field(default=None, max_length=32)
    tax_rate_percent: Decimal = Field(default=Decimal("12.00"), ge=Decimal("0"), le=Decimal("40"))

    @model_validator(mode="after")
    def validate_dates_and_capacity(self) -> "PricingQuoteRequest":
        if self.check_out <= self.check_in:
            raise ValueError("check_out must be strictly after check_in")
        if self.guests > self.units * self.max_guests_per_unit:
            raise ValueError("guests exceed total room capacity")
        return self


class NightlyBreakdown(BaseModel):
    stay_date: date
    base_cents: int
    season_label: str
    seasonal_rate_cents: int
    occupancy_surcharge_cents: int
    nightly_total_cents: int


class PricingQuoteResponse(BaseModel):
    currency: str
    nights: int
    units: int
    nightly_breakdown: list[NightlyBreakdown]
    subtotal_cents: int
    discount_cents: int
    discount_reason: Optional[str] = None
    tax_cents: int
    total_cents: int


class CancellationFeeRequest(BaseModel):
    total_cents: int = Field(..., ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    policy: Literal["flexible", "moderate", "strict"]
    free_cancel_hours_before: int = Field(default=24, ge=0)
    cancel_fee_percent: Decimal = Field(default=Decimal("0.00"), ge=Decimal("0"), le=Decimal("100"))
    check_in_utc: datetime
    cancelled_at_utc: datetime


class CancellationFeeResponse(BaseModel):
    currency: str
    hours_before_check_in: float
    free_cancellation: bool
    fee_cents: int
    refund_cents: int
    policy_applied: str


class PropertyCandidate(BaseModel):
    property_id: str
    name: str
    city: str
    country: str
    star_rating: float = Field(..., ge=1.0, le=5.0)
    min_nightly_cents: int = Field(..., gt=0)
    available_units: int = Field(..., ge=0)
    breakfast_included: bool = False
    flexible_cancellation: bool = False
    amenities: list[str] = Field(default_factory=list)


class SearchRankRequest(BaseModel):
    query: Optional[str] = None
    city: Optional[str] = None
    max_price_cents: Optional[int] = Field(default=None, gt=0)
    min_star_rating: Optional[float] = Field(default=None, ge=1.0, le=5.0)
    required_amenities: list[str] = Field(default_factory=list)
    only_available: bool = True
    sort_by: Literal["recommended", "price_asc", "price_desc", "rating_desc"] = "recommended"
    candidates: list[PropertyCandidate]


class RankedProperty(PropertyCandidate):
    relevance_score: float
    rank_explanation: dict[str, float]


class SearchRankResponse(BaseModel):
    total_matched: int
    results: list[RankedProperty]
    ranking_assumptions: dict[str, str]
    destination_analytics: dict[str, object]
