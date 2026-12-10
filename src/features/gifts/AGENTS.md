# src/features/gifts
- A gift send carries `quantity` (1–99): `_expected_price` stays the unit price, `gift_send` debits price × quantity in one row; posts send through `PostGiftSheet` (target `post`), and creator totals split by `target_kind` in `gift_revenue_summary` — why: one atomic path for every origin, no client-side loops.
