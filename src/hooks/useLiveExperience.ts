import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { liveExperience, sendLiveHearts, setLiveLayout } from '@/lib/live-experience.functions';
import { acceptedHeartEvent, type LiveLayout } from '@/lib/live-experience-rules';
import type { RoomMessage } from './useLiveRoom';
export function useLiveExperience(streamId: string | null) {
  const qc = useQueryClient(); const read = useServerFn(liveExperience), send = useServerFn(sendLiveHearts), layout = useServerFn(setLiveLayout);
  const query = useQuery({ queryKey: ['live-experience', streamId], enabled: Boolean(streamId), queryFn: () => streamId ? read({ data: { streamId } }) : Promise.resolve(null), refetchInterval: 5000 });
  /** Le total annoncé par le serveur est affiché tel quel : aucun rechargement par lot de J'aime. */
  const setTotal = useCallback((total: number) => { qc.setQueryData<Awaited<ReturnType<typeof read>>>(['live-experience', streamId], old => old ? { ...old, hearts: Math.max(old.hearts, total) } : old); }, [qc, streamId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [hearts, setHearts] = useState<{ id: string; x: number; y: number }[]>([]);
  const [error, setError] = useState(''); const pending = useRef(0), inFlight = useRef(false);
  const retry = useRef<{ requestId: string; quantity: number } | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const animate = useCallback((quantity: number, x = 88, y = 72) => {
    const items = Array.from({ length: Math.min(quantity, 12) }, () => ({ id: crypto.randomUUID(), x: Math.max(5, Math.min(95, x + Math.random() * 12 - 6)), y }));
    setHearts(current => [...current, ...items].slice(-40));
    const timer = setTimeout(() => { timers.current.delete(timer); setHearts(current => current.filter(h => !items.some(i => i.id === h.id))); }, 2600);
    timers.current.add(timer);
  }, []);
  const receive = useCallback((m: RoomMessage, from: string | undefined) => {
    if (from !== undefined || !streamId) return;
    if (acceptedHeartEvent(m, from)) { animate(m.quantity); setTotal(m.total); }
    if (m.t === 'live-update') { void qc.invalidateQueries({ queryKey: ['live-experience', streamId] }); void qc.invalidateQueries({ queryKey: ['live', streamId] }); }
    if (m.t === 'live-update' || m.t === 'live-comment') void qc.invalidateQueries({ queryKey: ['live-comments', streamId] });
  }, [streamId, animate, qc, setTotal]);
  useEffect(() => {
    pending.current = 0; retry.current = null;
    if (!streamId) return;
    const timer = setInterval(async () => {
      if (inFlight.current || (!pending.current && !retry.current)) return;
      const batch = retry.current ?? { requestId: crypto.randomUUID(), quantity: Math.min(50, pending.current) };
      if (!retry.current) pending.current -= batch.quantity;
      retry.current = batch; inFlight.current = true;
      try { const sent = await send({ data: { streamId, ...batch } }); retry.current = null; setError(''); setTotal(sent.total); }
      catch (e) { setError(e instanceof Error ? e.message : 'Réactions non enregistrées.'); }
      finally { inFlight.current = false; }
    }, 2200);
    return () => clearInterval(timer);
  }, [streamId, send]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);
  async function changeLayout(mode: LiveLayout, focusId: string | null = null) { if (!streamId) return; try { await layout({ data: { streamId, layout: mode, focusId } }); await query.refetch(); } catch (e) { setError(e instanceof Error ? e.message : 'Disposition impossible.'); } }
  function tap(x = 88, y = 72) { pending.current = Math.min(50, pending.current + 1); animate(1, x, y); }
  return { data: query.data, hearts, receive, tap, changeLayout, error };
}