import unittest
from datetime import date, datetime, timezone
from decimal import Decimal

from app.pricing import compute_cancellation_fee, compute_quote
from app.search import filter_and_rank_properties


class TestPricingAndSearchStdlib(unittest.TestCase):
    def test_quote_precision_and_promo(self):
        quote = compute_quote(
            base_price_cents=24000,
            currency="USD",
            check_in=date(2026, 7, 10),
            check_out=date(2026, 7, 12),
            units=1,
            guests=2,
            seasonal_multiplier=Decimal("1.000"),
            promo_code="WELCOME10",
            tax_rate_percent=Decimal("12.00"),
        )
        self.assertEqual(quote["nights"], 2)
        self.assertEqual(
            quote["total_cents"],
            quote["subtotal_cents"] - quote["discount_cents"] + quote["tax_cents"],
        )

    def test_quote_invalid_promo_raises(self):
        with self.assertRaises(ValueError):
            compute_quote(
                base_price_cents=20000,
                currency="USD",
                check_in=date(2026, 7, 10),
                check_out=date(2026, 7, 11),
                units=1,
                guests=1,
                seasonal_multiplier=Decimal("1.000"),
                promo_code="BADCODE",
                tax_rate_percent=Decimal("12.00"),
            )

    def test_cancellation_fee_strict_and_flexible(self):
        strict = compute_cancellation_fee(
            total_cents=40000,
            currency="USD",
            policy="strict",
            free_cancel_hours_before=0,
            cancel_fee_percent=Decimal("100.00"),
            check_in_utc=datetime(2026, 8, 10, 15, 0, tzinfo=timezone.utc),
            cancelled_at_utc=datetime(2026, 8, 1, 15, 0, tzinfo=timezone.utc),
        )
        self.assertFalse(strict["free_cancellation"])
        self.assertEqual(strict["refund_cents"], 0)

        flex = compute_cancellation_fee(
            total_cents=40000,
            currency="USD",
            policy="flexible",
            free_cancel_hours_before=24,
            cancel_fee_percent=Decimal("0.00"),
            check_in_utc=datetime(2026, 8, 10, 15, 0, tzinfo=timezone.utc),
            cancelled_at_utc=datetime(2026, 8, 9, 14, 0, tzinfo=timezone.utc),
        )
        self.assertTrue(flex["free_cancellation"])
        self.assertEqual(flex["refund_cents"], 40000)

    def test_search_ranking_filters_and_analytics(self):
        res = filter_and_rank_properties(
            candidates=[
                {
                    "property_id": "1",
                    "name": "Kyoto Grand",
                    "city": "Kyoto",
                    "country": "Japan",
                    "star_rating": 4.9,
                    "min_nightly_cents": 24000,
                    "available_units": 4,
                    "breakfast_included": True,
                    "flexible_cancellation": True,
                    "amenities": ["WiFi", "Spa"],
                },
                {
                    "property_id": "2",
                    "name": "Kyoto Budget",
                    "city": "Kyoto",
                    "country": "Japan",
                    "star_rating": 4.0,
                    "min_nightly_cents": 12000,
                    "available_units": 0,
                    "breakfast_included": False,
                    "flexible_cancellation": False,
                    "amenities": ["WiFi"],
                },
            ],
            city="Kyoto",
            only_available=True,
        )
        self.assertEqual(res["total_matched"], 1)
        self.assertEqual(res["results"][0]["property_id"], "1")
        self.assertEqual(res["destination_analytics"]["Kyoto"]["property_count"], 1)


if __name__ == "__main__":
    unittest.main()
