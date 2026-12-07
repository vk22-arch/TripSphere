from __future__ import annotations

from collections import defaultdict
from typing import Any


RANKING_ASSUMPTIONS = {
    "rating_weight": "0.45 - Higher guest/star ratings strongly correlate with booking conversion.",
    "price_competitiveness_weight": "0.30 - Lower nightly rate relative to the result set max improves score.",
    "availability_confidence_weight": "0.15 - Properties with >= 3 units available rank higher to reduce sell-out risk.",
    "flexibility_and_perk_weight": "0.10 - Free cancellation (+0.06) and breakfast included (+0.04) boost score.",
}


def filter_and_rank_properties(
    *,
    candidates: list[dict[str, Any]],
    query: str | None = None,
    city: str | None = None,
    max_price_cents: int | None = None,
    min_star_rating: float | None = None,
    required_amenities: list[str] | None = None,
    only_available: bool = True,
    sort_by: str = "recommended",
) -> dict[str, Any]:
    required_set = {a.strip().lower() for a in (required_amenities or []) if a.strip()}
    q_norm = query.strip().lower() if query else None
    city_norm = city.strip().lower() if city else None

    filtered: list[dict[str, Any]] = []
    for item in candidates:
        if only_available and item["available_units"] <= 0:
            continue
        if city_norm and city_norm not in item["city"].lower():
            continue
        if q_norm and (
            q_norm not in item["name"].lower()
            and q_norm not in item["city"].lower()
            and q_norm not in item["country"].lower()
        ):
            continue
        if max_price_cents is not None and item["min_nightly_cents"] > max_price_cents:
            continue
        if min_star_rating is not None and item["star_rating"] < min_star_rating:
            continue
        item_amenities = {a.lower() for a in item.get("amenities", [])}
        if required_set and not required_set.issubset(item_amenities):
            continue
        filtered.append(item)

    max_observed_price = max((c["min_nightly_cents"] for c in filtered), default=1)
    ranked: list[dict[str, Any]] = []

    for item in filtered:
        rating_score = (item["star_rating"] / 5.0) * 0.45
        price_ratio = 1.0 - (item["min_nightly_cents"] / max_observed_price) if max_observed_price > 0 else 0.0
        price_score = max(0.0, price_ratio) * 0.30
        avail_score = (min(item["available_units"], 3) / 3.0) * 0.15
        perk_score = (0.06 if item.get("flexible_cancellation") else 0.0) + (
            0.04 if item.get("breakfast_included") else 0.0
        )
        total_score = round(rating_score + price_score + avail_score + perk_score, 4)

        ranked.append(
            {
                **item,
                "relevance_score": total_score,
                "rank_explanation": {
                    "rating_score": round(rating_score, 4),
                    "price_score": round(price_score, 4),
                    "availability_score": round(avail_score, 4),
                    "perk_score": round(perk_score, 4),
                },
            }
        )

    if sort_by == "price_asc":
        ranked.sort(key=lambda x: x["min_nightly_cents"])
    elif sort_by == "price_desc":
        ranked.sort(key=lambda x: x["min_nightly_cents"], reverse=True)
    elif sort_by == "rating_desc":
        ranked.sort(key=lambda x: x["star_rating"], reverse=True)
    else:
        ranked.sort(key=lambda x: x["relevance_score"], reverse=True)

    # Destination analytics
    by_city: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in filtered:
        by_city[item["city"]].append(item)

    destination_analytics = {
        c: {
            "property_count": len(items),
            "avg_nightly_cents": round(sum(i["min_nightly_cents"] for i in items) / len(items)),
            "total_available_units": sum(i["available_units"] for i in items),
            "avg_star_rating": round(sum(i["star_rating"] for i in items) / len(items), 2),
        }
        for c, items in by_city.items()
    }

    return {
        "total_matched": len(ranked),
        "results": ranked,
        "ranking_assumptions": RANKING_ASSUMPTIONS,
        "destination_analytics": destination_analytics,
    }
