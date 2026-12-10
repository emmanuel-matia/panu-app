import { useCallback, useEffect, useRef, useState } from 'react';
import { isServerArrivalBroadcast } from '@/lib/live-rules';
import type { RoomMessage } from './useLiveRoom';

export type LiveArrival = { id: string; name: string };
const SHOWN_MS = 7000;

/** Arrival alerts broadcast by the server to the whole room; the same list feeds host and spectators. */
export function useLiveArrivals(selfId?: string) {
  const [arrivals, setArrivals] = useState<LiveArrival[]>([]);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => { const pending = timers.current; return () => { for (const t of pending) clearTimeout(t); pending.clear(); }; }, []);
  const receive = useCallback((m: RoomMessage, from: string | undefined) => {
    if (!isServerArrivalBroadcast(m, from) || m.key === selfId) return;
    const item = { id: `${m.key}-${Date.now()}`, name: m.name };
    setArrivals(l => [...l.filter(x => !x.id.startsWith(m.key)).slice(-3), item]);
    const timer = setTimeout(() => { timers.current.delete(timer); setArrivals(l => l.filter(x => x.id !== item.id)); }, SHOWN_MS);
    timers.current.add(timer);
  }, [selfId]);
  return { arrivals, receive };
}
