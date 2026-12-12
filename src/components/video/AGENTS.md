# Video player and feed
- Every video post renders through `VideoPostCard` as `.immersive-video`: the frame height is `100dvh − --shell-top − --shell-bottom`, both measured from the real header and bottom nav by `VideoPostList` — why: the player must fill the space between them on any screen, never a fixed offset.
- Fill is decided by `videoFit` (`feed-rules.ts`): portrait and LIVE replays cover, landscape/square are shown whole on `--color-media-backdrop` — why: no distortion, no coloured voids.
- Lists load page by page (`list_posts` `_offset` / `_limit` / `_kind`); `/p/$postId` continues with `listVideoFeed`, which interleaves following, trending and recent videos via `mixFeedLists` and never repeats an id — why: a viewer must never be stuck on one video or capped at the latest 30 posts.
- A replay's cover is a frame of the recording (`LiveReplayPanel`), never the live share card — why: that landscape "EN DIRECT" card made replays look tiny and still live.
- Data mode is the member's choice only (`effectiveDataMode`): network, phone data saver and device never switch it — why: founder decision; economy mode means no autoplay and no preload, since only one video quality exists.
- Follow wording is "Suivre" / "Suivi"; "S'abonner" is reserved for paid subscriptions.
