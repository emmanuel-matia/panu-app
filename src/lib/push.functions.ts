import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export const registerPush = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ token: z.string().min(20).max(4096) }).parse(v))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc('register_communication_push', { _token: data.token });
    if (r.error) throw new Error(r.error.message);
  });

export const removePush = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ token: z.string().min(20).max(4096) }).parse(v))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc('remove_communication_push', { _token: data.token });
    if (r.error) throw new Error(r.error.message);
  });