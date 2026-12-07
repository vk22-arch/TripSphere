# TripSphere Pricing & Search Service (Assessments 05 & 06)

## Bounded Responsibility
- **Pricing Engine (`/v1/pricing/quote`, `/v1/pricing/cancellation-fee`)**: Deterministic `Decimal` (`ROUND_HALF_UP`) calculation of seasonal multipliers, weekend surcharges, occupancy surcharges, non-stacking length-of-stay/promo discounts, taxes, and policy-based cancellation fees.
- **Search & Recommendation (`/v1/search/rank`)**: Filters candidate properties by availability, city, price cap, star rating, and amenities; ranks using documented weights (`rating: 0.45`, `price: 0.30`, `availability: 0.15`, `perks: 0.10`) and returns city-level destination analytics.

## Running Locally
```bash
cd services/pricing-search
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
pytest -v
python benchmark.py
```
