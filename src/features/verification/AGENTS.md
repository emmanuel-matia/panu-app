# Panu Verified, detected territory, monetization countries
- Verified = `is_verified()` (founder, or an approved `verification_requests` row); never a profile column a member can write. Public badge lookups go through `verified_badges(ids)`.
- Requests move only through `verification_submit` / `verification_cancel` (owner) and founder-only step-up `verification_admin_decide` (audited). Plan prices live in `verification_tiers`; wording in `verification-rules.ts`.
- Identity files live in the private `identity-documents` bucket under `<user_id>/`, are signed only for the founder while a request is pending, and are deleted by the server on any decision or withdrawal — why: founder's biometric rule (consent, no public selfie, deletion, no face-recognition provider).
- No payment is taken for a plan: never mark a plan paid or auto-renewing until a real payment system exists.
- Detected territory columns on `profiles` (`country_code`, `country_name`, `dial_code`, `timezone`, `detected_network`, `last_ip_region`) are written only with the service role in `recordTerritory`; trigger `profiles_guard_territory` discards member writes. The IP address itself is never stored.
- Eligible countries are `monetization_countries` rows toggled by the founder (`monetization_country_set`); `payout_eligibility` reads them. Country data comes from `src/lib/countries.ts`.
- `profiles_guard_birth_date` locks a member's birth date once a certification or payout request exists — why: the payout age rule reads it.
