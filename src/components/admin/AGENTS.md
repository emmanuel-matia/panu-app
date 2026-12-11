# Admin components

- AI moderation: DB triggers enqueue public content in `moderation_queue`; `moderation.server.ts` (hourly cron route + staff button) scores it with the OpenAI moderation endpoint and only raises `moderation_flags` for human review via `admin_*_moderation_flag*` RPCs; thresholds in `moderation-rules.ts`; private messages are never queued — why: AI never removes content or changes roles/balances, and provider failures must never block publishing.
