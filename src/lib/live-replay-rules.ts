/** Rules for the automatic LIVE replay ("Rediffusion LIVE"). The `videos` bucket accepts files up to this size. */
export const LIVE_REPLAY_MAX_BYTES = 200 * 1024 * 1024;
/** Recording stops this far below the limit so the last chunk still fits. */
export const LIVE_REPLAY_MARGIN_BYTES = 2 * 1024 * 1024;
export const LIVE_REPLAY_VIDEO_BPS = 900_000;
export const LIVE_REPLAY_AUDIO_BPS = 64_000;
/** Internal post category that marks a replay; the feed shows it as "Rediffusion LIVE". */
export const LIVE_REPLAY_CATEGORY = 'Replay LIVE';
export const LIVE_REPLAY_BADGE = 'Rediffusion LIVE';

export const isLiveReplay = (category: string | null | undefined) => category === LIVE_REPLAY_CATEGORY;
/** True once the recording must stop to stay under the storage limit. */
export const replayFull = (bytes: number) => bytes >= LIVE_REPLAY_MAX_BYTES - LIVE_REPLAY_MARGIN_BYTES;
/** Whole minutes a replay can hold at the recording bitrate. */
export const replayMaxMinutes = () => Math.floor(((LIVE_REPLAY_MAX_BYTES - LIVE_REPLAY_MARGIN_BYTES) * 8) / (LIVE_REPLAY_VIDEO_BPS + LIVE_REPLAY_AUDIO_BPS) / 60);
/** Title of the replay post: the live title, else a plain label (≤100 characters). */
export const replayTitle = (title: string) => (title.trim() || 'Rediffusion du direct').slice(0, 100);
