from __future__ import annotations

import os
import time
import uuid
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse

from app.models import (
    CancellationFeeRequest,
    CancellationFeeResponse,
    PricingQuoteRequest,
    PricingQuoteResponse,
    SearchRankRequest,
    SearchRankResponse,
)
from app.pricing import compute_cancellation_fee, compute_quote
from app.search import filter_and_rank_properties

app = FastAPI(
    title="TripSphere Pricing & Search Service",
    version="1.0.0",
    description="Domain-bounded FastAPI service for deterministic pricing, cancellation fees, search ranking, and destination analytics.",
)

INTERNAL_TOKEN = os.getenv("INTERNAL_SERVICE_TOKEN", "")


def verify_internal_token(x_internal_token: str | None) -> None:
    if INTERNAL_TOKEN and x_internal_token != INTERNAL_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid internal service token")


@app.middleware("http")
async def request_context_middleware(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    start = time.perf_counter()
    response = await call_next(request)
    duration_ms = round((time.perf_counter() - start) * 1000, 2)
    response.headers["x-request-id"] = request_id
    response.headers["x-response-time-ms"] = str(duration_ms)
    return response


@app.exception_handler(ValueError)
async def value_error_handler(_request: Request, exc: ValueError):
    return JSONResponse(status_code=400, content={"error": "VALIDATION_ERROR", "message": str(exc)})


@app.get("/health")
def health():
    return {"status": "ok", "service": "pricing-search"}


@app.get("/ready")
def ready():
    return {"status": "ready", "service": "pricing-search"}


@app.post("/v1/pricing/quote", response_model=PricingQuoteResponse)
def pricing_quote(
    payload: PricingQuoteRequest,
    x_internal_token: str | None = Header(default=None),
):
    verify_internal_token(x_internal_token)
    result = compute_quote(
        base_price_cents=payload.base_price_cents,
        currency=payload.currency,
        check_in=payload.check_in,
        check_out=payload.check_out,
        units=payload.units,
        guests=payload.guests,
        seasonal_multiplier=payload.seasonal_multiplier,
        promo_code=payload.promo_code,
        tax_rate_percent=payload.tax_rate_percent,
    )
    return PricingQuoteResponse(**result)


@app.post("/v1/pricing/cancellation-fee", response_model=CancellationFeeResponse)
def cancellation_fee(
    payload: CancellationFeeRequest,
    x_internal_token: str | None = Header(default=None),
):
    verify_internal_token(x_internal_token)
    result = compute_cancellation_fee(
        total_cents=payload.total_cents,
        currency=payload.currency,
        policy=payload.policy,
        free_cancel_hours_before=payload.free_cancel_hours_before,
        cancel_fee_percent=payload.cancel_fee_percent,
        check_in_utc=payload.check_in_utc,
        cancelled_at_utc=payload.cancelled_at_utc,
    )
    return CancellationFeeResponse(**result)


@app.post("/v1/search/rank", response_model=SearchRankResponse)
def search_rank(
    payload: SearchRankRequest,
    x_internal_token: str | None = Header(default=None),
):
    verify_internal_token(x_internal_token)
    result = filter_and_rank_properties(
        candidates=[c.model_dump() for c in payload.candidates],
        query=payload.query,
        city=payload.city,
        max_price_cents=payload.max_price_cents,
        min_star_rating=payload.min_star_rating,
        required_amenities=payload.required_amenities,
        only_available=payload.only_available,
        sort_by=payload.sort_by,
    )
    return SearchRankResponse(**result)
