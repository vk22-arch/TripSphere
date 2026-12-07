import time
from datetime import date
from decimal import Decimal
from app.pricing import compute_quote
from app.search import filter_and_rank_properties

def run_benchmark():
    t0 = time.perf_counter()
    for _ in range(1000):
        compute_quote(
            base_price_cents=24000,
            currency="USD",
            check_in=date(2026, 7, 10),
            check_out=date(2026, 7, 17),
            units=2,
            guests=5,
            seasonal_multiplier=Decimal("1.050"),
            promo_code="SUMMER15",
            tax_rate_percent=Decimal("12.00"),
        )
    pricing_ms = (time.perf_counter() - t0) * 1000

    candidates = [
        {
            "property_id": f"prop-{i}",
            "name": f"Hotel {i}",
            "city": "Kyoto" if i % 2 == 0 else "Lisbon",
            "country": "Japan" if i % 2 == 0 else "Portugal",
            "star_rating": 3.5 + (i % 15) * 0.1,
            "min_nightly_cents": 12000 + (i * 500),
            "available_units": (i % 5) + 1,
            "breakfast_included": i % 2 == 0,
            "flexible_cancellation": i % 3 == 0,
            "amenities": ["WiFi", "Gym"],
        }
        for i in range(200)
    ]

    t1 = time.perf_counter()
    for _ in range(100):
        filter_and_rank_properties(candidates=candidates, sort_by="recommended")
    search_ms = (time.perf_counter() - t1) * 1000

    print(f"1,000 7-night pricing quotes: {pricing_ms:.2f} ms ({pricing_ms/1000:.4f} ms/quote)")
    print(f"100 search+rank runs (200 properties each): {search_ms:.2f} ms ({search_ms/100:.4f} ms/query)")

if __name__ == "__main__":
    run_benchmark()
