from datetime import date, datetime, timezone
from decimal import Decimal
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_and_ready():
    assert client.get("/health").status_code == 200
    assert client.get("/ready").status_code == 200


def test_pricing_quote_success_with_promo():
    resp = client.post(
        "/v1/pricing/quote",
        json={
            "base_price_cents": 20000,
            "currency": "USD",
            "check_in": "2026-07-10",
            "check_out": "2026-07-12",
            "units": 1,
            "guests": 2,
            "max_guests_per_unit": 2,
            "seasonal_multiplier": "1.000",
            "promo_code": "WELCOME10",
            "tax_rate_percent": "12.00",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["nights"] == 2
    assert data["discount_cents"] > 0
    assert data["total_cents"] == data["subtotal_cents"] - data["discount_cents"] + data["tax_cents"]


def test_pricing_quote_invalid_dates():
    resp = client.post(
        "/v1/pricing/quote",
        json={
            "base_price_cents": 20000,
            "check_in": "2026-07-12",
            "check_out": "2026-07-10",
            "units": 1,
            "guests": 1,
        },
    )
    assert resp.status_code == 422


def test_cancellation_fee_boundary():
    resp = client.post(
        "/v1/pricing/cancellation-fee",
        json={
            "total_cents": 50000,
            "policy": "flexible",
            "free_cancel_hours_before": 24,
            "cancel_fee_percent": "50.00",
            "check_in_utc": "2026-08-01T15:00:00Z",
            "cancelled_at_utc": "2026-07-31T15:00:00Z",
        },
    )
    assert resp.status_code == 200
    assert resp.json()["free_cancellation"] is True
    assert resp.json()["refund_cents"] == 50000


def test_search_rank_and_analytics():
    resp = client.post(
        "/v1/search/rank",
        json={
            "city": "Kyoto",
            "only_available": True,
            "candidates": [
                {
                    "property_id": "p1",
                    "name": "Grand Meridian Kyoto",
                    "city": "Kyoto",
                    "country": "Japan",
                    "star_rating": 4.9,
                    "min_nightly_cents": 24000,
                    "available_units": 5,
                    "breakfast_included": True,
                    "flexible_cancellation": True,
                    "amenities": ["WiFi", "Onsen Spa"],
                },
                {
                    "property_id": "p2",
                    "name": "Sold Out Inn",
                    "city": "Kyoto",
                    "country": "Japan",
                    "star_rating": 4.5,
                    "min_nightly_cents": 15000,
                    "available_units": 0,
                    "amenities": ["WiFi"],
                },
            ],
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_matched"] == 1
    assert body["results"][0]["property_id"] == "p1"
    assert "Kyoto" in body["destination_analytics"]
