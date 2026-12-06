import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { registerPush } from '@/lib/push.functions';

export function PushBridge() {
  const { user, loading } = useAuth();
  const register = useServerFn(registerPush);
  const qc = useQueryClient();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const enabled = () => setRevision(r => r + 1);
    window.addEventListener('panu-push-enabled', enabled);
    return () => window.removeEventListener('panu-push-enabled', enabled);
  }, []);
  useEffect(() => {
    if (loading || window.top !== window.self) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    const opted = localStorage.getItem('panu-push-user');
    if (!opted) return;
    void (async () => {
      const push = await import('@/lib/push.browser');
      if (!user) { await push.clearPush(); return; }
      if (opted !== user.id) { await push.clearPush(); return; }
      const result = await push.enablePush(false);
      if (disposed || result.status !== 'registered') return;
      await register({ data: { token: result.token } });
      const unsubscribe = await push.listenForPush(() => { void qc.invalidateQueries({ queryKey: ['private-calls'] }); });
      if (disposed) unsubscribe(); else stop = unsubscribe;
    })().catch(() => { /* A failed refresh must not block calls. Alert button allows retry. */ });
    return () => { disposed = true; stop?.(); };
  }, [user?.id, loading, register, qc, revision]);
  return null;
}