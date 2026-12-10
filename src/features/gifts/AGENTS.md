# src/features/gifts
- A gift send carries `quantity` (1–99): `_expected_price` stays the unit price, `gift_send` debits price × quantity in one row; posts send through `PostGiftSheet` (target `post`), and creator totals split by `target_kind` in `gift_revenue_summary` — why: one atomic path for every origin, no client-side loops.
- Each gift has `rarity` and `scene` columns (admin-editable); `giftSceneConfig` in `gifts-rules.ts` derives duration/size from rarity and tint from slug, `GiftScene` plays it (full screen in LIVE, looped in `GiftPreview`) — why: one animation engine for every surface, no per-gift components.
- Catalogue additions ship as a data file (`catalogue-extension.json`) with a price test per gift; prices come only from the founder's documents — why: no invented prices.
