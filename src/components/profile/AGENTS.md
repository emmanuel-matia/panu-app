# Profile components
- One screen for every account: `/profil` and `/@{$username}` both render `ProfileScreen` from `getPublicProfile`; owner-only parts (camera buttons, tools, create menu) hang on `isOwner` — why: the founder's mock-up is the single official profile, whatever the account type.
- Categories are catalogue ids from `src/lib/profile-categories.ts` (extend the lists there; ids derive from labels, renames go in `ALIASES`), four at most, first = primary. The custom category is the `personnalisee` marker plus `profiles.custom_category`; trigger `profiles_guard_categories` resets its status to pending on every member edit, and only `admin_review_custom_category` (staff permission `reports_review`, audited) approves — why: nothing unmoderated may appear on a public profile.
- Account type (`profiles.account_type`) and categories never grant monetization; that stays with the founder's per-creator source switches.
- Public profile shows the country only (`display_country`, else the detected `country_code`, hidden by the `show_location` pref), never city or position.
- "J'aime reçus" comes from `get_public_profile` (member and visitor likes on public, non-hidden posts, deduplicated); never count it in the browser.
- Profile and cover photos go through `ImageCropper` + `profile-media.ts`; the previous file is removed only after the profile row points to the new one.
- Tab logic lives in `profile-rules.ts` (`ProfileTabs`); saved posts come from `listSavedPosts` and are owner-only.
