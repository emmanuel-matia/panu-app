import type { DataMode } from './prefs';
export type LiveLayout = 'auto' | 'grid' | 'focus';
export function liveGrid(count: number, mode: LiveLayout) {
  const columns = count <= 1 ? 1 : count <= 4 ? 2 : 3;
  return { columns, rows: Math.ceil(Math.max(1, count) / columns), focus: mode === 'focus' || (mode === 'auto' && count > 4) };
}
export function liveNetwork(mode: DataMode) {
  return mode === 'max' ? { video: false, bitrate: 150_000, fps: 10 } : mode === 'balanced' ? { video: true, bitrate: 450_000, fps: 15 } : { video: true, bitrate: 2_000_000, fps: 30 };
}
export function acceptedHeartEvent(message: { t: string; total?: unknown; quantity?: unknown }, from: string | undefined): message is { t: 'hearts'; total: number; quantity: number } {
  return from === undefined && message.t === 'hearts' && typeof message.total === 'number' && Number.isSafeInteger(message.total) && message.total >= 0 && typeof message.quantity === 'number' && Number.isInteger(message.quantity) && message.quantity >= 1 && message.quantity <= 50;
}